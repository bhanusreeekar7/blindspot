export interface DailyHabitLog {
  workout: boolean;
  cleanScan: boolean;
  restDay?: boolean;
}

export type HabitCalendar = Record<string, DailyHabitLog>; // YYYY-MM-DD -> log

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isDayActive(log?: DailyHabitLog): boolean {
  return Boolean(log && (log.workout || log.cleanScan || log.restDay));
}

export interface StreakStats {
  currentStreak: number;
  bestStreak: number;
  todayKey: string;
  today: DailyHabitLog;
  last7Days: Array<{
    dateKey: string;
    weekday: string;
    dayNum: number;
    isToday: boolean;
    log: DailyHabitLog;
    active: boolean;
  }>;
}

export function computeStreakStats(calendar: HabitCalendar): StreakStats {
  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const today: DailyHabitLog = calendar[todayKey] ?? {
    workout: false,
    cleanScan: false,
  };

  // Build 7-day rolling strip ending today
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const last7Days: StreakStats["last7Days"] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(now);
    d.setDate(now.getDate() - offset);
    const key = getLocalDateKey(d);
    const log = calendar[key] ?? { workout: false, cleanScan: false };
    last7Days.push({
      dateKey: key,
      weekday: weekdays[d.getDay()],
      dayNum: d.getDate(),
      isToday: offset === 0,
      log,
      active: isDayActive(log),
    });
  }

  // Current streak: count backwards from today (or yesterday if today not logged yet)
  let currentStreak = 0;
  const startOffset = isDayActive(calendar[todayKey]) ? 0 : 1;
  for (let offset = startOffset; offset < 365; offset -= -1) {
    const d = new Date(now);
    d.setDate(now.getDate() - offset);
    const key = getLocalDateKey(d);
    if (isDayActive(calendar[key])) {
      currentStreak += 1;
    } else {
      break;
    }
  }

  // Best streak across recorded dates
  const activeKeys = Object.keys(calendar)
    .filter((k) => isDayActive(calendar[k]))
    .sort();
  let bestStreak = currentStreak;
  let running = 0;
  let prevTime: number | null = null;

  for (const key of activeKeys) {
    const t = new Date(`${key}T00:00:00`).getTime();
    if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevTime = t;
  }

  return {
    currentStreak,
    bestStreak,
    todayKey,
    today,
    last7Days,
  };
}
