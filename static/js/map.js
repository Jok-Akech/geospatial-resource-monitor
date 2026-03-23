/* ══════════════════════════════════════════════════════════
   South Sudan Resource Monitor — Dashboard JavaScript
   Vanilla JS only. No jQuery. Fetch API.
   ══════════════════════════════════════════════════════════ */

'use strict';

/* ────────────────────────────────────────────────────────
   1. CONSTANTS
   ──────────────────────────────────────────────────────── */
const STATUS_COLORS = {
  good:     '#3fb950',
  warning:  '#f0883e',
  critical: '#f85149'
};

const RESOURCE_ICONS = {
  water:     '💧',
  food:      '🌾',
  medical:   '🏥',
  fuel:      '⛽',
  personnel: '👥'
};

const RESOURCE_TYPES = ['water', 'food', 'medical', 'fuel', 'personnel'];

const REFRESH_INTERVAL = 30; // seconds

/* ────────────────────────────────────────────────────────
   2. MAP INITIALISATION
   ──────────────────────────────────────────────────────── */
const map = L.map('map', {
  center: [7.0, 30.0],
  zoom: 6,
  zoomControl: true,
  attributionControl: true
});

L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
  subdomains: 'abcd',
  maxZoom: 19
}).addTo(map);

const markersLayer = L.layerGroup().addTo(map);

// Cache of site data keyed by site id
const sitesData = {};

// State
let activeStatusFilter   = 'all';
let activeResourceFilter = null;
let refreshCountdown     = REFRESH_INTERVAL;

/* ────────────────────────────────────────────────────────
   3. createMarkerIcon(site)
   ──────────────────────────────────────────────────────── */
function createMarkerIcon(site) {
  const status   = site.status || 'good';
  const color    = STATUS_COLORS[status] || STATUS_COLORS.good;
  const pop      = site.population || 0;

  // Clamp size: 14–28px proportional to population
  // Assume population range roughly 1 000 – 500 000
  const minPop  = 1000;
  const maxPop  = 500000;
  const minSize = 14;
  const maxSize = 28;
  const ratio   = Math.min(1, Math.max(0, (pop - minPop) / (maxPop - minPop)));
  const size    = Math.round(minSize + ratio * (maxSize - minSize));

  // Pulse class
  let pulseClass = '';
  if (status === 'critical') pulseClass = 'pulse-red';
  else if (status === 'warning') pulseClass = 'pulse-orange';

  const innerSize = Math.round(size * 0.4);
  const innerOffset = Math.round((size - innerSize) / 2);

  const html = `
    <div class="site-marker site-marker--${status} ${pulseClass}"
         style="
           width:${size}px;
           height:${size}px;
           border-color:${color};
         ">
      <div class="site-marker-inner"
           style="
             width:${innerSize}px;
             height:${innerSize}px;
             background:${color};
           ">
      </div>
    </div>
  `;

  return L.divIcon({
    html: html,
    className: '',
    iconSize:   [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2) - 4]
  });
}

/* ────────────────────────────────────────────────────────
   4. buildPopupHTML(site)
   ──────────────────────────────────────────────────────── */
function buildPopupHTML(site) {
  const statusBadgeClass = `badge-${site.status || 'good'}`;
  const pop = site.population ? site.population.toLocaleString() : '—';

  let resourceRows = '';
  RESOURCE_TYPES.forEach(type => {
    const res = site.resources && site.resources[type];
    if (!res) return;
    const pct   = Math.min(100, Math.max(0, res.pct || 0));
    const color = STATUS_COLORS[res.status] || STATUS_COLORS.good;
    const icon  = RESOURCE_ICONS[type];
    resourceRows += `
      <div class="popup-resource-row">
        <span class="popup-resource-label">${icon} ${type.charAt(0).toUpperCase() + type.slice(1)}</span>
        <div class="popup-bar-wrap">
          <div class="popup-bar-fill" style="width:${pct}%;background:${color};"></div>
        </div>
        <span class="popup-pct">${pct}%</span>
      </div>
    `;
  });

  return `
    <div class="popup-body">
      <div class="popup-header">
        <span class="popup-title">${escapeHTML(site.name || 'Unknown Site')}</span>
        <span class="${statusBadgeClass}">${site.status || 'good'}</span>
      </div>
      <div class="popup-meta">
        ${escapeHTML(site.region || '—')} &bull; Pop: ${pop}
      </div>
      ${resourceRows}
    </div>
  `;
}

/* ────────────────────────────────────────────────────────
   5. updateMarkers(sites)
   ──────────────────────────────────────────────────────── */
function updateMarkers(sites) {
  markersLayer.clearLayers();

  sites.forEach(site => {
    // Update cache
    sitesData[site.id] = site;

    const icon   = createMarkerIcon(site);
    const marker = L.marker([site.lat, site.lng], { icon: icon });

    // Bind popup
    marker.bindPopup(buildPopupHTML(site), {
      className:   'site-popup',
      maxWidth:    240,
      minWidth:    220,
      closeButton: true
    });

    // On click: open detail panel
    marker.on('click', () => {
      showDetailPanel(site.id);
    });

    // Store site id on marker for filtering
    marker._siteId     = site.id;
    marker._siteStatus = site.status;
    marker._siteResources = site.resources;

    markersLayer.addLayer(marker);
  });

  // Apply current filters after rebuilding
  applyFilter(activeStatusFilter, activeResourceFilter);
}

/* ────────────────────────────────────────────────────────
   6. showDetailPanel(siteId)
   ──────────────────────────────────────────────────────── */
function showDetailPanel(siteId) {
  const layout      = document.getElementById('layout');
  const detailPanel = document.getElementById('detail-panel');

  // Show panel immediately with cached data if available
  if (sitesData[siteId]) {
    populateDetailPanel(sitesData[siteId]);
    detailPanel.classList.remove('hidden');
    detailPanel.setAttribute('aria-hidden', 'false');
    layout.classList.add('detail-open');
  }

  // Fetch fresh detail + history
  fetch(`/api/sites/${encodeURIComponent(siteId)}`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      // Update cache
      sitesData[siteId] = data;
      populateDetailPanel(data);
      detailPanel.classList.remove('hidden');
      detailPanel.setAttribute('aria-hidden', 'false');
      layout.classList.add('detail-open');
    })
    .catch(err => {
      console.error('Failed to fetch site detail:', err);
    });
}

function populateDetailPanel(site) {
  // Header
  safeSetText('detail-site-name', site.name || 'Unknown Site');

  // Meta
  safeSetText('detail-region',     site.region || '—');
  safeSetText('detail-population', site.population ? site.population.toLocaleString() : '—');

  // Status badge
  const statusBadge = document.getElementById('detail-status-badge');
  if (statusBadge) {
    statusBadge.textContent  = site.status || 'good';
    statusBadge.className    = `badge-${site.status || 'good'}`;
  }

  // Last updated
  safeSetText('detail-last-updated', formatDateTime(site.last_updated));

  // Resources
  RESOURCE_TYPES.forEach(type => {
    const res = site.resources && site.resources[type];
    if (!res) return;

    const pct    = Math.min(100, Math.max(0, res.pct || 0));
    const color  = STATUS_COLORS[res.status] || STATUS_COLORS.good;
    const qty    = `${formatNumber(res.quantity)} / ${formatNumber(res.capacity)} ${res.unit || ''}`.trim();

    safeSetText(`dqty-${type}`, qty);
    safeSetText(`dpct-${type}`, `${pct}%`);

    const statusEl = document.getElementById(`dstatus-${type}`);
    if (statusEl) {
      statusEl.textContent = res.status || 'good';
      statusEl.className   = `detail-res-status detail-res-status--${res.status || 'good'}`;
    }

    const bar = document.getElementById(`dbar-${type}`);
    if (bar) {
      bar.style.width           = `${pct}%`;
      bar.style.backgroundColor = color;
    }

    const barWrap = bar && bar.parentElement;
    if (barWrap) {
      barWrap.setAttribute('aria-valuenow', pct);
    }
  });

  // History placeholder (real chart would go here)
  const historyEl = document.getElementById('detail-history');
  if (historyEl) {
    if (site.history) {
      historyEl.innerHTML = renderHistorySection(site.history);
    } else {
      historyEl.innerHTML = `
        <div class="detail-history-placeholder">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="2"  y="22" width="4" height="8" rx="1" fill="#30363d"/>
            <rect x="8"  y="16" width="4" height="14" rx="1" fill="#30363d"/>
            <rect x="14" y="10" width="4" height="20" rx="1" fill="#30363d"/>
            <rect x="20" y="14" width="4" height="16" rx="1" fill="#30363d"/>
            <rect x="26" y="6"  width="4" height="24" rx="1" fill="#30363d"/>
          </svg>
          <span>No history data available</span>
        </div>
      `;
    }
  }
}

function renderHistorySection(history) {
  // history is expected to be an object keyed by resource type
  // Each value is an array of {timestamp, value} or similar
  let html = '<div style="display:flex;flex-direction:column;gap:10px;">';
  RESOURCE_TYPES.forEach(type => {
    const entries = history[type];
    if (!entries || !entries.length) return;
    html += `
      <div>
        <div style="font-size:11px;font-weight:600;color:var(--muted);margin-bottom:4px;">
          ${RESOURCE_ICONS[type]} ${capitalize(type)}
        </div>
        <div style="font-size:10px;color:var(--muted);">
          ${entries.length} data point(s) available
        </div>
      </div>
    `;
  });
  html += '</div>';
  return html;
}

/* ────────────────────────────────────────────────────────
   7. closeDetailPanel()
   ──────────────────────────────────────────────────────── */
function closeDetailPanel() {
  const layout      = document.getElementById('layout');
  const detailPanel = document.getElementById('detail-panel');

  layout.classList.remove('detail-open');
  detailPanel.classList.add('hidden');
  detailPanel.setAttribute('aria-hidden', 'true');
}

/* ────────────────────────────────────────────────────────
   8. loadSummary()
   ──────────────────────────────────────────────────────── */
function loadSummary() {
  fetch('/api/summary')
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      // Stat cards
      safeSetText('stat-total-sites', data.total_sites ?? '—');
      safeSetText('stat-critical',    data.status_counts?.critical ?? '—');
      safeSetText('stat-warning',     data.status_counts?.warning  ?? '—');
      safeSetText('stat-alerts',      data.active_alerts           ?? '—');

      safeSetText('badge-critical', data.status_counts?.critical ?? 0);
      safeSetText('badge-warning',  data.status_counts?.warning  ?? 0);
      safeSetText('badge-alerts',   data.active_alerts           ?? 0);

      // Resource overview rows
      if (data.resource_totals) {
        RESOURCE_TYPES.forEach(type => {
          const res = data.resource_totals[type];
          if (!res) return;

          const pct   = Math.min(100, Math.max(0, res.pct || 0));
          const color = pctToColor(pct);

          const bar = document.getElementById(`res-bar-${type}`);
          if (bar) {
            bar.style.width           = `${pct}%`;
            bar.style.backgroundColor = color;
            const wrap = bar.parentElement;
            if (wrap) wrap.setAttribute('aria-valuenow', pct);
          }

          safeSetText(`res-pct-${type}`, `${pct}%`);
        });
      }

      // Last-updated timestamp
      if (data.timestamp) {
        safeSetText('last-updated-time', formatDateTime(data.timestamp));
      }
    })
    .catch(err => {
      console.error('Failed to load summary:', err);
    });
}

/* ────────────────────────────────────────────────────────
   9. loadAlerts()
   ──────────────────────────────────────────────────────── */
function loadAlerts() {
  fetch('/api/alerts')
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      const alerts   = data.alerts || [];
      const listEl   = document.getElementById('alerts-list');
      const countBadge = document.getElementById('alerts-count-badge');

      const unresolved = alerts.filter(a => !a.resolved);

      if (countBadge) countBadge.textContent = unresolved.length;

      if (!listEl) return;

      if (!unresolved.length) {
        listEl.innerHTML = '<div class="alerts-empty" id="alerts-empty">No active alerts</div>';
        return;
      }

      listEl.innerHTML = '';
      unresolved.forEach(alert => {
        const item = buildAlertItem(alert);
        listEl.appendChild(item);
      });
    })
    .catch(err => {
      console.error('Failed to load alerts:', err);
    });
}

function buildAlertItem(alert) {
  const level    = alert.level || 'info';
  const timeAgo  = getTimeAgo(alert.created_at);
  const message  = truncate(alert.message || '', 60);
  const resource = alert.resource_type || '';

  const item = document.createElement('div');
  item.className = `alert-item alert-item--${level}`;
  item.setAttribute('data-alert-id', alert.id);

  item.innerHTML = `
    <div class="alert-item-top">
      <span class="alert-level-badge alert-level-badge--${level}">${escapeHTML(level)}</span>
      <span class="alert-site-name">${escapeHTML(alert.site_name || '—')}</span>
      ${resource ? `<span class="alert-resource-tag">${escapeHTML(resource)}</span>` : ''}
    </div>
    <div class="alert-message">${escapeHTML(message)}</div>
    <div class="alert-footer">
      <span class="alert-time">${timeAgo}</span>
      <button
        class="alert-resolve-btn"
        data-alert-id="${alert.id}"
        aria-label="Resolve alert for ${escapeHTML(alert.site_name || 'this site')}"
        title="Mark as resolved"
      >Resolve</button>
    </div>
  `;

  // Attach resolve handler
  const btn = item.querySelector('.alert-resolve-btn');
  if (btn) {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      resolveAlert(alert.id);
    });
  }

  return item;
}

/* ────────────────────────────────────────────────────────
   10. resolveAlert(id)
   ──────────────────────────────────────────────────────── */
function resolveAlert(id) {
  // Optimistic UI — dim the item immediately
  const item = document.querySelector(`[data-alert-id="${id}"]`);
  if (item) {
    item.style.opacity = '0.4';
    item.style.pointerEvents = 'none';
  }

  fetch(`/api/alerts/${encodeURIComponent(id)}/resolve`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' }
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json().catch(() => ({}));
    })
    .then(() => {
      loadAlerts();
      loadSummary();
    })
    .catch(err => {
      console.error('Failed to resolve alert:', err);
      // Restore opacity on failure
      if (item) {
        item.style.opacity       = '';
        item.style.pointerEvents = '';
      }
    });
}

/* ────────────────────────────────────────────────────────
   11. loadMap()
   ──────────────────────────────────────────────────────── */
function loadMap() {
  fetch('/api/sites')
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      const sites = data.sites || [];
      updateMarkers(sites);
      updateFilterCounts(sites);
    })
    .catch(err => {
      console.error('Failed to load sites:', err);
    });
}

function updateFilterCounts(sites) {
  const counts = { critical: 0, warning: 0, good: 0 };
  sites.forEach(s => {
    if (counts[s.status] !== undefined) counts[s.status]++;
  });
  safeSetText('fcount-critical', counts.critical);
  safeSetText('fcount-warning',  counts.warning);
  safeSetText('fcount-good',     counts.good);
}

/* ────────────────────────────────────────────────────────
   12. applyFilter(status, resourceType)
   ──────────────────────────────────────────────────────── */
function applyFilter(status, resourceType) {
  activeStatusFilter   = status;
  activeResourceFilter = resourceType;

  markersLayer.eachLayer(marker => {
    const siteStatus    = marker._siteStatus;
    const siteResources = marker._siteResources || {};

    let visible = true;

    // Status filter
    if (status && status !== 'all') {
      visible = visible && (siteStatus === status);
    }

    // Resource type filter — show site if that resource's status matches
    // any non-"good" condition when a resource type is toggled, OR
    // more precisely: show sites where that resource type exists.
    // As a toggle, we show only sites where that resource's status is warning/critical.
    if (resourceType) {
      const res = siteResources[resourceType];
      if (!res) {
        visible = false;
      } else {
        // Only show sites where the selected resource is not good
        visible = visible && (res.status === 'warning' || res.status === 'critical');
      }
    }

    const el = marker.getElement && marker.getElement();
    if (el) {
      el.style.display = visible ? '' : 'none';
    }
    // Also control popup accessibility
    marker._isFiltered = !visible;
  });
}

/* ────────────────────────────────────────────────────────
   13. REFRESH COUNTDOWN
   ──────────────────────────────────────────────────────── */
function startRefreshCountdown() {
  refreshCountdown = REFRESH_INTERVAL;
  updateCountdownBadge();

  setInterval(() => {
    refreshCountdown--;
    if (refreshCountdown <= 0) {
      refreshCountdown = REFRESH_INTERVAL;
      loadMap();
      loadSummary();
      loadAlerts();
    }
    updateCountdownBadge();
  }, 1000);
}

function updateCountdownBadge() {
  const el = document.getElementById('refresh-countdown');
  if (el) el.textContent = refreshCountdown;
}

/* ────────────────────────────────────────────────────────
   14. FILTER BAR BUTTONS
   ──────────────────────────────────────────────────────── */
function initFilterButtons() {
  // Status filters
  const statusButtons = document.querySelectorAll('[data-filter-status]');
  statusButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      // Update active state
      statusButtons.forEach(b => {
        b.classList.remove('filter-btn--active');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('filter-btn--active');
      btn.setAttribute('aria-pressed', 'true');

      const filterStatus = btn.getAttribute('data-filter-status');
      applyFilter(filterStatus, activeResourceFilter);
    });
  });

  // Resource type toggles
  const resourceButtons = document.querySelectorAll('[data-filter-resource]');
  resourceButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const filterResource = btn.getAttribute('data-filter-resource');
      const isActive       = btn.classList.contains('filter-btn--active');

      // Toggle: if already active, deactivate (show all resource types)
      resourceButtons.forEach(b => {
        b.classList.remove('filter-btn--active');
        b.setAttribute('aria-pressed', 'false');
      });

      if (!isActive) {
        btn.classList.add('filter-btn--active');
        btn.setAttribute('aria-pressed', 'true');
        applyFilter(activeStatusFilter, filterResource);
      } else {
        applyFilter(activeStatusFilter, null);
      }
    });
  });

  // Manual refresh button
  const refreshBtn = document.getElementById('manual-refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      refreshCountdown = REFRESH_INTERVAL;
      updateCountdownBadge();
      loadMap();
      loadSummary();
      loadAlerts();

      // Brief visual feedback
      refreshBtn.style.opacity = '0.6';
      setTimeout(() => { refreshBtn.style.opacity = ''; }, 300);
    });
  }
}

/* ────────────────────────────────────────────────────────
   15. CLOSE DETAIL PANEL BUTTON
   ──────────────────────────────────────────────────────── */
function initCloseDetailPanel() {
  const closeBtn = document.getElementById('detail-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', closeDetailPanel);
  }

  // Also close on Escape key
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const layout = document.getElementById('layout');
      if (layout && layout.classList.contains('detail-open')) {
        closeDetailPanel();
      }
    }
  });
}

/* ────────────────────────────────────────────────────────
   16. LIVE CLOCK
   ──────────────────────────────────────────────────────── */
function startClock() {
  function updateClock() {
    const now  = new Date();
    const h    = String(now.getHours()).padStart(2, '0');
    const m    = String(now.getMinutes()).padStart(2, '0');
    const s    = String(now.getSeconds()).padStart(2, '0');
    const el   = document.getElementById('clock');
    if (el) el.textContent = `${h}:${m}:${s}`;
  }
  updateClock();
  setInterval(updateClock, 1000);
}

/* ────────────────────────────────────────────────────────
   17. DOMContentLoaded — ENTRY POINT
   ──────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  // Initialise UI interactions
  initFilterButtons();
  initCloseDetailPanel();

  // Start live clock
  startClock();

  // Start refresh countdown (also triggers first data load)
  // Load data immediately first
  loadMap();
  loadSummary();
  loadAlerts();

  // Then start the countdown timer
  startRefreshCountdown();
});

/* ════════════════════════════════════════════════════════
   UTILITY FUNCTIONS
   ════════════════════════════════════════════════════════ */

/**
 * Safely set text content of an element by id.
 */
function safeSetText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

/**
 * Escape HTML special characters to prevent XSS.
 */
function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Truncate a string to maxLen characters, appending ellipsis if needed.
 */
function truncate(str, maxLen) {
  if (!str) return '';
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + '\u2026';
}

/**
 * Capitalize the first letter of a string.
 */
function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Format a number with thousands separators.
 */
function formatNumber(n) {
  if (n === null || n === undefined || n === '') return '—';
  const num = parseFloat(n);
  if (isNaN(num)) return String(n);
  return num.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

/**
 * Format an ISO timestamp or date string to a readable local date/time.
 */
function formatDateTime(ts) {
  if (!ts) return '—';
  try {
    const d   = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return String(ts);
  }
}

/**
 * Return a human-friendly "time ago" string (e.g. "5m ago", "2h ago").
 */
function getTimeAgo(ts) {
  if (!ts) return '—';
  try {
    const then  = new Date(ts);
    if (isNaN(then.getTime())) return String(ts);
    const diffMs  = Date.now() - then.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60)  return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60)  return `${diffMin}m ago`;
    const diffHr  = Math.floor(diffMin / 60);
    if (diffHr  < 24)  return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr  / 24);
    return `${diffDay}d ago`;
  } catch {
    return '—';
  }
}

/**
 * Convert a resource percentage to a status color.
 * Thresholds: >=50% green, >=25% orange, <25% red.
 */
function pctToColor(pct) {
  if (pct >= 50) return STATUS_COLORS.good;
  if (pct >= 25) return STATUS_COLORS.warning;
  return STATUS_COLORS.critical;
}
