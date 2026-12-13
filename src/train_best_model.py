"""
Train the final model (CatBoost, the best model in 11_model_comparison) and save
everything the app needs to models/best_pipeline.joblib  (Person 7).

    python src/train_best_model.py                      # uses data/processed/cleaned_taxi.csv
    python src/train_best_model.py --data path/to/cleaned_taxi.csv

The training is exactly the final step of 10_catboost.ipynb:
same features, same 80/20 split, best GridSearchCV parameters, early stopping on
10% of the training set. The saved bundle also contains:
  - a route table (training trips only) used to estimate the road / OSRM features
    of a new trip from similar past trips,
  - typical values (medians) for the inputs the user does not give,
  - the error range of the model on the test set.
"""
import argparse
import os
import sys
import time

import joblib
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from src.feature_engineering import add_features, get_feature_columns  # noqa: E402
from src.preprocessing import SEED, split_data  # noqa: E402

BEST_PARAMS = dict(depth=10, learning_rate=0.2, l2_leaf_reg=5)   # from 10_catboost GridSearchCV

ROUTE_COLS = ['distance', 'duration', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary',
              'unclassified', 'residential', 'nTrafficSignals', 'nCrossing', 'nStop', 'nIntersection']
SRC_COUNTY = ['srcCounty_2.0', 'srcCounty_3.0', 'srcCounty_4.0', 'srcCounty_5.0', 'srcCounty_nan']
DST_COUNTY = ['dstCounty_2.0', 'dstCounty_3.0', 'dstCounty_4.0', 'dstCounty_5.0', 'dstCounty_nan']
COORDS = ['pickup_latitude', 'pickup_longitude', 'dropoff_latitude', 'dropoff_longitude']
ROUTE_TABLE_ROWS = 300_000


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.path.join(ROOT, 'data', 'processed', 'cleaned_taxi.csv'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'models', 'best_pipeline.joblib'))
    args = ap.parse_args()

    t0 = time.time()
    df = pd.read_csv(args.data, parse_dates=['pickup_datetime', 'dropoff_datetime'])
    df = add_features(df)
    features = get_feature_columns(df)
    X_train, X_test, y_train, y_test = split_data(df, features)
    print(f'data: {len(df):,} rows, {len(features)} features  ({time.time() - t0:.0f} s)')

    # ---- model: same as the final step of 10_catboost.ipynb
    X_fit, X_val, y_fit, y_val = train_test_split(X_train, y_train, test_size=0.1, random_state=SEED)
    model = CatBoostRegressor(loss_function='RMSE', random_seed=SEED, thread_count=-1, verbose=200,
                              allow_writing_files=False, iterations=2000, early_stopping_rounds=100,
                              **BEST_PARAMS)
    model.fit(X_fit, y_fit, eval_set=(X_val, y_val), use_best_model=True)

    pred = model.predict(X_test)
    true_s, pred_s = np.expm1(y_test), np.expm1(pred)
    metrics = {
        'RMSLE': float(np.sqrt(mean_squared_error(y_test, pred))),
        'R2 (log)': float(r2_score(y_test, pred)),
        'MAE (s)': float(mean_absolute_error(true_s, pred_s)),
        'RMSE (s)': float(np.sqrt(mean_squared_error(true_s, pred_s))),
    }
    print('test:', {k: round(v, 4) for k, v in metrics.items()})

    # error range on the test set: actual / predicted, 10th and 90th percentile
    ratio = np.exp(y_test.values - pred)
    error_band = {'p10': float(np.percentile(ratio, 10)), 'p90': float(np.percentile(ratio, 90))}

    # ---- route table: training trips only (never the test set)
    train_rows = df.loc[X_train.index]
    table = train_rows[COORDS + ROUTE_COLS + ['haversine_km'] + SRC_COUNTY + DST_COUNTY].dropna()
    table = table[table['haversine_km'] > 0.2]
    table = table.sample(n=min(ROUTE_TABLE_ROWS, len(table)), random_state=SEED)

    weather_cols = ['maximum_temperature', 'minimum_temperature', 'average_temperature',
                    'precipitation', 'snow_fall', 'snow_depth']
    defaults = X_train.median(numeric_only=True).to_dict()
    weather_days = (train_rows.assign(date=train_rows['pickup_datetime'].dt.date)
                    .groupby('date')[weather_cols].first())

    bundle = {
        'model': model,
        'features': features,
        'metrics': metrics,
        'error_band': error_band,
        'best_params': {**BEST_PARAMS, 'iterations': int(model.tree_count_)},
        'defaults': defaults,
        'route_table': {c: table[c].to_numpy(np.float32) for c in table.columns},
        'weather_presets': {
            'clear': weather_days[(weather_days.precipitation == 0) & (weather_days.snow_depth == 0)].median().to_dict(),
            'rain': weather_days[weather_days.precipitation >= 0.3].median().to_dict(),
            'snow': weather_days[weather_days.snow_depth >= 3].median().to_dict(),
        },
        'train_period': (str(df['pickup_datetime'].min().date()), str(df['pickup_datetime'].max().date())),
    }
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    joblib.dump(bundle, args.out, compress=3)
    print(f'saved {args.out}  ({os.path.getsize(args.out) / 1e6:.1f} MB, {model.tree_count_} trees, '
          f'{time.time() - t0:.0f} s total)')


if __name__ == '__main__':
    main()
