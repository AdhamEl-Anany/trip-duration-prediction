# 🚕 Trip Duration Prediction

A regression ML project that estimates how long a trip will take (ETA) using spatial
(pickup / drop-off), temporal (hour, weekday/weekend) and external (traffic, weather) features,
learned from historical trip data where the actual travel time is known.

##  Team & Task Split

| # | Main Task | Models |
|---|-----------|--------|
| 1 | Data Collection & Cleaning | Linear Regression |
| 2 | EDA & Feature Engineering | Polynomial Regression |
| 3 | Preprocessing & Regularization | Ridge + Lasso |
| 4 | Tree-Based Models | Decision Tree + Random Forest + XGBoost |
| 5 | Distance & Kernel Models | KNN + SVR |
| 6 | Ensemble Models & Model Comparison | AdaBoost + Gradient Boosting + LightGBM |
| 7 | Machine Learning + GUI + Real-Time Prediction | CatBoost |

##  Project Structure

```
data/
  raw/                 # original Kaggle files (not committed — too large)
  processed/           # cleaned_taxi.csv (output of 01)
notebooks/
  01_data_cleaning.ipynb             # Person 1
  02_eda_feature_engineering.ipynb   # Person 2
  03_preprocessing.ipynb             # Person 3
  04_linear_regression.ipynb         # Person 1
  05_polynomial_regression.ipynb     # Person 2
  06_ridge_lasso.ipynb               # Person 3
  07_tree_based_models.ipynb         # Person 4
  08_knn_svr.ipynb                   # Person 5
  09_ensemble_models.ipynb           # Person 6
  10_catboost.ipynb                  # Person 7
  11_model_comparison.ipynb          # Person 6
src/
  preprocessing.py                   # Person 3
  feature_engineering.py             # Person 2
  prediction.py                      # Person 7 - real-time prediction
  train_best_model.py                # Person 7 - trains and saves the final model
  export_web.py                      # Person 7 - builds the static website in docs/
models/
  best_pipeline.joblib               # final chosen model (used by the app)
docs/                                # live website (GitHub Pages), built by src/export_web.py
app/
  app.py                             # GUI / real-time prediction (Person 7)
  templates/, static/                # web page (HTML / CSS / JS)
results/
  metrics/                           # one CSV of metrics per model
  figures/                           # saved plots
```

##  Data (Kaggle)

| Source | Link | Join key |
|--------|------|----------|
| Trips (competition) | https://www.kaggle.com/competitions/nyc-taxi-trip-duration | — |
| OSRM road routes | https://www.kaggle.com/datasets/atmarouane/nyc-taxi-trip-noisy | `id` |
| Weather 2016 | https://www.kaggle.com/datasets/mathijs/weather-data-in-new-york-city-2016 | pickup date |

### Cleaned dataset (ready to use)
**https://www.kaggle.com/datasets/adhamalanany/nyc-taxi-trip-duration-cleaned** — `cleaned_taxi.csv` (1,447,244 rows × 42 columns), the output of `01_data_cleaning.ipynb`.

- **On Kaggle:** open your notebook → *Add Input* → search for the dataset above. The notebooks find it automatically under `/kaggle/input`.
- **Locally:** download it and put `cleaned_taxi.csv` in `data/processed/` (it is not committed to Git — 416 MB, over GitHub's 100 MB limit).
- **Preprocessing:** use `split_data()` and `make_preprocessor()` from `src/preprocessing.py` (median imputer + StandardScaler inside the Pipeline, same split for every model).
- **Features:** use the shared feature code so all models are trained on the same inputs:
  ```python
  from src.feature_engineering import add_features, get_feature_columns
  df = add_features(df)
  features = get_feature_columns(df)
  ```
- **Split:** `train_test_split(X, y, test_size=0.2, random_state=42)` on the full data, so every model has the same test set.
- **Target:** `trip_duration_log` (= `log1p(trip_duration)`), so RMSE on this scale = RMSLE. Save metrics to `results/metrics/<model>.csv` with columns `model, RMSLE, R2 (log), MAE (s), RMSE (s)`.

##  Results — all 13 models (same test set: 289,449 trips)

| # | Model | Person | RMSLE ↓ | R² (log) ↑ | MAE (s) ↓ | RMSE (s) ↓ | Best params (GridSearchCV) |
|---|---|---|---|---|---|---|---|
| 1 | CatBoost | 7 | **0.285** | **0.847** | **153.5** | **259.3** | `depth=10, learning_rate=0.2, l2_leaf_reg=5` (1,994 trees, early stopping) |
| 2 | XGBoost | 4 | 0.297 | 0.835 | 161.9 | 271.4 | `max_depth=8, learning_rate=0.1` (200 trees, `tree_method='hist'`) |
| 3 | LightGBM | 6 | 0.301 | 0.830 | 165.7 | 276.9 | `n_estimators=400, num_leaves=31, learning_rate=0.1, max_depth=-1` |
| 4 | Random Forest | 4 | 0.319 | 0.808 | 176.3 | 291.6 | `max_depth=15, max_features=0.5, min_samples_leaf=5` (50 trees, `max_samples=0.2`) |
| 5 | Gradient Boosting | 6 | 0.329 | 0.796 | 185.2 | 307.2 | `n_estimators=200, max_depth=3, learning_rate=0.1, subsample=1.0` |
| 6 | SVR (RBF) | 5 | 0.340 | 0.783 | 186.4 | 306.9 | `C=10, gamma=0.005, epsilon=0.2` (trained on 30k rows) |
| 7 | Decision Tree | 4 | 0.342 | 0.779 | 189.5 | 306.1 | `max_depth=15, min_samples_leaf=10` |
| 8 | Polynomial Regression | 2 | 0.365 | 0.749 | 203.7 | 632.5 | `degree=3, interaction_only=False` (on 8 key features) |
| 9 | Ridge | 3 | 0.366 | 0.748 | 203.1 | 376.2 | `alpha=0.1, degree=3` |
| 10 | KNN | 5 | 0.371 | 0.741 | 204.6 | 330.2 | `n_neighbors=20, weights='distance', p=1` (trained on 100k rows) |
| 11 | Lasso | 3 | 0.373 | 0.738 | 211.7 | 1479.9 | `alpha=0.001, degree=3` (keeps 87 of 215 inputs) |
| 12 | AdaBoost | 6 | 0.406 | 0.690 | 239.3 | 383.2 | `n_estimators=50, learning_rate=0.1, base tree max_depth=3` |
| 13 | Linear Regression | 1 | 0.448 | 0.622 | 273.6 | 459.5 | `fit_intercept=True, positive=False` |
| — | Baseline (mean) | 1 | 0.729 | 0.000 | 442.6 | 679.5 | — |

Full comparison and justification of the best model: `notebooks/11_model_comparison.ipynb` (CatBoost is best on all four metrics).

##  Run the app (GUI + real-time prediction)

**Live website:** https://adhamel-anany.github.io/trip-duration-prediction/ (runs fully in the browser, nothing to install).

To run it locally with the Python server instead:

```bash
pip install -r requirements.txt
python app/app.py          # then open http://127.0.0.1:5000
```

- Pick the pickup and drop-off from the list or click the map (drag the A / B markers to adjust).
- **Leave now** uses the current time and refreshes every minute; **Schedule** predicts any date and time.
- Weather, passengers and vendor can be changed; the estimate updates immediately.
- Shows the trip time, usual range (80% of real test trips), arrival time, road distance, traffic delay, and the same trip at every hour of the day or on every day of the week.
- Three example trips open with one click, and **Copy link to this trip** gives a link that opens the same trip (pickup, drop-off, time and conditions).
- The side panel ranks all 13 models by test RMSLE (read from `results/metrics/all_models_comparison.csv`).
- The road route comes live from the public OSRM server; without internet it is estimated from similar training trips.
- The model is CatBoost, saved in `models/best_pipeline.joblib`. To rebuild it: `python src/train_best_model.py` (needs `data/processed/cleaned_taxi.csv`, about 12 minutes).
- The website in `docs/` is built with `python src/export_web.py`: the CatBoost trees are exported to small binary files and evaluated in JavaScript (`app/static/engine.js`), giving exactly the same predictions as Python.

##  Grading Checklist

- [x] GitHub teamwork — every member commits, uses branches & PRs
- [x] Large, real-world, messy dataset
- [x] Cleaning: missing values, duplicates, outliers, imbalance, encoding, scaling
- [x] Train all studied regression models + justify best model
- [x] GridSearchCV / hyperparameter tuning
- [x] Evaluation metrics: MAE, RMSE, R² (and RMSLE)
- [x] Bonus: newer models (XGBoost, LightGBM, CatBoost)
- [x] Bonus: simple GUI app

##  Git Workflow

1. `git pull origin main`
2. `git checkout -b <your-name>/<task>` (e.g. `ahmed/data-cleaning`)
3. Commit your work, then `git push -u origin <branch>`
4. Open a Pull Request to `main` and ask a teammate to review
5. **Never push directly to `main`.**
