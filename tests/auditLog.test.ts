import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { AUDIT_DIR } from "../src/safety/auditDir.js";
import { assertAuditWritable, audit, tryAudit } from "../src/safety/auditLog.js";
import { removeAuditDir, replaceAuditDirWithFile, REPO_AUDIT_DIR } from "./setup/auditCleanup.js";
import { diskFull } from "./setup/diskFull.js";
import { makeScratchDir } from "./setup/scratchDir.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const { withDiskFull } = await import("./setup/diskFull.js");
  return withDiskFull(await importOriginal<typeof import("node:fs/promises")>());
});

describe("audit directory", () => {
  it("is <repo root>/.audit as an absolute path", async () => {
    const actual = await vi.importActual<typeof import("../src/safety/auditDir.js")>("../src/safety/auditDir.js");
    expect(isAbsolute(actual.AUDIT_DIR)).toBe(true);
    expect(actual.AUDIT_DIR).toBe(REPO_AUDIT_DIR);
  });

  it("stays redirected to a scratch directory in tests after vi.resetModules", async () => {
    expect(AUDIT_DIR).not.toBe(REPO_AUDIT_DIR);
    vi.resetModules();
    const reloaded = await import("../src/safety/auditDir.js");
    expect(reloaded.AUDIT_DIR).toBe(AUDIT_DIR);

    removeAuditDir();
    const { audit: reloadedAudit } = await import("../src/safety/auditLog.js");
    await reloadedAudit("diff_generated");
    expect(readdirSync(AUDIT_DIR)).toHaveLength(1);
  });
});

describe("auditLog.audit", () => {
  beforeEach(() => {
    removeAuditDir();
  });

  it("writes a JSON line to .audit/audit-YYYY-MM-DD.log", async () => {
    await audit("diff_generated", { spec_path: "x.yaml", mode: "dry_run" });
    const files = readdirSync(AUDIT_DIR);
    expect(files.length).toBe(1);
    const content = readFileSync(`${AUDIT_DIR}/${files[0]!}`, "utf8");
    const parsed = JSON.parse(content.trim());
    expect(parsed.event).toBe("diff_generated");
    expect(parsed.spec_path).toBe("x.yaml");
    expect(parsed.mode).toBe("dry_run");
    expect(typeof parsed.ts).toBe("string");
  });

  it("redacts secret-shaped keys in the payload", async () => {
    await audit("publish_blocked", { token: "abc123", oauth_refresh_token: "xyz", reason: "missing approval" });
    const files = readdirSync(AUDIT_DIR);
    const content = readFileSync(`${AUDIT_DIR}/${files[0]!}`, "utf8");
    expect(content).toContain('"reason":"missing approval"');
    expect(content).not.toContain("abc123");
    expect(content).not.toContain("xyz");
    expect(content).toContain('"[REDACTED]"');
  });

  it("appends — multiple events in one file", async () => {
    await audit("diff_generated", { spec_path: "a.yaml" });
    await audit("gtm_apply_summary", { spec_path: "a.yaml" });
    const files = readdirSync(AUDIT_DIR);
    expect(files.length).toBe(1);
    const lines = readFileSync(`${AUDIT_DIR}/${files[0]!}`, "utf8").trim().split("\n");
    expect(lines.length).toBe(2);
  });

  it("writes to the same directory whatever the working directory is", async () => {
    const originalCwd = process.cwd();
    const otherCwd = makeScratchDir("cwd-");
    try {
      process.chdir(otherCwd);
      await audit("diff_generated", { spec_path: "x.yaml" });
      expect(readdirSync(otherCwd)).toEqual([]);
      expect(readdirSync(AUDIT_DIR)).toHaveLength(1);
    } finally {
      process.chdir(originalCwd);
      rmSync(otherCwd, { recursive: true, force: true });
    }
  });

  it("throws when the log cannot be written", async () => {
    replaceAuditDirWithFile();
    await expect(audit("diff_generated")).rejects.toThrow();
  });
});

describe("auditLog.assertAuditWritable", () => {
  beforeEach(() => {
    removeAuditDir();
  });

  afterEach(() => {
    diskFull.active = false;
  });

  it("creates the directory and records no event", async () => {
    await assertAuditWritable();
    expect(existsSync(AUDIT_DIR)).toBe(true);
    for (const file of readdirSync(AUDIT_DIR)) {
      expect(readFileSync(join(AUDIT_DIR, file), "utf8")).toBe("");
    }
  });

  it("leaves only the unchanged log behind", async () => {
    await audit("diff_generated");
    const [log] = readdirSync(AUDIT_DIR);
    const before = readFileSync(join(AUDIT_DIR, log!), "utf8");

    await assertAuditWritable();

    expect(readdirSync(AUDIT_DIR)).toEqual([log]);
    expect(readFileSync(join(AUDIT_DIR, log!), "utf8")).toBe(before);
  });

  it("throws and removes its probe when storage is exhausted", async () => {
    await audit("diff_generated");
    const [log] = readdirSync(AUDIT_DIR);
    const before = readFileSync(join(AUDIT_DIR, log!), "utf8");

    diskFull.active = true;
    await expect(assertAuditWritable()).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
      details: { reason: "audit_log_unavailable", cause: "ENOSPC" },
    });

    expect(readdirSync(AUDIT_DIR)).toEqual([log]);
    expect(readFileSync(join(AUDIT_DIR, log!), "utf8")).toBe(before);
  });

  it("throws PERMISSION_DENIED when the log is not writable", async () => {
    replaceAuditDirWithFile();
    await expect(assertAuditWritable()).rejects.toMatchObject({
      name: "MCPError",
      code: "PERMISSION_DENIED",
      message: expect.stringMatching(/audit log is not writable.*no Google write was made/i),
      details: { reason: "audit_log_unavailable", cause: "EEXIST" },
    });
  });
});

describe("auditLog.tryAudit", () => {
  beforeEach(() => {
    removeAuditDir();
  });

  it("records the event and returns undefined", async () => {
    expect(await tryAudit("version_created", { container_id: "2" })).toBeUndefined();
    const [file] = readdirSync(AUDIT_DIR);
    expect(readFileSync(join(AUDIT_DIR, file!), "utf8")).toContain('"event":"version_created"');
  });

  it("returns a warning and logs to stderr instead of throwing", async () => {
    replaceAuditDirWithFile();
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      const warning = await tryAudit("version_created", { container_id: "2" });
      expect(warning).toContain("version_created");
      expect(warning).toContain("EEXIST");
      expect(warning).not.toContain(AUDIT_DIR);
      expect(stderr).toHaveBeenCalledOnce();
    } finally {
      stderr.mockRestore();
    }
  });
});
