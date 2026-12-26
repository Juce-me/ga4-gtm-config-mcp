import { describe, it, expect } from "vitest";
import { desiredTriggerToGtmPayload } from "../src/planner/apiPayloads.js";
import { toCurrentState } from "../src/planner/currentState.js";
import type { NormalizedGtm, NormalizedState } from "../src/planner/desiredState.js";
import { diffStates } from "../src/planner/diff.js";
import { gtmEntityMatches } from "../src/gtm/upsertResult.js";

type Trigger = NormalizedGtm["triggers"][number];

const OPERATORS = [
  ["equals", "equals", "EQUALS"],
  ["contains", "contains", "CONTAINS"],
  ["starts_with", "startsWith", "STARTS_WITH"],
  ["ends_with", "endsWith", "ENDS_WITH"],
  ["matches_regex", "matchRegex", "MATCHES_REGEX"],
] as const;

function pageViewTrigger(operator: string): Trigger {
  return {
    kind: "gtm_trigger",
    name: "PV - docs",
    config: {
      triggerType: "page_view",
      filters: [{ variable: "Page Path", operator, value: "^/docs/" }],
    },
  };
}

function currentWithTrigger(trigger: Record<string, unknown>): NormalizedState {
  return toCurrentState({
    ga4: { customDimensions: [], customMetrics: [], keyEvents: [] },
    gtm: { builtInVariables: [], variables: [], triggers: [trigger], tags: [] },
  });
}

function readOperator(apiType: string): string | undefined {
  const state = currentWithTrigger({
    name: "PV - docs",
    triggerId: "1",
    type: "pageview",
    filter: [{ type: apiType, parameter: [{ key: "arg0", value: "{{Page Path}}" }, { key: "arg1", value: "^/docs/" }] }],
  });
  return state.gtm.triggers[0]!.config.filters[0]?.operator;
}

function diffTrigger(desired: Trigger, stored: Record<string, unknown>) {
  return diffStates({
    ga4: { customDimensions: [], customMetrics: [], keyEvents: [] },
    gtm: { templates: [], builtInVariables: [], variables: [], triggers: [desired], tags: [] },
  }, currentWithTrigger(stored));
}

describe("trigger operator mapping", () => {
  it.each(OPERATORS)("writes %s as API type %s", (operator, apiType) => {
    expect(desiredTriggerToGtmPayload(pageViewTrigger(operator)).filter?.[0]?.type).toBe(apiType);
  });

  it.each(OPERATORS)("reads %s from API type %s", (operator, apiType) => {
    expect(readOperator(apiType)).toBe(operator);
  });

  it.each(OPERATORS)("reads %s from legacy type %s / %s", (operator, _apiType, legacyType) => {
    expect(readOperator(legacyType)).toBe(operator);
  });

  it("lowercases unknown API types when reading", () => {
    expect(readOperator("cssSelector")).toBe("cssselector");
  });

  it("refuses to write an unmapped operator", () => {
    expect(() => desiredTriggerToGtmPayload(pageViewTrigger("css_selector"))).toThrow(
      expect.objectContaining({ code: "SPEC_INVALID" }),
    );
  });

  it("round-trips a page_view matches_regex trigger as unchanged", () => {
    const desired = pageViewTrigger("matches_regex");
    const payload = desiredTriggerToGtmPayload(desired);
    const stored = { ...payload, triggerId: "1" };

    const diff = diffTrigger(desired, stored);

    expect(payload.filter?.[0]?.type).toBe("matchRegex");
    expect(diff.updates).toEqual([]);
    expect(diff.unchanged.map((e) => e.name)).toEqual(["PV - docs"]);
    expect(gtmEntityMatches("trigger", stored, payload)).toBe(true);
  });

  it.each(OPERATORS.flatMap(([operator]) => [[operator, "negate"], [operator, "ignore_case"]] as const))(
    "reports a live %s condition with %s=true as an update",
    (operator, modifier) => {
      const desired = pageViewTrigger(operator);
      const [condition] = desiredTriggerToGtmPayload(desired).filter!;
      const storedWith = (value: string) => ({
        ...desiredTriggerToGtmPayload(desired),
        triggerId: "1",
        filter: [{ ...condition, parameter: [...condition!.parameter, { type: "boolean", key: modifier, value }] }],
      });

      expect(diffTrigger(desired, storedWith("true")).updates.map((e) => e.name)).toEqual(["PV - docs"]);
      expect(diffTrigger(desired, storedWith("false")).updates).toEqual([]);
    },
  );

  it("matches a customEvent trigger stored with a lowercase equals condition", () => {
    const desired: Trigger = {
      kind: "gtm_trigger",
      name: "CE - pageview",
      config: { triggerType: "custom_event", eventName: "pageview", filters: [] },
    };
    const stored = {
      name: "CE - pageview",
      triggerId: "2",
      type: "customEvent",
      customEventFilter: [{
        type: "equals",
        parameter: [
          { type: "template", key: "arg0", value: "{{_event}}" },
          { type: "template", key: "arg1", value: "pageview" },
        ],
      }],
    };

    expect(diffTrigger(desired, stored).unchanged.map((e) => e.name)).toEqual(["CE - pageview"]);
    expect(gtmEntityMatches("trigger", stored, desiredTriggerToGtmPayload(desired))).toBe(true);
  });

  it("sends two extra regex filters beside one event-name condition and reads them back unchanged", () => {
    const desired: Trigger = {
      kind: "gtm_trigger",
      name: "CE - metrics",
      config: {
        triggerType: "custom_event",
        eventName: "metric_sent",
        filters: [
          { variable: "DLV - consent", operator: "matches_regex", value: "^granted$" },
          { variable: "DLV - metric_name", operator: "matches_regex", value: "^(alpha|beta)$" },
        ],
      },
    };
    const condition = (type: string, arg0: string, arg1: string) => ({
      type,
      parameter: [
        { type: "template", key: "arg0", value: arg0 },
        { type: "template", key: "arg1", value: arg1 },
      ],
    });

    const payload = desiredTriggerToGtmPayload(desired);

    expect(payload).toEqual({
      name: "CE - metrics",
      type: "customEvent",
      customEventFilter: [condition("equals", "{{_event}}", "metric_sent")],
      filter: [
        condition("matchRegex", "{{DLV - consent}}", "^granted$"),
        condition("matchRegex", "{{DLV - metric_name}}", "^(alpha|beta)$"),
      ],
    });
    const stored = { ...payload, triggerId: "3" };
    const diff = diffTrigger(desired, stored);
    expect(diff.updates).toEqual([]);
    expect(diff.unchanged.map((e) => e.name)).toEqual(["CE - metrics"]);
    expect(gtmEntityMatches("trigger", stored, payload)).toBe(true);
  });
});
