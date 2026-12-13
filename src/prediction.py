"""
Real-time trip duration prediction (Person 7).

    from src.prediction import TripPredictor
    p = TripPredictor()                       # loads models/best_pipeline.joblib
    p.predict(pickup=(40.7580, -73.9855), dropoff=(40.6413, -73.7781))

The model needs the same 59 features it was trained on. For a new trip the user only
gives the two points, the time and a few options, so the rest is filled like this:
  - time / geographic features  -> src.feature_engineering.add_features (same code as training)
  - road distance and time      -> live route from the public OSRM server when online,
                                   otherwise estimated from similar training trips
  - road types, signals, stops  -> estimated from the most similar training trips
  - county of pickup / dropoff  -> taken from the nearest training pickup / dropoff
  - weather                     -> preset chosen by the user (clear / rain / snow)
"""
import json
import os
import urllib.request

import joblib
import numpy as np
import pandas as pd
from sklearn.neighbors import KDTree

from src.feature_engineering import add_features, haversine_km

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_MODEL = os.path.join(ROOT, 'models', 'best_pipeline.joblib')
COMPARISON_CSV = os.path.join(ROOT, 'results', 'metrics', 'all_models_comparison.csv')
OSRM_URL = 'https://router.project-osrm.org/route/v1/driving/{lon1},{lat1};{lon2},{lat2}?overview=full&geometries=geojson'

# NYC area served by the training data
LAT_RANGE = (40.49, 40.92)
LON_RANGE = (-74.27, -73.68)

ROUTE_SCALED = ['distance', 'duration', 'nTrafficSignals', 'nCrossing', 'nStop', 'nIntersection']
ROUTE_SHARES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential']
SRC_COUNTY = ['srcCounty_2.0', 'srcCounty_3.0', 'srcCounty_4.0', 'srcCounty_5.0', 'srcCounty_nan']
DST_COUNTY = ['dstCounty_2.0', 'dstCounty_3.0', 'dstCounty_4.0', 'dstCounty_5.0', 'dstCounty_nan']


def in_service_area(lat, lon):
    return LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LON_RANGE[0] <= lon <= LON_RANGE[1]


def load_leaderboard(path=COMPARISON_CSV):
    """Test-set results of all models (notebook 11), best first. Empty list if the file is missing."""
    if not os.path.exists(path):
        return []
    df = pd.read_csv(path).sort_values('RMSLE')
    df = df[~df['model'].str.startswith('Baseline')]
    return [{'model': r['model'], 'rmsle': round(float(r['RMSLE']), 4), 'r2': round(float(r['R2 (log)']), 4),
             'mae': round(float(r['MAE (s)']), 1)} for _, r in df.iterrows()]


def fetch_osrm_route(pickup, dropoff, timeout=4):
    """Road route from the public OSRM server. Returns None when offline / on error."""
    url = OSRM_URL.format(lat1=pickup[0], lon1=pickup[1], lat2=dropoff[0], lon2=dropoff[1])
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'trip-duration-prediction/1.0'})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = json.load(r)
        route = data['routes'][0]
        return {
            'distance': float(route['distance']),            # metres
            'duration': float(route['duration']),            # seconds, free-flow
            'geometry': [[lat, lon] for lon, lat in route['geometry']['coordinates']],
        }
    except Exception:
        return None


class TripPredictor:
    def __init__(self, path=DEFAULT_MODEL, k=25):
        b = joblib.load(path)
        self.model = b['model']
        self.features = b['features']
        self.metrics = b['metrics']
        self.error_band = b['error_band']
        self.best_params = b['best_params']
        self.defaults = b['defaults']
        self.weather_presets = b['weather_presets']
        self.train_period = b['train_period']
        self.k = k

        t = b['route_table']
        self.table = t
        coslat = np.cos(np.radians(40.75))
        self._scale = np.array([1, coslat, 1, coslat], dtype=np.float32)   # degrees -> roughly equal km
        pts = np.column_stack([t['pickup_latitude'], t['pickup_longitude'],
                               t['dropoff_latitude'], t['dropoff_longitude']]) * self._scale
        self.pair_tree = KDTree(pts)
        self.pickup_tree = KDTree(pts[:, :2])
        self.dropoff_tree = KDTree(pts[:, 2:])

    # ------------------------------------------------------------------ route features
    def estimate_route(self, pickup, dropoff, hav_km):
        """Road features of a new trip from the k most similar training trips."""
        q = np.array([[*pickup, *dropoff]], dtype=np.float32) * self._scale
        _, idx = self.pair_tree.query(q, k=self.k)
        idx = idx[0]
        t = self.table
        ratio = hav_km / np.maximum(t['haversine_km'][idx], 0.2)           # length correction
        out = {c: float(np.median(t[c][idx] * ratio)) for c in ROUTE_SCALED}
        shares = np.array([t[c][idx] for c in ROUTE_SHARES]).mean(axis=1)
        out.update({c: float(v) for c, v in zip(ROUTE_SHARES, shares)})

        _, ip = self.pickup_tree.query(q[:, :2], k=1)
        _, idr = self.dropoff_tree.query(q[:, 2:], k=1)
        for c in SRC_COUNTY:
            out[c] = float(t[c][ip[0, 0]])
        for c in DST_COUNTY:
            out[c] = float(t[c][idr[0, 0]])
        return out

    # ------------------------------------------------------------------ feature row
    def build_rows(self, pickup, dropoff, times, passengers=1, vendor_id=1, weather='clear', route=None):
        hav = float(haversine_km(pickup[0], pickup[1], dropoff[0], dropoff[1]))
        est = self.estimate_route(pickup, dropoff, hav)
        if route is not None:                                   # live road route wins
            k = route['distance'] / max(est['distance'], 1.0)
            for c in ['nTrafficSignals', 'nCrossing', 'nStop', 'nIntersection']:
                est[c] *= k
            est['distance'], est['duration'] = route['distance'], route['duration']

        base = dict(self.defaults)
        base.update(self.weather_presets.get(weather, self.weather_presets['clear']))
        base.update(est)
        base.update({
            'vendor_id': vendor_id, 'passenger_count': passengers, 'store_and_fwd_flag': 0,
            'pickup_latitude': pickup[0], 'pickup_longitude': pickup[1],
            'dropoff_latitude': dropoff[0], 'dropoff_longitude': dropoff[1],
            'haversine_km': hav,
        })
        df = pd.DataFrame([{**base, 'pickup_datetime': pd.Timestamp(t)} for t in times])
        df = add_features(df)
        return df[self.features], est

    # ------------------------------------------------------------------ public API
    def predict(self, pickup, dropoff, when=None, passengers=1, vendor_id=1, weather='clear', live_route=True):
        when = pd.Timestamp(when) if when is not None else pd.Timestamp.now().floor('min')
        route = fetch_osrm_route(pickup, dropoff) if live_route else None

        # the chosen time + the same trip at every hour of that day + on every day of that week
        day = when.normalize()
        monday = day - pd.Timedelta(days=day.dayofweek)
        times = ([when]
                 + [day + pd.Timedelta(hours=h, minutes=when.minute) for h in range(24)]
                 + [monday + pd.Timedelta(days=d, hours=when.hour, minutes=when.minute) for d in range(7)])
        X, est = self.build_rows(pickup, dropoff, times, passengers, vendor_id, weather, route)
        secs = np.expm1(self.model.predict(X))

        main = float(secs[0])
        hav = float(X['haversine_km'].iloc[0])
        road_km = est['distance'] / 1000
        return {
            'seconds': main,
            'low': main * self.error_band['p10'],
            'high': main * self.error_band['p90'],
            'arrival': (when + pd.Timedelta(seconds=main)).isoformat(),
            'pickup_time': when.isoformat(),
            'road_km': road_km,
            'straight_km': hav,
            'free_flow_s': est['duration'],
            'avg_speed_kmh': road_km / (main / 3600) if main > 0 else None,
            'route_source': 'osrm' if route else 'estimated',
            'geometry': route['geometry'] if route else None,
            'by_hour': [float(s) for s in secs[1:25]],
            'by_day': [float(s) for s in secs[25:32]],             # Monday .. Sunday, same time of day
            'weekday': int(when.dayofweek),
            'traffic_signals': est['nTrafficSignals'],
            'airport': bool(X['is_airport_trip'].iloc[0]),
            'rush_hour': bool(X['is_rush_hour'].iloc[0]),
        }

    def info(self):
        return {'metrics': self.metrics, 'best_params': self.best_params,
                'error_band': self.error_band, 'train_period': self.train_period,
                'n_features': len(self.features), 'leaderboard': load_leaderboard()}
