/**
 * Bộ phân tích bảng Copy-Paste từ Cổng thông tin ME LHU (me.lhu.edu.vn) — 100% thuần TypeScript (0 đồng AI).
 * - Không bao giờ yêu cầu mật khẩu hay đăng nhập hộ tài khoản sinh viên LHU.
 * - Hỗ trợ bóc tách: (1) Danh sách hoạt động KN-PVCĐ, (2) Bảng điểm học kỳ, (3) Khử trùng lặp.
 */

import { inferLhuPvcdPreset } from "@/config/lhu-rules";
import { normalizeVietnameseText } from "@/lib/subjects/normalize";

export interface ParsedMePvcdRow {
  id: string;
  title: string;
  points: number;
  dateStr: string | null;
  note: string | null;
  isDuplicate: boolean;
}

export interface ParsedMeGradeRow {
  id: string;
  code: string | null;
  name: string;
  credits: number;
  finalScore10: number | null;
  semester: string;
}

const DATE_DMY_REGEX = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/;
const DATE_YMD_REGEX = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/;

function extractIsoDateFromText(line: string): string | null {
  const ymd = DATE_YMD_REGEX.exec(line);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  }
  const dmy = DATE_DMY_REGEX.exec(line);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return null;
}

function isHeaderNoiseLine(norm: string): boolean {
  if (!norm || norm.length < 3) return true;
  const headerKeywords = [
    "stt",
    "ten hoat dong",
    "ma hoc phan",
    "ten mon hoc",
    "so tin chi",
    "diem tong ket",
    "tong cong",
    "diem trung binh",
  ];
  return headerKeywords.some(
    (kw) => norm === kw || (norm.startsWith(kw) && norm.length < 60)
  );
}

/**
 * Parse bảng hoạt động KN-PVCĐ copy từ ME LHU hoặc danh sách từng dòng.
 * Ví dụ dòng hợp lệ:
 * - "1\tHiến máu nhân đạo đợt 1\t15/10/2026\t20"
 * - "Hội thảo kỹ năng viết CV | 20/11/2026 | +10 điểm"
 * - "Khám sức khỏe cộng đồng (20đ)"
 */
export function parseMePvcdText(rawText: string): ParsedMePvcdRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedMePvcdRow[] = [];

  lines.forEach((rawLine, idx) => {
    const norm = normalizeVietnameseText(rawLine);
    if (isHeaderNoiseLine(norm)) return;

    const cols = rawLine
      .split(/\t+|\s*\|\s*|\s{3,}/)
      .map((c) => c.trim())
      .filter(Boolean);

    const dateStr = extractIsoDateFromText(rawLine);
    let points: number | null = null;
    let title = "";

    if (cols.length >= 2) {
      // Bỏ cột STT nếu cột đầu chỉ là số nguyên 1..999
      const workingCols = /^\d{1,3}\.?$/.test(cols[0]) ? cols.slice(1) : cols;

      // Tìm cột điểm từ phải qua trái
      for (let i = workingCols.length - 1; i >= 0; i--) {
        const c = workingCols[i].replace(",", ".");
        if (DATE_DMY_REGEX.test(c) || DATE_YMD_REGEX.test(c)) continue;
        const m = /^(?:\+)?(\d+(?:\.\d+)?)\s*(?:đ|d|diem|điểm|kn[- ]?pvcđ|kn[- ]?pvcd|pvcđ|pvcd|đrl|drl)?$/i.exec(
          c
        );
        if (m) {
          const val = Number(m[1]);
          if (Number.isFinite(val) && val > 0 && val <= 45) {
            points = Math.round(val * 10) / 10;
            workingCols.splice(i, 1);
            break;
          }
        }
      }

      // Lọc bỏ cột ngày khỏi tiêu đề
      const titleCandidates = workingCols.filter(
        (c) => !DATE_DMY_REGEX.test(c) && !DATE_YMD_REGEX.test(c)
      );
      title = (titleCandidates[0] ?? "").trim();
    } else {
      // Dòng tự do
      const explicitPts =
        /(?:\+|cộng\s*)?(\d+(?:[.,]\d+)?)\s*(?:đ|diem|điểm|kn[- ]?pvcđ|kn[- ]?pvcd|pvcđ|pvcd|đrl|drl)\b/i.exec(
          rawLine
        );
      if (explicitPts) {
        const val = Number(explicitPts[1].replace(",", "."));
        if (Number.isFinite(val) && val > 0 && val <= 45) {
          points = Math.round(val * 10) / 10;
        }
      }
      title = rawLine
        .replace(/^\d{1,3}[.)]\s*/, "")
        .replace(DATE_DMY_REGEX, "")
        .replace(DATE_YMD_REGEX, "")
        .replace(
          /\(?\s*(?:\+|cộng\s*)?\d+(?:[.,]\d+)?\s*(?:đ|diem|điểm|kn[- ]?pvcđ|kn[- ]?pvcd|pvcđ|pvcd|đrl|drl)\s*\)?/gi,
          ""
        )
        .replace(/[-–—:|]+$/, "")
        .trim();
    }

    if (!title || title.length < 3) return;
    if (points === null) {
      points = inferLhuPvcdPreset(title).points;
    }

    results.push({
      id: `me-pvcd-${idx}-${results.length}`,
      title: title.slice(0, 120),
      points,
      dateStr,
      note: dateStr
        ? `Đồng bộ từ ME LHU · Ngày ${dateStr}`
        : "Đồng bộ từ ME LHU",
      isDuplicate: false,
    });
  });

  return results;
}

/**
 * Đánh dấu các dòng trùng với danh sách hoạt động đã có trong Kho ĐRL (chống cộng trùng điểm).
 */
export function markDuplicatePvcdRows(
  rows: ParsedMePvcdRow[],
  existingItems: Array<{ title: string }>
): ParsedMePvcdRow[] {
  const existingNorms = existingItems.map((it) =>
    normalizeVietnameseText(it.title)
  );
  const seenBatch = new Set<string>();

  return rows.map((row) => {
    const rowNorm = normalizeVietnameseText(row.title);
    const dupExisting = existingNorms.some(
      (ex) =>
        ex === rowNorm ||
        (ex.length >= 8 &&
          rowNorm.length >= 8 &&
          (ex.includes(rowNorm) || rowNorm.includes(ex)))
    );
    const dupBatch = seenBatch.has(rowNorm);
    seenBatch.add(rowNorm);
    return {
      ...row,
      isDuplicate: dupExisting || dupBatch,
    };
  });
}

/**
 * Parse bảng điểm học kỳ copy từ ME LHU (hỗ trợ tab/pipe hoặc dòng tự do).
 * Ví dụ:
 * - "1\tIT001\tNhập môn ngành CNTT\t3\t8.5"
 * - "Toán rời rạc | 3 TC | 8.0"
 */
export function parseMeGradesText(
  rawText: string,
  defaultSemester = "HK1 2026-2027"
): ParsedMeGradeRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedMeGradeRow[] = [];

  lines.forEach((rawLine, idx) => {
    const norm = normalizeVietnameseText(rawLine);
    if (isHeaderNoiseLine(norm)) return;

    const cols = rawLine
      .split(/\t+|\s*\|\s*|\s{3,}/)
      .map((c) => c.trim())
      .filter(Boolean);

    if (cols.length < 2) return;

    const working = /^\d{1,3}\.?$/.test(cols[0]) ? cols.slice(1) : [...cols];
    let code: string | null = null;
    if (
      working.length >= 3 &&
      /^[A-Z0-9]{4,12}$/i.test(working[0]) &&
      /\d/.test(working[0])
    ) {
      code = working.shift()!.toUpperCase();
    }

    const name = (working.shift() ?? "").trim();
    if (!name || name.length < 2) return;

    let credits = 3;
    let finalScore10: number | null = null;

    // Thu thập các số hợp lệ từ các cột còn lại
    const nums: Array<{ val: number; isTc: boolean }> = [];
    for (const col of working) {
      const clean = col.replace(",", ".");
      const tcMatch = /^(\d{1,2})\s*(?:tc|tín\s*chỉ|tin\s*chi)$/i.exec(clean);
      if (tcMatch) {
        nums.push({ val: Number(tcMatch[1]), isTc: true });
        continue;
      }
      const numMatch = /^(\d+(?:\.\d+)?)$/.exec(clean);
      if (numMatch) {
        const v = Number(numMatch[1]);
        if (Number.isFinite(v) && v >= 0 && v <= 10) {
          nums.push({ val: v, isTc: false });
        }
      }
    }

    const explicitTc = nums.find((n) => n.isTc && n.val >= 1 && n.val <= 10);
    if (explicitTc) {
      credits = Math.round(explicitTc.val);
      const scoreCand = nums.find((n) => !n.isTc);
      if (scoreCand) finalScore10 = Math.round(scoreCand.val * 10) / 10;
    } else if (nums.length >= 2) {
      if (Number.isInteger(nums[0].val) && nums[0].val >= 1 && nums[0].val <= 10) {
        credits = nums[0].val;
      }
      // Điểm tổng kết hệ 10 thường là cột số cuối cùng <= 10 (hoặc cột số thứ 2 nếu cột cuối là hệ 4.0)
      const tailCandidates = nums.slice(1);
      const score10Cand =
        tailCandidates.find((n) => n.val > 4) ?? tailCandidates[0];
      if (score10Cand) {
        finalScore10 = Math.round(score10Cand.val * 10) / 10;
      }
    } else if (nums.length === 1) {
      finalScore10 = Math.round(nums[0].val * 10) / 10;
    }

    results.push({
      id: `me-grade-${idx}-${results.length}`,
      code,
      name: name.slice(0, 100),
      credits,
      finalScore10,
      semester: defaultSemester,
    });
  });

  return results;
}
