# ScribeKey Skills

[`skills/`](skills/) contains the Skills installed in ScribeKey. For catalogue authoring or review,
read the [`scribekey-skill` authoring guide](.claude/skills/scribekey-skill/SKILL.md). Claude Code uses
that path and Codex uses the relative link in [`.agents/skills/`](.agents/skills/). Keep this file
canonical and `CLAUDE.md` linked to it.

## Author and check

- Read [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution and eval workflow and
  [docs/skill-format.md](docs/skill-format.md) for the format. Edit catalogue content in `skills/`
  and site examples in `examples/`. Bump `metadata.version` for changes to a skill package. Generate
  and commit `index.json` with `node scripts/skills.mjs build` when its inputs change.
- Run `node --test scripts/skills.test.mjs` and `node scripts/skills.mjs check --base origin/main`
  before pushing. For skill or eval changes, also run `python3 -m unittest discover -s evals`
  and follow the eval workflow in CONTRIBUTING.
- The Android Kotlin readers define the runtime contract. For changes to metadata, icons, limits,
  or bundled defaults, run `node scripts/skills.mjs contract <scribekey checkout>`. Land support
  for new runtime metadata in Android first and keep catalogue changes readable by shipped Android
  versions. Preserve existing skill IDs and index field types. Add optional fields older readers can skip.

## Publish

- Merging catalogue changes to `main` publishes the marketplace's `index.json` and skill files.
  Land bundled default changes here first, then bump the pin in the Android repo to ship them in an app build.
- The `scribekey-web` Docs sync workflow builds its snapshot from this repo's `main` and opens or
  updates a `bot/catalogue-refresh` PR. Review the generated site changes in that PR.
