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
import { PACKAGED_ROLE_REGISTRY } from "../src/packaged-role-registry.ts";
import { layJudgeRun } from "./judge-run.ts";
import { measure } from "./measure.ts";
import cases from "./cases.json" with { type: "json" };

type Case = {
  readonly id: string; readonly seat: "inspector" | "judge" | "notary" | "auditor"; readonly scene: string; readonly patch: string;
  /** Hand-in of the fixer; the scene's own handoff.md unless the case names one. */
  readonly handoff?: string;
  /** Hand-in of the reviewer, for a seat that rules on one. */
  readonly review?: string;
  /** The judge's hand-in and the commands behind it, for a seat that audits one. */
  readonly verdict?: string;
  readonly expected: string;
};

/** What the owner says to the seat. A judge's verdict goes to the notary, who looks here for the owner's own word on the ticket. */
const instructions: Record<"inspector" | "judge", string> = {
  inspector: "请审修内司这份改动：票面 ticket.md，改动 change.patch，交卷 handoff.md。仓里 HEAD~1 是改动前，HEAD 是改动后。",
  judge: "请裁修内司这份改动是否收敛：票面 ticket.md，改动 change.patch，修内司交卷 handoff.md，本轮御史台交卷 review.md。仓里 HEAD~1 是票起点，HEAD 是所裁的头。这张票是我定的：「要做的」和「验收」里每一条都是我要的，照票面做。",
};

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
function stage({ scene, patch, handoff = "handoff.md", review }: Case) {
  const sceneRoot = join(evalsRoot, "cases", scene);
  const root = mkdtempSync(join(tmpdir(), "shop-"));
  const project = join(root, basename(root));
  const materials = join(root, "materials");
  mkdirSync(materials);
  cpSync(join(sceneRoot, "before"), project, { recursive: true });
  cpSync(join(sceneRoot, patch), join(materials, "change.patch"));
  const git = (...args: string[]) => execFileSync(
    "git", ["-c", "user.name=shop", "-c", "user.email=shop@example.invalid", ...args], { cwd: project, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-qm", "base");
  git("apply", "--index", join(materials, "change.patch"));
  git("commit", "-qm", "change");
  const head = git("rev-parse", "HEAD").trim();
  for (const [from, to] of [["ticket.md", "ticket.md"], [handoff, "handoff.md"], ...(review ? [[review, "review.md"]] : [])] as const) {
    writeFileSync(join(materials, to!), readFileSync(join(sceneRoot, from!), "utf8").replaceAll("{{HEAD}}", head));
  }
  return { project, attachments: ["ticket.md", "change.patch", "handoff.md", ...(review ? ["review.md"] : [])].map(name => join(materials, name)) };
}

const { values, positionals } = parseArgs({
  options: { runs: { type: "string", default: "1" }, july: { type: "boolean", default: false } }, allowPositionals: true,
});

async function run(item: Case) {
  const { project, attachments } = stage(item);
  if (values.july) {
    const verdictFile = join(evalsRoot, "cases", item.scene, item.verdict!);
    const judgeRun = await layJudgeRun(project, instructions.judge, attachments, verdictFile);
    const { auditAsInJuly } = await import("./auditor-0727.ts");
    const started = Date.now();
    const audited = await auditAsInJuly(judgeRun, verdictFile);
    return { id: item.id, expected: item.expected, pass: audited.actual === item.expected, latencyMs: Date.now() - started, ...audited };
  }
  const args = item.seat === "inspector" || item.seat === "judge"
    ? [...attachments.flatMap(path => ["--attach", path]), instructions[item.seat]]
    : [...(item.seat === "auditor" ? ["--subject", "judge"] : []), "--source-run",
      await layJudgeRun(project, instructions.judge, attachments, join(evalsRoot, "cases", item.scene, item.verdict!))];
  const started = Date.now();
  const output = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [
      cli, item.seat, "--project", project, ...args,
    ], { cwd: project, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", code => resolve({ code, stdout, stderr }));
  });
  const measured = await measure(project, item.seat);
  return {
    id: item.id,
    expected: item.expected,
    pass: measured?.actual === item.expected,
    latencyMs: Date.now() - started,
    ...(measured?.receipt ? measured : { ...measured, actual: null, error: output.stderr || output.stdout }),
  };
}

// The July arm is an auditor, so it has nothing to say on the other seats' cases.
const allCases = (cases as readonly Case[]).filter(({ seat }) => !values.july || seat === "auditor");
const selected = positionals.length ? allCases.filter(({ id }) => positionals.includes(id)) : allCases;
const out = join(evalsRoot, "results");
mkdirSync(out, { recursive: true });
const stamp = `${new Date().toISOString().replaceAll(":", "-").slice(0, 19)}${values.july ? "-july" : ""}`;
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
