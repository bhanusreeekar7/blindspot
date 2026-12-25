"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDown,
  Camera,
  Flame,
  ScanLine,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LiveFormCoach } from "@/components/LiveFormCoach";
import { FoodScannerStudio } from "@/components/FoodScannerStudio";
import { StreakStudio } from "@/components/StreakStudio";
import { SamvaadDrawer } from "@/components/SamvaadDrawer";
import {
  computeStreakStats,
  getLocalDateKey,
  type HabitCalendar,
} from "@/lib/streak";
import type {
  FoodScanResult,
  HealthGoal,
  LiveHubState,
  SupportedLanguage,
  WorkoutSet,
} from "@/types/app";

type StudioTab = "coach" | "food" | "streak";

const STORAGE_KEYS = {
  goal: "blindspot_goal_v2",
  language: "blindspot_lang_v2",
  scans: "blindspot_scans_v2",
  sets: "blindspot_sets_v2",
  calendar: "blindspot_calendar_v2",
};

const LANGUAGE_OPTIONS: Array<{ id: SupportedLanguage; short: string; label: string }> = [
  { id: "en-IN", short: "EN", label: "English" },
  { id: "te-IN", short: "TE", label: "తెలుగు · Telugu" },
  { id: "hi-IN", short: "HI", label: "हिन्दी · Hindi" },
  { id: "kn-IN", short: "KN", label: "ಕನ್ನಡ · Kannada" },
  { id: "ta-IN", short: "TA", label: "தமிழ் · Tamil" },
];

const HERO_PREVIEW_CUES: Record<
  SupportedLanguage,
  { fault: string; good: string }
> = {
  "en-IN": {
    fault: "“Knee is at 118° — sink hips 4 inches lower past parallel.”",
    good: "“Clean 88° depth — chest tall, drive up through mid-foot.”",
  },
  "te-IN": {
    fault: "“మోకాలు 118° లో ఆగింది — హిప్స్ ఇంకొంచెం కిందకి దించండి.”",
    good: "“88° పర్ఫెక్ట్ డెప్త్ — ఛాతీ నిటారుగా ఉంచి పైకి లేవండి.”",
  },
  "hi-IN": {
    fault: "“घुटना 118° पर रुका है — हिप्स थोड़े और नीचे ले जाएं।”",
    good: "“बढ़िया 88° गहराई — चेस्ट सीधा रखकर ऊपर उठें।”",
  },
  "kn-IN": {
    fault: "“ಮೊಣಕಾಲು 118° ನಲ್ಲಿದೆ — ಸೊಂಟವನ್ನು ಇನ್ನಷ್ಟು ಕೆಳಗೆ ಇಳಿಸಿ.”",
    good: "“88° ಸರಿಯಾದ ಆಳ — ಎದೆ ನೇರವಾಗಿಟ್ಟು ಮೇಲಕ್ಕೆ ಎದ್ದೇಳಿ.”",
  },
  "ta-IN": {
    fault: "“முழங்கால் 118° இல் நின்றது — இடுப்பை இன்னும் கீழே இறக்குங்கள்.”",
    good: "“88° சரியான ஆழம் — மார்பை நிமிர்த்தி மேலே எழுங்கள்.”",
  },
};

export function BlindSpotWebsite() {
  const [activeTab, setActiveTab] = useState<StudioTab>("coach");
  const [goal, setGoal] = useState<HealthGoal>("gym_cut");
  const [language, setLanguage] = useState<SupportedLanguage>("en-IN");
  const [muted, setMuted] = useState(false);

  const [scans, setScans] = useState<FoodScanResult[]>([]);
  const [activeScan, setActiveScan] = useState<FoodScanResult | null>(null);
  const [lastPhotoUrl, setLastPhotoUrl] = useState<string | null>(null);
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [habitCalendar, setHabitCalendar] = useState<HabitCalendar>({});

  const [heroPoseMode, setHeroPoseMode] = useState<"fault" | "good">("fault");
  const [samvaadOpen, setSamvaadOpen] = useState(false);
  const [hubState, setHubState] = useState<LiveHubState>({
    revision: 0,
    goal: "gym_cut",
    language: "en-IN",
    activeScan: null,
    workoutSets: [],
    restTimerSeconds: 90,
    restTimerStartedAt: null,
    lastToolEvent: null,
  });

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const hydratedRef = useRef(false);

  // Hydrate saved local state safely outside synchronous render commit
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedGoal = localStorage.getItem(STORAGE_KEYS.goal) as HealthGoal | null;
        const savedLang = localStorage.getItem(STORAGE_KEYS.language) as SupportedLanguage | null;
        const savedScans = localStorage.getItem(STORAGE_KEYS.scans);
        const savedSets = localStorage.getItem(STORAGE_KEYS.sets);
        const savedCal = localStorage.getItem(STORAGE_KEYS.calendar);

        if (savedGoal) setGoal(savedGoal);
        if (savedLang) setLanguage(savedLang);
        if (savedScans) {
          const parsed = JSON.parse(savedScans) as FoodScanResult[];
          if (Array.isArray(parsed)) {
            setScans(parsed);
            if (parsed[0]) setActiveScan(parsed[0]);
          }
        }
        if (savedSets) {
          const parsed = JSON.parse(savedSets) as WorkoutSet[];
          if (Array.isArray(parsed)) setSets(parsed);
        }
        if (savedCal) {
          const parsed = JSON.parse(savedCal) as HabitCalendar;
          if (parsed && typeof parsed === "object") setHabitCalendar(parsed);
        }
      } catch {
        // Ignore storage read errors
      }
      hydratedRef.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Persist updates to localStorage after hydration
  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.goal, goal);
      localStorage.setItem(STORAGE_KEYS.language, language);
      const compactScans = scans.slice(0, 12).map((s) => ({
        ...s,
        spokenAudioBase64: undefined,
      }));
      localStorage.setItem(STORAGE_KEYS.scans, JSON.stringify(compactScans));
      localStorage.setItem(STORAGE_KEYS.sets, JSON.stringify(sets.slice(0, 40)));
      localStorage.setItem(STORAGE_KEYS.calendar, JSON.stringify(habitCalendar));
    } catch {
      // Ignore storage quota errors
    }
  }, [goal, language, scans, sets, habitCalendar]);

  // Subscribe to SSE hub stream so Samvaad webhook tool calls live-update the studio
  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onmessage = (ev) => {
      try {
        const next = JSON.parse(ev.data) as LiveHubState;
        setHubState(next);
        if (next.lastToolEvent) {
          setGoal(next.goal);
          setLanguage(next.language);
          if (next.workoutSets.length > 0) {
            setSets(next.workoutSets);
          }
        }
      } catch {
        // Ignore malformed SSE packets
      }
    };
    return () => es.close();
  }, []);

  const playAudio = useCallback(
    (base64?: string, fallbackText?: string) => {
      if (muted) return;
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (base64) {
        const audio = new Audio(`data:audio/wav;base64,${base64}`);
        audioElRef.current = audio;
        void audio.play().catch(() => {});
        return;
      }
      if (fallbackText && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(fallbackText);
        utter.lang = language;
        window.speechSynthesis.speak(utter);
      }
    },
    [muted, language]
  );

  const markHabitToday = useCallback((field: "workout" | "cleanScan") => {
    const key = getLocalDateKey();
    setHabitCalendar((prev) => ({
      ...prev,
      [key]: {
        workout: prev[key]?.workout ?? false,
        cleanScan: prev[key]?.cleanScan ?? false,
        restDay: prev[key]?.restDay,
        [field]: true,
      },
    }));
  }, []);

  const handleUpdateSets = useCallback(
    (nextSets: WorkoutSet[]) => {
      setSets(nextSets);
      if (nextSets.length > 0) markHabitToday("workout");
    },
    [markHabitToday]
  );

  const handleScanReady = useCallback(
    (scan: FoodScanResult, previewUrl?: string) => {
      setActiveScan(scan);
      if (previewUrl) setLastPhotoUrl(previewUrl);
      setScans((prev) => [scan, ...prev.filter((item) => item.id !== scan.id)].slice(0, 12));
      if (scan.verdict === "clean") markHabitToday("cleanScan");
    },
    [markHabitToday]
  );

  const handleRecordDecision = useCallback(
    (scanId: string, decision: "skipped" | "swapped" | "kept") => {
      setScans((prev) =>
        prev.map((item) => (item.id === scanId ? { ...item, decision } : item))
      );
      setActiveScan((prev) => (prev && prev.id === scanId ? { ...prev, decision } : prev));
      if (decision === "skipped" || decision === "swapped") {
        markHabitToday("cleanScan");
      }
    },
    [markHabitToday]
  );

  const handleToggleRestDay = useCallback(() => {
    const key = getLocalDateKey();
    setHabitCalendar((prev) => ({
      ...prev,
      [key]: {
        workout: prev[key]?.workout ?? false,
        cleanScan: prev[key]?.cleanScan ?? false,
        restDay: !prev[key]?.restDay,
      },
    }));
  }, []);

  const jumpToStudio = (tab: StudioTab) => {
    setActiveTab(tab);
    const el = document.getElementById("studio");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const streakStats = computeStreakStats(habitCalendar);
  const previewCue = HERO_PREVIEW_CUES[language];

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--color-bg-page)] text-[var(--color-text-primary)]">
      {/* STICKY EDITORIAL TOP NAVIGATION (64px) */}
      <header className="sticky top-0 z-40 h-16 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-header)] backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Brand Mark */}
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-[var(--color-text-primary)]"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-[var(--color-accent-solid)] shrink-0"
            >
              <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.75" />
              <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.75" />
              <circle cx="12" cy="12" r="1.5" fill="currentColor" />
            </svg>
            <span className="text-base font-semibold tracking-[-0.015em]">BlindSpot</span>
          </a>

          {/* Primary Navigation (Desktop) */}
          <nav aria-label="Workspace sections" className="hidden md:flex items-center gap-1">
            {(
              [
                { id: "coach", label: "Form Coach" },
                { id: "food", label: "Food Scanner" },
                { id: "streak", label: "Streak & Log" },
              ] as const
            ).map((item) => {
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpToStudio(item.id)}
                  className={`btn-press h-9 rounded-[10px] px-3.5 text-sm font-medium cursor-pointer ${
                    selected
                      ? "bg-[var(--color-bg-raised)] text-[var(--color-text-primary)]"
                      : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Trailing Controls */}
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="header-lang-select">
              Voice language
            </label>
            <select
              id="header-lang-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="h-9 rounded-[10px] border border-[var(--color-border-input)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer focus:border-[var(--color-border-selected)] focus:outline-none"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => jumpToStudio("streak")}
              aria-label={`Current streak: ${streakStats.currentStreak} days`}
              className="btn-press hidden sm:inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--color-bg-surface)] px-2.5 shadow-surface font-mono text-xs font-medium tabular-nums text-[var(--color-text-primary)] cursor-pointer"
            >
              <Flame className="h-3.5 w-3.5 text-[var(--color-accent-text)]" strokeWidth={1.75} />
              {streakStats.currentStreak}d
            </button>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute spoken audio" : "Mute spoken audio"}
              className="btn-press flex h-9 w-9 items-center justify-center rounded-[10px] bg-[var(--color-bg-surface)] shadow-surface text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            >
              {muted ? (
                <VolumeX className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Volume2 className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* ASYMMETRIC EDITORIAL HERO */}
        <section className="mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 pt-10 pb-10 lg:pt-14 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-8 lg:gap-12 items-center">
            {/* Hero Copy */}
            <div className="space-y-5 min-w-0">
              <div className="enter-stagger-1 inline-flex items-center gap-2 text-xs font-medium text-[var(--color-accent-text)]">
                <span>Live camera form coach &amp; food decoder</span>
              </div>

              <h1 className="enter-stagger-1 font-display text-[clamp(2.5rem,5vw,4.35rem)] leading-[1.06] tracking-[-0.02em] text-[var(--color-text-primary)] text-balance">
                The mirror that speaks before your form breaks.
              </h1>

              <p className="enter-stagger-2 max-w-[54ch] text-base sm:text-lg leading-[1.55] text-[var(--color-text-secondary)] text-pretty">
                Point your camera for 30 FPS joint-angle coaching and rep counting, or snap the front of any packaged food to check real sugar and additives — with live voice guidance in five Indian languages.
              </p>

              {/* ONE Primary CTA + ONE Secondary Action */}
              <div className="enter-stagger-3 flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => jumpToStudio("coach")}
                  className="btn-press inline-flex h-12 items-center gap-2 rounded-[12px] bg-[var(--color-accent-solid)] ps-4 pe-5 text-sm font-medium text-[var(--color-text-on-ink)] hover:bg-[var(--color-accent-hover)] cursor-pointer"
                >
                  <Camera className="h-4 w-4" strokeWidth={1.75} />
                  Open live form coach
                </button>

                <button
                  type="button"
                  onClick={() => jumpToStudio("food")}
                  className="btn-press inline-flex h-12 items-center gap-2 rounded-[12px] border border-[var(--color-border-input)] bg-[var(--color-bg-surface)] ps-4 pe-5 text-sm font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-raised)] cursor-pointer"
                >
                  <ScanLine className="h-4 w-4" strokeWidth={1.75} />
                  Scan a food packet
                </button>
              </div>
            </div>

            {/* Interactive Biomechanical Posture Preview Card */}
            <div className="enter-stagger-3 rounded-[24px] bg-[var(--color-bg-surface)] p-4 shadow-elevated space-y-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-xs font-medium text-[var(--color-text-muted)]">
                  Live angle preview · Bodyweight Squat
                </span>
                <div className="flex items-center gap-1 rounded-[10px] bg-[var(--color-bg-raised)] p-1">
                  <button
                    type="button"
                    onClick={() => setHeroPoseMode("fault")}
                    className={`btn-press h-7 rounded-[6px] px-2.5 text-xs font-medium cursor-pointer ${
                      heroPoseMode === "fault"
                        ? "bg-[var(--color-bg-surface)] text-[var(--color-status-negative)] shadow-surface"
                        : "text-[var(--color-text-secondary)]"
                    }`}
                  >
                    Shallow · 118°
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroPoseMode("good")}
                    className={`btn-press h-7 rounded-[6px] px-2.5 text-xs font-medium cursor-pointer ${
                      heroPoseMode === "good"
                        ? "bg-[var(--color-bg-surface)] text-[var(--color-status-positive)] shadow-surface"
                        : "text-[var(--color-text-secondary)]"
                    }`}
                  >
                    Full depth · 88°
                  </button>
                </div>
              </div>

              {/* Architectural Skeleton Diagram (concentric 8px inner radius + 16px outer padding = 24px) */}
              <div className="relative overflow-hidden rounded-[8px] bg-[var(--color-bg-camera)] px-5 py-6">
                <div className="flex items-center justify-between gap-4">
                  <svg
                    viewBox="0 0 220 156"
                    className="h-36 w-52 shrink-0"
                    role="img"
                    aria-label={
                      heroPoseMode === "fault"
                        ? "Shallow squat posture at 118 degree knee angle"
                        : "Full depth squat posture at 88 degree knee angle"
                    }
                  >
                    {/* Floor baseline */}
                    <line
                      x1="20"
                      y1="142"
                      x2="200"
                      y2="142"
                      stroke="var(--color-text-on-camera-muted)"
                      strokeOpacity="0.3"
                      strokeWidth="1.5"
                    />
                    {heroPoseMode === "fault" ? (
                      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                        {/* Head */}
                        <circle
                          cx="104"
                          cy="24"
                          r="10"
                          stroke="var(--color-text-on-ink)"
                          strokeWidth="2.5"
                        />
                        {/* Torso */}
                        <line
                          x1="100"
                          y1="34"
                          x2="84"
                          y2="78"
                          stroke="var(--color-text-on-ink)"
                          strokeWidth="3"
                        />
                        {/* Forward arms */}
                        <line
                          x1="97"
                          y1="44"
                          x2="138"
                          y2="52"
                          stroke="var(--color-text-on-ink)"
                          strokeWidth="2.5"
                        />
                        {/* Fault thigh + shin (shallow 118°) */}
                        <line
                          x1="84"
                          y1="78"
                          x2="120"
                          y2="100"
                          stroke="var(--color-status-negative)"
                          strokeWidth="4"
                        />
                        <line
                          x1="120"
                          y1="100"
                          x2="112"
                          y2="140"
                          stroke="var(--color-status-negative)"
                          strokeWidth="4"
                        />
                        {/* Joint markers */}
                        <circle cx="84" cy="78" r="4.5" fill="var(--color-text-on-ink)" />
                        <circle cx="120" cy="100" r="6.5" fill="var(--color-status-negative)" />
                        <circle cx="112" cy="140" r="4.5" fill="var(--color-text-on-ink)" />
                      </g>
                    ) : (
                      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                        {/* Head */}
                        <circle
                          cx="106"
                          cy="44"
                          r="10"
                          stroke="var(--color-text-on-ink)"
                          strokeWidth="2.5"
                        />
                        {/* Torso */}
                        <line
                          x1="102"
                          y1="54"
                          x2="78"
                          y2="98"
                          stroke="var(--color-text-on-ink)"
                          strokeWidth="3"
                        />
                        {/* Forward arms */}
                        <line
                          x1="96"
                          y1="64"
                          x2="142"
                          y2="68"
                          stroke="var(--color-text-on-ink)"
                          strokeWidth="2.5"
                        />
                        {/* Deep thigh + shin (88° parallel) */}
                        <line
                          x1="78"
                          y1="98"
                          x2="124"
                          y2="99"
                          stroke="var(--color-status-positive)"
                          strokeWidth="4"
                        />
                        <line
                          x1="124"
                          y1="99"
                          x2="114"
                          y2="140"
                          stroke="var(--color-status-positive)"
                          strokeWidth="4"
                        />
                        {/* Joint markers */}
                        <circle cx="78" cy="98" r="4.5" fill="var(--color-text-on-ink)" />
                        <circle cx="124" cy="99" r="6.5" fill="var(--color-status-positive)" />
                        <circle cx="114" cy="140" r="4.5" fill="var(--color-text-on-ink)" />
                      </g>
                    )}
                  </svg>

                  <div className="space-y-2.5 text-start min-w-0 flex-1">
                    <div
                      className={`inline-flex rounded-[8px] px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-[var(--color-text-on-ink)] ${
                        heroPoseMode === "fault"
                          ? "bg-[var(--color-status-negative)]"
                          : "bg-[var(--color-status-positive)]"
                      }`}
                    >
                      {heroPoseMode === "fault" ? "Knee 118° · Fault" : "Knee 88° · Rep +1"}
                    </div>
                    <p className="text-sm leading-[1.5] text-[var(--color-text-on-ink)] text-pretty">
                      {heroPoseMode === "fault" ? previewCue.fault : previewCue.good}
                    </p>
                    <p className="text-xs text-[var(--color-text-on-camera-muted)]">
                      30 FPS on-device MediaPipe · spoken via Bulbul v4 Flash
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* INTERACTIVE LIVE STUDIO */}
        <section
          id="studio"
          className="mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 pb-24 lg:pb-16 space-y-6"
        >
          {/* Studio Tab Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-4">
            <div
              className="inline-flex rounded-[14px] bg-[var(--color-bg-raised)] p-1 gap-1"
              role="tablist"
              aria-label="BlindSpot studio modes"
            >
              {(
                [
                  { id: "coach", label: "Live Form Coach", icon: Activity },
                  { id: "food", label: "Food Scanner", icon: ScanLine },
                  { id: "streak", label: "Streak & Log", icon: Flame },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`btn-press inline-flex h-10 items-center gap-2 rounded-[10px] ps-3.5 pe-4 text-sm font-medium cursor-pointer ${
                      selected
                        ? "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)] shadow-surface"
                        : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-4 text-xs text-[var(--color-text-muted)]">
              <span className="font-mono tabular-nums">
                {sets.length} {sets.length === 1 ? "set" : "sets"} · {scans.length}{" "}
                {scans.length === 1 ? "scan" : "scans"}
              </span>
              <a
                href="#how-it-works"
                className="hidden sm:inline-flex items-center gap-1 font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              >
                How it works
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} />
              </a>
            </div>
          </div>

          {/* Active Studio Panel */}
          {activeTab === "coach" && (
            <LiveFormCoach
              goal={goal}
              language={language}
              sets={sets}
              onUpdateSets={handleUpdateSets}
              onPlayAudio={playAudio}
              onJumpToFood={() => setActiveTab("food")}
            />
          )}

          {activeTab === "food" && (
            <FoodScannerStudio
              goal={goal}
              language={language}
              activeScan={activeScan}
              lastPhotoUrl={lastPhotoUrl}
              onScanReady={handleScanReady}
              onChangeGoal={setGoal}
              onPlayAudio={playAudio}
              onRecordDecision={handleRecordDecision}
              onClearScan={() => {
                setActiveScan(null);
                setLastPhotoUrl(null);
              }}
            />
          )}

          {activeTab === "streak" && (
            <StreakStudio
              goal={goal}
              language={language}
              scans={scans}
              sets={sets}
              habitCalendar={habitCalendar}
              onChangeGoal={setGoal}
              onChangeLanguage={setLanguage}
              onToggleRestDay={handleToggleRestDay}
              onSelectScan={(scan) => {
                setActiveScan(scan);
                setActiveTab("food");
              }}
              onRemoveSet={(setId) =>
                setSets((prev) => prev.filter((item) => item.id !== setId))
              }
              onOpenSamvaad={() => setSamvaadOpen(true)}
            />
          )}
        </section>

        {/* QUIET EDITORIAL ARCHITECTURE BAND */}
        <section
          id="how-it-works"
          className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]"
        >
          <div className="mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12">
              <div className="space-y-2">
                <h2 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
                  On-device 30 FPS biomechanics
                </h2>
                <p className="max-w-[44ch] text-sm leading-[1.55] text-[var(--color-text-secondary)] text-pretty">
                  MediaPipe Pose tracks 33 body landmarks directly in WebAssembly. Only short joint-angle summaries are sent when a real form fault holds, keeping your camera stream private.
                </p>
              </div>

              <div className="space-y-2">
                <h2 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
                  Deterministic nutrition &amp; front-pack lookup
                </h2>
                <p className="max-w-[44ch] text-sm leading-[1.55] text-[var(--color-text-secondary)] text-pretty">
                  Front photos match verified Indian products in Open Food Facts; back labels run through Sarvam Document AI and deterministic FSSAI INS additive rules. Missing values are never faked as zero.
                </p>
              </div>

              <div className="space-y-2">
                <h2 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
                  Natural speech in five Indian languages
                </h2>
                <p className="max-w-[44ch] text-sm leading-[1.55] text-[var(--color-text-secondary)] text-pretty">
                  Powered by Sarvam Saaras v4, 105B, Prism, Bulbul v4 Flash, and Samvaad webhooks — so you hear mid-set cues and log lifts hands-free in English, Telugu, Hindi, Kannada, or Tamil.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* CLEAN FOOTER */}
      <footer className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-page)] pb-20 lg:pb-0">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 py-6 text-xs text-[var(--color-text-muted)]">
          <div>
            BlindSpot · Real-time form coaching &amp; Indian food label intelligence
          </div>
          <button
            type="button"
            onClick={() => setSamvaadOpen(true)}
            className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
            Voice agent webhooks
          </button>
        </div>
      </footer>

      {/* MOBILE BOTTOM NAVIGATION (< lg) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-header)] backdrop-blur-md safe-pb"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 px-2 pt-2">
          {(
            [
              { id: "coach", label: "Form", icon: Activity },
              { id: "food", label: "Food", icon: ScanLine },
              { id: "streak", label: "Streak", icon: Flame },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => jumpToStudio(item.id)}
                aria-current={selected ? "page" : undefined}
                className={`btn-press flex flex-col items-center justify-center gap-1 rounded-[10px] py-1.5 text-xs font-medium cursor-pointer ${
                  selected
                    ? "text-[var(--color-accent-text)]"
                    : "text-[var(--color-text-muted)]"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={selected ? 2 : 1.75} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <SamvaadDrawer
        isOpen={samvaadOpen}
        hubState={hubState}
        onClose={() => setSamvaadOpen(false)}
      />
    </div>
  );
}
