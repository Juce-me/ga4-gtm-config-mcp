import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const MAP_URL = new URL("../docs/ontology.md", import.meta.url);

// Entry bullets are one line each: `[path](link) \`symbol\`, \`symbol\``. Backticked
// names belong to the link before them; in Markdown targets they are headings.
function findOntologyProblems(text: string): string[] {
  const problems: string[] = [];
  const concepts = new Set([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]!));

  for (const line of text.split("\n")) {
    for (const part of line.split(/(?=\[[^\]]+\]\([^)]+\))/)) {
      const link = /^\[[^\]]+\]\(([^)]+)\)/.exec(part);
      if (!link) continue;
      const target = fileURLToPath(new URL(link[1]!, MAP_URL));
      if (!existsSync(target)) {
        problems.push(`missing file: ${link[1]}`);
        continue;
      }
      if (!line.startsWith("- ")) continue;
      const source = readFileSync(target, "utf8");
      const headings = [...source.matchAll(/^#+ (.+)$/gm)].map((m) => m[1]!.replaceAll("`", ""));
      for (const [, name] of part.matchAll(/`([^`]+)`/g)) {
        const found = target.endsWith(".md") ? headings.includes(name!) : hasSymbol(source, name!);
        if (!found) problems.push(`"${name}" not found in ${link[1]}`);
      }
    }

    const relationships = /^- Relationships: (.+)\.$/.exec(line)?.[1];
    if (relationships === undefined || relationships === "none") continue;
    for (const relationship of relationships.split("; ")) {
      const concept = /^(?:depends on|produces|consumes) (.+)$/.exec(relationship)?.[1];
      if (concept === undefined || !concepts.has(concept)) problems.push(`unknown relationship: ${relationship}`);
    }
  }
  return problems;
}

function hasSymbol(source: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`).test(source);
}

describe("docs/ontology.md", () => {
  it("resolves every link, symbol, heading and relationship target", () => {
    expect(findOntologyProblems(readFileSync(MAP_URL, "utf8"))).toEqual([]);
  });

  it("detects stale references", () => {
    const stale = [
      "## Audit log",
      "- Entry points: [gone](../src/gone.ts) `x`; [log](../src/safety/auditLog.ts) `audit`, `auditGone`.",
      "- Contracts and tests: [README](../README.md) `99. Gone`.",
      "- Relationships: depends on Audit log; consumes Gone.",
    ].join("\n");

    expect(findOntologyProblems(stale)).toEqual([
      "missing file: ../src/gone.ts",
      '"auditGone" not found in ../src/safety/auditLog.ts',
      '"99. Gone" not found in ../README.md',
      "unknown relationship: consumes Gone",
    ]);
  });
});
