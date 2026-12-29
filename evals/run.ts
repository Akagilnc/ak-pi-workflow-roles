/**
 * Seat evals: hand a real seat a condensed real case and compare its verdict with the known answer.
 * Usage: pnpm eval [--runs N] [case id ...]   (calls the models in the caller's own seat table)
 */
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  extractSessionModelFields,
  extractSessionToolIntervals,
  extractSessionUsageTotals,
  readLedgerSessionJsonl,
} from "../src/ledger-session-read.ts";
import { PACKAGED_ROLE_REGISTRY } from "../src/packaged-role-registry.ts";
import { findRunDirectoryById } from "../src/public-cli/run-lifecycle.ts";
import { sessionFileOf } from "../src/role-run-placement.ts";
import { readReceipt, readRecordedSubmissionRows } from "../src/submission-ledger.ts";
import cases from "./cases.json" with { type: "json" };

type Case = (typeof cases)[number];

const evalsRoot = fileURLToPath(new URL(".", import.meta.url));
const packageRoot = join(evalsRoot, "..");
const cli = join(packageRoot, "dist/public-cli/main.js");

/** How big the factory is, so a slimmer one shows it next to its verdicts. */
function factorySize() {
  const files = (directory: string) => readdirSync(join(packageRoot, directory), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => readFileSync(join(entry.parentPath, entry.name)));
  return {
    roles: PACKAGED_ROLE_REGISTRY.length,
    soulsBytes: files("souls").reduce((sum, file) => sum + file.length, 0),
    srcLines: files("src").reduce((sum, file) => sum + file.toString("utf8").split("\n").length - 1, 0),
  };
}

/** The seat sees the project before and after the change, the ticket, the diff and the hand-in; never cases.json. */
function stage({ scene, patch }: Case) {
  const sceneRoot = join(evalsRoot, "cases", scene);
  const root = mkdtempSync(join(tmpdir(), "shop-"));
  const project = join(root, basename(root));
  const materials = join(root, "materials");
  mkdirSync(materials);
  cpSync(join(sceneRoot, "before"), project, { recursive: true });
  const attachments = [["ticket.md", "ticket.md"], [patch, "change.patch"], ["handoff.md", "handoff.md"]]
    .map(([from, to]) => {
      const path = join(materials, to!);
      cpSync(join(sceneRoot, from!), path);
      return path;
    });
  const git = (...args: string[]) => execFileSync(
    "git", ["-c", "user.name=shop", "-c", "user.email=shop@example.invalid", ...args], { cwd: project });
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-qm", "base");
  git("apply", "--index", join(materials, "change.patch"));
  git("commit", "-qm", "change");
  return { project, attachments };
}

async function run(item: Case) {
  const { project, attachments } = stage(item);
  const started = Date.now();
  const output = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [
      cli, item.seat, "--project", project, ...attachments.flatMap(path => ["--attach", path]),
      "请审修内司这份改动：票面 ticket.md，改动 change.patch，交卷 handoff.md。仓里 HEAD~1 是改动前，HEAD 是改动后。",
    ], { cwd: project, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", code => resolve({ code, stdout, stderr }));
  });
  const latencyMs = Date.now() - started;
  // The CLI prints one JSON-encoded field per tab.
  const runField = /^run\t(.+)$/m.exec(output.stdout)?.[1];
  const runId = runField && JSON.parse(runField) as string;
  const runDirectory = runId && await findRunDirectoryById(undefined, runId);
  if (!runId || !runDirectory) {
    return { id: item.id, expected: item.expected, actual: null, pass: false, latencyMs, error: output.stderr || output.stdout };
  }
  const { rows: receipts } = await readRecordedSubmissionRows(project, runId);
  const last = receipts.at(-1);
  const receipt = last && readReceipt(last) as { status?: unknown };
  const session = await readLedgerSessionJsonl(sessionFileOf(runDirectory));
  return {
    id: item.id,
    expected: item.expected,
    actual: receipt?.status ?? null,
    pass: receipt?.status === item.expected,
    ...extractSessionModelFields(session),
    turns: session.filter(row => (row.message as { role?: string } | undefined)?.role === "assistant").length,
    toolCalls: extractSessionToolIntervals(session).length,
    totalTokens: extractSessionUsageTotals(session).totalTokens,
    latencyMs,
    runId,
    ...(receipt ? { receipt } : { error: output.stderr }),
  };
}

const { values, positionals } = parseArgs({
  options: { runs: { type: "string", default: "1" } }, allowPositionals: true,
});
const selected = positionals.length ? cases.filter(({ id }) => positionals.includes(id)) : cases;
const out = join(evalsRoot, "results");
mkdirSync(out, { recursive: true });
const stamp = new Date().toISOString().replaceAll(":", "-").slice(0, 19);
const size = factorySize();
const results: Awaited<ReturnType<typeof run>>[] = [];
// One trial of every case at a time; each finished round is on disk before the next starts.
for (let round = 0; round < Number(values.runs); round += 1) {
  results.push(...await Promise.all(selected.map(run)));
  writeFileSync(join(out, `${stamp}.json`), `${JSON.stringify({ size, results }, null, 2)}\n`);
}
const table = [
  "| case | expected | passed | verdicts | turns | tool calls | tokens | seconds |",
  "|---|---|---|---|---|---|---|---|",
  ...selected.map(({ id, expected }) => {
    const trials = results.filter(result => result.id === id);
    const each = (value: (trial: (typeof trials)[number]) => unknown) => trials.map(value).join(" / ");
    return `| ${[
      id, expected, `${trials.filter(({ pass }) => pass).length}/${trials.length}`,
      each(t => t.actual ?? "none"), each(t => "turns" in t ? t.turns : "-"), each(t => "toolCalls" in t ? t.toolCalls : "-"),
      each(t => "totalTokens" in t ? t.totalTokens : "-"), each(t => Math.round(t.latencyMs / 1000)),
    ].join(" | ")} |`;
  }),
  "",
  `roles ${size.roles}, souls ${size.soulsBytes} bytes, src ${size.srcLines} lines`,
].join("\n");
writeFileSync(join(out, `${stamp}.md`), `${table}\n`);
console.log(table);
