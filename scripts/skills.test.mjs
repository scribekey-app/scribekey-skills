import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function catalogue(t) {
  const cwd = mkdtempSync(join(tmpdir(), "skills-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const write = (path, text) => writeFileSync(join(cwd, path), text);
  const cli = (...args) => spawnSync(process.execPath, ["scripts/skills.mjs", ...args], { cwd, encoding: "utf8" });
  const skill = (name, version) => {
    mkdirSync(join(cwd, "skills", name, "references"), { recursive: true });
    mkdirSync(join(cwd, "examples", name, "one"), { recursive: true });
    write(`skills/${name}/SKILL.md`, `---
name: ${name}
description: Test skill
license: Apache-2.0
metadata:
  scribekey-discovery-categories: writing
  scribekey-actions: rewrite
  version: "${version}"
---
Write a list.
`);
    write(`examples/${name}/one/input.txt`, "bread and milk");
    write(`examples/${name}/one/output.txt`, "- bread\n- milk");
  };

  git("init", "-q");
  for (const file of ["scripts/skills.mjs", "schema/skill-frontmatter.schema.json"]) {
    mkdirSync(join(cwd, file, ".."), { recursive: true });
    copyFileSync(new URL("../" + file, import.meta.url), join(cwd, file));
  }
  skill("first", "1.0.0");
  return { cwd, git, write, cli, skill };
}

test("the editor schemas declare the registered Draft 7 dialect", () => {
  for (const file of ["skill-frontmatter", "index"]) {
    const schema = JSON.parse(readFileSync(new URL(`../schema/${file}.schema.json`, import.meta.url), "utf8"));
    assert.equal(schema.$schema, "http://json-schema.org/draft-07/schema#");
  }
});

test("optional Agent Skills compatibility text has 1 to 500 characters", (t) => {
  const { cwd, cli, write } = catalogue(t);
  const path = "skills/first/SKILL.md";
  const original = readFileSync(join(cwd, path), "utf8");
  for (const length of [0, 1, 500, 501]) {
    write(path, original.replace("metadata:", `compatibility: "${"🎙".repeat(length)}"\nmetadata:`));
    const result = cli("build");
    assert.equal(result.status, length === 0 || length > 500 ? 1 : 0, result.stderr);
    if (result.status) assert.match(result.stderr, /compatibility/);
  }
});

test("Make settings must resolve to valid choices, defaults and presets", (t) => {
  const { cwd, cli, write } = catalogue(t);
  const path = "skills/first/SKILL.md";
  const settings = "skills/first/assets/options.json";
  mkdirSync(join(cwd, "skills/first/assets"));
  write(path, readFileSync(join(cwd, path), "utf8").replace("scribekey-actions: rewrite",
    "scribekey-actions: make\n  scribekey-inputs: assets/options.json"));
  const reject = (pattern) => {
    const result = cli("build");
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, pattern);
  };
  reject(/assets\/options.json/);
  write(settings, "{");
  reject(/JSON/);
  const properties = {
    length: { type: "string", enum: ["Brief", "Full"], default: "Brief" },
    actions: { type: "boolean", default: false },
    focus: { type: "string", maxLength: 10 },
  };
  const preset = { title: "Short", values: { length: "Brief", actions: true } };
  const schema = { type: "object", properties, "x-scribekey-presets": [preset] };
  write(settings, JSON.stringify(schema));
  assert.equal(cli("build").status, 0);
  for (const [changes, pattern] of [
    [{ required: ["missing"] }, /required/],
    [{ additionalProperties: true }, /additionalProperties/],
    [{ properties: { length: { ...properties.length, default: "Medium" } } }, /length\.default/],
    [{ properties: { length: { type: "string", enum: [] } } }, /length\.enum/],
    [{ "x-scribekey-presets": [preset, preset] }, /unique title/],
    [{ "x-scribekey-presets": [{ ...preset, values: { actions: "false" } }] }, /Short\.actions/],
    [{ "x-scribekey-presets": [{ ...preset, values: { missing: true } }] }, /Short\.missing/],
    [{ "x-scribekey-presets": [{ ...preset, values: { focus: "longer than ten" } }] }, /Short\.focus/],
  ]) {
    write(settings, JSON.stringify({ ...schema, ...changes }));
    reject(pattern);
  }
});

test("only changed, published skills need a version bump", (t) => {
  const { cwd, git, write, cli, skill } = catalogue(t);
  const reference = "skills/first/references/file with spaces.md";
  write(reference, "original");
  write(".gitignore", "*.local\n");
  git("add", ".");
  const base = git("write-tree");
  const check = (needsBump) => {
    const build = cli("build");
    assert.equal(build.status, 0, build.stderr);
    const result = cli("check", "--base", base);
    assert.equal(result.status, needsBump ? 1 : 0, result.stderr);
    if (needsBump) assert.match(result.stderr, /skills\/first: .*bump it above 1\.0\.0/);
  };

  skill("second", "1.0.0");
  write("examples/first/one/input.txt", "change example only");
  write("skills/first/references/private.local", "ignored");
  check(false);
  write("skills/first/references/new.md", "new");
  check(true);
  rmSync(join(cwd, "skills/first/references/new.md"));
  write(reference, "edited");
  check(true);
  git("rm", "-f", reference);
  check(true);
  skill("first", "1.0.1");
  check(false);
  const index = JSON.parse(readFileSync(join(cwd, "index.json"), "utf8"));
  assert.equal(index.skills[0].url, "skills/first/SKILL.md");
});
