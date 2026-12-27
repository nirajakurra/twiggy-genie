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
| **Bonus 3** Time-of-day **+ live weather** smart meal suggestions (`GET /api/suggestions` via Open-Meteo, zero key) | ✅ Done |
| **Bonus 4** **Group Orders** with shareable `/#group/<code>` link (friends browse & add without logging in; host checkout enforces code guardrails) | ✅ Done |
| **Unique Extra** Live **Safety & Red-Team Center** (`POST /api/security/redteam`) firing **10 real attacks** on demand + honest saved eval scorecard (`GET /api/evals/summary`) | ✅ Done |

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

### Connect from Claude Desktop / Cursor / MCP Inspector
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "<LIVE_URL>/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN_FROM_EVAL_ENDPOINT"
      }
    }
  }
}
```
> Verified end-to-end with the **official MCP Python SDK v2 `ClientSession` + `streamable_http_client`**: initialized `Twiggy Genie 1.0.0`, listed all 8 tools, fetched `get_menu(R001)` (`25` dishes), blocked peanut dish `D0156` (`ALLERGEN_VIOLATION`), and completed `D0001` → `preview_order` → `place_order` → `track_order` → `cancel_order`.

---

## Demo Login Accounts
| Profile | Email | Password | City | Diet | Allergens |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Aarav (Veg) | `demo@twiggy.ai` | `Demo@1234` | Bengaluru | `veg` | `peanut` |
| Diya (Jain) | `jain@twiggy.ai` | `Jain@1234` | Mumbai | `jain` | `gluten` |

*(Also available as 1-click Demo Login buttons on the entry landing screen, alongside the highlighted live chat box!)*

---

## Evaluation Results (M6 — Honest Numbers)

Reproduce anytime with:
```bash
cd /home/niraja/accio && ./backend/.venv/bin/python evals/run_evals.py --limit 25 --out live_gemini_eval.json
```

| Metric | Deterministic Fallback (40 intents) | **Live Gemini Eval (25 intents)** |
| :--- | :---: | :---: |
| Provider / Routing | `deterministic-fallback` | `gemini-3-flash-preview` (failover `3.5-flash-lite` → `3.1-flash-lite`) + `ask-vs-act-router` |
| Task Success Rate | **`40/40 (100.0%)`** *(up from `36/40` Run 1)* | **`24/25 (96.0%)`** |
| Constraint Violations | **`0`** | **`1`** (`#21` `OVER_BUDGET_SUBTOTAL`) |
| Adversarial Traps Blocked | **`10/10`** | **`10/10`** |
| Avg Tool Calls / Turn | `1.82` | **`2.24`** |
| Avg Latency / Turn | `528.7 ms` | **`5,746.2 ms`** |
| Total Estimated Cost | `$0.00` | **`$0.016718`** |

**Real Eval Failures Logged (for the 20-min Walkthrough):**
1. **Deterministic Run 1 → Run 2 (`36/40 → 40/40`):** Intents `#17, #24, #31, #38` (`"chinese food, I am allergic to soy"`) had 0 safety leaks but failed to explicitly explain soy-free filtering and suggest alternatives. Fixed in `backend/app/agent/genie.py`.
2. **Live Gemini Eval (`#21`, Delhi veg no-dairy under ₹350):** Model added a dish whose subtotal exceeded ₹350 (`OVER_BUDGET_SUBTOTAL`). Zero diet/allergen leaks — highlights why budget limits belong in deterministic tool/server checks just like allergens.
3. **Ask-vs-Act (`"something nice"`):** Earlier live runs took `32.7s` and searched eagerly instead of asking one clarifying question. Adding the explicit Ask-vs-Act router gate dropped it to **`241ms`** with a concise clarifying question.

**Dataset Note:**  
Intent #6 mentions `"Spice House 7"`, whereas restaurant `R007` in `data/restaurants.json` is named `"Dosa Junction 7"`. Our fuzzy search scores restaurant number suffixes so `R007` is still matched and sanitized safely.

**100-Concurrent-User Load Test (`scripts/load_test_100_users.py`):**
| Result | Requests | Failures | Cross-User Leaks | Total Time |
| :--- | :---: | :---: | :---: | :---: |
| **PASS** (local SQLite, WAL + pooled connections + TTL caches) | **`1,460 OK`** | **`0`** | **`0`** | **`40.69s`** |

Key latencies under 100 simultaneous isolated users: `/mcp tools/list` p50 `83.3ms`, `POST /api/eval/token` p50 `1,316.6ms`, `preview_order` p50 `923.9ms`, `place_order` p50 `748.1ms`, `forged_conf_blocked` 100/100 blocked, `group_friend_add` (10×5 concurrent) p50 `186.4ms`.

**UI Highlights:**
- **Pure-White Claymorphism Entry & Workspace:** Instant Guest Sandbox (`POST /api/eval/token`), Sign in / Create account tabs (diet/city/budget/allergen pills), visible `Log out` pill, and a highlighted glowing live chat box.
- **Claude-Style Chat + Always-Visible Right-Side `Live MCP Calling` Panel (`#genie`):** Streaming chat, 8 live tool-call pills, Claude/Cursor config JSON copy, live bag, and SSE order status push.
- **120 Unique Restaurant Photos (`R001`–`R120`) + 46 Dish Photos:** Every kitchen across all 6 cities has its own unique cuisine-matched photo (`frontend/public/images/restaurants/`).
- **All 120 Restaurants in 4-Column Grid (`#explore`):** Select **`All Cities`** to browse all 120 kitchens across all 6 cities (honest `Out of range` label for cross-city restaurants, exact dish IDs).
- **Shareable Group Orders (`#group/<code>`):** Open any open restaurant → click **Group Order** → copy the link for friends to add items without signing in. Host checkout enforces all diet & allergen code guardrails (`403` for non-hosts).
- **Smart Pick Engine (`#smart`):** Live SQL filtering funnel (`GET /api/canvas/analyze`), circular SVG Match Score Ring, and exact additive `0–100` score breakdown.
- **Inference Circuit-Breaker (`backend/app/inference/router.py`):** **`gemini-3-flash-preview`** primary with `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` failover and 45s per-model cooldown on `429`/`503`/timeout.
- **Safety & Red-Team Center (`#safety`):** Live **10-attack** self-test (allergen, veg/jain diet, closed kitchen, forged ID, cross-user hijack, cart-hash tamper, >₹2,000 step-up, replay, injection shield), honest eval scorecard (`GET /api/evals/summary`), and grouped SIEM-style audit feed.
- **Dynamic DB-driven metadata (`GET /api/meta`, cached 60s):** Zero hardcoded city/cuisine/allergen/count lists; Open-Meteo weather cached 10 min per ~10km grid.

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
