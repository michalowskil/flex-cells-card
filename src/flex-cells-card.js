import { LitElement, html, css, nothing, svg } from 'lit';
import { t } from './localize/localize.js';
import './flex-cells-card-editor.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { live } from 'lit/directives/live.js';
import {
  ensureHomeAssistantRegistryData,
  metadataPathNeedsRegistry,
  resolveEntityRegistryMeta,
} from './ha-registry-utils.js';

const SORT_LOCALE_OPTS = { numeric: true, sensitivity: 'base' };
const RELATIVE_NOW_TOLERANCE_MS = 2000;


const UNAVAILABLE = 'unavailable';
const UNKNOWN = 'unknown';
const OFF = 'off';

const STATE_COLORED_DOMAIN = new Set(['alarm_control_panel','alert','automation','binary_sensor','calendar','camera','climate','cover','device_tracker','fan','group','humidifier','input_boolean','lawn_mower','light','lock','media_player','person','plant','remote','schedule','script','siren','sun','switch','timer','update','vacuum','valve','water_heater']);

const CLIMATE_HVAC_ACTION_TO_MODE = { cooling: 'cool', defrosting: 'heat', drying: 'dry', fan: 'fan_only', heating: 'heat', idle: 'off', off: 'off', preheating: 'heat' };

const batteryStateColorProperty = (state) => { const value = Number(state); if (Number.isNaN(value)) return undefined; if (value >= 70) return '--state-sensor-battery-high-color'; if (value >= 30) return '--state-sensor-battery-medium-color'; return '--state-sensor-battery-low-color'; };

const computeCssVariable = (props) => { if (Array.isArray(props)) { return props.slice().reverse().reduce((str, variable) => 'var(' + variable + (str ? ', ' + str : '') + ')', undefined); } return 'var(' + props + ')'; };

const slugify = (value, delimiter = '_') => { if (value === undefined || value === null) return 'unknown'; const slug = String(value).toLowerCase().replace(/\\s+/g, delimiter).replace(/[^a-z0-9_]+/g, delimiter).replace(new RegExp(delimiter + '+', 'g'), delimiter).replace(new RegExp('^' + delimiter + '|' + delimiter + '$', 'g'), ''); return slug || 'unknown'; };

const computeDomain = (entityId) => entityId.split('.')[0];

const computeGroupDomain = (stateObj) => { const entityIds = (stateObj?.attributes?.entity_id) || []; const uniqueDomains = [...new Set(entityIds.map((id) => computeDomain(id)))]; return uniqueDomains.length === 1 ? uniqueDomains[0] : undefined; };

const isUnavailableState = (state) => state === UNAVAILABLE || state === UNKNOWN;

const DEFAULT_AUTO_ENTITY_TEMPLATE = {
  header: [],
  cells: [
    { type: 'entity', value: '@entity', entity_display: 'icon', align: 'center' },
    { type: 'string', value: '@friendly_name', align: 'left' },
    { type: 'entity', value: '@entity', use_entity_unit: true },
  ],
};

const deepClone = (obj) => {
  try { return structuredClone(obj); } catch (_e) { /* fallback */ }
  return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
};

const stateActive = (stateObj, state) => { const domain = computeDomain(stateObj.entity_id); const compareState = state !== undefined ? state : stateObj?.state; if (['button','event','input_button','scene'].includes(domain)) return compareState !== UNAVAILABLE; if (isUnavailableState(compareState)) return false; if (compareState === OFF && domain !== 'alert') return false; switch (domain) { case 'alarm_control_panel': return compareState !== 'disarmed'; case 'alert': return compareState !== 'idle'; case 'cover': return compareState !== 'closed'; case 'device_tracker': case 'person': return compareState !== 'not_home'; case 'lawn_mower': return ['mowing','error'].includes(compareState); case 'lock': return compareState !== 'locked'; case 'media_player': return compareState !== 'standby'; case 'vacuum': return !['idle','docked','paused'].includes(compareState); case 'valve': return compareState !== 'closed'; case 'plant': return compareState === 'problem'; case 'group': return ['on','home','open','locked','problem'].includes(compareState); case 'timer': return compareState === 'active'; case 'camera': return compareState === 'streaming'; default: return true; } };

const domainColorProperties = (domain, deviceClass, state, active) => { const properties = []; const stateKey = slugify(state, '_'); const activeKey = active ? 'active' : 'inactive'; if (deviceClass) properties.push('--state-' + domain + '-' + deviceClass + '-' + stateKey + '-color'); properties.push('--state-' + domain + '-' + stateKey + '-color'); properties.push('--state-' + domain + '-' + activeKey + '-color'); properties.push('--state-' + activeKey + '-color'); return properties; };

const domainStateColorProperties = (domain, stateObj, state) => domainColorProperties(domain, stateObj.attributes?.device_class, state !== undefined ? state : stateObj.state, stateActive(stateObj, state));

const stateColorProperties = (stateObj, state) => { const compareState = state !== undefined ? state : stateObj?.state; const domain = computeDomain(stateObj.entity_id); const deviceClass = stateObj.attributes?.device_class; if (domain === 'sensor' && deviceClass === 'battery') { const property = batteryStateColorProperty(compareState); if (property) return [property]; } if (domain === 'group') { const groupDomain = computeGroupDomain(stateObj); if (groupDomain && STATE_COLORED_DOMAIN.has(groupDomain)) { return domainStateColorProperties(groupDomain, stateObj, state); } } if (STATE_COLORED_DOMAIN.has(domain)) { return domainStateColorProperties(domain, stateObj, state); } return undefined; };

const stateColorCss = (stateObj, state) => { const compareState = state !== undefined ? state : stateObj?.state; if (compareState === UNAVAILABLE) return 'var(--state-unavailable-color)'; const properties = stateColorProperties(stateObj, state); return properties ? computeCssVariable(properties) : undefined; };

const stateColorBrightness = (stateObj) => { const brightness = stateObj?.attributes?.brightness; if (typeof brightness === 'number' && computeDomain(stateObj.entity_id) !== 'plant') { return 'brightness(' + ((brightness + 245) / 5) + '%)'; } return ''; };

const CHART_DEFAULT_HOURS = 24;
const CHART_DEFAULT_HEIGHT = 28;
const CHART_FRESH_MS = 20000;
const CHART_OVERLAP_MS = 60000;

const chartCache = new Map();
let chartFlushTimer = 0;
const chartFlushQueue = [];

const chartClampHours = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return CHART_DEFAULT_HOURS;
  return n;
};

const chartClampHeight = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return CHART_DEFAULT_HEIGHT;
  return n;
};

const chartAttrPath = (raw) => {
  if (raw === undefined || raw === null) return '';
  let text = String(raw).trim();
  if (!text || text === 'attributes') return '';
  if (text.startsWith('attributes.')) text = text.slice('attributes.'.length).trim();
  return text;
};

const chartSeriesKey = (entityId, attrPath = '') => {
  const attr = chartAttrPath(attrPath);
  return attr ? `${entityId}\0${attr}` : entityId;
};

const chartEntry = (entityId, attrPath = '') => {
  const attr = chartAttrPath(attrPath);
  const key = chartSeriesKey(entityId, attr);
  let entry = chartCache.get(key);
  if (!entry) {
    entry = {
      key,
      entityId,
      attr,
      points: [],
      from: null,
      until: null,
      pending: false,
      alone: false,
      error: null,
      retryAt: 0,
      rev: 0,
      listeners: new Map(),
    };
    chartCache.set(key, entry);
  }
  return entry;
};

const chartReadTime = (raw) => {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw < 1e12 ? raw * 1000 : raw;
  if (typeof raw === 'string' && raw) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
    const n = Number(raw);
    if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n;
  }
  return NaN;
};

const chartTimeMs = (item, preferUpdated = false) => {
  if (!item || (typeof item !== 'object' && !Array.isArray(item))) return NaN;
  const candidates = Array.isArray(item)
    ? (preferUpdated ? [item[1], item[2]] : [item[2], item[1]])
    : (preferUpdated
      ? [item.lu, item.last_updated, item.last_updated_ts, item.lc, item.last_changed, item.last_changed_ts]
      : [item.lc, item.last_changed, item.last_changed_ts, item.lu, item.last_updated, item.last_updated_ts]);
  for (let i = 0; i < candidates.length; i += 1) {
    const t = chartReadTime(candidates[i]);
    if (Number.isFinite(t) && t > 0) return t;
  }
  return NaN;
};

const chartStateRaw = (item) => {
  if (Array.isArray(item)) return item[0];
  return item?.s ?? item?.state;
};

const chartAttrsRaw = (item) => {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  return item.a ?? item.attributes ?? null;
};

const chartReadAttr = (attrs, attrPath) => {
  if (!attrs || typeof attrs !== 'object' || !attrPath) return undefined;
  if (Object.prototype.hasOwnProperty.call(attrs, attrPath)) return attrs[attrPath];
  const parts = attrPath.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur = attrs;
  for (let i = 0; i < parts.length; i += 1) {
    const raw = parts[i];
    const k = (Array.isArray(cur) && /^\d+$/.test(raw)) ? Number(raw) : raw;
    if (cur == null || typeof cur !== 'object' || !(k in cur)) return undefined;
    cur = cur[k];
  }
  return cur;
};

const chartItemRawValue = (item, attrPath = '') => {
  if (!attrPath) return chartStateRaw(item);
  return chartReadAttr(chartAttrsRaw(item), attrPath);
};

const chartNumber = (raw) => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (raw === undefined || raw === null) return NaN;
  const text = String(raw).trim().replace(',', '.');
  if (!text || text === 'unavailable' || text === 'unknown' || text === 'none' || text === 'null') return NaN;
  const n = Number(text);
  if (Number.isFinite(n)) return n;
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return NaN;
  const extracted = Number(match[0]);
  return Number.isFinite(extracted) ? extracted : NaN;
};

const chartLowerBound = (points, time) => {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

const chartMerge = (base, extra) => {
  if (!extra.length) return base;
  if (!base.length) return extra;
  const out = new Array(base.length + extra.length);
  let i = 0;
  let j = 0;
  let k = 0;
  while (i < base.length && j < extra.length) {
    const dt = base[i].t - extra[j].t;
    if (dt < 0) out[k++] = base[i++];
    else if (dt > 0) out[k++] = extra[j++];
    else {
      out[k++] = extra[j];
      i += 1;
      j += 1;
    }
  }
  while (i < base.length) out[k++] = base[i++];
  while (j < extra.length) out[k++] = extra[j++];
  out.length = k;
  return out;
};

const chartMaxHours = (entry) => {
  let hours = 0;
  for (const value of entry.listeners.values()) {
    if (value > hours) hours = value;
  }
  return hours || CHART_DEFAULT_HOURS;
};

const chartTrim = (entry, now) => {
  if (!entry.listeners.size || !entry.points.length) return;
  const windowStart = now - chartMaxHours(entry) * 3600000;
  const idx = chartLowerBound(entry.points, windowStart);
  const keep = idx > 0 ? idx - 1 : 0;
  if (keep > 0) entry.points = entry.points.slice(keep);
  if (entry.from != null && entry.from < windowStart) entry.from = windowStart;
};

const chartNotify = (key) => {
  const entry = chartCache.get(key);
  if (!entry) return;
  for (const host of entry.listeners.keys()) {
    try { host.requestUpdate(); } catch (_e) { /* detached */ }
  }
};

const chartParseList = (list, attrPath = '') => {
  if (!Array.isArray(list)) return [];
  const attr = chartAttrPath(attrPath);
  const preferUpdated = !!attr;
  const points = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    const t = chartTimeMs(item, preferUpdated);
    if (!Number.isFinite(t)) continue;
    const v = chartNumber(chartItemRawValue(item, attr));
    points.push(Number.isFinite(v) ? { t, v } : { t, gap: true });
  }
  if (points.length > 1) points.sort((a, b) => a.t - b.t);
  const deduped = [];
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    const prev = deduped[deduped.length - 1];
    if (prev && prev.t === point.t) {
      if (point.gap) {
        delete prev.v;
        prev.gap = true;
      } else {
        delete prev.gap;
        prev.v = point.v;
      }
    } else deduped.push(point);
  }
  if (!attr || deduped.length <= 1) return deduped;
  const collapsed = [deduped[0]];
  for (let i = 1; i < deduped.length; i += 1) {
    const point = deduped[i];
    const prev = collapsed[collapsed.length - 1];
    const sameGap = !!prev.gap && !!point.gap;
    const sameVal = !prev.gap && !point.gap && prev.v === point.v;
    if (sameGap || sameVal) continue;
    collapsed.push(point);
  }
  return collapsed;
};

const chartApplyFetch = (entry, start, end, points) => {
  const prev = entry.points;
  entry.points = chartMerge(prev, points);
  const now = Date.now();
  const coveredEnd = now - end < 5000 ? now : end;
  entry.from = entry.from == null ? start : Math.min(entry.from, start);
  entry.until = entry.until == null ? coveredEnd : Math.max(entry.until, coveredEnd);
  entry.error = null;
  entry.retryAt = 0;
  chartTrim(entry, now);
  const next = entry.points;
  let changed = next.length !== prev.length;
  if (!changed) {
    for (let i = 0; i < next.length; i += 1) {
      if (next[i].t !== prev[i].t || next[i].v !== prev[i].v || !!next[i].gap !== !!prev[i].gap) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) {
    entry.points = prev;
    return false;
  }
  entry.rev = (entry.rev || 0) + 1;
  return true;
};

const chartPlan = (entry, hours, now) => {
  if (entry.retryAt && now < entry.retryAt) return null;
  const windowStart = now - hours * 3600000;
  if (entry.from == null || entry.until == null) return { start: windowStart, end: now };
  if (entry.from > windowStart + 1000) return { start: windowStart, end: Math.min(entry.from + 1000, now) };
  if (entry.until < now - CHART_FRESH_MS) {
    return { start: Math.max(windowStart, entry.until - CHART_OVERLAP_MS), end: now };
  }
  return null;
};

const chartQueueFetch = (entry, hass) => {
  if (!entry || entry.pending) return;
  if (!hass?.callWS) return;
  if (!chartPlan(entry, chartMaxHours(entry), Date.now())) return;
  entry.pending = true;
  chartFlushQueue.push({
    key: entry.key,
    entityId: entry.entityId,
    attr: entry.attr,
    hass,
    alone: !!entry.alone,
  });
  entry.alone = false;
  if (chartFlushTimer) return;
  chartFlushTimer = setTimeout(chartFlush, 40);
};

const chartFinishJob = (entry, hass, failed, changed) => {
  entry.pending = false;
  if (failed) {
    entry.error = failed?.message || 'history';
    entry.retryAt = Date.now() + 30000;
  }
  if (failed || changed) chartNotify(entry.key);
  if (hass && entry.listeners.size) chartQueueFetch(entry, hass);
};

async function chartFlush() {
  chartFlushTimer = 0;
  const batch = chartFlushQueue.splice(0, chartFlushQueue.length);
  if (!batch.length) return;
  const groups = new Map();
  const seen = new Set();
  for (let i = 0; i < batch.length; i += 1) {
    const job = batch[i];
    if (seen.has(job.key)) continue;
    seen.add(job.key);
    const entry = chartEntry(job.entityId, job.attr);
    const plan = chartPlan(entry, chartMaxHours(entry), Date.now());
    if (!plan) {
      entry.pending = false;
      continue;
    }
    const withAttrs = !!job.attr;
    const mode = withAttrs ? 'attr' : 'state';
    const key = job.alone
      ? `solo:${mode}:${job.entityId}`
      : `${mode}:${Math.floor(plan.start / 60000)}:${Math.floor(plan.end / 60000)}`;
    let group = groups.get(key);
    if (!group) {
      group = { start: plan.start, end: plan.end, hass: job.hass, alone: !!job.alone, withAttrs, jobs: [] };
      groups.set(key, group);
    }
    group.start = Math.min(group.start, plan.start);
    group.end = Math.max(group.end, plan.end);
    if (!group.hass && job.hass) group.hass = job.hass;
    group.jobs.push({ key: job.key, entityId: job.entityId, attr: job.attr, hass: job.hass, start: plan.start, end: plan.end });
  }

  await Promise.all([...groups.values()].map(async (group) => {
    const ids = [...new Set(group.jobs.map((job) => job.entityId))];
    let result = null;
    let failed = null;
    try {
      if (!group.hass?.callWS) throw new Error('history');
      result = await group.hass.callWS({
        type: 'history/history_during_period',
        start_time: new Date(group.start).toISOString(),
        end_time: new Date(group.end).toISOString(),
        entity_ids: ids,
        include_start_time_state: true,
        significant_changes_only: !group.withAttrs,
        minimal_response: !group.withAttrs,
        no_attributes: !group.withAttrs,
      });
    } catch (err) {
      failed = err || new Error('history');
    }
    if (failed && !group.alone && ids.length > 1) {
      for (let i = 0; i < group.jobs.length; i += 1) {
        const job = group.jobs[i];
        const entry = chartEntry(job.entityId, job.attr);
        entry.pending = false;
        entry.alone = true;
        chartQueueFetch(entry, job.hass || group.hass);
      }
      return;
    }
    for (let i = 0; i < group.jobs.length; i += 1) {
      const job = group.jobs[i];
      const entry = chartEntry(job.entityId, job.attr);
      if (!failed) {
        const list = result && typeof result === 'object' ? result[job.entityId] : null;
        const changed = chartApplyFetch(entry, group.start, group.end, chartParseList(Array.isArray(list) ? list : [], job.attr));
        chartFinishJob(entry, job.hass || group.hass, failed, changed);
      } else {
        chartFinishJob(entry, job.hass || group.hass, failed, false);
      }
    }
  }));
}

const chartWatch = (entityId, attrPath, host, hours, hass) => {
  const entry = chartEntry(entityId, attrPath);
  entry.listeners.set(host, hours);
  chartQueueFetch(entry, hass);
};

const chartUnwatch = (key, host) => {
  const entry = chartCache.get(key);
  if (!entry) return;
  entry.listeners.delete(host);
};

const chartNoteLive = (entityId, attrPath, stateObj) => {
  if (!stateObj) return;
  const attr = chartAttrPath(attrPath);
  const key = chartSeriesKey(entityId, attr);
  const entry = chartCache.get(key);
  if (!entry || entry.until == null) return;
  const raw = attr ? chartReadAttr(stateObj.attributes, attr) : stateObj.state;
  const v = chartNumber(raw);
  const points = entry.points;
  const last = points.length ? points[points.length - 1] : null;
  let t = chartTimeMs(stateObj, !!attr);
  if (!Number.isFinite(t)) {
    if (last && ((Number.isFinite(v) && last.v === v && !last.gap) || (!Number.isFinite(v) && last.gap))) return;
    t = Date.now();
  }
  if (last && t < last.t) return;
  if (attr && last && t > last.t) {
    if ((Number.isFinite(v) && !last.gap && last.v === v) || (!Number.isFinite(v) && last.gap)) return;
  }
  if (!Number.isFinite(v)) {
    if (last && last.gap && t === last.t) return;
    if (last && t === last.t) {
      delete last.v;
      last.gap = true;
      entry.rev = (entry.rev || 0) + 1;
      return;
    }
    points.push({ t, gap: true });
  } else if (last && t === last.t) {
    if (last.v === v && !last.gap) return;
    delete last.gap;
    last.v = v;
    entry.rev = (entry.rev || 0) + 1;
    return;
  } else {
    points.push({ t, v });
  }
  chartTrim(entry, Date.now());
  entry.rev = (entry.rev || 0) + 1;
};

const chartSeriesCache = new Map();

const chartRemember = (map, key, value) => {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > 32) map.delete(map.keys().next().value);
  return value;
};

const chartSeries = (key, windowStart, windowEnd, gaps) => {
  const entry = chartCache.get(key);
  if (!entry || !entry.points.length) return [];
  const seriesKey = `${key}|${windowStart}|${windowEnd}|${gaps ? 1 : 0}|${entry.rev || 0}`;
  const seriesHit = chartSeriesCache.get(seriesKey);
  if (seriesHit) return seriesHit;
  const idx = chartLowerBound(entry.points, windowStart);
  let before = null;
  for (let i = idx - 1; i >= 0; i -= 1) {
    const point = entry.points[i];
    if (Number.isFinite(point.v) || (gaps && point.gap)) {
      before = point;
      break;
    }
  }
  const out = [];
  if (before && Number.isFinite(before.v)) out.push({ t: windowStart, v: before.v });
  else if (gaps && before && before.gap) out.push({ t: windowStart, gap: true });
  for (let i = idx; i < entry.points.length; i += 1) {
    const point = entry.points[i];
    if (point.t > windowEnd) break;
    if (!gaps && !Number.isFinite(point.v)) continue;
    out.push(point);
  }
  if (!out.length) return chartRemember(chartSeriesCache, seriesKey, out);
  const last = out[out.length - 1];
  if (last && windowEnd - last.t > 1000) {
    if (Number.isFinite(last.v)) out.push({ t: windowEnd, v: last.v });
    else if (gaps && last.gap) out.push({ t: windowEnd, gap: true });
  }
  return chartRemember(chartSeriesCache, seriesKey, out);
};

const chartStyleName = (value) => {
  const name = String(value || '').trim();
  if (name === 'line' || name === 'step' || name === 'bar') return name;
  return 'area';
};

const chartFormatValue = (n) => {
  if (!Number.isFinite(n)) return '';
  const digits = Math.abs(n) >= 100 ? 1 : 2;
  return String(Number(n.toFixed(digits)));
};

const chartFormatDelta = (n) => {
  if (!Number.isFinite(n)) return '';
  const body = chartFormatValue(Math.abs(n));
  if (n > 0) return `+${body}`;
  if (n < 0) return `-${body}`;
  return '0';
};

const chartFormatClock = (ms, span) => {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (span < 6 * 3600000) return `${hh}:${mm}:${String(d.getSeconds()).padStart(2, '0')}`;
  return `${hh}:${mm}`;
};

const chartFormatAxisTime = (ms, span) => {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (span >= 48 * 3600000) {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${day}.${month} ${hh}:${mm}`;
  }
  if (span < 6 * 3600000) return `${hh}:${mm}:${String(d.getSeconds()).padStart(2, '0')}`;
  return `${hh}:${mm}`;
};

const chartYTicks = (lo, range, height) => {
  const hi = lo + range;
  const count = height >= 72 ? 4 : height >= 44 ? 3 : 2;
  const ticks = [];
  for (let i = 0; i < count; i += 1) {
    const p = i / (count - 1);
    ticks.push(chartFormatValue(hi - p * range));
  }
  return ticks;
};

const chartXCount = (width) => {
  const px = Number(width) || 0;
  if (px < 160) return 2;
  return Math.max(2, Math.min(8, Math.floor(px / 80)));
};

const chartXTicks = (t0, span, count) => {
  const n = count >= 2 ? count : 2;
  const ticks = [];
  for (let i = 0; i < n; i += 1) ticks.push(chartFormatAxisTime(t0 + (i / (n - 1)) * span, span));
  return ticks;
};

const chartNiceRange = (min, max) => {
  if (!(max > min)) return { lo: min - 1, hi: max + 1 };
  const span = max - min;
  const rough = (span * 1.16) / 4;
  if (!(rough > 0)) return { lo: min - 1, hi: max + 1 };
  const pow = 10 ** Math.floor(Math.log10(rough));
  if (!Number.isFinite(pow) || pow === 0) return { lo: min - 1, hi: max + 1 };
  const err = rough / pow;
  const step = err >= 7.5 ? 10 * pow : err >= 3.5 ? 5 * pow : err >= 1.5 ? 2 * pow : pow;
  const pad = span * 0.08;
  let lo = Math.floor((min - pad) / step) * step;
  let hi = Math.ceil((max + pad) / step) * step;
  if (!(hi > lo)) hi = lo + step;
  return { lo, hi };
};

const chartRuns = (points) => {
  const runs = [];
  let run = [];
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (!Number.isFinite(point.v)) {
      if (run.length) {
        runs.push(run);
        run = [];
      }
      continue;
    }
    run.push(point);
  }
  if (run.length) runs.push(run);
  return runs;
};

const chartGeomCache = new Map();

const chartGeometry = (points, styleName, opts) => {
  const pins = opts && Array.isArray(opts.pins) ? opts.pins : null;
  const axisStart = opts && Number.isFinite(opts.t0) ? opts.t0 : null;
  const axisEnd = opts && Number.isFinite(opts.t1) ? opts.t1 : null;
  const sig = `${styleName}|${opts && opts.nice ? 1 : 0}|${opts && opts.avg ? 1 : 0}|${opts && opts.zero ? 1 : 0}|${pins && pins.length ? pins.join(',') : ''}|${axisStart}|${axisEnd}`;
  const cached = chartGeomCache.get(points);
  if (cached && cached.sig === sig) return cached.geom;
  const runs = chartRuns(points);
  const store = (geom) => {
    chartGeomCache.set(points, { sig, geom });
    if (chartGeomCache.size > 32) chartGeomCache.delete(chartGeomCache.keys().next().value);
    return geom;
  };
  if (!runs.length) return store(null);
  let min = Infinity;
  let max = -Infinity;
  let first = null;
  let last = null;
  for (let r = 0; r < runs.length; r += 1) {
    const run = runs[r];
    if (!first) first = run[0];
    last = run[run.length - 1];
    for (let i = 0; i < run.length; i += 1) {
      const v = run[i].v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (pins) {
    for (let i = 0; i < pins.length; i += 1) {
      const v = pins[i];
      if (!Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  const nice = !!(opts && opts.nice);
  let lo;
  let hi;
  if (nice) {
    const fitted = chartNiceRange(min, max);
    lo = fitted.lo;
    hi = fitted.hi;
  } else if (!(max > min)) {
    lo = min - 1;
    hi = max + 1;
  } else {
    const pad = (max - min) * 0.08;
    lo = min - pad;
    hi = max + pad;
  }
  const range = hi - lo || 1;
  const t0 = axisStart != null ? axisStart : points[0].t;
  const t1 = axisEnd != null ? axisEnd : points[points.length - 1].t;
  const span = (t1 - t0) || 1;
  const xOf = (t) => Math.round((((t - t0) / span) * 100) * 100) / 100;
  const yOf = (v) => Math.round(((1 - (v - lo) / range) * 100) * 100) / 100;
  const style = chartStyleName(styleName);
  const lineParts = [];
  const fillParts = [];
  const barParts = [];
  for (let r = 0; r < runs.length; r += 1) {
    const run = runs[r];
    if (!run.length) continue;
    const slots = 1000;
    const slotOf = (t) => {
      let slot = Math.floor(((t - t0) / span) * slots);
      if (slot < 0) slot = 0;
      else if (slot > slots) slot = slots;
      return slot;
    };
    const drawn = [];
    let cursor = 0;
    while (cursor < run.length) {
      const slot = slotOf(run[cursor].t);
      let end = cursor + 1;
      while (end < run.length && slotOf(run[end].t) === slot) end += 1;
      drawn.push(run[end - 1]);
      cursor = end;
    }
    if (style === 'bar') {
      if (drawn.length === 1) {
        const x1n = xOf(drawn[0].t);
        const x2n = Math.min(100, x1n + 1.5);
        const y = yOf(drawn[0].v).toFixed(2);
        barParts.push(`M${x1n.toFixed(2)} ${y}H${x2n.toFixed(2)}V100H${x1n.toFixed(2)}Z`);
      } else {
        for (let i = 0; i < drawn.length - 1; i += 1) {
          const x1 = xOf(drawn[i].t).toFixed(2);
          const x2 = xOf(drawn[i + 1].t).toFixed(2);
          if (x2 === x1) continue;
          const y = yOf(drawn[i].v).toFixed(2);
          barParts.push(`M${x1} ${y}H${x2}V100H${x1}Z`);
        }
      }
      continue;
    }
    const step = style === 'step';
    const seg = [];
    let firstX = '';
    let lastX = '';
    for (let i = 0; i < drawn.length; i += 1) {
      const x = xOf(drawn[i].t).toFixed(2);
      const y = yOf(drawn[i].v).toFixed(2);
      if (i === 0) {
        seg.push(`M${x} ${y}`);
        firstX = x;
      } else if (step) {
        seg.push(`H${x}V${y}`);
      } else {
        seg.push(`L${x} ${y}`);
      }
      lastX = x;
    }
    const sub = seg.join('');
    lineParts.push(sub);
    if (style !== 'line') fillParts.push(`${sub}L${lastX} 100L${firstX} 100Z`);
  }
  const line = lineParts.join('');
  const fill = fillParts.join('');
  const bars = barParts.join('');
  if (!line && !bars) return store(null);
  let acc = 0;
  let dur = 0;
  for (let r = 0; r < runs.length; r += 1) {
    const run = runs[r];
    for (let i = 0; i < run.length - 1; i += 1) {
      const dt = run[i + 1].t - run[i].t;
      if (dt > 0) {
        acc += run[i].v * dt;
        dur += dt;
      }
    }
  }
  const avg = dur > 0 ? acc / dur : first.v;
  const hover = [];
  for (let r = 0; r < runs.length; r += 1) {
    for (let i = 0; i < runs[r].length; i += 1) hover.push(runs[r][i]);
  }
  return store({
    style,
    line,
    fill,
    bars,
    avgY: opts && opts.avg ? yOf(avg).toFixed(2) : '',
    avg,
    last: last.v,
    delta: last.v - first.v,
    lastY: yOf(last.v),
    hover,
    t0,
    span,
    lo,
    range,
  });
};

const DEFAULT_SEPARATOR = {
  color: '#d0d7de',
  background: '',
  style: 'solid',
  thickness: 1,
  length: '100%',
  align: 'stretch',
  opacity: 1,
  margin_top: 0,
  margin_bottom: 0,
};

class FlexCellsCard extends LitElement {
  static properties = { config: {}, hass: {}, _confirmationDialog: { state: true } };

  static styles = css`
    .card {
      background: var(--ha-card-background, var(--card-background-color, #fff));
      color: var(--primary-text-color);
      border-radius: var(--ha-card-border-radius, 12px);
      overflow: hidden;
      font-size: 16px;
    }
    .wrap { width: 100%; border-radius: inherit; overflow: hidden; }
    .scroller { width: 100%; display: block; }
    .datatable { width: auto; min-width: 100%; border-collapse: collapse; }
    td, th { padding: 0; vertical-align: middle; white-space: nowrap; }
    thead th {
      font-weight: 700; text-align: left;
      background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
      border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.12));
    }
    .datatable.zebra tbody tr.fc-zebra-alt td {
      background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
    }
    .datatable.fcc-freeze {
      border-collapse: separate;
      border-spacing: 0;
    }
    .datatable.fcc-freeze-header thead th {
      position: sticky;
      top: 0;
      z-index: 2;
      background: color-mix(in srgb, var(--primary-text-color) 6%, var(--ha-card-background, var(--card-background-color, #fff)));
    }
    .datatable.fcc-freeze-col tbody tr.fcc-freeze-row > td.fcc-freeze-col,
    .datatable.fcc-freeze-col thead th.fcc-freeze-col {
      position: sticky;
      left: 0;
      z-index: 1;
    }
    .datatable.fcc-freeze-col tbody tr.fcc-freeze-row > td.fcc-freeze-col {
      background: var(--ha-card-background, var(--card-background-color, #fff));
      box-shadow: 1px 0 0 var(--divider-color, rgba(0,0,0,.12));
    }
    .datatable.fcc-freeze-col.zebra tbody tr.fcc-freeze-row.fc-zebra-alt > td.fcc-freeze-col {
      background: color-mix(in srgb, var(--primary-text-color) 6%, var(--ha-card-background, var(--card-background-color, #fff)));
    }
    .datatable.fcc-freeze-header.fcc-freeze-col thead th.fcc-freeze-col {
      z-index: 3;
      box-shadow: 1px 0 0 var(--divider-color, rgba(0,0,0,.12));
    }
    .scroller.fcc-freeze-scroll {
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
    }
    .fcc-preview-stack {
      display: grid;
      gap: 16px;
    }
    .fcc-confirm-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      box-sizing: border-box;
      background: rgba(0, 0, 0, 0.32);
    }
    .fcc-confirm-dialog {
      width: min(560px, 100%);
      max-height: calc(100vh - 48px);
      box-sizing: border-box;
      overflow: auto;
      border-radius: 28px;
      padding: 28px 28px 20px;
      background: var(--mdc-dialog-container-color, var(--ha-dialog-surface-color, var(--card-background-color, #fff)));
      color: var(--primary-text-color);
      box-shadow: var(--ha-card-box-shadow, 0 8px 24px rgba(0, 0, 0, 0.24));
    }
    .fcc-confirm-title {
      margin: 0 0 22px;
      font-size: 24px;
      line-height: 1.25;
      font-weight: 500;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .fcc-confirm-text {
      margin: 0 0 32px;
      color: var(--primary-text-color);
      font-size: 16px;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .fcc-confirm-actions {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 8px;
    }
    .fcc-confirm-actions button {
      min-width: 80px;
      height: 40px;
      padding: 0 16px;
      border: 0;
      border-radius: 20px;
      background: transparent;
      color: var(--primary-color);
      font: inherit;
      font-weight: 500;
      cursor: pointer;
    }
    .fcc-confirm-actions button.confirm {
      background: var(--primary-color);
      color: var(--text-primary-color, #fff);
    }
    .fcc-confirm-actions button:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    .fcc-template-card {
      position: relative;
    }
    .fcc-template-cell {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: nowrap;
      min-width: 0;
      max-width: 100%;
    }
    .fcc-template-row {
      display: inline-flex;
      align-items: stretch;
      flex-wrap: nowrap;
    }
    .fcc-camera-frame {
      width: 100%;
      max-width: 100%;
      min-width: 0;
      box-sizing: border-box;
      aspect-ratio: 16 / 9;
      border-radius: 10px;
      overflow: hidden;
      background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
    }
    .fcc-camera-stream,
    .fcc-camera-fallback {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    .fcc-chart-block {
      display: grid;
      grid-template-columns: minmax(96px, 1fr);
      width: 100%;
      min-width: 96px;
    }
    .fcc-chart-block.has-y {
      grid-template-columns: auto minmax(96px, 1fr);
    }
    .fcc-chart-block.has-y .fcc-chart-wrap,
    .fcc-chart-block.has-y .fcc-chart-xaxis {
      grid-column: 2;
    }
    .fcc-chart-yaxis {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: flex-end;
      grid-column: 1;
      grid-row: 1;
      margin-right: 4px;
      font-size: 10px;
      line-height: 1;
      color: var(--secondary-text-color, var(--primary-text-color));
      pointer-events: none;
    }
    .fcc-chart-ytick {
      white-space: nowrap;
    }
    .fcc-chart-xaxis {
      position: relative;
      height: 12px;
      grid-column: 1;
      grid-row: 2;
      margin-top: 2px;
      font-size: 10px;
      line-height: 1.2;
      color: var(--secondary-text-color, var(--primary-text-color));
      pointer-events: none;
    }
    .fcc-chart-xtick {
      position: absolute;
      top: 0;
      white-space: nowrap;
    }
    .fcc-chart-wrap {
      position: relative;
      display: block;
      width: 100%;
      min-width: 96px;
      contain: layout;
      isolation: isolate;
    }
    .fcc-chart-wrap.has-tip {
      touch-action: none;
    }
    .fcc-chart {
      display: block;
      width: 100%;
      height: 100%;
      min-width: 96px;
      overflow: visible;
      transform: translateZ(0);
    }
    td.fcc-chart-cell,
    th.fcc-chart-cell {
      min-width: 96px;
    }
    .fcc-chart-fill {
      fill: currentColor;
      opacity: 0.16;
      stroke: none;
    }
    .fcc-chart.is-bar .fcc-chart-fill {
      opacity: 0.55;
    }
    .fcc-chart.has-fill .fcc-chart-fill {
      fill: var(--fcc-chart-fill);
      opacity: 1;
    }
    .fcc-chart-line,
    .fcc-chart.is-empty line {
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      stroke-linejoin: round;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .fcc-chart.is-empty line {
      opacity: 0.35;
      stroke-dasharray: 3 4;
    }
    .fcc-chart-avg {
      fill: none;
      stroke: currentColor;
      stroke-width: 1;
      vector-effect: non-scaling-stroke;
      pointer-events: none;
      stroke-dasharray: 4 3;
      opacity: 0.75;
    }
    .fcc-chart-markline {
      fill: none;
      vector-effect: non-scaling-stroke;
      pointer-events: none;
    }
    .fcc-chart-guide {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      width: 1px;
      background: currentColor;
      opacity: 0.45;
      pointer-events: none;
    }
    .fcc-chart-mark,
    .fcc-chart-now,
    .fcc-chart-tip {
      position: absolute;
      pointer-events: none;
      font-size: 11px;
      line-height: 1.2;
      white-space: nowrap;
      color: var(--primary-text-color);
      background: var(--card-background-color, #111);
      border: 1px solid var(--divider-color, rgba(127,127,127,.45));
      border-radius: 4px;
      padding: 1px 4px;
    }
    .fcc-chart-tip {
      left: 0;
      top: 0;
    }
    .fcc-chart-mark {
      left: 4px;
      z-index: 1;
      transform: translateY(-50%);
    }
    .fcc-chart-now {
      right: 4px;
      z-index: 1;
      transform: translateY(-50%);
    }
    .fcc-chart-tip {
      z-index: 2;
      padding: 2px 5px;
    }
    .fcc-camera-stream {
      overflow: hidden;
      --video-max-height: 100%;
    }
    .fcc-camera-frame,
    .fcc-camera-stream {
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .fc-camera-empty {
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--secondary-text-color);
      font-size: 12px;
      background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
    }

    /* === NEW: blokada zaznaczania/kontekstu tylko dla klikanych pól === */
    .clickable, .icon.clickable, td.clickable, th.clickable {
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      touch-action: manipulation;
    }

    .icon ha-icon { color: var(--state-icon-color, var(--primary-text-color)); }
    .celltext { display: inline-block; white-space: nowrap; }
    .datatable td, .datatable th { line-height: 1.15; }
    .fc-separator-row td {
      padding: 0 !important;
      background: transparent;
    }
    .fc-separator-line {
      display: block;
      height: 0;
      border: none;
    }
  
    .icon-mask { display:inline-block; vertical-align:middle; }
    .fc-entity-icon-text {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    /* === Simple HA input controls === */
    .ctrl-wrap {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      max-width: 100%;
      min-width: 0;
      box-sizing: border-box;
      vertical-align: middle;
      touch-action: pan-y;
    }
    .ctrl-wrap:has(> .ctrl-select) {
      display: inline-block;
      vertical-align: middle;
    }
    .ctrl-range { width: 160px; vertical-align: middle; touch-action: pan-y !important; }
    .ctrl-range::-webkit-slider-thumb,
    .ctrl-range::-moz-range-thumb { touch-action: pan-y; }
    .ctrl-step-button {
      width: 28px;
      height: 28px;
      padding: 0;
      border-radius: 8px;
      border: 1px solid var(--divider-color,#ddd);
      background: var(--primary-background-color, #f7f7f7);
      color: var(--primary-text-color);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
      font: inherit;
      font-weight: 600;
      flex: 0 0 auto;
      touch-action: manipulation;
    }
    .ctrl-step-button:disabled {
      opacity: .45;
      cursor: not-allowed;
    }
    .ctrl-button-group {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      max-width: 100%;
      touch-action: manipulation;
    }
    .ctrl-option-button {
      min-height: 30px;
      padding: 4px 10px;
      border-radius: 8px;
      border: 1px solid var(--divider-color,#ddd);
      background: var(--card-background-color,#fff);
      color: var(--primary-text-color);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font: inherit;
      line-height: 1.2;
      white-space: nowrap;
    }
    .ctrl-option-button.active {
      border-color: var(--primary-color);
      background: var(--primary-color);
      color: var(--text-primary-color,#fff);
    }
    .ctrl-option-button:disabled {
      opacity: .45;
      cursor: not-allowed;
    }
    .ctrl-stepper-value {
      min-width: 3.5em;
      text-align: center;
      display: inline-flex;
      justify-content: center;
      white-space: nowrap;
    }
    .ctrl-step-buttons .ctrl-range {
      flex: 1 1 0;
      min-width: 0;
    }
    .ctrl-step-buttons .ctrl-input[type="number"] {
      width: 7em;
      flex: 0 0 auto;
    }
    .ctrl-range-color {
      width: 160px;
      height: 12px;
      appearance: none;
      -webkit-appearance: none;
      background: linear-gradient(90deg,
        #ff0000 0%,
        #ffcc00 10%,
        #ffff00 16.66%,
        #00ff00 33.33%,
        #00ffff 50%,
        #0000ff 66.66%,
        #ff00ff 83.33%,
        #ff0000 100%);
      border-radius: 999px;
      outline: none;
    }
    .ctrl-range-color::-webkit-slider-runnable-track {
      height: 12px;
      background: transparent;
      border-radius: 999px;
      border: 1px solid var(--divider-color,#ccc);
    }
    .ctrl-range-color::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2px solid #fff;
      box-shadow: 0 0 0 1px rgba(0,0,0,0.15);
      background: #fff;
      cursor: pointer;
      margin-top: -4px;
    }
    .ctrl-range-color::-moz-range-track {
      height: 12px;
      background: transparent;
      border-radius: 999px;
      border: 1px solid var(--divider-color,#ccc);
    }
    .ctrl-range-color::-moz-range-progress { background: transparent; }
    .ctrl-range-color::-moz-range-thumb {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2px solid #fff;
      box-shadow: 0 0 0 1px rgba(0,0,0,0.15);
      background: #fff;
      cursor: pointer;
    }
    .ctrl-color-swatch {
      width: 18px;
      height: 18px;
      border-radius: 4px;
      border: 1px solid rgba(0,0,0,0.12);
      box-shadow: inset 0 0 0 1px rgba(255,255,255,0.3);
    }
    .ctrl-select, .ctrl-input {
      padding: 4px 6px;
      border: 1px solid var(--divider-color,#ddd);
      border-radius: 6px;
      background: var(--card-background-color,#fff);
      box-sizing: border-box;
    }
    .ctrl-button {
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--divider-color,#ddd);
      background: var(--primary-background-color, #f7f7f7);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .ctrl-button ha-icon {
      --mdc-icon-size: 18px;
    }
    .ctrl-switch { vertical-align: middle; }
    label.ctrl-check {
      display: inline-flex;
      align-items: center;
    }
    .ctrl-input[type="date"],
    .ctrl-input[type="time"],
    .ctrl-input[type="datetime-local"] {
      width: auto;
    }
    .ctrl-select {
      max-width: 100%;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
`;

  constructor() {
    super();
    this._numberControlDrafts = new Map();
    this._attrControlDrafts = new Map();
    this._attrActivePointers = new Set();
    this._attrActiveInputs = new Set();
    this._attrDraftTimestamps = new Map();
    this._customTemplateCache = new Map();
    this._narrowMedia = null;
    this._onNarrowMediaChange = null;
    this._onLocalesLoaded = null;
    this._ghostClickUntil = 0;
    this._onGlobalClickCapture = this._onGlobalClickCapture.bind(this);
    this._ghostClickClearTid = null;
    this._snapshotNonceByEntity = new Map();
    this._registryConnection = null;
    this._registryData = null;
    this._registryLoadPromise = null;
    this._registrySource = null;
  }

  connectedCallback() {
    super.connectedCallback();
    if (!this._onLocalesLoaded) {
      this._onLocalesLoaded = () => this.requestUpdate();
    }
    window.addEventListener('fcc-locales-loaded', this._onLocalesLoaded);
    if (!this._chartAxisObserver && typeof ResizeObserver !== 'undefined') {
      this._chartAxisObserver = new ResizeObserver(() => this._measureChartAxes());
      this._chartAxisObserver.observe(this);
    }
  }

  setConfig(config) {
    this._customTemplateCache = new Map();
    const templateColCount = (() => {
      const tplCells = config?.entity_row_template?.cells;
      if (Array.isArray(tplCells) && tplCells.length) return tplCells.length;
      if (Array.isArray(DEFAULT_AUTO_ENTITY_TEMPLATE.cells) && DEFAULT_AUTO_ENTITY_TEMPLATE.cells.length) return DEFAULT_AUTO_ENTITY_TEMPLATE.cells.length;
      return 1;
    })();
    const fallbackColCount = (() => {
      if (Array.isArray(config.rows)) {
        for (const row of config.rows) {
          if (Array.isArray(row?.cells) && row.cells.length) return row.cells.length;
        }
      }
      if (Array.isArray(config.entities) && config.entities.length) return templateColCount;
      return 1;
    })();

    const colCount =
      Number.isInteger(config.column_count) && config.column_count > 0
        ? config.column_count
        : fallbackColCount;

    const defaultCellPadding = { top: 4, right: 0, bottom: 4, left: 0 };
    const cell_padding = { ...defaultCellPadding, ...(config.cell_padding || {}) };
    const customTemplateEnabled = !!config.custom_template_enabled;
    const customTemplateHtml = typeof config.custom_template_html === 'string' ? config.custom_template_html : '';

    this.config = {
      overflow_x: true,
      header_from_first_row: false,
      freeze_header: false,
      freeze_first_column: false,
      zebra: false,
      column_widths: undefined,
      hide_on_narrow: undefined,
      cell_padding,
      ...config,
      column_count: colCount,
      custom_template_enabled: customTemplateEnabled,
      custom_template_html: customTemplateHtml,
    };
    this._setupNarrowMediaListener();
  }

  disconnectedCallback() {
    window.removeEventListener('fcc-locales-loaded', this._onLocalesLoaded);
    this._teardownNarrowMediaListener();
    this._closeConfirmationDialog(false);
    // don't tear down ghost guard if a navigation suppression window is active;
    // it will auto-clean after its timeout.
    if (!this._ghostClickUntil) this._teardownGhostClickGuard();
    this._clearSliderGuards();
    this._moreInfoViewToken = (this._moreInfoViewToken || 0) + 1;
    if (this._moreInfoViewTimer) {
      clearTimeout(this._moreInfoViewTimer);
      this._moreInfoViewTimer = null;
    }
    this._releaseChartWatch();
    this._chartAxisObserver?.disconnect();
    this._chartAxisObserver = null;
    super.disconnectedCallback();
  }

  _normalizeAutoEntity(entry) {
    if (!entry) return null;
    if (typeof entry === 'string') return { entity: entry };
    if (typeof entry === 'object' && entry.entity) return { ...entry, entity: entry.entity };
    return null;
  }

  _resolveAutoEntityMeta(entry, loadRegistry = false) {
    const normalized = this._normalizeAutoEntity(entry);
    if (!normalized?.entity) return null;
    const stateObj = this.hass?.states?.[normalized.entity];
    const attrs = { ...(stateObj?.attributes || {}), ...(normalized.attributes || {}) };
    const registry = this._resolveRegistryMeta(stateObj || normalized.entity, loadRegistry);
    const friendlyName = normalized.name ?? attrs.friendly_name ?? normalized.entity;
    const icon = normalized.icon ?? attrs.icon ?? '';
    const state = normalized.state ?? stateObj?.state ?? '';
    return {
      entity: normalized.entity,
      friendly_name: friendlyName,
      name: friendlyName,
      icon,
      state,
      attributes: attrs,
      entity_registry: registry.entity_registry,
      device: registry.device,
      device_id: registry.device_id,
      device_name: registry.device_name,
      area: registry.area,
      area_id: registry.area_id,
      area_name: registry.area_name,
    };
  }

  _templateUsesRegistryTokens(tpl) {
    if (!tpl || typeof tpl !== 'object') return false;
    try {
      const raw = JSON.stringify(tpl);
      return raw.includes('@area_name') || raw.includes('@area_id');
    } catch (_e) {
      return false;
    }
  }

  _normalizeEntityTemplate(rawTemplate) {
    const tpl = (rawTemplate && typeof rawTemplate === 'object') ? rawTemplate : {};
    const rawCells = Array.isArray(tpl.cells) && tpl.cells.length ? tpl.cells : DEFAULT_AUTO_ENTITY_TEMPLATE.cells;
    const cells = rawCells.map((cell) => {
      const clone = deepClone(cell) || {};
      if (!clone.type) clone.type = 'string';
      if (!clone.align) {
        const wantsCenter = clone.type === 'icon' || (clone.type === 'entity' && clone.entity_display === 'icon');
        clone.align = wantsCenter ? 'center' : 'left';
      }
      return clone;
    });
    const colCount = cells.length || 1;
    const header = Array.isArray(tpl.header) ? tpl.header.slice(0, colCount) : [];
    const normalizedHeader = header.map((cell) => {
      const clone = deepClone(cell) || { type: 'string', value: '' };
      if (!clone.type) clone.type = 'string';
      if (clone.value === undefined) clone.value = '';
      return clone;
    });
    while (normalizedHeader.length && normalizedHeader.length < colCount) {
      normalizedHeader.push({ type: 'string', value: '' });
    }
    return { header: normalizedHeader, cells, colCount };
  }

  _applyTemplateTokens(value, meta) {
    if (value === null || value === undefined) return value;
    if (typeof value !== 'string') return value;
    const attrs = meta?.attributes || {};
    const replaceAttr = (match, attr) => {
      const v = attrs[attr];
      if (v === undefined || v === null) return '';
      if (typeof v === 'object') return JSON.stringify(v);
      return String(v);
    };
    let out = value.replace(/@attr:([a-zA-Z0-9_]+)/g, replaceAttr);
    out = out.replace(/@friendly_name/g, meta?.friendly_name ?? meta?.name ?? '');
    out = out.replace(/@name/g, meta?.name ?? meta?.friendly_name ?? '');
    out = out.replace(/@entity/g, meta?.entity ?? '');
    out = out.replace(/@state/g, meta?.state ?? '');
    out = out.replace(/@icon/g, meta?.icon ?? '');
    out = out.replace(/@area_name/g, meta?.area_name ?? meta?.area?.name ?? '');
    out = out.replace(/@area_id/g, meta?.area_id ?? meta?.area?.area_id ?? '');
    return out;
  }

  _applyTokensToAction(actionCfg, meta) {
    if (!actionCfg || typeof actionCfg !== 'object') return actionCfg;
    const next = deepClone(actionCfg) || {};
    if (next.entity) next.entity = this._applyTemplateTokens(next.entity, meta);
    if (next.navigation_path) next.navigation_path = this._applyTemplateTokens(next.navigation_path, meta);
    if (next.url_path) next.url_path = this._applyTemplateTokens(next.url_path, meta);
    if (next.service) next.service = this._applyTemplateTokens(next.service, meta);
    if (next.confirmation && typeof next.confirmation === 'object' && next.confirmation.text !== undefined) {
      next.confirmation = {
        ...next.confirmation,
        text: this._applyTemplateTokens(next.confirmation.text, meta),
      };
    }
    if (next.data && typeof next.data === 'object') {
      const dataClone = deepClone(next.data);
      Object.keys(dataClone || {}).forEach((key) => {
        dataClone[key] = this._applyTemplateTokens(dataClone[key], meta);
      });
      next.data = dataClone;
    }
    if (next.target && typeof next.target === 'object') {
      const tgtClone = { ...next.target };
      if (tgtClone.entity_id) tgtClone.entity_id = this._applyTemplateTokens(tgtClone.entity_id, meta);
      next.target = tgtClone;
    }
    if (next.perform_action && typeof next.perform_action === 'object') {
      next.perform_action = this._applyTokensToAction(next.perform_action, meta);
    }
    return next;
  }

  _materializeTemplateCell(cell, meta) {
    const clone = deepClone(cell) || { type: 'string', value: '' };
    clone.value = this._applyTemplateTokens(clone.value, meta);
    if (clone.attribute !== undefined) clone.attribute = this._applyTemplateTokens(clone.attribute, meta);
    if (clone.entity !== undefined) clone.entity = this._applyTemplateTokens(clone.entity, meta);
    if (clone.text !== undefined) clone.text = this._applyTemplateTokens(clone.text, meta);
    if (clone.tap_action) clone.tap_action = this._applyTokensToAction(clone.tap_action, meta);
    if (clone.hold_action) clone.hold_action = this._applyTokensToAction(clone.hold_action, meta);
    if (clone.double_tap_action) clone.double_tap_action = this._applyTokensToAction(clone.double_tap_action, meta);
    return clone;
  }

  _buildRowsFromEntities(cfg) {
    const entities = Array.isArray(cfg.entities) ? cfg.entities : [];
    if (!entities.length) return null;
    const tpl = this._normalizeEntityTemplate(cfg.entity_row_template);
    const usesRegistryTokens = this._templateUsesRegistryTokens(tpl);
    const rows = [];
    const hasHeader = tpl.header.length > 0;
    if (hasHeader) {
      rows.push({ cells: tpl.header });
    }
    for (const ent of entities) {
      const meta = this._resolveAutoEntityMeta(ent, usesRegistryTokens);
      if (!meta?.entity) continue;
      const rowCells = tpl.cells.map((cell) => this._materializeTemplateCell(cell, meta));
      rows.push({ cells: rowCells });
    }
    return { rows, colCount: tpl.colCount || 1, hasHeader };
  }

  _normalizeHideColumns(raw, colCount) {
    const total = Number.isInteger(colCount) && colCount > 0 ? colCount : 0;
    if (!Array.isArray(raw) || !raw.length || total === 0) return [];
    const seen = new Set();
    const normalized = [];
    raw.forEach((value) => {
      const num = Number(value);
      if (!Number.isInteger(num) || num <= 0) return;
      const idx = num - 1;
      if (idx < 0 || idx >= total || seen.has(idx)) return;
      seen.add(idx);
      normalized.push(idx);
    });
    return normalized.sort((a, b) => a - b);
  }

  _setupNarrowMediaListener() {
    this._teardownNarrowMediaListener();
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const cfg = this.config || {};
    const bp = parseInt(cfg.narrow_breakpoint, 10);
    if (!Number.isFinite(bp) || bp <= 0) return;
    try {
      const query = window.matchMedia(`(max-width: ${bp}px)`);
      const handler = () => this.requestUpdate();
      if (typeof query.addEventListener === 'function') {
        query.addEventListener('change', handler);
      } else if (typeof query.addListener === 'function') {
        query.addListener(handler);
      }
      this._narrowMedia = query;
      this._onNarrowMediaChange = handler;
    } catch (_e) {
      this._narrowMedia = null;
      this._onNarrowMediaChange = null;
    }
  }

  _teardownNarrowMediaListener() {
    if (!this._narrowMedia || !this._onNarrowMediaChange) {
      this._narrowMedia = null;
      this._onNarrowMediaChange = null;
      return;
    }
    try {
      if (typeof this._narrowMedia.removeEventListener === 'function') {
        this._narrowMedia.removeEventListener('change', this._onNarrowMediaChange);
      } else if (typeof this._narrowMedia.removeListener === 'function') {
        this._narrowMedia.removeListener(this._onNarrowMediaChange);
      }
    } catch (_e) { /* noop */ }
    this._narrowMedia = null;
    this._onNarrowMediaChange = null;
  }

  _getActiveHiddenColumns(colCount) {
    const cfg = this.config || {};
    const hideCols = this._normalizeHideColumns(cfg.hide_on_narrow, colCount);
    if (!hideCols.length) return [];
    const bp = parseInt(cfg.narrow_breakpoint, 10);
    if (!Number.isFinite(bp) || bp <= 0) return [];
    if (this._narrowMedia && typeof this._narrowMedia.matches === 'boolean') {
      return this._narrowMedia.matches ? hideCols : [];
    }
    if (typeof window === 'undefined') return [];
    if (typeof window.matchMedia !== 'function') {
      if (typeof window.innerWidth === 'number' && Number.isFinite(window.innerWidth)) {
        return window.innerWidth <= bp ? hideCols : [];
      }
      return [];
    }
    try {
      return window.matchMedia(`(max-width: ${bp}px)`).matches ? hideCols : [];
    } catch (_e) {
      return [];
    }
  }

  _ensureRegistryData() {
    return ensureHomeAssistantRegistryData(this);
  }

  _resolveRegistryMeta(stateObjOrEntityId, load = false) {
    const registryData = load ? this._ensureRegistryData() : this._registryData;
    return resolveEntityRegistryMeta(registryData, stateObjOrEntityId);
  }

  updated(changedProps) {
    super.updated(changedProps);
    this._measureChartAxes();
    if (changedProps.has('hass') && this._numberControlDrafts && this._numberControlDrafts.size) {
      const hassStates = this.hass?.states || {};
      let mutated = false;
      for (const [entityId, draft] of [...this._numberControlDrafts.entries()]) {
        if (this._activeNumberInputs && this._activeNumberInputs.has(entityId)) continue;
        if (this._numberSliderHolds && this._numberSliderHolds.has(entityId)) continue;
        const stateObj = hassStates[entityId];
        if (!stateObj) {
          this._numberControlDrafts.delete(entityId);
          mutated = true;
          continue;
        }
        const stateStr = stateObj.state == null ? '' : String(stateObj.state);
        if (draft === stateStr) {
          this._numberControlDrafts.delete(entityId);
          mutated = true;
          continue;
        }
        const draftNum = Number(draft);
        const stateNum = Number(stateObj.state);
        if (Number.isFinite(draftNum) && Number.isFinite(stateNum) && Math.abs(draftNum - stateNum) <= Number.EPSILON * 100) {
          this._numberControlDrafts.delete(entityId);
          mutated = true;
        }
      }
      if (mutated) this.requestUpdate();
    }

    if (changedProps.has('hass') && this._attrControlDrafts && this._attrControlDrafts.size) {
      const hassStates = this.hass?.states || {};
      let mutated = false;
      for (const [key, draft] of [...this._attrControlDrafts.entries()]) {
        if (this._attrActivePointers && this._attrActivePointers.has(key)) continue;
        if (this._attrActiveInputs && this._attrActiveInputs.has(key)) continue;
        const { entityId, attrPath } = this._parseAttrEditKey(key);
        if (!entityId) {
          this._attrControlDrafts.delete(key);
          mutated = true;
          continue;
        }
        const stateObj = hassStates[entityId];
        if (!stateObj) {
          this._attrControlDrafts.delete(key);
          mutated = true;
          continue;
        }
        const tree = this._buildEntityValueTree(stateObj);
        const raw = attrPath ? this._resolveEntityValuePath(stateObj, attrPath, tree) : undefined;
        if (raw === null || raw === undefined) {
          this._attrControlDrafts.delete(key);
          if (this._attrDraftTimestamps) this._attrDraftTimestamps.delete(key);
          mutated = true;
          continue;
        }
        const expected = draft && typeof draft === 'object'
          ? (draft.actual !== undefined ? draft.actual : draft.display)
          : draft;
        if (this._attrValuesEqual(raw, expected)) {
          this._attrControlDrafts.delete(key);
          if (this._attrDraftTimestamps) this._attrDraftTimestamps.delete(key);
          mutated = true;
        } else {
          const ts = this._attrDraftTimestamps ? this._attrDraftTimestamps.get(key) : null;
          const now = Date.now();
          const tooOld = ts && (now - ts > 1700);
          if (tooOld) {
            // After grace window, follow external changes.
            this._attrControlDrafts.delete(key);
            if (this._attrDraftTimestamps) this._attrDraftTimestamps.delete(key);
            mutated = true;
          }
        }
      }
      if (mutated) this.requestUpdate();
    }

    if (changedProps.has('_confirmationDialog') && this._confirmationDialog) {
      this.updateComplete.then(() => {
        this.renderRoot?.querySelector?.('.fcc-confirm-actions button.confirm')?.focus?.();
      });
    }
  }

  // ---------- helpers ----------
  _openMoreInfo(entityId, page) {
    if (!entityId) return;
    const view = this._normalizeMoreInfoPage(page);
    const detail = { entityId };
    if (view) detail.view = view;
    this.dispatchEvent(new CustomEvent('hass-more-info', {
      detail, bubbles: true, composed: true,
    }));
  }

  _normalizeMoreInfoPage(page) {
    const raw = typeof page === 'string' ? page.trim().toLowerCase().replace(/-/g, '_') : '';
    if (raw === 'history' || raw === 'logbook') return 'history';
    if (raw === 'related') return 'related';
    if (raw === 'details' || raw === 'detail') return 'details';
    return '';
  }

  _openEntityMoreInfo(entityId, view, page) {
    if (!entityId) return;
    const normalizedPage = this._normalizeMoreInfoPage(page);
    if (normalizedPage) {
      this._openMoreInfo(entityId, normalizedPage);
      return;
    }
    const domain = String(entityId).split('.')[0];
    const control = this._normalizeEntityMoreInfoView(domain, view);
    if (domain === 'light' && control) {
      this._openSwatchView(entityId, control);
      return;
    }
    this._openMoreInfo(entityId);
    if (!control || !this._entitySupportsMoreInfoView(entityId, control)) return;
    this._scheduleMoreInfoView(entityId, control);
  }

  _normalizeEntityMoreInfoView(domain, view) {
    const raw = typeof view === 'string' ? view.trim().toLowerCase().replace(/-/g, '_') : '';
    if (!raw) return '';
    if (domain === 'light') {
      if (raw === 'color' || raw === 'color_wheel' || raw === 'wheel') return 'color';
      if (raw === 'color_temp' || raw === 'temperature' || raw === 'temp') return 'color_temp';
      return '';
    }
    if (domain === 'climate') return raw === 'humidity' || raw === 'target_humidity' ? 'humidity' : '';
    if (domain === 'cover' || domain === 'valve') return raw === 'button' || raw === 'buttons' ? 'button' : '';
    return '';
  }

  _entityFeature(stateObj, bit) {
    const raw = Number(stateObj?.attributes?.supported_features);
    return Number.isFinite(raw) && (raw & bit) !== 0;
  }

  _entitySupportsMoreInfoView(entityId, control) {
    const domain = String(entityId).split('.')[0];
    const stateObj = this.hass?.states?.[entityId];
    if (!stateObj) return false;
    if (domain === 'light') return this._lightSupportsMainControl(entityId, control);
    if (domain === 'climate') return control === 'humidity' && this._entityFeature(stateObj, 4);
    if (domain === 'cover') {
      const position = this._entityFeature(stateObj, 4) || this._entityFeature(stateObj, 128);
      const buttons = [1, 2, 8, 16, 32, 64].some((bit) => this._entityFeature(stateObj, bit));
      if (control === 'position') return position;
      if (control === 'button') return buttons;
      return false;
    }
    if (domain === 'valve') {
      const position = this._entityFeature(stateObj, 4);
      const buttons = [1, 2, 8].some((bit) => this._entityFeature(stateObj, bit));
      if (control === 'position') return position;
      if (control === 'button') return buttons;
    }
    return false;
  }

  _normalizeSwatchView(value) {
    const raw = typeof value === 'string' ? value.trim().toLowerCase().replace(/-/g, '_') : '';
    if (raw === 'brightness') return 'brightness';
    if (raw === 'color_temp' || raw === 'temperature' || raw === 'temp') return 'color_temp';
    if (raw === 'color' || raw === 'color_wheel' || raw === 'wheel') return 'color';
    return 'color';
  }

  _lightSupportsMainControl(entityId, control) {
    const stateObj = this.hass?.states?.[entityId];
    if (!stateObj || String(entityId).split('.')[0] !== 'light') return false;
    const attrs = stateObj.attributes || {};
    const modes = Array.isArray(attrs.supported_color_modes)
      ? attrs.supported_color_modes.map((mode) => String(mode))
      : [];
    const hasModes = modes.length > 0;
    if (control === 'color') {
      if (hasModes) return modes.some((mode) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(mode));
      return Array.isArray(attrs.hs_color) || Array.isArray(attrs.rgb_color) || Array.isArray(attrs.xy_color);
    }
    if (control === 'color_temp') {
      if (hasModes) return modes.includes('color_temp');
      return attrs.color_temp_kelvin != null || attrs.min_color_temp_kelvin != null;
    }
    if (control === 'brightness') {
      if (hasModes) {
        return modes.some((mode) => ['brightness', 'color_temp', 'hs', 'xy', 'rgb', 'rgbw', 'rgbww', 'white'].includes(mode));
      }
      return attrs.brightness != null;
    }
    return false;
  }

  // Próbka otwiera jeden z widoków more-info światła. Gdy światło go nie ma, zostaje sam dialog.
  _openSwatchView(entityId, view) {
    if (!entityId) return;
    const control = this._normalizeSwatchView(view);
    this._openMoreInfo(entityId);
    if (!this._lightSupportsMainControl(entityId, control)) return;
    this._scheduleMoreInfoView(entityId, control);
  }

  _scheduleMoreInfoView(entityId, control) {
    this._moreInfoViewToken = (this._moreInfoViewToken || 0) + 1;
    const token = this._moreInfoViewToken;
    if (this._moreInfoViewTimer) {
      clearTimeout(this._moreInfoViewTimer);
      this._moreInfoViewTimer = null;
    }
    const delays = [0, 40, 100, 200, 400, 700, 1100, 1600];
    const attempt = (index) => {
      if (this._moreInfoViewToken !== token) return;
      if (this._activateMoreInfoView(entityId, control)) return;
      const next = index + 1;
      if (next >= delays.length) return;
      this._moreInfoViewTimer = window.setTimeout(() => attempt(next), delays[next] - delays[index]);
    };
    attempt(0);
  }

  _activateMoreInfoView(entityId, control) {
    const domain = String(entityId).split('.')[0];
    if (domain === 'light') return this._activateLightMainControl(entityId, control);
    const tag = domain === 'climate'
      ? 'more-info-climate'
      : (domain === 'cover' ? 'more-info-cover' : (domain === 'valve' ? 'more-info-valve' : ''));
    if (!tag) return false;
    const controlEl = this._findOpenMoreInfoControl(entityId, tag);
    if (!controlEl?.stateObj) return false;
    if (domain === 'climate') return this._setMoreInfoControlProp(controlEl, '_mainControl', 'control', control);
    return this._setMoreInfoControlProp(controlEl, '_mode', 'mode', control);
  }

  _setMoreInfoControlProp(controlEl, stateProp, buttonProp, value) {
    if (controlEl[stateProp] === value) return true;
    const button = this._findMoreInfoControlButton(controlEl, buttonProp, value);
    // Przycisk jest w drzewie dopiero po pierwszym renderze. Wcześniejszy zapis
    // widoku potrafi nadpisać willUpdate, które ustawia widok domyślny.
    if (!button) return false;
    if (!button.disabled) {
      button.click();
      if (controlEl[stateProp] === value) return true;
    }
    try {
      controlEl[stateProp] = value;
      controlEl.requestUpdate?.();
    } catch (_) { /* starszy widok more-info */ }
    return controlEl[stateProp] === value;
  }

  _findMoreInfoControlButton(controlEl, prop, value) {
    const root = controlEl?.shadowRoot;
    if (!root) return null;
    const nodes = root.querySelectorAll('ha-icon-button-toggle, ha-icon-button, button');
    for (const el of nodes) {
      if (el[prop] === value) return el;
    }
    return null;
  }

  _queryShadow(root, predicate, depth = 0) {
    if (!root?.querySelectorAll || depth > 8) return null;
    const nodes = root.querySelectorAll('*');
    for (const el of nodes) {
      if (predicate(el)) return el;
      if (el.shadowRoot) {
        const inner = this._queryShadow(el.shadowRoot, predicate, depth + 1);
        if (inner) return inner;
      }
    }
    return null;
  }

  _findOpenMoreInfoControl(entityId, tagName) {
    const roots = [];
    const ha = document.querySelector('home-assistant');
    if (ha?.shadowRoot) roots.push(ha.shadowRoot);
    if (document.body) roots.push(document.body);
    const matchControl = (dialog) => {
      if (!dialog || (dialog._entityId && dialog._entityId !== entityId)) return null;
      const control = this._queryShadow(dialog.shadowRoot || dialog, (el) => el.localName === tagName);
      if (!control) return null;
      const controlId = control.stateObj?.entity_id;
      if (controlId && controlId !== entityId) return null;
      if (!controlId && dialog._entityId !== entityId) return null;
      return control;
    };
    for (const root of roots) {
      const dialogs = root.querySelectorAll?.('ha-more-info-dialog') || [];
      for (const dialog of dialogs) {
        const control = matchControl(dialog);
        if (control) return control;
      }
      const hosts = root.querySelectorAll?.('*') || [];
      for (const host of hosts) {
        if (!host.shadowRoot) continue;
        const nested = host.shadowRoot.querySelectorAll('ha-more-info-dialog');
        for (const dialog of nested) {
          const control = matchControl(dialog);
          if (control) return control;
        }
      }
    }
    return null;
  }

  _findLightControlButton(light, control) {
    const root = light?.shadowRoot;
    if (!root) return null;
    const toggles = root.querySelectorAll('ha-icon-button-toggle, ha-icon-button, button');
    for (const toggle of toggles) {
      if (toggle.control === control) return toggle;
    }
    const wheelClass = control === 'color'
      ? '.wheel.color'
      : (control === 'color_temp' ? '.wheel.color-temp' : '');
    if (!wheelClass) return null;
    const wheel = root.querySelector(wheelClass);
    const host = wheel?.parentElement;
    if (host?.control === control) return host;
    return null;
  }

  _activateLightMainControl(entityId, control) {
    const light = this._findOpenMoreInfoControl(entityId, 'more-info-light');
    if (!light) return false;
    if (light._mainControl === control) return true;
    if (typeof light._changeMainControl === 'function') {
      try { light._changeMainControl(control); } catch (_) { /* starszy widok more-info */ }
      if (light._mainControl === control) return true;
    }
    const button = this._findLightControlButton(light, control);
    if (!button || button.disabled) return false;
    button.click();
    return light._mainControl === control;
  }

  // Osobny napis wartości. Domyślny tap zostaje, dopóki tap_action nie jest ustawione;
  // samo hold albo double-tap go nie zdejmuje.
  _renderValueInscription(cell, entityId, className, content, defaultTap, extras = {}) {
    const actions = this._getSanitizedActions(cell);
    const tapNone = this._tapActionIsExplicitNone(cell);
    const hasGesture = this._hasAction(actions.tap) || this._hasAction(actions.hold) || this._hasAction(actions.dbl);
    const title = extras.title ?? nothing;
    const style = extras.style ?? nothing;
    if (tapNone && !hasGesture) {
      return html`<span class=${className} title=${title} style=${style}>${content}</span>`;
    }
    const aria = extras.ariaLabel ?? (typeof content === 'string' && content ? content : nothing);
    return html`<span
      class=${`${className} clickable`}
      role="button"
      tabindex="0"
      title=${title}
      style=${style}
      aria-label=${aria}
      @pointerdown=${(e) => this._onCellPointerDown(e, cell, entityId)}
      @pointerup=${(e) => this._onCellPointerUp(e, cell, entityId, defaultTap)}
      @pointercancel=${(e) => this._onCellPointerCancel(e)}
      @mouseleave=${(e) => this._onCellPointerCancel(e)}
      @keydown=${(e) => this._onCellKeydown(e, cell, entityId, defaultTap)}
      @click=${(e) => { e.preventDefault(); e.stopPropagation(); }}
    >${content}</span>`;
  }

  _switchValueIsNativeToggle(cell) {
    if (this._tapActionIsExplicitNone(cell)) return false;
    const actions = this._getSanitizedActions(cell);
    return !this._hasAction(actions.tap) && !this._hasAction(actions.hold) && !this._hasAction(actions.dbl);
  }

  _renderSwitchWithValue(cell, entityId, controlNode, valueContent, side, toggleValue) {
    if (side === 'hidden') return html`<label class="ctrl-wrap">${controlNode}</label>`;
    if (this._switchValueIsNativeToggle(cell)) {
      const valueNode = html`<span class="ctrl-value">${valueContent}</span>`;
      return html`<label class="ctrl-wrap">${side === 'left' ? valueNode : nothing}${controlNode}${side === 'right' ? valueNode : nothing}</label>`;
    }
    const valueNode = this._renderValueInscription(cell, entityId, 'ctrl-value', valueContent, () => {
      const actions = this._getSanitizedActions(cell);
      if (!this._hasAction(actions.hold)) {
        toggleValue();
        return;
      }
      this._openMoreInfo(entityId);
    });
    return html`<span class="ctrl-wrap">${side === 'left' ? valueNode : nothing}<label class="ctrl-check">${controlNode}</label>${side === 'right' ? valueNode : nothing}</span>`;
  }
  _onEntityKeydown(e, entityId, view, page) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this._openEntityMoreInfo(entityId, view, page); }
  }

  _isNumericState(state) { const n = Number(state); return Number.isFinite(n); }

  _getByPath(obj, path) {
    if (!obj || !path) return undefined;
    // Normalize bracket notation: a[0].b -> a.0.b
    const norm = String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
    let cur = obj;
    for (const key of norm) {
      const k = (Array.isArray(cur) && /^\d+$/.test(key)) ? Number(key) : key;
      if (cur == null || typeof cur !== 'object' || !(k in cur)) return undefined;
      cur = cur[k];
    }
    return cur;
  }

  _buildEntityValueTree(stateObj, includeRegistry = false) {
    if (!stateObj) return null;
    const attrs = stateObj.attributes || {};
    const registry = this._resolveRegistryMeta(stateObj, includeRegistry);
    const tree = {
      ...attrs,
      attributes: attrs,
      entity_id: stateObj.entity_id,
      state: stateObj.state,
      last_changed: stateObj.last_changed,
      last_updated: stateObj.last_updated,
      entity_registry: registry.entity_registry,
      device: registry.device,
      device_id: registry.device_id,
      device_name: registry.device_name,
      area: registry.area,
      area_id: registry.area_id,
      area_name: registry.area_name,
    };
    if (stateObj.context !== undefined) tree.context = stateObj.context;
    Object.defineProperty(tree, '__fcc_registry_included', {
      value: includeRegistry || !!this._registryData,
      enumerable: false,
    });
    return tree;
  }

  _resolveEntityValuePath(stateObj, path, cachedTree) {
    if (!stateObj || path === undefined || path === null) return undefined;
    const needsRegistry = metadataPathNeedsRegistry(path);
    const tree = (!cachedTree || (needsRegistry && !cachedTree.__fcc_registry_included))
      ? this._buildEntityValueTree(stateObj, needsRegistry)
      : cachedTree;
    if (!tree) return undefined;
    return this._getByPath(tree, String(path));
  }

  _buildDateForInputDatetime(stateObj) {
    if (!stateObj) return null;
    const attrs = stateObj.attributes || {};
    const hasDate = !!attrs.has_date;
    const hasTime = !!attrs.has_time;
    const stateStr = typeof stateObj.state === 'string' ? stateObj.state : '';
    let dateFromState = null;

    if (hasDate || hasTime) {
      let year;
      let month;
      let day;
      if (hasDate) {
        const matchDate = stateStr.match(/(\d{4})-(\d{2})-(\d{2})/);
        if (matchDate) {
          year = Number(matchDate[1]);
          month = Number(matchDate[2]);
          day = Number(matchDate[3]);
        }
      }
      let hours = 0;
      let minutes = 0;
      let seconds = 0;
      if (hasTime) {
        const matchTime = stateStr.match(/(\d{2}):(\d{2})(?::(\d{2}))?/);
        if (matchTime) {
          hours = Number(matchTime[1]);
          minutes = Number(matchTime[2]);
          seconds = Number(matchTime[3] || '0');
        }
      }
      if (hasDate) {
        const result = new Date(
          year || 1970,
          (month || 1) - 1,
          day || 1,
          hasTime ? hours : 0,
          hasTime ? minutes : 0,
          hasTime ? seconds : 0,
        );
        if (!Number.isNaN(result.getTime())) dateFromState = result;
      } else if (hasTime) {
        const now = new Date();
        const result = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          hours,
          minutes,
          seconds,
        );
        if (!Number.isNaN(result.getTime())) dateFromState = result;
      }
    }

    if (dateFromState) return dateFromState;
    return this._parseDateLikeValue(stateStr);
  }

  _parseDateLikeValue(raw) {
    if (raw === undefined || raw === null) return null;
    if (raw instanceof Date) {
      return Number.isNaN(raw.getTime()) ? null : new Date(raw.getTime());
    }
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) return null;
      const abs = Math.abs(raw);
      const millis = abs >= 1e12 ? raw : raw * 1000;
      const date = new Date(millis);
      return Number.isNaN(date.getTime()) ? null : date;
    }
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
      const parsed = Date.parse(normalized);
      if (!Number.isNaN(parsed)) return new Date(parsed);
      const asNumber = Number(trimmed);
      if (Number.isFinite(asNumber)) return this._parseDateLikeValue(asNumber);
    }
    return null;
  }

  _formatDateWithPattern(date, pattern, rawValue = '') {
    if (!pattern) return null;
    const hasDate = (date instanceof Date) && !Number.isNaN(date.getTime());
    const rawStr = rawValue === null || rawValue === undefined ? '' : String(rawValue);
    const locale = hasDate
      ? (this?.hass?.locale?.language || this?.hass?.language || (typeof navigator !== 'undefined' ? navigator.language : 'en') || 'en')
      : undefined;
    const tokens = ['YYYY','MMMM','REL_SHORT_AGO_ROUNDED','REL_SHORT_ROUNDED','REL_SHORT_AGO','REL_SHORT','REL','AMPM','ampm','YY','MM','M','DD','D','HH','H','hh','h','mm','m','ss','s','RAW'];
    const mapping = { 'RAW': rawStr };
    if (hasDate) {
      const hours24 = date.getHours();
      Object.assign(mapping, {
        'YYYY': String(date.getFullYear()),
        'MMMM': new Intl.DateTimeFormat(locale, { month: 'long' }).format(date),
        'REL_SHORT_AGO_ROUNDED': this._formatRelativeAgoText(date, locale, { short: true, rounded: true }),
        'REL_SHORT_ROUNDED': this._formatRelativeDurationText(date, locale, { short: true, rounded: true }),
        'REL_SHORT_AGO': this._formatRelativeAgoText(date, locale, { short: true }),
        'REL_SHORT': this._formatRelativeDurationText(date, locale, { short: true }),
        'REL': this._formatRelativeDurationText(date, locale),
        'YY': String(date.getFullYear()).slice(-2).padStart(2, '0'),
        'MM': String(date.getMonth() + 1).padStart(2, '0'),
        'M': String(date.getMonth() + 1),
        'DD': String(date.getDate()).padStart(2, '0'),
        'D': String(date.getDate()),
        'HH': String(hours24).padStart(2, '0'),
        'H': String(hours24),
        'hh': String(((hours24 % 12) || 12)).padStart(2, '0'),
        'h': String(((hours24 % 12) || 12)),
        'AMPM': hours24 >= 12 ? 'PM' : 'AM',
        'ampm': hours24 >= 12 ? 'pm' : 'am',
        'mm': String(date.getMinutes()).padStart(2, '0'),
        'm': String(date.getMinutes()),
        'ss': String(date.getSeconds()).padStart(2, '0'),
        's': String(date.getSeconds()),
      });
    }
    try {
      const pat = String(pattern || '');
      let out = '';
      for (let i = 0; i < pat.length;) {
        const ch = pat[i];
        if (ch === '[') {
          const end = pat.indexOf(']', i + 1);
          if (end === -1) {
            out += '[';
            i += 1;
            continue;
          }
          out += pat.slice(i + 1, end);
          i = end + 1;
          continue;
        }
        let matched = false;
        for (const token of tokens) {
          if (pat.startsWith(token, i) && Object.prototype.hasOwnProperty.call(mapping, token)) {
            out += mapping[token];
            i += token.length;
            matched = true;
            break;
          }
        }
        if (!matched) {
          out += ch;
          i += 1;
        }
      }
      return out;
    } catch (_e) {
      return null;
    }
  }

  _formatRelativeDurationText(date, locale, opts = {}) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
    const now = Date.now();
    const diff = now - date.getTime();
    if (!Number.isFinite(diff)) return '';
    return this._formatRelativeDurationFromMs(Math.abs(diff), locale, opts);
  }

  _relativeTimeUnits() {
    return [
      { unit: 'year', ms: 365 * 24 * 60 * 60 * 1000 },
      { unit: 'month', ms: 30 * 24 * 60 * 60 * 1000 },
      { unit: 'week', ms: 7 * 24 * 60 * 60 * 1000 },
      { unit: 'day', ms: 24 * 60 * 60 * 1000 },
      { unit: 'hour', ms: 60 * 60 * 1000 },
      { unit: 'minute', ms: 60 * 1000 },
      { unit: 'second', ms: 1000 },
    ];
  }

  _formatRelativeNowText(locale, short = false) {
    try {
      return new Intl.RelativeTimeFormat(locale || undefined, {
        numeric: 'auto',
        style: short ? 'narrow' : 'long',
      }).format(0, 'second');
    } catch (_e) {
      return 'now';
    }
  }

  _formatRelativeDurationFromMs(absMs, locale, opts = {}) {
    if (!Number.isFinite(absMs)) return '';
    const short = !!opts?.short;
    const rounded = !!opts?.rounded;
    const maxParts = rounded ? 1 : Math.max(1, Number.isInteger(opts?.maxParts) ? opts.maxParts : 2);
    if (absMs < RELATIVE_NOW_TOLERANCE_MS) return this._formatRelativeNowText(locale, short);
    const units = this._relativeTimeUnits();
    if (rounded) {
      let idx = units.findIndex((u) => absMs >= u.ms);
      if (idx === -1) idx = units.length - 1;
      let unit = units[idx];
      let value = Math.max(1, Math.round(absMs / unit.ms));
      while (idx > 0 && value * unit.ms >= units[idx - 1].ms) {
        idx -= 1;
        unit = units[idx];
        value = Math.max(1, Math.round(absMs / unit.ms));
      }
      return this._formatRelativeDurationUnit(value, unit.unit, locale, short);
    }
    const baseUnit = units.find((u) => absMs >= u.ms) || units[units.length - 1];
    const parts = [];
    const baseValue = Math.max(1, Math.floor(absMs / baseUnit.ms));
    const baseText = this._formatRelativeDurationUnit(baseValue, baseUnit.unit, locale, short);
    if (baseText) parts.push(baseText);
    let remainder = absMs - (baseValue * baseUnit.ms);
    for (let idx = units.indexOf(baseUnit) + 1; idx < units.length && parts.length < maxParts; idx += 1) {
      const unit = units[idx];
      if (remainder >= unit.ms) {
        const value = Math.floor(remainder / unit.ms);
        if (value > 0) {
          const formatted = this._formatRelativeDurationUnit(value, unit.unit, locale, short);
          if (formatted) parts.push(formatted);
          remainder -= value * unit.ms;
        }
      }
    }
    return parts.join(short ? ' ' : ' ');
  }

  _formatRelativeAgoText(date, locale, opts = {}) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
    const now = Date.now();
    const diff = now - date.getTime();
    if (!Number.isFinite(diff)) return '';
    const absMs = Math.abs(diff);
    const short = !!opts?.short;
    const rounded = !!opts?.rounded;
    const rtfStyle = short ? 'narrow' : 'long';
    if (absMs < RELATIVE_NOW_TOLERANCE_MS) return this._formatRelativeNowText(locale, short);
    if (short || rounded) {
      const duration = this._formatRelativeDurationFromMs(absMs, locale, { short, rounded });
      return this._formatRelativeDirectionText(duration, diff, locale, { short });
    }
    const units = this._relativeTimeUnits();
    const baseUnit = units.find((u) => absMs >= u.ms) || units[units.length - 1];
    const baseValue = Math.max(1, Math.floor(absMs / baseUnit.ms));
    const signedValue = diff >= 0 ? -baseValue : baseValue;
    try {
      return new Intl.RelativeTimeFormat(locale || undefined, { numeric: 'always', style: rtfStyle }).format(signedValue, baseUnit.unit);
    } catch (_e) {
      const duration = this._formatRelativeDurationUnit(baseValue, baseUnit.unit, locale, short);
      return diff >= 0 ? `${duration} ago` : `in ${duration}`;
    }
  }

  _formatRelativeDirectionText(duration, diff, locale, opts = {}) {
    if (!duration) return '';
    const future = diff < 0;
    const lang = String(locale || '').trim().toLowerCase().split(/[-_]/)[0];
    const affixesByLang = {
      de: { past: { prefix: 'vor ' }, future: { prefix: 'in ' } },
      en: { past: { suffix: ' ago' }, future: { prefix: 'in ' } },
      it: { past: { suffix: ' fa' }, future: { prefix: 'tra ' } },
      pl: { past: { suffix: ' temu' }, future: { prefix: 'za ' } },
    };
    const affixes = affixesByLang[lang]?.[future ? 'future' : 'past'];
    if (affixes) return `${affixes.prefix || ''}${duration}${affixes.suffix || ''}`.trim();
    return this._formatRelativeDirectionTextFromIntl(duration, diff, locale, opts);
  }

  _formatRelativeDirectionTextFromIntl(duration, diff, locale, opts = {}) {
    const short = !!opts?.short;
    const rtfStyle = short ? 'narrow' : 'long';
    try {
      const rtf = new Intl.RelativeTimeFormat(locale || undefined, { numeric: 'always', style: rtfStyle });
      if (typeof rtf.formatToParts === 'function') {
        const parts = rtf.formatToParts(diff >= 0 ? -1 : 1, 'second');
        const numberTypes = new Set(['integer', 'group', 'decimal', 'fraction', 'minusSign', 'plusSign']);
        const firstNumberIdx = parts.findIndex((part) => numberTypes.has(part.type));
        let lastNumberIdx = -1;
        for (let idx = parts.length - 1; idx >= 0; idx -= 1) {
          if (numberTypes.has(parts[idx].type)) {
            lastNumberIdx = idx;
            break;
          }
        }
        if (firstNumberIdx !== -1 && lastNumberIdx !== -1) {
          let prefix = parts.slice(0, firstNumberIdx).map((part) => part.value).join('');
          let suffix = parts.slice(lastNumberIdx + 1).map((part) => part.value).join('');
          const unitText = this._formatRelativeDurationUnit(1, 'second', locale, short).replace(/^1/, '');
          const unitTrimmed = unitText.trim();
          if (unitTrimmed) {
            const escaped = unitTrimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            prefix = prefix.replace(new RegExp(`[\\s\\u00A0\\u202F]*${escaped}[\\s\\u00A0\\u202F]*$`, 'u'), '');
            suffix = suffix.replace(new RegExp(`^[\\s\\u00A0\\u202F]*${escaped}[\\s\\u00A0\\u202F]*`, 'u'), '');
          }
          return `${prefix}${duration}${suffix}`.trim();
        }
      }
    } catch (_e) {
      // fall back below
    }
    return diff >= 0 ? `${duration} ago` : `in ${duration}`;
  }

  _formatRelativeDurationUnit(value, unit, locale, short = false) {
    if (!Number.isFinite(value) || value <= 0) return '';
    try {
      let formatted = new Intl.NumberFormat(locale || undefined, {
        style: 'unit',
        unit,
        unitDisplay: short ? 'narrow' : 'long',
        maximumFractionDigits: 0,
      }).format(value);
      if (short) {
        formatted = formatted
          .replace(/[\s\u00A0\u202F]+/g, '')
          .replace(/[\u2010\u2011\u2012\u2013\u2014-]+/g, '')
          .replace(/\./g, '');
      }
      return formatted;
    } catch (_e) {
      if (short) {
        const shortFallback = {
          year: 'y',
          month: 'mo',
          week: 'w',
          day: 'd',
          hour: 'h',
          minute: 'm',
          second: 's',
        };
        const suffix = shortFallback[unit] || (unit ? unit[0] : '');
        return `${value}${suffix}`;
      }
      const plural = value === 1 ? '' : 's';
      return `${value} ${unit}${plural}`;
    }
  }

  _literalizePattern(pattern) {
    if (!pattern) return '';
    const pat = String(pattern);
    let out = '';
    for (let i = 0; i < pat.length;) {
      const ch = pat[i];
      if (ch === '[') {
        const end = pat.indexOf(']', i + 1);
        if (end === -1) {
          out += ch;
          i += 1;
          continue;
        }
        out += pat.slice(i + 1, end);
        i = end + 1;
        continue;
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  _formatCellDateValue(cell, stateObj, raw, isAttr) {
    const pattern = cell?.datetime_format;
    if (!pattern) return null;
    const rawStr = raw === undefined || raw === null ? '' : String(raw);
    let date = null;
    if (!isAttr) {
      const entityId = String(cell?.value || '');
      if (entityId.startsWith('input_datetime.')) {
        date = this._buildDateForInputDatetime(stateObj);
      }
    }
    if (!date) {
      date = this._parseDateLikeValue(raw);
    }
    if (date) {
      const formatted = this._formatDateWithPattern(date, pattern, rawStr);
      if (formatted !== null && formatted !== undefined) return formatted;
    }
    const formattedRaw = this._formatDateWithPattern(null, pattern, rawStr);
    if (formattedRaw !== null && formattedRaw !== undefined) return formattedRaw;
    return this._literalizePattern(pattern);
  }

  _rescaleIfConfigured(cell, n) {
    const a = Number(cell?.scale_in_min);
    const b = Number(cell?.scale_in_max);
    const c = Number(cell?.scale_out_min);
    const d = Number(cell?.scale_out_max);
    if (![a, b, c, d].every(Number.isFinite) || a === b) return n;
    let t = (n - a) / (b - a);
    // domyślnie: clamp do [0,1] — zachowuje się „intuicyjnie” dla zakresów typu 0–255 -> 0–100
    t = Math.max(0, Math.min(1, t));
    return c + t * (d - c);
  }

  _rescaleOutputToInput(cell, n) {
    const a = Number(cell?.scale_in_min);
    const b = Number(cell?.scale_in_max);
    const c = Number(cell?.scale_out_min);
    const d = Number(cell?.scale_out_max);
    if (![a, b, c, d].every(Number.isFinite) || c === d) return n;
    const t = (Number(n) - c) / (d - c);
    const clamped = Math.max(0, Math.min(1, t));
    return a + clamped * (b - a);
  }

  _normalizePrecision(precision) {
    if (precision === null || precision === undefined || precision === '') return null;
    const parsed = Number(precision);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  _inferFractionDigits(value) {
    if (!Number.isFinite(value)) return 0;
    const absVal = Math.abs(value);
    let str = absVal.toString();
    if (str.includes('e') || str.includes('E')) str = absVal.toPrecision(6);
    if (!str.includes('.')) return 0;
    const fractional = str.split('.')[1];
    const trimmed = fractional.replace(/0+$/, '');
    return Math.max(0, Math.min(trimmed.length, 6));
  }

  _normalizeLocaleCode(code) {
    if (typeof code !== 'string' || !code.length) return undefined;
    let normalized = code.trim();
    const atIndex = normalized.indexOf('@');
    if (atIndex !== -1) normalized = normalized.slice(0, atIndex);
    const dotIndex = normalized.indexOf('.');
    if (dotIndex !== -1) normalized = normalized.slice(0, dotIndex);
    normalized = normalized.replace(/_/g, '-');
    return normalized || undefined;
  }

  _resolveNumberLocale(locale, prefInput) {
    const navLang = (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : undefined;
    const hassLang = this._normalizeLocaleCode(this?.hass?.language);
    const normalizedPref = (prefInput || 'language').toLowerCase();
    const pref = normalizedPref.replace(/-/g, '_');

    switch (pref) {
      case 'comma_decimal':
        return ['en-US', 'en'];
      case 'decimal_comma':
        return ['de', 'es', 'it'];
      case 'space_comma':
        return ['fr', 'sv', 'cs'];
      case 'system':
        return undefined;
      case 'language':
      case 'auto':
      default: {
        const langCode = this._normalizeLocaleCode(locale?.language) || hassLang || navLang;
        return langCode || undefined;
      }
    }
  }

  _formatNumberByLocale(value, precision) {
    if (!Number.isFinite(value)) return String(value);
    const locale = this.hass?.locale;
    const prefRaw = typeof locale?.number_format === 'string' ? locale.number_format : 'language';
    const pref = prefRaw.toLowerCase().replace(/-/g, '_');
    const normalizedPrecision = this._normalizePrecision(precision);

    if (pref === 'none') {
      return normalizedPrecision !== null ? value.toFixed(normalizedPrecision) : String(value);
    }

    const inferredFractionDigits = normalizedPrecision !== null ? normalizedPrecision : this._inferFractionDigits(value);
    const maxFractionDigits = Math.min(Math.max(inferredFractionDigits, normalizedPrecision !== null ? normalizedPrecision : 0), 20);

    const options = {
      useGrouping: true,
      minimumFractionDigits: normalizedPrecision !== null ? normalizedPrecision : 0,
      maximumFractionDigits: maxFractionDigits,
    };

    const localeCode = this._resolveNumberLocale(locale, pref);

    try {
      const nfLocale = localeCode || undefined;
      return new Intl.NumberFormat(nfLocale, options).format(value);
    } catch (_e) {
      return normalizedPrecision !== null ? value.toFixed(normalizedPrecision) : String(value);
    }
  }

  _sanitizeSortString(value) {
    if (value === undefined || value === null) return '';
    return String(value).trim();
  }

  _normalizeDynamicEntityDisplay(mode) {
    const raw = typeof mode === 'string' ? mode.trim().toLowerCase() : '';
    if (raw === 'icon' || raw === 'icon_value') return raw;
    if (raw === 'camera' || raw === 'camera_stream' || raw === 'camera-stream' || raw === 'stream') return 'camera_stream';
    if (raw === 'camera_snapshot' || raw === 'camera-snapshot' || raw === 'snapshot') return 'camera_snapshot';
    return 'value';
  }

  _resolveDynamicEntityOverwrite(cell, dyn) {
    if (!dyn || (dyn.overwrite || '').toLowerCase() !== 'entity') return null;
    const fallbackEntity = cell?.type === 'entity' ? cell?.value : '';
    const targetEntity = dyn.overwrite_entity || dyn.entity || fallbackEntity || '';
    if (!targetEntity) return null;
    const stateObj = this.hass?.states?.[targetEntity];
    if (!stateObj) return null;
    let attrPath = dyn.overwrite_attr !== undefined ? dyn.overwrite_attr : dyn.attr;
    if ((attrPath === undefined || attrPath === null || attrPath === '') && targetEntity === (cell?.value || '') && cell?.attribute) {
      attrPath = cell.attribute;
    }
    const stub = { type: 'entity', value: targetEntity };
    if (cell?.precision !== undefined) stub.precision = cell.precision;
    if (cell?.scale !== undefined) stub.scale = cell.scale;
    if (dyn.overwrite_datetime_format !== undefined) stub.datetime_format = dyn.overwrite_datetime_format;
    const setNumber = (key, raw) => {
      if (raw === undefined || raw === null || raw === '') return;
      const n = Number(raw);
      if (Number.isFinite(n)) stub[key] = n;
    };
    setNumber('scale_in_min', dyn.overwrite_scale_in_min);
    setNumber('scale_in_max', dyn.overwrite_scale_in_max);
    setNumber('scale_out_min', dyn.overwrite_scale_out_min);
    setNumber('scale_out_max', dyn.overwrite_scale_out_max);
    if (attrPath !== undefined && attrPath !== null && attrPath !== '') {
      stub.attribute = String(attrPath);
      stub.use_entity_unit = false;
      if (dyn.overwrite_unit !== undefined) stub.unit = dyn.overwrite_unit;
    } else if (dyn.overwrite_unit !== undefined) {
      stub.unit = dyn.overwrite_unit;
    }
    const displayMode = this._normalizeDynamicEntityDisplay(dyn.overwrite_entity_display);
    if (displayMode !== 'value') stub.entity_display = displayMode;
    const display = this._formatEntityCell(stub, stateObj, true);
    return { display, stateObj, mode: displayMode };
  }

  _getDynamicEntityOverwriteValue(cell, dyn) {
    const resolved = this._resolveDynamicEntityOverwrite(cell, dyn);
    return resolved ? resolved.display : '';
  }

  _renderDynamicEntityContent(cell, dyn, textDecoration) {
    const resolved = this._resolveDynamicEntityOverwrite(cell, dyn);
    if (!resolved) return null;
    const mode = resolved.mode || 'value';
    const textDisplay = resolved.display != null ? String(resolved.display) : '';
    if (mode === 'camera_stream' || mode === 'camera_snapshot') {
      const cam = this._renderCameraContent(cell, resolved.stateObj, mode);
      if (cam !== null && cam !== undefined && cam !== '') return cam;
      return textDisplay;
    }
    if (mode === 'icon' || mode === 'icon_value') {
      const iconTemplate = this._renderEntityIconTemplate(cell, resolved.stateObj, dyn);
      if (mode === 'icon') return iconTemplate || textDisplay;
      let deco = textDecoration;
      if (deco === undefined) {
        const st = cell?.style || {};
        const underline = st.underline === undefined ? false : !!st.underline;
        const strike = !!st.strike;
        const decos = [];
        if (underline) decos.push('underline');
        if (strike) decos.push('line-through');
        deco = decos.length ? decos.join(' ') : 'none';
      }
      const decoStyle = deco && deco !== 'none' ? `text-decoration:${deco}` : '';
      const textSpan = decoStyle
        ? html`<span class="celltext" style=${decoStyle}>${textDisplay}</span>`
        : html`<span class="celltext">${textDisplay}</span>`;
      return iconTemplate
        ? html`<span class="fc-entity-icon-text">${iconTemplate}${textSpan}</span>`
        : textSpan;
    }
    return textDisplay;
  }

  _renderIconWithOptionalText(iconName, dyn, cell, textDecoration = null, stateObj = undefined) {
    const hasIcon = iconName !== undefined && iconName !== null && iconName !== '';
    const iconTemplate = hasIcon
      ? html`<ha-icon style=${this._buildIconStyle(cell, dyn, stateObj)} icon="${iconName}"></ha-icon>`
      : null;
    const rawText = dyn?.icon_text;
    const textValue = rawText !== undefined && rawText !== null ? String(rawText) : '';
    const hasText = textValue !== '';
    if (!iconTemplate && !hasText) return '';

    const decoStyle = textDecoration && textDecoration !== 'none' ? `text-decoration:${textDecoration}` : '';
    const textSpan = hasText
      ? (decoStyle
        ? html`<span class="celltext" style=${decoStyle}>${textValue}</span>`
        : html`<span class="celltext">${textValue}</span>`)
      : null;

    if (iconTemplate && textSpan) return html`<span class="fc-entity-icon-text">${iconTemplate}${textSpan}</span>`;
    if (iconTemplate) return iconTemplate;
    return textSpan || '';
  }

  _getChartStateText(cell) {
    const entityId = typeof cell?.value === 'string' ? cell.value.trim() : '';
    if (!entityId) return '';
    const stateObj = this.hass?.states?.[entityId];
    if (!stateObj) return '';
    const attr = chartAttrPath(cell?.attribute);
    const raw = attr ? chartReadAttr(stateObj.attributes, attr) : stateObj.state;
    if (raw === undefined || raw === null || typeof raw === 'object') return '';
    return String(raw);
  }

  _chartCellFromOverwrite(cell, dyn) {
    const fromRule = typeof dyn?.overwrite_entity === 'string' ? dyn.overwrite_entity.trim() : '';
    const fromCell = typeof cell?.value === 'string' ? cell.value.trim() : '';
    const fromCond = typeof dyn?.entity === 'string' ? dyn.entity.trim() : '';
    const entity = fromRule || (fromCell.includes('.') ? fromCell : '') || fromCond;
    const next = { ...(cell || {}), type: 'chart', value: entity };
    if (dyn?.overwrite_attr !== undefined) {
      const ruleAttr = chartAttrPath(dyn.overwrite_attr);
      next.attribute = ruleAttr || undefined;
    } else if (entity && entity === fromCell && cell?.attribute) {
      next.attribute = cell.attribute;
    } else {
      next.attribute = undefined;
    }
    if (dyn?.overwrite_chart_hours != null && dyn.overwrite_chart_hours !== '') next.chart_hours = dyn.overwrite_chart_hours;
    if (dyn?.overwrite_chart_height != null && dyn.overwrite_chart_height !== '') next.chart_height = dyn.overwrite_chart_height;
    if (dyn?.chart_style) next.chart_style = dyn.chart_style;
    next.chart_gaps = dyn?.chart_gaps === true;
    next.chart_nice = dyn?.chart_nice === true;
    next.chart_avg = dyn?.chart_avg === true;
    next.chart_lines = Array.isArray(dyn?.chart_lines) ? dyn.chart_lines : [];
    next.chart_value = dyn?.chart_value === true;
    next.chart_tooltip = dyn?.chart_tooltip === true;
    next.chart_axis_y = dyn?.chart_axis_y === true;
    next.chart_axis_x = dyn?.chart_axis_x === true;
    return next;
  }

  _renderDynamicChartContent(cell, dyn) {
    if (!dyn || String(dyn.overwrite || '').toLowerCase() !== 'chart') return null;
    return this._renderChartSvg(this._chartCellFromOverwrite(cell, dyn));
  }

  _resolveDynamicOverwriteContent(cell, dyn, textDecoration) {
    if (!dyn) return null;
    const overwrite = (dyn.overwrite || '').toLowerCase();
    if (overwrite === 'chart') return this._renderDynamicChartContent(cell, dyn);
    if (overwrite === 'icon') {
      const iconName = dyn.icon != null ? String(dyn.icon) : '';
      return this._renderIconWithOptionalText(iconName, dyn, cell, textDecoration);
    }
    if (overwrite === 'text') {
      if (dyn.text != null) return dyn.text;
      if (dyn.mask != null) return dyn.mask;
      return '';
    }
    if (overwrite === 'entity') {
      const dynContent = this._renderDynamicEntityContent(cell, dyn, textDecoration);
      if (dynContent !== null && dynContent !== undefined && dynContent !== '') return dynContent;
      if (dyn.mask != null) return dyn.mask;
      return '';
    }
    if (overwrite === 'hide') {
      if (dyn.mask != null) return dyn.mask;
      return '';
    }
    if (dyn.hide) {
      if (dyn.mask != null) return dyn.mask;
      return '';
    }
    return null;
  }

  _resolveDisplayWithDynamics(baseValue, dyn, cell) {
    if (!dyn) return baseValue ?? '';
    const overwrite = (dyn.overwrite || '').toLowerCase();
    if (overwrite === 'icon') {
      if (dyn.icon_text !== undefined && dyn.icon_text !== null && dyn.icon_text !== '') return String(dyn.icon_text);
      return dyn.icon != null ? String(dyn.icon) : '';
    }
    if (overwrite === 'text') {
      if (dyn.text != null) return String(dyn.text);
      if (dyn.mask != null) return String(dyn.mask);
      return '';
    }
    if (overwrite === 'entity') {
      const dynamicValue = this._getDynamicEntityOverwriteValue(cell, dyn);
      if (dynamicValue !== undefined && dynamicValue !== null && dynamicValue !== '') return dynamicValue;
      if (dyn.mask != null) return String(dyn.mask);
      return '';
    }
    if (overwrite === 'chart') {
      const chartCell = this._chartCellFromOverwrite(cell, dyn);
      return this._getChartStateText(chartCell);
    }
    if (overwrite === 'hide' || dyn.hide) {
      if (dyn.mask != null) return String(dyn.mask);
      return '';
    }
    return baseValue ?? '';
  }

  _buildSortKey(displayValue, tertiaryValue) {
    const display = this._sanitizeSortString(displayValue);
    const tertiaryBase = this._sanitizeSortString(tertiaryValue !== undefined ? tertiaryValue : display);
    return {
      primary: display.toLowerCase(),
      secondary: display,
      tertiary: tertiaryBase.toLowerCase(),
    };
  }

  _getCellSortKey(row, colIndex) {
    const cells = Array.isArray(row?.cells) ? row.cells : [];
    const cell = cells[colIndex] ?? { type: 'string', value: '', align: 'right' };
    const type = cell?.type || 'string';

    if (type === 'chart') {
      const stateText = this._getChartStateText(cell);
      const dyn = this._evaluateDynColor(cell, type, stateText);
      const shown = this._resolveDisplayWithDynamics(stateText, dyn, cell);
      return this._buildSortKey(shown);
    }

    if (type === 'icon') {
      const base = cell?.value != null ? String(cell.value) : '';
      const dyn = this._evaluateDynColor(cell, type, base);
      const shown = this._resolveDisplayWithDynamics(base, dyn, cell);
      return this._buildSortKey(shown);
    }

    if (type === 'entity') {
      const entityId = cell?.value != null ? String(cell.value) : '';
      const stateObj = entityId ? this.hass?.states?.[entityId] : undefined;
      const displayRaw = stateObj ? this._formatEntityCell(cell, stateObj) : '';
      const display = displayRaw != null ? String(displayRaw) : '';
      const dyn = this._evaluateDynColor(cell, type, display);
      const shown = this._resolveDisplayWithDynamics(display, dyn, cell);
      return this._buildSortKey(shown);
    }

    const base = cell?.value != null ? String(cell.value) : '';
    const dyn = this._evaluateDynColor(cell, type, base);
    const shown = this._resolveDisplayWithDynamics(base, dyn, cell);
    return this._buildSortKey(shown);
  }
  _compareSortKeys(left, right, sortDesc) {
    if (!left || !right) return 0;
    const direction = sortDesc ? -1 : 1;
    let diff = left.primary.localeCompare(right.primary, undefined, SORT_LOCALE_OPTS);
    if (diff !== 0) return diff * direction;
    diff = left.secondary.localeCompare(right.secondary, undefined, SORT_LOCALE_OPTS);
    if (diff !== 0) return diff * direction;
    diff = left.tertiary.localeCompare(right.tertiary, undefined, SORT_LOCALE_OPTS);
    if (diff !== 0) return diff * direction;
    return 0;
  }

  _sortBodyRows(rows, sortColumns, sortDesc) {
    if (!Array.isArray(rows) || !rows.length) return rows;
    if (!Array.isArray(sortColumns) || !sortColumns.length) return rows;

    const sortSegment = (segment) => {
      if (!segment.length) return [];
      const prepared = segment.map((row, index) => ({
        row,
        index,
        keys: sortColumns.map((colIdx) => this._getCellSortKey(row, colIdx)),
      }));
      prepared.sort((a, b) => {
        for (let i = 0; i < sortColumns.length; i += 1) {
          const diff = this._compareSortKeys(a.keys[i], b.keys[i], sortDesc);
          if (diff !== 0) return diff;
        }
        return a.index - b.index;
      });
      return prepared.map((entry) => entry.row);
    };

    const result = [];
    let segment = [];
    rows.forEach((row) => {
      if ((row?.type || '') === 'separator') {
        if (segment.length) {
          result.push(...sortSegment(segment));
          segment = [];
        }
        result.push(row);
      } else {
        segment.push(row);
      }
    });
    if (segment.length) result.push(...sortSegment(segment));
    return result;
  }

  // === Simple input entity controls (input_boolean / input_number / input_select) ===
  _renderEntityControl(cell, stateObj, entityId) {
    const domain = (entityId || '').split('.')[0];
    if (domain === 'input_boolean' || domain === 'switch') {
      const checked = stateObj?.state === 'on';
      const controlNode = html`<input class="ctrl-switch" type="checkbox" .checked=${checked}
        @change=${(e) => this._onToggleBoolean(entityId, !!e.target.checked)} />`;
      const side = this._booleanControlValueSide(cell);
      return this._renderSwitchWithValue(cell, entityId, controlNode, this._formatEntityCell(cell, stateObj, true), side, () => {
        const isOn = this.hass?.states?.[entityId]?.state === 'on';
        this._onToggleBoolean(entityId, !isOn);
      });
    }
    if (domain === 'input_number' || domain === 'number') {
      const attrs = stateObj?.attributes || {};
      const rawMin = Number(attrs.min);
      const rawMax = Number(attrs.max);
      let min = Number.isFinite(rawMin) ? rawMin : 0;
      let max = Number.isFinite(rawMax) ? rawMax : 100;
      if (max < min) {
        const tmp = min;
        min = max;
        max = tmp;
      }
      const stepRaw = attrs.step;
      let stepAttr;
      let stepForCalc;
      if (stepRaw === 'any' || stepRaw === undefined || stepRaw === null) {
        stepAttr = 'any';
        stepForCalc = null;
      } else {
        const parsedStep = Number(stepRaw);
        if (Number.isFinite(parsedStep) && parsedStep > 0) {
          stepAttr = parsedStep;
          stepForCalc = parsedStep;
        } else {
          stepAttr = 1;
          stepForCalc = 1;
        }
      }
      const integerStep = Number.isFinite(stepForCalc) && Number.isInteger(stepForCalc);
      const modeRaw = typeof attrs.mode === 'string' ? attrs.mode.trim().toLowerCase() : '';
      const effectiveMode = modeRaw === 'box' ? 'box' : 'slider';
      const draft = this._getNumberDraft(entityId);
      const stateValue = Number(stateObj?.state);
      let controlValue = Number.isFinite(stateValue) ? stateValue : min;
      if (draft !== undefined && draft !== null && draft !== '') {
        const draftNum = Number(draft);
        if (Number.isFinite(draftNum)) controlValue = draftNum;
      }
      controlValue = this._clampNumber(controlValue, min, max);
      const stepForButtons = this._numberStepForButtons(min, max, stepForCalc);
      const epsilon = Math.max(stepForButtons * 1e-6, 1e-9);
      const minusButton = this._renderNumberStepButton(
        entityId, -1, controlValue <= min + epsilon, min, max, stepForButtons);
      const plusButton = this._renderNumberStepButton(
        entityId, 1, controlValue >= max - epsilon, min, max, stepForButtons);
      const stepPosition = this._normalizeStepButtonsPosition(cell?.step_buttons_position);
      const buttonsOn = cell?.step_buttons === true;
      if (effectiveMode === 'box') {
        const inputValueRaw = draft !== undefined && draft !== null ? draft : (stateObj?.state ?? '');
        let inputValue = String(inputValueRaw);
        if (integerStep && inputValue && inputValue.includes('.')) {
          const num = Number(inputValue);
          if (Number.isFinite(num) && Number.isInteger(Math.round(num))) {
            inputValue = String(Math.round(num));
          }
        }
        const numberInput = html`<input class="ctrl-input" type="number" min="${min}" max="${max}" step="${stepAttr}"
            .value=${live(String(inputValue))}
            @focus=${() => this._onNumberFocus(entityId)}
            @blur=${() => this._onNumberBlur(entityId)}
            @input=${(e) => this._onNumberInput(e, entityId)}
            @change=${(e) => this._onNumberChange(e, entityId, min, max, stepForCalc)} />`;
        if (!buttonsOn) return html`<span class="ctrl-wrap">${numberInput}</span>`;
        const order = this._attrSliderValueOrder(stepPosition, 'hidden');
        const parts = { minus: minusButton, plus: plusButton, slider: numberInput, value: nothing };
        return html`<span class=${`ctrl-wrap ctrl-step-buttons ctrl-step-buttons-${stepPosition}`}>${order.map((key) => parts[key])}</span>`;
      }
      const showSlider = cell?.show_slider !== false;
      const displayState = stateObj
        ? { ...stateObj, state: String(controlValue) }
        : { state: String(controlValue), attributes: {}, entity_id: entityId };
      const valuePosition = this._resolveNumberSliderValuePosition(cell);
      const valueNode = valuePosition === 'hidden'
        ? nothing
        : this._renderValueInscription(
          cell,
          entityId,
          showSlider ? 'ctrl-value' : 'ctrl-stepper-value',
          this._formatEntityCell(cell, displayState),
          () => this._openMoreInfo(entityId),
        );
      if (!showSlider) {
        return html`<span class=${`ctrl-wrap ctrl-stepper ctrl-stepper-${stepPosition}`}>
          ${this._stepButtonLayout(stepPosition, minusButton, valueNode, plusButton)}
        </span>`;
      }
      const rangeInput = html`<input class="ctrl-range" type="range" min="${min}" max="${max}" step="${stepAttr}"
          .value=${String(controlValue)}
          @pointerdown=${(e) => this._onNumberSliderPointerDown(e, entityId)}
          @pointermove=${(e) => this._onNumberSliderPointerMove(e, entityId)}
          @pointerup=${(e) => this._onNumberSliderPointerUp(e, entityId)}
          @pointercancel=${(e) => this._onNumberSliderPointerUp(e, entityId)}
          @focus=${() => this._onNumberFocus(entityId)}
          @blur=${() => this._onNumberBlur(entityId)}
          @input=${(e) => this._onNumberInput(e, entityId)}
          @change=${(e) => this._onNumberChange(e, entityId, min, max, stepForCalc)} />`;
      const order = this._attrSliderValueOrder(buttonsOn ? stepPosition : 'none', valuePosition);
      const parts = {
        minus: buttonsOn ? minusButton : nothing,
        plus: buttonsOn ? plusButton : nothing,
        slider: rangeInput,
        value: valueNode,
      };
      const wrapClass = buttonsOn
        ? `ctrl-wrap ctrl-step-buttons ctrl-step-buttons-${stepPosition}`
        : 'ctrl-wrap';
      return html`<span class=${wrapClass}>${order.map((key) => parts[key])}</span>`;
    }
    if (domain === 'input_select' || domain === 'select') {
      const rawOpts = stateObj?.attributes?.options;
      const opts = Array.isArray(rawOpts) ? rawOpts.map(o => String(o)) : [];
      const cur = String(stateObj?.state ?? '');
      return html`<select class="ctrl-select" .value=${cur}
        @change=${(e) => this._onSelectOption(entityId, e.target.value)}>
        ${opts.map((o) => {
          const label = this._formatSelectOptionLabel(stateObj, o);
          return html`<option value="${o}" ?selected=${o === cur}>${label}</option>`;
        })}
      </select>`;
    }
    if (domain === 'input_text' || domain === 'text') {
      const cur = String(stateObj?.state ?? '');
      return html`<input class="ctrl-input" type="text" .value=${cur}
    @change=${(e) => this._onSetText(entityId, e.target.value)} />`;
    }
    if (domain === 'input_datetime' || domain === 'datetime' || domain === 'date' || domain === 'time') {
      const attrs = stateObj?.attributes || {};
      const domain = entityId?.split?.('.')?.[0] || '';
      const hasDateAttr = attrs.has_date;
      const hasTimeAttr = attrs.has_time;
      const hasDate = hasDateAttr !== undefined ? !!hasDateAttr : (domain === 'input_datetime' || domain === 'datetime' || domain === 'date');
      const hasTime = hasTimeAttr !== undefined ? !!hasTimeAttr : (domain === 'input_datetime' || domain === 'datetime' || domain === 'time');
      // Build value for input controls from state string primarily
      const st = String(stateObj?.state ?? '');
      let valueStr = '';
      if (hasDate && hasTime) {
        // formats like "YYYY-MM-DD HH:MM:SS" or "YYYY-MM-DDTHH:MM:SS"
        const iso = st.replace(' ', 'T');
        const m = iso.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?$/);
        valueStr = m ? `${m[1]}T${m[2]}` : '';
      } else if (hasDate) {
        const m = st.match(/^(\d{4}-\d{2}-\d{2})$/);
        valueStr = m ? m[1] : '';
      } else if (hasTime) {
        const m = st.match(/^(\d{2}:\d{2})(?::\d{2})?$/);
        valueStr = m ? m[1] : '';
      }
      if (hasDate && hasTime) {
        return html`<input class="ctrl-input" type="datetime-local" .value=${valueStr}
      @change=${(e) => this._onSetDatetime(entityId, e.target.value)} />`;
      } else if (hasDate) {
        return html`<input class="ctrl-input" type="date" .value=${valueStr}
      @change=${(e) => this._onSetDatetime(entityId, e.target.value)} />`;
      } else if (hasTime) {
        return html`<input class="ctrl-input" type="time" .value=${valueStr}
      @change=${(e) => this._onSetDatetime(entityId, e.target.value)} />`;
      }
      // Fallback: just show formatted cell value
      return this._formatEntityCell(cell, stateObj);
    }

    if (domain === 'input_button' || domain === 'button') {
      const attrs = stateObj?.attributes || {};
      const friendly = attrs.friendly_name ?? attrs.name;
      const label = (friendly && String(friendly)) || (t(this.hass, 'editor.press') || 'Press');
      const icon = attrs.icon ? String(attrs.icon) : '';
      const buttonContent = icon
        ? html`<ha-icon icon="${icon}"></ha-icon><span>${label}</span>`
        : label;
      const hasActs = this._hasCellActions(cell);
      if (hasActs) {
        return html`<button class="ctrl-button"
      @click=${(e) => { e.stopPropagation(); }}
      @pointerdown=${(e) => this._onCellPointerDown(e, cell, entityId)}
      @pointerup=${(e) => this._onCellPointerUp(e, cell, entityId)}
      @pointercancel=${(e) => this._onCellPointerCancel(e)}
      @mouseleave=${(e) => this._onCellPointerCancel(e)}
      @keydown=${(e) => this._onCellKeydown(e, cell, entityId)}>${buttonContent}</button>`;
      }
      // no actions configured -> do nothing, and don't bubble to cell
      return html`<button class="ctrl-button" @click=${(e) => { e.stopPropagation(); e.preventDefault(); }}>${buttonContent}</button>`;
    }
    return this._formatEntityCell(cell, stateObj);
  }

  _renderAttributeEditControl(cell, stateObj, attrEdit) {
    if (!attrEdit?.enabled) return null;
    const entityId = cell?.value || '';
    const attrPath = this._attrKeyPath(cell, attrEdit);
    if (!entityId || !attrPath) return null;
    const key = this._attrEditKey(cell);
    const draft = key ? this._getAttrDraft(key) : undefined;
    const tree = this._buildEntityValueTree(stateObj);
    const raw = this._resolveEntityValuePath(stateObj, attrPath, tree);
    const showValueRight = cell?.show_control_value_right !== false;
    const disabled = !attrEdit.service || !attrEdit.field || !entityId;
    const range = this._attrEffectiveRange(cell, attrEdit);

    if (attrEdit.control === 'select' || attrEdit.control === 'buttons') {
      const options = this._attrSelectOptions(stateObj, attrEdit, tree);
      const draftValue = draft && draft.actual !== undefined ? draft.actual : null;
      const current = String(draftValue !== null ? draftValue : (raw ?? ''));
      const renderOptions = current && !options.includes(current)
        ? [current, ...options]
        : options;
      const isDisabled = disabled || options.length === 0;
      if (attrEdit.control === 'buttons') {
        return html`<span class="ctrl-wrap ctrl-button-group">
          ${renderOptions.map((option) => html`<button
            type="button"
            class=${`ctrl-option-button ${option === current ? 'active' : ''}`}
            aria-pressed=${option === current ? 'true' : 'false'}
            ?disabled=${isDisabled}
            @pointerdown=${(e) => e.stopPropagation()}
            @click=${(e) => this._onAttrSelectButtonClick(e, cell, option)}>
              ${option}
          </button>`)}
        </span>`;
      }
      return html`<span class="ctrl-wrap">
        <select class="ctrl-select" .value=${current}
          ?disabled=${isDisabled}
          @change=${(e) => this._onAttrSelectChange(e, cell)}>
          ${renderOptions.length
            ? renderOptions.map((option) => html`<option value="${option}" ?selected=${option === current}>${option}</option>`)
            : html`<option value=""></option>`}
        </select>
      </span>`;
    }

    if (attrEdit.control === 'switch') {
      const draftDisplay = typeof draft?.display === 'boolean' ? draft.display : null;
      const isChecked = draftDisplay !== null
        ? draftDisplay
        : this._attrValuesEqual(raw, attrEdit.checked) || (!this._attrValuesEqual(raw, attrEdit.unchecked) && !!raw);
      const valueSource = draft && draft.actual !== undefined ? draft.actual : raw;
      const formatted = this._formatAttrDisplayValue(valueSource, cell);
      const controlNode = html`<input class="ctrl-switch" type="checkbox"
          .checked=${!!isChecked}
          ?disabled=${disabled}
          @change=${(e) => this._onAttrSwitchChange(e, cell)} />`;
      return this._renderSwitchWithValue(
        cell,
        entityId,
        controlNode,
        formatted || '',
        this._attrControlValueSide(cell, attrEdit),
        () => this._toggleAttrSwitch(cell),
      );
    }

    if (attrEdit.control === 'text') {
      const inputValue = draft && draft.display !== undefined
        ? String(draft.display ?? '')
        : String(raw ?? '');
      return html`<span class="ctrl-wrap">
        <input class="ctrl-input" type="text"
          .value=${live(inputValue)}
          ?disabled=${disabled}
          @focus=${() => this._onAttrTextFocus(cell)}
          @blur=${() => this._onAttrTextBlur(cell)}
          @input=${(e) => this._onAttrTextInput(e, cell)}
          @change=${(e) => this._onAttrTextChange(e, cell)}
          @keydown=${(e) => this._onAttrTextKeydown(e, cell)} />
      </span>`;
    }

    if (attrEdit.control === 'number') {
      const numberRange = this._attrNumberBoxRange(cell, attrEdit);
      const rawNum = raw === '' ? NaN : Number(raw);
      const stateDisplay = Number.isFinite(rawNum) ? this._rescaleIfConfigured(cell, rawNum) : '';
      let inputValue = draft && draft.display !== undefined ? draft.display : stateDisplay;
      if (inputValue === null || inputValue === undefined || !Number.isFinite(Number(inputValue))) inputValue = '';
      const formattedValue = inputValue === '' ? '' : this._formatAttrDisplayValue(inputValue, cell);
      const valueNode = this._renderValueInscription(
        cell,
        entityId,
        'ctrl-value',
        formattedValue,
        () => this._openMoreInfo(entityId),
      );
      const controlNode = html`<input class="ctrl-input" type="number"
          min=${Number.isFinite(numberRange.min) ? numberRange.min : nothing}
          max=${Number.isFinite(numberRange.max) ? numberRange.max : nothing}
          step=${Number.isFinite(numberRange.step) && numberRange.step > 0 ? numberRange.step : 'any'}
          .value=${live(String(inputValue))}
          ?disabled=${disabled}
          @focus=${() => this._onAttrNumberFocus(cell)}
          @blur=${() => this._onAttrNumberBlur(cell)}
          @input=${(e) => this._onAttrNumberInput(e, cell)}
          @change=${(e) => this._onAttrNumberChange(e, cell)}
          @keydown=${(e) => this._onAttrNumberKeydown(e, cell)} />`;
      return this._renderAttrControlWithValue(controlNode, valueNode, this._attrControlValueSide(cell, attrEdit));
    }

    const rawNum = Number(raw);
    const stateDisplay = Number.isFinite(rawNum) ? this._rescaleIfConfigured(cell, rawNum) : rawNum;
    const draftDisplay = draft && draft.display !== undefined ? draft.display : null;
    let controlValue = draftDisplay !== null && draftDisplay !== undefined ? draftDisplay : stateDisplay;
    const min = Number.isFinite(range.min) ? range.min : 0;
    const max = Number.isFinite(range.max) ? range.max : 1;
    const step = Number.isFinite(range.step) && range.step > 0 ? range.step : 'any';
    if (!Number.isFinite(Number(controlValue))) controlValue = min;
    controlValue = Math.max(min, Math.min(max, Number(controlValue)));
    const formattedValue = this._formatAttrDisplayValue(controlValue, cell);
    const satValue = attrEdit.control === 'color'
      ? this._resolveColorSaturation(cell, attrEdit, stateObj, tree, entityId)
      : (attrEdit.control === 'color_sat' ? Number(controlValue) : null);
    const hue = attrEdit.control === 'color'
      ? Number(controlValue)
      : (attrEdit.control === 'color_sat' ? this._resolveColorHue(cell, attrEdit, stateObj, tree) : null);
    const swatchLabel = `${hue ?? ''} / ${satValue ?? ''}%`;
    const colorSwatch = (attrEdit.control === 'color' || attrEdit.control === 'color_sat')
      ? this._renderValueInscription(
        cell,
        entityId,
        'ctrl-color-swatch',
        '',
        () => this._openSwatchView(entityId, attrEdit.swatch_view),
        { title: swatchLabel, ariaLabel: swatchLabel, style: `background: hsl(${hue}, ${satValue}%, 50%);` },
      )
      : nothing;
    const rangeClass = (attrEdit.control === 'color' || attrEdit.control === 'color_sat') ? 'ctrl-range ctrl-range-color' : 'ctrl-range';
    const satGradient = attrEdit.control === 'color_sat'
      ? `background: linear-gradient(90deg, hsl(${hue || 0},0%,50%) 0%, hsl(${hue || 0},100%,50%) 100%);`
      : '';
    const rangeStyle = satGradient;
    const stepNum = Number(step);
    const epsilon = Number.isFinite(stepNum) && stepNum > 0 ? Math.max(stepNum * 1e-6, 1e-9) : 1e-9;
    const currentNum = Number(controlValue);
    const minusDisabled = disabled || currentNum <= min + epsilon;
    const plusDisabled = disabled || currentNum >= max - epsilon;
    const minusButton = this._renderAttrStepButton(cell, -1, minusDisabled);
    const plusButton = this._renderAttrStepButton(cell, 1, plusDisabled);
    const stepPosition = attrEdit.step_buttons_position || 'sides';
    const valueDisplay = colorSwatch !== nothing
      ? colorSwatch
      : (showValueRight
        ? this._renderValueInscription(cell, entityId, 'ctrl-value', formattedValue, () => this._openMoreInfo(entityId))
        : nothing);

    if (attrEdit.control === 'stepper') {
      const valueContent = attrEdit.value_position === 'hidden'
        ? nothing
        : this._renderValueInscription(
          cell,
          entityId,
          'ctrl-stepper-value',
          formattedValue,
          () => this._openMoreInfo(entityId),
        );
      return html`<span class=${`ctrl-wrap ctrl-stepper ctrl-stepper-${stepPosition}`}>
        ${this._stepButtonLayout(stepPosition, minusButton, valueContent, plusButton)}
      </span>`;
    }

    const rangeInput = html`<input class=${rangeClass} type="range" min="${min}" max="${max}" step="${step}"
        .value=${String(controlValue)}
        ?disabled=${disabled}
        style=${rangeStyle}
        @pointerdown=${(e) => this._onAttrSliderPointerDown(e, cell)}
        @pointermove=${(e) => this._onAttrSliderPointerMove(e, cell)}
        @pointerup=${(e) => this._onAttrSliderPointerUp(e, cell)}
        @pointercancel=${(e) => this._onAttrSliderPointerUp(e, cell)}
        @input=${(e) => this._onAttrSliderInput(e, cell)}
        @change=${(e) => this._onAttrSliderChange(e, cell)} />`;

    if (attrEdit.control === 'slider') {
      const valuePosition = this._resolveAttrSliderValuePosition(cell, attrEdit);
      const valueNode = valuePosition === 'hidden'
        ? nothing
        : this._renderValueInscription(
          cell,
          entityId,
          'ctrl-value',
          formattedValue,
          () => this._openMoreInfo(entityId),
        );
      const buttonPosition = attrEdit.step_buttons ? stepPosition : 'none';
      const order = this._attrSliderValueOrder(buttonPosition, valuePosition);
      const parts = {
        minus: attrEdit.step_buttons ? minusButton : nothing,
        plus: attrEdit.step_buttons ? plusButton : nothing,
        slider: rangeInput,
        value: valueNode,
      };
      const wrapClass = attrEdit.step_buttons
        ? `ctrl-wrap ctrl-step-buttons ctrl-step-buttons-${stepPosition}`
        : 'ctrl-wrap';
      return html`<span class=${wrapClass}>${order.map((key) => parts[key])}</span>`;
    }

    if (attrEdit.control === 'color' || attrEdit.control === 'color_sat') {
      return this._renderAttrControlWithValue(rangeInput, colorSwatch, this._attrControlValueSide(cell, attrEdit));
    }

    return html`<span class="ctrl-wrap">
      ${rangeInput}
      ${valueDisplay}
    </span>`;
  }

  _booleanControlValueSide(cell) {
    const position = this._normalizeAttrSliderValuePosition(cell?.control_value_position);
    if (position === 'slider_left' || position === 'buttons_left') return 'left';
    if (position === 'slider_right' || position === 'buttons_right') return 'right';
    return 'hidden';
  }

  _attrControlValueSide(cell, attrEdit) {
    const position = attrEdit?.value_position;
    if (position === 'hidden' || (!position && cell?.show_control_value_right === false)) return 'hidden';
    if (position === 'slider_left' || position === 'buttons_left') return 'left';
    return 'right';
  }

  _renderAttrControlWithValue(controlNode, valueNode, side) {
    if (side === 'hidden') return html`<span class="ctrl-wrap">${controlNode}</span>`;
    if (side === 'left') return html`<span class="ctrl-wrap">${valueNode}${controlNode}</span>`;
    return html`<span class="ctrl-wrap">${controlNode}${valueNode}</span>`;
  }

  _onToggleBoolean(entityId, isOn) {
    const svc = isOn ? 'turn_on' : 'turn_off';
    const domain = entityId?.split?.('.')[0] || 'input_boolean';
    const serviceDomain = domain === 'switch' ? 'switch' : 'input_boolean';
    try { this.hass?.callService(serviceDomain, svc, { entity_id: entityId }); } catch (e) { /* noop */ }
  }

  _onSetNumber(entityId, value) {
    if (!entityId) return;
    const domain = entityId?.split?.('.')[0] || 'input_number';
    const serviceDomain = domain === 'number' ? 'number' : 'input_number';
    try { this.hass?.callService(serviceDomain, 'set_value', { entity_id: entityId, value }); } catch (e) { /* noop */ }
  }
  _numberSliderKey(entityId) {
    return entityId ? `number:${entityId}` : '';
  }

  _holdNumberSlider(entityId) {
    if (!entityId) return;
    if (!this._numberSliderHolds) this._numberSliderHolds = new Set();
    this._numberSliderHolds.add(entityId);
  }

  _releaseNumberSlider(entityId) {
    this._numberSliderHolds?.delete(entityId);
  }

  // touch-action: pan-y jest oficjalnym sposobem. Gdy WebView i tak odda gest suwakowi,
  // pointercancel znaczy „to scroll” i wartość z tego gestu nie może zostać zapisana.
  _beginSliderGuard(key, event, startValue, onExpire, onReject) {
    if (!key) return null;
    const existing = this._sliderGuards?.get(key);
    if (existing?.timer) clearTimeout(existing.timer);
    existing?.unbindWindow?.();
    const pointerType = event?.pointerType || '';
    const touch = pointerType === 'touch' || pointerType === 'pen';
    const numericStart = Number(startValue);
    const guard = {
      startX: event?.clientX ?? null,
      startY: event?.clientY ?? null,
      startValue: Number.isFinite(numericStart) ? numericStart : undefined,
      pendingValue: undefined,
      allow: !touch,
      blocked: false,
      reject: false,
      accepted: !touch,
      pointerEnded: !touch,
      deferredChange: false,
      touch,
      restoring: false,
      pointerId: event?.pointerId ?? null,
      input: event?.target || null,
      timer: 0,
      unbindWindow: null,
      onExpire: typeof onExpire === 'function' ? onExpire : null,
      onReject: typeof onReject === 'function' ? onReject : null,
    };
    if (!this._sliderGuards) this._sliderGuards = new Map();
    this._sliderGuards.set(key, guard);
    if (touch) this._bindSliderGuardWindow(key, guard);
    return guard;
  }

  _bindSliderGuardWindow(key, guard) {
    const pointerId = guard?.pointerId;
    if (pointerId == null || typeof window === 'undefined') return;
    const move = (event) => {
      if (event.pointerId !== pointerId) return;
      const current = this._sliderGuards?.get(key);
      if (!current || current !== guard || !current.touch || current.reject || current.allow) return;
      this._considerSliderGuardDirection(current, event);
    };
    const stop = (event) => {
      if (event.pointerId !== pointerId) return;
      if (event.type === 'pointercancel') this._noteSliderGuardPointerEnd(key, event);
      guard.unbindWindow?.();
    };
    guard.unbindWindow = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', stop, true);
      window.removeEventListener('pointercancel', stop, true);
      guard.unbindWindow = null;
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', stop, true);
    window.addEventListener('pointercancel', stop, true);
  }

  _restoreSliderGuardValue(guard, target) {
    const el = guard?.input || target;
    if (!guard || guard.startValue === undefined || !el || guard.restoring) return;
    guard.restoring = true;
    try { el.value = String(guard.startValue); }
    finally { guard.restoring = false; }
  }

  _considerSliderGuardDirection(guard, event) {
    if (!guard || !guard.touch || guard.allow || guard.reject) return;
    const x = event?.clientX;
    const y = event?.clientY;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!Number.isFinite(guard.startX) || !Number.isFinite(guard.startY)) return;
    const dx = x - guard.startX;
    const dy = y - guard.startY;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    // Poniżej tego progu stuknięcie (z drganiem palca) nie jest jeszcze gestem.
    const slop = 18;
    if (ady >= slop && ady >= adx) {
      guard.blocked = true;
      guard.allow = false;
      guard.reject = true;
      guard.pendingValue = undefined;
      this._restoreSliderGuardValue(guard, event?.target);
      return;
    }
    if (adx >= slop && adx > ady) guard.allow = true;
  }

  _sliderGuardForEvent(key, event) {
    const guard = key && this._sliderGuards ? this._sliderGuards.get(key) : null;
    if (!guard) return null;
    if (guard.pointerId != null && event?.pointerId != null && guard.pointerId !== event.pointerId) return null;
    return guard;
  }

  _sliderGuardBlocksInput(guard) {
    return !!(guard && (guard.reject || guard.blocked));
  }

  _sliderGuardBlocksCommit(guard) {
    return !!(guard && (guard.reject || guard.blocked));
  }

  _noteSliderGuardPointerEnd(key, event) {
    const guard = this._sliderGuardForEvent(key, event);
    if (!guard) return null;
    if (guard.pointerEnded) return guard;
    const cancel = event?.type === 'pointercancel';
    if (!cancel) this._considerSliderGuardDirection(guard, event);
    guard.pointerEnded = true;
    if (cancel || guard.reject) {
      // pointercancel: przeglądarka zabrała gest na scroll. To nie jest stuknięcie.
      guard.reject = true;
      guard.blocked = true;
      guard.allow = false;
      guard.accepted = false;
      guard.deferredChange = false;
      guard.pendingValue = undefined;
      this._restoreSliderGuardValue(guard, event?.target);
      guard.onReject?.();
    } else {
      guard.accepted = true;
      const flush = guard.deferredChange;
      guard.deferredChange = false;
      const el = guard.input || event?.target;
      if (flush && el) {
        if (guard.pendingValue !== undefined) el.value = String(guard.pendingValue);
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    if (this._sliderGuards?.get(key) !== guard) return guard;
    if (guard.timer) clearTimeout(guard.timer);
    guard.timer = setTimeout(() => {
      if (this._sliderGuards?.get(key) !== guard) return;
      guard.unbindWindow?.();
      this._sliderGuards.delete(key);
      guard.onExpire?.();
    }, 3000);
    return guard;
  }

  _endSliderGuard(key) {
    const guard = key && this._sliderGuards ? this._sliderGuards.get(key) : null;
    if (!guard) return;
    if (guard.timer) clearTimeout(guard.timer);
    guard.unbindWindow?.();
    this._sliderGuards.delete(key);
  }

  _clearSliderGuards() {
    if (!this._sliderGuards) return;
    for (const guard of this._sliderGuards.values()) {
      if (guard?.timer) clearTimeout(guard.timer);
      guard?.unbindWindow?.();
    }
    this._sliderGuards.clear();
  }

  _onNumberSliderPointerDown(event, entityId) {
    if (!entityId) return;
    const stateNum = Number(this.hass?.states?.[entityId]?.state);
    const fromTarget = Number(event?.target?.value);
    const startValue = Number.isFinite(stateNum) ? stateNum : (Number.isFinite(fromTarget) ? fromTarget : undefined);
    this._holdNumberSlider(entityId);
    const touch = event?.pointerType === 'touch' || event?.pointerType === 'pen';
    if (!touch && startValue !== undefined) this._setNumberDraft(entityId, String(startValue));
    this._beginSliderGuard(
      this._numberSliderKey(entityId),
      event,
      startValue,
      () => this._releaseNumberSlider(entityId),
      () => {
        this._clearNumberDraft(entityId);
        this._releaseNumberSlider(entityId);
      },
    );
  }

  _onNumberSliderPointerMove(event, entityId) {
    if (!event || !entityId) return;
    const guard = this._sliderGuardForEvent(this._numberSliderKey(entityId), event);
    if (!guard || !guard.touch) return;
    this._considerSliderGuardDirection(guard, event);
    if (guard.reject || guard.blocked) {
      event.stopPropagation?.();
      this._restoreSliderGuardValue(guard, event.target);
      this._clearNumberDraft(entityId);
      return;
    }
    if (guard.allow && guard.pendingValue !== undefined) {
      this._setNumberDraft(entityId, String(guard.pendingValue));
    }
  }

  _onNumberSliderPointerUp(event, entityId) {
    if (!entityId) return;
    const guard = this._noteSliderGuardPointerEnd(this._numberSliderKey(entityId), event);
    if (!guard || guard.reject) {
      this._releaseNumberSlider(entityId);
      if (guard?.reject) {
        this._restoreSliderGuardValue(guard, event?.target);
        this._clearNumberDraft(entityId);
      }
    }
  }

  _onNumberInput(event, entityId) {
    if (!event || !entityId) return;
    event.stopPropagation?.();
    const target = event.target;
    if (!target) return;
    if (target.type === 'range') {
      const guard = this._sliderGuards?.get(this._numberSliderKey(entityId)) || null;
      if (guard?.restoring) return;
      if (guard?.touch && !guard.allow) {
        if (guard.reject || guard.blocked) this._restoreSliderGuardValue(guard, target);
        else guard.pendingValue = target.value;
        return;
      }
      if (guard?.touch) guard.pendingValue = target.value;
    }
    this._setNumberDraft(entityId, target.value ?? '');
  }
  _onNumberFocus(entityId) {
    if (!entityId) return;
    if (!this._activeNumberInputs) this._activeNumberInputs = new Set();
    this._activeNumberInputs.add(entityId);
  }
  _onNumberBlur(entityId) {
    if (!entityId || !this._activeNumberInputs) return;
    this._activeNumberInputs.delete(entityId);
  }
  _onNumberChange(event, entityId, min, max, step) {
    if (!event || !entityId) return;
    event.stopPropagation?.();
    const target = event.target;
    if (!target) return;
    if (target.type === 'range') {
      const key = this._numberSliderKey(entityId);
      const guard = this._sliderGuards?.get(key) || null;
      if (this._sliderGuardBlocksCommit(guard)) {
        this._restoreSliderGuardValue(guard, target);
        this._clearNumberDraft(entityId);
        this._releaseNumberSlider(entityId);
        this._endSliderGuard(key);
        return;
      }
      if (guard?.touch && !guard.pointerEnded) {
        guard.pendingValue = target.value;
        guard.deferredChange = true;
        return;
      }
      if (guard && !guard.allow && guard.pendingValue !== undefined) {
        target.value = String(guard.pendingValue);
      }
      this._releaseNumberSlider(entityId);
      this._endSliderGuard(key);
    }
    const raw = target.value ?? '';
    const normalized = this._normalizeNumberValue(raw, min, max, step);
    if (normalized === null) {
      this._clearNumberDraft(entityId);
      const fallback = this.hass?.states?.[entityId]?.state;
      const fallbackNum = Number(fallback);
      target.value = Number.isFinite(fallbackNum) ? String(fallbackNum) : '';
      return;
    }
    const current = Number(this.hass?.states?.[entityId]?.state);
    if (Number.isFinite(current) && Math.abs(current - normalized) <= Number.EPSILON * 100) {
      this._clearNumberDraft(entityId);
      target.value = String(normalized);
      return;
    }
    const normalizedStr = String(normalized);
    target.value = normalizedStr;
    this._setNumberDraft(entityId, normalizedStr);
    this._onSetNumber(entityId, normalized);
  }
  _onNumberStepButtonClick(event, entityId, direction, min, max, step) {
    event?.stopPropagation?.();
    event?.preventDefault?.();
    if (!entityId) return;
    const draft = this._getNumberDraft(entityId);
    const draftNum = Number(draft);
    const stateNum = Number(this.hass?.states?.[entityId]?.state);
    let current = Number.isFinite(draftNum) ? draftNum : (Number.isFinite(stateNum) ? stateNum : min);
    current = this._clampNumber(current, min, max);
    const stepValue = this._numberStepForButtons(min, max, step);
    const delta = direction < 0 ? -stepValue : stepValue;
    const normalized = this._normalizeNumberValue(current + delta, min, max, stepValue);
    if (normalized === null) return;
    const normalizedStr = String(normalized);
    this._setNumberDraft(entityId, normalizedStr);
    this._onSetNumber(entityId, normalized);
  }
  _getNumberDraft(entityId) {
    if (!entityId || !this._numberControlDrafts) return undefined;
    return this._numberControlDrafts.get(entityId);
  }
  _setNumberDraft(entityId, value) {
    if (!entityId) return;
    if (!this._numberControlDrafts) this._numberControlDrafts = new Map();
    if (this._numberControlDrafts.get(entityId) === value) return;
    this._numberControlDrafts.set(entityId, value);
    this.requestUpdate();
  }
  _clearNumberDraft(entityId) {
    if (!entityId || !this._numberControlDrafts) return;
    if (this._numberControlDrafts.delete(entityId)) this.requestUpdate();
  }

  _attrEditKey(cell) {
    const entityId = cell?.value || '';
    if (!entityId) return null;
    const attrEdit = this._normalizeAttrEditConfig(cell);
    const attrPath = this._attrKeyPath(cell, attrEdit);
    return `${entityId}||${attrPath}`;
  }

  _attrKeyPath(cell, attrEdit) {
    if (attrEdit?.control === 'color') return this._attrHuePath(cell, attrEdit);
    if (attrEdit?.control === 'color_sat') return this._attrSatPath(cell, attrEdit);
    return cell?.attribute || attrEdit?.field || '';
  }

  _attrHuePath(cell, attrEdit) {
    const isColor = attrEdit?.control === 'color' || attrEdit?.control === 'color_sat';
    const explicit = (attrEdit?.hue_path && typeof attrEdit.hue_path === 'string')
      ? attrEdit.hue_path
      : '';
    if (explicit) return explicit;
    if (cell?.attribute) return cell.attribute;
    const field = attrEdit?.field || '';
    if (field) return isColor ? `${field}.0` : field;
    return '';
  }

  _attrSatPath(cell, attrEdit) {
    const isColor = attrEdit?.control === 'color' || attrEdit?.control === 'color_sat';
    const explicit = (attrEdit?.sat_path && typeof attrEdit.sat_path === 'string')
      ? attrEdit.sat_path
      : '';
    if (explicit) return explicit;
    if (!isColor) return '';
    const huePath = this._attrHuePath(cell, attrEdit);
    if (huePath && /(\.\d+|\[\d+\])$/.test(huePath)) {
      const match = huePath.match(/(\.|\[)(\d+)(\])?$/);
      if (match) {
        const [, sep, idx, closing] = match;
        const next = Number(idx) + 1;
        const prefix = huePath.slice(0, -match[0].length);
        const open = sep === '[' ? '[' : '.';
        const close = sep === '[' ? ']' : (closing || '');
        return `${prefix}${open}${next}${close}`;
      }
    }
    const field = attrEdit?.field || '';
    return field ? `${field}.1` : '';
  }

  _snapSaturation(val) {
    if (!Number.isFinite(val)) return val;
    const rounded = Math.round(val * 1000) / 1000;
    if (Math.abs(rounded - 100) <= 0.5) return 100;
    if (Math.abs(rounded - 0) <= 0.5) return 0;
    return rounded;
  }

  _resolveColorSaturation(cell, attrEdit, stateObj, tree, entityId) {
    const satPathRaw = typeof attrEdit?.sat_path === 'string' ? attrEdit.sat_path.trim() : '';
    const satPath = satPathRaw ? satPathRaw : '';
    const satRaw = satPath && stateObj ? this._resolveEntityValuePath(stateObj, satPath, tree) : undefined;
    const satFallback = Number.isFinite(attrEdit?.sat_fallback) ? attrEdit.sat_fallback : 100;
    const cacheKey = entityId || '';
    if (!this._lastSatByEntity) this._lastSatByEntity = new Map();
    if (Number.isFinite(Number(satRaw))) {
      const sat = this._snapSaturation(this._clampNumber(Number(satRaw), 0, 100));
      if (cacheKey) this._lastSatByEntity.set(cacheKey, sat);
      return sat;
    }
    const cached = cacheKey ? this._lastSatByEntity.get(cacheKey) : undefined;
    if (Number.isFinite(Number(cached))) return this._snapSaturation(this._clampNumber(Number(cached), 0, 100));
    const sat = this._snapSaturation(this._clampNumber(satFallback, 0, 100));
    if (cacheKey) this._lastSatByEntity.set(cacheKey, sat);
    return sat;
  }

  _resolveColorHue(cell, attrEdit, stateObj, tree) {
    const huePath = this._attrHuePath(cell, attrEdit);
    const hueRaw = huePath && stateObj ? this._resolveEntityValuePath(stateObj, huePath, tree) : undefined;
    const cacheKey = cell?.value || '';
    if (!this._lastHueByEntity) this._lastHueByEntity = new Map();
    if (Number.isFinite(Number(hueRaw))) {
      const hue = this._clampNumber(Number(hueRaw), 0, 360);
      if (cacheKey) this._lastHueByEntity.set(cacheKey, hue);
      return hue;
    }
    const cached = cacheKey ? this._lastHueByEntity.get(cacheKey) : undefined;
    if (Number.isFinite(Number(cached))) return this._clampNumber(Number(cached), 0, 360);
    return 0;
  }

  _parseAttrEditKey(key) {
    if (!key) return { entityId: '', attrPath: '' };
    const [entityId, ...rest] = String(key).split('||');
    return { entityId: entityId || '', attrPath: rest.join('||') || '' };
  }

  _getAttrDraft(key) {
    if (!key || !this._attrControlDrafts) return undefined;
    return this._attrControlDrafts.get(key);
  }

  _setAttrDraft(key, draft) {
    if (!key) return;
    if (!this._attrControlDrafts) this._attrControlDrafts = new Map();
    this._attrControlDrafts.set(key, draft);
    if (!this._attrDraftTimestamps) this._attrDraftTimestamps = new Map();
    this._attrDraftTimestamps.set(key, Date.now());
    this.requestUpdate();
  }

  _clearAttrDraft(key) {
    if (!key || !this._attrControlDrafts) return;
    const removed = this._attrControlDrafts.delete(key);
    if (this._attrDraftTimestamps) this._attrDraftTimestamps.delete(key);
    if (removed) this.requestUpdate();
  }

  _attrValuesEqual(a, b) {
    if (a === b) return true;
    if ((a === undefined || a === null || a === '') && (b === undefined || b === null || b === '')) return true;
    const numA = Number(a);
    const numB = Number(b);
    if (Number.isFinite(numA) && Number.isFinite(numB)) {
      return Math.abs(numA - numB) <= Number.EPSILON * 100;
    }
    return String(a).trim() === String(b).trim();
  }

  _normalizeAttrEditConfig(cell) {
    const raw = (cell?.attr_edit && typeof cell.attr_edit === 'object') ? cell.attr_edit : {};
    const controlRaw = typeof raw.control === 'string' ? raw.control.trim().toLowerCase() : 'slider';
    const control = controlRaw === 'switch'
      ? 'switch'
      : (controlRaw === 'stepper' ? 'stepper'
        : (['select', 'dropdown', 'list'].includes(controlRaw) ? 'select'
        : (['buttons', 'button', 'button_group', 'button-group', 'segmented', 'segmented_buttons', 'segmented-buttons'].includes(controlRaw) ? 'buttons'
        : (['text', 'text_box', 'text-box', 'textbox', 'string'].includes(controlRaw) ? 'text'
        : (['number', 'number_box', 'number-box', 'box'].includes(controlRaw) ? 'number'
        : (['color', 'color-slider', 'color_hs'].includes(controlRaw) ? 'color'
        : (['color_sat', 'color-sat', 'color_saturation'].includes(controlRaw) ? 'color_sat' : 'slider')))))));
    const stepButtonsPositionRaw = typeof raw.step_buttons_position === 'string'
      ? raw.step_buttons_position.trim().toLowerCase()
      : 'sides';
    const step_buttons_position = ['sides', 'left', 'right'].includes(stepButtonsPositionRaw)
      ? stepButtonsPositionRaw
      : 'sides';
    const minNum = Number(raw.min);
    const maxNum = Number(raw.max);
    const stepNum = Number(raw.step);
    const min = control === 'color' ? undefined : (Number.isFinite(minNum) ? minNum : undefined);
    const rawMax = control === 'color' ? undefined : (Number.isFinite(maxNum) ? maxNum : undefined);
    const max = Number.isFinite(rawMax) && Number.isFinite(min) && rawMax <= min ? min : rawMax;
    const step = control === 'color' ? undefined : (Number.isFinite(stepNum) && stepNum > 0 ? stepNum : undefined);
    const defaultField = (control === 'color' || control === 'color_sat') ? 'hs_color' : '';
    const fieldRaw = typeof raw.field === 'string' ? raw.field.trim() : (cell?.attribute || defaultField);
    const field = control === 'color'
      ? (this._stripIndexFromPath(fieldRaw) || 'hs_color')
      : fieldRaw;
    const service = typeof raw.service === 'string' ? raw.service.trim() : '';
    const checked = raw.checked !== undefined ? raw.checked : true;
    const unchecked = raw.unchecked !== undefined ? raw.unchecked : false;
    const huePath = typeof raw.hue_path === 'string' ? raw.hue_path.trim() : '';
    const satPath = typeof raw.sat_path === 'string' ? raw.sat_path.trim() : '';
    const options = Array.isArray(raw.options)
      ? raw.options
      : (typeof raw.options === 'string'
        ? raw.options.trim()
        : (typeof raw.options_path === 'string' ? raw.options_path.trim() : ''));
    const satFallbackNum = Number(raw.sat_fallback);
    const sat_fallback = Number.isFinite(satFallbackNum) ? satFallbackNum : 100;
    return {
      enabled: raw.enabled === true,
      control,
      min,
      max,
      step,
      field,
      service,
      checked,
      unchecked,
      options,
      hue_path: huePath,
      sat_path: satPath,
      sat_fallback,
      step_buttons: raw.step_buttons === true,
      step_buttons_position,
      value_position: this._normalizeAttrSliderValuePosition(raw.value_position),
      swatch_view: this._normalizeSwatchView(raw.swatch_view),
    };
  }

  _normalizeAttrSliderValuePosition(position) {
    const raw = typeof position === 'string' ? position.trim().toLowerCase() : '';
    return ['hidden', 'slider_right', 'slider_left', 'buttons_right', 'buttons_left', 'between_buttons'].includes(raw)
      ? raw
      : undefined;
  }

  _resolveNumberSliderValuePosition(cell) {
    const explicit = this._normalizeAttrSliderValuePosition(cell?.control_value_position);
    if (explicit) return explicit;
    if (cell?.show_control_value_right === false) return 'hidden';
    if (cell?.step_buttons === true && this._normalizeStepButtonsPosition(cell?.step_buttons_position) === 'sides') {
      return 'buttons_right';
    }
    return 'slider_right';
  }

  _resolveAttrSliderValuePosition(cell, attrEdit) {
    if (attrEdit?.value_position) return attrEdit.value_position;
    if (cell?.show_control_value_right === false) return 'hidden';
    if (attrEdit?.step_buttons && (attrEdit.step_buttons_position || 'sides') === 'sides') return 'buttons_right';
    return 'slider_right';
  }

  _attrSliderValueOrder(buttonPosition, valuePosition) {
    const hidden = valuePosition === 'hidden';
    if (buttonPosition === 'left') {
      if (hidden) return ['minus', 'plus', 'slider'];
      if (valuePosition === 'buttons_left') return ['value', 'minus', 'plus', 'slider'];
      if (valuePosition === 'between_buttons') return ['minus', 'value', 'plus', 'slider'];
      if (valuePosition === 'slider_right') return ['minus', 'plus', 'slider', 'value'];
      return ['minus', 'plus', 'value', 'slider'];
    }
    if (buttonPosition === 'right') {
      if (hidden) return ['slider', 'minus', 'plus'];
      if (valuePosition === 'slider_left') return ['value', 'slider', 'minus', 'plus'];
      if (valuePosition === 'buttons_right') return ['slider', 'minus', 'plus', 'value'];
      if (valuePosition === 'between_buttons') return ['slider', 'minus', 'value', 'plus'];
      return ['slider', 'value', 'minus', 'plus'];
    }
    if (buttonPosition === 'sides') {
      if (hidden) return ['minus', 'slider', 'plus'];
      if (valuePosition === 'slider_left') return ['minus', 'value', 'slider', 'plus'];
      if (valuePosition === 'buttons_left') return ['value', 'minus', 'slider', 'plus'];
      if (valuePosition === 'buttons_right') return ['minus', 'slider', 'plus', 'value'];
      return ['minus', 'slider', 'value', 'plus'];
    }
    if (hidden) return ['slider'];
    if (valuePosition === 'slider_left' || valuePosition === 'buttons_left') return ['value', 'slider'];
    return ['slider', 'value'];
  }

  _stripIndexFromPath(path) {
    if (typeof path !== 'string') return '';
    const trimmed = path.trim();
    if (!trimmed) return '';
    return trimmed.replace(/(\.|\[)\d+(\])?$/, '');
  }

  _normalizeAttrSliderValue(raw, range) {
    const min = Number(range?.min);
    const max = Number(range?.max);
    const step = Number(range?.step);
    return this._normalizeNumberValue(
      raw,
      Number.isFinite(min) ? min : undefined,
      Number.isFinite(max) ? max : undefined,
      Number.isFinite(step) && step > 0 ? step : undefined,
    );
  }

  _formatAttrDisplayValue(value, cell) {
    if (value === undefined || value === null) return '';
    if (Number.isFinite(Number(value))) {
      const num = Number(value);
      const formatted = this._formatNumberByLocale(num, cell?.precision);
      const unit = cell?.unit ? ` ${cell.unit}` : '';
      return `${formatted}${unit}`;
    }
    return String(value);
  }

  _attrSelectOptions(stateObj, attrEdit, tree) {
    const configured = attrEdit?.options;
    let source;
    if (Array.isArray(configured)) {
      source = configured;
    } else {
      const optionsPath = typeof configured === 'string' ? configured.trim() : '';
      source = optionsPath && stateObj
        ? this._resolveEntityValuePath(stateObj, optionsPath, tree)
        : undefined;
    }
    let values = [];
    if (Array.isArray(source)) {
      values = source;
    } else if (source && typeof source === 'object') {
      values = Object.values(source);
    } else if (typeof source === 'string') {
      values = source.split(',').map((item) => item.trim()).filter(Boolean);
    }
    const seen = new Set();
    return values
      .filter((value) => value !== undefined && value !== null)
      .map((value) => String(value))
      .filter((value) => {
        if (seen.has(value)) return false;
        seen.add(value);
        return true;
      });
  }

  _normalizeStepButtonsPosition(position) {
    return ['left', 'right', 'sides'].includes(position) ? position : 'sides';
  }

  _stepButtonLayout(position, minusButton, mainContent, plusButton, trailingContent = nothing) {
    const pos = this._normalizeStepButtonsPosition(position);
    if (pos === 'left') return [minusButton, plusButton, mainContent, trailingContent];
    if (pos === 'right') return [mainContent, trailingContent, minusButton, plusButton];
    return [minusButton, mainContent, plusButton, trailingContent];
  }

  _numberStepForButtons(min, max, step) {
    const stepNum = Number(step);
    if (Number.isFinite(stepNum) && stepNum > 0) return stepNum;
    const span = Math.abs(Number(max) - Number(min));
    return span > 0 ? Number((span / 100).toFixed(4)) || 0.01 : 0.01;
  }

  _renderNumberStepButton(entityId, direction, disabled, min, max, step) {
    const isMinus = direction < 0;
    const label = isMinus ? t(this.hass, 'card.decrease') : t(this.hass, 'card.increase');
    return html`<button
      type="button"
      class="ctrl-step-button"
      aria-label=${label}
      title=${label}
      ?disabled=${disabled}
      @pointerdown=${(e) => e.stopPropagation()}
      @click=${(e) => this._onNumberStepButtonClick(e, entityId, direction, min, max, step)}>
        ${isMinus ? '-' : '+'}
      </button>`;
  }

  _renderAttrStepButton(cell, direction, disabled) {
    const isMinus = direction < 0;
    const label = isMinus ? t(this.hass, 'card.decrease') : t(this.hass, 'card.increase');
    return html`<button
      type="button"
      class="ctrl-step-button"
      aria-label=${label}
      title=${label}
      ?disabled=${disabled}
      @pointerdown=${(e) => e.stopPropagation()}
      @click=${(e) => this._onAttrStepButtonClick(e, cell, direction)}>
        ${isMinus ? '-' : '+'}
      </button>`;
  }

  _attrEffectiveRange(cell, attrEdit) {
    const outMin = Number(cell?.scale_out_min);
    const outMax = Number(cell?.scale_out_max);
    const hasOutRange = Number.isFinite(outMin) && Number.isFinite(outMax) && outMin !== outMax;

    if (attrEdit?.control === 'color') {
      return { min: 0, max: 360, step: 1 };
    }
    if (attrEdit?.control === 'color_sat') {
      let min = Number.isFinite(attrEdit?.min) ? Number(attrEdit.min) : 0;
      let max = Number.isFinite(attrEdit?.max) ? Number(attrEdit.max) : 100;
      if (hasOutRange) {
        min = outMin;
        max = outMax;
      }
      if (!Number.isFinite(max) || max === min) max = min + 1;
      const step = Number.isFinite(attrEdit?.step) && attrEdit.step > 0 ? Number(attrEdit.step) : 1;
      return { min, max, step };
    }

    let min = Number.isFinite(attrEdit?.min) ? Number(attrEdit.min) : undefined;
    let max = Number.isFinite(attrEdit?.max) ? Number(attrEdit.max) : undefined;
    if (hasOutRange) {
      min = outMin;
      max = outMax;
    }
    if (!Number.isFinite(min)) min = 0;
    if (!Number.isFinite(max) || max === min) max = min + 1;

    let step = Number.isFinite(attrEdit?.step) && attrEdit.step > 0 ? Number(attrEdit.step) : undefined;
    if (!Number.isFinite(step) || step <= 0) {
      const span = Math.abs(max - min);
      step = span > 0 ? Number((span / 100).toFixed(4)) || 0.01 : 0.01;
    }
    return { min, max, step };
  }

  _attrNumberBoxRange(cell, attrEdit) {
    const outMin = Number(cell?.scale_out_min);
    const outMax = Number(cell?.scale_out_max);
    const hasOutRange = Number.isFinite(outMin) && Number.isFinite(outMax) && outMin !== outMax;
    let min = hasOutRange
      ? Math.min(outMin, outMax)
      : (Number.isFinite(attrEdit?.min) ? Number(attrEdit.min) : undefined);
    let max = hasOutRange
      ? Math.max(outMin, outMax)
      : (Number.isFinite(attrEdit?.max) ? Number(attrEdit.max) : undefined);
    if (Number.isFinite(min) && Number.isFinite(max) && max < min) {
      const tmp = min;
      min = max;
      max = tmp;
    }
    const step = Number.isFinite(attrEdit?.step) && attrEdit.step > 0 ? Number(attrEdit.step) : undefined;
    return { min, max, step };
  }

  _onAttrSliderPointerDown(event, cell) {
    const key = this._attrEditKey(cell);
    if (!key) return;
    const attrEdit = this._normalizeAttrEditConfig(cell);
    const entityId = cell?.value || '';
    const stateObj = entityId ? this.hass?.states?.[entityId] : null;
    const tree = stateObj ? this._buildEntityValueTree(stateObj) : null;
    const attrPath = this._attrKeyPath(cell, attrEdit);
    const rawState = attrPath && stateObj ? this._resolveEntityValuePath(stateObj, attrPath, tree) : undefined;
    const stateDisplay = Number.isFinite(Number(rawState)) ? this._rescaleIfConfigured(cell, Number(rawState)) : undefined;
    const val = Number.isFinite(stateDisplay) ? stateDisplay : Number(event?.target?.value);
    const touch = event?.pointerType === 'touch' || event?.pointerType === 'pen';
    if (!touch) {
      this._setAttrDraft(key, {
        display: Number.isFinite(val) ? val : undefined,
        actual: Number.isFinite(val) ? this._rescaleOutputToInput(cell, val) : undefined,
      });
    }
    if (!this._attrActivePointers) this._attrActivePointers = new Set();
    this._attrActivePointers.add(key);
    const guardVal = Number.isFinite(val) ? val : undefined;
    const startValue = Number.isFinite(stateDisplay) ? stateDisplay : guardVal;
    this._beginSliderGuard(
      key,
      event,
      startValue,
      () => this._attrActivePointers?.delete(key),
      () => {
        this._clearAttrDraft(key);
        this._attrActivePointers?.delete(key);
      },
    );
  }

  _onAttrSliderPointerUp(event, cell) {
    const key = this._attrEditKey(cell);
    if (!key) return;
    const guard = this._noteSliderGuardPointerEnd(key, event);
    if (!guard || guard.reject) {
      this._attrActivePointers?.delete(key);
      if (guard?.reject) {
        this._restoreSliderGuardValue(guard, event?.target);
        this._clearAttrDraft(key);
      }
    }
  }

  _onAttrSliderPointerMove(event, cell) {
    if (!event) return;
    const key = this._attrEditKey(cell);
    const guard = this._sliderGuardForEvent(key, event);
    if (!guard || !guard.touch) return;
    this._considerSliderGuardDirection(guard, event);
    if (guard.reject || guard.blocked) {
      event.stopPropagation?.();
      this._restoreSliderGuardValue(guard, event.target);
      this._clearAttrDraft(key);
      return;
    }
    if (guard.allow && guard.pendingValue !== undefined) {
      const display = Number(guard.pendingValue);
      const actual = Number.isFinite(display) ? this._rescaleOutputToInput(cell, display) : display;
      this._setAttrDraft(key, { display, actual });
    }
  }

  _onAttrSliderInput(event, cell) {
    if (!event) return;
    event.stopPropagation?.();
    const key = this._attrEditKey(cell);
    if (!key) return;
    const guard = this._sliderGuards ? this._sliderGuards.get(key) : null;
    if (guard?.restoring) return;
    if (guard?.touch && !guard.allow) {
      if (guard.reject || guard.blocked) this._restoreSliderGuardValue(guard, event.target);
      else if (event.target) guard.pendingValue = event.target.value;
      return;
    }
    if (guard?.touch && event.target) guard.pendingValue = event.target.value;
    const raw = event.target?.value ?? '';
    const display = raw === '' ? '' : Number(raw);
    const actual = Number.isFinite(display) ? this._rescaleOutputToInput(cell, display) : display;
    this._setAttrDraft(key, { display, actual });
  }

  _onAttrSliderChange(event, cell) {
    if (!event) return;
    event.stopPropagation?.();
    const key = this._attrEditKey(cell);
    const guard = key && this._sliderGuards ? this._sliderGuards.get(key) : null;
    if (this._sliderGuardBlocksCommit(guard)) {
      this._restoreSliderGuardValue(guard, event.target);
      this._attrActivePointers?.delete(key);
      this._clearAttrDraft(key);
      this._endSliderGuard(key);
      return;
    }
    if (guard?.touch && !guard.pointerEnded) {
      if (event.target) guard.pendingValue = event.target.value;
      guard.deferredChange = true;
      return;
    }
    if (guard && !guard.allow && guard.pendingValue !== undefined && event.target) {
      event.target.value = String(guard.pendingValue);
    }
    if (key) {
      this._attrActivePointers?.delete(key);
      this._endSliderGuard(key);
    }
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled || !key) return;
    const target = event.target;
    if (!target) return;
    const raw = target.value ?? '';
    const range = this._attrEffectiveRange(cell, attrEdit);
    const normalized = this._normalizeAttrSliderValue(raw, range);
    const entityId = cell?.value || '';
    const stateObj = entityId ? this.hass?.states?.[entityId] : null;
    const tree = stateObj ? this._buildEntityValueTree(stateObj) : null;
    const attrPath = this._attrKeyPath(cell, attrEdit);
    const fallbackRaw = attrPath && stateObj ? this._resolveEntityValuePath(stateObj, attrPath, tree) : undefined;
    if (normalized === null) {
      this._clearAttrDraft(key);
      const fallbackNum = Number(fallbackRaw);
      target.value = Number.isFinite(fallbackNum) ? String(this._rescaleIfConfigured(cell, fallbackNum)) : '';
      return;
    }
    const displayValue = Number(normalized);
    const actual = this._rescaleOutputToInput(cell, displayValue);
    target.value = String(displayValue);
    this._setAttrDraft(key, { display: displayValue, actual });
    this._callAttrEditService(cell, actual);
  }

  _onAttrNumberFocus(cell) {
    const key = this._attrEditKey(cell);
    if (!key) return;
    if (!this._attrActiveInputs) this._attrActiveInputs = new Set();
    this._attrActiveInputs.add(key);
  }

  _onAttrNumberBlur(cell) {
    const key = this._attrEditKey(cell);
    if (!key || !this._attrActiveInputs) return;
    this._attrActiveInputs.delete(key);
  }

  _onAttrNumberInput(event, cell) {
    if (!event) return;
    event.stopPropagation?.();
    const key = this._attrEditKey(cell);
    if (!key) return;
    const raw = event.target?.value ?? '';
    const rawNum = raw === '' ? NaN : Number(raw);
    const actual = Number.isFinite(rawNum) ? this._rescaleOutputToInput(cell, rawNum) : raw;
    this._setAttrDraft(key, { display: raw, actual });
  }

  _onAttrNumberKeydown(event, _cell) {
    if (event?.key !== 'Enter') return;
    event.stopPropagation?.();
    event.target?.blur?.();
  }

  _onAttrNumberChange(event, cell) {
    if (!event) return;
    event.stopPropagation?.();
    const key = this._attrEditKey(cell);
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled || !key) return;
    const target = event.target;
    if (!target) return;
    const entityId = cell?.value || '';
    if (!entityId || !attrEdit.service || !attrEdit.field) return;

    const raw = target.value ?? '';
    const range = this._attrNumberBoxRange(cell, attrEdit);
    const normalized = this._normalizeNumberValue(raw, range.min, range.max, range.step);
    const stateObj = this.hass?.states?.[entityId];
    const tree = stateObj ? this._buildEntityValueTree(stateObj) : null;
    const attrPath = this._attrKeyPath(cell, attrEdit);
    const fallbackRaw = attrPath && stateObj ? this._resolveEntityValuePath(stateObj, attrPath, tree) : undefined;
    if (normalized === null) {
      this._clearAttrDraft(key);
      const fallbackNum = fallbackRaw === '' ? NaN : Number(fallbackRaw);
      target.value = Number.isFinite(fallbackNum) ? String(this._rescaleIfConfigured(cell, fallbackNum)) : '';
      return;
    }

    const displayValue = Number(normalized);
    const actual = this._rescaleOutputToInput(cell, displayValue);
    target.value = String(displayValue);
    this._setAttrDraft(key, { display: displayValue, actual });
    this._callAttrEditService(cell, actual);
  }

  _onAttrTextFocus(cell) {
    const key = this._attrEditKey(cell);
    if (!key) return;
    if (!this._attrActiveInputs) this._attrActiveInputs = new Set();
    this._attrActiveInputs.add(key);
  }

  _onAttrTextBlur(cell) {
    const key = this._attrEditKey(cell);
    if (!key || !this._attrActiveInputs) return;
    this._attrActiveInputs.delete(key);
  }

  _onAttrTextInput(event, cell) {
    if (!event) return;
    event.stopPropagation?.();
    const key = this._attrEditKey(cell);
    if (!key) return;
    const value = String(event.target?.value ?? '');
    this._setAttrDraft(key, { display: value, actual: value });
  }

  _onAttrTextKeydown(event, _cell) {
    if (event?.key !== 'Enter') return;
    event.stopPropagation?.();
    event.target?.blur?.();
  }

  _onAttrTextChange(event, cell) {
    if (!event) return;
    event.stopPropagation?.();
    const key = this._attrEditKey(cell);
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled || !key) return;
    const entityId = cell?.value || '';
    if (!entityId || !attrEdit.service || !attrEdit.field) return;
    const value = String(event.target?.value ?? '');
    this._setAttrDraft(key, { display: value, actual: value });
    this._callAttrEditService(cell, value);
  }

  _onAttrSwitchChange(event, cell) {
    if (!event) return;
    event.stopPropagation?.();
    const key = this._attrEditKey(cell);
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled || !key) return;
    const checked = !!event.target?.checked;
    const valueToSend = checked ? attrEdit.checked : attrEdit.unchecked;
    this._setAttrDraft(key, { display: checked, actual: valueToSend });
    this._callAttrEditService(cell, valueToSend);
  }

  _toggleAttrSwitch(cell) {
    const key = this._attrEditKey(cell);
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled || !key) return;
    const entityId = cell?.value || '';
    if (!entityId || !attrEdit.service || !attrEdit.field) return;
    const draft = this._getAttrDraft(key);
    let isChecked;
    if (typeof draft?.display === 'boolean') {
      isChecked = draft.display;
    } else {
      const stateObj = this.hass?.states?.[entityId];
      const tree = stateObj ? this._buildEntityValueTree(stateObj) : null;
      const raw = this._resolveEntityValuePath(stateObj, this._attrKeyPath(cell, attrEdit), tree);
      isChecked = this._attrValuesEqual(raw, attrEdit.checked) || (!this._attrValuesEqual(raw, attrEdit.unchecked) && !!raw);
    }
    const valueToSend = isChecked ? attrEdit.unchecked : attrEdit.checked;
    this._setAttrDraft(key, { display: !isChecked, actual: valueToSend });
    this._callAttrEditService(cell, valueToSend);
  }

  _onAttrSelectChange(event, cell) {
    if (!event) return;
    event.stopPropagation?.();
    const key = this._attrEditKey(cell);
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled || !key) return;
    const entityId = cell?.value || '';
    if (!entityId || !attrEdit.service || !attrEdit.field) return;
    const option = String(event.target?.value ?? '');
    const stateObj = this.hass?.states?.[entityId];
    const tree = stateObj ? this._buildEntityValueTree(stateObj) : null;
    const options = this._attrSelectOptions(stateObj, attrEdit, tree);
    if (!options.includes(option)) return;
    this._setAttrDraft(key, { display: option, actual: option });
    this._callAttrEditService(cell, option);
  }

  _onAttrSelectButtonClick(event, cell, option) {
    event?.stopPropagation?.();
    event?.preventDefault?.();
    const key = this._attrEditKey(cell);
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled || !key) return;
    const entityId = cell?.value || '';
    if (!entityId || !attrEdit.service || !attrEdit.field) return;
    const value = String(option ?? '');
    const stateObj = this.hass?.states?.[entityId];
    const tree = stateObj ? this._buildEntityValueTree(stateObj) : null;
    const options = this._attrSelectOptions(stateObj, attrEdit, tree);
    if (!options.includes(value)) return;
    this._setAttrDraft(key, { display: value, actual: value });
    this._callAttrEditService(cell, value);
  }

  _onAttrStepButtonClick(event, cell, direction) {
    event?.stopPropagation?.();
    event?.preventDefault?.();
    const key = this._attrEditKey(cell);
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled || !key) return;
    const entityId = cell?.value || '';
    if (!entityId || !attrEdit.service || !attrEdit.field) return;

    const stateObj = this.hass?.states?.[entityId];
    const attrPath = this._attrKeyPath(cell, attrEdit);
    if (!stateObj || !attrPath) return;

    const range = this._attrEffectiveRange(cell, attrEdit);
    const min = Number.isFinite(range.min) ? range.min : 0;
    const max = Number.isFinite(range.max) ? range.max : min + 1;
    const step = Number.isFinite(range.step) && range.step > 0 ? range.step : 1;
    const tree = this._buildEntityValueTree(stateObj);
    const raw = this._resolveEntityValuePath(stateObj, attrPath, tree);
    const rawNum = Number(raw);
    const stateDisplay = Number.isFinite(rawNum) ? this._rescaleIfConfigured(cell, rawNum) : rawNum;
    const draft = this._getAttrDraft(key);
    const draftDisplay = draft && draft.display !== undefined ? Number(draft.display) : NaN;
    let current = Number.isFinite(draftDisplay) ? draftDisplay : stateDisplay;
    if (!Number.isFinite(Number(current))) current = min;
    current = Math.max(min, Math.min(max, Number(current)));

    const delta = direction < 0 ? -step : step;
    const normalized = this._normalizeAttrSliderValue(current + delta, { min, max, step });
    if (normalized === null) return;

    const displayValue = Number(normalized);
    const actual = this._rescaleOutputToInput(cell, displayValue);
    this._setAttrDraft(key, { display: displayValue, actual });
    this._callAttrEditService(cell, actual);
  }

  _callAttrEditService(cell, value) {
    const attrEdit = this._normalizeAttrEditConfig(cell);
    if (!attrEdit.enabled) return;
    const serviceId = attrEdit.service || '';
    const [domain, service] = serviceId.includes('.') ? serviceId.split('.', 2) : ['', ''];
    const entityId = cell?.value || '';
    const field = attrEdit.field || cell?.attribute || '';
    if (!domain || !service || !entityId || !field) return;
    let valueToSend = value;
    if (attrEdit.control === 'color') {
      const stateObj = this.hass?.states?.[entityId];
      const tree = stateObj ? this._buildEntityValueTree(stateObj) : null;
      const sat = this._resolveColorSaturation(cell, attrEdit, stateObj, tree, entityId);
      const hueMin = Number.isFinite(attrEdit?.min) ? Number(attrEdit.min) : 0;
      const hueMax = Number.isFinite(attrEdit?.max) ? Number(attrEdit.max) : 360;
      const hue = this._clampNumber(Number(value), hueMin, hueMax);
      valueToSend = [hue, sat];
      if (!this._lastHueByEntity) this._lastHueByEntity = new Map();
      if (entityId) this._lastHueByEntity.set(entityId, hue);
    } else if (attrEdit.control === 'color_sat') {
      const stateObj = this.hass?.states?.[entityId];
      const tree = stateObj ? this._buildEntityValueTree(stateObj) : null;
      const hue = this._resolveColorHue(cell, attrEdit, stateObj, tree);
      const satMin = Number.isFinite(attrEdit?.min) ? Number(attrEdit.min) : 0;
      const satMax = Number.isFinite(attrEdit?.max) ? Number(attrEdit.max) : 100;
      const sat = this._snapSaturation(this._clampNumber(Number(value), satMin, satMax));
      valueToSend = [hue, sat];
      if (!this._lastSatByEntity) this._lastSatByEntity = new Map();
      if (entityId) this._lastSatByEntity.set(entityId, sat);
    }
    const data = { entity_id: entityId, [field]: valueToSend };
    try { this.hass?.callService(domain, service, data); } catch (_e) { /* noop */ }
  }
  _clampNumber(value, min, max) {
    let result = Number(value);
    if (!Number.isFinite(result)) {
      if (Number.isFinite(min)) return min;
      if (Number.isFinite(max)) return max;
      return 0;
    }
    if (Number.isFinite(min)) result = Math.max(min, result);
    if (Number.isFinite(max)) result = Math.min(max, result);
    return result;
  }
  _normalizeNumberValue(raw, min, max, step) {
    if (raw === undefined || raw === null) return null;
    const str = String(raw).trim();
    if (!str) return null;
    const normalizedStr = str.replace(',', '.');
    let value = Number(normalizedStr);
    if (!Number.isFinite(value)) return null;

    const minNum = Number(min);
    const maxNum = Number(max);
    if (Number.isFinite(minNum) && value < minNum) value = minNum;
    if (Number.isFinite(maxNum) && value > maxNum) value = maxNum;

    const stepNum = Number(step);
    if (Number.isFinite(stepNum) && stepNum > 0) {
      const base = Number.isFinite(minNum) ? minNum : 0;
      const steps = Math.round((value - base) / stepNum);
      value = base + steps * stepNum;
      if (Number.isFinite(minNum) && value < minNum) value = minNum;
      if (Number.isFinite(maxNum) && value > maxNum) value = maxNum;
      const decimals = Math.min(
        Math.max(this._inferFractionDigits(stepNum), this._inferFractionDigits(base)),
        6
      );
      if (decimals > 0) value = Number(value.toFixed(decimals));
      if (Number.isFinite(minNum) && value < minNum) value = minNum;
      if (Number.isFinite(maxNum) && value > maxNum) value = maxNum;
    }

    return Number.isFinite(value) ? value : null;
  }
  
  _rowCssClass(index) {
    return `fcc-row-css-${index}`;
  }

  _cellCssClass(rowIndex, cellIndex) {
    return `fcc-cell-css-${rowIndex}-${cellIndex}`;
  }

  _defaultRowCss() {
    return `tr {\n   background-color: yellow;\n   border: 2px dashed red;\n}\n`;
  }

  _defaultCellCss() {
    return `th, td {\n   background-color: yellow;\n   border: 2px dashed red;\n}\n`;
  }

  _collectCustomCss(rows) {
    const blocks = [];
    if (!Array.isArray(rows)) return blocks;
    rows.forEach((row, rowIndex) => {
      if (row?.custom_css_enabled === true) {
        const cssText = typeof row.custom_css === 'string' && row.custom_css.trim()
          ? row.custom_css
          : this._defaultRowCss();
        const scoped = this._scopeCss(cssText, `.${this._rowCssClass(rowIndex)}`, 'row');
        if (scoped) blocks.push(scoped);
      }
      const cells = Array.isArray(row?.cells) ? row.cells : [];
      cells.forEach((cell, cellIndex) => {
        if (cell?.custom_css_enabled === true) {
          const cssText = typeof cell.custom_css === 'string' && cell.custom_css.trim()
            ? cell.custom_css
            : this._defaultCellCss();
          const scoped = this._scopeCss(cssText, `.${this._cellCssClass(rowIndex, cellIndex)}`, 'cell');
          if (scoped) blocks.push(scoped);
        }
      });
    });
    return blocks;
  }

  _scopeCss(cssText, scope, mode = 'row') {
    const text = typeof cssText === 'string' ? cssText : '';
    const trimmed = text.trim();
    if (!trimmed) return '';
    const blocks = [];
    const regex = /([^{}]+)\{([^{}]*)\}/g;
    let match;
    while ((match = regex.exec(trimmed)) !== null) {
      const selectorPart = match[1];
      const body = match[2].trim();
      if (!selectorPart || !body) continue;
      const scopedSelectors = Array.from(new Set(
        selectorPart
          .split(',')
          .map((sel) => this._applyScopeToSelector(sel, scope, mode))
          .filter(Boolean)
      ));
      if (scopedSelectors.length) {
        blocks.push(`${scopedSelectors.join(', ')} { ${body} }`);
      }
    }
    return blocks.join('\n');
  }

  _applyScopeToSelector(selector, scope, mode) {
    if (!selector) return '';
    let sel = selector.trim();
    if (!sel) return '';
    if (sel.startsWith('@')) return ''; // skip at-rules
    if (sel.includes(':host')) sel = sel.replace(/:host/g, scope);
    if (sel.includes('&')) sel = sel.replace(/&/g, scope);
    if (mode === 'cell') {
      const tagMatch = sel.match(/^(th|td)\b/i);
      if (tagMatch) {
        const tag = tagMatch[0];
        const tagLower = tag.toLowerCase();
        const after = sel.slice(tagMatch[0].length);
        const rest = after.trimStart();
        const hadLeadingWhitespace = /^\s/.test(after);
        const attachDirect = rest.length > 0 && !hadLeadingWhitespace && (rest.startsWith(':') || rest.startsWith('.') || rest.startsWith('[') || rest.startsWith('#'));
        const applyRest = (base) => {
          if (!rest) return base;
          if (attachDirect) return `${base}${rest}`;
          return `${base} ${rest}`.trim();
        };
        const selectors = new Set();
        selectors.add(applyRest(`${tag}${scope}`));
        const templateBase = `.fcc-template-cell[data-fcc-origin="${tagLower}"]${scope}`;
        selectors.add(applyRest(templateBase));
        return Array.from(selectors).filter(Boolean).join(', ');
      }
    }
    if (mode === 'row') {
      const rowMatch = sel.match(/^tr\b/i);
      if (rowMatch) {
        const after = sel.slice(rowMatch[0].length);
        const rest = after.trim();
        const compose = (base, part) => {
          const trimmed = typeof part === 'string' ? part.trim() : '';
          if (!trimmed) return base;
          const first = trimmed[0];
          if (first === ':' || first === '.' || first === '[' || first === '#') {
            return `${base}${trimmed}`;
          }
          if (first === '>' || first === '+' || first === '~') {
            return `${base} ${trimmed}`;
          }
          return `${base} ${trimmed}`.trim();
        };
        const selectors = new Set();
        selectors.add(rest ? compose(scope, rest) : scope);
        const adapt = (value) => {
          if (!value) return value;
          return value
            .replace(/\btd\b/gi, '.fcc-template-cell[data-fcc-origin="td"]')
            .replace(/\bth\b/gi, '.fcc-template-cell[data-fcc-origin="th"]');
        };
        const templateRest = adapt(rest);
        const addTemplateSelector = (base) => {
          if (!base) return;
          if (templateRest && templateRest.trim()) {
            selectors.add(compose(base, templateRest));
            const condensed = templateRest.replace(/\s+(\.fcc-template-cell\b)/g, '$1');
            if (condensed !== templateRest) {
              selectors.add(compose(base, condensed));
            }
          } else {
            selectors.add(`${base}.fcc-template-row`);
          }
        };
        addTemplateSelector(scope);
        const rowIndexMatch = scope.match(/\.fcc-row-css-(\d+)/);
        if (rowIndexMatch) {
          addTemplateSelector(`[data-fcc-row-index="${rowIndexMatch[1]}"]`);
        }
        return Array.from(selectors).filter(Boolean).join(', ');
      }
    }
    if (sel.startsWith(scope)) return sel;
    return `${scope} ${sel}`.replace(/\s+/g, ' ').trim();
  }
  _onSelectOption(entityId, option) {
    const domain = entityId?.split?.('.')[0] || 'input_select';
    const serviceDomain = domain === 'select' ? 'select' : 'input_select';
    try { this.hass?.callService(serviceDomain, 'select_option', { entity_id: entityId, option }); } catch (e) { /* noop */ }
  }

  _formatSelectOptionLabel(stateObj, option) {
    const raw = option === undefined || option === null ? '' : String(option);
    if (!stateObj) return raw;
    if (this.hass?.formatEntityState) {
      try {
        const formatted = this.hass.formatEntityState({ ...stateObj, state: raw });
        if (formatted !== undefined && formatted !== null && formatted !== '') return String(formatted);
      } catch (e) { /* noop */ }
    }
    return raw;
  }


  _formatEntityCell(cell, stateObj, localized = false) {
    const isAttr = !!cell?.attribute;
    let source;

    if (isAttr) {
      const path = cell?.attribute;
      const tree = this._buildEntityValueTree(stateObj);
      source = this._resolveEntityValuePath(stateObj, path, tree);
    } else {
      const domain = String(cell?.value || '').split('.')[0];
      if (domain === 'input_button' || domain === 'button') {
        const nm = stateObj?.attributes?.friendly_name ?? stateObj?.attributes?.name;
        if (nm !== undefined) return String(nm);
      }
      source = stateObj?.state;
    }

    const hasValue = source !== undefined && source !== null;
    let textValue;

    if (!hasValue) {
      textValue = 'n/a';
    } else {
      const maybeDate = this._formatCellDateValue(cell, stateObj, source, isAttr);
      if (maybeDate !== null) {
        textValue = maybeDate;
      } else if (this._isNumericState(source)) {
        let num = Number(source);
        num = this._rescaleIfConfigured(cell, num);
        textValue = this._formatNumberByLocale(num, cell?.precision);
      } else {
        const rawText = (typeof source === 'object') ? JSON.stringify(source) : String(source);
        if (localized) {
          if (isAttr && this.hass?.formatEntityAttributeValue) {
            const formatted = this.hass.formatEntityAttributeValue(stateObj, cell?.attribute, source);
            textValue = formatted ?? rawText;
          } else if (!isAttr && this.hass?.formatEntityState) {
            const formatted = this.hass.formatEntityState(stateObj);
            textValue = formatted ?? rawText;
          } else {
            textValue = rawText;
          }
        } else {
          textValue = rawText;
        }
      }
    }

    let unit = '';
    if (isAttr) {
      unit = cell?.unit ?? '';
    } else {
      const useEntityUnit = cell?.use_entity_unit !== false;
      unit = useEntityUnit ? (stateObj?.attributes?.unit_of_measurement ?? '') : (cell?.unit ?? '');
    }

    return `${textValue}${unit ? ` ${unit}` : ''}`;
  }

  // === Dynamic coloring helpers (simple rules) ===
  _coerceNumber(v) {
    if (v === null || v === undefined) return NaN;
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    // normalize decimal comma and trim
    const s = String(v).trim().replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  _isTemporalValue(v) {
    return !!v && typeof v === 'object' && (v.kind === 'time' || v.kind === 'date' || v.kind === 'datetime');
  }

  _asTemporalValue(v) {
    if (this._isTemporalValue(v)) return v;
    return this._classifyTemporalValue(v);
  }

  _classifyUnixTimestamp(n) {
    if (!Number.isFinite(n)) return null;
    const abs = Math.abs(n);
    if (abs >= 1e12) return { kind: 'datetime', ms: n };
    if (abs >= 1e9) return { kind: 'datetime', ms: n * 1000 };
    return null;
  }

  _parseTimeOfDayString(trimmed) {
    const m = String(trimmed || '').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return null;
    const hours = Number(m[1]);
    const minutes = Number(m[2]);
    const seconds = Number(m[3] || '0');
    if (hours > 23 || minutes > 59 || seconds > 59) return null;
    return { kind: 'time', seconds: (hours * 3600) + (minutes * 60) + seconds };
  }

  _parseDateOnlyString(trimmed) {
    const m = String(trimmed || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const y = Number(m[1]);
    const month = Number(m[2]);
    const d = Number(m[3]);
    if (month < 1 || month > 12 || d < 1 || d > 31) return null;
    const probe = new Date(y, month - 1, d);
    if (probe.getFullYear() !== y || probe.getMonth() !== month - 1 || probe.getDate() !== d) return null;
    return { kind: 'date', y, m: month, d };
  }

  _parseDateTimeString(trimmed) {
    const m = String(trimmed || '').match(
      /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})?$/i,
    );
    if (!m) return null;
    const y = Number(m[1]);
    const month = Number(m[2]);
    const d = Number(m[3]);
    const hours = Number(m[4]);
    const minutes = Number(m[5]);
    const seconds = Number(m[6] || '0');
    const frac = m[7] || '';
    const tz = m[8];
    if (month < 1 || month > 12 || d < 1 || d > 31 || hours > 23 || minutes > 59 || seconds > 59) return null;
    if (tz) {
      const tzNorm = /^[+-]\d{4}$/.test(tz) ? `${tz.slice(0, 3)}:${tz.slice(3)}` : tz;
      const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${String(seconds).padStart(2, '0')}${frac ? `.${frac}` : ''}${tzNorm}`;
      const parsed = Date.parse(iso);
      if (Number.isNaN(parsed)) return null;
      return { kind: 'datetime', ms: parsed };
    }
    const date = new Date(y, month - 1, d, hours, minutes, seconds);
    if (Number.isNaN(date.getTime())) return null;
    if (frac) {
      const ms = Number(String(frac).padEnd(3, '0').slice(0, 3));
      if (Number.isFinite(ms)) date.setMilliseconds(ms);
    }
    return { kind: 'datetime', ms: date.getTime() };
  }

  _classifyTemporalValue(raw) {
    if (raw === undefined || raw === null || raw === '') return null;
    if (this._isTemporalValue(raw)) return raw;
    if (raw instanceof Date) {
      return Number.isNaN(raw.getTime()) ? null : { kind: 'datetime', ms: raw.getTime() };
    }
    if (typeof raw === 'number') return this._classifyUnixTimestamp(raw);
    if (typeof raw === 'boolean') return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    if (lower === 'unavailable' || lower === 'unknown' || lower === 'none' || lower === 'null') return null;
    const time = this._parseTimeOfDayString(trimmed);
    if (time) return time;
    const dateOnly = this._parseDateOnlyString(trimmed);
    if (dateOnly) return dateOnly;
    const dateTime = this._parseDateTimeString(trimmed);
    if (dateTime) return dateTime;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return this._classifyUnixTimestamp(Number(trimmed));
    return null;
  }

  _normalizeTemporalOffsetUnit(unit) {
    const raw = String(unit ?? '').trim().toLowerCase();
    if (!raw || raw === 'number' || raw === 'num' || raw === 'n' || raw === 'raw' || raw === 'none' || raw === 'numeric') return 'number';
    if (raw === 's' || raw === 'sec' || raw === 'secs' || raw === 'second' || raw === 'seconds') return 's';
    if (raw === 'm' || raw === 'min' || raw === 'mins' || raw === 'minute' || raw === 'minutes') return 'min';
    if (raw === 'h' || raw === 'hr' || raw === 'hrs' || raw === 'hour' || raw === 'hours') return 'h';
    if (raw === 'd' || raw === 'day' || raw === 'days') return 'd';
    return 'number';
  }

  _temporalOffsetToMs(offset, unit) {
    const n = this._coerceNumber(offset);
    if (!Number.isFinite(n)) return NaN;
    switch (this._normalizeTemporalOffsetUnit(unit)) {
      case 's': return n * 1000;
      case 'min': return n * 60 * 1000;
      case 'h': return n * 3600 * 1000;
      case 'd': return n * 86400 * 1000;
      default: return NaN;
    }
  }

  _applyTemporalOffset(temporal, offset, unit) {
    if (!this._isTemporalValue(temporal)) return temporal;
    if (offset === undefined || offset === null || String(offset).trim() === '') return temporal;
    if (this._normalizeTemporalOffsetUnit(unit) === 'number') return temporal;
    const deltaMs = this._temporalOffsetToMs(offset, unit);
    if (!Number.isFinite(deltaMs) || deltaMs === 0) return temporal;
    if (temporal.kind === 'time') {
      const day = 86400;
      let seconds = temporal.seconds + Math.round(deltaMs / 1000);
      seconds = ((seconds % day) + day) % day;
      return { kind: 'time', seconds };
    }
    if (temporal.kind === 'date') {
      const dt = new Date(temporal.y, temporal.m - 1, temporal.d);
      if (this._normalizeTemporalOffsetUnit(unit) === 'd') {
        dt.setDate(dt.getDate() + Math.round(this._coerceNumber(offset)));
      } else {
        dt.setTime(dt.getTime() + deltaMs);
      }
      return { kind: 'date', y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
    }
    return { kind: 'datetime', ms: temporal.ms + deltaMs };
  }

  _temporalToTimeOfDay(temporal) {
    if (!this._isTemporalValue(temporal)) return null;
    if (temporal.kind === 'time') return temporal;
    if (temporal.kind === 'datetime') {
      const date = new Date(temporal.ms);
      if (Number.isNaN(date.getTime())) return null;
      return {
        kind: 'time',
        seconds: (date.getHours() * 3600) + (date.getMinutes() * 60) + date.getSeconds(),
      };
    }
    return null;
  }

  _temporalToDate(temporal) {
    if (!this._isTemporalValue(temporal)) return null;
    if (temporal.kind === 'date') return temporal;
    if (temporal.kind === 'datetime') {
      const date = new Date(temporal.ms);
      if (Number.isNaN(date.getTime())) return null;
      return { kind: 'date', y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() };
    }
    return null;
  }

  _alignTemporalPair(left, right) {
    if (!this._isTemporalValue(left) || !this._isTemporalValue(right)) return null;
    if (left.kind === right.kind) return { left, right, kind: left.kind };
    if (left.kind === 'datetime' && right.kind === 'time') {
      const converted = this._temporalToTimeOfDay(left);
      return converted ? { left: converted, right, kind: 'time' } : null;
    }
    if (left.kind === 'time' && right.kind === 'datetime') {
      const converted = this._temporalToTimeOfDay(right);
      return converted ? { left, right: converted, kind: 'time' } : null;
    }
    if (left.kind === 'datetime' && right.kind === 'date') {
      const converted = this._temporalToDate(left);
      return converted ? { left: converted, right, kind: 'date' } : null;
    }
    if (left.kind === 'date' && right.kind === 'datetime') {
      const converted = this._temporalToDate(right);
      return converted ? { left, right: converted, kind: 'date' } : null;
    }
    return null;
  }

  _temporalRank(temporal) {
    if (!this._isTemporalValue(temporal)) return NaN;
    if (temporal.kind === 'time') return temporal.seconds;
    if (temporal.kind === 'date') return (temporal.y * 10000) + (temporal.m * 100) + temporal.d;
    if (temporal.kind === 'datetime') return temporal.ms;
    return NaN;
  }

  _matchTemporalCondition(left, right, right2, op) {
    if (!left) return null;
    if (op === 'between') {
      if (!right || !right2) return null;
      const alignedMin = this._alignTemporalPair(left, right);
      const alignedMax = this._alignTemporalPair(left, right2);
      if (!alignedMin || !alignedMax || alignedMin.kind !== alignedMax.kind) return null;
      const val = this._temporalRank(alignedMin.left);
      const min = this._temporalRank(alignedMin.right);
      const max = this._temporalRank(alignedMax.right);
      if (![val, min, max].every(Number.isFinite)) return null;
      if (alignedMin.kind === 'time' && min > max) return val >= min || val <= max;
      return val >= min && val <= max;
    }
    if (!right) return null;
    const aligned = this._alignTemporalPair(left, right);
    if (!aligned) return null;
    const lv = this._temporalRank(aligned.left);
    const rv = this._temporalRank(aligned.right);
    if (!Number.isFinite(lv) || !Number.isFinite(rv)) return null;
    if (op === '>') return lv > rv;
    if (op === '>=') return lv >= rv;
    if (op === '<') return lv < rv;
    if (op === '<=') return lv <= rv;
    if (op === '!=') return lv !== rv;
    if (op === '=' || op === '==') return lv === rv;
    return null;
  }

  _evaluateDynColor(cell, type, displayText) {
    const rules = Array.isArray(cell?.dyn_color) ? cell.dyn_color : [];
    if (!rules.length) return null;

    const res = {}; // { bg, fg, hide, mask }
    const treeCache = new Map();
    const readAttr = (stObj, attrPath) => {
      if (!stObj || attrPath === undefined || attrPath === null) return undefined;
      const entityId = stObj.entity_id;
      let tree = entityId ? treeCache.get(entityId) : undefined;
      if (!tree) {
        tree = this._buildEntityValueTree(stObj);
        if (entityId && tree) treeCache.set(entityId, tree);
      }
      if (!tree) return undefined;
      return this._resolveEntityValuePath(stObj, attrPath, tree);
    };

    const normalizeConditions = (rule) => {
      if (Array.isArray(rule?.conditions) && rule.conditions.length) return rule.conditions;
      return [{
        entity: rule?.entity,
        attr: rule?.attr,
        op: rule?.op,
        val: rule?.val,
        val2: rule?.val2,
        val_entity: rule?.val_entity,
        val_attr: rule?.val_attr,
        val_offset: rule?.val_offset,
        val_offset_unit: rule?.val_offset_unit,
        val2_entity: rule?.val2_entity,
        val2_attr: rule?.val2_attr,
        val2_offset: rule?.val2_offset,
        val2_offset_unit: rule?.val2_offset_unit,
        src: rule?.src,
      }];
    };
    const normalizeMatch = (rule) => {
      const raw = (rule?.match || rule?.condition_match || '').toLowerCase();
      return (raw === 'any' || raw === 'or') ? 'any' : 'all';
    };

    for (const r of rules) {
      if (!r || typeof r !== 'object') continue;
      const conds = normalizeConditions(r);
      const matchMode = normalizeMatch(r);

      const evaluateCondition = (cond) => {
        const hasOwn = (obj, key) => !!obj && Object.prototype.hasOwnProperty.call(obj, key);
        const field = (key) => hasOwn(cond, key) ? cond[key] : r?.[key];
        const op = String(field('op') || '=').trim();
        const condEntity = field('entity');
        const condAttr = field('attr');
        const condSrc = field('src');
        const resolveReferenceValue = (valueKey, entityKey, attrKey, offsetKey) => {
          let refVal = field(valueKey);
          const refEntity = field(entityKey);
          const refAttr = field(attrKey);
          if (refEntity) {
            const refObj = this.hass?.states?.[refEntity];
            refVal = refAttr ? readAttr(refObj, refAttr) : refObj?.state;
          }
          const offset = field(offsetKey);
          if (offset !== undefined && offset !== null && String(offset).trim() !== '') {
            if (!this._classifyTemporalValue(refVal)) {
              const base = this._coerceNumber(refVal);
              const delta = this._coerceNumber(offset);
              if (Number.isFinite(base) && Number.isFinite(delta)) return base + delta;
            }
          }
          return refVal;
        };
        const condVal = resolveReferenceValue('val', 'val_entity', 'val_attr', 'val_offset');
        const condVal2 = resolveReferenceValue('val2', 'val2_entity', 'val2_attr', 'val2_offset');
        let sourceVal;
        let isThisEntity = false; // for rescale

        if (condEntity) {
          const stObj = this.hass?.states?.[condEntity];
          sourceVal = condAttr ? readAttr(stObj, condAttr) : stObj?.state;
          isThisEntity = (type === 'entity' && condEntity === cell?.value);
        } else if (condSrc) {
          const src = condSrc || 'this_display';
          if (src === 'this_display') {
            sourceVal = displayText ?? (cell?.value ?? '');
          } else if (src === 'this_state') {
            if (type === 'entity') {
              const stObj = this.hass?.states?.[cell?.value];
              sourceVal = stObj?.state;
            } else {
              sourceVal = displayText ?? (cell?.value ?? '');
            }
          } else if (src === 'this_attr') {
            if (type === 'entity') {
              const stObj = this.hass?.states?.[cell?.value];
              sourceVal = readAttr(stObj, condAttr);
            }
          } else if (src === 'other_state') {
            const stObj = this.hass?.states?.[condEntity];
            sourceVal = stObj?.state;
          } else if (src === 'other_attr') {
            const stObj = this.hass?.states?.[condEntity];
            sourceVal = readAttr(stObj, condAttr);
          } else {
            sourceVal = displayText ?? (cell?.value ?? '');
          }
          isThisEntity =
            (type === 'entity') &&
            (src === 'this_display' || src === 'this_state' || src === 'this_attr');
        } else {
          // default: this cell visible value
          sourceVal = displayText ?? (cell?.value ?? '');
          isThisEntity = (type === 'entity');
        }

        const isNumOp = op === '>' || op === '>=' || op === '<' || op === '<=' || op === 'between';
        let match = false;

        if (op !== 'contains' && op !== 'not_contains') {
          const leftT = this._asTemporalValue(sourceVal);
          let rightT = this._asTemporalValue(condVal);
          let rightT2 = op === 'between' ? this._asTemporalValue(condVal2) : null;
          if (rightT) rightT = this._applyTemporalOffset(rightT, field('val_offset'), field('val_offset_unit'));
          if (rightT2) rightT2 = this._applyTemporalOffset(rightT2, field('val2_offset'), field('val2_offset_unit'));
          const temporalMatch = this._matchTemporalCondition(leftT, rightT, rightT2, op);
          if (temporalMatch !== null) return !!temporalMatch;
        }

        if (isNumOp) {
          let num = this._coerceNumber(sourceVal);
          if (isThisEntity && Number.isFinite(num)) {
            num = this._rescaleIfConfigured(cell, num);
          }
          if (!Number.isFinite(num)) {
            match = false;
          } else if (op === 'between') {
            const a = this._coerceNumber(condVal);
            const b = this._coerceNumber(condVal2);
            if (Number.isFinite(a) && Number.isFinite(b)) {
              const min = Math.min(a, b);
              const max = Math.max(a, b);
              match = (num >= min && num <= max);
            } else {
              match = false;
            }
          } else {
            const ref = this._coerceNumber(condVal);
            if (!Number.isFinite(ref)) {
              match = false;
            } else {
              if (op === '>') match = num > ref;
              else if (op === '>=') match = num >= ref;
              else if (op === '<') match = num < ref;
              else if (op === '<=') match = num <= ref;
            }
          }
        } else if (op === 'contains' || op === 'not_contains') {
          const s = String(sourceVal ?? '').toLowerCase();
          const needle = String(condVal ?? '').toLowerCase();
          match = s.includes(needle);
          if (op === 'not_contains') match = !match;
        } else {
          const leftNum = this._coerceNumber(sourceVal);
          const rightNum = this._coerceNumber(condVal);
          if (Number.isFinite(leftNum) && Number.isFinite(rightNum)) {
            match = (leftNum === rightNum);
          } else {
            const a = String(sourceVal ?? '').toLowerCase();
            const b = String(condVal ?? '').toLowerCase();
            match = (a === b);
          }
          if (op === '!=') match = !match;
        }

        return !!match;
      };

      let matchesRule = matchMode === 'any' ? false : true;
      for (const cond of conds) {
        const condMatch = evaluateCondition(cond);
        if (matchMode === 'any') {
          if (condMatch) { matchesRule = true; break; }
        } else {
          if (!condMatch) { matchesRule = false; break; }
        }
      }

      if (matchesRule) {
        if (r.bg) res.bg = r.bg;
        if (r.fg) res.fg = r.fg;
        if (r.visibility) {
          const visRaw = String(r.visibility).toLowerCase();
          if (visRaw === 'visible' || visRaw === 'hidden') res.visibility = visRaw;
        }
        const ow = (r.overwrite || '').toLowerCase();
        if (ow === 'hide') {
          res.hide = true;
          res.mask = '';
          res.overwrite = 'hide';
        } else if (ow === 'text') {
          res.hide = true;
          res.mask = r.text || '';
          res.overwrite = 'text';
          res.text = r.text || '';
        } else if (ow === 'icon') {
          res.hide = true;
          res.overwrite = 'icon';
          res.icon = r.icon || '';
          if (r.icon_text !== undefined) res.icon_text = r.icon_text;
          if (r.icon_color !== undefined) res.icon_color = r.icon_color;
        } else if (ow === 'entity') {
          res.hide = true;
          res.overwrite = 'entity';
          if (r.overwrite_entity !== undefined) res.overwrite_entity = r.overwrite_entity;
          else if (r.entity !== undefined) res.overwrite_entity = r.entity;
          if (r.overwrite_attr !== undefined) res.overwrite_attr = r.overwrite_attr;
          else if (r.attr !== undefined) res.overwrite_attr = r.attr;
          if (r.overwrite_datetime_format !== undefined) res.overwrite_datetime_format = r.overwrite_datetime_format;
          if (r.overwrite_entity_display !== undefined) res.overwrite_entity_display = r.overwrite_entity_display;
          if (r.overwrite_scale_in_min !== undefined) res.overwrite_scale_in_min = r.overwrite_scale_in_min;
          if (r.overwrite_scale_in_max !== undefined) res.overwrite_scale_in_max = r.overwrite_scale_in_max;
          if (r.overwrite_scale_out_min !== undefined) res.overwrite_scale_out_min = r.overwrite_scale_out_min;
          if (r.overwrite_scale_out_max !== undefined) res.overwrite_scale_out_max = r.overwrite_scale_out_max;
          if (r.overwrite_unit !== undefined) res.overwrite_unit = r.overwrite_unit;
        } else if (ow === 'chart') {
          res.hide = true;
          res.overwrite = 'chart';
          const condEntity = Array.isArray(r.conditions) && r.conditions[0]?.entity
            ? r.conditions[0].entity
            : r.entity;
          if (r.overwrite_entity) res.overwrite_entity = r.overwrite_entity;
          else if (condEntity) res.overwrite_entity = condEntity;
          if (r.overwrite_attr !== undefined) res.overwrite_attr = r.overwrite_attr;
          if (r.overwrite_chart_hours !== undefined) res.overwrite_chart_hours = r.overwrite_chart_hours;
          if (r.overwrite_chart_height !== undefined) res.overwrite_chart_height = r.overwrite_chart_height;
          if (r.chart_style) res.chart_style = r.chart_style;
          res.chart_gaps = r.chart_gaps === true;
          res.chart_nice = r.chart_nice === true;
          res.chart_avg = r.chart_avg === true;
          if (Array.isArray(r.chart_lines)) res.chart_lines = r.chart_lines;
          res.chart_value = r.chart_value === true;
          res.chart_tooltip = r.chart_tooltip === true;
          res.chart_axis_y = r.chart_axis_y === true;
          res.chart_axis_x = r.chart_axis_x === true;
        } else {
          if (r.hide !== undefined) res.hide = !!r.hide;
          if (r.mask !== undefined) res.mask = r.mask;
        }
      }
    }
    return res;
  }



  _evaluateRowRules(row) {
    const rules = Array.isArray(row?.dyn_row_rules) ? row.dyn_row_rules : [];
    if (!rules.length) return null;
    const stub = { dyn_color: rules };
    const res = this._evaluateDynColor(stub, 'row', undefined);
    if (!res) return null;
    const out = {};
    if (res.bg) out.bg = res.bg;
    if (res.fg) out.fg = res.fg;
    const vis = typeof res.visibility === 'string' ? res.visibility.toLowerCase() : null;
    if (vis === 'hidden' || vis === 'visible') out.visibility = vis;
    return Object.keys(out).length ? out : null;
  }



  _buildTextStyle(cell, type, align, dyn, options = {}) {
    const st = cell?.style || {};
    const pad = this.config?.cell_padding || { top: 4, right: 0, bottom: 4, left: 0 };
    const parts = [
      `padding:${pad.top}px ${pad.right}px ${pad.bottom}px ${pad.left}px`,
      `text-align:${align}`,
    ];

    const underline = st.underline === undefined ? false : !!st.underline;
    const strike = !!st.strike;
    const decos = [];
    if (underline) decos.push('underline');
    if (strike) decos.push('line-through');
    const textDecoration = decos.length ? decos.join(' ') : 'none';
    if (!options?.skipTextDecoration) parts.push(`text-decoration:${textDecoration}`);

    if (st.bold) parts.push('font-weight:700');
    if (st.italic) parts.push('font-style:italic');
    if (st.background) parts.push(`background:${st.background}`);
    if (st.color) parts.push(`color:${st.color}`);

    const globalSize = this.config?.text_size;
    if (st.font_size) parts.push(`font-size:${st.font_size}`);
    else if (globalSize) parts.push(`font-size:${globalSize}`);

    if (st.text_transform) parts.push(`text-transform:${st.text_transform}`);
    if (st.letter_spacing) parts.push(`letter-spacing:${st.letter_spacing}`);
    if (dyn && dyn.bg) parts.push(`background:${dyn.bg}`);
    if (dyn && dyn.fg) parts.push(`color:${dyn.fg}`);
    return {
      style: parts.join(';'),
      textDecoration,
    };
  }

  _buildIconStyle(cell, dyn, stateObj = undefined) {
    const st = cell?.style || {};
    const parts = [];
    const visuals = stateObj ? this._computeStateIconVisuals(stateObj) : null;
    let hasColor = false;
    const applyColor = (value) => {
      if (!value) return;
      hasColor = true;
      parts.push('color:' + value);
      parts.push('--state-icon-color:' + value);
      parts.push('--icon-color:' + value);
    };
    const iconOverrideColor = dyn?.icon_color;
    const dynColor = dyn?.fg;
    const styleColor = st.color;
    if (iconOverrideColor) {
      applyColor(iconOverrideColor);
    } else if (dynColor) {
      applyColor(dynColor);
    } else if (styleColor) {
      applyColor(styleColor);
    } else if (visuals?.color) {
      applyColor(visuals.color);
    }
    // For entity icons without a state-specific color, fall back to HA defaults (paper/state icon or HA blue)
    if (!hasColor && stateObj) {
      applyColor('var(--paper-item-icon-color, var(--state-icon-color, #44739e))');
    }
    if (visuals?.filter) {
      parts.push('filter:' + visuals.filter);
    }
    const iconSize = st.icon_size || '';
    if (iconSize) parts.push('--mdc-icon-size:' + iconSize);
    return parts.join(';');
  }

  _computeStateIconVisuals(stateObj) {
    if (!stateObj) return {};
    const attrs = stateObj.attributes || {};
    let color = stateColorCss(stateObj);
    if (Array.isArray(attrs.rgb_color) && attrs.rgb_color.length === 3) {
      color = this._rgbToCss(attrs.rgb_color);
    } else if (Array.isArray(attrs.hs_color) && attrs.hs_color.length >= 2) {
      const rgbFromHs = this._hsbToRgb(attrs.hs_color[0], attrs.hs_color[1], 1);
      color = this._rgbToCss(rgbFromHs);
    }
    const hvacAction = attrs.hvac_action;
    if (hvacAction && CLIMATE_HVAC_ACTION_TO_MODE[hvacAction]) {
      const hvacColor = stateColorCss(stateObj, CLIMATE_HVAC_ACTION_TO_MODE[hvacAction]);
      if (hvacColor) color = hvacColor;
    }
    const filter = stateColorBrightness(stateObj) || '';
    return { color, filter };
  }
  _hsbToRgb(h, s, b) {
    const hueRaw = Number.isFinite(Number(h)) ? Number(h) : 0;
    const hue = ((hueRaw % 360) + 360) % 360;
    const sat = Math.max(0, Math.min(1, Number(s) / 100));
    const bri = Math.max(0, Math.min(1, Number.isFinite(Number(b)) ? Number(b) : 1));
    const c = bri * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = bri - c;
    let r1 = 0, g1 = 0, b1 = 0;
    const segment = Math.floor(hue / 60);
    switch (segment) {
      case 0: r1 = c; g1 = x; b1 = 0; break;
      case 1: r1 = x; g1 = c; b1 = 0; break;
      case 2: r1 = 0; g1 = c; b1 = x; break;
      case 3: r1 = 0; g1 = x; b1 = c; break;
      case 4: r1 = x; g1 = 0; b1 = c; break;
      default: r1 = c; g1 = 0; b1 = x; break;
    }
    return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
  }

  _rgbToCss(rgb, brightness) {
    if (!Array.isArray(rgb) || rgb.length !== 3) return '';
    const clamp = (val) => Math.max(0, Math.min(255, Math.round(Number(val) || 0)));
    const [r, g, b] = [clamp(rgb[0]), clamp(rgb[1]), clamp(rgb[2])];
    if (brightness === undefined) {
      return `rgb(${r}, ${g}, ${b})`;
    }
    const alpha = Math.max(0.2, Math.min(1, brightness));
    if (alpha >= 0.999) return `rgb(${r}, ${g}, ${b})`;
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  _snapshotCacheKey(entityId, ttlMs = 5000) {
    const ttlRaw = Number(ttlMs);
    const ttl = Number.isFinite(ttlRaw) && ttlRaw > 0 ? ttlRaw : 5000;
    const now = Date.now();
    const prev = this._snapshotNonceByEntity.get(entityId);
    if (!prev || (now - prev) > ttl) {
      this._snapshotNonceByEntity.set(entityId, now);
      return now;
    }
    return prev;
  }
  _resolveCameraFrameStyle(cell) {
    const styles = [];
    const heightNum = Number(cell?.camera_height || this.config?.camera_height);
    if (Number.isFinite(heightNum) && heightNum > 0) {
      styles.push(`height:${heightNum}px`);
      styles.push('aspect-ratio:auto');
    }
    const aspectRaw = cell?.camera_aspect || this.config?.camera_aspect || '';
    if (!styles.length && aspectRaw) {
      const normalized = String(aspectRaw).replace(/:/g, ' / ');
      const hasSlash = normalized.includes('/');
      styles.push(`aspect-ratio:${hasSlash ? normalized : `${normalized} / 1`}`);
    }
    return styles.join(';');
  }
  _resolveCameraAspectRatio(cell) {
    const raw = String(cell?.camera_aspect || this.config?.camera_aspect || '16:9').trim();
    const normalized = raw.replace(/:/g, '/');
    if (normalized.includes('/')) {
      const [w, h] = normalized.split('/').map((v) => Number(String(v).trim()));
      if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) return w / h;
    }
    const num = Number(normalized);
    return Number.isFinite(num) && num > 0 ? num : 16 / 9;
  }

  _renderCameraContent(cell, stateObj, mode = 'camera') {
    if (!stateObj) return null;
    const entityId = stateObj.entity_id || '';
    if (!entityId.startsWith('camera.')) return null;
    const styleValue = this._resolveCameraFrameStyle(cell) || null;
    const stillRaw = stateObj.attributes?.entity_picture || '';
    const stillUrl = stillRaw && this.hass?.hassUrl ? this.hass.hassUrl(stillRaw) : stillRaw;
    const proxyUrl = this.hass?.hassUrl ? this.hass.hassUrl(`/api/camera_proxy/${entityId}`) : `/api/camera_proxy/${entityId}`;
    const streamType = stateObj.attributes?.frontend_stream_type;
    const supportsStream = streamType === undefined
      ? true // jeśli HA nie podało typu, spróbujmy i tak
      : (streamType !== 'none');
    const preferSnapshot = mode === 'camera_snapshot';
    const ttlMs = Number.isFinite(Number(cell?.camera_snapshot_ttl_ms))
      ? Number(cell.camera_snapshot_ttl_ms)
      : (Number(this.config?.camera_snapshot_ttl_ms) || 5000);
    const showStream = !preferSnapshot && supportsStream; // wymuś próbę strumienia (chyba że prosimy o snapshot)
    const title = stateObj.attributes?.friendly_name || entityId;
    const cacheBust = this._snapshotCacheKey(entityId, ttlMs);
    const aspectRatio = this._resolveCameraAspectRatio(cell);

    if (showStream) {
      return html`
        <div class="fcc-camera-frame" style=${styleValue || nothing}>
          <ha-camera-stream
            class="fcc-camera-stream"
            .hass=${this.hass}
            .stateObj=${stateObj}
            .cameraImage=${entityId}
            .allowExoPlayer=${true}
            .fitMode=${'contain'}
            .aspectRatio=${aspectRatio}
            muted
            playsinline
          ></ha-camera-stream>
        </div>
      `;
    }
    const snapshotUrl = stillUrl || proxyUrl || '';
    if (snapshotUrl) {
      return html`
        <div class="fcc-camera-frame" style=${styleValue || nothing}>
          <img class="fcc-camera-fallback" src="${`${snapshotUrl}${snapshotUrl.includes('?') ? '&' : '?'}t=${cacheBust}`}" alt="${title}" loading="lazy" />
        </div>
      `;
    }
    return html`<div class="fcc-camera-frame fc-camera-empty" style=${styleValue || nothing}>${title}</div>`;
  }
  _getEntityDisplayMode(cell) {
    const modeRaw = (cell?.entity_display || '').toLowerCase();
    if (modeRaw === "value" || modeRaw === "icon" || modeRaw === "icon_value") return modeRaw;
    if (modeRaw === "camera" || modeRaw === "camera_stream" || modeRaw === "camera-stream" || modeRaw === "stream") return "camera_stream";
    if (modeRaw === "camera_snapshot" || modeRaw === "camera-snapshot" || modeRaw === "snapshot") return "camera_snapshot";
    const entityId = typeof cell?.value === 'string' ? cell.value : '';
    if (entityId.startsWith('camera.')) return "camera_stream";
    return "value";
  }

  _renderEntityIconTemplate(cell, stateObj, dyn) {
    const iconStyle = this._buildIconStyle(cell, dyn, stateObj);
    if (dyn?.overwrite === "icon") {
      const iconName = dyn.icon != null ? String(dyn.icon) : "";
      if (!iconName) return "";
      return html`<ha-icon style=${iconStyle} icon="${iconName}"></ha-icon>`;
    }
    if (!stateObj) return "";
    if (customElements.get("ha-state-icon")) {
      return html`<ha-state-icon style=${iconStyle} .hass=${this.hass} .stateObj=${stateObj}></ha-state-icon>`;
    }
    const attrIcon = stateObj?.attributes?.icon;
    return attrIcon ? html`<ha-icon style=${iconStyle} icon="${attrIcon}"></ha-icon>` : "";
  }

  _buildEntityDisplayContent(cell, stateObj, display, dyn, textDecoration, presetMode) {
    const mode = presetMode || this._getEntityDisplayMode(cell);
    const textDisplay = display != null ? String(display) : "";
    const overwrite = (dyn?.overwrite || "").toLowerCase();

    if (overwrite === "icon") {
      const iconName = dyn?.icon != null ? String(dyn.icon) : "";
      return this._renderIconWithOptionalText(iconName, dyn, cell, textDecoration, stateObj);
    }
    if (overwrite === "text") {
      return dyn?.text ?? dyn?.mask ?? "";
    }
    if (overwrite === "entity") {
      const dynamicValue = this._renderDynamicEntityContent(cell, dyn, textDecoration);
      if (dynamicValue !== null && dynamicValue !== undefined && dynamicValue !== '') {
        return dynamicValue;
      }
      return dyn?.mask || "";
    }
    if (overwrite === "chart") {
      return this._renderDynamicChartContent(cell, dyn);
    }
    if (overwrite === "hide") {
      return dyn?.mask || "";
    }
    if (dyn?.hide) {
      return dyn.mask || "";
    }

    if (mode === "camera") {
      const cam = this._renderCameraContent(cell, stateObj);
      if (cam !== null && cam !== undefined && cam !== "") {
        return cam;
      }
      return textDisplay;
    }

    const wantsIcon = mode === "icon" || mode === "icon_value";
    const iconTemplate = wantsIcon ? this._renderEntityIconTemplate(cell, stateObj, dyn) : null;
    if (mode === "icon") {
      return iconTemplate || textDisplay;
    }
    if (mode === "icon_value") {
      let deco = textDecoration;
      if (deco === undefined) {
        const st = cell?.style || {};
        const underline = st.underline === undefined ? false : !!st.underline;
        const strike = !!st.strike;
        const decos = [];
        if (underline) decos.push("underline");
        if (strike) decos.push("line-through");
        deco = decos.length ? decos.join(" ") : "none";
      }
      const decoStyle = deco && deco !== "none" ? `text-decoration:${deco}` : "";
      const textSpan = decoStyle
        ? html`<span class="celltext" style=${decoStyle}>${textDisplay}</span>`
        : html`<span class="celltext">${textDisplay}</span>`;
      if (iconTemplate) {
        return html`<span class="fc-entity-icon-text">${iconTemplate}${textSpan}</span>`;
      }
      return textSpan;
    }
    if (mode === "camera_stream" || mode === "camera_snapshot") {
      const cam = this._renderCameraContent(cell, stateObj, mode);
      if (cam !== null && cam !== undefined && cam !== "") return cam;
      return textDisplay;
    }
    return textDisplay;
  }
  // ---------- Actions ----------
  _hasAction(cfg) { return !!(cfg && cfg.action && cfg.action !== 'none'); }

  _hasActionEntityTarget(actionCfg) {
    const targetEntity = actionCfg?.target?.entity_id;
    return !!(actionCfg?.entity || (Array.isArray(targetEntity) ? targetEntity.length : targetEntity));
  }

  // filter out more-info/toggle for icon/string
  _sanitizeActionForCell(cell, actionCfg) {
    if (!actionCfg) return undefined;
    const type = (cell?.type || 'string').toLowerCase();
    const a = actionCfg?.action;
    if ((type === 'icon' || type === 'string') && (a === 'more-info' || a === 'toggle')) {
      return undefined;
    }
    if ((type === 'icon' || type === 'string') && a === 'default' && !this._hasActionEntityTarget(actionCfg)) {
      return undefined;
    }
    return actionCfg;
  }
  _getSanitizedActions(cell) {
    return {
      tap: this._sanitizeActionForCell(cell, cell?.tap_action),
      hold: this._sanitizeActionForCell(cell, cell?.hold_action),
      dbl: this._sanitizeActionForCell(cell, cell?.double_tap_action),
    };
  }
  _hasCellActions(cell) {
    const s = this._getSanitizedActions(cell);
    return this._hasAction(s.tap) || this._hasAction(s.hold) || this._hasAction(s.dbl);
  }

  _tapActionIsExplicitNone(cell) {
    if (!cell) return false;
    const action = cell?.tap_action?.action;
    return action === 'none';
  }

  _ensureTarget(target, entityId) {
    const t = { ...(target || {}) };
    if (!t.entity_id && entityId) t.entity_id = entityId;
    return Object.keys(t).length ? t : undefined;
  }

  _callService(domain, service, data, target) {
    const t = target && Object.keys(target).length ? target : undefined;
    const hasEntity = t && t.entity_id;
    if (hasEntity) {
      const d = { ...(data || {}) };
      if (d.entity_id === undefined) d.entity_id = t.entity_id;
      return this.hass?.callService(domain, service, d);
    }
    return this.hass?.callService(domain, service, data, t);
  }

  async _runPerformAction(inner, entityId, outerTarget, outerData) {
    // ujednolicenie: string -> obiekt
    let obj = inner;
    if (typeof inner === 'string') {
      obj = { service: inner };
    }

    obj = obj || {};
    const action = obj.action;
    const target = this._ensureTarget(obj.target || outerTarget, entityId);
    const payload = obj.data || obj.service_data || outerData || undefined;

    if (action === 'toggle') {
      return this._callService('homeassistant', 'toggle', undefined, target);
    }
    if (action === 'call_service' || action === 'call-service' || obj.service) {
      const svc = obj.service || '';
      const [domain, service] = svc.split('.', 2);
      if (!domain || !service) return;
      return this._callService(domain, service, payload, target);
    }
  }

  _confirmationContent(actionCfg = {}) {
    const confirmation = actionCfg?.confirmation;
    if (!confirmation) return null;

    let title = '';
    let text = '';
    if (typeof confirmation === 'string') {
      text = confirmation;
    } else if (confirmation && typeof confirmation === 'object') {
      title = confirmation.title || '';
      text = confirmation.text || '';
    }

    return {
      title: title || t(this.hass, 'card.confirmation_default_title'),
      text: text || '',
    };
  }

  _confirmAction(actionCfg = {}) {
    const content = this._confirmationContent(actionCfg);
    if (!content) return Promise.resolve(true);

    return new Promise((resolve) => {
      if (this._confirmationDialog?.resolve) {
        this._confirmationDialog.resolve(false);
      }
      this._confirmationDialog = { ...content, openedAt: Date.now(), resolve };
    });
  }

  _closeConfirmationDialog(confirmed) {
    const resolver = this._confirmationDialog?.resolve;
    this._confirmationDialog = null;
    if (resolver) resolver(!!confirmed);
  }

  _onConfirmationBackdropClick(e) {
    const openedAt = this._confirmationDialog?.openedAt || 0;
    if (openedAt && Date.now() - openedAt < 450) {
      e.preventDefault?.();
      e.stopPropagation?.();
      return;
    }
    this._closeConfirmationDialog(false);
  }

  async _runAction(actionCfg = {}, entityId, moreInfoView, moreInfoPage) {
    if (!(await this._confirmAction(actionCfg))) return;

    if (actionCfg?.action === 'perform-action' || actionCfg?.action === 'perform_action') {
      const inner = actionCfg.perform_action || actionCfg.performAction || {};
      const outerTarget = actionCfg.target;
      const outerData = actionCfg.data || actionCfg.service_data;
      return this._runPerformAction(inner, entityId, outerTarget, outerData);
    }

    const a = actionCfg?.action;
    if (!a || a === 'none') return;

    const markGhostClick = () => {
      const now = Date.now();
      this._ghostClickUntil = Math.max(this._ghostClickUntil || 0, now + 700);
      this._setupGhostClickGuard();
      if (this._ghostClickClearTid) clearTimeout(this._ghostClickClearTid);
      this._ghostClickClearTid = window.setTimeout(() => {
        this._ghostClickUntil = 0;
        this._teardownGhostClickGuard();
        this._ghostClickClearTid = null;
      }, 750);
    };

    const actionEntity = actionCfg.entity || entityId;
    const target = this._ensureTarget(actionCfg.target, actionEntity);
    const payload = actionCfg.data || actionCfg.service_data || undefined;

    switch (a) {
      case 'default':
      case 'more-info': {
        const opened = actionEntity || target?.entity_id;
        const ownEntity = !actionCfg.entity && !this._hasActionEntityTarget(actionCfg);
        if (ownEntity) this._openEntityMoreInfo(opened, moreInfoView, moreInfoPage);
        else this._openMoreInfo(opened);
        break;
      }
      case 'toggle':
        this._callService('homeassistant', 'toggle', undefined, target);
        break;
      case 'call-service': {
        const svc = actionCfg.service || '';
        const [domain, service] = svc.split('.', 2);
        if (!domain || !service) return;
        this._callService(domain, service, payload, target);
        break;
      }
      case 'navigate': {
        const path = actionCfg.navigation_path || '/';
        try {
          window.history.pushState(null, '', path);
          this.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false }, bubbles: true, composed: true }));
        } catch {
          window.location.assign(path);
        }
        markGhostClick();
        break;
      }
      case 'url': {
        const url = actionCfg.url_path || '/';
        const t = actionCfg.new_tab ? '_blank' : '_self';
        window.open(url, t);
        markGhostClick();
        break;
      }
      default:
        break;
    }
  }

  // --- input handling: tap / double-tap / hold ---
  _onCellKeydown(e, cell, entityId, defaultTap) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    const tap = this._sanitizeActionForCell(cell, cell?.tap_action);
    this._runValueTap(cell, entityId, tap, defaultTap);
  }

  _onCellPointerDown(e, cell, entityId) {
    e.stopPropagation();
    /* NEW: zgaś domyślne (zaznaczanie/callout) – zwłaszcza iOS */
    try { e.preventDefault(); } catch (_) { }
    const el = e.currentTarget;
    el.__lastTapTs = el.__lastTapTs || 0;
    el.__downX = e.clientX ?? 0;
    el.__downY = e.clientY ?? 0;

    const hold = this._sanitizeActionForCell(cell, cell?.hold_action);
    if (this._hasAction(hold)) {
      el.__holdFired = false;
      el.__holdTimer = window.setTimeout(() => {
        el.__holdFired = true;
        if (el.__tapTimer) { clearTimeout(el.__tapTimer); el.__tapTimer = null; }
        this._runAction(hold, entityId, cell?.more_info_view, cell?.more_info_page);
      }, 550);
    }
  }
  _cancelTimers(el) { if (!el) return; if (el.__holdTimer) { clearTimeout(el.__holdTimer); el.__holdTimer = null; } }
  _onCellPointerCancel(e) { e.stopPropagation(); this._cancelTimers(e.currentTarget); }

  _onCellPointerUp(e, cell, entityId, defaultTap) {
    e.stopPropagation();
    try { e.preventDefault(); } catch (_) { }
    const el = e.currentTarget;
    if (el.__holdFired) { this._cancelTimers(el); return; }
    this._cancelTimers(el);

    if (typeof defaultTap === 'function') {
      const movedX = Math.abs((e.clientX ?? 0) - (el.__downX ?? 0));
      const movedY = Math.abs((e.clientY ?? 0) - (el.__downY ?? 0));
      if (movedX >= 18 || movedY >= 18) {
        if (el.__tapTimer) { clearTimeout(el.__tapTimer); el.__tapTimer = null; }
        el.__lastTapTs = 0;
        return;
      }
    }

    const dblWindow = 360;
    const now = e.timeStamp || Date.now();
    const since = now - (el.__lastTapTs || 0);

    const dbl = this._sanitizeActionForCell(cell, cell?.double_tap_action);
    const tap = this._sanitizeActionForCell(cell, cell?.tap_action);

    const hasDouble = this._hasAction(dbl);

    if (hasDouble && since > 0 && since < dblWindow && el.__tapTimer) {
      clearTimeout(el.__tapTimer);
      el.__tapTimer = null;
      el.__lastTapTs = 0;
      this._runAction(dbl, entityId, cell?.more_info_view, cell?.more_info_page);
      return;
    }

    if (hasDouble) {
      if (el.__tapTimer) clearTimeout(el.__tapTimer);
      el.__lastTapTs = now;
      el.__tapTimer = window.setTimeout(() => {
        el.__tapTimer = null;
        el.__lastTapTs = 0;
        this._runValueTap(cell, entityId, tap, defaultTap);
      }, dblWindow);
      return;
    }

    this._runValueTap(cell, entityId, tap, defaultTap);
  }

  // Dla napisu wartości defaultTap zostaje aktywny, gdy tap nie jest ustawiony.
  // Komórka encji bez defaultTap zachowuje dotychczasowe more-info.
  _runValueTap(cell, entityId, tap, defaultTap) {
    if (this._hasAction(tap)) {
      this._runAction(tap, entityId, cell?.more_info_view, cell?.more_info_page);
      return;
    }
    if (typeof defaultTap === 'function') {
      if (!this._tapActionIsExplicitNone(cell)) defaultTap();
      return;
    }
    if (!this._hasCellActions(cell) && !this._tapActionIsExplicitNone(cell) && cell?.type === 'entity' && entityId) {
      this._openEntityMoreInfo(entityId, cell?.more_info_view, cell?.more_info_page);
    }
  }

  // ---- ghost click guard ----
  _setupGhostClickGuard() {
    if (this._ghostClickGuardAttached) return;
    try {
      window.addEventListener('click', this._onGlobalClickCapture, true);
      this._ghostClickGuardAttached = true;
    } catch (_) { /* noop */ }
  }
  _teardownGhostClickGuard() {
    if (!this._ghostClickGuardAttached) return;
    try { window.removeEventListener('click', this._onGlobalClickCapture, true); } catch (_) { /* noop */ }
    this._ghostClickGuardAttached = false;
  }
  _onGlobalClickCapture(ev) {
    if (!this._ghostClickUntil) return;
    const now = Date.now();
    if (now <= this._ghostClickUntil) {
      ev.stopPropagation();
      if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
      try { ev.preventDefault(); } catch (_) { }
    } else {
      this._ghostClickUntil = 0;
    }
  }

  // ---------- render ----------

  _releaseChartWatch() {
    const watched = this._chartWatched;
    if (!watched) return;
    for (const id of watched.keys()) chartUnwatch(id, this);
    this._chartWatched = new Map();
  }

  _syncChartWatch(rows) {
    const wanted = new Map();
    const visit = (cell) => {
      if (!cell) return;
      const note = (id, attrPath, hours) => {
        const entityId = typeof id === 'string' ? id.trim() : '';
        if (!entityId || !entityId.includes('.')) return;
        const attr = chartAttrPath(attrPath);
        const key = chartSeriesKey(entityId, attr);
        const span = chartClampHours(hours);
        const prev = wanted.get(key);
        if (!prev || span > prev.hours) wanted.set(key, { entityId, attr, hours: span });
      };
      if (cell.type === 'chart') note(cell.value, cell.attribute, cell.chart_hours);
      const probe = cell.type === 'chart'
        ? this._getChartStateText(cell)
        : cell.type === 'entity'
          ? (this.hass?.states?.[cell.value]?.state ?? '')
          : (cell.value ?? '');
      const dyn = this._evaluateDynColor(cell, cell.type || 'string', String(probe ?? ''));
      if (dyn && String(dyn.overwrite || '').toLowerCase() === 'chart') {
        const chartCell = this._chartCellFromOverwrite(cell, dyn);
        note(chartCell.value, chartCell.attribute, chartCell.chart_hours);
      }
    };
    const list = Array.isArray(rows) ? rows : [];
    for (let i = 0; i < list.length; i += 1) {
      const cells = list[i]?.cells;
      if (!Array.isArray(cells)) continue;
      for (let c = 0; c < cells.length; c += 1) visit(cells[c]);
    }
    for (const item of wanted.values()) {
      const stateObj = this.hass?.states?.[item.entityId];
      if (stateObj) chartNoteLive(item.entityId, item.attr, stateObj);
      chartWatch(item.entityId, item.attr, this, item.hours, this.hass);
    }
    const prev = this._chartWatched;
    if (prev) {
      for (const key of prev.keys()) {
        if (!wanted.has(key)) chartUnwatch(key, this);
      }
    }
    this._chartWatched = wanted;
  }

  _onChartPointerMove(e) {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      try { e.preventDefault(); } catch (_) { /* passive listener */ }
    }
    const wrap = e.currentTarget;
    const model = wrap ? this._chartModels?.get(wrap.dataset.chartKey) : null;
    const tip = wrap?.querySelector('.fcc-chart-tip');
    const guide = wrap?.querySelector('.fcc-chart-guide');
    if (!model || !tip || !model.hover.length) return;
    const rect = wrap._fccBox;
    if (!rect || !(rect.width > 0)) {
      const next = wrap.getBoundingClientRect();
      wrap._fccBox = { left: next.left, width: next.width, height: next.height };
    }
    const box = wrap._fccBox;
    if (!(box.width > 0)) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    const t = model.t0 + ratio * model.span;
    const pts = model.hover;
    let best = pts[0];
    let bestD = Math.abs(pts[0].t - t);
    for (let i = 1; i < pts.length; i += 1) {
      const d = Math.abs(pts[i].t - t);
      if (d < bestD) {
        best = pts[i];
        bestD = d;
      }
    }
    const span = model.span || 1;
    const left = Math.min(box.width, Math.max(0, ((best.t - model.t0) / span) * box.width));
    const y = (1 - (best.v - model.lo) / model.range) * box.height;
    const label = `${chartFormatClock(best.t, model.span)}  ${chartFormatValue(best.v)}`;
    tip.hidden = false;
    if (tip.textContent !== label) tip.textContent = label;
    const tipWidth = label.length * 6.5 + 10;
    const tipHeight = 18;
    const gap = 6;
    let tipLeft = left - tipWidth / 2;
    tipLeft = Math.max(0, Math.min(tipLeft, Math.max(0, box.width - tipWidth)));
    let tipTop = y - tipHeight - gap;
    if (tipTop < 0) tipTop = y + gap;
    if (tipTop + tipHeight > box.height) tipTop = Math.max(0, box.height - tipHeight);
    tip.style.transform = `translate(${tipLeft}px, ${tipTop}px)`;
    if (guide) {
      guide.hidden = false;
      guide.style.transform = `translateX(${left}px)`;
    }
  }

  _hideChartTip(wrap) {
    const tip = wrap?.querySelector('.fcc-chart-tip');
    const guide = wrap?.querySelector('.fcc-chart-guide');
    if (tip) tip.hidden = true;
    if (guide) guide.hidden = true;
  }

  _onChartPointerLeave(e) {
    const wrap = e.currentTarget;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') return;
    if (wrap?.hasPointerCapture?.(e.pointerId)) return;
    if (wrap) wrap._fccBox = null;
    this._hideChartTip(wrap);
  }

  _chartGuideLines(cell, geom, over) {
    const raw = Array.isArray(cell?.chart_lines) ? cell.chart_lines : [];
    if (!raw.length || !(geom?.range > 0)) return nothing;
    const parts = [];
    for (let i = 0; i < raw.length; i += 1) {
      const item = raw[i] || {};
      if ((item.over === true) !== over) continue;
      const value = chartNumber(item.value);
      if (!Number.isFinite(value)) continue;
      const y = (1 - (value - geom.lo) / geom.range) * 100;
      if (y < -0.01 || y > 100.01) continue;
      const widthNum = Number(item.width);
      const width = Number.isFinite(widthNum) && widthNum > 0 ? widthNum : 1;
      const style = item.style === 'dashed' || item.style === 'dotted' ? item.style : 'solid';
      const dash = style === 'dashed'
        ? `${Math.max(6, width * 3)} ${Math.max(4, width * 2)}`
        : style === 'dotted'
          ? `0 ${Math.max(width * 2, width + 3)}`
          : '';
      const chosen = String(item.color || '').trim();
      const lineColor = String(cell?.style?.color || '').trim();
      parts.push(svg`<line class="fcc-chart-markline" x1="0" y1=${y.toFixed(2)} x2="100" y2=${y.toFixed(2)}
        stroke=${chosen || lineColor || 'currentColor'}
        stroke-width=${String(width)}
        stroke-dasharray=${dash || nothing}
        stroke-linecap=${style === 'dotted' ? 'round' : 'butt'}></line>`);
    }
    return parts;
  }

  _renderChartSvg(cell) {
    const entityId = typeof cell?.value === 'string' ? cell.value.trim() : '';
    const attr = chartAttrPath(cell?.attribute);
    const seriesKey = entityId ? chartSeriesKey(entityId, attr) : '';
    const hours = chartClampHours(cell?.chart_hours);
    const height = chartClampHeight(cell?.chart_height);
    const entry = seriesKey ? chartCache.get(seriesKey) : null;
    let now = Date.now();
    if (entry) {
      const rev = entry.rev || 0;
      if (entry.drawRev !== rev || !entry.drawNow) {
        entry.drawNow = now;
        entry.drawRev = rev;
      } else {
        now = entry.drawNow;
      }
    }
    const windowStart = now - hours * 3600000;
    const points = seriesKey ? chartSeries(seriesKey, windowStart, now, cell?.chart_gaps === true) : [];
    const showAvg = cell?.chart_avg === true;
    const showValue = cell?.chart_value === true;
    const showTip = cell?.chart_tooltip === true;
    const showAxisY = cell?.chart_axis_y === true;
    const showAxisX = cell?.chart_axis_x === true;
    const pins = [];
    const rawLines = Array.isArray(cell?.chart_lines) ? cell.chart_lines : [];
    for (let i = 0; i < rawLines.length; i += 1) {
      if (rawLines[i]?.expand !== true) continue;
      const value = chartNumber(rawLines[i].value);
      if (Number.isFinite(value)) pins.push(value);
    }
    const geom = chartGeometry(points, cell?.chart_style, {
      nice: cell?.chart_nice === true,
      avg: showAvg,
      pins,
      t0: windowStart,
      t1: now,
    });
    const fill = String(cell?.style?.chart_fill || '').trim();
    const wrapStyle = `height:${height}px`;
    const interactive = !!entityId || this._hasCellActions(cell);
    const defaultTap = entityId
      ? () => this._openEntityMoreInfo(entityId, cell?.more_info_view, cell?.more_info_page)
      : undefined;
    const onDown = (e) => {
      e.stopPropagation();
      if (showTip) {
        const next = e.currentTarget.getBoundingClientRect();
        e.currentTarget._fccBox = { left: next.left, width: next.width, height: next.height };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
      }
      if (interactive) this._onCellPointerDown(e, cell, entityId);
    };
    const onUp = (e) => {
      e.stopPropagation();
      if (showTip && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
        e.currentTarget._fccBox = null;
        this._hideChartTip(e.currentTarget);
      }
      if (interactive) this._onCellPointerUp(e, cell, entityId, defaultTap);
    };
    const onCancel = (e) => {
      e.stopPropagation();
      if (showTip) {
        e.currentTarget._fccBox = null;
        this._hideChartTip(e.currentTarget);
      }
      if (interactive) this._onCellPointerCancel(e);
    };
    if (!geom) {
      return html`
        <span class="fcc-chart-wrap" style=${wrapStyle}
          @pointerdown=${onDown}
          @pointerup=${onUp}
          @pointercancel=${onCancel}
          @mouseleave=${interactive ? (e) => { e.stopPropagation(); this._onCellPointerCancel(e); } : nothing}
          @click=${interactive ? (e) => e.stopPropagation() : nothing}>
          ${svg`
            <svg class="fcc-chart is-empty" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" y1="50" x2="100" y2="50"></line>
            </svg>
          `}
        </span>
      `;
    }
    const chartKey = `${seriesKey}|${hours}|${geom.style}|${this._chartModelSeq++}`;
    if (!this._chartModels) this._chartModels = new Map();
    this._chartModels.set(chartKey, {
      hover: geom.hover,
      t0: geom.t0,
      span: geom.span,
      lo: geom.lo,
      range: geom.range,
    });
    const classes = ['fcc-chart'];
    if (fill) classes.push('has-fill');
    if (geom.style === 'bar') classes.push('is-bar');
    const svgStyle = fill ? `--fcc-chart-fill:${fill}` : nothing;
    const avgLabel = showAvg ? `${t(this.hass, 'editor.chart_avg')} ${chartFormatValue(geom.avg)}` : '';
    const nowLabel = showValue ? `${chartFormatValue(geom.last)} ${chartFormatDelta(geom.delta)}`.trim() : '';
    const yTicks = showAxisY ? chartYTicks(geom.lo, geom.range, height) : [];
    const axisId = showAxisX ? this._chartAxisSeq++ : -1;
    const axisWidth = axisId >= 0 ? (this._chartAxisWidths?.get(axisId) || 0) : 0;
    const xTicks = showAxisX ? chartXTicks(geom.t0, geom.span, chartXCount(axisWidth)) : [];
    const plot = html`
      <span class="fcc-chart-wrap ${showTip ? 'has-tip' : ''}" style=${wrapStyle} data-chart-key=${showTip ? chartKey : nothing}
        @pointerdown=${onDown}
        @pointerup=${onUp}
        @pointercancel=${onCancel}
        @mouseleave=${interactive ? (e) => { e.stopPropagation(); this._onCellPointerCancel(e); } : nothing}
        @click=${interactive ? (e) => e.stopPropagation() : nothing}
        @pointermove=${showTip ? (e) => this._onChartPointerMove(e) : nothing}
        @pointerleave=${showTip ? (e) => this._onChartPointerLeave(e) : nothing}>
        ${svg`
          <svg class=${classes.join(' ')} style=${svgStyle} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            ${this._chartGuideLines(cell, geom, false)}
            ${geom.avgY !== '' ? svg`<line class="fcc-chart-avg" x1="0" y1=${geom.avgY} x2="100" y2=${geom.avgY}></line>` : nothing}
            ${geom.bars ? svg`<path class="fcc-chart-fill" d=${geom.bars}></path>` : nothing}
            ${geom.fill ? svg`<path class="fcc-chart-fill" d=${geom.fill}></path>` : nothing}
            ${geom.line ? svg`<path class="fcc-chart-line" d=${geom.line}></path>` : nothing}
            ${this._chartGuideLines(cell, geom, true)}
          </svg>
        `}
        ${showTip ? html`<span class="fcc-chart-guide" hidden></span>` : nothing}
        ${avgLabel ? html`<span class="fcc-chart-mark" style=${`top:${geom.avgY}%`}>${avgLabel}</span>` : nothing}
        ${nowLabel ? html`<span class="fcc-chart-now" style=${`top:${geom.lastY}%`}>${nowLabel}</span>` : nothing}
        ${showTip ? html`<span class="fcc-chart-tip" hidden></span>` : nothing}
      </span>
    `;
    if (!showAxisY && !showAxisX) return plot;
    const blockClass = `fcc-chart-block${showAxisY ? ' has-y' : ''}`;
    return html`
      <span class=${blockClass} data-axis-id=${axisId >= 0 ? String(axisId) : nothing}>
        ${showAxisY ? html`<span class="fcc-chart-yaxis">${yTicks.map((text) => html`<span class="fcc-chart-ytick">${text}</span>`)}</span>` : nothing}
        ${plot}
        ${showAxisX ? html`<span class="fcc-chart-xaxis">${xTicks.map((text, i) => {
          const last = xTicks.length - 1;
          const style = i === 0
            ? 'left:0'
            : i === last
              ? 'left:100%;transform:translateX(-100%)'
              : `left:${((i / last) * 100).toFixed(2)}%;transform:translateX(-50%)`;
          return html`<span class="fcc-chart-xtick" style=${style}>${text}</span>`;
        })}</span>` : nothing}
      </span>
    `;
  }

  _chartCellParts(cell, dyn, textDecoration) {
    const entityId = typeof cell?.value === 'string' ? cell.value.trim() : '';
    const attr = chartAttrPath(cell?.attribute);
    const overwrite = this._resolveDynamicOverwriteContent(cell, dyn, textDecoration);
    const replaced = overwrite !== null && overwrite !== undefined;
    const stateText = this._getChartStateText(cell);
    const labelId = attr ? `${entityId}.${attr}` : entityId;
    const title = entityId ? (stateText ? `${labelId}: ${stateText}` : labelId) : '';
    return {
      entityId,
      content: replaced ? overwrite : this._renderChartSvg(cell),
      hasActions: this._hasCellActions(cell),
      allowDefault: !replaced && !this._hasCellActions(cell) && !this._tapActionIsExplicitNone(cell) && !!entityId,
      hidden: !!(dyn && dyn.hide && !dyn.mask && (!dyn.overwrite || dyn.overwrite === 'hide')),
      title,
    };
  }

  _rowDynColors(rowDyn) {
    if (!rowDyn) return null;
    const colors = {
      ...(rowDyn.bg ? { bg: rowDyn.bg } : {}),
      ...(rowDyn.fg ? { fg: rowDyn.fg } : {}),
    };
    return Object.keys(colors).length ? colors : null;
  }

  _applyCellTemplateContent(cell, content, templateCtx) {
    if (!templateCtx || !cell?.custom_template_enabled) return content;
    const tpl = typeof cell?.custom_template_html === 'string' ? cell.custom_template_html : '';
    if (!tpl.trim()) return content;
    const tplRows = templateCtx.templateRows || [];
    const rowNumber = templateCtx.rowNumber || null;
    const colNumber = templateCtx.colNumber || null;
    const blockedCell = (rowNumber !== null && rowNumber !== undefined && colNumber !== null && colNumber !== undefined)
      ? { row: rowNumber, col: colNumber }
      : null;
    const textFallback = this._renderTemplateCellText(tplRows, rowNumber, colNumber);
    const rendered = this._renderCustomTemplate(tpl, tplRows, null, {
      blockedCell,
      blockedCellFallback: content,
      blockedCellTextFallback: textFallback,
      embed: true,
    });
    return (rendered !== null && rendered !== undefined) ? rendered : content;
  }

  _renderHeaderCell(cell, colSpan = 1, rowIndex = null, cellIndex = null, rowDyn = null, templateCtx = null) {
    const numericSpan = Number(colSpan);
    const span = Number.isFinite(numericSpan) && numericSpan > 1 ? numericSpan : 1;
    const type = cell?.type || 'string';
    const val = cell?.value ?? '';
    const align = cell?.align || 'left';
    const hasRowIndex = rowIndex !== null && rowIndex !== undefined;
    const hasCellIndex = cellIndex !== null && cellIndex !== undefined;
    const cellCssClass = (hasRowIndex && hasCellIndex) ? this._cellCssClass(rowIndex, cellIndex) : '';
    const freezeColClass = this._freezeColClass(cellIndex, span);
    const rowDynBase = this._rowDynColors(rowDyn);
    const mergeDyn = (cellDyn) => (cellDyn ? { ...(rowDynBase || {}), ...cellDyn } : rowDynBase);
    const withTemplate = (content) => this._applyCellTemplateContent(cell, content, templateCtx);
    const preventActionMenu = (e) => e.preventDefault();

    if (type === 'icon') {
      const display = val;
      const dyn = mergeDyn(this._evaluateDynColor(cell, type, display));
      const { style: thStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn);
      const hasActions = this._hasCellActions(cell);
      const iconStyle = this._buildIconStyle(cell, dyn);
      let content;
      const chartContent = this._renderDynamicChartContent(cell, dyn);
      if (chartContent) {
        content = chartContent;
      } else if (dyn && dyn.overwrite === 'icon') {
        content = this._renderIconWithOptionalText(dyn.icon || '', dyn, cell, textDecoration);
      } else if (dyn && dyn.overwrite === 'entity') {
        const dynContent = this._renderDynamicEntityContent(cell, dyn);
        content = (dynContent !== null && dynContent !== undefined && dynContent !== '')
          ? dynContent
          : (dyn?.mask ? html`<span class="icon-mask">${dyn.mask}</span>` : '');
      } else if (dyn && dyn.hide) {
        content = dyn?.mask ? html`<span class="icon-mask">${dyn.mask}</span>` : '';
      } else {
        content = display ? html`<ha-icon style=${iconStyle} icon="${display}"></ha-icon>` : '';
      }
      content = withTemplate(content);

      const iconClasses = ['icon'];
      if (hasActions) iconClasses.push('clickable');
      if (cellCssClass) iconClasses.push(cellCssClass);
      if (freezeColClass) iconClasses.push(freezeColClass);
      const iconClassAttr = iconClasses.join(' ');

      if (hasActions) {
        const aria = display || 'icon';
        return html`
          <th class=${iconClassAttr || nothing}
              colspan=${span}
              style=${thStyle}
              role="button"
              tabindex="0"
              aria-label=${aria}
              @contextmenu=${preventActionMenu}
              @pointerdown=${(e) => this._onCellPointerDown(e, cell)}
              @pointerup=${(e) => this._onCellPointerUp(e, cell)}
              @pointercancel=${(e) => this._onCellPointerCancel(e)}
              @mouseleave=${(e) => this._onCellPointerCancel(e)}
              @keydown=${(e) => this._onCellKeydown(e, cell)}>
            ${content}
          </th>
        `;
      }
      return html`<th class=${iconClassAttr || nothing} colspan=${span} style=${thStyle}>${content}</th>`;
    }

    if (type === 'entity') {
      const stateObj = this.hass?.states?.[val];
      const domain = val?.split?.('.')?.[0];
      const attrEdit = this._normalizeAttrEditConfig(cell);
      if (attrEdit.enabled && stateObj && (cell?.attribute || attrEdit.field)) {
        const displayRaw = this._formatEntityCell(cell, stateObj, false);
        const display = this._formatEntityCell(cell, stateObj, true);
        const cellDyn = mergeDyn(this._evaluateDynColor(cell, type, displayRaw));
        const { style: _thStyle, textDecoration: _textDecoration } = this._buildTextStyle(cell, type, align, cellDyn);
        const dynContent = this._resolveDynamicOverwriteContent(cell, cellDyn, _textDecoration);
        const control = dynContent !== null && dynContent !== undefined
          ? dynContent
          : this._renderAttributeEditControl(cell, stateObj, attrEdit);
        const tokens = [];
        if (cellCssClass) tokens.push(cellCssClass);
        if (freezeColClass) tokens.push(freezeColClass);
        const cls = tokens.join(' ');
        if (control !== null && control !== undefined) {
          return html`
            <th class=${cls || nothing}
                colspan=${span}
                style=${_thStyle}>
              ${withTemplate(control)}
            </th>
          `;
        }
      }
      if (cell?.show_control && stateObj && (domain === 'input_boolean' || domain === 'switch' || domain === 'input_number' || domain === 'number' || domain === 'input_select' || domain === 'select' || domain === 'input_button' || domain === 'button' || domain === 'input_datetime' || domain === 'datetime' || domain === 'date' || domain === 'time' || domain === 'input_text' || domain === 'text')) {
        const _dispRaw = this._formatEntityCell(cell, stateObj, false);
        const _disp = this._formatEntityCell(cell, stateObj, true);
        const _dyn = mergeDyn(this._evaluateDynColor(cell, type, _dispRaw));
        const { style: _thStyle, textDecoration: _textDecoration } = this._buildTextStyle(cell, type, align, _dyn);
        const dynContent = this._resolveDynamicOverwriteContent(cell, _dyn, _textDecoration);
        const controlClasses = [];
        if (cellCssClass) controlClasses.push(cellCssClass);
        if (freezeColClass) controlClasses.push(freezeColClass);
        const controlClassAttr = controlClasses.join(' ');
        return html`
          <th class=${controlClassAttr || nothing}
              colspan=${span}
              style=${_thStyle}>
            ${withTemplate(dynContent !== null && dynContent !== undefined
              ? dynContent
              : this._renderEntityControl(cell, stateObj, val))}
          </th>
        `;
      }
      const displayRaw = stateObj ? this._formatEntityCell(cell, stateObj, false) : 'n/a';
      const display = stateObj ? this._formatEntityCell(cell, stateObj, true) : 'n/a';
      const dyn = mergeDyn(this._evaluateDynColor(cell, type, displayRaw));
      const baseMode = this._getEntityDisplayMode(cell);
      const dynMode = dyn && dyn.overwrite === 'entity'
        ? this._normalizeDynamicEntityDisplay(dyn.overwrite_entity_display)
        : null;
      const mode = dynMode || baseMode;
      const { style: thStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn, { skipTextDecoration: mode === 'icon_value' });
      const hasActions = this._hasCellActions(cell);
      const tapNone = this._tapActionIsExplicitNone(cell);
      const allowDefault = !hasActions && !tapNone;
      const shown = withTemplate(this._buildEntityDisplayContent(cell, stateObj, display, dyn, textDecoration, mode));
      const aria = stateObj ? `${val}: ${display}` : val;
      const baseTokens = [];
      if (mode === 'icon') baseTokens.push('icon');
      if (cellCssClass) baseTokens.push(cellCssClass);
      if (freezeColClass) baseTokens.push(freezeColClass);

      if (hasActions) {
        const entityClassAttr = [...baseTokens, 'clickable'].join(' ');
        return html`
          <th class=${entityClassAttr || nothing}
              colspan=${span}
              style=${thStyle}
              title=${val}
              role="button"
              tabindex="0"
              aria-label=${aria}
              @contextmenu=${preventActionMenu}
              @pointerdown=${(e) => this._onCellPointerDown(e, cell, val)}
              @pointerup=${(e) => this._onCellPointerUp(e, cell, val)}
              @pointercancel=${(e) => this._onCellPointerCancel(e)}
              @mouseleave=${(e) => this._onCellPointerCancel(e)}
              @keydown=${(e) => this._onCellKeydown(e, cell)}>
            ${shown}
          </th>
        `;
      }

      if (allowDefault) {
        const entityClassAttr = [...baseTokens, 'clickable'].join(' ');
        return html`
          <th class=${entityClassAttr || nothing}
              colspan=${span}
              style=${thStyle}
              title=${val}
              role="button"
              tabindex="0"
              aria-label=${aria}
              @click=${() => this._openEntityMoreInfo(val, cell?.more_info_view, cell?.more_info_page)}
              @keydown=${(e) => this._onEntityKeydown(e, val, cell?.more_info_view, cell?.more_info_page)}>
            ${shown}
          </th>
        `;
      }

      const entityClassAttr = baseTokens.join(' ');
      return html`<th class=${entityClassAttr || nothing} colspan=${span} style=${thStyle} title=${val}>${shown}</th>`;
    }

    if (type === 'chart') {
      const stateText = this._getChartStateText(cell);
      const dyn = mergeDyn(this._evaluateDynColor(cell, type, stateText));
      const { style: thStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn);
      const parts = this._chartCellParts(cell, dyn, textDecoration);
      const classTokens = ['fcc-chart-cell'];
      if (cellCssClass) classTokens.push(cellCssClass);
      if (parts.hasActions || parts.allowDefault) classTokens.push('clickable');
      if (freezeColClass) classTokens.push(freezeColClass);
      const classAttr = classTokens.join(' ');
      const chartContent = withTemplate(parts.content);
      const onKey = (e) => this._onCellKeydown(
        e,
        cell,
        parts.entityId,
        () => this._openEntityMoreInfo(parts.entityId, cell?.more_info_view, cell?.more_info_page),
      );
      if (parts.hasActions || parts.allowDefault) {
        return html`
          <th class=${classAttr}
              colspan=${span}
              style=${thStyle}
              title=${parts.title || nothing}
              role="button"
              tabindex="0"
              aria-label=${parts.title || 'chart'}
              @contextmenu=${parts.hasActions ? preventActionMenu : nothing}
              @keydown=${onKey}>
            ${chartContent}
          </th>
        `;
      }
      return html`<th class=${classAttr} colspan=${span} style=${thStyle} title=${parts.title || nothing}>${chartContent}</th>`;
    }

    const display = val ?? '';
    const dyn = mergeDyn(this._evaluateDynColor(cell, type, display));
    const { style: thStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn);
    const hasActions = this._hasCellActions(cell);
    let shown;
    const headerChart = this._renderDynamicChartContent(cell, dyn);
    if (headerChart) {
      shown = headerChart;
    } else if (dyn && dyn.overwrite === 'icon') {
      shown = this._renderIconWithOptionalText(dyn.icon || '', dyn, cell, textDecoration);
    } else if (dyn && dyn.overwrite === 'entity') {
      const dynContent = this._renderDynamicEntityContent(cell, dyn);
      shown = (dynContent !== null && dynContent !== undefined && dynContent !== '') ? dynContent : (dyn?.mask || '');
    } else if (dyn && dyn.hide) {
      shown = dyn.mask || '';
    } else {
      shown = val ?? '';
    }
    shown = withTemplate(shown);

    const defaultClassTokens = hasActions ? ['clickable'] : [];
    if (cellCssClass) defaultClassTokens.push(cellCssClass);
    if (freezeColClass) defaultClassTokens.push(freezeColClass);
    const defaultClassAttr = defaultClassTokens.join(' ');

    if (hasActions) {
      const aria = String(val || 'text');
      return html`
        <th class=${defaultClassAttr || nothing}
            colspan=${span}
            style=${thStyle}
            role="button"
            tabindex="0"
            aria-label=${aria}
            @contextmenu=${preventActionMenu}
            @pointerdown=${(e) => this._onCellPointerDown(e, cell)}
            @pointerup=${(e) => this._onCellPointerUp(e, cell)}
            @pointercancel=${(e) => this._onCellPointerCancel(e)}
            @mouseleave=${(e) => this._onCellPointerCancel(e)}
            @keydown=${(e) => this._onCellKeydown(e, cell)}>
          ${shown}
        </th>
      `;
    }

    return html`<th class=${defaultClassAttr || nothing} colspan=${span} style=${thStyle}>${shown}</th>`;
  }

  _describeBodyCell(cell, rowDyn = null, colSpan = 1, templateCtx = null) {
    const numericSpan = Number(colSpan);
    const span = Number.isFinite(numericSpan) && numericSpan > 1 ? numericSpan : 1;
    const type = cell?.type || 'string';
    const val = cell?.value ?? '';
    const align = cell?.align || 'right';
    const rowDynBase = rowDyn
      ? {
          ...(rowDyn?.bg ? { bg: rowDyn.bg } : {}),
          ...(rowDyn?.fg ? { fg: rowDyn.fg } : {}),
        }
      : null;
    const mergeDyn = (cellDyn) => (cellDyn ? { ...(rowDynBase || {}), ...cellDyn } : rowDynBase);

    const descriptor = {
      colSpan: span,
      className: '',
      style: '',
      role: null,
      tabIndex: null,
      title: null,
      ariaLabel: null,
      onContextMenu: null,
      onPointerDown: null,
      onPointerUp: null,
      onPointerCancel: null,
      onMouseLeave: null,
      onKeydown: null,
      onClick: null,
      content: '',
      align,
      type,
      hidden: false,
    };

    const applyCellTemplate = (desc) => {
      if (!desc || !templateCtx) return desc;
      if (!cell?.custom_template_enabled) return desc;
      const tpl = typeof cell?.custom_template_html === 'string' ? cell.custom_template_html : '';
      if (!tpl.trim()) return desc;
      const tplRows = templateCtx.templateRows || [];
      const rowNumber = templateCtx.rowNumber || null;
      const colNumber = templateCtx.colNumber || null;
      const blockedCell = (rowNumber !== null && rowNumber !== undefined && colNumber !== null && colNumber !== undefined)
        ? { row: rowNumber, col: colNumber }
        : null;
      const textFallback = this._renderTemplateCellText(tplRows, rowNumber, colNumber);
      const rendered = this._renderCustomTemplate(tpl, tplRows, null, {
        blockedCell,
        blockedCellFallback: desc.content,
        blockedCellTextFallback: textFallback,
        embed: true,
      });
      if (rendered !== null && rendered !== undefined) {
        return { ...desc, content: rendered };
      }
      return desc;
    };

    if (type === 'icon') {
      const display = val;
      const cellDyn = this._evaluateDynColor(cell, type, display);
      const dyn = mergeDyn(cellDyn);
      const { style: tdStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn);
      const hasActions = this._hasCellActions(cell);
      const iconStyle = this._buildIconStyle(cell, dyn);
      let content;
      const chartContent = this._renderDynamicChartContent(cell, dyn);
      if (chartContent) {
        content = chartContent;
      } else if (dyn && dyn.overwrite === 'icon') {
        content = this._renderIconWithOptionalText(dyn.icon || '', dyn, cell, textDecoration);
      } else if (dyn && dyn.overwrite === 'entity') {
        const dynContent = this._renderDynamicEntityContent(cell, dyn);
        content = (dynContent !== null && dynContent !== undefined && dynContent !== '')
          ? dynContent
          : (dyn?.mask ? html`<span class="icon-mask">${dyn.mask}</span>` : '');
      } else if (dyn && dyn.hide) {
        content = dyn?.mask ? html`<span class="icon-mask">${dyn.mask}</span>` : '';
      } else {
        content = display ? html`<ha-icon style=${iconStyle} icon="${display}"></ha-icon>` : '';
      }

      descriptor.className = hasActions ? 'icon clickable' : 'icon';
      descriptor.style = tdStyle;
      descriptor.content = content;
      if (dyn && dyn.hide && !dyn.mask && (!dyn.overwrite || dyn.overwrite === 'hide')) {
        descriptor.hidden = true;
      }

      if (hasActions) {
        const aria = display || 'icon';
        descriptor.role = 'button';
        descriptor.tabIndex = 0;
        descriptor.ariaLabel = aria;
        descriptor.onContextMenu = (e) => e.preventDefault();
        descriptor.onPointerDown = (e) => this._onCellPointerDown(e, cell);
        descriptor.onPointerUp = (e) => this._onCellPointerUp(e, cell);
        descriptor.onPointerCancel = (e) => this._onCellPointerCancel(e);
        descriptor.onMouseLeave = (e) => this._onCellPointerCancel(e);
        descriptor.onKeydown = (e) => this._onCellKeydown(e, cell);
      }

      return applyCellTemplate(descriptor);
    }

    if (type === 'entity') {
      const stateObj = this.hass?.states?.[val];
      const domain = val?.split?.('.')?.[0];
      const attrEdit = this._normalizeAttrEditConfig(cell);
      if (attrEdit.enabled && stateObj && (cell?.attribute || attrEdit.field)) {
        const display = this._formatEntityCell(cell, stateObj);
        const cellDyn = this._evaluateDynColor(cell, type, display);
        const dyn = mergeDyn(cellDyn);
        const { style: tdStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn);
        descriptor.style = tdStyle;
        const dynContent = this._resolveDynamicOverwriteContent(cell, dyn, textDecoration);
        descriptor.content = dynContent !== null && dynContent !== undefined
          ? dynContent
          : this._renderAttributeEditControl(cell, stateObj, attrEdit);
        if (dyn && dyn.hide && !dyn.mask && (!dyn.overwrite || dyn.overwrite === 'hide')) {
          descriptor.hidden = true;
        }
        return applyCellTemplate(descriptor);
      }
      if (cell?.show_control && stateObj && !cell?.attribute && (domain === 'input_boolean' || domain === 'switch' || domain === 'input_number' || domain === 'number' || domain === 'input_select' || domain === 'select' || domain === 'input_button' || domain === 'button' || domain === 'input_datetime' || domain === 'datetime' || domain === 'date' || domain === 'time' || domain === 'input_text' || domain === 'text')) {
        const displayRaw = this._formatEntityCell(cell, stateObj, false);
        const display = this._formatEntityCell(cell, stateObj, true);
        const cellDyn = this._evaluateDynColor(cell, type, displayRaw);
        const dyn = mergeDyn(cellDyn);
        const { style: tdStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn);
        descriptor.style = tdStyle;
        const dynContent = this._resolveDynamicOverwriteContent(cell, dyn, textDecoration);
        descriptor.content = dynContent !== null && dynContent !== undefined
          ? dynContent
          : this._renderEntityControl(cell, stateObj, val);
        if (dyn && dyn.hide && !dyn.mask && (!dyn.overwrite || dyn.overwrite === 'hide')) {
          descriptor.hidden = true;
        }
        return applyCellTemplate(descriptor);
      }

      const displayRaw = stateObj ? this._formatEntityCell(cell, stateObj, false) : 'n/a';
      const display = stateObj ? this._formatEntityCell(cell, stateObj, true) : 'n/a';
      const cellDyn = this._evaluateDynColor(cell, type, displayRaw);
      const dyn = mergeDyn(cellDyn);
      const baseMode = this._getEntityDisplayMode(cell);
      const dynMode = dyn && dyn.overwrite === 'entity'
        ? this._normalizeDynamicEntityDisplay(dyn.overwrite_entity_display)
        : null;
      const mode = dynMode || baseMode;
      const { style: tdStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn, { skipTextDecoration: mode === 'icon_value' });
      const hasActions = this._hasCellActions(cell);
      const tapNone = this._tapActionIsExplicitNone(cell);
      const allowDefault = !hasActions && !tapNone;
      const shown = this._buildEntityDisplayContent(cell, stateObj, display, dyn, textDecoration, mode);
      const aria = stateObj ? `${val}: ${display}` : val;
      const classTokens = [];
      if (mode === 'icon') classTokens.push('icon');
      if (hasActions || allowDefault) classTokens.push('clickable');

      descriptor.className = classTokens.join(' ');
      descriptor.style = tdStyle;
      descriptor.title = val;
      descriptor.ariaLabel = aria;
      descriptor.content = shown;
      if (dyn && dyn.hide && !dyn.mask && (!dyn.overwrite || dyn.overwrite === 'hide')) {
        descriptor.hidden = true;
      }

      if (hasActions || allowDefault) {
        descriptor.role = 'button';
        descriptor.tabIndex = 0;
      }

      if (hasActions) {
        descriptor.onContextMenu = (e) => e.preventDefault();
        descriptor.onPointerDown = (e) => this._onCellPointerDown(e, cell, val);
        descriptor.onPointerUp = (e) => this._onCellPointerUp(e, cell, val);
        descriptor.onPointerCancel = (e) => this._onCellPointerCancel(e);
        descriptor.onMouseLeave = (e) => this._onCellPointerCancel(e);
        descriptor.onKeydown = (e) => this._onCellKeydown(e, cell);
      } else if (allowDefault) {
        descriptor.onClick = () => this._openEntityMoreInfo(val, cell?.more_info_view, cell?.more_info_page);
        descriptor.onKeydown = (e) => this._onEntityKeydown(e, val, cell?.more_info_view, cell?.more_info_page);
      }

      return applyCellTemplate(descriptor);
    }

    if (type === 'chart') {
      const stateText = this._getChartStateText(cell);
      const cellDyn = this._evaluateDynColor(cell, type, stateText);
      const dyn = mergeDyn(cellDyn);
      const { style: tdStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn);
      const parts = this._chartCellParts(cell, dyn, textDecoration);
      const classTokens = ['fcc-chart-cell'];
      if (parts.hasActions || parts.allowDefault) classTokens.push('clickable');
      descriptor.className = classTokens.join(' ');
      descriptor.style = tdStyle;
      descriptor.title = parts.title || null;
      descriptor.ariaLabel = parts.title || null;
      descriptor.content = parts.content;
      descriptor.hidden = parts.hidden;
      if (parts.hasActions || parts.allowDefault) {
        descriptor.role = 'button';
        descriptor.tabIndex = 0;
        descriptor.onKeydown = (e) => this._onCellKeydown(
          e,
          cell,
          parts.entityId,
          () => this._openEntityMoreInfo(parts.entityId, cell?.more_info_view, cell?.more_info_page),
        );
      }
      return applyCellTemplate(descriptor);
    }

    const display = val ?? '';
    const cellDyn = this._evaluateDynColor(cell, type, display);
    const dyn = mergeDyn(cellDyn);
    const { style: tdStyle, textDecoration } = this._buildTextStyle(cell, type, align, dyn);
    const hasActions = this._hasCellActions(cell);
    let shown;
    const bodyChart = this._renderDynamicChartContent(cell, dyn);
    if (bodyChart) {
      shown = bodyChart;
    } else if (dyn && dyn.overwrite === 'icon') {
      shown = this._renderIconWithOptionalText(dyn.icon || '', dyn, cell, textDecoration);
    } else if (dyn && dyn.overwrite === 'entity') {
      const dynContent = this._renderDynamicEntityContent(cell, dyn);
      shown = (dynContent !== null && dynContent !== undefined && dynContent !== '') ? dynContent : (dyn?.mask || '');
    } else if (dyn && dyn.hide) {
      shown = dyn.mask || '';
    } else {
      shown = val ?? '';
    }

    descriptor.className = hasActions ? 'clickable' : '';
    descriptor.style = tdStyle;
    descriptor.content = shown;
    if (dyn && dyn.hide && !dyn.mask && (!dyn.overwrite || dyn.overwrite === 'hide')) {
      descriptor.hidden = true;
    }

    if (hasActions) {
      const aria = String(val || 'text');
      descriptor.role = 'button';
      descriptor.tabIndex = 0;
      descriptor.ariaLabel = aria;
      descriptor.onContextMenu = (e) => e.preventDefault();
      descriptor.onPointerDown = (e) => this._onCellPointerDown(e, cell);
      descriptor.onPointerUp = (e) => this._onCellPointerUp(e, cell);
      descriptor.onPointerCancel = (e) => this._onCellPointerCancel(e);
      descriptor.onMouseLeave = (e) => this._onCellPointerCancel(e);
      descriptor.onKeydown = (e) => this._onCellKeydown(e, cell);
    }

    return applyCellTemplate(descriptor);
  }

  _renderBodyCell(cell, rowDyn = null, colSpan = 1, rowIndex = null, cellIndex = null, templateCtx = null) {
    const descriptor = this._describeBodyCell(cell, rowDyn, colSpan, templateCtx);
    if (!descriptor) return html``;
    const {
      colSpan: span,
      className,
      style,
      role,
      tabIndex,
      title,
      ariaLabel,
      onContextMenu,
      onPointerDown,
      onPointerUp,
      onPointerCancel,
      onMouseLeave,
      onKeydown,
      onClick,
      content,
    } = descriptor;

    const classTokens = [];
    if (className) classTokens.push(className);
    if (rowIndex !== null && rowIndex !== undefined && cellIndex !== null && cellIndex !== undefined) {
      classTokens.push(this._cellCssClass(rowIndex, cellIndex));
    }
    const freezeColClass = this._freezeColClass(cellIndex, span);
    if (freezeColClass) classTokens.push(freezeColClass);
    const classAttr = classTokens.length ? classTokens.join(' ') : nothing;

    return html`
      <td
        class=${classAttr}
        colspan=${span}
        style=${style ? style : nothing}
        role=${role || nothing}
        title=${title || nothing}
        aria-label=${ariaLabel || nothing}
        tabindex=${tabIndex !== null && tabIndex !== undefined ? tabIndex : nothing}
        @contextmenu=${onContextMenu || null}
        @pointerdown=${onPointerDown || null}
        @pointerup=${onPointerUp || null}
        @pointercancel=${onPointerCancel || null}
        @mouseleave=${onMouseLeave || null}
        @keydown=${onKeydown || null}
        @click=${onClick || null}>
        ${content}
      </td>
    `;
  }

  _renderStandaloneCell(cell, rowDyn = null, colSpan = 1, extraStyle = '', extraClass = '', originTag = 'td', rowMeta = null, opts = {}, templateCtx = null) {
    const descriptor = this._describeBodyCell(cell, rowDyn, colSpan, templateCtx);
    if (!descriptor) return html``;
    if (descriptor.hidden) return html``;
    const {
      className,
      style,
      role,
      tabIndex,
      title,
      ariaLabel,
      onContextMenu,
      onPointerDown,
      onPointerUp,
      onPointerCancel,
      onMouseLeave,
      onKeydown,
      onClick,
      content,
      align,
    } = descriptor;
    const origin = (originTag === 'th' || originTag === 'td') ? originTag : 'td';
    const classes = ['fcc-template-cell'];
    if (className) classes.push(className);
    if (extraClass && typeof extraClass === 'string') {
      const tokens = extraClass.split(/\s+/).filter(Boolean);
      if (tokens.length) classes.push(...tokens);
    }
    const alignment = typeof align === 'string' ? align : 'left';
    const styleSegments = [];
    if (style) {
      const cleaned = style.replace(/text-align:[^;]+;?/gi, '');
      if (cleaned.trim()) styleSegments.push(cleaned.trim().replace(/;$/, ''));
    }
    styleSegments.push('display:inline-flex');
    styleSegments.push('align-items:center');
    if (alignment === 'right') {
      styleSegments.push('justify-content:flex-end');
      styleSegments.push('text-align:right');
    } else if (alignment === 'center') {
      styleSegments.push('justify-content:center');
      styleSegments.push('text-align:center');
    } else {
      styleSegments.push('justify-content:flex-start');
      styleSegments.push('text-align:left');
    }
    styleSegments.push('white-space:nowrap');
    if (extraStyle && typeof extraStyle === 'string') {
      const appended = extraStyle.trim().replace(/;+$/, '');
      if (appended) styleSegments.push(appended);
    }
    const finalStyle = styleSegments.join(';');
    const rowIndexAttr = rowMeta && rowMeta.rowIndex !== null && rowMeta.rowIndex !== undefined
      ? String(rowMeta.rowIndex)
      : nothing;
    const rowOrderAttr = rowMeta && rowMeta.rowOrder !== null && rowMeta.rowOrder !== undefined
      ? String(rowMeta.rowOrder)
      : nothing;
    return html`
      <span
        class=${classes.join(' ') || nothing}
        style=${finalStyle || nothing}
        data-fcc-origin=${origin}
        data-fcc-row-index=${rowIndexAttr}
        data-fcc-row-order=${rowOrderAttr}
        role=${role || nothing}
        title=${title || nothing}
        aria-label=${ariaLabel || nothing}
        tabindex=${tabIndex !== null && tabIndex !== undefined ? tabIndex : nothing}
        @contextmenu=${onContextMenu || null}
        @pointerdown=${onPointerDown || null}
        @pointerup=${onPointerUp || null}
        @pointercancel=${onPointerCancel || null}
        @mouseleave=${onMouseLeave || null}
        @keydown=${onKeydown || null}
        @click=${onClick || null}>
        ${content}
      </span>
    `;
  }

  _renderTemplateRow(templateRows, rowNumber, inlineStyle = '', extraClass = '', opts = {}) {
    if (!Number.isInteger(rowNumber) || rowNumber <= 0) return html``;
    const entry = templateRows[rowNumber - 1];
    if (!entry || entry.hidden) return html``;
    const rowMeta = {
      rowIndex: entry.rowIndex,
      rowOrder: entry.rowOrder,
      rowClass: entry.rowClass,
      zebraClass: entry.zebraClass,
    };
    const templateCtxBase = { templateRows, rowNumber };
    const classes = ['fcc-template-row'];
    if (entry.rowClass) classes.push(entry.rowClass);
    if (entry.zebraClass) classes.push(entry.zebraClass);
    if (extraClass && typeof extraClass === 'string') {
      const tokens = extraClass.split(/\s+/).filter(Boolean);
      if (tokens.length) classes.push(...tokens);
    }
    let styleAttr = '';
    if (inlineStyle && typeof inlineStyle === 'string') {
      const trimmed = inlineStyle.trim().replace(/;+$/, '');
      if (trimmed) styleAttr = trimmed;
    }
    const rowIndexAttr = entry.rowIndex !== null && entry.rowIndex !== undefined
      ? String(entry.rowIndex)
      : nothing;
    const rowOrderAttr = entry.rowOrder !== null && entry.rowOrder !== undefined
      ? String(entry.rowOrder)
      : nothing;
    const originTag = entry.originTag || 'td';

    let cellsContent;
    if (entry.mergeColumns) {
      const cell = entry.cells[0] ?? { type: 'string', value: '', align: originTag === 'th' ? 'left' : 'right' };
      const combinedClass = entry.rowIndex != null ? this._cellCssClass(entry.rowIndex, 0) : '';
      cellsContent = this._renderStandaloneCell(
        cell,
        entry.rowDyn,
        entry.colSpan,
        '',
        combinedClass,
        originTag,
        rowMeta,
        opts,
        { ...templateCtxBase, colNumber: 1 },
      );
    } else {
      cellsContent = entry.cells.map((cell, idx) => {
        const combinedClass = entry.rowIndex != null ? this._cellCssClass(entry.rowIndex, idx) : '';
        return this._renderStandaloneCell(
          cell,
          entry.rowDyn,
          1,
          '',
          combinedClass,
          originTag,
          rowMeta,
          opts,
          { ...templateCtxBase, colNumber: idx + 1 },
        );
      });
    }

    return html`
      <span
        class=${classes.join(' ') || nothing}
        style=${styleAttr || nothing}
        data-fcc-row-index=${rowIndexAttr}
        data-fcc-row-order=${rowOrderAttr}>
        ${cellsContent}
      </span>
    `;
  }

  _renderTemplateCell(templateRows, rowNumber, colNumber, inlineStyle = '', extraClass = '', opts = {}) {
    if (!Number.isInteger(rowNumber) || rowNumber <= 0) return html``;
    if (!Number.isInteger(colNumber) || colNumber <= 0) {
      return this._renderTemplateRow(templateRows, rowNumber, inlineStyle, extraClass, opts);
    }
    const entry = templateRows[rowNumber - 1];
    if (!entry || entry.hidden) return html``;
    const rowMeta = {
      rowIndex: entry.rowIndex,
      rowOrder: entry.rowOrder,
      rowClass: entry.rowClass,
      zebraClass: entry.zebraClass,
    };
    const templateCtxBase = { templateRows, rowNumber };
    const originTag = entry.originTag || 'td';
    if (entry.mergeColumns) {
      if (colNumber !== 1) return html``;
      const cell = entry.cells[0] ?? { type: 'string', value: '', align: 'right' };
      const combinedClass = [extraClass, entry.rowIndex != null ? this._cellCssClass(entry.rowIndex, 0) : '']
        .filter((cls) => !!cls)
        .join(' ')
        .trim();
      return this._renderStandaloneCell(
        cell,
        entry.rowDyn,
        entry.colSpan,
        inlineStyle,
        combinedClass,
        originTag,
        rowMeta,
        opts,
        { ...templateCtxBase, colNumber: 1 },
      );
    }
    const idx = colNumber - 1;
    if (idx < 0 || idx >= entry.cells.length) return html``;
    const cell = entry.cells[idx] ?? { type: 'string', value: '', align: 'right' };
    const combinedClass = [extraClass, entry.rowIndex != null ? this._cellCssClass(entry.rowIndex, idx) : '']
      .filter((cls) => !!cls)
      .join(' ')
      .trim();
    return this._renderStandaloneCell(
      cell,
      entry.rowDyn,
      1,
      inlineStyle,
      combinedClass,
      originTag,
      rowMeta,
      opts,
      { ...templateCtxBase, colNumber },
    );
  }

  _stringifyTemplateValue(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return '';
  }

  _extractTemplateCellText(cell) {
    if (!cell) return '';
    const type = cell?.type || 'string';
    if (type === 'chart') {
      const entityId = this._stringifyTemplateValue(cell?.value);
      if (!entityId) return '';
      const stateText = this._getChartStateText(cell);
      const dyn = this._evaluateDynColor(cell, type, stateText);
      const shown = this._resolveDisplayWithDynamics(stateText, dyn, cell);
      return this._stringifyTemplateValue(shown);
    }
    if (type === 'entity') {
      const entityId = this._stringifyTemplateValue(cell?.value);
      if (!entityId) return '';
      const stateObj = this.hass?.states?.[entityId];
      const displayRaw = stateObj ? this._formatEntityCell(cell, stateObj, false) : '';
      const displayLocalized = stateObj ? this._formatEntityCell(cell, stateObj, true) : '';
      const dyn = this._evaluateDynColor(cell, type, displayRaw);
      const shown = this._resolveDisplayWithDynamics(displayLocalized, dyn, cell);
      return this._stringifyTemplateValue(shown);
    }
    const base = this._stringifyTemplateValue(cell?.value);
    const dyn = this._evaluateDynColor(cell, type, base);
    const shown = this._resolveDisplayWithDynamics(base, dyn, cell);
    return this._stringifyTemplateValue(shown);
  }

  _renderTemplateCellText(templateRows, rowNumber, colNumber) {
    if (!Number.isInteger(rowNumber) || rowNumber <= 0) return '';
    if (!Number.isInteger(colNumber) || colNumber <= 0) return '';
    const entry = templateRows[rowNumber - 1];
    if (!entry || entry.hidden) return '';
    if (entry.mergeColumns) {
      if (colNumber !== 1) return '';
      const cell = entry.cells[0] ?? { type: 'string', value: '' };
      return this._extractTemplateCellText(cell);
    }
    const idx = colNumber - 1;
    if (idx < 0 || idx >= entry.cells.length) return '';
    const cell = entry.cells[idx] ?? { type: 'string', value: '' };
    return this._extractTemplateCellText(cell);
  }

  _formatDotNumber(value) {
    if (!Number.isFinite(value)) return '';
    if (Object.is(value, -0)) return '0';
    const text = String(value);
    if (!/[eE]/.test(text)) return text;
    return value.toFixed(8).replace(/\.?0+$/, '');
  }

  _renderTemplateEntityText(entityId, attribute, unitMode = false, raw = false, precision = null) {
    const id = typeof entityId === 'string' ? entityId.trim() : '';
    if (!id) return '';
    const stateObj = this.hass?.states?.[id];
    if (!stateObj) return '';
    const stub = { type: 'entity', value: id };
    const attr = typeof attribute === 'string' ? attribute.trim() : '';
    if (attr) stub.attribute = attr;
    const normalizedPrecision = this._normalizePrecision(precision);
    if (normalizedPrecision !== null) stub.precision = normalizedPrecision;
    if (unitMode === true) {
      const entityUnit = stateObj?.attributes?.unit_of_measurement;
      if (attr) {
        if (entityUnit) stub.unit = String(entityUnit);
      } else {
        stub.use_entity_unit = true;
      }
    } else if (typeof unitMode === 'string' && unitMode) {
      stub.use_entity_unit = false;
      stub.unit = unitMode;
    } else {
      stub.use_entity_unit = false;
    }
    if (raw) {
      const source = attr
        ? this._resolveEntityValuePath(stateObj, attr)
        : stateObj.state;
      if (source === undefined || source === null || source === '') return '';
      let text;
      if (this._isNumericState(source)) {
        const num = this._rescaleIfConfigured(stub, Number(source));
        text = normalizedPrecision !== null ? num.toFixed(normalizedPrecision) : this._formatDotNumber(num);
      } else {
        text = (typeof source === 'object') ? JSON.stringify(source) : String(source);
      }
      let suffix = '';
      if (typeof unitMode === 'string' && unitMode) suffix = ` ${unitMode}`;
      else if (unitMode === true && stub.unit) suffix = ` ${stub.unit}`;
      else if (unitMode === true && !attr && stateObj?.attributes?.unit_of_measurement) {
        suffix = ` ${stateObj.attributes.unit_of_measurement}`;
      }
      return `${text}${suffix}`;
    }
    return this._stringifyTemplateValue(this._formatEntityCell(stub, stateObj, true));
  }

  _renderCustomTemplate(templateHtml, templateRows, tableContent = null, opts = {}) {
    const raw = typeof templateHtml === 'string' ? templateHtml : '';
    if (!raw) return html``;
    const blockedCell = opts?.blockedCell || null;
    const blockedCellFallback = opts?.blockedCellFallback;
    const blockedCellTextFallback = opts?.blockedCellTextFallback;
    if (!this._customTemplateCache) this._customTemplateCache = new Map();
    let cached = this._customTemplateCache.get(raw);
    if (!cached) {
      const readAttrValue = (src, attr) => {
        if (!src || !attr) return null;
        const escaped = attr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const doubleQuoted = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*"([^"]*)"`, 'i');
        const singleQuoted = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*'([^']*)'`, 'i');
        const dblMatch = src.match(doubleQuoted);
        if (dblMatch) return dblMatch[1];
        const sglMatch = src.match(singleQuoted);
        if (sglMatch) return sglMatch[1];
        return null;
      };
      const regex = /<fcc\b([^>]*)\/>/gi;
      const segments = [];
      const rawSegments = [];
      const slots = [];
      let lastIndex = 0;
      let match;
      while ((match = regex.exec(raw)) !== null) {
        const before = raw.slice(lastIndex, match.index);
        segments.push(before);
        rawSegments.push(before);

        const attrs = match[1] || '';
        const rowMatch = attrs.match(/row\s*=\s*["'](\d+)["']/i);
        const colMatch = attrs.match(/col\s*=\s*["'](\d+)["']/i);
        const styleMatch =
          attrs.match(/style\s*=\s*"([^"]*)"/i) ||
          attrs.match(/style\s*=\s*'([^']*)'/i);
        const classMatch =
          attrs.match(/class\s*=\s*"([^"]*)"/i) ||
          attrs.match(/class\s*=\s*'([^']*)'/i);
        const rowNumber = rowMatch ? parseInt(rowMatch[1], 10) : NaN;
        const colNumberRaw = colMatch ? parseInt(colMatch[1], 10) : NaN;
        const hasRow = Number.isInteger(rowNumber) && rowNumber > 0;
        const hasColAttr = !!colMatch;
        const hasCol = Number.isInteger(colNumberRaw) && colNumberRaw > 0;
        const styleValue = styleMatch ? styleMatch[1] : '';
        const classValue = classMatch ? classMatch[1] : '';
        const modeAttr = readAttrValue(attrs, 'mode') ?? readAttrValue(attrs, 'as');
        const normalizedMode = typeof modeAttr === 'string' && modeAttr.trim().toLowerCase() === 'text' ? 'text' : 'node';
        const entityAttr = readAttrValue(attrs, 'entity');
        const entityId = typeof entityAttr === 'string' ? entityAttr.trim() : '';
        const attributeAttr = readAttrValue(attrs, 'attribute') ?? readAttrValue(attrs, 'attr');
        const attribute = typeof attributeAttr === 'string' ? attributeAttr.trim() : '';
        const unitAttr = readAttrValue(attrs, 'unit');
        let unitMode = false;
        if (unitAttr !== null) {
          const unitText = unitAttr.trim();
          if (unitText === '' || /^(true|yes|on|1)$/i.test(unitText)) unitMode = true;
          else if (/^(false|no|off|0)$/i.test(unitText)) unitMode = false;
          else unitMode = unitText;
        } else if (/(?:^|\s)unit(?=\s|$)/i.test(attrs)) {
          unitMode = true;
        }
        const rawAttr = readAttrValue(attrs, 'raw');
        let rawNumber = false;
        if (rawAttr !== null) {
          rawNumber = !/^(false|no|off|0)$/i.test(rawAttr.trim());
        } else if (/(?:^|\s)raw(?=\s|$)/i.test(attrs)) {
          rawNumber = true;
        }
        const precision = this._normalizePrecision(readAttrValue(attrs, 'precision'));

        if (entityId) {
          slots.push({ type: 'entity', entityId, attribute, unitMode, raw: rawNumber, precision });
        } else if (hasRow && (hasCol || !hasColAttr)) {
          const colNumber = hasCol ? colNumberRaw : null;
          slots.push({ rowNumber, colNumber, styleValue, classValue, outputMode: normalizedMode });
        } else if (!hasRow && !hasColAttr) {
          slots.push({ type: 'table', styleValue, classValue });
        } else {
          const idx = segments.length - 1;
          segments[idx] = segments[idx] + match[0];
          rawSegments[idx] = rawSegments[idx] + match[0];
        }
        lastIndex = regex.lastIndex;
      }

      const tail = raw.slice(lastIndex);
      segments.push(tail);
      rawSegments.push(tail);

      if (!slots.length) {
        this._customTemplateCache.set(raw, { slots: [], templateStrings: null });
        return html`${unsafeHTML(raw)}`;
      }

      const cooked = segments.slice(0);
      const rawCopy = rawSegments.slice(0);
      cooked.raw = rawCopy;
      Object.freeze(rawCopy);
      Object.freeze(cooked);
      cached = { slots, templateStrings: cooked };
      this._customTemplateCache.set(raw, cached);
    }

    if (!cached || !cached.slots?.length || !cached.templateStrings) {
      return html`${unsafeHTML(raw)}`;
    }

    const values = cached.slots.map((slot) => {
      if (slot?.type === 'entity') {
        return this._renderTemplateEntityText(slot.entityId, slot.attribute, slot.unitMode, !!slot.raw, slot.precision);
      }
      if (slot?.type === 'table') {
        const content = tableContent || html``;
        const cls = slot.classValue ? slot.classValue.trim() : '';
        const sty = slot.styleValue ? slot.styleValue.trim() : '';
        if (!cls && !sty) return content;
        return html`<span class=${cls || nothing} style=${sty || nothing}>${content}</span>`;
      }
      const { rowNumber, colNumber, styleValue, classValue, outputMode } = slot;
      const isBlocked = !!blockedCell
        && rowNumber !== null && rowNumber !== undefined
        && colNumber !== null && colNumber !== undefined
        && rowNumber === blockedCell?.row
        && colNumber === blockedCell?.col;
      if (isBlocked) {
        if ((outputMode || '') === 'text') {
          if (blockedCellTextFallback !== undefined) return blockedCellTextFallback;
          if (blockedCellFallback !== undefined) return blockedCellFallback;
          return '';
        }
        if (blockedCellFallback !== undefined) return blockedCellFallback;
        return '';
      }
      if ((outputMode || '') === 'text') {
        return this._renderTemplateCellText(templateRows, rowNumber, colNumber);
      }
        return this._renderTemplateCell(templateRows, rowNumber, colNumber, styleValue, classValue, opts);
    });
    return html(cached.templateStrings, ...values);
  }

  _isInEditorPreview() {
    try {
      return !!this.closest?.('hui-card-preview');
    } catch (_e) {
      return false;
    }
  }

  _normalizeSeparator(row) {
    const raw = row?.separator || {};
    const normalized = { ...DEFAULT_SEPARATOR };

    if (raw.color != null && String(raw.color).trim()) normalized.color = String(raw.color).trim();
    if (raw.background != null && String(raw.background).trim()) normalized.background = String(raw.background).trim();

    const style = String(raw.style || '').toLowerCase();
    if (['solid', 'dashed', 'dotted'].includes(style)) normalized.style = style;

    const thickness = Number(raw.thickness);
    if (Number.isFinite(thickness) && thickness >= 0) normalized.thickness = thickness;

    if (raw.length != null && String(raw.length).trim()) normalized.length = String(raw.length).trim();

    const align = String(raw.align || '').toLowerCase();
    if (['stretch', 'center', 'left', 'right'].includes(align)) normalized.align = align;

    const opacity = Number(raw.opacity);
    if (Number.isFinite(opacity)) normalized.opacity = Math.min(Math.max(opacity, 0), 1);

    const marginTop = Number(raw.margin_top);
    if (Number.isFinite(marginTop)) normalized.margin_top = marginTop;

    const marginBottom = Number(raw.margin_bottom);
    if (Number.isFinite(marginBottom)) normalized.margin_bottom = marginBottom;

    return normalized;
  }

  _renderSeparatorRow(row, colCount) {
    const sep = this._normalizeSeparator(row);
    const thickness = Math.max(0, Number(sep.thickness));
    const opacity = Number.isFinite(sep.opacity) ? sep.opacity : DEFAULT_SEPARATOR.opacity;
    const marginTop = Number.isFinite(sep.margin_top) ? sep.margin_top : DEFAULT_SEPARATOR.margin_top;
    const marginBottom = Number.isFinite(sep.margin_bottom) ? sep.margin_bottom : DEFAULT_SEPARATOR.margin_bottom;
    const span = Math.max(1, colCount || 1);
    const background = (sep.background || '').trim();

    let width = sep.length || '100%';
    let marginLeft = 'auto';
    let marginRight = 'auto';

    switch (sep.align) {
      case 'stretch':
        width = '100%';
        marginLeft = '0';
        marginRight = '0';
        break;
      case 'left':
        marginLeft = '0';
        marginRight = 'auto';
        break;
      case 'right':
        marginLeft = 'auto';
        marginRight = '0';
        break;
      default:
        marginLeft = 'auto';
        marginRight = 'auto';
        break;
    }

    const styleParts = [
      thickness > 0 ? `border-top:${thickness}px ${sep.style} ${sep.color}` : 'border-top:none',
      `width:${width}`,
      `margin-top:${marginTop}px`,
      `margin-bottom:${marginBottom}px`,
      `margin-left:${marginLeft}`,
      `margin-right:${marginRight}`,
      `opacity:${opacity}`,
      'height:0',
      'box-sizing:border-box',
    ];

    return html`
      <tr class="fc-separator-row">
        <td colspan=${span} style=${background ? `background:${background};` : ''}>
          <div class="fc-separator-line" style=${styleParts.join(';')}></div>
        </td>
      </tr>
    `;
  }

  _renderConfirmationDialog() {
    const title = this._confirmationDialog?.title;
    const text = this._confirmationDialog?.text;
    if (!title && !text) return nothing;

    return html`
      <div
        class="fcc-confirm-backdrop"
        role="presentation"
        @click=${(e) => this._onConfirmationBackdropClick(e)}
      >
        <div
          class="fcc-confirm-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby=${title ? 'fcc-confirm-title' : nothing}
          @click=${(e) => e.stopPropagation()}
          @keydown=${(e) => {
            if (e.key === 'Escape') this._closeConfirmationDialog(false);
            if (e.key === 'Enter') this._closeConfirmationDialog(true);
          }}
        >
          ${title ? html`<h2 id="fcc-confirm-title" class="fcc-confirm-title">${title}</h2>` : nothing}
          ${text ? html`<p class="fcc-confirm-text">${text}</p>` : nothing}
          <div class="fcc-confirm-actions">
            <button type="button" @click=${() => this._closeConfirmationDialog(false)}>
              ${t(this.hass, 'card.cancel')}
            </button>
            <button class="confirm" type="button" autofocus @click=${() => this._closeConfirmationDialog(true)}>
              ${t(this.hass, 'card.ok')}
            </button>
          </div>
        </div>
      </div>
    `;
  }


  _resolveCardPadding() {
    const v = this.config?.card_padding;
    if (v === '' || v === undefined || v === null) return 16;
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : 16;
  }

  _resolveFreezeMaxHeight(value) {
    if (value === undefined || value === null || value === '') return '70vh';
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return `${value}px`;
    const raw = String(value).trim();
    if (!raw) return '70vh';
    if (/^\d+(\.\d+)?$/.test(raw)) return `${raw}px`;
    return raw;
  }

  _freezeColClass(cellIndex, colSpan = 1) {
    if (!this._freezeFirstColumnActive) return '';
    if (Number(colSpan) > 1) return '';
    if (cellIndex !== this._freezeVisibleColIndex) return '';
    return 'fcc-freeze-col';
  }

  _measureChartAxes() {
    const nodes = this.renderRoot?.querySelectorAll?.('.fcc-chart-block[data-axis-id] .fcc-chart-wrap');
    if (!nodes || !nodes.length) return;
    if (!this._chartAxisWidths) this._chartAxisWidths = new Map();
    let changed = false;
    nodes.forEach((wrap) => {
      const id = Number(wrap.parentElement?.dataset.axisId);
      const width = wrap.clientWidth || 0;
      if (!(width > 0) || !Number.isFinite(id)) return;
      const prev = this._chartAxisWidths.get(id) || 0;
      if (chartXCount(prev) !== chartXCount(width)) {
        this._chartAxisWidths.set(id, width);
        changed = true;
      } else if (!this._chartAxisWidths.has(id)) {
        this._chartAxisWidths.set(id, width);
      }
    });
    if (changed) this.requestUpdate();
  }

  render() {
    this._chartAxisSeq = 0;
    this._chartModelSeq = 0;
    this._chartModels = new Map();
    const cfg = this.config || {};
    const autoEntities = this._buildRowsFromEntities(cfg);
    const rows = (autoEntities?.rows && autoEntities.rows.length)
      ? autoEntities.rows
      : (Array.isArray(cfg.rows) ? cfg.rows : []);
    this._syncChartWatch(rows);
    const colCount = (() => {
      const explicit = Number.isInteger(cfg.column_count) && cfg.column_count > 0 ? cfg.column_count : null;
      if (explicit) return explicit;
      if (autoEntities?.colCount) return autoEntities.colCount;
      return cfg.column_count ?? 1;
    })();
    const padVal = this._resolveCardPadding();
    const customTemplateEnabled = !!cfg.custom_template_enabled;
    const customTemplateRaw = typeof cfg.custom_template_html === 'string' ? cfg.custom_template_html : '';
    const customTemplateHasContent = customTemplateEnabled && customTemplateRaw.trim() !== '';
    const customCssBlocks = this._collectCustomCss(rows);
    const extraStyle = customCssBlocks.length ? html`<style>${customCssBlocks.join('\n')}</style>` : nothing;
    const confirmationDialog = this._renderConfirmationDialog();

    if (!rows.length) {
      const defaultCard = html`<ha-card class="card" style="padding:${padVal}px;">${t(this.hass, "card.no_rows")}</ha-card>`;
      if (!customTemplateHasContent) {
        return html`${extraStyle}${defaultCard}${confirmationDialog}`;
      }
      const templateCard = html`
        <ha-card class="card fcc-template-card" style="padding:${padVal}px;">
          ${this._renderCustomTemplate(customTemplateRaw, [], null)}
        </ha-card>
      `;
      const combined = this._isInEditorPreview()
        ? html`<div class="fcc-preview-stack">${defaultCard}${templateCard}</div>`
        : templateCard;
      return html`${extraStyle}${combined}${confirmationDialog}`;
    }

    const headerFromFirstRow = autoEntities?.hasHeader ? true : !!cfg.header_from_first_row;
    const headerIndex = headerFromFirstRow
      ? rows.findIndex((row) => (row?.type || '') !== 'separator')
      : -1;
    const headerRow = headerIndex >= 0 ? rows[headerIndex] : null;
    const hasHeader = !!headerRow;
    const bodyRows = hasHeader
      ? rows.filter((_, idx) => idx !== headerIndex)
      : rows;

    const widths = Array.isArray(cfg.column_widths) ? cfg.column_widths : null;
    const useFixed = !!widths && widths.length > 0;

    const classes = ['datatable'];
    if (cfg.zebra) classes.push('zebra');

    const hiddenColumns = this._getActiveHiddenColumns(colCount);
    const effectiveVisibleCount = Math.max(1, colCount - hiddenColumns.length);
    const hiddenColumnSet = new Set(hiddenColumns);
    const firstVisibleColumnIndex = (() => {
      for (let i = 0; i < colCount; i += 1) {
        if (!hiddenColumnSet.has(i)) return i;
      }
      return 0;
    })();
    const freezeHeaderActive = !!cfg.freeze_header && hasHeader;
    const freezeFirstColumnActive = !!cfg.freeze_first_column && hasHeader;
    const freezeActive = freezeHeaderActive || freezeFirstColumnActive;
    this._freezeFirstColumnActive = freezeFirstColumnActive;
    this._freezeVisibleColIndex = firstVisibleColumnIndex;
    if (freezeActive) classes.push('fcc-freeze');
    if (freezeHeaderActive) classes.push('fcc-freeze-header');
    if (freezeFirstColumnActive) classes.push('fcc-freeze-col');
    const normalizedHideCols = this._normalizeHideColumns(cfg.hide_on_narrow, colCount);
    const bp = parseInt(cfg.narrow_breakpoint, 10);
    const hasBP = Number.isFinite(bp) && bp > 0;
    const hideCSS = (!hiddenColumns.length && normalizedHideCols.length && hasBP)
      ? `
      @media (max-width: ${bp}px) {
        ${normalizedHideCols.map((idx) => {
          const nth = idx + 1;
          return `
          colgroup col:nth-child(${nth}) { display: none; }
          thead th:nth-child(${nth}) { display: none; }
          tbody tr:not(.fc-separator-row) td:nth-child(${nth}) { display: none; }
        `;
        }).join('\n')}
      }`
      : '';

    const tableStyle = useFixed ? 'table-layout: fixed;' : '';

    const rawSortColumns = Array.isArray(cfg.sort_columns) ? cfg.sort_columns.filter((n) => Number.isInteger(n) && n > 0) : [];
    const zeroBasedSortColumns = rawSortColumns
      .map((n) => n - 1)
      .filter((idx) => idx >= 0 && idx < colCount);
    const sortColumns = zeroBasedSortColumns.filter((idx, pos, arr) => arr.indexOf(idx) === pos);
    const sortDesc = !!cfg.sort_desc;
    const sortActive = sortColumns.length > 0;
    const zebraIgnoreSeparators = !!cfg.zebra_ignore_separators;
    const hideSortSeparators = sortActive && !!cfg.hide_separators_on_sort;

    // --- template rows in ORIGINAL order (used by <fcc row="x" col="y" />) ---
    const templateRowsSource = [];
    const baseRowOrderMap = new Map();
    let templateRowOrderSource = 0;
    let zebraCounterSource = 0;

    const pushTemplateRow = (rowEntry) => {
      templateRowsSource.push(rowEntry);
      if (rowEntry?.row) baseRowOrderMap.set(rowEntry.row, rowEntry.rowOrder);
    };

    let headerRowDyn = null;
    if (hasHeader && headerRow) {
      headerRowDyn = this._rowDynColors(this._evaluateRowRules(headerRow));
      const headerCells = Array.isArray(headerRow?.cells) ? headerRow.cells : [];
      const headerRowIndex = headerIndex >= 0 ? headerIndex : null;
      const headerRowClass = headerRowIndex !== null ? this._rowCssClass(headerRowIndex) : '';
      if (headerRow?.merge_columns) {
        const cell = headerCells[0] ?? { type: 'string', value: '', align: 'left', style: { bold: true } };
        const withBold = cell.style?.bold === undefined
          ? { ...cell, style: { ...(cell.style || {}), bold: true } }
          : cell;
        pushTemplateRow({
          row: headerRow,
          rowIndex: headerRowIndex,
          rowClass: headerRowClass,
          zebraClass: '',
          rowOrder: ++templateRowOrderSource,
          rowDyn: headerRowDyn,
          mergeColumns: true,
          cells: [withBold],
          colSpan: Math.max(1, effectiveVisibleCount),
          originTag: 'th',
        });
      } else {
        const filled = Array.from({ length: colCount }, (_, i) => {
          const cell = headerCells[i] ?? { type: 'string', value: '', align: 'left', style: { bold: true } };
          return cell.style?.bold === undefined
            ? { ...cell, style: { ...(cell.style || {}), bold: true } }
            : cell;
        });
        pushTemplateRow({
          row: headerRow,
          rowIndex: headerRowIndex,
          rowClass: headerRowClass,
          zebraClass: '',
          rowOrder: ++templateRowOrderSource,
          rowDyn: headerRowDyn,
          mergeColumns: false,
          cells: filled,
          colSpan: 1,
          originTag: 'th',
        });
      }
    }

    rows.forEach((row, idx) => {
      if (hasHeader && idx === headerIndex) return;
      const rowDyn = this._evaluateRowRules(row);
      const isSeparator = (row?.type || '') === 'separator';
      if (isSeparator) {
        if (cfg.zebra && !zebraIgnoreSeparators) zebraCounterSource += 1;
        return;
      }
      if (cfg.zebra) zebraCounterSource += 1;
      const zebraClass = (cfg.zebra && zebraCounterSource % 2 === 0) ? 'fc-zebra-alt' : '';
      const rowIndexForCss = idx >= 0 ? idx : null;
      const rowCssClass = rowIndexForCss !== null ? this._rowCssClass(rowIndexForCss) : '';
      const cells = Array.isArray(row?.cells) ? row.cells : [];
      const hidden = rowDyn?.visibility === 'hidden';
      if (row?.merge_columns) {
        const cell = cells[0] ?? { type: 'string', value: '', align: 'right' };
        pushTemplateRow({
          row,
          rowIndex: rowIndexForCss,
          rowClass: rowCssClass,
          zebraClass,
          rowOrder: ++templateRowOrderSource,
          rowDyn,
          mergeColumns: true,
          cells: [cell],
          colSpan: Math.max(1, effectiveVisibleCount),
          originTag: 'td',
          hidden,
        });
      } else {
        const filled = Array.from({ length: colCount }, (_, i) => cells[i] ?? { type: 'string', value: '', align: 'right' });
        pushTemplateRow({
          row,
          rowIndex: rowIndexForCss,
          rowClass: rowCssClass,
          zebraClass,
          rowOrder: ++templateRowOrderSource,
          rowDyn,
          mergeColumns: false,
          cells: filled,
          colSpan: 1,
          originTag: 'td',
          hidden,
        });
      }
    });

    const rowsForBody = sortActive
      ? this._sortBodyRows(bodyRows, sortColumns, sortDesc)
      : bodyRows;

    let zebraCounter = 0;
    const templateRows = []; // keep for backwards compatibility, still mirrors display order
    let templateRowOrder = 0;

    const bodyRenderMeta = [];

    rowsForBody.forEach((row) => {
      const isSeparator = (row?.type || '') === 'separator';
      if (isSeparator) {
        if (cfg.zebra && !zebraIgnoreSeparators) {
          zebraCounter += 1;
        }
        const separatorRow = hideSortSeparators
          ? {
              ...row,
              separator: {
                ...(row?.separator || {}),
                thickness: 0,
                margin_top: 0,
                margin_bottom: 0,
              },
            }
          : row;
        bodyRenderMeta.push({ type: 'separator', row: separatorRow });
        return;
      }

      const rowDyn = this._evaluateRowRules(row);
      const hiddenByRule = rowDyn?.visibility === 'hidden';
      if (cfg.zebra && !hiddenByRule) {
        zebraCounter += 1;
      }
      const zebraClass = (!hiddenByRule && cfg.zebra && zebraCounter % 2 === 0) ? 'fc-zebra-alt' : '';
      const safeRowIndex = rows.indexOf(row);
      const rowIndexForCss = safeRowIndex >= 0 ? safeRowIndex : null;
      const rowCssClass = rowIndexForCss !== null ? this._rowCssClass(rowIndexForCss) : '';
      const cells = Array.isArray(row?.cells) ? row.cells : [];
      const filled = row?.merge_columns
        ? [cells[0] ?? { type: 'string', value: '', align: 'right' }]
        : Array.from({ length: colCount }, (_, i) => cells[i] ?? { type: 'string', value: '', align: 'right' });
      const rowOrder = ++templateRowOrder;

      templateRows.push({
        row,
        rowIndex: rowIndexForCss,
        rowClass: rowCssClass,
        zebraClass,
        rowOrder,
        rowDyn,
        mergeColumns: !!row?.merge_columns,
        cells: filled,
        colSpan: row?.merge_columns ? Math.max(1, effectiveVisibleCount) : 1,
        originTag: 'td',
        hidden: hiddenByRule,
      });

      bodyRenderMeta.push({
        type: 'row',
        row,
        rowIndexForCss,
        rowCssClass,
        zebraClass,
        rowDyn,
        mergeColumns: !!row?.merge_columns,
        cells: filled,
        rowOrder,
        hidden: hiddenByRule,
      });
    });

    const bodyContent = bodyRenderMeta.map((meta) => {
      if (meta.type === 'separator') {
        return this._renderSeparatorRow(meta.row, effectiveVisibleCount);
      }
      if (meta.hidden) return html``;
      const freezeRowClass = (freezeFirstColumnActive && !meta.mergeColumns) ? 'fcc-freeze-row' : '';
      const rowClassAttr = [meta.zebraClass, meta.rowCssClass, freezeRowClass].filter(Boolean).join(' ');
      if (meta.mergeColumns) {
        const cell = meta.cells[0] ?? { type: 'string', value: '', align: 'right' };
        const baseRowNumber = baseRowOrderMap.get(meta.row) || meta.rowOrder || 1;
        const ctx = { templateRows: templateRowsSource, rowNumber: baseRowNumber, colNumber: 1 };
        return html`<tr class=${rowClassAttr || nothing}>${this._renderBodyCell(cell, meta.rowDyn, Math.max(1, effectiveVisibleCount), meta.rowIndexForCss, firstVisibleColumnIndex, ctx)}</tr>`;
      }
      const rowCells = meta.cells.map((cell, cellIdx) => {
        if (hiddenColumnSet.has(cellIdx)) return nothing;
        const baseRowNumber = baseRowOrderMap.get(meta.row) || meta.rowOrder || 1;
        const ctx = { templateRows: templateRowsSource, rowNumber: baseRowNumber, colNumber: cellIdx + 1 };
        return this._renderBodyCell(cell, meta.rowDyn, 1, meta.rowIndexForCss, cellIdx, ctx);
      });
      return html`<tr class=${rowClassAttr || nothing}>${rowCells}</tr>`;
    });

    const table = html`
      <style>${hideCSS}</style>
      <table class=${classes.join(' ')} style=${tableStyle} cellpadding="0" cellspacing="0" border="0">
        ${widths ? html`
          <colgroup>
            ${Array.from({ length: colCount }, (_, i) => hiddenColumnSet.has(i) ? nothing : html`<col style="width:${widths[i] || 'auto'}">`)}
          </colgroup>
        ` : ''}

        ${hasHeader ? html`
          <thead>
            <tr class=${headerIndex >= 0 ? this._rowCssClass(headerIndex) : nothing}>
              ${(() => {
      const cells = Array.isArray(headerRow?.cells) ? headerRow.cells : [];
      const headerRowNumber = headerRow ? (baseRowOrderMap.get(headerRow) || 1) : 1;
      if (headerRow?.merge_columns) {
        const cell = cells[0] ?? { type: 'string', value: '', align: 'left', style: { bold: true } };
        const withBold = cell.style?.bold === undefined
          ? { ...cell, style: { ...(cell.style || {}), bold: true } }
          : cell;
        return this._renderHeaderCell(
          withBold,
          Math.max(1, effectiveVisibleCount),
          headerIndex,
          firstVisibleColumnIndex,
          headerRowDyn,
          { templateRows: templateRowsSource, rowNumber: headerRowNumber, colNumber: 1 },
        );
      }
      return Array.from({ length: colCount }, (_, i) => {
        if (hiddenColumnSet.has(i)) return nothing;
        const cell = cells[i] ?? { type: 'string', value: '', align: 'left', style: { bold: true } };
        const withBold = cell.style?.bold === undefined
          ? { ...cell, style: { ...(cell.style || {}), bold: true } }
          : cell;
        return this._renderHeaderCell(
          withBold,
          1,
          headerIndex,
          i,
          headerRowDyn,
          { templateRows: templateRowsSource, rowNumber: headerRowNumber, colNumber: i + 1 },
        );
      });
    })()}
            </tr>
          </thead>
        ` : ''}

        <tbody>
          ${bodyContent}
        </tbody>
      </table>
    `;

    const useScroller = !!cfg.overflow_x || freezeActive;
    const freezeMaxHeight = freezeHeaderActive ? this._resolveFreezeMaxHeight(cfg.max_height) : '';
    const scrollerStyle = freezeHeaderActive
      ? `overflow:auto; max-height:${freezeMaxHeight}`
      : 'overflow-x:auto; overflow-y:hidden';
    const scrollerClass = freezeActive ? 'scroller fcc-freeze-scroll' : 'scroller';
    const tableViewport = useScroller
      ? html`<div class="wrap"><div class=${scrollerClass} style=${scrollerStyle}>${table}</div></div>`
      : html`<div class="wrap">${table}</div>`;

    const defaultCard = html`
      <ha-card class="card" style="padding:${padVal}px;">
        ${tableViewport}
      </ha-card>
    `;

    if (!customTemplateHasContent) {
      return html`${extraStyle}${defaultCard}${confirmationDialog}`;
    }

    const templateCard = html`
      <ha-card class="card fcc-template-card" style="padding:${padVal}px;">
        ${this._renderCustomTemplate(customTemplateRaw, templateRowsSource, tableViewport)}
      </ha-card>
    `;

    const combined = this._isInEditorPreview()
      ? html`<div class="fcc-preview-stack">${defaultCard}${templateCard}</div>`
      : templateCard;
    return html`${extraStyle}${combined}${confirmationDialog}`;
  }

  // NEW: fallback import — gdyby przeglądarka wczytała wersję bez edytora lub cache „zgubił” definicję
  static async getConfigElement() {
    if (!customElements.get('flex-cells-card-editor')) {
      try { await import('./flex-cells-card-editor.js'); } catch (_e) { }
    }
    return document.createElement('flex-cells-card-editor');
  }
  _onSetText(entityId, value) {
    try {
      const domain = entityId?.split?.('.')[0] || 'input_text';
      const serviceDomain = domain === 'text' ? 'text' : 'input_text';
      this.hass?.callService(serviceDomain, 'set_value', { entity_id: entityId, value: value ?? '' });
    } catch (e) { /* noop */ }
  }
  _onSetDatetime(entityId, raw) {
    try {
      const st = this.hass?.states?.[entityId];
      const attrs = st?.attributes || {};
      const domain = entityId?.split?.('.')[0] || 'input_datetime';
      const hasDateAttr = attrs.has_date;
      const hasTimeAttr = attrs.has_time;
      const hasDate = hasDateAttr !== undefined ? !!hasDateAttr : (domain === 'input_datetime' || domain === 'datetime' || domain === 'date');
      const hasTime = hasTimeAttr !== undefined ? !!hasTimeAttr : (domain === 'input_datetime' || domain === 'datetime' || domain === 'time');
      const input = String(raw || '').trim();
      let datePart = '';
      let timePart = '';
      if (hasDate && hasTime) {
        const s = input.replace(' ', 'T');
        const m = s.match(/^([0-9]{4}-[0-9]{2}-[0-9]{2})[T ]([0-9]{2}:[0-9]{2})(?::([0-9]{2}))?$/);
        if (m) {
          datePart = m[1];
          const seconds = m[3] ?? '00';
          timePart = `${m[2]}:${seconds}`;
        }
      } else if (hasDate) {
        const m = input.match(/^([0-9]{4}-[0-9]{2}-[0-9]{2})$/);
        if (m) datePart = m[1];
      } else if (hasTime) {
        let time = input;
        if (/^[0-9]{2}:[0-9]{2}$/.test(time)) time += ':00';
        if (/^[0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(time)) timePart = time;
      }

      const serviceDomain = (domain === 'datetime' || domain === 'date' || domain === 'time') ? domain : 'input_datetime';
      if (serviceDomain === 'input_datetime') {
        const data = { entity_id: entityId };
        if (datePart) data.date = datePart;
        if (timePart) data.time = timePart;
        this.hass?.callService('input_datetime', 'set_datetime', data);
        return;
      }

      const data = { entity_id: entityId };
      let provided = false;
      if (serviceDomain === 'datetime') {
        if (datePart && timePart) {
          data.datetime = `${datePart} ${timePart}`;
          provided = true;
        } else if (datePart) {
          data.datetime = `${datePart} 00:00:00`;
          provided = true;
        } else if (timePart) {
          data.datetime = `1970-01-01 ${timePart}`;
          provided = true;
        }
      } else if (serviceDomain === 'date') {
        if (datePart) {
          data.date = datePart;
          provided = true;
        }
      } else if (serviceDomain === 'time') {
        if (timePart) {
          data.time = timePart;
          provided = true;
        }
      }
      if (!provided && input) {
        // Fallback: send generic value payload.
        data.value = input;
      }
      this.hass?.callService(serviceDomain, 'set_value', data);
    } catch (e) { /* noop */ }
  }
  _onPressButton(entityId) {
    try {
      // Legacy helper; not used if cell actions are configured.
      const domain = entityId?.split?.('.')[0] || 'input_button';
      const serviceDomain = domain === 'button' ? 'button' : 'input_button';
      this.hass?.callService(serviceDomain, 'press', { entity_id: entityId });
    } catch (e) { /* noop */ }
  }
}

if (!customElements.get('flex-cells-card')) {
  customElements.define('flex-cells-card', FlexCellsCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'flex-cells-card',
  name: 'Flex Cells Card',
  description: 'A Lovelace card for Home Assistant that lets you add icons, text, entities, charts, attributes, or input controls in flexible cell layouts - fully configurable from a visual editor, so no documentation is required to get started.',
});