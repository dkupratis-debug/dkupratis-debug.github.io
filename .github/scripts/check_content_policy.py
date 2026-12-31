"""Check the portfolio's content policy, referrer policy, and asset integrity."""

import argparse
import base64
import hashlib
import os
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


SITE_ROOT = Path(__file__).resolve().parents[2]
FOLLOW_PAGE = "dave/index.html"
SITE_URL = "https://dkupratis-debug.github.io/"
RSS_FEED = "/dave/feed.xml"
JOURNAL_PAGES = (
    "journal/index.html",
    "journal/booking-retries/index.html",
    "journal/triage-rerun/index.html",
    "journal/missing-tests/index.html",
    "journal/uptime-gaps/index.html",
    "journal/windows-log-rotation/index.html",
)
PATHWAY_PAGES = (
    "software-engineer/index.html",
    "qa-automation/index.html",
    "support-engineer/index.html",
    "cybersecurity/index.html",
    "about-david-kupratis/index.html",
)
SCRIPTLESS_CSS = {
    **dict.fromkeys(JOURNAL_PAGES, "/journal/journal.css"),
    **dict.fromkeys(PATHWAY_PAGES, "/pathways.css"),
}
PAGES = ("index.html", "404.html", FOLLOW_PAGE) + tuple(SCRIPTLESS_CSS)
LAB_PAGES = (
    "labs/recovery-review/index.html",
    "labs/ci-coverage/index.html",
    "labs/json-echo/index.html",
    "labs/signal-replay/index.html",
    "labs/incident-timeline/index.html",
    "labs/release-readiness/index.html",
)
PLAYGROUND_PAGES = ("playground/index.html",)
STATIC_DIRECTIVES = {
    "default-src": {"'none'"},
    "img-src": {"'self'"},
    "media-src": {"'self'"},
    "connect-src": {"'self'"},
    "manifest-src": {"'self'"},
    "base-uri": {"'none'"},
    "form-action": {"'none'"},
}
# Homepage-only: the live demo status reads GET /health on this origin.
HOMEPAGE_CONNECT = {"'self'", "https://ticket-triage-service-9me2.onrender.com"}
INLINE_DIRECTIVES = {"script": "script-src", "style": "style-src"}
ASSET_FILES = {"script": "main.js", "link": "style.css"}
LAB_DIRECTIVES = {
    name: STATIC_DIRECTIVES[name]
    for name in ("default-src", "img-src", "base-uri", "form-action")
} | {"script-src": {"'self'"}, "style-src": {"'self'"}}
SCRIPTLESS_DIRECTIVES = {
    name: LAB_DIRECTIVES[name]
    for name in ("default-src", "img-src", "style-src", "base-uri", "form-action")
}
RESOURCE_TAGS = {
    "audio", "base", "embed", "iframe", "image", "img", "input", "link",
    "object", "script", "source", "style", "track", "use", "video",
}


def check_inventory():
    """Do not silently publish a new page without assigning it a policy."""
    actual = set()
    for root, dirs, files in os.walk(SITE_ROOT):
        if Path(root) == SITE_ROOT and ".git" in dirs:
            dirs.remove(".git")
        for name in dirs + files:
            path = Path(root) / name
            if path.is_symlink():
                raise ValueError(f"unexpected symlink: {path.relative_to(SITE_ROOT)}")
            if path.suffix.lower() in {".html", ".htm", ".xhtml"} and path.is_file():
                actual.add(path.relative_to(SITE_ROOT).as_posix())
    expected = set(PAGES + LAB_PAGES + PLAYGROUND_PAGES)
    if actual != expected:
        raise ValueError(f"unlisted pages {sorted(actual - expected)}, missing pages {sorted(expected - actual)}")


def srcset_urls(value):
    # The site uses simple, comma-separated local URLs with width or density descriptors.
    for part in (value or "").split(","):
        candidate = re.fullmatch(r"(\S+)(?:\s+(?:[1-9]\d*w|\d+(?:\.\d+)?x))?", part.strip())
        if not candidate:
            raise ValueError("invalid or empty srcset candidate")
        yield candidate[1]


class Page(HTMLParser):
    def __init__(self, lab=False):
        super().__init__()
        self.lab = lab
        self.in_head = False
        self.saw_resource = False
        self.policy = None
        self.referrer = None
        self.active_block = None
        self.block_text = []
        self.hashes = {name: {"'self'"} for name in INLINE_DIRECTIVES.values()}
        self.assets = {tag: [] for tag in ASSET_FILES}
        self.resource_urls = []
        self.canonical = []
        self.feeds = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(reversed(attrs))
        if tag == "head":
            self.in_head = True
        if any(name == "style" or name.startswith("on") for name in attributes):
            raise ValueError(f"inline event or style attribute on <{tag}>")
        if tag in RESOURCE_TAGS:
            self.saw_resource = True
            if "srcdoc" in attributes:
                raise ValueError("inline frame document")
            for name in ("src", "href", "xlink:href", "data", "poster"):
                if name not in attributes:
                    continue
                url = attributes[name]
                if tag == "use" and (url or "").startswith("#"):
                    continue  # A drawing referenced inside the same inline SVG.
                if tag == "link" and name == "href" and self.in_head:
                    if attributes.get("rel") == "canonical":
                        self.canonical.append(url)
                        continue
                    if attributes.get("rel") == "alternate" and attributes.get("type") == "application/rss+xml":
                        self.feeds.append(url)
                        continue
                self.resource_urls.append(url)
            for name in ("srcset", "imagesrcset"):
                if name in attributes:
                    self.resource_urls.extend(srcset_urls(attributes[name]))
        if tag == "script" and "src" in attributes:
            self.assets[tag].append((attributes["src"], attributes.get("integrity")))
        if tag == "link" and "stylesheet" in (attributes.get("rel") or "").lower().split():
            self.assets[tag].append((attributes.get("href"), attributes.get("integrity")))

        http_equiv = (attributes.get("http-equiv") or "").lower()
        if tag == "meta" and http_equiv.strip() == "refresh":
            raise ValueError("automatic redirects are not allowed")
        if tag == "meta" and http_equiv == "content-security-policy":
            if self.policy is not None:
                raise ValueError("multiple Content-Security-Policy meta tags")
            if not self.in_head or self.saw_resource:
                raise ValueError("put the policy in <head> before resource tags")
            self.policy = attributes.get("content") or ""

        name = (attributes.get("name") or "").lower()
        if tag == "meta" and name == "referrer":
            if self.referrer is not None:
                raise ValueError("multiple referrer meta tags")
            if not self.in_head or self.saw_resource:
                raise ValueError("put the referrer policy in <head> before resource tags")
            self.referrer = attributes.get("content") or ""

        if tag in INLINE_DIRECTIVES and not (tag == "script" and "src" in attributes):
            if self.lab:
                raise ValueError(f"inline <{tag}> in a lab page")
            self.active_block = tag
            self.block_text = []

    def handle_startendtag(self, tag, attrs):
        if tag in INLINE_DIRECTIVES:
            raise ValueError(f"<{tag}> requires a closing tag")
        super().handle_startendtag(tag, attrs)

    def handle_data(self, data):
        if self.active_block is not None:
            self.block_text.append(data)

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False
        if tag == self.active_block:
            digest = hashlib.sha256("".join(self.block_text).encode("utf-8")).digest()
            encoded = base64.b64encode(digest).decode("ascii")
            self.hashes[INLINE_DIRECTIVES[tag]].add(f"'sha256-{encoded}'")
            self.active_block = None


class ScriptlessPage(Page):
    """Articles and landing pages use one local stylesheet and no scripts."""

    def handle_starttag(self, tag, attrs):
        attributes = dict(reversed(attrs))
        if tag == "link":
            rel = attributes.get("rel")
            if not self.in_head or rel not in {"canonical", "alternate", "stylesheet", "icon"}:
                raise ValueError("unexpected link on a scriptless page")
            if rel == "icon" and attributes.get("href") != "/assets/favicon.svg":
                raise ValueError("unexpected icon on a scriptless page")
            if rel == "alternate" and attributes.get("type") != "application/rss+xml":
                raise ValueError("expected RSS alternate link")
        elif tag in RESOURCE_TAGS and tag not in {"img", "image", "use"}:
            raise ValueError(f"unexpected element <{tag}> on a scriptless page")
        super().handle_starttag(tag, attrs)


def asset_metadata():
    metadata = {}
    for tag, filename in ASSET_FILES.items():
        content = (SITE_ROOT / filename).read_bytes()
        if filename == "main.js" and b"\r" in content:
            raise ValueError("main.js must use LF line endings before computing deployed integrity")
        digest = hashlib.sha384(content).digest()
        integrity = "sha384-" + base64.b64encode(digest).decode("ascii")
        metadata[tag] = (f"/{filename}?v={digest.hex()[:12]}", integrity)
    return metadata


def check_tour_version():
    # Hash the LF form used by Git, including on Windows checkouts with CRLF.
    tour = (SITE_ROOT / "tour.mjs").read_text(encoding="utf-8")
    version = hashlib.sha384(tour.encode("utf-8")).hexdigest()[:12]
    expected = f"./tour.mjs?v={version}"
    main = (SITE_ROOT / "main.js").read_text(encoding="utf-8")
    imports = re.findall(r"\bimport\s*\(\s*(.*?)\s*\)", main, flags=re.DOTALL)
    if imports not in ([f'"{expected}"'], [f"'{expected}'"]):
        raise ValueError(f'expected one dynamic import: import("{expected}")')


def local_asset(path, url):
    if not url or any(c.isspace() or ord(c) < 32 for c in url):
        raise ValueError("empty asset URL or unexpected whitespace")
    parts = urlsplit(url)
    asset_path = unquote(parts.path, errors="strict")
    if (parts.scheme or parts.netloc or url.startswith("//") or not asset_path
            or asset_path.startswith("//") or "\\" in asset_path or ":" in asset_path
            or any(ord(c) < 32 for c in asset_path)):
        raise ValueError(f"asset must be local: {url}")
    base = SITE_ROOT if asset_path.startswith("/") else path.parent
    asset = (base / asset_path.lstrip("/")).resolve()
    if not asset.is_relative_to(SITE_ROOT):
        raise ValueError(f"asset is outside the site: {url}")
    if any(part.startswith(".") for part in asset.relative_to(SITE_ROOT).parts):
        raise ValueError(f"hidden asset: {url}")
    if not asset.is_file():
        raise ValueError(f"asset is missing: {url}")
    return asset


def check_scriptless_resources(path, page, stylesheet):
    slug = path.relative_to(SITE_ROOT).parent.as_posix()
    if page.canonical != [f"{SITE_URL}{slug}/"]:
        raise ValueError("expected the page's own canonical URL")
    if page.feeds != [RSS_FEED]:
        raise ValueError("expected the local project feed")
    local_asset(path, RSS_FEED)
    if page.assets != {"script": [], "link": [(stylesheet, None)]}:
        raise ValueError(f"expected one stylesheet ({stylesheet}) and no scripts")
    for url in page.resource_urls:
        asset = local_asset(path, url)
        if url in {stylesheet, "/assets/favicon.svg"}:
            continue
        if not any(asset.is_relative_to(SITE_ROOT / "assets" / folder) for folder in ("img", "stack")):
            raise ValueError(f"unexpected asset on a scriptless page: {url}")


def page_canonical_url(path):
    relative = path.relative_to(SITE_ROOT).as_posix()
    if relative == "index.html":
        return SITE_URL
    if relative == FOLLOW_PAGE:
        return SITE_URL + "dave/"
    if relative in LAB_PAGES or relative in PLAYGROUND_PAGES:
        return SITE_URL + Path(relative).parent.as_posix() + "/"
    return None


def check_resources(path, page, lab, follow, playground=False):
    expected = page_canonical_url(path)
    if page.canonical and (expected is None or page.canonical != [expected]):
        raise ValueError("unexpected canonical URL")
    if page.feeds:
        if page.feeds != ["./feed.xml" if follow else RSS_FEED]:
            raise ValueError("expected the local project feed")
        local_asset(path, page.feeds[0])
    if lab and not all(page.assets.values()):
        raise ValueError("lab pages must load a script and a stylesheet")
    if playground and not all(page.assets.values()):
        raise ValueError("playground pages must load a script and a stylesheet")
    for url in page.resource_urls:
        asset = local_asset(path, url)
        if follow and url not in {"./follow.js", "./follow.css", "/assets/favicon.svg"}:
            raise ValueError(f"unexpected resource on follow page: {url}")
        if lab and not (asset.is_relative_to(path.parent) or asset == SITE_ROOT / "labs/lab.css"):
            raise ValueError(f"lab asset must belong to its project or be the shared stylesheet: {url}")
        if playground and not (
            asset.is_relative_to(path.parent)
            or asset.is_relative_to(SITE_ROOT / "assets" / "js")
            or url in {RSS_FEED, "/assets/favicon.svg"}
        ):
            raise ValueError(f"playground asset must belong to the playground or /assets/js: {url}")


def check(path, assets):
    path = path.resolve()
    lab = path in {SITE_ROOT / name for name in LAB_PAGES}
    playground = path in {SITE_ROOT / name for name in PLAYGROUND_PAGES}
    follow = path == SITE_ROOT / FOLLOW_PAGE
    stylesheet = SCRIPTLESS_CSS.get(path.relative_to(SITE_ROOT).as_posix())
    page = ScriptlessPage() if stylesheet else Page(lab=lab or follow or playground)
    # read_text normalizes CRLF and CR to LF, as the browser does.
    page.feed(path.read_text(encoding="utf-8"))
    page.close()
    if page.active_block is not None:
        raise ValueError(f"unclosed <{page.active_block}> block")
    if page.policy is None:
        raise ValueError("missing Content-Security-Policy meta tag")
    if page.referrer != "no-referrer":
        raise ValueError("require a referrer meta tag with content=\"no-referrer\"")

    directives = {}
    for part in page.policy.split(";"):
        fields = part.split()
        if fields:
            name, *sources = fields
            if name in directives:
                raise ValueError(f"duplicate CSP directive {name}")
            directives[name] = set(sources)

    expected = LAB_DIRECTIVES if lab or playground else STATIC_DIRECTIVES | page.hashes
    if stylesheet:
        expected = SCRIPTLESS_DIRECTIVES
    elif follow:
        expected = LAB_DIRECTIVES | {"connect-src": {"'self'"}}
    elif path == SITE_ROOT / "index.html":
        expected = expected | {"connect-src": set(HOMEPAGE_CONNECT)}
    if directives.keys() != expected.keys():
        raise ValueError("CSP directives differ from the portfolio policy")
    for name, sources in expected.items():
        if directives[name] != sources:
            raise ValueError(f"{name} must contain exactly: {' '.join(sorted(sources))}")
    if stylesheet:
        check_scriptless_resources(path, page, stylesheet)
        return
    check_resources(path, page, lab, follow, playground)
    if follow:
        if page.assets != {"script": [("./follow.js", None)], "link": [("./follow.css", None)]}:
            raise ValueError("expected local follow.js and follow.css")
        return
    if lab or playground:
        return
    for tag, (url, integrity) in assets.items():
        if page.assets[tag] != [(url, integrity)]:
            attr = "src" if tag == "script" else "href"
            raise ValueError(f'expected one <{tag}> with {attr}="{url}" integrity="{integrity}"')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pages", type=Path, nargs="*", help="HTML pages to check")
    args = parser.parse_args()
    try:
        if not args.pages:
            check_inventory()
        check_tour_version()
        assets = asset_metadata()
    except (OSError, ValueError) as error:
        print(f"Site check failed: {error}")
        return 1
    failed = False
    for path in args.pages or [SITE_ROOT / name for name in PAGES + LAB_PAGES + PLAYGROUND_PAGES]:
        resolved_path = path.resolve()
        label = (
            resolved_path.relative_to(SITE_ROOT).as_posix()
            if resolved_path.is_relative_to(SITE_ROOT)
            else path.name
        )
        try:
            check(path, assets)
        except (OSError, ValueError) as error:
            print(f"{label}: {error}")
            failed = True
        else:
            print(f"{label}: content policy, referrer policy, and asset integrity passed")
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
