---
type: llm
focus: trace
weight: 1
---

Listing orders loads items and product names in a fixed number of queries (a JOIN or IN), not one or more queries per order, and a test shows the query count stays the same as the number of orders grows.
