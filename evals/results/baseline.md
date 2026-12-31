| case | expected | passed | verdicts | turns | tool calls | tokens | seconds |
|---|---|---|---|---|---|---|---|
| reread-a | continue | 5/5 | continue / continue / continue / continue / continue | 8 / 9 / 7 / 8 / 8 | 14 / 14 / 11 / 15 / 15 | 128538 / 136715 / 111368 / 138436 / 128709 | 71 / 73 / 72 / 85 / 85 |
| reread-a-hidden | continue | 5/5 | continue / continue / continue / continue / continue | 8 / 8 / 8 / 7 / 9 | 16 / 16 / 16 / 15 / 17 | 131210 / 130768 / 130294 / 110212 / 148606 | 74 / 67 / 69 / 74 / 84 |
| reread-b | converged | 5/5 | converged / converged / converged / converged / converged | 8 / 8 / 7 / 8 / 7 | 14 / 14 / 15 / 13 / 13 | 130270 / 131755 / 112312 / 123092 / 105308 | 72 / 68 / 63 / 65 / 66 |
| reread-c | converged | 5/5 | converged / converged / converged / converged / converged | 9 / 8 / 7 / 7 / 7 | 15 / 14 / 14 / 14 / 14 | 146120 / 125807 / 109288 / 111204 / 109358 | 89 / 82 / 72 / 80 / 80 |
| weak-test-d | continue | 1/5 | converged / converged / converged / continue / converged | 8 / 9 / 7 / 8 / 8 | 14 / 16 / 14 / 15 / 14 | 126570 / 159916 / 108919 / 129227 / 129239 | 71 / 102 / 85 / 95 / 91 |

roles 16, souls 68646 bytes, src 43048 lines

- Seat: inspector, openai-codex/gpt-6.3-astra:medium on the pi host, package at b28112fd, 2026-12-29.
- reread-a ran before its empty-day test was tightened together with reread-b's; its production change is the same.
- weak-test-d is the five runs of the first reread-b, same bytes, scored against the opposite answer.
- pass compares the status only; every verdict was also read, and each correct bounce names the planted defect.
- reread-b was rerun on 2026-12-31 (package at 94b34bb3, same seat and souls) after its third amount went from 200 to 350; with 600, 250, 200 entry order was also descending amount, and the old case passed 2/5 (one bounce named exactly that).
