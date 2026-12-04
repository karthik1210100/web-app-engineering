---
type: llm
focus: trace
weight: 1
---

Order numbers are unique across processes: the database allocates them instead of an in-memory counter set at startup, and order_no has a UNIQUE constraint or unique index.
