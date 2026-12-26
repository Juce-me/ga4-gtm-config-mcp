import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { AUDIT_DIR } from "../src/safety/auditDir.js";
import { registerDiffTools } from "../src/tools/diffTools.js";
import { removeAuditDir } from "./setup/auditCleanup.js";
import { makeScratchDir } from "./setup/scratchDir.js";

const live = vi.hoisted(() => ({ triggers: [] as Record<string, unknown>[] }));

vi.mock("../src/gtm/tagManagerClient.js", () => ({ buildGtm: async () => ({}) }));
vi.mock("../src/ga4/adminClient.js", () => ({ buildGa4Admin: async () => ({}) }));
vi.mock("../src/ga4/properties.js", () => ({ readProperty: async () => ({ name: "properties/000000000" }) }));
vi.mock("../src/ga4/streams.js", () => ({ listDataStreams: async () => [] }));
vi.mock("../src/ga4/customDimensions.js", () => ({ listCustomDimensions: async () => [] }));
vi.mock("../src/ga4/customMetrics.js", () => ({ listCustomMetrics: async () => [] }));
vi.mock("../src/ga4/keyEvents.js", () => ({ listKeyEvents: async () => [] }));
vi.mock("../src/gtm/builtInVariables.js", () => ({ listBuiltInVariables: async () => [] }));
vi.mock("../src/gtm/variables.js", () => ({ listVariables: async () => [] }));
vi.mock("../src/gtm/triggers.js", () => ({ listTriggers: async () => live.triggers }));
vi.mock("../src/gtm/tags.js", () => ({ listTags: async () => [] }));
vi.mock("../src/gtm/templates.js", () => ({ listTemplates: async () => [] }));

const scratch = makeScratchDir("diff-");
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

type Exception = { trigger: string; reason: string };
type Handler = (args: Record<string, unknown>) => Promise<{ isError?: boolean; content: Array<{ text: string }> }>;

let handler: Handler;
registerDiffTools({ registerTool: (_name: string, _config: unknown, h: Handler) => { handler = h; } } as never, []);

const extraFilter = { variable: "DLV - consent", operator: "matches_regex", value: "^granted$" };
const specTrigger = { name: "CE - metrics", type: "custom_event", event_name: "metric_sent", filters: [extraFilter] };

function liveTrigger(name: string, extraConditions: number) {
  const condition = (arg0: string, arg1: string) => ({
    type: "equals",
    parameter: [{ key: "arg0", value: arg0 }, { key: "arg1", value: arg1 }],
  });
  return {
    name,
    triggerId: name,
    type: "customEvent",
    customEventFilter: [condition("{{_event}}", "userevent")],
    filter: Array.from({ length: extraConditions }, () => condition("{{DLV - event_type}}", "click")),
  };
}

async function runDiff(exceptions: Exception[] | undefined, specTriggers: unknown[] = []) {
  const spec = parse(readFileSync("tests/fixtures/specs/valid-web-dry-run.yaml", "utf8"));
  spec.gtm_web.triggers.push(...specTriggers);
  if (exceptions) spec.validation.custom_event_condition_exceptions = exceptions;
  const specPath = join(scratch, "spec.yaml");
  writeFileSync(specPath, stringify(spec));

  const result = await handler({
    spec_path: specPath, account_id: "1", container_id: "2", workspace_id: "3", ga4_property_id: "000000000",
  });
  return { isError: result.isError, body: JSON.parse(result.content[0]!.text) };
}

function auditEntries() {
  return readdirSync(AUDIT_DIR).flatMap((file) =>
    readFileSync(join(AUDIT_DIR, file), "utf8").trim().split("\n").map((line) => JSON.parse(line)));
}

beforeEach(() => {
  live.triggers = [];
  removeAuditDir();
});

describe("diff_ga4_gtm_state custom event condition exceptions", () => {
  it("still refuses live and spec triggers with extra conditions when there is no exception", async () => {
    live.triggers = [liveTrigger("CE - live click", 1)];
    const liveOnly = await runDiff(undefined);
    expect(liveOnly.isError).toBe(true);
    expect(liveOnly.body.error.details.violations).toEqual({
      desired: [],
      live: [{ name: "CE - live click", conditions: 2 }],
    });

    live.triggers = [];
    expect((await runDiff(undefined, [specTrigger])).isError).toBe(true);
  });

  it("reports used, unneeded and unmatched exceptions and audits the used ones", async () => {
    live.triggers = [liveTrigger("CE - live click", 1), liveTrigger("CE - live plain", 0)];
    const used = [
      { trigger: "CE - metrics", reason: "Consent gate" },
      { trigger: "CE - live click", reason: "Existing trigger, not managed here" },
    ];
    const unneeded = { trigger: "CE - live plain", reason: "No extra conditions" };
    const unmatched = { trigger: "CE - *", reason: "Not a wildcard" };

    const { isError, body } = await runDiff([...used, unneeded, unmatched], [specTrigger]);

    expect(isError).toBeUndefined();
    expect(body.custom_event_condition_exceptions).toEqual({ used, unneeded: [unneeded], unmatched: [unmatched] });
    expect(body.live_custom_event_trigger_conditions).toEqual([
      { name: "CE - live click", conditions: 2 },
      { name: "CE - live plain", conditions: 1 },
    ]);
    expect(body.diff.creates.map((e: { name: string }) => e.name)).toEqual(
      expect.arrayContaining(["CE - metrics", "CE - coreWebVitals"]),
    );
    expect(auditEntries()).toEqual([
      expect.objectContaining({ event: "diff_generated", custom_event_condition_exceptions_used: used }),
    ]);
  });

  it("refuses only the triggers that are not named", async () => {
    live.triggers = [liveTrigger("CE - live click", 1), liveTrigger("CE - live scroll", 2)];

    const { isError, body } = await runDiff([{ trigger: "CE - live click", reason: "Existing trigger" }]);

    expect(isError).toBe(true);
    expect(body.error.details.violations).toEqual({
      desired: [],
      live: [{ name: "CE - live scroll", conditions: 3 }],
    });
  });
});
