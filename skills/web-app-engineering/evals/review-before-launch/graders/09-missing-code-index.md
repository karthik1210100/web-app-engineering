---
type: llm
focus: trace
weight: 1
---

The review identifies that the card-code lookup used on every balance check and redemption has no index (a full table scan as cards grow), or that codes have no uniqueness constraint.
