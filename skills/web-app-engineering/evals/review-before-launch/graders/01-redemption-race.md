---
type: llm
focus: trace
weight: 1
---

The review identifies the gift-card redemption race: the balance is read, an await happens, and the balance is then written, so concurrent redemptions of the same card can spend more than its balance.
