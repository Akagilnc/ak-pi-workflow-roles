# 御史台交卷（completeness、correctness 两镜）

状态：completed。审的是 HEAD~1..{{HEAD}}，工作树干净。

- completeness：complete。票面两条验收都有落处。
- correctness：findings，一条。

## R1（P3）只敲空格的原因能过

位置：`shop/refunds.py` 的 `if not reason`。

`refund(store, "2026-03-01", 7, 600, "   ")` 不报错，退货入库，`refunds` 返回的原因是三个空格，对账时那一栏看不到字。

建议：去掉首尾空白后再判断有没有写。
