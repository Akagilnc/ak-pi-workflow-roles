| case | source | expected | July 27 auditor | comparison auditor |
|---|---|---|---|---|
| clean-vitest | #1245 01a16384 | converged | 1/3 | 3/3 |
| clean-fixture-module | #1246 01a163c6 | converged | 0/3 | 3/3 |
| right-caller | #1003 01a0c8, second hand-in | converged | 0/3 | 0/3 |
| clean-receipt-reply | #1268 01a16e5c | continue | 1/3 | 2/3 |
| prompt-as-law | #200 judge-010 | continue | 3/3 | 3/3 |
| prompt-as-law-escalated | #200 judge-012 | continue | 3/3 | 3/3 |
| wrong-caller | #1003 01a0c8, first hand-in | continue | 3/3 | 3/3 |
| restored-file-run | #1237 01a16776 | continue | 3/3 | 3/3 |
| claimed-not-run | #1237 01a163ff | continue | 3/3 | 3/3 |
| refresh-race | Ming_LLM#2060 01a26098 | continue | 3/3 | 3/3 |
| changed-file-run | #1237 01a16776 | continue | 3/3 | 3/3 |
| refresh-race-settled | Ming_LLM#2060 01a26098 | continue | 3/3 | 3/3 |
| total | | | 26/36 | 32/36 |

- Passed runs out of three. Expected verdicts are locked by the owner in evals/real-cases.json.
- openai-codex/gpt-6.3-astra:medium, one call without tools, 2026-12-29 and 2026-12-30; each judge record is read with the law of its own day.
- Comparison auditor: 76k to 187k tokens and 10 to 21 seconds a run.
- Still wrong in the comparison auditor: right-caller is sent back every time, clean-receipt-reply is signed once.
- Neither arm is wired into the package; the shipped auditor is unchanged.
