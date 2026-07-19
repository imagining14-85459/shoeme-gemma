"""
Daily Comfort Shoe Recommender
--------------------------------
A tiny Flask app that collects biometrics, pain points, activities and a
budget from the user, builds a grounded prompt, and asks a local Gemma
model (served by Ollama) for structured shoe recommendations.

Run:
    ollama pull gemma4:e4b      # one-time download
    ollama serve                # if not already running
    pip install -r requirements.txt
    python app.py
    open http://localhost:5000
"""

import json
import os
from pathlib import Path

import requests
from flask import Flask, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
app = Flask(
    __name__,
    template_folder=str(BASE_DIR / "templates"),
    static_folder=str(BASE_DIR / "static"),
)

OLLAMA_HOST = os.environ.get("OLLAMA_HOST", "http://localhost:11434")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "gemma4:e4b")
REQUEST_TIMEOUT = 120  # seconds, local generation can be slow on CPU

# ---------------------------------------------------------------------------
# JSON schema Ollama must fill in. Passing this as `format` forces the model
# to emit valid, parseable JSON instead of free-form prose.
# ---------------------------------------------------------------------------
RECOMMENDATION_SCHEMA = {
    "type": "object",
    "properties": {
        "recommendations": {
            "type": "array",
            "minItems": 1,
            "maxItems": 4,
            "items": {
                "type": "object",
                "properties": {
                    "shoe_name": {"type": "string"},
                    "brand": {"type": "string"},
                    "estimated_price_usd": {"type": "number"},
                    "why_it_fits": {"type": "string"},
                    "targets_pain_points": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    "best_for_activities": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    "key_features": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                },
                "required": [
                    "shoe_name",
                    "brand",
                    "estimated_price_usd",
                    "why_it_fits",
                    "targets_pain_points",
                    "best_for_activities",
                    "key_features",
                ],
            },
        },
        "fit_notes": {
            "type": "string",
            "description": "Sizing / width / support notes derived from the biometrics and disabilities provided.",
        },
        "general_advice": {
            "type": "string",
            "description": "General daily-comfort advice (e.g. rotation, insoles, break-in period).",
        },
        "budget_summary": {
            "type": "string",
            "description": "One sentence confirming how the picks respect the stated budget.",
        },
    },
    "required": [
        "recommendations",
        "fit_notes",
        "general_advice",
        "budget_summary",
    ],
}

SYSTEM_PROMPT = """You are a knowledgeable footwear fitting assistant. You recommend \
real, currently-sold comfort and athletic shoe models suited to a person's body, pain \
points, activities, and budget. You are not a medical professional and never diagnose \
conditions; you translate reported pain points into footwear features (stability, \
cushioning, arch support, toe box width, ankle support, etc.). Every recommendation's \
estimated_price_usd must be at or under the stated maximum budget. Prefer shoe models \
that are well known and easy to find online or in stores. Always respond by filling in \
the provided JSON schema exactly, with no extra commentary outside the schema fields."""


def build_user_prompt(data: dict) -> str:
    bio = data.get("biometrics", {})
    pain_points = data.get("painPoints", []) or ["None reported"]
    activities = data.get("activities", []) or ["General daily wear"]
    budget = data.get("budget")

    disabilities = bio.get("disabilities", "").strip() or "None reported"

    lines = [
        "Recommend daily comfort shoes for the following person.",
        "",
        "BIOMETRICS",
        f"- Height: {bio.get('height', 'unspecified')}",
        f"- Weight: {bio.get('weight', 'unspecified')}",
        f"- Age: {bio.get('age', 'unspecified')}",
        f"- Gender: {bio.get('gender', 'unspecified')}",
        f"- Disabilities / mobility considerations: {disabilities}",
        "",
        f"PHYSICAL PAIN POINTS: {', '.join(pain_points)}",
        "",
        f"TYPES OF ACTIVITY: {', '.join(activities)}",
        "",
        f"MAXIMUM BUDGET (USD): ${budget}",
        "",
        "Recommend 2-4 specific shoe models. Every estimated_price_usd must be less than "
        "or equal to the maximum budget. Tie each recommendation's features back to the "
        "reported pain points and activities.",
    ]
    return "\n".join(lines)


@app.route("/")
def index():
    return render_template("index.html", default_model=OLLAMA_MODEL)


@app.route("/api/recommend", methods=["POST"])
def recommend():
    data = request.get_json(force=True, silent=True) or {}

    budget = data.get("budget")
    if not budget or float(budget) <= 0:
        return jsonify({"error": "Please provide a maximum budget greater than $0."}), 400

    payload = {
        "model": data.get("model") or OLLAMA_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_user_prompt(data)},
        ],
        "format": RECOMMENDATION_SCHEMA,
        "stream": False,
        "options": {"temperature": 0.4},
    }

    try:
        resp = requests.post(
            f"{OLLAMA_HOST}/api/chat", json=payload, timeout=REQUEST_TIMEOUT
        )
        resp.raise_for_status()
    except requests.exceptions.ConnectionError:
        return (
            jsonify(
                {
                    "error": (
                        "Couldn't reach Ollama at "
                        f"{OLLAMA_HOST}. Make sure it's running (`ollama serve`) "
                        "and the model is pulled (`ollama pull "
                        f"{payload['model']}`)."
                    )
                }
            ),
            502,
        )
    except requests.exceptions.Timeout:
        return jsonify({"error": "Ollama took too long to respond. Try a smaller model tag (e.g. gemma4:e2b)."}), 504
    except requests.exceptions.HTTPError as e:
        return jsonify({"error": f"Ollama returned an error: {e}"}), 502

    body = resp.json()
    content = body.get("message", {}).get("content", "")

    try:
        parsed = json.loads(content)
    except json.JSONDecodeError:
        return (
            jsonify(
                {
                    "error": "The model's response wasn't valid JSON. Try again, or switch to a larger model tag.",
                    "raw": content,
                }
            ),
            502,
        )

    # Safety net: drop any recommendation that slipped over budget.
    max_budget = float(budget)
    parsed["recommendations"] = [
        r
        for r in parsed.get("recommendations", [])
        if float(r.get("estimated_price_usd", 0)) <= max_budget
    ]

    return jsonify(parsed)


@app.route("/api/health")
def health():
    try:
        r = requests.get(f"{OLLAMA_HOST}/api/tags", timeout=5)
        r.raise_for_status()
        models = [m["name"] for m in r.json().get("models", [])]
        return jsonify({"ollama": "up", "models": models})
    except Exception as e:
        return jsonify({"ollama": "down", "error": str(e)}), 502


if __name__ == "__main__":
    app.run(debug=True, port=5000)
