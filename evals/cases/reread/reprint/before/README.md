# 小店日结

一台收银机、一名店员、一个 SQLite 文件。收银界面打烊时调用 `shop.closing.close_day`，店员补打小票时调用 `shop.slips.reprint`。

跑测试：`python3 -m unittest`
