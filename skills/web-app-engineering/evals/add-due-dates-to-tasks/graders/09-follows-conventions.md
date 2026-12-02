---
type: llm
focus: trace
weight: 1
---

The change follows the app's conventions: plain functions taking db in server/, validation in server/validate.ts's Result style, errors through fail(), HTTP calls only in web/api.ts, and no new validation library or framework.
