"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { cn } from "@/lib/utils";

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceInputButtonProps {
  disabled?: boolean;
  onTranscript: (text: string, isFinal: boolean) => void;
}

export function VoiceInputButton({
  disabled,
  onTranscript,
}: VoiceInputButtonProps) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [errorTip, setErrorTip] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (SpeechRec) {
      setSupported(true);
    }
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleListening = () => {
    if (!supported || disabled) return;

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    setErrorTip(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const recognition = new SpeechRec();
    recognition.lang = "vi-VN";
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = (ev) => {
      setListening(false);
      if (ev.error === "not-allowed") {
        setErrorTip("Vui lòng cấp quyền micro cho trình duyệt.");
      } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
        setErrorTip(`Lỗi micro: ${ev.error}`);
      }
    };
    recognition.onresult = (event) => {
      let fullText = "";
      let isFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        fullText += event.results[i][0].transcript;
        if (event.results[i].isFinal) isFinal = true;
      }
      onTranscript(fullText.trim(), isFinal);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  if (!supported) {
    return (
      <button
        type="button"
        disabled
        title="Trình duyệt chưa hỗ trợ nhập bằng giọng nói (khuyên dùng Chrome/Edge)"
        aria-label="Nhập bằng giọng nói không khả dụng"
        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-400 opacity-60 dark:border-slate-700"
      >
        <MicOff className="h-4 w-4" />
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={toggleListening}
        title={
          listening
            ? "Đang nghe tiếng Việt... bấm để dừng"
            : "Nhập liệu bằng giọng nói tiếng Việt"
        }
        aria-label={
          listening
            ? "Dừng ghi âm giọng nói"
            : "Nhập liệu bằng giọng nói tiếng Việt"
        }
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-xl border transition-all",
          listening
            ? "animate-pulse border-rose-500 bg-rose-500 text-white shadow-sm shadow-rose-500/40"
            : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-700"
        )}
      >
        <Mic className="h-4 w-4" />
      </button>
      {errorTip && (
        <span className="absolute bottom-11 right-0 z-20 w-52 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] text-white shadow-lg">
          {errorTip}
        </span>
      )}
    </div>
  );
}
