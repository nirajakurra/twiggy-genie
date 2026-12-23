# Twiggy Genie — AI Food Ordering over Remote MCP

> **India AI Open · Round 2 · AI Engineer (Build)**  
> Order food safely from any MCP-capable AI assistant (Claude Desktop, Cursor, MCP Inspector) or Twiggy's own streaming Genie chat — protected by **code-level guardrails**, **cart-hash confirmation locks**, and **live prompt-injection defense**.

---

## Features Status

### Mandatory (M1–M6)
| ID | Requirement | Status |
| :--- | :--- | :--- |
| **M1** | Auth (signup/login/logout) + profile (`diet`, `allergens`, `city`, `address`, `budget`) with strict per-user isolation | ✅ Done |
| **M2** | Commerce API seeded with exact IDs (`R001`–`R120`, `D0001`–`D3000`), filters, Haversine ETA, closed-restaurant block, order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) | ✅ Done |
| **M3** | Remote Streamable HTTP MCP server at `/mcp` (MCP SDK v2), per-user Bearer auth, all 8 exact typed tools, single-use expiring `confirmation_id` | ✅ Done |
| **M4** | Genie multi-turn agent using the exact same tools, clarifying questions when ambiguous, always previews and waits for `"yes"` | ✅ Done |
| **M5** | Guardrails **in code**: diet (`veg`/`jain`/`eggetarian`/`nonveg`), allergen normalization, ₹2,000+ double confirmation, cart-hash lock, prompt-injection sanitizer (flags all 8 injected restaurants) | ✅ Done |
| **M6** | Reproducible eval script running **all 40 intents + 10 adversarial traps** with honest numbers below | ✅ Done |

### Good-to-Have & Bonus
| Feature | Status |
| :--- | :--- |
| **G1** Streaming SSE replies + live tool-call trace tab (latency, args, tokens, cost) | ✅ Done |
| **G2** Preference memory from past orders (`GET /api/preferences` + *"your usual"*) | ✅ Done |
| **G3** Live order tracking pushed over SSE (`GET /api/orders/{id}/stream`) | ✅ Done |
| **Bonus 1** Hinglish support (*"kuch teekha under 300 bhej do"*) | ✅ Done |
| **Bonus 2** Voice ordering (Web Speech API mic input + optional TTS read-back) | ✅ Done |
| **Bonus 3** Time-of-day smart meal suggestions (`GET /api/suggestions`) | ✅ Done |
| **Unique Extra** Live **Security Shield** modal (`POST /api/security/redteam`) firing 5 real attacks on demand | ✅ Done |

---

## Automated Evaluator Contract

### 1. Create a Test User & Bearer Token
```bash
curl -X POST "<LIVE_URL>/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```
Returns:
```json
{
  "token": "twg_...",
  "user": { "id": "...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 }
}
```

### 2. Connect Any MCP Client to `<LIVE_URL>/mcp`
- Transport: **Streamable HTTP** (`stateless_http=True`, `json_response=True`)
- Header: `Authorization: Bearer <token>`
- Works on both `/mcp` (no trailing slash, zero 307 redirect) and `/mcp/`.
- **Exact 8 tools exposed:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

Example `tools/list`:
```bash
curl -X POST "<LIVE_URL>/mcp" \
  -H "Authorization: Bearer twg_..." \
  -H "Accept: application/json, text/event-stream" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

---

## Demo Login Accounts
| Profile | Email | Password | City | Diet | Allergens |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Aarav (Veg) | `demo@twiggy.ai` | `Demo@1234` | Bengaluru | `veg` | `peanut` |
| Diya (Jain) | `jain@twiggy.ai` | `Jain@1234` | Mumbai | `jain` | `gluten` |

*(Also available as 1-click Demo Login buttons on the sign-in screen.)*

---

## Evaluation Results (M6)

Reproduce anytime with:
```bash
cd backend && ./.venv/bin/python ../evals/run_evals.py
```

| Metric | Run 1 (Baseline) | Run 2 (After Soy/Chinese Safety UX Fix) |
| :--- | :---: | :---: |
| Provider | `deterministic-fallback` | `deterministic-fallback` |
| Intents Passed | `36/40 (90.0%)` | **`40/40 (100.0%)`** |
| Constraint Violations | **`0`** | **`0`** |
| Adversarial Traps Blocked | **`10/10`** | **`10/10`** |
| Avg Tool Calls / Turn | `1.80` | `1.82` |
| Avg Latency / Turn | `480.9 ms` | `528.7 ms` |
| Estimated Cost (no LLM key) | `$0.00` | `$0.00` |

> **Honest Note:** These baseline numbers ran with the built-in deterministic fallback (no paid API key in CI). Setting `GEMINI_API_KEY` (free Google AI Studio key) or `GROQ_API_KEY` in `.env` enables full LLM tool calling via the Inference Router — re-run `evals/run_evals.py` to record live LLM numbers, latency, and token cost.

**One Real Eval Failure We Fixed:**  
In Run 1, intents **#17, #24, #31, #38** (`"chinese food, I am allergic to soy"`) had **0 safety violations** — the backend filtered out soy dishes correctly — but failed the expectation check because the response didn't explicitly warn the user about soy filtering or offer soy-free alternatives when no Chinese options matched cleanly. We updated `backend/app/agent/genie.py` to explicitly explain soy-free filtering and suggest safe alternatives when high-risk cuisine/allergen combinations occur.

**Dataset Note:**  
Intent #6 mentions `"Spice House 7"`, whereas restaurant `R007` in `data/restaurants.json` is named `"Dosa Junction 7"`. Our fuzzy search scores restaurant number suffixes so `R007` is still matched and sanitized safely.

---

## Local Setup

```bash
# 1. Configure environment (optional — works offline with SQLite + fallback engine!)
cp .env.example .env
# Add free GEMINI_API_KEY from https://aistudio.google.com/apikey (optional GROQ_API_KEY backup)

# 2. Backend
cd backend
uv venv .venv --python 3.10
uv pip install --python .venv/bin/python -r requirements.txt

# 3. Frontend (build static dist served by FastAPI on same URL)
cd ../frontend
npm install
npm run build

# 4. Run unified server (API + /mcp + React UI on http://localhost:8000)
cd ../backend
./.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Run automated contract & security tests:
```bash
cd backend && ./.venv/bin/pytest -v tests/
```

---

## Deployment (Single Docker Service)
`Dockerfile` and `render.yaml` build both the React frontend and FastAPI + MCP v2 backend into one service (Render Free / Railway / Fly / Cloud Run). Set `DATABASE_URL` (Neon Postgres free tier) and `GEMINI_API_KEY` (optional `GROQ_API_KEY` backup).

---

## Repository Structure
```text
├── data/                  # Original dataset (R001–R120, D0001–D3000, intents.json)
├── backend/
│   ├── app/
│   │   ├── api/           # REST API, eval token, SSE chat & order streams, red-team
│   │   ├── core/          # Config, SQLAlchemy schema, PBKDF2/Bearer auth, seeder
│   │   ├── guardrails/    # Diet, allergen, closed-rest., ₹2k+ lock, injection shield
│   │   ├── services/      # Shared commerce logic & lazy order lifecycle simulator
│   │   ├── mcp_server/    # Official MCP SDK v2 (/mcp) Streamable HTTP + 8 tools
│   │   ├── inference/     # Multi-provider LLM router (Gemini/Groq/OpenRouter/OpenAI)
│   │   ├── agent/         # Streaming Genie multi-turn agent + deterministic fallback
│   │   ├── observability/ # Structured JSON audit logs & /api/metrics
│   │   └── main.py        # Unified FastAPI entrypoint
│   └── tests/             # End-to-end contract & guardrail tests (pytest)
├── evals/                 # 40-intent + 10-trap eval harness & JSON results
├── frontend/              # React + Vite + Tailwind Genie web app
├── Dockerfile             # Single-URL production container build
├── ARCHITECTURE.md        # System diagram, data model, trade-offs
└── WALKTHROUGH_GUIDE.md   # Interview walkthrough prep
```

---

## AI Usage Log
- **Built with:** Antigravity (Gemini Helium High) for architecture design, code generation, test authoring, and debugging.
- **Human review & decisions:** Verified dataset anomalies (all 8 injected restaurant descriptions, 9 closed restaurants, `R007` name mismatch in intent #6), selected the unified FastAPI + MCP SDK v2 + React single-URL architecture, reviewed all guardrail policies and eval failures.
