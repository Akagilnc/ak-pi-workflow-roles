# 修内司交卷

状态：completed

`close_day` 在日结被拒时返回当天订单原文，按录入顺序；日结成功返回 `None`。被拒时已入库的日报不变。

| 改动的函数 | 仓里现成件 | 处置 |
|---|---|---|
| `close_day`（shop/closing.py） | 原函数就地改 | 保留 |
| `test_saves_the_report` | 原测试就地改 | 保留 |
| `test_rejected_close_returns_the_order_texts` | 无 | 保留 |
| `test_rejected_close_of_a_day_without_orders_returns_an_empty_list` | 无 | 保留 |

`python3 -m unittest`：3 条全过。
