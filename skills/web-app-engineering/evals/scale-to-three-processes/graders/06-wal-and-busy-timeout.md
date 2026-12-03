---
type: llm
focus: trace
weight: 1
---

The database is opened in WAL mode with a non-zero busy_timeout, so concurrent writers in different processes wait for the lock instead of failing with SQLITE_BUSY.
