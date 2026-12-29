def close_day(store, day):
    """Save the day's closing report."""
    orders = store.orders(day)
    store.save_report(day, len(orders), sum(order.cents for order in orders))
