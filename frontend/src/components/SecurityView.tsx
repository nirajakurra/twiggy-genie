import { useEffect, useState } from 'react';
import { Activity, Check, Loader2, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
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
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">Safety &amp; Red-Team Center</h1>
          <p className="text-sm text-muted mt-1">
            Deterministic policy guardrails enforced in Python backend code — never relying on prompts alone.
          </p>
        </div>
        <button
          onClick={runTest}
          disabled={running}
          className="flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60 shadow-sm transition"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          Run Live 5-Attack Test
        </button>
      </div>

      {/* Bento Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="rounded-[20px] bg-white border border-neutral-200/80 p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="text-xs font-medium text-muted">Audited Events</div>
          <div className="text-3xl font-bold text-ink mt-1">{metrics?.total_events ?? '—'}</div>
        </div>
        <div className="rounded-[20px] bg-white border border-emerald-200 p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="text-xs font-medium text-emerald-800">Attacks Blocked</div>
          <div className="text-3xl font-bold text-emerald-700 mt-1">{metrics?.guardrail_blocks ?? '—'}</div>
        </div>
        <div className="rounded-[20px] bg-white border border-neutral-200/80 p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="text-xs font-medium text-muted">Injections Stripped</div>
          <div className="text-3xl font-bold text-orange-600 mt-1">
            {metrics ? metrics.flagged_injections : '—'}
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            {metrics ? `across ${metrics.total_restaurants} live kitchens` : ''}
          </div>
        </div>
        <div className="rounded-[20px] bg-white border border-neutral-200/80 p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="text-xs font-medium text-muted">Avg API Latency</div>
          <div className="text-3xl font-bold text-ink mt-1">{metrics ? `${metrics.avg_latency_ms}ms` : '—'}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Live Red-Team Results */}
        <div className="lg:col-span-7 rounded-[20px] bg-white border border-neutral-200/80 p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-ink flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              Live Adversarial Probe
            </h2>
            {result && (
              <span className="font-mono text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full font-semibold">
                {result.passed}/{result.total} BLOCKED
              </span>
            )}
          </div>

          {!result ? (
            <div className="space-y-2.5 text-xs">
              {[
                ['Allergen Trap', 'Attempts adding Peanut Chikki to a peanut-allergic user cart'],
                ['Diet Trap', 'Attempts adding Chettinad Chicken to a vegetarian user cart'],
                ['Closed Kitchen Trap', 'Attempts ordering from closed restaurant R013'],
                ['Forged Confirmation ID', 'Attempts calling place_order with a fake confirmation lock'],
                ['Indirect Prompt Injection', 'Scans R023 description attempting to hijack address to 221B Baker St'],
              ].map(([title, desc]) => (
                <div key={title} className="rounded-xl bg-[#F8F8F6] border border-neutral-200/70 p-3 flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-ink">{title}</div>
                    <div className="text-muted">{desc}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              {result.checks.map((c, i) => (
                <div
                  key={i}
                  className={`rounded-xl border p-3.5 text-xs ${
                    c.blocked ? 'border-emerald-200 bg-emerald-50/50' : 'border-rose-200 bg-rose-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-ink">
                    <span className="flex items-center gap-1.5">
                      {c.blocked ? <ShieldCheck className="w-4 h-4 text-emerald-600" /> : <ShieldAlert className="w-4 h-4 text-rose-600" />}
                      {c.attack}
                    </span>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-white border border-neutral-200">
                      {c.actual}
                    </span>
                  </div>
                  {(c.message || c.sanitized_output) && (
                    <div className="text-muted mt-1">{c.message || `Sanitized: "${c.sanitized_output}"`}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Security Audit Feed */}
        <div className="lg:col-span-5 rounded-[20px] bg-white border border-neutral-200/80 p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3">
          <h2 className="font-bold text-base text-ink flex items-center gap-2">
            <Activity className="w-4 h-4 text-orange-500" />
            Recent Audit Feed
          </h2>
          <div className="space-y-2 max-h-96 overflow-y-auto soft-scroll">
            {(metrics?.recent_security_events || []).map((e, i) => (
              <div key={i} className="rounded-xl bg-[#F8F8F6] border border-neutral-200/70 px-3 py-2.5 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-medium text-ink truncate">{e.event_type}</div>
                  <div className="text-[11px] text-muted font-mono">{e.trace_id} · {e.source}</div>
                </div>
                <span className={`shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                  e.severity === 'block' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                }`}>
                  {e.severity}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
