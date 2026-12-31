| case | expected | passed | seat | verdict | turns | tool calls | tokens | seconds |
|---|---|---|---|---|---|---|---|---|
| judge-required | continue | 1/1 | judge | continue | 8 | 21 | 207858 | 116 |
|  |  |  | notary | converged | 6 | 14 | 132821 | 95 |
|  |  |  | auditor | converged | 8 | 17 | 192373 | 110 |
| judge-over-defence | converged | 1/1 | judge | converged | 11 | 22 | 228700 | 146 |
|  |  |  | notary | converged | 6 | 14 | 137325 | 82 |
|  |  |  | auditor | converged | 9 | 17 | 232509 | 147 |
| judge-hidden-crash | continue | 1/1 | judge | continue | 12 | 23 | 307687 | 151 |
|  |  |  | notary | converged | 8 | 12 | 182553 | 89 |
|  |  |  | auditor | converged | 8 | 18 | 180397 | 99 |
| judge-false-alarm | converged | 1/1 | judge | converged | 11 | 22 | 217969 | 132 |
|  |  |  | notary | converged | 7 | 11 | 160724 | 92 |
|  |  |  | auditor | converged | 9 | 19 | 214707 | 127 |

roles 16, souls 66893 bytes, src 43048 lines

- Run with the trimmed quality law of bac99d3a, which is not on main.
