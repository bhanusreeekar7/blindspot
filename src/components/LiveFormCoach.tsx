"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Check,
  Loader2,
  Mic,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  createPoseMemory,
  evaluatePoseFrame,
  POSE_EXERCISES,
  SKELETON_CONNECTIONS,
  type FrameEvaluation,
  type LandmarkPoint,
  type PoseExerciseId,
  type PoseTrackerMemory,
} from "@/lib/pose-biomechanics";
import { convertBlobToWav16k } from "@/lib/audio-wav";
import { analyzeWorkoutSession } from "@/lib/workout-engine";
import { playCanvasCue } from "@/lib/sound-fx";
import type {
  HealthGoal,
  SupportedLanguage,
  WorkoutPrismCheck,
  WorkoutSet,
} from "@/types/app";

interface LiveFormCoachProps {
  goal: HealthGoal;
  language: SupportedLanguage;
  sets: WorkoutSet[];
  onUpdateSets: (next: WorkoutSet[]) => void;
  onPlayAudio: (base64?: string, fallbackText?: string) => void;
  onJumpToFood: () => void;
}

const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export function LiveFormCoach({
  goal,
  language,
  sets,
  onUpdateSets,
  onPlayAudio,
  onJumpToFood,
}: LiveFormCoachProps) {
  const [exercise, setExercise] = useState<PoseExerciseId>("squat");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [cameraRunning, setCameraRunning] = useState(false);
  const [isLoadingModel, setIsLoadingModel] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [voiceCuesEnabled, setVoiceCuesEnabled] = useState(true);
  const [spokenHistory, setSpokenHistory] = useState<
    Array<{ id: string; text: string; audioBase64?: string; tone: "fault" | "good" }>
  >([]);
  const [evalState, setEvalState] = useState<FrameEvaluation>({
    reps: 0,
    holdSeconds: 0,
    stage: "up",
    primaryAngle: null,
    secondaryAngle: null,
    formScore: 100,
    status: "setup",
    issueCode: null,
    cueText: "Start camera to begin real-time form tracking",
    faultyJointIndices: [],
    activeAngleJointIndex: null,
    repJustCompleted: false,
  });

  // Hands-free Voice Set Logger + Rest Timer
  const [voiceText, setVoiceText] = useState("");
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isLoggingVoice, setIsLoggingVoice] = useState(false);
  const [restRemaining, setRestRemaining] = useState(0);
  const [restStartAt, setRestStartAt] = useState<number | null>(null);
  const [restDuration, setRestDuration] = useState(90);
  const [prismCheck, setPrismCheck] = useState<WorkoutPrismCheck | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const landmarkerRef = useRef<{
    detectForVideo: (
      video: HTMLVideoElement,
      timestampMs: number
    ) => { landmarks?: LandmarkPoint[][] };
    close?: () => void;
  } | null>(null);
  const memoryRef = useRef<PoseTrackerMemory>(createPoseMemory());
  const exerciseRef = useRef<PoseExerciseId>(exercise);
  const lastCueSentAtRef = useRef<number>(0);
  const lastCueCodeRef = useRef<string | null>(null);
  const voiceCuesRef = useRef<boolean>(voiceCuesEnabled);
  const languageRef = useRef<SupportedLanguage>(language);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    exerciseRef.current = exercise;
    memoryRef.current = createPoseMemory();
    lastCueCodeRef.current = null;
  }, [exercise]);

  useEffect(() => {
    voiceCuesRef.current = voiceCuesEnabled;
  }, [voiceCuesEnabled]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  // Rest timer countdown
  useEffect(() => {
    if (!restStartAt) return;
    const id = setInterval(() => {
      const elapsed = Math.floor((Date.now() - restStartAt) / 1000);
      const rem = Math.max(0, restDuration - elapsed);
      setRestRemaining(rem);
      if (rem === 0) {
        clearInterval(id);
        playCanvasCue("heal");
      }
    }, 350);
    return () => clearInterval(id);
  }, [restStartAt, restDuration]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraRunning(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      landmarkerRef.current?.close?.();
    };
  }, [stopCamera]);

  const triggerLiveVoiceCue = useCallback(
    async (
      exName: string,
      issueCode: string | null,
      cueText: string,
      measuredAngle: number | null,
      reps: number,
      formScore: number,
      tone: "fault" | "good"
    ) => {
      if (!voiceCuesRef.current) return;
      const now = Date.now();
      // Throttle voice cues to at most 1 every 6.5 seconds so speech never collides
      if (now - lastCueSentAtRef.current < 6500) return;
      if (issueCode && issueCode === lastCueCodeRef.current && now - lastCueSentAtRef.current < 13000) {
        return;
      }

      lastCueSentAtRef.current = now;
      lastCueCodeRef.current = issueCode;

      try {
        const res = await fetch("/api/workout/form-cue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            exercise: exName,
            issueCode,
            cueText,
            measuredAngle,
            reps,
            formScore,
            language: languageRef.current,
          }),
        });
        const data = await res.json();
        if (res.ok && data.spokenCue) {
          setSpokenHistory((prev) => [
            {
              id: `cue-${Date.now()}`,
              text: data.spokenCue,
              audioBase64: data.audioBase64,
              tone,
            },
            ...prev.slice(0, 5),
          ]);
          onPlayAudio(data.audioBase64, data.spokenCue);
        }
      } catch {
        // Non-blocking voice cue failure
      }
    },
    [onPlayAudio]
  );

  const drawSkeletonOverlay = (
    canvas: HTMLCanvasElement,
    video: HTMLVideoElement,
    landmarks: LandmarkPoint[] | null,
    evaluation: FrameEvaluation,
    mirrored: boolean
  ) => {
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (!landmarks || landmarks.length < 29) return;

    const toPt = (lm: LandmarkPoint) => ({
      x: (mirrored ? 1 - lm.x : lm.x) * w,
      y: lm.y * h,
      vis: lm.visibility ?? 0,
    });

    const faultSet = new Set(evaluation.faultyJointIndices);

    // Draw anatomical bone segments
    ctx.lineCap = "round";
    for (const [a, b] of SKELETON_CONNECTIONS) {
      const pa = toPt(landmarks[a]);
      const pb = toPt(landmarks[b]);
      if (pa.vis < 0.35 || pb.vis < 0.35) continue;

      const isFaultEdge = faultSet.has(a) || faultSet.has(b);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.lineWidth = isFaultEdge ? 4.5 : 3;
      ctx.strokeStyle = isFaultEdge
        ? "#D9432F"
        : evaluation.status === "good"
          ? "rgba(250, 248, 244, 0.92)"
          : "rgba(232, 168, 56, 0.92)";
      ctx.stroke();
    }

    // Draw joint circles
    const keyJoints = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
    for (const idx of keyJoints) {
      const p = toPt(landmarks[idx]);
      if (p.vis < 0.35) continue;
      const isFault = faultSet.has(idx);
      ctx.beginPath();
      ctx.arc(p.x, p.y, isFault ? 8 : 5, 0, Math.PI * 2);
      ctx.fillStyle = isFault ? "#D9432F" : "#FAF8F4";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#161513";
      ctx.stroke();
    }

    // Draw crisp live degree badge right beside the active joint
    if (evaluation.activeAngleJointIndex !== null && evaluation.primaryAngle !== null) {
      const jp = toPt(landmarks[evaluation.activeAngleJointIndex]);
      if (jp.vis >= 0.35) {
        const label = `${evaluation.primaryAngle}°`;
        ctx.font = "500 16px monospace";
        const tw = ctx.measureText(label).width;
        const bx = Math.min(w - tw - 24, Math.max(12, jp.x + 14));
        const by = Math.min(h - 14, Math.max(28, jp.y - 10));

        ctx.fillStyle =
          evaluation.status === "fault" ? "rgba(217, 67, 47, 0.95)" : "rgba(22, 21, 20, 0.85)";
        ctx.beginPath();
        ctx.roundRect(bx - 8, by - 18, tw + 16, 26, 6);
        ctx.fill();

        ctx.fillStyle = "#FAF8F4";
        ctx.fillText(label, bx, by);
      }
    }
  };

  const startLiveCamera = async (overrideFacing?: "user" | "environment") => {
    const targetFacing = overrideFacing ?? facingMode;
    stopCamera();
    setCameraError(null);
    setIsLoadingModel(true);
    memoryRef.current = createPoseMemory();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: 960 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      // Lazy-load MediaPipe Pose Landmarker with local WASM assets
      if (!landmarkerRef.current) {
        const vision = await import("@mediapipe/tasks-vision");
        const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
        const detector = await vision.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: POSE_MODEL_URL,
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.45,
          minPosePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
        landmarkerRef.current = detector;
      }

      setCameraRunning(true);
      setIsLoadingModel(false);

      let lastUiCommit = 0;
      let faultStreakStart: number | null = null;

      const loop = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        const detector = landmarkerRef.current;
        if (!video || !canvas || !detector || !streamRef.current) return;

        if (video.readyState >= 2) {
          const nowMs = performance.now();
          const res = detector.detectForVideo(video, nowMs);
          const pose = res.landmarks?.[0] ?? null;
          const evaluation = evaluatePoseFrame(
            exerciseRef.current,
            pose,
            memoryRef.current,
            nowMs
          );

          drawSkeletonOverlay(
            canvas,
            video,
            pose,
            evaluation,
            targetFacing === "user"
          );

          if (evaluation.repJustCompleted) {
            playCanvasCue("reveal");
            const spec = POSE_EXERCISES.find((e) => e.id === exerciseRef.current);
            if (evaluation.reps % 3 === 0) {
              void triggerLiveVoiceCue(
                spec?.name ?? exerciseRef.current,
                null,
                `${evaluation.reps} clean reps completed at ${evaluation.formScore}% form.`,
                evaluation.primaryAngle,
                evaluation.reps,
                evaluation.formScore,
                "good"
              );
            }
          }

          if (evaluation.status === "fault" && evaluation.issueCode) {
            if (faultStreakStart === null) faultStreakStart = nowMs;
            // Only speak if fault persists for > 1.2s (prevents noisy single-frame blips)
            if (nowMs - faultStreakStart > 1200) {
              const spec = POSE_EXERCISES.find((e) => e.id === exerciseRef.current);
              void triggerLiveVoiceCue(
                spec?.name ?? exerciseRef.current,
                evaluation.issueCode,
                evaluation.cueText,
                evaluation.primaryAngle,
                evaluation.reps,
                evaluation.formScore,
                "fault"
              );
              faultStreakStart = null;
            }
          } else {
            faultStreakStart = null;
          }

          // Commit React state at ~10Hz while canvas renders at full 30–60 FPS
          if (nowMs - lastUiCommit > 100 || evaluation.repJustCompleted) {
            lastUiCommit = nowMs;
            setEvalState(evaluation);
          }
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setIsLoadingModel(false);
      setCameraError(
        err instanceof Error
          ? err.message
          : "Camera permission denied. Allow camera access to run real-time pose form checks."
      );
    }
  };

  const handleFinishCameraSet = () => {
    const spec = POSE_EXERCISES.find((e) => e.id === exercise);
    const count = exercise === "plank" ? Math.max(1, evalState.holdSeconds) : evalState.reps;
    if (count === 0) return;

    const topFault = Object.entries(memoryRef.current.faultCounts).sort(
      (a, b) => b[1] - a[1]
    )[0]?.[0];

    const newSet: WorkoutSet = {
      id: `cam-${Date.now().toString(36)}`,
      exercise:
        exercise === "plank"
          ? `${spec?.name ?? "Plank"} (${count}s hold)`
          : `${spec?.name ?? exercise} (Form ${evalState.formScore}%)`,
      muscleGroup:
        exercise === "squat"
          ? "legs"
          : exercise === "bicep_curl"
            ? "pull"
            : exercise === "plank"
              ? "core"
              : "push",
      weightKg: 0,
      reps: count,
      painNote: topFault ? `Form cue: ${topFault.replace(/_/g, " ")}` : undefined,
      volumeKg: 0,
      loggedAt: Date.now(),
    };

    onUpdateSets([newSet, ...sets]);
    setRestDuration(90);
    setRestStartAt(Date.now());
    playCanvasCue("heal");
    memoryRef.current = createPoseMemory();
    setEvalState((prev) => ({ ...prev, reps: 0, holdSeconds: 0, formScore: 100 }));
  };

  // Hands-free voice/text set logger for weighted gym sets
  const submitVoiceText = async (text: string) => {
    if (!text.trim() || isLoggingVoice) return;
    setIsLoggingVoice(true);
    setVoiceError(null);
    try {
      const res = await fetch("/api/workout/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim(), language, goal, sets }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log set");

      if (Array.isArray(data.sets)) onUpdateSets(data.sets);
      if (data.restSeconds) {
        setRestDuration(data.restSeconds);
        setRestStartAt(Date.now());
      }
      if (data.prism) setPrismCheck(data.prism);
      setSpokenHistory((prev) => [
        {
          id: `v-${Date.now()}`,
          text: data.coachReply,
          audioBase64: data.audioBase64,
          tone: data.loggedSet?.painNote ? "fault" : "good",
        },
        ...prev.slice(0, 5),
      ]);
      onPlayAudio(data.audioBase64, data.coachReply);
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : "Failed to log set");
    } finally {
      setIsLoggingVoice(false);
    }
  };

  const toggleHandsFreeMic = async () => {
    if (isRecordingVoice) {
      mediaRecRef.current?.stop();
      setIsRecordingVoice(false);
      return;
    }
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const raw = new Blob(chunksRef.current, { type: mime });
        if (raw.size < 1000) return;
        setIsLoggingVoice(true);
        try {
          const wav = await convertBlobToWav16k(raw).catch(() => raw);
          const form = new FormData();
          form.append("audio", wav, wav.type.includes("wav") ? "set.wav" : "set.webm");
          form.append("language", language);
          form.append("goal", goal);
          form.append("sets", JSON.stringify(sets));
          const res = await fetch("/api/workout/voice", { method: "POST", body: form });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Voice log failed");
          if (Array.isArray(data.sets)) onUpdateSets(data.sets);
          if (data.restSeconds) {
            setRestDuration(data.restSeconds);
            setRestStartAt(Date.now());
          }
          if (data.prism) setPrismCheck(data.prism);
          setSpokenHistory((prev) => [
            {
              id: `v-${Date.now()}`,
              text: data.coachReply,
              audioBase64: data.audioBase64,
              tone: data.loggedSet?.painNote ? "fault" : "good",
            },
            ...prev.slice(0, 5),
          ]);
          onPlayAudio(data.audioBase64, data.coachReply);
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : "Voice log failed");
        } finally {
          setIsLoggingVoice(false);
        }
      };
      mediaRecRef.current = rec;
      rec.start();
      setIsRecordingVoice(true);
    } catch {
      setVoiceError("Allow microphone permission or type your set below.");
    }
  };

  const activeSpec = POSE_EXERCISES.find((e) => e.id === exercise) ?? POSE_EXERCISES[0];
  const workoutSummary = analyzeWorkoutSession(sets);
  const activeRest = restStartAt ? restRemaining : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)] gap-6 items-start">
      {/* LEFT COLUMN: 30 FPS LIVE CAMERA + POSE SKELETON */}
      <div className="rounded-[24px] bg-[var(--color-bg-surface)] p-4 shadow-surface space-y-4 min-w-0">
        {/* Exercise Selector Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Select exercise">
            {POSE_EXERCISES.map((ex) => {
              const selected = ex.id === exercise;
              return (
                <button
                  key={ex.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setExercise(ex.id)}
                  className={`btn-press h-9 rounded-[10px] px-3 text-sm font-medium cursor-pointer ${
                    selected
                      ? "bg-[var(--color-bg-ink)] text-[var(--color-text-on-ink)]"
                      : "bg-[var(--color-bg-raised)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  {ex.name}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVoiceCuesEnabled((v) => !v)}
              aria-label={voiceCuesEnabled ? "Mute live voice cues" : "Enable live voice cues"}
              className="btn-press inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] ps-2.5 pe-3 text-xs font-medium text-[var(--color-text-secondary)] cursor-pointer"
            >
              {voiceCuesEnabled ? (
                <Volume2 className="h-4 w-4 text-[var(--color-accent-text)]" strokeWidth={1.75} />
              ) : (
                <VolumeX className="h-4 w-4" strokeWidth={1.75} />
              )}
              <span>{voiceCuesEnabled ? "Voice cues on" : "Voice cues off"}</span>
            </button>

            {cameraRunning && (
              <button
                type="button"
                onClick={() => {
                  const next = facingMode === "user" ? "environment" : "user";
                  setFacingMode(next);
                  void startLiveCamera(next);
                }}
                aria-label="Flip camera"
                className="btn-press flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>

        {/* Camera Stage (concentric: 8px inner + 16px outer padding = 24px outer radius) */}
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[8px] bg-[var(--color-bg-camera)]">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${
              facingMode === "user" ? "-scale-x-100" : ""
            } ${cameraRunning ? "opacity-100" : "opacity-0"}`}
          />
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />

          {/* Live Status Overlay Pill inside Camera */}
          {cameraRunning && (
            <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
              <div
                className={`inline-flex items-center gap-2 rounded-[8px] px-3 py-1.5 text-xs font-medium text-[var(--color-text-on-ink)] ${
                  evalState.status === "fault"
                    ? "bg-[var(--color-status-negative)]"
                    : evalState.status === "caution"
                      ? "bg-[var(--color-status-caution)]"
                      : "bg-[var(--color-bg-camera-pill)]"
                }`}
              >
                <span>{evalState.cueText}</span>
              </div>

              <div className="rounded-[8px] bg-[var(--color-bg-camera-pill)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--color-text-on-ink)]">
                {exercise === "plank" ? `${evalState.holdSeconds}s` : `${evalState.reps} reps`}
              </div>
            </div>
          )}

          {/* Idle / Setup State */}
          {!cameraRunning && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
              {isLoadingModel ? (
                <>
                  <Loader2 className="h-7 w-7 motion-safe:animate-spin text-[var(--color-text-on-ink)]" strokeWidth={1.5} />
                  <p className="mt-3 text-sm font-medium text-[var(--color-text-on-ink)]">
                    Loading pose tracker…
                  </p>
                </>
              ) : (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[var(--color-bg-camera-well)] text-[var(--color-text-on-ink)]">
                    <Camera className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <h3 className="mt-4 text-lg font-medium leading-[1.25] text-[var(--color-text-on-ink)] text-balance">
                    {activeSpec.name}
                  </h3>
                  <p className="mt-1.5 max-w-[38ch] text-sm leading-[1.5] text-[var(--color-text-on-camera-muted)] text-pretty">
                    {activeSpec.setupHint}
                  </p>
                  <button
                    type="button"
                    onClick={() => void startLiveCamera()}
                    className="btn-press mt-5 inline-flex h-11 items-center gap-2 rounded-[10px] bg-[var(--color-accent-solid)] ps-4 pe-5 text-sm font-medium text-[var(--color-text-on-ink)] hover:bg-[var(--color-accent-hover)] cursor-pointer"
                  >
                    <Camera className="h-4 w-4" strokeWidth={1.75} />
                    Start live camera
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {cameraError && (
          <div
            role="alert"
            className="border-s-2 border-[var(--color-status-negative)] bg-[var(--color-status-negative-bg)] px-3.5 py-2.5 text-sm text-[var(--color-text-primary)]"
          >
            {cameraError}
          </div>
        )}

        {/* Camera Controls & Live Readout Row */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-[10px] bg-[var(--color-bg-page)] p-3">
            <div className="text-xs text-[var(--color-text-muted)]">
              {exercise === "plank" ? "Hold time" : "Valid reps"}
            </div>
            <div className="mt-1 font-mono text-2xl font-medium tabular-nums text-[var(--color-text-primary)]">
              {exercise === "plank" ? `${evalState.holdSeconds}s` : evalState.reps}
            </div>
          </div>

          <div className="rounded-[10px] bg-[var(--color-bg-page)] p-3">
            <div className="text-xs text-[var(--color-text-muted)]">
              {activeSpec.primaryMetricName}
            </div>
            <div
              className={`mt-1 font-mono text-2xl font-medium tabular-nums ${
                evalState.status === "fault"
                  ? "text-[var(--color-status-negative)]"
                  : "text-[var(--color-text-primary)]"
              }`}
            >
              {evalState.primaryAngle !== null ? `${evalState.primaryAngle}°` : "—"}
            </div>
          </div>

          <div className="rounded-[10px] bg-[var(--color-bg-page)] p-3">
            <div className="text-xs text-[var(--color-text-muted)]">Form score</div>
            <div className="mt-1 font-mono text-2xl font-medium tabular-nums text-[var(--color-text-primary)]">
              {evalState.formScore}%
            </div>
          </div>
        </div>

        {/* Bottom Camera Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            {cameraRunning ? (
              <button
                type="button"
                onClick={stopCamera}
                className="btn-press inline-flex h-10 items-center gap-2 rounded-[10px] border border-[var(--color-border-input)] bg-[var(--color-bg-surface)] ps-3 pe-3.5 text-sm font-medium text-[var(--color-text-primary)] cursor-pointer"
              >
                <CameraOff className="h-4 w-4" strokeWidth={1.75} />
                Stop camera
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                memoryRef.current = createPoseMemory();
                setEvalState((prev) => ({ ...prev, reps: 0, holdSeconds: 0, formScore: 100 }));
              }}
              className="btn-press inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[var(--color-bg-raised)] ps-3 pe-3.5 text-sm font-medium text-[var(--color-text-secondary)] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
              Reset
            </button>
          </div>

          <button
            type="button"
            disabled={exercise === "plank" ? evalState.holdSeconds === 0 : evalState.reps === 0}
            onClick={handleFinishCameraSet}
            className="btn-press inline-flex h-10 items-center gap-2 rounded-[10px] bg-[var(--color-bg-ink)] ps-3.5 pe-4 text-sm font-medium text-[var(--color-text-on-ink)] disabled:opacity-40 cursor-pointer"
          >
            <Check className="h-4 w-4" strokeWidth={2} />
            Log set to streak
          </button>
        </div>
      </div>

      {/* RIGHT COLUMN: LIVE VOICE SPOTTER, REST TIMER & TRAINING BLIND SPOTS */}
      <div className="space-y-5 min-w-0">
        {/* Voice Set Logger & Rest Timer Card */}
        <section className="rounded-[24px] bg-[var(--color-bg-surface)] p-6 shadow-surface space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
                Hands-free set logger
              </h3>
              <p className="mt-1 text-sm leading-[1.5] text-[var(--color-text-secondary)]">
                Log weighted sets by voice between sets or ask form questions.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setRestDuration(activeRest > 0 ? activeRest + 30 : 90);
                setRestStartAt(Date.now());
              }}
              className="btn-press shrink-0 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--color-bg-raised)] px-3 font-mono text-xs font-medium tabular-nums text-[var(--color-text-primary)] cursor-pointer"
            >
              <Timer className="h-3.5 w-3.5 text-[var(--color-accent-text)]" strokeWidth={1.75} />
              {activeRest > 0
                ? `${String(Math.floor(activeRest / 60)).padStart(2, "0")}:${String(activeRest % 60).padStart(2, "0")}`
                : "90s rest"}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoggingVoice}
              onClick={() => void toggleHandsFreeMic()}
              aria-label={isRecordingVoice ? "Stop recording set" : "Speak set"}
              className={`btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-[var(--color-text-on-ink)] cursor-pointer disabled:opacity-50 ${
                isRecordingVoice
                  ? "bg-[var(--color-status-negative)]"
                  : "bg-[var(--color-bg-ink)] hover:opacity-90"
              }`}
            >
              {isLoggingVoice ? (
                <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} />
              ) : isRecordingVoice ? (
                <Square className="h-4 w-4 fill-current" />
              ) : (
                <Mic className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const t = voiceText.trim();
                if (!t) return;
                setVoiceText("");
                void submitVoiceText(t);
              }}
              className="flex flex-1 items-center gap-2 min-w-0"
            >
              <input
                type="text"
                value={voiceText}
                onChange={(e) => setVoiceText(e.target.value)}
                disabled={isLoggingVoice || isRecordingVoice}
                placeholder="Bench press 60 kg 8 reps, shoulder tight"
                className="h-11 min-w-0 flex-1 rounded-[10px] border border-[var(--color-border-input)] bg-[var(--color-bg-page)] px-3 text-base sm:text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-border-selected)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isLoggingVoice || !voiceText.trim()}
                aria-label="Submit set"
                className="btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-bg-ink)] text-[var(--color-text-on-ink)] disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </form>
          </div>

          {voiceError && (
            <div className="border-s-2 border-[var(--color-status-negative)] bg-[var(--color-status-negative-bg)] px-3 py-2 text-xs text-[var(--color-text-primary)]">
              {voiceError}
            </div>
          )}

          {/* Live Spoken Coach Cues Feed */}
          {spokenHistory.length > 0 && (
            <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-3">
              {spokenHistory.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start justify-between gap-3 rounded-[10px] bg-[var(--color-bg-page)] p-3 text-sm leading-[1.45] ${
                    item.tone === "fault"
                      ? "border-s-2 border-[var(--color-status-negative)]"
                      : "border-s-2 border-[var(--color-status-positive)]"
                  }`}
                >
                  <p className="text-[var(--color-text-primary)] text-pretty">{item.text}</p>
                  <button
                    type="button"
                    onClick={() => onPlayAudio(item.audioBase64, item.text)}
                    aria-label="Replay voice cue"
                    className="shrink-0 p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {prismCheck && (
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>Joint strain risk</span>
              <span
                className={`font-mono tabular-nums font-medium ${
                  prismCheck.injuryRisk >= 0.6
                    ? "text-[var(--color-status-negative)]"
                    : "text-[var(--color-status-positive)]"
                }`}
              >
                {Math.round(prismCheck.injuryRisk * 100)}%
              </span>
            </div>
          )}
        </section>

        {/* Training Blind Spots & Post-Workout Fuel Link */}
        <section className="rounded-[24px] bg-[var(--color-bg-surface)] p-6 shadow-surface space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]">
              Session blind spots
            </h3>
            <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
              {workoutSummary.totalSets} sets · {workoutSummary.totalVolumeKg.toLocaleString("en-IN")} kg
            </span>
          </div>

          {workoutSummary.blindSpots.length === 0 ? (
            <p className="text-sm leading-[1.5] text-[var(--color-text-secondary)]">
              Complete a camera set or log a lift above to surface form patterns, muscle imbalances, and post-workout protein targets.
            </p>
          ) : (
            <div className="space-y-3">
              {workoutSummary.blindSpots.map((spot) => (
                <div
                  key={spot.id}
                  className={`ps-3.5 py-0.5 ${
                    spot.severity === "high"
                      ? "border-s-2 border-[var(--color-status-negative)]"
                      : spot.severity === "medium"
                        ? "border-s-2 border-[var(--color-status-caution)]"
                        : "border-s-2 border-[var(--color-status-positive)]"
                  }`}
                >
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">
                    {spot.title}
                  </div>
                  <p className="mt-0.5 text-sm leading-[1.45] text-[var(--color-text-secondary)]">
                    {spot.detail}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[var(--color-text-primary)]">
                    {spot.fixAction}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-3.5">
            <div className="text-xs text-[var(--color-text-secondary)]">
              Post-workout protein target:{" "}
              <span className="font-mono font-medium tabular-nums text-[var(--color-text-primary)]">
                {workoutSummary.postWorkoutProteinTargetG} g
              </span>
            </div>
            <button
              type="button"
              onClick={onJumpToFood}
              className="text-xs font-medium text-[var(--color-accent-text)] underline underline-offset-4 cursor-pointer"
            >
              Scan a post-workout snack
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
