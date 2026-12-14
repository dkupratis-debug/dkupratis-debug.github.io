"""Check the portfolio's content policy, referrer policy, and asset integrity."""

import argparse
import base64
import hashlib
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


SITE_ROOT = Path(__file__).resolve().parents[2]
FOLLOW_PAGE = "dave/index.html"
PAGES = ("index.html", "404.html", FOLLOW_PAGE)
LAB_PAGES = (
    "labs/ci-coverage/index.html",
    "labs/signal-replay/index.html",
    "labs/incident-timeline/index.html",
    "labs/release-readiness/index.html",
)
STATIC_DIRECTIVES = {
    "default-src": {"'none'"},
    "img-src": {"'self'"},
    "media-src": {"'self'"},
    "connect-src": {"'self'"},
    "manifest-src": {"'self'"},
    "base-uri": {"'none'"},
    "form-action": {"'none'"},
}
INLINE_DIRECTIVES = {"script": "script-src", "style": "style-src"}
ASSET_FILES = {"script": "main.js", "link": "style.css"}
LAB_DIRECTIVES = {
    name: STATIC_DIRECTIVES[name]
    for name in ("default-src", "img-src", "base-uri", "form-action")
} | {"script-src": {"'self'"}, "style-src": {"'self'"}}
RESOURCE_TAGS = {
    "audio", "base", "embed", "iframe", "img", "input", "link",
    "object", "script", "source", "style", "track", "video",
}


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

    def handle_starttag(self, tag, attrs):
        attributes = dict(reversed(attrs))
        if tag == "head":
            self.in_head = True
        if any(name == "style" or name.startswith("on") for name in attributes):
            raise ValueError(f"inline event or style attribute on <{tag}>")
        if tag in RESOURCE_TAGS:
            self.saw_resource = True
            if self.lab:
                self.resource_urls.extend(
                    attributes[name] for name in ("src", "href", "data", "poster")
                    if name in attributes
                )
                for name in ("srcset", "imagesrcset"):
                    if name in attributes:
                        self.resource_urls.extend(
                            item.split()[0] for item in (attributes[name] or "").split(",")
                            if item.strip()
                        )
                if "srcdoc" in attributes:
                    raise ValueError("inline frame document")
        if tag == "script" and "src" in attributes:
            self.assets[tag].append((attributes["src"], attributes.get("integrity")))
        if tag == "link" and "stylesheet" in (attributes.get("rel") or "").lower().split():
            self.assets[tag].append((attributes.get("href"), attributes.get("integrity")))

        http_equiv = (attributes.get("http-equiv") or "").lower()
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


def asset_metadata():
    metadata = {}
    for tag, filename in ASSET_FILES.items():
        digest = hashlib.sha384((SITE_ROOT / filename).read_bytes()).digest()
        integrity = "sha384-" + base64.b64encode(digest).decode("ascii")
        metadata[tag] = (f"/{filename}?v={digest.hex()[:12]}", integrity)
    return metadata


def check_lab_assets(path, page):
    if not all(page.assets.values()):
        raise ValueError("lab pages must load a script and a stylesheet")

    project = path.resolve().parent
    shared_stylesheet = (SITE_ROOT / "labs/lab.css").resolve()
    for url in page.resource_urls:
        if not url:
            raise ValueError("empty lab asset URL")
        if url.strip().startswith("//") or any(character in url for character in "\t\n\r"):
            raise ValueError(f"lab asset must be local: {url}")
        parts = urlsplit(url)
        asset_path = unquote(parts.path)
        if parts.scheme or parts.netloc or not asset_path or "\\" in asset_path:
            raise ValueError(f"lab asset must be local: {url}")
        asset = (
            SITE_ROOT / asset_path.lstrip("/") if asset_path.startswith("/")
            else project / asset_path
        ).resolve()
        if not (asset.is_relative_to(project) or asset == shared_stylesheet):
            raise ValueError(f"lab asset must belong to its project or be the shared stylesheet: {url}")
        if not asset.is_file():
            raise ValueError(f"lab asset is missing: {url}")


def check(path, assets):
    lab = path.resolve() in {SITE_ROOT / name for name in LAB_PAGES}
    follow = path.resolve() == SITE_ROOT / FOLLOW_PAGE
    page = Page(lab=lab or follow)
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

    expected = LAB_DIRECTIVES if lab else STATIC_DIRECTIVES | page.hashes
    if follow:
        expected = LAB_DIRECTIVES | {"connect-src": {"'self'"}}
    if directives.keys() != expected.keys():
        raise ValueError("CSP directives differ from the portfolio policy")
    for name, sources in expected.items():
        if directives[name] != sources:
            raise ValueError(f"{name} must contain exactly: {' '.join(sorted(sources))}")
    if follow:
        if page.assets != {"script": [("./follow.js", None)], "link": [("./follow.css", None)]}:
            raise ValueError("expected local follow.js and follow.css")
        for url in page.resource_urls:
            if url == "https://dkupratis-debug.github.io/dave/":
                continue
            if url not in {"./follow.js", "./follow.css", "./feed.xml", "/assets/favicon.svg"}:
                raise ValueError(f"unexpected resource on follow page: {url}")
            if not (SITE_ROOT / url.lstrip("/") if url.startswith("/") else path.parent / url).is_file():
                raise ValueError(f"missing follow page resource: {url}")
        return
    if lab:
        check_lab_assets(path, page)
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
        assets = asset_metadata()
    except OSError as error:
        print(f"Could not read site assets: {error}")
        return 1
    failed = False
    for path in args.pages or [SITE_ROOT / name for name in PAGES + LAB_PAGES]:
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
