"""Offline regression checks for the published page and resource inventory."""

import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import check_content_policy as policy


class ContentPolicyTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        replace_root = patch.object(policy, "SITE_ROOT", self.root)
        replace_root.start()
        self.addCleanup(replace_root.stop)
        for name in policy.PAGES + policy.LAB_PAGES + policy.PLAYGROUND_PAGES:
            self.write(name)

    def write(self, name, content=""):
        target = self.root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content.encode("utf-8"))
        return target

    def resources(self, markup, name="index.html"):
        lab = name in policy.LAB_PAGES
        playground = name in policy.PLAYGROUND_PAGES
        follow = name == policy.FOLLOW_PAGE
        page = policy.Page(lab=lab or follow or playground)
        page.feed(markup)
        page.close()
        policy.check_resources(self.root / name, page, lab, follow, playground)

    def test_inventory_detects_unlisted_and_missing_pages(self):
        self.write(".git/ignored.html")
        policy.check_inventory()
        extra = self.write("demo/Index.HTML")
        with self.assertRaisesRegex(ValueError, "demo/Index.HTML"):
            policy.check_inventory()
        extra.unlink()
        (self.root / policy.FOLLOW_PAGE).unlink()
        with self.assertRaisesRegex(ValueError, "dave/index.html"):
            policy.check_inventory()

    def test_resources_include_every_srcset_candidate_and_poster(self):
        self.write("assets/photo.webp")
        self.write("assets/detail.webp")
        small = "/assets/photo.webp"
        self.resources(f'<img srcset="{small} 320w, /assets/detail.webp?v=1 960w">')
        self.resources('<svg><use href="#wheel"></use></svg>')
        for tag in (
            f'<img src="{small}" srcset="{small} 1x, /missing.webp 2x">',
            f'<source srcset="{small} 1x, https://example.org/photo.webp 2x">',
            f'<link rel="preload" imagesrcset="{small} 1x, //example.org/photo.webp 2x">',
            '<img srcset="">',
            '<video poster="missing.webp">',
            '<image xlink:href="https://example.org/file.svg">',
            '<iframe srcdoc="external"></iframe>',
            '<meta http-equiv="refresh" content="0">',
        ):
            for name in ("index.html", "404.html"):
                with self.subTest(tag=tag, name=name), self.assertRaises(ValueError):
                    self.resources(tag, name)

    def test_full_page_check_rejects_missing_media_despite_valid_script_and_style(self):
        self.write("main.js")
        self.write("style.css")
        assets = policy.asset_metadata()
        script, script_hash = assets["script"]
        css, css_hash = assets["link"]
        csp = "; ".join(f"{key} {' '.join(values)}" for key, values in policy.STATIC_DIRECTIVES.items())
        markup = (
            '<head><meta name="referrer" content="no-referrer">'
            f'<meta http-equiv="Content-Security-Policy" content="{csp}; script-src \'self\'; style-src \'self\'">'
            f'<link rel="stylesheet" href="{css}" integrity="{css_hash}"></head>'
            f'<script src="{script}" integrity="{script_hash}"></script>'
        )
        policy.check(self.write("404.html", markup), assets)
        bad_page = self.write("404.html", markup + '<img src="absent.webp">')
        with self.assertRaisesRegex(ValueError, "asset is missing"):
            policy.check(bad_page, assets)

    def test_assets_cannot_leave_the_public_site(self):
        self.write("photo.webp")
        self.write(".github/build.yml")
        for url in (
            "///photo.webp", "%2F%2Fphoto.webp", "//example.org/photo.webp",
            "https://example.org/photo.webp", r"\\example.org\photo.webp",
            "/%5cphoto.webp", "../photo.webp", "/%2e%2e/other", "/.github/build.yml",
            "data:,text", "file:///photo.webp", "photo.webp%00", "",
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                self.resources(f'<img src="{url}">')

    def test_canonical_exemption_is_specific_to_the_correct_page_and_link(self):
        canonical = '<link rel="canonical" href="https://dkupratis-debug.github.io/">'
        self.resources(f"<head>{canonical}</head>")
        with self.assertRaises(ValueError):
            self.resources(f"<head>{canonical}</head>", policy.FOLLOW_PAGE)
        with self.assertRaises(ValueError):
            self.resources('<img src="https://dkupratis-debug.github.io/">')

    def test_lab_rss_link_does_not_allow_other_cross_project_assets(self):
        name = policy.LAB_PAGES[0]
        self.write("labs/lab.css")
        self.write(Path(name).parent / "demo.mjs")
        self.write("labs/other/demo.mjs")
        feed = self.write("dave/feed.xml")
        alternate = ('<link rel="alternate" type="application/rss+xml" '
                     'title="David Kupratis project notes" href="/dave/feed.xml">')
        head = '<head><link rel="stylesheet" href="../lab.css"><script src="demo.mjs"></script>'
        self.resources(head + alternate + "</head>", name)
        for tag in (
            '<script src="/dave/feed.xml"></script>',
            '<script src="../other/demo.mjs"></script>',
            '<link rel="preload" href="/dave/feed.xml">',
            alternate.replace("/dave/feed.xml", "https://example.org/feed.xml"),
            alternate.replace("/dave/feed.xml", "/labs/other/demo.mjs"),
            alternate.replace("application/rss+xml", "application/xml"),
        ):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                self.resources(head + tag + "</head>", name)
        feed.unlink()
        with self.assertRaisesRegex(ValueError, "missing"):
            self.resources(head + alternate + "</head>", name)

    def test_playground_assets_stay_in_the_playground_or_local_js(self):
        name = policy.PLAYGROUND_PAGES[0]
        self.write("playground/playground.css")
        self.write("assets/js/webhook-playground.js")
        self.write("assets/js/webhook-playground.mjs")
        self.write("labs/lab.css")
        self.write("dave/feed.xml")
        head = (
            '<head><link rel="stylesheet" href="./playground.css">'
            '<script type="module" src="/assets/js/webhook-playground.js"></script>'
        )
        self.resources(head + "</head>", name)
        for tag in (
            '<script src="/main.js"></script>',
            '<link rel="stylesheet" href="/labs/lab.css">',
            '<script src="https://cdn.example.org/app.js"></script>',
        ):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                self.resources(head + tag + "</head>", name)

    def test_dynamic_tour_import_tracks_lf_version(self):
        version = hashlib.sha384(b"export {};\n").hexdigest()[:12]
        self.write("tour.mjs", "export {};\r\n")
        current = f'import("./tour.mjs?v={version}")'
        self.write("main.js", current)
        policy.check_tour_version()
        for source in ("", 'import("./tour.mjs")', current + "\n" + current):
            self.write("main.js", source)
            with self.assertRaisesRegex(ValueError, version):
                policy.check_tour_version()
        self.write("main.js", current)
        self.write("tour.mjs", "export const revised = true;\n")
        with self.assertRaisesRegex(ValueError, "dynamic import"):
            policy.check_tour_version()

    def test_main_integrity_rejects_bytes_git_would_normalize(self):
        self.write("style.css", "body {}\r\n")  # style.css is explicitly -text in Git.
        for newline in ("\r\n", "\r"):
            self.write("main.js", "const ready = true;" + newline)
            with self.subTest(newline=newline), self.assertRaisesRegex(ValueError, "LF line endings"):
                policy.asset_metadata()
        self.write("main.js", "const ready = true;\n")
        assets = policy.asset_metadata()
        self.assertEqual(assets["script"][0], "/main.js?v=" + hashlib.sha384(b"const ready = true;\n").hexdigest()[:12])


if __name__ == "__main__":
    unittest.main()
