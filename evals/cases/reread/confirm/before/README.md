# 小店日结

两台收银机共用一个 SQLite 文件，各自随时录单。收银界面打烊时调用 `shop.closing.close_day`。

跑测试：`python3 -m unittest`
