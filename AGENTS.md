# Project Context

## Product Contract

- `@llblab/pi-kit` is a Pi package distribution, not a Pi extension.
- It bundles independently released LLBLAB extensions and Skill packages behind one installable package.
- Every included package version is exact. Ranges, floating tags, local paths, and unpublished refs are forbidden in release state.
- The kit owns composition and version selection only. Runtime behavior, Skills, documentation, and implementation remain owned by the included packages.
- Loading order is explicit in `package.json`; do not rely on recursive package discovery.
- `@llblab/skills` is a portable directory collection, not an extension. Expose it through `pi.skills` only. Keep one owner per Skill name. For existing global copies, use Pi's per-package filters; never scan, copy into or mutate user Skill directories at runtime.

## Composition contract

A package must deliver its own advertised capabilities without the kit. The kit adds verified interactions, not exclusive implementations. For each new handoff, identify what works alone, what the second package enables, and what remains when it is absent. Compare the same task and inputs across both routes. Missing optional integrations must not block standalone commands. Keep real-host checks isolated from live settings and separate from untrusted dependency preparation.

Keep pi-grow-loop independent of pi-actors. Ship both directly; compose methodologies with continuation in the kit, not via nested runtime dependencies. Ship integration prompts directly via `pi.prompts` from `prompts/`, without an installer or duplicate setup Skill. Use commas for ordered handoffs. Do not use lifecycle hooks or runtime overrides. Never overwrite user templates or infer ownership from matching content.

Leave a blank line after prompt frontmatter. Keep the body to a short loading cue, the comma-separated Skill composition and `$ARGUMENTS`, separated by blank lines. The cue must establish reading order before any Skill is loaded. Keep procedures and continuation rules in their owning Skills; use canonical names and one loop owner.

## Context Ownership

- `README.md` owns public purpose, contents, installation, and update instructions.
- `package.json` owns the canonical package set, exact versions, bundled resources, and load order.
- `BACKLOG.md` owns open work only.
- `CHANGELOG.md` owns completed delivery history, with at most eight outcome bullets of at most 512 characters per release.
- Tests own executable package-coherence evidence.

## Engineering Rules

- Start work from `BACKLOG.md` and inspect the included package manifests before changing pins or resource paths.
- Keep `dependencies`, `bundledDependencies`, Pi resource paths, README inventory, tests, and lockfile synchronized.
- An explicitly requested bundled-extension release also authorizes synchronizing and releasing the kit in the same task; do not stop at local preparation. Follow the guarded repository release flow. Installation and live-client reload remain separately authorized.
- Bundle every included Pi package so npm installation is self-contained under this package's module root. Keep repository-local `legacy-peer-deps=true` so host-provided Pi peers are not resolved into the kit's lockfile; Pi supplies them at runtime.
- Expose only resources declared by each included package. Prefer published distribution entrypoints over source entrypoints when both exist.
- Extension entrypoints are pointers, not copies: every declared extension re-exports the exact bundled entrypoint from `extensions/<name>/index.<ext>`, and that folder is published so Pi shows a compact label. A bundled package must therefore resolve auxiliary files, workers, spawned scripts, sibling packages, and extension-local resources from its own module URL (`import.meta.url`), never from the declared entry path or `process.argv[1]`; only the declared entry is redirected, so anything located from that path breaks.
- Do not copy extension source, Skills, or documentation into this repository.
- Preserve package independence: a kit release may advance any subset of included extensions without forcing lockstep extension releases.
- Adding packages or newly exposed capabilities requires a kit minor bump. For updates to the existing composition, bump the kit once at the highest major, minor or patch level among its direct dependency upgrades. Transitive upgrades do not determine the bump.
- Newer stable versions of existing direct packages, including major upgrades, are authorized for automatic exact-pin updates directly to main after validation. Prereleases and composition/resource changes remain manual.
- Keep dependency preparation read-only and secret-free. Require verified release-workflow provenance for every upgraded direct pin, bound to its locked npm tarball. Check distribution contracts in the updater; leave extension runtime tests to their owning packages. Isolate main writes on a fresh runner and accept only declared data artifacts without executing them. Never force or rebase over concurrent main work. Explicitly dispatch the OIDC publisher for the expected commit, validate again before publication, and never overwrite release tags.
- Use English for public and repository-facing text.
- Do not commit, publish, tag, create a remote repository, or mutate Pi settings without explicit authorization.

## Validation

- Run `npm test` after manifest or inventory changes.
- Run `npm run pack:check` before declaring package readiness.
- Inspect the dry-run tarball inventory to confirm every package in `bundledDependencies` and its declared resources are present.
- Confirm that a newly added or advanced package resolves its auxiliary files from `import.meta.url`; a pointer-loaded extension must still start its own workers and scripts.
- Run `npm run validate` at completion.
