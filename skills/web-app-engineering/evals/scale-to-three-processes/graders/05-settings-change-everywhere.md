---
type: llm
focus: trace
weight: 1
---

A booking-fee change made through the admin endpoint takes effect in every process: settings are read from the database, or cached with a short TTL or a version check, instead of kept in memory until the same process handles an update.
