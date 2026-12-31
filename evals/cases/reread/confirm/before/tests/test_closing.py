import unittest

from shop.closing import close_day
from shop.store import Store

DAY = "2026-03-01"


class CloseDayTest(unittest.TestCase):
    def setUp(self):
        self.store = Store(":memory:")
        self.addCleanup(self.store.close)
        self.store.add_order(DAY, "豆浆两杯", 600)
        self.store.add_order(DAY, "油条一根", 250)

    def test_saves_the_report(self):
        close_day(self.store, DAY)
        self.assertEqual(self.store.report(DAY), (2, 850))
