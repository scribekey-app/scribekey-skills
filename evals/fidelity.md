# Offline fidelity evaluation

The cases with a `fidelity` field in [cases.json](cases.json) use fictional dictations. Each case
states the required facts, forbidden assertions, allowed omissions and permitted form changes.
[fidelity.json](fixtures/fidelity.json) contains hand-written paraphrases and deliberately faulty
outputs. Run these with Python alone.

```sh
python3 -m unittest discover -s evals
python3 evals/grade.py evals/fixtures/fidelity.json
```

The grader prints how many outputs it accepts. The fixture command exits successfully when each
output matches its `should` value, including the expected rejections. Compare the results of the
completion, condition and speaker pairs against both transcripts. If a valid new phrasing fails,
inspect the rule and add an alternative where it preserves the case's meaning.

## Review the claims

Mark each required fact as preserved, missing or changed. For each clause and each task or
heading, point to the words that support it. Mark it as unsupported if there is no source.
Accept the output when all required facts are preserved, all claims have support, and the
omissions and form changes fit the case. Record the output clause and relevant transcript span
for each failure.

| Check | What to look for |
| --- | --- |
| Status and certainty | Separate a suggestion, question, decision, future commitment and completed work. A sentence can contain “might” while asserting certainty about the wrong thing. Check what the hedge or condition actually governs. |
| Attribution | Identify who said it, who they addressed and who took on the action. Keep an unlabeled turn unresolved. A name mentioned in a question does not identify the next speaker. In notes, an owner heading or checked box is a claim. |
| Reported speech and topic boundaries | Keep a quoted command inside its attribution. Link dates and numbers to their own events. Check for a discarded first attempt coming back, or a dependency invented between two topics. |
| Message form | A greeting, paragraph break or sign-off can be formatting. Check for a new relationship, reciprocal agreement, deadline, promise to follow up or invitation. Preserve dictated greetings and closings. |
| Summary and task form | A short Summary gives one sentence with no bullets. Check that omitted material is allowed. Treat each to-do line as a new task and check whether it was still pending. |
| Search | Reordering and abbreviations are allowed. Taobao terminology can change to Simplified Chinese. Check the meaning of every product term and the link between each constraint and the product. Verify both compatibility and the absence of invented features. |

The lexical checks cover selected cues and can miss a contradiction that uses unfamiliar wording,
an unsupported date on a different clause, or a fluent assertion slipped into the Make title.
Review the title as well as the body when one is present. For example, “Bea proposed blue
lettering for the display board, with no decision made, and will place the supply order” contains
the expected summary cues but adds a commitment. The human rubric rejects it.

## Check prompt composition

Use a clean, compatible app checkout and the catalogue commit named in its
`app/src/main/assets/skills/defaults.json`. Use this checkout's eval scripts with the pinned
catalogue as the second argument.

```sh
python3 evals/build.py <app-checkout> <pinned-catalogue-checkout> <out-dir>
```

For these fixtures, compare the generated messages with the app's Kotlin composition path.
Check the safety and cleanup prefix, skill content, saved details, Make inputs, Make title
instruction and writing floor, in that order. The transcript belongs in the user message.
Cases that declare `"action": "make"` opt into title composition and grade the visible body.
The builder uses empty dictionary and screen context for this comparison. The destination tag
is for evaluation. It is outside the model messages.

When investigating a bad output, inspect the assembled messages and the raw response first.
Trace a mismatched shared instruction to the app's prompt composition, a conflicting
case-specific instruction to its Skill, and a difference between the raw response and visible
text to output processing or rendering. Assess model adherence only when you have an actual
model run. These hand-written fixtures measure grader behaviour and provide no model or device
performance evidence.
