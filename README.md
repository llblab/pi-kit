# @llblab/pi-kit

![pi-kit banner](https://raw.githubusercontent.com/llblab/pi-kit/main/banner.jpg)

**Pi Kit is a package of independent packages for [Pi](https://github.com/earendil-works/pi).** It pins versions that work together and gives you workflows that no single package provides on its own. Each package keeps its own implementation, documentation and release cycle. The kit adds no runtime extension.

## What emerges when packages work together

Take `/looper BACKLOG.md`. Suppose a release needs an importer fix and a compatibility check that can only run after the fix is verified. The agent can choose the release candidate as its goal, validate the fix, then return for the dependent check without you having to prompt it again.

- **`@llblab/pi-grow-loop`** supplies the method: choose one outcome, work in verified passes and decide when to stop. A Skill cannot start the next turn.
- **`@llblab/skills`** adds Brain Storm to resolve uncertainty before committing to a route and Re-Review to challenge the result without editing it.
- **`@llblab/pi-actors`** supplies the missing action: an active `actors_notify` can request a visible, interruptible follow-up on Pi 1.1.0 or later. Without a compatible tool the agent leaves a checkpoint for manual resumption.

That is the kit's **emergent capability**: the decision to continue can become an actual next pass. The [`/looper` template](#one-optional-prompt-looper) connects the parts; it is not itself a scheduler.

The same principle applies to documents. Semantic Atlas can author and check a project with Node.js alone. With pi-actors the same check can become a reusable tool by Recipe ID. With pi-telegram the agent can deliver the resulting document without a second authoring implementation.

## Included packages

Package links lead to the owning repositories for usage, documentation, issues, and contributions.

| Package | Version | Purpose |
| --- | ---: | --- |
| [`@llblab/pi-actors`](https://github.com/llblab/pi-actors) | `3.3.3` | Inspectable local Runs, reusable Recipes, persistent tools, and delegation Skills |
| [`@llblab/pi-clean-room`](https://github.com/llblab/pi-clean-room) | `0.3.1` | Isolated nested Pi TUI with named npm extensions and compatible model selection |
| [`@llblab/pi-codex-usage`](https://github.com/llblab/pi-codex-usage) | `0.13.5` | Codex subscription quota via Pi with Codex CLI fallback and Business credit status, with persistent priority Fast toggle mirrored in Telegram |
| [`@llblab/pi-grow-loop`](https://github.com/llblab/pi-grow-loop) | `1.3.1` | Four portable Skills for selecting, validating and continuing a worthwhile outcome |
| [`@llblab/pi-state-flow`](https://github.com/llblab/pi-state-flow) | `4.2.0` | Scoped memory with Active/Passive/Off modes, Baseline history and guarded recovery |
| [`@llblab/pi-telegram`](https://github.com/llblab/pi-telegram) | `0.73.0` | Telegram companion with quoted replies, per-prompt Steer, queued controls, Reroute/Restore, recoverable connections, previews, follower Threads, files, and voice |
| [`@llblab/skills`](https://github.com/llblab/skills) | `3.3.0` | Standalone Skills and installable Recipes. Static resources only; no extra extension. |

Versions are exact by design. An upstream release does not change an installed kit until this repository explicitly advances the dependency and publishes a new kit version. Runtime defects and package-specific feature requests belong in the linked repository; package selection and kit installation issues belong here.

## Install

Requires **Pi 1.0.0+** and **Node.js 22.19.0+**. Before upgrading State Flow, stop all writers and preserve the complete store. V1 session lifecycles require a compatible older release; only eligible V2 lifecycles convert to Baseline, with a verified backup. Follow [State Flow storage guidance](https://github.com/llblab/pi-state-flow/blob/v4.2.0/docs/usage.md#moving-a-store-and-supported-formats) before reusing a store.

From npm:

```bash
pi install npm:@llblab/pi-kit
```

From GitHub:

```bash
pi install git:github.com/llblab/pi-kit
```

Prefer npm for the published bundle: it already includes the resolved dependency tree. A Git install clones the selected ref and Pi's default npm backend runs `npm install --omit=dev --legacy-peer-deps --no-audit --no-fund`, not `npm ci`. It uses the checked-in lock while it agrees with the manifest, but npm can reconcile and rewrite a stale lock, and the checkout fetches dependencies instead of using the published bundle. Use `git:github.com/llblab/pi-kit@v5.3.0` to pin that source release rather than tracking the default branch. At `v5.3.0`, Pi 1.11.0 with npm 11.19.0 installed the same 11 locked entries via both routes; the Git lock was unchanged. This is parity for that release, not a frozen-lock guarantee for Git installs.

Pi loads six extension entrypoints and the Skill resources explicitly declared by the kit. Each extension entrypoint is a thin pointer inside this package that re-exports the exact bundled entrypoint, so the startup list and `pi config` show a compact label such as `@llblab/pi-kit:pi-telegram` instead of the full nested path. A pointer copies no package source and keeps a single module instance; the `@llblab/pi-kit:` prefix remains and only the path part shortens. The kit adds no runtime behavior and does not copy the packages' source or instructions into a new owner. State Flow remains opt-in; bundling it does not enable its state handoff mode.

**Upgrading to Pi Kit 4:** The kit now includes only Codex usage tracking. If you still need Claude quota status and the Opus Fast toggle, install `npm:@llblab/pi-claude-usage` separately after updating. Existing standalone installations are unaffected.

**Upgrading to Actors 2.0:** Let old Runs finish before updating. Actors does not migrate or use the legacy Run store. For removed tools and options, see the [Actors 2.0 release notes](https://github.com/llblab/pi-actors/releases/tag/v2.0.0).

### Installable capabilities

The kit exposes the collection through static discovery only. Do not also load its optional Pi adapter. For standalone integrations migrating from Skills 2.x, import `@llblab/skills/pi-extension` rather than the package root.

Use pi-actors to run a discovered Recipe once (e.g. `actors_spawn recipe=abcd-context/triage values={"path":"."}`) or install a reusable tool with `actors_tool_register name=semantic_atlas_check from=semantic-atlas/check`. Check for an existing tool first and confirm `callable_now`. Registration does not run the command. Read the owning Skill for file writes, speech provider charges and offline options.

### One optional prompt: /looper

Use `/looper` to discover worthwhile work, `/looper BACKLOG.md` to prepare a coherent next release candidate, or `/looper Improve importer latency` for a narrower goal. The loop stays on the chosen outcome and does not authorize publication.

```text
while-true(brain-storm, loop(grow, re-review, drying))
```

Commas order **both loading and execution**. Read `while-true` first. Finish `brain-storm` before entering `loop`. Inside it, load each Skill only when its stage begins: make and validate a useful change, review that exact result read-only, then assess justified refinements. A finding grants no permission to edit. If refinement changes the result, revalidate it and revisit affected findings before declaring it ready.

**Upgrading from 5.2.0:** Use the native Pi install commands above instead of the former `npx` installer. The kit already includes all four Grow Loop Skills. If you keep a separate Grow Loop installation, disable its duplicate Skills and extension in `pi config`. For standalone 1.3.0, also disable its `/looper` or retain the existing `-dist/prompts/looper.md` exclusion. The kit exposes only its own template and never rewrites another package’s settings.

Pi loads [the template](prompts/looper.md) from the kit’s `pi.prompts` manifest. No setup command or file copy is required. If you maintain your own `/looper`, set `"prompts": []` on the kit’s Pi settings entry to avoid a name collision without disabling Skills.

**Upgrading to Pi Kit 5:** The kit no longer provides `/genesis` or `/singularity`. Describe your idea or ask which existing capabilities could solve a task directly. The underlying Skills remain available, and the kit does not remove personal templates.

### One source per Skill

**Kit only (default).** One `pi install` is enough. The archive bundles `@llblab/skills` and the kit's `pi.skills` manifest points Pi at `./node_modules/@llblab/skills/` alongside the extension-owned Skill roots. No code runs to install the collection. Nothing is copied or linked into `~/.agents/skills/`, and other agents do not see the kit's private copy.

**Global collection shared with other agents.** Pi discovers `~/.agents/skills/<name>/SKILL.md` itself. If you already maintain that collection, keep it as the single source. With no kit, no Pi configuration is needed. With the kit, replace its existing entry in the `packages` array of `~/.pi/agent/settings.json` with this object, preserving your actual source, pin and other filters:

```json
{
  "source": "npm:@llblab/pi-kit",
  "skills": ["!node_modules/@llblab/skills/**"]
}
```

This excludes only the kit's portable collection. It keeps the other Skill roots and all enabled extensions. Do not set `skills: []` unless you want to disable **all** kit Skills. For just one local override, exclude only that directory, for example `!node_modules/@llblab/skills/semantic-atlas/**`. A full exclusion makes your global collection responsible for its own updates and coverage.

Run `/reload` and check for name collisions. Pi does not merge same-name Skills. Remove the exclusion if you later remove the global collection. Use `pi config` for other separately installed resources; the kit does not change other packages’ filters.

## Development

See [AGENTS.md](./AGENTS.md) for composition and release constraints.

Telegram provides Normal/Priority/Steer prompt lanes and independent Keep/Skip controls. Only thumbs-up (Priority), thumbs-down (Skip) and fire (Steer) control the queue; other reactions are ignored. Steer inserts a correction at a model-step boundary, while Normal remains the default. Reroute preserves visible prompt copies and reply anchors, while Restore keeps command completion and old-tab cleanup separate. Explicit connection recovery may leave an extra tab after a lost creation response, but does not clear accepted input.

Telegram keeps the follower's Thread, letter slot and acknowledged title silently across same-process session replacement. Automatic Thread display is shared across bot profiles through top-level `threads.displayMode`; choose it through Telegram Settings. Profiles hold only bot identity and the paired owner.

Telegram keeps bus protocol v3. Queue transfers require `queue-handoff-v2` on every participating instance to preserve quoted replies and editable message boundaries. Update every Pi process that runs pi-telegram together; 0.53.x followers cannot register with current leaders. Restore and connection recovery additionally negotiate compatible capabilities, including follower `/start` and `/help` menu restoration; update both peers to use the new paths. Runtime storage stays in `tmp/pi-telegram`. Drain the prompt queue or accept losing waiting work before reload/restart; damaged-state reset discards all profiles' runtime continuity. `npm run validate` checks exact installed pins, declared resources, dependency audit and bundled inventory. It does not certify installed-client rendering; current operator checks are in the [backlog](./BACKLOG.md#installed-client-checks).

```bash
npm install
npm run validate
```

For trusted pins, run `node scripts/check-composition.mjs` locally (add `--preview` for UTF-8 byte counts by tool and advertised Skill, not token counts) with Pi and tar installed. It packs the kit, checks native discovery and prompt exclusion, runs the standalone Atlas check, then registers and invokes the matching Recipe through bundled pi-actors in a disposable Pi home. A scripted loopback model checks matching output and tool activation, not autonomous tool choice. This opt-in test executes the bundled extensions; a temporary home is not a security sandbox.

The repository-local `.npmrc` keeps Pi-provided peer packages out of the kit's lockfile; Pi supplies those peers at runtime. To advance an included package, update its exact version in `dependencies`, run `npm install`, synchronize bundled dependencies, each declared extension pointer and its target, declared Skill paths, tests, the table above, and the changelog, then validate the packed artifact. Keep every pointer target identical to the entrypoint its pin declares. A bundled package must resolve auxiliary files, workers and sibling packages from its own module URL rather than from the declared entry path, because a pointer redirects only that entry. Expose only resources declared by the published owning package; do not use version ranges or unpublished local paths.

## Update automation

Updates are **fully automatic for newer stable releases of existing direct dependencies, including major upgrades**. The updater validates and commits the coherent update directly to `main`, then requests publication. There is no dependency PR, merge step or manual approval. This is an explicit maintainer policy accepting the risk of upstream code; exact versions and successful packaging checks do not establish extension safety.

### Daily update

[Update pi-kit dependencies](./.github/workflows/update-pi-kit-deps.yml) runs daily at **03:00 UTC** and supports `workflow_dispatch` on `main`. Manual dispatch defaults to `dry_run: true`: prepare and validate the complete diff, show the report and retain the data artifact, but do not commit or publish. Select `false` for the live automatic path.

The dependency-free [updater](./scripts/check-updates.mjs) reads npm's `latest` metadata for existing direct dependencies. A custom updater, rather than Dependabot, keeps one coherent update cohort:

- Exact dependency pins and `package-lock.json`. Both bundle aliases stay unchanged because package membership and order stay unchanged.
- The README package/version inventory, versioned upstream documentation links, and [changelog](./CHANGELOG.md).
- The kit version: bump once at the highest level among direct upgrades (major, minor or patch). For example, any direct major upgrade on kit `1.x` produces kit `2.0.0`. Transitive bumps do not determine the kit bump. Pending `Unreleased` outcomes move into the new release within the changelog budget.
- Existing package membership, extension pointers and resource order. Non-stable `latest` versions and changed resource declarations remain manual; automation does not guess a new composition.

Preparation runs in a **read-only job without repository secrets**. The updater regenerates only the lockfile with `npm install --package-lock-only`, then installs once via `npm ci`. Both commands disable lifecycle hooks and executable links. `npm audit signatures` verifies registry signatures and attestations. Every changed direct pin must also have verified SLSA v1 provenance from its own `llblab/<package>` GitHub Actions `release.yml` at `refs/tags/v<version>`, with a signed digest matching the official tarball in the lock. A registry publish attestation alone is insufficient. A changed signing workflow requires a manual policy update, not a bypass.

`npm run validate` checks the kit's exact pins, pointer targets, packed resources and prompt composition before any main write. Automatic updates do not launch Pi or rerun upstream runtime tests; the local composition probe is optional.

A **separate fresh writer runner** receives only `package.json`, `package-lock.json`, `README.md` and `CHANGELOG.md` from that run's artifact. The trusted updater rejects extra paths, symlinks, script/resource/package-set changes, hidden rollbacks, incorrect kit bumps and unexpected prose edits. It does not install dependencies or execute transferred scripts. The writer requires a clean tracked checkout at the same main baseline, commits only those four files, and uses a normal push to `main`. A concurrent main change rejects the update; it never force-pushes, rebases or bypasses protection.

The report lists exact `old → new` pins and upstream release/compare links for audit. A read-only local discovery plan is available through `node scripts/check-updates.mjs --plan`; `npm run deps:check` prepares and validates local changes but does not push them. Internal `--apply-prepared` is the privileged clean-runner commit/push path, not a normal local update command.

### Automatic publication

Pushes made with `GITHUB_TOKEN` do not trigger another workflow's ordinary `push` event. The writer therefore explicitly dispatches [Publish pi-kit](./.github/workflows/publish-pi-kit.yml) using `workflow_dispatch` and an `expected_commit` SHA. GitHub permits this dispatch exception with `GITHUB_TOKEN`; no PAT is needed. The publisher rejects a different main commit before tag creation, even if the version would otherwise no-op.

On a live run with no new pins, the fresh job still checks for an untagged main version awaiting publication. This can retry a failed handoff before any tag exists; an unchanged already-tagged version does not manufacture a commit or release. The updater reports that publication was requested, not that it succeeded: inspect the separate publisher run for the final result.

The publisher also supports ordinary human pushes to `main` changing `package.json` and manual dispatch on `main`. It **reads, never bumps**, the kit version. If `v<version>` equals the latest `v*` tag in version-sort order, it exits successfully without republishing. Older versions and existing non-latest tags are rejected, not overwritten.

For a new version the order is: verify the hosted main-workflow OIDC environment and npm >= 11.5.1 → clean `npm ci --ignore-scripts --bin-links=false` → `npm run validate` → create and push `vX.Y.Z` → `npm publish --access public` through Trusted Publishing → verify public npm identity and packed inventory → `gh release create --generate-notes`. Publication is serialized. An npm version-conflict is accepted only when the tag and npm `gitHead` both match HEAD; authentication, staging-only permission and contradictory identities remain errors.

A tag may remain if npm or GitHub fails **after** successful validation and tag push. A same-version rerun intentionally no-ops and does not automatically repair this partial state. Recovery requires a separate maintainer decision: verify the existing remote tag and npm state, preserve the exact tagged commit, and repeat clean validation before any missing publication. Use an explicitly reviewed OIDC recovery or interactive maintainer publication with 2FA; never silently fall back to a persistent token or staging. Verify the public package before creating any missing GitHub Release. Never move/delete a published tag or reuse a version for different content.

### Manual changes and operations

Prerelease adoption, adding packages, changing resources and editing automation remain manual engineering work. [Release / validate](./.github/workflows/release.yml) still checks normal PRs; [CODEOWNERS](./.github/CODEOWNERS) requests owner review for workflows, manifests and scripts. CODEOWNERS does not gate the expressly authorized direct dependency updates.

Inspect failed workflow logs and upstream source/changelogs when validation fails or runtime behavior is suspect. Major releases and pre-1.0 minor releases can break compatibility; read upstream migration notes before updating installed clients. Check supported Pi/Node versions, transitive dependencies, executable hooks, pointer targets and auxiliary-file resolution from the owning package's `import.meta.url` when preparing manual changes. Packed validation does not certify installed-client rendering or runtime safety.

Disable the updater workflow before manually holding or rolling back a problematic pin, otherwise a later automatic run may advance it again. Publish corrective content at a new kit version; never retag or replace an npm version. Pi installation and live-client reload remain separate operator actions.

### Repository setup and secrets

- **npm Trusted Publishing (required; no `NPM_TOKEN`):** Configure the npm package for GitHub user/organization `llblab`, repository `pi-kit`, workflow filename `publish-pi-kit.yml` (without `.github/workflows/`), and no environment name. Explicitly allow **`npm publish`**, not only staging. A new binding must complete its first successful publication within two days or be recreated. Preflight checks runtime prerequisites, not registry authorization. See [npm's Trusted Publishing documentation](https://docs.npmjs.com/trusted-publishers/).
- **Actions permissions:** Preparation and PR validation are read-only. Only the fresh updater writer requests `contents: write` and `actions: write` for the main push and explicit publisher dispatch; it does not request PR permissions. Repository-wide default token permissions may remain read-only because jobs declare their needs. The publisher requests `contents: write` for the tag/GitHub Release and `id-token: write` for short-lived OIDC.
- **Main protection:** The repository must permit the updater's authorized main push. Required-PR or signing rules can reject it; automation fails rather than weakening rules, adding bypasses or force-pushing. Any compatibility decision about those protections is administrator-owned. The former Actions create-PR checkbox is no longer required by this updater.
- **`PI_KIT_PAT` (optional, publisher tag only):** Only needed if tag pushes must trigger other downstream workflows. The updater always uses `GITHUB_TOKEN` plus explicit dispatch, not a PAT. No token is committed to source or git configuration.
- **Do not substitute stage-only tokens:** Granular-token direct publication is being removed in January 2027. Stage-only publication requires separate maintainer promotion with 2FA; this pipeline instead uses explicitly permitted direct OIDC publication and never silently stages.

## Security

Pi extensions execute with the user's system permissions, and Skills can guide executable actions. This repository explicitly opts into adopting supported upstream releases **without human review before publication**. Release provenance authenticates the expected build workflow and tarball, not source review or runtime safety. Kit validation checks the distribution, not upstream runtime behavior. Disable automatic updates if human source review is required. Private Knowledge, credentials and personal Pi configuration are not bundled.
