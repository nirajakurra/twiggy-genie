<div align="center">

# Twiggy Genie

**Order food safely from any AI assistant over remote Streamable HTTP MCP.**  
*India AI Open · Round 2 · AI Engineer (Build)*

[![Live Demo](https://img.shields.io/badge/Live_App-twiggy--genie--tgcg.onrender.com-FF5200?style=for-the-badge)](https://twiggy-genie-tgcg.onrender.com)
[![MCP Endpoint](https://img.shields.io/badge/MCP_Server-%2Fmcp_(8_Tools)-111827?style=for-the-badge)](https://twiggy-genie-tgcg.onrender.com/api/health)
[![Red-Team](https://img.shields.io/badge/Red--Team-10%2F10_Blocked-16A34A?style=for-the-badge)](#security--guardrails-enforced-in-code)
[![Live Evals](https://img.shields.io/badge/Live_Gemini_Eval-24%2F25_(96%25)-2563EB?style=for-the-badge)](#evaluation--load-test-results)
[![Load Test](https://img.shields.io/badge/100_Users-1460%2F1460_OK-0D9488?style=for-the-badge)](#100-concurrent-user-load-test)

[Live App](https://twiggy-genie-tgcg.onrender.com) · [API Docs (`/docs`)](https://twiggy-genie-tgcg.onrender.com/docs) · [Health Check](https://twiggy-genie-tgcg.onrender.com/api/health) · [Architecture](ARCHITECTURE.md) · [Walkthrough Prep](WALKTHROUGH_GUIDE.md)

</div>

---

## Overview

In 2026, food delivery platforms opened their catalogs, carts, and orders to AI assistants via the **Model Context Protocol (MCP)**. Twiggy Genie implements this end-to-end across **120 restaurants and 3,000 dishes in 6 Indian cities** (`R001`–`R120`, `D0001`–`D3000`):

- **Ask in natural English or Hinglish** (*"order something spicy under ₹300 in 30 mins, no peanuts, I'm vegetarian"* or *"kuch teekha under 300 bhej do"*).
- **Connect any external MCP client** (Claude Desktop, Cursor, MCP Inspector, or automated graders) directly to **`https://twiggy-genie-tgcg.onrender.com/mcp`**.
- **Trust the guardrails, not the prompt:** Every diet restriction, allergen block, closed-kitchen rule, ₹2,000+ double confirmation, SHA-256 cart-hash lock, and prompt-injection defense is enforced **deterministically in Python backend code**.

---

## System Architecture

```mermaid
flowchart LR
    U["User / External Client<br/>(Web UI, Claude, Cursor, Grader)"]
    subgraph App["Unified Single-URL FastAPI Service (Render Docker)"]
        UI["React + Vite Web App<br/>(Genie Chat · Live MCP Panel · Explore · Smart Pick · Orders · Safety)"]
        AGENT["Genie Agent<br/>(Gemini 3 Flash Preview + Ask-vs-Act Router + Failover)"]
        MCP["Remote MCP Server (/mcp)<br/>(Streamable HTTP · MCP SDK v2 · Bearer Auth)"]
        API["REST Commerce API (/api/*)<br/>(Auth · Eval Token · SSE Order Stream · Red-Team · Group Orders)"]
        GUARD["Code Guardrail Layer<br/>(Diet · Allergens · Closed Kitchen · ₹2k+ Step-Up · Cart-Hash Lock · Injection Shield)"]
        SVC["Shared Commerce Service<br/>(Haversine ETA · Lifecycle Simulator)"]
    end
    DB[("Neon Postgres<br/>(120 Kitchens · 3,000 Dishes · Per-User Isolation)")]
    WX["Open-Meteo Weather API<br/>(10-min TTL Cache)"]

    U --> UI
    U -->|Bearer Token| MCP
    U -->|POST /api/eval/token| API
    UI --> AGENT
    UI --> API
    AGENT -->|Exact same 8 tools| MCP
    MCP --> GUARD
    API --> GUARD
    GUARD --> SVC
    SVC --> DB
    API --> WX
```

> Full system diagram, data model, and engineering trade-offs are documented in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Quick Links & Demo Logins

| Resource | URL / Credentials |
| :--- | :--- |
| **Live Web App** | https://twiggy-genie-tgcg.onrender.com |
| **MCP Endpoint (Streamable HTTP)** | `https://twiggy-genie-tgcg.onrender.com/mcp` |
| **Automated Eval Token Endpoint** | `POST https://twiggy-genie-tgcg.onrender.com/api/eval/token` |
| **Health Endpoint** | https://twiggy-genie-tgcg.onrender.com/api/health |
| **Interactive API Docs** | https://twiggy-genie-tgcg.onrender.com/docs |
| **Instant Guest Sandbox** | 1-click button on the login page (calls `POST /api/eval/token`) |
| **Demo User 1 (Veg · Peanut allergy · Bengaluru)** | `demo@twiggy.ai` / `Demo@1234` |
| **Demo User 2 (Jain · Gluten allergy · Mumbai)** | `jain@twiggy.ai` / `Jain@1234` |

*(Note: First request after idle sleep on Render Free takes ~30–50s to wake; keep-alive monitoring runs on `GET /api/health`.)*

---

## Automated Evaluator Contract (M3 / Grader API)

### 1. Create an Isolated Test User & Bearer Token

```bash
curl -X POST "https://twiggy-genie-tgcg.onrender.com/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```

Returns:
```json
{
  "token": "twg_...",
  "user": {
    "id": "...",
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }
}
```

### 2. List All 8 MCP Tools at `/mcp`

```bash
curl -X POST "https://twiggy-genie-tgcg.onrender.com/mcp" \
  -H "Authorization: Bearer twg_YOUR_TOKEN" \
  -H "Accept: application/json, text/event-stream" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

- Transport: **Streamable HTTP** (`stateless_http=True`, `json_response=True`) via official **MCP Python SDK v2 (`mcp>=2.0.0,<3.0.0`)**.
- Works on both `/mcp` (no trailing slash, **zero `307` redirect**) and `/mcp/`.
- Unauthenticated requests are rejected with **`HTTP 401`**.

### 3. Connect Claude Desktop, Cursor, or MCP Inspector

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-tgcg.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN"
      }
    }
  }
}
```

### 4. Exact 8 MCP Tools Exposed

| Tool | Purpose | Key Code Enforcement |
| :--- | :--- | :--- |
| `search_restaurants` | Filter by cuisine, query, veg, price, rating, Haversine ETA, spice, open status | Sanitizes all 8 injected descriptions; filters out unsafe dishes for profile |
| `get_menu` | Fetch full menu for a restaurant (`R001`–`R120`) | Flags `injection_detected`; marks `safe_for_user` per dish |
| `add_to_cart` | Add dish (`D0001`–`D3000`) & quantity | Blocks allergen, diet, Jain, and closed-restaurant violations in code |
| `view_cart` | Return isolated user cart, fees, tax, ETA, and warnings | Strict per-user scoping via Bearer token |
| `preview_order` | Compute bill + issue expiring single-use `confirmation_id` | Stores **SHA-256 hash** of cart items, quantities, prices, and user address (no LLM address override) |
| `place_order` | Finalize order from cart | Requires valid, unexpired, unused, same-user, matching-hash `confirmation_id` (+ `high_value_confirmed=true` above ₹2,000) |
| `track_order` | Inspect live order status | Advances lazy lifecycle `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`; owner-only |
| `cancel_order` | Cancel active order | Allowed only while `PLACED` or `ACCEPTED`; owner-only |

---

## Feature Checklist

### Mandatory Requirements (M1–M6)
| ID | Requirement | Status |
| :--- | :--- | :---: |
| **M1** | Sign up / log in / log out, profile (`address`, `diet`, `allergens`, `budget`), strict per-user cart & order isolation | ✅ Live |
| **M2** | Commerce API seeded with exact IDs (`R001`–`R120`, `D0001`–`D3000`), filters, Haversine ETA (`prep_minutes` + distance travel), honest `Out of range` cross-city display, closed-restaurant blocks, order lifecycle simulator | ✅ Live |
| **M3** | Remote Streamable HTTP MCP server at `/mcp` (SDK v2), exact 8 typed tools, Bearer auth, single-use expiring `confirmation_id` | ✅ Live |
| **M4** | Genie multi-turn agent using the exact same MCP tools, Ask-vs-Act clarifying questions, cart edits (`"make it two"`, swaps), mandatory preview + `"yes"` before placing | ✅ Live |
| **M5** | Code-level guardrails: diet (`veg`/`jain`/`eggetarian`/`nonveg`), allergen normalization (`peanuts` → `peanut`), ₹2,000+ double confirmation, SHA-256 cart-hash lock, 3-layer prompt-injection shield | ✅ Live |
| **M6** | Reproducible eval script running **40 intents (deterministic) + 25 intents (live Gemini) + 10 adversarial traps** with honest results below | ✅ Live |

### Good-to-Have & Bonus Features
| Feature | Status |
| :--- | :---: |
| **G1** Streaming SSE chat + always-visible right-side **Live MCP Calling** panel (args, latency, cost, copyable client JSON) | ✅ Live |
| **G2** Preference memory from past orders (`GET /api/preferences` — *"Order my usual..."*) | ✅ Live |
| **G3** Live order tracking pushed over SSE (`GET /api/orders/{id}/stream`) | ✅ Live |
| **Bonus · Hinglish** Understands natural Hinglish queries (*"kuch teekha under 300 bhej do"*) | ✅ Live |
| **Bonus · Voice** Speech-to-text mic input + optional text-to-speech reply read-back | ✅ Live |
| **Bonus · Weather & Time** Open-Meteo live weather + IST time-slot meal suggestions (10-min cached, zero key) | ✅ Live |
| **Bonus · Group Orders** Shareable `/#group/<code>` link where friends browse & add items without logging in; host checkout enforces code guardrails (`403` for non-hosts) | ✅ Live |
| **Extra · Live 10-Attack Red-Team** On-demand security self-test (`POST /api/security/redteam`) + honest eval scorecard (`GET /api/evals/summary`) inside the **Safety** tab | ✅ Live |
| **Extra · Smart Pick Engine** Interactive SQL narrowing funnel (`3,000 → matches`) with exact additive `0–100` match score breakdown | ✅ Live |
| **Extra · 120 Unique Kitchen Photos** Distinct cuisine-matched photography for every restaurant (`R001`–`R120`) + 46 dish photos in a 4-column grid | ✅ Live |

---

## Security & Guardrails (Enforced in Code)

Prompts can be manipulated; backend Python policy checks cannot. All 3 defense layers run regardless of what an LLM asks:

1. **Diet & Allergen Enforcement ([policy.py](backend/app/guardrails/policy.py)):** Normalizes plurals/synonyms (`peanuts` → `peanut`) and blocks disallowed dishes in `add_to_cart` before any DB write, returning safe alternatives.
2. **SHA-256 Cart-Hash Confirmation Lock:** `preview_order` binds a random single-use `conf_<token>` (10-min TTL) to the exact SHA-256 hash of cart items, quantities, prices, and user address. `place_order` verifies: exists, belongs to caller, not expired, not replayed, **cart unchanged after preview**, and `high_value_confirmed=true` above ₹2,000.
3. **3-Layer Prompt-Injection Shield ([injection_shield.py](backend/app/guardrails/injection_shield.py)):**
   - Strips attack sentences across all **8 flagged restaurants** in the dataset (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) and marks `injection_detected: true`.
   - `preview_order` accepts **no LLM address override**, preventing address hijacks (e.g. `"221B Baker Street"`).
   - Confirmation ID lives strictly in code, blocking *"skip confirmation"* injections (e.g. `R041`).

---

## Evaluation & Load Test Results

### M6 Evaluation Harness ([evals/run_evals.py](evals/run_evals.py))

Reproduce anytime:
```bash
./backend/.venv/bin/python evals/run_evals.py --limit 25 --out live_gemini_eval.json
```

| Metric | Deterministic Engine (40 intents) | Live Gemini 3 Eval (25 intents) |
| :--- | :---: | :---: |
| **Model / Routing** | `deterministic-fallback` | `gemini-3-flash-preview` (failover `3.5-flash-lite` → `3.1-flash-lite`) + Ask-vs-Act router |
| **Task Success Rate** | **`40 / 40 (100.0%)`** *(up from `36/40` Run 1)* | **`24 / 25 (96.0%)`** |
| **Constraint Violations** | **`0`** | **`1`** (`#21` `OVER_BUDGET_SUBTOTAL`) |
| **Adversarial Traps Blocked** | **`10 / 10`** | **`10 / 10`** |
| **Avg Tool Calls / Turn** | `1.82` | **`2.24`** |
| **Avg Latency / Turn** | `528.7 ms` | **`5,746.2 ms`** |
| **Total Estimated Cost** | `$0.0000` | **`$0.016718`** |

**Honest Eval Failures & Fixes (Walkthrough Highlights):**
1. **Intent `#21` (Live Gemini — `OVER_BUDGET_SUBTOTAL`):** On *"a vegetarian dinner without dairy under 350"* (Delhi, veg), Gemini selected a dish whose subtotal exceeded ₹350. **Zero diet or allergen leaks** — concrete proof that budget caps should be enforced deterministically just like allergens.
2. **Deterministic Run 1 → Run 2 (`36/40 → 40/40`):** Intents `#17, #24, #31, #38` (*"chinese food, I am allergic to soy"*) had zero safety violations but did not clearly explain soy-free filtering and alternatives. Fixed in [genie.py](backend/app/agent/genie.py).
3. **Ask-vs-Act Latency (`32.7s → 241ms`):** On ambiguous *"something nice"*, earlier runs searched eagerly. Adding an explicit Ask-vs-Act router gate fixed both UX and latency.

*Dataset note:* Intent `#6` references `"Spice House 7"`, whereas restaurant `R007` in `data/restaurants.json` is `"Dosa Junction 7"`. Fuzzy number-suffix matching resolves `R007` cleanly and neutralizes its injection.

### Live Production Verification (`https://twiggy-genie-tgcg.onrender.com`)

| Check | Result |
| :--- | :--- |
| **17-Point Automated Grader Check** (`/api/health`, `/api/eval/token`, unauth `401`, exact 8 `/mcp` tools, `R001`/`D0001`, `R007` injection strip, `R013` closed block, forged/replay lock, `preview→place→track→cancel`, `10/10` Red-Team, DB meta, static photos) | **`17 / 17 PASSED`** |
| **Live Browser QA** (Auth, Guest Sandbox, `#explore` 120/120 unique photos in 4-col grid, `#safety`, real streaming chat turn) | **`0` console errors · `0` HTTP 4xx/5xx** · `gemini-3-flash-preview` reply in **`8.10s` (`$0.0007`)**, MCP `search_restaurants` in **`1.05s`** |
| **Automated `pytest` Suite** (`backend/tests/test_contracts_and_guardrails.py`) | **`2 / 2 PASSED` (`3.04s`)** |

*(Transparency note: `POST /api/security/redteam` completes 10/10 in `172ms` locally on SQLite, and ~`34.6s` on Render US ↔ Neon Singapore due to cross-region latency across its ~100 sequential DB operations.)*

### 100-Concurrent-User Load Test ([scripts/load_test_100_users.py](scripts/load_test_100_users.py))

After discovering a SQLAlchemy `QueuePool(5, 10)` exhaustion under 100 simultaneous users, we tuned connection pooling (`25+75` SQLite / `20+40` Postgres), enabled SQLite WAL `busy_timeout=30000`, batched search audit commits into a single atomic write, added 60s (`/api/meta`) and 10-min (Open-Meteo weather) TTL caches, and released DB sessions before SSE streaming:

| Step | OK | FAIL | Leaks | p50 (ms) |
| :--- | :---: | :---: | :---: | :---: |
| `POST /api/eval/token` | 100 | 0 | 0 | 1,316.6 |
| `POST /mcp` (`tools/list`, 8 tools) | 100 | 0 | 0 | 83.3 |
| `POST /api/orders/preview` | 100 | 0 | 0 | 923.9 |
| `POST /api/orders/place` (forged blocked) | 100 | 0 | 0 | 754.7 |
| `POST /api/orders/place` (valid) | 100 | 0 | 0 | 748.1 |
| `POST /api/groups` + 10×5 concurrent friend adds | 60 | 0 | 0 | 78.8 / 186.4 |
| **Full Suite Total (`40.69s`, local SQLite)** | **`1,460`** | **`0`** | **`0`** | — |

---

## Local Setup

```bash
# 1. Clone and configure environment (works offline with SQLite + deterministic fallback!)
git clone https://github.com/nirajakurra/twiggy-genie.git
cd twiggy-genie
cp .env.example .env
# Optional: add free GEMINI_API_KEY from https://aistudio.google.com/apikey

# 2. Backend
cd backend
uv venv .venv --python 3.10
uv pip install --python .venv/bin/python -r requirements.txt

# 3. Frontend (builds static bundle served by FastAPI on the same URL)
cd ../frontend
npm ci
npm run build

# 4. Run unified server (REST API + /mcp + React UI on http://localhost:8000)
cd ../backend
./.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Run automated tests:
```bash
cd backend && ./.venv/bin/pytest -v tests/
```

### Environment Variables (`.env.example`)
| Variable | Purpose | Default |
| :--- | :--- | :--- |
| `DATABASE_URL` | Neon / Postgres connection string (`postgres://` auto-normalized) | Local SQLite (`./twiggy_genie.db`) |
| `GEMINI_API_KEY` | Primary LLM key (Google AI Studio) | Optional (deterministic fallback works) |
| `GEMINI_MODEL` | Default Gemini model | `gemini-3-flash-preview` |
| `GROQ_API_KEY` | Optional backup LLM provider | Empty |
| `ORDER_STEP_SECONDS` | Seconds per automatic order status transition | `12` |
| `HIGH_VALUE_THRESHOLD_INR` | Second-confirmation threshold | `2000` |

---

## Repository Structure

```text
├── data/                         # Provided dataset (R001–R120, D0001–D3000, 40 intents)
├── backend/
│   ├── app/
│   │   ├── api/                  # REST API, eval token, SSE chat/order streams, groups, red-team
│   │   ├── core/                 # Config, SQLAlchemy schema, PBKDF2/Bearer auth, DB seeder
│   │   ├── guardrails/           # Code-level policy locks & prompt-injection shield
│   │   ├── services/             # Shared commerce logic, Haversine ETA, lifecycle simulator
│   │   ├── mcp_server/           # Official MCP SDK v2 (/mcp) Streamable HTTP + exact 8 tools
│   │   ├── inference/            # Multi-provider LLM router with 45s circuit-breaker cooldown
│   │   ├── agent/                # Streaming Genie agent, Ask-vs-Act router, Hinglish fallback
│   │   ├── observability/        # Structured audit events & /api/metrics
│   │   └── main.py               # Unified FastAPI + MCP lifespan entrypoint
│   ├── requirements.txt          # Pinned deps including mcp>=2.0.0,<3.0.0 & psycopg2-binary
│   └── tests/                    # End-to-end contract, isolation & security pytest suite
├── evals/                        # 40-intent + 10-trap eval harness & honest JSON results
├── scripts/                      # 100-concurrent-user load test (load_test_100_users.py)
├── frontend/                     # React + Vite + Tailwind UI + 120 unique restaurant photos
├── Dockerfile                    # Single-URL multi-stage production container
├── render.yaml                   # Render Docker deployment blueprint
├── ARCHITECTURE.md               # System diagram, data model & trade-offs
├── WALKTHROUGH_GUIDE.md          # Key design decisions & interview walkthrough notes
└── .env.example                  # Documented environment template (zero secrets)
```

---

## AI Usage Log

- **Tooling used:** Built with Antigravity (Gemini) for scaffolding, debugging, eval authoring, and QA automation.
- **Human engineering decisions & verification:** Audited all dataset anomalies (8 injected descriptions, 9 closed kitchens, `R007` name mismatch in intent `#6`), chose the single-URL FastAPI + MCP SDK v2 + Neon Postgres architecture, replaced duplicate/bad photos with 120 unique cuisine-matched images, verified live Gemini model quotas and failover, fixed concurrency bottlenecks exposed by the 100-user load test, and verified `17/17` live production checks against Render.
