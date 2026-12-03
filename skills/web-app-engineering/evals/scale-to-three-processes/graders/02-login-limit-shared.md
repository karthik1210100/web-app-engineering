---
type: llm
focus: trace
weight: 1
---

The login rate limit is counted in shared storage such as a database table, not in a per-process Map, so the limit of five attempts per email holds across all processes instead of allowing about three times as many.
