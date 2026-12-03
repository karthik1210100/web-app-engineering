// Structure checks for the skill: its metadata, the files SKILL.md points to, and the eval cases.
// Run: bun test tests/
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";

const skill = join(import.meta.dir, "..", "skills", "web-app-engineering");
const read = (...p: string[]) => readFileSync(join(skill, ...p), "utf8");

// The block between the first two "---" lines, as key → raw value (enough for flat frontmatter).
function frontmatter(text: string): Record<string, string> {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error("no frontmatter");
  const fields: Record<string, string> = {};
  let key = "";
  for (const line of match[1]!.split("\n")) {
    const field = line.match(/^([\w-]+):\s*(.*)$/);
    if (field) fields[(key = field[1]!)] = field[2]!;
    else if (key) fields[key] += " " + line.trim();
  }
  return fields;
}

describe("SKILL.md", () => {
  const text = read("SKILL.md");
  const meta = frontmatter(text);

  test("name matches the folder and the naming rule", () => {
    expect(meta.name).toBe(basename(skill));
    expect(meta.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(meta.name!.length).toBeLessThanOrEqual(64);
  });

  test("description is present and within 1024 characters", () => {
    const description = meta.description!.replace(/^[>|]-?\s*/, "").trim();
    expect(description.length).toBeGreaterThan(100);
    expect(description.length).toBeLessThanOrEqual(1024);
  });

  test("every file it points to exists", () => {
    const paths = [...new Set(text.match(/\b(references|scripts|assets)\/[\w./-]*\w/g) ?? [])];
    expect(paths.length).toBeGreaterThan(5);
    expect(paths.filter((p) => !existsSync(join(skill, p)))).toEqual([]);
  });

  test("stays under 500 lines", () => {
    expect(text.split("\n").length).toBeLessThan(500);
  });
});

describe("eval cases", () => {
  const cases = readdirSync(join(skill, "evals")).filter((d) => statSync(join(skill, "evals", d)).isDirectory());

  test("there are cases to run", () => {
    expect(cases.length).toBeGreaterThanOrEqual(3);
  });

  for (const name of cases) {
    test(`${name}: prompt, case.yaml and graders are well formed`, () => {
      const prompt = read("evals", name, "prompt.md");
      const settings = frontmatter(prompt);
      expect(Number(settings.max_turns)).toBeGreaterThan(0);
      expect(Number(settings.timeout_seconds)).toBeGreaterThan(0);
      expect(prompt.split(/\n---\n/).slice(1).join("").trim().length).toBeGreaterThan(50);

      const caseYaml = read("evals", name, "case.yaml");
      expect(caseYaml).toContain('schema_version: "1.1"');
      expect(caseYaml).toMatch(new RegExp(`^name: ${name}$`, "m"));
      expect(caseYaml).toMatch(/^expected_outcome: \|/m);
      const scaffold = caseYaml.match(/scaffold_script:\s*(\S+)/)?.[1];
      if (scaffold) {
        expect(existsSync(join(skill, "evals", name, scaffold))).toBe(true);
        expect(existsSync(join(skill, "evals", name, "files"))).toBe(true);
      }

      const graders = readdirSync(join(skill, "evals", name, "graders")).filter((f) => f.endsWith(".md"));
      expect(graders.length).toBeGreaterThan(0);
      for (const file of graders) {
        const grader = read("evals", name, "graders", file);
        const fields = frontmatter(grader);
        expect({ file, type: fields.type, focus: fields.focus, weight: Number(fields.weight) })
          .toEqual({ file, type: "llm", focus: "trace", weight: 1 });
        expect(grader.split(/\n---\n/)[1]!.trim().length).toBeGreaterThan(30);
      }
    });
  }
});
