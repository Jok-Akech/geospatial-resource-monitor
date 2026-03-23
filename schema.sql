-- =============================================================================
-- Geospatial Resource Monitoring Dashboard
-- Project: geospatial-resource-monitor
-- Author:  Portfolio Project
-- Description: PostgreSQL schema for tracking humanitarian resource levels
--              across field sites in South Sudan.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Table: sites
-- Stores each monitored field site with its geographic coordinates.
-- -----------------------------------------------------------------------------
CREATE TABLE sites (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100) UNIQUE NOT NULL,
    lat         FLOAT NOT NULL,
    lng         FLOAT NOT NULL,
    region      VARCHAR(100),
    population  INTEGER,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- Table: resources
-- Time-series resource readings for each site.
-- Each row is one reading snapshot; the latest row per (site_id, resource_type)
-- represents the current state.
-- -----------------------------------------------------------------------------
CREATE TABLE resources (
    id            SERIAL PRIMARY KEY,
    site_id       INT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    resource_type VARCHAR(50) NOT NULL,
    quantity      FLOAT NOT NULL,
    capacity      FLOAT NOT NULL,
    unit          VARCHAR(30),
    status        VARCHAR(20),
    timestamp     TIMESTAMPTZ DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- Table: alerts
-- Warning and critical alerts raised when resource levels cross thresholds.
-- Alerts can be resolved once the situation improves or is acknowledged.
-- -----------------------------------------------------------------------------
CREATE TABLE alerts (
    id            SERIAL PRIMARY KEY,
    site_id       INT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    resource_type VARCHAR(50),
    level         VARCHAR(20),
    message       TEXT,
    resolved      BOOLEAN DEFAULT FALSE,
    created_at    TIMESTAMPTZ DEFAULT NOW(),
    resolved_at   TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX idx_resources_site_id       ON resources (site_id);
CREATE INDEX idx_resources_resource_type ON resources (resource_type);
CREATE INDEX idx_resources_timestamp     ON resources (timestamp DESC);
CREATE INDEX idx_alerts_site_id          ON alerts (site_id);
CREATE INDEX idx_alerts_resolved         ON alerts (resolved);
