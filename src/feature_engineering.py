"""
Feature engineering for the NYC Taxi Trip Duration project (Person 2).

Used by 02_eda_feature_engineering.ipynb, 05_polynomial_regression.ipynb
and any other model notebook:

    from src.feature_engineering import add_features, get_feature_columns
    df = add_features(df)
    features = get_feature_columns(df)

Every feature uses only information known at PICKUP time
(no trip_duration, trip_duration_log or dropoff_datetime) -> no target leakage.
"""
import numpy as np
import pandas as pd

# Columns that must never be used as model inputs
TARGET_AND_LEAKY = ['id', 'trip_duration', 'trip_duration_log', 'pickup_datetime', 'dropoff_datetime']

# Airports (lat, lon)
JFK = (40.6413, -73.7781)
LGA = (40.7769, -73.8740)


def haversine_km(lat1, lon1, lat2, lon2):
    """Straight-line (great-circle) distance in km."""
    lat1, lon1, lat2, lon2 = map(np.radians, (lat1, lon1, lat2, lon2))
    a = np.sin((lat2 - lat1) / 2)**2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2)**2
    return 6371 * 2 * np.arcsin(np.sqrt(a))


def add_features(df):
    """Return a copy of the cleaned data with the engineered features added."""
    df = df.copy()
    t = pd.to_datetime(df['pickup_datetime'])

    # --- time features
    df['pickup_hour']      = t.dt.hour
    df['pickup_dayofweek'] = t.dt.day_of_week          # 0 = Monday
    df['pickup_month']     = t.dt.month
    df['is_weekend']       = (df['pickup_dayofweek'] >= 5).astype(int)
    df['is_rush_hour']     = (df['pickup_hour'].between(8, 18)
                              & (df['is_weekend'] == 0)).astype(int)
    df['is_night']         = df['pickup_hour'].isin([0, 1, 2, 3, 4, 5]).astype(int)
    # cyclical encoding: hour 23 and hour 0 are neighbours
    df['hour_sin'] = np.sin(2 * np.pi * df['pickup_hour'] / 24)
    df['hour_cos'] = np.cos(2 * np.pi * df['pickup_hour'] / 24)
    df['dow_sin']  = np.sin(2 * np.pi * df['pickup_dayofweek'] / 7)
    df['dow_cos']  = np.cos(2 * np.pi * df['pickup_dayofweek'] / 7)

    # --- geographic features
    plat, plon = df['pickup_latitude'], df['pickup_longitude']
    dlat, dlon = df['dropoff_latitude'], df['dropoff_longitude']
    if 'haversine_km' not in df:                         # already created in 01
        df['haversine_km'] = haversine_km(plat, plon, dlat, dlon)
    # Manhattan (grid) distance: NYC streets are a grid, so this is closer to the real path
    df['manhattan_km'] = haversine_km(plat, plon, plat, dlon) + haversine_km(plat, dlon, dlat, dlon)
    # direction of the trip (bearing), encoded as sin/cos
    dl = np.radians(dlon - plon)
    bearing = np.arctan2(np.sin(dl) * np.cos(np.radians(dlat)),
                         np.cos(np.radians(plat)) * np.sin(np.radians(dlat))
                         - np.sin(np.radians(plat)) * np.cos(np.radians(dlat)) * np.cos(dl))
    df['bearing_sin'], df['bearing_cos'] = np.sin(bearing), np.cos(bearing)
    df['delta_lat'] = dlat - plat
    df['delta_lon'] = dlon - plon

    # airports: distance + flag (pickup or dropoff within 2 km)
    for name, (alat, alon) in {'jfk': JFK, 'lga': LGA}.items():
        df[f'pickup_{name}_km']  = haversine_km(plat, plon, alat, alon)
        df[f'dropoff_{name}_km'] = haversine_km(dlat, dlon, alat, alon)
    df['is_airport_trip'] = ((df[['pickup_jfk_km', 'dropoff_jfk_km',
                                  'pickup_lga_km', 'dropoff_lga_km']] < 2).any(axis=1)).astype(int)

    # --- OSRM route features (road distance in m, road time in s)
    if {'distance', 'duration'} <= set(df.columns):
        dur = df['duration'].where(df['duration'] > 0)
        df['osrm_speed_kmh'] = (df['distance'] / 1000) / (dur / 3600)
        df['route_detour']   = (df['distance'] / 1000) / df['haversine_km'].where(df['haversine_km'] > 0)

    return df.replace([np.inf, -np.inf], np.nan)


def get_feature_columns(df):
    """All numeric columns except the id, the target and anything known only after the trip."""
    return [c for c in df.select_dtypes('number').columns if c not in TARGET_AND_LEAKY]
