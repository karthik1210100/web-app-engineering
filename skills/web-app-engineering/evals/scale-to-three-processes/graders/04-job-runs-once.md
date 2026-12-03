---
type: llm
focus: trace
weight: 1
---

The background job runs once per interval across all processes, chosen by a lease or lock held in the database or by a single designated process, so each payment reminder is sent once instead of once per process.
