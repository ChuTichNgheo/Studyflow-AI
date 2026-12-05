"use client";

import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Archive,
  ArrowLeft,
  Award,
  BookOpen,
  CalendarPlus,
  Camera,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FlaskConical,
  FolderOpen,
  GraduationCap,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  NotebookPen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { LhuSmartImportModal } from "@/components/lhu/LhuSmartImportModal";
import { CameraCaptureModal } from "@/components/media/CameraCaptureModal";
import { usePersona } from "@/components/persona/PersonaProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ProgressiveBlur } from "@/components/ui/ProgressiveBlur";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { apiFetch } from "@/lib/http/api-client";
import { toVNDateParts } from "@/lib/scheduler/timezone";
import type { CramSheetResult } from "@/lib/ai/cram-sheet";
import { computeDrlSummary, isDrlSubjectName } from "@/lib/subjects/drl";
import {
  CATEGORY_GROUP_LABELS,
  computeFourYearAcademicSummary,
  DEFAULT_SEMESTERS_4_YEARS,
  score10ToGrade4,
  type SubjectCategoryGroup,
} from "@/lib/subjects/gpa";
import { computeSubjectGradeSummary } from "@/lib/subjects/grades";
import { CramSheetModal } from "./CramSheetModal";
import type {
  SubjectDTO,
  SubjectItemCategory,
  SubjectItemDTO,
} from "@/types/studyflow";

export const CATEGORY_META: Record<
  SubjectItemCategory,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    icon: typeof Award;
  }
> = {
  bonus_point: {
    label: "Điểm cộng / Lên bảng",
    shortLabel: "Điểm cộng",
    badgeClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
    icon: Award,
  },
  board_note: {
    label: "Ảnh bảng / Slide",
    shortLabel: "Ảnh bảng",
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
    icon: Camera,
  },
  homework: {
    label: "Đề bài tập",
    shortLabel: "Bài tập",
    badgeClass:
      "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800",
    icon: NotebookPen,
  },
  exam_score: {
    label: "Bài kiểm tra / Điểm",
    shortLabel: "Điểm KT",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
    icon: FlaskConical,
  },
  resource: {
    label: "Ghi chú & Tài liệu",
    shortLabel: "Tài liệu",
    badgeClass:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
    icon: FileText,
  },
};

export interface LightboxPhotoPayload {
  imagePath: string;
  title: string;
  subjectName: string;
  subjectColor?: string;
  scoreValue?: string | null;
  aiSummary?: string | null;
  capturedAt?: number;
}

interface SubjectsWorkspaceProps {
  subjects: SubjectDTO[];
  selectedSubjectId: string | null;
  onSelectSubjectId: (id: string | null) => void;
  onRefreshSubjects: () => Promise<void>;
  onUpsertSubject?: (subject: SubjectDTO) => void;
  onPatchSubjectLocal?: (subjectId: string, patch: Partial<SubjectDTO>) => void;
  onDeleteSubjectOptimistic?: (subject: SubjectDTO) => Promise<void>;
  onAddItemOptimistic?: (subjectId: string, item: SubjectItemDTO) => void;
  onDeleteItemOptimistic?: (subjectId: string, itemId: string) => Promise<void>;
  onAskAiPlan: (prompt: string) => void;
  onOpenLightbox: (payload: LightboxPhotoPayload) => void;
  onNotifyToast: (msg: string) => void;
}

export function SubjectsWorkspace({
  subjects,
  selectedSubjectId,
  onSelectSubjectId,
  onRefreshSubjects,
  onUpsertSubject,
  onPatchSubjectLocal,
  onDeleteSubjectOptimistic,
  onAddItemOptimistic,
  onDeleteItemOptimistic,
  onAskAiPlan,
  onOpenLightbox,
  onNotifyToast,
}: SubjectsWorkspaceProps) {
  const persona = usePersona();
  const [globalSearch, setGlobalSearch] = useState("");
  const [innerSearch, setInnerSearch] = useState("");
  const [selectedSemester, setSelectedSemester] = useState<string>("all");
  const [archivingSemester, setArchivingSemester] = useState(false);
  const [categoryTab, setCategoryTab] = useState<"all" | SubjectItemCategory>("all");
  const [syncingTkb, setSyncingTkb] = useState(false);

  // Modal tạo môn mới
  const [addSubjectOpen, setAddSubjectOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newLecturer, setNewLecturer] = useState("");
  const [newRoom, setNewRoom] = useState("");
  const [newCredits, setNewCredits] = useState("3");
  const [newSemester, setNewSemester] = useState<string>(DEFAULT_SEMESTERS_4_YEARS[0]);
  const [newCategoryGroup, setNewCategoryGroup] = useState<SubjectCategoryGroup>("major");
  const [newNotes, setNewNotes] = useState("");
  const [savingSubject, setSavingSubject] = useState(false);
  const [addSubjectError, setAddSubjectError] = useState<string | null>(null);

  // Modal chỉnh sửa thông tin môn học
  const [editSubjectOpen, setEditSubjectOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editLecturer, setEditLecturer] = useState("");
  const [editRoom, setEditRoom] = useState("");
  const [editCredits, setEditCredits] = useState("3");
  const [editSemester, setEditSemester] = useState<string>(DEFAULT_SEMESTERS_4_YEARS[0]);
  const [editCategoryGroup, setEditCategoryGroup] = useState<SubjectCategoryGroup>("major");
  const [editNotes, setEditNotes] = useState("");
  const [savingEditSubject, setSavingEditSubject] = useState(false);
  const [editSubjectError, setEditSubjectError] = useState<string | null>(null);

  // Chốt điểm tổng kết môn (Phase 8B)
  const [editingFinalScore, setEditingFinalScore] = useState(false);
  const [finalScoreInput, setFinalScoreInput] = useState("");
  const [savingFinalScore, setSavingFinalScore] = useState(false);

  // Modal thêm ảnh / tài liệu PDF / ghi chú trực tiếp vào môn đang mở
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [itemFile, setItemFile] = useState<File | null>(null);
  const [itemPreviewUrl, setItemPreviewUrl] = useState<string | null>(null);
  const [itemCategory, setItemCategory] = useState<SubjectItemCategory>("bonus_point");
  const [itemTitle, setItemTitle] = useState("");
  const [itemScore, setItemScore] = useState("");
  const [itemNote, setItemNote] = useState("");
  const [savingItem, setSavingItem] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [lhuImportOpen, setLhuImportOpen] = useState(false);
  const [pdfPreviewItem, setPdfPreviewItem] = useState<{
    url: string;
    title: string;
    subjectName: string;
  } | null>(null);

  // Modal AI Cram Sheet (Đề cương ôn thi 1 chạm)
  const [cramOpen, setCramOpen] = useState(false);
  const [cramLoading, setCramLoading] = useState(false);
  const [cramError, setCramError] = useState<string | null>(null);
  const [cramData, setCramData] = useState<CramSheetResult | null>(null);
  const [processWeight, setProcessWeight] = useState<number>(0.4);

  // Confirm Dialog & per-item deleting guard
  const [pendingDeleteSubject, setPendingDeleteSubject] =
    useState<SubjectDTO | null>(null);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<{
    subjectId: string;
    item: SubjectItemDTO;
  } | null>(null);
  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());

  useEscapeKey(addSubjectOpen && !savingSubject, () => setAddSubjectOpen(false));
  useEscapeKey(editSubjectOpen && !savingEditSubject, () =>
    setEditSubjectOpen(false)
  );
  useEscapeKey(addItemOpen && !savingItem, () => setAddItemOpen(false));
  useEscapeKey(Boolean(pdfPreviewItem), () => setPdfPreviewItem(null));

  const handleOpenCramSheet = async (subjectId: string) => {
    setCramOpen(true);
    setCramLoading(true);
    setCramError(null);
    setCramData(null);
    try {
      const json = await apiFetch<CramSheetResult>(
        `/api/subjects/${subjectId}/cram-sheet`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ saveToVault: false }),
        }
      );
      setCramData(json);
    } catch (err) {
      setCramError(err instanceof Error ? err.message : "Lỗi tạo đề cương.");
    } finally {
      setCramLoading(false);
    }
  };

  const fourYearSummary = useMemo(
    () =>
      computeFourYearAcademicSummary(
        subjects.map((s) => ({
          id: s.id,
          name: s.name,
          credits: s.credits,
          semester: s.semester || DEFAULT_SEMESTERS_4_YEARS[0],
          status: s.status || "active",
          finalScore10: s.finalScore10 ?? null,
          categoryGroup: s.categoryGroup || "major",
        }))
      ),
    [subjects]
  );

  const availableSemesters = useMemo(() => {
    const set = new Set<string>();
    for (const s of subjects) {
      set.add(s.semester || DEFAULT_SEMESTERS_4_YEARS[0]);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [subjects]);

  const visibleSubjects = useMemo(() => {
    if (selectedSemester === "all") return subjects;
    return subjects.filter(
      (s) => (s.semester || DEFAULT_SEMESTERS_4_YEARS[0]) === selectedSemester
    );
  }, [subjects, selectedSemester]);

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? null,
    [subjects, selectedSubjectId]
  );

  const isSelectedDrl = useMemo(
    () => (selectedSubject ? isDrlSubjectName(selectedSubject.name) : false),
    [selectedSubject]
  );

  const selectedDrlSummary = useMemo(() => {
    if (!selectedSubject || !isSelectedDrl) return null;
    return computeDrlSummary(
      selectedSubject.items.map((i) => ({
        id: i.id,
        title: i.title,
        category: i.category,
        scoreValue: i.scoreValue,
        aiSummary: i.aiSummary,
        note: i.note,
        imagePath: i.imagePath,
        capturedAt: i.capturedAt,
      }))
    );
  }, [selectedSubject, isSelectedDrl]);

  const selectedGradeSummary = useMemo(() => {
    if (!selectedSubject || isSelectedDrl) return null;
    return computeSubjectGradeSummary(
      selectedSubject.items.map((i) => ({
        id: i.id,
        title: i.title,
        category: i.category,
        scoreValue: i.scoreValue,
      })),
      { processWeight }
    );
  }, [selectedSubject, isSelectedDrl, processWeight]);

  // Kết quả tìm nhanh xuyên môn (chỉ hiện khi user gõ vào ô tìm kiếm ở màn hình danh sách môn)
  const globalMatches = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    return subjects
      .flatMap((subject) =>
        subject.items.map((item) => ({ item, subject }))
      )
      .filter(({ item, subject }) => {
        const text =
          `${subject.name} ${item.title} ${item.aiSummary ?? ""} ${item.note ?? ""} ${item.scoreValue ?? ""} ${item.tags.join(" ")}`.toLowerCase();
        return text.includes(q);
      })
      .sort((a, b) => b.item.capturedAt - a.item.capturedAt);
  }, [subjects, globalSearch]);

  // Các mục bên trong 1 môn học đang chọn
  const subjectFilteredItems = useMemo(() => {
    if (!selectedSubject) return [];
    const q = innerSearch.trim().toLowerCase();
    return selectedSubject.items
      .filter((item) => {
        if (categoryTab !== "all" && item.category !== categoryTab) return false;
        if (!q) return true;
        const text =
          `${item.title} ${item.aiSummary ?? ""} ${item.note ?? ""} ${item.scoreValue ?? ""} ${item.tags.join(" ")}`.toLowerCase();
        return text.includes(q);
      })
      .sort((a, b) => b.capturedAt - a.capturedAt);
  }, [selectedSubject, categoryTab, innerSearch]);

  const handleSyncFromTkb = async () => {
    setSyncingTkb(true);
    try {
      const data = await apiFetch<{ message: string }>("/api/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_from_timetable" }),
      });
      await onRefreshSubjects();
      onNotifyToast(data.message);
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể đồng bộ từ TKB."
      );
    } finally {
      setSyncingTkb(false);
    }
  };

  const handleArchiveSemester = async (semester: string) => {
    setArchivingSemester(true);
    try {
      const data = await apiFetch<{ message: string }>("/api/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "archive_semester", semester }),
      });
      await onRefreshSubjects();
      onNotifyToast(data.message);
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể kết thúc học kỳ."
      );
    } finally {
      setArchivingSemester(false);
    }
  };

  const handleSaveFinalScore = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSubject) return;
    const trimmed = finalScoreInput.trim().replace(",", ".");
    const parsed = trimmed === "" ? null : Number(trimmed);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0 || parsed > 10)) {
      onNotifyToast("Điểm tổng kết phải nằm trong khoảng 0 đến 10.");
      return;
    }

    setSavingFinalScore(true);
    try {
      const nextStatus = parsed !== null ? "completed" : "active";
      await apiFetch(`/api/subjects/${selectedSubject.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          finalScore10: parsed,
          status: nextStatus,
        }),
      });
      if (onPatchSubjectLocal) {
        onPatchSubjectLocal(selectedSubject.id, {
          finalScore10: parsed,
          status: nextStatus,
        });
      } else {
        await onRefreshSubjects();
      }
      setEditingFinalScore(false);
      if (parsed !== null) {
        const conv = score10ToGrade4(parsed);
        onNotifyToast(
          `Đã chốt điểm ${selectedSubject.name}: ${parsed}/10 (${conv.letter} · ${conv.gpa4.toFixed(1)}/4.0)!`
        );
      } else {
        onNotifyToast(`Đã mở lại trạng thái Đang học cho ${selectedSubject.name}.`);
      }
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể cập nhật điểm môn học."
      );
    } finally {
      setSavingFinalScore(false);
    }
  };

  const handleCreateSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setAddSubjectError(
        `Vui lòng nhập tên ${persona.subjects.entitySingular.toLowerCase()}.`
      );
      return;
    }
    setAddSubjectError(null);
    setSavingSubject(true);
    try {
      const data = await apiFetch<{
        subject: {
          id: string;
          name: string;
          code?: string | null;
          lecturer?: string | null;
          room?: string | null;
          credits?: number | null;
          semester?: string;
          status?: "active" | "completed" | "archived";
          finalScore10?: number | null;
          categoryGroup?: SubjectCategoryGroup;
          color?: string;
          notes?: string | null;
          isPublic?: boolean;
          createdAt?: number | string;
        };
      }>("/api/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name: newName.trim(),
          lecturer: newLecturer.trim() || null,
          room: newRoom.trim() || null,
          credits: newCredits ? Number(newCredits) : 3,
          semester: newSemester,
          categoryGroup: newCategoryGroup,
          notes: newNotes.trim() || null,
        }),
      });

      const createdDto: SubjectDTO = {
        id: data.subject.id,
        name: data.subject.name,
        code: data.subject.code ?? null,
        lecturer: data.subject.lecturer ?? null,
        room: data.subject.room ?? null,
        credits: data.subject.credits ?? 3,
        semester: data.subject.semester || newSemester,
        status: data.subject.status || "active",
        finalScore10: data.subject.finalScore10 ?? null,
        categoryGroup: data.subject.categoryGroup || newCategoryGroup,
        color: data.subject.color || "#7c3aed",
        notes: data.subject.notes ?? null,
        isPublic: data.subject.isPublic ?? false,
        createdAt:
          typeof data.subject.createdAt === "number"
            ? data.subject.createdAt
            : Date.now(),
        counts: { total: 0, bonusPoints: 0, photos: 0 },
        items: [],
      };

      if (onUpsertSubject) {
        onUpsertSubject(createdDto);
      } else {
        await onRefreshSubjects();
      }
      onSelectSubjectId(createdDto.id);
      setNewName("");
      setNewLecturer("");
      setNewRoom("");
      setNewNotes("");
      setAddSubjectOpen(false);
      onNotifyToast(`Đã thêm môn "${createdDto.name}"!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể tạo môn học.";
      setAddSubjectError(msg);
      onNotifyToast(msg);
    } finally {
      setSavingSubject(false);
    }
  };

  const openEditSubjectModal = (subj: SubjectDTO) => {
    setEditName(subj.name);
    setEditLecturer(subj.lecturer ?? "");
    setEditRoom(subj.room ?? "");
    setEditCredits(String(subj.credits ?? 3));
    setEditSemester(subj.semester || DEFAULT_SEMESTERS_4_YEARS[0]);
    setEditCategoryGroup(
      (subj.categoryGroup as SubjectCategoryGroup) || "major"
    );
    setEditNotes(subj.notes ?? "");
    setEditSubjectError(null);
    setEditSubjectOpen(true);
  };

  const handleUpdateSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSubject) return;
    if (!editName.trim()) {
      setEditSubjectError(
        `Vui lòng nhập tên ${persona.subjects.entitySingular.toLowerCase()}.`
      );
      return;
    }
    setEditSubjectError(null);
    setSavingEditSubject(true);
    try {
      const creditsNum = editCredits ? Number(editCredits) : 3;
      const patchPayload = {
        name: editName.trim(),
        lecturer: editLecturer.trim() || null,
        room: editRoom.trim() || null,
        credits: Number.isFinite(creditsNum) ? creditsNum : 3,
        semester: editSemester,
        categoryGroup: editCategoryGroup,
        notes: editNotes.trim() || null,
      };
      await apiFetch(`/api/subjects/${selectedSubject.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchPayload),
        fallbackErrorMessage: "Không thể cập nhật thông tin.",
      });
      if (onPatchSubjectLocal) {
        onPatchSubjectLocal(selectedSubject.id, patchPayload);
      } else {
        await onRefreshSubjects();
      }
      setEditSubjectOpen(false);
      onNotifyToast(`Đã cập nhật "${patchPayload.name}"!`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Không thể cập nhật thông tin.";
      setEditSubjectError(msg);
      onNotifyToast(msg);
    } finally {
      setSavingEditSubject(false);
    }
  };

  const confirmDeleteSubject = async () => {
    const subj = pendingDeleteSubject;
    if (!subj || deletingIds.has(subj.id)) return;
    setPendingDeleteSubject(null);
    setDeletingIds((prev) => new Set(prev).add(subj.id));
    try {
      if (onDeleteSubjectOptimistic) {
        await onDeleteSubjectOptimistic(subj);
      } else {
        await apiFetch(`/api/subjects/${subj.id}`, { method: "DELETE" });
        if (selectedSubjectId === subj.id) onSelectSubjectId(null);
        await onRefreshSubjects();
        onNotifyToast(`Đã xóa môn "${subj.name}".`);
      }
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể xóa môn học."
      );
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(subj.id);
        return next;
      });
    }
  };

  const openAddItemModal = () => {
    setItemFile(null);
    setItemPreviewUrl(null);
    setItemTitle("");
    setItemScore("");
    setItemNote("");
    setItemCategory(categoryTab === "all" ? "bonus_point" : categoryTab);
    setAddItemOpen(true);
  };

  const attachSelectedItemFile = (f: File) => {
    const isPdf =
      f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
    const isImage = f.type.startsWith("image/");
    if (!isImage && !isPdf) {
      onNotifyToast("Chỉ hỗ trợ ảnh (PNG, JPG, WEBP) hoặc tài liệu PDF.");
      return;
    }
    const maxBytes = isPdf ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
    if (f.size > maxBytes) {
      onNotifyToast(
        isPdf
          ? "Tài liệu PDF quá lớn (tối đa 15MB). Vui lòng chọn tệp nhẹ hơn."
          : "Ảnh quá lớn (tối đa 5MB). Vui lòng chọn ảnh nhẹ hơn."
      );
      return;
    }
    setItemFile(f);
    setItemPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return isImage ? URL.createObjectURL(f) : null;
    });
    if (isPdf && itemCategory === "bonus_point") {
      setItemCategory("resource");
    }
    if (isPdf && !itemTitle.trim()) {
      setItemTitle(f.name.replace(/\.pdf$/i, "").slice(0, 120));
    }
  };

  const handlePickItemImage = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    attachSelectedItemFile(f);
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSubject || (!itemFile && !itemTitle.trim())) return;
    setSavingItem(true);

    try {
      let savedItem: SubjectItemDTO | null = null;
      if (itemFile) {
        const fd = new FormData();
        fd.append("file", itemFile);
        fd.append("subjectId", selectedSubject.id);
        fd.append("category", itemCategory);
        if (itemTitle.trim()) fd.append("title", itemTitle.trim());
        if (itemScore.trim()) fd.append("scoreValue", itemScore.trim());
        if (itemNote.trim()) fd.append("note", itemNote.trim());
        const res = await apiFetch<{ item?: SubjectItemDTO }>(
          "/api/subjects/items",
          { method: "POST", body: fd }
        );
        savedItem = res.item ?? null;
      } else {
        const res = await apiFetch<{ item?: SubjectItemDTO }>(
          "/api/subjects/items",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              subjectId: selectedSubject.id,
              category: itemCategory,
              title: itemTitle.trim(),
              scoreValue: itemScore.trim() || null,
              note: itemNote.trim() || null,
            }),
          }
        );
        savedItem = res.item ?? null;
      }

      if (savedItem && onAddItemOptimistic) {
        onAddItemOptimistic(selectedSubject.id, savedItem);
      } else {
        await onRefreshSubjects();
      }
      const savedIsPdf = Boolean(
        itemFile &&
          (itemFile.type === "application/pdf" ||
            itemFile.name.toLowerCase().endsWith(".pdf"))
      );
      setAddItemOpen(false);
      onNotifyToast(
        itemFile
          ? savedIsPdf
            ? `Đã tải tài liệu PDF vào môn ${selectedSubject.name}!`
            : `Đã lưu ảnh vào môn ${selectedSubject.name}!`
          : `Đã lưu ghi chú vào môn ${selectedSubject.name}!`
      );
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể lưu mục mới."
      );
    } finally {
      setSavingItem(false);
    }
  };

  const confirmDeleteItem = async () => {
    const pending = pendingDeleteItem;
    if (!pending || deletingIds.has(pending.item.id)) return;
    setPendingDeleteItem(null);
    setDeletingIds((prev) => new Set(prev).add(pending.item.id));
    try {
      if (onDeleteItemOptimistic) {
        await onDeleteItemOptimistic(pending.subjectId, pending.item.id);
      } else {
        await apiFetch(`/api/subjects/items/${pending.item.id}`, {
          method: "DELETE",
        });
        await onRefreshSubjects();
        onNotifyToast("Đã xóa mục khỏi kho môn học.");
      }
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể xóa mục đã lưu."
      );
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(pending.item.id);
        return next;
      });
    }
  };

  const renderItemCard = (item: SubjectItemDTO, subject: SubjectDTO) => {
    const meta = CATEGORY_META[item.category];
    const Icon = meta.icon;
    const dateInfo = toVNDateParts(item.capturedAt);
    const isPdfAsset =
      item.assetMimeType === "application/pdf" ||
      Boolean(item.imagePath?.toLowerCase().endsWith(".pdf"));
    const sizeLabel =
      typeof item.assetSizeBytes === "number" && item.assetSizeBytes > 0
        ? item.assetSizeBytes >= 1024 * 1024
          ? `${(item.assetSizeBytes / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(item.assetSizeBytes / 1024))} KB`
        : null;

    return (
      <article
        key={item.id}
        className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        {item.imagePath && isPdfAsset ? (
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-br from-rose-50/90 via-white to-slate-50 px-3.5 py-3.5 dark:border-slate-800 dark:from-rose-950/35 dark:via-slate-900 dark:to-slate-950">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 shadow-2xs dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
                <FileText className="h-5 w-5" />
                <span className="font-mono text-[8px] font-extrabold tracking-wider">
                  PDF
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                  Tài liệu môn học PDF
                </p>
                <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {sizeLabel ? `${sizeLabel} · ` : ""}
                  {dateInfo.dateStr}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setPdfPreviewItem({
                    url: item.imagePath!,
                    title: item.title,
                    subjectName: subject.name,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-[11px] font-bold text-rose-700 transition hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/60"
                title="Xem trực tiếp tài liệu PDF"
              >
                <Eye className="h-3 w-3" />
                Xem
              </button>
              <a
                href={`${item.imagePath}?download=1`}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                title="Tải xuống PDF"
                aria-label={`Tải xuống ${item.title}`}
              >
                <Download className="h-3 w-3" />
              </a>
            </div>
          </div>
        ) : item.imagePath ? (
          <button
            type="button"
            onClick={() =>
              onOpenLightbox({
                imagePath: item.imagePath!,
                title: item.title,
                subjectName: subject.name,
                subjectColor: subject.color,
                scoreValue: item.scoreValue,
                aiSummary: item.aiSummary || item.note,
                capturedAt: item.capturedAt,
              })
            }
            className="relative h-48 w-full overflow-hidden bg-slate-100 text-left dark:bg-slate-950"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.imagePath}
              alt={item.title}
              className="h-full w-full object-cover transition duration-500 ease-out group-hover:scale-105"
            />
            <ProgressiveBlur
              direction="bottom"
              maxBlurPx={10}
              tintColor="rgba(9, 9, 11, 0.65)"
              className="absolute inset-x-0 bottom-0 h-20"
            />
            <div className="absolute inset-x-2.5 bottom-2 z-10 flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[10px] font-semibold text-white/90 drop-shadow-xs">
                {dateInfo.dateStr}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-zinc-950/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                <Maximize2 className="h-3 w-3" />
                Phóng to
              </span>
            </div>
          </button>
        ) : null}

        <div className="flex flex-1 flex-col p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
            >
              <Icon className="h-3 w-3" />
              {meta.shortLabel}
            </span>
            <div className="flex items-center gap-1.5">
              {item.scoreValue && (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 font-mono text-[11px] font-extrabold text-white">
                  {item.scoreValue}
                </span>
              )}
              <span className="font-mono text-[10px] text-slate-400">
                {dateInfo.dateStr}
              </span>
            </div>
          </div>

          <h4 className="mt-2 line-clamp-2 text-sm font-bold leading-snug text-slate-900 dark:text-slate-100">
            {item.title}
          </h4>

          {item.aiSummary && (
            <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {item.aiSummary}
            </p>
          )}

          <div className="mt-auto flex items-center justify-between gap-2 pt-3">
            {item.category === "homework" ? (
              <button
                type="button"
                onClick={() =>
                  onAskAiPlan(
                    `Xếp lịch làm bài tập "${item.title}" của môn ${subject.name} trong 3 ngày tới giúp mình!`
                  )
                }
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Xếp lịch làm bài
              </button>
            ) : (
              <span className="text-[10px] text-slate-400">
                {selectedSubject ? "" : subject.name}
              </span>
            )}
            <button
              type="button"
              disabled={deletingIds.has(item.id)}
              onClick={() =>
                setPendingDeleteItem({ subjectId: subject.id, item })
              }
              title="Xóa mục này"
              aria-label={`Xóa ${item.title}`}
              className="rounded-lg p-1 text-slate-400 opacity-70 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50 group-hover:opacity-100"
            >
              {deletingIds.has(item.id) ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-500" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </article>
    );
  };

  // ===========================================================================
  // MÀN HÌNH 1: DANH SÁCH MÔN HỌC (CHỌN MÔN TRƯỚC — CỰC GỌN & THOÁNG)
  // ===========================================================================
  if (!selectedSubject) {
    return (
      <div className="flex h-full flex-col bg-slate-50/70 dark:bg-slate-950">
        <div className="border-b border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {persona.subjects.sectionTitle}
              </h2>
              <p className="text-xs text-slate-500">
                {persona.subjects.sectionSubtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {persona.modules.showGpaTracker && (
                <button
                  type="button"
                  onClick={() => setLhuImportOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-100 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-300"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Nhập bảng điểm ME
                </button>
              )}
              {persona.modules.showTimetableOcr && (
                <button
                  type="button"
                  disabled={syncingTkb}
                  onClick={handleSyncFromTkb}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncingTkb ? "animate-spin" : ""}`}
                  />
                  {persona.subjects.syncButtonLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => setAddSubjectOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-violet-600 dark:hover:bg-violet-700"
              >
                <Plus className="h-3.5 w-3.5" />
                {persona.subjects.addButtonLabel}
              </button>
            </div>
          </div>

          <div className="relative mt-3 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder={persona.subjects.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-xs focus:border-violet-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60"
            />
            {globalSearch && (
              <button
                type="button"
                onClick={() => setGlobalSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Compact 4-Year GPA & Graduation Credits Bar (enabled via persona.modules) */}
          {(persona.modules.showGpaTracker || persona.modules.showSemesterFilter) && (
          <div className="rounded-2xl border border-blue-200/80 bg-white px-4 py-3 shadow-2xs dark:border-blue-900/60 dark:bg-slate-900">
            {persona.modules.showGpaTracker && (
              <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-blue-700 dark:text-blue-300">
                  <GraduationCap className="h-4 w-4" />
                  {fourYearSummary.cumulativeGpa4 !== null
                    ? `GPA tích lũy: ${fourYearSummary.cumulativeGpa4.toFixed(2)}/4.0`
                    : "GPA tích lũy: Chưa chốt điểm"}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    fourYearSummary.standing === "Cảnh báo học vụ"
                      ? "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                      : fourYearSummary.standing === "Giỏi" ||
                        fourYearSummary.standing === "Xuất sắc"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {fourYearSummary.standing}
                </span>
                <span className="text-[11px] text-slate-500">
                  Tín chỉ tốt nghiệp:{" "}
                  <strong className="font-mono text-slate-800 dark:text-slate-100">
                    {fourYearSummary.earnedCredits}/{fourYearSummary.targetGraduationCredits} TC
                  </strong>
                  {fourYearSummary.inProgressCredits > 0 && (
                    <span className="ml-1 text-blue-600 dark:text-blue-400">
                      (+{fourYearSummary.inProgressCredits} TC đang học)
                    </span>
                  )}
                </span>
              </div>

              {fourYearSummary.alerts[0] ? (
                <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  {fourYearSummary.alerts[0]}
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Mở 1 môn học → bấm “Chốt điểm tổng kết” khi kết thúc kỳ để tự tính GPA 4 năm
                </span>
              )}
            </div>

            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-300"
                style={{ width: `${fourYearSummary.progressPercent}%` }}
              />
            </div>
              </>
            )}

            {/* Semester Filter Pills + 1-click Kết thúc kỳ */}
            {persona.modules.showSemesterFilter && availableSemesters.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedSemester("all")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      selectedSemester === "all"
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    Tất cả kỳ ({subjects.length})
                  </button>
                  {availableSemesters.map((sem) => {
                    const count = subjects.filter(
                      (s) => (s.semester || DEFAULT_SEMESTERS_4_YEARS[0]) === sem
                    ).length;
                    const active = selectedSemester === sem;
                    return (
                      <button
                        key={sem}
                        type="button"
                        onClick={() => setSelectedSemester(sem)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          active
                            ? "bg-blue-600 text-white"
                            : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        }`}
                      >
                        {sem} ({count})
                      </button>
                    );
                  })}
                </div>

                {selectedSemester !== "all" &&
                  visibleSubjects.some((s) => s.status === "active") && (
                    <button
                      type="button"
                      disabled={archivingSemester}
                      onClick={() => void handleArchiveSemester(selectedSemester)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      title="Đóng gói học kỳ đã học xong (giữ nguyên toàn bộ điểm & ảnh minh chứng)"
                    >
                      <Archive className="h-3 w-3" />
                      Kết thúc {selectedSemester}
                    </button>
                  )}
              </div>
            )}
          </div>
          )}

          {globalSearch.trim() ? (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-500">
                Tìm thấy {globalMatches.length} kết quả cho “{globalSearch}”
              </p>
              {globalMatches.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-white py-10 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-900">
                  Không tìm thấy mục nào phù hợp.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {globalMatches.map(({ item, subject }) =>
                    renderItemCard(item, subject)
                  )}
                </div>
              )}
            </div>
          ) : subjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
              <BookOpen className="mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm font-bold">{persona.subjects.emptyTitle}</p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                {persona.subjects.emptyDescription}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visibleSubjects.map((subj) => {
                const homeworkCount = subj.items.filter(
                  (i) => i.category === "homework"
                ).length;
                const boardCount = subj.items.filter(
                  (i) => i.category === "board_note"
                ).length;
                const latestPhoto = subj.items.find((i) => i.imagePath)?.imagePath;
                const finalGradeConv =
                  typeof subj.finalScore10 === "number"
                    ? score10ToGrade4(subj.finalScore10)
                    : null;

                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => {
                      setCategoryTab("all");
                      setInnerSearch("");
                      setEditingFinalScore(false);
                      onSelectSubjectId(subj.id);
                    }}
                    className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white text-left shadow-2xs transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div
                      className="h-1.5 w-full"
                      style={{ backgroundColor: subj.color }}
                    />
                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="mb-1 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {subj.semester || DEFAULT_SEMESTERS_4_YEARS[0]}
                            </span>
                            {finalGradeConv ? (
                              <span
                                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                  finalGradeConv.passed
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                                    : "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                                }`}
                              >
                                {subj.finalScore10}/10 · {finalGradeConv.letter}
                              </span>
                            ) : subj.status === "completed" ? (
                              <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                                Đã xong kỳ
                              </span>
                            ) : null}
                          </div>
                          <h3 className="truncate text-base font-extrabold text-slate-900 group-hover:text-violet-700 dark:text-slate-100 dark:group-hover:text-violet-400">
                            {subj.name}
                          </h3>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {[
                              subj.lecturer,
                              subj.room && `Phòng ${subj.room}`,
                              `${subj.credits ?? 3} TC`,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Kho lưu trữ môn học"}
                          </p>
                        </div>
                        <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-violet-500" />
                      </div>

                      {latestPhoto && (
                        <div className="mt-3 h-24 w-full overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-950">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={latestPhoto}
                            alt={subj.name}
                            className="h-full w-full object-cover opacity-90 transition group-hover:scale-105 group-hover:opacity-100"
                          />
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-[11px] font-semibold dark:border-slate-800">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          <Award className="h-3 w-3" />
                          {subj.counts.bonusPoints} điểm cộng
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          <Camera className="h-3 w-3" />
                          {subj.counts.photos} ảnh
                        </span>
                        {(boardCount > 0 || homeworkCount > 0) && (
                          <span className="text-[11px] font-normal text-slate-400">
                            · {subj.counts.total} mục
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Thêm Môn học */}
        {addSubjectOpen && (
          <div
            onClick={() => {
              if (!savingSubject) setAddSubjectOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          >
            <form
              onSubmit={handleCreateSubject}
              onClick={(e) => e.stopPropagation()}
              noValidate
              className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <h3 className="text-sm font-bold">{persona.subjects.addButtonLabel}</h3>
                <button
                  type="button"
                  onClick={() => setAddSubjectOpen(false)}
                  aria-label="Đóng hộp thoại"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3 p-5 text-xs">
                {addSubjectError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
                    {addSubjectError}
                  </div>
                )}
                <label className="block space-y-1">
                  <span className="font-semibold">
                    Tên {persona.subjects.entitySingular.toLowerCase()} *
                  </span>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (addSubjectError) setAddSubjectError(null);
                    }}
                    placeholder={`Nhập tên ${persona.subjects.entitySingular.toLowerCase()}...`}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="font-semibold">
                      {persona.subjects.lecturerFieldLabel}
                    </span>
                    <input
                      type="text"
                      value={newLecturer}
                      onChange={(e) => setNewLecturer(e.target.value)}
                      placeholder={persona.subjects.lecturerPlaceholder}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <div className="block space-y-1">
                    <span className="block font-semibold">
                      {persona.subjects.roomFieldLabel} / {persona.subjects.creditsFieldLabel}
                    </span>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        aria-label={persona.subjects.roomFieldLabel}
                        value={newRoom}
                        onChange={(e) => setNewRoom(e.target.value)}
                        placeholder={persona.subjects.roomPlaceholder}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <input
                        type="number"
                        aria-label={persona.subjects.creditsFieldLabel}
                        min={1}
                        max={10}
                        value={newCredits}
                        onChange={(e) => setNewCredits(e.target.value)}
                        className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  </div>
                </div>
                {persona.modules.showSemesterFilter && (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="font-semibold">Học kỳ (Lộ trình 4 năm)</span>
                    <select
                      value={newSemester}
                      onChange={(e) => setNewSemester(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {DEFAULT_SEMESTERS_4_YEARS.map((sem) => (
                        <option key={sem} value={sem}>
                          {sem}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold">Nhóm tín chỉ</span>
                    <select
                      value={newCategoryGroup}
                      onChange={(e) =>
                        setNewCategoryGroup(e.target.value as SubjectCategoryGroup)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {(Object.keys(CATEGORY_GROUP_LABELS) as SubjectCategoryGroup[]).map(
                        (k) => (
                          <option key={k} value={k}>
                            {CATEGORY_GROUP_LABELS[k]}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                </div>
                )}
                <label className="block space-y-1">
                  <span className="font-semibold">Ghi chú môn</span>
                  <textarea
                    rows={2}
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="VD: Lên bảng giải bài được +1 điểm quá trình..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setAddSubjectOpen(false)}
                  className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingSubject}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {savingSubject && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Tạo {persona.subjects.entitySingular.toLowerCase()}
                </button>
              </div>
            </form>
          </div>
        )}

        <LhuSmartImportModal
          open={lhuImportOpen}
          onClose={() => setLhuImportOpen(false)}
          defaultDataType="grades"
          onImported={async (msg) => {
            await onRefreshSubjects();
            onNotifyToast(msg);
          }}
        />

        {pdfPreviewItem && (
          <div
            onClick={() => setPdfPreviewItem(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs sm:p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4.5 w-4.5 shrink-0 text-rose-600" />
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {pdfPreviewItem.title}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {pdfPreviewItem.subjectName} · Tài liệu PDF
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <a
                    href={pdfPreviewItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Mở tab mới
                  </a>
                  <a
                    href={`${pdfPreviewItem.url}?download=1`}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải PDF
                  </a>
                  <button
                    type="button"
                    onClick={() => setPdfPreviewItem(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <iframe
                src={pdfPreviewItem.url}
                title={pdfPreviewItem.title}
                className="h-full w-full flex-1 bg-slate-100 dark:bg-slate-950"
              />
            </div>
          </div>
        )}

        <ConfirmDialog
          open={Boolean(pendingDeleteItem)}
          title="Xóa mục đã lưu?"
          description={
            pendingDeleteItem
              ? `Bạn có chắc muốn xóa "${pendingDeleteItem.item.title}"? Hành động này không thể hoàn tác.`
              : ""
          }
          confirmLabel="Xóa mục"
          onConfirm={confirmDeleteItem}
          onCancel={() => setPendingDeleteItem(null)}
        />
      </div>
    );
  }

  // ===========================================================================
  // MÀN HÌNH 2: BÊN TRONG 1 MÔN HỌC CỤ THỂ (ĐIỂM CỘNG / ẢNH BẢNG / BÀI TẬP / ...)
  // ===========================================================================
  return (
    <div className="flex h-full flex-col bg-slate-50/70 dark:bg-slate-950">
      {/* Clean Subject Header */}
      <div className="border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectSubjectId(null)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Môn học
            </button>
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: selectedSubject.color }}
              />
              <div>
                <h2 className="text-base font-extrabold leading-tight">
                  {selectedSubject.name}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {[
                    selectedSubject.lecturer,
                    selectedSubject.room && `Phòng ${selectedSubject.room}`,
                    selectedSubject.credits && `${selectedSubject.credits} tín chỉ`,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Kho minh chứng & tài liệu môn học"}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {persona.modules.showCramSheet && (
              <button
                type="button"
                onClick={() => void handleOpenCramSheet(selectedSubject.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-300"
                title="Tổng hợp đề cương ôn thi từ toàn bộ ảnh bảng & ghi chú đã lưu"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {persona.subjects.cramButtonLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onAskAiPlan(
                  `Lập kế hoạch ôn tập môn ${selectedSubject.name} trong 1 tuần tới giúp mình nhé!`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              Xếp lịch ôn
            </button>
            <button
              type="button"
              onClick={openAddItemModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-violet-600 dark:hover:bg-violet-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm mục
            </button>
            <button
              type="button"
              onClick={() => openEditSubjectModal(selectedSubject)}
              title={`Chỉnh sửa ${persona.subjects.entitySingular.toLowerCase()}`}
              aria-label={`Chỉnh sửa ${selectedSubject.name}`}
              className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={deletingIds.has(selectedSubject.id)}
              onClick={() => setPendingDeleteSubject(selectedSubject)}
              title="Xóa môn học này"
              aria-label={`Xóa ${selectedSubject.name}`}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deletingIds.has(selectedSubject.id) ? (
                <Loader2 className="h-4 w-4 animate-spin text-rose-500" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* 5 Clean Category Tabs + Compact Search */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setCategoryTab("all")}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                categoryTab === "all"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              Tất cả ({selectedSubject.items.length})
            </button>
            {(Object.keys(CATEGORY_META) as SubjectItemCategory[]).map((cat) => {
              const count = selectedSubject.items.filter(
                (i) => i.category === cat
              ).length;
              const active = categoryTab === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryTab(cat)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? "bg-violet-600 text-white"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  {CATEGORY_META[cat].shortLabel}
                  {count > 0 && (
                    <span className="ml-1 opacity-75">({count})</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative w-48">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={innerSearch}
              onChange={(e) => setInnerSearch(e.target.value)}
              placeholder="Lọc trong môn..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1 pl-8 pr-2.5 text-xs focus:border-violet-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>
      </div>

      {/* Subject Items Content */}
      <div className="flex-1 overflow-y-auto p-5">
        {/* Compact ĐRL Tracker Strip (Chặng 7B — chỉ hiện khi vào kho Hoạt động & ĐRL) */}
        {selectedDrlSummary && (
          <div className="mb-4 space-y-2 rounded-2xl border border-violet-200/90 bg-white px-4 py-3 text-xs shadow-2xs dark:border-violet-900/70 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-violet-700 dark:text-violet-300">
                  <Award className="h-4 w-4" />
                  Điểm Rèn Luyện: {selectedDrlSummary.totalScore}/100
                </span>
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800 dark:bg-violet-950/70 dark:text-violet-200">
                  Xếp loại {selectedDrlSummary.rank}
                </span>
                <span className="text-[11px] text-slate-500">
                  (Nền {selectedDrlSummary.baseScore} + {selectedDrlSummary.earnedPoints}đ từ{" "}
                  {selectedDrlSummary.activitiesCount} hoạt động)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {selectedDrlSummary.pointsToExcellent === 0
                    ? "🏆 Đã đạt Xuất sắc (≥90)"
                    : `Cần thêm ${selectedDrlSummary.pointsToExcellent}đ → Xuất sắc`}
                </span>
                {selectedDrlSummary.missingProofCount > 0 && (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    ⚠️ {selectedDrlSummary.missingProofCount} hoạt động thiếu ảnh check-in
                  </span>
                )}
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-600 via-indigo-500 to-emerald-500 transition-all"
                style={{ width: `${selectedDrlSummary.totalScore}%` }}
              />
            </div>
          </div>
        )}

        {/* Compact Grade & Anti-Fail Strip (Chặng 5B — 1 dòng siêu gọn) */}
        {selectedGradeSummary && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300">
                <Award className="h-3.5 w-3.5" />
                Điểm cộng: +{selectedGradeSummary.bonusTotal}
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="text-slate-600 dark:text-slate-300">
                QT ước tính:{" "}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {selectedGradeSummary.estimatedProcessScore.toFixed(1)}/10
                </strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-500">Thi cuối kỳ:</span>
                {selectedGradeSummary.targets.map((t) => (
                  <span
                    key={t.label}
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                      t.achievable
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                    }`}
                  >
                    {t.label} {t.statusText}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {editingFinalScore ? (
                <form
                  onSubmit={handleSaveFinalScore}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={finalScoreInput}
                    onChange={(e) => setFinalScoreInput(e.target.value)}
                    placeholder="VD: 8.5"
                    className="w-16 rounded-lg border border-emerald-300 bg-white px-2 py-1 font-mono text-[11px] focus:outline-none dark:border-emerald-700 dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    disabled={savingFinalScore}
                    className="rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    Lưu
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingFinalScore(false)}
                    className="rounded-lg px-1.5 py-1 text-[11px] text-slate-400 hover:bg-slate-100"
                  >
                    Hủy
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setFinalScoreInput(
                      typeof selectedSubject.finalScore10 === "number"
                        ? String(selectedSubject.finalScore10)
                        : ""
                    );
                    setEditingFinalScore(true);
                  }}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 font-mono text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  title="Chốt điểm tổng kết cuối môn để tự cộng vào GPA tích lũy 4 năm"
                >
                  {typeof selectedSubject.finalScore10 === "number"
                    ? `Tổng kết: ${selectedSubject.finalScore10} (${score10ToGrade4(selectedSubject.finalScore10).letter})`
                    : "Chốt điểm tổng kết"}
                </button>
              )}
              <select
                value={String(processWeight)}
                onChange={(e) => setProcessWeight(Number(e.target.value))}
                title="Tỷ trọng Quá trình / Cuối kỳ của môn"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <option value="0.3">30 / 70</option>
                <option value="0.4">40 / 60</option>
                <option value="0.5">50 / 50</option>
              </select>
            </div>
          </div>
        )}

        {selectedSubject.notes && categoryTab === "all" && !innerSearch && (
          <p className="mb-4 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <strong className="text-slate-800 dark:text-slate-100">Ghi chú môn:</strong>{" "}
            {selectedSubject.notes}
          </p>
        )}

        {subjectFilteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white/80 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
            <FolderOpen className="mb-2.5 h-9 w-9 text-slate-300 dark:text-slate-700" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Mục này chưa có nội dung
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Kéo thả hoặc dán ảnh trực tiếp vào <strong>Chat AI</strong> bên trái và nêu tên môn “{selectedSubject.name}” — hệ thống sẽ tự động phân loại vào mục này.
            </p>
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {subjectFilteredItems.map((item) =>
              renderItemCard(item, selectedSubject)
            )}
          </div>
        )}
      </div>

      {/* Modal thêm mục trực tiếp vào môn đang mở */}
      {addItemOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveItem}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">
                Lưu vào môn {selectedSubject.name}
              </h3>
              <button
                type="button"
                onClick={() => setAddItemOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold">Phân loại</span>
                <select
                  value={itemCategory}
                  onChange={(e) =>
                    setItemCategory(e.target.value as SubjectItemCategory)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {(Object.keys(CATEGORY_META) as SubjectItemCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </option>
                    )
                  )}
                </select>
              </label>

              <div className="space-y-2">
                <span className="block font-semibold">
                  Đính kèm Ảnh hoặc Tài liệu PDF (tùy chọn)
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-teal-200 bg-teal-50/70 px-2 py-2.5 text-center font-semibold text-teal-700 transition hover:bg-teal-100 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300"
                  >
                    <Camera className="h-4 w-4" />
                    <span className="text-[11px]">Chụp trực tiếp</span>
                  </button>
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-blue-200 bg-blue-50/70 px-2 py-2.5 text-center font-semibold text-blue-700 transition hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
                    <ImageIcon className="h-4 w-4" />
                    <span className="text-[11px]">Chọn ảnh</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePickItemImage}
                      className="hidden"
                    />
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-2 py-2.5 text-center font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                    <FileText className="h-4 w-4" />
                    <span className="text-[11px]">Tải PDF (≤15MB)</span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={handlePickItemImage}
                      className="hidden"
                    />
                  </label>
                </div>

                {itemFile && (
                  <div className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-950">
                    {itemPreviewUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={itemPreviewUrl}
                        alt="Preview"
                        className="h-12 w-12 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-300">
                        <FileText className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                        {itemFile.name}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500">
                        {itemFile.size >= 1024 * 1024
                          ? `${(itemFile.size / (1024 * 1024)).toFixed(1)} MB`
                          : `${Math.max(1, Math.round(itemFile.size / 1024))} KB`}{" "}
                        · AI tự đọc &amp; tóm tắt nội dung
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setItemFile(null);
                        setItemPreviewUrl((prev) => {
                          if (prev) URL.revokeObjectURL(prev);
                          return null;
                        });
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <label className="col-span-2 block space-y-1">
                  <span className="font-semibold">
                    Tiêu đề {itemFile ? "(để trống AI tự đặt)" : "*"}
                  </span>
                  <input
                    type="text"
                    required={!itemFile}
                    value={itemTitle}
                    onChange={(e) => setItemTitle(e.target.value)}
                    placeholder="VD: Lên bảng giải tích phân"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold">Điểm</span>
                  <input
                    type="text"
                    value={itemScore}
                    onChange={(e) => setItemScore(e.target.value)}
                    placeholder="+1.0"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold">Ghi chú thêm</span>
                <textarea
                  rows={2}
                  value={itemNote}
                  onChange={(e) => setItemNote(e.target.value)}
                  placeholder="Ghi chú ngắn gọn..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAddItemOpen(false)}
                className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingItem || (!itemFile && !itemTitle.trim())}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {savingItem && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Lưu ngay
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Modal Chỉnh sửa Môn học */}
      {editSubjectOpen && (
        <div
          onClick={() => {
            if (!savingEditSubject) setEditSubjectOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleUpdateSubject}
            onClick={(e) => e.stopPropagation()}
            noValidate
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">
                Chỉnh sửa {persona.subjects.entitySingular.toLowerCase()}
              </h3>
              <button
                type="button"
                onClick={() => setEditSubjectOpen(false)}
                aria-label="Đóng hộp thoại chỉnh sửa"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              {editSubjectError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
                  {editSubjectError}
                </div>
              )}
              <label className="block space-y-1">
                <span className="font-semibold">
                  Tên {persona.subjects.entitySingular.toLowerCase()} *
                </span>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => {
                    setEditName(e.target.value);
                    if (editSubjectError) setEditSubjectError(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold">
                    {persona.subjects.lecturerFieldLabel}
                  </span>
                  <input
                    type="text"
                    value={editLecturer}
                    onChange={(e) => setEditLecturer(e.target.value)}
                    placeholder={persona.subjects.lecturerPlaceholder}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <div className="block space-y-1">
                  <span className="block font-semibold">
                    {persona.subjects.roomFieldLabel} /{" "}
                    {persona.subjects.creditsFieldLabel}
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      aria-label={persona.subjects.roomFieldLabel}
                      value={editRoom}
                      onChange={(e) => setEditRoom(e.target.value)}
                      placeholder={persona.subjects.roomPlaceholder}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="number"
                      aria-label={persona.subjects.creditsFieldLabel}
                      min={1}
                      max={10}
                      value={editCredits}
                      onChange={(e) => setEditCredits(e.target.value)}
                      className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>
              </div>
              {persona.modules.showSemesterFilter && (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="font-semibold">Học kỳ</span>
                    <select
                      value={editSemester}
                      onChange={(e) => setEditSemester(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {DEFAULT_SEMESTERS_4_YEARS.map((sem) => (
                        <option key={sem} value={sem}>
                          {sem}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold">Nhóm tín chỉ</span>
                    <select
                      value={editCategoryGroup}
                      onChange={(e) =>
                        setEditCategoryGroup(
                          e.target.value as SubjectCategoryGroup
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {(
                        Object.keys(
                          CATEGORY_GROUP_LABELS
                        ) as SubjectCategoryGroup[]
                      ).map((k) => (
                        <option key={k} value={k}>
                          {CATEGORY_GROUP_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <label className="block space-y-1">
                <span className="font-semibold">Ghi chú</span>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditSubjectOpen(false)}
                className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingEditSubject}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {savingEditSubject && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Lưu thay đổi
              </button>
            </div>
          </form>
        </div>
      )}

      <LhuSmartImportModal
        open={lhuImportOpen}
        onClose={() => setLhuImportOpen(false)}
        defaultDataType="grades"
        onImported={async (msg) => {
          await onRefreshSubjects();
          onNotifyToast(msg);
        }}
      />

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => attachSelectedItemFile(file)}
        title={`Chụp minh chứng môn ${selectedSubject?.name ?? ""}`}
      />

      {/* Modal Xem trước tài liệu PDF */}
      {pdfPreviewItem && (
        <div
          onClick={() => setPdfPreviewItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4.5 w-4.5 shrink-0 text-rose-600" />
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {pdfPreviewItem.title}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {pdfPreviewItem.subjectName} · Tài liệu PDF
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <a
                  href={pdfPreviewItem.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Mở tab mới
                </a>
                <a
                  href={`${pdfPreviewItem.url}?download=1`}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải PDF
                </a>
                <button
                  type="button"
                  onClick={() => setPdfPreviewItem(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewItem.url}
              title={pdfPreviewItem.title}
              className="h-full w-full flex-1 bg-slate-100 dark:bg-slate-950"
            />
          </div>
        </div>
      )}

      <CramSheetModal
        key={cramData?.subjectId ?? (cramOpen ? "open" : "closed")}
        open={cramOpen}
        loading={cramLoading}
        error={cramError}
        data={cramData}
        onClose={() => setCramOpen(false)}
        onSavedToVault={async () => {
          await onRefreshSubjects();
          onNotifyToast("Đã lưu Đề cương ôn thi vào Kho tài liệu môn!");
        }}
        onScheduleStudy={onAskAiPlan}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteSubject)}
        title={`Xóa ${persona.subjects.entitySingular.toLowerCase()}?`}
        description={
          pendingDeleteSubject
            ? `Xóa "${pendingDeleteSubject.name}" cùng toàn bộ ${pendingDeleteSubject.items.length} ảnh/ghi chú bên trong? Hành động này không thể hoàn tác.`
            : ""
        }
        confirmLabel="Xóa vĩnh viễn"
        onConfirm={confirmDeleteSubject}
        onCancel={() => setPendingDeleteSubject(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteItem)}
        title="Xóa mục đã lưu?"
        description={
          pendingDeleteItem
            ? `Bạn có chắc muốn xóa "${pendingDeleteItem.item.title}" khỏi kho? Hành động này không thể hoàn tác.`
            : ""
        }
        confirmLabel="Xóa mục"
        onConfirm={confirmDeleteItem}
        onCancel={() => setPendingDeleteItem(null)}
      />
    </div>
  );
}
