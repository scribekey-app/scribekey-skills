"""Sends every case build.py wrote to an OpenAI-compatible chat endpoint, the way ScribeKey does.

Usage: python3 evals/run.py <prompts dir from build.py> <results.json> [repeats]
Environment: OPENAI_API_KEY; MODEL (default gpt-5-nano, ScribeKey's default); EFFORT (default
minimal, what ScribeKey sends to gpt-5 nano and mini); SKILLS (space-separated, default all); BASE_URL (default https://api.openai.com/v1;
for OpenRouter use https://openrouter.ai/api/v1 with MODEL=openai/gpt-5-nano).
Small models vary between runs, so repeat each case (3 is a useful default) and compare rates.
"""
import concurrent.futures
import json
import os
from pathlib import Path
import re
import sys
import time
import urllib.request

src, out = sys.argv[1], sys.argv[2]
repeats = int(sys.argv[3]) if len(sys.argv) > 3 else 3
model = os.environ.get("MODEL", "gpt-5-nano")
base = os.environ.get("BASE_URL", "https://api.openai.com/v1").rstrip("/")
only = os.environ.get("SKILLS", "").split()
cases = [c for f in sorted(Path(src).glob("*.json")) for c in json.loads(f.read_text())
         if not only or c["id"].rsplit("-", 1)[0] in only]
# Studio's splitDocumentTitle removes only the leading title line before showing the body.
TITLE_LINE = re.compile(r"^[ \t]*[*_#]*[ \t]*title[ \t]*[*_]*:[*_]*[ \t]*(.+?)[ \t]*[*_]*[ \t]*$", re.I)


def call(job):
    case, rep = job
    body = {"model": model, "messages": [
        {"role": "system", "content": case["system"]}, {"role": "user", "content": case["user"]}]}
    if model.split("/")[-1].startswith(("gpt-5", "o")):  # also openai/gpt-5-nano on OpenRouter
        body["max_completion_tokens"] = 2048
        body["reasoning_effort"] = os.environ.get("EFFORT", "minimal")
    else:
        body["max_tokens"] = 2048
    request = urllib.request.Request(f"{base}/chat/completions", json.dumps(body).encode(), {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {os.environ.get('OPENAI_API_KEY', '')}"})
    error = None
    for _ in range(3):
        try:
            start = time.time()
            reply = json.load(urllib.request.urlopen(request, timeout=120))
            output = reply["choices"][0]["message"].get("content")
            result = {"id": case["id"], "rep": rep, "seconds": round(time.time() - start, 2), "output": output}
            if case.get("make") and output:
                first, _, rest = output.lstrip().partition("\n")
                title = TITLE_LINE.fullmatch(first.rstrip("\r"))
                if title and title[1].strip(' "“”'):
                    result.update(title=title[1].strip(' "“”'), output=rest.lstrip("\r\n \t"))
            return result
        except Exception as e:  # noqa: BLE001 - a failed case is recorded, not fatal
            error = str(e)
    return {"id": case["id"], "rep": rep, "error": error}


with concurrent.futures.ThreadPoolExecutor(8) as pool:
    results = list(pool.map(call, [(c, r) for c in cases for r in range(repeats)]))
Path(out).write_text(json.dumps(results, indent=1, ensure_ascii=False))
print(f"{len(results)} runs on {model}, {sum('error' in r for r in results)} errors")
