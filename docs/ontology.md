# Project Ontology

Coverage: the server, tools, authentication, execution spec, planner, GA4 and GTM wrappers, safety guards and utilities under `src/` were mapped and checked against source and tests on 2026-12-26. Known gaps: behaviour of the live Google APIs was not exercised, ownership is undocumented, and the historical records under `docs/agents/` and `postmortem/` are not mapped.

This is a navigation aid that describes current behaviour. [AGENTS.md](../AGENTS.md), contracts and source take precedence. Update the affected entries in the same change that adds, renames, moves or removes a concept, and refresh their dates. [tests/ontology.test.ts](../tests/ontology.test.ts) checks that links, named symbols and headings, and relationship targets resolve; whether a meaning or relationship is true still needs source review.

## MCP server

- Meaning: The stdio process that builds one MCP server instance, runs the eight tool registration functions and checks all tool metadata before connecting; it starts without resolving Google credentials.
- Aliases: "local stdio server" in [docs/setup/README.md](setup/README.md) `Setup overview`; "execution layer" in [AGENTS.md](../AGENTS.md) `Purpose`.
- Entry points: [src/server.ts](../src/server.ts) `buildServer`, `main`; [package.json](../package.json) `mcp`, `dev`.
- Contracts and tests: [tests/server.boot.test.ts](../tests/server.boot.test.ts) construction does not call auth and yields the exact tool catalog; [README.md](../README.md) `5. Local run`; [docs/setup/mcp-client-configuration.md](setup/mcp-client-configuration.md) `JSON MCP-host example`.
- Relationships: depends on MCP tools; depends on Tool metadata guard.
- ownership: unknown.
- Verified on 2026-12-26.

## MCP tools

- Meaning: The 13 named operations exposed over MCP, registered by eight functions; only the two gated tools take an approval token, and only the two apply tools have a dry-run argument, so workspace creation writes immediately.
- Aliases: "tool catalog" in [tests/server.boot.test.ts](../tests/server.boot.test.ts) `EXPECTED_TOOL_NAMES`.
- Entry points: [src/tools/authTools.ts](../src/tools/authTools.ts) `registerAuthTools`, `check_auth_status`; [src/tools/readTools.ts](../src/tools/readTools.ts) `registerReadTools`, `read_mcp_execution_spec`, `read_ga4_state`, `read_gtm_state`; [src/tools/validateTools.ts](../src/tools/validateTools.ts) `registerValidateTools`, `validate_mcp_execution_spec`, `summarize_mcp_execution_spec`; [src/tools/diffTools.ts](../src/tools/diffTools.ts) `registerDiffTools`, `diff_ga4_gtm_state`; [src/tools/applyTools.ts](../src/tools/applyTools.ts) `registerApplyTools`, `create_gtm_workspace`, `apply_gtm_workspace_changes`, `apply_ga4_admin_changes`; [src/tools/previewTools.ts](../src/tools/previewTools.ts) `registerPreviewTools`, `get_gtm_preview_info`; [src/tools/versionTools.ts](../src/tools/versionTools.ts) `registerVersionTools`, `create_gtm_container_version_gated`; [src/tools/publishTools.ts](../src/tools/publishTools.ts) `registerPublishTools`, `publish_gtm_version_gated`.
- Contracts and tests: [tests/server.boot.test.ts](../tests/server.boot.test.ts) exact list of 13 names; [tests/gatedTools.validation.test.ts](../tests/gatedTools.validation.test.ts) gated tools block an invalid spec before calling GTM; [tests/applyTools.workspaceSafety.test.ts](../tests/applyTools.workspaceSafety.test.ts) workspace safety of the GTM apply tool; [tests/tools.auditUnavailable.test.ts](../tests/tools.auditUnavailable.test.ts) tool behaviour when the audit log is unavailable; [README.md](../README.md) `7. Tools`.
- Relationships: consumes Execution spec; depends on Spec validation; depends on ADC authentication; depends on GA4 Admin access; depends on GTM access; consumes Desired state; consumes Current state; depends on State diff; depends on Apply plan; depends on Custom event trigger rule; depends on Workspace guard; depends on Change guards; depends on Version and publish gates; depends on Audit log; depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## ADC authentication

- Meaning: Resolves Google Application Default Credentials for a requested mode and proves one access token can be obtained, while a separate diagnostic reports selector, token, scope, publish-gate and optional resource-access status without using that factory for its token check.
- Aliases: "ADC" in [docs/setup/google-cloud-credentials.md](setup/google-cloud-credentials.md) `ADC source precedence`; "Application Default Credentials" in [src/auth/authStatus.ts](../src/auth/authStatus.ts) `checkAuthStatus`.
- Entry points: [src/auth/googleAuth.ts](../src/auth/googleAuth.ts) `buildAuth`, `AuthMode`; [src/auth/authStatus.ts](../src/auth/authStatus.ts) `checkAuthStatus`, `defaultAuthStatusDeps`; [package.json](../package.json) `login`.
- Contracts and tests: [tests/auth.test.ts](../tests/auth.test.ts) per-mode scopes, selector rejection, publish gate and secret-free errors; [tests/authStatus.test.ts](../tests/authStatus.test.ts) diagnostic checks and readiness with injected dependencies, no direct test found for the default dependencies; [tests/login.adc.test.ts](../tests/login.adc.test.ts) login command shape; [docs/setup/mcp-client-configuration.md](setup/mcp-client-configuration.md) `Runtime behavior and failures`.
- Relationships: depends on OAuth scope tiers; depends on GA4 Admin access; depends on GTM access; depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## OAuth scope tiers

- Meaning: Fixed scope lists for the read, write, version and publish modes plus their deduplicated login union; the version tier extends read, not write, so it lacks the container and Analytics edit scopes.
- Aliases: "mode-specific scope arrays" in [docs/setup/mcp-client-configuration.md](setup/mcp-client-configuration.md) `Runtime behavior and failures`; "runtime scope union" in [docs/setup/google-cloud-credentials.md](setup/google-cloud-credentials.md) `Scope acquisition`.
- Entry points: [src/auth/scopes.ts](../src/auth/scopes.ts) `READ_SCOPES`, `WRITE_WORKSPACE_SCOPES`, `VERSION_SCOPES`, `PUBLISH_SCOPES`, `ALL_LOGIN_SCOPES`.
- Contracts and tests: [tests/auth.test.ts](../tests/auth.test.ts) tier contents and the exact login union; [tests/login.adc.test.ts](../tests/login.adc.test.ts) the separately hard-coded scope list in the login script, which adds cloud-platform; [docs/setup/google-cloud-credentials.md](setup/google-cloud-credentials.md) `Scope acquisition`.
- Relationships: none.
- ownership: unknown.
- Verified on 2026-12-26.

## Auth setup wizard

- Meaning: A five-step interactive terminal command, not an MCP tool, that checks gcloud, validates a Desktop OAuth client file, runs browser sign-in, verifies access and prints an MCP host entry.
- Aliases: "guided setup" in [docs/setup/README.md](setup/README.md) `Setup order`.
- Entry points: [src/auth/setup.ts](../src/auth/setup.ts) `main`; [src/auth/setupWizard.ts](../src/auth/setupWizard.ts) `validateClientFile`, `buildLoginArgs`, `formatAuthStatus`, `mcpHostConfigSnippet`; [package.json](../package.json) `setup`.
- Contracts and tests: [tests/setupWizard.test.ts](../tests/setupWizard.test.ts) client-file checks, login arguments, status output and host entry, no direct test found for the interactive flow; [docs/setup/user-oauth-login.md](setup/user-oauth-login.md) `Run the supported login flow`, `OAuth audience`.
- Relationships: depends on ADC authentication; depends on OAuth scope tiers.
- ownership: unknown.
- Verified on 2026-12-26.

## Execution spec

- Meaning: The reviewed YAML file describing target IDs, execution flags and desired GA4 and GTM entities, parsed by a schema whose defined objects reject unknown keys and whose permission flags default to false; its mode and target IDs do not steer the apply tools, which use their own arguments.
- Aliases: "desired-state spec" in [README.md](../README.md) `ga4-gtm-config-mcp`; "Execution spec" in [docs/setup/README.md](setup/README.md) `Setup overview`.
- Entry points: [src/spec/mcpExecutionSpec.schema.ts](../src/spec/mcpExecutionSpec.schema.ts) `McpExecutionSpec`; [src/spec/readSpec.ts](../src/spec/readSpec.ts) `readSpec`; [src/spec/summarize.ts](../src/spec/summarize.ts) `summarizeSpec`; [examples/mcp-execution.example.yaml](../examples/mcp-execution.example.yaml) `ga4_gtm_mcp_execution_spec`.
- Contracts and tests: [tests/spec.schema.test.ts](../tests/spec.schema.test.ts) unknown top-level keys and false defaults; [tests/spec.read.test.ts](../tests/spec.read.test.ts) missing and malformed files; [tests/spec.summarize.test.ts](../tests/spec.summarize.test.ts) deterministic summary; [tests/fixtures/specs/valid-web-dry-run.yaml](../tests/fixtures/specs/valid-web-dry-run.yaml) known-good spec; [tests/spec.validation.test.ts](../tests/spec.validation.test.ts) the shipped example passes semantic validation; [docs/setup/application-project-integration.md](setup/application-project-integration.md) `Execution handoff`.
- Relationships: depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## Spec validation

- Meaning: Semantic checks on an already parsed spec for PII, secrets, UA-style parameters, GA4 names, per-event tags, custom-event filters, consent tags and target IDs, returning all findings instead of throwing on them.
- Aliases: "semantic validation" in [src/tools/validateTools.ts](../src/tools/validateTools.ts) `validate_mcp_execution_spec`; "PII guard", "Secret guard", "UA-field guard" in [README.md](../README.md) `8. Safety rules`.
- Entry points: [src/spec/validateSpec.ts](../src/spec/validateSpec.ts) `validateSpec`, `ValidationResult`; [src/safety/piiGuards.ts](../src/safety/piiGuards.ts) `findPiiViolations`.
- Contracts and tests: [tests/spec.validation.test.ts](../tests/spec.validation.test.ts) error codes and paths per rule, no direct test found for missing target IDs; [tests/piiGuards.test.ts](../tests/piiGuards.test.ts) forbidden parameter keys, query-string URLs and allowed built-in variables; [README.md](../README.md) `8. Safety rules`.
- Relationships: consumes Execution spec; depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## Desired state

- Meaning: The approved spec's GA4 and GTM entities projected into the name-sorted normalized model whose types the current state and diff also use.
- Aliases: "Desired-state normalizer" in [src/planner/desiredState.ts](../src/planner/desiredState.ts) `toDesiredState`.
- Entry points: [src/planner/desiredState.ts](../src/planner/desiredState.ts) `toDesiredState`, `NormalizedState`, `NormalizedGa4`, `NormalizedGtm`; [src/tools/diffTools.ts](../src/tools/diffTools.ts) `diff_ga4_gtm_state`; [src/tools/applyTools.ts](../src/tools/applyTools.ts) `gtmOnlyDesired`, `ga4OnlyDesired`.
- Contracts and tests: [tests/planner.desiredState.test.ts](../tests/planner.desiredState.test.ts) sorted, repeatable output from the valid fixture; [README.md](../README.md) `1. What this does / does not do`.
- Relationships: consumes Execution spec; depends on Core Web Vitals setup.
- ownership: unknown.
- Verified on 2026-12-26.

## Current state

- Meaning: Raw GA4 and GTM list responses normalized into the desired-state model, with tag trigger IDs resolved to names and the event name taken from the first plain event-name equality in a customEvent trigger while every other condition stays a filter; only a tag's first firing trigger is kept, and of the custom templates only gallery imports are.
- Aliases: "live" in [src/tools/diffTools.ts](../src/tools/diffTools.ts) `live_custom_event_trigger_conditions`.
- Entry points: [src/planner/currentState.ts](../src/planner/currentState.ts) `toCurrentState`; [src/tools/diffTools.ts](../src/tools/diffTools.ts) `diff_ga4_gtm_state`; [src/tools/applyTools.ts](../src/tools/applyTools.ts) `apply_gtm_workspace_changes`, `apply_ga4_admin_changes`.
- Contracts and tests: [tests/planner.currentState.test.ts](../tests/planner.currentState.test.ts) event name, trigger name and tag parameter resolution; [tests/triggerRules.test.ts](../tests/triggerRules.test.ts) which conditions become the event name; [tests/triggerOperators.test.ts](../tests/triggerOperators.test.ts) operator reads, including legacy uppercase types and negated or case-insensitive conditions.
- Relationships: depends on Desired state; depends on API payloads; consumes GA4 Admin access; consumes GTM access.
- ownership: unknown.
- Verified on 2026-12-26.

## State diff

- Meaning: A pure comparison by entity name that sorts desired entities into creates, updates and unchanged; current-only entities are ignored, an installed gallery template at another version yields a warning rather than an update, and skipped and blocked are always returned empty.
- Aliases: "change set" in [README.md](../README.md) `Workflows`.
- Entry points: [src/planner/diff.ts](../src/planner/diff.ts) `diffStates`, `Diff`, `DiffEntity`; [src/tools/diffTools.ts](../src/tools/diffTools.ts) `registerDiffTools`, `diff_ga4_gtm_state`.
- Contracts and tests: [tests/diff.test.ts](../tests/diff.test.ts) classification and stable ordering; [tests/triggerOperators.test.ts](../tests/triggerOperators.test.ts) triggers written by this server diff as unchanged; no direct test found for a tag round trip; [tests/diffTools.test.ts](../tests/diffTools.test.ts) covers the diff tool handler's custom event exceptions, and [tests/tools.auditUnavailable.test.ts](../tests/tools.auditUnavailable.test.ts) covers it when auditing fails.
- Relationships: consumes Desired state; consumes Current state.
- ownership: unknown.
- Verified on 2026-12-26.

## Apply plan

- Meaning: Runs diff creates and updates through injected writers, with templates and triggers before tags; dry run calls no writer, and a failed entity is reported as blocked while the rest continue, so a partial apply is possible.
- Aliases: "apply orchestrator" in [src/planner/diff.ts](../src/planner/diff.ts) `Diff`.
- Entry points: [src/planner/applyPlan.ts](../src/planner/applyPlan.ts) `applyPlan`, `Writers`, `ApplyPlanInput`, `ApplyPlanResult`; [src/tools/applyTools.ts](../src/tools/applyTools.ts) `apply_gtm_workspace_changes`, `apply_ga4_admin_changes`.
- Contracts and tests: [tests/planner.applyPlan.test.ts](../tests/planner.applyPlan.test.ts) dry run, write order, trigger ID resolution and blocked outcomes; [tests/mcpExecutionContract.test.ts](../tests/mcpExecutionContract.test.ts) spec-to-writer payload flow; [README.md](../README.md) `8. Safety rules`.
- Relationships: consumes State diff; depends on API payloads; depends on GTM access; depends on GA4 Admin access.
- ownership: unknown.
- Verified on 2026-12-26.

## API payloads

- Meaning: Maps normalized entities to GA4 Admin and Tag Manager request bodies, including trigger operator names; an unmapped operator, a tag's unresolved trigger or a missing Core Web Vitals template throws.
- Aliases: "Write payload guardrails" in [README.md](../README.md) `8. Safety rules`.
- Entry points: [src/planner/apiPayloads.ts](../src/planner/apiPayloads.ts) `desiredCustomDimensionToGa4Payload`, `desiredCustomMetricToGa4Payload`, `desiredKeyEventToGa4Payload`, `desiredBuiltInVariableToGtmType`, `desiredVariableToGtmPayload`, `desiredTriggerToGtmPayload`, `desiredTagToGtmPayload`; [src/planner/triggerOperators.ts](../src/planner/triggerOperators.ts) `operatorToApiType`, `apiTypeToOperator`.
- Contracts and tests: [tests/gtmPayloads.test.ts](../tests/gtmPayloads.test.ts) payload shapes; [tests/triggerOperators.test.ts](../tests/triggerOperators.test.ts) operator mapping in both directions; [tests/mcpExecutionContract.test.ts](../tests/mcpExecutionContract.test.ts) payloads that reach the writers.
- Relationships: consumes Desired state; depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## Core Web Vitals setup

- Meaning: The fixed set of GTM entities added to every web container unless the spec opts out: a pinned gallery template, its collector tag on the built-in All Pages trigger, and the variables, trigger and tag that send LCP, INP and CLS to GA4; it is skipped with a warning when another live tag already uses the template.
- Aliases: "Core Web Vitals" in [README.md](../README.md) `7.6 Core Web Vitals`; "core_web_vitals" in [src/spec/mcpExecutionSpec.schema.ts](../src/spec/mcpExecutionSpec.schema.ts) `core_web_vitals`.
- Entry points: [src/planner/coreWebVitals.ts](../src/planner/coreWebVitals.ts) `coreWebVitalsEntities`, `deferToExistingCollector`, `templateTagType`, `CORE_WEB_VITALS_TEMPLATE`; [src/gtm/templates.ts](../src/gtm/templates.ts) `importGalleryTemplate`.
- Contracts and tests: [tests/coreWebVitals.test.ts](../tests/coreWebVitals.test.ts) default, opt-out, write order, repeat runs, version warnings, existing collectors and validation; the live gallery import is not tested.
- Relationships: consumes Execution spec; depends on GTM access.
- ownership: unknown.
- Verified on 2026-12-26.

## Custom event trigger rule

- Meaning: A custom event trigger should match only on its event name; spec validation rejects any filters, and the diff tool fails when a desired or live trigger has more than one condition (a single condition of any kind passes), unless the spec exempts that exact trigger name with a reason, while the apply tools do not check live triggers.
- Aliases: "custom event trigger condition rule" in [tests/triggerRules.test.ts](../tests/triggerRules.test.ts) `findCustomEventConditionViolations`.
- Entry points: [src/planner/triggerRules.ts](../src/planner/triggerRules.ts) `findCustomEventConditionViolations`, `customEventConditionCounts`, `customEventExceptionUsage`; [src/spec/mcpExecutionSpec.schema.ts](../src/spec/mcpExecutionSpec.schema.ts) `custom_event_condition_exceptions`, `CustomEventConditionException`; [src/tools/diffTools.ts](../src/tools/diffTools.ts) `diff_ga4_gtm_state`; [src/spec/validateSpec.ts](../src/spec/validateSpec.ts) `validateSpec`.
- Contracts and tests: [tests/triggerRules.test.ts](../tests/triggerRules.test.ts) live condition counts and violations; [tests/spec.validation.test.ts](../tests/spec.validation.test.ts) filters rejected in the spec, and exceptions; [tests/spec.schema.test.ts](../tests/spec.schema.test.ts) exception entry shape; [tests/diffTools.test.ts](../tests/diffTools.test.ts) exceptions in the diff output and audit entry; [README.md](../README.md) `8. Safety rules`.
- Relationships: consumes Execution spec; consumes Desired state; consumes Current state.
- ownership: unknown.
- Verified on 2026-12-26.

## GA4 Admin access

- Meaning: Authenticated v1beta client plus read wrappers, create and update for custom dimensions and metrics, and create only for key events; immutable field changes throw, no archive wrapper exists, and secret values are stripped from Measurement Protocol listings.
- Aliases: "GA Admin" in [README.md](../README.md) `9. Known limitations`.
- Entry points: [src/ga4/adminClient.ts](../src/ga4/adminClient.ts) `buildGa4Admin`; [src/ga4/properties.ts](../src/ga4/properties.ts) `readProperty`; [src/ga4/streams.ts](../src/ga4/streams.ts) `listDataStreams`; [src/ga4/customDimensions.ts](../src/ga4/customDimensions.ts) `listCustomDimensions`, `upsertCustomDimension`; [src/ga4/customMetrics.ts](../src/ga4/customMetrics.ts) `listCustomMetrics`, `upsertCustomMetric`; [src/ga4/keyEvents.ts](../src/ga4/keyEvents.ts) `listKeyEvents`, `upsertKeyEvent`; [src/ga4/measurementProtocolSecrets.ts](../src/ga4/measurementProtocolSecrets.ts) `listMetadata`; [src/ga4/resourceNames.ts](../src/ga4/resourceNames.ts) `propertyName`, `dataStreamName`.
- Contracts and tests: [tests/ga4.upserts.test.ts](../tests/ga4.upserts.test.ts) upserts, and both property ID forms for the property and stream readers; [tests/ga4.measurementProtocolSecrets.test.ts](../tests/ga4.measurementProtocolSecrets.test.ts) secret stripping and stream names.
- Relationships: depends on ADC authentication; consumes API payloads; depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## GTM access

- Meaning: Authenticated Tag Manager v2 client plus wrappers for workspaces, entity upserts, preview information, version creation and publishing; creating a version removes the workspace.
- Aliases: "Tag Manager client" in [AGENTS.md](../AGENTS.md) `Layout`.
- Entry points: [src/gtm/tagManagerClient.ts](../src/gtm/tagManagerClient.ts) `buildGtm`; [src/gtm/workspaces.ts](../src/gtm/workspaces.ts) `listWorkspaces`, `workspaceCapacity`, `findByName`, `createWorkspace`; [src/gtm/builtInVariables.ts](../src/gtm/builtInVariables.ts) `listBuiltInVariables`, `enableBuiltIn`; [src/gtm/variables.ts](../src/gtm/variables.ts) `listVariables`, `upsertVariable`; [src/gtm/triggers.ts](../src/gtm/triggers.ts) `listTriggers`, `upsertTrigger`; [src/gtm/tags.ts](../src/gtm/tags.ts) `listTags`, `upsertTag`; [src/gtm/templates.ts](../src/gtm/templates.ts) `listTemplates`, `importGalleryTemplate`; [src/gtm/preview.ts](../src/gtm/preview.ts) `getPreviewInfo`, `manualValidationChecklist`; [src/gtm/versions.ts](../src/gtm/versions.ts) `createVersion`; [src/gtm/publish.ts](../src/gtm/publish.ts) `publishVersion`; [src/gtm/idPaths.ts](../src/gtm/idPaths.ts) `workspacePath`, `containerVersionPath`.
- Contracts and tests: [tests/gtm.upserts.test.ts](../tests/gtm.upserts.test.ts) create for all three kinds, with unchanged and update tested only for variables; [tests/gtm.idPaths.test.ts](../tests/gtm.idPaths.test.ts) bare IDs and resource names; [tests/gtm.workspaces.test.ts](../tests/gtm.workspaces.test.ts) capacity and lookup; [tests/gtm.preview.test.ts](../tests/gtm.preview.test.ts) preview never versions or publishes, and accepts both ID forms; [tests/gtm.versions.test.ts](../tests/gtm.versions.test.ts) live workspace refusal; [tests/gtm.publish.test.ts](../tests/gtm.publish.test.ts) environment gate.
- Relationships: depends on ADC authentication; depends on Workspace guard; consumes API payloads; depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## Workspace guard

- Meaning: Rejects the live/default GTM workspace (ID 0, bare or in a full resource name, or the name Default Workspace) and checks the cap of 3 workspaces per container; it does not detect name collisions.
- Aliases: "workspaceGuards" in [tests/workspaceGuards.test.ts](../tests/workspaceGuards.test.ts) `workspaceGuards`.
- Entry points: [src/safety/workspaceGuards.ts](../src/safety/workspaceGuards.ts) `assertWorkspaceSafe`, `checkCapacity`, `GTM_MAX_WORKSPACES`; [src/tools/applyTools.ts](../src/tools/applyTools.ts) `registerApplyTools`; [src/gtm/workspaces.ts](../src/gtm/workspaces.ts) `workspaceCapacity`.
- Contracts and tests: [tests/workspaceGuards.test.ts](../tests/workspaceGuards.test.ts) live ID and name rejection, capacity; [tests/applyTools.workspaceSafety.test.ts](../tests/applyTools.workspaceSafety.test.ts) GTM apply blocks a live workspace before reading state; [README.md](../README.md) `8. Safety rules`. GTM apply passes an empty name, so only the ID is checked there; workspace creation checks the workspace only after Google has created it.
- Relationships: depends on MCPError; depends on GTM access.
- ownership: unknown.
- Verified on 2026-12-26.

## Change guards

- Meaning: Block consent tags without explicit approval in the spec, deletes without the destructive-changes flag, and all archives.
- Aliases: "Consent guard" in [README.md](../README.md) `8. Safety rules`; "Destructive-change guard" in [README.md](../README.md) `8. Safety rules`.
- Entry points: [src/safety/consentGuards.ts](../src/safety/consentGuards.ts) `gateConsentChange`; [src/safety/destructiveChangeGuards.ts](../src/safety/destructiveChangeGuards.ts) `findDestructiveChanges`; [src/tools/applyTools.ts](../src/tools/applyTools.ts) `registerApplyTools`.
- Contracts and tests: [tests/consentGuards.test.ts](../tests/consentGuards.test.ts) consent approval; [tests/destructiveChangeGuards.test.ts](../tests/destructiveChangeGuards.test.ts) delete and archive findings; [README.md](../README.md) `8. Safety rules`. Both are backstops today: spec validation reports unapproved consent first, and the apply tools always pass empty delete and archive lists.
- Relationships: consumes Execution spec; consumes State diff; depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## Version and publish gates

- Meaning: Default-deny checks before container-version creation and publishing that return every failing reason, not just the first.
- Aliases: "Version guard / publish guard" in [README.md](../README.md) `8. Safety rules`.
- Entry points: [src/safety/versionGuards.ts](../src/safety/versionGuards.ts) `gateVersionCreation`, `GateResult`; [src/safety/publishGuards.ts](../src/safety/publishGuards.ts) `gatePublish`; [src/tools/versionTools.ts](../src/tools/versionTools.ts) `registerVersionTools`; [src/tools/publishTools.ts](../src/tools/publishTools.ts) `registerPublishTools`.
- Contracts and tests: [tests/versionGuards.test.ts](../tests/versionGuards.test.ts) spec flag, token, live workspace, multiple reasons; [tests/publishGuards.test.ts](../tests/publishGuards.test.ts) spec flag, token, environment, operator request, report content; [tests/gatedTools.validation.test.ts](../tests/gatedTools.validation.test.ts) invalid specs block both tools before GTM; [README.md](../README.md) `8. Safety rules`. Any non-empty approval token passes, the diff report only has to exist, and the version tool always passes 0 blocked items.
- Relationships: consumes Execution spec; consumes Spec validation; depends on MCPError; depends on GTM access.
- ownership: unknown.
- Verified on 2026-12-26.

## Tool metadata guard

- Meaning: Stops server construction when a tool description lacks an approved safety label, contains an unsafe phrase, or is labelled gated without a declared approval token.
- Aliases: "static guard" in [tests/toolMetadataGuards.test.ts](../tests/toolMetadataGuards.test.ts) `buildServer`.
- Entry points: [src/safety/toolMetadataGuards.ts](../src/safety/toolMetadataGuards.ts) `assertSafeToolMetadata`, `ToolMeta`; [src/server.ts](../src/server.ts) `buildServer`.
- Contracts and tests: [tests/toolMetadataGuards.test.ts](../tests/toolMetadataGuards.test.ts) labels, unsafe phrases, token rule, live tool set; [tests/server.boot.test.ts](../tests/server.boot.test.ts) full tool catalog passes; [AGENTS.md](../AGENTS.md) `Conventions`. The token rule trusts the flag each tool registers, not its input schema, and failures are plain errors rather than MCPError.
- Relationships: consumes MCP tools.
- ownership: unknown.
- Verified on 2026-12-26.

## Audit log

- Meaning: Appends redacted JSON lines to a daily UTC-dated file in the package root's .audit directory, whatever the working directory is.
- Aliases: "local audit log" in [README.md](../README.md) `10. Troubleshooting`.
- Entry points: [src/safety/auditLog.ts](../src/safety/auditLog.ts) `audit`, `assertAuditWritable`, `tryAudit`, `AuditEvent`; [src/safety/auditDir.ts](../src/safety/auditDir.ts) `AUDIT_DIR`.
- Contracts and tests: [tests/auditLog.test.ts](../tests/auditLog.test.ts) location, redaction, append, preflight and warning behaviour; [tests/tools.auditUnavailable.test.ts](../tests/tools.auditUnavailable.test.ts) write tools make no Google call when the log is unwritable or storage is full, audit_warning when the outcome is already decided; [tests/auditCleanup.test.ts](../tests/auditCleanup.test.ts) test cleanup refuses to delete the real log; [src/safety/auditLog.ts](../src/safety/auditLog.ts) `AuditEvent` emitted by tools: `diff_generated`, `workspace_created`, `workspace_reused`, `workspace_blocked`, `gtm_apply_summary`, `ga4_apply_summary`, `version_created`, `version_blocked`, `publish_blocked`, `publish_succeeded`; [README.md](../README.md) `8. Safety rules`. Apply calls rejected by a guard leave no event, and the diff tool has no writability check, so it returns its diff with audit_warning if the event cannot be recorded.
- Relationships: depends on Redaction; depends on MCPError.
- ownership: unknown.
- Verified on 2026-12-26.

## Redaction

- Meaning: Returns a copy of a value with the contents of secret-shaped keys replaced; it matches key names only, so a secret inside ordinary text is not removed.
- Aliases: "redactor" in [README.md](../README.md) `8. Safety rules`.
- Entry points: [src/utils/redact.ts](../src/utils/redact.ts) `redact`; [src/safety/auditLog.ts](../src/safety/auditLog.ts) `audit`.
- Contracts and tests: [tests/utils/redact.test.ts](../tests/utils/redact.test.ts) nested keys, arrays, no mutation; [tests/auditLog.test.ts](../tests/auditLog.test.ts) audit payloads are redacted; [AGENTS.md](../AGENTS.md) `Repo-specific constraints`. Only the audit log uses it; tool responses and stderr logs do not pass through it.
- Relationships: none.
- ownership: unknown.
- Verified on 2026-12-26.

## MCPError

- Meaning: Error type carrying one of 12 machine-readable codes, a message and details, which tool handlers return as JSON with isError set.
- Aliases: unknown.
- Entry points: [src/utils/errors.ts](../src/utils/errors.ts) `MCPError`, `ERROR_CODES`, `ErrorCode`, `toJSON`.
- Contracts and tests: [tests/utils/errors.test.ts](../tests/utils/errors.test.ts) code, JSON shape, the 12 names; [src/utils/errors.ts](../src/utils/errors.ts) `NAME_COLLISION` is declared but never used in src; [AGENTS.md](../AGENTS.md) `Conventions`. Other exceptions are rethrown unconverted, except that the preview tool turns any GTM failure, MCPError included, into a non-error checklist with a note.
- Relationships: none.
- ownership: unknown.
- Verified on 2026-12-26.
