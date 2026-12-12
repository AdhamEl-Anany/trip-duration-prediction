# Person 6 — Ensemble Models & Model Comparison

## Scope
This contribution covers **Person 6 only**:
- AdaBoost Regressor
- Gradient Boosting Regressor
- LightGBM Regressor
- GridSearchCV hyperparameter tuning for the three models
- Evaluation on the team's shared test set
- Comparison of the available regression models
- Saving metrics, plots, and fitted pipelines

It does **not** implement Person 7 tasks (CatBoost, GUI, real-time prediction, or deployment).

## Files to add to the team repository
- `notebooks/09_ensemble_models.ipynb`
- `notebooks/11_model_comparison.ipynb`

Place these in the existing `notebooks/` folder. Keep the team's existing source files and other notebooks unchanged. Put this README at the repository root only if the team wants a separate Person 6 handoff note; do not replace the main `README.md`.

## Required project files and data
The notebooks expect the team's existing:
- `src/feature_engineering.py`
- `src/preprocessing.py`
- `cleaned_taxi.csv` in `data/processed/`, or attached as a Kaggle input

The notebooks call the shared `add_features`, `get_feature_columns`, and `split_data` functions. The target is `trip_duration_log`, and the split uses the project's `SEED=42` and 80/20 test split.

The dataset is intentionally not included in this handoff ZIP because the project's cleaned CSV is large and should not be committed to GitHub. Use the exact cleaned dataset used by the team.

## Run order
1. Run the team's data preparation notebooks / ensure `cleaned_taxi.csv` exists.
2. Run `09_ensemble_models.ipynb` from the project root (or in Kaggle with the project source available).
3. Confirm it creates:
   - `results/metrics/ensemble_models.csv`
   - `results/figures/09_ensemble_comparison.png`
   - `results/figures/09_ensemble_metrics.png`
   - `models/adaboost_pipeline.joblib`
   - `models/gradient_boosting_pipeline.joblib`
   - `models/lightgbm_pipeline.joblib`
4. Run the other model notebooks so their metric CSV files exist.
5. Run `11_model_comparison.ipynb`. It creates:
   - `results/metrics/all_models_comparison.csv`
   - `results/figures/11_all_models_rmsle_comparison.png`
   - `results/figures/11_all_models_metrics_comparison.png`

## Metrics and fair comparison
- `RMSLE`: primary ranking metric; lower is better. The target is `log1p(trip_duration)`, so RMSE on the log target equals RMSLE.
- `R2 (log)`: higher is better.
- `MAE (s)` and `RMSE (s)`: errors in seconds; lower is better.

The comparison notebook reads actual metric CSV files and reports missing files. It does not invent results or force a predetermined model order. The rankings shared informally in team messages are useful context, but the generated metric files from the same test split are the evidence used for the final ranking. If results differ, verify that all notebooks used the same cleaned dataset, features, target, and split.

## GitHub workflow
Create a personal branch, add only the two notebooks under `notebooks/`, commit, push, and open a Pull Request to `main`. Do not overwrite teammates' files or push directly to `main`.
