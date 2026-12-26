# ga4-gtm-config-mcp

A custom [Model Context Protocol](https://modelcontextprotocol.io) server for **safe** GA4 and Google Tag Manager configuration automation. It consumes an approved `*.mcp-execution.yaml` desired-state spec, reads current GA4/GTM state, produces a deterministic diff, applies approved changes into a **non-live** GTM workspace, and hard-blocks both container-version creation and publishing unless explicitly approved.

## 1. What this does / does not do

**It does:**

- Load and validate an `mcp-execution.yaml` spec (schema + semantic checks).
- Read current GA4 Admin and GTM container state (read-only).
- Produce a deterministic diff between the spec's desired state and current state.
- Upsert approved entities (GA4 custom dimensions/metrics/key events; GTM variables/triggers/tags) into a new, non-live workspace — defaulting to `dry_run`.
- Set up Core Web Vitals collection in every web container unless the spec opts out (see §7.6).
- Expose a read-only manual preview/validation checklist.
- Create a GTM container version and publish it **only** behind hard, multi-condition gates.

**It does not:**

- Invent analytics strategy, events, custom dimensions, key events, consent behavior, or GTM architecture, apart from the fixed Core Web Vitals setup in §7.6. That is the planner's job (see §2).
- Read Markdown plan tables as a source of truth — only the `*.mcp-execution.yaml` spec is authoritative.
- Expose raw API mutation tools (no `run_google_api_method`, no `create_tag(raw_json)`).
- Modify the live/default GTM workspace.
- Publish, create container versions, modify consent, or perform destructive changes by default — each is hard-gated.
- Put secret values in specs, audit logs, or tool output.

## 2. Relationship to `google-analytics-implementation-planner`

This server is the **execution layer**. The `google-analytics-implementation-planner` skill is the **planning layer**: it decides what events, dimensions, and tags should exist and emits the `*.mcp-execution.yaml` spec. A human reviews that spec, then this server executes it within strict safety rails. The split is deliberate — planning judgment never lives in the tool that holds write credentials.

Typical local workflow:

1. In the application repo that needs GA4/GTM configuration, run the `google-analytics-skill` / `google-analytics-implementation-planner` setup and produce a reviewed `*.mcp-execution.yaml` spec.
2. In this `ga4-gtm-config-mcp` repo, build the MCP server and register its built `dist/server.js` with your local MCP host.
3. Run Codex or another MCP host inside the application repo, then call this server's tools with `spec_path` pointing at that app repo's reviewed `*.mcp-execution.yaml`.

See [`examples/mcp-execution.example.yaml`](examples/mcp-execution.example.yaml) for a complete, validator-passing spec with placeholder IDs.

## 3. Installation

Requires Node.js >= 20 LTS.

```bash
npm install      # installs pinned deps from the committed lockfile
npm run build    # compiles src/ -> dist/
npm test         # vitest run
npm run typecheck
```

## 4. Setup and authorization

The short version:

1. Install the gcloud CLI and identify the Google user that already has the required GA4/GTM product roles.
2. Create a Google OAuth client with application type **Desktop app**, download its real JSON to a private absolute path outside every repository, and use [`oauth-client-example.json`](oauth-client-example.json) only as a reference for the expected file shape. Run `npm run login -- --client-id-file=/absolute/path/to/oauth-client.json` and keep it active while browser authorization completes. The real client file is used only by gcloud during acquisition and must not be assigned to `GOOGLE_APPLICATION_CREDENTIALS`. Bare `npm run login` uses gcloud's built-in client; Google may reject its custom Analytics scopes.
3. Run `npm run build`, then configure the MCP host with the absolute Node and `dist/server.js` paths.
4. Leave `GOOGLE_APPLICATION_CREDENTIALS` unset to use the well-known local ADC, or set it to an absolute path for another ADC source.
5. Leave `INCLUDE_PUBLISH_SCOPE` unset unless publishing is explicitly approved.

The tracked OAuth client example contains placeholders only. Do not replace those placeholders in Git, copy a downloaded client JSON into this repository, or configure a client-ID file as ADC. `GOOGLE_APPLICATION_CREDENTIALS` accepts an ADC credential file, not an OAuth client-ID download.

The acquisition-only custom-client command is the supported user-ADC path. gcloud's built-in OAuth client is blocked by Google for the Analytics scopes, so it is not a supported path. `npm run setup` guides the whole flow (client check, sign-in, access verification, MCP host entry). Service-account impersonation or another externally provisioned standard ADC source are alternatives when user ADC is not appropriate. OAuth scopes and ADC do not add GA4/GTM product access.

## 5. Local run

```bash
npm run dev   # build + run
# or, against a prebuilt dist/:
npm run mcp   # node dist/server.js
```

The server speaks MCP over **stdio**. `stdout` is reserved for the transport; all logging goes to `stderr` as JSON lines. On boot it emits one `tool_registered` line per tool (13 total) on stderr and nothing on stdout.

## 6. MCP client configuration example

For a JSON-based MCP host:

```json
{
  "mcpServers": {
    "ga4-gtm-config": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/ga4-gtm-config-mcp/dist/server.js"]
    }
  }
}
```

If another standard ADC source is required, configure it separately in the MCP host environment:

```json
{
  "env": {
    "GOOGLE_APPLICATION_CREDENTIALS": "/absolute/path/to/private/application-default-credentials.json"
  }
}
```

Add `"INCLUDE_PUBLISH_SCOPE": "1"` only after publishing is explicitly approved. This setting only gates publish-mode operations and does not bypass the remaining publish guards.

For Codex local setup, add a private configuration after `npm run build`. The environment table is optional; omit it to use the well-known local ADC:

```toml
[mcp_servers.ga4-gtm-config]
command = "/absolute/path/to/node"
args = ["/absolute/path/to/ga4-gtm-config-mcp/dist/server.js"]

# Optional non-default ADC source:
[mcp_servers.ga4-gtm-config.env]
# GOOGLE_APPLICATION_CREDENTIALS = "/absolute/path/to/private/application-default-credentials.json"
# INCLUDE_PUBLISH_SCOPE = "1"
```

After that, open the MCP host in the application repo that needs GA4/GTM configuration and use its reviewed `*.mcp-execution.yaml` as `spec_path`.

## 6.1 ID formats

GTM tool arguments accept either bare IDs (`123`, `456`, `7`, `9`) or full resource names (`accounts/123`, `accounts/123/containers/456`, `accounts/123/containers/456/workspaces/7`, `accounts/123/containers/456/versions/9`). The server normalizes these before calling the Google APIs so planner-generated specs can use resource names while operators can still pass bare IDs.

GA4 property IDs accept either bare IDs or `properties/<property-id>`. `web_stream_id` accepts either a bare stream ID or `properties/<property-id>/dataStreams/<stream-id>` when listing Measurement Protocol secret metadata.

## 7. Tools

Every tool description begins with an explicit safety label. Only the two `_gated` tools take an `approval_token`.

| Tool | Label | Summary |
|------|-------|---------|
| `check_auth_status` | `[read-only]` | Step-by-step authorization diagnostic: ADC selector, access token, granted scopes, publish gate, and optional GA4/GTM read probes (pass `ga4_property_id`, `account_id`, `container_id`). Each failure returns a `next_step`. No writes. |
| `read_mcp_execution_spec` | `[read-only]` | Loads and returns the parsed `mcp-execution.yaml`. No Google API call. |
| `validate_mcp_execution_spec` | `[read-only]` | Runs schema + semantic validation; returns `ok`/`warnings`/`errors`. No Google API call. |
| `summarize_mcp_execution_spec` | `[read-only]` | Human-readable summary including all four gate booleans and any custom event trigger exceptions. |
| `read_ga4_state` | `[read-only]` | GA4 property/streams/dimensions/metrics/key events as returned by the API, + MP secret **metadata only** (never values). |
| `read_gtm_state` | `[read-only]` | GTM workspaces and workspace capacity, plus the built-in variables/variables/triggers/tags of `workspace_id` when given, as returned by the API. |
| `diff_ga4_gtm_state` | `[read-only]` | Reads current state, normalizes the spec, returns a deterministic diff. No writes. |
| `create_gtm_workspace` | `[write — non-live workspace only]` | Creates a new GTM workspace. Blocks at capacity or against the live/default workspace. |
| `apply_gtm_workspace_changes` | `[dry-run-capable write]` | Upserts approved variables/triggers/tags, and the Core Web Vitals setup, into a non-live workspace. Defaults to `dry_run: true`. Never deletes; never modifies consent unless approved. |
| `apply_ga4_admin_changes` | `[dry-run-capable write]` | Upserts approved GA4 dimensions/metrics/key events. Defaults to `dry_run: true`. Never archives; never stores MP secret values. |
| `get_gtm_preview_info` | `[read-only]` | Workspace metadata + a fixed manual Tag Assistant / DebugView checklist. Does not create a version. |
| `create_gtm_container_version_gated` | `[gated dangerous]` | Creates a container version (this removes the workspace). Requires `create_container_version_allowed: true` **and** an `approval_token`. |
| `publish_gtm_version_gated` | `[gated dangerous]` | Publishes a container version. Refuses by default. Requires every publish-guard condition **and** an `approval_token`. |

### Workflows

**7.1 Dry-run validation + diff** — `validate_mcp_execution_spec` → `summarize_mcp_execution_spec` → `read_ga4_state` / `read_gtm_state` → `diff_ga4_gtm_state`. Entirely read-only; produces the change set a human reviews.

**7.2 Workspace apply** — `create_gtm_workspace` (new, non-live) → `apply_gtm_workspace_changes` / `apply_ga4_admin_changes` with `dry_run: true` (zero writes, confirm the plan) → re-run with `dry_run: false` to write into the workspace.

**7.3 Manual preview / DebugView validation** — `get_gtm_preview_info` returns the workspace metadata plus a manual checklist. Validation in Tag Assistant / GA4 DebugView is a human step; the server never claims it validated for you.

**7.4 Container version creation (gated)** — `create_gtm_container_version_gated` requires `spec_path`, `account_id`, `container_id`, `workspace_id`, `approval_token`, `diff_report_path`, and `version_name`. The gate returns **all** failing reasons. Note: creating a version removes the workspace, and publishing remains separately blocked.

**7.5 Publish (gated)** — `publish_gtm_version_gated` requires `spec_path`, `account_id`, `container_id`, `version_id`, `approval_token`, `validation_report_path` (a file whose only content is `passed`), `environment` (must match the spec's `target.environment`), and `operator_requested_publish: true`. It also requires `publish_allowed: true` in the spec **and** `INCLUDE_PUBLISH_SCOPE=1` in the server environment. Refuses unless every condition passes.

### 7.6 Core Web Vitals

Any spec with `gtm_web.enabled: true` also sets up Core Web Vitals, including specs written before this option existed. To opt out:

```yaml
gtm_web:
  core_web_vitals:
    enabled: false
```

GTM has no built-in Core Web Vitals tag, so the server imports the [Core Web Vitals gallery template](https://github.com/gtm-templates-simo-ahava/core-web-vitals) at a pinned commit. The entities appear in the diff and are written by `apply_gtm_workspace_changes` like any others:

| Entity | Name |
|--------|------|
| Gallery template | `gtm-templates-simo-ahava/core-web-vitals` |
| Collector tag, on the built-in All Pages trigger | `Core Web Vitals - Collector` |
| Custom event trigger | `CE - coreWebVitals` |
| Data layer variables | `DLV - webVitalsMeasurement.` + `delta`, `id`, `name`, `rating`, `value` |
| GA4 event tag | `GA4 - Core Web Vitals` |

GA4 receives events named `LCP`, `INP` and `CLS` with the parameters `value`, `metric_id`, `metric_value`, `metric_delta` and `metric_rating`. To report on the `metric_*` parameters, add them to `ga4_admin` yourself; the server does not create custom dimensions or metrics for them. `metric_id` is unique per page load, so avoid registering it as a dimension on a busy site.

Check before applying:

- **Third-party script:** the template loads `web-vitals@5.0.1` from `https://unpkg.com` on every page. A Content Security Policy must allow that host. Importing accepts the template's declared permissions: that script URL, the `webVitals` and `dataLayer` globals, and debug logging.
- **Consent:** the collector tag has no extra consent requirement, so the script loads before consent is given. Set one in GTM, or opt out, if the site needs it.
- **Measurement ID:** `target.measurement_id` is used, or else the one ID shared by all of the spec's GA4 tags. Validation fails with `MISSING_TARGET_ID` if neither exists.
- **Existing setups:** if another live tag already uses this template, the whole setup is skipped with a warning, to avoid double counting. Core Web Vitals collected any other way (custom HTML, a different template, `gtag.js`) is not detected, so opt out there.
- **Template version:** an installed template is never upgraded. A version other than the pinned one is reported in `warnings`.

## 8. Safety rules

Each guard is a unit-tested function, pure except that the version gate checks that its diff report exists and the publish gate reads its validation report; the apply/gated tools layer them defensively.

- **Tool metadata guard** — every registered tool's description must start with an approved label and contain no instructional/bypass language; `[gated*]` tools must require `approval_token`. Enforced at boot **and** in tests.
- **PII guard** — rejects forbidden parameter keys, full URLs with query strings, and high-cardinality custom dimensions (e.g. `user_id`).
- **Secret guard** — secret-shaped fields are rejected; the spec's `secret_value` is constrained to the literal `"NEVER_STORE_SECRET_IN_SPEC"`; the redactor strips secret-shaped keys (incl. `private_key`, `credentials`) from all audit output.
- **UA-field guard** — Universal Analytics params (`event_category`, `event_action`, …) are rejected with a semantic error.
- **Per-event-tag guard** — flags the "one GA4 tag per event" anti-pattern; requires the reusable `{{DLV - event_name}}` path.
- **Consent guard** — blocks any consent tag/initialization/settings change unless `validation.consent_change_guard.modify_consent_settings: true`. Re-checked at the apply boundary.
- **Workspace guard** — unconditionally rejects the live/default workspace (`workspaceId: "0"` or name `"Default Workspace"`); enforces the GTM 3-workspace-per-container cap. It does not detect name collisions.
- **Destructive-change guard** — deletes are blocked unless `destructive_changes_allowed: true`; archives are `API_UNSUPPORTED` regardless.
- **Version guard / publish guard** — multi-condition, default-deny gates that surface **every** failing reason at once (spec flag, approval token, diff/validation report, environment match, publish-scope presence).
- **Custom Event trigger rule** — a `custom_event` trigger must match on its event name alone. `validate_mcp_execution_spec` rejects any `custom_event` trigger with `filters`, and `diff_ga4_gtm_state` fails if the desired or live workspace has one with more than the event-name condition, reporting live condition counts as `live_custom_event_trigger_conditions`. Extra conditions stopped GA4 `collect` requests from firing in production; the cause was never isolated.
- **Custom Event trigger exceptions** — `validation.custom_event_condition_exceptions` exempts individual triggers from that rule, in the spec or only live in the container. Each entry needs exactly a `trigger` (the exact, case-sensitive trigger name; no wildcards) and a non-empty `reason`; duplicates are rejected. Use it when the extra conditions must stay, for example a consent gate, and check in GTM preview that the trigger's GA4 hits are sent. `validate_mcp_execution_spec` returns a warning for each exempted trigger in the spec, `summarize_mcp_execution_spec` lists every exception, and `diff_ga4_gtm_state` returns them under `custom_event_condition_exceptions` as `used`, `unneeded` (the named trigger does not break the rule) or `unmatched` (no such trigger). Used exceptions are recorded in the `diff_generated` audit entry. No other guard is relaxed.

  ```yaml
  validation:
    custom_event_condition_exceptions:
      - trigger: "CE - metrics"
        reason: "Consent gate and metric-name filter must stay on the trigger"
  ```
- **Write payload guardrails** — non-dry-run apply converts normalized desired state into GA Admin / GTM API request bodies at the write boundary, including GTM trigger-ID resolution for tags. A tag with an unresolved trigger name is blocked individually; other entities, including other tags, may already have been written. A dry run does not resolve triggers and reports such a tag as `skipped`.
- **Dangerous-tool revalidation** — container-version creation and publish re-run semantic validation against the current spec before any Google API call.
- **Dry-run default** — `apply_gtm_workspace_changes` and `apply_ga4_admin_changes` default to `dry_run: true`, making zero API write calls until explicitly disabled. The other write tools have no dry run: `create_gtm_workspace` writes immediately, and the `_gated` tools rely on their gates.
- **Audit log** — one JSON line per safety event to `<package root>/.audit/audit-YYYY-MM-DD.log` (gitignored) regardless of the working directory, every payload passed through the redactor. Before any Google API call, write tools check that they can open the daily log and can write, flush and remove a temporary probe file beside it; existing records are not modified. `diff_ga4_gtm_state` has no such check: if its event cannot be recorded, it still returns the diff, with an `audit_warning`.

## 9. Known limitations

- **ADC source selection** — leave `GOOGLE_APPLICATION_CREDENTIALS` unset for the well-known gcloud ADC. When setting it, use an absolute path to a valid standard ADC file; the server does not accept a custom OAuth client file as a runtime credential input.
- **Publish-mode guard** — `INCLUDE_PUBLISH_SCOPE` is an operation gate, not a credential-acquisition or narrower-consent mode.
- **GA Admin archive operations are unsupported** — archiving custom dimensions/metrics/key events returns `API_UNSUPPORTED`; no `archive*` functions are exported. Upserts that would change immutable fields (`parameterName`, `scope`) also throw `API_UNSUPPORTED` rather than failing mid-call.
- **Measurement Protocol secrets** — listing returns names/display names only; secret values are stripped at the wrapper boundary and never echoed.
- **GTM 3-workspace-per-container cap** — `create_gtm_workspace` blocks with `WORKSPACE_CAPACITY_BLOCKED` when full; an existing workspace must be merged or deleted first.
- **Tag diffs are approximate** — only a tag's first firing trigger is compared, so additional live firing triggers are not reported as drift, while any live tag parameter the spec cannot express (for example `sendEcommerceData`) is reported as an `update`. Applying an update sends only the spec's parameters and single trigger.

## 10. Troubleshooting

- **`SPEC_INVALID` on a spec you believe is valid** — run `validate_mcp_execution_spec` and read the `errors` array; it names the exact path and reason (UA field, secret-shaped key, high-card dimension, per-event-tag explosion, consent change, or missing target ID outside dry-run).
- **ADC is unavailable or invalid** — run the documented `npm run login` form appropriate to the credential source, or configure a valid standard ADC source with `GOOGLE_APPLICATION_CREDENTIALS`, then restart the MCP host.
- **GA4/GTM returns `PERMISSION_DENIED` or a target is not visible** — inspect only a sanitized reason. A `403` may mean a missing GA4/GTM role, insufficient OAuth scope, a disabled API, consumer/quota policy, or organization policy. A `404` may mean the target ID is wrong or invisible to the ADC identity. OAuth scopes and ADC do not add GA4/GTM product access.
- **`PERMISSION_DENIED` mentioning `INCLUDE_PUBLISH_SCOPE`** — you requested a publish-scoped operation without `INCLUDE_PUBLISH_SCOPE=1`. This is intentional; set it only if you mean to allow publishing.
- **`PERMISSION_DENIED` with `reason: "audit_log_unavailable"`** — the local audit log is not writable and no Google write was made. `cause` holds the system error code. Make `<package root>/.audit` writable by the user running the server, or free disk space or quota if `cause` is `ENOSPC` or `EDQUOT`, then retry.
- **`audit_warning` in a tool response** — it concerns recording only: the audit event was not written, and the rest of the response is unaffected. It does not mean that Google accepted a change, because dry runs, reused workspaces, fully blocked applies and diffs also return successfully. To learn what happened, read the response itself: for the apply tools, `dry_run`, `applied`, `blocked` and the per-entity `details`; for `create_gtm_workspace`, `action` (`created` or `reused`); for the gated tools, `version` or `published`. On a blocked call the warning is in `error.details.audit_warning`. Do not retry operations that were applied just because auditing failed. Keep any returned IDs and fix `<package root>/.audit` (access or free space).
- **`VERSION_CREATION_BLOCKED` / `PUBLISH_BLOCKED`** — the response lists every unmet condition. Resolve all of them (spec flag, approval token, report paths, environment) — there is no single override.
- **`WORKSPACE_UNSAFE`** — you targeted `workspaceId: "0"` or the default workspace. Create or target a dedicated non-live workspace.
- **`get_gtm_preview_info` returns only a checklist with a `note`** — the GTM API was unreachable (e.g. auth not configured). The manual checklist is still valid; configure credentials to get live workspace metadata.
- **No output on stdout when running the server** — expected. stdio is the MCP transport; logs are on stderr.
