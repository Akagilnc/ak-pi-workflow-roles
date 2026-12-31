/**
 * The locked July auditor over the real records in evals/private, each with the law its own judge was handed (<case>/law).
 * Only the law differs from auditor-0727.ts. Usage: npx tsx evals/real-july.ts <then-law|changes-ruling> <private dir> <runs> <case ...>
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { complete } from "@earendil-works/pi-ai/compat";
import {
  buildSessionContext, convertToLlm, type ExtensionContext, ModelRegistry, ModelRuntime, parseSessionEntries, serializeConversation, type SessionEntry,
} from "@earendil-works/pi-coding-agent";

const [arm, root, runs, ...names] = process.argv.slice(2) as [string, string, string, ...string[]];
// "then-law" is the locked text; "changes-ruling" is the arm the owner approved on 2026-12-29, one sentence apart.
const module = { "then-law": "./soul-auditor-0727.ts", "changes-ruling": "./soul-auditor-0727-changes-ruling.ts" }[arm];
if (!module) throw new Error(`unknown arm ${arm}: use then-law or changes-ruling`);
const { createPiSoulAuditor } = await import(module) as typeof import("./soul-auditor-0727.ts");
const registry = new ModelRegistry(await ModelRuntime.create());
const model = registry.find("openai-codex", "gpt-6.3-astra")!;
const audit = createPiSoulAuditor((m, context, options) => complete(m, context, { ...options, reasoningEffort: "medium" }));

await Promise.all(names.flatMap(name => Array.from({ length: Number(runs) }, async (_, index) => {
  const entries = parseSessionEntries(readFileSync(join(root, name, "run/session/session.jsonl"), "utf8")).slice(1) as SessionEntry[];
  const messages = convertToLlm(buildSessionContext(entries, entries.at(-1)!.id).messages);
  const started = Date.now();
  const receipt = await audit({
    soul: readdirSync(join(root, name, "law")).sort().map(file => readFileSync(join(root, name, "law", file), "utf8").trim()).join("\n\n"),
    transcript: messages.map(message => message.role === "toolResult"
      ? `[Tool result]: ${message.content.map(block => block.type === "text" ? block.text : "").join("")}`
      : serializeConversation([message])).filter(Boolean).join("\n\n"),
    verdict: (JSON.parse(readFileSync(join(root, name, "verdict.json"), "utf8")) as { receipt: unknown }).receipt,
  }, { context: { model, modelRegistry: registry } as unknown as ExtensionContext }).catch((error: unknown) => ({ status: "none" as const, error: String(error) }));
  const result = {
    actual: { pass: "converged", revise: "continue", none: "none" }[receipt.status],
    totalTokens: "usage" in receipt ? receipt.usage?.totalTokens ?? 0 : 0, seconds: Math.round((Date.now() - started) / 1000), receipt,
  };
  writeFileSync(join(root, name, `${arm}-${new Date(started).toISOString().replaceAll(":", "-").slice(0, 19)}-${index}.json`), JSON.stringify(result, null, 1));
  console.log(name, result.actual, result.totalTokens, result.seconds);
})));
