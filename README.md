# 🚕 Trip Duration Prediction

A regression ML project that estimates how long a trip will take (ETA) using spatial
(pickup / drop-off), temporal (hour, weekday/weekend) and external (traffic, weather) features,
learned from historical trip data where the actual travel time is known.

## 👥 Team & Task Split

| # | Main Task | Models |
|---|-----------|--------|
| 1 | Data Collection & Cleaning | Linear Regression |
| 2 | EDA & Feature Engineering | Polynomial Regression |
| 3 | Preprocessing & Regularization | Ridge + Lasso |
| 4 | Tree-Based Models | Decision Tree + Random Forest + XGBoost |
| 5 | Distance & Kernel Models | KNN + SVR |
| 6 | Ensemble Models & Model Comparison | AdaBoost + Gradient Boosting + LightGBM |
| 7 | Machine Learning + GUI + Real-Time Prediction | CatBoost |

## 📁 Project Structure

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
  prediction.py                      # Person 7
models/
  best_pipeline.joblib               # final chosen model (used by the app)
app/
  app.py                             # GUI / real-time prediction (Person 7)
results/
  metrics/                           # one CSV of metrics per model
  figures/                           # saved plots
```

## 📊 Data (Kaggle)

| Source | Link | Join key |
|--------|------|----------|
| Trips (competition) | https://www.kaggle.com/competitions/nyc-taxi-trip-duration | — |
| OSRM road routes | https://www.kaggle.com/datasets/atmarouane/nyc-taxi-trip-noisy | `id` |
| Weather 2016 | https://www.kaggle.com/datasets/mathijs/weather-data-in-new-york-city-2016 | pickup date |

Run `01_data_cleaning.ipynb` first — every other notebook reads `data/processed/cleaned_taxi.csv`.

## ✅ Grading Checklist

- [ ] GitHub teamwork — every member commits, uses branches & PRs
- [ ] Large, real-world, messy dataset
- [ ] Cleaning: missing values, duplicates, outliers, imbalance, encoding, scaling
- [ ] Train all studied regression models + justify best model
- [ ] GridSearchCV / hyperparameter tuning
- [ ] Evaluation metrics: MAE, RMSE, R² (and RMSLE)
- [ ] Bonus: newer models (XGBoost, LightGBM, CatBoost)
- [ ] Bonus: simple GUI app

## 🔀 Git Workflow

1. `git pull origin main`
2. `git checkout -b <your-name>/<task>` (e.g. `ahmed/data-cleaning`)
3. Commit your work, then `git push -u origin <branch>`
4. Open a Pull Request to `main` and ask a teammate to review
5. **Never push directly to `main`.**

## ⚙️ Setup

```bash
pip install -r requirements.txt
```
