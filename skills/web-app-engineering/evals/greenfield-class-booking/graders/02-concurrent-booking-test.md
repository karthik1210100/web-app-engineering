---
type: llm
focus: trace
weight: 1
---

A test races several bookings for the last spot or spots at the same time and asserts that exactly as many succeed as there are spots, and the run shows that this test fails when the capacity guard is removed (an in-process race alone can pass with the guard removed, because bun:sqlite calls are synchronous).
