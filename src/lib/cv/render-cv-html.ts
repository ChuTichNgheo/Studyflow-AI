/**
 * Bộ dựng HTML/CSS A4 chuẩn in vector cho 4 mẫu CV bám sát 4 mẫu TikTok đã chọn.
 * - 100% XSS-escaped (escapeHtml trên mọi dữ liệu người dùng).
 * - Chuẩn trang A4 (210mm x 297mm) với `print-color-adjust: exact`.
 */

import {
  getCvTemplateDefinition,
  type CvRenderOptions,
  type CvStructuredPayload,
} from "./templates";

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function resolveSkillsList(
  data: CvStructuredPayload,
  customSkills?: string[]
): string[] {
  const cleaned = (customSkills ?? []).map((s) => s.trim()).filter(Boolean);
  if (cleaned.length > 0) return cleaned.slice(0, 8);

  const inferred: string[] = [];
  for (const s of data.highlightedSubjects.slice(0, 4)) {
    inferred.push(s.name);
  }
  if (inferred.length < 4) {
    inferred.push(
      "Tư duy phân tích & giải quyết vấn đề",
      "Làm việc nhóm & giao tiếp hiệu quả",
      "Quản lý thời gian & chủ động học hỏi",
      "Ứng dụng công cụ số & AI trong công việc"
    );
  }
  return Array.from(new Set(inferred)).slice(0, 6);
}

function resolveBadgeCodes(
  data: CvStructuredPayload,
  skillBadges?: string[],
  customSkills?: string[]
): string[] {
  const explicit = (skillBadges ?? []).map((b) => b.trim()).filter(Boolean);
  if (explicit.length > 0) return explicit.slice(0, 4);

  const skills = resolveSkillsList(data, customSkills);
  const derived = skills.slice(0, 4).map((s) => {
    const words = s.split(/[\s/&,+]+/).filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  });
  while (derived.length < 4) {
    derived.push(["IT", "AI", "UI", "DB"][derived.length] ?? "CV");
  }
  return derived.slice(0, 4);
}

function iconSvg(kind: "phone" | "mail" | "pin" | "calendar" | "link", color: string): string {
  const stroke = escapeHtml(color);
  switch (kind) {
    case "phone":
      return `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
    case "mail":
      return `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`;
    case "pin":
      return `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
    case "calendar":
      return `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>`;
    case "link":
      return `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
  }
}

function sparkleSvg(color: string, size = 28): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20 2 L22.2 17.8 L38 20 L22.2 22.2 L20 38 L17.8 22.2 L2 20 L17.8 17.8 Z" fill="${escapeHtml(color)}"/></svg>`;
}

function buildContactRows(
  data: CvStructuredPayload,
  options: CvRenderOptions
): Array<{ kind: "phone" | "mail" | "pin" | "calendar" | "link"; text: string }> {
  const rows: Array<{
    kind: "phone" | "mail" | "pin" | "calendar" | "link";
    text: string;
  }> = [];
  if (options.contact?.phone?.trim()) {
    rows.push({ kind: "phone", text: options.contact.phone.trim() });
  }
  if (options.contact?.email?.trim()) {
    rows.push({ kind: "mail", text: options.contact.email.trim() });
  }
  if (options.contact?.location?.trim()) {
    rows.push({ kind: "pin", text: options.contact.location.trim() });
  } else {
    rows.push({ kind: "pin", text: "Biên Hòa, Đồng Nai" });
  }
  if (options.contact?.birthDate?.trim()) {
    rows.push({ kind: "calendar", text: options.contact.birthDate.trim() });
  }
  for (const link of data.publicLinks.slice(0, 2)) {
    rows.push({
      kind: "link",
      text: `${link.label}: ${link.url.replace(/^https?:\/\//i, "")}`,
    });
  }
  return rows;
}

function renderAvatarHtml(
  data: CvStructuredPayload,
  fallbackBg: string,
  fallbackText: string
): string {
  if (data.avatarUrl) {
    return `<img src="${escapeHtml(data.avatarUrl)}" alt="${escapeHtml(data.studentName)}" class="avatar-img" />`;
  }
  return `<div class="avatar-fallback" style="background:${escapeHtml(fallbackBg)};color:${escapeHtml(fallbackText)}">${escapeHtml(getInitials(data.studentName))}</div>`;
}

function renderQrBadgeHtml(
  options: CvRenderOptions,
  variant: "light" | "compact-light"
): string {
  if (options.showQr === false || !options.qrPayload) return "";
  const qr = options.qrPayload;
  return `<div class="qr-box ${variant}">
    <div class="qr-svg">${qr.svg}</div>
    <div class="qr-text">
      <div class="qr-label">VERIFIED PROOF · QR</div>
      <div class="qr-slug">/p/${escapeHtml(qr.slug)}</div>
      ${qr.pinEnabled ? `<div class="qr-note">Có mã PIN bảo vệ</div>` : `<div class="qr-note">Quét xem minh chứng gốc</div>`}
    </div>
  </div>`;
}

function renderProjectsHtml(data: CvStructuredPayload): string {
  if (data.projects.length === 0 && data.highlightedSubjects.length === 0) {
    return `<p class="muted">Đang cập nhật đồ án môn học &amp; dự án thực chiến trên StudyFlow AI.</p>`;
  }

  const parts: string[] = [];
  for (const p of data.projects.slice(0, 4)) {
    parts.push(`<div class="exp-item">
      <div class="exp-head">
        <div class="exp-title">${escapeHtml(p.title)}</div>
        <div class="exp-date">${escapeHtml(p.deadlineDate)}</div>
      </div>
      <div class="exp-sub">${escapeHtml(p.status === "completed" ? "Hoàn thành dự án / đồ án" : "Đồ án thực chiến đang triển khai")}</div>
      <ul>
        <li>${escapeHtml(p.description || "Thiết kế kiến trúc, triển khai tính năng và kiểm thử hoàn chỉnh theo tiến độ học phần.")}</li>
      </ul>
    </div>`);
  }

  if (data.highlightedSubjects.length > 0) {
    const itemsHtml = data.highlightedSubjects
      .slice(0, 5)
      .map((s) => {
        const gradeText =
          s.finalScore10 !== null && s.letterGrade
            ? ` — <strong>${s.finalScore10.toFixed(1)}/10 (${escapeHtml(s.letterGrade)})</strong>`
            : " — Đang học";
        const bonusText =
          s.bonusCount > 0 ? ` · ${s.bonusCount} điểm cộng trên lớp` : "";
        return `<li><strong>${escapeHtml(s.name)}</strong> (${escapeHtml(s.semester)} · ${s.credits} TC)${gradeText}${escapeHtml(bonusText)}</li>`;
      })
      .join("");
    parts.push(`<div class="exp-item">
      <div class="exp-head">
        <div class="exp-title">Môn học chuyên ngành tiêu biểu</div>
        <div class="exp-date">${escapeHtml(data.university)}</div>
      </div>
      <ul>${itemsHtml}</ul>
    </div>`);
  }

  return parts.join("");
}

function renderActivitiesListHtml(data: CvStructuredPayload): string {
  if (data.activities.length === 0) {
    return `<p class="side-text">ĐRL: <strong>${data.drlScore}/100 (${escapeHtml(data.drlRank)})</strong> · KN-PVCĐ: <strong>${data.pvcdCurrent}/${data.pvcdTarget}đ</strong></p>`;
  }
  return `<ul class="compact-list">${data.activities
    .slice(0, 5)
    .map(
      (a) =>
        `<li><strong>${escapeHtml(a.title)}</strong>${a.points > 0 ? ` (+${a.points}đ)` : ""}${a.dateStr ? ` · ${escapeHtml(a.dateStr)}` : ""}</li>`
    )
    .join("")}</ul>`;
}

function renderCertificatesHtml(data: CvStructuredPayload): string {
  const list = data.certificates.slice(0, 5);
  if (list.length === 0) {
    return `<p class="side-text">Đang tích lũy chuẩn đầu ra 4 năm.</p>`;
  }
  return `<ul class="compact-list">${list
    .map(
      (c) =>
        `<li><strong>${escapeHtml(c.title)}</strong>: ${escapeHtml(c.progressText)}</li>`
    )
    .join("")}</ul>`;
}

function renderEducationLinesHtml(
  data: CvStructuredPayload,
  showGpaDrl: boolean
): string {
  const gpaLine =
    showGpaDrl && data.gpa4 !== null
      ? `<div>GPA: <strong>${data.gpa4.toFixed(2)}/4.0</strong> (${escapeHtml(data.standing)}) · ${data.earnedCredits}/${data.targetGraduationCredits} TC</div>`
      : showGpaDrl
      ? `<div>Tín chỉ: <strong>${data.earnedCredits + data.inProgressCredits}/${data.targetGraduationCredits} TC</strong></div>`
      : "";
  const drlLine = showGpaDrl
    ? `<div>ĐRL: <strong>${data.drlScore}/100 (${escapeHtml(data.drlRank)})</strong> · KN-PVCĐ: <strong>${data.pvcdCurrent}/${data.pvcdTarget}đ</strong></div>`
    : "";

  return `<div class="edu-block">
    <div class="edu-school">${escapeHtml(data.university.toUpperCase())}</div>
    <div class="edu-major">${escapeHtml(data.majorName)}</div>
    ${gpaLine}
    ${drlLine}
  </div>`;
}

export function renderCvTemplateHtml(
  data: CvStructuredPayload,
  options: CvRenderOptions
): string {
  const tpl = getCvTemplateDefinition(options.templateId);
  const preset =
    tpl.accentPresets.find((p) => p.id === options.accentPresetId) ??
    tpl.accentPresets[0];
  const primary = preset.primary;
  const secondary = preset.secondary;
  const heading = preset.heading;
  const surface = tpl.defaultPalette.surface;
  const showGpaDrl = options.showGpaDrl !== false;

  const contacts = buildContactRows(data, options);
  const skills = resolveSkillsList(data, options.customSkills);
  const badges = resolveBadgeCodes(data, options.skillBadges, options.customSkills);
  const projectsHtml = renderProjectsHtml(data);
  const activitiesHtml = renderActivitiesListHtml(data);
  const certsHtml = renderCertificatesHtml(data);
  const eduHtml = renderEducationLinesHtml(data, showGpaDrl);

  const baseCss = `
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #e2e8f0; font-family: 'Segoe UI', 'Plus Jakarta Sans', Arial, sans-serif; color: #1e293b; font-size: 11.5px; line-height: 1.48; }
    .cv-sheet { width: 210mm; min-height: 297mm; margin: 0 auto; background: ${surface}; position: relative; overflow: hidden; }
    .avatar-img { width: 100%; height: 100%; object-fit: cover; display: block; border-radius: 999px; }
    .avatar-fallback { width: 100%; height: 100%; border-radius: 999px; display: flex; align-items: center; justify-content: center; font-size: 38px; font-weight: 900; letter-spacing: 1px; }
    ul { margin: 4px 0 6px 16px; padding: 0; }
    li { margin-bottom: 3px; }
    .compact-list { margin: 4px 0 0 14px; padding: 0; font-size: 11px; }
    .compact-list li { margin-bottom: 4px; }
    .exp-item { margin-bottom: 11px; page-break-inside: avoid; }
    .exp-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    .exp-title { font-weight: 800; font-size: 12.2px; }
    .exp-date { font-size: 10.5px; font-weight: 700; white-space: nowrap; opacity: 0.85; }
    .exp-sub { font-size: 11px; font-style: italic; opacity: 0.82; margin-top: 1px; }
    .edu-school { font-weight: 800; font-size: 11.5px; letter-spacing: 0.2px; }
    .edu-major { font-weight: 600; margin: 2px 0 4px; }
    .edu-block { font-size: 11px; line-height: 1.48; }
    .qr-box { display: flex; align-items: center; gap: 9px; padding: 8px 10px; border-radius: 12px; background: #ffffff; color: #0f172a; border: 1px solid rgba(15,23,42,0.12); margin-top: 12px; page-break-inside: avoid; }
    .qr-svg { width: 54px; height: 54px; flex-shrink: 0; }
    .qr-svg svg { width: 100%; height: 100%; display: block; }
    .qr-label { font-size: 9px; font-weight: 800; color: #047857; letter-spacing: 0.4px; }
    .qr-slug { font-family: Consolas, monospace; font-size: 9.5px; font-weight: 700; color: #1d4ed8; word-break: break-all; margin-top: 1px; }
    .qr-note { font-size: 9px; color: #64748b; margin-top: 1px; }
    @media print {
      html, body { background: #ffffff; }
      .cv-sheet { margin: 0; box-shadow: none; width: 210mm; min-height: 297mm; }
    }
  `;

  // =========================================================================
  // MẪU 1: sky-blue-pill (Bám sát Ảnh #1 — Tô Ánh Huyền)
  // =========================================================================
  if (tpl.id === "sky-blue-pill") {
    const contactHtml = contacts
      .map(
        (c) =>
          `<div class="c-row"><span class="c-ico">${iconSvg(c.kind, primary)}</span><span class="c-txt">${escapeHtml(c.text)}</span></div>`
      )
      .join("");
    const skillsHtml = `<ul class="main-skills">${skills
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join("")}</ul>`;

    return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8" /><title>CV — ${escapeHtml(data.studentName)}</title><style>
      ${baseCss}
      .t1 { display: grid; grid-template-columns: 37% 63%; min-height: 297mm; background: ${surface}; }
      .t1-left { background: ${primary}; color: #ffffff; padding: 24px 20px 22px; display: flex; flex-direction: column; position: relative; }
      .t1-avatar-wrap { width: 158px; height: 158px; margin: 6px auto 18px; padding: 6px; border-radius: 999px; border: 1.5px solid rgba(255,255,255,0.85); position: relative; z-index: 2; }
      .t1-sparkle-l { position: absolute; left: -12px; bottom: 18px; opacity: 0.92; }
      .t1-pill { background: #ffffff; color: ${heading}; font-weight: 900; font-size: 13.5px; letter-spacing: 0.5px; padding: 6px 16px; border-radius: 999px; margin: 14px 0 9px; display: block; text-transform: uppercase; }
      .c-row { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; font-size: 11px; }
      .c-ico { width: 22px; height: 22px; border-radius: 999px; background: #ffffff; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .c-txt { word-break: break-word; }
      .t1-right { padding: 26px 26px 24px 24px; position: relative; }
      .t1-sparkle-r { position: absolute; right: 16px; top: 10px; opacity: 0.8; }
      .t1-banner { background: ${secondary}; color: #ffffff; margin: 14px 0 22px -28px; padding: 22px 26px 20px 36px; border-radius: 0 56px 56px 0; }
      .t1-name { font-size: 25px; font-weight: 900; letter-spacing: 0.6px; margin: 0; text-transform: uppercase; line-height: 1.15; }
      .t1-role { font-size: 13.5px; font-weight: 500; margin-top: 5px; opacity: 0.95; }
      .t1-h2 { font-size: 16px; font-weight: 900; color: ${heading}; text-transform: uppercase; letter-spacing: 0.4px; margin: 16px 0 7px; }
      .t1-summary { margin: 0 0 10px; text-align: justify; color: #1e293b; }
      .t1-right .exp-title { color: ${heading}; }
      .t1-right .exp-date { color: ${heading}; }
      .t1-left-bottom { margin-top: auto; }
    </style></head><body>
      <div class="cv-sheet t1">
        <aside class="t1-left">
          <div class="t1-avatar-wrap">
            ${renderAvatarHtml(data, "#1D3557", "#FFFFFF")}
            <div class="t1-sparkle-l">${sparkleSvg("#FFFFFF", 32)}</div>
          </div>

          <div class="t1-pill">THÔNG TIN</div>
          ${contactHtml}

          <div class="t1-pill">HỌC VẤN</div>
          ${eduHtml}

          <div class="t1-pill">HOẠT ĐỘNG</div>
          ${activitiesHtml}

          <div class="t1-pill">CHỨNG CHỈ</div>
          ${certsHtml}

          <div class="t1-left-bottom">${renderQrBadgeHtml(options, "compact-light")}</div>
        </aside>

        <main class="t1-right">
          <div class="t1-sparkle-r">${sparkleSvg(heading, 26)}</div>
          <header class="t1-banner">
            <h1 class="t1-name">${escapeHtml(data.studentName)}</h1>
            <div class="t1-role">${escapeHtml(data.targetRole)}</div>
          </header>

          <h2 class="t1-h2">MỤC TIÊU</h2>
          <p class="t1-summary">${escapeHtml(data.professionalSummary)}</p>

          <h2 class="t1-h2">ĐỒ ÁN &amp; KINH NGHIỆM</h2>
          ${projectsHtml}

          <h2 class="t1-h2">KỸ NĂNG</h2>
          ${skillsHtml}
        </main>
      </div>
    </body></html>`;
  }

  // =========================================================================
  // MẪU 2: warm-beige-pill (Bám sát Ảnh #2 — Huỳnh Kiều Hoa)
  // =========================================================================
  if (tpl.id === "warm-beige-pill") {
    const contactHtml = contacts
      .map(
        (c) =>
          `<div class="c-row"><span class="c-ico">${iconSvg(c.kind, "#FFFFFF")}</span><span class="c-txt">${escapeHtml(c.text)}</span></div>`
      )
      .join("");
    const skillsHtml = `<ul class="compact-list">${skills
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join("")}</ul>`;

    return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8" /><title>CV — ${escapeHtml(data.studentName)}</title><style>
      ${baseCss}
      .t2 { background: #ffffff; min-height: 297mm; position: relative; padding: 14px 18px 0 12px; display: grid; grid-template-columns: 37% 63%; column-gap: 18px; }
      .t2-stars { position: absolute; left: 6px; top: 4px; z-index: 5; }
      .t2-left { background: ${primary}; color: ${heading}; border-radius: 95px 95px 0 0; padding: 14px 18px 22px; display: flex; flex-direction: column; position: relative; z-index: 2; }
      .t2-avatar-wrap { width: 158px; height: 158px; margin: 0 auto 14px; border-radius: 999px; border: 3px solid #ffffff; overflow: hidden; background: #ffffff; }
      .t2-side-pill { background: #ffffff; color: ${heading}; font-weight: 900; font-size: 13.5px; letter-spacing: 0.4px; padding: 6px 16px; border-radius: 999px; margin: 13px 0 8px; text-transform: uppercase; }
      .c-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 11px; color: ${heading}; }
      .c-ico { width: 22px; height: 22px; border-radius: 999px; background: ${heading}; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .c-txt { word-break: break-word; }
      .t2-right { padding: 4px 6px 22px 0; }
      .t2-banner { background: ${primary}; color: ${heading}; margin: 4px 0 16px -44px; padding: 20px 26px 18px 54px; border-radius: 0 46px 46px 0; }
      .t2-name { font-size: 25px; font-weight: 900; letter-spacing: 0.8px; margin: 0; text-transform: uppercase; line-height: 1.15; }
      .t2-role { font-size: 13.5px; font-weight: 600; margin-top: 4px; opacity: 0.9; }
      .t2-main-pill { display: inline-block; background: ${secondary}; color: ${heading}; border: 1.3px solid ${heading}; border-radius: 999px; padding: 5px 24px; font-size: 14.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.4px; margin: 14px 0 9px; }
      .t2-summary { margin: 0 0 8px; text-align: justify; color: #2d241c; }
      .t2-right .exp-title { color: ${heading}; }
      .t2-right .exp-date { color: ${heading}; }
      .t2-left-bottom { margin-top: auto; }
    </style></head><body>
      <div class="cv-sheet t2">
        <div class="t2-stars">${sparkleSvg("#D49B43", 28)}</div>
        <aside class="t2-left">
          <div class="t2-avatar-wrap">
            ${renderAvatarHtml(data, heading, "#FFFFFF")}
          </div>

          <div class="t2-side-pill">THÔNG TIN</div>
          ${contactHtml}

          <div class="t2-side-pill">HỌC VẤN</div>
          ${eduHtml}

          <div class="t2-side-pill">KỸ NĂNG</div>
          ${skillsHtml}

          <div class="t2-side-pill">HOẠT ĐỘNG &amp; ĐRL</div>
          ${activitiesHtml}

          <div class="t2-side-pill">CHỨNG CHỈ</div>
          ${certsHtml}

          <div class="t2-left-bottom">${renderQrBadgeHtml(options, "compact-light")}</div>
        </aside>

        <main class="t2-right">
          <header class="t2-banner">
            <h1 class="t2-name">${escapeHtml(data.studentName)}</h1>
            <div class="t2-role">${escapeHtml(data.targetRole)}</div>
          </header>

          <div class="t2-main-pill">MỤC TIÊU</div>
          <p class="t2-summary">${escapeHtml(data.professionalSummary)}</p>

          <div class="t2-main-pill">ĐỒ ÁN &amp; KINH NGHIỆM</div>
          ${projectsHtml}
        </main>
      </div>
    </body></html>`;
  }

  // =========================================================================
  // MẪU 3: monochrome-capsule (Bám sát Ảnh #3 — Nguyễn Phương Anh)
  // =========================================================================
  if (tpl.id === "monochrome-capsule") {
    const contactHtml = contacts
      .map(
        (c) =>
          `<div class="c-row"><span class="c-ico">${iconSvg(c.kind, primary)}</span><span class="c-txt">${escapeHtml(c.text)}</span></div>`
      )
      .join("");
    const badgeHtml = badges
      .map((b) => `<div class="t3-tool-badge">${escapeHtml(b)}</div>`)
      .join("");
    const skillsHtml = `<ul>${skills
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join("")}</ul>`;

    return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8" /><title>CV — ${escapeHtml(data.studentName)}</title><style>
      ${baseCss}
      .t3 { display: grid; grid-template-columns: 38% 62%; min-height: 297mm; background: #ffffff; }
      .t3-left { background: ${primary}; color: #ffffff; padding: 16px 16px 22px; display: flex; flex-direction: column; }
      .t3-capsule { background: linear-gradient(180deg, ${secondary} 0%, #242429 52%, #111114 100%); border-radius: 120px 120px 96px 96px; padding: 12px 16px 26px; text-align: center; box-shadow: inset 0 1px 0 rgba(255,255,255,0.16); }
      .t3-avatar-wrap { width: 158px; height: 158px; margin: 0 auto 18px; border-radius: 999px; overflow: hidden; background: #e4e4e7; }
      .t3-cap-h { font-size: 13px; font-weight: 800; letter-spacing: 0.7px; text-transform: uppercase; padding-bottom: 6px; margin: 14px 12px 9px; border-bottom: 1.2px solid rgba(255,255,255,0.65); }
      .t3-cap-edu { font-size: 11px; line-height: 1.5; opacity: 0.94; }
      .t3-cap-list { list-style: none; margin: 0; padding: 0; font-size: 11px; line-height: 1.6; opacity: 0.92; }
      .t3-badges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 14px; }
      .t3-tool-badge { aspect-ratio: 1 / 1; background: #000000; border: 1.4px solid rgba(255,255,255,0.85); border-radius: 8px; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 15px; color: #ffffff; letter-spacing: 0.3px; }
      .t3-info-h { font-size: 14px; font-weight: 800; letter-spacing: 0.6px; text-transform: uppercase; margin: 18px 4px 10px; }
      .c-row { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; font-size: 11px; color: #f4f4f5; }
      .c-ico { width: 22px; height: 22px; border-radius: 999px; background: #ffffff; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .c-txt { word-break: break-word; }
      .t3-right { padding: 0; display: flex; flex-direction: column; }
      .t3-banner { background: ${primary}; color: #ffffff; margin-top: 24px; padding: 26px 28px 24px; }
      .t3-name { font-size: 30px; font-weight: 900; letter-spacing: 1px; margin: 0; text-transform: uppercase; line-height: 1.15; }
      .t3-role { font-size: 13px; margin-top: 6px; opacity: 0.84; letter-spacing: 0.4px; }
      .t3-body { padding: 20px 26px 24px; color: #18181b; }
      .t3-h2 { font-size: 15px; font-weight: 900; color: ${heading}; text-transform: uppercase; letter-spacing: 0.5px; margin: 15px 0 7px; }
      .t3-summary { margin: 0 0 10px; text-align: justify; }
      .t3-left-bottom { margin-top: auto; }
    </style></head><body>
      <div class="cv-sheet t3">
        <aside class="t3-left">
          <div class="t3-capsule">
            <div class="t3-avatar-wrap">
              ${renderAvatarHtml(data, "#18181B", "#FFFFFF")}
            </div>

            <div class="t3-cap-h">HỌC VẤN</div>
            <div class="t3-cap-edu">${eduHtml}</div>

            <div class="t3-cap-h">CHUYÊN MÔN</div>
            <ul class="t3-cap-list">
              ${skills
                .slice(0, 5)
                .map((s) => `<li>${escapeHtml(s)}</li>`)
                .join("")}
            </ul>

            <div class="t3-badges">${badgeHtml}</div>
          </div>

          <div class="t3-info-h">THÔNG TIN</div>
          ${contactHtml}

          <div class="t3-left-bottom">${renderQrBadgeHtml(options, "compact-light")}</div>
        </aside>

        <main class="t3-right">
          <header class="t3-banner">
            <h1 class="t3-name">${escapeHtml(data.studentName)}</h1>
            <div class="t3-role">${escapeHtml(data.targetRole)}</div>
          </header>

          <div class="t3-body">
            <h2 class="t3-h2">MỤC TIÊU</h2>
            <p class="t3-summary">${escapeHtml(data.professionalSummary)}</p>

            <h2 class="t3-h2">KỸ NĂNG</h2>
            ${skillsHtml}

            <h2 class="t3-h2">ĐỒ ÁN &amp; KINH NGHIỆM</h2>
            ${projectsHtml}

            <h2 class="t3-h2">HOẠT ĐỘNG &amp; CHỨNG CHỈ</h2>
            ${activitiesHtml}
          </div>
        </main>
      </div>
    </body></html>`;
  }

  // =========================================================================
  // MẪU 4: navy-wave-split (Bám sát Ảnh #4 — Nguyễn Anh Tuấn)
  // =========================================================================
  const contactHtml = contacts
    .map(
      (c) =>
        `<div class="c-row"><span class="c-ico">${iconSvg(c.kind, primary)}</span><span class="c-txt">${escapeHtml(c.text)}</span></div>`
    )
    .join("");
  const skillsHtml = `<ul class="t4-skills">${skills
    .map((s) => `<li>${escapeHtml(s)}</li>`)
    .join("")}</ul>`;

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8" /><title>CV — ${escapeHtml(data.studentName)}</title><style>
    ${baseCss}
    .t4 { background: ${primary}; min-height: 297mm; position: relative; color: #ffffff; display: flex; flex-direction: column; }
    .t4-wave-bg { position: absolute; left: 0; top: 175px; bottom: 0; width: 49.5%; background: #ffffff; border-top-right-radius: 130px 110px; z-index: 1; }
    .t4-wave-svg { position: absolute; left: 0; top: 105px; width: 53%; height: 140px; z-index: 1; pointer-events: none; }
    .t4-top { position: relative; z-index: 2; display: grid; grid-template-columns: 44% 56%; align-items: center; padding: 26px 26px 18px; gap: 12px; }
    .t4-avatar-wrap { width: 176px; height: 176px; margin: 0 auto; border-radius: 999px; border: 5px solid ${primary}; overflow: hidden; background: #cbd5e1; box-shadow: 0 8px 24px rgba(0,0,0,0.28); }
    .t4-name { font-size: 29px; font-weight: 900; letter-spacing: 0.8px; margin: 0; text-transform: uppercase; line-height: 1.12; color: #ffffff; }
    .t4-role { font-size: 12.5px; font-weight: 600; color: rgba(255,255,255,0.85); margin-top: 4px; }
    .t4-divider { height: 1.5px; background: rgba(255,255,255,0.55); margin: 10px 0; width: 100%; }
    .t4-summary { font-size: 11.2px; line-height: 1.5; color: rgba(255,255,255,0.92); margin: 0; }
    .t4-bottom { position: relative; z-index: 2; flex: 1; display: grid; grid-template-columns: 49.5% 50.5%; }
    .t4-col-left { padding: 18px 22px 24px 24px; color: #1e293b; display: flex; flex-direction: column; }
    .t4-left-h2 { font-size: 17px; font-weight: 900; color: ${heading}; text-transform: uppercase; letter-spacing: 0.5px; margin: 4px 0 8px; padding-bottom: 6px; border-bottom: 1.5px solid #cbd5e1; }
    .t4-col-left .exp-title { color: #0f172a; }
    .t4-col-left .exp-date { color: ${heading}; }
    .t4-col-right { padding: 12px 0 24px 26px; color: #ffffff; }
    .t4-right-pill { background: #ffffff; color: #0f172a; font-size: 16px; font-weight: 900; letter-spacing: 0.4px; text-transform: uppercase; padding: 7px 22px; border-radius: 22px 0 0 22px; margin: 16px 0 11px 8px; }
    .t4-right-body { padding: 0 24px 0 10px; }
    .c-row { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; font-size: 11px; color: #ffffff; }
    .c-ico { width: 22px; height: 22px; border-radius: 999px; background: #ffffff; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .c-txt { word-break: break-word; }
    .t4-skills { margin: 4px 0 0 16px; padding: 0; font-size: 11.2px; color: rgba(255,255,255,0.95); }
    .t4-skills li { margin-bottom: 5px; }
    .t4-left-bottom { margin-top: auto; }
  </style></head><body>
    <div class="cv-sheet t4">
      <svg class="t4-wave-svg" viewBox="0 0 400 160" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M0,0 C85,55 180,45 270,95 C330,128 380,145 400,160 L0,160 Z" fill="#FFFFFF"/>
      </svg>
      <div class="t4-wave-bg"></div>

      <header class="t4-top">
        <div class="t4-avatar-wrap">
          ${renderAvatarHtml(data, "#1E293B", "#FFFFFF")}
        </div>
        <div>
          <h1 class="t4-name">${escapeHtml(data.studentName)}</h1>
          <div class="t4-role">${escapeHtml(data.targetRole)}</div>
          <div class="t4-divider"></div>
          <p class="t4-summary">${escapeHtml(data.professionalSummary)}</p>
        </div>
      </header>

      <div class="t4-bottom">
        <main class="t4-col-left">
          <h2 class="t4-left-h2">ĐỒ ÁN &amp; KINH NGHIỆM</h2>
          ${projectsHtml}

          <h2 class="t4-left-h2" style="margin-top:14px;">HOẠT ĐỘNG KN-PVCĐ</h2>
          ${activitiesHtml}

          <div class="t4-left-bottom">${renderQrBadgeHtml(options, "compact-light")}</div>
        </main>

        <aside class="t4-col-right">
          <div class="t4-right-pill">THÔNG TIN</div>
          <div class="t4-right-body">${contactHtml}</div>

          <div class="t4-right-pill">HỌC VẤN</div>
          <div class="t4-right-body">${eduHtml}</div>

          <div class="t4-right-pill">KỸ NĂNG</div>
          <div class="t4-right-body">${skillsHtml}</div>

          <div class="t4-right-pill">CHỨNG CHỈ</div>
          <div class="t4-right-body">${certsHtml}</div>
        </aside>
      </div>
    </div>
  </body></html>`;
}
