# Course knowledge graph and Quiz knowledge map

## Course graph (v3.1–v3.5, development branch)

Open **DSH Teacher → a course → Knowledge graph**. Search labels or exact IDs.
Choose a neighboring topic by pointer or keyboard. Each page shows at most
eight links. Narrow layouts retain the relationship text in stacked rows.

1. Choose a destination and pin it. Select a different topic as your start.
   The shortest chain explains how the start leads to the goal. The complete
   order includes every prerequisite branch and the goal itself. For example,
   learning page offsets may lead through page tables to translation, while
   page frame numbers are still required on another branch.
2. Select any step to inspect its neighbors. A disconnected start leaves the
   full order available. Missing definitions, conflicting declarations or
   cycles inside the dependency tree block planning until resolved.
3. Launch an eligible independent question or start a tutorial. Back returns
   to the focused topic and destination. A saved course tutorial stays intact.
   In that case a graph lesson lasts only until you leave it. Open Tutorial
   in the navigation bar to recover the saved session.
4. Expand **Review by study history** to filter by due date, past independent
   errors or no independent attempts. Groups can overlap. Past errors can
   remain visible after improvement. An empty record says nothing about ability.
   Hiding progress removes these groups and the counts.
5. Expand **Edit manual links** to add a directed composition link or a
   symmetric related link. The course plan stores these annotations locally.
   You can delete them or undo your latest change while still on the same
   point and revision. If another tab saves first, revisit the current plan
   before retrying. Neither annotation changes a prerequisite or a score.

A course with only question tags starts with isolated points. Authors can
add prerequisites using the deck format below. Learning data stays in its
existing browser storage. Focus and the pinned destination are temporary.

## Quiz map (v1.7 list and v3.1 diagram)

Open Learning and expand the map. Search by label or stable skill ID. Select
a practice button to open an existing question. Practice is always optional.
The map is hidden until at least one deck declares a graph.

## Example

Add a top-level field to an existing operating systems deck.

```json
{
  "knowledgeGraph": [
    { "id": "os.mutex", "label": "Mutual exclusion" },
    { "id": "os.lock-order", "label": "Lock order", "prerequisites": ["os.mutex"] },
    { "id": "os.deadlock", "label": "Deadlock", "prerequisites": ["os.lock-order"] }
  ]
}
```

Tag individual questions with the corresponding `knowledgeIds`. The author
asserts the dependency. Shared topics, similar labels or correlation between
answers never create edges. A graph node does not need to have a question.

A deck may declare up to 200 nodes. Each node has a stable `id`, optionally a
nonempty single-line plain text `label` of up to 100 characters and up to
20 distinct `prerequisites`. The host rejects duplicate IDs, unknown fields,
self references and local cycles on save. A prerequisite can be supplied by
another deck. Loading a file with an invalid graph reports a warning and
retains the otherwise valid quiz without that graph.

## Cross-deck evidence

The map merges declarations across the loaded catalogue. A referenced ID with
no declaration or tagged question is missing. Conflicting labels or explicit
prerequisite sets and cycles are shown for author review. An unsafe path
cannot produce a prerequisite suggestion. Direct practice remains available.

For a safe path, the map prefers a distant prerequisite with fewer than two
independent observations or a diagnostic, due or overdue status. Ties use
stable skill IDs. Only fresh, single-skill items from the [adaptive selector](adaptive-selection.md)
can be opened. The recommendation card's subject filter does not hide
cross-subject dependencies in the map. No graph operation writes history,
transfers a probability between skills or modifies the normal top three.
A prerequisite is a study suggestion. It is not evidence of causality.
