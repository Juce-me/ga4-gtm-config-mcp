import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIT_DIR } from "../src/safety/auditDir.js";
import { audit } from "../src/safety/auditLog.js";
import { registerApplyTools } from "../src/tools/applyTools.js";
import { registerDiffTools } from "../src/tools/diffTools.js";
import { registerPublishTools } from "../src/tools/publishTools.js";
import { registerVersionTools } from "../src/tools/versionTools.js";
import { removeAuditDir, replaceAuditDirWithFile } from "./setup/auditCleanup.js";
import { diskFull } from "./setup/diskFull.js";
import { makeScratchDir } from "./setup/scratchDir.js";

const mocks = vi.hoisted(() => ({
  execution: {} as Record<string, unknown>,
  buildGtm: vi.fn(),
  buildGa4Admin: vi.fn(),
  findByName: vi.fn(),
  createWorkspace: vi.fn(),
  workspaceCapacity: vi.fn(),
  enableBuiltIn: vi.fn(),
  upsertVariable: vi.fn(),
  upsertTrigger: vi.fn(),
  upsertTag: vi.fn(),
  importGalleryTemplate: vi.fn(),
  upsertCustomDimension: vi.fn(),
  upsertCustomMetric: vi.fn(),
  upsertKeyEvent: vi.fn(),
  createVersion: vi.fn(),
  publishVersion: vi.fn(),
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const { withDiskFull } = await import("./setup/diskFull.js");
  return withDiskFull(await importOriginal<typeof import("node:fs/promises")>());
});
vi.mock("../src/spec/readSpec.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/spec/readSpec.js")>();
  return {
    readSpec: async (path: string) => {
      const spec = await actual.readSpec(path);
      return { ...spec, execution: { ...spec.execution, ...mocks.execution } };
    },
  };
});
vi.mock("../src/gtm/tagManagerClient.js", () => ({ buildGtm: mocks.buildGtm }));
vi.mock("../src/ga4/adminClient.js", () => ({ buildGa4Admin: mocks.buildGa4Admin }));
vi.mock("../src/ga4/properties.js", () => ({ readProperty: async () => ({ name: "properties/000000000" }) }));
vi.mock("../src/ga4/streams.js", () => ({ listDataStreams: async () => [] }));
vi.mock("../src/gtm/workspaces.js", () => ({
  findByName: mocks.findByName,
  createWorkspace: mocks.createWorkspace,
  workspaceCapacity: mocks.workspaceCapacity,
}));
vi.mock("../src/gtm/builtInVariables.js", () => ({
  listBuiltInVariables: async () => [],
  enableBuiltIn: mocks.enableBuiltIn,
}));
vi.mock("../src/gtm/variables.js", () => ({ listVariables: async () => [], upsertVariable: mocks.upsertVariable }));
vi.mock("../src/gtm/triggers.js", () => ({ listTriggers: async () => [], upsertTrigger: mocks.upsertTrigger }));
vi.mock("../src/gtm/tags.js", () => ({ listTags: async () => [], upsertTag: mocks.upsertTag }));
vi.mock("../src/gtm/templates.js", () => ({ listTemplates: async () => [], importGalleryTemplate: mocks.importGalleryTemplate }));
vi.mock("../src/ga4/customDimensions.js", () => ({
  listCustomDimensions: async () => [],
  upsertCustomDimension: mocks.upsertCustomDimension,
}));
vi.mock("../src/ga4/customMetrics.js", () => ({
  listCustomMetrics: async () => [],
  upsertCustomMetric: mocks.upsertCustomMetric,
}));
vi.mock("../src/ga4/keyEvents.js", () => ({ listKeyEvents: async () => [], upsertKeyEvent: mocks.upsertKeyEvent }));
vi.mock("../src/gtm/versions.js", () => ({ createVersion: mocks.createVersion }));
vi.mock("../src/gtm/publish.js", () => ({ publishVersion: mocks.publishVersion }));

const VALID_SPEC = "tests/fixtures/specs/valid-web-dry-run.yaml";
const reportDir = makeScratchDir("report-");
const PASSED_REPORT = join(reportDir, "validation.txt");
writeFileSync(PASSED_REPORT, "passed");

const container = { account_id: "accounts/1", container_id: "accounts/1/containers/2" };
const createWorkspaceArgs = { ...container, workspace_name: "ws", reuse_existing: false };
const applyGtmArgs = { ...container, spec_path: VALID_SPEC, workspace_id: "3", dry_run: false };
const applyGa4Args = { spec_path: VALID_SPEC, ga4_property_id: "properties/000000000", dry_run: false };
const versionArgs = {
  ...container,
  spec_path: VALID_SPEC,
  workspace_id: "3",
  approval_token: "token",
  diff_report_path: VALID_SPEC,
  version_name: "v1",
};
const publishArgs = {
  ...container,
  spec_path: VALID_SPEC,
  version_id: "7",
  approval_token: "token",
  validation_report_path: PASSED_REPORT,
  environment: "dev",
  operator_requested_publish: true,
};

const handlers = new Map<string, (args: Record<string, unknown>) => Promise<unknown>>();
const server = {
  registerTool(name: string, _config: unknown, handler: (args: Record<string, unknown>) => Promise<unknown>) {
    handlers.set(name, handler);
  },
};
registerApplyTools(server as never, []);
registerDiffTools(server as never, []);
registerVersionTools(server as never, []);
registerPublishTools(server as never, []);

async function call(name: string, args: Record<string, unknown>) {
  const result = (await handlers.get(name)!(args)) as { isError?: boolean; content: Array<{ text: string }> };
  return { isError: result.isError, body: JSON.parse(result.content[0]!.text) };
}

function breakAuditThenReturn<T>(value: T) {
  return async () => {
    replaceAuditDirWithFile();
    return value;
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(process.stderr, "write").mockReturnValue(true);
  vi.stubEnv("INCLUDE_PUBLISH_SCOPE", "1");
  removeAuditDir();
  mocks.execution = { create_container_version_allowed: true, publish_allowed: true };
  mocks.buildGtm.mockResolvedValue({});
  mocks.buildGa4Admin.mockResolvedValue({});
  mocks.importGalleryTemplate.mockResolvedValue({ containerId: "2", templateId: "9" });
  mocks.workspaceCapacity.mockResolvedValue({ existing: 1, max: 3, capacityOk: true });
  mocks.createWorkspace.mockResolvedValue({ workspaceId: "3", name: "ws" });
  mocks.findByName.mockResolvedValue({ workspaceId: "4", name: "ws" });
  mocks.upsertTrigger.mockResolvedValue({ action: "created", entity: { triggerId: "5" } });
  for (const write of [
    mocks.enableBuiltIn, mocks.upsertVariable, mocks.upsertTag,
    mocks.upsertCustomDimension, mocks.upsertCustomMetric, mocks.upsertKeyEvent,
  ]) {
    write.mockResolvedValue({ action: "created", entity: {} });
  }
  mocks.createVersion.mockResolvedValue({ containerVersion: { containerVersionId: "7" } });
  mocks.publishVersion.mockResolvedValue({ containerVersion: { containerVersionId: "7" } });
});

afterEach(() => {
  diskFull.active = false;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

afterAll(() => {
  rmSync(reportDir, { recursive: true, force: true });
});

describe("audit log unavailable before a write tool starts", () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ["create_gtm_workspace", createWorkspaceArgs],
    ["apply_gtm_workspace_changes", applyGtmArgs],
    ["apply_gtm_workspace_changes", { ...applyGtmArgs, dry_run: true }],
    ["apply_ga4_admin_changes", applyGa4Args],
    ["apply_ga4_admin_changes", { ...applyGa4Args, dry_run: true }],
    ["create_gtm_container_version_gated", versionArgs],
    ["publish_gtm_version_gated", publishArgs],
  ];

  async function expectNoGoogleCall(name: string, args: Record<string, unknown>, cause: string) {
    const { isError, body } = await call(name, args);

    for (const [key, mock] of Object.entries(mocks)) {
      if (key !== "execution") expect(mock, key).not.toHaveBeenCalled();
    }
    expect(isError).toBe(true);
    expect(body.error).toMatchObject({
      code: "PERMISSION_DENIED",
      details: { reason: "audit_log_unavailable", cause },
    });
  }

  it.each(cases)("%s makes no Google call (%#)", async (name, args) => {
    replaceAuditDirWithFile();
    await expectNoGoogleCall(name, args, "EEXIST");
  });

  it.each(cases)("%s makes no Google call when storage is exhausted (%#)", async (name, args) => {
    await audit("diff_generated");
    const [log] = readdirSync(AUDIT_DIR);
    const before = readFileSync(join(AUDIT_DIR, log!), "utf8");

    diskFull.active = true;
    await expectNoGoogleCall(name, args, "ENOSPC");

    expect(readdirSync(AUDIT_DIR)).toEqual([log]);
    expect(readFileSync(join(AUDIT_DIR, log!), "utf8")).toBe(before);
  });
});

describe("audit log lost while Google accepts the change", () => {
  const applied = { dry_run: false, blocked: 0 };
  it.each([
    ["create_gtm_workspace", createWorkspaceArgs, mocks.createWorkspace, { workspaceId: "3", name: "ws" },
      { action: "created", workspace: { workspaceId: "3" } }],
    ["create_gtm_workspace", { ...createWorkspaceArgs, reuse_existing: true }, mocks.findByName, { workspaceId: "4", name: "ws" },
      { action: "reused", workspace: { workspaceId: "4" } }],
    ["apply_gtm_workspace_changes", applyGtmArgs, mocks.upsertTag, { action: "created", entity: {} }, applied],
    ["apply_ga4_admin_changes", applyGa4Args, mocks.upsertKeyEvent, { action: "created", entity: {} }, applied],
    ["create_gtm_container_version_gated", versionArgs, mocks.createVersion, { containerVersion: { containerVersionId: "7" } },
      { version: { containerVersion: { containerVersionId: "7" } } }],
    ["publish_gtm_version_gated", publishArgs, mocks.publishVersion, { containerVersion: { containerVersionId: "7" } },
      { published: { containerVersion: { containerVersionId: "7" } } }],
  ])("%s returns its result with audit_warning (%#)", async (name, args, googleCall, response, expected) => {
    const healthy = await call(name, args);
    expect(healthy.isError).toBeUndefined();
    expect(healthy.body).toMatchObject(expected);
    expect(healthy.body).not.toHaveProperty("audit_warning");

    googleCall.mockImplementation(breakAuditThenReturn(response));
    const { isError, body } = await call(name, args);

    expect(isError).toBeUndefined();
    const { audit_warning, ...rest } = body;
    expect(audit_warning).toEqual(expect.any(String));
    expect(rest).toEqual(healthy.body);
  });
});

describe("audit log unavailable for the diff tool", () => {
  it("returns the diff with audit_warning and no local path", async () => {
    const args = { ...container, spec_path: VALID_SPEC, workspace_id: "3", ga4_property_id: "properties/000000000" };
    const healthy = await call("diff_ga4_gtm_state", args);
    expect(healthy.isError).toBeUndefined();
    expect(healthy.body.diff.creates.length).toBeGreaterThan(0);
    expect(healthy.body).not.toHaveProperty("audit_warning");

    replaceAuditDirWithFile();
    const { isError, body } = await call("diff_ga4_gtm_state", args);

    expect(isError).toBeUndefined();
    const { audit_warning, ...rest } = body;
    expect(audit_warning).toEqual(expect.any(String));
    expect(rest).toEqual(healthy.body);
    expect(JSON.stringify(body)).not.toContain(AUDIT_DIR);
    expect(JSON.stringify(body)).not.toContain(process.cwd());
  });
});

describe("audit log unavailable when a gate blocks", () => {
  it.each([
    ["create_gtm_container_version_gated", { ...versionArgs, approval_token: "", workspace_id: "0" }, "VERSION_CREATION_BLOCKED"],
    ["publish_gtm_version_gated", { ...publishArgs, approval_token: "", environment: "prod" }, "PUBLISH_BLOCKED"],
  ])("%s keeps its code and every reason", async (name, args, code) => {
    mocks.execution = { create_container_version_allowed: false, publish_allowed: false };
    const healthy = await call(name, args);
    expect(healthy.body.error.code).toBe(code);
    expect(healthy.body.error.details.reasons).toHaveLength(3);
    expect(healthy.body.error.details).not.toHaveProperty("audit_warning");

    replaceAuditDirWithFile();
    const { isError, body } = await call(name, args);

    expect(isError).toBe(true);
    const { audit_warning, ...details } = body.error.details;
    expect(audit_warning).toEqual(expect.any(String));
    expect({ ...body.error, details }).toEqual(healthy.body.error);
    expect(mocks.buildGtm).not.toHaveBeenCalled();
  });

  it("create_gtm_workspace keeps the capacity error", async () => {
    mocks.workspaceCapacity.mockImplementation(breakAuditThenReturn({ existing: 3, max: 3, capacityOk: false }));

    const { isError, body } = await call("create_gtm_workspace", createWorkspaceArgs);

    expect(isError).toBe(true);
    expect(body.error.code).toBe("WORKSPACE_CAPACITY_BLOCKED");
    expect(body.error.details.audit_warning).toEqual(expect.any(String));
    expect(mocks.createWorkspace).not.toHaveBeenCalled();
  });

  it.each([
    ["apply_gtm_workspace_changes", { ...applyGtmArgs, workspace_id: "0" }, "WORKSPACE_UNSAFE"],
    ["apply_gtm_workspace_changes", { ...applyGtmArgs, spec_path: "tests/fixtures/specs/invalid-ua-fields.yaml" }, "SPEC_INVALID"],
    ["apply_ga4_admin_changes", { ...applyGa4Args, spec_path: "tests/fixtures/specs/invalid-ua-fields.yaml" }, "SPEC_INVALID"],
  ])("%s reports the earlier check first (%#)", async (name, args, code) => {
    replaceAuditDirWithFile();
    const { body } = await call(name, args);
    expect(body.error.code).toBe(code);
  });
});
