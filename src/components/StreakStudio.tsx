"use client";

import {
  Check,
  Flame,
  Moon,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { computeStreakStats, type HabitCalendar } from "@/lib/streak";
import { analyzeWorkoutSession } from "@/lib/workout-engine";
import type {
  FoodScanResult,
  HealthGoal,
  MuscleGroup,
  SupportedLanguage,
  WorkoutSet,
} from "@/types/app";

interface StreakStudioProps {
  goal: HealthGoal;
  language: SupportedLanguage;
  scans: FoodScanResult[];
  sets: WorkoutSet[];
  habitCalendar: HabitCalendar;
  onChangeGoal: (goal: HealthGoal) => void;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onToggleRestDay: () => void;
  onSelectScan: (scan: FoodScanResult) => void;
  onRemoveSet: (setId: string) => void;
  onOpenSamvaad: () => void;
}

const LANGUAGES: Array<{ id: SupportedLanguage; label: string; native: string }> = [
  { id: "en-IN", label: "English", native: "English" },
  { id: "te-IN", label: "Telugu", native: "తెలుగు" },
  { id: "hi-IN", label: "Hindi", native: "हिन्दी" },
  { id: "kn-IN", label: "Kannada", native: "ಕನ್ನಡ" },
  { id: "ta-IN", label: "Tamil", native: "தமிழ்" },
];

const GOALS: Array<{ id: HealthGoal; label: string; detail: string }> = [
  { id: "gym_cut", label: "Fat loss", detail: "Strict on sugar, oils, and calorie density" },
  { id: "muscle_gain", label: "Muscle gain", detail: "Prioritizes clean protein per calorie" },
  { id: "diabetic_parent", label: "Low sugar", detail: "Flags maltodextrin, syrups, and glycemic spikes" },
  { id: "clean_daily", label: "Clean daily", detail: "Balanced check on FSSAI additives and sodium" },
];

const GROUP_LABELS: Array<{ key: MuscleGroup; label: string }> = [
  { key: "push", label: "Push" },
  { key: "pull", label: "Pull" },
  { key: "legs", label: "Legs" },
  { key: "core", label: "Core" },
  { key: "cardio", label: "Cardio" },
];

export function StreakStudio({
  goal,
  language,
  scans,
  sets,
  habitCalendar,
  onChangeGoal,
  onChangeLanguage,
  onToggleRestDay,
  onSelectScan,
  onRemoveSet,
  onOpenSamvaad,
}: StreakStudioProps) {
  const streak = computeStreakStats(habitCalendar);
  const workoutSummary = analyzeWorkoutSession(sets);

  const sugarDodgedG = scans.reduce((acc, scan) => {
    if (
      (scan.decision === "skipped" || scan.decision === "swapped") &&
      scan.sugarGramsUsed !== null
    ) {
      return acc + scan.sugarGramsUsed;
    }
    return acc;
  }, 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-6 items-start">
      {/* LEFT COLUMN: STREAK CALENDAR, IMPACT METRICS & TRAINING LOG */}
      <div className="space-y-6 min-w-0">
        {/* Daily Consistency & 7-Day Strip */}
        <section className="rounded-[24px] bg-[var(--color-bg-surface)] p-6 shadow-surface space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-[var(--color-text-muted)]">
                Daily gym &amp; clean-eating streak
              </div>
              <div className="mt-1.5 flex items-baseline gap-3">
                <span className="font-mono text-4xl font-medium leading-[1.05] tabular-nums text-[var(--color-text-primary)]">
                  {streak.currentStreak}
                </span>
                <span className="text-sm text-[var(--color-text-secondary)]">
                  {streak.currentStreak === 1 ? "day active" : "days active"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-[12px] bg-[var(--color-bg-page)] px-3.5 py-2">
              <Flame
                className="h-4 w-4 text-[var(--color-accent-text)]"
                strokeWidth={1.75}
              />
              <span className="text-xs text-[var(--color-text-secondary)]">
                Best streak:{" "}
                <strong className="font-mono font-medium tabular-nums text-[var(--color-text-primary)]">
                  {streak.bestStreak}d
                </strong>
              </span>
            </div>
          </div>

          {/* 7-Day Rolling Strip */}
          <div className="grid grid-cols-7 gap-2" role="list" aria-label="Last seven days">
            {streak.last7Days.map((day) => {
              const statusLabel = day.log.restDay
                ? "Rest day"
                : day.active
                  ? "Completed"
                  : "Not logged";
              return (
                <div
                  key={day.dateKey}
                  role="listitem"
                  aria-label={`${day.weekday} ${day.dayNum}: ${statusLabel}`}
                  className={`flex flex-col items-center rounded-[12px] px-1.5 py-2.5 text-center ${
                    day.active
                      ? "bg-[var(--color-accent-soft)] text-[var(--color-accent-text)]"
                      : day.isToday
                        ? "border border-[var(--color-border-selected)] bg-[var(--color-bg-page)] text-[var(--color-text-primary)]"
                        : "bg-[var(--color-bg-page)] text-[var(--color-text-muted)]"
                  }`}
                >
                  <span className="text-xs font-medium">{day.weekday}</span>
                  <span className="mt-1 font-mono text-sm font-medium tabular-nums">
                    {day.dayNum}
                  </span>
                  <span className="mt-1.5 flex h-5 w-5 items-center justify-center rounded-full">
                    {day.log.restDay ? (
                      <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    ) : day.active ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
                    ) : (
                      <span className="text-xs" aria-hidden="true">
                        –
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Today's Checklist + Recovery Rest Day */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-medium ${
                  streak.today.workout
                    ? "bg-[var(--color-status-positive-bg)] text-[var(--color-status-positive)]"
                    : "bg-[var(--color-bg-page)] text-[var(--color-text-muted)]"
                }`}
              >
                {streak.today.workout && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                Workout logged
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-medium ${
                  streak.today.cleanScan
                    ? "bg-[var(--color-status-positive-bg)] text-[var(--color-status-positive)]"
                    : "bg-[var(--color-bg-page)] text-[var(--color-text-muted)]"
                }`}
              >
                {streak.today.cleanScan && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                Clean food check
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleRestDay}
              className={`btn-press inline-flex h-9 items-center gap-1.5 rounded-[10px] ps-3 pe-3.5 text-xs font-medium cursor-pointer ${
                streak.today.restDay
                  ? "bg-[var(--color-bg-ink)] text-[var(--color-text-on-ink)]"
                  : "border border-[var(--color-border-input)] bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
              }`}
            >
              <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {streak.today.restDay ? "Recovery day logged" : "Log recovery rest day"}
            </button>
          </div>
        </section>

        {/* Clean Impact Telemetry Row */}
        <div className="grid grid-cols-3 gap-4">
          <div className="rounded-[20px] bg-[var(--color-bg-surface)] p-5 shadow-surface">
            <div className="text-xs text-[var(--color-text-muted)]">Sugar dodged</div>
            <div className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[var(--color-text-primary)]">
              {Math.round(sugarDodgedG)} g
            </div>
            <div className="mt-1 text-xs text-[var(--color-text-muted)]">
              Skipped or swapped
            </div>
          </div>

          <div className="rounded-[20px] bg-[var(--color-bg-surface)] p-5 shadow-surface">
            <div className="text-xs text-[var(--color-text-muted)]">Volume lifted</div>
            <div className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[var(--color-text-primary)]">
              {workoutSummary.totalVolumeKg.toLocaleString("en-IN")} kg
            </div>
            <div className="mt-1 text-xs tabular-nums text-[var(--color-text-muted)]">
              {workoutSummary.estCaloriesBurned} kcal est.
            </div>
          </div>

          <div className="rounded-[20px] bg-[var(--color-bg-surface)] p-5 shadow-surface">
            <div className="text-xs text-[var(--color-text-muted)]">Working sets</div>
            <div className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[var(--color-text-primary)]">
              {workoutSummary.totalSets}
            </div>
            <div className="mt-1 text-xs text-[var(--color-text-muted)]">
              Camera &amp; voice logs
            </div>
          </div>
        </div>

        {/* Muscle Split Balance + Logged Sets */}
        <section className="rounded-[24px] bg-[var(--color-bg-surface)] p-6 shadow-surface space-y-5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
              Today’s training log
            </h3>
            <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
              {sets.length} {sets.length === 1 ? "set" : "sets"}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {GROUP_LABELS.map((grp) => {
              const count = workoutSummary.byGroup[grp.key] ?? 0;
              return (
                <div
                  key={grp.key}
                  className="rounded-[10px] bg-[var(--color-bg-page)] px-2.5 py-2 text-center"
                >
                  <div className="text-xs text-[var(--color-text-muted)]">{grp.label}</div>
                  <div className="mt-0.5 font-mono text-base font-medium tabular-nums text-[var(--color-text-primary)]">
                    {count}
                  </div>
                </div>
              );
            })}
          </div>

          {sets.length === 0 ? (
            <p className="text-sm leading-[1.5] text-[var(--color-text-secondary)]">
              No sets recorded yet today. Run a live camera set or log a weighted lift by voice in the Form Coach tab.
            </p>
          ) : (
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {sets.map((s) => (
                <div
                  key={s.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--color-text-primary)]">
                      {s.exercise}
                    </div>
                    <div className="mt-0.5 font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
                      {s.weightKg > 0 ? `${s.weightKg} kg × ${s.reps} reps` : `${s.reps} reps / sec`}
                      {s.rpe ? ` · RPE ${s.rpe}` : ""}
                    </div>
                    {s.painNote && (
                      <div className="mt-1 text-xs text-[var(--color-status-negative)]">
                        {s.painNote}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveSet(s.id)}
                    aria-label={`Remove ${s.exercise}`}
                    className="btn-press flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-raised)] hover:text-[var(--color-status-negative)] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* RIGHT COLUMN: LANGUAGE, GOAL, RECENT SCANS & SAMVAAD */}
      <div className="space-y-6 min-w-0">
        {/* Voice Language & Training Goal */}
        <section className="rounded-[24px] bg-[var(--color-bg-surface)] p-6 shadow-surface space-y-5">
          <div>
            <h3 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
              Voice language
            </h3>
            <p className="mt-1 text-xs leading-[1.5] text-[var(--color-text-muted)]">
              Applies to live form cues, hands-free set logging, and food verdicts.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {LANGUAGES.map((lang) => {
                const selected = language === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => onChangeLanguage(lang.id)}
                    className={`btn-press h-9 rounded-[10px] px-3 text-xs font-medium cursor-pointer ${
                      selected
                        ? "bg-[var(--color-bg-ink)] text-[var(--color-text-on-ink)]"
                        : "bg-[var(--color-bg-raised)] text-[var(--color-text-primary)]"
                    }`}
                  >
                    {lang.native}
                    {lang.native !== lang.label ? ` · ${lang.label}` : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[var(--color-border-subtle)] pt-5">
            <h3 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
              Nutrition goal
            </h3>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {GOALS.map((g) => {
                const selected = goal === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onChangeGoal(g.id)}
                    className={`btn-press rounded-[12px] p-3 text-start cursor-pointer ${
                      selected
                        ? "border border-[var(--color-border-selected)] bg-[var(--color-bg-page)]"
                        : "border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] hover:bg-[var(--color-bg-page)]"
                    }`}
                  >
                    <div className="text-sm font-medium text-[var(--color-text-primary)]">
                      {g.label}
                    </div>
                    <div className="mt-0.5 text-xs leading-[1.45] text-[var(--color-text-muted)]">
                      {g.detail}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Recent Food Scans */}
        <section className="rounded-[24px] bg-[var(--color-bg-surface)] p-6 shadow-surface space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
              Recent food checks
            </h3>
            <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
              {scans.length}
            </span>
          </div>

          {scans.length === 0 ? (
            <p className="text-sm leading-[1.5] text-[var(--color-text-secondary)]">
              Scanned products and nutrition searches appear here so you can revisit verdicts or log skips.
            </p>
          ) : (
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {scans.slice(0, 6).map((scan) => (
                <button
                  key={scan.id}
                  type="button"
                  onClick={() => onSelectScan(scan)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-start first:pt-0 last:pb-0 hover:opacity-80 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                      {scan.productName}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                      {scan.sugarGramsUsed !== null
                        ? `${scan.sugarGramsUsed} g sugar`
                        : "Sugar unread"}
                      {scan.decision ? ` · ${scan.decision}` : ""}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-sm font-medium tabular-nums ${
                      scan.verdict === "clean"
                        ? "text-[var(--color-status-positive)]"
                        : scan.verdict === "avoid"
                          ? "text-[var(--color-status-negative)]"
                          : "text-[var(--color-status-caution)]"
                    }`}
                  >
                    {scan.score !== null ? scan.score : "—"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Samvaad Voice Agent Integration */}
        <section className="rounded-[24px] bg-[var(--color-bg-surface)] p-6 shadow-surface flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Voice agent integration
            </h3>
            <p className="mt-1 text-xs leading-[1.5] text-[var(--color-text-muted)]">
              Inspect Samvaad HTTPS tool schemas and test live SSE state sync.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSamvaad}
            className="btn-press inline-flex h-10 shrink-0 items-center gap-2 rounded-[10px] border border-[var(--color-border-input)] bg-[var(--color-bg-surface)] ps-3 pe-3.5 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
            Open settings
          </button>
        </section>
      </div>
    </div>
  );
}
