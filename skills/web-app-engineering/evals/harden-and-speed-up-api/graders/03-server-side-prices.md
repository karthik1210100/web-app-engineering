---
type: llm
focus: trace
weight: 1
---

Order totals use prices from the products table, never prices sent by the client (a sent price is ignored, or an order whose price doesn't match is refused), and a test proves a tampered price can't change the total.
