# Geospatial Resource Monitoring Dashboard

### Jok Akech Atem Mabior | Carnegie Mellon University Africa

![Python](https://img.shields.io/badge/Python-3.9%2B-blue?style=flat-square&logo=python)
![Flask](https://img.shields.io/badge/Flask-3.0-black?style=flat-square&logo=flask)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15%2B-336791?style=flat-square&logo=postgresql)
![Leaflet](https://img.shields.io/badge/Leaflet.js-1.9-199900?style=flat-square&logo=leaflet)
![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)

---

## Overview

A real-time geospatial dashboard that monitors resource distribution across **12 operational sites in South Sudan**. Built with a Flask REST API backend, PostgreSQL database, and a Leaflet.js interactive map frontend. Resources tracked include water supply, food stock, medical supplies, fuel, and personnel — with live status indicators, alert management, and a 30-second auto-refresh cycle.

The system simulates live resource fluctuation in a background thread (gradual consumption with occasional replenishment), reflecting realistic field conditions in humanitarian and development operations.

---

## Features

- **Interactive Leaflet map** centred on South Sudan with colour-coded site markers (green / orange / red)
- **Real-time REST API** — all data served as JSON, no page reloads required
- **Live simulation** — background thread updates resource levels every 30 seconds
- **Alert system** — automatic alerts on status degradation; resolve alerts from the UI
- **National summary** — aggregate resource totals and percentage fill across all sites
- **Filter bar** — filter map markers by status (Critical / Warning / Good) or by resource type
- **Site detail panel** — animated resource bars, site metadata, and reading history
- **Pulse animations** — critical sites pulse red, warning sites pulse orange on the map
- **Dark-themed UI** — full dark dashboard with responsive CSS grid layout

---

## Architecture

```
Browser (Leaflet.js + Vanilla JS)
        │  HTTP / REST
        ▼
Flask App (app.py)
        │  SQLAlchemy ORM
        ▼
PostgreSQL Database
        │
        ├── sites       (12 South Sudan locations)
        ├── resources   (time-series readings per site per type)
        └── alerts      (auto-generated on status degradation)
```

---

## Monitored Sites

| # | Site | Region | Population |
|---|------|--------|------------|
| 1 | Juba | Central Equatoria | 525,953 |
| 2 | Malakal | Upper Nile | 160,878 |
| 3 | Wau | Western Bahr el Ghazal | 151,320 |
| 4 | Bentiu | Unity | 50,000 |
| 5 | Bor | Jonglei | 23,000 |
| 6 | Torit | Eastern Equatoria | 20,000 |
| 7 | Yambio | Western Equatoria | 120,000 |
| 8 | Aweil | Northern Bahr el Ghazal | 89,000 |
| 9 | Rumbek | Lakes | 35,000 |
| 10 | Kwajok | Warrap | 30,000 |
| 11 | Nimule | Eastern Equatoria | 25,000 |
| 12 | Renk | Upper Nile | 60,000 |

---

## REST API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/sites` | All sites with latest resource data |
| `GET` | `/api/sites/<id>` | Single site with 20-reading history per resource |
| `GET` | `/api/resources` | Resource readings; filter by `?type=` and `?status=` |
| `POST` | `/api/resources` | Submit a new resource reading |
| `GET` | `/api/alerts` | Active alerts (`?resolved=true` for resolved) |
| `PATCH` | `/api/alerts/<id>/resolve` | Mark an alert as resolved |
| `GET` | `/api/summary` | National totals, status counts, active alert count |

### Example Response — `GET /api/sites`

```json
{
  "count": 12,
  "sites": [
    {
      "id": 1,
      "name": "Juba",
      "lat": 4.8594,
      "lng": 31.5713,
      "region": "Central Equatoria",
      "population": 525953,
      "status": "warning",
      "resources": {
        "water":     { "quantity": 18200, "capacity": 50000, "pct": 36.4, "unit": "liters",  "status": "warning" },
        "food":      { "quantity": 3100,  "capacity": 5000,  "pct": 62.0, "unit": "kg",      "status": "good" },
        "medical":   { "quantity": 95,    "capacity": 1000,  "pct": 9.5,  "unit": "units",   "status": "critical" },
        "fuel":      { "quantity": 6500,  "capacity": 10000, "pct": 65.0, "unit": "liters",  "status": "good" },
        "personnel": { "quantity": 72,    "capacity": 100,   "pct": 72.0, "unit": "people",  "status": "good" }
      },
      "last_updated": "2024-01-15T10:30:00.000000"
    }
  ]
}
```

### Status Thresholds

| Resource | Warning below | Critical below |
|----------|--------------|----------------|
| Water | 40% | 20% |
| Food | 35% | 15% |
| Medical | 30% | 10% |
| Fuel | 25% | 10% |
| Personnel | 50% | 30% |

---

## Setup

### Prerequisites

- Python 3.9+
- PostgreSQL 13+

### 1. Clone the repository

```bash
git clone https://github.com/Jok-Akech/geospatial-resource-monitor.git
cd geospatial-resource-monitor
```

### 2. Create a virtual environment

```bash
python -m venv venv
# Linux/Mac
source venv/bin/activate
# Windows
venv\Scripts\activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure the database

```bash
# Create a PostgreSQL database
psql -U postgres -c "CREATE DATABASE resource_monitor;"

# Copy the example env file and edit it
cp .env.example .env
# Edit DATABASE_URL in .env to match your PostgreSQL credentials
```

### 5. Apply the schema (optional — Flask auto-creates tables)

```bash
psql -U postgres -d resource_monitor -f schema.sql
```

### 6. Run the app

```bash
python app.py
```

Open your browser at: **http://localhost:5000**

The database is seeded automatically on first run. The background simulation thread starts immediately.

---

## Project Structure

```
geospatial-resource-monitor/
├── app.py                  # Flask app, models, API routes, simulation thread
├── schema.sql              # PostgreSQL DDL (tables + indexes)
├── requirements.txt        # Python dependencies
├── .env.example            # Environment variable template
├── .gitignore
├── README.md
├── templates/
│   └── index.html          # Leaflet.js dashboard (Jinja2 template)
└── static/
    ├── css/
    │   └── style.css       # Dashboard styles (dark theme)
    └── js/
        └── map.js          # Leaflet map logic, API calls, auto-refresh
```

---

## Technologies

| Layer | Technology |
|-------|-----------|
| **Backend** | Python 3.9+, Flask 3.0 |
| **Database** | PostgreSQL 15+, SQLAlchemy 2.0 |
| **Frontend** | Vanilla JS (ES2020), Leaflet.js 1.9, Chart.js |
| **Map tiles** | CartoDB Dark Matter (OpenStreetMap data) |
| **API** | RESTful JSON over HTTP |

---

## Contact

**Jok Akech Atem Mabior**
Carnegie Mellon University Africa — Kigali, Rwanda

- GitHub: [@Jok-Akech](https://github.com/Jok-Akech)
- LinkedIn: [linkedin.com/in/jok-mabior-542346206](https://www.linkedin.com/in/jok-mabior-542346206)
- Email: [jmabior@andrew.cmu.edu](mailto:jmabior@andrew.cmu.edu) | [jokakech@gmail.com](mailto:jokakech@gmail.com)

---

*Built with purpose — applying geospatial technology to resource management challenges in South Sudan.*
