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
  raw/          # original dataset (not committed if large)
  processed/    # cleaned data
notebooks/      # EDA & experiments (one per member/task)
src/            # reusable code (cleaning, features, training, evaluation)
models/         # saved trained models
app/            # GUI / real-time prediction app
reports/        # figures, metrics, final report
```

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
