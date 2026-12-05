import { describe, expect, it } from "vitest";
import {
  markDuplicatePvcdRows,
  parseMeGradesText,
  parseMePvcdText,
} from "@/lib/lhu/me-parser";

describe("ME LHU Copy-Paste Parser (0 AI Cost)", () => {
  it("parses tab-separated and free-form KN-PVCĐ rows and infers +10/+20 defaults", () => {
    const sample = [
      "STT\tTên hoạt động\tNgày\tĐiểm",
      "1\tHiến máu nhân đạo đợt 1 LHU\t15/10/2026\t20",
      "2\tHội thảo kỹ năng viết CV CNTT\t20/11/2026\t10",
      "3\tKhám sức khỏe cộng đồng tại phường Bửu Long\t01/12/2026",
    ].join("\n");

    const rows = parseMePvcdText(sample);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      title: "Hiến máu nhân đạo đợt 1 LHU",
      points: 20,
      dateStr: "2026-10-15",
    });
    expect(rows[1]).toMatchObject({
      title: "Hội thảo kỹ năng viết CV CNTT",
      points: 10,
      dateStr: "2026-11-20",
    });
    expect(rows[2]).toMatchObject({
      title: "Khám sức khỏe cộng đồng tại phường Bửu Long",
      points: 20, // inferred from "Khám sức khỏe"
      dateStr: "2026-12-01",
    });
  });

  it("marks duplicates against existing vault items and within same paste batch", () => {
    const parsed = parseMePvcdText(
      [
        "Hiến máu nhân đạo đợt 1 | 20đ",
        "Hội thảo AI LHU | 10đ",
        "Hội thảo AI LHU | 10đ",
      ].join("\n")
    );
    const checked = markDuplicatePvcdRows(parsed, [
      { title: "Hiến máu nhân đạo đợt 1" },
    ]);
    expect(checked[0].isDuplicate).toBe(true);
    expect(checked[1].isDuplicate).toBe(false);
    expect(checked[2].isDuplicate).toBe(true);
  });

  it("parses ME LHU transcript rows into subjects, credits, and 10-scale scores", () => {
    const sample = [
      "STT\tMã học phần\tTên môn học\tSố tín chỉ\tĐiểm tổng kết",
      "1\tIT101\tNhập môn ngành CNTT\t3\t8.5",
      "2\tMA202\tToán rời rạc\t3\t7.8",
    ].join("\n");

    const rows = parseMeGradesText(sample, "HK1 2026-2027");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      code: "IT101",
      name: "Nhập môn ngành CNTT",
      credits: 3,
      finalScore10: 8.5,
      semester: "HK1 2026-2027",
    });
    expect(rows[1]).toMatchObject({
      code: "MA202",
      name: "Toán rời rạc",
      credits: 3,
      finalScore10: 7.8,
    });
  });
});
