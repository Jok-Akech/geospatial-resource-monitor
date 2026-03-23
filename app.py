import os
import random
import threading
import time
from datetime import datetime, timezone

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request
from flask_cors import CORS
from flask_sqlalchemy import SQLAlchemy

load_dotenv()

app = Flask(__name__)
CORS(app)

app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv(
    "DATABASE_URL",
    "postgresql://postgres:password@localhost:5432/resource_monitor",
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db = SQLAlchemy(app)


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------

class Site(db.Model):
    __tablename__ = "sites"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), unique=True, nullable=False)
    lat = db.Column(db.Float, nullable=False)
    lng = db.Column(db.Float, nullable=False)
    region = db.Column(db.String(100))
    population = db.Column(db.Integer)
    created_at = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    resources = db.relationship("Resource", backref="site", lazy=True, cascade="all, delete-orphan")
    alerts = db.relationship("Alert", backref="site", lazy=True, cascade="all, delete-orphan")

    def to_dict(self):
        # Gather latest reading per resource type
        latest_resources = {}
        for res in (
            Resource.query
            .filter_by(site_id=self.id)
            .order_by(Resource.timestamp.desc())
            .all()
        ):
            if res.resource_type not in latest_resources:
                latest_resources[res.resource_type] = res.to_dict()

        # Overall site status: worst of all resource statuses
        status_priority = {"critical": 3, "warning": 2, "good": 1}
        overall_status = "good"
        last_updated = None
        for r in latest_resources.values():
            if status_priority.get(r["status"], 0) > status_priority.get(overall_status, 0):
                overall_status = r["status"]
            if last_updated is None or r["timestamp"] > last_updated:
                last_updated = r["timestamp"]

        return {
            "id": self.id,
            "name": self.name,
            "lat": self.lat,
            "lng": self.lng,
            "region": self.region,
            "population": self.population,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "latest_resources": latest_resources,
            "status": overall_status,
            "last_updated": last_updated,
        }


class Resource(db.Model):
    __tablename__ = "resources"

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey("sites.id", ondelete="CASCADE"), nullable=False)
    resource_type = db.Column(db.String(50), nullable=False)
    quantity = db.Column(db.Float, nullable=False)
    capacity = db.Column(db.Float, nullable=False)
    unit = db.Column(db.String(30))
    status = db.Column(db.String(20))
    timestamp = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    def to_dict(self):
        return {
            "id": self.id,
            "site_id": self.site_id,
            "resource_type": self.resource_type,
            "quantity": self.quantity,
            "capacity": self.capacity,
            "unit": self.unit,
            "status": self.status,
            "pct": round(self.quantity / self.capacity * 100, 1) if self.capacity else 0,
            "timestamp": self.timestamp.isoformat() if self.timestamp else None,
        }


class Alert(db.Model):
    __tablename__ = "alerts"

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey("sites.id", ondelete="CASCADE"), nullable=False)
    resource_type = db.Column(db.String(50))
    level = db.Column(db.String(20))
    message = db.Column(db.Text)
    resolved = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    resolved_at = db.Column(db.DateTime(timezone=True), nullable=True)

    def to_dict(self):
        return {
            "id": self.id,
            "site_id": self.site_id,
            "site_name": self.site.name if self.site else None,
            "resource_type": self.resource_type,
            "level": self.level,
            "message": self.message,
            "resolved": self.resolved,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "resolved_at": self.resolved_at.isoformat() if self.resolved_at else None,
        }


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def compute_status(pct, warn_pct, crit_pct):
    """Return 'critical', 'warning', or 'good' based on percentage thresholds."""
    if pct <= crit_pct:
        return "critical"
    if pct <= warn_pct:
        return "warning"
    return "good"


# ---------------------------------------------------------------------------
# Seed data
# ---------------------------------------------------------------------------

SITES_SEED = [
    {"name": "Juba",    "lat": 4.8594,  "lng": 31.5713, "region": "Central Equatoria",        "population": 525953},
    {"name": "Malakal", "lat": 9.5334,  "lng": 31.6605, "region": "Upper Nile",               "population": 160878},
    {"name": "Wau",     "lat": 7.7009,  "lng": 28.0000, "region": "Western Bahr el Ghazal",   "population": 151320},
    {"name": "Bentiu",  "lat": 9.2333,  "lng": 29.8167, "region": "Unity",                    "population": 50000},
    {"name": "Bor",     "lat": 6.2112,  "lng": 31.5583, "region": "Jonglei",                  "population": 23000},
    {"name": "Torit",   "lat": 4.4119,  "lng": 32.5717, "region": "Eastern Equatoria",        "population": 20000},
    {"name": "Yambio",  "lat": 4.5697,  "lng": 28.3983, "region": "Western Equatoria",        "population": 120000},
    {"name": "Aweil",   "lat": 8.7670,  "lng": 27.3997, "region": "Northern Bahr el Ghazal",  "population": 89000},
    {"name": "Rumbek",  "lat": 6.8000,  "lng": 29.6833, "region": "Lakes",                    "population": 35000},
    {"name": "Kwajok",  "lat": 8.2833,  "lng": 28.7000, "region": "Warrap",                   "population": 30000},
    {"name": "Nimule",  "lat": 3.5983,  "lng": 32.0586, "region": "Eastern Equatoria",        "population": 25000},
    {"name": "Renk",    "lat": 11.8469, "lng": 32.7886, "region": "Upper Nile",               "population": 60000},
]

RESOURCE_CONFIG = {
    "water":     {"unit": "liters", "capacity": 50000, "warn_pct": 40, "crit_pct": 20},
    "food":      {"unit": "kg",     "capacity": 5000,  "warn_pct": 35, "crit_pct": 15},
    "medical":   {"unit": "units",  "capacity": 1000,  "warn_pct": 30, "crit_pct": 10},
    "fuel":      {"unit": "liters", "capacity": 10000, "warn_pct": 25, "crit_pct": 10},
    "personnel": {"unit": "people", "capacity": 100,   "warn_pct": 50, "crit_pct": 30},
}


def seed_database():
    """Seed the database with sites and initial resource readings if empty."""
    if Site.query.count() > 0:
        return

    print("Seeding database...")
    random.seed(42)

    for site_data in SITES_SEED:
        site = Site(**site_data)
        db.session.add(site)
    db.session.flush()  # assign IDs

    for site_data in SITES_SEED:
        site = Site.query.filter_by(name=site_data["name"]).first()

        for rtype, cfg in RESOURCE_CONFIG.items():
            # Start between 20% and 95% capacity
            pct = random.uniform(20, 95)
            quantity = cfg["capacity"] * pct / 100
            status = compute_status(pct, cfg["warn_pct"], cfg["crit_pct"])

            resource = Resource(
                site_id=site.id,
                resource_type=rtype,
                quantity=round(quantity, 2),
                capacity=cfg["capacity"],
                unit=cfg["unit"],
                status=status,
            )
            db.session.add(resource)

            # Create an initial alert if status is warning or critical
            if status in ("warning", "critical"):
                alert = Alert(
                    site_id=site.id,
                    resource_type=rtype,
                    level=status,
                    message=(
                        f"{site_data['name']}: {rtype} at {round(pct, 1)}% capacity "
                        f"({round(quantity, 1)} {cfg['unit']})"
                    ),
                    resolved=False,
                )
                db.session.add(alert)

    db.session.commit()
    print("Database seeded successfully.")


# ---------------------------------------------------------------------------
# Background simulation
# ---------------------------------------------------------------------------

def simulate_updates():
    """
    Daemon thread: every 30 seconds drift resource quantities slightly,
    create new Resource rows, and raise Alerts when status worsens.
    """
    while True:
        time.sleep(30)
        with app.app_context():
            try:
                sites = Site.query.all()
                for site in sites:
                    for rtype, cfg in RESOURCE_CONFIG.items():
                        latest = (
                            Resource.query
                            .filter_by(site_id=site.id, resource_type=rtype)
                            .order_by(Resource.timestamp.desc())
                            .first()
                        )
                        if latest is None:
                            continue

                        prev_status = latest.status
                        quantity = latest.quantity

                        # Usually decrease; occasionally replenish
                        if random.random() < 0.15:
                            # Replenish: add up to 3% of capacity
                            delta = cfg["capacity"] * random.uniform(0, 0.03)
                            quantity = min(cfg["capacity"], quantity + delta)
                        else:
                            # Consume: remove up to 8% of capacity
                            delta = cfg["capacity"] * random.uniform(0, 0.08)
                            quantity = max(0, quantity - delta)

                        pct = quantity / cfg["capacity"] * 100
                        new_status = compute_status(pct, cfg["warn_pct"], cfg["crit_pct"])

                        new_resource = Resource(
                            site_id=site.id,
                            resource_type=rtype,
                            quantity=round(quantity, 2),
                            capacity=cfg["capacity"],
                            unit=cfg["unit"],
                            status=new_status,
                        )
                        db.session.add(new_resource)

                        # Raise alert if status worsened
                        status_priority = {"good": 1, "warning": 2, "critical": 3}
                        if status_priority.get(new_status, 0) > status_priority.get(prev_status, 0):
                            alert = Alert(
                                site_id=site.id,
                                resource_type=rtype,
                                level=new_status,
                                message=(
                                    f"{site.name}: {rtype} dropped to {round(pct, 1)}% capacity "
                                    f"({round(quantity, 1)} {cfg['unit']})"
                                ),
                                resolved=False,
                            )
                            db.session.add(alert)

                db.session.commit()
            except Exception as exc:
                db.session.rollback()
                print(f"simulate_updates error: {exc}")


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/sites", methods=["GET"])
def get_sites():
    sites = Site.query.order_by(Site.name).all()
    return jsonify({"sites": [s.to_dict() for s in sites], "count": len(sites)})


@app.route("/api/sites/<int:site_id>", methods=["GET"])
def get_site(site_id):
    site = Site.query.get_or_404(site_id)
    data = site.to_dict()

    # History: last 20 readings per resource type
    history = {}
    for rtype in RESOURCE_CONFIG:
        readings = (
            Resource.query
            .filter_by(site_id=site_id, resource_type=rtype)
            .order_by(Resource.timestamp.desc())
            .limit(20)
            .all()
        )
        history[rtype] = [r.to_dict() for r in reversed(readings)]

    data["history"] = history
    return jsonify(data)


@app.route("/api/resources", methods=["GET"])
def get_resources():
    query = Resource.query

    rtype = request.args.get("type")
    if rtype:
        query = query.filter_by(resource_type=rtype)

    status = request.args.get("status")
    if status:
        query = query.filter_by(status=status)

    resources = query.order_by(Resource.timestamp.desc()).limit(200).all()
    return jsonify({"resources": [r.to_dict() for r in resources], "count": len(resources)})


@app.route("/api/resources", methods=["POST"])
def create_resource():
    data = request.get_json()
    if not data:
        return jsonify({"error": "No JSON body provided"}), 400

    required = ["site_id", "resource_type", "quantity", "capacity"]
    missing = [f for f in required if f not in data]
    if missing:
        return jsonify({"error": f"Missing fields: {', '.join(missing)}"}), 400

    rtype = data["resource_type"]
    cfg = RESOURCE_CONFIG.get(rtype, {})
    pct = data["quantity"] / data["capacity"] * 100 if data["capacity"] else 0
    status = compute_status(pct, cfg.get("warn_pct", 40), cfg.get("crit_pct", 20))

    resource = Resource(
        site_id=data["site_id"],
        resource_type=rtype,
        quantity=data["quantity"],
        capacity=data["capacity"],
        unit=data.get("unit", cfg.get("unit", "")),
        status=status,
    )
    db.session.add(resource)
    db.session.commit()
    return jsonify(resource.to_dict()), 201


@app.route("/api/alerts", methods=["GET"])
def get_alerts():
    resolved_param = request.args.get("resolved", "false").lower()
    query = Alert.query

    if resolved_param == "false":
        query = query.filter_by(resolved=False)
    elif resolved_param == "true":
        query = query.filter_by(resolved=True)
    # "all" → no filter

    alerts = query.order_by(Alert.created_at.desc()).limit(50).all()
    return jsonify({"alerts": [a.to_dict() for a in alerts], "count": len(alerts)})


@app.route("/api/alerts/<int:alert_id>/resolve", methods=["PATCH"])
def resolve_alert(alert_id):
    alert = Alert.query.get_or_404(alert_id)
    alert.resolved = True
    alert.resolved_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify(alert.to_dict())


@app.route("/api/summary", methods=["GET"])
def get_summary():
    sites = Site.query.all()
    total_sites = len(sites)

    status_counts = {"good": 0, "warning": 0, "critical": 0}
    for site in sites:
        site_dict = site.to_dict()
        s = site_dict.get("status", "good")
        status_counts[s] = status_counts.get(s, 0) + 1

    # Resource totals: latest reading per site per resource type
    resource_totals = {}
    for rtype, cfg in RESOURCE_CONFIG.items():
        total_quantity = 0.0
        total_capacity = 0.0
        for site in sites:
            latest = (
                Resource.query
                .filter_by(site_id=site.id, resource_type=rtype)
                .order_by(Resource.timestamp.desc())
                .first()
            )
            if latest:
                total_quantity += latest.quantity
                total_capacity += latest.capacity

        pct = round(total_quantity / total_capacity * 100, 1) if total_capacity else 0
        resource_totals[rtype] = {
            "quantity": round(total_quantity, 2),
            "capacity": round(total_capacity, 2),
            "pct": pct,
            "unit": cfg["unit"],
        }

    active_alerts = Alert.query.filter_by(resolved=False).count()

    return jsonify({
        "total_sites": total_sites,
        "status_counts": status_counts,
        "resource_totals": resource_totals,
        "active_alerts": active_alerts,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    with app.app_context():
        db.create_all()
        seed_database()

    t = threading.Thread(target=simulate_updates, daemon=True)
    t.start()

    app.run(debug=True, host="0.0.0.0", port=5000)
