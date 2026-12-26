import type { McpExecutionSpec } from "../spec/mcpExecutionSpec.schema.js";
import type { NormalizedGtm, NormalizedState } from "./desiredState.js";

// Community Template Gallery entry, pinned to the commit whose code and permissions
// were reviewed. It loads web-vitals 5.0.1 from unpkg.com and pushes one
// "coreWebVitals" dataLayer event per LCP, INP and CLS measurement.
export const CORE_WEB_VITALS_TEMPLATE = {
  galleryOwner: "gtm-templates-simo-ahava",
  galleryRepository: "core-web-vitals",
  gallerySha: "9f30e5cb2d4e33f9fcf0ed6efc537527b841f14a",
} as const;

/** Stands in for the container-specific "cvt_..." type until the template is resolved. */
export const CORE_WEB_VITALS_TAG_TYPE = "core_web_vitals";

/** GTM's built-in All Pages trigger has this fixed ID and is absent from trigger lists. */
export const ALL_PAGES_TRIGGER = { name: "All Pages (built-in)", id: "2147479553" } as const;

const COLLECTOR_TAG = "Core Web Vitals - Collector";
const GA4_TAG = "GA4 - Core Web Vitals";
const TRIGGER = "CE - coreWebVitals";
const DLV_PREFIX = "DLV - webVitalsMeasurement.";
const MEASUREMENT_FIELDS = ["delta", "id", "name", "rating", "value"];

type CoreWebVitalsEntities = Pick<NormalizedGtm, "templates" | "variables" | "triggers" | "tags">;

export function coreWebVitalsEnabled(spec: McpExecutionSpec): boolean {
  return spec.gtm_web.enabled && spec.gtm_web.core_web_vitals.enabled;
}

/** The target's measurement ID, else the one ID that all of the spec's GA4 tags share. */
export function coreWebVitalsMeasurementId(spec: McpExecutionSpec): string | undefined {
  if (spec.target.measurement_id) return spec.target.measurement_id;
  const ids = new Set(spec.gtm_web.tags.flatMap((t) => (t.measurement_id ? [t.measurement_id] : [])));
  return ids.size === 1 ? [...ids][0] : undefined;
}

export function coreWebVitalsEntities(spec: McpExecutionSpec): CoreWebVitalsEntities {
  if (!coreWebVitalsEnabled(spec)) return { templates: [], variables: [], triggers: [], tags: [] };
  const measurementId = coreWebVitalsMeasurementId(spec);
  const field = (name: string) => `{{${DLV_PREFIX}${name}}}`;

  return {
    templates: [{
      kind: "gtm_template",
      name: galleryTemplateName(CORE_WEB_VITALS_TEMPLATE.galleryOwner, CORE_WEB_VITALS_TEMPLATE.galleryRepository),
      config: { ...CORE_WEB_VITALS_TEMPLATE },
    }],
    variables: MEASUREMENT_FIELDS.map((name) => ({
      kind: "gtm_variable",
      name: `${DLV_PREFIX}${name}`,
      config: { variableType: "dlv", dlvName: `webVitalsMeasurement.${name}`, dlvVersion: 2 },
    })),
    triggers: [{
      kind: "gtm_trigger",
      name: TRIGGER,
      config: { triggerType: "custom_event", eventName: "coreWebVitals", filters: [] },
    }],
    tags: [
      {
        kind: "gtm_tag",
        name: COLLECTOR_TAG,
        config: {
          tagType: CORE_WEB_VITALS_TAG_TYPE,
          eventName: "",
          trigger: ALL_PAGES_TRIGGER.name,
          params: { namespace: "false", allMetrics: "false", attribution: "false" },
        },
      },
      {
        // Event and parameter names follow the web-vitals library's GA4 example:
        // the event is named LCP, INP or CLS, and summing "value" per metric_id gives the final value.
        kind: "gtm_tag",
        name: GA4_TAG,
        config: {
          tagType: "ga4_event",
          ...(measurementId !== undefined ? { measurementId } : {}),
          eventName: field("name"),
          trigger: TRIGGER,
          params: {
            value: field("delta"),
            metric_id: field("id"),
            metric_value: field("value"),
            metric_delta: field("delta"),
            metric_rating: field("rating"),
          },
        },
      },
    ],
  };
}

/**
 * A container may already collect with this template under another tag name. Adding a
 * second collector would double-count, so drop the managed entities and say why.
 */
export function deferToExistingCollector(
  desired: NormalizedState,
  current: NormalizedState,
  spec: McpExecutionSpec,
): { desired: NormalizedState; warnings: string[] } {
  const managed = coreWebVitalsEntities(spec);
  const existing = current.gtm.tags.find(
    (t) => t.config.tagType === CORE_WEB_VITALS_TAG_TYPE && t.name !== COLLECTOR_TAG,
  );
  if (managed.tags.length === 0 || !existing) return { desired, warnings: [] };

  const without = <T extends { name: string }>(all: T[], drop: T[]) =>
    all.filter((e) => !drop.some((d) => d.name === e.name));
  return {
    desired: {
      ...desired,
      gtm: {
        ...desired.gtm,
        templates: without(desired.gtm.templates, managed.templates),
        variables: without(desired.gtm.variables, managed.variables),
        triggers: without(desired.gtm.triggers, managed.triggers),
        tags: without(desired.gtm.tags, managed.tags),
      },
    },
    warnings: [
      `Core Web Vitals setup skipped: live tag "${existing.name}" already collects with the same template. Check that its data reaches GA4.`,
    ],
  };
}

export function galleryTemplateName(owner: string, repository: string): string {
  return `${owner}/${repository}`;
}

/**
 * Tag type of a custom template: "cvt_<galleryTemplateId>" for an unmodified gallery import,
 * otherwise "cvt_<containerId>_<templateId>".
 */
export function templateTagType(template: Record<string, unknown>): string | undefined {
  const ref = template["galleryReference"] as Record<string, unknown> | null | undefined;
  if (typeof ref?.["galleryTemplateId"] === "string" && ref["galleryTemplateId"] !== "" && ref["isModified"] !== true) {
    return `cvt_${ref["galleryTemplateId"]}`;
  }
  const { containerId, templateId } = template;
  return containerId && templateId ? `cvt_${String(containerId)}_${String(templateId)}` : undefined;
}

export function isCoreWebVitalsTemplate(template: Record<string, unknown>): boolean {
  const ref = template["galleryReference"] as Record<string, unknown> | null | undefined;
  return ref?.["owner"] === CORE_WEB_VITALS_TEMPLATE.galleryOwner
    && ref["repository"] === CORE_WEB_VITALS_TEMPLATE.galleryRepository;
}
