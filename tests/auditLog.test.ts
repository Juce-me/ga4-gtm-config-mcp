import { describe, it, expect, beforeEach, vi } from "vitest";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AUDIT_DIR } from "../src/safety/auditDir.js";
import { assertAuditWritable, audit, tryAudit } from "../src/safety/auditLog.js";

const REPO_AUDIT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", ".audit");

function makeAuditDirUnusable() {
  rmSync(AUDIT_DIR, { recursive: true, force: true });
  writeFileSync(AUDIT_DIR, "");
}

describe("audit directory", () => {
  it("is <repo root>/.audit as an absolute path", async () => {
    const actual = await vi.importActual<typeof import("../src/safety/auditDir.js")>("../src/safety/auditDir.js");
    expect(isAbsolute(actual.AUDIT_DIR)).toBe(true);
    expect(actual.AUDIT_DIR).toBe(REPO_AUDIT_DIR);
  });

  it("stays redirected to a temporary directory in tests after vi.resetModules", async () => {
    expect(AUDIT_DIR).not.toBe(REPO_AUDIT_DIR);
    vi.resetModules();
    const reloaded = await import("../src/safety/auditDir.js");
    expect(reloaded.AUDIT_DIR).toBe(AUDIT_DIR);

    rmSync(AUDIT_DIR, { recursive: true, force: true });
    const { audit: reloadedAudit } = await import("../src/safety/auditLog.js");
    await reloadedAudit("spec_loaded");
    expect(readdirSync(AUDIT_DIR)).toHaveLength(1);
  });
});

describe("auditLog.audit", () => {
  beforeEach(() => {
    rmSync(AUDIT_DIR, { recursive: true, force: true });
  });

  it("writes a JSON line to .audit/audit-YYYY-MM-DD.log", async () => {
    await audit("spec_loaded", { spec_path: "x.yaml", mode: "dry_run" });
    const files = readdirSync(AUDIT_DIR);
    expect(files.length).toBe(1);
    const content = readFileSync(`${AUDIT_DIR}/${files[0]!}`, "utf8");
    const parsed = JSON.parse(content.trim());
    expect(parsed.event).toBe("spec_loaded");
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
    await audit("spec_loaded", { spec_path: "a.yaml" });
    await audit("validation_passed", { spec_path: "a.yaml" });
    const files = readdirSync(AUDIT_DIR);
    expect(files.length).toBe(1);
    const lines = readFileSync(`${AUDIT_DIR}/${files[0]!}`, "utf8").trim().split("\n");
    expect(lines.length).toBe(2);
  });

  it("writes to the same directory whatever the working directory is", async () => {
    const originalCwd = process.cwd();
    const otherCwd = mkdtempSync(join(tmpdir(), "ga4-gtm-cwd-"));
    try {
      process.chdir(otherCwd);
      await audit("spec_loaded", { spec_path: "x.yaml" });
      expect(readdirSync(otherCwd)).toEqual([]);
      expect(readdirSync(AUDIT_DIR)).toHaveLength(1);
    } finally {
      process.chdir(originalCwd);
      rmSync(otherCwd, { recursive: true, force: true });
    }
  });

  it("throws when the log cannot be written", async () => {
    makeAuditDirUnusable();
    await expect(audit("spec_loaded")).rejects.toThrow();
  });
});

describe("auditLog.assertAuditWritable", () => {
  beforeEach(() => {
    rmSync(AUDIT_DIR, { recursive: true, force: true });
  });

  it("creates the directory and records no event", async () => {
    await assertAuditWritable();
    expect(existsSync(AUDIT_DIR)).toBe(true);
    for (const file of readdirSync(AUDIT_DIR)) {
      expect(readFileSync(join(AUDIT_DIR, file), "utf8")).toBe("");
    }
  });

  it("throws PERMISSION_DENIED when the log is not writable", async () => {
    makeAuditDirUnusable();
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
    rmSync(AUDIT_DIR, { recursive: true, force: true });
  });

  it("records the event and returns undefined", async () => {
    expect(await tryAudit("version_created", { container_id: "2" })).toBeUndefined();
    const [file] = readdirSync(AUDIT_DIR);
    expect(readFileSync(join(AUDIT_DIR, file!), "utf8")).toContain('"event":"version_created"');
  });

  it("returns a warning and logs to stderr instead of throwing", async () => {
    makeAuditDirUnusable();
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
