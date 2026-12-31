def refund(store, day, order_id, cents):
    """Record a refund against an order."""
    store.add_refund(day, order_id, cents)
