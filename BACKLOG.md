# Backlog

Package pins, resource order and bundled runtime ownership remain authoritative in `package.json`. Release outcomes belong in [CHANGELOG.md](./CHANGELOG.md).

## Planned work

- [ ] **Pi Kit Context-Injection Preview & Meta-Review.**
  - **What it is:** A unified, read-only preview and periodic meta-review of every context injection contributed by the bundled Pi Kit extensions (`pi-actors`, `pi-telegram`, `pi-state-flow`, `pi-grow-loop`, and any future bundled extension) together with Pi's `<tools>` and `<available_skills>` surfaces.
  - **Why it is needed:** Each extension evolves its own prompt injections independently—`pi-actors` onboarding rules, registered Recipe-tool `description` → `promptSnippet` injections (such as the unified `subagent` tool), `pi-telegram` runtime headers (`[tg-bridge]`, `[tg-media]`, `[tg-turn]`), `pi-state-flow` passive memory projections, and bundled Skill descriptions—yet the agent experiences them as one combined prompt. Without viewing the assembled whole, overlap, stale or competing instructions, inconsistent phrasing, and creeping token budget stay invisible.
  - **What it gives:** Exact per-extension and per-channel byte/token accounting; side-by-side inspection of the real prompt composition an agent sees; an evidence-backed loop for trimming noise, resolving boundary overlap, and verifying that capability memory (e.g., Recipe-tool `description` vs. State Flow vs. Skill descriptions) lives in one clear owner without duplication.
  - **How to systematize and make it uniform for the agent:**
    1. Define a clear channel taxonomy across Pi Kit: (a) routing-only system-prompt additions, (b) `<tools>` snippets (core tools + registered Recipe-tool `description` projections), (c) `<available_skills>` routing descriptions, (d) passive state/memory projections (`pi-state-flow`), and (e) per-turn runtime envelopes (`pi-telegram`).
    2. Extend `node scripts/check-composition.mjs --preview` beyond the initial system, tool and Skill byte counts to per-extension attribution, channel tags, budget shares and model-specific token counts. Keep user stores isolated.
    3. Establish shared authoring conventions across Pi Kit extensions: one entity in one place, terse routing-only system-prompt rules (no copied Skill manuals), uniform tool/Recipe `promptSnippet` style, and an explicit boundary between operational rules and user/capability state.
    4. Run this meta-review as a repeatable check whenever bundled extensions add or significantly change prompt, Skill, or Recipe-tool injections.
- [ ] **Check portable Skill routing in the assembled context.** Use the context preview above to compare equivalent tasks before and after the proposed Skill handoff. Verify one owner per Skill, no duplicate scheduling tools, and enough information in advertised descriptions and schemas to choose a compatible deferred self-prompt without loading infrastructure manuals. Check that disabling or filtering the provider leaves standalone Skills usable.
  - **Scenarios:** Compare no provider, an inactive registration, a renamed compatible provider, and multiple candidates including a steer-only tool. Include a standalone request and an unrelated Skill loop. Separate packaged discovery from observed agent choices; do not infer correct routing from matching strings.
  - **Cost:** With the same task, model and settings, compare initial prompt tokens, extra Skill reads, tool calls, wrong selections and validated outcomes against the current kit. Investigate regressions before changing pins; do not count less context as a win if it loses capability.

## Installed-client checks

Run only after the operator authorizes installation and coordinated reload. Scope each check to the exact versions in [package.json](./package.json) and record those versions with the evidence; do not carry a check for a superseded pin. [Archived checks](https://github.com/llblab/pi-kit/blob/bedbeff7d5acf517c22908f4cd49f41bb73efbd0/BACKLOG.md#carried-checks) are history, not passes or pending work.

- **Host and Actors:** In a disposable session, confirm one compact entry per bundled extension, one copy of each Skill, one `/looper`, and one new Run result in Inspector. Finish old Runs before updating; preserve their retained files.
- **State Flow:** Check mode switching and session resume against disposable storage. If the upgrade actually crosses a storage-format boundary, apply the current pin's upstream migration checks with a verified backup and all writers stopped. Do not migrate or fault-inject against live storage as a test.
- **Telegram:** With every participating peer on the current pin, use a disposable Thread to check quoted reply rendering and queue handoff, then follower restart/rebinding without a duplicate Thread. Preserve accepted work; never replay uncertain input.
