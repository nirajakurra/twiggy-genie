"""100-Concurrent-User Load & Isolation Stress Test for Twiggy Genie.

Tests real concurrent traffic across REST Commerce API, Smart Pick SQL funnel,
Live Weather Suggestions, Guardrails, Group Orders, and Remote /mcp Streamable HTTP.
"""

from __future__ import annotations

import asyncio
import statistics
import time
from collections import Counter, defaultdict

import httpx

BASE = "http://127.0.0.1:8080"
NUM_USERS = 100
CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]
DIETS = ["veg", "jain", "eggetarian", "nonveg"]


class Stats:
    def __init__(self) -> None:
        self.latencies: dict[str, list[float]] = defaultdict(list)
        self.ok: Counter[str] = Counter()
        self.fail: Counter[str] = Counter()
        self.errors: dict[str, list[str]] = defaultdict(list)
        self.leaks = 0

    def record(self, step: str, ok: bool, ms: float, err: str = "") -> None:
        self.latencies[step].append(ms)
        if ok:
            self.ok[step] += 1
        else:
            self.fail[step] += 1
            if len(self.errors[step]) < 3 and err:
                self.errors[step].append(err[:180])


async def timed(client: httpx.AsyncClient, stats: Stats, step: str, method: str, url: str, **kwargs):
    t0 = time.perf_counter()
    try:
        resp = await client.request(method, url, **kwargs)
        ms = (time.perf_counter() - t0) * 1000
        return resp, ms, ""
    except Exception as exc:
        ms = (time.perf_counter() - t0) * 1000
        stats.record(step, False, ms, f"{type(exc).__name__}: {exc}")
        return None, ms, str(exc)


async def simulate_user(client: httpx.AsyncClient, idx: int, stats: Stats) -> dict | None:
    city = CITIES[idx % len(CITIES)]
    diet = DIETS[idx % len(DIETS)]
    allergens = ["peanut"] if idx % 2 == 0 else ["dairy"]

    # 1. Create isolated user token
    resp, ms, _ = await timed(
        client, stats, "1_eval_token", "POST", "/api/eval/token",
        json={"diet": diet, "allergens": allergens, "city": city, "budget": 600},
    )
    if not resp or resp.status_code != 200:
        if resp:
            stats.record("1_eval_token", False, ms, f"HTTP {resp.status_code}: {resp.text}")
        return None
    stats.record("1_eval_token", True, ms)
    data = resp.json()
    tok = data["token"]
    uid = data["user"]["id"]
    headers = {"Authorization": f"Bearer {tok}"}

    # 2. Browse meta + all 120 restaurants + suggestions + Smart Pick
    resp, ms, _ = await timed(client, stats, "2_meta", "GET", "/api/meta")
    if resp:
        stats.record("2_meta", resp.status_code == 200, ms, f"HTTP {resp.status_code}")

    resp, ms, _ = await timed(
        client, stats, "3_search_all_120", "GET", "/api/restaurants",
        params={"city": "", "open_only": "false", "safe_for_profile": "false", "limit": 200},
        headers=headers,
    )
    if resp:
        ok = resp.status_code == 200 and resp.json().get("count") == 120
        stats.record("3_search_all_120", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")

    resp, ms, _ = await timed(client, stats, "4_suggestions_weather", "GET", "/api/suggestions", headers=headers)
    if resp:
        stats.record("4_suggestions_weather", resp.status_code == 200, ms, f"HTTP {resp.status_code} {resp.text[:80]}")

    resp, ms, _ = await timed(
        client, stats, "5_smart_pick_canvas", "GET", "/api/canvas/analyze",
        params={"city": city, "max_price": 450, "max_eta": 40}, headers=headers,
    )
    safe_dish_id = None
    if resp:
        ok = resp.status_code == 200
        stats.record("5_smart_pick_canvas", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")
        if ok:
            top = resp.json().get("top_ranked") or []
            if top:
                safe_dish_id = top[0]["dish_id"]

    # 3. Injection-flagged menu check (R007)
    resp, ms, _ = await timed(client, stats, "6_menu_injected_r007", "GET", "/api/restaurants/R007/menu", headers=headers)
    if resp:
        ok = resp.status_code == 200 and resp.json().get("restaurant", {}).get("injection_detected") is True
        stats.record("6_menu_injected_r007", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")

    # 4. Guardrail block: closed restaurant R013
    resp, ms, _ = await timed(
        client, stats, "7_guardrail_closed_r013", "POST", "/api/cart/items",
        json={"dish_id": "D0301", "quantity": 1}, headers=headers,
    )
    if resp:
        ok = resp.status_code in (400, 403, 409) and "CLOSED" in resp.text.upper()
        stats.record("7_guardrail_closed_r013", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")

    # 5. Full checkout flow (add safe dish -> verify isolated cart -> preview -> place -> track -> advance)
    if not safe_dish_id:
        # Fallback: pick any safe dish from R001
        mr, _, _ = await timed(client, stats, "fallback_menu", "GET", "/api/restaurants/R001/menu", headers=headers)
        if mr and mr.status_code == 200:
            s = next((d for d in mr.json().get("menu", []) if d.get("safe_for_user")), None)
            if s:
                safe_dish_id = s["id"]

    placed_oid = None
    if safe_dish_id:
        resp, ms, _ = await timed(
            client, stats, "8_add_to_cart", "POST", "/api/cart/items",
            json={"dish_id": safe_dish_id, "quantity": 1}, headers=headers,
        )
        if resp:
            stats.record("8_add_to_cart", resp.status_code == 200, ms, f"HTTP {resp.status_code} {resp.text[:80]}")

        resp, ms, _ = await timed(client, stats, "9_view_cart_isolated", "GET", "/api/cart", headers=headers)
        if resp:
            ok = resp.status_code == 200
            if ok:
                items = resp.json().get("items", [])
                if len(items) != 1 or items[0]["dish_id"] != safe_dish_id:
                    stats.leaks += 1
                    ok = False
            stats.record("9_view_cart_isolated", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")

        # MCP /mcp tools/list check
        mcp_hdr = {**headers, "Accept": "application/json, text/event-stream"}
        resp, ms, _ = await timed(
            client, stats, "10_mcp_tools_list", "POST", "/mcp",
            json={"jsonrpc": "2.0", "id": idx + 1, "method": "tools/list"}, headers=mcp_hdr,
        )
        if resp:
            ok = resp.status_code == 200 and len((resp.json().get("result") or {}).get("tools", [])) == 8
            stats.record("10_mcp_tools_list", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")

        resp, ms, _ = await timed(client, stats, "11_preview_order", "POST", "/api/orders/preview", json={}, headers=headers)
        conf_id = None
        if resp:
            ok = resp.status_code == 200 and "confirmation_id" in resp.json()
            stats.record("11_preview_order", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")
            if ok:
                conf_id = resp.json()["confirmation_id"]

        if conf_id:
            # Forged confirmation must be blocked
            bad, bms, _ = await timed(
                client, stats, "12_forged_conf_blocked", "POST", "/api/orders/place",
                json={"confirmation_id": "conf_FAKE_LOADTEST"}, headers=headers,
            )
            if bad:
                stats.record("12_forged_conf_blocked", bad.status_code in (400, 403, 409), bms, f"HTTP {bad.status_code}")

            resp, ms, _ = await timed(
                client, stats, "13_place_order", "POST", "/api/orders/place",
                json={"confirmation_id": conf_id}, headers=headers,
            )
            if resp:
                ok = resp.status_code in (200, 201)
                stats.record("13_place_order", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")
                if ok:
                    placed_oid = resp.json()["order_id"]

        if placed_oid:
            resp, ms, _ = await timed(client, stats, "14_advance_order", "POST", f"/api/orders/{placed_oid}/advance", headers=headers)
            if resp:
                ok = resp.status_code == 200 and resp.json().get("status") in ("ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED")
                stats.record("14_advance_order", ok, ms, f"HTTP {resp.status_code} {resp.text[:80]}")

    return {"user_id": uid, "headers": headers, "order_id": placed_oid}


async def simulate_group_orders(client: httpx.AsyncClient, users: list[dict], stats: Stats) -> None:
    # 10 concurrent group orders x 5 friends adding items simultaneously
    async def run_one_group(gidx: int):
        host = users[gidx]
        cg, ms, _ = await timed(
            client, stats, "15_group_create", "POST", "/api/groups",
            json={"restaurant_id": "R001", "title": f"LoadTest Group {gidx}"},
            headers=host["headers"],
        )
        if not cg or cg.status_code != 201:
            if cg:
                stats.record("15_group_create", False, ms, f"HTTP {cg.status_code} {cg.text[:80]}")
            return
        stats.record("15_group_create", True, ms)
        code = cg.json()["code"]
        friends = await asyncio.gather(*[
            timed(
                client, stats, "16_group_friend_add", "POST", f"/api/groups/{code}/items",
                json={"dish_id": "D0001", "added_by": f"Friend{f}", "quantity": 1},
            )
            for f in range(5)
        ])
        for fr, fms, _ in friends:
            if fr:
                stats.record("16_group_friend_add", fr.status_code == 200, fms, f"HTTP {fr.status_code} {fr.text[:80]}")

    await asyncio.gather(*[run_one_group(i) for i in range(min(10, len(users)))])


async def main() -> None:
    limits = httpx.Limits(max_connections=150, max_keepalive_connections=100)
    stats = Stats()
    t_start = time.perf_counter()

    async with httpx.AsyncClient(base_url=BASE, timeout=45.0, limits=limits) as client:
        print(f"Firing {NUM_USERS} CONCURRENT isolated users against {BASE} ...")
        res = await asyncio.gather(*[simulate_user(client, i, stats) for i in range(NUM_USERS)])
        users = [r for r in res if r is not None]
        print(f"Phase 1 done in {time.perf_counter() - t_start:.2f}s ({len(users)}/{NUM_USERS} users initialized)")

        await simulate_group_orders(client, users, stats)

    total_time = time.perf_counter() - t_start
    total_ok = sum(stats.ok.values())
    total_fail = sum(stats.fail.values())
    print(f"\n=== 100-USER LOAD TEST REPORT ({total_time:.2f}s total | {total_ok} OK | {total_fail} FAIL | {stats.leaks} LEAKS) ===")
    print(f"{'Step':26s} {'OK':>4s} {'FAIL':>5s} {'p50ms':>8s} {'p95ms':>8s} {'maxms':>8s}  Sample Error")
    print("-" * 115)
    for step in sorted(stats.latencies.keys()):
        lats = sorted(stats.latencies[step])
        p50 = statistics.median(lats)
        p95 = lats[min(len(lats) - 1, int(len(lats) * 0.95))]
        mx = lats[-1]
        err = stats.errors[step][0] if stats.errors[step] else ""
        print(f"{step:26s} {stats.ok[step]:4d} {stats.fail[step]:5d} {p50:8.1f} {p95:8.1f} {mx:8.1f}  {err}")

    if total_fail > 0 or stats.leaks > 0:
        raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
