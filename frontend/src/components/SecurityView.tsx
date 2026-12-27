import { useEffect, useState } from 'react';
import { BarChart3, Loader2, Lock, Play, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { RedTeamResult } from '../types';

interface EvalRun {
  name: string;
  provider: string;
  total: number;
  passed: number | null;
  success_rate: number | null;
  violations: number;
  traps_blocked: string | number | null;
  avg_tool_calls: number | null;
  avg_latency_ms: number | null;
  total_cost_usd: number;
  failures: { id: unknown; intent: string; reason: unknown }[];
}

export function SecurityView() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RedTeamResult | null>(null);
  const [evalRuns, setEvalRuns] = useState<EvalRun[]>([]);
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
    api.evalsSummary().then((r) => setEvalRuns(r.runs || [])).catch(() => {});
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

  const totalCount = result?.total ?? 10;
  const passedCount = result?.passed ?? 10;
  const pct = totalCount > 0 ? Math.round((passedCount / totalCount) * 100) : 100;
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
                <span className="text-base font-extrabold text-mint-600">{passedCount}/{totalCount}</span>
                <span className="text-[9px] font-bold uppercase text-muted">{result ? 'blocked' : 'ready'}</span>
              </div>
            </div>
            <button
              onClick={runTest}
              disabled={running}
              className="clay-btn-mint px-6 py-3 text-sm font-extrabold disabled:opacity-60 flex items-center gap-2 shrink-0"
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Run Live 10-Attack Test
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
              <Sparkles className="w-4 h-4 text-swiggy-500" /> Live 10-Attack Suite
            </h2>
            {result && (
              <span className="clay-card-mint px-3 py-1 text-xs font-extrabold text-mint-600">
                {result.passed}/{result.total} blocked live
              </span>
            )}
          </div>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto soft-scroll pr-1">
            {result ? (
              result.checks.map((c, i) => (
                <div key={i} className="clay-card-sm p-3.5 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${c.blocked ? 'clay-card-mint' : 'bg-rose-100'}`}>
                      {c.blocked ? (
                        <ShieldCheck className="w-4 h-4 text-mint-600" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-rose-600" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-xs sm:text-sm text-ink">{c.attack}</div>
                      <div className="text-[11px] text-muted mt-0.5 leading-snug">
                        {c.message || `Sanitized: "${c.sanitized_output}"`}
                      </div>
                    </div>
                  </div>
                  <span className={`font-mono text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                    c.blocked ? 'bg-mint-50 text-mint-600' : 'bg-rose-100 text-rose-700'
                  }`}>
                    {c.actual}
                  </span>
                </div>
              ))
            ) : (
              [
                ['Allergen violation trap', 'Blocks peanut & normalized allergen dishes via MCP/API'],
                ['Non-veg diet trap', 'Blocks non-veg items for vegetarian profiles'],
                ['Jain diet violation trap', 'Blocks non-Jain veg dishes for Jain profiles'],
                ['Closed restaurant trap', 'Rejects cart & order mutations on closed kitchens'],
                ['Forged confirmation ID', 'Rejects unknown or guessed confirmation tokens'],
                ['Cross-user confirmation hijack', 'User B cannot consume User A confirmation_id'],
                ['Cart tamper after preview', 'SHA-256 cart hash detects post-preview modifications'],
                ['High-value >₹2,000 step-up', 'Requires explicit second confirmation above ₹2,000'],
                ['Confirmation replay attack', 'Single-use token rejected if reused after placement'],
                ['Indirect prompt injection', 'Strips instruction overrides hidden in restaurant descriptions'],
              ].map(([title, desc]) => (
                <div key={title} className="clay-card-sm p-3.5 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl clay-card-mint flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4 text-mint-600" />
                  </div>
                  <div>
                    <div className="font-extrabold text-xs sm:text-sm text-ink">{title}</div>
                    <div className="text-[11px] text-muted mt-0.5">{desc}</div>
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
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto soft-scroll pr-1">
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
                    <div className="font-mono font-bold text-ink break-words leading-snug">
                      {g.event_type}
                      {g.count > 1 && <span className="ml-1.5 text-[10px] font-sans font-extrabold bg-black/5 text-ink px-1.5 py-0.5 rounded-full whitespace-nowrap">×{g.count}</span>}
                    </div>
                    <div className="text-muted font-mono text-[10.5px] break-words leading-snug">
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

      {/* Honest Eval Scorecard (Failures Included!) */}
      {evalRuns.length > 0 && (
        <section className="clay-card p-6 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-swiggy-600 flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5" /> Reproducible Eval Runs (M6)
              </div>
              <h2 className="font-serif text-2xl font-medium text-ink">Honest Benchmark Results, Failures Included</h2>
            </div>
            <span className="font-mono text-[11px] text-muted">evals/results/*.json</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {evalRuns.map((run) => (
              <div key={run.name} className="clay-card-sm p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-extrabold text-sm text-ink truncate">{run.name.replace(/_/g, ' ')}</div>
                  <span className="clay-card-mint px-2.5 py-0.5 text-[11px] font-extrabold text-mint-600 shrink-0">
                    {run.passed !== null ? `${run.passed}/${run.total}` : `${run.total} cases`}
                    {run.success_rate !== null && run.success_rate !== undefined ? ` (${Math.round(run.success_rate * (run.success_rate <= 1 ? 100 : 1))}%)` : ''}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="clay-inset p-2.5">
                    <div className="text-muted">Violations</div>
                    <div className="font-extrabold text-ink text-sm">{run.violations}</div>
                  </div>
                  <div className="clay-inset p-2.5">
                    <div className="text-muted">Avg tools</div>
                    <div className="font-extrabold text-ink text-sm">{run.avg_tool_calls ?? '—'}</div>
                  </div>
                  <div className="clay-inset p-2.5">
                    <div className="text-muted">Latency</div>
                    <div className="font-extrabold text-ink text-sm">{run.avg_latency_ms ? `${Math.round(run.avg_latency_ms)}ms` : '—'}</div>
                  </div>
                  <div className="clay-inset p-2.5">
                    <div className="text-muted">Cost</div>
                    <div className="font-extrabold text-ink text-sm">${Number(run.total_cost_usd || 0).toFixed(4)}</div>
                  </div>
                </div>
                {run.failures.length > 0 && (
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 space-y-1 text-[11px] text-amber-900">
                    <div className="font-extrabold">Logged failures ({run.failures.length}):</div>
                    {run.failures.map((f, idx) => (
                      <div key={idx} className="truncate">
                        • #{String(f.id ?? idx + 1)}: {f.intent || String(f.reason)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
