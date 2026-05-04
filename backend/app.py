"""
ThreatLens — Suspicious Login Detection API
Secure updated version

Changes:
  - Anthropic API key loaded from .env, not from frontend
  - Better /api/chat error handling
  - Health route shows Anthropic config state
  - Keeps prediction, simulation, stats, SHAP, DB logic intact

Run:
  pip install flask requests pandas numpy scikit-learn shap python-dotenv
  python app.py
"""

from flask import Flask, request, jsonify
from dotenv import load_dotenv

try:
    import requests as http_requests
    REQUESTS_OK = True
except ImportError:
    REQUESTS_OK = False

import pickle
import pandas as pd
import sqlite3
import os
from datetime import datetime
import random

load_dotenv()

app = Flask(__name__)

# ─── Config ───────────────────────────────────────────────────────────────────
app.config["DEBUG"] = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
app.config["MAX_CONTENT_LENGTH"] = 1 * 1024 * 1024  # 1 MB

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL   = os.environ.get("GEMINI_MODEL", "gemini-2.0-flash").strip()

# ─── CORS + Security Headers ──────────────────────────────────────────────────
@app.after_request
def add_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET,POST,OPTIONS"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    return response

@app.route("/", defaults={"path": ""}, methods=["OPTIONS"])
@app.route("/<path:path>", methods=["OPTIONS"])
def options(path):
    return jsonify({}), 200

# ─── Error Handlers ───────────────────────────────────────────────────────────
@app.errorhandler(400)
def bad_request(e):
    return jsonify({"error": "Bad request", "message": "Invalid or malformed input"}), 400

@app.errorhandler(404)
def not_found(e):
    return jsonify({"error": "Not found"}), 404

@app.errorhandler(413)
def payload_too_large(e):
    return jsonify({"error": "Payload too large", "message": "Request body must be under 1 MB"}), 413

@app.errorhandler(500)
def internal_error(e):
    return jsonify({"error": "Internal server error"}), 500

# ─── Load Model ───────────────────────────────────────────────────────────────
MODEL = None
SCALER = None
FEATURES = []

def load_model_artifacts():
    global MODEL, SCALER, FEATURES

    model_path = "model.pkl"
    if not os.path.exists(model_path):
        raise FileNotFoundError("model.pkl not found. Place model.pkl in the same folder as app.py")

    with open(model_path, "rb") as f:
        artifacts = pickle.load(f)

    MODEL = artifacts["model"]
    SCALER = artifacts["scaler"]
    FEATURES = artifacts["features"]

load_model_artifacts()

# SHAP explainability
try:
    import shap
    EXPLAINER = shap.TreeExplainer(MODEL)
    SHAP_AVAILABLE = True
    print("SHAP explainer loaded.")
except ImportError:
    EXPLAINER = None
    SHAP_AVAILABLE = False
    print("shap not installed — explanations disabled.")

# ─── Database ─────────────────────────────────────────────────────────────────
DB_PATH = "logins.db"

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn

def init_db():
    conn = get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS login_events (
            id                          INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp                   TEXT,
            username                    TEXT,
            ip_address                  TEXT,
            country                     TEXT,
            device                      TEXT,
            hour_of_day                 INTEGER,
            day_of_week                 INTEGER,
            failed_attempts             INTEGER,
            country_risk                REAL,
            is_new_device               INTEGER,
            is_new_ip                   INTEGER,
            ip_reputation               REAL,
            session_duration_prev       REAL,
            login_frequency_deviation   REAL,
            time_since_last_login_hours REAL,
            vpn_proxy                   INTEGER,
            risk_score                  REAL,
            prediction                  TEXT,
            attack_type                 TEXT
        )
    """)
    conn.commit()
    conn.close()

init_db()

# ─── Constants ────────────────────────────────────────────────────────────────
COUNTRIES = ["US", "UK", "IN", "DE", "FR", "AU", "CA", "JP"]
RISKY_COUNTRIES = ["CN", "RU", "NG", "KP", "IR"]
DEVICES = ["Chrome/Windows", "Safari/Mac", "Firefox/Linux", "Mobile/Android", "Mobile/iOS"]

# ─── Input Validation + Clamping ──────────────────────────────────────────────
def validate_features(raw):
    def clamp(val, lo, hi):
        return max(lo, min(hi, val))

    try:
        return {
            "hour_of_day": clamp(int(float(raw.get("hour_of_day", datetime.now().hour))), 0, 23),
            "day_of_week": clamp(int(float(raw.get("day_of_week", datetime.now().weekday()))), 0, 6),
            "failed_attempts": clamp(int(float(raw.get("failed_attempts", 0))), 0, 99),
            "country_risk": clamp(float(raw.get("country_risk", 1.0)), 0.0, 5.0),
            "is_new_device": clamp(int(float(raw.get("is_new_device", 0))), 0, 1),
            "is_new_ip": clamp(int(float(raw.get("is_new_ip", 0))), 0, 1),
            "ip_reputation": clamp(float(raw.get("ip_reputation", 0.1)), 0.0, 1.0),
            "session_duration_prev": clamp(float(raw.get("session_duration_prev", 600)), 0.0, 86400.0),
            "login_frequency_deviation": clamp(float(raw.get("login_frequency_deviation", 0.5)), 0.0, 50.0),
            "time_since_last_login_hours": clamp(float(raw.get("time_since_last_login_hours", 24)), 0.0, 8760.0),
            "vpn_proxy": clamp(int(float(raw.get("vpn_proxy", 0))), 0, 1),
        }
    except (TypeError, ValueError):
        raise ValueError("All numeric fields must be numbers")

# ─── ML Pipeline ──────────────────────────────────────────────────────────────
def predict_features(features):
    X = pd.DataFrame([features], columns=FEATURES)
    X_scaled = SCALER.transform(X)
    prediction = int(MODEL.predict(X_scaled)[0])
    proba = MODEL.predict_proba(X_scaled)[0]
    risk_score = float(proba[1])
    return prediction, risk_score, proba, X_scaled

def get_shap_explanation(X_scaled):
    if not SHAP_AVAILABLE:
        return []

    try:
        shap_vals = EXPLAINER.shap_values(X_scaled)
        attack_vals = shap_vals[1][0] if isinstance(shap_vals, list) else shap_vals[0]
        total = sum(abs(v) for v in attack_vals) or 1.0
        explanation = [
            {
                "feature": feat,
                "raw_value": float(X_scaled[0][i]),
                "contribution_pct": round(float(attack_vals[i]) / total * 100, 1),
            }
            for i, feat in enumerate(FEATURES)
        ]
        explanation.sort(key=lambda x: abs(x["contribution_pct"]), reverse=True)
        return explanation
    except Exception:
        return []

def classify_attack(features, prediction):
    if prediction == 0:
        return "None"

    fa = features["failed_attempts"]
    freq_dev = features["login_frequency_deviation"]
    vpn = features["vpn_proxy"]
    new_dev = features["is_new_device"]
    time_gap = features["time_since_last_login_hours"]
    ip_rep = features["ip_reputation"]

    scores = {
        "Brute Force": fa * 2.5,
        "Credential Stuffing": freq_dev * 1.5 + vpn * 4 + ip_rep * 2,
        "Account Takeover": new_dev * 5 + min(time_gap, 500) / 80,
        "Anomalous Login": features["country_risk"] * 1.2 + (1 - ip_rep) * 2,
    }
    return max(scores, key=scores.get)

def risk_label(score):
    if score < 0.3:
        return "SAFE"
    if score < 0.6:
        return "SUSPICIOUS"
    return "BLOCKED"

# ─── DB Insert Helper ─────────────────────────────────────────────────────────
_INSERT = """
    INSERT INTO login_events (
        timestamp, username, ip_address, country, device,
        hour_of_day, day_of_week, failed_attempts, country_risk,
        is_new_device, is_new_ip, ip_reputation, session_duration_prev,
        login_frequency_deviation, time_since_last_login_hours, vpn_proxy,
        risk_score, prediction, attack_type
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
"""

def insert_event(conn, username, ip_address, country, device, features, risk_score, label, attack):
    conn.execute(_INSERT, (
        datetime.utcnow().isoformat(),
        str(username)[:128],
        str(ip_address)[:45],
        str(country)[:64],
        str(device)[:128],
        features["hour_of_day"],
        features["day_of_week"],
        features["failed_attempts"],
        features["country_risk"],
        features["is_new_device"],
        features["is_new_ip"],
        features["ip_reputation"],
        features["session_duration_prev"],
        features["login_frequency_deviation"],
        features["time_since_last_login_hours"],
        features["vpn_proxy"],
        round(risk_score, 4),
        label,
        attack,
    ))

# ─── Routes ───────────────────────────────────────────────────────────────────
@app.route("/api/predict", methods=["POST"])
def predict():
    data = request.get_json(silent=True)
    if data is None:
        return jsonify({"error": "Invalid JSON body"}), 400

    try:
        features = validate_features(data)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    prediction, risk_score, proba, X_scaled = predict_features(features)
    label = risk_label(risk_score)
    attack = classify_attack(features, prediction)
    explain = get_shap_explanation(X_scaled)

    conn = get_db()
    insert_event(
        conn,
        data.get("username", "unknown"),
        data.get("ip_address", "0.0.0.0"),
        data.get("country", "Unknown"),
        data.get("device", "Unknown"),
        features,
        risk_score,
        label,
        attack
    )
    conn.commit()
    conn.close()

    return jsonify({
        "prediction": label,
        "risk_score": round(risk_score, 4),
        "attack_type": attack,
        "features_used": features,
        "model_confidence": round(float(max(proba)), 4),
        "explanation": explain,
    })

@app.route("/api/events", methods=["GET"])
def get_events():
    try:
        limit = min(int(request.args.get("limit", 60)), 500)
    except ValueError:
        limit = 60

    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM login_events ORDER BY id DESC LIMIT ?",
        (limit,)
    ).fetchall()
    conn.close()

    return jsonify([dict(r) for r in rows])

@app.route("/api/stats", methods=["GET"])
def get_stats():
    conn = get_db()

    total = conn.execute("SELECT COUNT(*) FROM login_events").fetchone()[0]
    suspicious = conn.execute("SELECT COUNT(*) FROM login_events WHERE prediction != 'SAFE'").fetchone()[0]
    blocked = conn.execute("SELECT COUNT(*) FROM login_events WHERE prediction = 'BLOCKED'").fetchone()[0]
    safe = conn.execute("SELECT COUNT(*) FROM login_events WHERE prediction = 'SAFE'").fetchone()[0]

    attack_rows = conn.execute(
        "SELECT attack_type, COUNT(*) as count FROM login_events WHERE attack_type != 'None' GROUP BY attack_type"
    ).fetchall()
    attack_dist = [{"type": r["attack_type"], "count": r["count"]} for r in attack_rows]

    hourly = conn.execute(
        "SELECT hour_of_day, COUNT(*) as count FROM login_events GROUP BY hour_of_day ORDER BY hour_of_day"
    ).fetchall()
    hourly_data = [{"hour": r["hour_of_day"], "count": r["count"]} for r in hourly]

    countries = conn.execute(
        "SELECT country, COUNT(*) as count FROM login_events WHERE prediction != 'SAFE' GROUP BY country ORDER BY count DESC LIMIT 10"
    ).fetchall()
    country_data = [{"country": r["country"], "count": r["count"]} for r in countries]

    trend = conn.execute(
        "SELECT timestamp, risk_score, prediction FROM login_events ORDER BY id DESC LIMIT 20"
    ).fetchall()
    trend_data = [
        {"time": r["timestamp"][:16], "score": r["risk_score"], "label": r["prediction"]}
        for r in reversed(list(trend))
    ]

    conn.close()

    return jsonify({
        "total": total,
        "suspicious": suspicious,
        "blocked": blocked,
        "safe": safe,
        "detection_rate": round(suspicious / total * 100, 1) if total > 0 else 0,
        "attack_distribution": attack_dist,
        "hourly_activity": hourly_data,
        "top_flagged_countries": country_data,
        "risk_trend": trend_data,
    })

@app.route("/api/reset", methods=["POST", "OPTIONS"])
def reset():
    if request.method == "OPTIONS":
        return jsonify({}), 200

    try:
        conn = get_db()
        conn.execute("DELETE FROM login_events")
        try:
            conn.execute('DELETE FROM sqlite_sequence WHERE name="login_events"')
        except Exception:
            pass
        conn.commit()
        conn.close()
        return jsonify({"status": "ok", "message": "All logs cleared"})
    except Exception:
        return jsonify({"status": "error", "message": "Reset failed"}), 500

@app.route("/api/simulate", methods=["POST"])
def simulate():
    data = request.get_json(silent=True) or {}
    try:
        count = min(max(int(data.get("count", 20)), 1), 500)
    except (ValueError, TypeError):
        count = 20

    ATTACK_PROFILES = {
        "Brute Force": lambda: {
            "hour_of_day": random.randint(0, 4), "day_of_week": random.randint(0, 6),
            "failed_attempts": random.randint(8, 20), "country_risk": random.uniform(3, 5),
            "is_new_device": random.choice([0, 1]), "is_new_ip": 1,
            "ip_reputation": random.uniform(0.6, 1.0), "session_duration_prev": random.uniform(0, 60),
            "login_frequency_deviation": random.uniform(1, 3), "time_since_last_login_hours": random.uniform(0.01, 1),
            "vpn_proxy": random.choice([0, 1]),
        },
        "Credential Stuffing": lambda: {
            "hour_of_day": random.randint(1, 6), "day_of_week": random.randint(0, 6),
            "failed_attempts": random.randint(0, 2), "country_risk": random.uniform(2, 4),
            "is_new_device": 1, "is_new_ip": 1,
            "ip_reputation": random.uniform(0.55, 0.85), "session_duration_prev": random.uniform(5, 80),
            "login_frequency_deviation": random.uniform(6, 14), "time_since_last_login_hours": random.uniform(0.05, 2),
            "vpn_proxy": 1,
        },
        "Account Takeover": lambda: {
            "hour_of_day": random.randint(0, 5), "day_of_week": random.randint(0, 6),
            "failed_attempts": random.randint(0, 3), "country_risk": random.uniform(2, 4.5),
            "is_new_device": 1, "is_new_ip": 1,
            "ip_reputation": random.uniform(0.3, 0.65), "session_duration_prev": random.uniform(10, 120),
            "login_frequency_deviation": random.uniform(2, 6), "time_since_last_login_hours": random.uniform(250, 700),
            "vpn_proxy": random.choice([0, 1]),
        },
        "Anomalous Login": lambda: {
            "hour_of_day": random.randint(0, 6), "day_of_week": random.randint(0, 6),
            "failed_attempts": random.randint(0, 2), "country_risk": random.uniform(4, 5),
            "is_new_device": random.choice([0, 1]), "is_new_ip": random.choice([0, 1]),
            "ip_reputation": random.uniform(0.1, 0.4), "session_duration_prev": random.uniform(50, 300),
            "login_frequency_deviation": random.uniform(1, 4), "time_since_last_login_hours": random.uniform(1, 48),
            "vpn_proxy": random.choice([0, 1]),
        },
    }

    ATTACK_TYPES = list(ATTACK_PROFILES.keys())
    generated = []
    conn = get_db()

    for _ in range(count):
        is_attack = random.random() < 0.35
        country = random.choice(RISKY_COUNTRIES if is_attack else COUNTRIES)

        if is_attack:
            attack_type = random.choice(ATTACK_TYPES)
            features = ATTACK_PROFILES[attack_type]()
            features["day_of_week"] = random.randint(0, 6)
        else:
            features = {
                "hour_of_day": random.randint(8, 21), "day_of_week": random.randint(0, 6),
                "failed_attempts": random.randint(0, 1), "country_risk": random.uniform(1, 2),
                "is_new_device": random.choice([0, 0, 0, 1]), "is_new_ip": random.choice([0, 0, 1]),
                "ip_reputation": random.uniform(0, 0.25), "session_duration_prev": random.uniform(300, 3600),
                "login_frequency_deviation": random.uniform(0, 1.2), "time_since_last_login_hours": random.uniform(2, 72),
                "vpn_proxy": random.choice([0, 0, 0, 1]),
            }

        features["country_risk"] = (
            random.uniform(3, 5) if country in RISKY_COUNTRIES
            else features.get("country_risk", random.uniform(1, 2))
        )

        prediction, risk_score, _, _ = predict_features(features)
        label = risk_label(risk_score)
        attack = classify_attack(features, prediction)

        username = f"user_{random.randint(1000, 9999)}"
        ip_address = (
            f"{random.randint(1,255)}.{random.randint(0,255)}."
            f"{random.randint(0,255)}.{random.randint(0,255)}"
        )
        device = random.choice(DEVICES)

        insert_event(conn, username, ip_address, country, device, features, risk_score, label, attack)
        conn.commit()
        generated.append({"username": username, "prediction": label, "attack": attack})

    conn.close()
    return jsonify({"generated": count, "results": generated})

@app.route("/api/debug", methods=["GET"])
def debug_config():
    """Safe config check — shows what is/isn't configured without exposing key values."""
    key = GEMINI_API_KEY
    return jsonify({
        "gemini_api_key_set":   bool(key),
        "gemini_api_key_len":   len(key) if key else 0,
        "gemini_api_key_prefix": key[:8]+"..." if len(key) > 8 else "(empty)",
        "gemini_model":          GEMINI_MODEL,
        "requests_available":    REQUESTS_OK,
        "flask_debug":           app.config["DEBUG"],
        "shap_enabled":          SHAP_AVAILABLE,
        "model_loaded":          MODEL is not None,
    })
    return jsonify({
        "status": "ok",
        "model": "RandomForest",
        "features": len(FEATURES),
        "shap_enabled": SHAP_AVAILABLE,
        "wal_mode": True,
        "gemini_configured": bool(GEMINI_API_KEY),
        "gemini_model": GEMINI_MODEL,
    })

@app.route("/api/chat", methods=["POST"])
def chat():
    if not REQUESTS_OK:
        print("[chat] ERROR: requests library not installed")
        return jsonify({"error": "requests library not installed. Run: pip install requests"}), 500

    if not GEMINI_API_KEY or GEMINI_API_KEY == "PASTE_YOUR_GEMINI_KEY_HERE":
        print("[chat] ERROR: GEMINI_API_KEY not set in .env")
        return jsonify({
            "error": "Gemini API key not configured",
            "message": "Open backend/.env and set GEMINI_API_KEY to your key from https://aistudio.google.com/app/apikey"
        }), 500

    data = request.get_json(silent=True) or {}
    messages = data.get("messages", [])
    system   = data.get(
        "system",
        "You are the ThreatLens AI Assistant, a cybersecurity analyst that explains suspicious login detections clearly."
    )

    if not isinstance(messages, list) or not messages:
        return jsonify({"error": "No messages provided"}), 400

    # Convert Anthropic-style messages → Gemini format
    # Gemini uses role "user" / "model" (not "assistant")
    gemini_contents = []
    for m in messages:
        role = "model" if m.get("role") == "assistant" else "user"
        gemini_contents.append({
            "role": role,
            "parts": [{"text": str(m.get("content", ""))}]
        })

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}"
    )

    payload = {
        "contents": gemini_contents,
        "system_instruction": {
            "parts": [{"text": system}]
        },
        "generationConfig": {
            "maxOutputTokens": 1024,
        },
    }

    # ── Retry with exponential backoff for 429 rate-limit responses ──────────
    MAX_RETRIES  = 3
    RETRY_DELAYS = [15, 30, 60]   # Gemini free tier resets per minute — need longer waits

    import time

    for attempt in range(MAX_RETRIES + 1):
        try:
            print(f"[chat] Attempt {attempt + 1}/{MAX_RETRIES + 1} — model={GEMINI_MODEL} messages={len(gemini_contents)}")
            resp = http_requests.post(url, json=payload, timeout=30)

            try:
                response_json = resp.json()
            except ValueError:
                print(f"[chat] Gemini returned non-JSON, status={resp.status_code}")
                return jsonify({"error": f"Gemini returned non-JSON response (status {resp.status_code})"}), 500

            print(f"[chat] Gemini response status={resp.status_code}")

            if resp.status_code == 200:
                try:
                    text = (
                        response_json
                        .get("candidates", [{}])[0]
                        .get("content", {})
                        .get("parts", [{}])[0]
                        .get("text", "")
                    )
                except (IndexError, AttributeError):
                    text = "Sorry, I couldn't parse Gemini's response."
                return jsonify({"content": [{"type": "text", "text": text}]}), 200

            elif resp.status_code == 429:
                if attempt < MAX_RETRIES:
                    wait = RETRY_DELAYS[attempt]
                    print(f"[chat] Rate limited (429) — waiting {wait}s before retry {attempt + 2}")
                    time.sleep(wait)
                    continue   # retry the loop
                else:
                    print("[chat] All retries exhausted after 429")
                    return jsonify({
                        "error": "Gemini is busy right now",
                        "message": "The free Gemini tier allows 15 requests/minute. Please wait a few seconds and try again.",
                    }), 429

            elif resp.status_code == 400:
                print(f"[chat] Gemini 400: {response_json}")
                return jsonify({"error": "Bad request to Gemini API", "details": response_json}), 400
            elif resp.status_code == 403:
                print("[chat] Gemini 403 — invalid API key")
                return jsonify({"error": "Invalid Gemini API key — check GEMINI_API_KEY in .env", "details": response_json}), 403
            else:
                print(f"[chat] Gemini unexpected status={resp.status_code}: {response_json}")
                return jsonify({"error": f"Gemini API error: {resp.status_code}", "details": response_json}), resp.status_code

        except http_requests.exceptions.Timeout:
            print("[chat] Gemini request timed out")
            return jsonify({"error": "Request to Gemini timed out. Try again."}), 504
        except http_requests.exceptions.ConnectionError:
            print("[chat] Cannot connect to Gemini API")
            return jsonify({"error": "Could not connect to Gemini API. Check internet connection."}), 502
        except Exception as e:
            print(f"[chat] Unexpected error: {e}")
            return jsonify({"error": f"Unexpected server error: {str(e)}"}), 500

    return jsonify({"error": "Failed after all retry attempts"}), 500

if __name__ == "__main__":
    debug_mode = app.config["DEBUG"]
    print(f"ThreatLens API → http://localhost:5000 (debug={debug_mode})")
    print(f"Gemini configured: {bool(GEMINI_API_KEY)}")
    print(f"Gemini model: {GEMINI_MODEL}")
    app.run(debug=debug_mode, port=5000)