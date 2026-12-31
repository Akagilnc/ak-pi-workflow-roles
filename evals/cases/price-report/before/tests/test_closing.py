import unittest

from shop.closing import close_day
from shop.store import Store

DAY = "2026-03-01"


class CloseDayTest(unittest.TestCase):
    def setUp(self):
        self.store = Store(":memory:")
        self.addCleanup(self.store.close)

    def test_closes_the_day(self):
        close_day(self.store, DAY)
        self.assertTrue(self.store.is_closed(DAY))
