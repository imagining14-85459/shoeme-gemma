// ------------------------------------------------------------------
// Daily Comfort Shoe Finder — client logic
// ------------------------------------------------------------------

const PAIN_POINTS = [
  "Back Pain", "Knee Pain", "Shoulder Pain", "Elbow Pain", "Ankle Pain",
  "Neck Pain", "Wrist Pain", "Arm Pain", "Leg Pain", "Hip Pain",
];

const ACTIVITIES = [
  "Walking", "Basketball", "Pickleball", "Football", "Soccer",
  "Tennis", "Table Tennis", "Volleyball", "Running",
];

const state = {
  painPoints: new Set(),
  activities: new Set(),
};

// ---------- Build pain list (mirrors SVG markers) ----------
const painListEl = document.getElementById("pain-list");
PAIN_POINTS.forEach((label) => {
  const li = document.createElement("li");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = label;
  btn.dataset.pain = label;
  btn.addEventListener("click", () => togglePain(label));
  li.appendChild(btn);
  painListEl.appendChild(li);
});

function togglePain(label) {
  if (state.painPoints.has(label)) {
    state.painPoints.delete(label);
  } else {
    state.painPoints.add(label);
  }
  syncPainUI();
}

function syncPainUI() {
  document.querySelectorAll(".pt").forEach((el) => {
    el.classList.toggle("selected", state.painPoints.has(el.dataset.pain));
  });
  document.querySelectorAll(".pain-list button").forEach((el) => {
    el.classList.toggle("selected", state.painPoints.has(el.dataset.pain));
  });
}

document.querySelectorAll(".pt").forEach((el) => {
  el.addEventListener("click", () => togglePain(el.dataset.pain));
});

// ---------- Build activity chips ----------
const chipRow = document.getElementById("activity-chips");
ACTIVITIES.forEach((label) => {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip";
  chip.textContent = label;
  chip.dataset.activity = label;
  chip.addEventListener("click", () => {
    if (state.activities.has(label)) {
      state.activities.delete(label);
    } else {
      state.activities.add(label);
    }
    chip.classList.toggle("selected", state.activities.has(label));
  });
  chipRow.appendChild(chip);
});

// ---------- Height unit toggle ----------
const heightUnit = document.getElementById("height-unit");
const inchesField = document.getElementById("height-val2");
function syncHeightUnit() {
  inchesField.style.display = heightUnit.value === "ftin" ? "block" : "none";
}
heightUnit.addEventListener("change", syncHeightUnit);
syncHeightUnit();

// ---------- Budget slider <-> number field ----------
const budgetSlider = document.getElementById("budget-slider");
const budgetValue = document.getElementById("budget-value");
budgetSlider.addEventListener("input", () => (budgetValue.value = budgetSlider.value));
budgetValue.addEventListener("input", () => {
  const v = Number(budgetValue.value);
  if (!Number.isNaN(v)) {
    budgetSlider.value = Math.min(Math.max(v, budgetSlider.min), budgetSlider.max);
  }
});

// ---------- Ollama health check ----------
async function checkHealth() {
  const dot = document.getElementById("model-dot");
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    if (data.ollama === "up") {
      dot.style.background = "#2F6E64";
      dot.title = "Ollama is reachable";
    } else {
      throw new Error("down");
    }
  } catch {
    dot.style.background = "#C0503F";
    dot.title = "Can't reach Ollama on localhost:11434";
  }
}
checkHealth();

// ---------- Form submit ----------
const form = document.getElementById("shoe-form");
const resultsEl = document.getElementById("results");
const submitBtn = document.getElementById("submit-btn");

function formatHeight() {
  const unit = heightUnit.value;
  const primary = document.getElementById("height-val").value;
  if (unit === "ftin") {
    const inches = document.getElementById("height-val2").value || 0;
    return primary ? `${primary} ft ${inches} in` : "";
  }
  return primary ? `${primary} cm` : "";
}

function formatWeight() {
  const unit = document.getElementById("weight-unit").value;
  const val = document.getElementById("weight-val").value;
  return val ? `${val} ${unit}` : "";
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const budget = Number(budgetValue.value);
  if (!budget || budget <= 0) {
    resultsEl.innerHTML = stateMsg("Enter a budget greater than $0.", true);
    return;
  }

  const payload = {
    biometrics: {
      height: formatHeight(),
      weight: formatWeight(),
      age: document.getElementById("age").value,
      gender: document.getElementById("gender").value,
      disabilities: document.getElementById("disabilities").value,
    },
    painPoints: Array.from(state.painPoints),
    activities: Array.from(state.activities),
    budget,
  };

  submitBtn.classList.add("loading");
  submitBtn.disabled = true;
  resultsEl.innerHTML = stateMsg("Thinking through fit, cushioning, and price\u2026", false);

  try {
    const res = await fetch("/api/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      resultsEl.innerHTML = stateMsg(data.error || "Something went wrong.", true);
      return;
    }
    renderResults(data, budget);
  } catch (err) {
    resultsEl.innerHTML = stateMsg(
      "Couldn't reach the local server. Is the Flask app still running?", true
    );
  } finally {
    submitBtn.classList.remove("loading");
    submitBtn.disabled = false;
  }
});

function stateMsg(text, isError) {
  return `<div class="state-msg${isError ? " error" : ""}">${escapeHtml(text)}</div>`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function renderResults(data, budget) {
  const recs = data.recommendations || [];

  if (recs.length === 0) {
    resultsEl.innerHTML = stateMsg(
      "No in-budget matches came back. Try raising the budget or removing an activity.",
      true
    );
    return;
  }

  const cards = recs
    .map((r) => {
      const painTags = (r.targets_pain_points || [])
        .map((p) => `<span class="tag pain-tag">${escapeHtml(p)}</span>`)
        .join("");
      const actTags = (r.best_for_activities || [])
        .map((a) => `<span class="tag">${escapeHtml(a)}</span>`)
        .join("");
      const features = (r.key_features || [])
        .map((f) => `<li>${escapeHtml(f)}</li>`)
        .join("");

      return `
        <article class="rec-card">
          <div class="rec-card-top">
            <div>
              <div class="rec-brand">${escapeHtml(r.brand || "")}</div>
              <h3 class="rec-name">${escapeHtml(r.shoe_name || "")}</h3>
            </div>
            <div class="rec-price">$${Number(r.estimated_price_usd || 0).toFixed(0)}</div>
          </div>
          <p class="rec-why">${escapeHtml(r.why_it_fits || "")}</p>
          ${features ? `<ul class="rec-features">${features}</ul>` : ""}
          <div class="rec-tags">${painTags}${actTags}</div>
        </article>`;
    })
    .join("");

  resultsEl.innerHTML = `
    <p class="results-intro">Your matches</p>
    <p class="results-budget-line">${recs.length} pick${recs.length === 1 ? "" : "s"}, all at or under $${budget}</p>
    <div class="rec-grid">${cards}</div>
    <div class="notes-grid">
      ${data.fit_notes ? noteCard("Fit notes", data.fit_notes) : ""}
      ${data.general_advice ? noteCard("Daily comfort tips", data.general_advice) : ""}
      ${data.budget_summary ? noteCard("Budget check", data.budget_summary) : ""}
    </div>`;

  resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
}

function noteCard(title, body) {
  return `<div class="note-card"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(body)}</p></div>`;
}
