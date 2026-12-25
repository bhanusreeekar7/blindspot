"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Mic,
  Search,
  Send,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { SAMPLE_REAL_LABELS } from "@/lib/additives-db";
import { convertBlobToWav16k } from "@/lib/audio-wav";
import type {
  FoodScanResult,
  HealthGoal,
  SupportedLanguage,
} from "@/types/app";

interface FoodScannerStudioProps {
  goal: HealthGoal;
  language: SupportedLanguage;
  activeScan: FoodScanResult | null;
  lastPhotoUrl: string | null;
  onScanReady: (scan: FoodScanResult, previewUrl?: string) => void;
  onChangeGoal: (goal: HealthGoal) => void;
  onPlayAudio: (base64?: string, fallbackText?: string) => void;
  onRecordDecision: (scanId: string, decision: "skipped" | "swapped" | "kept") => void;
  onClearScan: () => void;
}

const GOALS: Array<{ id: HealthGoal; label: string }> = [
  { id: "gym_cut", label: "Fat loss" },
  { id: "muscle_gain", label: "Muscle" },
  { id: "diabetic_parent", label: "Low sugar" },
  { id: "clean_daily", label: "Clean daily" },
];

function verdictMeta(verdict: FoodScanResult["verdict"]): {
  label: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
} {
  if (verdict === "clean") {
    return {
      label: "Clean fit",
      textClass: "text-[var(--color-status-positive)]",
      bgClass: "bg-[var(--color-status-positive-bg)]",
      borderClass: "border-[var(--color-status-positive)]",
    };
  }
  if (verdict === "caution") {
    return {
      label: "Watch closely",
      textClass: "text-[var(--color-status-caution)]",
      bgClass: "bg-[var(--color-status-caution-bg)]",
      borderClass: "border-[var(--color-status-caution)]",
    };
  }
  if (verdict === "avoid") {
    return {
      label: "High blind spots",
      textClass: "text-[var(--color-status-negative)]",
      bgClass: "bg-[var(--color-status-negative-bg)]",
      borderClass: "border-[var(--color-status-negative)]",
    };
  }
  return {
    label: "Label unreadable",
    textClass: "text-[var(--color-text-secondary)]",
    bgClass: "bg-[var(--color-bg-raised)]",
    borderClass: "border-[var(--color-border-input)]",
  };
}

function sourceBadgeLabel(source: FoodScanResult["extractionSource"]): string {
  switch (source) {
    case "openfoodfacts":
      return "Matched in Open Food Facts";
    case "document-ai-parse":
      return "Read from nutrition table";
    case "product-estimate":
      return "Estimated product profile";
    case "sample-label":
      return "Real sample label";
  }
}

export function FoodScannerStudio({
  goal,
  language,
  activeScan,
  lastPhotoUrl,
  onScanReady,
  onChangeGoal,
  onPlayAudio,
  onRecordDecision,
  onClearScan,
}: FoodScannerStudioProps) {
  const [productQuery, setProductQuery] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStepLabel, setScanStepLabel] = useState("Reading product…");
  const [isRechecking, setIsRechecking] = useState(false);
  const [showRawText, setShowRawText] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [qaInput, setQaInput] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const [isRecordingQa, setIsRecordingQa] = useState(false);
  const [qaByScan, setQaByScan] = useState<
    Record<string, Array<{ q: string; a: string; audioBase64?: string }>>
  >({});

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const qaHistory = activeScan ? (qaByScan[activeScan.id] ?? []) : [];

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const startCamera = async () => {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Camera access is unavailable in this browser. Upload a photo or search by product name.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setError("Camera permission denied. Upload a photo from your device or search by name above.");
    }
  };

  const scanFile = async (file: File) => {
    setError(null);
    setIsScanning(true);
    setScanStepLabel("Reading front pack or nutrition table…");
    stopCamera();

    const previewUrl = URL.createObjectURL(file);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("goal", goal);
      form.append("language", language);

      const res = await fetch("/api/scan", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not analyze this photo");

      onScanReady(data.scan as FoodScanResult, previewUrl);
      onPlayAudio(data.scan.spokenAudioBase64, data.scan.spokenVerdict);
    } catch (err) {
      URL.revokeObjectURL(previewUrl);
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setIsScanning(false);
    }
  };

  const captureFromViewfinder = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `product-${Date.now()}.jpg`, { type: "image/jpeg" });
        void scanFile(file);
      },
      "image/jpeg",
      0.92
    );
  };

  const scanByQuery = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed || isScanning) return;
    setError(null);
    setIsScanning(true);
    setScanStepLabel(`Looking up “${trimmed}”…`);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productQuery: trimmed, goal, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Product not found");
      onScanReady(data.scan as FoodScanResult);
      onPlayAudio(data.scan.spokenAudioBase64, data.scan.spokenVerdict);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setIsScanning(false);
    }
  };

  const scanSample = async (sampleId: string) => {
    if (isScanning) return;
    setError(null);
    setIsScanning(true);
    setScanStepLabel("Running deterministic label check…");
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sampleId, goal, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sample scan failed");
      onScanReady(data.scan as FoodScanResult);
      onPlayAudio(data.scan.spokenAudioBase64, data.scan.spokenVerdict);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sample scan failed");
    } finally {
      setIsScanning(false);
    }
  };

  const handleGoalRecheck = async (nextGoal: HealthGoal) => {
    onChangeGoal(nextGoal);
    if (!activeScan || isRechecking) return;
    setIsRechecking(true);
    setError(null);
    try {
      const res = await fetch("/api/scan/recheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scan: activeScan, goal: nextGoal, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not recheck goal");
      onScanReady(data.scan as FoodScanResult, lastPhotoUrl ?? undefined);
      onPlayAudio(data.scan.spokenAudioBase64, data.scan.spokenVerdict);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Goal switch failed");
    } finally {
      setIsRechecking(false);
    }
  };

  const askTextQuestion = async (question: string) => {
    if (!activeScan || !question.trim() || isAsking) return;
    setIsAsking(true);
    setError(null);
    try {
      const res = await fetch("/api/scan/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: question.trim(), language, scan: activeScan }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Question failed");

      setQaByScan((prev) => ({
        ...prev,
        [activeScan.id]: [
          ...(prev[activeScan.id] ?? []),
          { q: data.question, a: data.answer, audioBase64: data.audioBase64 },
        ],
      }));
      onPlayAudio(data.audioBase64, data.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Question failed");
    } finally {
      setIsAsking(false);
    }
  };

  const toggleQaMic = async () => {
    if (!activeScan) return;
    if (isRecordingQa) {
      mediaRecRef.current?.stop();
      setIsRecordingQa(false);
      return;
    }
    setError(null);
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
        setIsAsking(true);
        try {
          const wav = await convertBlobToWav16k(raw).catch(() => raw);
          const form = new FormData();
          form.append("audio", wav, wav.type.includes("wav") ? "question.wav" : "question.webm");
          form.append("language", language);
          form.append("scan", JSON.stringify(activeScan));
          const res = await fetch("/api/scan/ask", { method: "POST", body: form });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Voice question failed");
          setQaByScan((prev) => ({
            ...prev,
            [activeScan.id]: [
              ...(prev[activeScan.id] ?? []),
              { q: data.question, a: data.answer, audioBase64: data.audioBase64 },
            ],
          }));
          onPlayAudio(data.audioBase64, data.answer);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Voice question failed");
        } finally {
          setIsAsking(false);
        }
      };
      mediaRecRef.current = rec;
      rec.start();
      setIsRecordingQa(true);
    } catch {
      setError("Allow microphone permission or type your question below.");
    }
  };

  const verdictStyle = activeScan ? verdictMeta(activeScan.verdict) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] gap-6 items-start">
      {/* LEFT COLUMN: FRONT/BACK CAPTURE + DIRECT PRODUCT SEARCH */}
      <div className="rounded-[24px] bg-[var(--color-bg-surface)] p-4 shadow-surface space-y-4 min-w-0">
        {/* Direct Indian Product Search */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void scanByQuery(productQuery);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-[var(--color-text-muted)]"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              disabled={isScanning}
              placeholder="Search Indian product — e.g. Cornetto, Maggi"
              aria-label="Search packaged Indian food product"
              className="h-11 w-full rounded-[10px] border border-[var(--color-border-input)] bg-[var(--color-bg-page)] ps-9 pe-3 text-base sm:text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-border-selected)] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isScanning || !productQuery.trim()}
            className="btn-press h-11 shrink-0 rounded-[10px] bg-[var(--color-bg-ink)] px-4 text-sm font-medium text-[var(--color-text-on-ink)] disabled:opacity-40 cursor-pointer"
          >
            Check
          </button>
        </form>

        {/* Camera / Photo Capture Stage (concentric: 8px inner + 16px outer = 24px) */}
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[8px] bg-[var(--color-bg-camera)]">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${cameraActive ? "opacity-100" : "opacity-0"}`}
          />

          {!cameraActive && lastPhotoUrl && !isScanning && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={lastPhotoUrl}
              alt="Last scanned product"
              className="absolute inset-0 h-full w-full object-cover outline-1 -outline-offset-1 outline-black/10"
            />
          )}

          {isScanning ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--color-bg-camera-pill)] p-6 text-center">
              <Loader2
                className="h-7 w-7 motion-safe:animate-spin text-[var(--color-text-on-ink)]"
                strokeWidth={1.5}
              />
              <p className="mt-3 text-sm font-medium text-[var(--color-text-on-ink)]">
                {scanStepLabel}
              </p>
            </div>
          ) : cameraActive ? (
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={stopCamera}
                className="btn-press inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[var(--color-bg-camera-pill)] ps-3 pe-3.5 text-xs font-medium text-[var(--color-text-on-ink)] cursor-pointer"
              >
                <CameraOff className="h-4 w-4" strokeWidth={1.75} />
                Close
              </button>
              <button
                type="button"
                onClick={captureFromViewfinder}
                className="btn-press inline-flex h-10 items-center gap-2 rounded-[10px] bg-[var(--color-accent-solid)] ps-4 pe-5 text-sm font-medium text-[var(--color-text-on-ink)] hover:bg-[var(--color-accent-hover)] cursor-pointer"
              >
                <Camera className="h-4 w-4" strokeWidth={1.75} />
                Capture &amp; check
              </button>
            </div>
          ) : (
            <div
              className={`absolute inset-0 flex flex-col items-center justify-center p-6 text-center ${
                lastPhotoUrl ? "bg-[var(--color-bg-camera-pill)]" : ""
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[var(--color-bg-camera-well)] text-[var(--color-text-on-ink)]">
                <ImagePlus className="h-5 w-5" strokeWidth={1.5} />
              </div>
              <h3 className="mt-4 text-lg font-medium leading-[1.25] text-[var(--color-text-on-ink)] text-balance">
                Snap front or back of any packet
              </h3>
              <p className="mt-1.5 max-w-[38ch] text-sm leading-[1.5] text-[var(--color-text-on-camera-muted)] text-pretty">
                Front photos look up verified Indian nutrition data. Back photos read every printed ingredient and INS code.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-press inline-flex h-11 items-center gap-2 rounded-[10px] bg-[var(--color-accent-solid)] ps-4 pe-5 text-sm font-medium text-[var(--color-text-on-ink)] hover:bg-[var(--color-accent-hover)] cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" strokeWidth={1.75} />
                  Upload or snap photo
                </button>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="btn-press inline-flex h-11 items-center gap-2 rounded-[10px] bg-[var(--color-bg-camera-well)] ps-3.5 pe-4 text-sm font-medium text-[var(--color-text-on-ink)] cursor-pointer"
                >
                  <Camera className="h-4 w-4" strokeWidth={1.75} />
                  Live camera
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void scanFile(file);
            }}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="border-s-2 border-[var(--color-status-negative)] bg-[var(--color-status-negative-bg)] px-3.5 py-2.5 text-sm text-[var(--color-text-primary)]"
          >
            {error}
          </div>
        )}

        {/* Quick Real Sample Labels */}
        <div className="space-y-2 pt-1">
          <div className="text-xs font-medium text-[var(--color-text-muted)]">
            Or test a real Indian label
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_REAL_LABELS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={isScanning}
                onClick={() => void scanSample(sample.id)}
                className="btn-press h-9 rounded-[10px] bg-[var(--color-bg-raised)] px-3 text-xs font-medium text-[var(--color-text-primary)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {sample.chipLabel}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: EDITORIAL NUTRITION & BLIND-SPOT VERDICT SHEET */}
      <div className="rounded-[24px] bg-[var(--color-bg-surface)] p-6 shadow-surface min-w-0">
        {!activeScan ? (
          <div className="space-y-5 py-4">
            <div className="space-y-2">
              <h3 className="font-display text-3xl leading-[1.12] tracking-[-0.015em] text-[var(--color-text-primary)] text-balance">
                Honest ingredient decoding, never guessed zeros.
              </h3>
              <p className="max-w-[54ch] text-sm leading-[1.55] text-[var(--color-text-secondary)] text-pretty">
                Upload the front of an ice-cream cup, protein bar, or snack — or search its name — to check real sugar load, palm oil, and FSSAI INS additives against your training goal.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="rounded-[12px] bg-[var(--color-bg-page)] p-4">
                <div className="text-sm font-medium text-[var(--color-text-primary)]">
                  Front-of-pack lookup
                </div>
                <p className="mt-1 text-xs leading-[1.5] text-[var(--color-text-secondary)]">
                  Identifies brand SKUs in Open Food Facts when no nutrition table is visible on the front photo.
                </p>
              </div>
              <div className="rounded-[12px] bg-[var(--color-bg-page)] p-4">
                <div className="text-sm font-medium text-[var(--color-text-primary)]">
                  Strict missing-value honesty
                </div>
                <p className="mt-1 text-xs leading-[1.5] text-[var(--color-text-secondary)]">
                  If sugar grams cannot be read or verified, BlindSpot tells you plainly instead of reporting zero sugar.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Header Row: Product Identity + Score */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                {lastPhotoUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={lastPhotoUrl}
                    alt={activeScan.productName}
                    className="h-14 w-14 shrink-0 rounded-[10px] object-cover outline-1 -outline-offset-1 outline-black/10"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-[8px] px-2.5 py-0.5 text-xs font-medium ${verdictStyle?.bgClass} ${verdictStyle?.textClass}`}
                    >
                      {verdictStyle?.label}
                    </span>
                    <span className="text-xs text-[var(--color-text-muted)]">
                      {sourceBadgeLabel(activeScan.extractionSource)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-xl font-semibold leading-[1.2] tracking-[-0.01em] text-[var(--color-text-primary)] break-words">
                    {activeScan.productName}
                  </h3>
                  {activeScan.lookupNote && (
                    <p className="mt-1 text-xs leading-[1.45] text-[var(--color-text-muted)]">
                      {activeScan.lookupNote}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3 shrink-0">
                <div className="text-end">
                  <div className="text-xs text-[var(--color-text-muted)]">Score</div>
                  <div
                    className={`font-mono text-3xl font-medium leading-[1.1] tabular-nums ${verdictStyle?.textClass}`}
                  >
                    {activeScan.score !== null ? activeScan.score : "—"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClearScan}
                  aria-label="Clear scan result"
                  className="btn-press flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-raised)] hover:text-[var(--color-text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {/* Spoken Verdict Callout */}
            <div
              className={`flex items-start justify-between gap-3 rounded-[12px] bg-[var(--color-bg-page)] p-4 border-s-2 ${verdictStyle?.borderClass}`}
            >
              <p className="text-sm leading-[1.55] text-[var(--color-text-primary)] text-pretty">
                {activeScan.spokenVerdict}
              </p>
              <button
                type="button"
                onClick={() => onPlayAudio(activeScan.spokenAudioBase64, activeScan.spokenVerdict)}
                aria-label="Play spoken verdict"
                className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-bg-surface)] shadow-surface text-[var(--color-accent-text)] cursor-pointer"
              >
                <Volume2 className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Goal Recheck Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--color-text-muted)]">
                Score for goal
              </span>
              <div className="flex flex-wrap gap-1.5">
                {GOALS.map((g) => {
                  const active = goal === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      disabled={isRechecking}
                      onClick={() => void handleGoalRecheck(g.id)}
                      className={`btn-press h-8 rounded-[8px] px-2.5 text-xs font-medium cursor-pointer disabled:opacity-50 ${
                        active
                          ? "bg-[var(--color-bg-ink)] text-[var(--color-text-on-ink)]"
                          : "bg-[var(--color-bg-raised)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Key Nutrition Telemetry Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-[12px] bg-[var(--color-bg-page)] p-3">
                <div className="text-xs text-[var(--color-text-muted)]">
                  Sugar ({activeScan.nutrition.basisLabel})
                </div>
                <div
                  className={`mt-1 font-mono text-xl font-medium tabular-nums ${
                    activeScan.sugarGramsUsed !== null && activeScan.sugarGramsUsed >= 12
                      ? "text-[var(--color-status-negative)]"
                      : "text-[var(--color-text-primary)]"
                  }`}
                >
                  {activeScan.sugarGramsUsed !== null ? `${activeScan.sugarGramsUsed} g` : "Not read"}
                </div>
                <div className="mt-0.5 text-xs tabular-nums text-[var(--color-text-muted)]">
                  {activeScan.sugarCubesPer100g !== null
                    ? `${activeScan.sugarCubesPer100g} tsp · ${activeScan.whoSugarPct}% WHO`
                    : "Scan back table"}
                </div>
              </div>

              <div className="rounded-[12px] bg-[var(--color-bg-page)] p-3">
                <div className="text-xs text-[var(--color-text-muted)]">Protein</div>
                <div className="mt-1 font-mono text-xl font-medium tabular-nums text-[var(--color-text-primary)]">
                  {activeScan.nutrition.proteinPer100g !== null
                    ? `${activeScan.nutrition.proteinPer100g} g`
                    : "—"}
                </div>
                <div className="mt-0.5 text-xs tabular-nums text-[var(--color-text-muted)]">
                  {activeScan.proteinCaloriePct !== null
                    ? `${activeScan.proteinCaloriePct}% of kcal`
                    : "Not listed"}
                </div>
              </div>

              <div className="rounded-[12px] bg-[var(--color-bg-page)] p-3">
                <div className="text-xs text-[var(--color-text-muted)]">Calories</div>
                <div className="mt-1 font-mono text-xl font-medium tabular-nums text-[var(--color-text-primary)]">
                  {activeScan.nutrition.caloriesPer100g !== null
                    ? `${activeScan.nutrition.caloriesPer100g}`
                    : "—"}
                </div>
                <div className="mt-0.5 text-xs tabular-nums text-[var(--color-text-muted)]">
                  {activeScan.treadmillMinsToBurn !== null
                    ? `${activeScan.treadmillMinsToBurn} min brisk walk`
                    : "Not listed"}
                </div>
              </div>

              <div className="rounded-[12px] bg-[var(--color-bg-page)] p-3">
                <div className="text-xs text-[var(--color-text-muted)]">Glucose spike risk</div>
                <div
                  className={`mt-1 font-mono text-xl font-medium tabular-nums ${
                    activeScan.prism.bloodSugarSpike >= 0.65
                      ? "text-[var(--color-status-negative)]"
                      : activeScan.prism.bloodSugarSpike >= 0.4
                        ? "text-[var(--color-status-caution)]"
                        : "text-[var(--color-status-positive)]"
                  }`}
                >
                  {Math.round(activeScan.prism.bloodSugarSpike * 100)}%
                </div>
                <div className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                  Prism signal
                </div>
              </div>
            </div>

            {/* Caught Blind Spots */}
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
                  Caught blind spots
                </h4>
                <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
                  {activeScan.flags.length} {activeScan.flags.length === 1 ? "flag" : "flags"}
                </span>
              </div>

              {activeScan.flags.length === 0 ? (
                <p className="text-sm leading-[1.5] text-[var(--color-text-secondary)]">
                  No high-risk additives, refined oils, or hidden sugar aliases found in the listed ingredients.
                </p>
              ) : (
                <div className="space-y-3">
                  {activeScan.flags.map((flag) => (
                    <div
                      key={flag.id}
                      className={`ps-3.5 py-0.5 ${
                        flag.severity === "high"
                          ? "border-s-2 border-[var(--color-status-negative)]"
                          : flag.severity === "medium"
                            ? "border-s-2 border-[var(--color-status-caution)]"
                            : "border-s-2 border-[var(--color-accent-solid)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-sm font-medium text-[var(--color-text-primary)]">
                          {flag.title}
                        </span>
                        {flag.code && (
                          <span className="font-mono text-xs text-[var(--color-text-muted)]">
                            {flag.code}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm leading-[1.5] text-[var(--color-text-secondary)] text-pretty">
                        {flag.explanation}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cleaner Indian Swaps */}
            {activeScan.swaps.length > 0 && (
              <div className="space-y-2.5 border-t border-[var(--color-border-subtle)] pt-5">
                <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
                  Cleaner Indian swaps
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeScan.swaps.slice(0, 2).map((swap, i) => (
                    <div
                      key={`${swap.name}-${i}`}
                      className="rounded-[12px] bg-[var(--color-bg-page)] p-3.5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-[var(--color-text-primary)]">
                          {swap.name}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)] shrink-0">
                          {swap.approxPriceInr}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-[1.5] text-[var(--color-text-secondary)]">
                        {swap.whyBetter}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Habit Streak Decision */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-5">
              <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                Log your call for today’s streak
              </span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: "skipped", label: "Skipped it" },
                    { id: "swapped", label: "Swapped it" },
                    { id: "kept", label: "Keeping it" },
                  ] as const
                ).map((opt) => {
                  const selected = activeScan.decision === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onRecordDecision(activeScan.id, opt.id)}
                      className={`btn-press inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-xs font-medium cursor-pointer ${
                        selected
                          ? "bg-[var(--color-bg-ink)] text-[var(--color-text-on-ink)]"
                          : "bg-[var(--color-bg-raised)] text-[var(--color-text-primary)]"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Voice & Text Follow-up Q&A */}
            <div className="space-y-3 border-t border-[var(--color-border-subtle)] pt-5">
              <div className="text-xs font-medium text-[var(--color-text-muted)]">
                Ask about this product in your chosen language
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAsking}
                  onClick={() => void toggleQaMic()}
                  aria-label={isRecordingQa ? "Stop recording question" : "Ask by voice"}
                  className={`btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-[var(--color-text-on-ink)] cursor-pointer disabled:opacity-50 ${
                    isRecordingQa
                      ? "bg-[var(--color-status-negative)]"
                      : "bg-[var(--color-bg-ink)]"
                  }`}
                >
                  {isAsking ? (
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} />
                  ) : isRecordingQa ? (
                    <Square className="h-4 w-4 fill-current" />
                  ) : (
                    <Mic className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </button>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const q = qaInput.trim();
                    if (!q) return;
                    setQaInput("");
                    void askTextQuestion(q);
                  }}
                  className="flex flex-1 items-center gap-2 min-w-0"
                >
                  <input
                    type="text"
                    value={qaInput}
                    onChange={(e) => setQaInput(e.target.value)}
                    disabled={isAsking || isRecordingQa}
                    placeholder="Is this okay after legs day?"
                    className="h-11 min-w-0 flex-1 rounded-[10px] border border-[var(--color-border-input)] bg-[var(--color-bg-page)] px-3 text-base sm:text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-border-selected)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isAsking || !qaInput.trim()}
                    aria-label="Send question"
                    className="btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-bg-ink)] text-[var(--color-text-on-ink)] disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </form>
              </div>

              {qaHistory.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  {qaHistory.map((item, idx) => (
                    <div
                      key={`${activeScan.id}-qa-${idx}`}
                      className="rounded-[12px] bg-[var(--color-bg-page)] p-3.5 space-y-1.5"
                    >
                      <div className="text-xs font-medium text-[var(--color-text-muted)]">
                        {item.q}
                      </div>
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm leading-[1.5] text-[var(--color-text-primary)] text-pretty">
                          {item.a}
                        </p>
                        <button
                          type="button"
                          onClick={() => onPlayAudio(item.audioBase64, item.a)}
                          aria-label="Replay spoken answer"
                          className="shrink-0 p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                        >
                          <Volume2 className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Raw OCR Disclosure */}
            {activeScan.rawOcrText && (
              <div className="border-t border-[var(--color-border-subtle)] pt-4">
                <button
                  type="button"
                  onClick={() => setShowRawText((v) => !v)}
                  aria-expanded={showRawText}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] cursor-pointer"
                >
                  {showRawText ? (
                    <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                  Inspect text read from photo
                </button>
                {showRawText && (
                  <pre className="mt-2.5 max-h-40 overflow-auto overscroll-contain rounded-[10px] bg-[var(--color-bg-page)] p-3 font-mono text-xs leading-[1.5] text-[var(--color-text-secondary)] whitespace-pre-wrap">
                    {activeScan.rawOcrText}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
