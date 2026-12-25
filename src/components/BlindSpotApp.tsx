"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Layers, Loader2, Terminal } from "lucide-react";
import { PRESET_PACKS } from "@/lib/packs";
import { playCanvasCue } from "@/lib/sound-fx";
import type {
  DemoStep,
  SessionState,
  SSEPayload,
  SupportedLanguage,
  TopicPack,
  TranscriptEntry,
} from "@/types/blindspot";
import { TopBar } from "./TopBar";
import { WhiteboardCanvas } from "./Whiteboard/WhiteboardCanvas";
import { VoiceDock } from "./VoiceDock";
import { TelemetryRail } from "./TelemetryRail";
import { PdfUploadModal } from "./PdfUploadModal";
import { ReportCardModal } from "./ReportCardModal";
import { SamvaadSetupModal } from "./SamvaadSetupModal";

interface HealthInfo {
  mode: "demo" | "sarvam-live" | "samvaad-agent";
  sarvamConfigured: boolean;
  samvaadConfigured: boolean;
  samvaadEmbedAppId: string | null;
  maxSessionSec: number;
}

export function BlindSpotApp() {
  const [packs, setPacks] = useState<TopicPack[]>(PRESET_PACKS);
  const [session, setSession] = useState<SessionState | null>(null);
  const [health, setHealth] = useState<HealthInfo>({
    mode: "demo",
    sarvamConfigured: false,
    samvaadConfigured: false,
    samvaadEmbedAppId: null,
    maxSessionSec: 90,
  });
  const [language, setLanguage] = useState<SupportedLanguage>("hi-IN");
  const [secondsLeft, setSecondsLeft] = useState(90);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isGrading, setIsGrading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [showSamvaadModal, setShowSamvaadModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [mobileTab, setMobileTab] = useState<"canvas" | "telemetry">("canvas");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenIdRef = useRef<string | null>(null);
  const lastToolEventIdRef = useRef<string | null>(null);
  const highestRevisionRef = useRef<number>(0);

  const playCoachVoice = useCallback(
    (entry: TranscriptEntry) => {
      if (isMuted) return;

      // Stop any ongoing audio/speech
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }

      // 1. Real Sarvam Bulbul v4 Flash audio if present
      if (entry.audioBase64) {
        try {
          const audio = new Audio(`data:audio/wav;base64,${entry.audioBase64}`);
          audioElRef.current = audio;
          setIsSpeaking(true);
          audio.onended = () => setIsSpeaking(false);
          audio.onerror = () => setIsSpeaking(false);
          void audio.play().catch(() => setIsSpeaking(false));
          return;
        } catch {
          setIsSpeaking(false);
        }
      }

      // 2. Clean browser Web Speech fallback for Demo Mode
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          const utter = new SpeechSynthesisUtterance(entry.text);
          utter.lang = entry.language ?? language;
          utter.rate = 1.05;
          setIsSpeaking(true);
          utter.onend = () => setIsSpeaking(false);
          utter.onerror = () => setIsSpeaking(false);
          window.speechSynthesis.speak(utter);
        } catch {
          setIsSpeaking(false);
        }
      }
    },
    [isMuted, language]
  );

  const startFreshSession = useCallback(
    async (packId: string, lang: SupportedLanguage) => {
      setErrorBanner(null);
      setShowReportModal(false);
      highestRevisionRef.current = 0;

      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId, language: lang }),
      });
      if (!res.ok) {
        throw new Error("Could not create BlindSpot session");
      }
      const data = (await res.json()) as { session: SessionState };
      highestRevisionRef.current = data.session.revision;
      setSession(data.session);
      setSecondsLeft(data.session.maxDurationSec);
      lastSpokenIdRef.current = data.session.transcript[0]?.id ?? null;
    },
    []
  );

  // Initial boot: load health + create first session ("How Caching Works")
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [healthRes, packsRes] = await Promise.all([
          fetch("/api/health"),
          fetch("/api/sessions"),
        ]);
        if (!cancelled && healthRes.ok) {
          const h = (await healthRes.json()) as HealthInfo;
          setHealth(h);
        }
        if (!cancelled && packsRes.ok) {
          const p = (await packsRes.json()) as { packs?: TopicPack[] };
          if (p.packs && p.packs.length > 0) setPacks(p.packs);
        }
        if (!cancelled) {
          await startFreshSession("caching", "hi-IN");
        }
      } catch (err) {
        if (!cancelled) {
          setErrorBanner(err instanceof Error ? err.message : "Failed to initialize studio");
        }
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, [startFreshSession]);

  // Optional Samvaad embed widget loader when NEXT_PUBLIC_SAMVAAD_APP_ID is configured
  useEffect(() => {
    if (!health.samvaadEmbedAppId) return;
    const existing = document.getElementById("sarvam-voice-agents-embed-script");
    if (existing) return;

    const script = document.createElement("script");
    script.id = "sarvam-voice-agents-embed-script";
    script.src = "https://cdn.jsdelivr.net/npm/@sarvam/voice-agents-embed@1.0.0";
    script.async = true;
    script.setAttribute("data-app-id", health.samvaadEmbedAppId);
    document.body.appendChild(script);
  }, [health.samvaadEmbedAppId]);

  // Live SSE subscription to session snapshots (handles Samvaad webhooks + async Prism updates!)
  useEffect(() => {
    if (!session?.id) return;
    const es = new EventSource(`/api/sessions/${session.id}/stream`);

    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as SSEPayload;
        if (payload.type === "snapshot" && payload.session) {
          if (payload.revision >= highestRevisionRef.current) {
            highestRevisionRef.current = payload.revision;
            setSession(payload.session);
          }
        }
      } catch {
        // Ignore malformed heartbeat
      }
    };

    return () => {
      es.close();
    };
  }, [session?.id]);

  // Auto-speak newest coach response & play subtle canvas sound cue on fault/heal
  useEffect(() => {
    if (!session) return;
    const latestTool = session.toolEvents[0];
    if (latestTool && latestTool.id !== lastToolEventIdRef.current) {
      lastToolEventIdRef.current = latestTool.id;
      if (!isMuted) {
        if (latestTool.tool === "inject_fault") playCanvasCue("fault");
        else if (latestTool.tool === "resolve_fault") playCanvasCue("heal");
        else if (latestTool.tool === "reveal_step") playCanvasCue("reveal");
      }
    }

    const last = session.transcript[session.transcript.length - 1];
    if (last && last.role === "coach" && last.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = last.id;
      playCoachVoice(last);
    }
  }, [session, isMuted, playCoachVoice]);

  const handleFinishAndGrade = useCallback(async () => {
    if (!session || isGrading) return;
    setIsGrading(true);
    try {
      const res = await fetch(`/api/sessions/${session.id}/report`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.session) {
        highestRevisionRef.current = data.session.revision;
        setSession(data.session);
        setShowReportModal(true);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Grading failed");
    } finally {
      setIsGrading(false);
    }
  }, [session, isGrading]);

  // 90-second hard session timer (starts on first spoken/typed turn)
  useEffect(() => {
    if (!session || session.status !== "active" || !session.startedAt) return;

    const tick = setInterval(() => {
      const elapsed = Math.floor((Date.now() - session.startedAt!) / 1000);
      const remaining = Math.max(0, session.maxDurationSec - elapsed);
      setSecondsLeft(remaining);
      if (remaining === 0) {
        clearInterval(tick);
        void handleFinishAndGrade();
      }
    }, 500);

    return () => clearInterval(tick);
  }, [session, handleFinishAndGrade]);

  const handleSendText = async (text: string, overrideLang?: SupportedLanguage) => {
    if (!session || isProcessing) return;
    setIsProcessing(true);
    setErrorBanner(null);

    try {
      const res = await fetch(`/api/sessions/${session.id}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          language: overrideLang ?? language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to process turn");
      }
      if (data.session && data.session.revision >= highestRevisionRef.current) {
        highestRevisionRef.current = data.session.revision;
        setSession(data.session);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Turn failed");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSendAudio = async (audioBlob: Blob) => {
    if (!session || isProcessing) return;
    setIsProcessing(true);
    setErrorBanner(null);

    try {
      const form = new FormData();
      const isWav = audioBlob.type.includes("wav");
      form.append("audio", audioBlob, isWav ? "utterance.wav" : "utterance.webm");
      form.append("language", language);

      const res = await fetch(`/api/sessions/${session.id}/turn`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Audio transcription failed");
      }
      if (data.session && data.session.revision >= highestRevisionRef.current) {
        highestRevisionRef.current = data.session.revision;
        setSession(data.session);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Audio turn failed");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRunDemoStep = (step: DemoStep) => {
    setLanguage(step.language);
    void handleSendText(step.utterance, step.language);
  };

  const handleCompiledPdf = (pack: TopicPack, nextSession: SessionState) => {
    setPacks((prev) => [...prev, pack]);
    highestRevisionRef.current = nextSession.revision;
    setSession(nextSession);
    setSecondsLeft(nextSession.maxDurationSec);
    lastSpokenIdRef.current = nextSession.transcript[0]?.id ?? null;
  };

  if (!session) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#090B0F] text-slate-300">
        <div className="flex items-center gap-2.5 font-mono text-xs">
          <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
          Initializing BlindSpot Whiteboard...
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full flex-col bg-[#090B0F] overflow-hidden">
      <TopBar
        packs={packs}
        activePackId={session.pack.id}
        mode={health.mode}
        secondsLeft={secondsLeft}
        isTimerRunning={session.status === "active"}
        isMuted={isMuted}
        isGrading={isGrading}
        onSelectPack={(packId) => void startFreshSession(packId, language)}
        onOpenPdfUpload={() => setShowPdfModal(true)}
        onOpenSamvaadSetup={() => setShowSamvaadModal(true)}
        onToggleMute={() => {
          setIsMuted((m) => {
            if (!m && typeof window !== "undefined" && "speechSynthesis" in window) {
              window.speechSynthesis.cancel();
            }
            return !m;
          });
        }}
        onFinishAndGrade={() => void handleFinishAndGrade()}
        onReset={() => void startFreshSession(session.pack.id, language)}
      />

      {errorBanner && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-red-500/40 bg-red-950/60 px-4 py-1.5 text-xs text-red-200"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="font-mono text-[10px] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mobile View Switcher */}
      <div className="flex lg:hidden border-b border-[#222A38] bg-[#0D1016]">
        <button
          type="button"
          onClick={() => setMobileTab("canvas")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium border-b-2 ${
            mobileTab === "canvas"
              ? "border-amber-400 text-amber-200"
              : "border-transparent text-slate-400"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Whiteboard
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("telemetry")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium border-b-2 ${
            mobileTab === "telemetry"
              ? "border-amber-400 text-amber-200"
              : "border-transparent text-slate-400"
          }`}
        >
          <Terminal className="h-3.5 w-3.5" />
          Prism &amp; Dialogue
        </button>
      </div>

      {/* Main Split Studio */}
      <main className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left: Interactive Feynman Whiteboard + Floating Voice Dock */}
        <div
          className={`${
            mobileTab === "canvas" ? "flex" : "hidden"
          } lg:flex flex-1 flex-col min-w-0 min-h-0`}
        >
          <WhiteboardCanvas
            session={session}
            isProcessing={isProcessing}
            onRunDemoStep={handleRunDemoStep}
          />
          <VoiceDock
            language={language}
            sarvamLive={health.sarvamConfigured}
            isProcessing={isProcessing}
            isSpeaking={isSpeaking}
            onChangeLanguage={setLanguage}
            onSendText={(t) => handleSendText(t)}
            onSendAudio={handleSendAudio}
          />
        </div>

        {/* Right: Sarvam Prism Heatmap + Live Dialogue + Tool SSE Feed */}
        <div
          className={`${
            mobileTab === "telemetry" ? "flex" : "hidden"
          } lg:flex w-full lg:w-[390px] xl:w-[420px] shrink-0 min-h-0`}
        >
          <TelemetryRail session={session} onReplayCoachEntry={playCoachVoice} />
        </div>
      </main>

      {/* Modals */}
      <PdfUploadModal
        isOpen={showPdfModal}
        language={language}
        onClose={() => setShowPdfModal(false)}
        onCompiled={handleCompiledPdf}
      />

      <ReportCardModal
        report={showReportModal ? session.report : null}
        topicTitle={session.pack.title}
        onClose={() => setShowReportModal(false)}
        onRetry={() => void startFreshSession(session.pack.id, language)}
      />

      <SamvaadSetupModal
        isOpen={showSamvaadModal}
        session={session}
        mode={health.mode}
        onClose={() => setShowSamvaadModal(false)}
      />
    </div>
  );
}
