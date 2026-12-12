import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("only changed, published skills need a version bump", (t) => {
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
