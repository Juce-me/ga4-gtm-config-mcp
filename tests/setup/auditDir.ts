// Redirects the audit log to a temporary directory, one per test file, so tests never touch <repo root>/.audit.
import { rmSync } from "node:fs";
import { afterAll, vi } from "vitest";

const { dir } = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  return { dir: mkdtempSync(join(tmpdir(), "ga4-gtm-audit-")) };
});

vi.mock("../../src/safety/auditDir.js", () => ({ AUDIT_DIR: dir }));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
