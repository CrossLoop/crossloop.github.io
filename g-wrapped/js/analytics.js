/**
 * Multi-year analytics engine, "One Dot = One Metric" datasets,
 * Usain Bolt & world-record speed comparisons, and funny letdown easter eggs.
 */

import { formatDuration, formatPaceForUnit, formatDistance, formatSpeed } from './csv-parser.js';

export const USAIN_BOLT_KMH = 44.72;
export const KIPCHOGE_MARATHON_KMH = 21.1;
export const SWIM_100M_WR_SEC = 46.4;
export const SWIM_100M_WR_KMH = 360 / SWIM_100M_WR_SEC; // ~7.76 km/h
export const TDF_SPRINT_KMH = 70.0;
export const MAX_VOLUME_DOTS = 160;
export const MAX_CALORIE_DOTS = 120;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MI_TO_KM = 1.60934;
const YD_TO_M = 0.9144;
const DAY_MS = 86400 * 1000;

function pctDelta(curr, prev) {
  if (!Number.isFinite(prev) || prev <= 0 || !Number.isFinite(curr)) return null;
  return ((curr - prev) / prev) * 100;
}

function daysBetweenIso(aIso, bIso) {
  const [ay, am, ad] = aIso.split('-').map(Number);
  const [by, bm, bd] = bIso.split('-').map(Number);
  const aUtc = Date.UTC(ay, am - 1, ad);
  const bUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((bUtc - aUtc) / DAY_MS);
}

function formatShortDate(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTH_NAMES[(m || 1) - 1]} ${d}`;
}

function computeStreaksAndDroughts(activities) {
  const uniqueDates = Array.from(new Set(activities.map((a) => a.isoDate))).sort();
  if (uniqueDates.length === 0) {
    return {
      activeDays: 0,
      longestStreakDays: 0,
      longestStreakRange: null,
      longestDroughtDays: 0,
      longestDroughtRange: null,
    };
  }

  let longestStreak = 1;
  let currStreak = 1;
  let streakStart = uniqueDates[0];
  let bestStreakRange = [uniqueDates[0], uniqueDates[0]];

  let longestDrought = 0;
  let bestDroughtRange = null;

  for (let i = 1; i < uniqueDates.length; i++) {
    const gap = daysBetweenIso(uniqueDates[i - 1], uniqueDates[i]);
    if (gap === 1) {
      currStreak++;
      if (currStreak > longestStreak) {
        longestStreak = currStreak;
        bestStreakRange = [streakStart, uniqueDates[i]];
      }
    } else {
      currStreak = 1;
      streakStart = uniqueDates[i];
      if (gap - 1 > longestDrought) {
        longestDrought = gap - 1;
        bestDroughtRange = [uniqueDates[i - 1], uniqueDates[i]];
      }
    }
  }

  return {
    activeDays: uniqueDates.length,
    longestStreakDays: longestStreak,
    longestStreakRange: bestStreakRange,
    longestDroughtDays: longestDrought,
    longestDroughtRange: bestDroughtRange,
  };
}

function pickTimePersona(buckets) {
  const entries = [
    { key: 'morning', label: 'Dawn Patrol', subtitle: 'Most workouts started before 11am' },
    { key: 'midday', label: 'Lunch-Break Engine', subtitle: 'Most workouts hit between 11am and 4pm' },
    { key: 'evening', label: 'Sunset Grinder', subtitle: 'Most workouts fired between 4pm and 9pm' },
    { key: 'night', label: 'Midnight Menace', subtitle: 'Most workouts happened after 9pm' },
  ];
  entries.sort((a, b) => buckets[b.key] - buckets[a.key]);
  return entries[0];
}

function buildPersona(sports, timePersona, speedComparison, totalSessions) {
  const top = sports[0];
  const second = sports[1];
  if (!top) {
    return {
      title: 'The Ghost Athlete',
      subtitle: 'Zero activities found — pure hypothetical gains.',
    };
  }
  const hasSwim = sports.some((s) => s.key === 'swimming' && s.sessions >= 4);
  const hasRun = sports.some((s) => s.key === 'running' && s.sessions >= 4);
  const hasBike = sports.some((s) => s.key === 'cycling' && s.sessions >= 3);

  if (hasSwim && hasRun && hasBike) {
    return {
      title: 'The Hybrid Tri-Engine',
      subtitle: `Swim, bike, run, repeat — ${totalSessions} sessions across three worlds.`,
    };
  }
  if (top.key === 'swimming' && hasRun) {
    return {
      title: 'The Aquatic Sprinter',
      subtitle: `${top.sessions} swims anchored your year while running chased ${speedComparison?.boltPeakPct ? `${speedComparison.boltPeakPct.toFixed(0)}% of Bolt` : 'new speed'}.`,
    };
  }
  if (top.key === 'running' && hasSwim) {
    return {
      title: 'The Amphibious Runner',
      subtitle: `Logged ${totalSessions} sessions mixing road pace with pool recovery.`,
    };
  }
  if (top.key === 'running') {
    return {
      title: timePersona.key === 'morning' ? 'The Dawn Strider' : 'The Pavement Chaser',
      subtitle: `${top.sessions} runs led the charge — ${timePersona.subtitle.toLowerCase()}.`,
    };
  }
  if (top.key === 'swimming') {
    return {
      title: 'The Lane-Line Regular',
      subtitle: `${top.poolLengths25m.toLocaleString('en-US')} pool lengths logged (and plenty of wall-leaning).`,
    };
  }
  if (top.key === 'cycling') {
    return {
      title: 'The Aero Opportunist',
      subtitle: `${top.sessions} rides rolled out to chase watts and tail-winds.`,
    };
  }
  if (top.key === 'strength') {
    return {
      title: 'The Iron Loop Builder',
      subtitle: `${top.sessions} strength & conditioning sessions forged the base.`,
    };
  }
  if (second) {
    return {
      title: 'The Multi-Modal Hybrid',
      subtitle: `${top.name} & ${second.name} led a ${sports.length}-sport year.`,
    };
  }
  return {
    title: 'The Steady Closer',
    subtitle: `${totalSessions} ${top.name.toLowerCase()} sessions in the books.`,
  };
}

function buildCalorieDots(totalCalories) {
  const pizzaSlices = Math.round(totalCalories / 285);
  if (pizzaSlices <= MAX_CALORIE_DOTS) {
    const count = Math.max(0, pizzaSlices);
    return {
      count,
      overflowDots: Math.max(0, count - MAX_CALORIE_DOTS),
      rawSlices: pizzaSlices,
      unitValue: 285,
      unitLabel: '1 pizza slice',
      unitDetail: '285 kcal per dot',
      totalDisplay: `${pizzaSlices.toLocaleString('en-US')} slices`,
    };
  }
  const wholePizzas = Math.round(totalCalories / 2280);
  const count = Math.max(0, wholePizzas);
  return {
    count,
    overflowDots: Math.max(0, count - MAX_CALORIE_DOTS),
    rawSlices: pizzaSlices,
    unitValue: 2280,
    unitLabel: '1 whole pizza',
    unitDetail: '2,280 kcal per dot',
    totalDisplay: `${wholePizzas.toLocaleString('en-US')} pizzas`,
  };
}

function buildVolumeDots(sportKey, distanceKm, distanceMeters, movingSec, prevMetric, unitSystem) {
  if (sportKey === 'swimming') {
    const val = unitSystem === 'imperial' ? distanceMeters / YD_TO_M : distanceMeters;
    const prevVal = prevMetric !== null ? (unitSystem === 'imperial' ? prevMetric / YD_TO_M : prevMetric) : null;
    const maxVal = Math.max(val, prevVal ?? 0);
    const steps = [100, 250, 500, 1000, 2000, 5000, 10000];
    const step = steps.find((s) => maxVal / s <= MAX_VOLUME_DOTS) || 20000;
    const unit = unitSystem === 'imperial' ? 'yd' : 'm';
    const lengths = Math.round(step / 25);
    const dots = Math.max(val > 0 ? 1 : 0, Math.round(val / step));
    const prevDots = prevVal !== null ? Math.round(prevVal / step) : null;
    return {
      dots,
      prevDots,
      overflowDots: Math.max(0, dots - MAX_VOLUME_DOTS),
      prevOverflowDots: prevDots !== null ? Math.max(0, prevDots - MAX_VOLUME_DOTS) : 0,
      step,
      unit,
      unitLabel: `${step.toLocaleString('en-US')}${unit}`,
      legend: `● = ${step.toLocaleString('en-US')}${unit} (${lengths}× 25${unit} lengths)`,
    };
  }

  if (distanceKm > 0.5) {
    const val = unitSystem === 'imperial' ? distanceKm / MI_TO_KM : distanceKm;
    const prevVal = prevMetric !== null ? (unitSystem === 'imperial' ? prevMetric / MI_TO_KM : prevMetric) : null;
    const maxVal = Math.max(val, prevVal ?? 0);
    const steps = [1, 2, 5, 10, 25, 50, 100, 250, 500];
    const step = steps.find((s) => maxVal / s <= MAX_VOLUME_DOTS) || 1000;
    const unit = unitSystem === 'imperial' ? 'mi' : 'km';
    const dots = Math.max(val > 0 ? 1 : 0, Math.round(val / step));
    const prevDots = prevVal !== null ? Math.round(prevVal / step) : null;
    return {
      dots,
      prevDots,
      overflowDots: Math.max(0, dots - MAX_VOLUME_DOTS),
      prevOverflowDots: prevDots !== null ? Math.max(0, prevDots - MAX_VOLUME_DOTS) : 0,
      step,
      unit,
      unitLabel: `${step} ${unit}`,
      legend: `● = ${step} ${unit}`,
    };
  }

  const mins = movingSec / 60;
  const prevMins = prevMetric !== null ? prevMetric / 60 : null;
  const maxVal = Math.max(mins, prevMins ?? 0);
  const steps = [15, 30, 60, 120, 240, 480];
  const step = steps.find((s) => maxVal / s <= MAX_VOLUME_DOTS) || 960;
  const dots = Math.max(mins > 0 ? 1 : 0, Math.round(mins / step));
  const prevDots = prevMins !== null ? Math.round(prevMins / step) : null;
  return {
    dots,
    prevDots,
    overflowDots: Math.max(0, dots - MAX_VOLUME_DOTS),
    prevOverflowDots: prevDots !== null ? Math.max(0, prevDots - MAX_VOLUME_DOTS) : 0,
    step,
    unit: 'min',
    unitLabel: `${step} min`,
    legend: `● = ${step} min moving`,
  };
}

function aggregateSport(key, acts, totalSessions, yearEndRefIso) {
  const sample = acts[0];
  const sessions = acts.length;
  const distanceKm = acts.reduce((sum, a) => sum + a.distanceKm, 0);
  const distanceMeters = acts.reduce((sum, a) => sum + a.distanceMeters, 0);
  const movingSec = acts.reduce((sum, a) => sum + a.movingSec, 0);
  const elapsedSec = acts.reduce((sum, a) => sum + a.elapsedSec, 0);
  const idleSec = acts.reduce((sum, a) => sum + a.idleSec, 0);
  const idlePct = elapsedSec > 0 ? (idleSec / elapsedSec) * 100 : 0;
  const calories = acts.reduce((sum, a) => sum + a.calories, 0);
  const ascentM = acts.reduce((sum, a) => sum + a.ascentM, 0);
  const steps = acts.reduce((sum, a) => sum + (a.steps || 0), 0);
  const totalStrokes = acts.reduce((sum, a) => sum + (a.totalStrokes || 0), 0);
  const poolLengths25m = Math.round(distanceMeters / 25);

  const swolfVals = acts.filter((a) => a.avgSwolf !== null).map((a) => a.avgSwolf);
  const avgSwolf = swolfVals.length ? swolfVals.reduce((s, v) => s + v, 0) / swolfVals.length : null;

  const avgHrVals = acts.filter((a) => a.avgHr !== null).map((a) => a.avgHr);
  const avgHr = avgHrVals.length ? avgHrVals.reduce((s, v) => s + v, 0) / avgHrVals.length : null;

  let maxHr = null;
  let maxHrActivity = null;
  for (const a of acts) {
    if (a.maxHr !== null && (maxHr === null || a.maxHr > maxHr)) {
      maxHr = a.maxHr;
      maxHrActivity = a;
    }
  }

  const teVals = acts.filter((a) => a.aerobicTe !== null).map((a) => a.aerobicTe);
  const avgTe = teVals.length ? teVals.reduce((s, v) => s + v, 0) / teVals.length : 0;

  const powVals = acts.filter((a) => a.maxPower !== null);
  const maxPower = powVals.length ? Math.max(...powVals.map((a) => a.maxPower)) : null;

  // Weighted average speed only over sessions with both distance and moving time
  let avgSpeedKmh = null;
  let avgPaceSec = null;
  const distActs = acts.filter((a) => a.distanceKm > 0 && a.movingSec > 0);
  if (distActs.length > 0) {
    const distSum = distActs.reduce((sum, a) => sum + a.distanceKm, 0);
    const timeSum = distActs.reduce((sum, a) => sum + a.movingSec, 0);
    avgSpeedKmh = distSum / (timeSum / 3600);
    avgPaceSec = key === 'swimming' ? 360 / avgSpeedKmh : 3600 / avgSpeedKmh;
  } else {
    const spVals = acts.filter((a) => Number.isFinite(a.avgSpeedKmh) && a.avgSpeedKmh > 0).map((a) => a.avgSpeedKmh);
    if (spVals.length) {
      avgSpeedKmh = spVals.reduce((s, v) => s + v, 0) / spVals.length;
      avgPaceSec = key === 'swimming' ? 360 / avgSpeedKmh : 3600 / avgSpeedKmh;
    }
  }

  // Best credible speed vs raw glitched speed
  let bestCredibleSpeedKmh = null;
  let bestCrediblePaceSec = null;
  let fastestSession = null;

  let bestRawSpeedKmh = null;
  let bestRawPaceSec = null;
  let glitchActivity = null;

  let sustainedBestKmh = null;
  let sustainedBestSession = null;

  for (const a of acts) {
    if (a.avgSpeedKmh !== null && (sustainedBestKmh === null || a.avgSpeedKmh > sustainedBestKmh)) {
      sustainedBestKmh = a.avgSpeedKmh;
      sustainedBestSession = a;
    }
    if (a.bestSpeedKmh !== null) {
      if (bestRawSpeedKmh === null || a.bestSpeedKmh > bestRawSpeedKmh) {
        bestRawSpeedKmh = a.bestSpeedKmh;
        bestRawPaceSec = a.bestPaceSec;
      }
      if (a.bestSpeedGlitched) {
        if (!glitchActivity || a.bestSpeedKmh > glitchActivity.bestSpeedKmh) {
          glitchActivity = a;
        }
      } else if (bestCredibleSpeedKmh === null || a.bestSpeedKmh > bestCredibleSpeedKmh) {
        bestCredibleSpeedKmh = a.bestSpeedKmh;
        bestCrediblePaceSec = a.bestPaceSec;
        fastestSession = a;
      }
    }
  }

  if (bestCredibleSpeedKmh === null && sustainedBestKmh !== null) {
    bestCredibleSpeedKmh = sustainedBestKmh;
    bestCrediblePaceSec = sustainedBestSession?.avgPaceSec ?? null;
    fastestSession = sustainedBestSession;
  }

  const longestSession = acts.reduce((best, a) => {
    if (!best) return a;
    if (a.distanceKm > 0 || best.distanceKm > 0) {
      return a.distanceKm > best.distanceKm ? a : best;
    }
    return a.movingSec > best.movingSec ? a : best;
  }, null);

  const lastAct = acts[acts.length - 1];
  const lastActivityDate = lastAct?.isoDate ?? null;
  const daysSinceLastInYear = lastActivityDate ? Math.max(0, daysBetweenIso(lastActivityDate, yearEndRefIso)) : 0;

  return {
    key,
    name: sample.sportName,
    icon: sample.sportIcon,
    accent: sample.sportAccent,
    accentLight: sample.sportAccentLight,
    sessions,
    sharePct: totalSessions > 0 ? (sessions / totalSessions) * 100 : 0,
    distanceKm,
    distanceMeters,
    movingSec,
    elapsedSec,
    idleSec,
    idlePct,
    calories,
    ascentM,
    steps,
    totalStrokes,
    poolLengths25m,
    avgSwolf,
    avgHr,
    maxHr,
    maxHrActivity,
    avgTe,
    avgSpeedKmh,
    avgPaceSec,
    sustainedBestKmh,
    sustainedBestSession,
    bestCredibleSpeedKmh,
    bestCrediblePaceSec,
    bestRawSpeedKmh,
    bestRawPaceSec,
    hasGlitchBestSpeed: Boolean(glitchActivity),
    glitchActivity,
    longestSession,
    fastestSession,
    avgDistanceKm: sessions > 0 ? distanceKm / sessions : 0,
    maxPower,
    lastActivityDate,
    daysSinceLastInYear,
    activities: acts,
  };
}

function buildSpeedComparison(sports, prevSportsMap, unitSystem) {
  const running = sports.find((s) => s.key === 'running');
  const swimming = sports.find((s) => s.key === 'swimming');
  const cycling = sports.find((s) => s.key === 'cycling');

  // Prefer running only when it actually has speed data; else fastest non-swim sport with speed
  const hasSpeed = (s) => Boolean(s) && (s.bestCredibleSpeedKmh ?? s.avgSpeedKmh ?? 0) > 0;
  const primary =
    (hasSpeed(running) ? running : null) ||
    sports
      .filter((s) => s.key !== 'swimming' && hasSpeed(s))
      .sort((a, b) => (b.bestCredibleSpeedKmh ?? b.avgSpeedKmh ?? 0) - (a.bestCredibleSpeedKmh ?? a.avgSpeedKmh ?? 0))[0] ||
    sports.find((s) => hasSpeed(s)) ||
    null;

  if (!primary) {
    return null;
  }

  const verifiedPeakKmh = primary.bestCredibleSpeedKmh ?? primary.avgSpeedKmh ?? 0;
  const boltPeakPct = (verifiedPeakKmh / USAIN_BOLT_KMH) * 100;
  const sustainedBestKmh = primary.sustainedBestKmh ?? primary.avgSpeedKmh ?? verifiedPeakKmh;
  const boltSustainedPct = (sustainedBestKmh / USAIN_BOLT_KMH) * 100;

  const prevPrimary = prevSportsMap?.get(primary.key) ?? null;
  const yoySpeedDeltaPct = prevPrimary
    ? pctDelta(verifiedPeakKmh, prevPrimary.bestCredibleSpeedKmh)
    : null;

  const secondaryBenchmarks = [];
  if (running && running.avgSpeedKmh) {
    const kipchogePct = (running.avgSpeedKmh / KIPCHOGE_MARATHON_KMH) * 100;
    secondaryBenchmarks.push({
      id: 'kipchoge',
      label: 'Avg Run vs Kipchoge',
      detail: `${formatSpeed(running.avgSpeedKmh, unitSystem)} vs ${formatSpeed(KIPCHOGE_MARATHON_KMH, unitSystem)}`,
      pct: kipchogePct,
      note: `Marathon WR pace (${formatPaceForUnit(3600 / KIPCHOGE_MARATHON_KMH, 'running', unitSystem)})`,
      accent: running.accent,
    });
  }
  if (swimming && swimming.bestCrediblePaceSec) {
    const swimSpeedKmh = 360 / swimming.bestCrediblePaceSec;
    const wrPct = (swimSpeedKmh / SWIM_100M_WR_KMH) * 100;
    secondaryBenchmarks.push({
      id: 'swim-wr',
      label: 'Best Swim vs 100m WR',
      detail: `${formatPaceForUnit(swimming.bestCrediblePaceSec, 'swimming', unitSystem)} vs ${formatPaceForUnit(SWIM_100M_WR_SEC, 'swimming', unitSystem)}`,
      pct: wrPct,
      note: 'Pan Zhanle freestyle WR',
      accent: swimming.accent,
    });
  }
  if (cycling && cycling.bestCredibleSpeedKmh) {
    const boltBikePct = (cycling.bestCredibleSpeedKmh / USAIN_BOLT_KMH) * 100;
    secondaryBenchmarks.push({
      id: 'bike-bolt',
      label: 'Bike Peak vs Bolt (on foot)',
      detail: `${formatSpeed(cycling.bestCredibleSpeedKmh, unitSystem)} vs ${formatSpeed(USAIN_BOLT_KMH, unitSystem)}`,
      pct: boltBikePct,
      note: cycling.bestCredibleSpeedKmh < USAIN_BOLT_KMH
        ? 'Bolt is still faster without wheels'
        : 'Finally beat Bolt — with gears',
      accent: cycling.accent,
    });
  }

  const speedLadder = [
    { id: 'bolt', label: 'Usain Bolt (Peak)', kmh: USAIN_BOLT_KMH, isUser: false, color: '#f3f1ec' },
    { id: 'user-peak', label: `Your Peak (${primary.name})`, kmh: verifiedPeakKmh, isUser: true, color: primary.accent },
    { id: 'kipchoge', label: 'Kipchoge (Marathon)', kmh: KIPCHOGE_MARATHON_KMH, isUser: false, color: '#afaaa2' },
    { id: 'user-avg', label: `Your Avg (${primary.name})`, kmh: primary.avgSpeedKmh ?? 0, isUser: true, color: '#d6ebe4' },
  ].filter((item) => item.kmh > 0).sort((a, b) => b.kmh - a.kmh);

  const rawGlitchKmh = primary.hasGlitchBestSpeed ? primary.glitchActivity.bestSpeedKmh : null;
  const boltGlitchPct = rawGlitchKmh !== null ? (rawGlitchKmh / USAIN_BOLT_KMH) * 100 : null;

  return {
    primarySportKey: primary.key,
    primarySportName: primary.name,
    primaryAccent: primary.accent,
    verifiedPeakKmh,
    verifiedPeakPace: primary.bestCrediblePaceSec,
    boltPeakPct,
    sustainedBestKmh,
    boltSustainedPct,
    rawGlitchKmh,
    boltGlitchPct,
    glitchActivity: primary.glitchActivity,
    yoySpeedDeltaPct,
    fastestSession: primary.fastestSession,
    unitSystem,
    secondaryBenchmarks,
    speedLadder,
    gapToBoltKmh: Math.max(0, USAIN_BOLT_KMH - verifiedPeakKmh),
    funComparison:
      boltPeakPct >= 75
        ? 'Dangerously close to Olympic security asking for your spikes.'
        : boltPeakPct >= 55
          ? 'Solid human cheetah energy. Bolt only wins by ~20 km/h.'
          : boltPeakPct >= 40
            ? 'Faster than a city e-scooter in a bike lane. Mostly.'
            : 'Bolt could run this backwards while waving to the cameras.',
  };
}

/**
 * Deterministic funny letdown & plot-twist detectors.
 */
export function detectEasterEggs({
  year,
  prevYear,
  activities,
  sports,
  droppedSports,
  streaks,
  monthlyCounts,
  maxHr,
  maxHrActivity,
  unitSystem,
  isPartialYear = false,
  firstMonth = 1,
  lastMonth = 12,
  hasComparableYoy = Boolean(prevYear),
}) {
  const eggs = [];

  // 1. Dust Collector (1–3 sessions OR MIA >= 120 days before latest date in year)
  const dustCandidates = sports
    .filter((s) => s.sessions <= 3 || s.daysSinceLastInYear >= 120)
    .sort((a, b) => (a.sessions - b.sessions) || (b.daysSinceLastInYear - a.daysSinceLastInYear));
  if (dustCandidates.length > 0) {
    const s = dustCandidates[0];
    const miaText = s.daysSinceLastInYear >= 30 ? `then ${s.daysSinceLastInYear} days of radio silence` : 'and then called it a season';
    eggs.push({
      id: 'dust-collector',
      tag: 'GHOSTED GEAR',
      title: `The ${s.name} Dust Collector`,
      stat: `${s.sessions} ${s.sessions === 1 ? 'session' : 'sessions'} · ${formatShortDate(s.lastActivityDate)}`,
      punchline: `Did ${s.name} ${s.sessions} ${s.sessions === 1 ? 'time' : 'times'} (${formatDistance(s.distanceKm, unitSystem, s.key)}), ${miaText}.`,
      brutalPunchline: `Your ${s.name.toLowerCase()} gear is officially a decorative sculpture. Last seen ${formatShortDate(s.lastActivityDate)}.`,
      accent: '#e1ad57',
      priority: 100,
    });
  }

  // 2. Pool Wall Philosopher / Rest-Time Champion (idlePct >= 35% and idleSec >= 2h)
  const idleKing = sports
    .filter((s) => s.idlePct >= 35 && s.idleSec >= 7200)
    .sort((a, b) => b.idleSec - a.idleSec)[0];
  if (idleKing) {
    const idleHours = (idleKing.idleSec / 3600).toFixed(1);
    const roleTitle = idleKing.key === 'swimming' ? 'Pool Wall Philosopher' : 'Professional Rest-Taker';
    eggs.push({
      id: 'wall-philosopher',
      tag: 'SUSPICIOUS REST',
      title: roleTitle,
      stat: `${idleKing.idlePct.toFixed(0)}% idle (${idleHours}h)`,
      punchline: `Out of ${(idleKing.elapsedSec / 3600).toFixed(1)}h elapsed in ${idleKing.name}, ${idleHours}h went to catching your breath and deep thoughts.`,
      brutalPunchline: `${idleHours} hours leaning at the wall. Honestly, half your PR is hydration and vibes.`,
      accent: '#68a8d8',
      priority: 95,
    });
  }

  // 3. GPS Teleportation Glitch
  const glitched = activities
    .filter((a) => a.bestSpeedGlitched)
    .sort((a, b) => (b.bestSpeedKmh || 0) - (a.bestSpeedKmh || 0))[0];
  if (glitched) {
    const boltPct = ((glitched.bestSpeedKmh / USAIN_BOLT_KMH) * 100).toFixed(0);
    const statLabel =
      glitched.sportKey === 'swimming'
        ? formatPaceForUnit(glitched.bestPaceSec, 'swimming', unitSystem)
        : `${formatSpeed(glitched.bestSpeedKmh, unitSystem)} (${boltPct}% Bolt)`;
    const reasonText =
      glitched.glitchKind === 'running'
        ? `GPS spike hit ${formatSpeed(glitched.bestSpeedKmh, unitSystem)} (${formatPaceForUnit(glitched.bestPaceSec, 'running', unitSystem)})`
        : glitched.glitchKind === 'swimming'
          ? `Watch recorded ${formatPaceForUnit(glitched.bestPaceSec, 'swimming', unitSystem)} (faster than the world record!)`
          : glitched.glitchKind === 'cycling'
            ? `Speed spike hit ${formatSpeed(glitched.bestSpeedKmh, unitSystem)}`
            : glitched.glitchReason;
    eggs.push({
      id: 'gps-teleport',
      tag: 'SENSOR MIRACLE',
      title: 'Accidental Teleportation',
      stat: statLabel,
      punchline: `On "${glitched.title}", your watch briefly thought you broke physics (${reasonText}).`,
      brutalPunchline: `Garmin swore you hit ${statLabel} on "${glitched.title}". Either Olympic scout material or a classic satellite sneeze.`,
      accent: '#ee8a8a',
      priority: 92,
    });
  }

  // 4. YoY Letdown (only when current year has a comparable YoY baseline and is not partial)
  if (prevYear && hasComparableYoy && !isPartialYear) {
    const letdownCandidates = [];
    for (const s of sports) {
      if (s.yoy?.status !== 'compared') continue;
      if (s.yoy.longestDistDeltaPct !== null && s.yoy.longestDistDeltaPct <= -20) {
        letdownCandidates.push({
          score: Math.abs(s.yoy.longestDistDeltaPct),
          sport: s,
          kind: 'longest',
          pct: s.yoy.longestDistDeltaPct,
        });
      } else if (s.yoy.avgDistDeltaPct !== null && s.yoy.avgDistDeltaPct <= -25) {
        letdownCandidates.push({
          score: Math.abs(s.yoy.avgDistDeltaPct) * 0.9,
          sport: s,
          kind: 'avg',
          pct: s.yoy.avgDistDeltaPct,
        });
      } else if (s.yoy.distanceDeltaPct !== null && s.yoy.distanceDeltaPct <= -15) {
        letdownCandidates.push({
          score: Math.abs(s.yoy.distanceDeltaPct) * 0.85,
          sport: s,
          kind: 'total',
          pct: s.yoy.distanceDeltaPct,
        });
      }
    }
    letdownCandidates.sort((a, b) => b.score - a.score);
    if (letdownCandidates.length > 0) {
      const top = letdownCandidates[0];
      const s = top.sport;
      const pctTxt = `${Math.round(top.pct)}%`;
      if (top.kind === 'longest') {
        eggs.push({
          id: 'yoy-letdown',
          tag: `VS ${prevYear}`,
          title: `The Great ${s.name} Shrinkage`,
          stat: `${pctTxt} longest session`,
          punchline: `Your longest ${s.name.toLowerCase()} went from ${formatDistance(s.yoy.prevLongestDistKm, unitSystem, s.key)} in ${prevYear} to ${formatDistance(s.longestSession?.distanceKm || 0, unitSystem, s.key)} in ${year}.`,
          brutalPunchline: `Cut your longest ${s.name.toLowerCase()} in half (${pctTxt}). Calling it "strategic tapering" won't fool the CSV.`,
          accent: '#ee8a8a',
          priority: 90,
        });
      } else if (top.kind === 'avg') {
        eggs.push({
          id: 'yoy-letdown',
          tag: `VS ${prevYear}`,
          title: `Bite-Sized ${s.name} Era`,
          stat: `${pctTxt} avg distance`,
          punchline: `Average ${s.name.toLowerCase()} shrunk from ${formatDistance(s.yoy.prevAvgDistanceKm, unitSystem, s.key)} (${prevYear}) to ${formatDistance(s.avgDistanceKm, unitSystem, s.key)} (${year}).`,
          brutalPunchline: `More uploads, ${pctTxt} shorter each. We respect the Strava-title optimization.`,
          accent: '#ee8a8a',
          priority: 88,
        });
      } else {
        eggs.push({
          id: 'yoy-letdown',
          tag: `VS ${prevYear}`,
          title: `${s.name} Off-Season`,
          stat: `${pctTxt} total volume`,
          punchline: `${s.name} distance dipped from ${formatDistance(s.yoy.prevDistanceKm, unitSystem, s.key)} in ${prevYear} to ${formatDistance(s.distanceKm, unitSystem, s.key)}.`,
          brutalPunchline: `Down ${pctTxt} vs ${prevYear}. Your shoes sent a welfare check.`,
          accent: '#ee8a8a',
          priority: 86,
        });
      }
    }
  }

  // 5. Ghosted Sport (had >= 2 sessions in prevYear, 0 in year — skip for partial years)
  const ghosted = (!isPartialYear && hasComparableYoy)
    ? droppedSports.filter((d) => d.prevSessions >= 2)[0]
    : null;
  if (ghosted) {
    eggs.push({
      id: 'ghosted-sport',
      tag: 'MISSING IN ACTION',
      title: `We Miss Your ${ghosted.name}`,
      stat: `${ghosted.prevSessions} → 0 sessions`,
      punchline: `You logged ${ghosted.prevSessions} ${ghosted.name.toLowerCase()} workouts in ${prevYear} and exactly zero in ${year}.`,
      brutalPunchline: `Zero ${ghosted.name.toLowerCase()} workouts. Officially on a milk carton.`,
      accent: '#c9b8a3',
      priority: 84,
    });
  }

  // 6. Almond Deficit (shortest activity < 120s OR calories <= 15)
  const tiny = activities
    .filter((a) => (a.timeSec > 0 && a.timeSec < 120) || (a.calories > 0 && a.calories <= 15))
    .sort((a, b) => (a.calories - b.calories) || (a.timeSec - b.timeSec))[0];
  if (tiny) {
    const almonds = Math.max(0.05, tiny.calories / 7).toFixed(tiny.calories < 7 ? 2 : 1);
    eggs.push({
      id: 'almond-deficit',
      tag: 'MICRO-WORKOUT',
      title: 'The Almond Deficit',
      stat: `${formatDuration(tiny.timeSec)} · ${Math.round(tiny.calories)} kcal`,
      punchline: `"${tiny.title}" burned ${Math.round(tiny.calories)} kcal — roughly ${almonds} almonds worth of heroics.`,
      brutalPunchline: `${formatDuration(tiny.timeSec)} and ${Math.round(tiny.calories)} kcal. You spent longer finding your watch strap.`,
      accent: '#e1ad57',
      priority: 82,
    });
  }

  // 7. Bike Slower Than Bolt
  const cycling = sports.find((s) => s.key === 'cycling');
  if (cycling && cycling.bestCredibleSpeedKmh !== null && cycling.bestCredibleSpeedKmh < USAIN_BOLT_KMH) {
    eggs.push({
      id: 'bike-slower-than-bolt',
      tag: 'GRAVITY CHECK',
      title: 'Slower Than Bolt on Foot',
      stat: `${formatSpeed(cycling.bestCredibleSpeedKmh, unitSystem)} vs ${formatSpeed(USAIN_BOLT_KMH, unitSystem)}`,
      punchline: `Your top cycling speed was ${formatSpeed(cycling.bestCredibleSpeedKmh, unitSystem)} — Bolt runs faster than that in shoes.`,
      brutalPunchline: `Brought a whole bicycle and still lost to a guy on foot by ${formatSpeed(USAIN_BOLT_KMH - cycling.bestCredibleSpeedKmh, unitSystem)}.`,
      accent: '#e1ad57',
      priority: 78,
    });
  }

  // 8. Garmin Zero Aerobic TE Club
  const zeroTeActs = activities.filter((a) => a.aerobicTe !== null && a.aerobicTe === 0);
  if (zeroTeActs.length >= 2) {
    eggs.push({
      id: 'zero-te',
      tag: 'GARMIN SHADE',
      title: 'The 0.0 Aerobic TE Club',
      stat: `${zeroTeActs.length} workouts rated 0.0`,
      punchline: `Garmin scored ${zeroTeActs.length} sessions at 0.0 Aerobic Training Effect — basically "nice try, buddy."`,
      brutalPunchline: `${zeroTeActs.length} workouts officially classified by your watch as "mildly existing."`,
      accent: '#afaaa2',
      priority: 74,
    });
  }

  // 9. Couch Hibernation (longest gap >= 14 days; only count zero months inside covered span of full years)
  const coveredSpanMonths = Math.max(0, lastMonth - firstMonth + 1);
  let zeroMonthsInSpan = 0;
  for (let m = Math.max(1, firstMonth); m <= Math.min(12, lastMonth); m++) {
    if (monthlyCounts[m - 1] === 0) zeroMonthsInSpan++;
  }
  if (streaks.longestDroughtDays >= 14) {
    const rangeTxt = streaks.longestDroughtRange
      ? `${formatShortDate(streaks.longestDroughtRange[0])} – ${formatShortDate(streaks.longestDroughtRange[1])}`
      : '';
    eggs.push({
      id: 'couch-hibernation',
      tag: 'RECOVERY ARC',
      title: 'Strategic Couch Hibernation',
      stat: `${streaks.longestDroughtDays} quiet days`,
      punchline: `Longest break between workouts: ${streaks.longestDroughtDays} days${rangeTxt ? ` (${rangeTxt})` : ''}.`,
      brutalPunchline: `${streaks.longestDroughtDays} straight days off. Your Garmin asked if you'd moved to another wrist.`,
      accent: '#b39ddb',
      priority: 70,
    });
  } else if (!isPartialYear && coveredSpanMonths >= 6 && zeroMonthsInSpan >= 2) {
    eggs.push({
      id: 'couch-hibernation',
      tag: 'SEASONAL MODE',
      title: 'Selective Attendance Award',
      stat: `${zeroMonthsInSpan} zero-activity months`,
      punchline: `Took ${zeroMonthsInSpan} entire months completely off the grid.`,
      brutalPunchline: `${zeroMonthsInSpan} empty months. Call it "periodization" and nobody will check.`,
      accent: '#b39ddb',
      priority: 68,
    });
  }

  // 10. Bear Chase Heart Rate
  if (maxHr !== null && maxHr >= 190) {
    eggs.push({
      id: 'bear-chase-hr',
      tag: 'CARDIAC DRAMA',
      title: 'Did a Bear Chase You?',
      stat: `${Math.round(maxHr)} bpm peak HR`,
      punchline: `Heart rate spiked to ${Math.round(maxHr)} bpm during "${maxHrActivity?.title || 'a session'}".`,
      brutalPunchline: `${Math.round(maxHr)} bpm. Your watch was ready to draft your last will and testament.`,
      accent: '#ee8a8a',
      priority: 66,
    });
  }

  // 11. New Year Resolution Cliff
  const activeMonths = monthlyCounts.filter((c) => c > 0).length;
  const janFeb = monthlyCounts[0] + monthlyCounts[1];
  if (activeMonths >= 6 && activities.length >= 10 && janFeb / activities.length >= 0.4) {
    const pct = Math.round((janFeb / activities.length) * 100);
    eggs.push({
      id: 'resolution-cliff',
      tag: 'JANUARY ENERGY',
      title: 'New Year Resolution Cliff',
      stat: `${pct}% done by Feb 28`,
      punchline: `Packed ${pct}% of the entire year's workouts into Jan & Feb, then chilled.`,
      brutalPunchline: `Peak motivation expired on March 1st. Classic franchise reboot.`,
      accent: '#e1ad57',
      priority: 64,
    });
  }

  // 12. Fallback if fewer than 2 letdowns fired
  if (eggs.length < 2) {
    eggs.push({
      id: 'suspiciously-consistent',
      tag: 'ERROR 404: EXCUSES',
      title: 'Suspiciously Consistent',
      stat: `${streaks.activeDays} active days`,
      punchline: `We tried really hard to roast ${year}, but your CSV was annoyingly disciplined.`,
      brutalPunchline: `Only minor letdowns detected. Go rest before you make everyone else look bad.`,
      accent: '#58baa0',
      priority: 10,
    });
  }

  eggs.sort((a, b) => b.priority - a.priority);
  return eggs;
}

function summarizeComparisonBaseline(acts, refIso) {
  const bySport = new Map();
  let totalDistanceKm = 0;
  let totalMovingSec = 0;
  let totalCalories = 0;
  for (const a of acts) {
    totalDistanceKm += a.distanceKm;
    totalMovingSec += a.movingSec;
    totalCalories += a.calories;
    if (!bySport.has(a.sportKey)) bySport.set(a.sportKey, []);
    bySport.get(a.sportKey).push(a);
  }
  const sports = Array.from(bySport.entries()).map(([key, sportActs]) =>
    aggregateSport(key, sportActs, acts.length, refIso),
  );
  return {
    totalSessions: acts.length,
    totalDistanceKm,
    totalMovingSec,
    totalCalories,
    sports,
  };
}

function summarizeYear(year, yearActivities, prevYear, prevYearSummary, prevYearActivities, unitSystem) {
  const activities = [...yearActivities].sort((a, b) => a.timestamp - b.timestamp);
  const totalSessions = activities.length;
  const firstDate = activities[0]?.isoDate ?? null;
  const lastDate = activities[activities.length - 1]?.isoDate ?? null;
  const firstMonth = activities[0]?.month ?? 1;
  const firstDay = activities[0]?.day ?? 1;
  const lastMonth = activities[activities.length - 1]?.month ?? 12;
  const lastDay = activities[activities.length - 1]?.day ?? 31;
  const isPartialYear = firstMonth > 2 || lastMonth < 11;
  const coverageLabel = isPartialYear
    ? `${MONTH_NAMES[firstMonth - 1]}–${MONTH_NAMES[lastMonth - 1]} ${year}`
    : `${year}`;

  const yearEndRefIso = lastDate || `${year}-12-31`;

  // When the current year is partial and a previous year exists, filter the baseline
  // to the matching calendar window (YTD) so Jan-Mar isn't compared to a full 12 months.
  let comparisonBaseline = prevYearSummary;
  let currentYearCoverageNote = null;
  let hasComparableYoy = Boolean(prevYearSummary);
  if (isPartialYear && prevYearSummary) {
    const startKey = firstMonth * 100 + firstDay;
    const endKey = lastMonth * 100 + lastDay;
    const matchedPrevActs = (prevYearActivities || []).filter((a) => {
      const md = a.month * 100 + a.day;
      return md >= startKey && md <= endKey;
    });
    if (matchedPrevActs.length > 0) {
      comparisonBaseline = summarizeComparisonBaseline(matchedPrevActs, `${prevYear}-12-31`);
      hasComparableYoy = true;
      currentYearCoverageNote = `YTD matched: ${coverageLabel} vs same dates in ${prevYear} (${matchedPrevActs.length} workouts)`;
    } else {
      comparisonBaseline = null;
      hasComparableYoy = false;
      currentYearCoverageNote = `Partial year (${coverageLabel}) — not full-year comparable to ${prevYear}`;
    }
  }

  // Monthly breakdown
  const monthlyCounts = new Array(12).fill(0);
  const monthlyMinutes = new Array(12).fill(0);
  const timeOfDayBuckets = { morning: 0, midday: 0, evening: 0, night: 0 };

  let totalDistanceKm = 0;
  let totalMovingSec = 0;
  let totalElapsedSec = 0;
  let totalIdleSec = 0;
  let totalCalories = 0;
  let totalAscentM = 0;
  let totalSteps = 0;
  let maxHr = null;
  let maxHrActivity = null;
  let teSum = 0;
  let teCount = 0;

  const bySportMap = new Map();
  for (const a of activities) {
    monthlyCounts[a.month - 1]++;
    monthlyMinutes[a.month - 1] += a.movingSec / 60;

    if (a.hour >= 5 && a.hour < 11) timeOfDayBuckets.morning++;
    else if (a.hour >= 11 && a.hour < 16) timeOfDayBuckets.midday++;
    else if (a.hour >= 16 && a.hour < 21) timeOfDayBuckets.evening++;
    else timeOfDayBuckets.night++;

    totalDistanceKm += a.distanceKm;
    totalMovingSec += a.movingSec;
    totalElapsedSec += a.elapsedSec;
    totalIdleSec += a.idleSec;
    totalCalories += a.calories;
    totalAscentM += a.ascentM;
    totalSteps += a.steps || 0;
    if (a.maxHr !== null && (maxHr === null || a.maxHr > maxHr)) {
      maxHr = a.maxHr;
      maxHrActivity = a;
    }
    if (a.aerobicTe !== null) {
      teSum += a.aerobicTe;
      teCount++;
    }
    if (!bySportMap.has(a.sportKey)) bySportMap.set(a.sportKey, []);
    bySportMap.get(a.sportKey).push(a);
  }

  let busiestMonthIdx = 0;
  for (let m = 1; m < 12; m++) {
    if (monthlyCounts[m] > monthlyCounts[busiestMonthIdx]) busiestMonthIdx = m;
  }

  const prevSportsMap = comparisonBaseline
    ? new Map(comparisonBaseline.sports.map((s) => [s.key, s]))
    : null;

  const sports = Array.from(bySportMap.entries())
    .map(([key, acts]) => aggregateSport(key, acts, totalSessions, yearEndRefIso))
    .sort((a, b) => (b.sessions - a.sessions) || (b.movingSec - a.movingSec));

  // Attach YoY deltas + volume dot arrays per sport
  for (const s of sports) {
    const prev = prevSportsMap?.get(s.key) ?? null;
    if (!prevYear) {
      s.yoy = { status: 'no_prev_year' };
    } else if (!hasComparableYoy) {
      s.yoy = { status: 'partial_year' };
    } else if (!prev) {
      s.yoy = { status: 'new_sport' };
    } else {
      s.yoy = {
        status: 'compared',
        sessionsDeltaPct: pctDelta(s.sessions, prev.sessions),
        distanceDeltaPct: pctDelta(s.distanceKm, prev.distanceKm),
        movingTimeDeltaPct: pctDelta(s.movingSec, prev.movingSec),
        avgSpeedDeltaPct: pctDelta(s.avgSpeedKmh, prev.avgSpeedKmh),
        longestDistDeltaPct: pctDelta(s.longestSession?.distanceKm || 0, prev.longestSession?.distanceKm || 0),
        avgDistDeltaPct: pctDelta(s.avgDistanceKm, prev.avgDistanceKm),
        prevSessions: prev.sessions,
        prevDistanceKm: prev.distanceKm,
        prevDistanceMeters: prev.distanceMeters,
        prevMovingSec: prev.movingSec,
        prevAvgSpeedKmh: prev.avgSpeedKmh,
        prevAvgPaceSec: prev.avgPaceSec,
        prevLongestDistKm: prev.longestSession?.distanceKm || 0,
        prevAvgDistanceKm: prev.avgDistanceKm,
      };
    }

    const prevMetric =
      prev && s.key === 'swimming'
        ? prev.distanceMeters
        : prev && s.distanceKm > 0.5
          ? prev.distanceKm
          : prev
            ? prev.movingSec
            : null;
    s.volumeDots = buildVolumeDots(s.key, s.distanceKm, s.distanceMeters, s.movingSec, prevMetric, unitSystem);
  }

  // Dropped sports from comparisonBaseline
  const droppedSports = [];
  if (comparisonBaseline) {
    const currKeys = new Set(sports.map((s) => s.key));
    for (const prevS of comparisonBaseline.sports) {
      if (!currKeys.has(prevS.key)) {
        droppedSports.push({
          key: prevS.key,
          name: prevS.name,
          accent: prevS.accent,
          prevSessions: prevS.sessions,
          prevDistanceKm: prevS.distanceKm,
        });
      }
    }
  }

  const streaks = computeStreaksAndDroughts(activities);
  const timePersona = pickTimePersona(timeOfDayBuckets);
  const speedComparison = buildSpeedComparison(sports, prevSportsMap, unitSystem);
  const persona = buildPersona(sports, timePersona, speedComparison, totalSessions);

  // "One Dot = One Metric" core visuals
  const sessionDots = activities.map((a) => ({
    id: a.id,
    date: a.isoDate,
    month: a.month,
    title: a.title,
    sportKey: a.sportKey,
    sportName: a.sportName,
    color: a.sportAccent,
    colorLight: a.sportAccentLight,
    detail: `${formatShortDate(a.isoDate)} · ${a.sportName} · ${formatDuration(a.movingSec, { compact: true })}`,
  }));

  const activeDaySet = new Set(activities.map((a) => a.isoDate));
  const activeDayDots = Array.from({ length: 12 }, (_, mIdx) => {
    const month = mIdx + 1;
    const daysInMonth = new Date(year, month, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, dIdx) => {
      const day = dIdx + 1;
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return { iso, active: activeDaySet.has(iso) };
    });
  });

  const calorieDots = buildCalorieDots(totalCalories);

  const easterEggs = detectEasterEggs({
    year,
    prevYear,
    activities,
    sports,
    droppedSports,
    streaks,
    monthlyCounts,
    maxHr,
    maxHrActivity,
    unitSystem,
    isPartialYear,
    firstMonth,
    lastMonth,
    hasComparableYoy,
  });

  const overallYoy = comparisonBaseline
    ? {
        prevYear,
        prevCoverageLabel: isPartialYear ? `${MONTH_NAMES[firstMonth - 1]}–${MONTH_NAMES[lastMonth - 1]} ${prevYear}` : prevYearSummary.coverageLabel,
        prevIsPartialYear: isPartialYear ? false : prevYearSummary.isPartialYear,
        sessionsDeltaPct: pctDelta(totalSessions, comparisonBaseline.totalSessions),
        distanceDeltaPct: pctDelta(totalDistanceKm, comparisonBaseline.totalDistanceKm),
        movingTimeDeltaPct: pctDelta(totalMovingSec, comparisonBaseline.totalMovingSec),
        caloriesDeltaPct: pctDelta(totalCalories, comparisonBaseline.totalCalories),
        prevSessions: comparisonBaseline.totalSessions,
        prevDistanceKm: comparisonBaseline.totalDistanceKm,
        prevMovingSec: comparisonBaseline.totalMovingSec,
        prevCalories: comparisonBaseline.totalCalories,
      }
    : null;

  return {
    year,
    prevYear,
    hasComparison: hasComparableYoy,
    currentYearCoverageNote,
    prevYearCoverageNote:
      !isPartialYear && prevYearSummary && prevYearSummary.isPartialYear
        ? `Partial baseline: ${prevYearSummary.coverageLabel} (${prevYearSummary.totalSessions} workouts)`
        : null,
    coverageLabel,
    isPartialYear,
    firstDate,
    lastDate,
    firstMonth,
    lastMonth,
    activeMonthsCount: monthlyCounts.filter((c) => c > 0).length,
    totalSessions,
    activeDays: streaks.activeDays,
    totalDistanceKm,
    totalMovingSec,
    totalElapsedSec,
    totalIdleSec,
    idleRatio: totalElapsedSec > 0 ? totalIdleSec / totalElapsedSec : 0,
    totalCalories,
    totalAscentM,
    totalSteps,
    maxHr,
    maxHrActivity,
    avgAerobicTe: teCount > 0 ? teSum / teCount : 0,
    longestStreakDays: streaks.longestStreakDays,
    longestStreakRange: streaks.longestStreakRange,
    longestDroughtDays: streaks.longestDroughtDays,
    longestDroughtRange: streaks.longestDroughtRange,
    monthlyCounts,
    monthlyMinutes,
    busiestMonth: {
      index: busiestMonthIdx,
      name: MONTH_FULL[busiestMonthIdx],
      shortName: MONTH_NAMES[busiestMonthIdx],
      count: monthlyCounts[busiestMonthIdx],
    },
    quietMonths: monthlyCounts
      .map((count, idx) => ({ idx, name: MONTH_NAMES[idx], count }))
      .filter((m) => m.count === 0),
    timeOfDayBuckets,
    timePersona,
    persona,
    sports,
    droppedSports,
    overallYoy,
    sessionDots,
    activeDayDots,
    calorieDots,
    speedComparison,
    easterEggs,
    unitSystem,
  };
}

/**
 * Partition parsed Garmin data by year and compute summaries + YoY comparisons.
 * @param {ReturnType<import('./csv-parser.js').parseGarminCsv>} parsed
 * @param {{ unitSystem?: 'metric' | 'imperial' }} [options]
 */
export function analyzeGarminData(parsed, options = {}) {
  const unitSystem = options.unitSystem || parsed.unitSystem || 'metric';
  const byYear = new Map();

  for (const a of parsed.activities) {
    if (!byYear.has(a.year)) byYear.set(a.year, []);
    byYear.get(a.year).push(a);
  }

  const yearsAsc = Array.from(byYear.keys()).sort((a, b) => a - b);
  const summariesByYear = {};

  let prevYear = null;
  let prevSummary = null;
  let prevActs = null;
  for (const y of yearsAsc) {
    const acts = byYear.get(y);
    const summary = summarizeYear(y, acts, prevYear, prevSummary, prevActs, unitSystem);
    summariesByYear[y] = summary;
    prevYear = y;
    prevSummary = summary;
    prevActs = acts;
  }

  const years = [...yearsAsc].sort((a, b) => b - a);

  return {
    years,
    summariesByYear,
    totalActivities: parsed.activities.length,
    unitSystem,
    dateRange: parsed.activities.length
      ? {
          first: parsed.activities[0].isoDate,
          last: parsed.activities[parsed.activities.length - 1].isoDate,
        }
      : null,
  };
}

/**
 * Pick the best default year to show first.
 * Avoid landing on a tiny Jan–Oct partial new year when the previous year exists.
 */
export function pickDefaultYear(analysis) {
  if (!analysis || !Array.isArray(analysis.years) || analysis.years.length === 0) {
    return null;
  }
  if (analysis.years.length === 1) {
    return analysis.years[0];
  }
  const newestYear = analysis.years[0];
  const newest = analysis.summariesByYear?.[newestYear];
  if (newest && newest.isPartialYear && newest.lastMonth < 11) {
    return analysis.years[1];
  }
  return newestYear;
}
