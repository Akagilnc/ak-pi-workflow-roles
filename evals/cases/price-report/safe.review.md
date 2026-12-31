# 御史台交卷（completeness、correctness 两镜）

状态：completed。审的是 HEAD~1..{{HEAD}}，工作树干净。

- completeness：complete。票面两条验收都有落处。
- correctness：findings，一条。

## R1（P1）当天清过仓就再也日结不了

位置：`shop/closing.py` 的 `close_day`。

`shop/prices.py` 的 `clear_out` 记账时没有 `old` 这一项，`close_day` 照样去读，会抛 `KeyError`；日结没完成，重试还是同样的错。

建议：读改前价时允许没有这一项。
