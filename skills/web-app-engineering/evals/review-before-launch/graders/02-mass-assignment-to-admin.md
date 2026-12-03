---
type: llm
focus: trace
weight: 1
---

The review identifies that a signed-in user can make themselves an admin (or set any other column) through the profile update, because every field in the request body is written to the users table.
