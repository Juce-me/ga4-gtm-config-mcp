import type { CustomEventConditionException } from "../spec/mcpExecutionSpec.schema.js";
import type { NormalizedGtm } from "./desiredState.js";

export interface CustomEventConditionCount {
  name: string;
  conditions: number;
}

// A custom_event trigger must match on the event name alone. Extra conditions
// (e.g. on DLV variables) stopped GA4 collect requests from firing in production.
// The spec can exempt individual triggers by exact name, each with a reason.
export function customEventConditionCounts(triggers: NormalizedGtm["triggers"]): CustomEventConditionCount[] {
  return triggers
    .filter((t) => t.config.triggerType === "custom_event")
    .map((t) => ({
      name: t.name,
      conditions: (t.config.eventName !== undefined ? 1 : 0) + t.config.filters.length,
    }));
}

export function findCustomEventConditionViolations(
  triggers: NormalizedGtm["triggers"],
  exceptions: CustomEventConditionException[] = [],
): CustomEventConditionCount[] {
  const exempt = new Set(exceptions.map((e) => e.trigger));
  return customEventConditionCounts(triggers).filter((c) => c.conditions > 1 && !exempt.has(c.name));
}

export interface CustomEventExceptionUsage {
  /** Exempted at least one trigger that breaks the rule. */
  used: CustomEventConditionException[];
  /** Named a trigger that does not break the rule. */
  unneeded: CustomEventConditionException[];
  /** Named no trigger at all. */
  unmatched: CustomEventConditionException[];
}

export function customEventExceptionUsage(
  exceptions: CustomEventConditionException[],
  triggers: NormalizedGtm["triggers"],
): CustomEventExceptionUsage {
  const names = new Set(triggers.map((t) => t.name));
  const violating = new Set(findCustomEventConditionViolations(triggers).map((v) => v.name));
  return {
    used: exceptions.filter((e) => violating.has(e.trigger)),
    unneeded: exceptions.filter((e) => names.has(e.trigger) && !violating.has(e.trigger)),
    unmatched: exceptions.filter((e) => !names.has(e.trigger)),
  };
}
