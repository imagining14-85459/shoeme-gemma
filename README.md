# Daily Comfort Shoe Finder

A local web app that recommends daily comfort shoes based on biometrics, pain
points, activities, and a maximum budget — powered entirely by a local
**Gemma 4** model running through **Ollama**. Nothing leaves your machine.

## How it works

- **Frontend** (`templates/index.html`, `static/`): a form with a clickable
  body-map for pain points, activity chips, and a budget slider.
- **Backend** (`app.py`): a small Flask server that turns your inputs into a
  prompt, sends it to Ollama's local `/api/chat` endpoint with a JSON schema
  (via Ollama's `format` parameter) so the model returns structured,
  parseable shoe recommendations, and filters out anything that slipped over
  budget before sending it back to the browser.

## 1. Install Ollama

- macOS: `brew install ollama`, or download from https://ollama.com
- Linux: `curl -fsSL https://ollama.ai/install.sh | sh`
- Windows: install via WSL2, or the official Windows installer from ollama.com

Start the daemon (leave this running in its own terminal):

```bash
ollama serve
```

## 2. Pull a Gemma 4 model

Gemma 4 ships in a few sizes. Pick based on your machine:

| Tag             | Size    | Good for                          |
|-----------------|---------|------------------------------------|
| `gemma4:e2b`    | ~7 GB   | Lightest, edge/low-RAM machines    |
| `gemma4:e4b`    | ~9.6 GB | **Recommended default** — laptops/desktops |
| `gemma4:12b`    | ~16 GB  | Better reasoning, needs more RAM   |
| `gemma4:26b`    | ~18 GB  | MoE, strong quality                |
| `gemma4:31b`    | ~20 GB  | Largest, most capable (dense)      |

```bash
ollama pull gemma4:e4b
```

If you'd rather use a different model already on your machine (e.g. a Gemma 3
tag, or anything else Ollama supports), you can — see step 4.

## 3. Install Python dependencies

```bash
cd shoe-recommender
python -m venv .venv && source .venv/bin/activate   # optional but recommended
pip install -r requirements.txt
```

## 4. Run the app

```bash
python app.py
```

Then open **http://localhost:5000**.

By default the app calls Ollama at `http://localhost:11434` using the model
`gemma4:e4b`. Override either with environment variables:

```bash
export OLLAMA_HOST="http://localhost:11434"
export OLLAMA_MODEL="gemma4:12b"   # or gemma4:e2b, gemma3, etc.
python app.py
```

## Using it

1. Enter your height, weight, age, gender, and any disabilities or mobility
   considerations.
2. Tap the pain points on the body diagram (or the labels beside it) —
   select none if you're currently pain-free.
3. Select every activity you'll wear the shoes for.
4. Set your maximum budget with the slider or the number field.
5. Click **Find my shoes**. The app asks your local Gemma model for 2–4
   specific shoe models, each tied back to your pain points and activities,
   all at or under your budget.

A small green/red dot next to the page title shows whether the app can
currently reach Ollama.

## Troubleshooting

- **Red dot / "Couldn't reach Ollama"** — make sure `ollama serve` is
  running and reachable at the host in `OLLAMA_HOST`.
- **"model not found"** — run `ollama pull gemma4:e4b` (or whichever tag
  you set in `OLLAMA_MODEL`), then `ollama list` to confirm it's there.
- **Slow / times out** — CPU-only inference on larger tags can be slow.
  Switch to `gemma4:e2b` for faster responses, or wait — the request timeout
  is set to 120 seconds in `app.py` (`REQUEST_TIMEOUT`).
- **Model's response wasn't valid JSON** — rare, but some smaller/quantized
  models can wobble on structured output. Retry, or switch to a larger tag.

## Notes

- This tool is not medical advice. Pain points are used only to translate
  into footwear features (arch support, stability, toe box width, cushioning,
  etc.) — the model is explicitly instructed not to diagnose anything.
- Recommended shoe models come from the language model's training data, not
  a live product catalog or pricing feed, so treat prices as estimates and
  verify current pricing/availability before buying.
