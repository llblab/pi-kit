import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

export function validateCoherence(manifest, lock) {
  const names = Object.keys(manifest.dependencies);
  assert.ok(names.length > 0, "the kit must declare its package set");
  assert.deepEqual(manifest.bundledDependencies, names, "bundledDependencies must match dependencies in order");
  assert.deepEqual(manifest.bundleDependencies, names, "both npm bundle aliases must agree");
  assert.equal(lock.name, manifest.name);
  assert.equal(lock.version, manifest.version, "lockfile version must match the kit");
  assert.equal(lock.packages[""].version, manifest.version);
  assert.deepEqual(lock.packages[""].dependencies, manifest.dependencies);
  assert.deepEqual(lock.packages[""].bundleDependencies, names);
  for (const [name, version] of Object.entries(manifest.dependencies)) {
    assert.match(version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, `${name} must have an exact version`);
    assert.equal(lock.packages[`node_modules/${name}`]?.version, version, `${name} lock must match its pin`);
    assert.equal(lock.packages[`node_modules/${name}`]?.inBundle, true, `${name} must be bundled`);
  }
}

function compositionSkills(source, file) {
  const tokens = source?.match(/[a-z][a-z0-9-]*|\S/g) ?? [];
  let cursor = 0;
  const ids = [];
  function expression() {
    const id = tokens[cursor++];
    assert.match(id ?? "", /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, `${file}: expected Skill name in composition`);
    ids.push(id);
    if (tokens[cursor] !== "(") return;
    cursor++;
    expression();
    while (tokens[cursor] === ",") {
      cursor++;
      expression();
    }
    assert.equal(tokens[cursor++], ")", `${file}: expected ')' in composition`);
  }
  expression();
  assert.equal(cursor, tokens.length, `${file}: unexpected token in composition`);
  return ids;
}

export async function validatePack(manifest, inventory, root) {
  assert.equal(inventory.name, manifest.name);
  assert.equal(inventory.version, manifest.version);
  const paths = new Set(inventory.files.map(file => file.path));
  assert.ok(!paths.has("bin/pi-kit.mjs"), "unexpected legacy installer");
  const owners = new Map();
  for (const resource of manifest.pi.extensions) {
    assert.ok(paths.has(resource.replace(/^\.\//, "")), `packed extension pointer missing: ${resource}`);
  }
  for (const name of manifest.bundledDependencies) {
    const prefix = `node_modules/${name}/`;
    assert.ok(paths.has(`${prefix}package.json`), `packed package missing: ${name}`);
    const installed = JSON.parse(await readFile(resolve(root, prefix, "package.json"), "utf8"));
    assert.equal(installed.version, manifest.dependencies[name]);
    for (const resource of installed.pi?.extensions ?? []) {
      assert.ok(paths.has(`${prefix}${resource.replace(/^\.\//, "")}`), `packed entrypoint missing: ${name}/${resource}`);
    }
    console.log(`Packed ${name}@${installed.version}: manifest and declared resources present`);
  }
  for (const resource of manifest.pi.skills ?? []) {
    const directory = resource.replace(/^\.\//, "").replace(/\/$/, "");
    const entries = await readdir(resolve(root, directory), { recursive: true, withFileTypes: true });
    // Recipes, helpers and references must travel with the Skill, not just its frontmatter.
    for (const item of entries) {
      if (!item.isFile()) continue;
      const resourcePath = relative(root, resolve(item.parentPath, item.name)).split(sep).join("/");
      assert.ok(paths.has(resourcePath), `packed Skill resource missing: ${resourcePath}`);
    }
    const skills = entries.filter(entry => entry.isFile() && entry.name === "SKILL.md");
    assert.ok(skills.length, `installed Skills missing: ${directory}`);
    for (const entry of skills) {
      const file = resolve(entry.parentPath, entry.name);
      const path = relative(root, file).split(sep).join("/");
      assert.ok(paths.has(path), `packed Skill missing: ${path}`);
      // LLBLAB uses simple portable names; check the advertised ID, not just the directory.
      const header = (await readFile(file, "utf8")).split(/^---\s*$/m)[1];
      const id = header?.match(/^name:[ \t]*(['"]?)([a-z0-9-]+)\1[ \t]*\r?$/m)?.[2];
      assert.ok(id, `missing or unsupported Skill name: ${path}`);
      assert.ok(!owners.has(id), `duplicate Skill "${id}": ${owners.get(id)} and ${path}`);
      owners.set(id, path);
    }
  }
  const prompts = (manifest.pi.prompts ?? []).map(resource => resource.replace(/^\.\//, ""));
  assert.deepEqual([...paths].filter(file => file.startsWith("prompts/") || file.endsWith("/looper.md")).sort(), prompts.sort(),
    "packed prompts must match the declared files");
  for (const file of prompts) {
    const body = (await readFile(resolve(root, file), "utf8")).split("---\n\n")[1];
    assert.ok(body, "missing prompt body: " + file);
    const paragraphs = body.trim().split("\n\n");
    assert.equal(paragraphs.pop(), "$ARGUMENTS", file + ": missing task");
    for (const id of compositionSkills(paragraphs.pop(), file))
      assert.ok(owners.has(id), file + ": missing Skill " + id);
  }
  console.log(`Checked ${owners.size} unique Skill names`);
}

async function main() {
  const root = process.cwd();
  const manifest = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
  const lock = JSON.parse(await readFile(resolve(root, "package-lock.json"), "utf8"));
  validateCoherence(manifest, lock);
  if (process.argv.includes("--pack")) {
    const [inventory] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--ignore-scripts", "--json"], { cwd: root, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }));
    await validatePack(manifest, inventory, root);
    console.log(`Validated ${inventory.files.length} packed files for ${manifest.name}@${manifest.version}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
