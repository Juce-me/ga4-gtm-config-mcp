import { describe, expect, it } from "vitest";
import { listTemplates, importGalleryTemplate } from "../src/gtm/templates.js";
import { applyPlan, type Writers } from "../src/planner/applyPlan.js";
import { CORE_WEB_VITALS_TEMPLATE, deferToExistingCollector, templateTagType } from "../src/planner/coreWebVitals.js";
import { toCurrentState } from "../src/planner/currentState.js";
import { toDesiredState } from "../src/planner/desiredState.js";
import { diffStates } from "../src/planner/diff.js";
import type { McpExecutionSpec } from "../src/spec/mcpExecutionSpec.schema.js";
import { readSpec } from "../src/spec/readSpec.js";
import { summarizeSpec } from "../src/spec/summarize.js";
import { validateSpec } from "../src/spec/validateSpec.js";

type Obj = Record<string, unknown>;

const WORKSPACE = "accounts/1/containers/2/workspaces/3";
const MANAGED = [
  "CE - coreWebVitals",
  "Core Web Vitals - Collector",
  "DLV - webVitalsMeasurement.delta",
  "DLV - webVitalsMeasurement.id",
  "DLV - webVitalsMeasurement.name",
  "DLV - webVitalsMeasurement.rating",
  "DLV - webVitalsMeasurement.value",
  "GA4 - Core Web Vitals",
  "gtm-templates-simo-ahava/core-web-vitals",
];

/** The valid fixture says nothing about Core Web Vitals, like every spec written before it. */
async function webVitalsOnlySpec(): Promise<McpExecutionSpec> {
  const spec = await readSpec("tests/fixtures/specs/valid-web-dry-run.yaml");
  spec.ga4_admin = { custom_dimensions: [], custom_metrics: [], key_events: [] };
  spec.gtm_web = { ...spec.gtm_web, built_in_variables: [], data_layer_variables: [], triggers: [], tags: [] };
  return spec;
}

function installedTemplate(overrides: Obj = {}): Obj {
  return {
    containerId: "2",
    templateId: "9",
    galleryReference: {
      owner: CORE_WEB_VITALS_TEMPLATE.galleryOwner,
      repository: CORE_WEB_VITALS_TEMPLATE.galleryRepository,
      version: CORE_WEB_VITALS_TEMPLATE.gallerySha,
      galleryTemplateId: "NF7PV",
      ...overrides,
    },
  };
}

function emptyRaw() {
  return {
    ga4: { customDimensions: [] as Obj[], customMetrics: [] as Obj[], keyEvents: [] as Obj[] },
    gtm: { templates: [] as Obj[], builtInVariables: [] as Obj[], variables: [] as Obj[], triggers: [] as Obj[], tags: [] as Obj[] },
  };
}

/** Writers that store what they are sent, as the workspace would. */
function storingWriters(raw: ReturnType<typeof emptyRaw>, order: string[]): Writers {
  const store = (kind: "variables" | "triggers" | "tags") => async (_: unknown, _ref: unknown, payload: Obj) => {
    order.push(String(payload["name"]));
    const entity = kind === "triggers" ? { ...payload, triggerId: "50" } : payload;
    raw.gtm[kind].push(entity);
    return { action: "create" as const, entity };
  };
  const unused = async () => { throw new Error("unexpected write"); };
  return {
    upsertCustomDimension: unused, upsertCustomMetric: unused, upsertKeyEvent: unused, enableBuiltIn: unused,
    upsertVariable: store("variables"),
    upsertTrigger: store("triggers"),
    upsertTag: store("tags"),
    importTemplate: async () => {
      order.push("template");
      raw.gtm.templates.push(installedTemplate());
      return { action: "create", entity: installedTemplate() };
    },
  };
}

function apply(spec: McpExecutionSpec, raw: ReturnType<typeof emptyRaw>, writers: Writers, dryRun = false) {
  const diff = diffStates(toDesiredState(spec), toCurrentState(raw));
  return applyPlan({ diff, dryRun, writers, ga4PropertyId: "", gtmWorkspaceRef: WORKSPACE, currentRaw: structuredClone(raw) });
}

describe("Core Web Vitals setup", () => {
  it("is planned for a spec that does not mention it", async () => {
    const spec = await webVitalsOnlySpec();
    expect(validateSpec(spec).errors).toEqual([]);
    expect(summarizeSpec(spec)).toContain("gtm_web.core_web_vitals: enabled");
    const diff = diffStates(toDesiredState(spec), toCurrentState(emptyRaw()));
    expect(diff.creates.map((c) => c.name).sort()).toEqual([...MANAGED].sort());
  });

  it.each([
    ["the spec opts out", (s: McpExecutionSpec) => { s.gtm_web.core_web_vitals.enabled = false; }],
    ["web GTM is disabled", (s: McpExecutionSpec) => { s.gtm_web.enabled = false; }],
  ])("plans nothing when %s", async (_name, change) => {
    const spec = await webVitalsOnlySpec();
    change(spec);
    delete spec.target.measurement_id;
    expect(validateSpec(spec).errors).toEqual([]);
    expect(summarizeSpec(spec)).toContain("gtm_web.core_web_vitals: disabled");
    expect(diffStates(toDesiredState(spec), toCurrentState(emptyRaw())).creates).toEqual([]);
  });

  it("applies in dependency order, then diffs as unchanged", async () => {
    const spec = await webVitalsOnlySpec();
    const raw = emptyRaw();
    const order: string[] = [];

    const result = await apply(spec, raw, storingWriters(raw, order));

    expect(result).toMatchObject({ applied: MANAGED.length, blocked: 0 });
    expect(order.indexOf("template")).toBeLessThan(order.indexOf("Core Web Vitals - Collector"));
    expect(order.indexOf("CE - coreWebVitals")).toBeLessThan(order.indexOf("GA4 - Core Web Vitals"));
    expect(raw.gtm.tags.find((t) => t["name"] === "Core Web Vitals - Collector")).toEqual({
      name: "Core Web Vitals - Collector",
      type: "cvt_NF7PV",
      parameter: [
        { type: "boolean", key: "namespace", value: "false" },
        { type: "boolean", key: "allMetrics", value: "false" },
        { type: "boolean", key: "attribution", value: "false" },
      ],
      firingTriggerId: ["2147479553"],
    });
    expect(raw.gtm.tags.find((t) => t["name"] === "GA4 - Core Web Vitals")).toMatchObject({
      type: "gaawe",
      firingTriggerId: ["50"],
      parameter: expect.arrayContaining([
        { type: "template", key: "eventName", value: "{{DLV - webVitalsMeasurement.name}}" },
        { type: "template", key: "measurementIdOverride", value: "G-XXXXXXX000" },
      ]),
    });

    const again = diffStates(toDesiredState(spec), toCurrentState(raw));
    expect({ creates: again.creates, updates: again.updates, warnings: again.warnings }).toEqual({ creates: [], updates: [], warnings: [] });
  });

  it("dry run imports nothing", async () => {
    const order: string[] = [];
    const raw = emptyRaw();
    const result = await apply(await webVitalsOnlySpec(), raw, storingWriters(raw, order), true);
    expect(result).toMatchObject({ skipped: MANAGED.length, callsMade: 0 });
    expect(order).toEqual([]);
  });

  it("uses an already installed template without importing it again", async () => {
    const raw = emptyRaw();
    raw.gtm.templates.push(installedTemplate({ galleryTemplateId: undefined }));
    const order: string[] = [];
    await apply(await webVitalsOnlySpec(), raw, storingWriters(raw, order));
    expect(order).not.toContain("template");
    expect(raw.gtm.tags.find((t) => t["name"] === "Core Web Vitals - Collector")?.["type"]).toBe("cvt_2_9");
  });

  it("blocks only the collector tag when the import fails", async () => {
    const raw = emptyRaw();
    const writers = storingWriters(raw, []);
    writers.importTemplate = async () => { throw new Error("gallery unavailable"); };
    const result = await apply(await webVitalsOnlySpec(), raw, writers);
    expect(result.details.filter((d) => d.outcome === "blocked").map((d) => d.name).sort()).toEqual([
      "Core Web Vitals - Collector",
      "gtm-templates-simo-ahava/core-web-vitals",
    ]);
  });

  it.each([
    [CORE_WEB_VITALS_TEMPLATE.gallerySha.slice(0, 7), 0],
    ["31c457d9c5fa010a8a4797511a26bdcec0601b77", 1],
    [undefined, 1],
  ])("installed version %s gives %i warnings and no update", async (version, warnings) => {
    const raw = emptyRaw();
    raw.gtm.templates.push(installedTemplate({ version }));
    const diff = diffStates(toDesiredState(await webVitalsOnlySpec()), toCurrentState(raw));
    expect(diff.warnings).toHaveLength(warnings);
    expect(diff.updates).toEqual([]);
    expect(diff.unchanged.map((e) => e.kind)).toEqual(["gtm_template"]);
  });

  it("leaves a container alone when another tag already uses the template", async () => {
    const spec = await readSpec("tests/fixtures/specs/valid-web-dry-run.yaml");
    const raw = emptyRaw();
    raw.gtm.templates.push(installedTemplate());
    raw.gtm.tags.push({ name: "My CWV", type: "cvt_NF7PV", firingTriggerId: ["2147479553"] });

    const { desired, warnings } = deferToExistingCollector(toDesiredState(spec), toCurrentState(raw), spec);

    expect(warnings).toEqual([expect.stringContaining('"My CWV"')]);
    spec.gtm_web.core_web_vitals.enabled = false;
    expect(desired).toEqual(toDesiredState(spec));
  });
});

describe("Core Web Vitals validation", () => {
  it("needs a measurement ID, and accepts the one the spec's tags share", async () => {
    const spec = await readSpec("tests/fixtures/specs/valid-web-dry-run.yaml");
    delete spec.target.measurement_id;
    expect(validateSpec(spec).errors).toEqual([]);

    spec.gtm_web.tags[0]!.measurement_id = "G-XXXXXXX001";
    expect(validateSpec(spec).errors).toEqual([
      expect.objectContaining({ code: "MISSING_TARGET_ID", path: "gtm_web.core_web_vitals" }),
    ]);
  });

  it("rejects a spec entity with a managed name", async () => {
    const spec = await readSpec("tests/fixtures/specs/valid-web-dry-run.yaml");
    spec.gtm_web.triggers.push({ name: "CE - coreWebVitals", type: "custom_event", event_name: "other", filters: [] });
    expect(validateSpec(spec).errors).toEqual([
      expect.objectContaining({ code: "SPEC_INVALID", path: "gtm_web.triggers[2].name" }),
    ]);
  });

  it("applies the spec's forbidden keys to the managed entities", async () => {
    const spec = await readSpec("tests/fixtures/specs/valid-web-dry-run.yaml");
    spec.validation!.forbidden_keys!.exact.push("metric_rating");
    expect(validateSpec(spec).errors).toEqual([
      expect.objectContaining({ code: "PII_DETECTED", path: "gtm_web.core_web_vitals" }),
    ]);
  });
});

describe("gallery templates", () => {
  it("uses the container-specific type once a gallery template was edited", () => {
    expect(templateTagType(installedTemplate())).toBe("cvt_NF7PV");
    expect(templateTagType(installedTemplate({ isModified: true }))).toBe("cvt_2_9");
    expect(templateTagType({})).toBeUndefined();
  });

  it("lists every page and imports the pinned commit", async () => {
    const calls: Obj[] = [];
    const templates = {
      list: async (args: Obj) => {
        calls.push(args);
        return { data: args["pageToken"] ? { template: [{ name: "b" }] } : { template: [{ name: "a" }], nextPageToken: "p2" } };
      },
      import_from_gallery: async (args: Obj) => { calls.push(args); return { data: { templateId: "9" } }; },
    };
    const gtm = { accounts: { containers: { workspaces: { templates } } } } as unknown as Parameters<typeof listTemplates>[0];

    expect((await listTemplates(gtm, "1", "2", "3")).map((t) => t.name)).toEqual(["a", "b"]);
    expect(await importGalleryTemplate(gtm, WORKSPACE, CORE_WEB_VITALS_TEMPLATE)).toEqual({ templateId: "9" });
    expect(calls).toEqual([
      { parent: WORKSPACE },
      { parent: WORKSPACE, pageToken: "p2" },
      { parent: WORKSPACE, ...CORE_WEB_VITALS_TEMPLATE, acknowledgePermissions: true },
    ]);
  });
});
