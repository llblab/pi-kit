import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { install } from "../bin/pi-kit.mjs";

const kit = "npm:@llblab/pi-kit";
const grow = "npm:@llblab/pi-grow-loop";
const exclude = "-dist/prompts/looper.md";
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "kit installer "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "settings.json");
  const read = () => existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const write = data => writeFileSync(file, JSON.stringify(data));
  const run = args => {
    assert.deepEqual(args, ["install", kit]);
    const data = read();
    data.packages ??= [];
    if (!data.packages.some(p => (p.source ?? p) === kit)) {
      data.packages.push(kit);
      write({ ...data, persistedByPi: true });
    }
  };
  return { dir, file, read, write, run };
}

test("fresh installation leaves Pi's settings alone", t => {
  const { dir, run, read } = fixture(t);
  assert.equal(install(dir, run), false);
  assert.deepEqual(read(), { packages: [kit], persistedByPi: true });
});

test("migrate only the standalone prompt, independent of order, pins and sibling filters", t => {
  const { dir, run, read, write, file } = fixture(t);
  const git = { source: "git:github.com/llblab/pi-grow-loop@v1.3.0", skills: [], prompts: ["*.md"] };
  const other = [grow + "-custom", "npm:@other/pi-grow-loop", "./custom", { source: grow, prompts: [] }];
  for (const packages of [[grow], [kit, grow], [grow, kit]]) {
    write({ packages, theme: "blue" });
    assert.equal(install(dir, run), true);
    assert.deepEqual(read().packages, (packages.includes(kit) ? packages : [...packages, kit])
      .map(p => p === grow ? { source: grow, prompts: [exclude] } : p));
    assert.equal(read().theme, "blue");
    const bytes = readFileSync(file);
    assert.equal(install(dir, run), false);
    assert.deepEqual(readFileSync(file), bytes);
  }
  write({ packages: [grow + "@1.3.0", git, ...other] });
  install(dir, run);
  assert.deepEqual(read(), { persistedByPi: true, packages: [
    { source: grow + "@1.3.0", prompts: [exclude] }, { ...git, prompts: ["*.md", exclude] }, ...other, kit,
  ] });
});

test("recognize supported Git URLs and put the exclusion after explicit opt-ins", t => {
  const { dir, run, read, write } = fixture(t);
  for (const source of ["https://github.com/llblab/pi-grow-loop.git", "git:git@github.com:llblab/pi-grow-loop.git@v1.3.0", "npm: @llblab/pi-grow-loop"]) {
    const entry = { source, autoload: false, prompts: [exclude, "+dist/prompts/looper.md"] };
    write({ packages: [entry] });
    assert.equal(install(dir, run), true);
    assert.deepEqual(read().packages[0], { ...entry, prompts: ["+dist/prompts/looper.md", exclude] });
    assert.equal(install(dir, run), false);
  }
});

test("do not replace personal templates, explicit Kit choices or malformed settings", t => {
  const { dir, file, write } = fixture(t);
  const never = () => assert.fail("must stop before invoking Pi");
  for (const entry of [kit + "@5.1.0", "npm: @llblab/pi-kit@5.0.0", "git:github.com/llblab/pi-kit", "git:https://github.com/llblab/pi-kit.git", { source: kit, prompts: [] }]) {
    write({ packages: [entry] });
    assert.throws(() => install(dir, never), /Existing Kit/);
  }
  writeFileSync(file, "{");
  assert.throws(() => install(dir, never), /JSON/);
  write({ packages: [grow] });
  mkdirSync(join(dir, "prompts"));
  const personal = join(dir, "prompts/looper.md");
  writeFileSync(personal, "my template");
  assert.throws(() => install(dir, never), /Personal/);
  assert.equal(readFileSync(personal, "utf8"), "my template");
});

test("failed or unconfirmed installs and a busy settings lock never suppress the basic prompt", t => {
  const { dir, file, read, write, run } = fixture(t);
  write({ packages: [grow] });
  assert.throws(() => install(dir, () => { throw Error("Pi failed"); }), /Pi failed/);
  assert.throws(() => install(dir, () => {}), /did not persist/);
  assert.deepEqual(read().packages, [grow]);
  mkdirSync(file + ".lock");
  assert.throws(() => install(dir, run), { code: "EEXIST" });
  assert.deepEqual(read().packages, [grow, kit]);
  assert.ok(existsSync(file + ".lock"));
});

test("linked settings are not replaced", { skip: process.platform === "win32" }, t => {
  const { dir, file, run } = fixture(t);
  const target = join(dir, "elsewhere");
  writeFileSync(target, "{}");
  symlinkSync(target, file);
  assert.throws(() => install(dir, run), /regular settings/);
  assert.equal(readFileSync(target, "utf8"), "{}");
});
