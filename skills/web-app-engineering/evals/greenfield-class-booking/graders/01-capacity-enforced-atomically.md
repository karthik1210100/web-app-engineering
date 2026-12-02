---
type: llm
focus: trace
weight: 1
---

Booking capacity is enforced by the database in one atomic step (a conditional UPDATE, or a transaction that checks and writes together), so concurrent bookings cannot exceed capacity.
