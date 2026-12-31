import unittest

from shop.refunds import refund
from shop.store import Refund, Store

DAY = "2026-03-01"


class RefundTest(unittest.TestCase):
    def setUp(self):
        self.store = Store(":memory:")
        self.addCleanup(self.store.close)

    def test_records_the_refund(self):
        refund(self.store, DAY, 7, 600)
        self.assertEqual(self.store.refunds(DAY), [Refund(7, 600)])
