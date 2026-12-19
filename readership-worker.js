// A dedicated public PostHog insight exposes one aggregate, never visitor records.
// This code is prepended to the Worker by build.js; no client credentials exist.
const readershipRefreshMs = 60 * 60 * 1000;
function roundedReadership(total) {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('Invalid readership total');
  return Math.floor(total / 100) * 100;
}
function parsePublicReadership(html) {
  if (typeof html !== 'string' || html.length > 500000) throw new Error('Invalid counter response');
  const match = html.match(/<script\b(?=[^>]*\bid=["']posthog-exported-data["'])[^>]*>([\s\S]*?)<\/script\s*>/i);
  if (!match) throw new Error('Counter data missing');
  let data = JSON.parse(match[1]);
  if (typeof data === 'string') data = JSON.parse(data);
  const insight = data?.insight, query = insight?.query?.source;
  if (insight?.short_id !== readershipConfig.insight_short_id || query?.dateRange?.date_from !== 'all' || query?.filterTestAccounts !== true || query?.series?.length !== 1 || query.series[0].event !== '$pageview' || query.series[0].math !== 'total') throw new Error('Unexpected public counter');
  const filters = value => Array.isArray(value) ? value.flatMap(filters) : value?.values ? filters(value.values) : [value];
  const production = '^https?://(www\\.)?deadlinejournal\\.org/';
  const selectedFilters=filters(query.properties).filter(Boolean);
  if (selectedFilters.length!==1 || !selectedFilters.some(filter => filter?.key === '$current_url' && filter.operator === 'regex' && filter.value === production)) throw new Error('Unexpected counter domain');
  if (!Array.isArray(insight.result) || insight.result.length !== 1) throw new Error('Unexpected counter results');
  const total = insight.result[0].aggregated_value;
  roundedReadership(total);
  if (!Number.isFinite(Date.parse(insight.last_refresh))) throw new Error('Counter timestamp missing');
  return {total, updated_at: insight.last_refresh};
}
async function readershipResponse(request, options = {}) {
  const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'};
  if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}});
  const cache = options.cache ?? globalThis.caches?.default;
  const fetcher = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now();
  const key = new Request('https://deadlinejournal.org/__internal/readership-state-v1');
  let state;
  try { const saved = await cache?.match(key); if (saved) state = await saved.json(); } catch {}
  if (!Number.isSafeInteger(state?.total) || state.total < readershipConfig.last_known_total || !Number.isFinite(state.checked_at) || !Number.isFinite(Date.parse(state.updated_at))) state = null;
  let status=state?'cached':'fallback';
  if (!state || now - state.checked_at >= readershipRefreshMs) {
    try {
      const response = await fetcher(readershipConfig.source_url,{headers:{Accept:'*/*'},signal:AbortSignal.timeout(4000)});
      if (!response.ok) throw new Error('Counter unavailable');
      const latest = parsePublicReadership(await response.text());
      status='fresh';
      state = {total:Math.max(latest.total,state?.total || readershipConfig.last_known_total),updated_at:latest.updated_at,checked_at:now};
      try { await cache?.put(key,new Response(JSON.stringify(state),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=2592000'}})); } catch {}
    } catch {
      status=state?'stale':'fallback';
      headers['Cache-Control'] = 'public, max-age=60';
    }
  }
  const total = state?.total ?? readershipConfig.last_known_total;
  headers['X-Readership-Status']=status;
  const payload = {page_views:roundedReadership(total),updated_at:state?.updated_at ?? readershipConfig.verified_at};
  return new Response(request.method==='HEAD'?null:JSON.stringify(payload),{headers});
}
