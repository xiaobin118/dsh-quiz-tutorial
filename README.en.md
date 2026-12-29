# DSH Teacher · Quiz workspace

[中文](README.md) · **English**　|　[npm](https://www.npmjs.com/package/dsh-quiz-tutorial) · [Install](#install) · [Course roadmaps](#course-roadmaps) · [Development](#development) · [MIT](LICENSE)

Turn a set of notes into a practice deck, work through a missed question, then try a fresh problem. **DSH Teacher** is a web plugin for DeepSeek Harness (DSH). It ships as `dsh-quiz-tutorial` and brings quizzes, tutorials, labs and a visual knowledge graph into one workspace.

![A K-means and GMM deck with subject folders on the left, a question in the middle and a worked solution on the right.](docs/screenshots/quiz.png)

Using Codex, Claude Code or ChatGPT Desktop? The separate [Teacher project](https://github.com/xiaobin118/Teacher) lets you resume a local lesson across desktop clients. The DSH plugin and desktop project keep separate learning records.

## Install

Use DSH Web 0.2.0-rc.2 or later with the host’s `connection` service. Install the [npm release](https://www.npmjs.com/package/dsh-quiz-tutorial) in the web profile.

```sh
dsh plugin --profile web add dsh-quiz-tutorial
```

Restart `dsh web` and refresh the browser. Look for **DSH Teacher** in the sidebar. Existing decks are available under **All decks**.

<details>
<summary>Install from GitHub or replace an early development bundle</summary>

If you installed the old `dsh-quiz` development bundle, run `dsh plugin --profile web remove dsh-quiz` first to avoid registering the `quiz` panel twice. To install from source, use the command below in place of the npm command. The default branch may be ahead of the release.

```sh
dsh plugin --profile web add github:xiaobin118/dsh-quiz-tutorial
```

</details>

## Make your first deck

**1. Ask for questions in DSH chat.** Paste your notes first if you want the deck to follow them. A fresh install has no decks. You can also [explore a sample roadmap](#course-roadmaps) before generating anything.

```text
/skill dsh-quiz Create three questions about TLB misses and page faults.
Use the subject Operating Systems and knowledge ID os.tlb. Give the page table
entries and access conditions. Include one physical address calculation.
Show the intermediate steps and explain why each distractor is wrong.
```

**2. Once the agent saves the deck, open DSH Teacher → All decks → Refresh decks.** Select the new deck under Operating Systems. A single choice submits immediately. For multiple choices, select all that apply and press **Submit**. The selection must match the answer set exactly. You can choose one of four confidence levels before submitting. Confidence does not affect grading.

**3. Open the Mistake log.** If you confused a TLB miss with a page fault, cover the solution and try this first.

> The page table says the page is resident. The TLB was just flushed. What must the processor look up on the first access? Does it need to fetch the page from disk?

Retry the question to check your correction. To see whether you can apply the idea in a different setting, ask for a trace instead of another address calculation.

```text
/skill dsh-quiz Create one independent check for os.tlb. Give a program’s
memory access trace and initial page table. Ask which access causes a page
fault and why. Specify TLB capacity, replacement policy and fault handling.
```

## Course roadmaps

Open **DSH Teacher → Global knowledge graph → Sample roadmaps**. You can explore without creating a course or calling a model. In Operating Systems, open unit 5, **Virtual memory and address translation**, then select **TLB hits and misses**.

![The Operating Systems sample roadmap groups topics into nine units.](docs/screenshots/course-roadmap.png)

- **Trace a prerequisite.** Start at **Cache lookups, hits and misses** in CSAPP to see how cache concepts lead to the TLB. Switch from the shortest path to the complete learning order to see the other branch through page tables and address translation.
- **Connect your decks.** Choose **Create course**, enter the name `Operating Systems` and ID `os`, and add `OS` as a subject alias. New decks can use `"courseId": "os"`. Older decks match by subject against the course name or aliases. Their files stay intact.
- **Study across courses.** Switch to **My courses**, select several courses and save a topic group. Shared knowledge IDs and explicit prerequisites connect topics. Identical titles alone never merge them. Samples stay separate from your courses, and browsing never changes your scores.

[Workspace guide](docs/teacher.md) · [Graph annotations and path rules](docs/knowledge-graph.md) · [Course graph screenshot](docs/screenshots/course-graph.png)

## Choose your next activity

| Goal | Where to start |
| --- | --- |
| Explain a difficult idea | Open [Tutorial](docs/tutorial.md) in a course. Try the opening question, then ask for a hint, explore a counterexample, explain it yourself or try an independent check. |
| Watch an algorithm run | Predict the next page table lookup in a [guided lab](docs/guided-labs.md), or compare FIFO and LRU on the same reference string. |
| Investigate recurring errors | Open **Learning** to compare first attempts, retries and reviews. Look for confident mistakes. [Misconception evidence and variant generation](docs/cognitive-diagnosis.md) uses annotations on selected distractors. Omitting an answer alone does not identify a misconception. |
| Plan tomorrow’s review | Set a goal and time budget in your [curriculum](docs/curriculum.md). Inspect [question recommendations](docs/adaptive-selection.md) and [spaced review](docs/student-model.md), or pick a different question. |
| Challenge a question | Flag [ambiguous wording or a disputed answer](docs/item-quality.md). For supported address calculations, [peer review](docs/peer-review.md) compares an independent solution with a local calculation. |

**For feedback from an agent**, preview the tutorial request, copy it into DSH chat and invoke `/skill dsh-teacher`. Include your answer only if you choose to share it. Paste the returned JSON into **Review feedback** and confirm, correct or reject the assessment. Tutorial feedback never changes Quiz grades. Estimates in your learning profile reflect the retained evidence and cannot establish mastery.

[Worked learning sequence](docs/integrated-teacher.md) · [Learning profile](docs/learning-memory.md) · [Preferences](docs/autonomy.md) · [Teaching suggestions](docs/policy.md)

## Data, privacy and deletion

| Data | Location and behavior |
| --- | --- |
| Decks and courses | The DSH host stores files under `$DSH_HOME/dsh-quiz/decks/` and `$DSH_HOME/dsh-teacher/courses/`. The default root is `~/.dsh`. |
| Notes | Only materials explicitly authorized in a local course file can be cited by line range. See [course file permissions](docs/course-files.md). |
| Answers, mistakes and learning history | These stay in the current browser without automatic upload or device sync. Attempt history and item feedback share a limit of 2,000 events and 512 KiB. Clearing site data can erase these records. |
| Tutorials | Temporary by default. Opt in before reloading to save goals, steps and structured review flags. Raw answers and full assessments stay out of the saved tutorial. Anything pasted into chat follows the client and model provider’s data policies. |

**Deleting a deck removes its JSON file from the host.** The current browser also attempts to remove the associated answers, mistakes and history. To reset the analytics while keeping decks, current answers and the mistake log, clear learning history from **All decks**. A backup of host files does not include browser records.

## Write your own deck

Name the file `<id>.json` to match its internal `id`. Each serialized deck can be at most **512 KiB**. A question has 2–6 options indexed from zero. Use either `"answer": 1` for a single choice or `"answers": [0, 2]` for multiple choices. Questions and explanations support matrices, KaTeX, tables and locally bundled Mermaid diagrams.

[JSON example and validation rules](docs/deck-format.md) · [Quiz skill](skill.md) · [Teacher skill](teacher-skill.md)

## Troubleshooting

- **Missing panel or skill?** Check the `web` profile, restart the host and refresh the page. Check for a duplicate development bundle.
- **Deck missing from a course?** Refresh **All decks** and check load errors, `courseId` and subject aliases. Ambiguous matches remain unassigned.
- **Graph shows a goal but offers no practice?** Check for missing, conflicting or cyclic prerequisites and whether the course has an eligible fresh question. You can open a tutorial or generate a new question.

## Development

Use Node.js 22+. After editing `client/src/`, run `npm run build:client` to regenerate `client.js`. From the repository root, run the verification suite.

```sh
npm run verify
```

This checks syntax, the generated client and the bundled Mermaid runtime, then runs regression tests. Use `node tools/measure_context.mjs` to measure tool descriptions and request sizes.

[Architecture](docs/architecture.md) · [Upgrades and rollback](docs/teacher-operations.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/xiaobin118/dsh-quiz-tutorial/issues)

**Release history** · [v3.5.0](https://github.com/xiaobin118/dsh-quiz-tutorial/tree/v3.5.0) ships the course workspace, tutorials and global graph together. Existing decks, skills and tool names remain compatible. [Earlier changelog, including the file and access checks in 1.0.1](https://github.com/xiaobin118/dsh-quiz-tutorial/blob/8ffaa7d9ccfbbad7fe423325a42da79d68695408/README.en.md#changelog)
