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
    <div className="bg-white min-h-[calc(100vh-68px)]">
      <section className="bg-[#0F0F11] text-white">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-12 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-400">
              Zero-Trust Guardrails · Enforced in Code
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em]">
              Safety &amp; Red-Team Center
            </h1>
            <p className="text-sm text-white/60">
              Prompts can be fooled. Backend Python policy checks, cart-hash confirmation locks, and sentence-level prompt-injection sanitization cannot.
            </p>
          </div>
          <button
            onClick={runTest}
            disabled={running}
            className="shrink-0 flex items-center gap-2 rounded-full bg-white text-[#111] hover:bg-neutral-200 px-6 py-3 text-sm font-bold disabled:opacity-60 transition self-start"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Run Live 5-Attack Test
          </button>
        </div>

        <div className="max-w-7xl mx-auto px-5 sm:px-8 pb-10 grid grid-cols-2 sm:grid-cols-4 gap-6 border-t border-white/10 pt-8">
          <div>
            <div className="text-xs text-white/50">Audited events</div>
            <div className="text-3xl font-bold mt-1">{metrics?.total_events ?? '—'}</div>
          </div>
          <div>
            <div className="text-xs text-white/50">Attacks blocked</div>
            <div className="text-3xl font-bold text-emerald-400 mt-1">{metrics?.guardrail_blocks ?? '—'}</div>
          </div>
          <div>
            <div className="text-xs text-white/50">Injections stripped</div>
            <div className="text-3xl font-bold text-orange-400 mt-1">{metrics?.flagged_injections ?? '—'}</div>
          </div>
          <div>
            <div className="text-xs text-white/50">Avg API latency</div>
            <div className="text-3xl font-bold mt-1">{metrics ? `${metrics.avg_latency_ms}ms` : '—'}</div>
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-5 sm:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight text-ink">Adversarial Test Suite</h2>
            {result && (
              <span className="text-xs font-bold text-emerald-700">
                {result.passed}/{result.total} blocked live
              </span>
            )}
          </div>

          <div className="divide-y divide-neutral-200/80">
            {result ? (
              result.checks.map((c, i) => (
                <div key={i} className="py-4 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {c.blocked ? (
                      <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-semibold text-sm text-ink">{c.attack}</div>
                      <div className="text-xs text-neutral-500 mt-0.5">
                        {c.message || `Sanitized: "${c.sanitized_output}"`}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-emerald-700 shrink-0">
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
                <div key={title} className="py-4 flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-sm text-ink">{title}</div>
                    <div className="text-xs text-neutral-500 mt-0.5">{desc}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <h2 className="text-xl font-bold tracking-tight text-ink">Audit Log</h2>
          <div className="divide-y divide-neutral-100 max-h-[420px] overflow-y-auto soft-scroll">
            {(metrics?.recent_security_events || []).map((e, i) => (
              <div key={i} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-ink truncate">{e.event_type}</div>
                  <div className="text-neutral-400 font-mono">{e.trace_id} · {e.source}</div>
                </div>
                <span className={`text-[10px] font-bold uppercase shrink-0 ${e.severity === 'block' ? 'text-rose-700' : 'text-amber-700'}`}>
                  {e.severity}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
