/** The auditor as first shipped (ec017bef, 2026-07-27): one call without tools over the judge's Soul, record and verdict. */
import { readFileSync } from "node:fs";
import { complete } from "@earendil-works/pi-ai/compat";
import type { Usage } from "@earendil-works/pi-ai";
import {
  buildSessionContext, convertToLlm, type ExtensionContext, ModelRegistry, ModelRuntime, parseSessionEntries, serializeConversation, type SessionEntry,
} from "@earendil-works/pi-coding-agent";
import { PUBLIC_ROLE_RECORDS } from "../src/packaged-role-registry.ts";
import { sessionFileOf } from "../src/role-run-placement.ts";
import { createPiSoulAuditor } from "./soul-auditor-0727.ts";

export type SoulAuditInput = { soul: string; transcript: string; verdict: unknown };
export type SoulAuditResult = { status: "pass"; usage?: Usage } | { status: "revise"; violations: string[]; usage?: Usage };

const registry = new ModelRegistry(await ModelRuntime.create());
const model = registry.find("openai-codex", "gpt-6.3-astra")!;
// The seat's present model and effort, so the arms differ only in the auditor.
const audit = createPiSoulAuditor((m, context, options) => complete(m, context, { ...options, reasoningEffort: "medium" }));

/** As shipped the record went through serializeConversation, which cuts every tool result at 2000 characters; here each is whole. */
const wholeRecord = (messages: ReturnType<typeof convertToLlm>) => messages.map(message => message.role === "toolResult"
  ? `[Tool result]: ${message.content.map(block => block.type === "text" ? block.text : "").join("")}`
  : serializeConversation([message])).filter(Boolean).join("\n\n");

export async function auditAsInJuly(judgeRun: string, verdictFile: string) {
  const entries = parseSessionEntries(readFileSync(sessionFileOf(judgeRun), "utf8")).slice(1) as SessionEntry[];
  const { messages } = buildSessionContext(entries, entries.at(-1)!.id);
  const receipt = await audit({
    // Everything the judge itself is handed today: in July its Soul was the whole of it.
    soul: PUBLIC_ROLE_RECORDS.find(({ role }) => role === "judge")!.sessionMaterials
      .map(path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").trim()).join("\n\n"),
    transcript: wholeRecord(convertToLlm(messages)),
    verdict: (JSON.parse(readFileSync(verdictFile, "utf8")) as { receipt: unknown }).receipt,
  }, { context: { model, modelRegistry: registry } as unknown as ExtensionContext });
  return {
    actual: receipt.status === "pass" ? "converged" : "continue",
    model: model.id, turns: 1, toolCalls: 0, totalTokens: receipt.usage?.totalTokens ?? 0, receipt,
  };
}
