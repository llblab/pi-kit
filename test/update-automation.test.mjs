import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstat, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { acceptPreparedUpdate, applyPreparedUpdate, planUpdates, prepareUpdates, synchronizeChangelog, synchronizeReadme } from "../scripts/check-updates.mjs";
import { validateCoherence, validatePack } from "../scripts/validate.mjs";

const name = "@llblab/pi-example";
const manifest = {
  name: "@llblab/pi-kit", version: "0.35.4",
  dependencies: { [name]: "0.2.3" },
  bundledDependencies: [name], bundleDependencies: [name],
  pi: { extensions: ["./extensions/pi-example/index.js"], skills: [`./node_modules/${name}/dist/skills`] },
};
const lock = {
  name: manifest.name, version: manifest.version,
  packages: {
    "": { version: manifest.version, dependencies: manifest.dependencies, bundleDependencies: [name] },
    [`node_modules/${name}`]: { version: "0.2.3", inBundle: true },
  },
};
const readme = `| [\`${name}\`](https://github.com/llblab/pi-example) | \`0.2.3\` | Example |\nhttps://github.com/llblab/pi-example/blob/v0.2.3/docs/usage.md\n`;

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "pi-kit-updates-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [file, contents] of Object.entries({
    "package.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "package-lock.json": `${JSON.stringify(lock, null, 2)}\n`,
    "README.md": readme,
    "CHANGELOG.md": "# Changelog\n\nAll notable changes to `@llblab/pi-kit` are documented here.\n\n## 0.35.4: Existing release\n\n- Existing outcome.\n",
  })) await writeFile(join(root, file), contents);
  return root;
}

const options = root => ({ root, lookup: async () => "0.2.4", date: "2026-01-02" });

test("automatic cohorts bump the kit once at the highest direct upgrade level", () => {
  assert.equal(planUpdates(manifest, { [name]: "0.2.4" }).version, "0.35.5");
  assert.equal(planUpdates(manifest, { [name]: "0.3.0" }).version, "0.36.0");
  const skills = "@llblab/skills";
  const cohort = { ...manifest, dependencies: { ...manifest.dependencies, [skills]: "1.15.0" } };
  const plan = planUpdates(cohort, { [name]: "0.2.4", [skills]: "1.16.0" });
  assert.equal(plan.version, "0.36.0");
  assert.equal(plan.updates.length, 2);
  const major = planUpdates(cohort, { [name]: "2.1.0", [skills]: "3.0.0" });
  assert.deepEqual(major, {
    updates: [{ name, from: "0.2.3", to: "2.1.0" }, { name: skills, from: "1.15.0", to: "3.0.0" }],
    skipped: [],
    version: "1.0.0",
  });
  const afterFirstMajor = { ...cohort, version: "1.4.8", dependencies: { ...cohort.dependencies, [name]: "2.1.0" } };
  assert.equal(planUpdates(afterFirstMajor, { [name]: "3.0.0", [skills]: "1.16.0" }).version, "2.0.0");
  const lowerMajor = planUpdates(afterFirstMajor, { [name]: "1.99.99", [skills]: "1.15.0" });
  assert.equal(lowerMajor.version, "1.4.8");
  assert.deepEqual(lowerMajor.updates, []);
  for (const latest of ["0.2.3", "0.2.2", "0.1.9"]) assert.equal(planUpdates(manifest, { [name]: latest }).updates.length, 0);
  for (const latest of ["2.0.0-beta.1", "0.3.0-beta.1", "latest", "^0.3.0"]) {
    const skipped = planUpdates(manifest, { [name]: latest });
    assert.equal(skipped.updates.length, 0);
    assert.equal(skipped.version, manifest.version);
    assert.equal(skipped.skipped.length, 1);
  }
  assert.throws(() => planUpdates({ ...manifest, dependencies: { [name]: "^0.2.3" } }, { [name]: "0.3.0" }), /stable exact pin/);
});

test("README synchronization is surgical and refuses missing or duplicate inventory rows", () => {
  const updates = [{ name, from: "0.2.3", to: "0.2.4" }];
  const updated = synchronizeReadme(readme, updates);
  assert.ok(updated.includes("| `0.2.4` | Example |"));
  assert.ok(updated.includes("/blob/v0.2.4/docs/usage.md"));
  assert.throws(() => synchronizeReadme("No inventory", updates), /exactly one/);
  assert.throws(() => synchronizeReadme(readme + readme, updates), /exactly one/);
});

test("a new release carries Unreleased outcomes forward and respects the changelog budget", () => {
  const history = "# Changelog\n\nAll notable changes to `@llblab/pi-kit` are documented here.\n\n## Unreleased\n\n- Pending delivery.\n\n## 0.35.4: Existing release\n\n- Old outcome.\n";
  const plan = planUpdates(manifest, { [name]: "0.2.4" });
  const next = synchronizeChangelog(history, plan, "2026-01-02");
  assert.ok(!next.includes("## Unreleased"));
  assert.ok(next.indexOf("## 0.35.5:") < next.indexOf("- Pending delivery."));
  assert.ok(next.includes("## 0.35.4: Existing release\n\n- Old outcome."));
  assert.throws(() => synchronizeChangelog(history.replace("- Pending delivery.", "- " + "x".repeat(512)), plan, "2026-01-02"), /changelog budget/);
  assert.throws(() => synchronizeChangelog(history.replace("- Pending delivery.", "- Outcome.\n".repeat(7)), plan, "2026-01-02"), /changelog budget/);
});

test("plan-only and no-update runs leave every tracked artifact untouched and run no installs", async t => {
  const root = await fixture(t);
  const files = ["package.json", "package-lock.json", "README.md", "CHANGELOG.md"];
  const before = await Promise.all(files.map(file => readFile(join(root, file), "utf8")));
  for (const settings of [{ planOnly: true }, { lookup: async () => "0.2.3" }]) {
    const result = await prepareUpdates({ ...options(root), ...settings, run: () => assert.fail("must not install") });
    assert.equal(result.validated, false);
  }
  assert.deepEqual(await Promise.all(files.map(file => readFile(join(root, file), "utf8"))), before);
});

test("a prepared update has the complete coherent diff only after install, clean install and validation", async t => {
  const root = await fixture(t);
  const commands = [];
  const result = await prepareUpdates({ ...options(root), run: async (command, args) => {
    commands.push([command, ...args]);
    if (args[0] !== "install") return;
    const updated = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    const regenerated = structuredClone(lock);
    regenerated.version = updated.version;
    regenerated.packages[""].version = updated.version;
    regenerated.packages[""].dependencies = updated.dependencies;
    regenerated.packages[`node_modules/${name}`].version = updated.dependencies[name];
    await writeFile(join(root, "package-lock.json"), `${JSON.stringify(regenerated, null, 2)}\n`);
    validateCoherence(updated, regenerated);
  } });
  assert.deepEqual(commands, [["npm", "install", "--ignore-scripts", "--bin-links=false"], ["npm", "ci", "--ignore-scripts", "--bin-links=false"], ["npm", "run", "validate"]]);
  assert.equal(result.validated, true);
  const updated = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.equal(updated.version, "0.35.5");
  assert.equal(updated.dependencies[name], "0.2.4");
  assert.deepEqual(updated.bundledDependencies, updated.bundleDependencies);
  assert.ok((await readFile(join(root, "README.md"), "utf8")).includes("`0.2.4`"));
  assert.ok((await readFile(join(root, "CHANGELOG.md"), "utf8")).includes("## 0.35.5:"));
  assert.match(result.body, /0\.2\.3` → `0\.2\.4/);
  assert.match(result.body, /releases\/tag\/v0\.2\.4/);
  assert.match(result.body, /npm run validate.*passed/);
  assert.match(result.body, /Why a custom updater, not Dependabot/);
  assert.match(result.body, /No PR or manual approval is required/);
});

test("install or validation failure never returns an applicable update", async t => {
  for (const failure of ["install", "ci", "run"]) {
    const root = await fixture(t);
    const commands = [];
    await assert.rejects(prepareUpdates({ ...options(root), run: (command, args) => {
      commands.push(args[0]);
      if (args[0] === failure) throw new Error(`failed ${failure}`);
    } }), new RegExp(`failed ${failure}`));
    assert.equal(commands.at(-1), failure);
  }
});

async function preparedFixture(t, { version = "0.35.5", pin = "0.2.4" } = {}) {
  const root = await fixture(t);
  const source = join(root, "prepared");
  await mkdir(source);
  const candidate = structuredClone(manifest);
  candidate.version = version;
  candidate.dependencies[name] = pin;
  const candidateLock = structuredClone(lock);
  candidateLock.version = candidate.version;
  candidateLock.packages[""].version = candidate.version;
  candidateLock.packages[""].dependencies = candidate.dependencies;
  candidateLock.packages[`node_modules/${name}`].version = pin;
  const plan = planUpdates(manifest, candidate.dependencies);
  for (const [file, text] of Object.entries({
    "package.json": JSON.stringify(candidate),
    "package-lock.json": JSON.stringify(candidateLock),
    "README.md": synchronizeReadme(readme, plan.updates),
    "CHANGELOG.md": synchronizeChangelog(await readFile(join(root, "CHANGELOG.md"), "utf8"), plan, "2026-01-02"),
  })) await writeFile(join(source, file), text);
  return { root, source };
}

async function writerFixture(t) {
  const { root, source } = await preparedFixture(t);
  const remote = await mkdtemp(join(tmpdir(), "pi-kit-main-"));
  t.after(() => rm(remote, { recursive: true, force: true }));
  execFileSync("git", ["init", "--bare", "--initial-branch=main", remote], { stdio: "pipe" });
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
  git("init", "--initial-branch=main");
  git("add", "--", "package.json", "package-lock.json", "README.md", "CHANGELOG.md");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "Baseline");
  git("remote", "add", "origin", remote);
  git("push", "--set-upstream", "origin", "main");
  return { root, source, remote, git };
}

test("the direct writer commits exactly the accepted four files and normally pushes main", async t => {
  const { root, source, remote, git } = await writerFixture(t);
  const base = git("rev-parse", "HEAD");
  const result = await applyPreparedUpdate({ root, source });
  assert.equal(result.commit, git("rev-parse", "HEAD"));
  assert.equal(git("--git-dir", remote, "rev-parse", "refs/heads/main"), result.commit);
  assert.equal(git("rev-parse", "HEAD^"), base);
  assert.deepEqual(git("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD").split("\n"), ["CHANGELOG.md", "README.md", "package-lock.json", "package.json"]);
  assert.equal(git("log", "-1", "--format=%an"), "github-actions[bot]");
  assert.equal(git("status", "--porcelain", "--untracked-files=no"), "");
});

test("a main update before intake rejects the stale artifact before writing any tracked file", async t => {
  const { root, source, remote, git } = await writerFixture(t);
  const base = git("rev-parse", "HEAD");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "--allow-empty", "-m", "New main tip");
  const advanced = git("rev-parse", "HEAD");
  git("push", "origin", "HEAD:refs/heads/main");
  git("checkout", "--detach", base);
  await assert.rejects(applyPreparedUpdate({ root, source }), /main changed/);
  assert.equal(git("rev-parse", "HEAD"), base);
  assert.equal(git("--git-dir", remote, "rev-parse", "refs/heads/main"), advanced);
  assert.equal(git("status", "--porcelain", "--untracked-files=no"), "");
});

test("a main update racing the push is never forced over or rebased", async t => {
  const { root, source, remote, git } = await writerFixture(t);
  const base = git("rev-parse", "HEAD");
  let competingCommit;
  await assert.rejects(applyPreparedUpdate({ root, source, git: (...args) => {
    if (args[0] === "push") {
      assert.deepEqual(args, ["push", "origin", "HEAD:refs/heads/main"]);
      competingCommit = git("--git-dir", remote, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit-tree", `${base}^{tree}`, "-p", base, "-m", "Concurrent main tip");
      git("--git-dir", remote, "update-ref", "refs/heads/main", competingCommit, base);
    }
    return git(...args);
  } }), /rejected|fetch first|non-fast-forward|failed to push/);
  assert.equal(git("--git-dir", remote, "rev-parse", "refs/heads/main"), competingCommit);
});

test("dirty checkouts and unsafe artifacts never become direct main commits", async t => {
  for (const unsafeArtifact of [false, true]) {
    const { root, source, remote, git } = await writerFixture(t);
    const base = git("rev-parse", "HEAD");
    if (unsafeArtifact) await writeFile(join(source, "untrusted.sh"), "not accepted");
    else await writeFile(join(root, "README.md"), "pre-existing tracked work");
    await assert.rejects(applyPreparedUpdate({ root, source }));
    assert.equal(git("rev-parse", "HEAD"), base);
    assert.equal(git("--git-dir", remote, "rev-parse", "refs/heads/main"), base);
    if (unsafeArtifact) assert.equal(git("status", "--porcelain", "--untracked-files=no"), "");
  }
});

test("the fresh privileged runner accepts only prepared data and regenerates the update report", async t => {
  const { root, source } = await preparedFixture(t);
  const result = await acceptPreparedUpdate({ root, source });
  assert.equal(result.date, "2026-01-02");
  assert.equal(result.version, "0.35.5");
  assert.match(result.body, /0\.2\.3` → `0\.2\.4/);
  validateCoherence(JSON.parse(await readFile(join(root, "package.json"))), JSON.parse(await readFile(join(root, "package-lock.json"))));
});

test("artifact intake accepts a stable major only with the matching kit bump", async t => {
  const pin = "2.1.0";
  const wrong = await preparedFixture(t, { version: "0.36.0", pin });
  const before = await readFile(join(wrong.root, "package.json"), "utf8");
  await assert.rejects(acceptPreparedUpdate(wrong), /prepared kit bump must match the cohort/);
  assert.equal(await readFile(join(wrong.root, "package.json"), "utf8"), before);

  const right = await preparedFixture(t, { version: "1.0.0", pin });
  const result = await acceptPreparedUpdate(right);
  assert.equal(result.version, "1.0.0");
  assert.deepEqual(result.updates, [{ name, from: "0.2.3", to: pin }]);
  const installed = JSON.parse(await readFile(join(right.root, "package.json")));
  assert.equal(installed.dependencies[name], pin);
  assert.deepEqual(installed.pi, manifest.pi);
});

test("artifact intake rejects extra paths, symlinks, executable manifest changes and prose tampering before any write", async t => {
  const mutations = [
    async source => writeFile(join(source, "extra.sh"), "untrusted"),
    async source => { await rm(join(source, "README.md")); await symlink(join(source, "package.json"), join(source, "README.md")); },
    async source => {
      const file = join(source, "package.json");
      const value = JSON.parse(await readFile(file));
      value.scripts = { prepare: "untrusted" };
      await writeFile(file, JSON.stringify(value));
    },
    async source => {
      const file = join(source, "package.json");
      const value = JSON.parse(await readFile(file));
      value.pi.extensions = ["./untrusted.js"];
      await writeFile(file, JSON.stringify(value));
    },
    async source => writeFile(join(source, "README.md"), "Unexpected instructions"),
    async source => writeFile(join(source, "CHANGELOG.md"), "Unexpected history"),
  ];
  for (const mutate of mutations) {
    const { root, source } = await preparedFixture(t);
    const before = await readFile(join(root, "package.json"), "utf8");
    await mutate(source);
    await assert.rejects(acceptPreparedUpdate({ root, source }));
    assert.equal(await readFile(join(root, "package.json"), "utf8"), before);
  }
});

test("artifact intake rejects a coherent mixed upgrade/downgrade even when its report hides the rollback", async t => {
  const { root, source } = await preparedFixture(t);
  const other = "@llblab/skills";
  for (const [directory, version] of [[root, "1.15.0"], [source, "1.14.0"]]) {
    const pkg = JSON.parse(await readFile(join(directory, "package.json")));
    pkg.dependencies[other] = version;
    pkg.bundledDependencies.push(other);
    pkg.bundleDependencies.push(other);
    const pkgLock = JSON.parse(await readFile(join(directory, "package-lock.json")));
    pkgLock.packages[""].dependencies = pkg.dependencies;
    pkgLock.packages[""].bundleDependencies.push(other);
    pkgLock.packages[`node_modules/${other}`] = { version, inBundle: true };
    await writeFile(join(directory, "package.json"), JSON.stringify(pkg));
    await writeFile(join(directory, "package-lock.json"), JSON.stringify(pkgLock));
    const inventory = await readFile(join(directory, "README.md"), "utf8");
    await writeFile(join(directory, "README.md"), `${inventory}| [\`${other}\`](https://github.com/llblab/skills) | \`1.15.0\` | Skills |\n`);
    validateCoherence(pkg, pkgLock);
  }
  const files = ["package.json", "package-lock.json", "README.md", "CHANGELOG.md"];
  const before = await Promise.all(files.map(file => readFile(join(root, file), "utf8")));
  await assert.rejects(acceptPreparedUpdate({ root, source }), /only the reported upgrades/);
  assert.deepEqual(await Promise.all(files.map(file => readFile(join(root, file), "utf8"))), before);
});

test("dependency node/npm bins cannot shadow validation commands when install and ci disable binary links", async t => {
  const root = await fixture(t);
  const hostile = join(root, "hostile");
  await mkdir(hostile);
  await writeFile(join(hostile, "package.json"), JSON.stringify({ name: "shadow-bins", version: "1.0.0", bin: { node: "shadow.sh", npm: "shadow.sh" } }));
  await writeFile(join(hostile, "shadow.sh"), "#!/bin/sh\necho dependency-bin-executed >&2\nexit 99\n");
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "bin-isolation-fixture", version: "1.0.0", scripts: { probe: "node -p process.execPath" }, dependencies: { "shadow-bins": "file:./hostile" } }));
  for (const command of ["install", "ci"]) {
    execFileSync("npm", [command, "--ignore-scripts", "--bin-links=false", "--no-audit", "--no-fund", "--offline"], { cwd: root, stdio: "pipe" });
    for (const binary of ["node", "npm"]) await assert.rejects(lstat(join(root, "node_modules", ".bin", binary)), { code: "ENOENT" });
    const executable = execFileSync("npm", ["run", "probe", "--silent"], { cwd: root, encoding: "utf8" }).trim();
    assert.equal(executable, process.execPath);
  }
});

test("read-only preparation and a fresh data-only writer explicitly dispatch publication without PRs", async () => {
  const workflow = await readFile(new URL("../.github/workflows/update-pi-kit-deps.yml", import.meta.url), "utf8");
  const [preparation, writer] = workflow.split("\n  apply-update:\n");
  assert.ok(writer, "main writing must be a separate job");
  assert.match(preparation, /permissions:\n      contents: read/);
  assert.ok(!preparation.includes("secrets."));
  assert.ok(!preparation.includes("contents: write"));
  assert.match(writer, /needs: prepare/);
  assert.match(writer, /if: \$\{\{ !inputs\.dry_run \}\}/);
  assert.match(writer, /contents: write\n      actions: write/);
  assert.ok(writer.includes("ref: ${{ github.sha }}"));
  assert.match(writer, /actions\/download-artifact/);
  assert.match(writer, /--apply-prepared/);
  assert.match(writer, /gh workflow run publish-pi-kit\.yml --ref main -f expected_commit=/);
  assert.ok(!/run:.*npm |run:.*npm$/.test(writer));
  for (const forbidden of ["create-pull-request", "pull-requests: write", "gh pr ", "PI_KIT_PAT", "--force"]) assert.ok(!workflow.includes(forbidden));
});

test("coherence rejects ranges, bundle omissions, lock drift and wrong kit versions", () => {
  validateCoherence(manifest, lock);
  for (const mutate of [
    value => { value.dependencies[name] = "^0.2.3"; },
    value => { value.bundledDependencies = []; },
    value => { value.bundleDependencies = []; },
    value => { value.version = "0.35.5"; },
  ]) {
    const changed = structuredClone(manifest);
    mutate(changed);
    assert.throws(() => validateCoherence(changed, lock));
  }
  const changedLock = structuredClone(lock);
  changedLock.packages[`node_modules/${name}`].version = "0.2.4";
  assert.throws(() => validateCoherence(manifest, changedLock));
});

test("packed inventory must contain every bundled manifest, pointer and declared extension/Skill", async t => {
  const root = await fixture(t);
  const installed = join(root, "node_modules", name);
  await mkdir(installed, { recursive: true });
  await writeFile(join(installed, "package.json"), JSON.stringify({ version: "0.2.3", pi: { extensions: ["./dist/index.js"], skills: ["./dist/skills"] } }));
  async function addSkill(directory, id) {
    const path = `node_modules/${name}/dist/skills/${directory}`;
    await mkdir(join(root, path), { recursive: true });
    const file = `${path}/SKILL.md`;
    await writeFile(join(root, file), `---\nname: ${id}\ndescription: Test\n---\n`);
    return file;
  }
  const paths = ["extensions/pi-example/index.js", `node_modules/${name}/package.json`, `node_modules/${name}/dist/index.js`,
    await addSkill("example", "example"), await addSkill("worker", "worker")];
  const recipe = `node_modules/${name}/dist/skills/example/recipes/check.json`;
  await mkdir(join(installed, "dist/skills/example/recipes"));
  await writeFile(join(root, recipe), "{}");
  paths.push(recipe);
  const inventory = files => ({ name: manifest.name, version: manifest.version, files: files.map(path => ({ path })) });
  await validatePack(manifest, inventory(paths), root);
  for (const missing of paths) await assert.rejects(validatePack(manifest, inventory(paths.filter(path => path !== missing)), root), /missing/);
  const prompt = "prompts/run.md";
  const withPrompt = { ...manifest, pi: { ...manifest.pi, prompts: ["./" + prompt] } };
  await mkdir(join(root, "prompts"));
  await writeFile(join(root, prompt), "---\ndescription: Fixture\n---\n\nworker(example)\n\n$ARGUMENTS\n");
  const packed = inventory([...paths, prompt]);
  await validatePack(withPrompt, packed, root);
  await assert.rejects(validatePack(withPrompt, inventory(paths), root), /packed prompts/);
  await assert.rejects(validatePack(manifest, packed, root), /packed prompts/);
  const duplicatePrompt = inventory([...paths, prompt, "node_modules/@llblab/pi-grow-loop/dist/prompts/looper.md"]);
  await assert.rejects(validatePack(withPrompt, duplicatePrompt, root), /packed prompts/);
  await writeFile(join(root, prompt), "---\ndescription: Fixture\n---\n\nLoad in order.\n\nworker(example, worker)\n\n$ARGUMENTS\n");
  await validatePack(withPrompt, packed, root);
  await writeFile(join(root, prompt), "---\ndescription: Fixture\n---\n\nLoad in order.\n\nworker(example, unknown)\n\n$ARGUMENTS\n");
  await assert.rejects(validatePack(withPrompt, packed, root), /missing Skill unknown/);

  const duplicate = await addSkill("another/example", "example");
  await assert.rejects(validatePack(manifest, inventory([...paths, duplicate]), root), /duplicate Skill.*example/);
});
