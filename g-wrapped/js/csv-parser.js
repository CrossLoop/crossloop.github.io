/**
 * Garmin Connect Activities CSV parser (100% client-side, zero dependencies).
 *
 * Handles real-world Garmin Connect export quirks:
 * - UTF-8 BOM and CRLF/LF line endings
 * - Unescaped double quotes inside quoted titles (e.g. "Event "Name".")
 * - Dynamic column names that shift based on the first activity in the export
 *   (e.g. "Avg Swim Cadence" holding running cadence, "Avg Speed" vs "Avg Pace")
 * - Thousands commas ("1,025", "3,872") AND European decimal commas ("5,18")
 * - Leading apostrophes on signed values ("'-10" for Body Battery Drain)
 * - Pool/lap swimming distances reported in meters (or yards) instead of km (or mi)
 */

const MI_TO_KM = 1.60934;
const YD_TO_M = 0.9144;

const HEADER_ALIASES = {
  activityType: ['activity type'],
  date: ['date'],
  favorite: ['favorite'],
  title: ['title'],
  distance: ['distance'],
  calories: ['calories'],
  time: ['time'],
  movingTime: ['moving time'],
  elapsedTime: ['elapsed time'],
  avgHr: ['avg hr'],
  maxHr: ['max hr'],
  aerobicTe: ['aerobic te'],
  avgCadence: ['avg run cadence', 'avg swim cadence', 'avg bike cadence', 'avg cadence'],
  maxCadence: ['max run cadence', 'max swim cadence', 'max bike cadence', 'max cadence'],
  avgPaceOrSpeed: ['avg pace', 'avg speed'],
  bestPaceOrSpeed: ['best pace', 'max speed'],
  totalAscent: ['total ascent', 'elev gain'],
  totalDescent: ['total descent', 'elev loss'],
  avgStrideLength: ['avg stride length'],
  avgPower: ['avg power'],
  maxPower: ['max power'],
  totalStrokes: ['total strokes'],
  avgSwolf: ['avg. swolf', 'avg swolf'],
  steps: ['steps'],
  bodyBatteryDrain: ['body battery drain'],
  laps: ['number of laps'],
};

const SPORT_DEFINITIONS = [
  {
    key: 'running',
    name: 'Running',
    icon: 'run',
    accent: '#58baa0',
    accentLight: '#2e9077',
    pattern: /running|trail run|treadmill|track run|virtual run|\brun\b/i,
  },
  {
    key: 'swimming',
    name: 'Swimming',
    icon: 'swim',
    accent: '#68a8d8',
    accentLight: '#2b6f9e',
    pattern: /pool swim|lap swim|open water|swim/i,
  },
  {
    key: 'cycling',
    name: 'Cycling',
    icon: 'bike',
    accent: '#e1ad57',
    accentLight: '#b57b1d',
    pattern: /cycling|biking|bike|gravel|mtb|mountain bike|indoor cycl/i,
  },
  {
    key: 'walking',
    name: 'Walking',
    icon: 'walk',
    accent: '#c9b8a3',
    accentLight: '#7c6b55',
    pattern: /walking|\bwalk\b/i,
  },
  {
    key: 'hiking',
    name: 'Hiking',
    icon: 'hike',
    accent: '#86c28e',
    accentLight: '#3f7d47',
    pattern: /hiking|\bhike\b|mountaineering/i,
  },
  {
    key: 'strength',
    name: 'Strength & HIIT',
    icon: 'strength',
    accent: '#d99b66',
    accentLight: '#a96830',
    pattern: /strength|hiit|cardio|crossfit|gym|elliptical|rowing|stair|kettlebell|circuit|functional/i,
  },
  {
    key: 'mobility',
    name: 'Yoga & Mobility',
    icon: 'mobility',
    accent: '#b39ddb',
    accentLight: '#6b4ca8',
    pattern: /yoga|pilates|breathwork|stretching|mobility/i,
  },
];

/**
 * Garmin-tolerant RFC-4180 CSV parser.
 * Inside a double-quoted field:
 * - `""` becomes a literal `"`
 * - `"` followed by `,`, `\r`, `\n`, or EOF closes the quoted field
 * - `"` followed by anything else is treated as a literal unescaped quote
 */
export function parseCsvText(rawText) {
  if (typeof rawText !== 'string') return [];
  const text = rawText.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = text[i + 1];
        if (next === '"') {
          field += '"';
          i++;
        } else if (next === ',' || next === '\r' || next === '\n' || next === undefined) {
          inQuotes = false;
        } else {
          // Garmin quirk: unescaped quote inside a quoted title
          field += '"';
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) {
        rows.push(row);
      }
      row = [];
      if (text[i + 1] === '\n') i++;
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

/**
 * Parse numeric strings from Garmin CSVs.
 */
export function parseNumber(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s || s === '--' || s === '-' || /^n\/a$/i.test(s) || /^nan$/i.test(s)) {
    return null;
  }
  // Garmin prefixes negative numeric strings like Body Battery Drain with a single quote: "'-10"
  if (s.startsWith("'")) {
    s = s.slice(1).trim();
  }
  // Handle European thousands + decimal comma, e.g. "1.234,56"
  if (/^-?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d{1,2}$/.test(s)) {
    // Handle European decimal comma, e.g. "5,18" or "16,3"
    s = s.replace(',', '.');
  } else {
    // Strip thousands commas, e.g. "1,025", "3,872", "1,450"
    s = s.replace(/,/g, '');
  }
  const num = Number(s);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parse durations like "00:01:17.2", "01:40:08", "4:13", "0:49".
 */
export function parseDurationSec(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s || s === '--' || !s.includes(':')) return null;
  const parts = s.split(':').map((p) => Number(p.replace(',', '.')));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return null;
}

/**
 * Alias for pace strings like "3:57", "15:35", "1:31".
 */
export function parsePaceToSec(raw) {
  return parseDurationSec(raw);
}

/**
 * Parse Garmin dates ("YYYY-MM-DD HH:MM:SS") preserving local calendar components
 * so UTC offsets never shift an activity into the wrong day or year.
 */
export function parseDate(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s || s === '--') return null;

  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = m[4] !== undefined ? Number(m[4]) : 12;
    const minute = m[5] !== undefined ? Number(m[5]) : 0;
    const second = m[6] !== undefined ? Number(m[6]) : 0;
    if (
      month < 1 || month > 12 ||
      day < 1 || day > 31 ||
      hour >= 24 || minute >= 60 || second >= 60
    ) {
      return null;
    }
    const dt = new Date(year, month - 1, day, hour, minute, second);
    if (
      Number.isNaN(dt.getTime()) ||
      dt.getFullYear() !== year ||
      dt.getMonth() !== month - 1 ||
      dt.getDate() !== day
    ) {
      return null;
    }
    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      isoDate: `${m[1]}-${m[2]}-${m[3]}`,
      timestamp: dt.getTime(),
      dayOfWeek: dt.getDay(),
    };
  }

  const fallback = new Date(s);
  if (Number.isNaN(fallback.getTime())) return null;
  const year = fallback.getFullYear();
  const month = fallback.getMonth() + 1;
  const day = fallback.getDate();
  return {
    year,
    month,
    day,
    hour: fallback.getHours(),
    minute: fallback.getMinutes(),
    second: fallback.getSeconds(),
    isoDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    timestamp: fallback.getTime(),
    dayOfWeek: fallback.getDay(),
  };
}

/**
 * Canonicalize a Garmin Activity Type string into a sport bucket.
 */
export function normalizeSport(rawType) {
  const cleaned = String(rawType || 'Other').trim() || 'Other';
  for (const def of SPORT_DEFINITIONS) {
    if (def.pattern.test(cleaned)) {
      return {
        key: def.key,
        name: def.name,
        icon: def.icon,
        accent: def.accent,
        accentLight: def.accentLight,
        rawType: cleaned,
      };
    }
  }
  const slug = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'other';
  return {
    key: slug,
    name: cleaned,
    icon: 'activity',
    accent: '#9aa6a1',
    accentLight: '#5c6662',
    rawType: cleaned,
  };
}

function buildColumnMap(headerRow) {
  const normalizedHeaders = headerRow.map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const map = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    let idx = -1;
    for (const alias of aliases) {
      idx = normalizedHeaders.indexOf(alias);
      if (idx !== -1) break;
    }
    if (idx !== -1) {
      map[field] = idx;
    }
  }
  return map;
}

function parsePaceOrSpeed(raw, sportKey, unitSystem) {
  if (raw === null || raw === undefined) return { paceSec: null, speedKmh: null };
  const s = String(raw).trim();
  if (!s || s === '--') return { paceSec: null, speedKmh: null };

  if (s.includes(':')) {
    const paceSec = parseDurationSec(s);
    if (!paceSec || paceSec <= 0) return { paceSec: null, speedKmh: null };
    if (sportKey === 'swimming') {
      const paceSecPer100m = unitSystem === 'imperial' ? paceSec / YD_TO_M : paceSec;
      return {
        paceSec: paceSecPer100m,
        speedKmh: 360 / paceSecPer100m,
      };
    }
    const paceSecPerKm = unitSystem === 'imperial' ? paceSec / MI_TO_KM : paceSec;
    return {
      paceSec: paceSecPerKm,
      speedKmh: 3600 / paceSecPerKm,
    };
  }

  const speedVal = parseNumber(s);
  if (speedVal === null || speedVal <= 0) return { paceSec: null, speedKmh: null };
  const speedKmh = unitSystem === 'imperial' ? speedVal * MI_TO_KM : speedVal;
  const paceSec =
    sportKey === 'swimming' ? 360 / speedKmh : 3600 / speedKmh;
  return { paceSec, speedKmh };
}

/**
 * Parse a complete Garmin Connect Activities CSV string.
 * @param {string} rawText
 * @param {{ unitSystem?: 'metric' | 'imperial' }} [options]
 */
export function parseGarminCsv(rawText, options = {}) {
  const unitSystem = options.unitSystem === 'imperial' ? 'imperial' : 'metric';
  const rows = parseCsvText(rawText);

  if (rows.length < 2) {
    throw new Error('This file does not look like a Garmin Activities CSV export (missing headers or activity rows).');
  }

  const headerRow = rows[0];
  const col = buildColumnMap(headerRow);

  if (col.activityType === undefined || col.date === undefined) {
    throw new Error(
      'Could not find required "Activity Type" and "Date" columns. Make sure you exported from Garmin Connect → Activities → Export CSV.',
    );
  }

  const activities = [];
  let skippedRows = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (field) => (col[field] !== undefined && col[field] < r.length ? r[col[field]] : '');

    const rawType = String(get('activityType') || '').trim();
    const dateInfo = parseDate(get('date'));
    if (!rawType || !dateInfo) {
      skippedRows++;
      continue;
    }

    const sport = normalizeSport(rawType);
    const title = String(get('title') || rawType).trim() || rawType;
    const favorite = /^true$/i.test(String(get('favorite') || '').trim());

    // Distance normalization
    const rawDistance = parseNumber(get('distance'));
    let distanceKm = 0;
    let distanceMeters = 0;
    if (rawDistance !== null && rawDistance > 0) {
      const isPoolOrLapSwim =
        sport.key === 'swimming' && (/pool|lap/i.test(rawType) || rawDistance >= 50);
      if (isPoolOrLapSwim) {
        distanceMeters = unitSystem === 'imperial' ? rawDistance * YD_TO_M : rawDistance;
        distanceKm = distanceMeters / 1000;
      } else {
        distanceKm = unitSystem === 'imperial' ? rawDistance * MI_TO_KM : rawDistance;
        distanceMeters = distanceKm * 1000;
      }
    }

    const timeSec = parseDurationSec(get('time')) ?? 0;
    const movingRaw = parseDurationSec(get('movingTime'));
    const elapsedRaw = parseDurationSec(get('elapsedTime'));
    const movingSec = movingRaw !== null && movingRaw > 0 ? movingRaw : timeSec;
    const elapsedSec = elapsedRaw !== null && elapsedRaw > 0 ? elapsedRaw : Math.max(timeSec, movingSec);

    const calories = parseNumber(get('calories')) ?? 0;
    const avgHr = parseNumber(get('avgHr'));
    const maxHr = parseNumber(get('maxHr'));
    const aerobicTe = parseNumber(get('aerobicTe'));
    const avgCadence = parseNumber(get('avgCadence'));
    const maxCadence = parseNumber(get('maxCadence'));
    const avgPower = parseNumber(get('avgPower'));
    const maxPower = parseNumber(get('maxPower'));
    const totalStrokes = parseNumber(get('totalStrokes'));
    const avgSwolf = parseNumber(get('avgSwolf'));
    const steps = parseNumber(get('steps'));
    const bodyBatteryDrain = parseNumber(get('bodyBatteryDrain'));
    const laps = parseNumber(get('laps'));
    const avgStrideLength = parseNumber(get('avgStrideLength'));

    const rawAscent = parseNumber(get('totalAscent'));
    const rawDescent = parseNumber(get('totalDescent'));
    const ascentM = rawAscent !== null ? (unitSystem === 'imperial' ? rawAscent * 0.3048 : rawAscent) : 0;
    const descentM = rawDescent !== null ? (unitSystem === 'imperial' ? rawDescent * 0.3048 : rawDescent) : 0;

    // Speed & Pace normalization
    const avgPS = parsePaceOrSpeed(get('avgPaceOrSpeed'), sport.key, unitSystem);
    const bestPS = parsePaceOrSpeed(get('bestPaceOrSpeed'), sport.key, unitSystem);

    let avgSpeedKmh = avgPS.speedKmh;
    let avgPaceSec = avgPS.paceSec;
    if ((avgSpeedKmh === null || !Number.isFinite(avgSpeedKmh)) && distanceKm > 0 && movingSec > 0) {
      avgSpeedKmh = distanceKm / (movingSec / 3600);
      avgPaceSec = sport.key === 'swimming' ? 360 / avgSpeedKmh : 3600 / avgSpeedKmh;
    }

    const bestSpeedKmh = bestPS.speedKmh;
    const bestPaceSec = bestPS.paceSec;

    // Glitch detection (keep raw numeric fields so analytics can format in display units)
    let bestSpeedGlitched = false;
    let glitchKind = null;
    let glitchSpeedKmh = null;
    let glitchPaceSec = null;
    let glitchReason = null;
    if (bestSpeedKmh !== null) {
      if (sport.key === 'running' && bestSpeedKmh > 34.0 && distanceKm > 0.25) {
        bestSpeedGlitched = true;
        glitchKind = 'running';
        glitchSpeedKmh = bestSpeedKmh;
        glitchPaceSec = bestPaceSec;
        glitchReason = `GPS spike hit ${bestSpeedKmh.toFixed(1)} km/h (${formatPace(bestPaceSec, 'running')}/km)`;
      } else if (sport.key === 'swimming' && bestPaceSec !== null && bestPaceSec < 42.0) {
        bestSpeedGlitched = true;
        glitchKind = 'swimming';
        glitchSpeedKmh = bestSpeedKmh;
        glitchPaceSec = bestPaceSec;
        glitchReason = `Watch recorded ${formatPace(bestPaceSec, 'swimming')}/100m (faster than the world record!)`;
      } else if (sport.key === 'cycling' && bestSpeedKmh > 95.0) {
        bestSpeedGlitched = true;
        glitchKind = 'cycling';
        glitchSpeedKmh = bestSpeedKmh;
        glitchPaceSec = bestPaceSec;
        glitchReason = `Speed spike hit ${bestSpeedKmh.toFixed(1)} km/h`;
      }
    }

    activities.push({
      id: `act-${i}`,
      rawType,
      sportKey: sport.key,
      sportName: sport.name,
      sportIcon: sport.icon,
      sportAccent: sport.accent,
      sportAccentLight: sport.accentLight,
      title,
      favorite,
      dateRaw: String(get('date')).trim(),
      ...dateInfo,
      distanceKm,
      distanceMeters,
      timeSec,
      movingSec,
      elapsedSec,
      idleSec: Math.max(0, elapsedSec - movingSec),
      calories,
      avgHr,
      maxHr,
      aerobicTe,
      avgCadence,
      maxCadence,
      avgPower,
      maxPower,
      totalStrokes,
      avgSwolf,
      steps,
      bodyBatteryDrain,
      laps,
      avgStrideLength,
      ascentM,
      descentM,
      avgSpeedKmh,
      avgPaceSec,
      bestSpeedKmh,
      bestPaceSec,
      bestSpeedGlitched,
      glitchKind,
      glitchSpeedKmh,
      glitchPaceSec,
      glitchReason,
    });
  }

  activities.sort((a, b) => a.timestamp - b.timestamp);

  return {
    activities,
    totalRows: rows.length - 1,
    parsedCount: activities.length,
    skippedRows,
    headers: headerRow,
    unitSystem,
  };
}

export function formatDuration(seconds, { compact = false } = {}) {
  const sec = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (compact) {
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    if (m > 0) return `${m}m`;
    return `${s}s`;
  }
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function formatPace(secPerUnit, sportKey = 'running') {
  if (!Number.isFinite(secPerUnit) || secPerUnit <= 0) return '--';
  const rounded = Math.round(secPerUnit);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatPaceForUnit(secPerMetricUnit, sportKey = 'running', unitSystem = 'metric') {
  if (!Number.isFinite(secPerMetricUnit) || secPerMetricUnit <= 0) return '--';
  if (sportKey === 'swimming') {
    if (unitSystem === 'imperial') {
      return `${formatPace(secPerMetricUnit * YD_TO_M, 'swimming')}/100yd`;
    }
    return `${formatPace(secPerMetricUnit, 'swimming')}/100m`;
  }
  if (unitSystem === 'imperial') {
    return `${formatPace(secPerMetricUnit * MI_TO_KM, sportKey)}/mi`;
  }
  return `${formatPace(secPerMetricUnit, sportKey)}/km`;
}

export function formatDistance(distanceKm, unitSystem = 'metric', sportKey = 'running') {
  if (!Number.isFinite(distanceKm)) return '0';
  if (sportKey === 'swimming') {
    if (unitSystem === 'imperial') {
      const yds = Math.round((distanceKm * 1000) / YD_TO_M);
      return `${yds.toLocaleString('en-US')} yd`;
    }
    const m = Math.round(distanceKm * 1000);
    return `${m.toLocaleString('en-US')} m`;
  }
  if (unitSystem === 'imperial') {
    const mi = distanceKm / MI_TO_KM;
    return `${mi >= 100 ? Math.round(mi) : mi.toFixed(1)} mi`;
  }
  return `${distanceKm >= 100 ? Math.round(distanceKm) : distanceKm.toFixed(1)} km`;
}

export function formatSpeed(speedKmh, unitSystem = 'metric') {
  if (!Number.isFinite(speedKmh) || speedKmh <= 0) return '--';
  if (unitSystem === 'imperial') {
    return `${(speedKmh / MI_TO_KM).toFixed(1)} mph`;
  }
  return `${speedKmh.toFixed(1)} km/h`;
}
