/** One shared terminating receipt contract for review officers (#1028 / #1055). */
import { Type } from "typebox";

import { withTerminatingOutputDeclarations } from "./package-contracts/terminating-infrastructure.ts";

export const REVIEW_SUBMISSION_OUTPUT_TOOL_NAME = "ak_submission_output" as const;

/** Single schema copy of the review queue words. Runtime membership reads this set. */
export const REVIEW_QUEUE_WORDS = ["converged", "continue", "escalate"] as const;
export type ReviewQueueWord = (typeof REVIEW_QUEUE_WORDS)[number];
export const REVIEW_QUEUE_STATUSES: ReadonlySet<string> = new Set(REVIEW_QUEUE_WORDS);

const reviewStatusField = Type.Union(
  [
    Type.Literal(REVIEW_QUEUE_WORDS[0]),
    Type.Literal(REVIEW_QUEUE_WORDS[1]),
    Type.Literal(REVIEW_QUEUE_WORDS[2]),
  ],
  {
    description: "审核席本轮裁决的判别状态。",
  },
);

/** Shared optional review narrative fields (generation guidance only). */
const reviewNarrativeFields = {
  findings: Type.Optional(Type.Unknown({ description: "审核发现，原样留存" })),
  reason: Type.Optional(Type.Unknown({ description: "上呈理由" })),
  violations: Type.Optional(Type.Unknown({ description: "违规条目" })),
  conflicts: Type.Optional(Type.Unknown({ description: "待决冲突" })),
  fix: Type.Optional(Type.Unknown({ description: "仅 continue 时填补救说明（可写 summary 摘要，其余内容原样留存）；没有就填 null" })),
  classes: Type.Optional(Type.Unknown({ description: "已裁决 finding 类；可说明 name、owner、boundary、disposition，原样留存" })),
  note: Type.Optional(Type.Unknown({ description: "裁决附注" })),
  evidence: Type.Optional(Type.Unknown({ description: "留存证据" })),
  decisionGate: Type.Optional(Type.Unknown({ description: "需人权威处置的问题与选项；可说明 question、options，原样留存" })),
} as const;

/**
 * One object root. Codex structured output rejects a root anyOf, and status
 * stays a required three-state enum with no omitted-status failure branch.
 * External-dependency failure while the seat can still submit:
 * docs/adr/0057-schema-narrowing-cuts-the-required-set-not-the-declared-set.md
 */
export const reviewSubmissionSchema = withTerminatingOutputDeclarations(
  Type.Object(
    {
      status: reviewStatusField,
      ...reviewNarrativeFields,
    },
    { additionalProperties: true },
  ),
);

/**
 * #1195 notary clause row: original ticket text, owner uuid (or null),
 * the runner line that utterance answered and what it asked about, and a one-line derivation.
 * Generation-required on notary only; package still records as-is.
 */
export const notaryClauseItemSchema = Type.Object(
  {
    clause: Type.String({
      description: "票面条款原文（改变实际行为的条款；不合并、不改写）；票面点名为法源的 ADR 里本票新写或改过的决定句也算一条，前缀文件名照抄",
    }),
    ownerUuid: Type.Union([Type.String(), Type.Null()], {
      description: "推出该条的陛下原话 uuid；无原话则 null",
    }),
    answered: Type.Union([Type.String(), Type.Null()], {
      description:
        "那句原话所答的 runner 句原文（问句、选项、表格行，照抄）；陛下独立提出、不是在答谁的，填 null",
    }),
    askedObject: Type.Union([Type.String(), Type.Null()], {
      description: "所答那句问的是哪件事：照抄 answered 里点名对象的原词，不转述、不概括（那句问「缓存是解禁还是维持禁令」，这格就是「缓存禁令」，不是「运行时 DRY 修复」）；answered 为 null 时同为 null",
    }),
    derivation: Type.String({
      description:
        "一句推导：从原话哪个意思到该条款。answered 不为 null 时，条款的对象须在 askedObject 之内，或另有原话点名更大的对象，ownerUuid 才站得住，否则填 null；陛下独立提出的原话直接按它的意思推",
    }),
    sealed: Type.Union(
      [Type.Literal("最后一签时已在条款表"), Type.Literal("最后一签后才出现在票面")],
      {
        description:
          "对照起居录里本票最后一次签押（给事中／符宝郎 converged）那一轮符宝郎交的条款表：这条当时在不在。签押后才改进票面的条款是后者，没有过庭，不是现行票面；后者只在受审之物是大理寺的判词、修法方向或收敛的实现时出现。受审的是给事中对票面的判词（票庭，含修订后重送的），或票庭尚无签押、签押那一轮没有可对照的表，不论受审之物为何，每条都是前者。现行票面的更新时间只是线索（评论也会改它），定夺看条款在不在那张表里；表漏列的不算后者，拿不准就查 issue 的编辑记录",
      },
    ),
  },
  { additionalProperties: true },
);

export const notaryClausesField = Type.Array(notaryClauseItemSchema, {
  description:
    "票面逐条核旨表，每一轮都填，不论本轮受审的是票面还是大理寺的判词：现行票面每条改变实际行为的条款的原文（含票面点名为法源的 ADR 里本票新写或改过的决定句）、陛下原话 uuid、推导、是否在最后一签时就在表里。无原话则 ownerUuid 为 null。真无票对象没有票面，填空数组。",
});

/**
 * Notary ADR-landing row (2026-10-30, 陛下: summoned by the countersign gate, the notary checks the grill's ADR
 * against the owner's words). One row per owner decision at the direction/design/decision level; two row shapes,
 * no third: the ADR text carries the sentence (adr filled, 落了) or it does not (adr null, 未落). A ticket clause,
 * a CLAUDE.md index line, a verdict citation or an ADR title is not a landing.
 */
const adrRowBase = {
  ownerUuid: Type.String({ description: "陛下拍定那句原话的 uuid" }),
  decided: Type.String({
    description: "那句拍定了什么：照原词，不概括、不合并（四层分工、四条规矩、账本只存事实……一条一行）",
  }),
};
export const notaryAdrRowSchema = Type.Union([
  Type.Object(
    {
      ...adrRowBase,
      adr: Type.String({ description: "落处：docs/adr 文件名＋文内承载这条拍定的那一句原文（照抄）" }),
      landed: Type.Literal("落了：ADR 文内有承载它的句子"),
    },
    { additionalProperties: true },
  ),
  Type.Object(
    {
      ...adrRowBase,
      adr: Type.Null(),
      landed: Type.Literal(
        "未落：ADR 文内没有承载它的句子；票面条款写了、CLAUDE.md 一类索引说某份 ADR 含它、判词引过它、ADR 标题像，都不是落处",
      ),
    },
    { additionalProperties: true },
  ),
]);

export const notaryAdrField = Type.Array(notaryAdrRowSchema, {
  description:
    "ADR 落处表：受审之物是给事中对票面的判词（票庭）时填——起居录与源卷里陛下拍定的、该进 ADR 的决定（架构形状、分层与边界、技术选型、刻意偏离常规的做法：难逆、读代码的人会问为什么的那类），每条一行，到 docs/adr 里找承载它的那一句；怎么测、怎么分支合入、数据怎么补、字段叫什么这类办事方法与票内细节不列。进不进、写在哪份由你按此尺判，不呈陛下；该进而未落的行按结论封驳，点名该补哪份 ADR。受审之物是大理寺的判词、修法方向或收敛的实现时为空数组。",
});

/**
 * Notary generation schema (#1195): shared review face plus
 * required top-level clauses. Package execute does not reject a missing table.
 */
export const notaryReviewSubmissionSchema = withTerminatingOutputDeclarations(
  Type.Object(
    {
      status: reviewStatusField,
      ...reviewNarrativeFields,
      clauses: notaryClausesField,
      adr: notaryAdrField,
    },
    { additionalProperties: true },
  ),
);

/** Inspector whole-ticket complexity row: one quality-law deletion clause, answered for the whole ticket. */
export const ticketComplexityRowSchema = Type.Object(
  {
    class: Type.String({ description: "照抄《质量法》里那一句要求删除、合并、复用或不另写的条文" }),
    hits: Type.Array(Type.String(), {
      description: "本票净增里命中这一句的每一处 path:line，并写删到哪、并到哪；打开看过才算。一处没有为空数组，没有第三种答法",
    }),
    checked: Type.String({
      description: "为这一条打开比对过的几处 path:line：hits 为空时写每处为什么不算，不能只写未发现；有命中时写比对了哪些地方、命中在哪找到",
    }),
  },
  { additionalProperties: true },
);

/**
 * Inspector whole-ticket mechanism row: one added line that keeps state across calls, locks, caches, or adds a dependency.
 * Two row shapes, no third: the framework's example manages without the layer (official filled, 删), or it carries the
 * same layer itself (official null, 留). The union sits inside the array item, never at the root (see reviewSubmissionSchema).
 */
const mechanismRowBase = {
  where: Type.String({
    description:
      "本票生产代码净增里的那一行 path:line：新增依赖行、跨调用保存的状态（模块级或实例级的字典、集合、列表、LRU 等）、锁、缓存装饰或包装；一行一条，照 diff 列，不合并；测试夹具不列",
  }),
  keeps: Type.String({ description: "这一行让什么东西在两次调用之间留下来，或挡住什么" }),
  layer: Type.Integer({ description: "从本票起点到 HEAD，这是第几处这样的新增（含前几轮已署过的）" }),
} as const;

const MECHANISM_FRAMEWORK_RULE =
  "框架是仓库 ADR 或票面点名的那一个（读写模型、Web、测试等框架），不是席位自选；实现这一层所用的库（ORM、缓存库、解析库）不是框架，它的 API 页或示例填不进这格——那答的是「这层怎么做」，这格问的是「示范不带这层怎么办」";

/**
 * The two row shapes of the 存废尺 (existence ruler), with any extra per-row fields a seat needs.
 * `base` names the thing (a production line for 台院／大理寺／审刑院, a ticket clause for 中书省／给事中);
 * `labels` are the two dispositions (删／留 for code, 不要／要 for clauses). The coupling is the same everywhere:
 * official filled = the example manages without it; official null = the example carries the same layer.
 */
type RowFields = Record<string, ReturnType<typeof Type.String> | ReturnType<typeof Type.Integer> | ReturnType<typeof Type.Union>>;
const existenceRowUnion = (
  base: RowFields,
  labels: { readonly without: string; readonly carries: string; readonly evidenceField: string },
  extra: RowFields = {},
) =>
  Type.Union(
    [
      Type.Object(
        {
          ...base,
          official: Type.String({
            description: `这段代码所属应用框架的官方示范里，不带这一层时同一关切怎么处理：先写框架名，再链接＋原句（示范里直接读、直接查、交给框架哪项设置）。${MECHANISM_FRAMEWORK_RULE}`,
          }),
          disposition: Type.Literal(labels.without, { description: "official 填了字，这一行只能是这个处置" }),
          ...extra,
        },
        { additionalProperties: true },
      ),
      Type.Object(
        {
          ...base,
          official: Type.Null({
            description: `示范代码本身就为同一关切带同样的状态、锁、缓存或依赖：填 null，并在 ${labels.evidenceField} 末尾写框架名与示范里那一处。${MECHANISM_FRAMEWORK_RULE}`,
          }),
          disposition: Type.Literal(labels.carries, { description: "official 为 null，这一行只能是这个处置" }),
          ...extra,
        },
        { additionalProperties: true },
      ),
    ],
    { description: `两种行形，没有第三种：示范不带这一层也处理得了（official 填字，${labels.without.split("：")[0]}）；示范本身就带同样的层（official null，${labels.carries.split("：")[0]}）` },
  );

const MECHANISM_LABELS = { without: "删：示范不带这一层也处理得了", carries: "留：示范本身就为同一关切带同样的层", evidenceField: "keeps" } as const;
const mechanismRowUnion = (extra: RowFields = {}) => existenceRowUnion(mechanismRowBase, MECHANISM_LABELS, extra);

export const mechanismRowSchema = mechanismRowUnion();

/** Auditor row: the inspector row plus what the judge's verdict said about this layer, verbatim, or null when the verdict never touched it. */
export const auditorMechanismRowSchema = mechanismRowUnion({
  judgeSaid: Type.Union([Type.String(), Type.Null()], {
    description: "大理寺判词里裁到这一层的那句原文（照抄）；判词没提这一层，填 null",
  }),
});

/** 存废尺 row for a ticket clause: what the clause makes exist, against the framework's example. */
const clauseRowBase = {
  clause: Type.String({ description: "现行票面里让某个机制存在的那条条款原文（照抄，不合并、不改写）" }),
  kind: Type.Union(
    [Type.Literal("明写机制：条款自己点名了状态、表、缓存、锁、依赖"), Type.Literal("只写结果：条款只提要求，现状代码满足不了，得长出机制才做得到")],
    { description: "两类都要列。第二类最容易漏：零重复、跨提交不重读、不建豁免、每 X 只做一次、永不 Y——这种句子没写机制两个字，却只能靠新状态、缓存、失效规则满足；先打开现状代码核一遍它做不做得到，做不到就是这类" },
  ),
  makes: Type.String({ description: "这条条款落实后会让什么东西存在：跨调用保存的状态、缓存、锁、失效规则、预计算、新依赖；写出它的形状。只写结果的条款，写满足它必须长出的那样东西" }),
} as const;
const CLAUSE_LABELS = { without: "不要：示范不带这一层也处理得了", carries: "要：示范本身就为同一关切带同样的层", evidenceField: "makes" } as const;
export const clauseExistenceRowSchema = existenceRowUnion(clauseRowBase, CLAUSE_LABELS);

/**
 * 架构归位表 (architecture table) rows, shared by 中书省 and 给事中. Two duties, two row kinds:
 * 遵循 — one row per thing the draft puts into code, placed into a layer of the established architecture
 * (the layer table and rules in docs/adr or the ticket-named 法源); 核架构 — one row per clause of that
 * architecture, checked against how the chosen framework's official docs and recognized references
 * handle the same concern. The literal cells leave no third answer; the package records the rows as-is.
 */
const ARCH_FIT_RULE = "既有架构＝docs/adr 里的层表与规矩，或票面点名的法源里的层表与规矩；分层配置（import-linter 一类）与代码现状是要核对的对象，不是法源";
const archFitBase = {
  kind: Type.Literal("遵循：稿里一样进代码的东西归到既有架构的层里"),
  item: Type.String({ description: "稿里那样东西的原句（照抄）：模块、类、表、调用路径、入口、分层配置里的一档" }),
  layer: Type.String({ description: `它该属的那一层：法源（docs/adr 文件名或票面票号）＋那层分工的原句（照抄）；层表里没有能放它的层，写「法源无此层」。${ARCH_FIT_RULE}` }),
  today: Type.String({ description: "打开代码：这层现在装着什么、这件事现在由谁承担（模块或路径）；没有就写没有" }),
} as const;
const archVerifyBase = {
  kind: Type.Literal("核架构：既有架构的一条条款对照外界做法"),
  clause: Type.String({ description: "既有架构的一条条款原句（层表一行或一条规矩，照抄）＋法源" }),
  reference: Type.String({ description: "联网查到的参照：所选框架官方文档、公认架构资料里承担同一关切的做法——链接＋原句；查不到写搜了什么、在哪搜" }),
} as const;
export const architectureRowSchema = Type.Union(
  [
    Type.Object(
      {
        ...archFitBase,
        fit: Type.Union(
          [Type.Literal("合：同层复用——现状已有的那样东西承担，不新建"), Type.Literal("合：同层新增——新建，但在这层法源写的分工之内")],
          { description: "归到法源层表里的某一层、且在那层分工之内，才是合" },
        ),
      },
      { additionalProperties: true },
    ),
    Type.Object(
      {
        ...archFitBase,
        fit: Type.Union(
          [
            Type.Literal("不合：新开一层或一档——法源的层表里没有这一层；写在两层之间、「不是第 N 个 X」、给分层配置加一档，都算"),
            Type.Literal("不合：跨层或反向依赖——法源只许往下依赖，这样东西反着依赖、或越过中间那层直接碰"),
            Type.Literal("不合：进了这层分工之外的事——法源写这层只许／只做什么，这件事不在其中"),
          ],
          { description: "三种不合，没有第四种；不合的行不由宰相或签发方答，归陛下" },
        ),
        rule: Type.String({ description: "被违的那条分工或规矩的原句（照抄）" }),
      },
      { additionalProperties: true },
    ),
    Type.Object(
      {
        ...archVerifyBase,
        verdict: Type.Union(
          [
            Type.Literal("合理：参照里同一关切的做法与本条一致，或本条是刻意偏离且法源写了为什么"),
            Type.Literal("查不到参照：reference 写明搜了什么"),
          ],
          { description: "没有建议要呈、也没有陛下拍过的凭据时的两种答法" },
        ),
      },
      { additionalProperties: true },
    ),
    Type.Object(
      {
        ...archVerifyBase,
        verdict: Type.Literal("已拍：陛下对这一点拍过，decidedBy 给凭据，不再呈"),
        decidedBy: Type.String({
          description: "拍过的凭据：起居录里陛下那句原话的 uuid，或 ADR 编号＋文内拍定原句（照抄）；拿不出凭据的不是已拍，按合理／查不到／可改进答",
        }),
      },
      { additionalProperties: true },
    ),
    Type.Object(
      {
        ...archVerifyBase,
        verdict: Type.Literal("可改进：参照里有更简单或更一致的做法，suggestion 一句，呈陛下"),
        suggestion: Type.String({ description: "一句建议：改哪条、改成什么、参照里的依据；陛下拍不拍由陛下定" }),
      },
      { additionalProperties: true },
    ),
  ],
  { description: "五种行形：遵循·合／遵循·不合（带 rule）／核架构·合理或查不到／核架构·已拍（带 decidedBy）／核架构·可改进（带 suggestion）" },
);
const ARCH_TABLE_COMMON =
  "架构归位表：先盘既有架构——docs/adr 与票面点名法源里的层表与规矩，再打开分层配置与代码看每层现在装着什么、有没有法源里没有的层。遵循行：稿里每样进代码的东西各一行，归到法源的层里；核架构行：既有架构每条条款各一行，联网找所选框架官方文档与公认资料里承担同一关切的做法，附链接与原句。法源里既没有层表也没有架构规矩时才为空数组，并在 note 写明；只有规矩没有层表的，遵循行的 layer 写被核的那条规矩原句，核架构行按规矩逐条列。";
export const secretariatArchitectureField = Type.Array(architectureRowSchema, {
  description: `${ARCH_TABLE_COMMON}有「不合」或「可改进」行，status 只能是 escalate：不合行的原文与两边（改稿归位／改架构）、可改进的建议，都列进 decisionGate 由陛下拍，不出给宰相答。`,
});
export const countersignArchitectureField = Type.Array(architectureRowSchema, {
  description: `${ARCH_TABLE_COMMON}有「不合」行不得署：票面意在改架构的上呈，否则封驳退签发方归位；有「可改进」行上呈，建议附原文。`,
});

/** Countersign generation schema: shared review face plus the 存废尺 over the current ticket's clauses (package records as-is). */
export const countersignSubmissionSchema = withTerminatingOutputDeclarations(
  Type.Object(
    {
      status: reviewStatusField,
      ...reviewNarrativeFields,
      existence: Type.Array(clauseExistenceRowSchema, {
        description:
          "存废尺：现行票面每条让机制存在的条款各一行——明写机制的，和只写结果要求、现状代码满足不了的，两类都算——到 ADR／票面点名的应用框架官方示范里看不带它时同一关切怎么处理。有「不要」行在，不得署，封驳或上呈并点名那条。票面已写、前轮判词要求过、签发方答过、陛下对别的题点过头，都不是「要」的理由；「要」只认示范里带同样的层。一条没有为空数组。",
      }),
      architecture: countersignArchitectureField,
    },
    { additionalProperties: true },
  ),
);

/** Judge row: the mechanism row plus where the layer comes from — the implementation under judgment, or the judge's own prescription. */
export const judgeMechanismRowSchema = mechanismRowUnion({
  origin: Type.Union(
    [Type.Literal("实现净增：本票起点到所审 HEAD 的生产代码里已有的"), Type.Literal("本判处方：本轮判词的处方或约束落实后会长出的")],
    { description: "这一层从哪来。处方行的 where 写处方原文而不是 path:line；处方会长出示范不带的层，处方本身就不能开" },
  ),
});

/** Judge generation schema: shared review face plus the 存废尺 over everything the verdict rules on (package records as-is). */
export const judgeSubmissionSchema = withTerminatingOutputDeclarations(
  Type.Object(
    {
      status: reviewStatusField,
      ...reviewNarrativeFields,
      mechanisms: Type.Array(judgeMechanismRowSchema, {
        description:
          "存废尺：所审实现从本票起点到 HEAD 生产代码新增的每一处依赖行、跨调用状态、锁、缓存装饰或包装各一行（origin 实现净增），再加本轮判词每条处方或约束落实后会长出的每一层各一行（origin 本判处方）。每行只问一件事：这一关切（读复用、并发、失效……）在 ADR／票面点名的应用框架官方示范里怎么处理——示范不带这一层也处理得了，就是删；不问票面那句要求能不能靠示范满足。票面要求超过示范的，行照填删，那句要求上呈。有「删」行：实现里的，判删或上呈，不得据以署收敛；处方里的，那条处方不能开。票面已写、前轮判词要求过、施工自述、陛下对别的题点过头，都不是「留」的理由。行只能进这张表：不另开字段存放，不留「待定」；一处没有为空数组。",
      }),
    },
    { additionalProperties: true },
  ),
);

/** Inspector generation schema: shared review face plus the required whole-ticket complexity answer (package records as-is). */
export const inspectorSubmissionSchema = withTerminatingOutputDeclarations(
  Type.Object(
    {
      status: reviewStatusField,
      ...reviewNarrativeFields,
      suspect: Type.String({
        description: "整票里最可疑、最像能删能并的一处 path:line，以及为什么留着；说不清就该进 hits",
      }),
      ticketComplexity: Type.Array(ticketComplexityRowSchema, {
        description:
          "整票复杂度：本票起点（本分支与家族分支或目标分支的 git merge-base）到 HEAD 的生产与测试净增，对《质量法》里每一句要求删除、合并、复用或不另写的条文各答一行。前几轮已署过的改动也算在内。",
      }),
      mechanisms: Type.Array(mechanismRowSchema, {
        description:
          "整票机制层：本票起点到 HEAD 生产代码新增的每一处依赖行、跨调用状态、锁、缓存装饰或包装，各一行，前几轮已署过的也列，测试夹具不列；一处没有为空数组。",
      }),
    },
    { additionalProperties: true },
  ),
);

/** Auditor generation schema: shared review face plus the complexity account of the implementation the verdict ruled on (package records as-is). */
export const auditorSubmissionSchema = withTerminatingOutputDeclarations(
  Type.Object(
    {
      status: reviewStatusField,
      ...reviewNarrativeFields,
      mechanisms: Type.Array(auditorMechanismRowSchema, {
        description:
          "复杂度账：大理寺本轮判词所裁的实现，从本票起点到该 HEAD 生产代码新增的每一处依赖行、跨调用状态、锁、缓存装饰或包装，各一行（同台院机制层表），再写判词对这一层说了什么；一处没有为空数组。判词署了而表里有「删」行判词没处置，就是错署。",
      }),
      runtime: Type.Array(
        Type.Object(
          {
            entry: Type.String({ description: "入口：一个用户操作——用户或外部程序做一次、拿到结果的那一下——和你触发它所跑的命令原文；借测试或探针触发也行，记的是这一操作。票面、判词、施工记录、台院回执里点名过的每个用户操作都要有一行，一个不漏，再加你自己选的；测试、代码检查、类型检查本身不列行；数字只认自己跑出来的，不抄记录" }),
            atBase: Type.String({ description: "在本票起点（本分支与家族分支或目标分支的 git merge-base，同台院）上跑这一入口的机器输出：用时、SQL／读次数、峰值内存等能读到的数字；入口是本票新加、票起点上没有的，写「票起点无此入口」" }),
            atHead: Type.String({ description: "在所裁 HEAD 上跑同一入口的机器输出，同一机器同一环境" }),
            judgeSaid: Type.Union([Type.String(), Type.Null()], { description: "判词对这一入口快慢说的那句原文（照抄）；没说填 null" }),
            compared: Type.Union(
              [Type.Literal("HEAD 比票起点慢或读得多"), Type.Literal("HEAD 不比票起点慢、不多读"), Type.Literal("无从比：票起点无此入口、到上限没量，或这一端跑失败")],
              { description: "只认 atBase 与 atHead 并排的数字：用时或读次数任一变大就是第一种，用时只多出百分之几秒以内的不算（陛下：「0.01秒的东西不需要」）；一次性成本、CI 另算、不阻断都不是理由。第三种给三类行：票起点上不存在的入口（atBase 写「票起点无此入口」），到两分钟上限还没量的（没量的那一端写「没量」，不算跑失败；量过的一端跑失败了仍算），或任一端跑失败（把失败输出原样写进那一端）；跑失败的行，判词署了、或封驳没把它列入送修，不得 converged；只在票起点失败、所裁 HEAD 跑通而判词裁为已修的，和陛下明令拆到别的票去修、判词点名那张票的，不在此限" },
            ),
          },
          { additionalProperties: true },
        ),
        {
          description:
            "性能账（受审之物是大理寺判词时填；受审太医署时此表与 mechanisms 都为空数组）：票面涉及的用户操作，每个一行，票起点与所裁 HEAD 各亲跑一次并排记；至少一行是票起点上就有、两端都跑出数字的既有入口。有一行 compared 为「慢或读得多」而 judgeSaid 为 null，判词就是署了没处置，status 不能是 converged；有跑失败的行（只在票起点失败、所裁 HEAD 跑通而判词裁为已修的，和陛下明令拆到别的票去修、判词点名那张票的，除外）而判词署了、或封驳没把它列入送修，或没有一行可比，status 同样不能是 converged。",
        },
      ),
    },
    { additionalProperties: true },
  ),
);

export type ReviewSubmission = { readonly status?: unknown; readonly [key: string]: unknown };
