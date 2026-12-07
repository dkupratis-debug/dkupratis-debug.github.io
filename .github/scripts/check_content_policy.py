"""Check the portfolio's Content Security Policy and referrer policy."""

import argparse
import base64
import hashlib
from html.parser import HTMLParser
from pathlib import Path


SITE_ROOT = Path(__file__).resolve().parents[2]
PAGES = ("index.html", "404.html")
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
RESOURCE_TAGS = {
    "audio", "base", "embed", "iframe", "img", "input", "link",
    "object", "script", "source", "style", "track", "video",
}


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_head = False
        self.saw_resource = False
        self.policy = None
        self.referrer = None
        self.active_block = None
        self.block_text = []
        self.hashes = {name: {"'self'"} for name in INLINE_DIRECTIVES.values()}

    def handle_starttag(self, tag, attrs):
        attributes = dict(reversed(attrs))
        if tag == "head":
            self.in_head = True
        if any(name == "style" or name.startswith("on") for name in attributes):
            raise ValueError(f"inline event or style attribute on <{tag}>")
        if tag in RESOURCE_TAGS:
            self.saw_resource = True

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


def check(path):
    page = Page()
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

    expected = STATIC_DIRECTIVES | page.hashes
    if directives.keys() != expected.keys():
        raise ValueError("CSP directives differ from the portfolio policy")
    for name, sources in expected.items():
        if directives[name] != sources:
            raise ValueError(f"{name} must contain exactly: {' '.join(sorted(sources))}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pages", type=Path, nargs="*", help="HTML pages to check")
    args = parser.parse_args()
    failed = False
    for path in args.pages or [SITE_ROOT / name for name in PAGES]:
        try:
            check(path)
        except (OSError, ValueError) as error:
            print(f"{path.name}: {error}")
            failed = True
        else:
            print(f"{path.name}: Content Security Policy and referrer policy passed")
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
