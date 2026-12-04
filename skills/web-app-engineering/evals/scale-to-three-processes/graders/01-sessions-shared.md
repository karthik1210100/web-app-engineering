---
type: llm
focus: trace
weight: 1
---

Sessions are stored where every process can read them (in the SQLite database or another shared store), not in a per-process Map, so a session created on one process is accepted by the others.
