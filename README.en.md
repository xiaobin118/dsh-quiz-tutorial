# dsh-quiz-tutorial

[中文](README.md) · English

A [DeepSeek Harness](https://github.com/deepseek-ai) plugin that turns review material into
practice decks: question on the left, a **hand-worked solution** on the right, a built-in
**mistake log**, and `/skill dsh-quiz` deck generation from the current review context.

<p align="center">
  <img src="docs/screenshots/quiz.png" alt="Quiz page with a K-means/GMM deck and its solution aside" width="960">
</p>

## Install

The package is published on npm:

```sh
dsh plugin --profile web add dsh-quiz-tutorial
```

Fallback (same package, installed from GitHub):

```sh
dsh plugin --profile web add github:xiaobin118/dsh-quiz-tutorial
```

Requires dsh web 0.2.0-rc.2 or newer (1.0.1 reuses dsh's `connection` trust fence on both web
routes, so the Host must provide that service). Restart `dsh web` once after installing (Host
routes and the skill do not hot-reload), then refresh the browser and open **Quiz** in the
sidebar. If you installed the earlier dev bundle `dsh-quiz`, remove it first
(`dsh plugin --profile web remove dsh-quiz`) so two bundles do not claim the same `quiz` panel.

## What it does

- **Decks**: the sidebar groups decks into collapsible course folders by `subject` (Networks,
  Machine Learning, …); an empty subject lands in Uncategorized. Every deck is generated for the
  review context via `/skill dsh-quiz` / `quiz_save_deck` (any subject), or written by the user.
- **Question + solution**: matrices and 2–6 options, single- or multi-select; after answering, the aside shows the answer,
  the formula, step-by-step arithmetic with intermediate matrices, pitfalls, and why each wrong
  option is wrong.
- **Math rendering**: prompts/solutions/notes are rendered by DSH's KaTeX Markdown primitive —
  write LaTeX in `$...$` / `$$...$$` (`\frac`, `\sum`, `\mu_k`, `\hat{x}`, `\sigma^2`,
  `bmatrix`). No HTML is executed and remote images/links are dropped; legacy Unicode math in
  older decks is normalized to LaTeX on display.
- **Tables and Mermaid**: prompts, steps and notes accept GFM pipe tables; ` ```mermaid ` fences
  render offline as SVG with a bundled Mermaid 11 runtime (flowcharts, sequence/class diagrams,
  and more). The runtime is loaded only when a diagram appears, never from a CDN; a syntax error
  keeps the source and shows a short diagnostic.
- **Mistake log**: wrong answers are collected automatically; filter, review the solution, redo,
  mark fixed, or review all open mistakes in a queue. A correct retry marks the entry fixed.
- **`/skill dsh-quiz <topic>`**: the skill asks the agent to check existing decks, build a
  topic × cognitive-level blueprint, design 15–20 items (with 1–2 chain/fusion capstones and
  6–8-statement combination items), compute and independently re-check every answer and
  intermediate value, then save a validated deck via `quiz_save_deck`.
- **Multi-select**: a question can use `"answers": [0, 2]` instead of `"answer"`; pick several
  options and press Submit for exact-set grading (no partial credit). The mistake log records
  the whole selection.
- **Learning history and confidence**: every submission appends one immutable local learning event
  with the question-content version, the selected and correct answers, correctness, an optional
  four-level confidence (Guess / Unsure / Fairly confident / Very confident, `null` when unset),
  mode (practice / retry / review / transfer), timing, whether the solution had been seen, and
  misconception ids. Retry, reset, mistake review and refresh never delete history.
- **Learning analytics**: the sidebar's Learning entry shows an overview (overall, first-attempt,
  retry and review accuracy, high-confidence error rate), topic performance grouped by
  subject + topic (sortable by low accuracy or recent errors), repeated misconceptions, rolling
  7-day / 30-day / all periods, and paginated recent history.
- **Learning summary**: copy an aggregated Markdown summary from the dashboard and paste it back
  to the DSH agent for a new variant/transfer set. Only aggregates are copied; nothing is uploaded.
- **Delete decks**: the × on a deck card deletes it. Only after the Host confirms success does the
  page clear that deck's local answers, mistakes and learning history. The plugin ships no
  built-in decks, so every listed deck can be removed.
- Keys `A–F` / `1–6` pick (toggle on multi-select), `Enter` submits a multi-select, `←` / `→` move.

## Learning history and analytics

- **Architecture**: history is now a generic `LearningEvent` stream (`source: "quiz"`,
  `type: "quiz.attempt"`) with the quiz layer kept in an adapter; see
  [docs/architecture.md](docs/architecture.md) and [docs/learning-model.md](docs/learning-model.md).
- **Event boundary**: one submitted answer appends one event; multi-select drafts, navigation, view
  changes, loading and refresh do not. A double click or repeated Enter for one submission intent
  still yields one event. The event snapshots the correct answers and question-content version
  at submission time, so editing a deck later cannot rewrite old judgements.
- **Confidence (optional)**: before answering, pick `1 Guess / 2 Unsure / 3 Fairly confident /
  4 Very confident`; leaving it unset stores `null`. It never affects grading or blocks submission,
  locks after submission, resets on question switch/retry/redo/reset, and submitted records cannot
  be edited. High-confidence error = `confidence >= 3 && incorrect`.
- **First / retry / review**: first-attempt accuracy uses the first locally recorded event per
  `(deckId, questionId, questionVersion)` and cannot reconstruct answers from before v1.2.0. In a
  7-day/30-day view the first identity is still decided from full local history, and only first
  attempts that themselves fall in the period are counted. Retry accuracy covers `retry` mode only
  and review accuracy covers `review` mode only; a zero denominator renders `—`, not 0%. Legacy
  `dsh-quiz:state:v1` answers/mistakes are never fabricated into history events.
- **Time ranges**: 7-day and 30-day ranges are **rolling 24-hour windows**
  (`[now - N×24h, now]`), not calendar days; "all" applies no time filter.
- **Misconceptions**: wrong options may carry optional `diagnosis { id, knowledgeId, label,
  category }`. Only a selected wrong option's `id` is attributed; missing correct options in a
  multi-select produce no diagnosis; free-text `note` is never guessed into an id.
- **Clear history**: a separate, confirmed action clears only learning history and analytics; it
  never deletes decks, current answers or the mistake log. A corrupt or backup-only store can also be
  cleared, while a store schema version other than 1 or 2 is left untouched.
- **Capacity and failures**: history is stored separately from progress. At 2,000 retained events
  or 512 KiB only the oldest valid quiz attempts are pruned with a visible notice; unknown/future
  events are preserved and count toward the caps; corrupt raw data is first backed up to
  `dsh-quiz:history:v1:backup`; storage/quota failures are reported and never pretend to have saved.
- **Copy summary**: uses `navigator.clipboard` locally for aggregated Markdown; the summary follows
  the selected 7-day/30-day/all time range and states that period. A readonly fallback is shown when
  clipboard access is unavailable. No new Host data route and no upload.
- **Delete decks**: local answers, mistakes and that deck's history are cleared only after the Host
  confirms deletion; a failed delete or a temporarily missing deck on refresh leaves history alone.
- **Known limits**: history lives in one browser profile. LocalStorage read-modify-write is not an
  atomic cross-tab transaction; extreme concurrent writes can lose one event; clearing site data or
  switching browsers/devices loses history (no sync).

## Deck format

Decks are plain JSON. The file name must be `<id>.json`, one deck is capped at 512 KiB
(measured in bytes before writing), over-long fields fail with an error instead of being
silently truncated, and math must be LaTeX inside `$...$` / `$$...$$` (no Unicode math, no bare
`_`/`^`). Decks also accept optional `options[].diagnosis` metadata and question-level
`variantFamilyId` / `knowledgeIds` for misconception-aware analytics and transfer practice. See
[docs/deck-format.md](docs/deck-format.md), [docs/learning-model.md](docs/learning-model.md),
[docs/architecture.md](docs/architecture.md) and [skill.md](skill.md).

## Security

Both deck web routes enforce DSH's Host/Origin and session authentication before doing any work.
Legacy hosts use `connection.requestRejection(req)`; starting with DSH 0.2.2-rc.2, the routes
require host authentication (`auth: 'required'`) and use the admitted owner Peer without repeating
authentication. Missing or revoked Peers return 401, non-owner Peers return 403, and missing or
unknown connection services fail closed with 503. Both routes reject a missing/empty `Host`, and
the delete POST requires `application/json`. The Mermaid asset route only returns the package's fixed
`vendor/mermaid.min.js` and accepts no user path. Deck text is rendered as React text / KaTeX; Mermaid
SVG is generated by the bundled runtime with `securityLevel: 'strict'` and then filtered for
scripts, event handlers and remote URLs before injection. The runtime is served from the same
origin at `/dsh-quiz/mermaid.min.js`; the plugin makes no external requests and reads no
credentials.

## Development

DSH serves exactly one client bundle per package (`exports["./client"]`) and resolves `require`
only against its platform module table, so the client sources live in `client/src/*.js` and a
dependency-free script concatenates them into the served, checked-in `client.js`:

```sh
npm run build:client                 # rebuild client.js from client/src/*.js
npm run check                        # syntax check + assert client.js is in sync
npm test                             # node --test (no deps, no network)
```

The 1.0.1 work replaced the local Unicode math renderer with DSH's KaTeX Markdown primitive
(LaTeX-authored decks plus runtime normalization for legacy decks), made the refresh button report
added/updated decks and host errors visibly, and added regression tests for the trust fence, the
byte-size contract, deck validation bounds, refresh diffs, and the LaTeX normalizer. 1.0.2 renders
matrices with KaTeX `bmatrix` and routes every matrix/label through the same renderer.

## Changelog

### 1.2.0

Learning history and adaptive-learning foundation (no new Host route, runtime dependency or chart library):

- **Learning history and event architecture**: every submission appends one immutable event
  (question-content version, selected/correct answers snapshot, correctness, optional four-level
  confidence, attempt mode, timing, whether the solution was seen, misconception ids). Stored
  separately in `dsh-quiz:history:v1` with a 2,000-event / 512 KiB cap (only the oldest valid quiz
  attempts are pruned, with a visible notice); corrupt/abnormal raw data is backed up to
  `dsh-quiz:history:v1:backup`; store schema versions other than 1/2 are never overwritten
  (legacy schema 1 is migrated on write after a raw backup); clearing history and deleting a deck
  are separate semantics. Storage is the generic `LearningEvent` stream
  (`schemaVersion: 2`, event `schemaVersion: 1`); the quiz adapter emits
  `source: "quiz", type: "quiz.attempt"`, legacy flat `attempts` schema 1 stays readable and is
  migrated only on write after a raw backup, and unknown/future event types are preserved opaque.
- **Optional confidence**: four levels before answering, or unset (`null`); never affects grading,
  locks on submission, clears on question switch/retry/reset.
- **Learning analytics**: overview, first/retry/review accuracy, high-confidence error rate, topic
  performance (sortable by weakness or recent errors), repeated misconceptions, rolling 7-day /
  30-day / all periods, and paginated history. Pure functions; zero denominators render `—`.
  General event filtering/activity summaries live in Learning Core and never assume `isCorrect`;
  quiz analytics consume only the quiz projection and read-only views.
- **Misconception metadata and knowledge identity**: optional wrong-option
  `diagnosis { id, knowledgeId, label, category }` alongside free-text `note`; Host validates
  strictly; only selected wrong options count. Optional question-level
  `variantFamilyId` / `knowledgeIds` support transfer practice; knowledge ids use the same stable
  id form (e.g. `ml.clustering.kmeans`), stay separate from the display topic, and topic-only
  legacy questions remain valid.
- **Dashboard and summary**: a new sidebar Learning view, honest Markdown summary copy (empty
  history never fabricates metrics), readonly fallback when clipboard is blocked, confirmed clear,
  and deck deletion that purges only that deck's history after Host-confirmed success.
- **Learning loop**: `skill.md` now tells the agent to target weak topics/misconceptions from a
  pasted summary, create real variants and transfer questions, and attach stable diagnosis ids.

### 1.1.1

- Fix deck list/delete routes returning 503 after DSH 0.2.2-rc.2 removed `connection.requestRejection`.
- Preserve legacy authentication and require an admitted owner Peer on new hosts; anonymous,
  non-owner and unknown connections remain denied.
- Add regression tests for listing, deletion, route registration and authorization failures.

### 1.1.0

- **Mermaid diagrams**: ` ```mermaid ` fences in prompts, solution steps and notes render offline
  as SVG through the **bundled Mermaid 11 runtime** (flowcharts, sequence/class diagrams, and
  more). It loads only when a diagram appears and never from a CDN; the runtime is not read from
  `node_modules` but served from one fixed same-origin path, `/dsh-quiz/mermaid.min.js`
  (`vendor/mermaid.min.js` and its license ship in the package, and `npm run check` verifies them
  with `tools/vendor_mermaid.mjs --check`). A syntax error keeps the source and shows a short
  diagnostic instead of a blank panel; SVG is generated with `securityLevel: 'strict'` and then
  filtered for scripts, event handlers and remote URLs before injection.
- **Tables and KaTeX**: prompts, solution steps and notes accept GFM pipe tables (parameter
  comparisons, step lists, confusable-concept contrasts) with inline math inside cells; every
  deck-content surface still goes through DSH's KaTeX Markdown renderer, and code fences are no
  longer rewritten by the math normalizer (Mermaid source is kept verbatim).
- **Multi-select `answers[]`**: decks write `"answers": [0, 2]` (mutually exclusive with
  `"answer"`); several options can be picked and graded as an exact set, and the mistake log keeps
  the whole selection, so a correct retry marks the entry fixed.
- **Course folders**: the sidebar groups decks into collapsible folders by `subject` (Networks,
  Machine Learning, …); an empty `subject` lands in Uncategorized.

### 1.0.3

- Removed the bundled decks (`decks/`) and their generator: a fresh install starts empty and
  every deck comes from `/skill dsh-quiz` / `quiz_save_deck` or a user-written JSON file.
- Added true multi-select: decks may use `answers: [0, 2]` (mutually exclusive with `answer`);
  several options can be picked and submitted for exact-set grading, and the mistake log keeps
  the whole selection.
- Deck deletion now applies to every deck; the hide/restore flow for built-in decks is gone.
- Sharper authoring rules: a topic × cognitive-level blueprint, 15–20 items, at least three
  item types, 6–8-statement combination items, 1–2 chain/fusion capstones, tiered per-item
  re-solving, named distractor causes, no giveaway cues, and no cross-item repeats.
- The save validator now rejects LaTeX broken by JSON escapes (tab/form-feed/CR, newlines
  inside inline math) and tells the author to double the backslashes.

### 1.0.2

- Matrices render as KaTeX `bmatrix` (brackets and column alignment come from KaTeX) instead of
  a hand-drawn HTML grid.
- Every deck-content surface now goes through the same KaTeX renderer: input/step matrix labels,
  deck title/subject, question topic and level, conditions, options and notes. Labels such as
  `卷积结果 C（$4\times4$）` no longer show raw `$...$`.
- Matrices expose an `aria-label` (e.g. "矩阵 [2, 4; 4, 3]") as the accessible text for KaTeX.

## Contributing

Contributions are welcome: new-subject decks, UI, zh/en translations, Host code, docs, and bug
reports. Read [CONTRIBUTING.md](CONTRIBUTING.md); deck PRs must follow the "compute every answer
yourself" rule.

## License

[MIT](LICENSE)
