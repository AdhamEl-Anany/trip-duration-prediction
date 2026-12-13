(() => {
  'use strict';

  // ---------------------------------------------------------------- places
  const PLACES = [
    ['Times Square', 40.7580, -73.9855],
    ['Grand Central Terminal', 40.7527, -73.9772],
    ['Penn Station', 40.7506, -73.9935],
    ['Empire State Building', 40.7484, -73.9857],
    ['Rockefeller Center', 40.7587, -73.9787],
    ['Central Park South', 40.7644, -73.9730],
    ['Upper West Side (W 86 St)', 40.7880, -73.9760],
    ['Upper East Side (E 86 St)', 40.7790, -73.9550],
    ['Harlem (125 St)', 40.8075, -73.9455],
    ['Union Square', 40.7359, -73.9911],
    ['Greenwich Village', 40.7336, -74.0027],
    ['SoHo', 40.7233, -74.0030],
    ['Wall Street', 40.7060, -74.0088],
    ['World Trade Center', 40.7127, -74.0134],
    ['Brooklyn Bridge (Manhattan side)', 40.7115, -74.0040],
    ['Downtown Brooklyn', 40.6928, -73.9903],
    ['Williamsburg', 40.7081, -73.9571],
    ['Barclays Center', 40.6826, -73.9754],
    ['Long Island City', 40.7447, -73.9485],
    ['Astoria', 40.7644, -73.9235],
    ['Yankee Stadium', 40.8296, -73.9262],
    ['JFK Airport', 40.6413, -73.7781],
    ['LaGuardia Airport', 40.7769, -73.8740],
  ];

  const $ = (id) => document.getElementById(id);
  const state = {
    pickup: null, dropoff: null,
    pickupName: null, dropoffName: null,
    mode: 'now', weather: 'clear', vendor: 1, pax: 1,
    last: null, shownSeconds: 0, busy: false, ready: false, chart: 'hour',
  };
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const EXAMPLES = [
    ['Times Square', 'JFK Airport', 'Tue 17:30', 1, 17, 30, 'clear'],
    ['Wall Street', 'Yankee Stadium', 'Sat 23:00', 5, 23, 0, 'snow'],
    ['LaGuardia Airport', 'Downtown Brooklyn', 'Mon 08:15', 0, 8, 15, 'rain'],
  ];

  // ---------------------------------------------------------------- formatting
  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const minutes = (s) => (s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${pad(Math.round((s % 3600) / 60))}`);
  function meterParts(s) {
    s = Math.max(0, Math.round(s));
    if (s < 3600) return [`${pad(Math.floor(s / 60))}:${pad(s % 60)}`, 'min'];
    return [`${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}`, 'hr'];
  }
  const fmtCoord = (p) => `${p[0].toFixed(5)}, ${p[1].toFixed(5)}`;
  const parseLocal = (iso) => new Date(iso);

  // ---------------------------------------------------------------- clock
  function tick() {
    const d = new Date();
    $('clock').textContent = `${hhmm(d)}:${pad(d.getSeconds())}`;
  }
  tick();
  setInterval(tick, 1000);

  // ---------------------------------------------------------------- map
  const map = L.map('map', { zoomControl: true, attributionControl: true }).setView([40.735, -73.935], 11);
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
  L.tileLayer(ESRI + 'World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 16, attribution: 'Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
  }).addTo(map);
  L.tileLayer(ESRI + 'World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, pane: 'shadowPane', opacity: 0.55 }).addTo(map);

  const pinIcon = (cls, letter) => L.divIcon({ className: '', html: `<div class="pin ${cls}">${letter}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
  const markers = { pickup: null, dropoff: null };
  let routeLine = null;

  function setStop(kind, latlng, name) {
    const p = [latlng[0], latlng[1]];
    state[kind] = p;
    state[kind + 'Name'] = name || null;
    if (!markers[kind]) {
      markers[kind] = L.marker(p, { icon: pinIcon(kind === 'pickup' ? 'a' : 'b', kind === 'pickup' ? 'A' : 'B'), draggable: true })
        .addTo(map)
        .on('dragend', (e) => {
          const ll = e.target.getLatLng();
          setStop(kind, [ll.lat, ll.lng], null);
          schedulePredict();
        });
    } else {
      markers[kind].setLatLng(p);
    }
    markers[kind].unbindTooltip();
    if (name) markers[kind].bindTooltip(name, { permanent: false, direction: 'top', offset: [0, -14], className: 'map-label' });
    $(kind + '-coords').textContent = fmtCoord(p);
    $(kind + '-select').value = name ? name : '__custom';
    updateHint();
  }

  function updateHint() {
    const h = $('map-hint');
    if (!state.ready && state.pickup && state.dropoff) h.textContent = 'Loading the model, the estimate will appear in a moment.';
    else if (!state.pickup) h.textContent = 'Click the map to set the pickup point.';
    else if (!state.dropoff) h.textContent = 'Now click the map to set the drop-off point.';
    else h.textContent = 'Drag A or B to adjust. Clicking the map moves the drop-off.';
    $('go').disabled = !(state.pickup && state.dropoff && state.ready);
  }

  // ---------------------------------------------------------------- shareable link
  const placeAt = (p) => PLACES.find(([, la, lo]) => Math.abs(la - p[0]) < 1e-4 && Math.abs(lo - p[1]) < 1e-4);
  function tripLink() {
    const q = new URLSearchParams();
    q.set('from', state.pickup.map((v) => v.toFixed(5)).join(','));
    q.set('to', state.dropoff.map((v) => v.toFixed(5)).join(','));
    if (state.mode === 'later' && $('when').value) q.set('when', $('when').value);
    if (state.weather !== 'clear') q.set('weather', state.weather);
    if (state.pax !== 1) q.set('pax', state.pax);
    if (state.vendor !== 1) q.set('vendor', state.vendor + 1);
    return `${location.origin}${location.pathname}?${q}`;
  }
  $('share').addEventListener('click', async () => {
    const url = tripLink();
    history.replaceState(null, '', url);
    try { await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied'; } catch (e) { $('share').textContent = 'Link is in the address bar'; }
    $('share').classList.add('done');
    setTimeout(() => { $('share').textContent = 'Copy link to this trip'; $('share').classList.remove('done'); }, 2000);
  });
  function readLink() {
    const q = new URLSearchParams(location.search);
    const pt = (k) => {
      const v = (q.get(k) || '').split(',').map(Number);
      return v.length === 2 && v.every(Number.isFinite) ? v : null;
    };
    const a = pt('from'), b = pt('to');
    if (!a || !b) return;
    setStop('pickup', a, (placeAt(a) || [])[0]);
    setStop('dropoff', b, (placeAt(b) || [])[0]);
    const when = q.get('when');
    if (when && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)) {
      state.mode = 'later'; setSegmented('time-mode', 'later'); $('when').value = when; onModeChange();
    }
    const w = q.get('weather');
    if (['clear', 'rain', 'snow'].includes(w)) { state.weather = w; setSegmented('weather', w); }
    const pax = Number(q.get('pax'));
    if (pax >= 1 && pax <= 6) setPax(pax);
    const vendor = Number(q.get('vendor'));
    if (vendor === 1 || vendor === 2) { state.vendor = vendor - 1; setSegmented('vendor', state.vendor); }
    map.fitBounds([a, b], { padding: [60, 60], maxZoom: 14 });
  }

  // ---------------------------------------------------------------- example trips
  function nextDate(dow, h, m) {                    // next given weekday (0 = Monday) at h:m
    const d = new Date();
    d.setDate(d.getDate() + (((dow - (d.getDay() + 6) % 7) + 7) % 7 || 7));
    d.setHours(h, m, 0, 0);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hhmm(d)}`;
  }
  $('examples').replaceChildren(...EXAMPLES.map(([a, b, label, dow, h, m, w]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = `${a} → ${b}<span>${label} · ${w}</span>`;
    btn.addEventListener('click', () => {
      const pa = PLACES.find(([n]) => n === a), pb = PLACES.find(([n]) => n === b);
      setStop('pickup', [pa[1], pa[2]], a);
      setStop('dropoff', [pb[1], pb[2]], b);
      state.mode = 'later'; setSegmented('time-mode', 'later'); $('when').value = nextDate(dow, h, m); onModeChange();
      state.weather = w; setSegmented('weather', w);
      schedulePredict();
    });
    return btn;
  }));

  map.on('click', (e) => {
    const p = [e.latlng.lat, e.latlng.lng];
    if (!state.pickup) setStop('pickup', p);
    else setStop('dropoff', p);
    schedulePredict();
  });

  // ---------------------------------------------------------------- selects
  function fillSelect(sel, placeholder) {
    const blank = new Option(placeholder, '');
    blank.disabled = true; blank.selected = true;
    sel.add(blank);
    sel.add(new Option('Point on map', '__custom'));
    sel.lastChild.hidden = true;
    PLACES.forEach(([n]) => sel.add(new Option(n, n)));
  }
  fillSelect($('pickup-select'), 'Choose a place or click the map');
  fillSelect($('dropoff-select'), 'Choose a place or click the map');
  ['pickup', 'dropoff'].forEach((kind) => {
    $(kind + '-select').addEventListener('change', (e) => {
      const place = PLACES.find(([n]) => n === e.target.value);
      if (!place) return;
      setStop(kind, [place[1], place[2]], place[0]);
      if (!(state.pickup && state.dropoff)) map.panTo([place[1], place[2]]);
      schedulePredict();
    });
  });

  $('swap').addEventListener('click', () => {
    if (!state.pickup || !state.dropoff) return;
    const a = [state.pickup, state.pickupName], b = [state.dropoff, state.dropoffName];
    setStop('pickup', b[0], b[1]);
    setStop('dropoff', a[0], a[1]);
    schedulePredict();
  });

  // ---------------------------------------------------------------- options
  function segmented(id, key, cast = (v) => v) {
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      [...$(id).children].forEach((x) => x.classList.toggle('on', x === b));
      state[key] = cast(b.dataset.v);
      if (key === 'mode') onModeChange();
      schedulePredict();
    });
  }
  segmented('time-mode', 'mode');
  segmented('weather', 'weather');
  segmented('vendor', 'vendor', Number);

  $('chart-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    [...$('chart-mode').children].forEach((x) => x.classList.toggle('on', x === b));
    state.chart = b.dataset.v;
    if (state.last) { drawChart(state.last); keepRouteInView(); }
  });

  function setSegmented(id, value) {
    [...$(id).children].forEach((x) => x.classList.toggle('on', x.dataset.v === String(value)));
  }

  function onModeChange() {
    const later = state.mode === 'later';
    $('when').classList.toggle('hidden', !later);
    $('time-hint').textContent = later
      ? 'Pick any date and time. The chart below shows the same trip at every hour of that day.'
      : 'Uses the current time and refreshes every minute.';
    if (later && !$('when').value) {
      const d = new Date(Date.now() + 30 * 60000);
      d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
      $('when').value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hhmm(d)}`;
    }
  }
  $('when').addEventListener('change', schedulePredict);
  $('live-route').addEventListener('change', schedulePredict);

  function setPax(n) {
    state.pax = Math.min(6, Math.max(1, n));
    $('pax').textContent = state.pax;
  }
  $('pax-minus').addEventListener('click', () => { setPax(state.pax - 1); schedulePredict(); });
  $('pax-plus').addEventListener('click', () => { setPax(state.pax + 1); schedulePredict(); });

  // ---------------------------------------------------------------- predict
  let timer = null;
  function schedulePredict() {
    clearTimeout(timer);
    if (state.pickup && state.dropoff && state.ready) timer = setTimeout(predict, 250);
  }
  $('go').addEventListener('click', predict);

  function whenValue() {
    if (state.mode === 'now') {
      const d = new Date();
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hhmm(d)}`;
    }
    return $('when').value || null;
  }

  let seq = 0;
  async function predict() {
    if (!(state.pickup && state.dropoff)) return;
    const my = ++seq;
    const btn = $('go');
    btn.classList.add('busy');
    btn.textContent = 'Estimating';
    $('error').textContent = '';
    try {
      const payload = {
        pickup: state.pickup, dropoff: state.dropoff, when: whenValue(),
        passengers: state.pax, vendor: state.vendor, weather: state.weather,
        live_route: $('live-route').checked,
      };
      let data;
      if (window.TripEngine) {                    // static site: the model runs in the browser
        data = await window.TripEngine.predict(payload);
        if (my !== seq) return;
      } else {                                    // Flask app: the model runs on the server
        const res = await fetch('/api/predict', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
        data = await res.json();
        if (my !== seq) return;                   // a newer request is on its way
        if (!res.ok) throw new Error(data.error || 'Request failed');
      }
      render(data);
    } catch (err) {
      if (my === seq) $('error').textContent = err.message;
    } finally {
      if (my === seq) { btn.classList.remove('busy'); btn.textContent = 'Estimate trip'; }
    }
  }

  // refresh "leave now" estimates every minute
  setInterval(() => { if (state.mode === 'now' && state.last) predict(); }, 60000);

  // ---------------------------------------------------------------- render
  let meterRun = 0;
  function animateMeter(to) {
    const from = state.shownSeconds, t0 = performance.now(), dur = 600, run = ++meterRun;
    const el = $('meter');
    const show = (v) => { const [txt, unit] = meterParts(v); el.innerHTML = `${txt}<span class="u">${unit}</span>`; };
    function step(t) {
      if (run !== meterRun) return;
      const k = Math.min(1, (t - t0) / dur);
      show(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    }
    state.shownSeconds = to;
    requestAnimationFrame(step);
    // final value even when the browser pauses animations (background tab)
    setTimeout(() => { if (run === meterRun) show(to); }, dur + 50);
  }

  function render(r) {
    const first = !state.last;
    state.last = r;
    $('result-empty').classList.add('hidden');
    $('result-body').classList.remove('hidden');
    map.invalidateSize();

    animateMeter(r.seconds);
    $('range').innerHTML = `Usual range <b>${minutes(r.low)}</b> to <b>${minutes(r.high)}</b>`;
    $('arrive').textContent = hhmm(parseLocal(r.arrival));

    const tags = [];
    if (r.rush_hour) tags.push(['Rush hour', 'hot']);
    if (r.airport) tags.push(['Airport', 'on']);
    tags.push([state.weather, state.weather === 'clear' ? '' : 'hot']);
    tags.push([r.route_source === 'osrm' ? 'Live route' : 'Estimated route', r.route_source === 'osrm' ? 'on' : '']);
    $('tags').replaceChildren(...tags.map(([t, c]) => {
      const s = document.createElement('span');
      s.className = 'tag ' + c; s.textContent = t; return s;
    }));

    $('s-road').textContent = `${r.road_km.toFixed(1)} km`;
    $('s-straight').textContent = `${r.straight_km.toFixed(1)} km`;
    $('s-speed').textContent = r.avg_speed_kmh ? `${r.avg_speed_kmh.toFixed(0)} km/h` : '-';
    $('s-free').textContent = minutes(r.free_flow_s);
    const delay = r.seconds - r.free_flow_s;
    $('s-delay').textContent = delay > 0 ? `+${minutes(delay)}` : 'none';
    $('s-signals').textContent = Math.round(r.traffic_signals);

    drawRoute(r, first);
    drawChart(r);
    keepRouteInView();
    addLog(r);
    $('share').disabled = false;
    if (first && window.matchMedia('(max-width: 820px)').matches) $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // the result panel can change height (chart notes, tags); keep the whole route visible
  function keepRouteInView() {
    map.invalidateSize();
    if (routeLine && !map.getBounds().pad(-0.05).contains(routeLine.getBounds())) {
      map.fitBounds(routeLine.getBounds(), { padding: [50, 50], maxZoom: 14 });
    }
  }

  function drawRoute(r, fit) {
    if (routeLine) map.removeLayer(routeLine);
    const pts = r.geometry || [state.pickup, state.dropoff];
    routeLine = L.polyline(pts, {
      color: '#2fd075', weight: r.geometry ? 4 : 2, opacity: 0.9,
      dashArray: r.geometry ? null : '6 6',
    }).addTo(map);
    markers.pickup.setZIndexOffset(1000);
    markers.dropoff.setZIndexOffset(1000);
    if (fit || !map.getBounds().contains(routeLine.getBounds())) {
      map.fitBounds(routeLine.getBounds(), { padding: [50, 50], maxZoom: 14 });
    }
  }

  function drawChart(r) {
    const byDay = state.chart === 'day';
    const vals = byDay ? r.by_day : r.by_hour;
    const n = vals.length;
    const W = Math.max(280, $('chart').clientWidth || 960), H = 120, top = 16, bottom = 18, left = 34;
    const max = Math.max(...vals) * 1.12;
    const bw = (W - left) / n;
    const narrow = bw < 22;
    const now = byDay ? r.weekday : parseLocal(r.pickup_time).getHours();
    const best = vals.indexOf(Math.min(...vals));
    const y = (v) => top + (H - top - bottom) * (1 - v / max);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    const add = (tag, attrs, text) => {
      const el = document.createElementNS(ns, tag);
      for (const k in attrs) el.setAttribute(k, attrs[k]);
      if (text != null) el.textContent = text;
      svg.appendChild(el);
      return el;
    };
    const name = (i) => (byDay ? DAYS[i] : `${pad(i)}:00`);
    // grid lines in minutes
    const stepMin = max / 60 > 60 ? 30 : max / 60 > 25 ? 10 : 5;
    for (let m = stepMin; m * 60 < max; m += stepMin) {
      add('line', { x1: left, x2: W, y1: y(m * 60), y2: y(m * 60), class: 'grid' });
      add('text', { x: left - 6, y: y(m * 60) + 3, 'text-anchor': 'end', class: 'axis' }, `${m}m`);
    }
    const gap = byDay ? Math.min(14, bw * 0.25) : Math.min(4, bw * 0.2);
    vals.forEach((v, i) => {
      const x = left + i * bw + gap / 2;
      const cls = i === now ? 'bar now' : i === best ? 'bar best' : 'bar';
      add('rect', { x, y: y(v), width: bw - gap, height: H - bottom - y(v), class: cls });
      const hit = add('rect', { x: left + i * bw, y: top, width: bw, height: H - top - bottom, class: 'hit' });
      const t = document.createElementNS(ns, 'title');
      t.textContent = `${byDay ? DAYS_LONG[i] : name(i)}  ${minutes(v)}`;
      hit.appendChild(t);
      if (byDay || i % (narrow ? 6 : 3) === 0) add('text', { x: x + (bw - gap) / 2, y: H - 4, 'text-anchor': 'middle', class: 'axis' }, byDay ? DAYS[i] : pad(i));
      if (byDay || i === now || i === best) add('text', { x: x + (bw - gap) / 2, y: y(v) - 4, 'text-anchor': 'middle', class: 'val' }, Math.round(v / 60));
    });
    $('chart').replaceChildren(svg);
    const t = parseLocal(r.pickup_time);
    $('chart-title').textContent = byDay ? `Same trip at ${hhmm(t)}, every day of the week` : 'Same trip, every hour of the day';
    const saved = vals[now] - vals[best];
    const what = byDay ? 'day of the week' : 'hour of the day';
    $('best-hour').innerHTML = best === now
      ? `You are leaving at the <b>fastest</b> ${what}`
      : `Fastest ${byDay ? 'on' : 'at'} <b>${byDay ? DAYS_LONG[best] : name(best)}</b> (${minutes(vals[best])}), ${minutes(Math.max(saved, 0))} quicker`;
  }

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (state.last) { drawChart(state.last); keepRouteInView(); } }, 150);
  });

  // ---------------------------------------------------------------- recent log
  const log = [];
  function addLog(r) {
    const name = (n, p) => n || fmtCoord(p).split(', ').map((x) => Number(x).toFixed(3)).join(', ');
    const entry = {
      at: hhmm(new Date()),
      route: `${name(state.pickupName, state.pickup)} → ${name(state.dropoffName, state.dropoff)}`,
      eta: minutes(r.seconds),
      snap: { pickup: state.pickup, dropoff: state.dropoff, pn: state.pickupName, dn: state.dropoffName },
    };
    if (log.length && log[0].route === entry.route) log.shift();
    log.unshift(entry);
    log.length = Math.min(log.length, 8);
    $('log').replaceChildren(...log.map((e) => {
      const tr = document.createElement('tr');
      [e.at, e.route, e.eta].forEach((t) => { const td = document.createElement('td'); td.textContent = t; tr.appendChild(td); });
      tr.addEventListener('click', () => {
        setStop('pickup', e.snap.pickup, e.snap.pn);
        setStop('dropoff', e.snap.dropoff, e.snap.dn);
        predict();
      });
      return tr;
    }));
  }

  // ---------------------------------------------------------------- model info
  const onProgress = (k) => { $('status-text').textContent = `Loading model ${Math.min(99, Math.round(k * 100))}%`; };
  const loadInfo = window.TripEngine ? window.TripEngine.load('model/', onProgress) : fetch('/api/info').then((r) => r.json());
  loadInfo.then((i) => {
    const rows = [
      ['Algorithm', 'CatBoost'],
      ['Trees', i.best_params.iterations.toLocaleString()],
      ['Depth', i.best_params.depth],
      ['Learning rate', i.best_params.learning_rate],
      ['L2 leaf reg', i.best_params.l2_leaf_reg],
      ['Features', i.n_features],
      ['Test RMSLE', i.metrics.RMSLE.toFixed(3)],
      ['Test R² (log)', i.metrics['R2 (log)'].toFixed(3)],
      ['Test MAE', `${Math.round(i.metrics['MAE (s)'])} s`],
      ['Trained on', `${i.train_period[0].slice(0, 7)} to ${i.train_period[1].slice(0, 7)}`],
    ];
    $('model-info').replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      return [dt, dd];
    }));
    const board = i.leaderboard || [];
    const worst = Math.max(...board.map((m) => m.rmsle), 0.5);
    $('board').replaceChildren(...board.map((m, k) => {
      const li = document.createElement('li');
      if (m.model === 'CatBoost') li.className = 'top';
      li.title = `R² ${m.r2.toFixed(3)} · MAE ${Math.round(m.mae)} s`;
      li.innerHTML = `<span class="r">${k + 1}</span><span class="n"></span><span class="b"><i style="width:${(m.rmsle / worst * 100).toFixed(1)}%"></i></span><span class="v">${m.rmsle.toFixed(3)}</span>`;
      li.querySelector('.n').textContent = m.model;
      return li;
    }));
    state.ready = true;
    $('status-dot').className = 'dot ok';
    $('status-text').textContent = `Model ready · RMSLE ${i.metrics.RMSLE.toFixed(3)}`;
    updateHint();
    schedulePredict();                            // places picked while the model was loading
  }).catch(() => {
    $('status-dot').className = 'dot err';
    $('status-text').textContent = 'Model not available';
  });

  readLink();
  updateHint();
})();
