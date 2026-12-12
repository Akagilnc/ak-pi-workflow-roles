import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";

import { DIARIST_OUTPUT_TOOL_NAME } from "../../src/diarist-contracts.ts";
import type {
  DurablePrincipal,
  DurablePrincipalAuthority,
  HostContext,
  RoleHost,
} from "../../src/host-contracts.ts";
import { piDurablePrincipalAuthority } from "../../src/pi/durable-principal.ts";
import { sessionDirectoryOf, sessionFileOf } from "../../src/role-run-placement.ts";
import { createDiaristRoleRuntime } from "../../src/role-runtime.ts";
import { ParentQueueReaskError } from "../../src/submission-errors.ts";
import { createSubmissionLedgerHost } from "../../src/submission-ledger.ts";
import { scriptedTerminatingToolSession, type LegacyFauxPiRunner } from "./role-turn-host-fixture.ts";

export const TICKET = 708;

export const immutablePrincipalAuthority: DurablePrincipalAuthority = {
  issue(request) {
    const coordinates = piDurablePrincipalAuthority.decode(
      piDurablePrincipalAuthority.issue(request),
    );
    return Object.freeze({ coordinates }) as DurablePrincipal;
  },
  seal(coordinates) {
    return Object.freeze({ coordinates, relocated: true }) as DurablePrincipal;
  },
  decode(principal) {
    const wire = principal as { coordinates?: unknown };
    return piDurablePrincipalAuthority.decode(wire.coordinates ?? principal);
  },
};

type RegisteredTool = {
  readonly name: string;
  execute(
    toolCallId: string,
    parameters: unknown,
    signal: undefined,
    onUpdate: undefined,
    ctx: HostContext,
  ): Promise<{ details?: unknown }>;
};

type DiaristSubmit = unknown | ((round: number, lastReask?: string) => unknown);

/**
 * Faux pi process for this seat: drives the production diarist role envelope.
 * Supports the #901 unusable-bounds reask loop.
 */
export function diaristEnvelopeRunner(
  submitted: DiaristSubmit,
  behavior?: {
    readonly afterAdmit?: "throw";
    readonly afterReask?: () => Promise<boolean>;
  },
): LegacyFauxPiRunner {
  return async (args, options) => {
    let registered: RegisteredTool | undefined;
    const host = {
      registerTool(tool: unknown) {
        registered = tool as RegisteredTool;
      },
      on() {},
      getAllTools: () =>
        registered === undefined ? [] : [{ name: registered.name }],
    } as unknown as RoleHost;
    const initialRunDir = options.env.AK_ROLE_RUN_DIR;
    assert.ok(initialRunDir);
    let liveRunDirectory = initialRunDir;
    let liveSessionFile = sessionFileOf(liveRunDirectory);
    await mkdir(sessionDirectoryOf(liveRunDirectory), { recursive: true });
    // Resume turns share the same ticket-run session. Do not truncate prior
    // run-owned records (ak_run_attempt_history) that settlement already appended.
    const sessionAlreadyPresent = existsSync(liveSessionFile);
    if (!sessionAlreadyPresent) {
      await writeFile(liveSessionFile, "");
    }
    // The production composition: the submission ledger wraps the output tool, so an
    // accepted call leaves its sealed row even if the host turn then fails.
    const runtime = createDiaristRoleRuntime(
      createSubmissionLedgerHost(host, new Map([[DIARIST_OUTPUT_TOOL_NAME, "diarist" as const]])),
      { loadSoul: async () => "起居郎职分（测试装载）" },
      { failInfrastructure(error) { throw error; } },
    );
    await runtime.activate();
    assert.ok(registered, "diarist envelope registered no output tool");

    // #1183: mid-turn ticket relocate (bounds-reask identity) updates HostContext
    // like production report-ticket — session handles and env must follow.
    const ctx = {
      invocationScopeId: options.env.AK_ROLE_INVOCATION_SCOPE,
      courtAttemptId: options.env.AK_ROLE_COURT_ATTEMPT,
      get runDirectory() {
        return liveRunDirectory;
      },
      set runDirectory(next: string) {
        if (typeof next !== "string" || next.trim() === "") return;
        liveRunDirectory = next;
        liveSessionFile = sessionFileOf(next);
      },
      sessionManager: {
        getSessionDir: () => sessionDirectoryOf(liveRunDirectory),
        getSessionFile: () => liveSessionFile,
        setSessionFile: (path: string) => {
          liveSessionFile = path;
        },
      },
    } as HostContext;

    let round = 0;
    let lastReask: string | undefined;
    let accepted: { details?: unknown } | undefined;
    // No round cap in production either — fixture stops after a generous bound
    // so a stuck reask fails the test instead of hanging the suite.
    while (round < 8) {
      round += 1;
      const payload =
        typeof submitted === "function"
          ? submitted(round, lastReask)
          : submitted;
      try {
        accepted = await registered.execute(
          `call_diarist_${round}`,
          payload,
          undefined,
          undefined,
          ctx,
        );
        break;
      } catch (error) {
        if (!(error instanceof ParentQueueReaskError)) throw error;
        lastReask = error.message;
        if (await behavior?.afterReask?.()) {
          return { code: 1, stderr: "", timedOut: false, args: [...args] };
        }
        if (typeof submitted !== "function") throw error;
      }
    }
    assert.ok(
      accepted,
      `diarist did not accept within ${round} rounds; last reask: ${lastReask ?? "(none)"}`,
    );

    if (behavior?.afterAdmit === "throw") {
      throw new Error("host turn failed after diarist board bind");
    }
    // Keep the faux host argv/env on the live leaf after mid-turn relocate.
    // Ledger already sealed under that leaf during registered.execute — do not
    // emit sealedAcceptance, or roleTurnHostFromLegacyPiRunner would seal again
    // via the parent spawn env (still the pre-relocate unbound path) and leave
    // two leaves for the same run id (#1183).
    const liveArgs = args.map((token, index) => {
      if (args[index - 1] === "--session") return liveSessionFile;
      if (args[index - 1] === "--session-dir") return sessionDirectoryOf(liveRunDirectory);
      return token;
    });
    return scriptedTerminatingToolSession({
      role: "diarist",
      toolName: DIARIST_OUTPUT_TOOL_NAME,
      details: accepted.details,
      sessionWriteMode: sessionAlreadyPresent ? "append" : "replace",
      seal: false,
    })(liveArgs, options);
  };
}
