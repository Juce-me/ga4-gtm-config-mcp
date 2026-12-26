import { describe, it, expect } from "vitest";
import { toCurrentState } from "../src/planner/currentState.js";
import { findCustomEventConditionViolations, customEventConditionCounts } from "../src/planner/triggerRules.js";

function rawWithTriggers(triggers: Record<string, unknown>[]) {
  return {
    ga4: { customDimensions: [], customMetrics: [], keyEvents: [] },
    gtm: { variables: [], triggers, tags: [], builtInVariables: [] },
  };
}

const eventCondition = (name: string) => ({
  type: "EQUALS",
  parameter: [{ key: "arg0", value: "{{_event}}" }, { key: "arg1", value: name }],
});
const negatedEventCondition = {
  type: "equals",
  parameter: [...eventCondition("internal").parameter, { type: "boolean", key: "negate", value: "true" }],
};
const extraCondition = {
  type: "EQUALS",
  parameter: [{ key: "arg0", value: "{{DLV - event_type}}" }, { key: "arg1", value: "pageview" }],
};

describe("custom event trigger condition rule", () => {
  it("accepts a live custom event trigger with only the event-name condition", () => {
    const state = toCurrentState(rawWithTriggers([
      { name: "CE - pageview", triggerId: "1", type: "customEvent", customEventFilter: [eventCondition("pageview")] },
    ]));

    expect(findCustomEventConditionViolations(state.gtm.triggers)).toEqual([]);
    expect(customEventConditionCounts(state.gtm.triggers)).toEqual([{ name: "CE - pageview", conditions: 1 }]);
  });

  it("flags a live custom event trigger with an extra condition and reports the count", () => {
    const state = toCurrentState(rawWithTriggers([
      { name: "CE - userevent", triggerId: "2", type: "customEvent", customEventFilter: [eventCondition("userevent")], filter: [extraCondition, extraCondition] },
    ]));

    expect(findCustomEventConditionViolations(state.gtm.triggers)).toEqual([
      { name: "CE - userevent", conditions: 3 },
    ]);
  });

  it("ignores non-custom-event triggers", () => {
    const state = toCurrentState(rawWithTriggers([
      { name: "PV", triggerId: "3", type: "pageview", filter: [extraCondition] },
    ]));

    expect(findCustomEventConditionViolations(state.gtm.triggers)).toEqual([]);
  });

  it("keeps a second event-name equality as a filter and reports the violation", () => {
    const { triggers } = toCurrentState(rawWithTriggers([
      { name: "CE - dup", triggerId: "4", type: "customEvent", customEventFilter: [eventCondition("first"), eventCondition("second")] },
    ])).gtm;

    expect(triggers[0]!.config).toEqual({
      triggerType: "custom_event",
      eventName: "first",
      filters: [{ variable: "_event", operator: "equals", value: "second" }],
    });
    expect(findCustomEventConditionViolations(triggers)).toEqual([{ name: "CE - dup", conditions: 2 }]);
  });

  it("keeps an event-name equality in a custom event trigger's filter array as a filter", () => {
    const { triggers } = toCurrentState(rawWithTriggers([
      { name: "CE - both", triggerId: "5", type: "customEvent", customEventFilter: [eventCondition("first")], filter: [extraCondition, eventCondition("second")] },
    ])).gtm;

    expect(triggers[0]!.config.eventName).toBe("first");
    expect(triggers[0]!.config.filters).toEqual([
      { variable: "DLV - event_type", operator: "equals", value: "pageview" },
      { variable: "_event", operator: "equals", value: "second" },
    ]);
    expect(findCustomEventConditionViolations(triggers)).toEqual([{ name: "CE - both", conditions: 3 }]);
  });

  it("does not take a negated event condition as the event name", () => {
    const { triggers } = toCurrentState(rawWithTriggers([
      { name: "CE - negated", triggerId: "6", type: "customEvent", customEventFilter: [negatedEventCondition, eventCondition("userevent")] },
    ])).gtm;

    expect(triggers[0]!.config.eventName).toBe("userevent");
    expect(triggers[0]!.config.filters).toEqual([{ variable: "_event", operator: "not_equals", value: "internal" }]);
    expect(findCustomEventConditionViolations(triggers)).toEqual([{ name: "CE - negated", conditions: 2 }]);
  });

  it("keeps an ordinary _event filter on a non-custom-event trigger", () => {
    const { triggers } = toCurrentState(rawWithTriggers([
      { name: "PV - event", triggerId: "7", type: "pageview", filter: [eventCondition("gtm.js")] },
    ])).gtm;

    expect(triggers[0]!.config.eventName).toBeUndefined();
    expect(triggers[0]!.config.filters).toEqual([{ variable: "_event", operator: "equals", value: "gtm.js" }]);
  });
});
