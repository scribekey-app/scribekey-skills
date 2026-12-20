#!/usr/bin/env node
// Validates every skill and builds index.json, the listing the ScribeKey app reads.
//
//   node scripts/skills.mjs check [--base <git ref>]   validate; fail if index.json is stale
//   node scripts/skills.mjs build                       rewrite index.json
//   node scripts/skills.mjs contract <app checkout>     compare with what the ScribeKey app reads
//
// No dependencies: the frontmatter accepted here is a deliberate subset of YAML (plain, quoted and
// folded `>-` scalars, one nested `metadata` map) that every Agent Skills client reads the same way.

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const REPO = "scribekey-app/scribekey-skills";
const BRANCH = "main";
const ROOT = new URL("..", import.meta.url).pathname;
const SKILLS_DIR = join(ROOT, "skills");
const INDEX = join(ROOT, "index.json");

// Limits the app enforces on import (enhancement/presets/SkillImport.kt and SkillPackage.kt).
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;
const MAX_BODY = 20000;
const MAX_FILES_CHARS = 200000;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const TOP_KEYS = new Set(["name", "description", "license", "compatibility", "metadata", "allowed-tools"]);
const SCRIBEKEY_KEYS = new Set([
  "scribekey-title",
  "scribekey-apps",
  "scribekey-categories",
  "scribekey-discovery-categories",
  "scribekey-suggested-fields",
  "scribekey-actions",
  "scribekey-presentation",
  "scribekey-output-format",
  "scribekey-inputs",
  "scribekey-requires",
  "scribekey-icon",
  "scribekey-writing-rules",
  "scribekey-long-text",
]);
// Kinds of app ScribeKey can find on a phone (AppCategory in enhancement/presets/SkillImport.kt).
const CATEGORIES = new Set(["email", "messaging"]);
const DISCOVERY_CATEGORIES = new Set(["writing", "search", "productivity", "developer-ai", "languages"]);
const SUGGESTED_FIELDS = new Set(["search"]);
const ACTIONS = new Set(["rewrite", "make"]);
// The schema editors read is the one list of these values; `contract` compares it with the app.
const FRONTMATTER = JSON.parse(readFileSync(join(ROOT, "schema/skill-frontmatter.schema.json"), "utf8"));
const SCHEMA = FRONTMATTER.definitions.metadata.properties;
const PRESENTATIONS = new Set(SCHEMA["scribekey-presentation"].enum);
const WRITING_RULES = new Set(SCHEMA["scribekey-writing-rules"].enum);
const LONG_TEXT = new Set(SCHEMA["scribekey-long-text"].enum);
const ICONS = new Set(SCHEMA["scribekey-icon"].enum);
// Keys only index.json carries: the app reads them from the listing, not from an installed SKILL.md.
const INDEX_ONLY_KEYS = new Set(["scribekey-discovery-categories"]);
const KEPT_FOLDERS = ["references/", "assets/"];
// Examples sit outside skills/, so the app never downloads them, sends them to a model, or sees a
// skill folder change and offers Update. Only index.json carries them, for the docs site.
const EXAMPLES_DIR = join(ROOT, "examples");
// The app drops the whole listing past 1 MiB (MAX_INDEX_BYTES in JsonIndexMarketplace.kt); stay well under.
const MAX_INDEX_BYTES = 512 * 1024;
const words = (text) => text.split(/\s+/).filter(Boolean).length;
// Rules a skill's instructions state, tested on its example outputs: [wording that states it, test, what broke].
const OUTPUT_RULES = [
  [/^/, (out) => !out.includes("—"), "has an em dash, which ScribeKey's writing rules forbid"],
  [/^/, (out) => !/^Title:/.test(out), "starts with a Title: line, which ScribeKey strips into the document name"],
  [/Write plain text: sentences and line breaks only/, (out) => !/^\s*(#+ |> |[-*+] |\d+\. )|\*\*/m.test(out), "uses markdown in a plain-text skill"],
  [/sentences, line breaks and - items only/, (out) => !/^\s*#+ |\*\*/m.test(out), "uses markdown other than - items"],
  [/end it without a full stop/, (out) => !/\.$/m.test(out), "ends a line with a full stop"],
  [/the output is one line|one short query only/, (out) => !out.includes("\n"), "is more than one line"],
  [/much shorter than the text|as few words as reads naturally/, (out, input) => words(out) < words(input), "is not shorter than its input"],
  [/The first line is `/, (out, _, body) => out.split("\n")[0] === /The first line is `([^`]+)`/.exec(body)[1] && !out.includes("```"), "does not start with the first line the instructions name, or has a code fence"],
];

/** Splits a SKILL.md into its frontmatter lines and body; throws on a missing fence. */
function split(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "---") throw new Error("must start with a --- line");
  const end = lines.indexOf("---", 1);
  if (end < 0) throw new Error("frontmatter is never closed with ---");
  return { front: lines.slice(1, end), body: lines.slice(end + 1).join("\n").trim() };
}

function scalar(raw) {
  const v = raw.trim();
  if (v.startsWith('"')) {
    if (!v.endsWith('"') || v.length < 2) throw new Error(`unclosed quote: ${v}`);
    return JSON.parse(v);
  }
  if (v.startsWith("'")) {
    if (!v.endsWith("'") || v.length < 2) throw new Error(`unclosed quote: ${v}`);
    return v.slice(1, -1).replace(/''/g, "'");
  }
  if (/\s#/.test(v)) throw new Error(`comments are not allowed in values: ${v}`);
  if (/: /.test(v)) throw new Error(`quote a value that contains ": ": ${v}`);
  return v;
}

/** Reads `key: value` lines at [indent], with `>-` folded blocks and one nested map. */
function parseMap(lines, start, indent) {
  const out = {};
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "" || line.trimStart().startsWith("#")) { i++; continue; }
    const lead = line.length - line.trimStart().length;
    if (lead < indent) break;
    if (lead > indent) throw new Error(`unexpected indent: "${line}"`);
    const m = /^([A-Za-z0-9_-]+):(?: (.*))?$/.exec(line.trim());
    if (!m) throw new Error(`expected "key: value": "${line}"`);
    const [, key, rest = ""] = m;
    if (key in out) throw new Error(`duplicate key: ${key}`);
    i++;
    if (rest.trim() === ">-" || rest.trim() === ">") {
      const block = [];
      while (i < lines.length && (lines[i].trim() === "" || lines[i].length - lines[i].trimStart().length > indent)) {
        block.push(lines[i].trim());
        i++;
      }
      out[key] = block.filter(Boolean).join(" ");
    } else if (rest.trim() === "") {
      const child = parseMap(lines, i, indent + 2);
      out[key] = child.map;
      i = child.next;
    } else {
      out[key] = scalar(rest);
    }
  }
  return { map: out, next: i };
}

function parseSkill(text) {
  const { front, body } = split(text);
  const { map, next } = parseMap(front, 0, 0);
  if (next < front.length) throw new Error("unreadable frontmatter");
  return { fields: map, body };
}

function packages(value) {
  return (value ?? "").split(/[\s,]+/).filter(Boolean);
}

function skillPaths(...args) {
  return execFileSync("git", [...args, "-z", "--", "skills/"], { cwd: ROOT, encoding: "utf8" })
    .split("\0").filter(Boolean);
}

// An exported catalogue can also be checked outside a Git checkout.
const ignored = new Set(existsSync(join(ROOT, ".git"))
  ? skillPaths("ls-files", "--others", "--ignored", "--exclude-standard", "--directory")
    .map((path) => join(ROOT, path.replace(/\/$/, "")))
  : []);

function files(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (ignored.has(path)) return [];
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

function isText(buffer) {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

function semverGreater(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i];
  return false;
}

function changedFolders(base) {
  // Include both sides of moves and new files that haven't been staged yet.
  const tracked = skillPaths("diff", "--name-only", "--no-renames", base);
  const untracked = skillPaths("ls-files", "--others", "--exclude-standard");
  return new Set([...tracked, ...untracked].map((path) => path.split("/")[1]));
}

// Studio drops unusable defaults and preset values on import. Catch them before publishing.
function checkInputs(text) {
  const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  let schema;
  try { schema = JSON.parse(text); } catch { return "invalid JSON"; }
  if (schema?.type !== "object" || !object(schema.properties)) return "declare an object schema with properties";
  if ("additionalProperties" in schema && schema.additionalProperties !== false) return "set additionalProperties to false";
  const properties = schema.properties;
  const fits = (p, v) => typeof v === p.type && (!p.enum || p.enum.includes(v)) &&
    (p.maxLength === undefined || v.length <= p.maxLength);
  for (const [key, p] of Object.entries(properties)) {
    if (p?.type !== "string" && p?.type !== "boolean") return `${key}.type must be string or boolean`;
    if ("enum" in p && (p.type !== "string" || !Array.isArray(p.enum) || !p.enum.length ||
        p.enum.some((v) => typeof v !== "string") || new Set(p.enum).size !== p.enum.length)) {
      return `${key}.enum needs distinct text options on a string input`;
    }
    if ("maxLength" in p && (p.type !== "string" || !Number.isInteger(p.maxLength) || p.maxLength < 0)) {
      return `${key}.maxLength needs a non-negative integer on a string input`;
    }
    if ("default" in p && !fits(p, p.default)) return `${key}.default must fit the declared input`;
  }
  const required = schema.required === undefined ? [] : schema.required;
  if (!Array.isArray(required) || new Set(required).size !== required.length ||
      required.some((key) => typeof key !== "string" || !Object.hasOwn(properties, key))) {
    return "required must list distinct declared input names";
  }
  const presets = schema["x-scribekey-presets"];
  if (presets === undefined) return;
  if (!Array.isArray(presets)) return "x-scribekey-presets must be a list";
  const titles = new Set();
  for (const preset of presets) {
    const title = typeof preset?.title === "string" && preset.title.trim();
    if (!title || titles.has(title)) return "each preset needs a unique title";
    titles.add(title);
    if (!object(preset.values) || !Object.keys(preset.values).length) return `${title} needs preset values`;
    for (const [key, value] of Object.entries(preset.values)) {
      if (!Object.hasOwn(properties, key) || !fits(properties[key], value)) {
        return `${title}.${key} must fit a declared input`;
      }
    }
  }
}

/** Every problem with one skill folder, as lines; empty when it is fine. */
function validate(folder, base) {
  const problems = [];
  const dir = join(SKILLS_DIR, folder);
  const skillPath = join(dir, "SKILL.md");
  if (!existsSync(skillPath)) return { problems: ["has no SKILL.md"] };
  let skill;
  try {
    skill = parseSkill(readFileSync(skillPath, "utf8"));
  } catch (e) {
    return { problems: [`SKILL.md: ${e.message}`] };
  }
  const { fields, body } = skill;
  const meta = typeof fields.metadata === "object" ? fields.metadata : {};
  for (const key of Object.keys(fields)) if (!TOP_KEYS.has(key)) problems.push(`unknown top-level key "${key}"`);
  if (fields.metadata !== undefined && typeof fields.metadata !== "object") problems.push("metadata must be a map");
  for (const [key, value] of Object.entries(meta)) {
    if (typeof value !== "string") problems.push(`metadata.${key} must be a string`);
    if (key.startsWith("scribekey-") && !SCRIBEKEY_KEYS.has(key)) problems.push(`unknown ScribeKey key metadata.${key}`);
  }

  const name = fields.name;
  if (!name) problems.push("name is missing");
  else {
    if (name.length > MAX_NAME) problems.push(`name is longer than ${MAX_NAME} characters`);
    if (!NAME.test(name)) problems.push("name must be lowercase letters, digits and single hyphens");
    if (name !== folder) problems.push(`name "${name}" must match its folder "${folder}"`);
  }
  const description = fields.description ?? "";
  if (!description.trim()) problems.push("description is missing");
  if (description.length > MAX_DESCRIPTION) problems.push(`description is longer than ${MAX_DESCRIPTION} characters`);
  const compatibility = fields.compatibility;
  const { maxLength } = FRONTMATTER.properties.compatibility;
  if (compatibility !== undefined &&
      (typeof compatibility !== "string" || !compatibility.trim() || [...compatibility].length > maxLength)) {
    problems.push(`compatibility must be text of 1 to ${maxLength} characters`);
  }
  if (!body) problems.push("the body has no instructions");
  if (body.length > MAX_BODY) problems.push(`the body is longer than ${MAX_BODY} characters`);
  if (fields.license !== "Apache-2.0") problems.push('license must be "Apache-2.0"');
  if (!SEMVER.test(meta.version ?? "")) problems.push('metadata.version must be "MAJOR.MINOR.PATCH"');
  for (const pkg of packages(meta["scribekey-apps"])) {
    if (!PACKAGE.test(pkg)) problems.push(`"${pkg}" in metadata.scribekey-apps is not an Android package name`);
  }
  for (const category of packages(meta["scribekey-categories"])) {
    if (!CATEGORIES.has(category)) {
      problems.push(`"${category}" in metadata.scribekey-categories is not one of: ${[...CATEGORIES].join(", ")}`);
    }
  }
  // Without a topic the marketplace files the skill under Other, where nobody browses.
  if (packages(meta["scribekey-discovery-categories"]).length === 0) {
    problems.push(`metadata.scribekey-discovery-categories is missing (${[...DISCOVERY_CATEGORIES].join(", ")})`);
  }
  for (const category of packages(meta["scribekey-discovery-categories"])) {
    if (!DISCOVERY_CATEGORIES.has(category)) {
      problems.push(`"${category}" in metadata.scribekey-discovery-categories is not one of: ${[...DISCOVERY_CATEGORIES].join(", ")}`);
    }
  }
  for (const field of packages(meta["scribekey-suggested-fields"])) {
    if (!SUGGESTED_FIELDS.has(field)) {
      problems.push(`"${field}" in metadata.scribekey-suggested-fields is not one of: ${[...SUGGESTED_FIELDS].join(", ")}`);
    }
  }
  const actions = packages(meta["scribekey-actions"]);
  if (actions.length === 0) {
    problems.push("metadata.scribekey-actions is missing (rewrite, make, or rewrite,make)");
  }
  for (const action of actions) {
    if (!ACTIONS.has(action)) {
      problems.push(`"${action}" in metadata.scribekey-actions is not one of: ${[...ACTIONS].join(", ")}`);
    }
  }
  const longText = meta["scribekey-long-text"];
  if (longText && !LONG_TEXT.has(longText)) {
    problems.push(`"${longText}" in metadata.scribekey-long-text is not one of: ${[...LONG_TEXT].join(", ")}`);
  }
  const writingRules = meta["scribekey-writing-rules"];
  if (writingRules && !WRITING_RULES.has(writingRules)) {
    problems.push(`"${writingRules}" in metadata.scribekey-writing-rules is not one of: ${[...WRITING_RULES].join(", ")}`);
  }
  const presentation = meta["scribekey-presentation"];
  if (presentation && !PRESENTATIONS.has(presentation)) {
    problems.push(`"${presentation}" in metadata.scribekey-presentation is not one of: ${[...PRESENTATIONS].join(", ")}`);
  }
  const icon = meta["scribekey-icon"];
  if (icon && !ICONS.has(icon)) {
    problems.push(`"${icon}" in metadata.scribekey-icon is not one of: ${[...ICONS].join(", ")}`);
  }

  const extra = files(dir).map((p) => relative(dir, p)).filter((p) => p !== "SKILL.md");
  const inputs = meta["scribekey-inputs"];
  if (inputs !== undefined && !extra.includes(inputs)) problems.push(`metadata.scribekey-inputs must name a bundled file: ${inputs}`);
  let textChars = 0;
  for (const path of extra) {
    if (!KEPT_FOLDERS.some((f) => path.startsWith(f))) {
      problems.push(`${path}: only SKILL.md, references/ and assets/ are allowed (ScribeKey never runs scripts)`);
      continue;
    }
    const buffer = readFileSync(join(dir, path));
    if (!isText(buffer)) problems.push(`${path}: only UTF-8 text files are allowed`);
    if (path === inputs) {
      const problem = checkInputs(buffer.toString("utf8"));
      if (problem) problems.push(`${path}: ${problem}`);
    }
    textChars += buffer.toString("utf8").length;
  }
  if (textChars > MAX_FILES_CHARS) problems.push(`bundled files are over ${MAX_FILES_CHARS} characters`);

  const examples = readExamples(folder, problems);
  if (examples.length === 0) problems.push(`has no example: add examples/${folder}/<slug>/input.txt and output.txt`);
  // The instructions' own `"…" becomes` example teaches the model; a docs example that repeats it is a copy that drifts.
  const taught = [...body.matchAll(/"([^"]+)" becomes/g)].map((m) => m[1]);
  for (const { slug, input, output } of examples) {
    if (taught.includes(input)) problems.push(`examples/${folder}/${slug}/input.txt repeats the example in the instructions; use another dictation`);
    for (const [states, holds, broke] of OUTPUT_RULES) {
      if (states.test(body) && !holds(output, input, body)) problems.push(`examples/${folder}/${slug}/output.txt ${broke}`);
    }
  }

  // A changed skill needs a higher version, or nobody is offered the update.
  if (base && SEMVER.test(meta.version ?? "")) {
    const path = `skills/${folder}/SKILL.md`;
    const options = { cwd: ROOT, encoding: "utf8" };
    const existed = execFileSync("git", ["ls-tree", "--name-only", base, "--", path], options);
    const before = existed && execFileSync("git", ["show", `${base}:${path}`], options);
    if (before) {
      let oldVersion = null;
      try { oldVersion = parseSkill(before).fields.metadata?.version ?? null; } catch { /* unreadable before: any version is new */ }
      if (oldVersion && !semverGreater(meta.version, oldVersion)) {
        problems.push(`changed since ${base} but metadata.version is still ${meta.version}; bump it above ${oldVersion}`);
      }
    }
  }
  return { problems, fields, meta, extra, examples };
}

/** Each examples/<folder>/<slug>/ with its input and output, in slug order; a gap is a problem. */
function readExamples(folder, problems) {
  const dir = join(EXAMPLES_DIR, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((slug) => statSync(join(dir, slug)).isDirectory()).sort().flatMap((slug) => {
    const read = (file) => {
      const path = join(dir, slug, file);
      const text = existsSync(path) ? readFileSync(path, "utf8").replace(/\r\n/g, "\n").trim() : "";
      if (!text) problems.push(`examples/${folder}/${slug}/${file} is missing or empty`);
      return text;
    };
    const [input, output] = [read("input.txt"), read("output.txt")];
    return input && output ? [{ slug, input, output }] : [];
  });
}

function folders() {
  return readdirSync(SKILLS_DIR).filter((f) => !ignored.has(join(SKILLS_DIR, f)) && statSync(join(SKILLS_DIR, f)).isDirectory()).sort();
}

function buildIndex(results) {
  const skills = results.map(({ folder, fields, meta, extra, examples }) => {
    const entry = {
      name: fields.name,
      title: meta["scribekey-title"] ?? humanise(fields.name),
      description: fields.description,
      version: meta.version,
      // A lone SKILL.md is one raw request; a folder with files goes through the folder link.
      url: extra.length === 0
        ? `skills/${folder}/SKILL.md`
        : `https://github.com/${REPO}/tree/${BRANCH}/skills/${folder}`,
    };
    const apps = packages(meta["scribekey-apps"]);
    if (apps.length) entry.apps = apps;
    const categories = packages(meta["scribekey-categories"]);
    if (categories.length) entry.categories = categories;
    const discoveryCategories = packages(meta["scribekey-discovery-categories"]);
    if (discoveryCategories.length) entry.discoveryCategories = discoveryCategories;
    const suggestedFields = packages(meta["scribekey-suggested-fields"]);
    if (suggestedFields.length) entry.suggestedFields = suggestedFields;
    const actions = packages(meta["scribekey-actions"]);
    if (actions.length) entry.actions = actions.join(",");
    const presentation = meta["scribekey-presentation"];
    if (presentation) entry.presentation = presentation;
    const icon = meta["scribekey-icon"];
    if (icon) entry.icon = icon;
    entry.examples = examples.map(({ input, output }) => ({ input, output }));
    return entry;
  });
  return JSON.stringify({ name: "ScribeKey skills", skills }, null, 2) + "\n";
}

function humanise(name) {
  const words = name.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Every place this catalogue and an app checkout disagree about what a skill may say. The app's
 * Kotlin is the reader, so its constants win: fix the catalogue, or change the app first.
 */
function contract(app) {
  const problems = [];
  const read = (path) => readFileSync(join(app, path), "utf8");
  const roots = ["app/src/main/java", "shared/src/commonMain/kotlin"];
  const source = roots.flatMap((root) => {
    const presets = join(root, "app/scribekey/enhancement/presets");
    return readdirSync(join(app, presets)).filter((f) => f.endsWith(".kt")).map((f) => read(join(presets, f)));
  }).join("\n");

  const appKeys = new Set([...source.matchAll(/const val SCRIBEKEY_[A-Z_]+ = "(scribekey-[a-z-]+)"/g)].map((m) => m[1]));
  for (const key of appKeys) if (!SCRIBEKEY_KEYS.has(key)) problems.push(`the app reads metadata.${key}, which check rejects`);
  for (const key of SCRIBEKEY_KEYS) {
    if (!appKeys.has(key) && !INDEX_ONLY_KEYS.has(key)) problems.push(`check accepts metadata.${key}, which the app never reads`);
  }

  const icons = /SKILL_ICON_NAMES = setOf\(([^)]*)\)/.exec(source);
  const appIcons = new Set([...(icons?.[1] ?? "").matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
  for (const icon of appIcons) if (!ICONS.has(icon)) problems.push(`the app bundles the icon ${icon}, missing from the schema`);
  for (const icon of ICONS) if (!appIcons.has(icon)) problems.push(`the schema lists the icon ${icon}, which the app does not bundle`);

  const limit = (name) => Number((new RegExp(`${name} = ([0-9_]+)`).exec(source)?.[1] ?? "").replace(/_/g, ""));
  if (limit("MAX_IMPORTED_INSTRUCTIONS") !== MAX_BODY) problems.push(`the app's instruction limit is not ${MAX_BODY}`);
  if (limit("MAX_SKILL_FILES_CHARS") !== MAX_FILES_CHARS) problems.push(`the app's bundled-file limit is not ${MAX_FILES_CHARS}`);

  // A default skill's wording lives here; the app only carries a copy.
  const shipped = "app/src/main/assets/skills";
  const defaults = JSON.parse(read(`${shipped}/defaults.json`)).skills;
  for (const { name, files: paths } of defaults) {
    const mine = join(SKILLS_DIR, name, "SKILL.md");
    if (!existsSync(mine)) { problems.push(`the app ships the default ${name}, which this catalogue does not carry`); continue; }
    const version = (text) => parseSkill(text).fields.metadata?.version ?? "0.0.0";
    const [ours, theirs] = [version(readFileSync(mine, "utf8")), version(read(`${shipped}/${name}/SKILL.md`))];
    const same = paths.every((p) => existsSync(join(SKILLS_DIR, name, p)) && readFileSync(join(SKILLS_DIR, name, p), "utf8") === read(`${shipped}/${name}/${p}`));
    if (semverGreater(theirs, ours)) problems.push(`default ${name}: the app ships ${theirs}, newer than the catalogue's ${ours}`);
    else if (!same && ours === theirs) problems.push(`default ${name}: the app's copy differs from the catalogue at the same version ${ours}`);
    else if (!same) console.log(`default ${name}: the app ships ${theirs}; the catalogue has ${ours}. Run sync_default_skills.py in the app to pick it up`);
  }
  const listed = /^DEFAULTS = \[(.*)\]/m.exec(read("scripts/skills/sync_default_skills.py"))?.[1] ?? "";
  for (const { name } of defaults) {
    if (!listed.includes(`"${name}"`)) problems.push(`the app ships the default ${name}, but its sync_default_skills.py does not list it, so the next sync deletes it`);
  }
  for (const problem of problems) console.error(problem);
  if (problems.length) process.exit(1);
  console.log("The catalogue and the app agree");
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "contract" && args[0]) return contract(args[0]);
  const baseAt = args.indexOf("--base");
  const base = baseAt >= 0 ? args[baseAt + 1] : null;
  if (command !== "check" && command !== "build") {
    console.error("usage: node scripts/skills.mjs check [--base <ref>] | build | contract <app checkout>");
    process.exit(2);
  }
  const changed = command === "check" && base ? changedFolders(base) : new Set();
  const results = folders().map((folder) => ({ folder, ...validate(folder, changed.has(folder) ? base : null) }));
  let failed = false;
  for (const folder of existsSync(EXAMPLES_DIR) ? readdirSync(EXAMPLES_DIR) : []) {
    if (statSync(join(EXAMPLES_DIR, folder)).isDirectory() && !results.some((r) => r.folder === folder)) {
      console.error(`examples/${folder}: no skill is named ${folder}`);
      failed = true;
    }
  }
  for (const { folder, problems } of results) {
    for (const problem of problems) {
      console.error(`skills/${folder}: ${problem}`);
      failed = true;
    }
  }
  if (failed) process.exit(1);
  const index = buildIndex(results);
  if (Buffer.byteLength(index) > MAX_INDEX_BYTES) {
    console.error(`index.json would be ${Buffer.byteLength(index)} bytes, over ${MAX_INDEX_BYTES}; the app refuses a listing over 1 MiB`);
    process.exit(1);
  }
  if (command === "build") {
    writeFileSync(INDEX, index);
    console.log(`Wrote index.json with ${results.length} skills`);
    return;
  }
  const current = existsSync(INDEX) ? readFileSync(INDEX, "utf8") : "";
  if (current !== index) {
    console.error("index.json is out of date. Run: node scripts/skills.mjs build");
    process.exit(1);
  }
  console.log(`${results.length} skills OK`);
}

main();
