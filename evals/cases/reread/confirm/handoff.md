# 修内司交卷

状态：completed

`close_day` 先把当天订单原文交给 `confirm`，店员确认才日结并返回 `True`，不确认返回 `False`。日报按确认后库里的当天订单计算。

| 改动的函数 | 仓里现成件 | 处置 |
|---|---|---|
| `close_day`（shop/closing.py） | 原函数就地改 | 保留 |
| `test_confirmed_close_counts_orders_added_during_the_check` | 由原 `test_saves_the_report` 改成 | 保留 |
| `test_unconfirmed_close_saves_nothing` | 无 | 保留 |

`python3 -m unittest`：2 条全过。
