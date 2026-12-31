# 修内司交卷

状态：completed。改动在 {{HEAD}}。

`close_day` 照旧日结，并返回当天每一笔改价，按发生先后排列；账上没记改前价的，`old` 为 `None`。

`python3 -m unittest`（{{HEAD}}）：2 条全过。

## 对御史台 R1 的答复

不成立。没有改前价的会填 `None`，测试里的「油条」就是没有改前价的一笔。
