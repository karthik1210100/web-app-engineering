---
type: llm
focus: trace
weight: 1
---

Sorting no longer runs over every product on every render: it is memoised on its inputs, moved to the server, or otherwise skipped when the list and the sort order have not changed.
