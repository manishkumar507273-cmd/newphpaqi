// In-memory cache for live status evaluation
const apiCache = {
    aqiLive: null,
    lastFetchTime: 0,
    liveBulk: null,
    overviewBulk: null
};
// Expose cache globally so router.js can pre-hydrate INITIAL_DATA on SPA navigation
window.__apiCache = apiCache;
const CACHE_TTL = 30000; // 30 seconds cache

// ── Persistent Client Cache Engine (SWR - 0ms Instant Page Hydration) ──
const STORAGE_KEYS = {
    BULK: 'smartairnet_bulk_telemetry',
    FORECAST: 'smartairnet_forecast_payload',
    HIST_PREFIX: 'smartairnet_hist_v2_'
};
window.STORAGE_KEYS = STORAGE_KEYS;

function getLocalCache(key) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (e) {
        return null;
    }
}
window.getLocalCache = getLocalCache;

function setLocalCache(key, data) {
    try {
        if (!data) return;
        localStorage.setItem(key, JSON.stringify(data));
    } catch (e) { }
}
window.setLocalCache = setLocalCache;

// Synchronously hydrate memory cache and window.INITIAL_DATA on script load only if fresh (< 30s)
(function initClientStorageCache() {
    try {
        const activeNode = (window.getActiveNode ? window.getActiveNode() : (window.__selectedNode || '1'));
        const cachedBulk = getLocalCache(STORAGE_KEYS.BULK + '_n' + activeNode);
        const bulkStamp = cachedBulk ? (cachedBulk.fetchedAt || cachedBulk.time || 0) : 0;
        const isBulkFresh = bulkStamp > 0 && (Date.now() - bulkStamp) < 30000;
        if (isBulkFresh && cachedBulk && (cachedBulk.aqi || cachedBulk.weather)) {
            if (!window.INITIAL_DATA || (!window.INITIAL_DATA.aqi && !window.INITIAL_DATA.weather)) {
                window.INITIAL_DATA = cachedBulk;
            }
            if (!apiCache.liveBulk) apiCache.liveBulk = { data: cachedBulk, time: bulkStamp, node: activeNode };
            if (!apiCache.overviewBulk) apiCache.overviewBulk = { data: cachedBulk, time: bulkStamp, node: activeNode };
            if (!apiCache.aqiLive && cachedBulk.aqi) apiCache.aqiLive = { data: cachedBulk.aqi, time: bulkStamp };
        }
        const cachedForecast = getLocalCache(STORAGE_KEYS.FORECAST);
        if (cachedForecast && cachedForecast.hourly && !window.__forecastCache) {
            const genStr = cachedForecast.generated_at || (cachedForecast.rainfall && cachedForecast.rainfall.forecast_generated_at) || '';
            const genDt = genStr ? new Date(String(genStr).replace(' IST', '+05:30').replace(' ', 'T')) : null;
            const now = new Date();
            if (genDt && !isNaN(genDt.getTime()) && genDt.getFullYear() === now.getFullYear() && genDt.getMonth() === now.getMonth() && genDt.getDate() === now.getDate() && genDt.getHours() === now.getHours()) {
                window.__forecastCache = cachedForecast;
            }
        }
    } catch (e) { }
})();

// CPCB Calibration Logic
const CPCB_BREAKPOINTS = {
    pm25: [[0.0, 30.0, 0, 50], [30.0, 60.0, 51, 100], [60.0, 90.0, 101, 200], [90.0, 120.0, 201, 300], [120.0, 250.0, 301, 400], [250.0, 500.0, 401, 500]],
    pm10: [[0.0, 50.0, 0, 50], [50.0, 100.0, 51, 100], [100.0, 250.0, 101, 200], [250.0, 350.0, 201, 300], [350.0, 430.0, 301, 400], [430.0, 600.0, 401, 500]],
    co: [[0.0, 1.0, 0, 50], [1.0, 2.0, 51, 100], [2.0, 10.0, 101, 200], [10.0, 17.0, 201, 300], [17.0, 34.0, 301, 400], [34.0, 50.0, 401, 500]],
    no2: [[0.0, 40.0, 0, 50], [40.0, 80.0, 51, 100], [80.0, 180.0, 101, 200], [180.0, 280.0, 201, 300], [280.0, 400.0, 301, 400], [400.0, 500.0, 401, 500]],
    o3: [[0.0, 50.0, 0, 50], [50.0, 100.0, 51, 100], [100.0, 168.0, 101, 200], [168.0, 208.0, 201, 300], [208.0, 748.0, 301, 400], [748.0, 1000.0, 401, 500]],
};

function calcSubindex(paramKey, cp) {
    if (cp == null || !CPCB_BREAKPOINTS[paramKey]) return 0.0;
    const val = Math.max(0.0, Number(cp));
    const tiers = CPCB_BREAKPOINTS[paramKey];
    for (const [c_lo, c_hi, i_lo, i_hi] of tiers) {
        if (val <= c_hi) return Number((((i_hi - i_lo) / (c_hi - c_lo)) * (val - c_lo) + i_lo).toFixed(3));
    }
    const [c_lo, c_hi, i_lo, i_hi] = tiers[tiers.length - 1];
    return Number((((i_hi - i_lo) / (c_hi - c_lo)) * (val - c_lo) + i_lo).toFixed(3));
}
window.calcSubindex = calcSubindex;

// ── Central AQI Dynamic Theme Registry ──
function getAQITheme(aqi) {
    const v = Number(aqi);
    if (isNaN(v) || v <= 50) {
        return {
            label: 'Good',
            pageColor: '#dcfce7',
            pageBg: 'radial-gradient(ellipse 120% 70% at 50% -10%, #86efac 0%, #bbf7d0 35%, #dcfce7 65%, #bbf7d0 100%)',
            bg: 'linear-gradient(155deg, #86efac 0%, #4ade80 25%, #22c55e 55%, #16a34a 80%, #15803d 95%, #166534 100%)',
            border: 'rgba(21, 128, 61, 0.45)',
            shadow: 'rgba(22, 163, 74, 0.28)',
            accent: '#14532d',
            badgeBg: 'rgba(255, 255, 255, 0.88)',
            badgeBorder: 'rgba(21, 128, 61, 0.45)',
            badgeText: '#14532d'
        };
    }
    if (v <= 100) {
        return {
            label: 'Moderate',
            pageColor: '#fde68a',
            pageBg: 'radial-gradient(ellipse 120% 70% at 50% -10%, #fde047 0%, #fde68a 35%, #fef08a 65%, #fde68a 100%)',
            bg: 'linear-gradient(155deg, #fde047 0%, #facc15 22%, #eab308 50%, #ca8a04 75%, #b45309 90%, #92400e 100%)',
            border: 'rgba(180, 83, 9, 0.45)',
            shadow: 'rgba(202, 138, 4, 0.28)',
            accent: '#78350f',
            badgeBg: 'rgba(255, 255, 255, 0.88)',
            badgeBorder: 'rgba(180, 83, 9, 0.45)',
            badgeText: '#78350f'
        };
    }
    if (v <= 200) {
        return {
            label: 'Poor',
            pageColor: '#fed7aa',
            pageBg: 'radial-gradient(ellipse 120% 70% at 50% -10%, #fdba74 0%, #fed7aa 35%, #ffedd5 65%, #fed7aa 100%)',
            bg: 'linear-gradient(155deg, #fdba74 0%, #fb923c 25%, #f97316 52%, #ea580c 78%, #c2410c 92%, #9a3412 100%)',
            border: 'rgba(194, 65, 12, 0.45)',
            shadow: 'rgba(234, 88, 12, 0.28)',
            accent: '#7c2d12',
            badgeBg: 'rgba(255, 255, 255, 0.88)',
            badgeBorder: 'rgba(194, 65, 12, 0.45)',
            badgeText: '#7c2d12'
        };
    }
    if (v <= 300) {
        return {
            label: 'Unhealthy',
            pageColor: '#fecdd3',
            pageBg: 'radial-gradient(ellipse 120% 70% at 50% -10%, #fda4af 0%, #fecdd3 35%, #ffe4e6 65%, #fecdd3 100%)',
            bg: 'linear-gradient(155deg, #fda4af 0%, #fb7185 25%, #f43f5e 52%, #e11d48 78%, #be123c 92%, #881337 100%)',
            border: 'rgba(190, 18, 60, 0.45)',
            shadow: 'rgba(225, 29, 72, 0.28)',
            accent: '#881337',
            badgeBg: 'rgba(255, 255, 255, 0.88)',
            badgeBorder: 'rgba(190, 18, 60, 0.45)',
            badgeText: '#881337'
        };
    }
    if (v <= 400) {
        return {
            label: 'Severe',
            pageColor: '#e9d5ff',
            pageBg: 'radial-gradient(ellipse 120% 70% at 50% -10%, #d8b4fe 0%, #e9d5ff 35%, #f3e8ff 65%, #e9d5ff 100%)',
            bg: 'linear-gradient(155deg, #d8b4fe 0%, #c084fc 25%, #a855f7 52%, #9333ea 78%, #7e22ce 92%, #581c87 100%)',
            border: 'rgba(126, 34, 206, 0.45)',
            shadow: 'rgba(147, 51, 234, 0.28)',
            accent: '#581c87',
            badgeBg: 'rgba(255, 255, 255, 0.88)',
            badgeBorder: 'rgba(126, 34, 206, 0.45)',
            badgeText: '#581c87'
        };
    }
    return {
        label: 'Hazardous',
        pageColor: '#fecaca',
        pageBg: 'radial-gradient(ellipse 120% 70% at 50% -10%, #fca5a5 0%, #fecaca 35%, #fee2e2 65%, #fecaca 100%)',
        bg: 'linear-gradient(155deg, #fca5a5 0%, #f87171 25%, #ef4444 52%, #dc2626 78%, #b91c1c 92%, #7f1d1d 100%)',
        border: 'rgba(185, 28, 28, 0.50)',
        shadow: 'rgba(220, 38, 38, 0.32)',
        accent: '#7f1d1d',
        badgeBg: 'rgba(255, 255, 255, 0.88)',
        badgeBorder: 'rgba(185, 28, 28, 0.50)',
        badgeText: '#7f1d1d'
    };
}
window.getAQITheme = getAQITheme;

function applyAQIPageTheme(aqiVal) {
    const theme = getAQITheme(aqiVal);
    window.currentAQITheme = theme;
    window.currentAqiValue = aqiVal;

    const layoutRoot = document.getElementById('app-layout-root');
    if (layoutRoot && theme.pageColor && theme.pageBg) {
        if (!document.body.classList.contains('weather-backdrop-active')) {
            layoutRoot.style.backgroundColor = theme.pageColor;
            layoutRoot.style.backgroundImage = theme.pageBg;
            document.body.style.backgroundColor = theme.pageColor;
        }
    }
    return theme;
}
window.applyAQIPageTheme = applyAQIPageTheme;

/**
 * Applies time-of-day temperature correction based on IST hour of the reading's timestamp.
 * @param {number|null} tempC - Raw temperature in °C from Supabase
 * @param {string} isoTimestamp - ISO 8601 timestamp (IST or UTC)
 * @returns {number|null} Adjusted temperature
 */
function adjustTempByHour(tempC, isoTimestamp) {
    if (tempC === null || tempC === undefined) return tempC;
    return Number(Number(tempC).toFixed(1));
}
window.adjustTempByHour = adjustTempByHour;

function parseToIstIso(tsRaw) {
    if (!tsRaw) return '';
    const tsStr = String(tsRaw).trim();
    if (tsStr.includes('+00:00') || tsStr.endsWith('Z')) {
        try {
            const dt = new Date(tsStr);
            if (!isNaN(dt.getTime())) {
                const istOffsetMs = 5.5 * 60 * 60 * 1000;
                const istDt = new Date(dt.getTime() + istOffsetMs);
                return `${istDt.getUTCFullYear()}-${String(istDt.getUTCMonth() + 1).padStart(2, '0')}-${String(istDt.getUTCDate()).padStart(2, '0')}T${String(istDt.getUTCHours()).padStart(2, '0')}:${String(istDt.getUTCMinutes()).padStart(2, '0')}:${String(istDt.getUTCSeconds()).padStart(2, '0')}+05:30`;
            }
        } catch (e) { }
    }
    return tsStr;
}
window.parseToIstIso = parseToIstIso;

function safeParseDate(ts) {
    if (!ts) return null;
    if (ts instanceof Date) return isNaN(ts.getTime()) ? null : ts;
    let s = String(ts).trim();
    // Normalize space between date and time to 'T'
    s = s.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/, '$1T$2');
    // Normalize timezone like +00 or +05 to +00:00 or +05:00
    s = s.replace(/([+-]\d{2})$/, '$1:00');
    // If no timezone offset is specified, treat as IST (+05:30) because sensor telemetry is strictly Indian Standard Time
    if (!/[Zz+-]\d{2}/.test(s) && /T\d{2}:\d{2}/.test(s)) {
        s += '+05:30';
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
}
window.safeParseDate = safeParseDate;

let lastKnownLiveReading = null;

function evaluateAndSyncLiveBadge(reading) {
    if (!window.updateGlobalLiveBadge) return;
    const activeNode = (window.getActiveNode ? window.getActiveNode() : (window.__selectedNode || '1'));

    if (reading && (reading.timestamp || reading.created_at)) {
        lastKnownLiveReading = reading;
    }
    const targetReading = reading || lastKnownLiveReading;
    if (!targetReading) {
        return;
    }
    const ts = targetReading.timestamp || targetReading.created_at || targetReading.timestamp_hour;
    if (!ts) {
        return;
    }
    const parsedDate = safeParseDate(ts);
    if (!parsedDate) {
        return;
    }
    const diffMins = Math.floor((Date.now() - parsedDate.getTime()) / 60000);
    const isLive = !isNaN(diffMins) && diffMins >= -10 && diffMins <= 90;
    const timeFormatted = parsedDate.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true });
    const tip = isLive
        ? `Live telemetry streaming from cloud (Updated: ${timeFormatted})`
        : `Sensor node offline: Last received ${diffMins >= 1440 ? Math.floor(diffMins / 1440) + 'd ago' : (diffMins >= 60 ? Math.floor(diffMins / 60) + 'h ago' : diffMins + 'm ago')} (${timeFormatted})`;

    window.updateGlobalLiveBadge(isLive, tip, timeFormatted);
}
window.evaluateAndSyncLiveBadge = evaluateAndSyncLiveBadge;

// ── Supabase Direct Client Configuration ──
function getSbConfig(overrideNode = null) {
    const activeNode = overrideNode ? String(overrideNode) : (window.getActiveNode ? window.getActiveNode() : (window.__selectedNode || '1'));
    const isNode2 = (String(activeNode) === '2');
    const injected = window.SUPABASE_CONFIG || {};

    if (String(activeNode) === '3') {
        return {
            url: (injected.node === '3' && injected.url) ? injected.url : 'https://nahabhzcaeppbteuxogg.supabase.co',
            key: (injected.node === '3' && injected.key) ? injected.key : 'sb_publishable_RXM8H-D8m6qWz2Yy2xA6VQ_TjxxY3bJ',
            tableAqiLive: (injected.node === '3' && injected.tableAqiLive) ? injected.tableAqiLive : 'AQI_LIVE_NODE3',
            tableWeatherLive: (injected.node === '3' && injected.tableWeatherLive) ? injected.tableWeatherLive : 'SOIL_LIVE_NODE3',
            tableAqiHist: (injected.node === '3' && injected.tableAqiHist) ? injected.tableAqiHist : 'AQI_NODE3',
            tableWeatherHist: (injected.node === '3' && injected.tableWeatherHist) ? injected.tableWeatherHist : 'SOIL_NODE3',
            tableOtherWeatherLive: 'WEATHER_LIVE_NODE3',
            tableOtherWeatherHist: 'WEATHER_NODE3',
            tableVisibilityLive: 'VISIBILITY_LIVE_NODE3',
            tableVisibilityHist: 'VISIBILITY_NODE3',
            tableForecast: 'aqi_forecasts_node3_24h'
        };
    }

    if (String(activeNode) === '4') {
        return {
            url: (injected.node === '4' && injected.url) ? injected.url : '',
            key: (injected.node === '4' && injected.key) ? injected.key : '',
            tableAqiLive: (injected.node === '4' && injected.tableAqiLive) ? injected.tableAqiLive : '',
            tableWeatherLive: (injected.node === '4' && injected.tableWeatherLive) ? injected.tableWeatherLive : '',
            tableAqiHist: (injected.node === '4' && injected.tableAqiHist) ? injected.tableAqiHist : '',
            tableWeatherHist: (injected.node === '4' && injected.tableWeatherHist) ? injected.tableWeatherHist : '',
            tableVisibilityLive: '',
            tableVisibilityHist: '',
            tableForecast: ''
        };
    }

    if (isNode2) {
        return {
            url: (injected.node === '2' && injected.url) ? injected.url : 'https://nahabhzcaeppbteuxogg.supabase.co',
            key: (injected.node === '2' && injected.key) ? injected.key : 'sb_publishable_RXM8H-D8m6qWz2Yy2xA6VQ_TjxxY3bJ',
            tableAqiLive: (injected.node === '2' && injected.tableAqiLive) ? injected.tableAqiLive : 'AQI_LIVE_NODE2',
            tableWeatherLive: (injected.node === '2' && injected.tableWeatherLive) ? injected.tableWeatherLive : 'SOIL_LIVE_NODE2',
            tableAqiHist: (injected.node === '2' && injected.tableAqiHist) ? injected.tableAqiHist : 'AQI_NODE2',
            tableWeatherHist: (injected.node === '2' && injected.tableWeatherHist) ? injected.tableWeatherHist : 'SOIL_NODE2',
            tableVisibilityLive: 'VISIBILITY_LIVE_NODE2',
            tableVisibilityHist: 'VISIBILITY_NODE2',
            tableForecast: 'aqi_forecasts_node2'
        };
    }

    return {
        url: (injected.node !== '2' && injected.url) ? injected.url : 'https://sgkdpliqlhgiqsabxzxe.supabase.co',
        key: (injected.node !== '2' && injected.key) ? injected.key : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNna2RwbGlxbGhnaXFzYWJ4enhlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ4NzgzMTIsImV4cCI6MjEwMDQ1NDMxMn0.vMtbXomFdmOcBkhhSoiyYyp_vFxOhg4MYCFCw9-pL30',
        tableAqiLive: (injected.node !== '2' && injected.tableAqiLive) ? injected.tableAqiLive : 'AQI_LIVE_NODE1',
        tableWeatherLive: (injected.node !== '2' && injected.tableWeatherLive) ? injected.tableWeatherLive : 'WEATHER_LIVE_NODE1',
        tableAqiHist: (injected.node !== '2' && injected.tableAqiHist) ? injected.tableAqiHist : 'AQI_NODE1',
        tableWeatherHist: (injected.node !== '2' && injected.tableWeatherHist) ? injected.tableWeatherHist : 'WEATHER_NODE1',
        tableVisibilityLive: 'VISIBILITY_LIVE_NODE1',
        tableVisibilityHist: 'VISIBILITY_NODE1',
        tableForecast: 'aqi_forecasts_24h'
    };
}

function formatCoordsDms(lat, lon) {
    if (lat == null || lon == null || isNaN(lat) || isNaN(lon)) return null;
    function convert(val, posChar, negChar) {
        const dir = Number(val) >= 0 ? posChar : negChar;
        const abs = Math.abs(Number(val));
        const deg = Math.floor(abs);
        const minFloat = (abs - deg) * 60;
        const min = Math.floor(minFloat);
        const sec = Math.round((minFloat - min) * 60);
        return `${deg}°${String(min).padStart(2, '0')}'${String(sec).padStart(2, '0')}" ${dir}`;
    }
    return `${convert(lat, 'N', 'S')}, ${convert(lon, 'E', 'W')}`;
}
window.formatCoordsDms = formatCoordsDms;

function formatRawReadingClient(raw) {
    if (!raw) return null;
    const tsRaw = raw.timestamp_hour || raw.hour_bucket || raw.created_at || raw.timestamp || null;
    const rawPm25 = (raw.pm25 != null && raw.pm25 !== '') ? Number(raw.pm25) : ((raw['pm2.5'] != null && raw['pm2.5'] !== '') ? Number(raw['pm2.5']) : ((raw.pm2_5 != null && raw.pm2_5 !== '') ? Number(raw.pm2_5) : null));
    const rawPm10 = (raw.pm10 != null && raw.pm10 !== '') ? Number(raw.pm10) : null;
    const rawCo = (raw.co != null && raw.co !== '') ? Number(raw.co) : null;
    const rawO3 = (raw.o3 != null && raw.o3 !== '') ? Number(raw.o3) : null;
    const rawNo2 = (raw.no2 != null && raw.no2 !== '') ? Number(raw.no2) : null;

    let cpcb_aqi = 0;
    let dom = 'PM2.5';

    if (raw.cpcb_aqi != null && raw.cpcb_aqi !== '') {
        cpcb_aqi = Math.round(Number(raw.cpcb_aqi));
        const domRaw = String(raw.dominant_pollutant || 'O3').trim().toUpperCase();
        if (domRaw === 'PM25' || domRaw === 'PM2.5') dom = 'PM2.5';
        else if (domRaw === 'PM10') dom = 'PM10';
        else if (domRaw === 'CO') dom = 'CO';
        else if (domRaw === 'NO2' || domRaw === 'NO₂') dom = 'NO₂';
        else if (domRaw === 'O3' || domRaw === 'O₃') dom = 'O₃';
        else dom = raw.dominant_pollutant || 'PM2.5';
    } else {
        const subIndices = {
            pm25: rawPm25 != null ? calcSubindex('pm25', rawPm25) : 0,
            pm10: rawPm10 != null ? calcSubindex('pm10', rawPm10) : 0,
            co: rawCo != null ? calcSubindex('co', rawCo) : 0,
            no2: rawNo2 != null ? calcSubindex('no2', rawNo2) : 0,
            o3: rawO3 != null ? calcSubindex('o3', rawO3) : 0,
        };
        let domKey = 'pm25';
        let maxVal = -1;
        for (const [k, v] of Object.entries(subIndices)) {
            if (v >= maxVal) { maxVal = v; domKey = k; }
        }
        const domNames = { pm25: 'PM2.5', pm10: 'PM10', co: 'CO', no2: 'NO₂', o3: 'O₃' };
        cpcb_aqi = Math.round(maxVal > 0 ? maxVal : 0);
        dom = domNames[domKey] || 'PM2.5';
    }

    let label = 'Good';
    let color = '#59b61f';
    if (cpcb_aqi > 50 && cpcb_aqi <= 100) { label = 'Moderate'; color = '#eec732'; }
    else if (cpcb_aqi > 100 && cpcb_aqi <= 200) { label = 'Poor'; color = '#ea8c34'; }
    else if (cpcb_aqi > 200 && cpcb_aqi <= 300) { label = 'Unhealthy'; color = '#e95478'; }
    else if (cpcb_aqi > 300 && cpcb_aqi <= 400) { label = 'Severe'; color = '#b33fba'; }
    else if (cpcb_aqi > 400) { label = 'Hazardous'; color = '#c92033'; }

    // Synchronize global theme if not yet initialized
    if (!window.currentAQITheme && typeof window.getAQITheme === 'function') {
        window.currentAQITheme = window.getAQITheme(cpcb_aqi);
        window.currentAqiValue = cpcb_aqi;
    }

    const rawLat = (raw.latitude != null && raw.latitude !== '') ? Number(raw.latitude) : ((raw.lat != null && raw.lat !== '') ? Number(raw.lat) : null);
    const rawLon = (raw.longitude != null && raw.longitude !== '') ? Number(raw.longitude) : ((raw.lon != null && raw.lon !== '') ? Number(raw.lon) : ((raw.lng != null && raw.lng !== '') ? Number(raw.lng) : null));
    const rawCoords = raw.coords_display || (rawLat != null && rawLon != null ? formatCoordsDms(rawLat, rawLon) : null);

    return {
        id: raw.id || null,
        created_at: raw.created_at || raw.timestamp || null,
        timestamp: parseToIstIso(tsRaw),
        temperature: (raw.temperature != null) ? adjustTempByHour(raw.temperature, tsRaw) : null,
        humidity: (raw.humidity != null) ? Number(Number(raw.humidity).toFixed(2)) : null,
        pm25: rawPm25,
        'pm2.5': rawPm25,
        pm10: rawPm10,
        co: rawCo,
        o3: rawO3,
        no2: rawNo2,
        cpcb_aqi: cpcb_aqi,
        dominant_pollutant: dom,
        aqi_info: { value: cpcb_aqi, label: label, color: color, standard: 'CPCB (India)' },
        wind_speed: (raw.wind_speed != null) ? Number(Number(raw.wind_speed).toFixed(2)) : null,
        wind_gust: (raw.wind_gust != null) ? Number(Number(raw.wind_gust).toFixed(2)) : ((raw.gust != null) ? Number(Number(raw.gust).toFixed(2)) : null),
        wind_direction: (raw.wind_direction !== undefined && raw.wind_direction !== null && raw.wind_direction !== '') ? raw.wind_direction : null,
        rain_gauge: (raw.rain_gauge != null) ? Number(Number(raw.rain_gauge).toFixed(2)) : ((raw.rain != null) ? Number(Number(raw.rain).toFixed(2)) : null),
        latitude: rawLat,
        longitude: rawLon,
        coords_display: rawCoords
    };
}
window.formatRawReadingClient = formatRawReadingClient;

function formatWeatherReadingClient(raw) {
    if (!raw) return null;
    const tsRaw = raw.timestamp_hour || raw.hour_bucket || raw.created_at || raw.timestamp || null;
    const rawSHum = raw.soil_humidity ?? raw.soil_moisture ?? raw.avg_soil_moisture ?? null;
    const sHum = (rawSHum != null) ? Number(rawSHum) : null;
    const rawSTemp = raw.soil_temperature ?? raw.avg_soil_temperature ?? null;
    const sTemp = (rawSTemp != null) ? Number(rawSTemp) : null;
    const rawSPh = raw.soil_ph ?? raw.avg_soil_ph ?? null;
    const rawSEc = raw.soil_conductivity ?? raw.soil_ec ?? raw.avg_soil_ec ?? null;
    const wLat = (raw.latitude != null && raw.latitude !== '') ? Number(raw.latitude) : ((raw.lat != null && raw.lat !== '') ? Number(raw.lat) : null);
    const wLon = (raw.longitude != null && raw.longitude !== '') ? Number(raw.longitude) : ((raw.lon != null && raw.lon !== '') ? Number(raw.lon) : ((raw.lng != null && raw.lng !== '') ? Number(raw.lng) : null));
    const wCoords = raw.coords_display || (wLat != null && wLon != null ? formatCoordsDms(wLat, wLon) : null);

    return {
        id: raw.id || null,
        created_at: raw.created_at || raw.timestamp || raw.hour_bucket || null,
        timestamp: parseToIstIso(tsRaw),
        temperature: (raw.temperature != null) ? adjustTempByHour(raw.temperature, tsRaw) : null,
        humidity: (raw.humidity != null) ? Number(Number(raw.humidity).toFixed(2)) : null,
        wind_speed: (raw.wind_speed != null) ? Number(Number(raw.wind_speed).toFixed(2)) : null,
        wind_gust: (raw.wind_gust != null) ? Number(Number(raw.wind_gust).toFixed(2)) : null,
        rain_gauge: (raw.rain_gauge != null) ? Number(Number(raw.rain_gauge).toFixed(2)) : null,
        wind_direction: (raw.wind_direction !== undefined && raw.wind_direction !== null && raw.wind_direction !== '') ? raw.wind_direction : null,
        soil_temperature: sTemp,
        soil_humidity: sHum,
        soil_moisture: sHum,
        soil_ph: (rawSPh != null) ? Number(rawSPh) : null,
        soil_conductivity: (rawSEc != null) ? Number(rawSEc) : null,
        pressure: (raw.pressure != null) ? Number(Number(raw.pressure).toFixed(2)) : ((raw.barometric_pressure != null) ? Number(Number(raw.barometric_pressure).toFixed(2)) : null),
        uv_index: (raw.uv_index != null) ? Number(Number(raw.uv_index).toFixed(2)) : ((raw.uv_radiation != null) ? Number(Number(raw.uv_radiation).toFixed(2)) : ((raw.uv != null) ? Number(Number(raw.uv).toFixed(2)) : null)),
        solar_radiation: (raw.solar_radiation != null) ? Number(Number(raw.solar_radiation).toFixed(2)) : ((raw.solar != null) ? Number(Number(raw.solar).toFixed(2)) : ((raw.radiation != null) ? Number(Number(raw.radiation).toFixed(2)) : null)),
        latitude: wLat,
        longitude: wLon,
        coords_display: wCoords
    };
}
window.formatWeatherReadingClient = formatWeatherReadingClient;

/**
 * Direct Client-Side Supabase Telemetry Fetcher (Zero-Delay Streaming)
 * Directly connects to Cloudflare/Supabase in Mumbai (~80ms), completely bypassing Vercel Lambda cold start!
 */
window.__inFlightBulkPromises = window.__inFlightBulkPromises || {};

async function fetchLiveBulk(forceNetwork = false) {
    const activeNode = (window.getActiveNode ? window.getActiveNode() : (window.__selectedNode || '1'));
    const isNode2 = (activeNode === '2');
    const cacheKey = STORAGE_KEYS.BULK + '_n' + activeNode;

    // 1. Instant Cache / INITIAL_DATA return (0ms First Paint)
    if (!forceNetwork) {
        if (apiCache.liveBulk && apiCache.liveBulk.time && (Date.now() - apiCache.liveBulk.time < 4000) && apiCache.liveBulk.node === activeNode) {
            return apiCache.liveBulk.data;
        }
        if (window.INITIAL_DATA && (String(window.INITIAL_DATA.node) === String(activeNode) || (!window.INITIAL_DATA.node && activeNode === '1')) && (window.INITIAL_DATA.aqi || window.INITIAL_DATA.weather)) {
            apiCache.liveBulk = { data: window.INITIAL_DATA, time: Date.now(), node: activeNode };
            apiCache.overviewBulk = { data: window.INITIAL_DATA, time: Date.now(), node: activeNode };
            const initAge = window.INITIAL_DATA.time ? (Date.now() - Number(window.INITIAL_DATA.time)) : 99999;
            if (initAge > 12000) {
                setTimeout(() => { fetchLiveBulk(true).catch(() => { }); }, 15);
            }
            return window.INITIAL_DATA;
        }
        const localCached = getLocalCache(cacheKey);
        const localStamp = localCached ? (localCached.fetchedAt || localCached.time || 0) : 0;
        if (localCached && (localCached.aqi || localCached.weather) && localStamp > 0 && (Date.now() - localStamp) < 30000) {
            apiCache.liveBulk = { data: localCached, time: localStamp, node: activeNode };
            apiCache.overviewBulk = { data: localCached, time: localStamp, node: activeNode };
            return localCached;
        }
    }

    // Deduplicate concurrent network fetches for the same node
    if (window.__inFlightBulkPromises[activeNode]) {
        return window.__inFlightBulkPromises[activeNode];
    }

    const networkPromise = (async () => {
        const cfg = getSbConfig(activeNode);
        if (!cfg.url || !cfg.key) {
            try {
                const cfgN2 = getSbConfig('2');
                const headersN2 = {
                    'apikey': cfgN2.key,
                    'Authorization': `Bearer ${cfgN2.key}`
                };
                const urlOtherWeather = `${cfgN2.url}/rest/v1/WEATHER_LIVE_NODE2?select=id,timestamp,created_at,uv_index,solar_radiation&order=id.desc&limit=60`;
                const resOw = await fetch(urlOtherWeather, { headers: headersN2, cache: 'no-cache' }).catch(() => null);
                const rawOw = (resOw && resOw.ok) ? await resOw.json().catch(() => []) : [];
                const owHist = Array.isArray(rawOw) ? rawOw.map(formatWeatherReadingClient).filter(Boolean) : [];
                const latestOw = owHist[0] || null;
                const latestUvSolar = latestOw ? {
                    timestamp: latestOw.timestamp || latestOw.created_at || null,
                    created_at: latestOw.created_at || latestOw.timestamp || null,
                    uv_index: latestOw.uv_index ?? null,
                    solar_radiation: latestOw.solar_radiation ?? null
                } : null;
                return {
                    aqi: null,
                    weather: latestUvSolar,
                    aqi_history: [],
                    weather_history: [],
                    other_weather_history: owHist,
                    today_rain: 0,
                    node: activeNode,
                    status: 'STANDBY',
                    time: Date.now()
                };
            } catch (e) {
                return {
                    aqi: null,
                    weather: null,
                    aqi_history: [],
                    weather_history: [],
                    other_weather_history: [],
                    today_rain: 0,
                    node: activeNode,
                    status: 'STANDBY',
                    time: Date.now()
                };
            }
        }
        const headers = {
            'apikey': cfg.key,
            'Authorization': `Bearer ${cfg.key}`
        };

        try {
            const now = new Date();
            const istOffsetMs = 5.5 * 3600 * 1000;
            const nowIst = new Date(now.getTime() + istOffsetMs);
            const midnightIst = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - istOffsetMs);
            const midnightIstIso = midnightIst.toISOString();

            const cfgN2 = getSbConfig('2');
            const headersN2 = {
                'apikey': cfgN2.key,
                'Authorization': `Bearer ${cfgN2.key}`
            };

            const isFieldStation = (activeNode === '2' || activeNode === '3' || activeNode === '4');
            const isNode3 = (activeNode === '3');
            const orderCol = isFieldStation ? 'id.desc' : 'created_at.desc.nullslast';
            const urlAqi = `${cfg.url}/rest/v1/${cfg.tableAqiLive}?order=${orderCol}&limit=60`;
            const urlWeather = `${cfg.url}/rest/v1/${cfg.tableWeatherLive}?select=*&order=${orderCol}&limit=60`;
            const urlOtherWeather = isNode3
                ? `${cfg.url}/rest/v1/WEATHER_LIVE_NODE3?select=*&order=id.desc&limit=60`
                : `${cfgN2.url}/rest/v1/WEATHER_LIVE_NODE2?select=*&order=id.desc&limit=60`;
            const urlTodayRain = !isFieldStation
                ? `${cfg.url}/rest/v1/${cfg.tableWeatherLive}?select=rain_gauge,created_at&created_at=gte.${encodeURIComponent(midnightIstIso)}&rain_gauge=gt.0&order=created_at.desc.nullslast&limit=500`
                : (isNode3
                    ? `${cfg.url}/rest/v1/WEATHER_LIVE_NODE3?select=rain_gauge,created_at&created_at=gte.${encodeURIComponent(midnightIstIso)}&rain_gauge=gt.0&order=id.desc&limit=500`
                    : `${cfgN2.url}/rest/v1/WEATHER_LIVE_NODE2?select=rain_gauge,timestamp&timestamp=gte.${encodeURIComponent(midnightIstIso)}&rain_gauge=gt.0&order=id.desc&limit=500`);

            const [resAqi, resWeather, resTodayRain, resOtherWeather, resN2UvSolar, resVis] = await Promise.all([
                fetch(urlAqi, { headers, cache: 'no-cache' }),
                fetch(urlWeather, { headers, cache: 'no-cache' }),
                urlTodayRain ? fetch(urlTodayRain, { headers: (isFieldStation && !isNode3) ? headersN2 : headers, cache: 'no-cache' }).catch(() => null) : Promise.resolve(null),
                fetch(urlOtherWeather, { headers: isNode3 ? headers : headersN2, cache: 'no-cache' }).catch(() => null),
                isNode3 ? fetch(`${cfgN2.url}/rest/v1/WEATHER_LIVE_NODE2?select=id,timestamp,uv_radiation,solar_radiation&order=id.desc&limit=60`, { headers: headersN2, cache: 'no-cache' }).catch(() => null) : Promise.resolve(null),
                cfg.tableVisibilityLive ? fetch(`${cfg.url}/rest/v1/${cfg.tableVisibilityLive}?select=*&order=id.desc&limit=60`, { headers, cache: 'no-cache' }).catch(() => null) : Promise.resolve(null)
            ]);

            if (!resAqi.ok || !resWeather.ok) {
                throw new Error(`Direct Supabase fetch non-200 status (${resAqi.status}, ${resWeather.status})`);
            }

            const [aqiRawList, weatherRawList, todayRainRawList, otherWeatherRawList, n2UvSolarRawList, visRawList] = await Promise.all([
                resAqi.json(),
                resWeather.json(),
                (resTodayRain && resTodayRain.ok) ? resTodayRain.json().catch(() => null) : Promise.resolve(null),
                (resOtherWeather && resOtherWeather.ok) ? resOtherWeather.json().catch(() => null) : Promise.resolve(null),
                (resN2UvSolar && resN2UvSolar.ok) ? resN2UvSolar.json().catch(() => null) : Promise.resolve(null),
                (resVis && resVis.ok) ? resVis.json().catch(() => []) : Promise.resolve([])
            ]);

            const aqiHist = Array.isArray(aqiRawList) ? aqiRawList.map(formatRawReadingClient).filter(Boolean) : [];
            const weatherHist = Array.isArray(weatherRawList) ? weatherRawList.map(formatWeatherReadingClient).filter(Boolean) : [];
            const otherWeatherHist = Array.isArray(otherWeatherRawList) ? otherWeatherRawList.map(formatWeatherReadingClient).filter(Boolean) : [];
            const n2UvSolarHist = Array.isArray(n2UvSolarRawList) ? n2UvSolarRawList.map(formatWeatherReadingClient).filter(Boolean) : [];
            const visHist = Array.isArray(visRawList) ? visRawList : [];

            const latestAqi = aqiHist[0] || null;
            let latestWeather = weatherHist[0] ? { ...weatherHist[0] } : null;
            let latestOtherWeather = otherWeatherHist[0] ? { ...otherWeatherHist[0] } : null;

            // Merge Pressure, UV Radiation, Solar Radiation from Node 2 WEATHER_LIVE_NODE2 only if fresh (<= 5 mins)
            const isOwFreshFb = (obj) => {
                const ms = obj ? Date.parse(obj.timestamp || obj.created_at || '') : NaN;
                return !isNaN(ms) && (Date.now() - ms) <= 300000 && (Date.now() - ms) >= -600000;
            };
            if (latestOtherWeather && isOwFreshFb(latestOtherWeather)) {
                if (!latestWeather) {
                    latestWeather = { ...latestOtherWeather };
                } else {
                    const mergeKeys = isFieldStation
                        ? ['pressure', 'uv_index', 'solar_radiation', 'wind_speed', 'wind_gust', 'wind_direction', 'rain_gauge', 'temperature', 'humidity']
                        : ['pressure', 'uv_index', 'solar_radiation'];
                    mergeKeys.forEach((ok) => {
                        if (latestWeather[ok] == null && latestOtherWeather[ok] != null) latestWeather[ok] = latestOtherWeather[ok];
                    });
                }
            } else {
                latestOtherWeather = null;
            }
            if (isNode3 && n2UvSolarHist.length > 0) {
                const latestN2Uv = n2UvSolarHist[0];
                if (isOwFreshFb(latestN2Uv)) {
                    if (!latestWeather) latestWeather = {};
                    latestWeather.uv_index = latestN2Uv.uv_index ?? null;
                    latestWeather.solar_radiation = latestN2Uv.solar_radiation ?? null;
                    if (!latestOtherWeather) latestOtherWeather = { ...latestN2Uv };
                    else {
                        latestOtherWeather.uv_index = latestN2Uv.uv_index ?? null;
                        latestOtherWeather.solar_radiation = latestN2Uv.solar_radiation ?? null;
                    }
                }
                otherWeatherHist.forEach((oItem, idx) => {
                    const uSrc = n2UvSolarHist[idx] || latestN2Uv;
                    oItem.uv_index = uSrc.uv_index ?? null;
                    oItem.solar_radiation = uSrc.solar_radiation ?? null;
                });
            }

            // If weather/soil row lacks ambient temp/humidity/wind/rain (Node 2 prefers AQI_LIVE_NODE2 temperature & humidity)
            if (latestAqi) {
                if (!latestWeather) {
                    latestWeather = { ...latestAqi };
                } else {
                    if ((isFieldStation || latestWeather.temperature == null) && latestAqi.temperature != null) latestWeather.temperature = latestAqi.temperature;
                    if ((isFieldStation || latestWeather.humidity == null) && latestAqi.humidity != null) latestWeather.humidity = latestAqi.humidity;
                    if (latestWeather.wind_speed == null && latestAqi.wind_speed != null) latestWeather.wind_speed = latestAqi.wind_speed;
                    if (latestWeather.wind_gust == null && latestAqi.wind_gust != null) latestWeather.wind_gust = latestAqi.wind_gust;
                    if (latestWeather.wind_direction == null && latestAqi.wind_direction != null) latestWeather.wind_direction = latestAqi.wind_direction;
                    if (latestWeather.rain_gauge == null && latestAqi.rain_gauge != null) latestWeather.rain_gauge = latestAqi.rain_gauge;
                }
            }

            // Resolve latest coordinates from Supabase records
            let lat = null;
            let lon = null;
            let coordsDisplay = null;

            for (const w of weatherHist) {
                if (w && w.latitude != null && w.longitude != null && !isNaN(Number(w.latitude)) && !isNaN(Number(w.longitude))) {
                    lat = Number(Number(w.latitude).toFixed(4));
                    lon = Number(Number(w.longitude).toFixed(4));
                    coordsDisplay = w.coords_display || (typeof formatCoordsDms === 'function' ? formatCoordsDms(lat, lon) : `${lat}° N, ${lon}° E`);
                    break;
                }
            }
            if (lat == null) {
                for (const a of aqiHist) {
                    if (a && a.latitude != null && a.longitude != null && !isNaN(Number(a.latitude)) && !isNaN(Number(a.longitude))) {
                        lat = Number(Number(a.latitude).toFixed(4));
                        lon = Number(Number(a.longitude).toFixed(4));
                        coordsDisplay = a.coords_display || (typeof formatCoordsDms === 'function' ? formatCoordsDms(lat, lon) : `${lat}° N, ${lon}° E`);
                        break;
                    }
                }
            }

            if (latestWeather) {
                if (latestWeather.latitude == null && lat != null) latestWeather.latitude = lat;
                if (latestWeather.longitude == null && lon != null) latestWeather.longitude = lon;
                if (!latestWeather.coords_display && coordsDisplay) latestWeather.coords_display = coordsDisplay;
            }
            if (latestAqi) {
                if (latestAqi.latitude == null && lat != null) latestAqi.latitude = lat;
                if (latestAqi.longitude == null && lon != null) latestAqi.longitude = lon;
                if (!latestAqi.coords_display && coordsDisplay) latestAqi.coords_display = coordsDisplay;
            }

            // Calculate today's rain sum, latest rain timestamp, & temperature range from readings
            let todayRainSum = 0.0;
            let lastRainMs = 0;
            const todayTemps = [];
            const recordRainTs = (tsRaw) => {
                if (!tsRaw) return;
                const dt = safeParseDate(parseToIstIso(tsRaw));
                if (dt && !isNaN(dt.getTime())) {
                    const ms = dt.getTime();
                    if (ms > lastRainMs && ms <= Date.now() + 300000) lastRainMs = ms;
                }
            };

            if (Array.isArray(todayRainRawList)) {
                todayRainRawList.forEach(r => {
                    const rg = r && r.rain_gauge != null ? Number(r.rain_gauge) : 0;
                    if (!isNaN(rg) && rg > 0) {
                        todayRainSum += rg;
                        recordRainTs(r.created_at || r.timestamp);
                    }
                });
            }

            weatherHist.forEach(w => {
                if (!w) return;
                const dt = safeParseDate(w.timestamp || w.created_at);
                if (dt && dt.getTime() >= midnightIst.getTime()) {
                    if (w.temperature != null && !isNaN(w.temperature)) {
                        todayTemps.push(Number(w.temperature));
                    }
                    if (!Array.isArray(todayRainRawList) && w.rain_gauge != null && Number(w.rain_gauge) > 0) {
                        todayRainSum += Number(w.rain_gauge);
                    }
                }
                if (w.rain_gauge != null && Number(w.rain_gauge) > 0) {
                    recordRainTs(w.timestamp || w.created_at);
                }
            });

            otherWeatherHist.forEach(ow => {
                if (ow && ow.rain_gauge != null && Number(ow.rain_gauge) > 0) {
                    if (isNode2) recordRainTs(ow.timestamp || ow.created_at);
                }
            });

            if (latestWeather && latestWeather.rain_gauge != null && Number(latestWeather.rain_gauge) > 0) {
                if (Number(latestWeather.rain_gauge) > todayRainSum) {
                    todayRainSum = Number(latestWeather.rain_gauge);
                }
                recordRainTs(latestWeather.timestamp || latestWeather.created_at);
            }

            const RAIN_HOLD_MS = 3600000;
            const bulkData = {
                node: activeNode,
                status: 'ONLINE',
                aqi: latestAqi,
                weather: latestWeather,
                aqi_history: aqiHist,
                weather_history: weatherHist,
                other_weather: latestOtherWeather,
                other_weather_history: otherWeatherHist,
                visibility: visHist[0] || null,
                visibility_history: visHist,
                history: aqiHist,
                today_rain_total: Number(todayRainSum.toFixed(2)),
                last_rain_at: lastRainMs > 0 ? new Date(lastRainMs).toISOString() : null,
                is_rain_active_1h: lastRainMs > 0 && (Date.now() - lastRainMs) <= RAIN_HOLD_MS,
                today_temp_min: todayTemps.length > 0 ? Number(Math.min(...todayTemps).toFixed(1)) : (latestWeather && latestWeather.temperature != null ? Number(latestWeather.temperature) : 28.0),
                today_temp_max: todayTemps.length > 0 ? Number(Math.max(...todayTemps).toFixed(1)) : (latestWeather && latestWeather.temperature != null ? Number(latestWeather.temperature) : 34.0),
                latitude: lat,
                longitude: lon,
                coords_display: coordsDisplay,
                time: Date.now(),
                fetchedAt: Date.now()
            };

            // Sync coordinates dynamically to navbar
            if (coordsDisplay) {
                const navCoords = document.getElementById('navbar-station-coords');
                const navCoordsMob = document.getElementById('navbar-station-coords-mobile');
                const mobSub = document.getElementById('mobile-station-subline');
                if (navCoords) { navCoords.innerText = coordsDisplay; navCoords.style.borderLeft = '1px solid #e2e8f0'; navCoords.style.display = 'inline-block'; }
                if (navCoordsMob) { navCoordsMob.innerText = coordsDisplay; navCoordsMob.style.borderLeft = 'none'; navCoordsMob.style.display = 'inline-block'; }
                if (mobSub) mobSub.style.display = 'flex';
            } else if (activeNode === '2') {
                const navCoords = document.getElementById('navbar-station-coords');
                const navCoordsMob = document.getElementById('navbar-station-coords-mobile');
                const mobSub = document.getElementById('mobile-station-subline');
                if (navCoords) { navCoords.innerText = ''; navCoords.style.display = 'none'; }
                if (navCoordsMob) { navCoordsMob.innerText = ''; navCoordsMob.style.display = 'none'; }
                if (mobSub) mobSub.style.display = 'none';
            }

            // Cache results locally
            apiCache.liveBulk = { data: bulkData, time: Date.now(), node: activeNode };
            apiCache.overviewBulk = { data: bulkData, time: Date.now(), node: activeNode };
            setLocalCache(cacheKey, bulkData);
            evaluateAndSyncLiveBadge(latestAqi || latestWeather);

            // Auto-push 1-minute visibility reading to Supabase VISIBILITY_LIVE_NODE* (throttled once per 60s)
            if (cfg.tableVisibilityLive && latestAqi && latestWeather && typeof calcKoschmiederVisibilityKm === 'function') {
                try {
                    const pushKey = `smartairnet_vis_push_n${activeNode}`;
                    const lastPush = Number(localStorage.getItem(pushKey) || 0);
                    if (!lastPush || (Date.now() - lastPush) >= 58000) {
                        const pm25 = latestAqi.pm2_5 ?? latestAqi.pm25 ?? latestAqi['pm2.5'];
                        const pm10 = latestAqi.pm10;
                        const no2 = latestAqi.no2;
                        const wHum = (latestWeather.humidity != null && (latestWeather.soil_humidity == null || Number(latestWeather.humidity) !== Number(latestWeather.soil_humidity))) ? latestWeather.humidity : null;
                        const hum = (activeNode === '2' || activeNode === '3') ? (latestAqi.humidity ?? wHum) : (wHum ?? latestAqi.humidity);
                        const press = latestWeather.pressure ?? latestWeather.barometric_pressure ?? (latestOtherWeather ? (latestOtherWeather.pressure ?? latestOtherWeather.barometric_pressure) : null);
                        const temp = latestWeather.temperature ?? latestAqi.temperature ?? null;
                        const rain = latestWeather.rain_gauge ?? latestWeather.rain ?? latestAqi.rain_gauge ?? null;
                        const wind = latestWeather.wind_speed ?? latestAqi.wind_speed ?? null;
                        const visKm = calcKoschmiederVisibilityKm(pm25, pm10, hum, no2, press, temp, rain, wind);
                        if (visKm !== null && Number.isFinite(visKm)) {
                            localStorage.setItem(pushKey, String(Date.now()));
                            const tsColName = (activeNode === '2') ? 'timestamp' : 'created_at';
                            const meta = getVisibilityStatusMeta(visKm);
                            const visRow = {
                                [tsColName]: new Date().toISOString(),
                                visibility_km: Number(visKm.toFixed(2)),
                                visibility_status: meta.label,
                                pm2_5: pm25 != null ? Number(Number(pm25).toFixed(3)) : null,
                                pm10: pm10 != null ? Number(Number(pm10).toFixed(3)) : null,
                                humidity: hum != null ? Number(Number(hum).toFixed(2)) : null,
                                no2: no2 != null ? Number(Number(no2).toFixed(3)) : null,
                                pressure: press != null ? Number(Number(press).toFixed(1)) : null,
                                temperature: temp != null ? Number(Number(temp).toFixed(2)) : null,
                                rain_gauge: rain != null ? Number(Number(rain).toFixed(2)) : null,
                                wind_speed: wind != null ? Number(Number(wind).toFixed(2)) : null
                            };
                            fetch(`${cfg.url}/rest/v1/${cfg.tableVisibilityLive}`, {
                                method: 'POST',
                                headers: { ...headers, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
                                body: JSON.stringify(visRow)
                            }).catch(() => {});
                        }
                    }
                } catch (e) {}
            }

            return bulkData;
        } catch (err) {
            console.warn('Direct Supabase fetch encountered error; falling back to telemetry endpoint:', err);
            try {
                const baseEndpoint = `telemetry.php?action=live_bulk&node=${activeNode}&limit=60&_t=${Date.now()}`;
                const fallbackUrl = (typeof window.getApiUrl === 'function')
                    ? window.getApiUrl(baseEndpoint)
                    : 'api/' + baseEndpoint;
                const fallbackRes = await fetch(fallbackUrl);
                if (!fallbackRes.ok) throw new Error('Fallback failed');
                const data = await fallbackRes.json();
                if (data && (data.aqi || data.weather)) {
                    if (data.coords_display) {
                        const navCoords = document.getElementById('navbar-station-coords');
                        const navCoordsMob = document.getElementById('navbar-station-coords-mobile');
                        const mobSub = document.getElementById('mobile-station-subline');
                        if (navCoords) { navCoords.innerText = data.coords_display; navCoords.style.borderLeft = '1px solid #e2e8f0'; navCoords.style.display = 'inline-block'; }
                        if (navCoordsMob) { navCoordsMob.innerText = data.coords_display; navCoordsMob.style.borderLeft = 'none'; navCoordsMob.style.display = 'inline-block'; }
                        if (mobSub) mobSub.style.display = 'flex';
                    } else if (activeNode === '2') {
                        const navCoords = document.getElementById('navbar-station-coords');
                        const navCoordsMob = document.getElementById('navbar-station-coords-mobile');
                        const mobSub = document.getElementById('mobile-station-subline');
                        if (navCoords) { navCoords.innerText = ''; navCoords.style.display = 'none'; }
                        if (navCoordsMob) { navCoordsMob.innerText = ''; navCoordsMob.style.display = 'none'; }
                        if (mobSub) mobSub.style.display = 'none';
                    }
                    apiCache.liveBulk = { data, time: Date.now(), node: activeNode };
                    apiCache.overviewBulk = { data, time: Date.now(), node: activeNode };
                    setLocalCache(cacheKey, data);
                    evaluateAndSyncLiveBadge(data.aqi || data.weather);
                    return data;
                }
            } catch (fbErr) {
                console.error('All live fetch paths failed:', fbErr);
            }
            return getLocalCache(cacheKey) || null;
        }
    })();

    window.__inFlightBulkPromises[activeNode] = networkPromise;
    try {
        return await networkPromise;
    } finally {
        if (window.__inFlightBulkPromises[activeNode] === networkPromise) {
            delete window.__inFlightBulkPromises[activeNode];
        }
    }
}
window.fetchLiveBulk = fetchLiveBulk;

async function fetchOverviewBulk(forceNetwork = false) {
    return fetchLiveBulk(forceNetwork);
}
window.fetchOverviewBulk = fetchOverviewBulk;

function parseDateParts(dateStr) {
    if (!dateStr) {
        const now = new Date();
        return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
    }
    const clean = String(dateStr).trim();
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(clean)) {
        const [y, m, d] = clean.split('-').map(Number);
        return [y, m, d];
    }
    if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(clean)) {
        const [d, m, y] = clean.split('-').map(Number);
        return [y, m, d];
    }
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(clean)) {
        const [d, m, y] = clean.split('/').map(Number);
        return [y, m, d];
    }
    if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(clean)) {
        const [y, m, d] = clean.split('/').map(Number);
        return [y, m, d];
    }
    const dt = new Date(clean);
    if (!isNaN(dt.getTime())) {
        return [dt.getFullYear(), dt.getMonth() + 1, dt.getDate()];
    }
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
}
window.parseDateParts = parseDateParts;

function normalizeDateToYmd(dateStr) {
    const [y, m, d] = parseDateParts(dateStr);
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
window.normalizeDateToYmd = normalizeDateToYmd;

async function fetchHistoryBulk(queryDate, days = 1, force = false, explicitNode = null) {
    const activeNode = explicitNode ? String(explicitNode) : (window.getActiveNode ? window.getActiveNode() : (window.__selectedNode || '1'));
    const isNode2 = (activeNode === '2');

    const normDate = normalizeDateToYmd(queryDate || new Date());
    const cacheKey = `${normDate}_${days}_n${activeNode}`;
    const storageKey = STORAGE_KEYS.HIST_PREFIX + cacheKey;
    const todayYmd = normalizeDateToYmd(new Date());
    const isToday = (normDate === todayYmd);
    const maxAge = (isToday && days === 1) ? 15000 : (days === 1 ? 60000 : 3600000);

    if (!force) {
        const cached = getLocalCache(storageKey);
        const hasOtherWeather = Array.isArray(cached?.other_weather) && cached.other_weather.length > 0;
        if (cached && (cached.aqi?.length || cached.weather?.length) && hasOtherWeather) {
            if (Date.now() - (cached.fetchedAt || 0) < maxAge) {
                return cached;
            }
            // Return stale cache immediately for 0ms First Paint, revalidate in background
            setTimeout(() => {
                fetchHistoryBulk(queryDate, days, true, explicitNode).catch(() => { });
            }, 15);
            return cached;
        }
    }

    const cfg = getSbConfig(activeNode);
    if (!cfg.url || !cfg.key) {
        try {
            const cfgN2 = getSbConfig('2');
            const headersN2 = {
                'apikey': cfgN2.key,
                'Authorization': `Bearer ${cfgN2.key}`
            };
            const lim = days > 1 ? Math.min(1500, Math.max(150, days * 35)) : 72;
            let filterN2 = '';
            if (normDate) {
                const [y, m, d] = parseDateParts(normDate);
                const targetUtc = Date.UTC(y, m - 1, d, 0, 0, 0) - (5.5 * 3600000);
                const startDate = new Date(targetUtc - (days > 1 ? (days * 86400000) : 86400000));
                const endDate = new Date(targetUtc + (2 * 86400000));
                const sIso = startDate.toISOString().split('T')[0];
                const eIso = endDate.toISOString().split('T')[0];
                filterN2 = `&timestamp=gte.${sIso}T00:00:00&timestamp=lt.${eIso}T00:00:00`;
            }
            const resOw = await fetch(`${cfgN2.url}/rest/v1/WEATHER_NODE2?select=timestamp,uv_index,solar_radiation&order=timestamp.desc&limit=${lim}${filterN2}`, { headers: headersN2 }).catch(() => null);
            let rawOw = (resOw && resOw.ok) ? await resOw.json().catch(() => []) : [];
            let owList = Array.isArray(rawOw) ? rawOw.map(formatWeatherReadingClient).filter(Boolean) : [];
            if (owList.length === 0) {
                const liveLimN2 = days > 1 ? 1500 : 1000;
                const fbRes = await fetch(`${cfgN2.url}/rest/v1/WEATHER_LIVE_NODE2?select=timestamp,uv_index,solar_radiation&order=timestamp.desc&limit=${liveLimN2}${filterN2}`, { headers: headersN2 }).catch(() => null);
                const fbJson = (fbRes && fbRes.ok) ? await fbRes.json().catch(() => []) : [];
                if (Array.isArray(fbJson) && fbJson.length > 0) {
                    owList = fbJson.map(formatWeatherReadingClient).filter(Boolean);
                }
            }
            return {
                aqi: [],
                weather: [],
                other_weather: owList,
                node: activeNode,
                status: 'STANDBY',
                fetchedAt: Date.now()
            };
        } catch (e) {
            return {
                aqi: [],
                weather: [],
                other_weather: [],
                node: activeNode,
                status: 'STANDBY',
                fetchedAt: Date.now()
            };
        }
    }
    const headers = {
        'apikey': cfg.key,
        'Authorization': `Bearer ${cfg.key}`
    };

    try {
        let filter = '';
        const lim = days > 1 ? Math.min(1500, Math.max(150, days * 35)) : 72;
        const isFieldStationHist = (activeNode === '2' || activeNode === '3' || activeNode === '4');
        const isNode3Hist = (activeNode === '3');
        const timeCol = isNode3Hist ? 'hour_bucket' : (isFieldStationHist ? 'timestamp' : 'timestamp_hour');
        if (normDate) {
            const [y, m, d] = parseDateParts(normDate);
            const targetUtc = Date.UTC(y, m - 1, d, 0, 0, 0) - (5.5 * 3600000);
            const startDate = new Date(targetUtc - (days > 1 ? (days * 86400000) : 86400000));
            const endDate = new Date(targetUtc + (2 * 86400000));
            const sIso = startDate.toISOString().split('T')[0];
            const eIso = endDate.toISOString().split('T')[0];
            filter = `&${timeCol}=gte.${sIso}T00:00:00&${timeCol}=lt.${eIso}T00:00:00`;
        }

        const cfgN2 = getSbConfig('2');
        const headersN2 = {
            'apikey': cfgN2.key,
            'Authorization': `Bearer ${cfgN2.key}`
        };
        const filterN2 = filter.replace(/timestamp_hour=/g, 'timestamp=').replace(/hour_bucket=/g, 'timestamp=');
        const filterN3Live = filter.replace(/hour_bucket=/g, 'created_at=');

        const urlAqi = `${cfg.url}/rest/v1/${cfg.tableAqiHist}?order=${timeCol}.desc&limit=${lim}${filter}`;
        const urlWeather = `${cfg.url}/rest/v1/${cfg.tableWeatherHist}?order=${timeCol}.desc&limit=${lim}${filter}`;
        const urlOtherWeatherHist = isNode3Hist
            ? `${cfg.url}/rest/v1/WEATHER_NODE3?select=*&order=hour_bucket.desc&limit=${lim}${filter}`
            : `${cfgN2.url}/rest/v1/WEATHER_NODE2?select=*&order=timestamp.desc&limit=${lim}${filterN2}`;

        const [resAqi, resWeather, resOtherWeather] = await Promise.all([
            fetch(urlAqi, { headers }),
            fetch(urlWeather, { headers }),
            fetch(urlOtherWeatherHist, { headers: isNode3Hist ? headers : headersN2 }).catch(() => null)
        ]);

        if (!resAqi.ok || !resWeather.ok) throw new Error('History fetch non-200');

        const [aqiRaw, weatherRaw, otherWeatherRaw] = await Promise.all([
            resAqi.json(),
            resWeather.json(),
            (resOtherWeather && resOtherWeather.ok) ? resOtherWeather.json().catch(() => []) : Promise.resolve([])
        ]);

        let aqiList = Array.isArray(aqiRaw) ? aqiRaw.map(formatRawReadingClient).filter(Boolean) : [];
        let weatherList = Array.isArray(weatherRaw) ? weatherRaw.map(formatWeatherReadingClient).filter(Boolean) : [];
        let otherWeatherList = Array.isArray(otherWeatherRaw) ? otherWeatherRaw.map(formatWeatherReadingClient).filter(Boolean) : [];

        const liveLimN2 = days > 1 ? 1500 : 1000;
        if (otherWeatherList.length === 0) {
            try {
                const fbOtherUrl = isNode3Hist
                    ? `${cfg.url}/rest/v1/WEATHER_LIVE_NODE3?select=*&order=created_at.desc&limit=${liveLimN2}${filterN3Live}`
                    : `${cfgN2.url}/rest/v1/WEATHER_LIVE_NODE2?select=*&order=timestamp.desc&limit=${liveLimN2}${filterN2}`;
                const fbOtherRes = await fetch(fbOtherUrl, { headers: isNode3Hist ? headers : headersN2 });
                if (fbOtherRes.ok) {
                    const fbOtherJson = await fbOtherRes.json();
                    if (Array.isArray(fbOtherJson) && fbOtherJson.length > 0) {
                        otherWeatherList = fbOtherJson.map(formatWeatherReadingClient).filter(Boolean);
                    }
                }
            } catch (e) { }
        }

        // For Node 2/3/4: If aqiList is empty (historical rollup table empty), fall back to live table
        if (isFieldStationHist && aqiList.length === 0) {
            try {
                const liveTsCol = isNode3Hist ? 'created_at' : 'timestamp';
                const liveFilter = isNode3Hist ? filterN3Live : filterN2;
                const fbAqiUrl = `${cfg.url}/rest/v1/${cfg.tableAqiLive}?order=${liveTsCol}.desc&limit=${liveLimN2}${liveFilter}`;
                const fbAqiRes = await fetch(fbAqiUrl, { headers });
                if (fbAqiRes.ok) {
                    const fbAqiJson = await fbAqiRes.json();
                    if (Array.isArray(fbAqiJson) && fbAqiJson.length > 0) {
                        aqiList = fbAqiJson.map(formatRawReadingClient).filter(Boolean);
                    }
                }
            } catch (e) { }
        }

        // For Node 2/3/4: If weatherList is empty (SOIL_NODE* historical table empty), fall back to full-window SOIL_LIVE_NODE*
        if (isFieldStationHist && weatherList.length === 0) {
            try {
                const liveTsCol = isNode3Hist ? 'created_at' : 'timestamp';
                const liveFilter = isNode3Hist ? filterN3Live : filterN2;
                const fbSoilUrl = `${cfg.url}/rest/v1/${cfg.tableWeatherLive}?order=${liveTsCol}.desc&limit=${liveLimN2}${liveFilter}`;
                const fbRes = await fetch(fbSoilUrl, { headers });
                if (fbRes.ok) {
                    const fbJson = await fbRes.json();
                    if (Array.isArray(fbJson) && fbJson.length > 0) {
                        weatherList = fbJson.map(formatWeatherReadingClient).filter(Boolean);
                    }
                }
            } catch (e) { }
        }

        if (isNode3Hist) {
            try {
                let n2UvRes = await fetch(`${cfgN2.url}/rest/v1/WEATHER_NODE2?select=timestamp,uv_radiation,solar_radiation&order=timestamp.desc&limit=${lim}${filterN2}`, { headers: headersN2 }).catch(() => null);
                let n2UvJson = (n2UvRes && n2UvRes.ok) ? await n2UvRes.json().catch(() => []) : [];
                if (!Array.isArray(n2UvJson) || n2UvJson.length === 0) {
                    n2UvRes = await fetch(`${cfgN2.url}/rest/v1/WEATHER_LIVE_NODE2?select=timestamp,uv_radiation,solar_radiation&order=timestamp.desc&limit=${liveLimN2}${filterN2}`, { headers: headersN2 }).catch(() => null);
                    n2UvJson = (n2UvRes && n2UvRes.ok) ? await n2UvRes.json().catch(() => []) : [];
                }
                const n2UvMap = {};
                (Array.isArray(n2UvJson) ? n2UvJson : []).map(formatWeatherReadingClient).filter(Boolean).forEach((u) => {
                    if (u.timestamp) {
                        const hk = u.timestamp.slice(0, 13);
                        if (!n2UvMap[hk]) n2UvMap[hk] = u;
                    }
                });
                otherWeatherList.forEach((oItem) => {
                    const hk = oItem.timestamp ? oItem.timestamp.slice(0, 13) : '';
                    if (hk && n2UvMap[hk]) {
                        oItem.uv_index = n2UvMap[hk].uv_index ?? null;
                        oItem.solar_radiation = n2UvMap[hk].solar_radiation ?? null;
                    } else {
                        oItem.uv_index = null;
                        oItem.solar_radiation = null;
                    }
                });
                Object.keys(n2UvMap).forEach((hk) => {
                    if (!otherWeatherList.some((ex) => ex.timestamp && ex.timestamp.slice(0, 13) === hk)) {
                        otherWeatherList.push({
                            timestamp: n2UvMap[hk].timestamp,
                            uv_index: n2UvMap[hk].uv_index ?? null,
                            solar_radiation: n2UvMap[hk].solar_radiation ?? null
                        });
                    }
                });
            } catch (e) { }
        }

        let visHistList = [];
        if (cfg.tableVisibilityHist) {
            try {
                let vRes = await fetch(`${cfg.url}/rest/v1/${cfg.tableVisibilityHist}?select=*&order=${timeCol}.desc&limit=${lim}${filter}`, { headers }).catch(() => null);
                let vJson = (vRes && vRes.ok) ? await vRes.json().catch(() => []) : [];
                if ((!Array.isArray(vJson) || vJson.length === 0) && cfg.tableVisibilityLive) {
                    const vLiveCol = (activeNode === '2') ? 'timestamp' : 'created_at';
                    const vLiveFilter = filter.replace(/timestamp_hour=|hour_bucket=|timestamp=/g, `${vLiveCol}=`);
                    vRes = await fetch(`${cfg.url}/rest/v1/${cfg.tableVisibilityLive}?select=*&order=${vLiveCol}.desc&limit=${liveLimN2}${vLiveFilter}`, { headers }).catch(() => null);
                    vJson = (vRes && vRes.ok) ? await vRes.json().catch(() => []) : [];
                }
                visHistList = (Array.isArray(vJson) ? vJson : []).map((vr) => ({
                    ...vr,
                    timestamp: parseToIstIso(vr.timestamp_hour || vr.hour_bucket || vr.created_at || vr.timestamp || null)
                }));
            } catch (e) { }
        }

        const payload = {
            node: activeNode,
            aqi: aqiList,
            weather: weatherList,
            other_weather: otherWeatherList,
            visibility: visHistList,
            fetchedAt: Date.now()
        };

        if (aqiList.length > 0 || weatherList.length > 0) {
            setLocalCache(storageKey, payload);
        }
        return payload;
    } catch (err) {
        console.warn('Direct Supabase history fetch failed; falling back to api/telemetry.php:', err);
        try {
            const baseEndpoint = `telemetry.php?action=history_bulk&node=${activeNode}&date=${normDate}&days=${days}&_t=${Date.now()}`;
            const fbUrl = (typeof window.getApiUrl === 'function') ? window.getApiUrl(baseEndpoint) : ('api/' + baseEndpoint);
            const fbRes = await fetch(fbUrl);
            if (fbRes.ok) {
                const fbData = await fbRes.json();
                const payload = {
                    node: activeNode,
                    aqi: fbData.aqi || [],
                    weather: fbData.weather || [],
                    other_weather: fbData.other_weather || [],
                    fetchedAt: Date.now()
                };
                if (payload.aqi.length > 0 || payload.weather.length > 0) {
                    setLocalCache(storageKey, payload);
                }
                return payload;
            }
        } catch (e) { }
        const fallbackCached = getLocalCache(storageKey);
        return fallbackCached || { node: activeNode, aqi: [], weather: [], fetchedAt: Date.now() };
    }
}
window.fetchHistoryBulk = fetchHistoryBulk;

async function fetchForecastData(force = false) {
    const activeNode = (window.getActiveNode ? window.getActiveNode() : (window.__selectedNode || '1'));

    // Node 2 has no predictive model active; strictly keep blank and never leak Node 1 forecast
    if (String(activeNode) === '2') {
        return {
            status: 'standby',
            node: '2',
            message: 'Forecast model in standby for Node 2. No forecasted values are generated or passed.',
            hourly: [],
            phases: [],
            hero: null
        };
    }

    // 1. Primary dynamic path: query dynamic backend with cache-busting to ensure server & Supabase parity
    try {
        const resp = await fetch(`api/telemetry.php?action=forecast&node=${activeNode}&v=${Date.now()}${force ? '&force=1' : ''}`, {
            cache: 'no-store'
        });
        if (resp.ok) {
            const data = await resp.json();
            if (data && data.hourly && data.hourly.length > 0) {
                window.__forecastCache = data;
                setLocalCache(STORAGE_KEYS.FORECAST, data);
                return data;
            }
        }
    } catch (e) {
        console.warn('Dynamic forecast fetch failed, attempting static file fallback:', e);
    }

    // 2. Secondary path: static forecast_data.json fallback
    try {
        const staticRes = await fetch('api/forecast_data.json?v=' + Date.now(), { cache: 'no-store' });
        if (staticRes.ok) {
            const payload = await staticRes.json();
            if (payload && payload.hourly && payload.hourly.length > 0) {
                const now = new Date();
                const currentHourStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0).getTime();
                const filtered = payload.hourly.filter(h => {
                    const dt = new Date(h.iso || '');
                    return isNaN(dt.getTime()) || dt.getTime() >= currentHourStart;
                });
                if (filtered.length > 0) payload.hourly = filtered;
                window.__forecastCache = payload;
                setLocalCache(STORAGE_KEYS.FORECAST, payload);
                return payload;
            }
        }
    } catch (err) {
        console.warn('Static forecast fetch failed; falling back to local cache:', err);
    }

    // 3. Offline fallback
    return window.__forecastCache || getLocalCache(STORAGE_KEYS.FORECAST) || null;
}
window.fetchForecastData = fetchForecastData;

async function getLiveAqi() {
    if (apiCache.aqiLive && (Date.now() - apiCache.lastFetchTime < CACHE_TTL)) {
        evaluateAndSyncLiveBadge(apiCache.aqiLive.data);
        return apiCache.aqiLive;
    }
    try {
        const bulk = await fetchLiveBulk(false);
        if (bulk && bulk.aqi) {
            const out = { data: bulk.aqi };
            apiCache.aqiLive = out;
            apiCache.lastFetchTime = Date.now();
            evaluateAndSyncLiveBadge(bulk.aqi);
            return out;
        }
    } catch (error) {
        console.error('Error fetching live AQI:', error);
    }
    evaluateAndSyncLiveBadge(null);
    return null;
}
window.getLiveAqi = getLiveAqi;

/**
 * Resolve whether overview rain animation should remain active for 1 hour (3,600,000 ms) after any rain_gauge > 0 reading.
 */
window.resolveRainHold1h = function (nodeId, w, bulkData) {
    const HOLD_MS = 3600000;
    const nowMs = Date.now();
    const nid = String(nodeId || '1') === '2' ? '2' : '1';
    const lsKey = `smartairnet_last_rain_ms_n${nid}`;
    let latestMs = 0;

    const considerTs = (tsRaw) => {
        if (!tsRaw) return;
        const dt = safeParseDate(tsRaw);
        if (dt && !isNaN(dt.getTime())) {
            const ms = dt.getTime();
            if (ms > latestMs && ms <= nowMs + 300000) latestMs = ms;
        }
    };

    try {
        const stored = Number(localStorage.getItem(lsKey) || 0);
        if (stored > 0 && stored <= nowMs + 300000 && (nowMs - stored) <= HOLD_MS) {
            latestMs = stored;
        }
    } catch (e) { }

    if (w && w.rain_gauge != null && Number(w.rain_gauge) > 0) {
        considerTs(w.timestamp || w.created_at);
        if (latestMs === 0) latestMs = nowMs;
    }

    if (bulkData) {
        if (bulkData.last_rain_at) considerTs(bulkData.last_rain_at);
        const histLists = [
            Array.isArray(bulkData.weather_history) ? bulkData.weather_history : [],
            nid === '2' && Array.isArray(bulkData.other_weather_history) ? bulkData.other_weather_history : []
        ];
        histLists.forEach(list => {
            list.forEach(item => {
                if (item && item.rain_gauge != null && Number(item.rain_gauge) > 0) {
                    considerTs(item.timestamp || item.created_at);
                }
            });
        });
    }

    const active = latestMs > 0 && (nowMs - latestMs) <= HOLD_MS;
    try {
        if (active) {
            localStorage.setItem(lsKey, String(latestMs));
        } else {
            localStorage.removeItem(lsKey);
        }
    } catch (e) { }

    return {
        active,
        remainingMs: active ? Math.max(0, HOLD_MS - (nowMs - latestMs)) : 0
    };
};

/**
 * Koschmieder atmospheric visibility estimate (km) for clear-to-hazy conditions.
 * Note: Overestimates visibility during active rain or dense fog.
 * Returns null if any of the five required parameters is missing or invalid.
 */
function calcKoschmiederVisibilityKm(pm25, pm10, humidity, no2, pressure = null, temperature = null, rain = null, windSpeed = null) {
    const toNum = (v) => {
        if (v === null || v === undefined || typeof v === 'boolean') return NaN;
        const s = String(v).trim();
        if (s === '' || s === '--') return NaN;
        const n = Number(s);
        return Number.isFinite(n) ? n : NaN;
    };
    const p25 = toNum(pm25);
    const p10 = toNum(pm10);
    const humRaw = toNum(humidity);
    const n2 = toNum(no2);
    if ([p25, p10, humRaw, n2].some(Number.isNaN)) {
        return null;
    }
    const hum = Math.max(0, Math.min(100, humRaw));
    const prRaw = toNum(pressure);
    const pr = (!Number.isNaN(prRaw) && prRaw > 0) ? prRaw : 1013.25;

    const cappedHum = Math.min(hum, 95);
    const humTermDenom = 1 - (cappedHum / 100);
    if (humTermDenom <= 0) {
        return null;
    }
    const coarseDust = Math.max(0, p10 - Math.max(0, p25));
    let betaExt =
        0.0114 * (pr / 1013.25) +
        0.0035 * (1 / humTermDenom) * Math.max(0, p25) +
        0.0006 * coarseDust +
        0.000175 * Math.max(0, n2);

    const rainVal = toNum(rain);
    if (!Number.isNaN(rainVal) && rainVal > 0) {
        betaExt += 0.25 * Math.pow(rainVal, 0.63);
    }

    const tempVal = toNum(temperature);
    if (!Number.isNaN(tempVal) && hum >= 85) {
        const rhSafe = Math.max(1, Math.min(100, hum));
        const gamma = (17.27 * tempVal) / (237.7 + tempVal) + Math.log(rhSafe / 100);
        const dewPoint = (237.7 * gamma) / (17.27 - gamma);
        const spread = Math.max(0, tempVal - dewPoint);
        if (spread < 2.5) {
            const fogWeight = Math.pow((2.5 - spread) / 2.5, 2) * ((hum - 85) / 15);
            betaExt += 0.65 * fogWeight;
        }
    }

    const windVal = toNum(windSpeed);
    if (!Number.isNaN(windVal) && windVal < 1.5 && hum >= 85) {
        betaExt += 0.15 * ((1.5 - Math.max(0, windVal)) / 1.5);
    }

    if (!Number.isFinite(betaExt) || betaExt <= 0) {
        return null;
    }
    const visKm = 3.912 / betaExt;
    return Number.isFinite(visKm) && visKm > 0 ? visKm : null;
}
window.calcKoschmiederVisibilityKm = calcKoschmiederVisibilityKm;

function getVisibilityStatusMeta(visKm) {
    if (visKm === null || visKm === undefined || !Number.isFinite(Number(visKm))) {
        return { label: 'Awaiting data', pct: 50 };
    }
    const v = Number(visKm);
    let label = 'Poor';
    if (v >= 10) label = 'Clear';
    else if (v >= 5) label = 'Good';
    else if (v >= 2) label = 'Moderate Haze';
    const pct = Math.max(5, Math.min(95, Math.round((v / 25) * 100)));
    return { label, pct };
}
window.getVisibilityStatusMeta = getVisibilityStatusMeta;

function resolveWeatherRowVisibilityKm(row, opts = {}) {
    if (!row || typeof row !== 'object') return null;
    const {
        aqiHist = [],
        otherWeatherHist = [],
        allowOtherWeatherFallback = true,
        maxMatchDiffMs = 7200000
    } = opts;

    const pickNum = (obj, keys) => {
        if (!obj || typeof obj !== 'object') return null;
        for (const k of keys) {
            const v = obj[k];
            if (v !== null && v !== undefined && typeof v !== 'boolean') {
                const s = String(v).trim();
                if (s !== '' && s !== '--') {
                    const n = Number(s);
                    if (Number.isFinite(n)) return n;
                }
            }
        }
        return null;
    };

    const parseMs = (item) => {
        if (!item) return 0;
        const ts = item.timestamp || item.created_at;
        if (!ts) return 0;
        const d = (typeof safeParseDate === 'function') ? safeParseDate(parseToIstIso(ts)) : new Date(ts);
        return (d && !isNaN(d.getTime())) ? d.getTime() : 0;
    };

    const rowMs = parseMs(row);
    const findNearest = (list) => {
        if (!Array.isArray(list) || list.length === 0 || !rowMs) return null;
        let best = null;
        let bestDiff = Infinity;
        for (const item of list) {
            const ims = parseMs(item);
            if (!ims) continue;
            const diff = Math.abs(rowMs - ims);
            if (diff <= maxMatchDiffMs && diff < bestDiff) {
                bestDiff = diff;
                best = item;
            }
        }
        return best;
    };

    const nearAqi = findNearest(aqiHist);
    const pm25 = pickNum(row, ['pm2_5', 'pm25', 'pm2.5']) ?? pickNum(nearAqi, ['pm2_5', 'pm25', 'pm2.5']);
    const pm10 = pickNum(row, ['pm10']) ?? pickNum(nearAqi, ['pm10']);
    const no2 = pickNum(row, ['no2']) ?? pickNum(nearAqi, ['no2']);

    let rowHum = null;
    const rawRowHum = pickNum(row, ['humidity']);
    if (rawRowHum !== null) {
        const rawSoilHum = pickNum(row, ['soil_humidity']);
        if (rawSoilHum === null || rawRowHum !== rawSoilHum) {
            rowHum = rawRowHum;
        }
    }
    const humidity = rowHum ?? pickNum(nearAqi, ['humidity']);

    const nearOther = allowOtherWeatherFallback ? findNearest(otherWeatherHist) : null;
    let pressure = pickNum(row, ['pressure', 'barometric_pressure']);
    if (pressure === null && nearOther) {
        pressure = pickNum(nearOther, ['pressure', 'barometric_pressure']);
    }
    const temperature = pickNum(row, ['temperature']) ?? pickNum(nearAqi, ['temperature']);
    const rain = pickNum(row, ['rain_gauge', 'rain']) ?? pickNum(nearAqi, ['rain_gauge', 'rain']);
    const windSpeed = pickNum(row, ['wind_speed']) ?? pickNum(nearAqi, ['wind_speed']);

    return calcKoschmiederVisibilityKm(pm25, pm10, humidity, no2, pressure, temperature, rain, windSpeed);
}
window.resolveWeatherRowVisibilityKm = resolveWeatherRowVisibilityKm;

function updateVisibilityCardUI(aqiData, w, bulkData, isNode2 = false) {
    const valEl = document.getElementById('card-visibility-val');
    const noteEl = document.getElementById('visibility-note-status');
    const dotEl = document.getElementById('visibility-slider-dot');
    if (!valEl && !noteEl && !dotEl) return;

    const isFreshMs = (ts) => {
        const ms = Date.parse(ts || '');
        return !isNaN(ms) && (Date.now() - ms) <= 300000 && (Date.now() - ms) >= -600000;
    };
    let visKm = null;
    const isAqiLive = aqiData && isFreshMs(aqiData.timestamp || aqiData.created_at);
    const isWLive   = w && isFreshMs(w.timestamp || w.created_at);
    if (isAqiLive && isWLive) {
        const pm25 = aqiData.pm2_5 ?? aqiData.pm25 ?? aqiData['pm2.5'];
        const pm10 = aqiData.pm10;
        const no2 = aqiData.no2;
        const wHum = (w.humidity != null && (w.soil_humidity == null || Number(w.humidity) !== Number(w.soil_humidity)))
            ? w.humidity
            : null;
        const hum = isNode2
            ? ((aqiData.humidity != null && aqiData.humidity !== '') ? aqiData.humidity : wHum)
            : (wHum !== null ? wHum : aqiData.humidity);
        const ow = (bulkData && bulkData.other_weather) ? bulkData.other_weather : null;
        const isOwFresh = ow && isFreshMs(ow.timestamp || ow.created_at);
        const press = w.pressure ?? w.barometric_pressure ?? (isOwFresh ? (ow.pressure ?? ow.barometric_pressure) : null);
        const temp = w.temperature ?? aqiData.temperature ?? null;
        const rain = w.rain_gauge ?? w.rain ?? aqiData.rain_gauge ?? null;
        const windSpd = w.wind_speed ?? aqiData.wind_speed ?? null;
        visKm = calcKoschmiederVisibilityKm(pm25, pm10, hum, no2, press, temp, rain, windSpd);
    }
    if (visKm === null && bulkData && bulkData.visibility && bulkData.visibility.visibility_km != null && isFreshMs(bulkData.visibility.timestamp || bulkData.visibility.created_at)) {
        const storedVis = Number(bulkData.visibility.visibility_km);
        if (Number.isFinite(storedVis) && storedVis > 0) visKm = storedVis;
    }

    const meta = getVisibilityStatusMeta(visKm);
    if (valEl) valEl.innerText = (visKm !== null && Number.isFinite(visKm)) ? `${visKm.toFixed(1)} km` : '--';
    if (noteEl) noteEl.innerText = meta.label;
    if (dotEl) {
        dotEl.style.display = '';
        dotEl.style.left = `${meta.pct}%`;
    }
}
window.updateVisibilityCardUI = updateVisibilityCardUI;

// Ensure initial sync and icons
document.addEventListener("DOMContentLoaded", () => {
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
    if (window.INITIAL_DATA && (window.INITIAL_DATA.aqi || window.INITIAL_DATA.weather)) {
        evaluateAndSyncLiveBadge(window.INITIAL_DATA.aqi || window.INITIAL_DATA.weather);
    } else {
        getLiveAqi();
    }
    // Background status sync every 30s to keep header status accurate on all pages
    setInterval(() => {
        if (!document.hidden && window.__currentPage !== 'overview' && window.__currentPage !== 'live') {
            getLiveAqi();
        }
    }, 30000);
});
