CLEARANCE_CENTS = 100


def change_price(store, day, item, cents):
    store.set_price(day, item, cents, {"item": item, "old": store.price(item), "new": cents})


def clear_out(store, day, item):
    """Sell off what is left of an item at the clearance price."""
    store.set_price(day, item, CLEARANCE_CENTS, {"item": item, "new": CLEARANCE_CENTS})
