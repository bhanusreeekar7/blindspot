"use client";

import { useRef, useState } from "react";
import { FileText, FileUp, Loader2, X } from "lucide-react";
import type { SessionState, SupportedLanguage, TopicPack } from "@/types/blindspot";

interface PdfUploadModalProps {
  isOpen: boolean;
  language: SupportedLanguage;
  onClose: () => void;
  onCompiled: (pack: TopicPack, session: SessionState) => void;
}

export function PdfUploadModal({
  isOpen,
  language,
  onClose,
  onCompiled,
}: PdfUploadModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isCompiling, setIsCompiling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleCompile = async () => {
    if (!selectedFile) return;
    setIsCompiling(true);
    setError(null);

    try {
      const form = new FormData();
      form.append("file", selectedFile);
      form.append("language", language);

      const res = await fetch("/api/documents/compile", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to compile study notes");
      }

      onCompiled(data.pack, data.session);
      setSelectedFile(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setIsCompiling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-upload-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#263042] bg-[#11151C] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-amber-400">
              Sarvam Document AI + Sarvam 105B
            </span>
            <h2 id="pdf-upload-title" className="mt-0.5 text-base font-semibold text-slate-100">
              Compile Lecture Notes into a Live Blueprint
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-[#1C2331] hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-400 leading-relaxed">
          Drop a 1–2 page exam handout, lecture PDF, diagram photo, or `.txt`/`.md` notes (max 4 MB).
          Document AI extracts the core concepts and Sarvam 105B builds a 5-node stress-test whiteboard
          with a hidden edge-case fault before your voice session starts.
        </p>

        <div
          onClick={() => inputRef.current?.click()}
          className="mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed border-[#344056] bg-[#0B0E14] px-4 py-7 text-center transition hover:border-amber-500/60 cursor-pointer"
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.txt,.md"
            className="hidden"
            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
          />
          {selectedFile ? (
            <>
              <FileText className="h-7 w-7 text-emerald-400" />
              <div className="mt-2 text-xs font-medium text-slate-100">
                {selectedFile.name}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                {(selectedFile.size / 1024).toFixed(1)} KB · Click to change
              </div>
            </>
          ) : (
            <>
              <FileUp className="h-7 w-7 text-slate-400" />
              <div className="mt-2 text-xs font-medium text-slate-200">
                Click to select PDF, image, or study notes
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                Capped at 2 pages / 4 MB (~₹2–₹5 in Document AI credits)
              </div>
            </>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-md border border-red-500/50 bg-red-950/50 px-3 py-2 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#2A3344] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#19202D] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedFile || isCompiling}
            onClick={handleCompile}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/60 bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-45 cursor-pointer"
          >
            {isCompiling ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Compiling Blueprint...
              </>
            ) : (
              "Compile & Stress-Test"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
