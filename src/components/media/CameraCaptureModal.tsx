"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  Check,
  Grid3X3,
  Loader2,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";

export interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
  title?: string;
  subtitle?: string;
}

const MAX_CAPTURE_DIM = 1920;

export function CameraCaptureModal({
  open,
  onClose,
  onCapture,
  title = "Chụp ảnh trực tiếp",
  subtitle = "Chụp bảng viết, đề bài tập, minh chứng điểm cộng hoặc check-in sự kiện",
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [showGrid, setShowGrid] = useState(true);
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(
    null
  );

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearCaptured = useCallback(() => {
    setCapturedFile(null);
    setCapturedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  const startCamera = useCallback(
    async (mode: "environment" | "user") => {
      stopStream();
      setCameraError(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setCameraError(
          "Trình duyệt hoặc môi trường hiện tại không hỗ trợ mở camera trực tiếp (cần HTTPS hoặc localhost). Bạn có thể bấm nút bên dưới để chụp bằng camera hệ thống hoặc chọn ảnh."
        );
        return;
      }

      setStarting(true);
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any available webcam when facingMode constraint is rejected on desktop
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setCameraError(
            "Bạn chưa cấp quyền truy cập Camera cho trình duyệt. Hãy cho phép quyền Camera trên thanh địa chỉ hoặc dùng nút mở camera hệ thống bên dưới."
          );
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          setCameraError(
            "Không tìm thấy thiết bị Camera trên máy này. Bạn có thể chọn ảnh có sẵn từ thiết bị."
          );
        } else {
          setCameraError(
            "Không thể khởi động Camera trực tiếp. Bạn có thể thử lại hoặc dùng nút mở camera hệ thống bên dưới."
          );
        }
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      clearCaptured();
      setCameraError(null);
      return;
    }

    if (!capturedFile) {
      void startCamera(facingMode);
    }

    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedFile, startCamera, stopStream, clearCaptured]);

  const handleClose = useCallback(() => {
    stopStream();
    clearCaptured();
    onClose();
  }, [stopStream, clearCaptured, onClose]);

  useEscapeKey(open, handleClose);

  if (!open) return null;

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    const scale = Math.min(1, MAX_CAPTURE_DIM / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, dstW, dstH);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const ts = new Date()
          .toISOString()
          .replace(/[:.]/g, "-")
          .slice(0, 19);
        const file = new File([blob], `camera-${ts}.jpg`, {
          type: "image/jpeg",
          lastModified: Date.now(),
        });
        stopStream();
        setCapturedFile(file);
        setCapturedPreviewUrl(URL.createObjectURL(file));
      },
      "image/jpeg",
      0.88
    );
  };

  const handleConfirmCaptured = () => {
    if (!capturedFile) return;
    const fileToEmit = capturedFile;
    stopStream();
    clearCaptured();
    onCapture(fileToEmit);
    onClose();
  };

  const handleFallbackFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopStream();
    clearCaptured();
    onCapture(file);
    onClose();
  };

  return (
    <div
      onClick={handleClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Đóng khung chụp ảnh"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Viewfinder / Preview Stage */}
        <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-zinc-950">
          {capturedPreviewUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={capturedPreviewUrl}
              alt="Ảnh vừa chụp"
              className="h-full w-full object-contain"
            />
          ) : cameraError ? (
            <div className="max-w-md space-y-3 px-6 text-center text-xs text-zinc-200">
              <Camera className="mx-auto h-9 w-9 text-zinc-400" />
              <p className="leading-relaxed">{cameraError}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Thử mở lại Camera
                </button>
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-500"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Mở camera hệ thống / Chọn ảnh
                </button>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                autoPlay
                muted
                className={`h-full w-full object-cover ${
                  facingMode === "user" ? "-scale-x-100" : ""
                }`}
              />

              {/* Alignment 3x3 grid for whiteboard / paper documents */}
              {showGrid && !starting && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
                >
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="border border-white/18"
                    />
                  ))}
                </div>
              )}

              {starting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-950/75 text-xs text-zinc-200">
                  <Loader2 className="h-6 w-6 animate-spin text-teal-400" />
                  <span>Đang khởi động camera...</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Controls Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/70">
          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFallbackFileChange}
            className="hidden"
          />

          {capturedFile ? (
            <>
              <button
                type="button"
                onClick={clearCaptured}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Chụp lại
              </button>
              <button
                type="button"
                onClick={handleConfirmCaptured}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-700"
              >
                <Check className="h-4 w-4" />
                Dùng ảnh này ({Math.max(1, Math.round(capturedFile.size / 1024))} KB)
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={starting || Boolean(cameraError)}
                  onClick={() =>
                    setFacingMode((prev) =>
                      prev === "environment" ? "user" : "environment"
                    )
                  }
                  title="Đổi camera trước / sau"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Đổi camera
                </button>
                <button
                  type="button"
                  onClick={() => setShowGrid((prev) => !prev)}
                  title="Bật/tắt lưới căn bảng"
                  className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    showGrid
                      ? "border-teal-300 bg-teal-50 text-teal-700 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  Lưới căn
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Chọn từ máy</span>
                </button>
                <button
                  type="button"
                  disabled={starting || Boolean(cameraError)}
                  onClick={handleCaptureFrame}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Camera className="h-4 w-4" />
                  Chụp ảnh
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
