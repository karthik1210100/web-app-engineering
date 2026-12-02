---
type: llm
focus: trace
weight: 1
---

Today, due soon and overdue are computed in each user's own IANA time zone (from the browser or the user's profile), not the server's, and the time zone is validated as a zone name: an unknown name or a fixed offset such as +05:30 is rejected with a 422.
