"""
Shared preprocessing for the NYC Taxi Trip Duration project (Person 3).

Every model notebook uses the same split and the same preprocessing steps:

    from src.preprocessing import split_data, make_preprocessor
    X_train, X_test, y_train, y_test = split_data(df, features)
    pipe = Pipeline([('prep', make_preprocessor(features)), ('model', Ridge())])

The preprocessor is always placed INSIDE a Pipeline, so the imputer medians and the
scaler mean/std are learned from the training data only (also inside each CV fold)
-> no data leakage.
"""
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler

SEED = 42
TEST_SIZE = 0.2
TARGET = 'trip_duration_log'          # log1p(trip_duration) -> RMSE on this scale = RMSLE

# 8 key continuous features that may get polynomial terms (same as 05_polynomial_regression)
POLY_FEATURES = ['distance', 'duration', 'haversine_km', 'manhattan_km',
                 'osrm_speed_kmh', 'hour_sin', 'hour_cos', 'is_rush_hour']


def split_data(df, features, target=TARGET):
    """The team's single train/test split: 80/20 on the full data, random_state=42."""
    return train_test_split(df[features], df[target], test_size=TEST_SIZE, random_state=SEED)


def make_preprocessor(features, poly_features=None, degree=1):
    """
    Missing values -> median (robust to the skewed columns),
    scaling        -> StandardScaler (needed by Ridge / Lasso / KNN / SVR),
    optional       -> polynomial terms on `poly_features` only.
    Encoding is already done in 01 (0/1 + one-hot) and 02 (cyclical sin/cos).
    """
    if not poly_features:
        return Pipeline([('imputer', SimpleImputer(strategy='median')),
                         ('scaler',  StandardScaler())])
    other = [c for c in features if c not in poly_features]
    return ColumnTransformer([
        ('poly', Pipeline([('imputer', SimpleImputer(strategy='median')),
                           ('scaler',  StandardScaler()),
                           ('poly',    PolynomialFeatures(degree=degree, include_bias=False)),
                           ('rescale', StandardScaler())]), poly_features),   # x^2, x^3 get the same scale -> fair penalty
        ('linear', Pipeline([('imputer', SimpleImputer(strategy='median')),
                             ('scaler',  StandardScaler())]), other)])
