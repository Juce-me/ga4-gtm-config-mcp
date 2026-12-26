import type { NormalizedState, NormalizedGtm } from "./desiredState.js";
import { apiTypeToOperator } from "./triggerOperators.js";
import {
  ALL_PAGES_TRIGGER,
  CORE_WEB_VITALS_TAG_TYPE,
  galleryTemplateName,
  isCoreWebVitalsTemplate,
  templateTagType,
} from "./coreWebVitals.js";

// ─── Loose input types (raw Google API responses) ─────────────────────────────
// We use `unknown`-based helpers rather than strict googleapis types so this
// normalizer remains decoupled from the googleapis version.

type AnyObj = Record<string, unknown>;

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function getParam(params: unknown, key: string): string {
  if (!Array.isArray(params)) return "";
  const p = (params as AnyObj[]).find((x) => x["key"] === key);
  return p ? str(p["value"]) : "";
}

const API_TRIGGER_TYPE_MAP: Record<string, string> = {
  customEvent: "custom_event",
  pageview: "page_view",
  historyChange: "history_change",
};

const API_TAG_TYPE_MAP: Record<string, string> = {
  gaawe: "ga4_event",
};

// ─── Main normalizer ──────────────────────────────────────────────────────────

export function toCurrentState(raw: {
  ga4: {
    customDimensions: AnyObj[];
    customMetrics: AnyObj[];
    keyEvents: AnyObj[];
  };
  gtm: {
    templates?: AnyObj[];
    builtInVariables: AnyObj[];
    variables: AnyObj[];
    triggers: AnyObj[];
    tags: AnyObj[];
  };
}): NormalizedState {
  const ga4 = {
    customDimensions: sortByName(
      raw.ga4.customDimensions.map((cd) => {
        const parameterName = str(cd["parameterName"]);
        return {
          kind: "ga4_custom_dimension" as const,
          name: parameterName,
          config: {
            parameter_name: parameterName,
            display_name: str(cd["displayName"]),
            scope: str(cd["scope"]),
            ...(cd["description"] !== undefined ? { description: str(cd["description"]) } : {}),
          },
        };
      }),
    ),
    customMetrics: sortByName(
      raw.ga4.customMetrics.map((cm) => {
        const parameterName = str(cm["parameterName"]);
        return {
          kind: "ga4_custom_metric" as const,
          name: parameterName,
          config: {
            parameter_name: parameterName,
            display_name: str(cm["displayName"]),
            scope: str(cm["scope"]),
            unit: str(cm["measurementUnit"] ?? cm["unit"]),
            ...(cm["description"] !== undefined ? { description: str(cm["description"]) } : {}),
          },
        };
      }),
    ),
    keyEvents: sortByName(
      raw.ga4.keyEvents.map((ke) => {
        const eventName = str(ke["eventName"]);
        return {
          kind: "ga4_key_event" as const,
          name: eventName,
          config: { event_name: eventName },
        };
      }),
    ),
  };

  const triggerNameById = new Map<string, string>([
    [ALL_PAGES_TRIGGER.id, ALL_PAGES_TRIGGER.name],
    ...raw.gtm.triggers
      .map((t) => [str(t["triggerId"]), str(t["name"])] as const)
      .filter(([id, name]) => id && name),
  ]);

  const rawTemplates = raw.gtm.templates ?? [];
  const coreWebVitalsTypes = new Set(
    rawTemplates.filter(isCoreWebVitalsTemplate).map(templateTagType),
  );

  const gtm = {
    // Only gallery imports can be matched; templates written in the container are ignored.
    templates: sortByName(
      rawTemplates.flatMap((t) => {
        const ref = t["galleryReference"] as AnyObj | null | undefined;
        if (!ref) return [];
        const galleryOwner = str(ref["owner"]);
        const galleryRepository = str(ref["repository"]);
        return [{
          kind: "gtm_template" as const,
          name: galleryTemplateName(galleryOwner, galleryRepository),
          config: { galleryOwner, galleryRepository, gallerySha: str(ref["version"]) },
        }];
      }),
    ),
    builtInVariables: sortByName(
      raw.gtm.builtInVariables.map((b) => ({
        kind: "gtm_built_in_variable" as const,
        name: str(b["name"]),
        config: {} as Record<string, never>,
      })),
    ),
    variables: sortByName(
      raw.gtm.variables.map((v) => {
        const params = v["parameter"] as AnyObj[] | undefined;
        const dlvName = getParam(params, "name");
        const dlvVersionRaw = getParam(params, "dataLayerVersion");
        const dlvVersion = (dlvVersionRaw === "1" ? 1 : 2) as 1 | 2;
        return {
          kind: "gtm_variable" as const,
          name: str(v["name"]),
          config: {
            variableType: "dlv" as const,
            dlvName,
            dlvVersion,
          },
        };
      }),
    ),
    triggers: sortByName(
      raw.gtm.triggers.map((t) => normalizeGtmTrigger(t)),
    ),
    tags: sortByName(
      raw.gtm.tags.map((tg) => normalizeGtmTag(tg, triggerNameById, coreWebVitalsTypes)),
    ),
  };

  return { ga4, gtm };
}

// ─── Trigger normalization ────────────────────────────────────────────────────
// GTM stores trigger conditions in two possible arrays depending on trigger type:
//   - customEventFilter (for customEvent triggers)
//   - filter (for DOM-ready, window-loaded, etc.)
// Each condition entry looks like:
//   { type: "equals", parameter: [{ key: "arg0", value: "{{DLV - x}}" }, { key: "arg1", value: "y" }] }
// We extract arg0 (stripping {{ }}) as the variable name and arg1 as the value.
// If the shape doesn't match (e.g., no parameter array), we produce a best-effort
// entry with empty strings so the diff at least sees the entity as present.
// The event name is the first plain "_event equals" condition in a customEvent
// trigger's customEventFilter; every other condition stays a filter.
function normalizeGtmTrigger(t: AnyObj): NormalizedGtm["triggers"][number] {
  const customEventFilters = toConditions(t["customEventFilter"]);
  const eventIndex = str(t["type"]) === "customEvent"
    ? customEventFilters.findIndex((f) => f.variable === "_event" && f.operator === "equals")
    : -1;
  const eventName = customEventFilters[eventIndex]?.value;
  const filters = [
    ...customEventFilters.filter((_, i) => i !== eventIndex),
    ...toConditions(t["filter"]),
  ];

  return {
    kind: "gtm_trigger" as const,
    name: str(t["name"]),
    config: {
      triggerType: API_TRIGGER_TYPE_MAP[str(t["type"])] ?? str(t["type"]),
      ...(eventName !== undefined ? { eventName } : {}),
      filters,
    },
  };
}

function toConditions(raw: unknown): NormalizedGtm["triggers"][number]["config"]["filters"] {
  if (!Array.isArray(raw)) return [];
  return (raw as AnyObj[]).map((f) => {
    const params = f["parameter"] as AnyObj[] | undefined;
    // The spec cannot express negated or case-insensitive conditions, so give them
    // operator names that never match a desired one and surface as drift.
    const operator = (getParam(params, "negate") === "true" ? "not_" : "")
      + apiTypeToOperator(str(f["type"]))
      + (getParam(params, "ignore_case") === "true" ? "_ignore_case" : "");
    // arg0 typically contains "{{VariableName}}" — strip the mustache delimiters
    const variable = getParam(params, "arg0").replace(/^\{\{/, "").replace(/\}\}$/, "");
    return { variable, operator, value: getParam(params, "arg1") };
  });
}

// ─── Tag normalization ────────────────────────────────────────────────────────
// GA4 event tags store their parameters in a flat `parameter` array.
// We pull out eventName and measurementId by key, then collect the remainder
// into `params`. Trigger IDs are resolved through the workspace trigger list.
function normalizeGtmTag(
  tg: AnyObj,
  triggerNameById: Map<string, string>,
  coreWebVitalsTypes: Set<string | undefined>,
): NormalizedGtm["tags"][number] {
  const type = str(tg["type"]);
  const params = tg["parameter"] as AnyObj[] | undefined;
  const eventName = getParam(params, "eventName");
  const measurementId = getParam(params, "measurementIdOverride") || getParam(params, "measurementId");

  // Collect all other parameters into the params record, excluding secretValue
  const extraParams: Record<string, string> = {};
  if (Array.isArray(params)) {
    for (const p of params as AnyObj[]) {
      const k = str(p["key"]);
      const v = str(p["value"]);
      if (k === "eventName" || k === "measurementIdOverride" || k === "measurementId") continue;
      if (k === "eventParameters" || k === "eventSettingsTable") {
        Object.assign(extraParams, getEventParameters(p));
        continue;
      }
      // Defense in depth: never surface secret values
      if (k === "secretValue" || /secret/i.test(k)) continue;
      extraParams[k] = v;
    }
  }

  return {
    kind: "gtm_tag" as const,
    name: str(tg["name"]),
    config: {
      tagType: coreWebVitalsTypes.has(type) ? CORE_WEB_VITALS_TAG_TYPE : API_TAG_TYPE_MAP[type] ?? type,
      ...(measurementId ? { measurementId } : {}),
      eventName,
      trigger: resolveFirstTriggerName(tg["firingTriggerId"], triggerNameById),
      params: extraParams,
    },
  };
}

function getEventParameters(parameter: AnyObj): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(parameter["list"])) return out;
  for (const entry of parameter["list"] as AnyObj[]) {
    if (!Array.isArray(entry["map"])) continue;
    const map = entry["map"] as AnyObj[];
    const name = getParam(map, "parameter") || getParam(map, "name");
    const value = getParam(map, "parameterValue") || getParam(map, "value");
    if (name && name !== "secretValue" && !/secret/i.test(name)) {
      out[name] = value;
    }
  }
  return out;
}

function resolveFirstTriggerName(ids: unknown, triggerNameById: Map<string, string>): string {
  if (!Array.isArray(ids)) return "";
  const id = ids.find((value): value is string => typeof value === "string");
  return id ? triggerNameById.get(id) ?? "" : "";
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sortByName<T extends { name: string }>(arr: T[]): T[] {
  return [...arr].sort((a, b) => a.name.localeCompare(b.name));
}
