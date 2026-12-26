import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { AUDIT_DIR } from "../src/safety/auditDir.js";
import { getTestAuditDir, removeAuditDir, REPO_AUDIT_DIR, setTestAuditDir } from "./setup/auditCleanup.js";

// Every refusal case injects a spy, so a broken guard cannot delete anything here.
describe("removeAuditDir", () => {
  const owned = getTestAuditDir();
  const remove = vi.fn();

  afterEach(() => {
    setTestAuditDir(owned);
    remove.mockReset();
  });

  it("refuses the real audit directory", async () => {
    const real = await vi.importActual<typeof import("../src/safety/auditDir.js")>("../src/safety/auditDir.js");
    expect(real.AUDIT_DIR).toBe(REPO_AUDIT_DIR);
    expect(() => removeAuditDir(real.AUDIT_DIR, remove)).toThrow(/Refusing to delete/);
    expect(remove).not.toHaveBeenCalled();
  });

  it("refuses the real audit directory even when it is registered as test-owned", () => {
    setTestAuditDir(REPO_AUDIT_DIR);
    expect(() => removeAuditDir(REPO_AUDIT_DIR, remove)).toThrow(/Refusing to delete/);
    expect(remove).not.toHaveBeenCalled();
  });

  it("refuses when the setup file never ran", () => {
    setTestAuditDir(undefined);
    expect(() => removeAuditDir(AUDIT_DIR, remove)).toThrow(/Refusing to delete/);
    expect(remove).not.toHaveBeenCalled();
  });

  it("removes the directory allocated by the setup file", () => {
    expect(AUDIT_DIR).toBe(owned);
    removeAuditDir();
    expect(existsSync(AUDIT_DIR)).toBe(false);
  });
});
