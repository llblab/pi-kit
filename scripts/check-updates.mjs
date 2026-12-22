import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFile, lstat, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { validateCoherence } from "./validate.mjs";
import { verifyUpdateProvenance } from "./verify-update-provenance.mjs";

const preparedFiles = ["package.json", "package-lock.json", "README.md", "CHANGELOG.md"];

function stableVersion(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return null;
  return version.split(".").map(Number);
}

export function planUpdates(manifest, candidates) {
  const updates = [];
  const skipped = [];
  let bump = 2;
  for (const [name, from] of Object.entries(manifest.dependencies)) {
    if (!/^@llblab\/[a-z0-9-]+$/.test(name)) throw new Error(`Unexpected package owner: ${name}`);
    const current = stableVersion(from);
    const to = candidates[name];
    const next = stableVersion(to);
    if (!current) throw new Error(`Automatic updates require a stable exact pin: ${name}@${from}`);
    if (!next) {
      skipped.push(`${name}: latest ${to} is not a stable exact version; review manually.`);
      continue;
    }
    const difference = next.findIndex((part, index) => part !== current[index]);
    if (difference < 0 || next[difference] < current[difference]) continue;
    bump = Math.min(bump, difference);
    updates.push({ name, from, to });
  }
  const version = stableVersion(manifest.version);
  if (!version) throw new Error(`The kit must have a stable exact version: ${manifest.version}`);
  if (!updates.length) return { updates, skipped, version: manifest.version };
  version[bump]++;
  version.fill(0, bump + 1);
  return { updates, skipped, version: version.join(".") };
}

export function synchronizeReadme(readme, updates) {
  for (const { name, from, to } of updates) {
    const repository = `https://github.com/llblab/${name.split("/")[1]}`;
    const cell = `| [\`${name}\`](${repository}) | \`${from}\` |`;
    if (readme.split(cell).length !== 2) throw new Error(`Expected exactly one README inventory row for ${name}@${from}`);
    readme = readme.replace(cell, `| [\`${name}\`](${repository}) | \`${to}\` |`);
    readme = readme.replaceAll(`${repository}/blob/v${from}/`, `${repository}/blob/v${to}/`);
  }
  return readme;
}

export function synchronizeChangelog(changelog, plan, date) {
  const heading = "All notable changes to `@llblab/pi-kit` are documented here.\n";
  if (!changelog.includes(heading)) throw new Error("Unrecognized CHANGELOG.md structure");
  const unreleased = changelog.match(/^## Unreleased\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
  const pending = unreleased?.[1].trim() ?? "";
  const summary = plan.updates.map(({ name, from, to }) => `\`${name}\` ${from} → ${to}`).join("; ");
  const notes = [
    pending,
    `- \`Exact pins\`: ${summary}.`,
    "- `Packaging`: Synchronizes the lockfile, bundle aliases and README inventory. Package membership and resource order remain unchanged; packed validation does not certify extension safety or installed-client behavior.",
  ].filter(Boolean).join("\n");
  const bullets = notes.split("\n").filter(line => line.startsWith("- "));
  if (bullets.length > 8 || bullets.some(line => line.length > 512)) throw new Error("Release notes exceed the changelog budget; prepare this cohort manually");
  const release = `\n## ${plan.version}: Bundled Package Updates (${date})\n\n${notes}\n`;
  const history = unreleased ? changelog.replace(unreleased[0], "") : changelog;
  return history.replace(heading, `${heading}${release}`);
}

export function updateReport(plan, previousVersion, validated) {
  const packages = plan.updates.map(({ name, from, to }) => {
    const repository = `https://github.com/llblab/${name.split("/")[1]}`;
    return `| \`${name}\` | \`${from}\` → \`${to}\` | [Release](${repository}/releases/tag/v${to}) · [Compare](${repository}/compare/v${from}...v${to}) |`;
  });
  const status = validated ? "Prepared dependency update" : packages.length ? "Dependency update plan" : "No stable pin upgrades";
  return [
    `## ${status}`,
    "",
    ...(packages.length ? [
      `Kit: \`${previousVersion}\` → \`${plan.version}\`.`,
      "",
      "| Package | Exact pin | Upstream history |",
      "| --- | --- | --- |",
      ...packages,
      "",
      validated ? "Clean install, release provenance and `npm run validate` passed." : "Discovery only; installation and validation did not run.",
      "",
    ] : []),
    ...(plan.skipped.length ? ["### Manual follow-up", "", ...plan.skipped.map(item => `- ${item}`), ""] : []),
    "See [Update automation](https://github.com/llblab/pi-kit/blob/main/README.md#update-automation) for publication and security boundaries.",
    "",
  ].join("\n");
}

async function latestVersion(name) {
  const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`npm registry lookup failed for ${name}: HTTP ${response.status}`);
  const metadata = await response.json();
  if (metadata.name !== name || typeof metadata.version !== "string") throw new Error(`Invalid npm metadata for ${name}`);
  return metadata.version;
}

export async function prepareUpdates({ root = process.cwd(), lookup = latestVersion, run, planOnly = false, date = new Date().toISOString().slice(0, 10) } = {}) {
  const read = async file => readFile(resolve(root, file), "utf8");
  const manifest = JSON.parse(await read("package.json"));
  validateCoherence(manifest, JSON.parse(await read("package-lock.json")));
  const candidates = Object.fromEntries(await Promise.all(Object.keys(manifest.dependencies).map(async name => [name, await lookup(name)])));
  const plan = planUpdates(manifest, candidates);
  console.log(JSON.stringify(plan, null, 2));
  if (planOnly || !plan.updates.length) return { ...plan, validated: false, body: updateReport(plan, manifest.version, false) };
  const previousVersion = manifest.version;
  const readme = synchronizeReadme(await read("README.md"), plan.updates);
  const changelog = synchronizeChangelog(await read("CHANGELOG.md"), plan, date);
  manifest.version = plan.version;
  for (const { name, to } of plan.updates) manifest.dependencies[name] = to;
  await writeFile(resolve(root, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(resolve(root, "README.md"), readme);
  await writeFile(resolve(root, "CHANGELOG.md"), changelog);
  const execute = run ?? ((command, args, capture) => execFileSync(command, args, {
    cwd: root, encoding: "utf8", stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  }));
  await execute("npm", ["install", "--package-lock-only", "--ignore-scripts", "--bin-links=false"]);
  await execute("npm", ["ci", "--ignore-scripts", "--bin-links=false"]);
  const audit = await execute("npm", ["audit", "signatures", "--json", "--include-attestations", "--registry=https://registry.npmjs.org/"], true);
  verifyUpdateProvenance(plan.updates, JSON.parse(await read("package-lock.json")), JSON.parse(audit));
  await execute("npm", ["run", "validate"]);
  return { ...plan, validated: true, body: updateReport(plan, previousVersion, true) };
}

export async function acceptPreparedUpdate({ root = process.cwd(), source }) {
  assert.deepEqual((await readdir(source)).sort(), [...preparedFiles].sort(), "accept only the four declared update files");
  const contents = {};
  for (const file of preparedFiles) {
    const path = resolve(source, file);
    const info = await lstat(path);
    assert.ok(info.isFile() && !info.isSymbolicLink() && info.size <= 2 * 1024 * 1024, `invalid prepared file: ${file}`);
    contents[file] = await readFile(path, "utf8");
  }
  const base = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
  const candidate = JSON.parse(contents["package.json"]);
  validateCoherence(candidate, JSON.parse(contents["package-lock.json"]));
  assert.deepEqual(Object.keys(candidate.dependencies), Object.keys(base.dependencies), "package membership and order must not change");
  assert.deepEqual({ ...candidate, version: base.version, dependencies: base.dependencies, bundledDependencies: base.bundledDependencies, bundleDependencies: base.bundleDependencies }, base, "prepared manifests may change only the kit version and exact pins");
  const plan = planUpdates(base, candidate.dependencies);
  assert.ok(plan.updates.length > 0 && plan.skipped.length === 0, "prepared pins must be an allowed stable upgrade cohort");
  const expectedDependencies = { ...base.dependencies };
  for (const { name, to } of plan.updates) expectedDependencies[name] = to;
  assert.deepEqual(candidate.dependencies, expectedDependencies, "prepared pins must contain only the reported upgrades");
  assert.equal(candidate.version, plan.version, "prepared kit bump must match the cohort");
  const date = contents["CHANGELOG.md"].match(new RegExp(`^## ${plan.version.replaceAll(".", "\\.")}: Bundled Package Updates \\((\\d{4}-\\d{2}-\\d{2})\\)`, "m"))?.[1];
  assert.ok(date && new Date(date).toISOString().slice(0, 10) === date, "prepared release date must be an ISO day");
  assert.equal(contents["README.md"], synchronizeReadme(await readFile(resolve(root, "README.md"), "utf8"), plan.updates), "README changes must match the prepared inventory");
  assert.equal(contents["CHANGELOG.md"], synchronizeChangelog(await readFile(resolve(root, "CHANGELOG.md"), "utf8"), plan, date), "changelog changes must match the prepared cohort");
  // The privileged job handles data only: never install or execute anything from the artifact.
  for (const file of preparedFiles) await writeFile(resolve(root, file), contents[file]);
  return { ...plan, date };
}

export async function applyPreparedUpdate({ root = process.cwd(), source, git } = {}) {
  const invoke = git ?? ((...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim());
  assert.equal(invoke("status", "--porcelain", "--untracked-files=no"), "", "the writer checkout must have no tracked changes");
  const baseCommit = invoke("rev-parse", "HEAD");
  invoke("fetch", "origin", "main");
  assert.equal(invoke("rev-parse", "refs/remotes/origin/main"), baseCommit, "main changed; prepare again instead of overwriting newer work");
  const result = await acceptPreparedUpdate({ root, source });
  invoke("add", "--", ...preparedFiles);
  invoke("-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com", "commit", "-m", `chore(deps): bump pi-kit packages ${result.date}`);
  const commit = invoke("rev-parse", "HEAD");
  // A concurrent main update must reject the normal push; never force or rebase.
  invoke("push", "origin", "HEAD:refs/heads/main");
  return { ...result, commit };
}

async function main(args = process.argv.slice(2)) {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (args.length === 2 && args[0] === "--apply-prepared" && args[1]) {
    const { commit } = await applyPreparedUpdate({ source: args[1] });
    if (summary) await appendFile(summary, `Applied commit: \`${commit}\`. Publication is a separate workflow.\n`);
    return;
  }
  assert.ok(!args.length || (args.length === 1 && args[0] === "--plan"), "Usage: check-updates.mjs [--plan | --apply-prepared <path>]");
  const result = await prepareUpdates({ planOnly: args[0] === "--plan" });
  if (summary) await appendFile(summary, result.body);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${result.validated}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
