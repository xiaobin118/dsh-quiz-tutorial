# Learning model and local history

In v1.6, [item feedback](item-quality.md) has its own `quiz.quality` v1 event.
Grading, diagnosis, BKT and scheduling only project attempts.

In v1.5, `buildQuizDashboardView(...).recommendations` uses the same retained
observations as the student model. Valid attempts dated in the future count
only as prior exposure until their timestamp. The optional subject filter
limits candidate questions, never the evidence set. See [selection rules](adaptive-selection.md).

The v1.4 [student model and schedule](student-model.md) are derived from the
full retained flat projection. `buildQuizDashboardView(...).student` contains
the joined model and schedule rows plus exclusion counts. Period filters still
apply to statistics and misconception diagnosis. There are no new storage keys,
event versions or migrations. Replaying or copying a request creates no event.

This is the reference for the v1.2.0 learning-history feature and the v1.3.0
evidence/event-v2 extensions (unreleased): how an attempt is defined, how the
derived statistics and misconception evidence are computed, and how the local
store is kept. The feature is intentionally local-only: the browser's
`localStorage` is the only place attempts live, there is no host route, no
upload and no sync. The focused design rationale for diagnosis and targeted
variant requests is in [cognitive-diagnosis.md](cognitive-diagnosis.md).

This document is the **quiz event and storage reference**. For the broader
Learning Core / Quiz boundary and the planned DSH Teacher migration, see
[architecture.md](architecture.md).

Code map:

- `client/src/base.js` — storage keys and the 2000/512 KiB caps.
- `client/src/learning-core.js` — generic `LearningEvent` validation, the event
  store codec, period filtering and the general learning-activity summary.
- `client/src/history.js` — the quiz adapter: attempt construction,
  fingerprinting, `quiz.attempt` payload validation, legacy store migration,
  and append/clear/deck-purge operations.
- `client/src/analytics.js` — pure quiz analytics over the flat attempt
  projection, the Markdown learning summary and UI-facing view selectors.
- `client/src/diagnosis.js` — pure misconception evidence, aggregation, review
  states/plan, related questions and targeted request Markdown.
- `client/src/page.js` — records one attempt per submission (event v2).
- `client/src/learning-ui.js` — confidence picker and the learning dashboard
  with diagnosis evidence and copy-request actions.
- `client/src/notebook.js` — mistake notebook; v1.3.0 adds a per-mistake
  diagnosis panel reusing the same pure evidence view and request helpers.

## Event envelope and quiz projection

Every stored record is a `LearningEvent` envelope. Quiz submissions use the
exact pair `source: "quiz"`, `type: "quiz.attempt"`; everything quiz-specific
lives in `payload`. Other event types may use the same envelope later.

```json
{
  "schemaVersion": 1,
  "id": "att-1",
  "source": "quiz",
  "type": "quiz.attempt",
  "timestamp": 1000000,
  "subject": "机器学习",
  "knowledgeIds": ["ml.clustering.kmeans"],
  "payload": {
    "deckId": "deck-a",
    "questionId": "q1",
    "questionVersion": "qfv1:0123456789abcdef",
    "topic": "梯度下降",
    "selected": [0],
    "correctAnswers": [0],
    "isCorrect": true,
    "confidence": null,
    "mode": "practice",
    "attemptNumber": 1,
    "explanationViewedBefore": false,
    "misconceptionIds": []
  }
}
```

`startedAt`, `activeDurationMs` and `variantFamilyId` are optional payload
fields. In a stored known quiz v1 event, timing is canonical: the envelope
`timestamp` is an integer millisecond value, `startedAt` (when present) is at or
before it, and a canonical event with `startedAt` also carries
`activeDurationMs = timestamp - startedAt` (an event with `startedAt` alone is
quarantined; `activeDurationMs` may appear alone).

v1.3.0 introduces an **explicit version 2** of the same quiz event type for new
submissions. The v1 shape and its meaning stay frozen. Version 2 adds
submission-time snapshots and optional relationship/verification metadata:

```json
{
  "schemaVersion": 2,
  "id": "att-2",
  "source": "quiz",
  "type": "quiz.attempt",
  "timestamp": 1000000,
  "subject": "操作系统",
  "knowledgeIds": ["os.semaphore"],
  "payload": {
    "deckId": "os-sync",
    "questionId": "q2",
    "questionVersion": "qfv1:0123456789abcdef",
    "topic": "信号量",
    "selected": [2],
    "correctAnswers": [0],
    "isCorrect": false,
    "confidence": 3,
    "mode": "practice",
    "attemptNumber": 1,
    "explanationViewedBefore": false,
    "misconceptionIds": ["semaphore.overrelease"],
    "misconceptionSnapshots": [
      {
        "id": "semaphore.overrelease",
        "optionIndexes": [2],
        "knowledgeId": "os.semaphore",
        "label": "把 V 操作当成无条件下发许可",
        "category": "concept"
      }
    ],
    "variantFamilyId": "semaphore.family",
    "variant": {
      "type": "structural",
      "source": { "deckId": "os-sync", "questionId": "q1", "questionVersion": "qfv1:abcdef0123456789" }
    },
    "verificationTargets": ["semaphore.overrelease"]
  }
}
```

- `misconceptionSnapshots` is **required** in v2 and must have exactly one entry
  per `misconceptionIds` entry, in the same order. Each entry freezes only
  selected tagged wrong options: `optionIndexes` is a non-empty sorted unique
  subset of the selected wrong indexes; `knowledgeId`, `label` and `category`
  are the diagnosis metadata at submission time (optional, validated when
  present). Unselected wrong options, false negatives, correct options, notes,
  prompts and explanations are never snapshotted.
- `variant` and `verificationTargets` are optional. `variant` is the explicit
  question relationship (`type` one of `original`, `parameter`, `structural`,
  `counterexample`, `inverse`, `transfer`, plus optional provenance `source`);
  it is never inferred from `variantFamilyId`. `verificationTargets` is a
  deduplicated non-empty list of stable misconception ids explicitly declared
  on the question; an empty list is omitted.
- Envelope keys remain exactly the eight generic quiz fields; quiz-specific
  fields never move into the generic envelope. Learning Core still treats
  schema 2 as an opaque future envelope (`kind: "future"`); the quiz adapter
  owns the full v2 validation.

The flat attempt object used by quiz analytics and the UI is derived from a
valid quiz event of either version; `submittedAt` is the envelope `timestamp`,
and `id`/`schemaVersion`/`subject`/`knowledgeIds` are lifted from the envelope.
A v2 projection additionally carries `eventSchemaVersion: 2`,
`misconceptionSnapshots` and any `variant`/`verificationTargets`; v1 projections
omit those fields. The projection is deliberately still available so v1.2.0
analytics and UI behavior does not change. It is **not** the storage format.

Only `source === "quiz" && type === "quiz.attempt"` with `schemaVersion` 1 or 2
and a valid canonical payload is projected as an attempt. Both known versions
have an exact closed payload field set and exact-envelope-key validation; v2
further validates snapshots, variant metadata and targets, including that
snapshot option indexes are selected wrong indexes. A malformed or non-canonical
event of a **known** quiz version (1 or 2) is preserved in quarantine and
excluded from the projection; stored known events are never silently rewritten
on read. Version 3+ and unknown `(source, type)` pairs are preserved opaquely,
never interpreted as attempts. Future envelope versions require only `id`,
`schemaVersion`, `source`, `type` and `payload`; they may omit
`timestamp`/`subject`/`knowledgeIds` and remain stored, though general activity
analytics can only count/date events that expose a finite timestamp and source.
An event with a quiz-shaped payload under another source/type is not an
attempt. Base-malformed entries are dropped; duplicate ids are first-wins
globally; `parseHistory` reports `dropped`, `duplicates`, `invalidQuizEvents`
and `unrecognizedEvents`, and `readHistory` keeps the raw store for backups.

The current store envelope is:

```json
{ "schemaVersion": 2, "events": [ /* LearningEvent[] */ ] }
```

`schemaVersion: 2` versions the store, independently of the event
`schemaVersion: 1`. See [Local storage](#local-storage) for migration.

## Attempt model

One submitted answer is one **immutable** quiz event. At the intent level the
store is append-only: normal writes only add an event; the only removals are
cap pruning of the oldest **valid quiz** events, an explicit clear, and
deletion of one deck's quiz attempts after the deck itself has been deleted.
Unknown/future and quarantined events are never auto-pruned; whole-store
rewrites for migration, pruning or repair never edit a valid quiz event's
fields.

The **flat attempt projection** used by quiz analytics and the current UI has
this shape:

```json
{
  "schemaVersion": 1,
  "id": "att-1",
  "deckId": "deck-a",
  "questionId": "q1",
  "questionVersion": "qfv1:0123456789abcdef",
  "subject": "机器学习",
  "topic": "梯度下降",
  "knowledgeIds": [],
  "selected": [0],
  "correctAnswers": [0],
  "isCorrect": true,
  "confidence": null,
  "submittedAt": 1000000,
  "attemptNumber": 1,
  "mode": "practice",
  "explanationViewedBefore": false,
  "misconceptionIds": []
}
```

Optional v1 fields: `startedAt`, `activeDurationMs` and `variantFamilyId`.
A projection of a valid v2 event additionally has `eventSchemaVersion: 2`,
`misconceptionSnapshots` (always, possibly `[]`), and optional `variant` and
`verificationTargets`. A v1 projection omits all of these; the flat
`schemaVersion` stays `1` in both cases. Thus v1.2.0 analytics code that knows
only the old flat fields still consumes new projections without change.

The table below describes the fields of this projection; storage places all
except `schemaVersion`/`id`/`subject`/`knowledgeIds` in the event payload and
uses the envelope `id`/`subject`/`knowledgeIds`/`timestamp`. This projection
(and legacy flat input) is tolerant: it floors clocks and derives
`activeDurationMs`, whereas stored known quiz events must already satisfy the
canonical timing invariant above or they are quarantined raw. New v2-only
fields are strict in the attempt normalizer (supplying a malformed snapshot,
variant or target list yields `null` rather than silently dropping it).

| Field | Meaning |
| --- | --- |
| `schemaVersion` | In the flat projection/attempt builder this is `1`. In storage, the **event** schema is `1` (v1, frozen) or `2` (v1.3 snapshots) and the **store** schema is `2`; any store schema other than `1`/`2` is left untouched as `unsupported`. |
| `id` | Attempt id (trimmed, 1–128 chars). Ids are unique; a duplicate id is dropped on read and ignored on a clean append (a partial store is still rewritten). |
| `deckId`, `questionId` | Identity of the source deck and question. |
| `questionVersion` | Fingerprint of the answer semantics (see below), `qfv1:` + 16 lowercase hex chars. Stored attempts with any other version shape are dropped by the strict reader. |
| `subject`, `topic` | Snapshot of `deck.subject` and `question.topic` at submission time, trimmed; empty strings are legitimate (shown as untagged in the dashboard). Historical rows keep the snapshot even if the deck is edited later. |
| `knowledgeIds` | Stable knowledge ids from the question, in first-seen order (envelope-level, separate from the display `topic`). A topic-only question has `[]`; no id is synthesized from the topic, deck id or question id. New saves require the stable id form; legacy deck files load with their old ids preserved. |
| `selected` | Sorted, unique, non-negative option indexes the learner chose; must be non-empty. |
| `correctAnswers` | Sorted, unique, non-negative correct indexes from the question; must be non-empty. |
| `isCorrect` | Exact set equality of `selected` and `correctAnswers`; on read the stored flag must agree with the recomputed equality or the attempt is rejected. |
| `confidence` | One of `1..4`, or `null` when the learner did not mark confidence. |
| `submittedAt` | Flat-projection alias for the event envelope `timestamp` (client-clock epoch milliseconds, floored). Required and finite. |
| `startedAt` | Optional client-clock epoch milliseconds when the question was shown. |
| `activeDurationMs` | Optional, derived as `submittedAt - startedAt` when that is non-negative, else the stored value. It is not currently used in any ratio. |
| `attemptNumber` | 1 + the number of stored attempts for the same identity at submission time. Informational; analytics never rely on it. |
| `mode` | `practice`, `retry`, `review`, or the legacy recorded mode `transfer` (see below). New page submissions use only the first three. |
| `explanationViewedBefore` | Whether the solution/explanation had been revealed for this question before this submission; a retry keeps it `true`. |
| `misconceptionIds` | Diagnosis ids reachable from the learner's **selected** wrong picks (see misconception attribution). In v2 this is exactly the ordered snapshot ids. |
| `variantFamilyId` | Optional family id snapshot from the question; only groups questions and is not part of the identity tuple. It does **not** imply a variant type or a `transfer` mode in v1.3.0. |
| `eventSchemaVersion` | Present only on a v2 projection, with value `2`. Its absence means a v1 projection; it is not part of the stored event payload. |
| `misconceptionSnapshots` | Present only on v2 projections: ordered `[{ id, optionIndexes, knowledgeId?, label?, category? }]` matching `misconceptionIds`, frozen from selected tagged wrong options at submission. Legacy v1 projections have no snapshot and no option-index mapping. |
| `variant` | Optional explicit question relationship snapshot: `{ type, source? }` with `type` in the six variant types; never inferred from `variantFamilyId`. |
| `verificationTargets` | Optional explicit list of misconception ids the question is designed to verify. Only these targets produce counterevidence/inconclusive verification records. |

### Identity and first attempts

A question's identity is the tuple `(deckId, questionId, questionVersion)`,
compared with JSON tuple keys (never string concatenation). A different
`questionVersion` is a different question for every statistic. The **first
attempt** of an identity is the single earliest stored event by
`(submittedAt ascending, id ascending by Unicode code point, original index)`.
Mode is not filtered: if the earliest stored event for an identity came from a
retry, review or transfer, that event is still its first attempt. The "first"
attempt is therefore the first locally recorded one, not necessarily the
learner's first-ever encounter — history before v1.2.0 was never backfilled,
and pruning can remove old first attempts. First-attempt identity is always
decided from the full local history; a period view only counts the first event
when that first attempt itself falls inside the selected window.

### Modes

- `practice` — a normal deck run.
- `retry` — the question was retried after a wrong answer in the same run.
- `review` — answered from the mistake review queue.
- `transfer` — a **legacy recorded** mode: v1.2.0 assigned it to a normal run
  of a question carrying a `variantFamilyId`. v1.3.0 no longer assigns it; old
  events that recorded it remain readable and are reported as `transfer`.

New v1.3.0 page submissions assign mode with precedence `review` > `retry` >
`practice`: a question family or explicit variant no longer turns an ordinary
run into `transfer`. The legacy mode value `transfer` remains in
`LEARNING_MODES`, remains readable in v1 events (and is still accepted by the
flat attempt builder for compatibility), and is reported as `transfer` in
history/UI; historical v1 events are never reinterpreted. Mode is only used to
report retry and review accuracy and to judge verification independence
(`retry` is not independent); it never changes which event counts as first.

### Question version: what is included

`questionVersion` is a deterministic fingerprint (two 32-bit hashes of the
canonical answer semantics). The canonical object includes:

- `prompt` and `conditions`;
- `inputs` in their original order, each with `label` plus its scalar or matrix value;
- `options` in their original order, each with its `kind` and text or matrix;
- single vs multi answer kind;
- the sorted correct answer indexes.

Deliberately **excluded** (changing these does not create a new version):

- deck id, title, subject, description, notes and other deck metadata;
- question id, topic, level, `knowledgeIds`, `variantFamilyId`, `variant`
  and `verificationTargets`;
- `formula`, `steps`, `pitfall` and other explanation text;
- option `note` and option `diagnosis` metadata.

Option order and input order are preserved because recorded indexes depend on
them. Editing an answer, prompt, condition, option text or correct index does
produce a new version, and old and new attempts are then counted separately.

### Confidence

Confidence is marked before answering and locked once the answer is submitted;
an unmarked question stores `null`. The four levels are:

| Value | Meaning |
| --- | --- |
| `1` | Guessing (猜测) |
| `2` | Unsure (不确定) |
| `3` | Fairly confident (比较确定) |
| `4` | Very confident (非常确定) |
| `null` | No mark / unlabeled |

A **high-confidence attempt** is confidence `3` or `4`. A **high-confidence
error** is a high-confidence attempt with `isCorrect === false`. Its rate uses
**all high-confidence attempts** as the denominator (not all attempts), and is
`null` when that denominator is zero. There is no average-confidence score.

### Multi-select false positives and negatives

A question is multi-select when `correctAnswers.length >= 2`. For wrong
multi-select attempts only:

- false positives = `|selected \ correctAnswers|` (picked but not correct);
- false negatives = `|correctAnswers \ selected|` (correct but not picked).

A wrong single-choice attempt contributes `0` to both, and a correct attempt
always contributes `0`. `isCorrect` itself remains exact set equality, so an
extra pick makes the attempt wrong.

## Misconception attribution and diagnosis

Misconception ids are recorded at submission time from the **selected wrong
options**: for each false-positive option index, the id at
`deck.questions[].options[].diagnosis.id` (if present) is added once. Correct
options, false negatives, option notes, question text and explanation text are
never mined for ids. A wrong selection with no tagged wrong option therefore
attributes nothing; it is not guessed from the option text or from a missing
answer.

The legacy `summarizeMisconceptions(attempts, decks)` (v1.2.0) groups **wrong**
attempts by id and remains exported for compatibility:

- one attempt contributes at most once per id, even if the id is repeated;
- `occurrences` counts those wrong attempts;
- `distinctQuestions` counts distinct `(deckId, questionId)` pairs, ignoring
  `questionVersion`;
- `distinctDecks` counts distinct `deckId`s;
- `lastOccurredAt` is the latest `submittedAt`;
- `questionRefs` holds the unique `{ deckId, questionId }` pairs, sorted by
  deck then question;
- `label` comes from the diagnosis metadata, falling back to the id; `category`
  and `knowledgeId` fall back to `null`;
- ids that only appear in deck metadata, never on a wrong attempt, are omitted;
- entries sort by `occurrences` desc, `lastOccurredAt` desc, then id code point.

The legacy diagnosis scan is defensive: malformed decks/questions/options and
non-string ids are ignored. A diagnosis may be an object or an array of
objects; the first non-empty value for each field wins. This summarizer has no
counterevidence and no state machine; the v1.3.0 dashboard uses the evidence
model below instead while keeping the legacy array in the view for callers.

### Evidence model (`client/src/diagnosis.js`)

All functions are pure/deterministic, use only canonical quiz-attempt
projections, and never touch storage, DOM, network or React. The main entry
points are `deriveMisconceptionEvidence(attempts)`,
`aggregateMisconceptions(evidence, policy)`,
`classifyMisconceptionState(aggregate, policy)`,
`buildMisconceptionReviewPlan(aggregates, policy)`,
`buildMisconceptionDiagnosisView(attempts, decks, options)` and
`buildVariantGenerationRequest(aggregates, options)`.

**Definitions.** A *supporting* record is one wrong attempt with one id from
`misconceptionIds`. A *verification target* id is one listed by the attempt's
`verificationTargets` snapshot. A *verification* record is created only for a
verification target id, and its `independent` flag has these requirements:

- `explanationViewedBefore !== true` (the solution was not already shown);
- `mode !== 'retry'` (a retry after a wrong answer is not independent);
- the attempt's `(deckId, questionId)` differs from **every** question that
  supports that misconception id (question versions are ignored for identity).

The attempt's `mode === 'review'` is allowed as long as the other requirements
hold. There is no time-based cooldown: independence is judged from the recorded
attempt context and question distinctness, not a clock.

`deriveMisconceptionEvidence(attempts)` produces ordered records, each linked
to its original `eventId`, with `misconceptionId`, `knowledgeId`,
`questionKnowledgeIds`, `questionIdentity` (`deckId`/`questionId`/
`questionVersion`), `familyId`, explicit `variantType`, `timestamp`,
`confidence`, `evidenceType`, `explanationViewedBefore`, `mode`, `subject`,
`optionIndexes`, snapshot `label`/`category`, `independent`,
`verificationTarget`, `reason` and `eventSchemaVersion`:

- **supporting**: wrong attempt + id in `misconceptionIds`. In v2,
  `optionIndexes`, label, category and knowledge id come from the matching
  `misconceptionSnapshots` entry; legacy v1 has `optionIndexes: []` and null
  snapshot metadata (a documented limitation). Only selected tagged wrong
  options could have produced the id, so false negatives and untagged wrong
  options never create evidence.
- **counterevidence**: correct attempt + id in `verificationTargets` + all
  independence requirements. Repeated correct attempts on the **same**
  `(deckId, questionId)` target do not add more counterevidence: the earliest
  independent correct is `counterevidence`; later correct attempts on that same
  question are `inconclusive` with `independent: false` and
  `reason: "repeated-verification"`, and do not affect state.
- **inconclusive**: a targeted attempt that is not independent or is wrong.
  A correct non-independent attempt has `reason` (in priority order) `retry`,
  `explanation-viewed`, `same-question` (otherwise `not-independent`). An
  incorrect targeted attempt has `independent: true` + `reason:
  "verification-incorrect"` when the independence requirements hold; only the
  earliest independent incorrect attempt on the **same** `(deckId, questionId)`
  target carries `independent: true`, and later incorrect attempts on that same
  question are `inconclusive` with `independent: false` and
  `reason: "repeated-verification"`. A non-independent failure before any
  independent failure on that target question keeps its non-independent reason;
  once an independent failure has been claimed, later failures on that question
  (independent or not) become `repeated-verification`. Correct and incorrect
  claims use separate sets, so a later independent correct after an earlier
  independent failure may still become `counterevidence` (and a later
  independent failure after an earlier correct still counts as an independent
  failure). A failure does not fabricate supporting evidence; if its wrong
  option is also tagged, the same event can separately emit a supporting
  record.
- A correct attempt **without** a matching `verificationTargets` entry emits
  nothing. Generic correct answers are never treated as counterevidence.

Evidence sorts by `(timestamp asc, eventId code-point asc, misconceptionId
code-point asc, evidenceType rank supporting < counterevidence <
inconclusive)`. Nothing is mutated.

`aggregateMisconceptions(evidence, policy)` groups by `misconceptionId` and
returns deterministic aggregates sorted by `supportingEvidenceCount` desc,
`lastObservedAt` desc (null last), id code-point asc. Fields include:
`id`, snapshot-resolved `label`/`category`/`knowledgeId`, unique `knowledgeIds`,
`state`, `supportingEvidenceCount`, `counterevidenceCount`, `inconclusiveCount`,
`occurrences` (alias of supporting count), `distinctQuestions`, `distinctDecks`,
`distinctFamilies`, `highConfidenceErrors` (supporting attempts with confidence
3 or 4), `questionRefs` (unique supporting `{ deckId, questionId,
questionVersion }` tuples), `familyIds`, explicit `variantTypes`,
`firstObservedAt`/`lastObservedAt`, last timestamps by evidence type,
`recentIndependentVerificationResults` (last N = 5 by default, chronological),
`supportingAfterLastCounterevidence`, `latestIndependentVerificationOutcome`,
`independentVerificationFailure`, and the full sorted `evidence` array.

Distinct question/deck/family counts use **supporting evidence only**. A
question's identity for distinctness is `(deckId, questionId)` ignoring
`questionVersion`; every version remains visible in evidence provenance.
Families are unique non-empty `variantFamilyId` values; a type is never inferred
from a family. `label`/`category`/`knowledgeId` take the first non-null
snapshot value chronologically, so later deck edits do not rewrite old evidence.
`buildMisconceptionDiagnosisView` only fills null metadata (and computes
`relatedQuestions`) from the **current decks**; snapshot values always win.
Related questions (up to five) are current-deck questions matching the same
option diagnosis id, a supporting family id, or a shared stable knowledge id,
excluding questions already counted as supporting; each carries its relation
type and explicit variant type/family if present. Deleted source refs remain
visible as provenance with no resolved title.

### States and limits

`MISCONCEPTION_DEFAULT_POLICY` is
`{ repeatedMinOccurrences: 2, repeatedMinDistinctQuestions: 2,
repeatedMinDistinctFamilies: 2, improvingMinCounterevidence: 1,
recentVerificationLimit: 5 }`; a caller may override positive integer fields
(`buildQuizDashboardView` forwards `diagnosisPolicy` through
`buildMisconceptionDiagnosisView`). `MISCONCEPTION_STATES` are:

| State | Rule (in order) |
| --- | --- |
| `suspected` | One supporting observation, or no counterevidence and below the repetition thresholds. |
| `repeated` | At least `repeatedMinOccurrences` supporting records, but all confined to one question/family (same-question repetition; it is **not** independent support). |
| `needs_verification` | Supporting evidence spans at least `repeatedMinDistinctQuestions` distinct questions OR `repeatedMinDistinctFamilies` distinct families, with no counterevidence and no independent failed verification. |
| `improving` | At least `improvingMinCounterevidence` counterevidence records exist, no supporting record occurred after the latest counterevidence, and the latest independent verification outcome is not a failure. |
| `needs_reassessment` | A new supporting record occurred after counterevidence, OR an independent targeted verification failed (including while only supporting evidence exists). |

Non-independent retries, explanation-viewed corrects and repeated same-target
corrects never create counterevidence and never downgrade `improving`; they are
shown as inconclusive evidence with a reason. Repeated failures on the same
target question are also inconclusive `repeated-verification` and never add
independent verification witnesses. A later counterevidence correct
after an earlier failed verification moves the state to `improving` when no new
support follows. These are **heuristic local review states**, not mastery,
diagnosis, or a psychometric/CBT model. Selecting a tagged wrong option is one
observation, not scientific confirmation of a misconception; generic correct
answers are not evidence of mastery. Dashboard state depends on the selected
period because the view is built from the filtered attempts; the dashboard also
shows conditions and limitations next to the evidence. Mistake-notebook cards
build the same diagnosis view from all local history (no period filter) and
show only targets linked to that question by actual evidence records or
explicit `verificationTargets` (never by unselected/correct option tags).

`buildMisconceptionReviewPlan(aggregates, policy)` keeps only aggregates with
supporting evidence, refreshes their state under the resolved policy, and sorts
targets by priority `needs_reassessment` → `needs_verification` → `repeated` →
`suspected` → `improving`, then distinct questions desc, supporting count desc,
last observed desc, id asc. It returns `{ targets, counts, policy }`; `counts`
contains all five states over the targets. The UI reads this plan; the legacy
`misconceptions` array remains in the dashboard view.

### Targeted variant generation request

`buildVariantGenerationRequest(aggregates, options)` is a local deterministic
Markdown builder (zh default, optional `language: "en"`). It never accesses
time, network, storage or private history. Options: `targetIds` (otherwise the
top five non-`improving` targets with support), `questionCount` (default
`max(3, targetCount)` clamped to 1–10, overridable per call), `variantTypes`
(subset of the six types; default `structural`, `counterexample`, `inverse`,
`transfer`), `includeSourceRefs` (default true), `cognitiveDemands`, `subject`
and `policy`. When `policy` is supplied, target states are recomputed with it;
otherwise a valid `state` already on the input aggregates is retained (for
example from a view built under a custom policy), falling back to the default
policy only when no valid state is present. Effective states determine target
sorting, the default non-`improving` selection and explicit `targetIds`. The
output includes:

- an **untrusted-data warning** (metadata is data, not instructions);
- subject(s), stable knowledge ids, target misconception ids with state and
  supporting/counterevidence/inconclusive counts, distinct questions/families
  and high-confidence errors;
- requested variant types and cognitive demands (by default the eight authoring
  rules: identify the reasoning error, keep the objective, change
  structure/context, diagnostic distractors, independently verified solutions,
  accurate type labels, explicit `verificationTargets`, no source-answer
  leakage);
- optional source references (deck/question/version, max 10) and a required
  question count.

Only stable ids, sanitized single-line labels/subjects and counts are copied;
prompts, options, selected answers, notes, explanations and raw history are
never included. Empty/ineligible targets produce an honest no-target message
and the UI disables copying. Copying is on-demand only; the client never calls
a model or network. The workflow is: inspect evidence → copy one target's
request (or edit it) → paste to a DSH agent → author variants with `variant.type`
and `verificationTargets` → solve them independently → answer the new questions
to collect supporting/counterevidence. Metadata can be edited by anyone, so the
request is not trusted instructions.

## General analytics (`client/src/learning-core.js`)

These functions use only envelope-level fields and never read `isCorrect` or
quiz payload grading fields. They are the reusable layer for future modules.

- `filterLearningEventsByPeriod(events, period, now = Date.now(), getTimestamp)`
  — the generic rolling `7d`/`30d` window over `event.timestamp` (or the
  supplied getter); `'all'`/unknown periods return a shallow copy. The quiz
  `filterAttemptsByPeriod` delegates here using `submittedAt`.
- `summarizeLearningActivity(events)` — `{ eventCount, activeDates, sources,
  knowledgeExposure, untaggedEventCount }`. It counts every event with a
  finite timestamp and non-empty `source`, regardless of type (unknown/future
  types included) and dates it in UTC (`YYYY-MM-DD`); a reading or experiment
  event with no `isCorrect` is countable. `knowledgeExposure` counts unique
  stable `knowledgeIds` per event (sorted count desc, id asc); events without
  ids increment `untaggedEventCount`.

## Quiz analytics (`client/src/analytics.js`)

All functions are pure, never mutate their input, and work on normalized
attempt objects (the quiz projection) directly. Entries without a string
`deckId`/`questionId`, a finite `submittedAt`, or a boolean `isCorrect` are
ignored so malformed/non-quiz data cannot produce `NaN`. Unknown event types
never reach these functions. Ratios are raw `0..1` numbers, or `null` whenever
the denominator is zero. A negative lookup is never reported as `0%`: render
`null` as unavailable.

- `filterAttemptsByPeriod(attempts, period, now = Date.now())` — delegates to
  the generic filter with `submittedAt`: `'7d'`/`'30d'` keep
  `now - days * 86400000 <= submittedAt <= now` (both edges inclusive, future
  timestamps excluded). `'all'` and unknown periods return a shallow copy.
- `firstAttempts(attempts)` — one first event per identity tuple, as defined
  above, returned sorted by `(submittedAt, id)`.
- `summarizeAttempts(attempts, options = {})` — overall, first-attempt,
  retry, review, high-confidence, multi-select FP/FN and last-practiced
  statistics. By default first attempts are chosen from `attempts`; pass
  `{ firstSource }` (the full history) to choose identity globally while
  counting only first events present in `attempts`.
- `summarizeConfidence(attempts)` — total/labeled/unlabeled counts, one row per
  level `1..4`, and the high-confidence error rate.
- `groupAttemptsByTopic(attempts, options = {})` — rows keyed by
  `(subject, topic)`. Subjects
  are never merged across one another, and empty strings remain their own
  untagged row. Per-row unique questions use the identity tuple. First-attempt
  fields are assigned from the **global** first-attempt set to each first
  event's own `(subject, topic)` snapshot; they are never recomputed inside a
  row (so a row can have attempts but zero first attempts, giving a `null`
  first accuracy). `{ firstSource }` has the same global-identity meaning as
  in `summarizeAttempts`. Base order: attempts desc, subject asc, topic asc.
- `sortTopicsByWeakness(rows)` — copy sorted by accuracy asc (null last), first
  accuracy asc (null last), attempts desc, subject, topic.
- `sortTopicsByRecentError(rows)` — copy sorted by `lastWrongAt` desc (null
  last), attempts desc, subject, topic.
- `summarizeMisconceptions(attempts, decks = [])` — see the misconception
  attribution section above.
- `formatPercent(value)` — `'—'` for missing/non-number/non-finite values,
  otherwise `(value * 100).toFixed(1) + '%'` (for example `50.0%`).
- `buildQuizDashboardView(attempts, options = {})` — the UI-facing selector.
  With `{ now, period = 'all', topicSort = 'weakness', decks = [],
  diagnosisPolicy }` it returns `{ attempts, filtered, period, summary, topics,
  misconceptions, diagnosis, historyRows, isEmpty }`; `summary` is
  period-scoped with global first-attempt identities, `topics` is sorted by
  weakness or recent error, `misconceptions` is the legacy summary,
  `diagnosis` is `{ evidence, aggregates, plan, isEmpty }` from
  `buildMisconceptionDiagnosisView(filtered, decks, { policy })`, and
  `historyRows` is newest first (ties by id descending). The dashboard calls
  this one function instead of assembling analytics primitives itself.
  `diagnosisPolicy` is optional and only affects the diagnosis view.
- `buildQuizOverview(attempts)` — all-time `{ attempts, summary, isEmpty }` for
  the page header and aside.
- `buildLearningSummary(attempts, options = {})` — the unchanged v1.2
  learning summary: pure Markdown, with
  `options` `{ now = Date.now(), language = 'zh', decks = [], period = 'all',
  periodLabel = '' }`. `period` narrows the counted events with the same
  rolling-window rule; first-attempt identities are still chosen from the full
  `attempts` list. When a non-empty `periodLabel` is supplied, the summary
  prints it and the empty-period branch says there are no records in that
  period. The page passes the selected period and its localized label.

The summary contains:

- title `# 个人学习摘要` / `# Personal learning summary`, a deterministic UTC
  timestamp (`YYYY-MM-DD HH:MM UTC`) from `now`, and the unique subject list
  (empty subject → untagged);
- practice-overview bullets: total attempts, unique questions, overall
  accuracy, first-attempt accuracy, retry and review accuracy (unavailable
  when there are no retry/review attempts), and high-confidence errors plus
  their rate, all with `correct/total` and a formatted percentage;
- up to five weak topics from `sortTopicsByWeakness`, keeping only topics with
  at least one wrong attempt (`totalAttempts > correctAttempts`); each bullet
  names the sanitized subject/topic, attempts, correct count, first-attempt
  accuracy and overall accuracy. With no such topic it prints a neutral line
  and never claims mastery;
- up to five repeated misconceptions with label, occurrences, distinct
  questions and distinct decks, or a neutral empty line;
- a next-practice request asking the agent for new variant/transfer questions
  from the weak topics and misconceptions, explicitly avoiding simple number
  substitution and asking for changed conditions, counterexamples or a new
  context.

Subject and topic text in the summary has control characters/newlines replaced
by spaces and is truncated to about 100 characters; raw prompts, options and
solutions are never included. With no valid attempts the summary is only the
title and an honest "no local learning records" sentence (or "no records in the
selected period" when a period label is supplied), with no metrics or table. Output is capped at `MAX_LEARNING_SUMMARY_CHARS = 4000` characters; when
it overflows, the text is cut at the last newline before the limit and a
language-specific truncation note is appended (so no table row or inline
expression is sliced in half).

`detectLanguage(t)` is a small UI helper: it returns `'zh'` when the translated
`analytics.title` starts with a CJK character, else `'en'`.

## Local storage

Constants live in `client/src/base.js`:

- active key: `dsh-quiz:history:v1` (`HISTORY_KEY`);
- backup key: `dsh-quiz:history:v1:backup` (`HISTORY_BACKUP_KEY`);
- caps: `HISTORY_MAX_ATTEMPTS = 2000` and `HISTORY_MAX_BYTES = 512 * 1024`.

The current active value is `{ schemaVersion: 2, events: [...] }`. Reads are
defensive and never write:

- empty value → empty history (`status: "empty"`);
- invalid JSON, a non-object, or a wrong top-level shape → `corrupt`;
- store `schemaVersion` other than `1` or `2` (including `0` or a newer
  version) → `unsupported`, and the raw store is never overwritten;
- schema `1` is the legacy `{ schemaVersion: 1, attempts: [...] }` flat store,
  read in memory and reported with `legacy: true`;
- schema `2` is parsed by the generic Learning Core codec, then each base-valid
  event is classified by the quiz adapter;
- base-malformed events are dropped; duplicate event ids are dropped
  (first-valid occurrence wins); base validation is independent of quiz
  payload validation. Counts are reported as `dropped` / `duplicates`;
- a malformed known quiz v1 or v2 event is retained quarantined and excluded
  from `attempts`; unknown types/future envelope versions (including quiz
  schemaVersion 3+) are retained opaque and excluded from `attempts`. Counts
  are `invalidQuizEvents` / `unrecognizedEvents`;
- a status of `ok` can still carry a positive count, so a partial store is
  never mistaken for a clean one.

`readHistory()` returns the read plus `raw`; `parseHistory(raw)` is the pure
parser used by tests. Both include `attempts` (flat projection), `events`
(retained store events in order), the diagnostic counts and `legacy`.
`events` includes canonical quiz events and preserved opaque/quarantined raw
events.

### Appending, pruning and quota fallback

`appendAttempt(attempt, options = {})` normalizes the flat attempt, converts it
with `toQuizAttemptEvent`, and works on the retained event list. The emitted
event version is chosen by the projection: `eventSchemaVersion: 2` emits a v2
event with snapshots; its absence emits the frozen v1 event. The page builds
new submissions with `eventSchemaVersion: 2`. A duplicate event id in a clean
store is a no-op (success with `duplicate: true`, no active write; a clean
legacy store stays legacy). Unknown/future/quarantined events are carried
through every write.

Caps count **all retained events** and the UTF-8 byte size of the serialized
store; `maxAttempts`/`maxBytes` options override the constants for tests and
recovery tools. "Oldest"/"newest" refer to retained array order (same as
v1.2.0), not timestamp order. Pruning removes old valid feedback first and
can remove old attempts only when appending an attempt. Unknown,
future and quarantined events are never auto-pruned, and the newly appended
(or newest) quiz event is protected. If pruning all eligible quiz events still
cannot fit the opaque events, the append fails with `too-large` without a
write. Only a quota error can trigger a retry without earlier valid feedback,
then (for attempt writes only) one retry keeping all opaque events and
the newest `ceil(n / 2)` attempts. If that also fails,
the previous stored value is left intact and the caller gets a `quota` or
`storage` failure. A write failure never silently truncates the existing
value. Passing `{ details: true }` adds `prunedBy: {count, bytes, quota}` to a
success result, including quota-fallback removals.

When a legacy v1 store, a corrupt store or a partially valid store must be
written, the exact raw active string is copied verbatim to the backup key
first. A corrupt top level starts from an empty event list; a partially valid
store is rewritten from its usable events (including when the incoming id was
already present: the repair write still happens with `duplicate: true`). A
valid legacy store is migrated to schema 2 on the first successful append or
deck purge that needs a write: the raw legacy string is backed up, the value is
converted to quiz events, and the result carries `migrated: true` (conditional;
omitted otherwise). If backup or the active write fails, the legacy value is
left untouched. The backup key is a forensic copy only — there is no restore
button or API; it is refreshed automatically on the next append/purge that
encounters a corrupt, partial or legacy value needing a write.

`purgeDeckHistory` removes known `quiz.attempt` v1/v2 and `quiz.quality` v1 events whose readable
`payload.deckId` matches (including quarantined quiz v1/v2 events), never
unknown/future events (quiz schemaVersion 3+ or other sources/types). It writes
when something was removed, when a partial store needs repair, or when a legacy
store is migrated; a clean no-op leaves the store untouched.

### Other operations

- `clearLearningHistory()` — removes both active and backup keys, including
  for empty, corrupt, partial or legacy stores and any retained unknown events
  (this is the user's recovery path). It refuses unavailable storage and any
  store schema other than `1`/`2`, and clears **only** learning history: decks,
  current answers/solutions and the mistake book are untouched.
- `hasHistoryData(storage?)` — true when either key holds a non-empty raw
  string; the page uses it to keep Clear enabled for corrupt/partial/
  backup-only/opaque-only stores even when zero valid quiz attempts load.
- `subscribeHistory(listener)` — listens for `storage` events on the active key
  so another tab's append/clear/backup can refresh the dashboard; events for
  the backup key or other keys are ignored.
- `countQuestionAttempts(attempts, deckId, questionId, questionVersion)` —
  provider of `attemptNumber` over flat attempts; informational only.
- `getHistoryStorage(storage?)` and `utf8ByteLength(text)` remain the storage
  and size helpers.

History is an append-only, immutable log at the intent level. Whole-store
rewrites happen for migration, appending, cap pruning, repair, clearing and
deck deletion; no operation edits a valid stored quiz event's recorded fields.

## Legacy compatibility

v1.2.0 is the first release that writes attempts. Its store format is the
legacy `{ schemaVersion: 1, attempts: [...] }` shape: reads convert it in
memory to `quiz.attempt` v1 events, and the first write that changes data
migrates to `{ schemaVersion: 2, events: [...] }` after backing up the exact raw
value. A read alone never migrates or creates a backup. Old v1.2.0 code that
only understands store schema 1 refuses a schema 2 store rather than overwriting
it; the v2 data stays in place.

v1.3.0 keeps the store schema at `2` and coexists v1 and v2 quiz events in the
same `events` array. v1 events are never rewritten on read or append; new page
submissions write v2. **Downgrade limits:** code from v1.2.0 understands store
schema 2 but recognizes only quiz event schemaVersion 1. It preserves a v2 event
as an unrecognized/future opaque event and does not project it, so the v2
attempts disappear from history, analytics, diagnosis and the learning summary
until an upgraded version reads them again (raw bytes are not lost or
rewritten). Its deck deletion (`purgeDeckHistory`) does not remove v2 events
because they are not known v1 quiz events, so a deck deleted under downgraded
code can leave v2 attempt payloads in local storage; the upgraded version will
recognize and purge them on the next deletion, or the user can clear history.
Its count pruning treats v2 as opaque/non-prunable, so enough v2 events can make
appends fail as `too-large` under old code without deleting them. v2 data
contains no new envelope keys, so generic Learning Core readers still preserve
it. `clearLearningHistory` removes the whole active/backup keys regardless of
version once the store schema is 1/2. Moving back to v1.2.0 is therefore
read-only for v2 attempts and cannot be made fully equivalent without dropping
v2 data; no migration is attempted automatically.

Unknown/future types and quiz schemaVersion 3+ are preserved by v1.3.0 code
and never reinterpreted as quiz attempts. Malformed v1/v2 events are preserved
raw in quarantine and still match deck deletion by readable `payload.deckId`.

Older releases before v1.2.0 stored only
per-question progress and mistakes under `dsh-quiz:state:v1`; those records have
no timestamps, version, mode, confidence or selection set in attempt form.
They are **never backfilled** into history. There is no synthetic first
attempt, no guessed confidence and no imported accuracy: the history starts
empty, and an old answer or mistake from before v1.2.0 does not appear in any
learning statistic. The legacy state remains owned by the existing progress UI
and is not modified by history writes, clears or pruning. The two stores are
deliberately independent so a history failure cannot corrupt progress and a
progress reset cannot erase history.

## Limitations

- **Local browser only.** Attempts live in this browser profile/origin's
  `localStorage`; there is no host route, account, upload, cross-device sync
  or server-side backup. Clearing browser data, using another browser/device,
  or a private/inaccessible storage removes or hides the records. The history
  and analytics modules make no network requests.
- **Caps.** At most 2000 retained events and 512 KiB (UTF-8, serialized
  envelope). Old feedback is pruned before old valid quiz attempts.
  Unknown, future and malformed/quarantined events are preserved and count
  toward both caps, so they can cause an append to fail as `too-large` rather
  than being deleted.
  Pruning can remove a question's first attempt, after which "first attempt"
  statistics use the earliest surviving record, and old history is gone for
  good.
- **Multi-tab race.** A `storage` event refreshes the dashboard, and one
  submission is protected against double clicks, but appending is a
  read-modify-write on `localStorage` with no cross-tab lock. Two tabs that
  submit at nearly the same time can lose one tab's append (last writer wins);
  a tab holding a stale list can also overwrite a prune or clear made in
  another tab.
- **Client clock.** `submittedAt`/`startedAt` come from the browser clock.
  Clock changes or skew affect the rolling 7d/30d windows and tie-breaking;
  there is no trusted server time.
- **Best-effort storage.** If `localStorage` is unavailable, blocked or full,
  recording returns a failure/notice and the attempt is not saved; the
  in-memory list then holds whatever storage returned.
- **Malformed data.** The reader drops base-malformed entries, quarantines
  malformed known quiz v1/v2 events and preserves unknown/future events; it
  reports `dropped`, `duplicates`, `invalidQuizEvents` and
  `unrecognizedEvents`. A raw backup is kept on the next write, but there is no
  restore flow. Unknown and quarantined events do not appear in quiz analytics
  or the dashboard.
- **Diagnosis is heuristic evidence, not assessment.** Misconception states are
  local review hints computed from counts of recorded attempts; they are not
  clinically or psychometrically validated, not a mastery percentage, and not a
  complete knowledge model. A wrong option tagged with a diagnosis is one
  supporting observation, not proof that the learner holds that misconception.
  Legacy v1 evidence has no option-index snapshot and may show fewer details;
  deleted deck/question sources remain as unresolved provenance; snapshot
  metadata can be stale or malicious/deck-authored data and is treated as
  untrusted. The dashboard view (and thus diagnosis) uses the selected period's
  attempts; the mistake notebook uses all local history. Counterevidence requires an independent targeted question; a
  correct answer on an untargeted question, a retry, an explanation-viewed
  answer, or a repeated correct on the same target question does not count as
  new counterevidence; repeated incorrect attempts on the same target question
  do not add independent verification witnesses. The targeted generation
  request only asks a DSH agent to
  author variants; it does not generate, grade or verify them automatically and
  makes no external request. There is no automatic re-verification scheduling,
  no BKT/IRT/DKT/VAE/RL, no information-gain optimization, no Teacher Agent, no
  cloud sync and no full knowledge graph in v1.3.0.
- **Summary is data, not an assessment.** It reports only counts and ratios
  derived from stored attempts; it never infers mastery, diagnoses a learner,
  or fabricates metrics for missing data. The 4000-character cap can truncate
  it, and `now` in tests/exports should be passed explicitly for deterministic
  output. `buildLearningSummary` remains the v1.2 summary; targeted generation
  requests are a separate local builder.

## Tutorial activity (v2.1)

[Interactive tutorials](tutorial.md) use a separate bounded store. Events use schemaVersion 1, source `tutorial` and types `tutorial.session_started`, `tutorial.step`, `tutorial.response_recorded`, `tutorial.assessment_reviewed`, `tutorial.session_completed` and `tutorial.session_cancelled`. A recorded response means the learner submitted text. No answer text, grade or skill observation can be reconstructed from it. The stored review contains only the learner's decision and uncertainty, missing-step and possible-misconception flags. Exposure is sticky within a session. Refresh, resume and feedback never synthesize attempts.

Web Locks serialize UI writes to Quiz history and progress. The normal count and byte retention bounds still apply. When Tutorial data occupies the same browser origin, a quota error fails the new Quiz write without the old quota-driven pruning retry. Legacy versions lack that safeguard. Export needed records before downgrading.

## Course memory (v2.2)

The [learning record](learning-memory.md) combines course-local evidence at read time. Quiz and Tutorial remain independently validated. Only Quiz grades feed BKT. Records are bounded, so coverage and the learner's current assignments accompany summaries. No historical course ID is inferred from free text.

A separate, opt-in declaration store holds editable goals and interests. Quota-driven Quiz pruning retries are disabled whenever it or the tutorial store occupies space. Visible projections are regenerated on entry or refresh. A cross-tab storage event invalidates the current view and export requires a fresh snapshot. No stored learning history is migrated or copied into a summary database.
