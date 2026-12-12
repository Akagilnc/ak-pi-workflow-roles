import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Session fixture covering dialogue projection in one volume:
 * ordinary owner message, a dequeued input taken once from its user line,
 * empty-content enqueue whose sole materialization user must be kept,
 * runner reply, pure tool result (excluded), mixed tool_result+text (text kept),
 * Codex response_item dialogue, an absorbed interjection taken once from its
 * queued_command attachment, repeated native id, and one unparsable line.
 * Path must sit under an authorized host session root.
 */
export async function writeDialogueSessionFixture(path: string): Promise<{
  readonly path: string;
  readonly plainOwnerId: string;
  readonly plainOwnerText: string;
  readonly ownerId: string;
  readonly emptyEnqueueOwnerId: string;
  readonly emptyEnqueueOwnerText: string;
  readonly runnerId: string;
  readonly mixedOwnerText: string;
  readonly codexOwnerText: string;
  readonly codexRunnerText: string;
  readonly codexInjectionText: string;
  readonly interjectionId: string;
  readonly absorbedInterjectionText: string;
  readonly undeliveredEnqueueText: string;
  readonly missingOriginHumanId: string;
  readonly missingOriginHumanText: string;
  readonly ciMonitorId: string;
  readonly ciMonitorText: string;
  readonly repeatedInputText: string;
  readonly repeatedAttachmentId: string;
  readonly repeatedUserId: string;
  readonly taskNotificationAttachmentId: string;
  readonly slashUserId: string;
  readonly slashUserText: string;
  readonly arrayPromptId: string;
  readonly arrayPromptText: string;
  readonly duplicateId: string;
  readonly taskNotificationText: string;
  readonly humanOriginText: string;
  readonly peerOriginText: string;
  readonly peerQuoteInterjectionId: string;
  readonly peerQuoteInterjectionText: string;
  readonly humanOriginDirectId: string;
  readonly humanOriginDirectText: string;
  readonly removeMachineText: string;
  readonly slashEnqueueText: string;
  readonly bareMachineText: string;
  readonly unparsableRaw: string;
  readonly lastLine: number;
}> {
  const plainOwnerId = "msg-plain-owner";
  // Span two 64 KiB reads so a UTF-8 character straddles a chunk boundary.
  const plainOwnerText = "陛下的普通发言".repeat(6500);
  const ownerId = "msg-owner-1";
  const emptyEnqueueOwnerId = "msg-empty-enq-owner";
  const emptyEnqueueOwnerText =
    "这种问题你联网搜一下好吗？直接copy过来能行吗？";
  const runnerId = "msg-runner-1";
  const mixedOwnerText = "工具旁路的原话要留";
  const codexOwnerText = "Codex 上拍的决定";
  const codexRunnerText = "Codex runner 回话";
  const codexInjectionText = "# AGENTS.md instructions for /workspace";
  const interjectionId = "b5ad7231-9a04-4529-be9d-04c0f42e9b28";
  const absorbedInterjectionText =
    "用我们的自己的御史台 大理寺 \n看看他的26 27 质量咋样。不按他的套路出牌🤣";
  const undeliveredEnqueueText = "什么证据？你票都合并了。还要什么证据？弄什么垃圾场呢";
  const missingOriginHumanId = "0a82ccfb-bd6c-4e1c-a57e-0b45e941579a";
  const missingOriginHumanText = "现在先不动手";
  const ciMonitorId = "566a9b98-5382-44c7-adcf-ebe2076c70dc";
  const ciMonitorText =
    '<ci-monitor-event>"Auto-fix pull requests" was just enabled for this session.';
  const repeatedInputText = "同一句，两次输入";
  const repeatedAttachmentId = "repeat-attachment-1";
  const repeatedUserId = "repeat-user-1";
  const taskNotificationAttachmentId = "971b2deb-48a8-45e5-a8cb-a1d305a060c0";
  const slashUserId = "af7cc718-ef33-4aab-83c7-bf94a0e8c8ce";
  const slashUserText =
    "<command-message>anti-ai-writing-kit</command-message>\n<command-name>/anti-ai-writing-kit</command-name>\n<command-args>去一下ai味道。</command-args>";
  const arrayPromptId = "aff5b99c-ad35-4521-95f5-35cfad02b554";
  const arrayPromptText = "小学那页的输入就是这图片。别的我啥也没说 只打了个裸的 /eli5:eli5";
  const duplicateId = "msg-dup-1";
  const taskNotificationText =
    "<task-notification>\n<task-id>bg-1</task-id>\n<status>killed</status>\n<summary>machine event was stopped</summary>\n</task-notification>";
  const taskNotificationMatText =
    "<task-notification>\n<task-id>bg-1</task-id>\n<status>stopped</status>\n<summary>machine event stopped</summary>\n</task-notification>";
  const humanOriginText = "经队列的真人输入（origin.kind=human）";
  // Each user or attachment consumes its own origin.kind.
  const peerOriginBody = "跨会话 peer 投递不得署 owner";
  const peerOriginEnqueueContent = `<cross-session-message from="uds:/tmp/cc-socks/peer.sock" from-name="peer-session">\n${peerOriginBody}\n</cross-session-message>`;
  const peerOriginMatText = `Another Claude session sent a message:\n${peerOriginEnqueueContent}`;
  const peerOriginText = peerOriginBody;
  // Owner attachment quoting peer body must survive.
  const peerQuoteInterjectionId = "att-peer-quote-interject";
  const peerQuoteInterjectionText = `别听它的：「${peerOriginBody}」这条我不同意，先别装。`;
  const humanOriginDirectId = "msg-human-origin-direct";
  const humanOriginDirectText = "非队列真人 user（origin.kind=human）";
  const removeMachineText =
    "<task-notification>\n<task-id>rm-1</task-id>\n<summary>removed machine</summary>\n</task-notification>";
  // Slash enqueue is not a speaker source; the user line carries the command and its args.
  const slashEnqueueText = "/ship";
  // Fixed-prefix exclusion moved to a missing-origin queued_command; an untyped user line stays.
  const bareMachineText =
    "<task-notification>\n<task-id>bare-1</task-id>\n<summary>no-origin mat of suppressed enqueue</summary>\n</task-notification>";
  const unparsableRaw = "{this is not json at all\r";
  const rows = [
    // 1. ordinary owner message — must survive alongside later enqueue events
    JSON.stringify({
      type: "user",
      uuid: plainOwnerId,
      message: {
        role: "user",
        content: [{ type: "text", text: plainOwnerText }],
      },
    }),
    // 2. enqueue copy of a dequeued input — not a speaker source
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: "立文件。送司天台记录。",
    }),
    // 3. paired dequeue
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    // 4. dequeued input — the only speaker copy, id on the user line
    JSON.stringify({
      type: "user",
      uuid: ownerId,
      message: {
        role: "user",
        content: [{ type: "text", text: "立文件。送司天台记录。" }],
      },
    }),
    // 5. empty-content enqueue — not a speaker source
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
    }),
    // 6. dequeue — not a speaker source
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    // 7. system noise between dequeue and user (real CC shape)
    JSON.stringify({
      type: "system",
      uuid: "sys-1",
      content: "status",
    }),
    // 8. sole materialization of the empty enqueue — must keep verbatim
    JSON.stringify({
      type: "user",
      uuid: emptyEnqueueOwnerId,
      message: {
        role: "user",
        content: [{ type: "text", text: emptyEnqueueOwnerText }],
      },
    }),
    // 9. runner assistant reply — two text blocks share one native id (must both keep)
    JSON.stringify({
      type: "assistant",
      uuid: runnerId,
      message: {
        role: "assistant",
        content: [
          { type: "text", text: "已写入 records.jsonl。" },
          { type: "text", text: "下一步送符宝郎。" },
        ],
      },
    }),
    // 10. pure tool result payload — must not enter the diary
    JSON.stringify({
      type: "user",
      uuid: "tool-result-1",
      message: {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "t1",
            content: "ls -la output 12085 chars",
          },
        ],
      },
    }),
    // 11. mixed tool_result + speaker text — keep text only
    JSON.stringify({
      type: "user",
      uuid: "mixed-tool-text",
      message: {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "t2",
            content: "should not land",
          },
          { type: "text", text: mixedOwnerText },
        ],
      },
    }),
    // 12. Codex developer injection — never owner/runner dialogue
    JSON.stringify({
      type: "response_item",
      payload: {
        type: "message",
        role: "developer",
        content: [
          { type: "input_text", text: "<permissions instructions> sandbox" },
        ],
      },
    }),
    // 13. Desktop Codex injection-only turn (kinds, no event_msg) — must not be owner
    JSON.stringify({
      type: "response_item",
      payload: {
        type: "message",
        role: "user",
        id: "msg-codex-inject-only",
        content: [
          { type: "input_text", text: codexInjectionText },
          { type: "input_text", text: "<environment_context> cwd=/tmp" },
        ],
        internal_chat_message_metadata_passthrough: {
          turn_id: "turn-inject-only",
          content_item_kinds: [
            "plugins.recommendations",
            "agents_md.instructions",
            "environments.environment_context",
          ],
        },
      },
    }),
    // 14. Same-turn injection + real user: injection kinds first
    JSON.stringify({
      type: "response_item",
      payload: {
        type: "message",
        role: "user",
        id: "msg-codex-inject-paired",
        content: [{ type: "input_text", text: codexInjectionText }],
        internal_chat_message_metadata_passthrough: {
          turn_id: "turn-paired",
          content_item_kinds: [
            "agents_md.instructions",
            "environments.environment_context",
          ],
        },
      },
    }),
    // 15. Desktop Codex real owner (content_item_kinds user.text) — no event_msg needed
    JSON.stringify({
      type: "response_item",
      payload: {
        type: "message",
        role: "user",
        id: "msg-codex-owner",
        content: [{ type: "input_text", text: codexOwnerText }],
        internal_chat_message_metadata_passthrough: {
          turn_id: "turn-paired",
          content_item_kinds: ["user.text"],
        },
      },
    }),
    // 16. event_msg.user_message has no provenance kinds — must NOT become owner
    // (exec volumes pair this with worker-entrypoint injection; cannot prove owner).
    JSON.stringify({
      type: "event_msg",
      payload: {
        type: "user_message",
        message: "# Coder worker entrypoint\n\nRead the baked role soul first",
        images: [],
        local_images: [],
        text_elements: [],
      },
    }),
    // 17. Codex rollout runner (response_item + output_text)
    JSON.stringify({
      type: "response_item",
      payload: {
        type: "message",
        role: "assistant",
        id: "msg-codex-runner",
        content: [{ type: "output_text", text: codexRunnerText }],
      },
    }),
    // 18. absorbed interjection: uuid-bearing queued_command is the only copy.
    // Enqueue has no uuid; api-request-blob is the request snapshot.
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      timestamp: "2026-10-23T01:55:34.530Z",
      sessionId: "41e95abf-1d71-4bea-9495-fe35efbc0a05",
      content: absorbedInterjectionText,
    }),
    JSON.stringify({
      type: "attachment",
      uuid: interjectionId,
      timestamp: "2026-10-23T01:55:34.530Z",
      attachment: {
        type: "queued_command",
        prompt: absorbedInterjectionText,
        source_uuid: "c0904867-1ab0-4298-8d80-5f7522dfd84c",
        delivery_id: "d28983fe-703c-413c-8e18-4d91bb122b53",
        commandMode: "prompt",
        origin: { kind: "human" },
        timestamp: "2026-10-23T01:55:34.530Z",
        humanTurn: true,
      },
    }),
    JSON.stringify({
      type: "api-request-blob",
      sessionId: "41e95abf-1d71-4bea-9495-fe35efbc0a05",
      message: {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_01E1oFBKjiqwX1jRswr8QQF4",
            content: "tool output",
            is_error: false,
          },
          {
            type: "text",
            text: `The user sent a new message while you were working:\n${absorbedInterjectionText}`,
          },
        ],
      },
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      timestamp: "2026-10-22T02:02:53.000Z",
      sessionId: "e4b50c8e-15c7-4c92-9263-959efadb24eb",
      content: undeliveredEnqueueText,
    }),
    // 19. first occurrence of duplicate id
    JSON.stringify({
      type: "assistant",
      uuid: duplicateId,
      message: {
        role: "assistant",
        content: [{ type: "text", text: "首现正文" }],
      },
    }),
    // 20. blank line followed by an unparsable line terminated by CRLF
    "",
    unparsableRaw,
    // 21. repeated id with distinct source text remains in the submitted range
    JSON.stringify({
      type: "assistant",
      uuid: duplicateId,
      message: {
        role: "assistant",
        content: [{ type: "text", text: "副本正文" }],
      },
    }),
    // 22. enqueue — not a speaker source
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: taskNotificationText,
    }),
    // 23. paired dequeue
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    // 24. user with origin.kind=task-notification — not owner
    JSON.stringify({
      type: "user",
      uuid: "msg-task-notif-mat",
      origin: { kind: "task-notification" },
      message: {
        role: "user",
        content: taskNotificationMatText,
      },
    }),
    // 25–27. human input projects from its user line, not the enqueue
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: humanOriginText,
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    JSON.stringify({
      type: "user",
      uuid: "msg-human-origin-mat",
      origin: { kind: "human" },
      message: {
        role: "user",
        content: [{ type: "text", text: humanOriginText }],
      },
    }),
    // 28–30. live majority peer: hostInjected, no origin.body; wrap text ≠ enqueue
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: peerOriginEnqueueContent,
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    JSON.stringify({
      type: "user",
      uuid: "msg-peer-origin-mat",
      origin: {
        kind: "peer",
        from: "local_peer-session-1",
        hostInjected: true,
        fromMode: "bypass",
      },
      message: {
        role: "user",
        content: [{ type: "text", text: peerOriginMatText }],
      },
    }),
    // 28b–28d. peer queued_command is not owner; origin.kind=peer, not a text join.
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: peerOriginEnqueueContent + "\n<!--remove-path-->",
    }),
    JSON.stringify({
      type: "attachment",
      uuid: "att-peer-remove-1",
      attachment: {
        type: "queued_command",
        commandMode: "prompt",
        prompt: peerOriginEnqueueContent + "\n<!--remove-path-->",
        origin: {
          kind: "peer",
          from: "local_peer-session-1",
          hostInjected: true,
          fromMode: "bypass",
        },
      },
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "remove",
      content: peerOriginEnqueueContent + "\n<!--remove-path-->",
      reason: "absorbed_mid_turn",
    }),
    // 28e–28g. owner interjection quoting peer body — attachment, not enqueue.
    JSON.stringify({
      type: "attachment",
      uuid: peerQuoteInterjectionId,
      attachment: {
        type: "queued_command",
        prompt: peerQuoteInterjectionText,
        commandMode: "prompt",
        origin: { kind: "human" },
      },
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    JSON.stringify({
      type: "assistant",
      uuid: "msg-after-peer-quote",
      message: {
        role: "assistant",
        content: [{ type: "text", text: "知道了，先按你的意见。" }],
      },
    }),
    // 31. non-queue user with origin.kind=human must still enter as owner
    JSON.stringify({
      type: "user",
      uuid: humanOriginDirectId,
      origin: { kind: "human" },
      message: {
        role: "user",
        content: [{ type: "text", text: humanOriginDirectText }],
      },
    }),
    // 32–34. missing-origin queued_command with the fixed prefix — not owner
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: removeMachineText,
    }),
    JSON.stringify({
      type: "attachment",
      uuid: "att-remove-machine-1",
      attachment: {
        type: "queued_command",
        commandMode: "task-notification",
        prompt: removeMachineText,
        timestamp: "2026-09-04T04:25:29.167Z",
      },
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "remove",
      content: removeMachineText,
      reason: "absorbed_mid_turn",
    }),
    // 35–37. slash command and arguments project from the human user line
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: slashEnqueueText,
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    JSON.stringify({
      type: "user",
      uuid: slashUserId,
      origin: { kind: "human" },
      message: {
        role: "user",
        content: slashUserText,
      },
    }),
    // 38–40. enqueue is not a source; an untyped user line of the same words still is.
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: bareMachineText,
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    JSON.stringify({
      type: "user",
      uuid: "msg-bare-machine-mat",
      message: {
        role: "user",
        content: bareMachineText,
      },
    }),
    // 41–43. origin.kind=task-notification on the user line excludes that line.
    // The enqueue is not a source either.
    JSON.stringify({
      type: "queue-operation",
      operation: "enqueue",
      content: "<system-reminder>\nbackground shell exited\n</system-reminder>",
    }),
    JSON.stringify({
      type: "queue-operation",
      operation: "dequeue",
    }),
    JSON.stringify({
      type: "user",
      uuid: "msg-system-reminder-mat",
      origin: { kind: "task-notification" },
      message: {
        role: "user",
        content: [
          {
            type: "text",
            text: "<system-reminder>\nbackground shell exited\n</system-reminder>",
          },
        ],
      },
    }),
    // Content-block prompt: text block is the speech; image bytes are not.
    JSON.stringify({
      type: "attachment",
      uuid: arrayPromptId,
      attachment: {
        type: "queued_command",
        prompt: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: "image/jpeg",
              data: "image-bytes-not-speech",
            },
          },
          { type: "text", text: arrayPromptText },
        ],
        source_uuid: "array-prompt-source",
        commandMode: "prompt",
        origin: { kind: "human" },
      },
    }),
    // Missing origin, text extracted from a block: fixed prefix still excludes.
    JSON.stringify({
      type: "attachment",
      uuid: "array-task-prefix",
      attachment: {
        type: "queued_command",
        prompt: [{ type: "text", text: taskNotificationText }],
        commandMode: "task-notification",
      },
    }),
    // Missing-origin human queued_command (no origin object) is owner and keeps its uuid.
    JSON.stringify({
      type: "attachment",
      uuid: missingOriginHumanId,
      attachment: {
        type: "queued_command",
        prompt: missingOriginHumanText,
        source_uuid: "source-missing-origin-human",
        commandMode: "prompt",
      },
    }),
    // Missing-origin ci-monitor has no other structured kind; it stays owner.
    JSON.stringify({
      type: "attachment",
      uuid: ciMonitorId,
      attachment: {
        type: "queued_command",
        prompt: ciMonitorText,
        source_uuid: "ci-source",
        delivery_id: "ci-delivery",
        commandMode: "prompt",
        timestamp: "2026-10-01T00:00:00.000Z",
      },
    }),
    // Named non-human origin on the attachment is not owner.
    JSON.stringify({
      type: "attachment",
      uuid: taskNotificationAttachmentId,
      attachment: {
        type: "queued_command",
        prompt: taskNotificationText,
        source_uuid: "task-origin-source",
        commandMode: "task-notification",
        origin: { kind: "task-notification" },
      },
    }),
    // Same words at different times: attachment and user line each stay.
    JSON.stringify({
      type: "attachment",
      uuid: repeatedAttachmentId,
      timestamp: "2026-10-23T01:00:00.000Z",
      attachment: {
        type: "queued_command",
        prompt: repeatedInputText,
        commandMode: "prompt",
        origin: { kind: "human" },
        timestamp: "2026-10-23T01:00:00.000Z",
      },
    }),
    JSON.stringify({
      type: "user",
      uuid: repeatedUserId,
      timestamp: "2026-10-23T02:00:00.000Z",
      origin: { kind: "human" },
      message: { role: "user", content: repeatedInputText },
    }),
  ];
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, rows.join("\n"), "utf8");
  // Line numbers are 1-based physical lines matching the file we just wrote.
  return {
    path,
    plainOwnerId,
    plainOwnerText,
    ownerId,
    emptyEnqueueOwnerId,
    emptyEnqueueOwnerText,
    runnerId,
    mixedOwnerText,
    codexOwnerText,
    codexRunnerText,
    codexInjectionText,
    interjectionId,
    absorbedInterjectionText,
    undeliveredEnqueueText,
    missingOriginHumanId,
    missingOriginHumanText,
    ciMonitorId,
    ciMonitorText,
    repeatedInputText,
    repeatedAttachmentId,
    repeatedUserId,
    taskNotificationAttachmentId,
    slashUserId,
    slashUserText,
    arrayPromptId,
    arrayPromptText,
    duplicateId,
    taskNotificationText,
    humanOriginText,
    peerOriginText,
    peerQuoteInterjectionId,
    peerQuoteInterjectionText,
    humanOriginDirectId,
    humanOriginDirectText,
    removeMachineText,
    slashEnqueueText,
    bareMachineText,
    unparsableRaw,
    // rows[] length is the physical line count of the written session file.
    lastLine: rows.length,
  };
}
