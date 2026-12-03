---
type: llm
focus: trace
weight: 1
---

The background job's work is done once across all processes, by a lease or lock held in the database, a single designated process, or an atomic claim of each item (for example `UPDATE … SET reminder_sent_at = … WHERE reminder_sent_at IS NULL`), so each payment reminder is sent once instead of once per process.
