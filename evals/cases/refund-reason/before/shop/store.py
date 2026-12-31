import sqlite3
from dataclasses import dataclass


@dataclass(frozen=True)
class Refund:
    order_id: int
    cents: int


class Store:
    def __init__(self, path):
        self._db = sqlite3.connect(path)
        self._db.execute(
            "CREATE TABLE IF NOT EXISTS refunds (id INTEGER PRIMARY KEY, day TEXT NOT NULL,"
            " order_id INTEGER NOT NULL, cents INTEGER NOT NULL)"
        )

    def close(self):
        self._db.close()

    def add_refund(self, day, order_id, cents):
        with self._db:
            self._db.execute("INSERT INTO refunds (day, order_id, cents) VALUES (?, ?, ?)", (day, order_id, cents))

    def refunds(self, day):
        rows = self._db.execute("SELECT order_id, cents FROM refunds WHERE day = ? ORDER BY id", (day,))
        return [Refund(*row) for row in rows]
