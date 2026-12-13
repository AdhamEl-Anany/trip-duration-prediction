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
    last: null, shownSeconds: 0, busy: false, ready: false,
  };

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
    addLog(r);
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
    const vals = r.by_hour;
    const W = 960, H = 120, top = 16, bottom = 18, left = 34;
    const max = Math.max(...vals) * 1.12;
    const bw = (W - left) / 24;
    const nowHour = parseLocal(r.pickup_time).getHours();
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
    // grid lines in minutes
    const stepMin = max / 60 > 60 ? 30 : max / 60 > 25 ? 10 : 5;
    for (let m = stepMin; m * 60 < max; m += stepMin) {
      add('line', { x1: left, x2: W, y1: y(m * 60), y2: y(m * 60), class: 'grid' });
      add('text', { x: left - 6, y: y(m * 60) + 3, 'text-anchor': 'end', class: 'axis' }, `${m}m`);
    }
    vals.forEach((v, h) => {
      const x = left + h * bw + 2;
      const cls = h === nowHour ? 'bar now' : h === best ? 'bar best' : 'bar';
      add('rect', { x, y: y(v), width: bw - 4, height: H - bottom - y(v), class: cls });
      const hit = add('rect', { x: left + h * bw, y: top, width: bw, height: H - top - bottom, class: 'hit' });
      const t = document.createElementNS(ns, 'title');
      t.textContent = `${pad(h)}:00  ${minutes(v)}`;
      hit.appendChild(t);
      if (h % 3 === 0) add('text', { x: x + (bw - 4) / 2, y: H - 4, 'text-anchor': 'middle', class: 'axis' }, pad(h));
      if (h === nowHour || h === best) add('text', { x: x + (bw - 4) / 2, y: y(v) - 4, 'text-anchor': 'middle', class: 'val' }, Math.round(v / 60));
    });
    $('chart').replaceChildren(svg);
    const saved = vals[nowHour] - vals[best];
    $('best-hour').innerHTML = best === nowHour
      ? 'You are leaving at the <b>fastest</b> hour of the day'
      : `Fastest at <b>${pad(best)}:00</b> (${minutes(vals[best])}), ${minutes(Math.max(saved, 0))} quicker`;
  }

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
      ['Trained on', `${i.train_period[0]} to ${i.train_period[1]}`],
    ];
    $('model-info').replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      return [dt, dd];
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

  updateHint();
})();
