/**
 * Terminal result: typed semantic regions for one admitted Role run (ADR 0052 / #106).
 * Presentation may rearrange labels/order; only regions and typed facts are stable.
 *
 * Free-text cells are JSON-string encoded so legitimate newlines/tabs cannot forge
 * extra rows or shift column boundaries (note / fix.summary / decision question / reason).
 */
import type { NoReceiptLifecycleFacts } from "../receipt-delivery-policy.ts";
import type { ControlledFailureCause } from "../host-contracts.ts";
import { receiptStatus, type PackagedRole } from "../packaged-role-registry.ts";
import type { PublicSummonResult } from "../public-role-summons.ts";
import { serializeThrownValue } from "../serialize-thrown-value.ts";
import { readableGateItem } from "../readable-gate-item.ts";

export type { ControlledFailureCause } from "../host-contracts.ts";

/** Encode one free-text Terminal cell. JSON string form cannot embed raw tab/newline. */
export function encodeTerminalField(value: string): string {
  return JSON.stringify(value);
}

export type TerminalArtifactRef = {
  kind: "report" | "error";
  /** Openable local reference (path). Layout is private; the ref value is the contract. */
  path: string;
};

/** Public callable roles that currently produce Terminal outcomes. */
export type TerminalRoleName = PackagedRole;

export type NoReceiptTerminalOutcome = Partial<NoReceiptLifecycleFacts> & {
  kind: "no_receipt";
  role: TerminalRoleName;
  status: "no-accepted-receipt";
  decisiveFacts: Partial<NoReceiptLifecycleFacts> & Readonly<Record<string, unknown>>;
};

export type TerminalRoleOutcome =
  | {
      kind: "accepted";
      role: TerminalRoleName;
      /** Original role payloads in ledger order — this is the role-result block (#836 / ADR 0052). */
      payloads?: readonly unknown[];
      /** Fixture/compat leaf only — settlement does not write a selected status. */
      status?: string;
      decisiveFacts?: Readonly<Record<string, unknown>>;
    }
  | {
      kind: "audit_escalation";
      role: TerminalRoleName;
      status: "audit_escalation";
      /** Original role payloads in ledger order (#836). */
      payloads?: readonly unknown[];
      decisiveFacts?: Readonly<Record<string, unknown>>;
    }
  | NoReceiptTerminalOutcome
  | {
      kind: "failure";
      role: TerminalRoleName;
      /**
       * Typed cause class when a typed fact confirms it.
       * Omitted when unknown — the original diagnostic retains the fact (#881).
       * Never a fabricated "unrecognized" label.
       */
      cause?: ControlledFailureCause;
      /** Original diagnostic identity retained for the caller. */
      diagnostic: string;
      decisiveFacts: Readonly<Record<string, unknown>>;
      /**
       * Optional current-failure payloads (rare intentional face, e.g. reviewer
       * child terminals). Run history does not live here — #836 / #953 keep it
       * on TerminalResult.submissions so receivers can tell it from this failure.
       */
      payloads?: readonly unknown[];
    };

/** Lawful typed terminal results exit zero (including audit_escalation). */
export function isLawfulTypedTerminalOutcome(
  outcome: TerminalRoleOutcome,
): boolean {
  return outcome.kind === "accepted" || outcome.kind === "audit_escalation" || outcome.kind === "no_receipt";
}

export function exitCodeForTerminalOutcome(
  outcome: TerminalRoleOutcome,
): number {
  return isLawfulTypedTerminalOutcome(outcome) ? 0 : 1;
}

export type TerminalNavigatorFact =
  | {
      /** #959: navigator speaks prose; code does not parse or rank the advice. */
      disposition: "advice";
      prose: string;
    }
  | { disposition: "no-advice" }
  | {
      disposition: "unavailable";
      source: string;
      reason: string;
    };

/** Even undefined is an observed word. Only an independent receipt still needs reading. */
export function returnedReceiptStatus(summoned: PublicSummonResult, getReceipt: () => unknown): unknown {
  return "receivedStatus" in summoned ? summoned.receivedStatus : receiptStatus(getReceipt());
}

/**
 * Parent-facing current reply: a court's own accepted/audit payloads only.
 * Run-scoped history stays on TerminalResult.submissions (#879 / #836), and a
 * failure face never answers as this court's reply (#953).
 */
export function currentReplyRows(terminal: TerminalResult | undefined): readonly unknown[] {
  const outcome = terminal?.roleOutcome;
  return outcome?.kind === "accepted" || outcome?.kind === "audit_escalation"
    ? outcome.payloads ?? []
    : [];
}

/**
 * One admitted Role run's typed Terminal aggregate.
 * autoResumeCount is call-local (#416).
 */
export type TerminalResult = {
  roleOutcome: TerminalRoleOutcome;
  /** Default Reviewer parent: original child Terminals, keyed by frozen axis. */
  reviewerChildren?: Readonly<{
    completeness?: TerminalResult;
    correctness?: TerminalResult;
  }>;
  /** Per-axis summons facts retained even when no child Terminal exists. */
  reviewerChildOutcomes?: Readonly<{
    completeness: { exitCode: number; stderr?: string };
    correctness: { exitCode: number; stderr?: string };
  }>;
  navigator: TerminalNavigatorFact;
  artifacts: readonly TerminalArtifactRef[];
  /**
   * Run-scoped recorded submission history (#836). For accepted/audit this often
   * mirrors roleOutcome.payloads; for failure it is the sole historical carrier
   * (#953 — not copied onto failure.payloads).
   */
  submissions?: readonly unknown[];
  /** Originals missing from the presentation, with the actual read/parse cause. */
  receiptErrors?: readonly { receipt: string; diagnostic: string; identity?: { name: string; code?: string | number } }[];
  /** Call-local auto-resume observation (0..2) for this single LLM call; read-only, not persisted. */
  autoResumeCount?: number;
  /**
   * #1201 public identity: ticket + seat + round + receipt. The seat is
   * roleOutcome.role. Absent while the leg has reported no ticket, and on a
   * reviewer batch: a batch is no leg, each lens in reviewerChildren carries its own.
   */
  ticket?: number;
  /** Absent for a reviewer batch, which has no parent leg. */
  runId?: string;
  /** One per accepted submission in roleOutcome.payloads, in ledger order. */
  receipts?: readonly TerminalReceiptRef[];
  /** Deterministic public batch projection; no parent Role run exists. */
  batch?: "reviewer";
};

/** One accepted receipt as the ticket's progress row names it (#1201). */
export type TerminalReceiptRef = {
  /** Seat-local round on the ticket; absent while the leg has reported no ticket. */
  readonly round?: string;
  /** Path of the receipt original: the row's reference under its subject directory. */
  readonly receipt: string;
};

/**
 * Build an advice navigator fact (#959). Prose is presented as submitted;
 * code does not parse route/next or judge usability.
 */
export function adviceNavigatorFact(input: { prose: string }): TerminalNavigatorFact {
  return { disposition: "advice", prose: input.prose };
}

export function receiptErrorRows(result: TerminalResult): string[] {
  return (result.receiptErrors ?? []).map(fault => `receipt-error\t${JSON.stringify(fault)}`);
}

/** The caller can resume a leg even when its volume is not presented. */
export function runIdRow(id: string): string {
  return `run\t${encodeTerminalField(id)}`;
}

/** One leg's id, ticket, then receipts newest first. */
function identityRows(leg: TerminalResult): string[] {
  const seat = leg.roleOutcome.role;
  return [
    ...(leg.runId === undefined ? [] : [runIdRow(leg.runId)]),
    ...(leg.ticket === undefined ? [] : [`ticket\t${leg.ticket}`]),
    ...[...(leg.receipts ?? [])].reverse().map((filed) =>
      `receipt\t${encodeTerminalField(filed.round === undefined ? seat : `${seat}#${filed.round}`)}\t${encodeTerminalField(filed.receipt)}`),
  ];
}

/**
 * Present one Terminal result for humans. Labels, row order, wording, and layout
 * are unfrozen (ADR 0052). Machine consumers and tests must read typed
 * TerminalResult / settlement owners — never bite this presentation.
 */
export function formatTerminalResult(result: TerminalResult): string {
  const lines: string[] = [];
  lines.push("role\toutcome\tstatus");
  const outcomeStatus =
    result.roleOutcome.kind === "failure"
      ? result.roleOutcome.cause ?? ""
      : result.roleOutcome.kind === "accepted"
        ? "accepted"
        : result.roleOutcome.status;
  lines.push(
    `${result.roleOutcome.role}\t${result.roleOutcome.kind}\t${encodeTerminalField(outcomeStatus)}`,
  );
  if (result.roleOutcome.kind === "failure") {
    lines.push(
      `diagnostic\t${encodeTerminalField(result.roleOutcome.diagnostic)}`,
    );
  }
  // Accepted volumes do not dump internal decisiveFacts unless recorded.
  // Other-seat finals stay on those runs (#1195); only unsettled-direction is
  // visible here. audit_escalation already dumps every decisiveFact below.
  if (
    result.roleOutcome.kind === "accepted"
    && result.roleOutcome.decisiveFacts?.directionUnsettled === true
  ) {
    lines.push("fact\tdirectionUnsettled\ttrue");
    const subsequent = result.roleOutcome.decisiveFacts.subsequentAudit;
    if (typeof subsequent === "string") {
      lines.push(`fact\tsubsequentAudit\t${encodeTerminalField(subsequent)}`);
    }
  }
  if (result.roleOutcome.kind === "failure" || result.roleOutcome.kind === "no_receipt" || result.roleOutcome.kind === "audit_escalation" || result.roleOutcome.decisiveFacts?.failedAttempts !== undefined) {
    const facts = result.roleOutcome.kind === "accepted"
      ? { failedAttempts: result.roleOutcome.decisiveFacts?.failedAttempts }
      : result.roleOutcome.decisiveFacts ?? {};
    for (const [key, value] of Object.entries(facts)) {
      if (value === undefined) continue;
      const rendered =
        typeof value === "string" ? value : serializeThrownValue(value);
      lines.push(`fact\t${encodeTerminalField(key)}\t${encodeTerminalField(rendered)}`);
    }
  }
  lines.push(`navigator\t${result.navigator.disposition}`);
  if (result.navigator.disposition === "advice") {
    // #959: present navigator prose as-is — no next/reason/command parsing.
    lines.push(`prose\t${encodeTerminalField(result.navigator.prose)}`);
  } else if (result.navigator.disposition === "unavailable") {
    lines.push(
      `unavailable\t${result.navigator.source}\t${encodeTerminalField(result.navigator.reason)}`,
    );
  }
  for (const artifact of result.artifacts) {
    lines.push(`artifact\t${artifact.kind}\t${encodeTerminalField(artifact.path)}`);
  }
  if (result.reviewerChildOutcomes !== undefined) {
    for (const axis of ["completeness", "correctness"] as const) {
      const child = result.reviewerChildOutcomes[axis];
      lines.push(`reviewer-child\t${axis}\t${child.exitCode}`);
      if (child.stderr !== undefined && child.stderr !== "") {
        lines.push(`reviewer-child-diagnostic\t${axis}\t${encodeTerminalField(child.stderr)}`);
      }
      // Each lens reports under its own ticket: the two may have reported different ones.
      const lens = result.reviewerChildren?.[axis];
      if (lens !== undefined) lines.push(...identityRows(lens));
    }
  }
  lines.push(...identityRows(result));
  for (const row of receiptErrorRows(result)) lines.push(row);
  if (result.autoResumeCount !== undefined) {
    lines.push(`autoResumeCount\t${encodeTerminalField(String(result.autoResumeCount))}`);
  }
  // The current reply stays newest first for humans (#961); leg history is arrival order.
  // Present the current result and the run history on distinct faces (#879 / #836).
  // Neither a prior court's submission nor a failed turn's history is this reply.
  const current = result.roleOutcome.kind === "failure"
    ? result.roleOutcome.payloads ?? []
    : currentReplyRows(result);
  const cell = (payload: unknown) => encodeTerminalField(readableGateItem(payload));
  const currentCells = new Map<unknown, string>();
  for (let i = current.length - 1; i >= 0; i--) {
    const payload = current[i];
    const encoded = currentCells.get(payload) ?? cell(payload);
    currentCells.set(payload, encoded);
    lines.push(`submission\t${encoded}`);
  }
  for (const payload of result.submissions ?? []) lines.push(`recorded-submission\t${currentCells.get(payload) ?? cell(payload)}`);
  return `${lines.join("\n")}\n`;
}
