// Official river levels from JPS Selangor's public flood API (free, no key), for the gauges nearest Puncak Alam.
// The API returns the reading and the station's Normal / Alert / Warning / Danger levels; the status is worked
// out here from those levels rather than from the API's own status code, whose "danger" value isn't documented.

export const RIVER_API = 'https://infobanjirjps.selangor.gov.my/JPSAPI/api/StationRiverLevels/GetWLStationDetails/';
export const RIVER_PAGE = 'https://publicinfobanjir.water.gov.my/aras-air/data-paras-air/aras-air-data/?state=SEL&district=Kuala%20Selangor&station=ALL&lang=en';

// Ordered by how closely they track flooding in Puncak Alam.
export const RIVER_STATIONS = [
  { id: 1160, name: { ms: 'Sg. Buloh, Bkt. Hijau (Puncak Alam)', en: 'Sg. Buloh, Bkt. Hijau (Puncak Alam)' } },
  { id: 160, name: { ms: 'Sg. Buloh, Saujana Aman', en: 'Sg. Buloh, Saujana Aman' } },
  { id: 1173, name: { ms: 'Pintu Air Ijok', en: 'Ijok floodgate' } },
];

// A reading older than this is shown as out of date rather than as the current state of the river.
export const STALE_MS = 3 * 60 * 60 * 1000;

const num = v => (v === null || v === undefined || v === '' ? null : Number(v));

// JPS times have no time zone; they are Malaysian time (UTC+8).
const myt = s => (s ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}+08:00`) : null);

export function riverStatus(level, { alert, warning, danger }) {
  if (danger != null && level >= danger) return 'danger';
  if (warning != null && level >= warning) return 'warning';
  if (alert != null && level >= alert) return 'alert';
  return 'normal';
}

// station: one entry from RIVER_STATIONS; raw: the API's JSON for it. Returns null when there's no usable reading.
export function parseStation(station, raw, now = new Date()) {
  if (!raw || typeof raw !== 'object') return null;
  const level = num(raw.waterLevel1);
  if (level === null || !Number.isFinite(level) || level <= -999) return null; // -9999 means "no reading"
  const levels = { normal: num(raw.wL1SPNormal), alert: num(raw.wL1SPAlert), warning: num(raw.wL1SPWarning), danger: num(raw.wL1SPDanger) };
  const updated = myt(raw.lastUpdate);
  const updatedOk = updated && !Number.isNaN(updated.getTime());
  return {
    id: station.id,
    name: station.name,
    level: Math.round(level * 100) / 100,
    ...levels,
    status: riverStatus(level, levels),
    updated: updatedOk ? updated.toISOString() : null,
    stale: !updatedOk || now - updated > STALE_MS,
  };
}
