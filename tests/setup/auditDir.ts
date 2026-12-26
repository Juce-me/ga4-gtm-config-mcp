// Redirects the audit log to a scratch directory, one per test file, so tests never touch <repo root>/.audit.
import { rmSync } from "node:fs";
import { afterAll, vi } from "vitest";
import { setTestAuditDir } from "./auditCleanup.js";

const { dir } = await vi.hoisted(async () => {
  const { makeScratchDir } = await import("./scratchDir.js");
  return { dir: makeScratchDir("audit-") };
});

vi.mock("../../src/safety/auditDir.js", () => ({ AUDIT_DIR: dir }));

setTestAuditDir(dir);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
