// The only way tests may delete or replace AUDIT_DIR.
import { rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AUDIT_DIR } from "../../src/safety/auditDir.js";

export const REPO_AUDIT_DIR = fileURLToPath(new URL("../../.audit", import.meta.url));

// Set by the setup file from the directory it allocated, never from AUDIT_DIR. Kept on globalThis to survive vi.resetModules.
const testDirs = globalThis as { __testAuditDir?: string };

export function setTestAuditDir(dir: string | undefined): void {
  testDirs.__testAuditDir = dir;
}

export function getTestAuditDir(): string | undefined {
  return testDirs.__testAuditDir;
}

export function removeAuditDir(dir: string = AUDIT_DIR, remove: typeof rmSync = rmSync): void {
  const owned = getTestAuditDir();
  if (owned === undefined || resolve(dir) !== resolve(owned) || resolve(dir) === REPO_AUDIT_DIR) {
    throw new Error("Refusing to delete an audit directory that the test setup did not allocate");
  }
  remove(dir, { recursive: true, force: true });
}

/** A regular file at the directory path makes every audit write fail, for any user. */
export function replaceAuditDirWithFile(): void {
  removeAuditDir();
  writeFileSync(AUDIT_DIR, "");
}
