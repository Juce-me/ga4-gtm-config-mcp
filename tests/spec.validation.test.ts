import { describe, it, expect } from "vitest";
import { readSpec } from "../src/spec/readSpec.js";
import { validateSpec } from "../src/spec/validateSpec.js";

const cases: Array<[string, string]> = [
  ["invalid-ua-fields.yaml", "SPEC_INVALID"],
  ["invalid-secret-in-spec.yaml", "SECRET_DETECTED"],
  ["invalid-high-card-cd.yaml", "PII_DETECTED"],
  ["invalid-per-event-tag.yaml", "SPEC_INVALID"],
  ["invalid-consent-change.yaml", "CONSENT_CHANGE_BLOCKED"],
];

describe("validateSpec", () => {
  async function validSpec() {
    return readSpec("tests/fixtures/specs/valid-web-dry-run.yaml");
  }

  it("passes the valid fixture", async () => {
    const spec = await validSpec();
    const r = validateSpec(spec);
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
  });

  it("passes the shipped example, with one distinct existing trigger per tag", async () => {
    const spec = await readSpec("examples/mcp-execution.example.yaml");
    const r = validateSpec(spec);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);

    const { triggers, tags } = spec.gtm_web;
    expect(new Set(triggers.map((t) => t.event_name)).size).toBe(triggers.length);
    expect(tags.map((t) => t.trigger).sort()).toEqual(triggers.map((t) => t.name).sort());
  });

  it("rejects custom event triggers with any filter condition", async () => {
    const spec = await validSpec();
    spec.gtm_web.triggers[1]!.filters = [{ variable: "DLV - event_type", operator: "equals", value: "event" }];

    const r = validateSpec(spec);

    expect(r.ok).toBe(false);
    expect(r.errors).toContainEqual(expect.objectContaining({
      code: "SPEC_INVALID",
      path: "gtm_web.triggers[1].filters",
    }));
  });

  describe("custom event condition exceptions", () => {
    const filters = [{ variable: "DLV - consent", operator: "equals" as const, value: "granted" }];

    async function specWithException(trigger: string) {
      const spec = await validSpec();
      spec.gtm_web.triggers[1]!.filters = filters;
      spec.validation!.custom_event_condition_exceptions = [{ trigger, reason: "Consent gate" }];
      return spec;
    }

    it("allows the named trigger and warns with its reason", async () => {
      const spec = await validSpec();
      const name = spec.gtm_web.triggers[1]!.name;

      const r = validateSpec(await specWithException(name));

      expect(r.errors).toEqual([]);
      expect(r.ok).toBe(true);
      expect(r.warnings).toEqual([{
        code: "CUSTOM_EVENT_CONDITION_EXCEPTION",
        message: `Custom event trigger "${name}" is exempt from the event-name-only rule and has 1 filter condition(s). Reason: Consent gate`,
        path: "gtm_web.triggers[1].filters",
      }]);
    });

    it("still rejects every other trigger with filters", async () => {
      const spec = await specWithException((await validSpec()).gtm_web.triggers[1]!.name);
      spec.gtm_web.triggers[0]!.filters = filters;

      const r = validateSpec(spec);

      expect(r.ok).toBe(false);
      expect(r.errors.map((e) => e.path)).toEqual(["gtm_web.triggers[0].filters"]);
    });

    it.each(["*", "CE - *", "ce - userevent", "CE - userevent ", "CE - user"])(
      "treats %j as a literal name that does not match",
      async (trigger) => {
        const r = validateSpec(await specWithException(trigger));

        expect(r.errors.map((e) => e.path)).toEqual(["gtm_web.triggers[1].filters"]);
        expect(r.warnings).toEqual([]);
      },
    );

    it("accepts an exception for a trigger that is not in the spec", async () => {
      const spec = await specWithException("CE - live only");
      spec.gtm_web.triggers[1]!.filters = [];

      expect(validateSpec(spec)).toEqual({ ok: true, errors: [], warnings: [] });
    });

    it("does not relax the other guards", async () => {
      const spec = await specWithException((await validSpec()).gtm_web.triggers[1]!.name);
      spec.gtm_web.tags[0]!.type = "consent_initialization";
      spec.gtm_web.tags[1]!.params.email = "{{DLV - email}}";

      const codes = validateSpec(spec).errors.map((e) => e.code);

      expect(codes).toContain("CONSENT_CHANGE_BLOCKED");
      expect(codes).toContain("PII_DETECTED");
    });
  });

  it("rejects unsupported planner-facing GTM built-ins", async () => {
    const spec = await validSpec();
    spec.gtm_web.built_in_variables = ["Page URL", "Page Path", "Page Hostname", "Referrer", "Event", "Page Title"];

    const r = validateSpec(spec);

    expect(r.ok).toBe(false);
    expect(r.errors).toContainEqual(expect.objectContaining({
      code: "SPEC_INVALID",
      path: "gtm_web.built_in_variables[5]",
    }));
  });

  it("rejects tag params with PII keys through semantic validation", async () => {
    const spec = await validSpec();
    spec.gtm_web.tags[0]!.params.email = "{{DLV - email}}";

    const r = validateSpec(spec);

    expect(r.ok).toBe(false);
    expect(r.errors).toContainEqual(expect.objectContaining({
      code: "PII_DETECTED",
      path: "gtm_web.tags[0].params.email",
    }));
  });

  it("rejects secret-shaped tag param keys even when validation.forbidden_keys is omitted", async () => {
    const spec = await validSpec();
    delete spec.validation;
    spec.gtm_web.tags[0]!.params.api_key = "{{DLV - api_key}}";

    const r = validateSpec(spec);

    expect(r.ok).toBe(false);
    expect(r.errors).toContainEqual(expect.objectContaining({
      code: "SECRET_DETECTED",
      path: "gtm_web.tags[0].params.api_key",
    }));
  });

  it("applies forbidden exact, contains, and pattern checks to planner-controlled names", async () => {
    const spec = await validSpec();
    spec.gtm_web.tags[0]!.params.name = "safe";
    spec.gtm_web.tags[1]!.params.feature_name = "{{DLV - access_token}}";
    spec.gtm_web.data_layer_variables[0]!.data_layer_variable_name = "a@b.c";
    spec.ga4_admin.custom_dimensions[0]!.parameter_name = "oauth";
    spec.ga4_admin.custom_metrics[0]!.parameter_name = "phone";
    spec.ga4_admin.key_events[0]!.event_name = "x?q=1";

    const r = validateSpec(spec);

    expect(r.ok).toBe(false);
    expect(r.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "PII_DETECTED", path: "gtm_web.tags[0].params.name" }),
      expect.objectContaining({ code: "SECRET_DETECTED", path: "gtm_web.tags[1].params.feature_name" }),
      expect.objectContaining({ code: "PII_DETECTED", path: "gtm_web.data_layer_variables[0].data_layer_variable_name" }),
      expect.objectContaining({ code: "SECRET_DETECTED", path: "ga4_admin.custom_dimensions[0].parameter_name" }),
      expect.objectContaining({ code: "PII_DETECTED", path: "ga4_admin.custom_metrics[0].parameter_name" }),
      expect.objectContaining({ code: "PII_DETECTED", path: "ga4_admin.key_events[0].event_name" }),
    ]));
  });

  it("rejects GA4 unsafe names before apply", async () => {
    const spec = await validSpec();
    spec.gtm_web.tags[1]!.params["_internal_param"] = "{{DLV - eventParams._internal_param}}";
    spec.ga4_admin.custom_dimensions[0]!.parameter_name = "firebase_custom_name";
    spec.ga4_admin.custom_metrics[0]!.parameter_name = "a".repeat(41);
    spec.ga4_admin.key_events[0]!.event_name = "event_name_that_is_definitely_more_than_forty_chars";
    spec.ga4_admin.custom_dimensions.push({
      display_name: "Currency",
      parameter_name: "currency",
      scope: "EVENT",
    });

    const r = validateSpec(spec);

    expect(r.ok).toBe(false);
    expect(r.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "SPEC_INVALID", path: "gtm_web.tags[1].params._internal_param" }),
      expect.objectContaining({ code: "SPEC_INVALID", path: "ga4_admin.custom_dimensions[0].parameter_name" }),
      expect.objectContaining({ code: "SPEC_INVALID", path: "ga4_admin.custom_metrics[0].parameter_name" }),
      expect.objectContaining({ code: "SPEC_INVALID", path: "ga4_admin.key_events[0].event_name" }),
      expect.objectContaining({ code: "PII_DETECTED", path: "ga4_admin.custom_dimensions[1]" }),
    ]));
  });

  it("rejects normal GTM tags with more than 25 params", async () => {
    const spec = await validSpec();
    spec.gtm_web.tags[1]!.params = Object.fromEntries(
      Array.from({ length: 26 }, (_, i) => [`param_${i}`, `{{DLV - eventParams.param_${i}}}`]),
    );

    const r = validateSpec(spec);

    expect(r.ok).toBe(false);
    expect(r.errors).toContainEqual(expect.objectContaining({
      code: "SPEC_INVALID",
      path: "gtm_web.tags[1].params",
    }));
  });

  for (const [file, code] of cases) {
    it(`rejects ${file} with ${code}`, async () => {
      const spec = await readSpec(`tests/fixtures/specs/${file}`).catch((e) => e);
      // For SPEC_INVALID at schema level, readSpec throws. For semantic violations,
      // readSpec succeeds and validateSpec returns the error.
      if (spec instanceof Error) {
        expect((spec as { code?: string }).code).toBe(code);
      } else {
        const r = validateSpec(spec);
        expect(r.ok).toBe(false);
        expect(r.errors.map((e) => e.code)).toContain(code);
      }
    });
  }
});
