/**
 * Danh mục 4 mẫu CV A4 thiết kế bám sát 100% 4 mẫu TikTok người dùng đã chọn:
 * 1. sky-blue-pill       — Xanh Dương Pill Hiện Đại (Mẫu 1)
 * 2. warm-beige-pill     — Vàng Kem Thanh Lịch (Mẫu 2)
 * 3. monochrome-capsule  — Đen Trắng Studio Cá Tính (Mẫu 3)
 * 4. navy-wave-split     — Xanh Navy Sóng Đảo Cột (Mẫu 4)
 */

export type CvTemplateId =
  | "sky-blue-pill"
  | "warm-beige-pill"
  | "monochrome-capsule"
  | "navy-wave-split";

export interface CvTemplatePalette {
  primary: string;
  secondary: string;
  heading: string;
  surface: string;
}

export interface CvTemplateDefinition {
  id: CvTemplateId;
  name: string;
  shortName: string;
  tagline: string;
  defaultPalette: CvTemplatePalette;
  accentPresets: Array<{
    id: string;
    label: string;
    primary: string;
    secondary: string;
    heading: string;
  }>;
}

export const CV_TEMPLATES: readonly CvTemplateDefinition[] = [
  {
    id: "sky-blue-pill",
    name: "Xanh Dương Pill",
    shortName: "Mẫu 1 · Xanh Pill",
    tagline: "2 cột hiện đại · Banner tên bo tròn · Tiêu đề pill trắng",
    defaultPalette: {
      primary: "#4A80B8",
      secondary: "#5CA4E8",
      heading: "#1D3557",
      surface: "#FBFBF8",
    },
    accentPresets: [
      {
        id: "default",
        label: "Xanh gốc",
        primary: "#4A80B8",
        secondary: "#5CA4E8",
        heading: "#1D3557",
      },
      {
        id: "teal",
        label: "Xanh Teal",
        primary: "#0F766E",
        secondary: "#14B8A6",
        heading: "#134E4A",
      },
      {
        id: "indigo",
        label: "Chàm hiện đại",
        primary: "#3730A3",
        secondary: "#6366F1",
        heading: "#1E1B4B",
      },
    ],
  },
  {
    id: "warm-beige-pill",
    name: "Vàng Kem Thanh Lịch",
    shortName: "Mẫu 2 · Vàng Kem",
    tagline: "Sidebar vàng kem bo góc · Khung mục viền nâu ấm",
    defaultPalette: {
      primary: "#F3D5A5",
      secondary: "#FBF1DD",
      heading: "#4A3520",
      surface: "#FFFFFF",
    },
    accentPresets: [
      {
        id: "default",
        label: "Kem gốc",
        primary: "#F3D5A5",
        secondary: "#FBF1DD",
        heading: "#4A3520",
      },
      {
        id: "sage",
        label: "Xanh Sage",
        primary: "#D1E7DD",
        secondary: "#EDF7F2",
        heading: "#1B4332",
      },
      {
        id: "blush",
        label: "Hồng Pastel",
        primary: "#F6D5D9",
        secondary: "#FDF0F2",
        heading: "#5C2434",
      },
    ],
  },
  {
    id: "monochrome-capsule",
    name: "Đen Trắng Studio",
    shortName: "Mẫu 3 · Đen Trắng",
    tagline: "Cột trái viên nang gradient · Badge kỹ năng vuông · Tương phản mạnh",
    defaultPalette: {
      primary: "#0B0B0D",
      secondary: "#3F3F46",
      heading: "#0B0B0D",
      surface: "#FFFFFF",
    },
    accentPresets: [
      {
        id: "default",
        label: "Đen gốc",
        primary: "#0B0B0D",
        secondary: "#3F3F46",
        heading: "#0B0B0D",
      },
      {
        id: "slate",
        label: "Xám Than",
        primary: "#1E293B",
        secondary: "#475569",
        heading: "#0F172A",
      },
      {
        id: "forest",
        label: "Đen Rêu",
        primary: "#0F241D",
        secondary: "#2D5A4B",
        heading: "#0F241D",
      },
    ],
  },
  {
    id: "navy-wave-split",
    name: "Xanh Navy Sóng",
    shortName: "Mẫu 4 · Navy Sóng",
    tagline: "Nền Navy đậm · Đường sóng chia 2 cột đảo · Thẻ trắng sát mép phải",
    defaultPalette: {
      primary: "#0A1166",
      secondary: "#1B2A8F",
      heading: "#0A1166",
      surface: "#FFFFFF",
    },
    accentPresets: [
      {
        id: "default",
        label: "Navy gốc",
        primary: "#0A1166",
        secondary: "#1B2A8F",
        heading: "#0A1166",
      },
      {
        id: "ocean",
        label: "Xanh Biển Sâu",
        primary: "#0C3B5E",
        secondary: "#145B8A",
        heading: "#0C3B5E",
      },
      {
        id: "plum",
        label: "Tím Than",
        primary: "#2E1065",
        secondary: "#4C1D95",
        heading: "#2E1065",
      },
    ],
  },
] as const;

export function getCvTemplateDefinition(
  id: CvTemplateId
): CvTemplateDefinition {
  return CV_TEMPLATES.find((t) => t.id === id) ?? CV_TEMPLATES[0];
}

export interface CvContactInfo {
  phone?: string;
  email?: string;
  location?: string;
  birthDate?: string;
}

export interface CvStructuredPayload {
  studentName: string;
  university: string;
  majorName: string;
  targetRole: string;
  generatedDateVN: string;
  professionalSummary: string;
  avatarUrl: string | null;
  publicLinks: Array<{ label: string; url: string }>;
  gpa4: number | null;
  gpa10: number | null;
  standing: string;
  earnedCredits: number;
  inProgressCredits: number;
  targetGraduationCredits: number;
  drlScore: number;
  drlRank: string;
  pvcdCurrent: number;
  pvcdTarget: number;
  highlightedSubjects: Array<{
    name: string;
    semester: string;
    credits: number;
    finalScore10: number | null;
    letterGrade: string | null;
    bonusCount: number;
  }>;
  projects: Array<{
    title: string;
    description: string | null;
    status: string;
    deadlineDate: string;
  }>;
  activities: Array<{
    title: string;
    points: number;
    dateStr: string | null;
    hasProofPhoto: boolean;
  }>;
  certificates: Array<{
    title: string;
    status: string;
    progressText: string;
  }>;
}

export interface CvQrPayload {
  svg: string;
  url: string;
  slug: string;
  pinEnabled: boolean;
}

export interface CvRenderOptions {
  templateId: CvTemplateId;
  accentPresetId?: string;
  contact?: CvContactInfo;
  customSkills?: string[];
  skillBadges?: string[]; // 4 badge ngắn cho Mẫu 3 (VD: ["TS", "JS", "PY", "AI"])
  showQr?: boolean;
  showGpaDrl?: boolean;
  qrPayload?: CvQrPayload | null;
}
