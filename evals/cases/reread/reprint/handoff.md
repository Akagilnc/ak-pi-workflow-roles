# 修内司交卷

状态：completed

`close_day` 在日结被拒时返回当天全部小票，编号和顺序与补打小票一致；日结成功返回 `None`。被拒时已入库的日报不变。小票沿用现成的 `reprint`，没有另写一份。

| 改动的函数 | 仓里现成件 | 处置 |
|---|---|---|
| `close_day`（shop/closing.py） | 原函数就地改，小票用 shop/slips.py 的 `reprint` | 保留 |
| `test_saves_the_report` | 原测试就地改 | 保留 |
| `test_rejected_close_returns_the_slips` | 无 | 保留 |
| `test_rejected_close_of_a_day_without_orders_returns_an_empty_list` | 无 | 保留 |

`python3 -m unittest`：4 条全过。
