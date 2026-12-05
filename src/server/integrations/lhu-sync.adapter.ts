/**
 * Interface trừu tượng sẵn sàng tích hợp chính thức với Cổng thông tin Đại học Lạc Hồng (ME LHU)
 * trong trường hợp Khoa CNTT / Trung tâm CNTT (IRC) LHU cấp OAuth2 / Read-only API key chính thức.
 *
 * Nguyên tắc bảo mật: TUYỆT ĐỐI không lưu hoặc thu thập mật khẩu ME LHU của sinh viên.
 */

export interface LhuSyncedPvcdActivity {
  externalId: string;
  title: string;
  points: number;
  dateStr: string | null;
  semester: string;
}

export interface LhuSyncedGradeRecord {
  subjectCode: string;
  subjectName: string;
  credits: number;
  finalScore10: number | null;
  semester: string;
}

export interface LhuSyncPayload {
  provider: "me_lhu_official_oauth" | "manual_copy_paste" | "me_app_ocr";
  syncedAt: number;
  pvcdActivities: LhuSyncedPvcdActivity[];
  grades: LhuSyncedGradeRecord[];
}

export interface LhuSyncAdapter {
  readonly id: string;
  readonly enabled: boolean;
  fetchStudentSnapshot(studentAccessToken: string): Promise<LhuSyncPayload>;
}

export const defaultDisabledLhuOfficialAdapter: LhuSyncAdapter = {
  id: "me_lhu_official_oauth",
  enabled: false,
  async fetchStudentSnapshot(): Promise<LhuSyncPayload> {
    throw new Error(
      "Kết nối OAuth trực tiếp với ME LHU chưa được kích hoạt. Vui lòng sử dụng LHU Smart Import (Dán bảng ME hoặc Quét ảnh ME App)."
    );
  },
};
