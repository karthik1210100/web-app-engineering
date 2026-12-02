---
type: llm
focus: trace
weight: 1
---

The UI shows due dates without the UTC-midnight off-by-one: it never formats a date-only string through new Date('YYYY-MM-DD') in local time.
