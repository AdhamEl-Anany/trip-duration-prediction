"""
Trip Duration Prediction - web app (Person 7).

    pip install -r requirements.txt
    python src/train_best_model.py     # only if models/best_pipeline.joblib is missing
    python app/app.py                  # then open http://127.0.0.1:5000
"""
import os
import sys

from flask import Flask, jsonify, render_template, request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from src.prediction import TripPredictor, in_service_area  # noqa: E402

app = Flask(__name__)
predictor = TripPredictor()


@app.get('/')
def index():
    return render_template('index.html')


@app.get('/api/info')
def info():
    return jsonify(predictor.info())


@app.post('/api/predict')
def predict():
    body = request.get_json(force=True) or {}
    try:
        pickup = tuple(float(v) for v in body['pickup'])
        dropoff = tuple(float(v) for v in body['dropoff'])
        passengers = int(body.get('passengers', 1))
        vendor = int(body.get('vendor', 1))
        weather = str(body.get('weather', 'clear'))
        when = body.get('when') or None
    except (KeyError, TypeError, ValueError):
        return jsonify(error='Pickup and drop-off are required.'), 400

    for name, p in (('Pickup', pickup), ('Drop-off', dropoff)):
        if not in_service_area(*p):
            return jsonify(error=f'{name} is outside New York City. The model only knows NYC trips.'), 400
    if pickup == dropoff:
        return jsonify(error='Pickup and drop-off are the same point.'), 400
    if not 1 <= passengers <= 6 or vendor not in (0, 1) or weather not in ('clear', 'rain', 'snow'):
        return jsonify(error='Invalid trip options.'), 400

    result = predictor.predict(pickup, dropoff, when=when, passengers=passengers, vendor_id=vendor,
                               weather=weather, live_route=bool(body.get('live_route', True)))
    return jsonify(result)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='127.0.0.1', port=port, debug=False)
