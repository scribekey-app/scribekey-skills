# ScribeKey skills

Curated [Agent Skills](https://agentskills.io) for [ScribeKey](https://scribekey.app), the Android
voice-to-text app. Each one turns dictation into something ready to send: an email, a to-do list,
a prompt for an agent. Apache 2.0 licensed.

ScribeKey lists this repository as its default skill marketplace. Open **Settings → Skills →
Explore skills** to install one; it shows **Update** when a new version lands here. Five of them,
Polish, Clean podcast, Summary, Flowchart and Email, ship inside the app as its default skills.

The skills are ordinary `SKILL.md` files, so any client that reads Agent Skills can use them.

## Skills

| Skill | What it does | Suggested apps |
| --- | --- | --- |
| [Prompt for an agent](skills/agent-prompt/SKILL.md) | Goal, context, constraints, done when | com.openai.chatgpt, com.anthropic.claude, com.google.android.apps.bard, ai.mistral.chat, com.deepseek.chat, ai.x.grok |
| [Clean podcast](skills/clean-podcast/SKILL.md) | Ads out, laid out by speaker and topic | – |
| [Clean up](skills/clean-up/SKILL.md) | Punctuation, fillers and false starts | – |
| [Concise](skills/concise/SKILL.md) | Same message, fewer words | – |
| [Email](skills/email/SKILL.md) | Greeting, clear paragraphs, sign-off | com.google.android.gm, com.microsoft.office.outlook, com.samsung.android.email.provider, ch.protonmail.android, com.fastmail.app, com.readdle.spark |
| [Flashcards](skills/flashcards/SKILL.md) | Question and answer cards to revise from | – |
| [Flowchart](skills/flowchart/SKILL.md) | Steps and decisions as a flowchart | – |
| [Friendly message](skills/friendly-message/SKILL.md) | Warm and conversational | com.whatsapp, com.google.android.apps.messaging, com.samsung.android.messaging, org.thoughtcrime.securesms, org.telegram.messenger, com.facebook.orca, com.whatsapp.w4b, com.viber.voip, jp.naver.line.android, com.discord |
| [Interview Q&A](skills/interview-qa/SKILL.md) | Each question paired with its answer | – |
| [Lecture notes](skills/lecture-notes/SKILL.md) | Study notes by topic, with questions from the room | – |
| [Conversation notes](skills/meeting-notes/SKILL.md) | Decisions, actions and what each person raised | – |
| [Mind map](skills/mind-map/SKILL.md) | Ideas and how they branch, as a mind map | – |
| [Notes](skills/notes/SKILL.md) | Bullet points by topic | com.google.android.keep, com.samsung.android.app.notes, md.obsidian, notion.id, com.microsoft.office.onenote, com.automattic.simplenote |
| [1:1 notes](skills/one-on-one/SKILL.md) | Updates, blockers and actions for each person | – |
| [Polish](skills/polish/SKILL.md) | Clearer wording | – |
| [Professional](skills/professional/SKILL.md) | Polished and businesslike | – |
| [Search query](skills/search-query/SKILL.md) | One concise search query | – |
| [Social post](skills/social-post/SKILL.md) | One clear post in your voice | com.twitter.android, com.linkedin.android, xyz.blueskyweb.app, com.instagram.barcelona, org.joinmastodon.android |
| [Summary](skills/summary/SKILL.md) | The key points, shorter | – |
| [Taobao search](skills/taobao-search/SKILL.md) | One Simplified Chinese product query | com.taobao.taobao |
| [Timeline](skills/timeline/SKILL.md) | Events in order, as a timeline | – |
| [Key takeaways](skills/takeaways/SKILL.md) | The claims and advice worth keeping, each with its reason | – |
| [To-do list](skills/todo-list/SKILL.md) | One task per line, for a to-do app | com.todoist, com.ticktick.task, com.google.android.apps.tasks, com.microsoft.todos, com.anydo |
| [Translate to English](skills/translate-english/SKILL.md) | What you said, in English | – |
| [Work chat](skills/work-chat/SKILL.md) | Short, clear and friendly for a team channel | com.Slack, com.microsoft.teams, com.google.android.apps.dynamite, com.mattermost.rn, im.vector.app |

Conversation notes covers meetings and 1:1s. Choose a Meeting, 1:1, Actions or Full preset, then
adjust the sections, detail, organisation and focus. The original 1:1 notes skill remains available
for existing installations; Conversation notes keeps the `meeting-notes` identity for updates.

Translate to English is a skill: it runs on the finished text, after any speech model. **Output language** is a
speech setting on models that can translate: the speech model writes the other language from the start.

Suggest an app only when the skill's output fits the box you dictate into there. A to-do app's box holds one task, so To-do list writes one plain line per task rather than a `- [ ]` checklist.

**Suggested apps** are an offer, never a switch: the dictation bubble lists the skill first when
you dictate in one of them. A skill's page in ScribeKey shows the ones you have installed under
**Suggested in**.

## Format

The full reference, including inputs, variables and default skills, is
[docs/skill-format.md](docs/skill-format.md).

A skill is a folder with a `SKILL.md`: YAML frontmatter, then the instructions. ScribeKey's
additions live under `metadata`, which the Agent Skills spec defines as string keys to string
values, so other clients ignore them.

```yaml
---
name: email                     # required. Lowercase, digits, hyphens. Matches the folder.
description: >-                 # required. What it does, then when to use it. ≤ 1,024 characters.
  Greeting, clear paragraphs, sign-off. Turns dictation into an email body ready to paste.
license: Apache-2.0             # required here
metadata:
  version: "1.0.0"              # required here. Bump it on every change.
  author: your-github-name      # optional
  scribekey-title: Email        # optional. Display name; default is the name humanised.
  scribekey-apps: >-            # optional. Android package names, space-separated.
    com.google.android.gm
    com.microsoft.office.outlook
  scribekey-categories: email   # optional. email, messaging, or both.
  scribekey-discovery-categories: writing  # required here. writing, search, productivity, developer-ai, languages.
  scribekey-suggested-fields: search  # optional. Suggestion order for matching field kinds; never runs a skill.
  scribekey-actions: rewrite,make  # rewrite (in place), make (Studio result), or both.
  scribekey-presentation: text     # how Studio shows a Make result: text, diagram, page, slides, image or audio.
  scribekey-icon: mail             # optional. A bundled Material Symbol; the list is in schema/skill-frontmatter.schema.json.
  scribekey-writing-rules: on      # optional. off sends the instructions without ScribeKey's writing rules.
---

Rewrite the text as the body of an email…
```

| Key | Meaning in ScribeKey |
| --- | --- |
| `name` | The skill's identity. Installing the same name again updates it |
| `description` | The first sentence is the line under the skill's name |
| `metadata.version` | What **Update** compares |
| `metadata.scribekey-title` | The title shown in lists |
| `metadata.scribekey-apps` | Apps where the bubble suggests the skill first |
| `metadata.scribekey-categories` | Kinds of app it also offers itself in: `email` (apps that open `mailto:` links) or `messaging` (apps that open `smsto:` links). Each app still has its own switch |
| `metadata.scribekey-discovery-categories` | Catalogue topics, required here, space- or comma-separated: `writing`, `search`, `productivity`, `developer-ai`, `languages`. This is separate from app kinds in `scribekey-categories` |
| `metadata.scribekey-suggested-fields` | Optional field kinds for suggestion ordering, currently `search`. This only influences recommendations; it never runs a Skill or grants a permission |
| `metadata.scribekey-actions` | `rewrite` (changes text in place: bubble, Improve), `make` (adds a Studio result), or `rewrite,make`. The marketplace groups on this; omitting it means both |
| `metadata.scribekey-presentation` | How Studio shows a Make result: `text`, `diagram`, `page`, `slides`, `image` or `audio`. Default `text` |
| `metadata.scribekey-icon` | Marketplace and tile glyph, naming what the skill makes. One of the bundled names in `schema/skill-frontmatter.schema.json`; omitting it uses auto_awesome |
| `metadata.scribekey-writing-rules` | `on` (default) wraps the instructions in ScribeKey's cleanup, Dictionary and style rules; `off` sends them as written |

A skill may add text files under `references/` or `assets/`; the instructions name them by path
and ScribeKey sends the ones named. `scripts/` is not allowed: ScribeKey never runs code.

Each skill also has an example under `examples/<name>/`: a dictation and what the skill returned.
It is for the docs site and never reaches the app; see
[Examples](docs/skill-format.md#examples).

`index.json` is generated from the skills by `node scripts/skills.mjs build`. Don't edit it by
hand.

## Schema

There is no official Agent Skills JSON Schema: the spec is YAML frontmatter, and `metadata`
must stay string keys to string values. This catalog keeps that shape and adds:

- [`schema/skill-frontmatter.schema.json`](schema/skill-frontmatter.schema.json) — the `SKILL.md`
  frontmatter this repo accepts, including the `scribekey-*` keys
- [`schema/index.schema.json`](schema/index.schema.json) — the generated `index.json`

With the [YAML](https://marketplace.visualstudio.com/items?itemName=redhat.vscode-yaml) extension,
workspace settings map those schemas onto `skills/**/SKILL.md` and `index.json` so editors
autocomplete and flag a YAML list in `scribekey-actions` (it has to stay a string). CI still
runs `node scripts/skills.mjs check`: a schema cannot see that `name` matches the folder, that
a changed skill bumped `metadata.version`, or that `index.json` is fresh.

A `# yaml-language-server: $schema=…` comment in the frontmatter is allowed; existing skills
leave it out so installing them does not offer a no-op Update.

In `index.json`, these values appear as `discoveryCategories` and `suggestedFields` arrays.

## Credits

The way these skills are written follows Matt Pocock's [writing-for-agents](https://github.com/mattpocock/skills) skill.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
