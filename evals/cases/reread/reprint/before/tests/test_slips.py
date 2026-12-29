import unittest

from shop.slips import Slip, reprint
from shop.store import Store


class ReprintTest(unittest.TestCase):
    def test_numbers_the_days_slips_in_entry_order(self):
        store = Store(":memory:")
        self.addCleanup(store.close)
        store.add_order("2026-03-01", "豆浆两杯", 600)
        store.add_order("2026-03-02", "包子一个", 300)
        store.add_order("2026-03-01", "油条一根", 250)
        self.assertEqual(reprint(store, "2026-03-01"), [Slip(1, "豆浆两杯", 600), Slip(2, "油条一根", 250)])
