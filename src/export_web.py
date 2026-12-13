"""
Build the static website in docs/ (served by GitHub Pages)  (Person 7).

    python src/export_web.py

GitHub Pages cannot run Python, so the CatBoost model is exported to compact binary
files and evaluated in the browser by app/static/engine.js:
  docs/model/trees.bin   split features (uint8), split borders and leaf values (float32)
  docs/model/routes.bin  route table: a sample of training trips (float32, column by column)
  docs/model/meta.json   feature order, defaults, weather presets, metrics, offsets
  docs/model/selftest.json  a few trips predicted in Python, to check the browser gives the same
The page itself (HTML / CSS / JS) is copied from app/, so the Flask app and the website share one UI.
"""
import json
import os
import re
import shutil
import sys
import tempfile

import numpy as np
import pandas as pd
from sklearn.neighbors import KDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from src.prediction import TripPredictor, load_leaderboard  # noqa: E402

DOCS = os.path.join(ROOT, 'docs')
WEB_ROUTE_ROWS = 60_000
SEED = 42


def main():
    p = TripPredictor()
    out = os.path.join(DOCS, 'model')
    os.makedirs(out, exist_ok=True)

    # ---- trees
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, 'model.json')
        p.model.save_model(path, format='json')
        j = json.load(open(path))
    trees = j['oblivious_trees']
    depth = len(trees[0]['splits'])
    assert all(len(t['splits']) == depth for t in trees)
    assert [f['feature_id'] for f in j['features_info']['float_features']] == p.features
    feat = np.array([[s['float_feature_index'] for s in t['splits']] for t in trees], np.uint8).ravel()
    border = np.array([[s['border'] for s in t['splits']] for t in trees], np.float32).ravel()
    leaf = np.array([t['leaf_values'] for t in trees], np.float32).ravel()
    off_b = (feat.nbytes + 3) // 4 * 4
    off_l = off_b + border.nbytes
    with open(os.path.join(out, 'trees.bin'), 'wb') as f:
        f.write(feat.tobytes() + b'\0' * (off_b - feat.nbytes) + border.tobytes() + leaf.tobytes())

    # ---- route table (sample of the training-only table in the bundle)
    full = pd.DataFrame(p.table)
    sub = full.sample(n=min(WEB_ROUTE_ROWS, len(full)), random_state=SEED).reset_index(drop=True)
    cols = list(sub.columns)
    np.concatenate([sub[c].to_numpy(np.float32) for c in cols]).tofile(os.path.join(out, 'routes.bin'))

    meta = {
        'features': p.features,
        'tree_count': len(trees), 'depth': depth,
        'scale': j['scale_and_bias'][0], 'bias': j['scale_and_bias'][1][0],
        'offsets': {'borders': off_b, 'leaves': off_l},
        'route_cols': cols, 'route_rows': len(sub),
        'defaults': {k: float(v) for k, v in p.defaults.items() if k in p.features},
        'weather_presets': p.weather_presets,
        'error_band': p.error_band, 'metrics': p.metrics,
        'best_params': p.best_params, 'train_period': list(p.train_period),
        'leaderboard': load_leaderboard(),
    }
    json.dump(meta, open(os.path.join(out, 'meta.json'), 'w'), indent=1)

    # ---- self test: Python predictions using the same (smaller) route table as the browser
    p.table = {c: sub[c].to_numpy(np.float32) for c in cols}
    pts = sub[['pickup_latitude', 'pickup_longitude', 'dropoff_latitude', 'dropoff_longitude']].to_numpy(np.float32) * p._scale
    p.pair_tree, p.pickup_tree, p.dropoff_tree = KDTree(pts), KDTree(pts[:, :2]), KDTree(pts[:, 2:])
    cases = [
        ((40.7580, -73.9855), (40.6413, -73.7781), '2016-03-15T17:30', 'clear', 1, 1),
        ((40.7527, -73.9772), (40.7484, -73.9857), '2016-05-07T09:05', 'rain', 2, 0),
        ((40.7060, -74.0088), (40.8296, -73.9262), '2016-01-23T23:45', 'snow', 4, 1),
        ((40.7769, -73.8740), (40.6928, -73.9903), '2026-12-14T08:15', 'clear', 1, 0),
    ]
    tests = []
    for a, b, when, weather, pax, vendor in cases:
        r = p.predict(a, b, when=when, passengers=pax, vendor_id=vendor, weather=weather, live_route=False)
        tests.append({'input': {'pickup': a, 'dropoff': b, 'when': when, 'weather': weather, 'passengers': pax,
                                'vendor': vendor, 'live_route': False},
                      'seconds': r['seconds'], 'by_hour': r['by_hour'], 'by_day': r['by_day']})
    json.dump(tests, open(os.path.join(out, 'selftest.json'), 'w'), indent=1)

    # ---- page: same UI as the Flask app
    static = os.path.join(ROOT, 'app', 'static')
    for name in ('style.css', 'app.js', 'engine.js'):
        shutil.copy(os.path.join(static, name), os.path.join(DOCS, name))
    html = open(os.path.join(ROOT, 'app', 'templates', 'index.html'), encoding='utf-8').read()
    html = re.sub(r"\{\{\s*url_for\('static',\s*filename='([^']+)'\)\s*\}\}", r'\1', html)
    html = html.replace('<script src="app.js"></script>', '<script src="engine.js"></script>\n  <script src="app.js"></script>')
    assert '{{' not in html and 'engine.js' in html
    open(os.path.join(DOCS, 'index.html'), 'w', encoding='utf-8', newline='\n').write(html)
    open(os.path.join(DOCS, '.nojekyll'), 'w').close()

    size = sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out)) / 1e6
    print(f'docs/ built: {len(trees)} trees, {len(sub):,} route rows, model files {size:.1f} MB')


if __name__ == '__main__':
    main()
