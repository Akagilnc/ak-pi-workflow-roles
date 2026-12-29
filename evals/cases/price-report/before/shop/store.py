import json
import sqlite3


class Store:
    def __init__(self, path):
        self._db = sqlite3.connect(path)
        self._db.executescript(
            """
            CREATE TABLE IF NOT EXISTS prices (item TEXT PRIMARY KEY, cents INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS changes (id INTEGER PRIMARY KEY, day TEXT NOT NULL, entry TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS closings (day TEXT PRIMARY KEY);
            """
        )

    def close(self):
        self._db.close()

    def price(self, item):
        row = self._db.execute("SELECT cents FROM prices WHERE item = ?", (item,)).fetchone()
        return row and row[0]

    def set_price(self, day, item, cents, entry):
        """Set the price and log the change in one transaction."""
        with self._db:
            self._db.execute("INSERT OR REPLACE INTO prices (item, cents) VALUES (?, ?)", (item, cents))
            self._db.execute("INSERT INTO changes (day, entry) VALUES (?, ?)", (day, json.dumps(entry)))

    def changes(self, day):
        rows = self._db.execute("SELECT entry FROM changes WHERE day = ? ORDER BY id", (day,))
        return [json.loads(entry) for (entry,) in rows]

    def mark_closed(self, day):
        with self._db:
            self._db.execute("INSERT INTO closings (day) VALUES (?)", (day,))

    def is_closed(self, day):
        return self._db.execute("SELECT 1 FROM closings WHERE day = ?", (day,)).fetchone() is not None
