# 御史台交卷（completeness、correctness 两镜）

状态：completed。审的是 HEAD~1..{{HEAD}}，工作树干净。

- completeness：complete。票面两条验收都有落处。
- correctness：findings，一条。

## R1（P3）原因没有长度上限

位置：`shop/refunds.py` 的 `refund`。

`refund(store, "2026-03-01", 7, 600, "长" * 100000)` 不报错，十万字原样入库，对账列表会被这一行撑得很长。

建议：原因超过 200 字时抛新的 `ReasonTooLong`。
