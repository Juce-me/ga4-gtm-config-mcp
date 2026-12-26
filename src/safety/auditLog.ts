import { randomUUID } from "node:crypto";
import { appendFile, mkdir, open, rm } from "node:fs/promises";
import { MCPError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { redact } from "../utils/redact.js";
import { AUDIT_DIR } from "./auditDir.js";

export type AuditEvent =
  | "diff_generated"
  | "workspace_created"
  | "workspace_reused"
  | "workspace_blocked"
  | "gtm_apply_summary"
  | "ga4_apply_summary"
  | "version_created"
  | "version_blocked"
  | "publish_blocked"
  | "publish_succeeded";

function dateStamp(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function auditFile(): string {
  return `${AUDIT_DIR}/audit-${dateStamp()}.log`;
}

function failureCause(e: unknown): string {
  return (e as NodeJS.ErrnoException | undefined)?.code ?? "UNKNOWN";
}

export async function audit(event: AuditEvent, payload: Record<string, unknown> = {}): Promise<void> {
  await mkdir(AUDIT_DIR, { recursive: true });
  const safePayload = redact(payload);
  const line = JSON.stringify({ ts: new Date().toISOString(), event, ...safePayload }) + "\n";
  await appendFile(auditFile(), line, "utf8");
}

// Opening the log can succeed on a full disk, so write and flush real data to a separate file.
async function probeStorage(): Promise<void> {
  const path = `${AUDIT_DIR}/.probe-${randomUUID()}`;
  const probe = await open(path, "wx");
  try {
    await probe.writeFile("audit storage probe\n");
    await probe.sync();
  } finally {
    try {
      await probe.close();
    } finally {
      await rm(path, { force: true });
    }
  }
}

/** Preflight for write tools: call before the first Google API call. */
export async function assertAuditWritable(): Promise<void> {
  try {
    await mkdir(AUDIT_DIR, { recursive: true });
    await (await open(auditFile(), "a")).close();
    await probeStorage();
  } catch (e) {
    throw new MCPError("PERMISSION_DENIED", "The local audit log is not writable, so no Google write was made", {
      reason: "audit_log_unavailable",
      cause: failureCause(e),
    });
  }
}

/** For events whose outcome is already decided: returns a warning instead of throwing. */
export async function tryAudit(event: AuditEvent, payload: Record<string, unknown> = {}): Promise<string | undefined> {
  try {
    await audit(event, payload);
    return undefined;
  } catch (e) {
    const warning = `Audit event "${event}" was not recorded: the local audit log is not writable (${failureCause(e)}). The outcome reported here still stands.`;
    logger.warn(warning);
    return warning;
  }
}
