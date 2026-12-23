"""Run the downloadable SQLite lesson and keep the published excerpt honest."""

import ast
from contextlib import closing
from html import unescape
import importlib.util
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import unittest
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "journal/booking-retries/booking_retries.py"
PAGE = ROOT / "journal/booking-retries/index.html"
spec = importlib.util.spec_from_file_location("booking_lesson", EXAMPLE)
lesson = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lesson)


class BookingLessonTests(unittest.TestCase):
    def test_download_runs_and_prints_the_documented_output(self):
        result = subprocess.run(
            [sys.executable, "-B", str(EXAMPLE)],
            capture_output=True, text=True, timeout=10, check=True,
        )
        output = re.search(
            r'<pre class="output"><code>(.*?)</code></pre>',
            PAGE.read_text(encoding="utf-8"), re.S,
        ).group(1)
        self.assertEqual(result.stdout.strip(), unescape(output))
        self.assertEqual(result.stderr, "")

    def test_article_excerpt_is_the_actual_executable_test(self):
        source = EXAMPLE.read_text(encoding="utf-8")
        function = next(
            node for node in ast.parse(source).body
            if isinstance(node, ast.FunctionDef) and node.name == "test_retry_keeps_identity"
        )
        snippet = re.search(
            r'<code class="language-python">(.*?)</code>',
            PAGE.read_text(encoding="utf-8"), re.S,
        ).group(1)
        self.assertEqual(unescape(snippet), ast.get_source_segment(source, function))
        lesson.test_retry_keeps_identity()

    def test_key_cannot_move_even_after_cancellation(self):
        lesson.test_key_cannot_move_to_another_slot()

    def test_cancelled_replay_preserves_the_new_holder(self):
        lesson.test_cancelled_retry_does_not_reactivate()

    def test_failed_competing_request_does_not_consume_its_key(self):
        with closing(lesson.database()) as db:
            first = lesson.reserve(db, "avery", "same-key", "bench-16")
            with self.assertRaisesRegex(ValueError, "slot already reserved"):
                lesson.reserve(db, "jordan", "same-key", "bench-16")
            lesson.cancel(db, "avery", first["id"])
            new = lesson.reserve(db, "jordan", "same-key", "bench-16")
            self.assertNotEqual(new["id"], first["id"])
            self.assertEqual(new["status"], "active")
            self.assertEqual(db.execute("SELECT count(*) FROM bookings").fetchone()[0], 2)

    def test_database_constraint_rejects_a_second_active_booking(self):
        with closing(lesson.database()) as db:
            first = lesson.reserve(db, "avery", "key-1", "bench-16")
            with self.assertRaises(sqlite3.IntegrityError), db:
                db.execute(
                    "INSERT INTO bookings(actor, request_key, slot, status) "
                    "VALUES (?, ?, ?, 'active')", ("jordan", "key-2", "bench-16"),
                )
            self.assertEqual(lesson.reserve(db, "avery", "key-1", "bench-16"), first)

    def test_one_canonical_feed_entry_has_a_downloadable_example(self):
        url = "https://dkupratis-debug.github.io/journal/booking-retries/"
        page = PAGE.read_text(encoding="utf-8")
        items = ElementTree.parse(ROOT / "dave/feed.xml").findall("./channel/item")
        matches = [item for item in items if item.findtext("link") == url]
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0].findtext("guid"), url)
        self.assertEqual(matches[0].find("guid").get("isPermaLink"), "true")
        self.assertEqual(page.count(f'<link rel="canonical" href="{url}">'), 1)
        self.assertIn('href="/journal/booking-retries/booking_retries.py" download', page)
        self.assertNotIn("Can a retry reserve the same slot twice?", (ROOT / "index.html").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
