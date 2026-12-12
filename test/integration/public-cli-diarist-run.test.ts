/** Project on-disk sessions through `ak-role diarist` and compare with `ak-role dialogue`. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";

import { resolveActivationLedgerHome } from "../../src/activation-ledger-topology.ts";
import { resolveBookKeyFromGit } from "../../src/activation-ledger-git.ts";
import { runAkRole } from "../../src/public-cli/cli.ts";
import { readRoleRunState } from "../../src/public-cli/run-lifecycle.ts";
import { roleRunPlacement } from "../../src/role-run-placement.ts";
import { resolveTicketProvenanceVolume } from "../../src/ticket-provenance.ts";
import { writeDialogueSessionFixture } from "../helpers/dialogue-session-fixture.ts";
import { diaristEnvelopeRunner, immutablePrincipalAuthority, TICKET } from "../helpers/diarist-envelope-fixture.ts";
import { withTempHome } from "../helpers/environment-fixtures.ts";
import { captureIo, seedGitProject } from "../helpers/failure-settlement-kit.ts";
import { packageRoot } from "../helpers/pi-test-harness.ts";
import { roleTurnHostFromLegacyPiRunner } from "../helpers/role-turn-host-fixture.ts";
import { readTicketProvenanceRecords as readTicketProvenance } from "../helpers/ticket-provenance-fixture.ts";

test("ak-role diarist projects dialogue bounds and preserves unparsable source bytes", async () => {
  await withTempHome(async (home) => {
    const project = join(home, "project");
    await mkdir(project, { recursive: true });
    seedGitProject(project);

    // Path under authorized host session root (ADR 0038 real I/O seam).
    const fixture = await writeDialogueSessionFixture(
      join(home, ".claude", "projects", "probe", "session.jsonl"),
    );

    // Seed a legacy snapshot row. #1090 appends a new sitian commit after it;
    // prior bytes must remain and the new projection must land beside them.
    const paths = resolveTicketProvenanceVolume(TICKET, project, home);
    await mkdir(paths.volumeDir, { recursive: true });
    const priorBody = `${JSON.stringify({
      repo: resolveBookKeyFromGit(project),
      ticket: TICKET,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      sessions: [],
    })}\n${JSON.stringify({
      speaker: "owner",
      s: 0,
      id: "prior-seed",
      text: "既有权威卷原文",
    })}\n`;
    await writeFile(paths.recordFile, priorBody, "utf8");
    const priorBytes = priorBody;
    let sawDirPathReask = false;
    // Authorized-root directory (not a session file) — EISDIR must reask, not fail the court.
    const sessionDirOnly = join(home, ".claude", "projects", "probe");

    const runId = "01a0diar00-0000-7000-8000-000000000001";
    const { io, stdout } = captureIo();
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
        roleTurnHost: roleTurnHostFromLegacyPiRunner({
          packageRoot,
          principalAuthority: immutablePrincipalAuthority,
          piRunner: diaristEnvelopeRunner(
            (round: number, lastReask?: string) => {
              if (round === 1) {
                return {
                  status: "completed",
                  ticketNumber: TICKET,
                  sessions: [
                    {
                      path: sessionDirOnly,
                      ranges: [{ from: { line: 1 }, to: { line: 1 } }],
                    },
                  ],
                };
              }
              if (round === 2) {
                assert.ok(
                  lastReask,
                  "expected bounds reask for directory session path",
                );
                sawDirPathReask = true;
                assert.equal(
                  readFileSync(paths.recordFile, "utf8"),
                  priorBytes,
                  "directory-path reask must not publish over the prior diary",
                );
                return {
                  status: "completed",
                  ticketNumber: TICKET,
                  // Strict-schema hosts (codex) must emit every key; single ticket sends null.
                  ticketSessions: null,
                  sessions: [
                    {
                      path: fixture.path,
                      // Overlapping ranges: must merge, not double-emit id-less rows.
                      ranges: [
                        { from: { line: 1 }, to: { line: fixture.lastLine } },
                        { from: { line: 12 }, to: { line: fixture.lastLine } },
                      ],
                    },
                  ],
                };
              }
              throw new Error(`unexpected diarist round ${round}: ${lastReask ?? "none"}`);
            },
          ),
        }),
      },
    );

    assert.equal(result.exitCode, 0, stdout.join("") || "diarist run failed");
    assert.equal(result.terminal?.roleOutcome.kind, "accepted");
    assert.equal(result.terminal?.roleOutcome.role, "diarist");
    assert.equal(
      sawDirPathReask,
      true,
      "expected directory session path reask",
    );

    const placement = roleRunPlacement(resolveActivationLedgerHome(home), {
      bookKey: resolveBookKeyFromGit(project),
      subject: { ticketNumber: TICKET },
      runId,
      role: "diarist",
    });
    const state = await readRoleRunState(
      placement.runDirectory,
      immutablePrincipalAuthority,
    );
    assert.equal(state?.role, "diarist");
    assert.equal(state?.state, "terminal");

    const volume = await readTicketProvenance(TICKET, project, home);
    assert.equal(volume.recordFile, paths.recordFile);
    assert.equal(
      existsSync(paths.recordFile),
      true,
      "unique diary file must exist",
    );
    assert.equal(volume.appends.length, 1, "one pure-append commit");
    assert.equal(volume.appends[0]?.sessions.length, 1);
    assert.equal(volume.appends[0]?.sessions[0]?.path, fixture.path);
    assert.equal(
      volume.lines.some((line) => line.id === "prior-seed"),
      true,
      "prior snapshot dialogue must survive the append",
    );

    // `ak-role dialogue` lists exactly what a full-range projection records,
    // so the diarist searches the same speaker lines its bounds will project.
    // The projection kept a complete final row without LF. A later torn write adds no raw line.
    await appendFile(fixture.path, '\n{"type":');
    const dialogueIo = captureIo();
    const listed = await runAkRole(["dialogue", fixture.path], { home, packageRoot, io: dialogueIo.io });
    assert.equal(listed.exitCode, 0, dialogueIo.stderr.join(""));
    const view = dialogueIo.stdout.join("").trim().split("\n").map((line) => JSON.parse(line));
    const spoken = view.filter((entry) => "speaker" in entry);
    assert.deepEqual(
      spoken.map(({ speaker, text }) => ({ speaker, text })),
      volume.lines
        .filter((line) => line.id !== "prior-seed")
        .map(({ speaker, text }) => ({ speaker, text })),
    );
    // A repeated id resolves to its first line, so only that line offers it as an endpoint.
    assert.deepEqual(
      spoken.filter((entry) => entry.text === "首现正文" || entry.text === "副本正文").map((entry) => entry.id),
      [fixture.duplicateId, undefined],
    );
    assert.deepEqual(view.filter((entry) => "raw" in entry).map((entry) => entry.raw), [fixture.unparsableRaw]);
    // Each listed line is the physical row a `line` endpoint names: it carries the listed id or raw bytes.
    const physical = readFileSync(fixture.path, "utf8").split("\n");
    for (const entry of view) {
      if ("raw" in entry) assert.equal(physical[entry.line - 1], entry.raw);
      else if (entry.id !== undefined) assert.ok(physical[entry.line - 1]!.includes(JSON.stringify(entry.id)), `line ${entry.line} lacks ${entry.id}`);
    }

    // Speakers + no tool output + raw-byte preservation.
    const byId = new Map(
      volume.lines
        .filter((line) => line.id !== undefined)
        .map((line) => [line.id!, line]),
    );
    // Ordinary owner message coexists with enqueue in the same volume.
    assert.equal(byId.get(fixture.plainOwnerId)?.speaker, "owner");
    assert.equal(byId.get(fixture.plainOwnerId)?.text, fixture.plainOwnerText);
    assert.equal(byId.get(fixture.ownerId)?.speaker, "owner");
    assert.equal(byId.get(fixture.ownerId)?.text, "立文件。送司天台记录。");
    // Dequeued input is the user line only. The enqueue copy is not a speaker source.
    assert.equal(
      volume.lines.filter((line) => line.text === "立文件。送司天台记录。")
        .length,
      1,
    );
    // Empty-content enqueue retains nothing — its sole user materialization stays.
    assert.equal(byId.get(fixture.emptyEnqueueOwnerId)?.speaker, "owner");
    assert.equal(
      byId.get(fixture.emptyEnqueueOwnerId)?.text,
      fixture.emptyEnqueueOwnerText,
    );
    assert.equal(byId.get(fixture.runnerId)?.speaker, "runner");
    assert.equal(
      byId.get(fixture.runnerId)?.text,
      "已写入 records.jsonl。下一步送符宝郎。",
    );
    assert.equal(byId.get(fixture.interjectionId)?.speaker, "owner");
    assert.equal(
      byId.get(fixture.interjectionId)?.text,
      fixture.absorbedInterjectionText,
    );
    assert.equal(
      volume.lines.filter((line) => line.text === fixture.absorbedInterjectionText).length,
      1,
    );
    assert.equal(
      spoken.find((entry) => entry.id === fixture.interjectionId)?.speaker,
      "owner",
    );
    assert.equal(
      volume.lines.some((line) => line.text === fixture.undeliveredEnqueueText),
      false,
    );
    assert.equal(
      volume.lines.some((line) =>
        line.text === `The user sent a new message while you were working:\n${fixture.absorbedInterjectionText}`,
      ),
      false,
    );
    assert.equal(byId.get(fixture.arrayPromptId)?.speaker, "owner");
    assert.equal(byId.get(fixture.arrayPromptId)?.text, fixture.arrayPromptText);
    assert.equal(byId.get("array-task-prefix"), undefined);
    assert.equal(byId.get(fixture.missingOriginHumanId)?.speaker, "owner");
    assert.equal(
      byId.get(fixture.missingOriginHumanId)?.text,
      fixture.missingOriginHumanText,
    );
    assert.equal(byId.get(fixture.ciMonitorId)?.speaker, "owner");
    assert.equal(byId.get(fixture.ciMonitorId)?.text, fixture.ciMonitorText);
    assert.equal(byId.get(fixture.taskNotificationAttachmentId), undefined);
    assert.deepEqual(
      volume.lines.filter((line) => line.text === fixture.repeatedInputText).map((line) => line.id),
      [fixture.repeatedAttachmentId, fixture.repeatedUserId],
    );
    assert.equal(
      volume.lines.some(
        (line) =>
          line.id === "msg-task-notif-mat" ||
          line.text === fixture.taskNotificationText,
      ),
      false,
      "enqueue and typed task user lines are not speaker sources",
    );
    assert.equal(
      volume.lines.some((line) => line.id === "msg-peer-origin-mat"),
      false,
      "materialized peer user must consume its own typed origin.kind",
    );
    assert.equal(byId.get("att-peer-remove-1"), undefined);
    assert.equal(
      volume.lines.filter((line) => line.text === fixture.humanOriginText)
        .length,
      1,
    );
    assert.equal(byId.get("msg-human-origin-mat")?.speaker, "owner");
    // Direct human user line stays owner.
    assert.equal(byId.get(fixture.humanOriginDirectId)?.speaker, "owner");
    assert.equal(
      byId.get(fixture.humanOriginDirectId)?.text,
      fixture.humanOriginDirectText,
    );
    // Owner quote of peer body must survive (no substring identity suppress).
    assert.equal(
      byId.get(fixture.peerQuoteInterjectionId)?.text,
      fixture.peerQuoteInterjectionText,
      "owner interjection quoting peer body must stay",
    );
    // Missing-origin queued_command with the fixed prefix is not owner.
    assert.equal(
      volume.lines.some(
        (line) =>
          line.id === "att-remove-machine-1" ||
          line.text === fixture.removeMachineText,
      ),
      false,
      "missing-origin task-notification attachment must not be owner",
    );
    // Slash command lands once, on the user line, arguments included.
    assert.equal(
      volume.lines.some((line) => line.text === fixture.slashEnqueueText),
      false,
    );
    assert.equal(byId.get(fixture.slashUserId)?.speaker, "owner");
    assert.equal(byId.get(fixture.slashUserId)?.text, fixture.slashUserText);
    // A typed machine materialization is excluded, and so is its enqueue.
    assert.equal(byId.get("msg-system-reminder-mat"), undefined);
    // Fixed-prefix exclusion applies to missing-origin queued_command, not user lines.
    assert.equal(byId.get("msg-bare-machine-mat")?.speaker, "owner");
    assert.deepEqual(
      volume.lines.filter((line) => line.id === fixture.duplicateId).map((line) => line.text),
      ["首现正文", "副本正文"],
    );
    // Pure tool result never enters; mixed message keeps speaker text only.
    assert.equal(
      volume.lines.some(
        (line) =>
          line.text.includes("ls -la") || line.text.includes("should not land"),
      ),
      false,
    );
    assert.equal(
      volume.lines.filter((line) => line.text === fixture.mixedOwnerText)
        .length,
      1,
    );
    // Codex desktop: content_item_kinds user.text keeps owner; injection kinds drop.
    assert.equal(
      volume.lines.filter((line) => line.text === fixture.codexOwnerText)
        .length,
      1,
    );
    assert.equal(
      volume.lines.filter((line) => line.text === fixture.codexRunnerText)
        .length,
      1,
    );
    assert.equal(
      volume.lines.some(
        (line) =>
          line.text.includes(fixture.codexInjectionText) ||
          line.text.includes("permissions instructions") ||
          line.text.includes("environment_context") ||
          line.text.includes("Coder worker entrypoint"),
      ),
      false,
      "Codex structured injections and unproven event_msg must not become owner",
    );
    assert.ok(
      volume.unprojectedRaw.includes(fixture.unparsableRaw),
      "unparsable source bytes must land verbatim without forged dialogue fields",
    );
    const appended = volume.records.find((record) =>
      typeof record === "object" && record !== null &&
      "payload" in record &&
      (record as { payload?: { type?: string } }).payload?.type === "ticket-provenance-append"
    ) as { payload: { lines: Array<{ raw?: string; text?: string }> } };
    const rawIndex = appended.payload.lines.findIndex((entry) => entry.raw === fixture.unparsableRaw);
    assert.equal(typeof appended.payload.lines[rawIndex - 1]?.text, "string");
    assert.equal(typeof appended.payload.lines[rawIndex + 1]?.text, "string");

    // Codex payload.id landed via public entry (bound by id in turn-2 ranges).
    assert.equal(byId.get("msg-codex-owner")?.text, fixture.codexOwnerText);
    assert.equal(byId.get("msg-codex-runner")?.text, fixture.codexRunnerText);

    // On-disk: legacy snapshot prefix kept; new sitian append commit after it.
    const rawFile = await readFile(paths.recordFile, "utf8");
    const rawLines = rawFile.split("\n").filter((line) => line.trim() !== "");
    assert.equal(JSON.parse(rawLines[0]!).ticket, TICKET);
    assert.equal(typeof JSON.parse(rawLines[1]!).speaker, "string");
    assert.equal(JSON.parse(rawLines[1]!).kind, undefined);
    assert.equal(volume.appends[0]?.raw.trim() !== "", true);
    assert.ok(
      rawFile.includes(volume.appends[0]!.raw),
      "append commit bytes must be present on disk",
    );
    assert.ok(
      rawFile.startsWith(priorBytes),
      "prior snapshot bytes must be prefix-stable after append",
    );
  });
});

test("ak-role dialogue refuses a missing argument, an unreadable session and one outside the session roots", async () => {
  await withTempHome(async (home) => {
    const bare = captureIo();
    assert.notEqual((await runAkRole(["dialogue"], { home, packageRoot, io: bare.io })).exitCode, 0);
    const missing = captureIo();
    const result = await runAkRole(["dialogue", join(home, ".claude", "projects", "probe", "absent.jsonl")], { home, packageRoot, io: missing.io });
    assert.notEqual(result.exitCode, 0);
    assert.equal(missing.stdout.join(""), "");
    // A readable volume outside the roots the projection accepts is refused, not listed.
    const outside = join(home, "elsewhere.jsonl");
    await writeFile(outside, `${JSON.stringify({ type: "user", uuid: "u1", message: { role: "user", content: "hi" } })}\n`, "utf8");
    const stray = captureIo();
    assert.notEqual((await runAkRole(["dialogue", outside], { home, packageRoot, io: stray.io })).exitCode, 0);
    assert.equal(stray.stdout.join(""), "");
  });
});

/**
 * #1090：起居录纯追加——同一区间再交新增记录；先前字节不改写；空 sessions 不追加；
 * 不可解析源行原字节留卷；新范围源不可读 reask 且不改卷。
 */
test("ak-role diarist partitions one multi-ticket submission by its submitted bounds and appends on replay", async () => {
  await withTempHome(async (home) => {
    const project = join(home, "project");
    await mkdir(project, { recursive: true });
    seedGitProject(project);
    const source = join(home, ".claude", "projects", "probe", "multi.jsonl");
    await mkdir(join(home, ".claude", "projects", "probe"), { recursive: true });
    await writeFile(source, [
      { type: "user", uuid: "owner-a", message: { role: "user", content: "first ticket" } },
      { type: "assistant", uuid: "runner-a", message: { role: "assistant", content: "first reply" } },
      { type: "assistant", uuid: "shared", message: { role: "assistant", content: "shared reply" } },
      { type: "user", uuid: "owner-b", message: { role: "user", content: "second ticket" } },
      { type: "assistant", uuid: "runner-b", message: { role: "assistant", content: "second reply" } },
      { type: "assistant", uuid: "shared", message: { role: "assistant", content: "replay" } },
    ].map((row) => JSON.stringify(row)).join("\n") + "\n");
    const secondTicket = 1837;
    const ticketSessions = [
      { ticketNumber: TICKET, sessions: [{ path: source, ranges: [{ from: { line: 1 }, to: { id: "shared" } }] }] },
      { ticketNumber: secondTicket, sessions: [{ path: source, ranges: [{ from: { line: 3 }, to: { line: 5 } }] }] },
    ];
    const invalidSessions = [
      { path: join(home, ".claude", "projects", "probe", "missing.jsonl"), ranges: [{ from: { line: 1 }, to: { line: 1 } }] },
      { path: source, ranges: [{ from: { line: 3 }, to: { id: "absent" } }] },
    ];
    async function run(runId: string, reaskSecondTicket = false) {
      const { io, stdout } = captureIo();
      let rounds = 0;
      const result = await runAkRole(
        ["diarist", "--model", "test/caller-seat:high", "--project", project, `整理 #${TICKET} 和 #${secondTicket} 起居录`],
        {
          home, packageRoot, cwd: project, io, createRunId: () => runId,
          principalAuthority: immutablePrincipalAuthority,
          roleTurnHost: roleTurnHostFromLegacyPiRunner({
            packageRoot, principalAuthority: immutablePrincipalAuthority,
            piRunner: diaristEnvelopeRunner((round: number, lastReask?: string) => {
              rounds = round;
              if (round > 1) {
                assert.ok(lastReask);
                assert.equal(existsSync(resolveTicketProvenanceVolume(TICKET, project, home).recordFile), false);
              }
              const invalid = invalidSessions[round - 1];
              if (reaskSecondTicket && invalid) {
                return {
                  status: "completed", ticketNumber: TICKET,
                  ticketSessions: [ticketSessions[0], { ticketNumber: secondTicket, sessions: [invalid] }],
                };
              }
              return { status: "completed", ticketNumber: TICKET, ticketSessions };
            }),
          }),
        },
      );
      assert.equal(result.exitCode, 0, stdout.join("") || "multi-ticket diarist failed");
      assert.equal(result.terminal?.roleOutcome.kind, "accepted");
      // Missing file and missing endpoint each reask once before the valid bounds land.
      assert.equal(rounds, reaskSecondTicket ? invalidSessions.length + 1 : 1);
    }
    await run("01a0diar00-0000-7000-8000-000000000111", true);
    const first = await readTicketProvenance(TICKET, project, home);
    const second = await readTicketProvenance(secondTicket, project, home);
    assert.deepEqual(first.lines.map((line) => line.id), ["owner-a", "runner-a", "shared"]);
    assert.deepEqual(second.lines.map((line) => line.id), ["shared", "owner-b", "runner-b"]);
    const firstBytes = await readFile(first.recordFile, "utf8");
    const secondBytes = await readFile(second.recordFile, "utf8");
    await run("01a0diar00-0000-7000-8000-000000000112");
    const repeatedFirst = await readTicketProvenance(TICKET, project, home);
    const repeatedSecond = await readTicketProvenance(secondTicket, project, home);
    assert.deepEqual(repeatedFirst.lines.map((line) => line.id), ["owner-a", "runner-a", "shared", "owner-a", "runner-a", "shared"]);
    assert.deepEqual(repeatedSecond.lines.map((line) => line.id), ["shared", "owner-b", "runner-b", "shared", "owner-b", "runner-b"]);
    assert.ok((await readFile(first.recordFile, "utf8")).startsWith(firstBytes));
    assert.ok((await readFile(second.recordFile, "utf8")).startsWith(secondBytes));
  });
});

test("ak-role diarist append-only resubmit leaves a new record", async () => {
  await withTempHome(async (home) => {
    const project = join(home, "project");
    await mkdir(project, { recursive: true });
    seedGitProject(project);

    const fixture = await writeDialogueSessionFixture(
      join(home, ".claude", "projects", "probe", "session-a.jsonl"),
    );
    const paths = resolveTicketProvenanceVolume(TICKET, project, home);
    const range = {
      path: fixture.path,
      ranges: [{ from: { line: 1 }, to: { line: fixture.lastLine } }],
    };

    async function runDiarist(runId: string, sessions: unknown) {
      const { io, stdout } = captureIo();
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
          roleTurnHost: roleTurnHostFromLegacyPiRunner({
            packageRoot,
            principalAuthority: immutablePrincipalAuthority,
            piRunner: diaristEnvelopeRunner({
              status: "completed",
              ticketNumber: TICKET,
              sessions,
            }),
          }),
        },
      );
      assert.equal(
        result.exitCode,
        0,
        stdout.join("") || `diarist ${runId} failed`,
      );
      assert.equal(result.terminal?.roleOutcome.kind, "accepted");
      return readTicketProvenance(TICKET, project, home);
    }

    const first = await runDiarist("01a0diar00-0000-7000-8000-000000000091", [
      range,
    ]);
    assert.equal(first.appends.length, 1);
    assert.equal(
      first.lines.some((line) => line.id === fixture.plainOwnerId),
      true,
    );
    assert.equal(
      first.lines.some((line) => line.id === fixture.runnerId),
      true,
    );
    assert.ok(
      first.unprojectedRaw.includes(fixture.unparsableRaw),
      "unparsable source bytes must land verbatim",
    );
    const afterFirstBytes = await readFile(paths.recordFile, "utf8");
    const firstAppendRaw = first.appends[0]!.raw;
    assert.ok(afterFirstBytes.includes(firstAppendRaw));

    const second = await runDiarist("01a0diar00-0000-7000-8000-000000000092", [
      range,
    ]);
    assert.equal(second.appends.length, 2, "same range must append again");
    assert.notEqual(second.appends[0]?.identity, second.appends[1]?.identity);
    assert.equal(
      second.appends[0]?.raw,
      firstAppendRaw,
      "prior append bytes must be unchanged",
    );
    const afterSecondBytes = await readFile(paths.recordFile, "utf8");
    assert.ok(
      afterSecondBytes.startsWith(afterFirstBytes),
      "prior volume bytes must be prefix-stable",
    );
    assert.equal(
      second.lines.filter((line) => line.id === fixture.plainOwnerId).length,
      2,
      "dialogue lines accumulate across appends",
    );

    const beforeEmpty = afterSecondBytes;
    const afterEmpty = await runDiarist(
      "01a0diar00-0000-7000-8000-000000000093",
      [],
    );
    assert.equal(await readFile(paths.recordFile, "utf8"), beforeEmpty);
    assert.equal(afterEmpty.appends.length, 2);

    const priorBytes = beforeEmpty;
    const missingPath = join(
      home,
      ".claude",
      "projects",
      "probe",
      "missing-session.jsonl",
    );
    let sawUnreadableReask = false;
    const { io, stdout } = captureIo();
    const failed = await runAkRole(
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
        createRunId: () => "01a0diar00-0000-7000-8000-000000000094",
        principalAuthority: immutablePrincipalAuthority,
        roleTurnHost: roleTurnHostFromLegacyPiRunner({
          packageRoot,
          principalAuthority: immutablePrincipalAuthority,
          piRunner: diaristEnvelopeRunner(
            (round: number, lastReask?: string) => {
              if (round === 1) {
                return {
                  status: "completed",
                  ticketNumber: TICKET,
                  sessions: [
                    {
                      path: missingPath,
                      ranges: [{ from: { line: 1 }, to: { line: 1 } }],
                    },
                  ],
                };
              }
              assert.ok(lastReask, "expected unreadable-session reask");
              sawUnreadableReask = true;
              assert.equal(
                readFileSync(paths.recordFile, "utf8"),
                priorBytes,
                "unreadable source must not publish over the prior diary",
              );
              return {
                status: "completed",
                ticketNumber: TICKET,
                sessions: [],
              };
            },
          ),
        }),
      },
    );
    assert.equal(failed.exitCode, 0, stdout.join("") || "recovery run failed");
    assert.equal(sawUnreadableReask, true);
    assert.equal(readFileSync(paths.recordFile, "utf8"), priorBytes);
    const still = await readTicketProvenance(TICKET, project, home);
    assert.equal(still.appends.length, 2);
    assert.equal(
      still.lines.filter((line) => line.id === fixture.plainOwnerId).length,
      2,
    );
  });
});

test("ak-role diarist selects user and queued-command boundaries inside their declared ranges", async () => {
  const ownerText = "那就不要行号了嘛。反正全文拿去搜索匹配也很快？";
  for (const source of ["user", "attachment"] as const) {
    await withTempHome(async (home) => {
      const project = join(home, "project");
      await mkdir(project, { recursive: true });
      seedGitProject(project);
      const sessionPath = join(home, ".claude", "projects", `probe-${source}`, "session.jsonl");
      await mkdir(join(sessionPath, ".."), { recursive: true });
      const id = `owner-${source}`;
      const userRow = {
        type: "user",
        uuid: id,
        message: { role: "user", content: ownerText },
        origin: { kind: "human" },
      };
      const attachmentRow = {
        type: "attachment",
        uuid: id,
        attachment: {
          type: "queued_command",
          prompt: ownerText,
          commandMode: "prompt",
          origin: { kind: "human" },
        },
      };
      const target = source === "user" ? userRow : attachmentRow;
      const outside = source === "user"
        ? { ...attachmentRow, uuid: "outside" }
        : { ...userRow, uuid: "outside" };
      const rows = [outside, { type: "queue-operation", operation: "dequeue" }, target];
      await writeFile(
        sessionPath,
        rows.map((row) => JSON.stringify(row)).join("\n") + "\n",
        "utf8",
      );

      const { io, stdout } = captureIo();
      const result = await runAkRole(
        ["diarist", "--model", "test/caller-seat:high", "--project", project, `整理 #${TICKET} 起居录`],
        {
          home,
          packageRoot,
          cwd: project,
          io,
          createRunId: () => `01a0diar00-0000-7000-8000-0000000000${source === "user" ? "a1" : "a2"}`,
          principalAuthority: immutablePrincipalAuthority,
          roleTurnHost: roleTurnHostFromLegacyPiRunner({
            packageRoot,
            principalAuthority: immutablePrincipalAuthority,
            piRunner: diaristEnvelopeRunner({
              status: "completed",
              ticketNumber: TICKET,
              sessions: [{
                path: sessionPath,
                ranges: [{
                  from: { line: 3 },
                  to: { line: 3 },
                }],
              }],
            }),
          }),
        },
      );
      assert.equal(result.exitCode, 0, stdout.join(""));

      const volume = await readTicketProvenance(TICKET, project, home);
      assert.deepEqual(
        volume.lines.map(({ speaker, text, id: lineId, s }) => ({ speaker, text, id: lineId, s })),
        [{ speaker: "owner", text: ownerText, id, s: 0 }],
        `${source} selection must happen inside the declared range, not over the whole session`,
      );
    });
  }
});
