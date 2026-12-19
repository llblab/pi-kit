import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
const readme = await readFile(new URL("README.md", root), "utf8");
const expectedPackages = [
  "@llblab/pi-actors",
  "@llblab/pi-clean-room",
  "@llblab/pi-codex-usage",
  "@llblab/pi-grow-loop",
  "@llblab/pi-state-flow",
  "@llblab/pi-telegram",
  "@llblab/skills",
];
const expected = manifest.dependencies;
const expectedExtensions = [
  "./extensions/pi-actors/index.js",
  "./extensions/pi-clean-room/index.ts",
  "./extensions/pi-codex-usage/index.ts",
  "./extensions/pi-grow-loop/index.js",
  "./extensions/pi-state-flow/index.js",
  "./extensions/pi-telegram/index.js",
];
/** Exact bundled entrypoint each pointer must re-export. */
const pointerTargets = {
  "./extensions/pi-actors/index.js": "node_modules/@llblab/pi-actors/dist/pi-actors/index.js",
  "./extensions/pi-clean-room/index.ts": "node_modules/@llblab/pi-clean-room/index.ts",
  "./extensions/pi-codex-usage/index.ts": "node_modules/@llblab/pi-codex-usage/index.ts",
  "./extensions/pi-grow-loop/index.js": "node_modules/@llblab/pi-grow-loop/dist/pi-grow-loop/index.js",
  "./extensions/pi-state-flow/index.js": "node_modules/@llblab/pi-state-flow/dist/pi-state-flow/index.js",
  "./extensions/pi-telegram/index.js": "node_modules/@llblab/pi-telegram/dist/pi-telegram/index.js",
};
const expectedSkills = [
  "./node_modules/@llblab/pi-actors/dist/skills",
  "./node_modules/@llblab/pi-grow-loop/dist/skills",
  "./node_modules/@llblab/pi-state-flow/dist/skills",
  "./node_modules/@llblab/pi-telegram/dist/skills",
  "./node_modules/@llblab/skills/",
];

test("native Pi resources need no installer or lifecycle hook", () => {
  assert.equal(manifest.bin, undefined);
  for (const hook of ["preinstall", "install", "postinstall", "prepare"])
    assert.equal(manifest.scripts[hook], undefined);
});

test("looper is the only exposed prompt", async () => {
  assert.deepEqual(manifest.pi.prompts, ["./prompts/looper.md"]);
  assert.ok(manifest.files.includes("prompts/looper.md"));
  const grow = JSON.parse(await readFile(new URL("node_modules/@llblab/pi-grow-loop/package.json", root), "utf8"));
  assert.equal(grow.pi.prompts, undefined, "standalone Grow Loop must not expose another template");
  assert.deepEqual(await readdir(new URL("prompts/", root)), ["looper.md"]);
});

test("looper selects once, repeats the reviewed outcome and forwards the task", async () => {
  const source = await readFile(new URL("prompts/looper.md", root), "utf8");
  const header = /^---\nemoji: .+\ndescription: .+\n---\n\n/;
  assert.match(source, header);
  const order = "while-true(brain-storm, loop(grow, re-review, drying))";
  assert.ok(readme.includes("\n" + order + "\n"));
  assert.equal(source.replace(header, ""), "Load the outer Skill first. Follow commas left to right: finish each stage before loading the next Skill. Do not prefetch.\n\n" + order + "\n\n$ARGUMENTS\n");
});

test("package set and resource order are explicit", () => {
  assert.deepEqual(Object.keys(manifest.dependencies), expectedPackages);
  assert.deepEqual(manifest.bundledDependencies, expectedPackages);
  assert.deepEqual(manifest.bundleDependencies, expectedPackages);
  assert.deepEqual(manifest.pi.extensions, expectedExtensions);
  assert.deepEqual(manifest.pi.skills, expectedSkills);
});

test("pins are exact and the public inventory matches", () => {
  for (const [name, version] of Object.entries(expected)) {
    assert.match(version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
    const repository = `https://github.com/llblab/${name.split("/")[1]}`;
    assert.ok(readme.includes(`| [\`${name}\`](${repository}) | \`${version}\` |`));
  }
});

test("Pi host peers stay outside the kit lockfile", async () => {
  assert.equal(await readFile(new URL(".npmrc", root), "utf8"), "legacy-peer-deps=true\n");
  const lock = JSON.parse(await readFile(new URL("package-lock.json", root), "utf8"));
  for (const name of ["@earendil-works/pi-ai", "@earendil-works/pi-agent-core", "@earendil-works/pi-coding-agent", "@earendil-works/pi-tui", "typebox"]) {
    assert.equal(lock.packages[`node_modules/${name}`], undefined, `${name} is supplied by Pi, not the kit`);
  }
});

test("installed package versions and declared resources match", async () => {
  const declaredSkills = [];
  for (const [name, version] of Object.entries(expected)) {
    const installed = JSON.parse(await readFile(new URL(`node_modules/${name}/package.json`, root), "utf8"));
    assert.equal(installed.version, version, `${name} must resolve to its exact pin`);
    for (const resource of installed.pi?.skills ?? []) {
      declaredSkills.push(`./node_modules/${name}/${resource.replace(/^\.\//, "")}`);
    }
  }
  assert.deepEqual(manifest.pi.skills, declaredSkills);
  for (const resource of [...expectedExtensions, ...expectedSkills]) {
    const url = new URL(resource.replace(/^\.\//, ""), root);
    await assert.doesNotReject(readFileOrDirectory(url), `${resource} must exist`);
  }
});

test("every bundled extension pointer re-exports its exact bundled entrypoint", async () => {
  const installedExtensions = [];
  for (const name of Object.keys(expected)) {
    const installed = JSON.parse(await readFile(new URL(`node_modules/${name}/package.json`, root), "utf8"));
    for (const resource of installed.pi?.extensions ?? []) {
      installedExtensions.push(`node_modules/${name}/${resource.replace(/^\.\//, "")}`);
    }
  }
  // Every resource the pins declare has exactly one pointer, and every pointer has one pin resource.
  assert.deepEqual(
    Object.values(pointerTargets).sort(),
    installedExtensions.sort(),
  );
  for (const [pointer, target] of Object.entries(pointerTargets)) {
    const source = await readFile(new URL(pointer.replace(/^\.\//, ""), root), "utf8");
    const relative = `../../${target}`;
    assert.ok(
      source.includes(`export { default } from "${relative}";`),
      `${pointer} must re-export the default of ${target}`,
    );
    assert.ok(
      source.includes(`export * from "${relative}";`),
      `${pointer} must forward named exports of ${target}`,
    );
    // A pointer is a re-export only: it must not carry a second copy of package source.
    assert.equal(
      source.split("\n").filter((line) => line.startsWith("export ")).length,
      2,
      `${pointer} must hold exactly two re-export statements`,
    );
    await assert.doesNotReject(
      readFileOrDirectory(new URL(relative, new URL(pointer, root))),
      `${target} must exist for ${pointer}`,
    );
  }
});

test("shared Fast is an installed runtime library, not an extra Pi resource", async () => {
  const library = JSON.parse(await readFile(new URL("node_modules/@llblab/pi-command-fast/package.json", root), "utf8"));
  assert.equal(library.name, "@llblab/pi-command-fast");
  assert.equal(library.version, "0.1.0");
  assert.equal(library.pi, undefined);
  await assert.doesNotReject(readFile(new URL("node_modules/@llblab/pi-command-fast/dist/index.js", root)));
  assert.equal(manifest.pi.extensions.some(path => path.includes("pi-command-fast")), false);
  assert.ok(readme.includes("Pi 1.0.0+"));
});

test("the published pointer folder contains only declared extensions", async () => {
  const folders = await readdir(new URL("extensions/", root));
  assert.deepEqual(folders.sort(), expectedExtensions.map(path => path.split("/")[2]).sort());
  assert.ok(manifest.files.includes("extensions/"), "the kit must publish its pointer folder");
});

test("package banner is declared and present", async () => {
  assert.equal(manifest.pi.image, "https://raw.githubusercontent.com/llblab/pi-kit/main/banner.jpg");
  assert.ok(manifest.files.includes("banner.jpg"));
  await assert.doesNotReject(readFile(new URL("banner.jpg", root)));
});

test("the portable collection is Skill-only and its documented exclusion isolates one root", async () => {
  const pkg = JSON.parse(await readFile(new URL("node_modules/@llblab/skills/package.json", root), "utf8"));
  assert.deepEqual(pkg.pi?.extensions ?? [], []);
  assert.deepEqual(pkg.pi.skills, ["./"]);
  const portable = "./node_modules/@llblab/skills/";
  assert.deepEqual(manifest.pi.skills.filter(path => path.startsWith(portable)), [portable]);
  assert.ok(readme.includes(`"!${portable.slice(2)}**"`));
  for (const dir of pkg.files.filter(entry => entry.endsWith("/"))) {
    await readFile(new URL(portable + dir + "SKILL.md", root));
  }
});

test("the portable collection owns authoring and skill evolution", async () => {
  for (const dir of ["dist/skills", "vendor"]) {
    await assert.rejects(readFile(new URL(`node_modules/@llblab/pi-telegram/${dir}/semantic-atlas/SKILL.md`, root)), { code: "ENOENT" });
  }
  for (const [directory, name] of [
    ["skills/semantic-atlas", "semantic-atlas"],
    ["skills/skill-evolution", "skill-evolution"],
  ]) {
    const source = await readFile(new URL("node_modules/@llblab/" + directory + "/SKILL.md", root), "utf8");
    assert.equal(source.match(/^name: (.+)$/m)?.[1].trim(), name);
  }
});

async function readFileOrDirectory(url) {
  const { stat } = await import("node:fs/promises");
  return stat(url);
}
