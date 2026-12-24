import { useEffect, useState } from 'react';
import { Loader2, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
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
    recent_security_events: { trace_id: string; source: string; event_type: string; severity: string; created_at: string }[];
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

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4 pb-16 space-y-6">
      {/* Plush Mint/Warm Safety Hero */}
      <section className="clay-card p-6 sm:p-9 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 text-mint-600 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" /> Zero-Trust Guardrails · Enforced in Code
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink">
              Safety &amp; Red-Team Center
            </h1>
            <p className="text-sm text-muted">
              Prompts can be fooled. Backend Python policy checks, cart-hash confirmation locks, and sentence-level prompt-injection sanitization cannot.
            </p>
          </div>
          <button
            onClick={runTest}
            disabled={running}
            className="clay-btn-mint px-6 py-3 text-sm font-extrabold disabled:opacity-60 flex items-center gap-2 self-start shrink-0"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Run Live 5-Attack Test
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="clay-inset p-4">
            <div className="text-xs font-semibold text-muted">Audited events</div>
            <div className="text-3xl font-extrabold text-ink mt-1">{metrics?.total_events ?? '—'}</div>
          </div>
          <div className="clay-card-mint p-4">
            <div className="text-xs font-semibold text-mint-600">Attacks blocked</div>
            <div className="text-3xl font-extrabold text-mint-600 mt-1">{metrics?.guardrail_blocks ?? '—'}</div>
          </div>
          <div className="clay-card-peach p-4">
            <div className="text-xs font-semibold text-swiggy-700">Injections stripped</div>
            <div className="text-3xl font-extrabold text-swiggy-600 mt-1">{metrics?.flagged_injections ?? '—'}</div>
          </div>
          <div className="clay-inset p-4">
            <div className="text-xs font-semibold text-muted">Avg API latency</div>
            <div className="text-3xl font-extrabold text-ink mt-1">{metrics ? `${metrics.avg_latency_ms}ms` : '—'}</div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 clay-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-xl text-ink">Adversarial Test Suite</h2>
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
                    {c.blocked ? (
                      <ShieldCheck className="w-5 h-5 text-mint-600 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-extrabold text-sm text-ink">{c.attack}</div>
                      <div className="text-xs text-muted mt-0.5">
                        {c.message || `Sanitized: "${c.sanitized_output}"`}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-bold bg-mint-50 text-mint-600 px-2.5 py-0.5 rounded-full shrink-0">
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
                  <ShieldCheck className="w-5 h-5 text-mint-600 shrink-0 mt-0.5" />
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
          <h2 className="font-extrabold text-xl text-ink">Audit Log</h2>
          <div className="space-y-2.5 max-h-[440px] overflow-y-auto soft-scroll pr-1">
            {(metrics?.recent_security_events || []).map((e, i) => (
              <div key={i} className="clay-inset p-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-mono font-bold text-ink truncate">{e.event_type}</div>
                  <div className="text-muted font-mono text-[10.5px]">{e.trace_id} · {e.source}</div>
                </div>
                <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                  e.severity === 'block' ? 'bg-rose-100 text-rose-700' : 'bg-swiggy-100 text-swiggy-700'
                }`}>
                  {e.severity}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
