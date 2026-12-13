/*
 * In-browser version of src/prediction.py, used by the GitHub Pages site (docs/).
 * Loads the CatBoost trees exported by src/export_web.py and predicts without a server.
 * Same steps as TripPredictor: route features from the nearest training trips
 * (or a live OSRM route), the same feature engineering as src/feature_engineering.py,
 * then the CatBoost oblivious trees.
 */
(() => {
  'use strict';

  const JFK = [40.6413, -73.7781];
  const LGA = [40.7769, -73.8740];
  const LAT_RANGE = [40.49, 40.92];
  const LON_RANGE = [-74.27, -73.68];
  const ROUTE_SCALED = ['distance', 'duration', 'nTrafficSignals', 'nCrossing', 'nStop', 'nIntersection'];
  const ROUTE_SHARES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential'];
  const SRC_COUNTY = ['srcCounty_2.0', 'srcCounty_3.0', 'srcCounty_4.0', 'srcCounty_5.0', 'srcCounty_nan'];
  const DST_COUNTY = ['dstCounty_2.0', 'dstCounty_3.0', 'dstCounty_4.0', 'dstCounty_5.0', 'dstCounty_nan'];
  const K = 25;
  const COSLAT = Math.fround(Math.cos(40.75 * Math.PI / 180));
  const rad = (d) => d * Math.PI / 180;

  function haversineKm(lat1, lon1, lat2, lon2) {
    [lat1, lon1, lat2, lon2] = [lat1, lon1, lat2, lon2].map(rad);
    const a = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(a));
  }
  const median = (arr) => {
    const s = Float64Array.from(arr).sort();
    const n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const localIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

  let M = null;        // meta
  let T = null;        // trees
  let R = null;        // route table (column -> Float32Array view)

  // download binary files while reporting the total progress (0..1)
  async function fetchAll(urls, onProgress) {
    const got = urls.map(() => 0), total = urls.map(() => 0);
    const report = () => {
      const t = total.reduce((a, b) => a + b, 0);
      if (onProgress && t) onProgress(got.reduce((a, b) => a + b, 0) / t);
    };
    return Promise.all(urls.map(async (url, i) => {
      const r = await fetch(url);
      if (!r.ok || !r.body) return r.arrayBuffer();
      total[i] = Number(r.headers.get('content-length')) || 0;
      const reader = r.body.getReader();
      const parts = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got[i] += value.length;
        report();
      }
      const buf = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let o = 0;
      for (const p of parts) { buf.set(p, o); o += p.length; }
      return buf.buffer;
    }));
  }

  async function load(base = 'model/', onProgress = null) {
    const meta = await fetch(base + 'meta.json').then((r) => r.json());
    const [trees, routes] = await fetchAll([base + 'trees.bin', base + 'routes.bin'], onProgress);
    M = meta;
    const n = meta.tree_count * meta.depth;
    T = {
      feat: new Uint8Array(trees, 0, n),
      border: new Float32Array(trees, meta.offsets.borders, n),
      leaf: new Float32Array(trees, meta.offsets.leaves, meta.tree_count * (1 << meta.depth)),
    };
    const all = new Float32Array(routes);
    const rows = meta.route_rows;
    R = {};
    meta.route_cols.forEach((c, j) => { R[c] = all.subarray(j * rows, (j + 1) * rows); });
    return info();
  }

  // ---------------------------------------------------------------- model
  function applyTrees(x) {
    const f = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) f[i] = Number.isNaN(x[i]) ? -Infinity : x[i];
    const D = M.depth, L = 1 << D;
    let sum = 0;
    for (let t = 0; t < M.tree_count; t++) {
      let idx = 0;
      const o = t * D;
      for (let d = 0; d < D; d++) if (f[T.feat[o + d]] > T.border[o + d]) idx |= 1 << d;
      sum += T.leaf[t * L + idx];
    }
    return M.bias + M.scale * sum;
  }

  // ---------------------------------------------------------------- route features
  function nearest(q, cols, k) {
    // brute force k nearest rows on scaled coordinates
    const n = M.route_rows;
    const best = [];                               // [dist, idx] sorted ascending, length <= k
    const a = cols.map((c) => R[c]);
    const w = cols.map((c) => (c.endsWith('longitude') ? COSLAT : 1));
    for (let i = 0; i < n; i++) {
      let d = 0;
      for (let j = 0; j < a.length; j++) { const v = (a[j][i] - q[j]) * w[j]; d += v * v; }
      if (best.length < k || d < best[best.length - 1][0]) {
        let p = best.length < k ? best.length : k - 1;
        if (best.length < k) best.push(null);
        while (p > 0 && best[p - 1][0] > d) { best[p] = best[p - 1]; p--; }
        best[p] = [d, i];
      }
    }
    return best.map((b) => b[1]);
  }

  function estimateRoute(pickup, dropoff, hav) {
    const idx = nearest([pickup[0], pickup[1], dropoff[0], dropoff[1]],
      ['pickup_latitude', 'pickup_longitude', 'dropoff_latitude', 'dropoff_longitude'], K);
    const out = {};
    const ratio = idx.map((i) => hav / Math.max(R.haversine_km[i], 0.2));
    ROUTE_SCALED.forEach((c) => { out[c] = median(idx.map((i, n) => R[c][i] * ratio[n])); });
    ROUTE_SHARES.forEach((c) => { out[c] = idx.reduce((s, i) => s + R[c][i], 0) / idx.length; });
    const ip = nearest(pickup, ['pickup_latitude', 'pickup_longitude'], 1)[0];
    const id = nearest(dropoff, ['dropoff_latitude', 'dropoff_longitude'], 1)[0];
    SRC_COUNTY.forEach((c) => { out[c] = R[c][ip]; });
    DST_COUNTY.forEach((c) => { out[c] = R[c][id]; });
    return out;
  }

  async function fetchOsrm(pickup, dropoff) {
    const url = `https://router.project-osrm.org/route/v1/driving/${pickup[1]},${pickup[0]};${dropoff[1]},${dropoff[0]}?overview=full&geometries=geojson`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      const data = await r.json();
      const route = data.routes[0];
      return {
        distance: route.distance, duration: route.duration,
        geometry: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
      };
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------------------------------------------------------------- feature engineering (src/feature_engineering.py)
  function addFeatures(row, when) {
    const h = when.getHours();
    const dow = (when.getDay() + 6) % 7;                 // 0 = Monday, like pandas
    row.pickup_hour = h;
    row.pickup_dayofweek = dow;
    row.pickup_month = when.getMonth() + 1;
    row.is_weekend = dow >= 5 ? 1 : 0;
    row.is_rush_hour = h >= 8 && h <= 18 && !row.is_weekend ? 1 : 0;
    row.is_night = h <= 5 ? 1 : 0;
    row.hour_sin = Math.sin(2 * Math.PI * h / 24);
    row.hour_cos = Math.cos(2 * Math.PI * h / 24);
    row.dow_sin = Math.sin(2 * Math.PI * dow / 7);
    row.dow_cos = Math.cos(2 * Math.PI * dow / 7);

    const plat = row.pickup_latitude, plon = row.pickup_longitude;
    const dlat = row.dropoff_latitude, dlon = row.dropoff_longitude;
    row.manhattan_km = haversineKm(plat, plon, plat, dlon) + haversineKm(plat, dlon, dlat, dlon);
    const dl = rad(dlon - plon);
    const bearing = Math.atan2(Math.sin(dl) * Math.cos(rad(dlat)),
      Math.cos(rad(plat)) * Math.sin(rad(dlat)) - Math.sin(rad(plat)) * Math.cos(rad(dlat)) * Math.cos(dl));
    row.bearing_sin = Math.sin(bearing);
    row.bearing_cos = Math.cos(bearing);
    row.delta_lat = dlat - plat;
    row.delta_lon = dlon - plon;
    row.pickup_jfk_km = haversineKm(plat, plon, ...JFK);
    row.dropoff_jfk_km = haversineKm(dlat, dlon, ...JFK);
    row.pickup_lga_km = haversineKm(plat, plon, ...LGA);
    row.dropoff_lga_km = haversineKm(dlat, dlon, ...LGA);
    row.is_airport_trip = [row.pickup_jfk_km, row.dropoff_jfk_km, row.pickup_lga_km, row.dropoff_lga_km].some((v) => v < 2) ? 1 : 0;
    row.osrm_speed_kmh = row.duration > 0 ? (row.distance / 1000) / (row.duration / 3600) : NaN;
    row.route_detour = row.haversine_km > 0 ? (row.distance / 1000) / row.haversine_km : NaN;
    return row;
  }

  // ---------------------------------------------------------------- public API (same output as TripPredictor.predict)
  const inArea = (p) => p[0] >= LAT_RANGE[0] && p[0] <= LAT_RANGE[1] && p[1] >= LON_RANGE[0] && p[1] <= LON_RANGE[1];

  async function predict(body) {
    if (!M) throw new Error('Model is still loading.');
    const pickup = body.pickup.map(Number), dropoff = body.dropoff.map(Number);
    if (!inArea(pickup)) throw new Error('Pickup is outside New York City. The model only knows NYC trips.');
    if (!inArea(dropoff)) throw new Error('Drop-off is outside New York City. The model only knows NYC trips.');
    if (pickup[0] === dropoff[0] && pickup[1] === dropoff[1]) throw new Error('Pickup and drop-off are the same point.');

    const when = body.when ? new Date(body.when) : new Date();
    when.setSeconds(0, 0);
    const route = body.live_route === false ? null : await fetchOsrm(pickup, dropoff);

    const hav = haversineKm(pickup[0], pickup[1], dropoff[0], dropoff[1]);
    const est = estimateRoute(pickup, dropoff, hav);
    if (route) {
      const k = route.distance / Math.max(est.distance, 1);
      ['nTrafficSignals', 'nCrossing', 'nStop', 'nIntersection'].forEach((c) => { est[c] *= k; });
      est.distance = route.distance;
      est.duration = route.duration;
    }
    const base = Object.assign({}, M.defaults, M.weather_presets[body.weather] || M.weather_presets.clear, est, {
      vendor_id: Number(body.vendor ?? 1), passenger_count: Number(body.passengers ?? 1), store_and_fwd_flag: 0,
      pickup_latitude: pickup[0], pickup_longitude: pickup[1],
      dropoff_latitude: dropoff[0], dropoff_longitude: dropoff[1], haversine_km: hav,
    });

    const day = new Date(when); day.setHours(0, 0, 0, 0);
    const times = [when];
    for (let h = 0; h < 24; h++) { const t = new Date(day); t.setHours(h, when.getMinutes()); times.push(t); }
    const monday = new Date(day); monday.setDate(day.getDate() - (day.getDay() + 6) % 7);
    for (let d = 0; d < 7; d++) {                        // same time of day, Monday .. Sunday of that week
      const t = new Date(monday); t.setDate(monday.getDate() + d); t.setHours(when.getHours(), when.getMinutes()); times.push(t);
    }
    const rows = times.map((t) => addFeatures(Object.assign({}, base), t));
    const secs = rows.map((r) => Math.expm1(applyTrees(M.features.map((f) => r[f]))));

    const main = secs[0];
    const roadKm = est.distance / 1000;
    return {
      seconds: main,
      low: main * M.error_band.p10,
      high: main * M.error_band.p90,
      arrival: localIso(new Date(when.getTime() + main * 1000)),
      pickup_time: localIso(when),
      road_km: roadKm,
      straight_km: hav,
      free_flow_s: est.duration,
      avg_speed_kmh: main > 0 ? roadKm / (main / 3600) : null,
      route_source: route ? 'osrm' : 'estimated',
      geometry: route ? route.geometry : null,
      by_hour: secs.slice(1, 25),
      by_day: secs.slice(25, 32),
      weekday: (when.getDay() + 6) % 7,
      traffic_signals: est.nTrafficSignals,
      airport: !!rows[0].is_airport_trip,
      rush_hour: !!rows[0].is_rush_hour,
    };
  }

  function info() {
    return {
      metrics: M.metrics, best_params: M.best_params, error_band: M.error_band,
      train_period: M.train_period, n_features: M.features.length, leaderboard: M.leaderboard || [],
    };
  }

  window.TripEngine = { load, predict, info, _applyTrees: (x) => applyTrees(x) };
})();
