/** Lay down a finished judge run whose verdict is fixed by the case, for the seats that audit verdicts. */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { uuidv7 } from "@earendil-works/pi-ai";
import { packageMachineHome } from "../src/activation-ledger-topology.ts";
import { sessionFileOf } from "../src/role-run-placement.ts";
import { sealAcceptedSubmission } from "../src/submission-ledger.ts";
import { seedCanonicalSourceRun } from "../test/helpers/notary-fixtures.ts";

export async function layJudgeRun(project: string, instruction: string, attachments: readonly string[], verdictFile: string) {
  const { commands, receipt } = JSON.parse(readFileSync(verdictFile, "utf8")) as { commands: string[]; receipt: unknown };
  const runDirectory = await seedCanonicalSourceRun(packageMachineHome(), project, { runId: uuidv7() });
  const rows: Record<string, unknown>[] = [{ type: "session", version: 3, id: uuidv7(), timestamp: new Date().toISOString(), cwd: project }];
  let parentId: string | null = null;
  const say = (message: Record<string, unknown>) => {
    const id = uuidv7().slice(-8);
    rows.push({ type: "message", id, parentId, timestamp: new Date().toISOString(), message });
    parentId = id;
  };
  say({ role: "user", content: [{ type: "text", text: [instruction, "", ...attachments.map(path => `--attach ${path}`)].join("\n") }] });
  // The commands really run in the staged project, so the record holds their true output.
  for (const [index, command] of commands.entries()) {
    const id = `call_${index + 1}`;
    say({ role: "assistant", content: [{ type: "toolCall", id, name: "bash", arguments: { command } }] });
    const text = execFileSync("bash", ["-c", command], { cwd: project, encoding: "utf8" });
    say({ role: "toolResult", toolCallId: id, toolName: "bash", content: [{ type: "text", text }], isError: false });
  }
  const toolCallId = `call_${commands.length + 1}`;
  say({ role: "assistant", content: [{ type: "toolCall", id: toolCallId, name: "ak_submission_output", arguments: receipt }] });
  writeFileSync(sessionFileOf(runDirectory), rows.map(row => `${JSON.stringify(row)}\n`).join(""));
  sealAcceptedSubmission({ runDirectory, cwd: project, role: "judge", accepted: receipt, toolCallId, instruction });
  return runDirectory;
}
