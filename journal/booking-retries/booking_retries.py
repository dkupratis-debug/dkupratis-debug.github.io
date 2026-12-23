"""A sequential SQLite teaching model, not a booking API or concurrency test.

Run: python booking_retries.py
No packages, network requests or persistent files are required.
"""

import sqlite3
from contextlib import closing


def database():
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE bookings (
            id INTEGER PRIMARY KEY,
            actor TEXT NOT NULL,
            request_key TEXT NOT NULL,
            slot TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('active', 'cancelled')),
            UNIQUE(actor, request_key)
        );
        CREATE UNIQUE INDEX one_active_booking ON bookings(slot)
            WHERE status = 'active';
    """)
    return db


def reserve(db, actor, key, slot):
    with db:
        previous = db.execute(
            "SELECT * FROM bookings WHERE actor = ? AND request_key = ?",
            (actor, key),
        ).fetchone()
        if previous is not None:
            if previous["slot"] != slot:
                raise ValueError("request key belongs to another slot")
            return dict(previous)
        occupied = db.execute(
            "SELECT id FROM bookings WHERE slot = ? AND status = 'active'", (slot,)
        ).fetchone()
        if occupied is not None:
            raise ValueError("slot already reserved")
        cursor = db.execute(
            "INSERT INTO bookings(actor, request_key, slot, status) "
            "VALUES (?, ?, ?, 'active')", (actor, key, slot),
        )
        return dict(db.execute(
            "SELECT * FROM bookings WHERE id = ?", (cursor.lastrowid,)
        ).fetchone())


def cancel(db, actor, booking_id):
    with db:
        db.execute(
            "UPDATE bookings SET status = 'cancelled' WHERE id = ? AND actor = ?",
            (booking_id, actor),
        )


# ARTICLE EXAMPLE START
def test_retry_keeps_identity():
    with closing(database()) as db:
        first = reserve(db, "avery", "request-1", "bench-16")
        retry = reserve(db, "avery", "request-1", "bench-16")
        assert retry["id"] == first["id"]
        assert retry["status"] == "active"
        assert db.execute("SELECT count(*) FROM bookings").fetchone()[0] == 1
# ARTICLE EXAMPLE END


def test_key_cannot_move_to_another_slot():
    with closing(database()) as db:
        first = reserve(db, "avery", "request-1", "bench-16")
        for cancelled in (False, True):
            if cancelled:
                cancel(db, "avery", first["id"])
            try:
                reserve(db, "avery", "request-1", "bench-17")
            except ValueError as error:
                assert str(error) == "request key belongs to another slot"
            else:
                raise AssertionError("a successful key must stay with its slot")
        assert db.execute("SELECT count(*) FROM bookings").fetchone()[0] == 1


def test_cancelled_retry_does_not_reactivate():
    with closing(database()) as db:
        first = reserve(db, "avery", "request-1", "bench-16")
        cancel(db, "avery", first["id"])
        # A new actor can use the freed slot. The old retry must not steal it.
        new = reserve(db, "jordan", "request-1", "bench-16")
        retry = reserve(db, "avery", "request-1", "bench-16")
        assert retry["id"] == first["id"]
        assert retry["status"] == "cancelled"
        active = db.execute("SELECT id FROM bookings WHERE status = 'active'").fetchall()
        assert [row["id"] for row in active] == [new["id"]]
        assert db.execute("SELECT count(*) FROM bookings").fetchone()[0] == 2


if __name__ == "__main__":
    test_retry_keeps_identity()
    test_key_cannot_move_to_another_slot()
    test_cancelled_retry_does_not_reactivate()
    print("Passed: same ID, changed-slot conflict, cancelled replay.")
