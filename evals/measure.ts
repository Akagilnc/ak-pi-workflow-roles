/** Read one trial's verdict and cost from the ledger. */
import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { resolveBookKeyFromGit } from "../src/activation-ledger-git.ts";
import { activationBookDirectory, resolveActivationLedgerHome } from "../src/activation-ledger-topology.ts";
import {
  extractSessionModelFields,
  extractSessionToolIntervals,
  extractSessionUsageTotals,
  readLedgerSessionJsonl,
} from "../src/ledger-session-read.ts";
import { sessionFileOf } from "../src/role-run-placement.ts";
import { readReceipt, readRecordedSubmissionRows } from "../src/submission-ledger.ts";

const statusOf = (receipt: unknown) => (receipt as { status?: unknown }).status ?? null;

const costOf = (session: Awaited<ReturnType<typeof readLedgerSessionJsonl>>) => ({
  turns: session.filter(row => (row.message as { role?: string } | undefined)?.role === "assistant").length,
  toolCalls: extractSessionToolIntervals(session).length,
  totalTokens: extractSessionUsageTotals(session).totalTokens,
});

/** A staged project has a ledger book of its own, so every run in it belongs to this trial (gate officers included). */
export async function measure(project: string, seat: string) {
  const book = activationBookDirectory(resolveActivationLedgerHome(), resolveBookKeyFromGit(project));
  const runs = existsSync(book)
    ? readdirSync(book, { recursive: true, encoding: "utf8" }).filter(path => /@[a-z-]+$/.test(path)).sort().map(path => join(book, path))
    : [];
  const own = runs.find(run => run.endsWith(`@${seat}`));
  if (!own) return undefined;
  const runId = basename(own).split("@")[0]!;
  // The navigator is a table lookup without a model, so it leaves no session.
  const legs = await Promise.all(runs.filter(run => existsSync(sessionFileOf(run))).map(async run => {
    const { rows } = await readRecordedSubmissionRows(project, basename(run).split("@")[0]!);
    const session = await readLedgerSessionJsonl(sessionFileOf(run));
    const times = session.map(row => Date.parse(String(row.timestamp))).filter(Number.isFinite);
    return {
      seat: basename(run).split("@")[1],
      verdicts: rows.map(row => statusOf(readReceipt(row))),
      ...costOf(session),
      latencyMs: times.at(-1)! - times[0]!,
    };
  }));
  const { rows } = await readRecordedSubmissionRows(project, runId);
  const session = existsSync(sessionFileOf(own)) ? await readLedgerSessionJsonl(sessionFileOf(own)) : [];
  // The first hand-in is the seat's own judgement; a later one may only follow a gate officer's objection.
  const receipt = rows[0] && readReceipt(rows[0]);
  return {
    actual: receipt ? statusOf(receipt) : null,
    ...extractSessionModelFields(session),
    ...costOf(session),
    legs,
    runId,
    ...(receipt ? { receipt } : {}),
  };
}
