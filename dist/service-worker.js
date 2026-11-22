importScripts('./release.js?v=42.0.0');
const CACHE_NAME = 'investition-dashboard-v'+self.InvestitionRelease.version;
const CORE = [
  './quantity-format.mjs',
  './production-ui.mjs',
  './delayed-ui.mjs',
  './supabase/functions/_shared/delayed-quotes.mjs',
  './position-view.mjs',
  './refresh-state.mjs',
  './broker-ui.css?v=42.0.0',
  './chart-window.mjs',
  './purist-ui.css?v=42.0.0',
  './supabase/functions/_shared/stored-valuation.mjs',
  './portfolio-chart.mjs',
  './dashboard-diagnostics.mjs',
  './dashboard-health.js?v=42.0.0',
  './price-charts.mjs',
  './price-ui.mjs',
  './external-chart.mjs',
  './news-monitor-view.mjs',
  './supabase/functions/_shared/chart-display.mjs',
  './external-minis.mjs',
  './supabase/functions/_shared/price-series.mjs',
  './supabase/functions/_shared/depot-input.mjs',
  './holding-editor.mjs',
  './direct-ui.css?v=42.0.0',
  './direct-view.mjs',
  './investment-view.mjs',
  './supabase/functions/_shared/deep-engine.mjs',
  './supabase/functions/_shared/deep-sources.mjs',
  './supabase/functions/_shared/review-news.mjs',
  './investment-ui.js?v=42.0.0',
  './investment-ui.css?v=42.0.0',
  './investment-view.mjs?v=42.0.0',
  './compact-analysis.mjs',
  './supabase/functions/_shared/investment-review.mjs',
  './supabase/functions/_shared/review-market-input.mjs',
  './compact-ui.js?v=42.0.0',
  './compact-ui.css?v=42.0.0',
  './compact-analysis.mjs?v=42.0.0',
  './',
  './index.html',
  './release.js?v=42.0.0',
  './security-picker.js?v=42.0.0',
  './security-picker.css?v=42.0.0',
  './market-data.js?v=42.0.0',
  './supabase/functions/_shared/independent-market.mjs',
  './supabase/functions/_shared/independent-security.mjs',
  './supabase/functions/_shared/security-resolver.mjs',
  './supabase/functions/_shared/security-form.mjs',
  './deep-analysis.js?v=42.0.0',
  './deep-analysis.css?v=42.0.0',
  './paper-portfolio.js?v=33.0',
  './paper-portfolio.css?v=33.0',
  './supabase/functions/_shared/deep-engine.mjs?v=42.0.0',
  './supabase/functions/_shared/deep-sources.mjs?v=42.0.0',
  './supabase/functions/_shared/manual-sources.mjs',
  './supabase/functions/_shared/paper-engine.mjs?v=33.0',
  './app.js?v=31.2',
  './supabase.js?v=29.4',
  './news.js?v=31.2',
  './decision.js?v=29.4',
  './analytics.js?v=29.4',
  './event-analysis.js?v=30.1',
  './signal-simulation.js?v=42.0.0',
  './signal-simulation.css?v=31.2',
  './supabase/functions/_shared/signal-engine.mjs?v=31.2',
  './supabase/functions/_shared/signal-engine.mjs',
  './supabase/functions/_shared/signal-service.mjs?v=42.0.0'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE))
      .catch(() => undefined)
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.map(key => key.startsWith('investition-dashboard-')&&key!==CACHE_NAME ? caches.delete(key) : undefined)))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // A loaded new page must never receive an older analysis/validation script from cache.
  if(/\.(?:m?js|css|json)$/.test(url.pathname)){
    event.respondWith(fetch(request,{cache:'no-cache'}).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy));}
      return response;
    }).catch(()=>caches.match(request)));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, {cache:'no-store'})
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      const fresh = fetch(request, {cache:'no-cache'}).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      });
      return cached || fresh;
    })
  );
});
