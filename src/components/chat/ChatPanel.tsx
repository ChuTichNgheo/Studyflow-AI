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
  Loader2,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import type { LightboxPhotoPayload } from "@/components/subjects/SubjectsWorkspace";
import type { ChatMessageDTO } from "@/types/studyflow";
import { ToolResultCard } from "./ToolResultCard";
import { VoiceInputButton } from "./VoiceInputButton";

const QUICK_PROMPTS = [
  "2 tuần nữa mình thuyết trình đồ án Nhập môn ngành, lập lịch giúp mình",
  "Lấy ảnh điểm cộng môn Toán rời rạc cho thầy xem",
  "Tối nay từ 19:00 đến 22:00 mình bận đi họp nhóm",
  "Tuần này mình có những phiên học nào sắp tới?",
];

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
  messages: ChatMessageDTO[];
  onMessagesChange: (messages: ChatMessageDTO[]) => void;
  onScheduleMutated: () => Promise<void>;
  onSubjectsMutated: () => Promise<void>;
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
}

export function ChatPanel({
  messages,
  onMessagesChange,
  onScheduleMutated,
  onSubjectsMutated,
  onOpenSubject,
  onOpenLightbox,
  onCommitWhatIfEvent,
  externalPrompt,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedPreviewUrl, setAttachedPreviewUrl] = useState<string | null>(
    null
  );
  const [isDragging, setIsDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastExternalIdRef = useRef<number>(0);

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

  const attachImageFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("Chỉ hỗ trợ đính kèm tệp ảnh (PNG, JPG, WEBP).");
      return;
    }
    setError(null);
    setAttachedFile(file);
    setAttachedPreviewUrl(URL.createObjectURL(file));
  };

  const clearAttachment = () => {
    setAttachedFile(null);
    setAttachedPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) attachImageFile(f);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        const f = items[i].getAsFile();
        if (f) {
          e.preventDefault();
          attachImageFile(f);
          return;
        }
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f && f.type.startsWith("image/")) {
      attachImageFile(f);
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    const fileToSend = textToSend ? null : attachedFile;
    if ((!content && !fileToSend) || sending) return;

    setError(null);
    setSending(true);
    const previewForOptimistic = fileToSend ? attachedPreviewUrl : null;
    if (!textToSend) {
      setInput("");
      clearAttachment();
    }

    const optimisticUser: ChatMessageDTO = {
      id: `temp-${Date.now()}`,
      role: "user",
      content: content || "Lưu ảnh minh chứng này vào đúng môn học giúp mình",
      createdAt: Date.now(),
      usedModelId: null,
      attachedImageUrl: previewForOptimistic,
      toolResults: [],
    };
    onMessagesChange([...messages, optimisticUser]);

    try {
      let res: Response;
      if (fileToSend) {
        const formData = new FormData();
        formData.append("file", fileToSend);
        formData.append(
          "message",
          content || "Lưu ảnh minh chứng này vào đúng môn học giúp mình"
        );
        res = await fetch("/api/chat", {
          method: "POST",
          body: formData,
        });
      } else {
        res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: content }),
        });
      }

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Không thể gửi yêu cầu tới AI.");
      }

      onMessagesChange([
        ...messages,
        json.userMessage as ChatMessageDTO,
        json.assistantMessage as ChatMessageDTO,
      ]);

      if (json.scheduleMutated) {
        await onScheduleMutated();
      }
      if (json.subjectsMutated) {
        await onSubjectsMutated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi kết nối AI.");
      onMessagesChange(messages);
      if (!textToSend) setInput(content);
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

  const handleClearChat = async () => {
    if (messages.length === 0 || sending) return;
    await fetch("/api/chat", { method: "DELETE" });
    onMessagesChange([]);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`relative flex h-full flex-col bg-white dark:bg-slate-900 ${
        isDragging ? "ring-2 ring-inset ring-violet-500" : ""
      }`}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-violet-600/10 backdrop-blur-[1px]">
          <div className="rounded-2xl border-2 border-dashed border-violet-500 bg-white px-6 py-4 text-center shadow-xl dark:bg-slate-900">
            <Camera className="mx-auto mb-1.5 h-7 w-7 text-violet-600" />
            <p className="text-sm font-bold text-violet-700 dark:text-violet-300">
              Thả ảnh vào đây để AI tự lưu vào đúng Môn học!
            </p>
          </div>
        </div>
      )}

      {/* Minimal Chat Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-xs">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold leading-tight">
              Ra lệnh cho AI
            </h2>
            <p className="text-[11px] text-slate-500">
              Nói, gõ, hoặc dán ảnh — AI tự xếp lịch & phân môn
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClearChat}
            title="Xóa lịch sử hội thoại"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center space-y-5 py-6">
            <div className="space-y-1.5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <Bot className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold">
                Quăng mọi thứ cho AI lo
              </h3>
              <p className="mx-auto max-w-xs text-xs text-slate-500">
                Nói/gõ mục tiêu để xếp lịch né TKB, dán ảnh bảng/điểm cộng (<kbd className="rounded bg-slate-100 px-1 font-mono text-[10px]">Ctrl+V</kbd>) để tự cất vào đúng môn, hoặc hỏi AI lấy ảnh ra ngay!
              </p>
            </div>

            <div className="space-y-2">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="block w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-200 dark:hover:border-blue-800"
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
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-blue-600 dark:bg-slate-800 dark:text-blue-400"
                  }`}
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
                      ? "rounded-tr-sm bg-blue-600 text-white"
                      : "rounded-tl-sm border border-slate-200 bg-white text-slate-800 shadow-2xs dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-100"
                  }`}
                >
                  {msg.attachedImageUrl && (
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
                      <span className="font-mono text-[10px] text-slate-400">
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
          <div className="flex gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-blue-600 dark:bg-slate-800">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            </div>
            <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              AI đang xử lý...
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

      {/* Zero-Friction Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50"
      >
        {attachedPreviewUrl && (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-violet-200 bg-violet-50/80 p-2 dark:border-violet-900 dark:bg-violet-950/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={attachedPreviewUrl}
              alt="Ảnh chờ gửi"
              className="h-11 w-11 rounded-lg object-cover"
            />
            <div className="min-w-0 flex-1 text-xs">
              <p className="truncate font-semibold text-violet-900 dark:text-violet-200">
                {attachedFile?.name || "Ảnh đã dán"}
              </p>
              <p className="text-[11px] text-violet-700/80 dark:text-violet-300">
                Gõ tên môn (VD: “Lưu cho môn Toán”) rồi bấm Gửi
              </p>
            </div>
            <button
              type="button"
              onClick={clearAttachment}
              className="rounded-lg p-1 text-violet-500 hover:bg-violet-200/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/15 dark:border-slate-700 dark:bg-slate-900">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileInput}
            className="hidden"
          />
          <button
            type="button"
            disabled={sending}
            onClick={() => fileInputRef.current?.click()}
            title="Đính kèm ảnh điểm cộng / bài trên bảng để AI tự lưu vào đúng môn"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <Camera className="h-4 w-4" />
          </button>

          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={sending}
            placeholder={
              attachedFile
                ? "VD: Lưu ảnh điểm cộng này cho môn Toán..."
                : "Nói, gõ lệnh hoặc dán ảnh (Ctrl+V)..."
            }
            className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <VoiceInputButton
            disabled={sending}
            onTranscript={(text) => setInput(text)}
          />
          <button
            type="submit"
            disabled={(!input.trim() && !attachedFile) || sending}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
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
    </div>
  );
}
