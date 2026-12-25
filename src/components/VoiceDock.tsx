"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, Send, Square } from "lucide-react";
import { convertBlobToWav16k } from "@/lib/audio-wav";
import type { SupportedLanguage } from "@/types/blindspot";

interface VoiceDockProps {
  language: SupportedLanguage;
  sarvamLive: boolean;
  isProcessing: boolean;
  isSpeaking: boolean;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onSendText: (text: string) => Promise<void>;
  onSendAudio: (blob: Blob) => Promise<void>;
}

interface BrowserSpeechRecognitionEvent {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
      isFinal: boolean;
    };
    length: number;
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const LANGUAGES: Array<{ code: SupportedLanguage; label: string }> = [
  { code: "hi-IN", label: "Hinglish" },
  { code: "en-IN", label: "English" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
];

export function VoiceDock({
  language,
  sarvamLive,
  isProcessing,
  isSpeaking,
  onChangeLanguage,
  onSendText,
  onSendAudio,
}: VoiceDockProps) {
  const [inputText, setInputText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [livePreview, setLivePreview] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const capturedTranscriptRef = useRef("");

  useEffect(() => {
    return () => {
      mediaRecorderRef.current?.stop();
      speechRecRef.current?.stop();
    };
  }, []);

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    if (speechRecRef.current) {
      speechRecRef.current.stop();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    setMicError(null);
    setLivePreview("");
    capturedTranscriptRef.current = "";

    // Mode A: Real Sarvam Saaras v4 audio recording when API key is configured
    if (sarvamLive) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";
        const recorder = new MediaRecorder(stream, { mimeType });
        chunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const rawBlob = new Blob(chunksRef.current, { type: mimeType });
          if (rawBlob.size > 1200) {
            try {
              const wavBlob = await convertBlobToWav16k(rawBlob);
              await onSendAudio(wavBlob);
            } catch {
              await onSendAudio(rawBlob);
            }
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        setIsRecording(true);
      } catch {
        setMicError("Mic permission blocked — type your explanation below or allow mic access.");
      }
      return;
    }

    // Mode B: Demo Mode -> use browser Web Speech API so live speaking works right now without an API key
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setMicError(
        "Browser speech recognition unavailable here — type below or use Quick Test buttons (Saaras v4 activates once SARVAM_API_KEY is added)."
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = language;
      rec.interimResults = true;
      rec.continuous = true;

      rec.onresult = (event) => {
        let combined = "";
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript + " ";
        }
        const cleaned = combined.trim();
        capturedTranscriptRef.current = cleaned;
        setLivePreview(cleaned);
      };

      rec.onerror = (ev) => {
        if (ev.error !== "no-speech" && ev.error !== "aborted") {
          setMicError(`Mic error (${ev.error}) — you can also type your explanation below.`);
        }
        setIsRecording(false);
      };

      rec.onend = () => {
        setIsRecording(false);
        const finalText = capturedTranscriptRef.current.trim();
        capturedTranscriptRef.current = "";
        setLivePreview("");
        if (finalText) {
          void onSendText(finalText);
        }
      };

      speechRecRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      setMicError("Could not start microphone — check browser permissions or type below.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text || isProcessing) return;
    setInputText("");
    await onSendText(text);
  };

  return (
    <div className="border-t border-[#222A38] bg-[#0D1016]/95 px-4 py-3 backdrop-blur-md">
      {micError && (
        <div
          role="alert"
          className="mb-2 flex items-center justify-between rounded-md border border-amber-500/40 bg-amber-950/40 px-3 py-1.5 text-xs text-amber-200"
        >
          <span>{micError}</span>
          <button
            type="button"
            onClick={() => setMicError(null)}
            className="ml-2 font-mono text-[10px] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {livePreview && (
        <div className="mb-2 rounded-md border border-amber-500/30 bg-[#151A24] px-3 py-1.5 font-mono text-xs text-amber-100">
          Listening: &ldquo;{livePreview}&rdquo;
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        {/* Big Tactile Mic Toggle Button */}
        <button
          type="button"
          disabled={isProcessing}
          onClick={isRecording ? stopRecording : startRecording}
          aria-label={isRecording ? "Stop speaking and submit" : "Speak explanation aloud"}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold transition cursor-pointer disabled:opacity-50 ${
            isRecording
              ? "border-amber-400 bg-amber-500 text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.35)]"
              : "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
          }`}
        >
          {isRecording ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Stop &amp; Check</span>
              <span className="ml-1 flex items-end gap-0.5 h-3.5">
                <span className="w-0.5 h-full bg-slate-950 animate-eq-1" />
                <span className="w-0.5 h-full bg-slate-950 animate-eq-2" />
                <span className="w-0.5 h-full bg-slate-950 animate-eq-3" />
              </span>
            </>
          ) : isProcessing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Evaluating...</span>
            </>
          ) : (
            <>
              {isSpeaking ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              <span>{sarvamLive ? "Speak (Saaras v4)" : "Speak Aloud"}</span>
            </>
          )}
        </button>

        {/* Language Selector */}
        <div
          role="group"
          aria-label="Spoken language"
          className="inline-flex items-center rounded-lg border border-[#222A38] bg-[#11151C] p-0.5"
        >
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => onChangeLanguage(lang.code)}
              className={`rounded-md px-2 py-1.5 font-mono text-[11px] transition cursor-pointer ${
                language === lang.code
                  ? "bg-[#1F2736] text-slate-100 font-semibold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {lang.label}
            </button>
          ))}
        </div>

        {/* Text Fallback Input */}
        <form onSubmit={handleSubmit} className="flex flex-1 min-w-[220px] items-center gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={isProcessing || isRecording}
            placeholder={
              language === "hi-IN"
                ? 'Explain aloud or type in Hinglish (e.g., "Pehle App Server Redis check karta hai...")'
                : "Explain aloud or type what you would say to the BlindSpot voice agent..."
            }
            aria-label="Type your explanation"
            className="flex-1 rounded-lg border border-[#222A38] bg-[#11151C] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isProcessing || !inputText.trim()}
            aria-label="Send explanation"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#2B3548] bg-[#171C26] text-slate-200 transition hover:border-amber-500/60 hover:text-amber-200 disabled:opacity-40 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
