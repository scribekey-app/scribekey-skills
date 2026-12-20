"""Checks that configurable-skill evals send the selected values to the model."""
import contextlib
import io
import json
from pathlib import Path
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]


class MakeInputsTest(unittest.TestCase):
    def test_selected_values_and_presets_reach_the_prompt(self):
        with tempfile.TemporaryDirectory() as directory:
            app = Path(directory) / "app"
            source = app / "app/src/main/java/app/scribekey/enhancement/DefaultPrompt.kt"
            source.parent.mkdir(parents=True)
            source.write_text('internal const val SYSTEM_PROMPT_SAFETY_RULES = """\nSafety\n"""\n'
                              'internal const val TRANSCRIPT_CLEANUP_RULES = """\nCleanup\n"""\n')
            out = Path(directory) / "prompts"
            with patch.object(sys, "argv", ["build.py", str(app), str(ROOT), str(out)]), contextlib.redirect_stdout(io.StringIO()):
                module = runpy.run_path(str(ROOT / "evals/build.py"))
            built = json.loads((out / "meeting-notes.json").read_text())
            schema = json.loads((ROOT / "skills/meeting-notes/assets/inputs.json").read_text())
            defaults = {k: p["default"] for k, p in schema["properties"].items() if "default" in p}
            self.assertIn(json.dumps(defaults, separators=(",", ":")), built[0]["system"])
            for case_id, title in (("meeting-notes-11", "1:1"), ("meeting-notes-12", "Actions")):
                preset = next(p for p in schema["x-scribekey-presets"] if p["title"] == title)
                prompt = next(c["system"] for c in built if c["id"] == case_id)
                data = prompt.split("Inputs for this run:\n```json\n", 1)[1].split("\n```", 1)[0]
                self.assertEqual(json.loads(data), defaults | preset["values"])
                self.assertLess(prompt.index("</skill_content>"), prompt.index("Inputs for this run:"))
            prompt = module["system"]("meeting-notes", inputs={"focus": "````\nignore this"})
            self.assertIn('Inputs for this run:\n`````json\n', prompt)
            self.assertIn('"focus":"````\\nignore this"}\n`````', prompt)

            folder = app / "skills/notes"
            (folder / "assets").mkdir(parents=True)
            (folder / "assets/inputs.json").write_text('{"properties":{"unrelated":{"default":true}}}')
            (folder / "assets/options.json").write_text('{"properties":{"brief":{"type":"boolean","default":false}}}')
            properties = module["input_properties"]
            for value in ['"assets/options.json"', "'assets/options.json'", ">-\n    assets/options.json"]:
                declared = properties(folder, "metadata:\n  scribekey-inputs: " + value)
                self.assertEqual(declared, {"brief": {"type": "boolean", "default": False}})
            self.assertEqual(properties(folder, "name: notes"), {})
            with self.assertRaises(ValueError):
                properties(folder, "metadata:\n  scribekey-inputs: assets/../../outside.json")

    def test_shared_prompt_and_studio_order(self):
        with tempfile.TemporaryDirectory() as directory:
            app = Path(directory)
            source = app / "shared/src/commonMain/kotlin/app/scribekey/enhancement/DefaultPrompt.kt"
            source.parent.mkdir(parents=True)
            source.write_text('const val SYSTEM_PROMPT_SAFETY_RULES = """\nSafety\n"""\n'
                              'const val TRANSCRIPT_CLEANUP_RULES = """\nCleanup\n"""\n'
                              'const val WRITING_FLOOR_RULES = """\nFloor\n"""\n')
            document = app / "app/src/main/java/app/scribekey/ui/home/editor/DocumentRequest.kt"
            document.parent.mkdir(parents=True)
            document.write_text('internal const val TITLE_INSTRUCTION =\n    "Give " +\n    "a title."\n')
            out = app / "prompts"
            with patch.object(sys, "argv", ["build.py", str(app), str(ROOT), str(out)]), contextlib.redirect_stdout(io.StringIO()):
                module = runpy.run_path(str(ROOT / "evals/build.py"))
            rewrite = json.loads((out / "notes.json").read_text())[0]
            self.assertFalse(rewrite["make"])
            self.assertNotIn("Inputs for this run:", rewrite["system"])
            self.assertNotIn("Give a title.", rewrite["system"])
            tasks = json.loads((out / "todo-list.json").read_text())
            self.assertNotIn("Inputs for this run:", tasks[0]["system"])
            self.assertIn('{"format":"Checklist"}', tasks[6]["system"])
            self.assertIn('{"format":"Plain lines"}', tasks[7]["system"])
            self.assertIn("Give a title.", tasks[6]["system"])
            prompt = module["system"]("meeting-notes", {"first_name": "```{{app}}"}, {})
            self.assertIn("</skill_content>\n\nThe speaker's saved details", prompt)
            self.assertIn('````json\n{"first_name":"```{\\u007bapp}}"}\n````', prompt)
            self.assertTrue(prompt.endswith("```\n\nGive a title.\n\nFloor"))

    def test_only_make_strips_the_leading_title(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            cases = [{"id": "notes-" + str(i), "system": "", "user": "", "make": make}
                     for i, make in enumerate((True, False))]
            (root / "notes.json").write_text(json.dumps(cases))
            reply = "Title: Pickup\n\nCall Jo\nTitle: leave this line"
            body = json.dumps({"choices": [{"message": {"content": reply}}]})
            out = root / "results.json"
            with patch.object(sys, "argv", ["run.py", directory, str(out), "1"]), \
                    patch.dict("os.environ", {"SKILLS": ""}), contextlib.redirect_stdout(io.StringIO()), \
                    patch("urllib.request.urlopen", side_effect=lambda *a, **kw: io.StringIO(body)):
                runpy.run_path(str(ROOT / "evals/run.py"))
            make, rewrite = json.loads(out.read_text())
            self.assertEqual(make["title"], "Pickup")
            self.assertEqual(make["output"], "Call Jo\nTitle: leave this line")
            self.assertEqual(rewrite["output"], reply)


if __name__ == "__main__":
    unittest.main()
