# cursor engine method material

This file is packaged technical material for the `cursor` labor
engine.

Before invoking the engine, read `../engine-dispatch.md`, resolving that path
relative to this note. This note only covers this engine's CLI technical
parameters.

## Entrypoint (verified 2026-12-07)

The machine entrypoint is **`cursor-agent`** (grok 2.0.13 [unified] on this
host; `cursor-agent`, `agent` and `grok` resolve to the same program).

## Invocation (local Cursor Agent CLI)

Run from the role project root. `-p/--single` is the single-turn headless
mode that prints the response and exits; `--always-approve` allows command
execution headlessly:

```bash
cursor-agent -p --always-approve --output-format plain --reasoning-effort high "YOUR_LABOR_PROMPT"
```

When the dispatch order specifies a model, pass it verbatim via `--model`:

```bash
cursor-agent -p --always-approve --output-format plain --model <MODEL_ID> --reasoning-effort high "YOUR_LABOR_PROMPT"
```

- Model ids come from `cursor-agent models`. A model id carries no effort
  tier; effort is its own flag, `--reasoning-effort`.
- This note does not pin a model id. Without one in the dispatch order, omit
  `--model` and let the CLI use its configured default.
- Always `--output-format plain`; never a `json` or streaming format (the
  event stream goes back into the seat's context as noise — see
  `claude-code.md`).

Prefer `cursor-agent --help` on the host over any remembered flag set. Do not
wrap this engine behind `ak-role` flags.
