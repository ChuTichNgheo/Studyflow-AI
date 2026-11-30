"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  Download,
  Loader2,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/http/api-client";
import { toVNDateParts } from "@/lib/scheduler/timezone";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface NotificationLogDTO {
  id: string;
  type: string;
  channel?: "web_push" | "email" | "in_app";
  title: string;
  body: string;
  sentAt: number;
  status: string;
}

interface DemoToolkitModalProps {
  open: boolean;
  installPromptEvent: BeforeInstallPromptEvent | null;
  isStandalonePwa: boolean;
  onInstallPwa: () => Promise<void>;
  onClose: () => void;
  onDemoResetDone: () => Promise<void>;
  onNotifyToast: (msg: string) => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function DemoToolkitModal({
  open,
  installPromptEvent,
  isStandalonePwa,
  onInstallPwa,
  onClose,
  onDemoResetDone,
  onNotifyToast,
}: DemoToolkitModalProps) {
  const [vapidPublicKey, setVapidPublicKey] = useState("");
  const [vapidReady, setVapidReady] = useState(false);
  const [subscribedCount, setSubscribedCount] = useState(0);
  const [browserSubscribed, setBrowserSubscribed] = useState(false);
  const [recentLogs, setRecentLogs] = useState<NotificationLogDTO[]>([]);
  const [scenario, setScenario] = useState<
    | "session_reminder"
    | "class_prep"
    | "event_prep"
    | "morning_brief"
    | "evening_checkin"
    | "demo_test"
  >("class_prep");
  const [busyPush, setBusyPush] = useState(false);
  const [busyTest, setBusyTest] = useState(false);
  const [busyReset, setBusyReset] = useState(false);
  const [lastPreview, setLastPreview] = useState<{
    title: string;
    body: string;
    sentDevices: number;
    usedModelId: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPushStatus = useCallback(async () => {
    try {
      const data = await apiFetch<{
        vapidReady: boolean;
        vapidPublicKey: string;
        subscribedCount: number;
        recentLogs: NotificationLogDTO[];
      }>("/api/push/subscribe", { cache: "no-store" });
      setVapidReady(Boolean(data.vapidReady));
      setVapidPublicKey(data.vapidPublicKey || "");
      setSubscribedCount(data.subscribedCount || 0);
      setRecentLogs(data.recentLogs || []);

      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        setBrowserSubscribed(Boolean(sub));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadPushStatus();
    }
  }, [open, loadPushStatus]);

  if (!open) return null;

  const handleEnablePush = async () => {
    setBusyPush(true);
    setError(null);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error(
          "Trình duyệt này chưa hỗ trợ Web Push (khuyên dùng Chrome/Edge)."
        );
      }
      if (!vapidPublicKey) {
        throw new Error("Thiếu khóa VAPID trong .env.local.");
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error(
          "Bạn đã chặn quyền thông báo — hãy bật lại trong biểu tượng ổ khóa trên thanh địa chỉ."
        );
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      await apiFetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });

      setBrowserSubscribed(true);
      await loadPushStatus();
      onNotifyToast("Đã bật thông báo PWA Web Push trên thiết bị này!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi bật thông báo.");
    } finally {
      setBusyPush(false);
    }
  };

  const handleDisablePush = async () => {
    setBusyPush(true);
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        const endpoint = sub?.endpoint;
        await sub?.unsubscribe();
        await apiFetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
      }
      setBrowserSubscribed(false);
      await loadPushStatus();
      onNotifyToast("Đã tắt nhận thông báo trên trình duyệt này.");
    } finally {
      setBusyPush(false);
    }
  };

  const handleSendTestPush = async () => {
    setBusyTest(true);
    setError(null);
    try {
      const json = await apiFetch<{
        title: string;
        body: string;
        sentDevices: number;
        usedModelId: string | null;
      }>("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario }),
      });

      setLastPreview({
        title: json.title,
        body: json.body,
        sentDevices: json.sentDevices,
        usedModelId: json.usedModelId,
      });

      // Fallback thông báo local tức thì nếu user đã cấp quyền Notification nhưng chưa kịp đăng ký pushManager
      if (
        json.sentDevices === 0 &&
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        new Notification(json.title, {
          body: json.body,
          icon: "/icons/icon-192.png",
        });
      }

      await loadPushStatus();
      onNotifyToast(
        json.sentDevices > 0
          ? `Đã gửi thông báo đẩy tới ${json.sentDevices} thiết bị.`
          : "Đã tạo bản xem trước thông báo (bật Web Push để nhận trực tiếp trên thiết bị)."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi gửi thử thông báo.");
    } finally {
      setBusyTest(false);
    }
  };

  const handleResetDemo = async () => {
    setBusyReset(true);
    setError(null);
    try {
      const json = await apiFetch<{ message: string }>("/api/demo/reset", {
        method: "POST",
      });
      await onDemoResetDone();
      onNotifyToast(json.message);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi reset dữ liệu mẫu.");
    } finally {
      setBusyReset(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                Thông báo, Ứng dụng PWA &amp; Đồng bộ lịch
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">
                Thiết lập thông báo đẩy Web Push, cài đặt ứng dụng lên thiết bị và xuất lịch tiêu chuẩn .ics.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* 1. Proactive Web Push & Demo Button */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/35">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold">
                  <Bell className="h-4 w-4 text-blue-600" />
                  PWA Web Push Chủ động
                </h3>
                <p className="text-xs text-slate-500">
                  VAPID: {vapidReady ? "Sẵn sàng" : "Chưa cấu hình"} · Thiết bị đang đăng ký:{" "}
                  <strong>{subscribedCount}</strong>
                </p>
              </div>
              {browserSubscribed ? (
                <button
                  type="button"
                  disabled={busyPush}
                  onClick={handleDisablePush}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <BellOff className="h-3.5 w-3.5" />
                  Tắt trên máy này
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyPush || !vapidReady}
                  onClick={handleEnablePush}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {busyPush ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <BellRing className="h-3.5 w-3.5" />
                  )}
                  Bật Thông báo Web Push
                </button>
              )}
            </div>

            <div className="space-y-2 border-t border-slate-200/80 pt-3 dark:border-slate-700/70">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Kiểm tra nhanh mẫu thông báo tự động:
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  value={scenario}
                  onChange={(e) =>
                    setScenario(
                      e.target.value as
                        | "session_reminder"
                        | "class_prep"
                        | "event_prep"
                        | "morning_brief"
                        | "evening_checkin"
                        | "demo_test"
                    )
                  }
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="class_prep">
                    Nhắc trước giờ học 30 phút (Bài tập &amp; tài liệu)
                  </option>
                  <option value="event_prep">
                    Nhắc trước sự kiện 30 phút (Check-in &amp; minh chứng)
                  </option>
                  <option value="session_reminder">
                    Nhắc trước phiên tập trung (Mở Focus Mode)
                  </option>
                  <option value="morning_brief">
                    Bản tin sáng 07:30 (Tóm tắt lịch trong ngày)
                  </option>
                  <option value="evening_checkin">
                    Tổng kết buổi tối 21:30 (Gợi ý điều phối lại)
                  </option>
                  <option value="demo_test">
                    Thông báo kiểm tra kết nối
                  </option>
                </select>
                <button
                  type="button"
                  disabled={busyTest}
                  onClick={handleSendTestPush}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busyTest ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Gửi thử thông báo ngay
                </button>
              </div>
            </div>

            {lastPreview && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-900 dark:text-emerald-200">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                    {lastPreview.title}
                  </span>
                  {lastPreview.usedModelId && (
                    <span className="font-mono text-[10px] text-emerald-700/80">
                      {lastPreview.usedModelId}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-emerald-800 dark:text-emerald-300">
                  {lastPreview.body}
                </p>
              </div>
            )}
          </section>

          {/* 2. PWA Install + .ics Export + Demo Reset */}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div>
                <Smartphone className="mb-2 h-5 w-5 text-indigo-600" />
                <h4 className="text-xs font-bold">Cài đặt PWA</h4>
                <p className="mt-1 text-[11px] text-slate-500">
                  {isStandalonePwa
                    ? "Đang chạy như ứng dụng độc lập."
                    : "Cài WorkAgent lên màn hình chính điện thoại hoặc máy tính."}
                </p>
              </div>
              <button
                type="button"
                disabled={!installPromptEvent || isStandalonePwa}
                onClick={() => void onInstallPwa()}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                <Download className="h-3.5 w-3.5" />
                {isStandalonePwa
                  ? "Đã cài PWA"
                  : installPromptEvent
                  ? "Cài ứng dụng"
                  : "Dùng biểu tượng cài trên Chrome"}
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div>
                <CalendarPlus className="mb-2 h-5 w-5 text-blue-600" />
                <h4 className="text-xs font-bold">Xuất lịch `.ics`</h4>
                <p className="mt-1 text-[11px] text-slate-500">
                  Tải file chuẩn RFC 5545 để nhập thẳng vào Google / Apple Calendar.
                </p>
              </div>
              <a
                href="/api/schedule/export-ics"
                download="workagent-schedule.ics"
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Download className="h-3.5 w-3.5" />
                Tải file .ics
              </a>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div>
                <RotateCcw className="mb-2 h-5 w-5 text-amber-600" />
                <h4 className="text-xs font-bold">Khôi phục dữ liệu mẫu</h4>
                <p className="mt-1 text-[11px] text-slate-500">
                  Khởi tạo lại lịch trình và dữ liệu mẫu tiêu chuẩn cho không gian làm việc này.
                </p>
              </div>
              <button
                type="button"
                disabled={busyReset}
                onClick={handleResetDemo}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              >
                {busyReset ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                Nạp lại dữ liệu mẫu
              </button>
            </div>
          </section>

          {/* 3. Notification Delivery Logs (Idempotency Proof) */}
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Nhật ký thông báo gần nhất ({recentLogs.length})
            </h3>
            {recentLogs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-400 dark:border-slate-800">
                Chưa có thông báo nào được gửi. Hãy bấm “Gửi thử thông báo ngay” ở trên!
              </p>
            ) : (
              <div className="space-y-1.5">
                {recentLogs.slice(0, 5).map((log) => {
                  const t = toVNDateParts(log.sentAt);
                  return (
                    <div
                      key={log.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span className="truncate">{log.title}</span>
                          {log.channel && (
                            <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {log.channel === "email"
                                ? "Email Digest"
                                : log.channel === "in_app"
                                ? "In-App"
                                : "Web Push"}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                          {log.body}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {t.timeStr}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
