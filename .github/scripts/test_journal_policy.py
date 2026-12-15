"""Check the journal policy without network access or published pages."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import check_content_policy as policy


CSS = '<link rel="stylesheet" href="/journal/journal.css">'
RSS = '<link rel="alternate" type="application/rss+xml" href="/dave/feed.xml">'
REFERRER = '<meta name="referrer" content="no-referrer">'
CSP = (
    "default-src 'none'; img-src 'self'; style-src 'self'; "
    "base-uri 'none'; form-action 'none'"
)


class JournalPolicyTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        replace = patch.object(policy, "SITE_ROOT", self.root)
        replace.start()
        self.addCleanup(replace.stop)
        for name in ("journal/journal.css", "dave/feed.xml", "assets/favicon.svg",
                     "assets/stack/python.svg", "assets/img/figure.webp", "main.js", "style.css"):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.touch()

    def check(self, name="journal/index.html", *, body="", csp=CSP, referrer=REFERRER,
              css=CSS, rss=RSS, canonical=None):
        page = self.root / name
        page.parent.mkdir(parents=True, exist_ok=True)
        if canonical is None:
            url = "https://dkupratis-debug.github.io/" + name.removesuffix("index.html")
            canonical = f'<link rel="canonical" href="{url}">'
        page.write_text(
            f'<head><meta http-equiv="Content-Security-Policy" content="{csp}">'
            f'{referrer}{canonical}{rss}{css}</head><body>{body}</body>',
            encoding="utf-8",
        )
        policy.check(page, policy.asset_metadata())

    def test_index_and_articles_have_individual_canonicals(self):
        for name in policy.JOURNAL_PAGES:
            with self.subTest(name=name):
                self.check(name, css=CSS + '<link rel="icon" href="/assets/favicon.svg">',
                           body='<img src="/assets/stack/python.svg"><img src="/assets/img/figure.webp">'
                                '<svg><path d="M0 0L1 1"/></svg><a href="https://github.com/">Source</a>')

    def test_requires_canonical_rss_and_one_stylesheet(self):
        for override in (
            {"canonical": ""}, {"canonical": '<link rel="canonical" href="https://example.org/">'},
            {"rss": ""}, {"rss": RSS * 2}, {"rss": RSS.replace("/dave/", "/other/")},
            {"css": ""}, {"css": CSS * 2}, {"css": CSS.replace("/journal/journal.css", "/style.css")},
            {"css": CSS.replace("<link ", '<link integrity="unexpected" ')},
        ):
            with self.subTest(override=override), self.assertRaises(ValueError):
                self.check(**override)
        (self.root / "dave/feed.xml").unlink()
        with self.assertRaisesRegex(ValueError, "missing"):
            self.check()

    def test_policy_and_referrer_cannot_be_relaxed(self):
        for override in (
            {"csp": CSP + "; script-src 'self'"}, {"csp": CSP.replace("img-src 'self'", "img-src *")},
            {"csp": CSP.replace("base-uri 'none'; ", "")},
            {"referrer": ""}, {"referrer": REFERRER.replace("no-referrer", "origin")},
        ):
            with self.subTest(override=override), self.assertRaises(ValueError):
                self.check(**override)

    def test_scriptless_articles_reject_inline_code_and_unrelated_resources(self):
        for body in (
            "<script></script>", '<script src="/main.js"></script>', "<style></style>",
            '<p style="color:red">Text</p>', '<svg onload="noop()"></svg>',
            '<img src="https://example.org/track">', '<img src="/main.js">',
            '<img srcset="/assets/img/figure.webp 1x, /assets/img/../../main.js 2x">',
            '<iframe src="/assets/img/figure.webp"></iframe>',
        ):
            with self.subTest(body=body), self.assertRaises(ValueError):
                self.check(body=body)
