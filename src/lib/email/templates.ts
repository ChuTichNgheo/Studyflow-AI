import { BRAND_CONFIG } from "@/config/brand";
import type { NotificationLogType } from "@/server/repositories/notification-logs.repository";

export interface DigestEmailItem {
  label: string;
  meta?: string;
}

export interface NotificationDigestTemplateInput {
  type: NotificationLogType;
  title: string;
  body: string;
  url?: string;
  workspaceName?: string | null;
  recipientName?: string | null;
  digestItems?: DigestEmailItem[];
  ctaLabel?: string;
}

export interface RenderedDigestEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildSafeAppUrl(relativeOrPath?: string): string {
  const base = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() || BRAND_CONFIG.publicDomain
  ).replace(/\/+$/, "");

  const path = relativeOrPath?.trim() || "/";
  if (!path.startsWith("/") || path.startsWith("//")) {
    return `${base}/`;
  }
  return `${base}${path}`;
}

const SCENARIO_BADGE: Record<
  NotificationLogType,
  { label: string; accent: string; defaultCta: string }
> = {
  session_reminder: {
    label: "Nhắc phiên tập trung",
    accent: "#2563eb",
    defaultCta: "Mở chế độ tập trung",
  },
  morning_brief: {
    label: "Bản tin sáng",
    accent: "#0284c7",
    defaultCta: "Xem lịch hôm nay",
  },
  evening_checkin: {
    label: "Check-in buổi tối",
    accent: "#7c3aed",
    defaultCta: "Cập nhật tiến độ",
  },
  class_prep: {
    label: "Chuẩn bị lên lớp",
    accent: "#059669",
    defaultCta: "Mở kho môn học",
  },
  event_prep: {
    label: "Chuẩn bị sự kiện",
    accent: "#d97706",
    defaultCta: "Xem chi tiết hoạt động",
  },
  overload_alert: {
    label: "Cảnh báo quá tải",
    accent: "#dc2626",
    defaultCta: "Điều chỉnh lịch ngay",
  },
  demo_test: {
    label: "Thông báo thử nghiệm",
    accent: "#2563eb",
    defaultCta: "Mở ứng dụng",
  },
};

export function renderNotificationDigestEmail(
  input: NotificationDigestTemplateInput
): RenderedDigestEmail {
  const meta = SCENARIO_BADGE[input.type] ?? SCENARIO_BADGE.session_reminder;
  const appName = BRAND_CONFIG.appName;
  const actionUrl = buildSafeAppUrl(input.url);
  const ctaLabel = input.ctaLabel?.trim() || meta.defaultCta;
  const cleanTitle = input.title.trim();
  const cleanBody = input.body.trim();
  const workspaceLabel = input.workspaceName?.trim() || appName;
  const greeting = input.recipientName?.trim()
    ? `Chào ${input.recipientName.trim()},`
    : "Chào bạn,";

  const items = (input.digestItems ?? []).slice(0, 8);

  const subject = cleanTitle.includes(appName)
    ? cleanTitle
    : `[${appName}] ${cleanTitle}`;

  const itemsHtml =
    items.length > 0
      ? `
        <div style="margin:20px 0 0;padding:16px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
          <p style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#475569;">
            Điểm nhấn trong lịch trình
          </p>
          <ul style="margin:0;padding:0 0 0 18px;color:#0f172a;font-size:14px;line-height:1.6;">
            ${items
              .map((item) => {
                const labelHtml = escapeHtml(item.label);
                const metaHtml = item.meta
                  ? ` <span style="color:#64748b;">(${escapeHtml(item.meta)})</span>`
                  : "";
                return `<li style="margin:4px 0;"><strong>${labelHtml}</strong>${metaHtml}</li>`;
              })
              .join("")}
          </ul>
        </div>
      `
      : "";

  const html = `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px 12px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr>
        <td style="padding:20px 24px;background:${meta.accent};color:#ffffff;">
          <div style="font-size:12px;font-weight:600;opacity:0.9;letter-spacing:0.03em;text-transform:uppercase;">
            ${escapeHtml(appName)} · ${escapeHtml(meta.label)}
          </div>
          <h1 style="margin:8px 0 0;font-size:20px;line-height:1.35;font-weight:700;color:#ffffff;">
            ${escapeHtml(cleanTitle)}
          </h1>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 12px;font-size:14px;color:#475569;">
            ${escapeHtml(greeting)}
          </p>
          <p style="margin:0;font-size:15px;line-height:1.65;color:#0f172a;">
            ${escapeHtml(cleanBody)}
          </p>
          ${itemsHtml}
          <div style="margin:24px 0 0;">
            <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 20px;background:${meta.accent};color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:600;">
              ${escapeHtml(ctaLabel)} →
            </a>
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#64748b;">
          <div>Không gian làm việc: <strong>${escapeHtml(workspaceLabel)}</strong></div>
          <div style="margin-top:4px;">
            Email Digest này được gửi tự động vì thiết bị của bạn chưa bật Web Push. Mở ${escapeHtml(appName)} để bật thông báo tức thì trên trình duyệt.
          </div>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [
    `${appName} — ${meta.label}`,
    cleanTitle,
    "",
    greeting,
    cleanBody,
    ...(items.length > 0
      ? [
          "",
          "Điểm nhấn trong lịch trình:",
          ...items.map((item) =>
            item.meta ? `- ${item.label} (${item.meta})` : `- ${item.label}`
          ),
        ]
      : []),
    "",
    `${ctaLabel}: ${actionUrl}`,
    "",
    `Workspace: ${workspaceLabel}`,
  ];

  return {
    subject,
    html,
    text: textLines.join("\n"),
  };
}
