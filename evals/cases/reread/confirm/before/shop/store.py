import sqlite3
from dataclasses import dataclass


class SaveRejected(Exception):
    """The day already has a closing report."""


@dataclass(frozen=True)
class Order:
    text: str
    cents: int


class Store:
    def __init__(self, path):
        self._db = sqlite3.connect(path)
        self._db.executescript(
            """
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY, day TEXT NOT NULL, text TEXT NOT NULL, cents INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS reports (
                day TEXT PRIMARY KEY, count INTEGER NOT NULL, cents INTEGER NOT NULL);
            """
        )

    def close(self):
        self._db.close()

    def add_order(self, day, text, cents):
        with self._db:
            self._db.execute("INSERT INTO orders (day, text, cents) VALUES (?, ?, ?)", (day, text, cents))

    def orders(self, day):
        rows = self._db.execute("SELECT text, cents FROM orders WHERE day = ? ORDER BY id", (day,))
        return [Order(*row) for row in rows]

    def save_report(self, day, count, cents):
        try:
            with self._db:
                self._db.execute("INSERT INTO reports (day, count, cents) VALUES (?, ?, ?)", (day, count, cents))
        except sqlite3.IntegrityError as error:
            raise SaveRejected(day) from error

    def report(self, day):
        return self._db.execute("SELECT count, cents FROM reports WHERE day = ?", (day,)).fetchone()
