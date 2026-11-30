import sharp from "sharp";

export type EvalImageFixtureId =
  | "vault_demorgan_board"
  | "vault_bonus_point"
  | "vault_zalo_homework"
  | "vault_drl_poster"
  | "vault_midterm_score"
  | "ocr_lhu_clean"
  | "ocr_lhu_periods"
  | "ocr_blurred_tilted"
  | "ocr_evening_classes"
  | "ocr_non_timetable";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function buildTextCardSvg(params: {
  width?: number;
  height?: number;
  bg: string;
  fg: string;
  accent: string;
  title: string;
  lines: string[];
}): string {
  const width = params.width ?? 900;
  const height = params.height ?? 560;
  const lineNodes = params.lines
    .map(
      (line, index) =>
        `<text x="56" y="${165 + index * 48}" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" fill="${params.fg}">${escapeXml(line)}</text>`
    )
    .join("");

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="${params.bg}" />
      <rect x="28" y="28" width="${width - 56}" height="${height - 56}" rx="18" fill="none" stroke="${params.accent}" stroke-width="4" />
      <rect x="28" y="28" width="${width - 56}" height="82" rx="14" fill="${params.accent}" />
      <text x="56" y="80" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" font-weight="bold" fill="#ffffff">${escapeXml(params.title)}</text>
      ${lineNodes}
    </svg>
  `.trim();
}

function buildTimetableSvg(params: {
  header: string;
  rows: Array<{ day: string; time: string; subject: string; room: string; code: string }>;
  bg?: string;
  fg?: string;
}): string {
  const bg = params.bg ?? "#ffffff";
  const fg = params.fg ?? "#0f172a";
  const width = 1040;
  const height = 160 + params.rows.length * 92 + 40;

  const rowNodes = params.rows
    .map((row, idx) => {
      const y = 148 + idx * 92;
      return `
        <rect x="32" y="${y}" width="976" height="78" rx="8" fill="${idx % 2 === 0 ? "#f8fafc" : "#eef2ff"}" stroke="#cbd5e1" stroke-width="2" />
        <text x="52" y="${y + 46}" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" font-weight="bold" fill="${fg}">${escapeXml(row.day)}</text>
        <text x="195" y="${y + 46}" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" fill="#1d4ed8">${escapeXml(row.time)}</text>
        <text x="415" y="${y + 46}" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" font-weight="bold" fill="${fg}">${escapeXml(row.subject)}</text>
        <text x="760" y="${y + 46}" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" fill="#334155">${escapeXml(row.room)}</text>
        <text x="890" y="${y + 46}" font-family="DejaVu Sans, Arial, sans-serif" font-size="19" fill="#475569">${escapeXml(row.code)}</text>
      `;
    })
    .join("");

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="${bg}" />
      <rect x="32" y="24" width="976" height="64" rx="10" fill="#1e3a8a" />
      <text x="56" y="65" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" font-weight="bold" fill="#ffffff">${escapeXml(params.header)}</text>
      <text x="52" y="128" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="#475569">THU</text>
      <text x="195" y="128" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="#475569">GIO / TIET</text>
      <text x="415" y="128" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="#475569">MON HOC</text>
      <text x="760" y="128" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="#475569">PHONG</text>
      <text x="890" y="128" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="#475569">MA MON</text>
      ${rowNodes}
    </svg>
  `.trim();
}

/**
 * Generates deterministic PNG fixtures in-memory via Sharp so the repo stays lightweight
 * while covering realistic hard Vision/OCR scenarios (blur, tilt, period codes, non-TKB).
 */
export async function generateEvalImageFixture(
  fixtureId: EvalImageFixtureId
): Promise<Buffer> {
  switch (fixtureId) {
    case "vault_demorgan_board": {
      const svg = buildTextCardSvg({
        bg: "#143526",
        fg: "#f8fafc",
        accent: "#0f766e",
        title: "TOAN ROI RAC - CHUP BANG LY THUYET",
        lines: [
          "Dinh luat De Morgan (Chuong 1 - Logic Menh De):",
          "1) NOT (A AND B) = (NOT A) OR (NOT B)",
          "2) NOT (A OR B)  = (NOT A) AND (NOT B)",
          "Ghi chu: Dung rut gon bieu thuc logic trong de thi giua ky.",
          "Khong co bai tap ve nha trong trang bang nay.",
        ],
      });
      return sharp(Buffer.from(svg)).blur(0.8).png().toBuffer();
    }

    case "vault_bonus_point": {
      const svg = buildTextCardSvg({
        bg: "#fffbeb",
        fg: "#1e293b",
        accent: "#d97706",
        title: "MINH CHUNG DIEM CONG LEN BANG",
        lines: [
          "Mon hoc: Cau truc du lieu va Giai thuat",
          "Sinh vien: Nguyen Minh Anh - MSSV 12400123",
          "Bai lam: Cai dat cay AVL xoay kep LR tren bang.",
          "Xac nhan giang vien: +1 diem cong qua trinh (Da cham).",
          "Ngay: 29/11/2026 - Phong C302.",
        ],
      });
      return sharp(Buffer.from(svg)).png().toBuffer();
    }

    case "vault_zalo_homework": {
      const svg = buildTextCardSvg({
        bg: "#eff6ff",
        fg: "#0f172a",
        accent: "#2563eb",
        title: "THONG BAO NHOM ZALO LOP - CO SO DU LIEU",
        lines: [
          "Giang vien: ThS. Tran Quoc Bao",
          "Yeu cau: Lam bai tap Chuong 4 - Chuan hoa 3NF & BCNF.",
          "Hinh thuc: Nop file PDF len LMS LHU.",
          "HAN NOP BAT BUOC: Truoc 22:00 Thu Sau ngay 04/12/2026.",
          "Luu y: Nop tre tru 50% diem bai tap.",
        ],
      });
      return sharp(Buffer.from(svg)).png().toBuffer();
    }

    case "vault_drl_poster": {
      const svg = buildTextCardSvg({
        bg: "#f5f3ff",
        fg: "#1e1b4b",
        accent: "#7c3aed",
        title: "POSTER SU KIEN CONG DONG & DRL - KHOA CNTT",
        lines: [
          "WORKSHOP: UNG DUNG AI TRONG KY THUAT PHAN MEM",
          "Thoi gian: Thu Bay 05/12/2026, tu 08:00 den 11:00",
          "Dia diem: Hoi truong A301 - Co so 1 LHU",
          "Quyen loi: +5 diem Ren luyen (DRL) & Giay chung nhan PVCD.",
          "Dang ky tham gia qua ma QR cua Doan Khoa.",
        ],
      });
      return sharp(Buffer.from(svg)).png().toBuffer();
    }

    case "vault_midterm_score": {
      const svg = buildTextCardSvg({
        bg: "#ffffff",
        fg: "#0f172a",
        accent: "#059669",
        title: "BAI KIEM TRA GIUA KY - MANG MAY TINH",
        lines: [
          "Hoc ky 1 - Nam hoc 2026-2027",
          "Noi dung: Chia mang con Subnetting IPv4 & Mo hinh OSI",
          "Ket qua cham diem: 8.5/10",
          "Nhan xet GV: Lam tot phan VLSM, sai nhe cau dinh tuyen.",
          "Trang thai: Da tra bai va ghi nhan diem giua ky.",
        ],
      });
      return sharp(Buffer.from(svg)).png().toBuffer();
    }

    case "ocr_lhu_clean": {
      const svg = buildTimetableSvg({
        header: "THOI KHOA BIEU HOC KY 1 - LHU (GIO TRUC TIEP)",
        rows: [
          {
            day: "Thu 2",
            time: "07:30 - 10:45",
            subject: "Toan roi rac",
            room: "P.C302",
            code: "IT101",
          },
          {
            day: "Thu 4",
            time: "13:00 - 16:15",
            subject: "Co so du lieu",
            room: "P.B204",
            code: "IT205",
          },
          {
            day: "Thu 6",
            time: "07:30 - 10:45",
            subject: "Mang may tinh",
            room: "Lab A105",
            code: "IT301",
          },
        ],
      });
      return sharp(Buffer.from(svg)).png().toBuffer();
    }

    case "ocr_lhu_periods": {
      const svg = buildTimetableSvg({
        header: "THOI KHOA BIEU THEO TIET HOC - CONG THONG TIN SV",
        rows: [
          {
            day: "Thu 3",
            time: "Tiet 1 - 4",
            subject: "Cau truc du lieu",
            room: "P.C201",
            code: "IT202",
          },
          {
            day: "Thu 5",
            time: "Tiet 6 - 9",
            subject: "Lap trinh Web",
            room: "Lab B305",
            code: "IT310",
          },
        ],
      });
      return sharp(Buffer.from(svg)).png().toBuffer();
    }

    case "ocr_blurred_tilted": {
      const svg = buildTimetableSvg({
        header: "THOI KHOA BIEU CHUP NGHIENG / MO NHE",
        bg: "#f1f5f9",
        fg: "#334155",
        rows: [
          {
            day: "Thu 2",
            time: "07:00 - 10:30",
            subject: "He dieu hanh",
            room: "P.D102",
            code: "IT208",
          },
          {
            day: "Thu 7",
            time: "13:00 - 16:30",
            subject: "Do an chuyen nganh",
            room: "P.C405",
            code: "IT401",
          },
        ],
      });
      return sharp(Buffer.from(svg))
        .rotate(3.2, { background: "#e2e8f0" })
        .blur(1.1)
        .png()
        .toBuffer();
    }

    case "ocr_evening_classes": {
      const svg = buildTimetableSvg({
        header: "LICH HOC CA TOI - TIET 11 DEN 13",
        rows: [
          {
            day: "Thu 4",
            time: "Tiet 11 - 13",
            subject: "Tieng Anh TOEIC B1",
            room: "P.E204",
            code: "EN201",
          },
          {
            day: "Chu Nhat",
            time: "08:00 - 11:00",
            subject: "Thuc hanh Cloud AWS",
            room: "Lab C101",
            code: "IT415",
          },
        ],
      });
      return sharp(Buffer.from(svg)).png().toBuffer();
    }

    case "ocr_non_timetable": {
      const svg = buildTextCardSvg({
        bg: "#fef2f2",
        fg: "#7f1d1d",
        accent: "#dc2626",
        title: "HOA DON CA PHE - KHONG PHAI THOI KHOA BIEU",
        lines: [
          "Quan Ca Phe San Vuon Bien Hoa",
          "1x Bac xiu da ................ 29.000 VND",
          "1x Tra dao cam sa ............ 35.000 VND",
          "Tong cong: 64.000 VND — Cam on quy khach!",
          "Anh nay khong chua lich hoc hay thoi khoa bieu.",
        ],
      });
      return sharp(Buffer.from(svg)).png().toBuffer();
    }
  }
}
