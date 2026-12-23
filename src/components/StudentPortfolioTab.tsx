import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Plus,
  Settings2,
  Printer,
  Star,
  Pencil,
  Trash2,
  BookOpen,
  ImageOff,
  X,
  ChevronLeft,
  ChevronRight,
  User,
  Award,
  Sparkles,
  FileText,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  PortfolioImageItem,
  SchoolPortfolioTemplate,
  StudentPortfolioEntry,
  Teacher,
} from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_SCHOOL_EMBLEM_URL,
  DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE,
  canContributePortfolio,
  canEditPortfolioTemplate,
  canManagePortfolioEntry,
  formatThaiFullDate,
  formatThaiShortDate,
  getPortfolioTheme,
  getRoleDisplayLabel,
  normalizeSchoolTemplate,
} from '../lib/portfolioDefaults';
import { PortfolioTemplateModal } from './PortfolioTemplateModal';
import { PortfolioEntryModal } from './PortfolioEntryModal';
import {
  PortfolioPrintModal,
  PortfolioStudentProfile,
} from './PortfolioPrintModal';
import {
  useSchoolConfig,
  DEFAULT_SCHOOL_NAME,
  DEFAULT_SCHOOL_NAME_EN,
} from '../contexts/SchoolConfigContext';

interface StudentPortfolioTabProps {
  student: PortfolioStudentProfile;
  currentTeacher?: Teacher | null;
  customLogo?: string | null;
  systemAcademicYear?: string;
  systemSemester?: string;
}

interface LightboxState {
  images: PortfolioImageItem[];
  index: number;
  title: string;
}

export const StudentPortfolioTab: React.FC<StudentPortfolioTabProps> = ({
  student,
  currentTeacher,
  customLogo,
  systemAcademicYear = '2568',
  systemSemester = '1',
}) => {
  const [template, setTemplate] = useState<SchoolPortfolioTemplate>(
    DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE
  );
  const [entries, setEntries] = useState<StudentPortfolioEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');

  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<StudentPortfolioEntry | null>(
    null
  );
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [emblemBroken, setEmblemBroken] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const canManageTemplate = canEditPortfolioTemplate(currentTeacher);
  const canContribute = canContributePortfolio(currentTeacher);

  // Subscribe to school-wide portfolio template
  useEffect(() => {
    const templateRef = doc(db, 'config', 'portfolioTemplate');
    const unsub = onSnapshot(
      templateRef,
      (snap) => {
        if (snap.exists()) {
          setTemplate(
            normalizeSchoolTemplate(snap.data() as Partial<SchoolPortfolioTemplate>)
          );
        } else {
          setTemplate(DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE);
        }
      },
      (err) => {
        console.warn('Portfolio template subscription fallback to default:', err);
        setTemplate(DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE);
      }
    );
    return () => unsub();
  }, []);

  // Subscribe to this student's portfolio entries
  useEffect(() => {
    if (!student?.id) {
      setEntries([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setAvatarBroken(false);
    setSelectedSectionId('all');
    setSelectedYear('all');

    const q = query(
      collection(db, 'student_portfolios'),
      where('studentId', '==', student.id)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as StudentPortfolioEntry))
          .sort((a, b) => {
            if (Boolean(b.isFeatured) !== Boolean(a.isFeatured)) {
              return b.isFeatured ? 1 : -1;
            }
            const dateA = a.activityDate || a.createdAt || '';
            const dateB = b.activityDate || b.createdAt || '';
            return dateB.localeCompare(dateA);
          });
        setEntries(list);
        setLoading(false);
      },
      (err) => {
        console.error('Error loading student portfolio entries:', err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [student?.id]);

  // Keyboard support for Lightbox (ESC, Left, Right)
  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightbox(null);
      } else if (e.key === 'ArrowRight' && lightbox.images.length > 1) {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index + 1) % prev.images.length }
            : null
        );
      } else if (e.key === 'ArrowLeft' && lightbox.images.length > 1) {
        setLightbox((prev) =>
          prev
            ? {
                ...prev,
                index:
                  (prev.index - 1 + prev.images.length) % prev.images.length,
              }
            : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const { schoolName, schoolNameEn, logoUrl } = useSchoolConfig();

  const effectiveTemplate = useMemo<SchoolPortfolioTemplate>(() => {
    const isDefaultTh =
      !template.schoolNameTh?.trim() ||
      template.schoolNameTh.trim() === DEFAULT_SCHOOL_NAME;
    const isDefaultEn =
      !template.schoolNameEn?.trim() ||
      template.schoolNameEn.trim().toUpperCase() === DEFAULT_SCHOOL_NAME_EN.toUpperCase();
    return {
      ...template,
      schoolNameTh: isDefaultTh ? schoolName : template.schoolNameTh,
      schoolNameEn: isDefaultEn ? schoolNameEn : template.schoolNameEn,
    };
  }, [template, schoolName, schoolNameEn]);

  const theme = getPortfolioTheme(effectiveTemplate.themeColor);
  const emblemSrc =
    effectiveTemplate.customEmblemUrl || customLogo || logoUrl;
  const fullName = `${student.firstName} ${student.lastName}`.trim();

  const enabledSections = useMemo(
    () =>
      template.sections
        .filter((s) => s.enabled)
        .sort((a, b) => a.order - b.order),
    [template.sections]
  );

  const coverSection = enabledSections.find((s) => s.type === 'cover_profile');
  const contentSections = enabledSections.filter(
    (s) => s.type !== 'cover_profile'
  );

  const availableYears = useMemo(() => {
    return Array.from(
      new Set<string>(entries.map((e) => e.academicYear).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const visibleEntries = useMemo(() => {
    return entries.filter((entry) => {
      const yearOk = selectedYear === 'all' || entry.academicYear === selectedYear;
      const sectionOk =
        selectedSectionId === 'all' ||
        selectedSectionId === coverSection?.id ||
        entry.sectionId === selectedSectionId;
      return yearOk && sectionOk;
    });
  }, [entries, selectedYear, selectedSectionId, coverSection?.id]);

  const handleToggleFeatured = async (entry: StudentPortfolioEntry) => {
    if (!canManagePortfolioEntry(currentTeacher, entry.createdById)) return;
    try {
      await updateDoc(doc(db, 'student_portfolios', entry.id), {
        isFeatured: !entry.isFeatured,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `student_portfolios/${entry.id}`);
      } catch {
        // Show inline notice
      }
      showToast('error', 'ไม่สามารถอัปเดตสถานะผลงานเด่นได้');
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    setDeletingId(entryId);
    try {
      await deleteDoc(doc(db, 'student_portfolios', entryId));
      setConfirmDeleteId(null);
      showToast('success', 'ลบรายการผลงานออกจาก Portfolio เรียบร้อยแล้ว');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `student_portfolios/${entryId}`);
      } catch {
        // Show inline notice
      }
      showToast('error', 'ไม่สามารถลบรายการได้ กรุณาตรวจสอบสิทธิ์ผู้ใช้งาน');
    } finally {
      setDeletingId(null);
    }
  };

  const getSectionTitle = (sectionId: string) => {
    const found = template.sections.find((s) => s.id === sectionId);
    return found ? found.titleTh : 'ผลงานและบันทึก';
  };

  const totalPhotos = useMemo(
    () => entries.reduce((sum, e) => sum + (e.images?.length || 0), 0),
    [entries]
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Inline feedback toast */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-60 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Action Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>{template.coverTitleEn || 'STUDENT PORTFOLIO'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums normal-case tracking-normal font-medium">
                {entries.length} รายการ · {totalPhotos} รูปภาพ
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              {template.coverTitleTh} — {fullName}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              ใช้เท็มเพลตมาตรฐานของ {effectiveTemplate.schoolNameTh}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {canContribute && (
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setShowEntryModal(true);
                }}
                className={`px-4 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${theme.bgSolid} ${theme.bgSolidHover}`}
              >
                <Plus className="w-4 h-4" />
                เพิ่มผลงาน / บันทึก
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              พิมพ์ / ดาวน์โหลด PDF (A4)
            </button>

            {canManageTemplate && (
              <button
                type="button"
                onClick={() => setShowTemplateModal(true)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Settings2 className="w-4 h-4 text-slate-500" />
                ตั้งค่าเท็มเพลตโรงเรียน
              </button>
            )}
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSectionId('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                selectedSectionId === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              ทั้งหมด ({entries.length})
            </button>
            {enabledSections.map((sec) => {
              const count =
                sec.type === 'cover_profile'
                  ? null
                  : entries.filter(
                      (e) =>
                        e.sectionId === sec.id &&
                        (selectedYear === 'all' || e.academicYear === selectedYear)
                    ).length;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSelectedSectionId(sec.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    selectedSectionId === sec.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {sec.titleTh}
                  {count !== null ? ` (${count})` : ''}
                </button>
              );
            })}
          </div>

          {availableYears.length > 0 && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 shrink-0 self-start sm:self-center focus:outline-none focus:border-slate-400"
              aria-label="กรองตามปีการศึกษา"
            >
              <option value="all">ทุกปีการศึกษา</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  ปีการศึกษา {yr}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Live School Cover & Student Profile Card */}
      {coverSection &&
        (selectedSectionId === 'all' || selectedSectionId === coverSection.id) && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div
              className="px-6 py-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              style={{ backgroundColor: theme.hexPrimary }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                {template.showSchoolEmblem && (
                  <div className="w-12 h-12 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0">
                    {!emblemBroken ? (
                      <img
                        src={emblemSrc}
                        alt="ตราโรงเรียน"
                        referrerPolicy="no-referrer"
                        onError={() => setEmblemBroken(true)}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span
                        className="text-xs font-bold"
                        style={{ color: theme.hexPrimary }}
                      >
                        ร.ร.
                      </span>
                    )}
                  </div>
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] uppercase tracking-[0.14em] opacity-80 leading-snug">
                    {effectiveTemplate.schoolNameEn || 'SCHOOL PORTFOLIO TEMPLATE'}
                  </p>
                  <h4 className="text-base font-bold leading-snug">
                    {effectiveTemplate.schoolNameTh}
                  </h4>
                  <p className="text-xs opacity-90 leading-snug">
                    {effectiveTemplate.coverTitleTh} · ปีการศึกษา {systemAcademicYear}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center transition-colors"
              >
                ดูตัวอย่างหน้าปก A4
              </button>
            </div>

            <div className="p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <div className="w-20 h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                {student.photoURL && !avatarBroken ? (
                  <img
                    src={student.photoURL}
                    alt={fullName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarBroken(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-8 h-8 text-slate-300" />
                )}
              </div>

              <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
                <div>
                  <p className="text-xs text-slate-500">ชื่อ-นามสกุลนักเรียน</p>
                  <p className="font-bold text-slate-900 leading-snug">
                    {fullName}
                    {student.nickname ? ` (${student.nickname})` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">รหัสนักเรียน / ระดับชั้น</p>
                  <p className="font-semibold text-slate-800 tabular-nums leading-snug">
                    {student.studentId || '-'} · ชั้น {student.grade || '-'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">วันเดือนปีเกิด</p>
                  <p className="font-medium text-slate-700 leading-snug">
                    {formatThaiFullDate(student.dob)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">คำขวัญประจำปก</p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {template.motto || '-'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Portfolio Entries Content */}
      {selectedSectionId !== coverSection?.id && (
        <>
          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
              กำลังโหลดแฟ้มสะสมผลงาน...
            </div>
          ) : visibleEntries.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <BookOpen className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-slate-900">
                  ยังไม่มีผลงานหรือบันทึกข้อความในหมวดหมู่นี้
                </h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  ครูผู้สอนทุกวิชา (รวมถึงครูพิเศษ) และฝ่ายวิชาการสามารถอัปโหลดภาพชิ้นงาน
                  เกียรติบัตร หรือบันทึกพัฒนาการของ {student.firstName} เพื่อรวบรวมเป็นเล่ม
                  Portfolio ได้ทันที
                </p>
              </div>
              {canContribute && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingEntry(null);
                    setShowEntryModal(true);
                  }}
                  className={`mt-2 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-xs font-semibold transition-colors ${theme.bgSolid} ${theme.bgSolidHover}`}
                >
                  <Plus className="w-4 h-4" />
                  เริ่มเพิ่มผลงานชิ้นแรก
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {visibleEntries.map((entry) => {
                const canManage = canManagePortfolioEntry(
                  currentTeacher,
                  entry.createdById
                );
                const imgs = entry.images || [];
                const primaryImg = imgs[0];
                const primaryKey = `${entry.id}-0`;
                const sectionLabel = getSectionTitle(entry.sectionId);
                const metaLine = [
                  sectionLabel,
                  entry.subjectOrCategory,
                  entry.activityDate
                    ? formatThaiShortDate(entry.activityDate)
                    : `เทอม ${entry.semester}/${entry.academicYear}`,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <article
                    key={entry.id}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col transition-colors hover:border-slate-300"
                  >
                    {/* Media-first 4:3 header when images exist */}
                    {primaryImg && (
                      <div className="relative bg-slate-100 border-b border-slate-100">
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              images: imgs,
                              index: 0,
                              title: entry.title,
                            })
                          }
                          className="block w-full aspect-[4/3] overflow-hidden text-left group cursor-zoom-in"
                        >
                          {!brokenImages[primaryKey] ? (
                            <img
                              src={primaryImg.url}
                              alt={primaryImg.caption || entry.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [primaryKey]: true,
                                }))
                              }
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                              <ImageOff className="w-6 h-6" />
                              <span className="text-xs">ไม่สามารถโหลดรูปภาพได้</span>
                            </div>
                          )}
                        </button>

                        {/* Additional thumbnails strip if >1 image */}
                        {imgs.length > 1 && (
                          <div className="grid grid-cols-3 gap-1 p-1.5 bg-white border-t border-slate-100">
                            {imgs.slice(1, 4).map((thumb, tIdx) => {
                              const thumbKey = `${entry.id}-${tIdx + 1}`;
                              return (
                                <button
                                  key={thumbKey}
                                  type="button"
                                  onClick={() =>
                                    setLightbox({
                                      images: imgs,
                                      index: tIdx + 1,
                                      title: entry.title,
                                    })
                                  }
                                  className="aspect-[4/3] rounded-md overflow-hidden bg-slate-100 hover:opacity-90 transition-opacity cursor-zoom-in"
                                >
                                  {!brokenImages[thumbKey] ? (
                                    <img
                                      src={thumb.url}
                                      alt={thumb.caption || `รูปที่ ${tIdx + 2}`}
                                      referrerPolicy="no-referrer"
                                      onError={() =>
                                        setBrokenImages((prev) => ({
                                          ...prev,
                                          [thumbKey]: true,
                                        }))
                                      }
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                                      <ImageOff className="w-4 h-4" />
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Content body */}
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs text-slate-500 leading-snug">
                            {metaLine}
                          </p>
                          {entry.isFeatured && (
                            <span className="text-xs font-semibold text-amber-700 flex items-center gap-1 shrink-0">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                              เด่น
                            </span>
                          )}
                        </div>

                        <h4 className="text-base font-bold text-slate-900 leading-snug">
                          {entry.title}
                        </h4>

                        {entry.achievementLevel && (
                          <p
                            className="text-xs font-semibold flex items-center gap-1.5"
                            style={{ color: theme.hexPrimary }}
                          >
                            <Award className="w-3.5 h-3.5 shrink-0" />
                            <span>{entry.achievementLevel}</span>
                          </p>
                        )}

                        {entry.description && (
                          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap line-clamp-4">
                            {entry.description}
                          </p>
                        )}

                        {!primaryImg && !entry.description && (
                          <p className="text-xs text-slate-400 italic flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5" />
                            บันทึกหัวข้อผลงาน
                          </p>
                        )}
                      </div>

                      {/* Footer: Contributor + actions */}
                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <p className="text-xs text-slate-500 truncate">
                          บันทึกโดย {entry.createdByName} ·{' '}
                          {getRoleDisplayLabel(entry.createdByRole)}
                        </p>

                        {canManage && (
                          <div className="flex items-center gap-1 shrink-0">
                            {confirmDeleteId === entry.id ? (
                              <div className="flex items-center gap-1.5 text-xs">
                                <button
                                  type="button"
                                  disabled={deletingId === entry.id}
                                  onClick={() => handleDeleteEntry(entry.id)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {deletingId === entry.id ? 'กำลังลบ...' : 'ยืนยันลบ'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleFeatured(entry)}
                                  className={`p-1.5 rounded-lg transition-colors ${
                                    entry.isFeatured
                                      ? 'text-amber-500 hover:bg-amber-50'
                                      : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100'
                                  }`}
                                  title={
                                    entry.isFeatured
                                      ? 'ยกเลิกปักหมุดผลงานเด่น'
                                      : 'ปักหมุดเป็นผลงานเด่น'
                                  }
                                >
                                  <Star
                                    className={`w-4 h-4 ${
                                      entry.isFeatured ? 'fill-amber-400' : ''
                                    }`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingEntry(entry);
                                    setShowEntryModal(true);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                                  title="แก้ไขรายการ"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(entry.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                  title="ลบรายการ"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Template Section Guide Footer */}
      {contentSections.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-4 flex-wrap text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              เท็มเพลตโรงเรียนปัจจุบันประกอบด้วย {enabledSections.length} หมวดหมู่
              {template.updatedByName ? ` · ปรับปรุงล่าสุดโดย ${template.updatedByName}` : ''}
            </span>
          </div>
          {canContribute && (
            <span className="text-slate-600">
              ครูผู้สอน ครูพิเศษ วิชาการ และผู้บริหารสามารถร่วมบันทึกผลงานลงแฟ้มนี้ได้
            </span>
          )}
        </div>
      )}

      {/* Fullscreen Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[150] bg-slate-950/92 flex flex-col items-center justify-center p-4 sm:p-8"
          onClick={() => setLightbox(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between text-white mb-4 gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{lightbox.title}</p>
              <p className="text-xs text-slate-300 tabular-nums">
                รูปที่ {lightbox.index + 1} / {lightbox.images.length}
                {lightbox.images[lightbox.index]?.caption
                  ? ` · ${lightbox.images[lightbox.index].caption}`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
              aria-label="ปิดหน้าต่างแสดงภาพ"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            className="relative w-full max-w-4xl flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {lightbox.images.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index:
                            (prev.index - 1 + prev.images.length) %
                            prev.images.length,
                        }
                      : null
                  )
                }
                className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white mr-3 shrink-0 transition-colors"
                aria-label="รูปก่อนหน้า"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              src={lightbox.images[lightbox.index]?.url}
              alt={lightbox.images[lightbox.index]?.caption || lightbox.title}
              referrerPolicy="no-referrer"
              className="max-h-[75vh] max-w-full rounded-xl object-contain bg-black/30"
            />

            {lightbox.images.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index + 1) % prev.images.length,
                        }
                      : null
                  )
                }
                className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white ml-3 shrink-0 transition-colors"
                aria-label="รูปถัดไป"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <PortfolioTemplateModal
        isOpen={showTemplateModal}
        onClose={() => setShowTemplateModal(false)}
        template={effectiveTemplate}
        currentTeacher={currentTeacher || null}
        customLogo={customLogo}
        onSaved={(updated) => {
          setTemplate(updated);
          showToast('success', 'บันทึกเท็มเพลต Portfolio ประจำโรงเรียนเรียบร้อยแล้ว');
        }}
      />

      <PortfolioEntryModal
        isOpen={showEntryModal}
        onClose={() => {
          setShowEntryModal(false);
          setEditingEntry(null);
        }}
        studentId={student.id}
        studentName={fullName}
        template={effectiveTemplate}
        currentTeacher={currentTeacher || null}
        defaultAcademicYear={systemAcademicYear}
        defaultSemester={systemSemester}
        initialSectionId={
          selectedSectionId !== 'all' && selectedSectionId !== coverSection?.id
            ? selectedSectionId
            : undefined
        }
        editingEntry={editingEntry}
        onSaved={() => {
          showToast(
            'success',
            editingEntry
              ? 'แก้ไขรายการใน Portfolio เรียบร้อยแล้ว'
              : 'เพิ่มผลงานลงใน Portfolio เรียบร้อยแล้ว'
          );
        }}
      />

      <PortfolioPrintModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        student={student}
        template={effectiveTemplate}
        entries={entries}
        customLogo={customLogo}
        defaultAcademicYear={systemAcademicYear}
      />
    </div>
  );
};
