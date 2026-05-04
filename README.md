# ThreatLens — ML-Powered Suspicious Login Detection
### Final Prototype · v5.1

A full-stack security dashboard using a Random Forest classifier to detect and
classify suspicious login activity in real time.

---

## Quick Start

### 1 — Backend
```bash
cd backend
pip3 install -r requirements.txt
python3 app.py
```
Backend runs at → http://localhost:5000

> **scikit-learn version warning?** Run:
> `pip3 install scikit-learn==1.7.2`  OR  `python3 train_model.py` to retrain locally.

### 2 — Frontend (new terminal)
```bash
cd frontend
npm install
npm run dev
```
Frontend runs at → http://localhost:5173

Open **http://localhost:5173** in your browser (not :5000).

---

## Stack
- **Backend:** Python 3.9+, Flask, scikit-learn (Random Forest), pandas, shap, SQLite
- **Frontend:** React 18, Vite, Recharts, Leaflet.js
- **ML Model:** Random Forest, 200 estimators, 11 behavioural features

---

## Features (v5.1)
| Feature | Description |
|---------|-------------|
| 🔴 Live Event Stream | Real-time feed with risk dials, attack badges, expand cards, filter/sort/search, pause/resume |
| 🌍 Leaflet Threat Map | OpenStreetMap with arc lines from server to threat origins, pulsing circles |
| 🧠 Behaviour Baseline | Per-user anomaly profiling — typical vs. current login comparison |
| 🔍 Event Explorer | SIEM-style query engine: `risk>80 AND country=RU AND prediction=BLOCKED` |
| 📊 Interactive Dashboard | Clickable KPI cards drill down into filtered event modals |
| 🤖 ML Predict + SHAP | Manual prediction with SHAP feature contribution bar chart |
| 🔔 Alert Toasts | Real-time BLOCKED event notifications with auto-dismiss |
| 🔁 Full Reset | Resets DB + Live Feed + Event Explorer + Behaviour Baseline simultaneously |

---

## API Endpoints
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/predict` | Score a login event; returns label, risk %, attack type, SHAP explanation |
| GET  | `/api/events`  | Fetch recent events (`?limit=N`, max 500) |
| GET  | `/api/stats`   | Dashboard KPIs, trend data, top threat countries |
| POST | `/api/simulate`| Generate N synthetic events (`{"count": N}`, max 500) |
| POST | `/api/reset`   | Wipe all events and reset DB counter |
| GET  | `/api/health`  | Health check — model info, SHAP status, WAL mode |

---

## Security (Week 9 Hardening)
- Parameterised SQL queries (SQL injection hardened)
- `FLASK_DEBUG` via env var (defaults off)
- Input validation + range clamping on all feature fields
- Custom 400/404/413/500 error handlers (no stack traces exposed)
- `MAX_CONTENT_LENGTH = 1MB`
- `X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection` headers
- SQLite WAL mode enabled

---

## Project Structure
```
suspicious-login-detector/
├── backend/
│   ├── app.py            ← Flask API (all endpoints + ML pipeline)
│   ├── train_model.py    ← Retrain model locally if needed
│   ├── model.pkl         ← Trained Random Forest + scaler + features
│   └── requirements.txt  ← Python dependencies
└── frontend/
    ├── src/
    │   ├── App.jsx       ← Entire React app (single file)
    │   └── main.jsx      ← Entry point
    ├── index.html
    ├── package.json
    └── vite.config.js
```
