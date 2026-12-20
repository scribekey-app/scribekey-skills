# Contributing

New skills and improvements are welcome. One skill per pull request.

## Add a skill

1. Create `skills/<name>/SKILL.md`. `<name>` is lowercase letters, digits and hyphens, and is the
   same as the `name` field. Copy an existing skill as a starting point.
2. Set `license: Apache-2.0` and `metadata.version: "1.0.0"`.
3. Add `metadata.scribekey-apps` only for apps the skill is clearly written for: its output has
   to fit the box you dictate into there. A to-do app's box is one task, and most notes apps show
   markdown headings as `#` signs. Use the package
   name from the app's Play Store link (`id=` in the URL). When the skill suits every app of a
   kind, add `metadata.scribekey-categories: email` or `messaging` as well.
   Set `metadata.scribekey-discovery-categories` to the topic people would browse for it under:
   `writing`, `search`, `productivity`, `developer-ai` or `languages`, space- or comma-separated.
   A skill without one is listed under Other.
   `metadata.scribekey-suggested-fields: search` may be used for a search-field skill; it only
   changes suggestion order and does not enable execution or permissions. It is optional.
4. Set `metadata.scribekey-actions` to `rewrite` (changes the text in place), `make` (adds a
   Studio result), or `rewrite,make`. Set `metadata.scribekey-presentation` when Make should show
   as something other than text. Set `metadata.scribekey-icon` to the bundled
   glyph that names what the skill makes; the list is in `schema/skill-frontmatter.schema.json`.
5. Run `node scripts/skills.mjs build` (Node 18 or later, nothing to install), then commit
   `index.json` with your skill. Editors with the YAML extension pick up
   `schema/skill-frontmatter.schema.json` for `skills/**/SKILL.md` (see the README Schema
   section). Keep `scribekey-actions` and `scribekey-apps` as strings, not YAML lists.
6. Add one real dictated example and what the skill returned, as
   `examples/<name>/<slug>/input.txt` and `output.txt`. The docs site shows it on the skill's page.
   See [Examples](docs/skill-format.md#examples).

## Change a skill

Edit its files, bump `metadata.version` (patch for wording, minor for new behaviour, major when
the output changes shape), and run `node scripts/skills.mjs build`. People who installed it are
offered **Update** in ScribeKey after it merges. Their own edits and settings are kept until they
choose Update.

## What CI checks

`node scripts/skills.mjs check` runs on every pull request. It fails when:

- the frontmatter is not the plain form shown in the README, or a required field is missing
  (`#` comment lines are allowed);
- `name` breaks the Agent Skills rules or does not match its folder;
- the description is over 1,024 characters, the instructions over 20,000 or the optional
  `compatibility` field outside the [Agent Skills](https://agentskills.io/specification)
  range of 1 to 500 characters;
- `metadata.version` is not `MAJOR.MINOR.PATCH`, or a changed skill kept its old version;
- an entry in `scribekey-apps` is not an Android package name, or one in `scribekey-categories` is
  not `email` or `messaging`;
- `scribekey-discovery-categories` is missing, or an entry in it is not `writing`, `search`, `productivity`,
  `developer-ai` or `languages`, or an entry in `scribekey-suggested-fields` is not `search`;
- `scribekey-actions` is missing, or is not `rewrite` / `make`;
- `scribekey-inputs` names a missing or unreadable file, or a default or preset value
  does not fit its declared [input](docs/skill-format.md#inputs);
- `scribekey-presentation` is set to a value other than text, diagram, page, slides, image or audio;
- the folder has `scripts/` or anything other than text under `references/` and `assets/`;
- the skill has no example under `examples/<name>/`, or an example's output breaks a rule its
  instructions state, as listed in [Checking a skill](docs/skill-format.md#checking-a-skill);
- `index.json` is out of date.

Run it yourself before pushing: `node scripts/skills.mjs check --base origin/main`.

## The review bar

Dictation goes straight into someone's email or chat, often without a second look. A skill is
merged when it:

- does one job, named in the first sentence of its description;
- keeps every name, number, date and fact as given, in the language of the text, unless the Skill explicitly transforms language or terminology for its stated purpose;
- writes plain text unless the destination renders markdown;
- handles its edge cases in the instructions (a very short input, nothing to act on);
- passes the writing rules below.

## Writing a skill

A skill is read by a model, once per dictation, with the transcript beside it. These rules come
from Matt Pocock's [writing-for-agents](https://github.com/mattpocock/skills) skill; the skills
here follow them.

1. **Open with the job and the reader.** One sentence: what to produce and who it is for. "Write a
   team chat message a colleague can act on at a glance."
2. **Number the steps** when the output has a shape (greeting, body, sign-off). A flat paragraph
   of rules suits a style skill such as Professional.
3. **End on a check.** A `Check:` line the model can test its draft against, as exhaustive as the
   job allows: "every task in the text is one item, and every item is one task" beats "make a
   good list".
4. **Say what to do.** "Keep the hashtags the speaker said, and only those" lands better than
   "never add hashtags": naming a banned thing makes it more likely. Keep a prohibition only when
   it has no positive form, and pair it with the target.
5. **Use a strong word once** in place of a sentence that circles it: tight, faithful, scannable.
6. **Leave out what ScribeKey already does.** Before your skill runs, ScribeKey tells the model to
   return only the finished text, to write down a dictated question rather than answer it, to
   drop hesitation sounds and corrected false starts, and to write numbers as numerals. Repeating
   those spends tokens on every run and can argue with the app's own rules.
   After your skill, ScribeKey forbids em dashes and stock phrases, and on a Make run asks for a
   `Title:` line it shows as the document's name. So a skill asks for neither an em dash nor a
   title line of its own. The format reference lists all of it.
   The same goes for `{{dictionary}}`, `{{app}}` and `{{language}}`: ScribeKey already adds the
   dictionary, the fidelity sentence keeps the text's language, and a skill should read the same
   in every app it is applied in. A variable with no value renders empty, so "Write in
   {{language}}" can arrive as "Write in ".
7. **Show, briefly, when the shape is unusual.** One short example (To-do list has one) fixes a
   format better than a paragraph describing it.
8. **Put long reference in `references/`** and name the file in the instructions
   (`references/terms.md`). ScribeKey only sends the files the instructions name.

Every skill here ends with the same fidelity sentence: "Every name, number, date and fact comes
from the text exactly as given, in the language of the text." A Skill that explicitly transforms
language or terminology may state that narrow exception in its Check line.

## Testing a skill

`evals/cases.json` holds at least three sample dictations per skill. Include a typical one and
two edge cases. Make-only skills run as Studio documents. For a skill that also rewrites, omit
`inputs` for Rewrite or use `"inputs": {}` for Make with defaults. To test a preset, supply its
values in `inputs`. The builder fills in remaining defaults. The runner saves a leading Make
title separately so the grader sees the document body.
Run the offline prompt-builder and grader checks with
`python3 -m unittest discover -s evals -p 'test_*.py'`.

```sh
python3 evals/build.py <scribekey checkout> . out/prompts   # the exact messages ScribeKey sends
OPENAI_API_KEY=... python3 evals/run.py out/prompts out/results.json 3
python3 evals/grade.py out/results.json
```

For a second opinion, `TYPESAFE_API_KEY=... python3 evals/judge.py out/prompts out/results.json
out/judged.json` asks TypeSafe's Jev yes/no questions about each output: did it answer the speaker
instead of writing their words down, invent a fact, add commentary, do what the case asks, suit the
app it lands in, and read clearly first time.

`run.py` defaults to ScribeKey's default cloud model, gpt-5-nano with minimal reasoning. Set
`MODEL` (and `BASE_URL` for another OpenAI-compatible host) to try others. `grade.py` scores each
case with a string check; read the outputs as well. Add cases and checks for a new skill.

Diagram skills (Flowchart, Mind map, Timeline) have their own pipeline, which also draws each
output with Pele 1.13.0, the renderer ScribeKey bundles, and measures it for a phone:

```sh
sh evals/diagrams.sh <scribekey checkout> out/diagrams   # needs Node 18+; installs evals/package.json once
```

It runs build, run, `evals/render.mjs`, grade and judge, skipping run and judge without their keys.
Without `OPENAI_API_KEY` it scores `evals/fixtures/diagrams.json` instead: a good output for every
case and deliberately bad ones (fenced, `%%{init}`, `click`, unquoted punctuation, 60 nodes), each
marked with how it must score, so a broken check fails the script. PNGs land in `out/diagrams/png`.

`node scripts/skills.mjs contract <scribekey checkout>` compares the keys, icons, limits and
default skills here with what the app reads. Run it when a change touches any of them.

Agents working in this repository get the same guidance from
`.claude/skills/scribekey-skill/SKILL.md`.

Small models follow the first rules they read over a skill's later ones, so a skill that changes
the length or shape of the text has to say so plainly: name what to cut ("filler words, even
though plain clean-up keeps them"), and show the shape in one short example. Wording that works
on a small model works everywhere.

## Licence

By contributing you agree your contribution is released under the Apache 2.0 licence in `LICENSE`.
