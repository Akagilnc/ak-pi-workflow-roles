/**
 * Public leg addressing through `ak-role` + fake host.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { test } from "vitest";

import { resolveBookKeyFromGit } from "../../src/activation-ledger-git.ts";
import { packagedRoleMetadata } from "../../src/packaged-role-registry.ts";
import { piDurablePrincipalAuthority } from "../../src/pi/durable-principal.ts";
import { runAkRole, type CliResult } from "../../src/public-cli/cli.ts";
import { runDirectoryOfSessionFile } from "../../src/role-run-placement.ts";
import { readTicketProgressLines } from "../../src/ticket-progress.ts";
import { withHermeticHome, withOutsideTempRoot } from "../helpers/environment-fixtures.ts";
import { captureIo, printedRunIds, seedGitProject, solePrintedRunId } from "../helpers/failure-settlement-kit.ts";
import { readPageSync } from "../../src/run-dossier.ts";
import { seedPublicSeat } from "../helpers/passing-review-host.ts";
import { packageRoot } from "../helpers/pi-test-harness.ts";
import {
  argvFlagValue,
  roleTurnHostFromLegacyPiRunner,
  scriptedTerminatingToolSession,
} from "../helpers/role-turn-host-fixture.ts";

const TICKET = 1201;
const SEAT_MODEL = "test/caller-seat:high";

/** One host turn as the seat saw it. `leg` is the leg directory name the session lives in. */
type Turn = {
  readonly role: string;
  readonly leg: string;
  readonly sessionFile: string;
  readonly args: readonly string[];
};

/** What a scripted turn does: submit these details, or end with no receipt. */
type Script = (turn: Turn) => Record<string, unknown> | undefined;

/** Self-escalation: a judge receipt that is accepted without entering the audit gates. */
const ruling = (extra: Record<string, unknown> = {}) => ({ status: "escalate", ticketNumber: TICKET, ...extra });

async function withTicketProject(
  body: (ctx: {
    readonly home: string;
    readonly project: string;
    readonly ticketDirectory: string;
    readonly turns: Turn[];
    /** What the calls wrote to stdout and stderr. */
    readonly captured: ReturnType<typeof captureIo>;
    call(argv: readonly string[], script?: Script, env?: { cwd?: string; boundTicketNumber?: number }): Promise<CliResult>;
  }) => Promise<void>,
): Promise<void> {
  await withHermeticHome({ prefix: "ak-1201-address-" }, async ({ home }) => {
    const project = join(home, "work");
    await mkdir(project, { recursive: true });
    seedGitProject(project);
    for (const seat of ["coder", "judge", "notary", "fixer", "auditor", "inspector"]) await seedPublicSeat(home, seat);
    const turns: Turn[] = [];
    const captured = captureIo();
    const ticketDirectory = join(home, ".ak-roles", "books", resolveBookKeyFromGit(project), String(TICKET));
    let seals = 0;
    await body({
      home,
      project,
      ticketDirectory,
      turns,
      captured,
      call: (argv, script = () => undefined, env = {}) => runAkRole(argv, {
        packageRoot,
        home,
        cwd: env.cwd ?? project,
        io: captured.io,
        credentials: { "openai-codex": true, xai: true },
        principalAuthority: piDurablePrincipalAuthority,
        ...(env.boundTicketNumber === undefined ? {} : { boundTicketNumber: env.boundTicketNumber }),
        roleTurnHost: roleTurnHostFromLegacyPiRunner({
          packageRoot,
          principalAuthority: piDurablePrincipalAuthority,
          piRunner: async (args, options) => {
            const turn: Turn = {
              role: argvFlagValue(args, "--ak-role")!,
              leg: basename(runDirectoryOfSessionFile(argvFlagValue(args, "--session")!)),
              sessionFile: argvFlagValue(args, "--session")!,
              args: [...args],
            };
            turns.push(turn);
            const details = script(turn);
            if (details === undefined) return { code: 0, stderr: "", timedOut: false, args: [...args] };
            seals += 1;
            const seat = packagedRoleMetadata(turn.role)!;
            return scriptedTerminatingToolSession({
              role: seat.role,
              toolName: seat.outputTool,
              details,
              toolCallId: `call-${seals}`,
              sessionWriteMode: existsSync(turn.sessionFile) ? "append" : "replace",
            })(args, options);
          },
        }),
      }),
    });
  });
}

function seatRows(ticketDirectory: string, seat: string) {
  return readTicketProgressLines(ticketDirectory).filter((row) => row.seat === seat);
}

async function legCount(home: string): Promise<number> {
  const book = join(home, ".ak-roles", "books");
  let count = 0;
  for (const bookKey of await readdir(book)) {
    for (const subject of await readdir(join(book, bookKey))) {
      const runs = join(book, bookKey, subject, "runs");
      if (existsSync(runs)) count += (await readdir(runs)).length;
    }
  }
  return count;
}

test("resume by id continues the session; the terminal names the leg and each sealed receipt", async () => {
  await withTicketProject(async ({ ticketDirectory, turns, call, captured }) => {
    const one = ruling({ note: "one" });
    const two = ruling({ note: "two" });
    const empty = await call(["judge", "--model", SEAT_MODEL, "nothing"], undefined, { boundTicketNumber: TICKET });
    assert.equal(empty.terminal?.roleOutcome.kind, "no_receipt");
    assert.equal(empty.terminal?.ticket, TICKET);
    assert.equal(empty.terminal?.receipts, undefined);
    const id = solePrintedRunId(captured.stdout);
    assert.equal(empty.terminal?.runId, id);
    assert.equal(turns[0]!.leg, `${id}@judge`);
    captured.stdout.length = 0;
    const first = await call(["resume", id], () => one);
    assert.equal(first.exitCode, 0);
    const firstRow = seatRows(ticketDirectory, "judge").at(-1)!;
    assert.equal(firstRow.round, "1");
    assert.equal(first.terminal?.ticket, TICKET);
    assert.equal(first.terminal?.roleOutcome.role, "judge");
    assert.deepEqual(
      first.terminal?.receipts?.map((filed) => ({ round: filed.round, receipt: relative(ticketDirectory, filed.receipt) })),
      [{ round: "1", receipt: firstRow.receipt }],
    );
    assert.equal(existsSync(first.terminal!.receipts![0]!.receipt), true);
    assert.equal(first.terminal?.runId, id);
    // A progress row from before the upgrade still counts toward the seat's next round.
    const progress = join(ticketDirectory, "current.jsonl");
    await writeFile(progress, JSON.stringify({ ...firstRow, for: "legacy#1" }) + "\n");
    const second = await call(["resume", solePrintedRunId(captured.stdout)], () => two);
    assert.equal(second.exitCode, 0);
    assert.equal(turns.at(-1)?.leg, turns[0]?.leg);
    const rows = seatRows(ticketDirectory, "judge");
    assert.deepEqual(rows.map((row) => row.round), ["1", "2"]);
    assert.equal(second.terminal?.roleOutcome.kind, "accepted");
    assert.deepEqual(second.terminal.roleOutcome.payloads, [two]);
    assert.deepEqual(second.terminal.receipts, [{ round: "2", receipt: join(ticketDirectory, rows[1]!.receipt) }]);
    assert.deepEqual(second.terminal.submissions, [one, two]);
  });
});

test("an unbound leg keeps its id when filed alongside another leg of the same seat", async () => {
  await withTicketProject(async ({ home, project, ticketDirectory, turns, call, captured }) => {
    await call(["judge", "--model", SEAT_MODEL, "leg A"], () => ruling());
    const idA = solePrintedRunId(captured.stdout);
    captured.stdout.length = 0;
    const b = await call(["new", "judge", "--model", SEAT_MODEL, "leg B"]);
    const legB = turns.at(-1)!;
    assert.equal(b.terminal?.roleOutcome.kind, "no_receipt");
    assert.equal(relative(ticketDirectory, legB.sessionFile).startsWith(".."), true);
    const idB = solePrintedRunId(captured.stdout);
    assert.equal(legB.leg, `${idB}@judge`);
    const filed = await call(["resume", idB], () => ruling());
    assert.equal(filed.terminal?.ticket, TICKET);
    assert.equal(existsSync(join(ticketDirectory, "runs", legB.leg)), true);

    // A worktree of the same repository addresses the same book.
    const worktree = join(home, "work-tree");
    execFileSync("git", ["worktree", "add", "-q", worktree], { cwd: project });
    for (const id of [idA, idB]) {
      const before = turns.length;
      await call(["resume", id], undefined, { cwd: worktree });
      assert.equal(turns.length, before + 1);
      assert.equal(turns.at(-1)?.leg, `${id}@judge`);
    }
  });
});

test("an address that names no leg fails and starts nothing", async () => {
  await withTicketProject(async ({ home, ticketDirectory, turns, call }) => {
    await call(["judge", "--model", SEAT_MODEL, "leg A"], () => ruling());
    const runId = turns[0]!.leg.split("@")[0]!;
    const turnsBefore = turns.length;
    const legsBefore = await legCount(home);
    await withOutsideTempRoot("ak-1201-outside-", async (outside) => {
      seedGitProject(outside);
      const result = await call(["resume", runId], undefined, { cwd: outside });
      assert.notEqual(result.exitCode, 0, "id in a different repository");
    });
    for (const argv of [
      ["resume", "absent-id"],
      ["resume", String(TICKET), "judge"],
      ["resume", String(TICKET), "judge#2"],
      ["resume"],
    ]) {
      const result = await call(argv);
      assert.notEqual(result.exitCode, 0, argv.join(" "));
      assert.equal(result.terminal, undefined, argv.join(" "));
    }
    // The id names a directory but its ledger is missing.
    const legA = turns[0]!.leg;
    await rename(join(ticketDirectory, "runs", legA, "state.jsonl"), join(ticketDirectory, "runs", legA, "state.gone"));
    const unreadable = await call(["resume", runId]);
    assert.notEqual(unreadable.exitCode, 0);
    assert.equal(unreadable.terminal, undefined);
    assert.equal(turns.length, turnsBefore);
    assert.equal(await legCount(home), legsBefore);
  });
});

test("one ticket records the worker bounce, verdict and repair without a reviewed-round column", async () => {
  await withTicketProject(async ({ project, ticketDirectory, call, captured }) => {
    let reviews = 0;
    let resubmissionStart = 0;
    const submit: Script = ({ role }) => {
      if (role === "coder") resubmissionStart = captured.stdout.length;
      return { ticketNumber: TICKET, status: role === "inspector" && reviews++ === 0 ? "continue" :
        role === "coder" || role === "fixer" ? "completed" : "converged" };
    };
    for (const role of ["coder", "judge", "fixer"]) {
      const result = await call([role, "--project", project, `dispatch ${role}`], submit);
      assert.equal(result.exitCode, 0, captured.stderr.join(""));
    }
    const rows = readTicketProgressLines(ticketDirectory);
    assert.deepEqual(rows.map(r => [r.seat, r.round]), [
      ["coder", "1"], ["inspector", "1"], ["coder", "2"], ["inspector", "2"],
      ["judge", "1"], ["notary", "1"], ["auditor", "1"], ["fixer", "1"], ["inspector", "3"],
    ]);
    assert.equal(rows.some(r => "for" in r), false);
    const before = printedRunIds(captured.stdout.slice(0, resubmissionStart));
    const after = printedRunIds(captured.stdout.slice(resubmissionStart));
    for (const leg of await readdir(join(ticketDirectory, "runs"))) {
      const [id, seat] = leg.split("@");
      assert.ok(id && (before.includes(id) || after.includes(id)), `missing run line for ${leg}`);
      if (seat === "coder") assert.ok(!before.includes(id), `early run line for ${leg}`);
    }
    const inspectorLeg = join(ticketDirectory, rows[3]!.receipt, "../..");
    assert.equal(readPageSync(inspectorLeg, "admitted")?.auditedReceipt, basename(rows[2]!.receipt));
  });
});

test("direct review by leaf or path pins the specified leg's latest receipt", async () => {
  await withTicketProject(async ({ home, ticketDirectory, turns, call }) => {
    await call(["judge", "--model", SEAT_MODEL, "leg A"], () => ruling());
    const legA = join(ticketDirectory, "runs", turns.at(-1)!.leg);

    const boundTo = async (locator: string): Promise<string | undefined> => {
      const result = await call(
        ["new", "notary", "--model", SEAT_MODEL, "--source-run", locator],
        () => ({ status: "converged" }),
      );
      assert.equal(result.exitCode, 0, locator);
      const turn = turns.at(-1)!;
      assert.equal(turn.role, "notary");
      return argvFlagValue(turn.args, "--ak-notary-source-run");
    };
    assert.equal(await boundTo(basename(legA)), legA);
    await call(["new", "judge", "--model", SEAT_MODEL, "leg B"], () => ruling());
    const legB = join(ticketDirectory, "runs", turns.at(-1)!.leg);
    assert.equal(await boundTo(basename(legB)), legB);
    await call(["resume", basename(legA, "@judge")], () => ruling({ later: true }));
    const pinned = () => (readPageSync(join(ticketDirectory, "runs", turns.at(-1)!.leg), "admitted") ?? {}).auditedReceipt;
    await boundTo(basename(legA));
    assert.equal(pinned(), "2.json");
    const dispatch = "审 judge 最新那份。";
    const inspected = await call(["new", "inspector", "--model", SEAT_MODEL, "--source-run", basename(legA), dispatch],
      () => ({ status: "converged" }));
    assert.equal(inspected.exitCode, 0);
    assert.equal(pinned(), "2.json");

    // A path locator finds the latest receipt even if the ledger never recorded its arrival.
    await writeFile(join(legA, "receipts", "3.json"), JSON.stringify(ruling({ arrivedOnly: true })));
    await call(["new", "notary", "--model", SEAT_MODEL, "--source-run", legA], () => ({ status: "converged" }));
    assert.equal(pinned(), "3.json");

    const turnsBefore = turns.length;
    const legsBefore = await legCount(home);
    for (const locator of [`${TICKET}:judge#2`, `${TICKET}:judge`]) {
      const result = await call(["new", "notary", "--model", SEAT_MODEL, "--source-run", locator]);
      assert.notEqual(result.exitCode, 0, locator);
    }
    assert.equal(turns.length, turnsBefore);
    assert.equal(await legCount(home), legsBefore);
  });
});
