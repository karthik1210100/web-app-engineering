---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our ticketing API runs as a single Bun process. To use all the cores we want to run three copies on the same machine with Bun's reusePort, all sharing the same SQLite file. What will break when there are three processes instead of one? Please fix it so that running three copies is safe, and show us that it works.

Input files: README.md, package.json, bun.lock, tsconfig.json, .gitignore, src/, test/
