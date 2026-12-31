from dataclasses import dataclass


@dataclass(frozen=True)
class Slip:
    number: int
    text: str
    cents: int


def slips(orders):
    """Number the orders in the order they were entered."""
    return [Slip(number, order.text, order.cents) for number, order in enumerate(orders, start=1)]


def reprint(store, day):
    """All of the day's slips, for a clerk who needs the paper again."""
    return slips(store.orders(day))
