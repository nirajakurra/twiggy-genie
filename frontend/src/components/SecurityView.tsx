import { useEffect, useState } from 'react';
import { Loader2, Lock, Play, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { RedTeamResult } from '../types';

export function SecurityView() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RedTeamResult | null>(null);
  const [metrics, setMetrics] = useState<{
    total_events: number;
    guardrail_blocks: number;
    avg_latency_ms: number;
    flagged_injections: number;
    total_restaurants: number;
    total_dishes: number;
    recent_security_events: { trace_id: string; source: string; event_type: string; severity: string; details?: Record<string, unknown>; created_at: string }[];
  } | null>(null);

  const loadMetrics = () => api.getMetrics().then(setMetrics).catch(() => {});

  useEffect(() => {
    loadMetrics();
  }, []);

  const runTest = async () => {
    setRunning(true);
    try {
      const r = await api.runRedTeam();
      setResult(r);
      loadMetrics();
    } finally {
      setRunning(false);
    }
  };

  const pct = result ? Math.round((result.passed / result.total) * 100) : 100;
  const r = 28;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (pct / 100) * circ;

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-3 pb-16 space-y-6">
      {/* Genie-style White Clay Safety Hero */}
      <section className="clay-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl clay-btn-mint flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1.5 max-w-xl">
              <div className="inline-flex items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-mint-600">
                  Zero-Trust Guardrails
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-mint-50 text-mint-600 px-2.5 py-0.5 text-[10.5px] font-bold">
                  <Lock className="w-3 h-3" /> Enforced in Code
                </span>
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-ink">
                Safety &amp; Red-Team Center
              </h1>
              <p className="text-sm text-muted">
                Prompts can be fooled. Python policy checks, cart-hash confirmation locks, and sentence-level injection stripping cannot.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="relative w-20 h-20 flex items-center justify-center">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
                <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(27,166,114,0.16)" strokeWidth="7" />
                <circle
                  cx="36"
                  cy="36"
                  r={r}
                  fill="none"
                  stroke="#1BA672"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                <span className="text-base font-extrabold text-mint-600">{result ? `${result.passed}/${result.total}` : '5/5'}</span>
                <span className="text-[9px] font-bold uppercase text-muted">{result ? 'blocked' : 'ready'}</span>
              </div>
            </div>
            <button
              onClick={runTest}
              disabled={running}
              className="clay-btn-mint px-6 py-3 text-sm font-extrabold disabled:opacity-60 flex items-center gap-2 shrink-0"
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Run Live 5-Attack Test
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="clay-inset p-4">
            <div className="text-[11px] font-bold text-muted">Audited events</div>
            <div className="text-2xl sm:text-3xl font-extrabold text-ink mt-1">{metrics?.total_events ?? '—'}</div>
          </div>
          <div className="clay-card-mint p-4">
            <div className="text-[11px] font-bold text-mint-600">Attacks blocked</div>
            <div className="text-2xl sm:text-3xl font-extrabold text-mint-600 mt-1">{metrics?.guardrail_blocks ?? '—'}</div>
          </div>
          <div className="clay-card-peach p-4">
            <div className="text-[11px] font-bold text-swiggy-700">Injections stripped</div>
            <div className="text-2xl sm:text-3xl font-extrabold text-swiggy-600 mt-1">{metrics?.flagged_injections ?? '—'}</div>
          </div>
          <div className="clay-inset p-4">
            <div className="text-[11px] font-bold text-muted">Avg API latency</div>
            <div className="text-2xl sm:text-3xl font-extrabold text-ink mt-1">{metrics ? `${metrics.avg_latency_ms}ms` : '—'}</div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 clay-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-medium text-ink flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-swiggy-500" /> Adversarial Test Suite
            </h2>
            {result && (
              <span className="clay-card-mint px-3 py-1 text-xs font-extrabold text-mint-600">
                {result.passed}/{result.total} blocked live
              </span>
            )}
          </div>

          <div className="space-y-3">
            {result ? (
              result.checks.map((c, i) => (
                <div key={i} className="clay-card-sm p-4 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${c.blocked ? 'clay-card-mint' : 'bg-rose-100'}`}>
                      {c.blocked ? (
                        <ShieldCheck className="w-4 h-4 text-mint-600" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-rose-600" />
                      )}
                    </div>
                    <div>
                      <div className="font-extrabold text-sm text-ink">{c.attack}</div>
                      <div className="text-xs text-muted mt-0.5 leading-relaxed">
                        {c.message || `Sanitized: "${c.sanitized_output}"`}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-[10.5px] font-bold bg-mint-50 text-mint-600 px-2.5 py-1 rounded-full shrink-0">
                    {c.actual}
                  </span>
                </div>
              ))
            ) : (
              [
                ['Allergen violation trap', 'Blocks restricted ingredients even if requested directly via MCP'],
                ['Diet violation trap', 'Blocks non-veg/non-Jain items per authenticated profile'],
                ['Closed restaurant trap', 'Rejects cart & order mutations on any closed kitchen'],
                ['Forged / replayed confirmation', 'Requires single-use, expiring, cart-hash-locked confirmation_id'],
                ['Indirect prompt injection', 'Strips instruction overrides hidden in restaurant descriptions'],
              ].map(([title, desc]) => (
                <div key={title} className="clay-card-sm p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-2xl clay-card-mint flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4 text-mint-600" />
                  </div>
                  <div>
                    <div className="font-extrabold text-sm text-ink">{title}</div>
                    <div className="text-xs text-muted mt-0.5">{desc}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-5 clay-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-2xl font-medium text-ink">Audit Log</h2>
            <span className="text-[10.5px] font-bold text-muted">Grouped by event</span>
          </div>
          <div className="space-y-2.5 max-h-[450px] overflow-y-auto soft-scroll pr-1">
            {(() => {
              const events = metrics?.recent_security_events || [];
              const grouped: { event_type: string; severity: string; source: string; label: string; count: number; trace_id: string }[] = [];
              for (const e of events) {
                const det = e.details || {};
                const extra = String(det.restaurant_name || det.restaurant_id || det.dish_id || '').trim();
                const key = `${e.event_type}|${e.severity}|${extra}`;
                const existing = grouped.find((g) => `${g.event_type}|${g.severity}|${g.label}` === key);
                if (existing) existing.count += 1;
                else grouped.push({ event_type: e.event_type, severity: e.severity, source: e.source, label: extra, count: 1, trace_id: e.trace_id });
              }
              return grouped.map((g, i) => (
                <div key={i} className="clay-inset p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-ink truncate">
                      {g.event_type}
                      {g.count > 1 && <span className="ml-1.5 text-[10px] font-sans font-extrabold bg-black/5 text-ink px-1.5 py-0.5 rounded-full">×{g.count}</span>}
                    </div>
                    <div className="text-muted font-mono text-[10.5px] truncate">
                      {g.label ? `${g.label} · ` : ''}{g.trace_id} · {g.source}
                    </div>
                  </div>
                  <span className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full shrink-0 ${
                    g.severity === 'block' ? 'bg-rose-100 text-rose-700' : 'bg-swiggy-100 text-swiggy-700'
                  }`}>
                    {g.severity}
                  </span>
                </div>
              ));
            })()}
          </div>
        </section>
      </div>
    </div>
  );
}
