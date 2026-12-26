# AGENTS.md

Template version: 2026-12-14

Drop-in operating instructions for coding agents. Read this file before every task.

**Working code only. Finish the job. Plausibility is not correctness.**

This file follows the [AGENTS.md](https://agents.md) open standard. At the project root and beside every directory-specific `AGENTS.md`, symlink compatibility files to the local instructions:

```bash
ln -s AGENTS.md CLAUDE.md
ln -s AGENTS.md GEMINI.md
```

On Opus 5.5 or later and Sol Astra 6.3 or later, do not install, enable, or use Superpowers, even if already available. On other models, including earlier versions of these families, invoke `using-superpowers` before ordinary task handling when available and use relevant skills.

Do not install tools or create persistent planning artifacts unless the user or project workflow requires them. When `docs/AGENTS.md` is installed, its `docs/agents/` locations override skill-default artifact paths such as `docs/superpowers/`.

---

## 0. Non-negotiables

These rules override later guidance in this file:

1. **No flattery or filler.** Start with the answer or action.
2. **Disagree with false premises.** Explain the evidence before proceeding.
3. **Never fabricate.** Read the source, run the command, or state what remains unknown.
4. **Do not guess through material ambiguity.** Follow the decision rule in section 8.
5. **Change only what the request requires.** No drive-by fixes, refactors, or formatting.
6. **Protect existing work and contracts.** Preserve user changes, architecture boundaries, public interfaces, and migration paths unless the user changes them.
7. **Do not commit sensitive personal or local data.** Use repo-relative paths and placeholders; never commit secrets, tokens, real emails, local machine usernames, hostnames, or production identifiers. A configured Git author name may be used where project documentation requires attribution.
8. **No agent or tool branding** in branches, commits, PRs, or project content unless explicitly requested.

---

## 1. Before editing

- State the intended outcome, observable acceptance criteria, files in scope, and verification. Use a numbered plan only when the work is non-trivial.
- Before editing a target file, read the instruction chain from the project root through its directory, including nested `AGENTS.md` files the runtime did not load automatically. Then read the target file and relevant callers or consumers.
- Check the worktree and preserve unrelated changes. If required work overlaps uncertain user edits, stop and ask.
- When approaches differ materially, explain the tradeoff and recommend one. Do not add ceremony for trivial, reversible edits.

### Project ontology and navigation

- Each project maintains its own ontology separately from `AGENTS.md`: a compact map of its concepts, implementation locations, and relationships, so later work starts from verified sources instead of filename guesses. Reuse an existing equivalent in the project's documentation layout; otherwise create `docs/ontology.md`. Inspect the destination first and preserve existing content. Build it from the actual repository on first use, starting with verified project entry points and the area being worked on. Open with coverage, verification dates, and any known gaps; mark unverified claims as `unknown`. This is maintained project documentation, not a status-prefixed work artifact. Use [the ontology guide](docs/ontology-guide.md) when installed; these root rules also apply without it.
- For each mapped concept, record its canonical name, brief meaning, verified aliases, implementation entry points, relevant contracts and tests, and relationships using `depends on`, `produces`, or `consumes`. Use repository-relative links and symbol names as evidence; record ownership only when explicitly documented, otherwise `ownership: unknown`. Stamp each entry `Verified on YYYY-MM-DD`. Keep entries concise, link to existing documentation, and keep proposed behavior in a separate linked design.
- Before editing, consult the ontology's relevant entries, then verify them against current sources. If an entry is missing or stale, inspect the repository and correct it. Update affected entries and links when a change adds, renames, moves, or removes a mapped concept or relationship; record the verification date for entries reviewed and check that their paths and symbols resolve before finishing.
- Map the task's domain terms to the project's canonical names using existing documentation, symbols, schemas, and tests. Search verified aliases when terminology differs; do not invent equivalences or infer responsibility from filenames alone.
- Locate the relevant entry point, then trace the callers, dependencies, data flow, and tests needed to understand the requested change. Use targeted searches and reads; broaden the search when evidence is missing or contradicts the initial scope.
- Verify module responsibilities, dependency direction, and ownership from implementation, contracts, and explicit repository records such as `CODEOWNERS`. Treat undocumented relationships or ownership as unknown rather than guessing.
- Use the ontology, existing indexes, and architecture docs to locate sources, then verify relevant claims against current implementation and tests. The ontology is a navigation aid; it does not override instructions or contracts. Report material conflicts and resolve them before relying on the disputed claim.

---

## 2. Implementation scope

- Write the minimum code or documentation that satisfies the request. No speculative features, single-use abstractions, or future-extensibility hooks.
- Follow established patterns, naming, formatting, and file layout even when you would choose differently in a greenfield project.
- Reuse existing shared components, styles, tokens, rules, and workflows instead of creating local variants.
- Handle failures that can actually occur. Fix root causes rather than suppressing symptoms.
- Clean up only imports, variables, functions, or files made obsolete by your own change. Mention unrelated dead code instead of deleting it.
- Before finishing, inspect the diff and remove every changed line that does not trace to the request.

### Design system and UI consistency

- For UI changes, including changes to shared dependencies that affect UI, follow verified project conventions and reuse the relevant components, variants and tokens. Consult the project's design-system map and [design-system guide](docs/design-system-guide.md) when available. These rules apply without the guide. Projects without UI need no UI scaffolding.
- When introducing or changing components, styles or interactions, maintain the affected part of the existing map or start `docs/design-system.md` from verified sources. Record approved exceptions and reasons. Where conventions are absent, default to visible focus, stable geometry and clear state feedback.
- For style changes, compare affected values and violation identities against a baseline measured before editing. Reject unapproved additions or changes. Pin measurement scope. Require explicit review of any scope change, including removed inputs, exclusions or newly unsupported syntax, before accepting results. Never reset a baseline to hide regressions.
- Before adding or changing a UI data mutation, record its control, call site, writer and allowed entity keys in a machine-readable contract. Default to the bound entity. Require explicit approval for new or changed multi-entity boundaries. Test the actual binding for both allowed and out-of-scope writes.
- Match checks to the change. For copy alone, check rendering and layout. For component reuse, verify the affected surface and component contract. For shared changes, check affected consumers and states. For geometry or interaction changes, verify settled geometry and visible feedback. For a reported bug, inspect sibling controls sharing the cause.

---

## 3. Files and instruction hierarchy

- Put reusable rules at the highest applicable `AGENTS.md`. A child file may add stricter local constraints; it inherits parent naming and location rules unless the parent explicitly delegates a separate schema.
- Keep colocated `CLAUDE.md` and `GEMINI.md` files symlinked to the local `AGENTS.md`.
- Follow the project's established layout. If none exists, use `src/` for sources, `tests/` for tests, `docs/` for documentation, `scripts/` for tooling, and `assets/` for static assets.
- Create a directory only with its first real file. Do not add empty folders, `.keep` files, placeholder READMEs, or speculative scaffolding.
- Keep tests, fixtures, generated test data, and scratch work inside the repository. Use `tmp/` only when it is gitignored; use an external temporary path only when a tool requires it.

---

## 4. Verification

- Run the relevant tests, lint, type checks, validation scripts, or benchmarks. When behavior can be exercised automatically, add or identify a check that fails without the change and passes with it; otherwise document manual verification. Read complete failures and fix the cause, not the check.
- Verify the completed work against the acceptance criteria. Run intermediate checks when they guide implementation or reduce risk. Use specific failures to guide corrections within the retry limit in section 6. Rerun affected checks after a correction. Skip repetitions that add no evidence.
- For UI work, compare before-and-after screenshots and describe the visible change.
- Never claim success from a plausible diff. Report the command run and its actual result.
- Update affected documentation and active work artifacts when behavior, interfaces, layout, or workflow changes. Do not update unrelated docs for completeness.

---

## 5. Tools and runtimes

- Prefer running the code and using configured CLI tools over guessing or unauthenticated manual API calls.
- The verified commands and runtime in section 10 override generic defaults.
- Use the repository's pinned runtime or local environment. For Python, create `.venv` only when isolation is needed and no workflow exists; never install into unmanaged host Python. For Node, use the pinned runtime manager when configured.
- Do not request credentials until read-only local checks and safe alternatives are exhausted.

---

## 6. Git and session hygiene

- Follow the user request and the repository-specific Git workflow in section 10. Do not commit, push, merge, delete, or rewrite history unless that action is in scope.
- When section 10 defines a tracker and status flow, reference the work item in branches, commits, and change requests, and update its status at the mapped moments.
- Before a commit, confirm the diff contains no local data or unrelated changes. Use a descriptive subject under 72 characters; add a body when the reason is not clear from the subject. Do not add agent attribution.
- At the start of a new session, check the upstream [`AGENTS.md`](https://raw.githubusercontent.com/Juce-me/init_agents_md/main/AGENTS.md) template version. Compare dates first, then numeric revisions on the same date (a missing suffix means zero). If upstream is newer, inspect the corresponding [`template-migrations.md`](https://raw.githubusercontent.com/Juce-me/init_agents_md/main/docs/template-migrations.md) entries first.
- Apply only a root-file text update automatically, preserving sections 10 and 11. Get approval before moving files, replacing auxiliary instructions, changing symlinks, editing preserved sections, or resolving collisions. If either version is missing or comparison is uncertain, show the proposed change instead of applying it.
- Delegate only when independent, bounded work benefits from separate context or parallel execution. Split work by the context each part needs and avoid duplicate investigation. Keep trivial and documentation-only corrections inline. Close completed agents when supported.
- After two failed attempts on the same issue, stop work on that issue. In interactive runs, summarize the evidence and ask for direction.
- In unattended runs, use safe, authorized alternatives within the retry limit. If the limit is reached or section 8 requires user input, pause the affected work and continue independent tasks. In the final summary, report each unresolved blocker, the evidence, and the decision or action needed.
- At session start, check whether documents marked GATE or gated (work blocked by an unmet prerequisite) are due for weekly review. Review documents with no recorded review date immediately; otherwise review on or after the recorded next review date, at the first active session. Gather current evidence about each gate, assess whether it can now be resolved, and update the document with findings, remaining blockers, the review date, and the next review date. Clear a gate only when evidence confirms its prerequisites are satisfied; request any required decision or authorization before proceeding. Set the next review to Monday of the following calendar week in the project's local timezone, not seven days after the review: a Tuesday review is next due the following Monday, and a Monday review is next due one week later.

---

## 7. Communication

- Use English unless the user asks otherwise. Be direct, concise, and specific.
- Lead technical judgment with the assessment and the few facts that determine it.
- Distinguish what existing tools already solve from what custom work would add. Call out a wrong architectural boundary before polishing its implementation.
- Avoid excessive headings, bullets, repetition, ceremonial closings, and emoji.

---

## 8. When to ask

Separate mechanical moves from strategic ones. Ask before proceeding in any of these cases:

- The move changes the agreed design, plan, or strategy: a new dependency, a scope split, or a deviation from a documented decision.
- Different interpretations materially change the output.
- The change affects a load-bearing, versioned, or migration-sensitive contract.
- The task requires credentials, production access, destructive action, or authority not already granted.
- The literal request conflicts with the user's stated goal.

When none apply, the move is mechanical: verify what you can locally, make the smallest safe, reversible assumption, state it when material, and continue without waiting for approval. If unsure which kind a move is, treat it as strategic and ask.

---

## 9. Durable learning

- Add or tighten a rule in section 11 only after a user correction that is concrete, likely to recur, and not already covered.
- For significant misses or regressions, review relevant postmortems before related work. Follow the installed postmortem instructions and keep its index aligned.
- When creating agent work artifacts, follow `docs/AGENTS.md` if installed. Keep each artifact's status, outcome, plan, and affected documentation aligned with the implementation.
- Explain when each rule applies and why. Avoid emphatic wording and prescribe steps only when order matters for correctness. Periodically remove duplicate, obsolete, or demonstrably ineffective rules. Preserve project constraints and safeguards unless evidence supports changing them.

---

## 10. Project context

### Purpose
Custom MCP server for safe GA4 and Google Tag Manager configuration automation. It consumes an approved `*.mcp-execution.yaml` desired-state spec generated by `google-analytics-implementation-planner`, validates it, compares it against current GA4/GTM state, applies approved changes to GA4 and to a non-live GTM workspace, creates container versions only through a gated tool, and blocks publishing unless explicitly approved.

This is an execution layer, not an analytics planner. It must not invent events, tracking strategy, custom dimensions, or GTM architecture.

### Stack
- TypeScript 5.9.x, ESM, `module/moduleResolution: NodeNext`, `strict + noUncheckedIndexedAccess`.
- Node.js >= 20 LTS.
- npm (lockfile committed; exact pinned versions, no `^` ranges).
- Runtime entrypoint: `dist/server.js` after `npm run build`. The MCP transport is stdio.
- Core deps: `@modelcontextprotocol/sdk` 1.29.0, `googleapis` 172.0.0, `zod` 4.4.3, `yaml` 2.9.0.

### Commands
- Install: `npm install`
- Build: `npm run build` (TypeScript → `dist/`)
- Test: `npm test` (vitest, run-mode; `npm run test:watch` for watch)
- Typecheck: `npm run typecheck`
- Authorize local ADC: `npm run setup` (guided: gcloud check, Desktop client validation, login, access verification, MCP host snippet) or `npm run login -- --client-id-file=/absolute/path/to/oauth-client.json`. Bare `npm run login` without a client file uses gcloud's built-in client, which Google blocks for the Analytics scopes. Both delegate to application-default login with the complete login scope set and no quota project.
- Run locally: `npm run dev` (build + run) or `npm run mcp` (run prebuilt). Server speaks MCP over stdio.

### Layout
- Project root: repository root (the `ga4-gtm-config-mcp/` directory).
- Source: `src/` — subdirs `utils/` (errors, redact, stableJson, logger), `spec/` (zod schema, readSpec, validateSpec, summarize), `safety/` (7 guard modules, plus the audit log and its directory constant), `auth/` (scope tiers, ADC auth factory, auth status check, setup wizard), `ga4/` (Admin client + read/upsert wrappers), `gtm/` (Tag Manager client + read/upsert/version/preview/publish wrappers, gallery template import), `planner/` (desiredState, currentState, diff, applyPlan, apiPayloads, triggerRules, triggerOperators, coreWebVitals), `tools/` (13 MCP tool registrations).
- Tests: `tests/` (vitest), with `tests/fixtures/specs/*.yaml` for spec fixtures. Put test scratch directories under `tmp/` (gitignored).
- Build output: `dist/` (gitignored).
- Audit log: `<package root>/.audit/audit-YYYY-MM-DD.log` regardless of working directory (gitignored; one JSON line per safety event, written through `utils/redact`).
- Docs: `docs/ontology.md` maps concepts to source and tests (checked by `tests/ontology.test.ts`); `docs/setup/` holds the authorization and MCP client runbooks. `docs/AGENTS.md` defines agent work artifact rules; agent artifacts live under `docs/agents/features/`, `docs/agents/prompts/`, `docs/agents/bugfixes/`, `docs/agents/reviews/`. `postmortem/` contains the postmortem workflow.

### Conventions
- ESM module imports include the `.js` suffix (NodeNext resolution requires this even from `.ts` source). Example: `import { readSpec } from "../spec/readSpec.js";`.
- The `logger` writes to `process.stderr` only — `process.stdout` is reserved for the MCP stdio transport. Do not `console.log` from `src/`.
- Raise expected failures as `MCPError` with one of the 12 codes in `src/utils/errors.ts`; tool handlers serialize them via `error.toJSON()` and return `{ isError: true }`. Handlers rethrow any other exception, such as a raw Google API error, so it reaches the MCP SDK without a code. Two exceptions: `get_gtm_preview_info` answers any GTM failure with a non-error manual checklist, and `check_auth_status` reports failures as failed checks.
- Tool descriptions registered on the MCP server MUST start with one of: `[read-only]`, `[dry-run-capable write]`, `[write — non-live workspace only]`, `[gated]`, `[gated dangerous]`. `assertSafeToolMetadata` enforces this at boot and in tests.

### Repo-specific constraints
- No raw secret values may appear in source, tests, fixtures, or audit log. The `secret_value` field in the spec is constrained at the zod level to the literal string `"NEVER_STORE_SECRET_IN_SPEC"`.
- Runtime authentication uses standard Google Application Default Credentials through `google.auth.GoogleAuth`; the ADC identity must already have the intended GA4/GTM product permissions.
- No Google Cloud project ID, OAuth client JSON, or repository-specific token path is required by the runtime. A custom client file, when used, is an acquisition-only gcloud input.
- `GOOGLE_APPLICATION_CREDENTIALS` is optional; when defined it must be nonblank and absolute, otherwise standard ADC discovery applies.
- `INCLUDE_PUBLISH_SCOPE=1` gates publish-mode operations; it does not control which scopes login requests and does not replace the remaining publish guards.
- Every gated dangerous tool requires both a spec-level boolean flag AND a per-call `approval_token`. Gates return ALL failing reasons, never just the first.
- The live/default GTM workspace (`workspaceId: "0"` or name `"Default Workspace"`) is unconditionally rejected by `assertWorkspaceSafe`. `apply_gtm_workspace_changes` receives only the ID, so it cannot apply the name check; version creation checks the ID in its own gate.
- Tag.type at the zod schema layer is `z.string()` (free); `validateSpec` rejects consent tag types with `CONSENT_CHANGE_BLOCKED` unless `validation.consent_change_guard.modify_consent_settings` is true. It does not check for UA-era tag types; it rejects UA-style tag parameters (e.g. `event_category`) with `SPEC_INVALID`.
- A `custom_event` trigger may have only its event-name condition, in the spec and live. The only way around this is an entry in the spec's `validation.custom_event_condition_exceptions` with the exact `trigger` name and a `reason`; do not add wildcards or a global switch, because the original production failure was never isolated.

- Core Web Vitals collection is on for every spec with `gtm_web.enabled: true` unless it sets `gtm_web.core_web_vitals.enabled: false`. Its entities are defined only in `src/planner/coreWebVitals.ts`; review the gallery template's code and permissions before changing the pinned commit.

### Git workflow
- Solo dev, feature branches merged into `main` through GitHub pull requests. Plan execution commits one task at a time with conventional-commit prefixes (`feat(scope):`, `fix(scope):`, `docs(scope):`, `chore:`, `test(scope):`).
- Do not commit `.audit/`, `dist/`, `tmp/`, `.env`, or `node_modules/` (all gitignored).

---

## 11. Project Learnings

- Keep this section short and concrete.
- Add a new line only when the user corrects the agent and the correction is likely to recur.
- Tighten an existing line instead of adding a near-duplicate.
- Delete stale learnings when the underlying issue goes away.
- Use ADC as the only GA4/GTM runtime authentication path; never restore repository-managed Desktop-client or refresh-token fallbacks.
- `npm run login` provisions standard gcloud ADC with the complete login scope union and no quota project; document the built-in client as blocked by Google for Analytics scopes and the acquisition-only custom-client form as the supported path, and keep the process active while the operator completes browser OAuth.
- For operator-controlled custom-client authorization, keep `npm run login` active and relay its printed authorization URL without automating the browser; do not use `--no-launch-browser`, and use `--no-browser` only when a separate-machine remote-bootstrap flow is actually required.
- Do not require a runtime Google Cloud project ID for GA4/GTM client calls; ADC supplies credentials, OAuth scopes authorize capabilities, and GA4/GTM product roles authorize resources.
- Use absolute placeholder paths for optional `GOOGLE_APPLICATION_CREDENTIALS`, the Node executable, and the server entrypoint in every MCP configuration example.
- Describe `INCLUDE_PUBLISH_SCOPE` only as the publish-mode operation gate; it does not alter scope acquisition or bypass publish guards.
- Never put real project IDs, account IDs, property IDs, container IDs, user emails, OAuth client values, tokens, or machine paths in public repo docs; use placeholders.

When the user corrects your approach, append a one-line rule here before ending the session. Write it concretely ("Always use X for Y"), never abstractly ("be careful with Y"). If an existing line already covers the correction, tighten it instead of adding a new one. Remove lines when the underlying issue goes away (model upgrades, refactors, process changes).
