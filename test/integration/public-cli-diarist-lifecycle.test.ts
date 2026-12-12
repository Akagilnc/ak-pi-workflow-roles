/** `ak-role diarist` status reask, ticket placement and in-call recovery. */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";

import { resolveActivationLedgerHome } from "../../src/activation-ledger-topology.ts";
import { resolveBookKeyFromGit } from "../../src/activation-ledger-git.ts";
import { piDurablePrincipalAuthority } from "../../src/pi/durable-principal.ts";
import { runAkRole } from "../../src/public-cli/cli.ts";
import { roleRunPlacement, sessionFileOf } from "../../src/role-run-placement.ts";
import { readPageSync } from "../../src/run-dossier.ts";
import { readReceipt, readRecordedSubmissionRows } from "../../src/submission-ledger.ts";
import { resolveTicketProvenanceVolume } from "../../src/ticket-provenance.ts";
import { diaristEnvelopeRunner, immutablePrincipalAuthority, TICKET } from "../helpers/diarist-envelope-fixture.ts";
import { withTempHome } from "../helpers/environment-fixtures.ts";
import { captureIo, seedGitProject } from "../helpers/failure-settlement-kit.ts";
import { packageRoot } from "../helpers/pi-test-harness.ts";
import {
  roleTurnHostFromLegacyPiRunner,
  roleTurnHostFromStructuredOutputRounds,
} from "../helpers/role-turn-host-fixture.ts";
import { submittedParams, statePayloads, terminalBodyAt } from "../helpers/run-dossier-fixture.ts";
import { payloadStatusSequence } from "../helpers/terminal-payload.ts";

test("public diarist accepts unreadable status before routing it back, and escalation skips bounds", async () => {
  await withTempHome(async (home) => {
    const project = join(home, "project");
    await mkdir(project, { recursive: true });
    seedGitProject(project);
    const runId = "01a0diar00-0000-7000-8000-0000000000c1";
    const unreadable = {
      status: { value: "completed" },
      ticketNumber: TICKET,
      sessions: [],
    };
    const corrected = {
      status: "escalate",
      reason: "无法辨认本庭对象",
      sessions: [{}],
    };
    const roleTurnHost = roleTurnHostFromStructuredOutputRounds({
      packageRoot,
      principalAuthority: immutablePrincipalAuthority,
      submissions: [unreadable, corrected],
    });

    const { io, stdout } = captureIo();
    const result = await runAkRole(
      ["diarist", "--model", "test/caller-seat:high", "--project", project, `整理 #${TICKET} 起居录`],
      {
        home,
        packageRoot,
        cwd: project,
        io,
        createRunId: () => runId,
        principalAuthority: immutablePrincipalAuthority,
        roleTurnHost,
      },
    );

    assert.equal(result.exitCode, 0, stdout.join("") || "diarist did not settle");
    assert.equal(result.terminal?.roleOutcome.kind, "accepted");
    assert.deepEqual(payloadStatusSequence(result.terminal!.roleOutcome), ["escalate"]);
    const { rows: submissions } = await readRecordedSubmissionRows(project, runId, home);
    assert.deepEqual(submissions.map(row => ({ kind: row.kind, accepted: readReceipt(row) })), [
      { kind: "accepted", accepted: unreadable },
      { kind: "accepted", accepted: corrected },
    ]);
  });
});

test("ak-role diarist true-unbound records its dialogue under unbound", async () => {
  await withTempHome(async (home) => {
    const project = join(home, "project");
    await mkdir(project, { recursive: true });
    seedGitProject(project);
    const sessionPath = join(home, ".claude", "projects", "unbound", "session.jsonl");
    await mkdir(join(sessionPath, ".."), { recursive: true });
    await writeFile(sessionPath, `${JSON.stringify({ type: "user", uuid: "unbound-owner", message: { role: "user", content: "先拟票" }, origin: { kind: "human" } })}\n`, "utf8");

    const runId = "01a0diar00-0000-7000-8000-000000000002";
    const { io, stdout } = captureIo();
    const result = await runAkRole(
      [
        "diarist",
        "--model",
        "test/caller-seat:high",
        "--project",
        project,
        "整理这份方案的依据",
      ],
      {
        home,
        packageRoot,
        cwd: project,
        io,
        createRunId: () => runId,
        roleTurnHost: roleTurnHostFromLegacyPiRunner({
          packageRoot,
          principalAuthority: piDurablePrincipalAuthority,
          piRunner: diaristEnvelopeRunner({
            status: "completed",
            ticketNumber: null,
            sessions: [{ path: sessionPath, ranges: [{ from: { line: 1 }, to: { line: 1 } }] }],
          }),
        }),
      },
    );

    assert.equal(result.exitCode, 0, stdout.join("") || "true-unbound failed");
    assert.equal(result.terminal?.roleOutcome.kind, "accepted");
    const facts = (
      result.terminal?.roleOutcome as {
        decisiveFacts?: { ticketNumber?: unknown; sitian?: unknown };
      }
    ).decisiveFacts;
    assert.equal(facts?.ticketNumber ?? null, null);
    const bookKey = resolveBookKeyFromGit(project);
    const unboundRun = join(home, ".ak-roles", "books", bookKey, "unbound", "runs", `${runId}@diarist`);
    assert.equal(existsSync(join(unboundRun, "records.jsonl")), false, "true-unbound must not mint run/records.jsonl");
    const historyRows = (await readFile(join(unboundRun, "state.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row));
    const diary = historyRows.find((row) => row?.kind === "ticket-provenance");
    assert.equal(diary?.sessionParent, undefined);
    assert.equal(diary?.payload?.lines?.[0]?.speaker, "owner");

    // Ticket dir stays unminted until a typed ticket bind.
    const sample = resolveTicketProvenanceVolume(1, project, home);
    assert.equal(existsSync(sample.recordFile), false);
    assert.equal(
      existsSync(sample.volumeDir),
      false,
      `true-unbound must not mint ticket dir ${sample.volumeDir}`,
    );
  });
});

test("pre-bound diarist preserves its receipt without code-side reassignment", async () => {
  for (const assertedTicket of [null, TICKET + 1]) {
    await withTempHome(async (home) => {
      const project = join(home, "project");
      await mkdir(project, { recursive: true });
      seedGitProject(project);
      const sessionPath = join(home, ".claude", "projects", "bound-assertion", "session.jsonl");
      await mkdir(join(sessionPath, ".."), { recursive: true });
      await writeFile(sessionPath, `${JSON.stringify({ type: "user", uuid: "bound-assertion-owner", message: { role: "user", content: "续录" }, origin: { kind: "human" } })}\n`, "utf8");
      const result = await runAkRole(["diarist", "--model", "test/caller-seat:high", "--project", project, "续录"], {
        home, packageRoot, cwd: project, io: captureIo().io,
        boundTicketNumber: TICKET,
        createRunId: () => "01a0diar00-0000-7000-8000-0000000000b1",
        roleTurnHost: roleTurnHostFromLegacyPiRunner({
          packageRoot,
          principalAuthority: piDurablePrincipalAuthority,
          piRunner: diaristEnvelopeRunner({ status: "completed", ticketNumber: assertedTicket,
            sessions: [{ path: sessionPath, ranges: [{ from: { line: 1 }, to: { line: 1 } }] }],
          }),
        }),
      });
      assert.equal(result.exitCode, 0);
      assert.equal(existsSync(resolveTicketProvenanceVolume(TICKET, project, home).recordFile), false);
      const runDir = join(home, ".ak-roles", "books", resolveBookKeyFromGit(project), String(TICKET), "runs", "01a0diar00-0000-7000-8000-0000000000b1@diarist");
      const { rows: submissions } = await readRecordedSubmissionRows(project, "01a0diar00-0000-7000-8000-0000000000b1", home);
      assert.equal((readReceipt(submissions.at(-1)!) as { ticketNumber?: unknown })?.ticketNumber, assertedTicket);
      const admitted = (readPageSync(runDir, "admitted") ?? {});
      assert.equal(admitted.ticketNumber, TICKET);
    });
  }
});

/**
 * Host turn already started + the receipt naming the ticket already sealed,
 * then the turn fails: the run relocates under the ticket before auto-resume,
 * whose next host request must use that current durable location.
 */
test("ak-role diarist auto-resume uses the relocated board-bound run", async () => {
  await withTempHome(async (home) => {
    const project = join(home, "project");
    await mkdir(project, { recursive: true });
    seedGitProject(project);
    // Temp-home config only — never the real seat table. One retry crosses the
    // post-turn relocate seam in the same public invocation.
    await mkdir(join(home, ".ak-roles"), { recursive: true });
    await writeFile(
      join(home, ".ak-roles", "public-cli.json"),
      `${JSON.stringify({ autoResumeLimit: 1 }, null, 2)}\n`,
    );

    const runId = "01a0diar00-0000-7000-8000-000000000003";
    const { io } = captureIo();
    const submitted = {
      status: "completed",
      ticketNumber: TICKET,
      sessions: [],
    };
    const failAfterBind = diaristEnvelopeRunner(submitted, {
      afterAdmit: "throw",
    });
    const completeAfterResume = diaristEnvelopeRunner(submitted);
    let hostTurns = 0;
    const hostRunDirectories: string[] = [];
    const roleTurnHost = roleTurnHostFromLegacyPiRunner({
      packageRoot,
      principalAuthority: immutablePrincipalAuthority,
      piRunner: async (args, options) => {
        hostTurns += 1;
        return hostTurns === 1
          ? failAfterBind(args, options)
          : completeAfterResume(args, options);
      },
    });

    const result = await runAkRole(
      [
        "diarist",
        "--model",
        "test/caller-seat:high",
        "--project",
        project,
        `整理 #${TICKET} 起居录`,
      ],
      {
        home,
        packageRoot,
        cwd: project,
        io,
        createRunId: () => runId,
        principalAuthority: immutablePrincipalAuthority,
        roleTurnHost: {
          executeTurn: async (request) => {
            hostRunDirectories.push(request.runDirectory);
            return roleTurnHost.executeTurn(request);
          },
        },
      },
    );

    const bookKey = resolveBookKeyFromGit(project);
    const ticketPlacement = roleRunPlacement(
      resolveActivationLedgerHome(home),
      {
        bookKey,
        subject: { ticketNumber: TICKET },
        runId,
        role: "diarist",
      },
    );
    const unboundPlacement = roleRunPlacement(
      resolveActivationLedgerHome(home),
      {
        bookKey,
        subject: { unbound: true },
        runId,
        role: "diarist",
      },
    );
    assert.deepEqual(hostRunDirectories, [
      unboundPlacement.runDirectory,
      ticketPlacement.runDirectory,
    ]);
    assert.equal(result.exitCode, 0, "auto-resume should recover the host turn");
    assert.equal(result.terminal?.roleOutcome.kind, "accepted");
    assert.equal(
      statePayloads(ticketPlacement.runDirectory, "run-state").length > 0,
      true,
      `failure run must relocate under ticket with durable state at ${ticketPlacement.runDirectory}`,
    );
    assert.equal(
      statePayloads(unboundPlacement.runDirectory, "run-state").length > 0,
      false,
      "unbound must not keep the durable runState section after relocate",
    );

    // The retried host failure keeps its error terminal row on the relocated leg (#1299).
    const terminals = statePayloads<{
      face?: string; body?: { role?: string; runId?: string; diagnostic?: string };
    }>(ticketPlacement.runDirectory, "terminal");
    assert.deepEqual(terminals.map((terminal) => terminal.face), ["error"]);
    assert.ok(typeof terminals[0]?.body?.diagnostic === "string" && terminals[0].body.diagnostic.length > 0);
    assert.equal(terminals[0]?.body?.role, "diarist");
    assert.equal(terminals[0]?.body?.runId, runId);
    assert.deepEqual(submittedParams(ticketPlacement.runDirectory), result.terminal!.submissions);
    assert.match(ticketPlacement.runDirectory, new RegExp(`/${TICKET}/runs/`));
  });
});

// #1201: a leg that has reported no ticket is resumed only inside the call that started it.
test("an in-call resume persists an after-dispatch diarist relocation at the ticket placement", async () => {
  await withTempHome(async (home) => {
    const project = join(home, "project");
    await mkdir(project, { recursive: true });
    seedGitProject(project);
    await mkdir(join(home, ".ak-roles"), { recursive: true });
    await writeFile(join(home, ".ak-roles", "public-cli.json"), '{"autoResumeLimit":1}\n');

    const runId = "01a0diar00-0000-7000-8000-000000000005";
    const bookKey = resolveBookKeyFromGit(project);
    const unboundPlacement = roleRunPlacement(resolveActivationLedgerHome(home), {
      bookKey,
      subject: { unbound: true },
      runId,
      role: "diarist",
    });
    const ticketPlacement = roleRunPlacement(resolveActivationLedgerHome(home), {
      bookKey,
      subject: { ticketNumber: TICKET },
      runId,
      role: "diarist",
    });
    const { io } = captureIo();
    const baseOptions = {
      home,
      packageRoot,
      cwd: project,
      io,
      principalAuthority: immutablePrincipalAuthority,
    };

    const reaskThen429 = diaristEnvelopeRunner(
      { status: "completed", ticketNumber: TICKET, sessions: [{ path: "x" }] },
      {
        afterReask: async () => {
          await writeFile(
            sessionFileOf(unboundPlacement.runDirectory),
            `${JSON.stringify({ type: "message", message: { role: "user", content: [{ type: "text", text: "retry" }] } })}\n${JSON.stringify({ type: "message", message: { role: "assistant", stopReason: "error", errorMessage: "upstream declined", provider: "xai", model: "probe", api: "openai-responses" } })}\n`,
            "utf8",
          );
          return true;
        },
      },
    );
    let turns = 0;
    const resumed = await runAkRole(
      ["diarist", "--model", "test/caller-seat:high", "--project", project, "resume fixture"],
      {
        ...baseOptions,
        createRunId: () => runId,
        roleTurnHost: roleTurnHostFromLegacyPiRunner({
          packageRoot,
          principalAuthority: immutablePrincipalAuthority,
          piRunner: async (args, options) => {
            turns += 1;
            if (turns > 1) return reaskThen429(args, options);
            // First turn is interrupted before any ticket is reported.
            const sessionDirectory = args[args.indexOf("--session-dir") + 1]!;
            await mkdir(sessionDirectory, { recursive: true });
            await writeFile(join(sessionDirectory, "session.jsonl"), "\n", "utf8");
            return { code: 1, stderr: "", timedOut: false, args: [...args] };
          },
        }),
      },
    );
    assert.ok(turns >= 2, "the interrupted leg must be resumed in the same call");
    assert.equal(resumed.exitCode, 1);
    assert.equal(existsSync(unboundPlacement.runDirectory), false);
    // The error path the caller is handed opens after the move: the relocated leg's state.jsonl.
    const errorPath = resumed.terminal?.artifacts.find((artifact) => artifact.kind === "error")?.path;
    assert.equal(errorPath, join(ticketPlacement.runDirectory, "state.jsonl"));
    const error = terminalBodyAt(errorPath!, "error") as {
      kind?: unknown;
      runId?: unknown;
      diagnostic?: unknown;
    };
    assert.equal(error.kind, "error");
    assert.equal(error.runId, runId);
    assert.ok(typeof error.diagnostic === "string" && error.diagnostic !== "");
  });
});
