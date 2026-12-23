# Learning model and local history

This is the reference for the v1.2.0 learning-history feature: how an attempt
is defined, how the derived statistics are computed, and how the local store is
kept. The feature is intentionally local-only: the browser's `localStorage` is
the only place attempts live, there is no host route, no upload and no sync.

Code map:

- `client/src/base.js` — storage keys and the 2000/512 KiB caps.
- `client/src/history.js` — attempt construction, fingerprinting, storage and
  append/clear/deck-purge operations (the storage layer).
- `client/src/analytics.js` — pure functions over normalized attempts and the
  Markdown learning summary.
- `client/src/page.js` — records one attempt per submission.
- `client/src/learning-ui.js` — confidence picker and the learning dashboard.

## Attempt model

One submitted answer is one **immutable** attempt. The store is append-only:
normal writes only add an attempt; the only removals are cap pruning of the
oldest entries, an explicit clear, and deletion of one deck's history after the
deck itself has been deleted. Nothing rewrites the fields of a stored attempt.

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

Optional fields: `startedAt`, `activeDurationMs` and `variantFamilyId`.

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Envelope/attempt schema version, currently `1`. Any other schema version is left untouched. |
| `id` | Attempt id (trimmed, 1–128 chars). Ids are unique; a duplicate id is dropped on read and ignored on a clean append (a partial store is still rewritten). |
| `deckId`, `questionId` | Identity of the source deck and question. |
| `questionVersion` | Fingerprint of the answer semantics (see below), `qfv1:` + 16 lowercase hex chars. Stored attempts with any other version shape are dropped by the strict reader. |
| `subject`, `topic` | Snapshot of `deck.subject` and `question.topic` at submission time, trimmed; empty strings are legitimate (shown as untagged in the dashboard). Historical rows keep the snapshot even if the deck is edited later. |
| `knowledgeIds` | Unique non-empty strings from the question, in first-seen order. |
| `selected` | Sorted, unique, non-negative option indexes the learner chose; must be non-empty. |
| `correctAnswers` | Sorted, unique, non-negative correct indexes from the question; must be non-empty. |
| `isCorrect` | Exact set equality of `selected` and `correctAnswers`; on read the stored flag must agree with the recomputed equality or the attempt is rejected. |
| `confidence` | One of `1..4`, or `null` when the learner did not mark confidence. |
| `submittedAt` | Client-clock epoch milliseconds (floored). Required and finite. |
| `startedAt` | Optional client-clock epoch milliseconds when the question was shown. |
| `activeDurationMs` | Optional, derived as `submittedAt - startedAt` when that is non-negative, else the stored value. It is not currently used in any ratio. |
| `attemptNumber` | 1 + the number of stored attempts for the same identity at submission time. Informational; analytics never rely on it. |
| `mode` | `practice`, `retry`, `review` or `transfer` (see below). |
| `explanationViewedBefore` | Whether the solution/explanation had been revealed for this question before this submission; a retry keeps it `true`. |
| `misconceptionIds` | Diagnosis ids reachable from the learner's wrong picks (see misconception attribution). |
| `variantFamilyId` | Optional variant/transfer family id from the question or recording input; not part of the identity tuple. |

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
- `transfer` — a normal run of a question carrying a `variantFamilyId`.

Mode is assigned with precedence `review` > `retry` > `transfer` > `practice`.
It is only used to report retry and review accuracy; it never changes which
event counts as first.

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
- question id, topic, level, `knowledgeIds`, `variantFamilyId`;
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
never mined for ids.

The dashboard can scan deck data for diagnosis metadata to display a label,
category and knowledge id:

```js
{ id, label, category, knowledgeId }
```

`summarizeMisconceptions(attempts, decks)` groups **wrong** attempts by id:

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

The diagnosis scan is defensive: malformed decks/questions/options and
non-string ids are ignored. A diagnosis may be an object or an array of
objects; the first non-empty value for each field wins.

## Analytics (`client/src/analytics.js`)

All functions are pure, never mutate their input, and work on normalized
attempt objects directly. Entries without a string `deckId`/`questionId` or a
finite `submittedAt` are ignored so malformed in-memory data cannot produce
`NaN`. Ratios are raw `0..1` numbers, or `null` whenever the denominator is
zero. A negative lookup is never reported as `0%`: render `null` as unavailable.

- `filterAttemptsByPeriod(attempts, period, now = Date.now())` — `'7d'` and
  `'30d'` are rolling windows: keep
  `now - days * 86400000 <= submittedAt <= now` (both edges inclusive, future
  timestamps excluded). `'all'` and unknown periods return a shallow copy of
  every entry, without a time filter.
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
- `buildLearningSummary(attempts, options = {})` — pure Markdown, with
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

The active value is a JSON envelope `{ schemaVersion: 1, attempts: [...] }`.
Reading is defensive:

- empty value → empty history;
- invalid JSON or schema → `corrupt`;
- envelope `schemaVersion` other than `1` (including `0` or a newer value) →
  `unsupported`, and the store is never overwritten;
- attempts failing the strict whitelist rebuild (bad ids, version shape,
  mismatched `isCorrect`, unknown mode, missing/invalid indexes) are dropped;
  duplicate ids are dropped (the first valid occurrence is kept); the read
  reports `dropped`/`duplicates` counts. A status of `ok` can still carry a
  positive `dropped` or `duplicates` count, so a partial store is never
  mistaken for a clean one.

`appendAttempt(attempt, options = {})` normalizes the attempt, then prunes
the **oldest** attempts until both caps hold (attempt count first, then the
UTF-8 byte size of the serialized envelope). The newest attempts are kept; a
single attempt that alone exceeds a cap is refused (`too-large`) instead of
being stored. A duplicate id in a clean store is a no-op (success with
`duplicate: true`, no active write). If a write fails (for example quota
pressure), it retries once with the newest `ceil(n / 2)` attempts; if that also
fails the previous stored value is left intact and the caller gets a `quota` or
`storage` failure. A write failure never silently truncates the existing value.
Passing `{ details: true }` adds `prunedBy: {count, bytes, quota}` to a success
result so the UI can report why records were removed (the default result shape
is unchanged).

A corrupt or partially valid store is backed up before a write: the exact raw
string is copied verbatim to the backup key. A corrupt top level starts from an
empty attempt list; a partially valid store is rewritten from its usable
attempts, including when the incoming attempt's id was already present (the
repair write still happens; `duplicate: true`). If that backup write fails, the
append/purge is aborted and the active value is left untouched. The backup key
is a forensic copy only — there is no restore button or API; it is refreshed
automatically on the next append/purge that encounters a corrupt or partial
value.

Other operations:

- `readHistory()` — read + parse and report `status`
  (`empty`/`ok`/`corrupt`/`unsupported`/`unavailable`) plus attempts, dropped
  and duplicate counts; never throws into the UI.
- `clearLearningHistory()` — removes both the active and backup keys, including
  for empty, corrupt or partial stores (this is the user's recovery path). It
  refuses unavailable storage and any schema version other than `1`, and clears
  **only** learning history: decks, current answers/solutions and the mistake
  book are untouched.
- `hasHistoryData(storage?)` — true when either the active or backup key holds
  a non-empty raw string; the page uses it to keep Clear enabled for
  corrupt/partial/backup-only stores even when zero valid attempts are loaded.
- `purgeDeckHistory(deckId)` — removes exactly that deck's attempts, matching
  the exact `deckId` string (no prefix matching). Called by the page only after
  the backend deck deletion succeeded. A corrupt store is backed up and
  rewritten as an empty store; a partial store is backed up and rewritten even
  when no attempt matched that deck. Any schema version other than `1` is left untouched, and a
  write failure leaves the active value intact. Deleting a deck from the deck
  list therefore deletes its history, while resetting a deck's current progress
  does not.
- `subscribeHistory(listener)` — listens for `storage` events on the active key
  so another tab's append/clear/backup can refresh the dashboard; events for
  the backup key or other keys are ignored.
- `countQuestionAttempts(attempts, deckId, questionId, questionVersion)` —
  provider of `attemptNumber`; informational only.

History is an append-only, immutable log at the intent level. Whole-store
rewrites happen for appending, cap pruning, clearing and deck deletion; no
operation edits a stored attempt's recorded fields.

## Legacy compatibility

v1.2.0 is the first release that writes attempts. Older releases stored only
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
- **Caps.** At most 2000 attempts and 512 KiB (UTF-8, serialized envelope); the
  oldest attempts are pruned first. Pruning can remove a question's first
  attempt, after which "first attempt" statistics use the earliest surviving
  record, and old history is gone for good.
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
- **Malformed data.** The strict reader drops invalid attempts and reports
  counts; a raw backup is kept on the next write, but there is no restore flow.
- **Summary is data, not an assessment.** It reports only counts and ratios
  derived from stored attempts; it never infers mastery, diagnoses a learner,
  or fabricates metrics for missing data. The 4000-character cap can truncate
  it, and `now` in tests/exports should be passed explicitly for deterministic
  output.
