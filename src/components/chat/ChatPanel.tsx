"use client";

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Bot,
  Camera,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  PanelLeftClose,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { CameraCaptureModal } from "@/components/media/CameraCaptureModal";
import { usePersona } from "@/components/persona/PersonaProvider";
import type { LightboxPhotoPayload } from "@/components/subjects/SubjectsWorkspace";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ProgressiveBlur } from "@/components/ui/ProgressiveBlur";
import { ApiClientError, apiFetch } from "@/lib/http/api-client";
import type {
  ChatMessageDTO,
  ScheduleSnapshotDTO,
  SubjectDTO,
} from "@/types/studyflow";
import { ToolResultCard } from "./ToolResultCard";
import { VoiceInputButton } from "./VoiceInputButton";

/**
 * Render nhẹ markdown nội tuyến (**in đậm**, *in nghiêng*, `code`) để không bao giờ lộ dấu ** thô.
 */
function renderInlineMarkdown(text: string): ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return (
        <em key={idx} className="italic opacity-90">
          {token.slice(1, -1)}
        </em>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[11px] dark:bg-slate-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{token}</Fragment>;
  });
}

interface ChatPanelProps {
  workspaceId: string;
  loadingHistory?: boolean;
  messages: ChatMessageDTO[];
  onMessagesChange: (messages: ChatMessageDTO[]) => void;
  onScheduleSnapshotReceived?: (snapshot: ScheduleSnapshotDTO) => void;
  onSubjectsSnapshotReceived?: (subjects: SubjectDTO[]) => void;
  onScheduleMutated: () => Promise<void>;
  onSubjectsMutated: () => Promise<void>;
  onClearChatOptimistic?: () => Promise<void>;
  onOpenSubject?: (subjectId: string) => void;
  onOpenLightbox?: (payload: LightboxPhotoPayload) => void;
  onCommitWhatIfEvent?: (event: {
    title: string;
    dateStr: string;
    startTime: string;
    endTime: string;
    location?: string | null;
  }) => Promise<void>;
  externalPrompt?: { id: number; text: string } | null;
  onCollapse?: () => void;
}

export function ChatPanel({
  workspaceId,
  loadingHistory = false,
  messages,
  onMessagesChange,
  onScheduleSnapshotReceived,
  onSubjectsSnapshotReceived,
  onScheduleMutated,
  onSubjectsMutated,
  onClearChatOptimistic,
  onOpenSubject,
  onOpenLightbox,
  onCommitWhatIfEvent,
  externalPrompt,
  onCollapse,
}: ChatPanelProps) {
  const persona = usePersona();
  const [input, setInput] = useState("");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedPreviewUrl, setAttachedPreviewUrl] = useState<string | null>(
    null
  );
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const attachMenuRef = useRef<HTMLDivElement | null>(null);
  const lastExternalIdRef = useRef<number>(0);
  const workspaceIdRef = useRef<string>(workspaceId);

  useEffect(() => {
    workspaceIdRef.current = workspaceId;
  }, [workspaceId]);

  useEffect(() => {
    if (!attachMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        attachMenuRef.current &&
        !attachMenuRef.current.contains(e.target as Node)
      ) {
        setAttachMenuOpen(false);
      }
    };
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setAttachMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [attachMenuOpen]);

  const entitySingular = persona.subjects.entitySingular;
  const entityLower = entitySingular.toLowerCase();
  const attachButtonTooltip = "Chụp ảnh trực tiếp, chọn ảnh hoặc tải tài liệu PDF";
  const isAttachedPdf = Boolean(
    attachedFile &&
      (attachedFile.type === "application/pdf" ||
        attachedFile.name.toLowerCase().endsWith(".pdf"))
  );
  const defaultImageInstruction = isAttachedPdf
    ? `Lưu tài liệu PDF này vào đúng ${entityLower} và tóm tắt nội dung giúp mình`
    : `Lưu ảnh minh chứng này vào đúng ${entityLower} giúp mình`;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    if (
      externalPrompt &&
      externalPrompt.id !== lastExternalIdRef.current &&
      !sending
    ) {
      lastExternalIdRef.current = externalPrompt.id;
      void sendMessage(externalPrompt.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt]);

  const attachMediaFile = (file: File) => {
    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    const isImage = file.type.startsWith("image/");
    if (!isImage && !isPdf) {
      setError(
        "Chỉ hỗ trợ đính kèm ảnh (PNG, JPG, WEBP) hoặc tài liệu PDF."
      );
      return;
    }
    const maxBytes = isPdf ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(
        isPdf
          ? "Tài liệu PDF quá lớn (tối đa 15MB). Vui lòng chọn tệp nhẹ hơn."
          : "Ảnh quá lớn (tối đa 5MB). Vui lòng chọn ảnh nhẹ hơn."
      );
      return;
    }
    setError(null);
    setAttachedFile(file);
    setAttachedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return isImage ? URL.createObjectURL(file) : null;
    });
  };

  const clearAttachment = () => {
    setAttachedFile(null);
    setAttachedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (docInputRef.current) docInputRef.current.value = "";
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) attachMediaFile(f);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (
        items[i].type.startsWith("image/") ||
        items[i].type === "application/pdf"
      ) {
        const f = items[i].getAsFile();
        if (f) {
          e.preventDefault();
          attachMediaFile(f);
          return;
        }
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      attachMediaFile(f);
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    const fileToSend = textToSend ? null : attachedFile;
    if ((!content && !fileToSend) || sending || loadingHistory) return;

    const requestWorkspaceId = workspaceId;
    const baseMessages = messages;

    setError(null);
    setSending(true);
    const previewForOptimistic = fileToSend ? attachedPreviewUrl : null;
    if (!textToSend) {
      setInput("");
      clearAttachment();
    }

    const fileIsPdf = Boolean(
      fileToSend &&
        (fileToSend.type === "application/pdf" ||
          fileToSend.name.toLowerCase().endsWith(".pdf"))
    );
    const optimisticUser: ChatMessageDTO = {
      id: `temp-${Date.now()}`,
      role: "user",
      content: content || defaultImageInstruction,
      createdAt: Date.now(),
      usedModelId: null,
      attachedImageUrl: previewForOptimistic,
      attachedFileMime: fileToSend
        ? fileIsPdf
          ? "application/pdf"
          : fileToSend.type || "image/jpeg"
        : null,
      attachedFileName: fileToSend?.name ?? null,
      toolResults: [],
    };
    onMessagesChange([...baseMessages, optimisticUser]);

    let finishedChatRequest = false;
    try {
      let json: {
        userMessage: ChatMessageDTO;
        assistantMessage: ChatMessageDTO;
        scheduleMutated?: boolean;
        subjectsMutated?: boolean;
        scheduleSnapshot?: ScheduleSnapshotDTO;
        subjects?: SubjectDTO[];
      };
      if (fileToSend) {
        const formData = new FormData();
        formData.append("file", fileToSend);
        formData.append("message", content || defaultImageInstruction);
        json = await apiFetch("/api/chat", {
          method: "POST",
          headers: { "x-workspace-id": requestWorkspaceId },
          body: formData,
        });
      } else {
        json = await apiFetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-workspace-id": requestWorkspaceId,
          },
          body: JSON.stringify({ message: content }),
        });
      }

      if (workspaceIdRef.current !== requestWorkspaceId) {
        return;
      }

      onMessagesChange([
        ...baseMessages,
        json.userMessage,
        json.assistantMessage,
      ]);
      finishedChatRequest = true;
      // Release chat composer & shimmer immediately before any secondary sync
      setSending(false);

      if (json.scheduleSnapshot && onScheduleSnapshotReceived) {
        onScheduleSnapshotReceived(json.scheduleSnapshot);
      } else if (json.scheduleMutated) {
        void onScheduleMutated().catch(() => {});
      }

      if (json.subjects && onSubjectsSnapshotReceived) {
        onSubjectsSnapshotReceived(json.subjects);
      } else if (json.subjectsMutated) {
        void onSubjectsMutated().catch(() => {});
      }
    } catch (err) {
      if (workspaceIdRef.current !== requestWorkspaceId) {
        return;
      }
      if (!finishedChatRequest) {
        if (err instanceof ApiClientError && err.code === "QUOTA_EXCEEDED") {
          setError(
            `${err.message} (Mở nút Cài đặt ⚙ ở góc trên → tab "AI & BYOK" để xem hạn mức hoặc gắn khóa Google Gemini cá nhân.)`
          );
        } else {
          setError(
            err instanceof Error ? err.message : "Đã có lỗi kết nối AI."
          );
        }
        onMessagesChange(baseMessages);
        if (!textToSend) setInput(content);
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const confirmClearChat = async () => {
    if (messages.length === 0 || sending || clearing) return;
    setConfirmClearOpen(false);
    setClearing(true);
    try {
      if (onClearChatOptimistic) {
        await onClearChatOptimistic();
      } else {
        await apiFetch("/api/chat", {
          method: "DELETE",
          headers: { "x-workspace-id": workspaceId },
        });
        onMessagesChange([]);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể xóa lịch sử hội thoại."
      );
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`relative flex h-full flex-col bg-[var(--card)] text-[var(--foreground)] ${
        isDragging ? "ring-2 ring-inset ring-[var(--primary)]" : ""
      }`}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-zinc-950/15 backdrop-blur-xs">
          <div className="rounded-2xl border-2 border-dashed border-[var(--primary)] bg-[var(--card)] px-6 py-4 text-center shadow-xl">
            <Camera className="mx-auto mb-1.5 h-7 w-7 text-[var(--accent-text)]" />
            <p className="text-sm font-bold text-[var(--foreground)]">
              Thả ảnh hoặc tài liệu PDF vào đây để AI tự lưu vào đúng {entitySingular}!
            </p>
          </div>
        </div>
      )}

      {/* Minimal Chat Header */}
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--primary-foreground)] shadow-xs transition-colors"
            style={{ backgroundColor: "var(--primary)" }}
          >
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold leading-tight text-[var(--foreground)]">
              {persona.chat.assistantRoleTitle}
            </h2>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              Nói, gõ, hoặc dán ảnh — AI tự xếp lịch & phân loại
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              disabled={sending || clearing}
              onClick={() => setConfirmClearOpen(true)}
              title="Xóa lịch sử hội thoại"
              aria-label="Xóa lịch sử hội thoại"
              className="rounded-lg p-1.5 text-[var(--muted-foreground)] transition hover:bg-[var(--muted)] hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {clearing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-500" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="Thu gọn khung AI Chat (Ctrl+J)"
              aria-label="Thu gọn khung AI Chat"
              className="hidden rounded-lg p-1.5 text-[var(--muted-foreground)] transition hover:bg-[var(--muted)] hover:text-[var(--foreground)] lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages Feed with subtle Progressive Blur scroll feathers */}
      <div className="relative min-h-0 flex-1">
        <ProgressiveBlur
          direction="top"
          maxBlurPx={6}
          tintColor="var(--card)"
          className="absolute inset-x-0 top-0 z-10 h-6"
        />
        <div className="h-full space-y-4 overflow-y-auto px-4 py-5">
        {loadingHistory && messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-xs text-[var(--muted-foreground)]">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-text)]" />
            <span>Đang tải hội thoại của không gian này...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center space-y-5 py-6">
            <div className="space-y-1.5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <Bot className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-[var(--foreground)]">
                {persona.chat.welcomeHeadline}
              </h3>
              <p className="mx-auto max-w-xs text-xs text-[var(--muted-foreground)]">
                {persona.chat.welcomeSubtext}
              </p>
            </div>

            <div className="space-y-2">
              {persona.chat.quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="block w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-left text-xs text-[var(--foreground)]/85 transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
                >
                  “{prompt}”
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${isUser ? "flex-row-reverse" : "flex-row"}`}
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                    isUser
                      ? "text-[var(--primary-foreground)]"
                      : "border border-[var(--border)] bg-[var(--muted)] text-[var(--accent-text)]"
                  }`}
                  style={isUser ? { backgroundColor: "var(--primary)" } : undefined}
                >
                  {isUser ? (
                    <User className="h-3.5 w-3.5" />
                  ) : (
                    <Bot className="h-3.5 w-3.5" />
                  )}
                </div>

                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? "rounded-tr-sm text-[var(--primary-foreground)] shadow-xs"
                      : "rounded-tl-sm border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                  }`}
                  style={isUser ? { backgroundColor: "var(--primary)" } : undefined}
                >
                  {(msg.attachedImageUrl || msg.attachedFileMime === "application/pdf") && (
                    msg.attachedFileMime === "application/pdf" ||
                    msg.attachedImageUrl?.toLowerCase().endsWith(".pdf") ? (
                      msg.attachedImageUrl ? (
                        <a
                          href={msg.attachedImageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mb-2 flex items-center gap-2 rounded-xl border border-white/25 bg-black/15 px-3 py-2 text-xs font-semibold text-white transition hover:bg-black/25"
                        >
                          <FileText className="h-4 w-4 shrink-0" />
                          <span className="min-w-0 flex-1 truncate">
                            {msg.attachedFileName || "Tài liệu môn học.pdf"}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        </a>
                      ) : (
                        <div className="mb-2 flex items-center gap-2 rounded-xl border border-white/25 bg-black/15 px-3 py-2 text-xs font-semibold text-white">
                          <FileText className="h-4 w-4 shrink-0" />
                          <span className="truncate">
                            {msg.attachedFileName || "Đang tải lên tài liệu PDF..."}
                          </span>
                        </div>
                      )
                    ) : (
                      msg.attachedImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLightbox?.({
                              imagePath: msg.attachedImageUrl!,
                              title: msg.content,
                              subjectName: "Ảnh bạn đã gửi",
                            })
                          }
                          className="mb-2 block w-full overflow-hidden rounded-xl"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={msg.attachedImageUrl}
                            alt="Ảnh đính kèm"
                            className="max-h-44 w-full object-cover"
                          />
                        </button>
                      )
                    )
                  )}

                  <div className="whitespace-pre-wrap text-[13px]">
                    {isUser ? msg.content : renderInlineMarkdown(msg.content)}
                  </div>

                  {!isUser &&
                    msg.toolResults &&
                    msg.toolResults.length > 0 &&
                    msg.toolResults.map((tr, i) => (
                      <ToolResultCard
                        key={`${msg.id}-tr-${i}`}
                        result={tr}
                        onOpenSubject={onOpenSubject}
                        onOpenLightbox={onOpenLightbox}
                        onCommitWhatIfEvent={onCommitWhatIfEvent}
                      />
                    ))}

                  {!isUser && msg.usedModelId && (
                    <div className="mt-1.5 flex items-center justify-end">
                      <span className="font-mono text-[10px] text-[var(--muted-foreground)]/80">
                        {msg.usedModelId}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-start gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Sparkles className="h-3.5 w-3.5 animate-pulse" />
            </div>
            <div className="ai-thinking-shimmer inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-[var(--border)] px-3.5 py-2.5 text-xs font-medium text-[var(--foreground)]/80">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--primary)]" />
              <span>AI đang phân tích & kiểm tra khung giờ trống...</span>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
        </div>
        <ProgressiveBlur
          direction="bottom"
          maxBlurPx={6}
          tintColor="var(--card)"
          className="absolute inset-x-0 bottom-0 z-10 h-6"
        />
      </div>

      {/* Zero-Friction Input Composer (Camera OCR & Voice 1-tap always visible) */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--border)] bg-[var(--background)]/80 p-3"
      >
        {attachedFile && (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-2">
            {attachedPreviewUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={attachedPreviewUrl}
                alt="Ảnh chờ gửi"
                className="h-11 w-11 rounded-lg object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-300">
                <FileText className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1 text-xs">
              <p className="truncate font-semibold text-[var(--foreground)]">
                {attachedFile.name || "Tệp đính kèm"}
              </p>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                {isAttachedPdf
                  ? `Tài liệu PDF · ${(attachedFile.size / (1024 * 1024) >= 1
                      ? `${(attachedFile.size / (1024 * 1024)).toFixed(1)} MB`
                      : `${Math.max(1, Math.round(attachedFile.size / 1024))} KB`)} · Gõ tên ${entityLower} rồi bấm Gửi`
                  : `Gõ tên ${entityLower} rồi bấm Gửi`}
              </p>
            </div>
            <button
              type="button"
              onClick={clearAttachment}
              className="rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-2xs transition focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--ring)]">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileInput}
            className="hidden"
          />
          <input
            ref={docInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleFileInput}
            className="hidden"
          />
          <div ref={attachMenuRef} className="relative shrink-0">
            <button
              type="button"
              disabled={sending || loadingHistory}
              onClick={() => setAttachMenuOpen((prev) => !prev)}
              title={attachButtonTooltip}
              aria-label={attachButtonTooltip}
              aria-expanded={attachMenuOpen}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                attachMenuOpen
                  ? "border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
              }`}
            >
              <Camera className="h-4 w-4" />
            </button>

            {attachMenuOpen && (
              <div className="absolute bottom-11 left-0 z-30 w-56 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    setCameraModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
                >
                  <Camera className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  <div>
                    <p className="leading-tight">Chụp ảnh trực tiếp</p>
                    <p className="text-[10px] font-normal text-[var(--muted-foreground)]">
                      Mở camera chụp bảng, đề bài, check-in
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
                >
                  <ImageIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <div>
                    <p className="leading-tight">Chọn ảnh từ máy</p>
                    <p className="text-[10px] font-normal text-[var(--muted-foreground)]">
                      PNG, JPG, WEBP (tối đa 5MB)
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    docInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
                >
                  <FileText className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                  <div>
                    <p className="leading-tight">Tải tài liệu môn học</p>
                    <p className="text-[10px] font-normal text-[var(--muted-foreground)]">
                      Slide, giáo trình, đề cương PDF (≤ 15MB)
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>

          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={sending || loadingHistory}
            placeholder={
              attachedFile
                ? `VD: Lưu ảnh này vào ${entityLower}...`
                : persona.chat.inputPlaceholder
            }
            className="max-h-32 min-h-[46px] flex-1 resize-none bg-transparent px-2 py-1 text-sm leading-snug text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none"
          />
          <VoiceInputButton
            disabled={sending || loadingHistory}
            onTranscript={(text) => setInput(text)}
          />
          <button
            type="submit"
            disabled={(!input.trim() && !attachedFile) || sending || loadingHistory}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--primary-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ backgroundColor: "var(--primary)" }}
            title="Gửi (Enter)"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>

      <CameraCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={(file) => attachMediaFile(file)}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title="Xóa toàn bộ lịch sử trò chuyện?"
        description="Toàn bộ tin nhắn trong không gian hiện tại sẽ bị xóa vĩnh viễn. Lịch học và dữ liệu đã lưu vẫn được giữ nguyên."
        confirmLabel="Xóa hội thoại"
        onConfirm={confirmClearChat}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
