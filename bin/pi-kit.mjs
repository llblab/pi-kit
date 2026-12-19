#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const kit = "npm:@llblab/pi-kit";
const exclude = "-dist/prompts/looper.md";
const source = entry => typeof entry === "string" ? entry : entry.source;

// Normalize known package identities for comparison only. Keep the original
// declaration, including transport, version and all unrelated resource filters.
function identity(entry) {
  const id = source(entry).trim().replace(/^(npm:|git:)\s+/, "$1");
  if (id.startsWith("npm:")) return id;
  if (!/^(?:git:|https?:\/\/|ssh:\/\/)/.test(id)) return;
  const repo = id.replace(/^git:(?!\/\/)/, "").replace(/^(?:https?|ssh|git):\/\//, "")
    .match(/^(?:git@)?github\.com[/:]llblab\/(pi-kit|pi-grow-loop)(?:\.git)?\/?(?:[@#].+)?$/i);
  if (repo) return "git:" + repo[1].toLowerCase();
}

function readSettings(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return {};
  if (!stat.isFile() || stat.nlink !== 1) throw Error("Expected a regular settings file without links");
  let value;
  try { value = JSON.parse(readFileSync(path, "utf8")); }
  catch { throw Error("Cannot read Pi settings as JSON"); }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      (value.packages !== undefined && !Array.isArray(value.packages)) || value.packages?.some(entry =>
        !entry || typeof source(entry) !== "string" || (entry.prompts !== undefined &&
        (!Array.isArray(entry.prompts) || entry.prompts.some(p => typeof p !== "string"))))) {
    throw Error("Invalid Pi package settings");
  }
  return value;
}

function checkTarget(dir, settings) {
  if (lstatSync(join(dir, "prompts", "looper.md"), { throwIfNoEntry: false })) {
    throw Error("Personal /looper found. Choose its owner in pi config first.");
  }
  for (const entry of settings.packages ?? []) {
    const id = identity(entry);
    if (id?.startsWith(kit + "@") || id === "git:pi-kit")
      throw Error("Existing Kit pin or Git source: use pi config rather than replacing it.");
    if (id === kit && (entry.prompts !== undefined || entry.autoload === false))
      throw Error("Existing Kit filter: choose the /looper owner in pi config first.");
  }
}

// Only the explicit installer invokes Pi. No package hooks or session-time writes.
export function install(dir, run) {
  const file = join(dir, "settings.json");
  checkTarget(dir, readSettings(file));
  run(["install", kit]);
  // Re-read Pi's persisted package entry under the same settings lock as Pi.
  const lock = file + ".lock";
  mkdirSync(lock, { mode: 0o700 });
  const temp = join(lock, "next.json");
  try {
    const settings = readSettings(file);
    checkTarget(dir, settings);
    if (!settings.packages?.some(entry => identity(entry) === kit))
      throw Error("Pi did not persist the expected Kit source; no filters changed.");
    let changed = false;
    settings.packages = settings.packages.map(entry => {
      const id = identity(entry);
      if (id !== "git:pi-grow-loop" && !/^npm:@llblab\/pi-grow-loop(?:@.+)?$/.test(id)) return entry;
      if (entry.prompts?.length === 0 || entry.prompts?.at(-1) === exclude ||
          (entry.autoload === false && !entry.prompts)) return entry;
      changed = true;
      return { ...(typeof entry === "string" ? { source: entry } : entry),
        prompts: [...(entry.prompts ?? []).filter(p => p !== exclude), exclude] };
    });
    if (!changed) return false;
    writeFileSync(temp, JSON.stringify(settings, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    renameSync(temp, file);
    return true;
  } finally {
    rmSync(temp, { force: true });
    rmdirSync(lock);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3 || process.argv[2] !== "install") throw Error("Usage: pi-kit install");
    const dir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
    const target = resolve(dir.replace(/^~(?=[/\\]|$)/, () => homedir()));
    const changed = install(target, args => execFileSync("pi", args, {
      stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, PI_CODING_AGENT_DIR: target },
    }));
    console.log(changed ? "Installed Kit /looper; excluded the standalone template." : "Installed Kit /looper.");
  } catch (error) {
    console.error("pi-kit:", error.message, "Check pi list and pi config before retrying.");
    process.exitCode = 1;
  }
}
