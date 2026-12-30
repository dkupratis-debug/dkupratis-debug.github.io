"""The portfolio must render local, labeled links to the tools in use."""
from html.parser import HTMLParser
from pathlib import Path
import re
import unittest
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
EXPECTED = set("python typescript javascript sql go html5 css3 react fastapi flask "
               "postgresql sqlalchemy pytest playwright githubactions docker linux".split())
LANGUAGES = ["python", "typescript", "javascript", "sql", "go"]


class StackLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items = []
        self.href = None

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "a":
            self.href = fields.get("href")
        if tag == "img" and "assets/stack/" in fields.get("src", ""):
            self.items.append((fields["src"], self.href, fields.get("alt")))

    def handle_endtag(self, tag):
        if tag == "a":
            self.href = None


class StackTests(unittest.TestCase):
    def test_all_seventeen_technologies_appear_once_with_code_links(self):
        page = (ROOT / "index.html").read_text(encoding="utf-8")
        links = StackLinks()
        links.feed(page)
        ids = [Path(src).stem for src, _, _ in links.items]
        self.assertEqual(ids[:5], LANGUAGES)
        self.assertEqual(len(ids), len(EXPECTED))
        self.assertEqual(set(ids), EXPECTED)
        self.assertIn('href="#skills"', page)
        for i, (src, href, alt) in enumerate(links.items):
            self.assertEqual(src, "/assets/stack/" + ids[i] + ".svg")
            self.assertIsNotNone(alt)
            self.assertEqual(alt, "")  # Adjacent text supplies the label.
            if ids[i] in {"playwright", "pytest"}:
                self.assertEqual(href, "https://github.com/dkupratis-debug/playwright-qa-demo/blob/"
                                       "2bc10331dbb5084d280331838ef5af502be4007a/tests/test_checkout.py#L40-L77")
            elif ids[i] in {"fastapi", "sqlalchemy"}:
                target = {"fastapi": "routes.py#L72-L109", "sqlalchemy": "db.py#L27-L44"}[ids[i]]
                self.assertEqual(href, "https://github.com/dkupratis-debug/ticket-triage-service/blob/"
                                       "5a61969cb1eb6ef631dccbd27f8a20853c79fbdf/src/ticket_triage/" + target)
            elif ids[i] == "go":
                self.assertEqual(href, "https://github.com/dkupratis-debug/domain-exposure-review/blob/"
                                       "897cad695cafe2108b7ccaa4d6e34d482120e9fc/internal/review/lookalike.go#L12-L36")
            else:
                self.assertRegex(href, r"^https://github\.com/dkupratis-debug/[\w.-]+/blob/(?:main|[0-9a-f]{40})/")
            if '#L' in href:
                self.assertRegex(href, r'/blob/[0-9a-f]{40}/')

    def test_icons_are_static_and_self_contained(self):
        root = ROOT / "assets/stack"
        self.assertTrue((root / "NOTICE.txt").is_file())
        for name in EXPECTED:
            svg = root / (name + ".svg")
            self.assertFalse(svg.is_symlink())
            self.assertLess(svg.stat().st_size, 32_768)
            image = ET.fromstring(svg.read_bytes())
            self.assertIn("viewBox", image.attrib)
            for node in image.iter():
                self.assertIn(node.tag.split("}")[-1], {
                    "svg", "title", "path", "circle", "ellipse", "g", "linearGradient",
                    "radialGradient", "stop", "text", "rect",
                })
                for key, value in node.attrib.items():
                    self.assertNotRegex(key.lower().split("}")[-1], r"^(?:on|href|src|style)")
                    self.assertIsNone(re.search(r"url\s*\((?!#)|https?:|data:", value, re.I))
