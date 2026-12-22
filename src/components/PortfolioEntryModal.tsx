import React, { useState, useEffect, useRef } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import {
  X,
  ImagePlus,
  Trash2,
  Star,
  AlertCircle,
  Loader2,
  Save,
  ArrowLeft,
  ArrowRight,
  ImageOff,
} from 'lucide-react';
import {
  PortfolioImageItem,
  SchoolPortfolioTemplate,
  StudentPortfolioEntry,
  Teacher,
} from '../types';
import { db, cleanFirestoreData, handleFirestoreError, OperationType } from '../lib/firebase';
import { getPortfolioTheme, uploadPortfolioImage } from '../lib/portfolioDefaults';
import { getUserRoleLabels } from '../lib/roleUtils';

interface PortfolioEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentId: string;
  studentName: string;
  template: SchoolPortfolioTemplate;
  currentTeacher: Teacher | null;
  defaultAcademicYear: string;
  defaultSemester: string;
  initialSectionId?: string;
  editingEntry?: StudentPortfolioEntry | null;
  onSaved?: () => void;
}

const MAX_IMAGES = 4;

const ACHIEVEMENT_LEVEL_SUGGESTIONS = [
  'ระดับชั้นเรียน',
  'ระดับโรงเรียน',
  'ระดับกลุ่มโรงเรียน',
  'ระดับเขตพื้นที่การศึกษา',
  'ระดับจังหวัด',
  'ระดับภาค / ระดับชาติ',
];

export const PortfolioEntryModal: React.FC<PortfolioEntryModalProps> = ({
  isOpen,
  onClose,
  studentId,
  studentName,
  template,
  currentTeacher,
  defaultAcademicYear,
  defaultSemester,
  initialSectionId,
  editingEntry,
  onSaved,
}) => {
  const writableSections = template.sections.filter(
    (s) => s.enabled && s.type !== 'cover_profile'
  );
  const fallbackSectionId = writableSections[0]?.id || 'work-gallery';

  const [sectionId, setSectionId] = useState(fallbackSectionId);
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear);
  const [semester, setSemester] = useState(defaultSemester);
  const [title, setTitle] = useState('');
  const [subjectOrCategory, setSubjectOrCategory] = useState('');
  const [achievementLevel, setAchievementLevel] = useState('');
  const [activityDate, setActivityDate] = useState('');
  const [description, setDescription] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [images, setImages] = useState<PortfolioImageItem[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const entryIdRef = useRef<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setUploadStatus(null);
    setBrokenImages({});

    if (editingEntry) {
      entryIdRef.current = editingEntry.id;
      setSectionId(editingEntry.sectionId || fallbackSectionId);
      setAcademicYear(editingEntry.academicYear || defaultAcademicYear);
      setSemester(editingEntry.semester || defaultSemester);
      setTitle(editingEntry.title || '');
      setSubjectOrCategory(editingEntry.subjectOrCategory || '');
      setAchievementLevel(editingEntry.achievementLevel || '');
      setActivityDate(editingEntry.activityDate || '');
      setDescription(editingEntry.description || '');
      setIsFeatured(Boolean(editingEntry.isFeatured));
      setImages(Array.isArray(editingEntry.images) ? editingEntry.images.map((i) => ({ ...i })) : []);
    } else {
      entryIdRef.current = `pf_${studentId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const validInit =
        initialSectionId && writableSections.some((s) => s.id === initialSectionId)
          ? initialSectionId
          : fallbackSectionId;
      setSectionId(validInit);
      setAcademicYear(defaultAcademicYear);
      setSemester(defaultSemester);
      setTitle('');
      setSubjectOrCategory('');
      setAchievementLevel('');
      setActivityDate(new Date().toISOString().split('T')[0]);
      setDescription('');
      setIsFeatured(false);
      setImages([]);
    }
  }, [isOpen, editingEntry, initialSectionId, studentId, defaultAcademicYear, defaultSemester]);

  if (!isOpen) return null;

  const selectedSection = writableSections.find((s) => s.id === sectionId);
  const isAwardSection = selectedSection?.type === 'activities_awards';
  const theme = getPortfolioTheme(template.themeColor);

  const handleSelectFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (files.length === 0) return;

    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) {
      setErrorMsg(`สามารถแนบรูปภาพได้สูงสุด ${MAX_IMAGES} รูปต่อรายการ`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    const nonImage = toProcess.find((f) => !f.type.startsWith('image/'));
    if (nonImage) {
      setErrorMsg('กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WebP)');
      return;
    }

    setErrorMsg(null);
    setUploading(true);
    const uploaded: PortfolioImageItem[] = [];

    try {
      for (let i = 0; i < toProcess.length; i++) {
        setUploadStatus(`กำลังบีบอัดและอัปโหลดรูปที่ ${i + 1} / ${toProcess.length}...`);
        const res = await uploadPortfolioImage(
          toProcess[i],
          studentId,
          entryIdRef.current,
          images.length + i
        );
        uploaded.push({
          url: res.url,
          caption: '',
          storagePath: res.storagePath,
        });
      }
      setImages((prev) => [...prev, ...uploaded]);
      setUploadStatus(null);
    } catch (err) {
      console.error('Portfolio image upload failed:', err);
      setErrorMsg('เกิดข้อผิดพลาดในการประมวลผลรูปภาพ กรุณาลองเลือกไฟล์ใหม่อีกครั้ง');
      setUploadStatus(null);
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveImage = (index: number) => {
    setImages((prev) => prev.filter((_, idx) => idx !== index));
    setBrokenImages({});
  };

  const handleMoveImage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleCaptionChange = (index: number, caption: string) => {
    setImages((prev) =>
      prev.map((img, idx) => (idx === index ? { ...img, caption } : img))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!currentTeacher?.id) {
      setErrorMsg('ไม่พบข้อมูลบัญชีผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }
    if (!title.trim()) {
      setErrorMsg('กรุณาระบุชื่อผลงาน / กิจกรรม หรือหัวข้อบันทึก');
      return;
    }
    if (!description.trim() && images.length === 0) {
      setErrorMsg('กรุณาเพิ่มรูปภาพอย่างน้อย 1 รูป หรือเขียนบันทึกคำบรรยายประกอบ');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const entryId = entryIdRef.current;

      const payload: StudentPortfolioEntry = {
        id: entryId,
        studentId,
        sectionId,
        academicYear: academicYear.trim() || defaultAcademicYear,
        semester: semester.trim() || defaultSemester,
        title: title.trim(),
        description: description.trim(),
        subjectOrCategory: subjectOrCategory.trim() || undefined,
        achievementLevel: achievementLevel.trim() || undefined,
        activityDate: activityDate || undefined,
        images: images.map((img) => ({
          url: img.url,
          caption: img.caption?.trim() || undefined,
          storagePath: img.storagePath || undefined,
        })),
        isFeatured,
        createdById: editingEntry?.createdById || currentTeacher.id,
        createdByName:
          editingEntry?.createdByName ||
          currentTeacher.thaiName ||
          currentTeacher.displayName ||
          'ครูผู้สอน',
        createdByRole: editingEntry?.createdByRole || getUserRoleLabels(currentTeacher, true),
        createdAt: editingEntry?.createdAt || now,
        updatedAt: now,
      };

      await setDoc(
        doc(db, 'student_portfolios', entryId),
        cleanFirestoreData(payload),
        { merge: true }
      );
      onSaved?.();
      onClose();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `student_portfolios/${entryIdRef.current}`);
      } catch {
        // Handled cleanly in modal
      }
      setErrorMsg(
        'ไม่สามารถบันทึกรายการผลงานได้ กรุณาตรวจสอบการเชื่อมต่อหรือสิทธิ์ผู้ใช้งาน'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <form
        onSubmit={handleSave}
        className="bg-white w-full max-w-2xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">
              {editingEntry ? 'แก้ไขรายการผลงานใน Portfolio' : 'เพิ่มผลงาน / บันทึกข้อความลง Portfolio'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              นักเรียน: <span className="font-semibold text-slate-700">{studentName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {errorMsg && (
            <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Section + Academic Year + Semester */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                หมวดหมู่ตามเท็มเพลตโรงเรียน *
              </label>
              <select
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
              >
                {writableSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.titleTh}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                ปีการศึกษา
              </label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-slate-400"
                placeholder="2568"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                ภาคเรียน
              </label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-slate-400"
              >
                <option value="1">ภาคเรียนที่ 1</option>
                <option value="2">ภาคเรียนที่ 2</option>
                <option value="ตลอดปี">ตลอดปีการศึกษา</option>
              </select>
            </div>
          </div>

          {selectedSection?.description && (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed">
              คำแนะนำหมวดหมู่: {selectedSection.description}
            </p>
          )}

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              ชื่อผลงาน / ชื่อกิจกรรม / หัวข้อบันทึก *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={250}
              placeholder={
                isAwardSection
                  ? 'เช่น รางวัลเหรียญทอง การประกวดวาดภาพระบายสีวันวิทยาศาสตร์'
                  : 'เช่น ชิ้นงานศิลปะสีน้ำ "ธรรมชาติรอบบ้าน" หรือโครงงานปลูกผักไร้ดิน'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
            />
          </div>

          {/* Subject/Category + Activity Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                รายวิชา / กลุ่มสาระ / ประเภทกิจกรรม
              </label>
              <input
                type="text"
                value={subjectOrCategory}
                onChange={(e) => setSubjectOrCategory(e.target.value)}
                placeholder="เช่น ทัศนศิลป์, ดนตรีไทย, วิทยาศาสตร์, จิตอาสา"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                วันที่ทำกิจกรรม / วันที่ได้รับผลงาน
              </label>
              <input
                type="date"
                value={activityDate}
                onChange={(e) => setActivityDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>

          {/* Achievement level (highlighted for activities_awards, optional otherwise) */}
          {isAwardSection && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                ระดับรางวัล / ระดับกิจกรรม (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={achievementLevel}
                onChange={(e) => setAchievementLevel(e.target.value)}
                placeholder="เช่น ระดับโรงเรียน, ระดับเขตพื้นที่การศึกษา, ระดับจังหวัด"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {ACHIEVEMENT_LEVEL_SUGGESTIONS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setAchievementLevel(lvl)}
                    className={`px-2.5 py-1 rounded-lg border text-xs transition-colors ${
                      achievementLevel === lvl
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Description / Teacher Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              บันทึกข้อความ / คำบรรยายผลงานและพัฒนาการที่สังเกตได้
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={4000}
              placeholder="บรรยายรายละเอียดของชิ้นงาน กิจกรรม จุดเด่น หรือข้อสังเกตเชิงบวกของนักเรียนเพื่อนำไปแสดงในเล่ม Portfolio..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400 resize-y"
            />
          </div>

          {/* Photo Uploader */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-700">
                รูปภาพประกอบผลงาน / กิจกรรม / เกียรติบัตร ({images.length}/{MAX_IMAGES} รูป)
              </label>
              {images.length < MAX_IMAGES && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  เลือกรูปภาพ
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleSelectFiles}
                className="hidden"
              />
            </div>

            {uploadStatus && (
              <div className="mb-3 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                <span>{uploadStatus}</span>
              </div>
            )}

            {images.length === 0 ? (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-7 px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-50 hover:border-slate-400 transition-colors flex flex-col items-center justify-center text-center gap-1.5"
              >
                <ImagePlus className="w-6 h-6 text-slate-400" />
                <span className="text-sm font-semibold text-slate-700">
                  คลิกเพื่ออัปโหลดรูปภาพผลงานหรือเกียรติบัตร
                </span>
                <span className="text-xs text-slate-500">
                  รองรับสูงสุด 4 รูปต่อรายการ ระบบจะบีบอัดขนาดอัตโนมัติให้คมชัดพอดีกระดาษ A4
                </span>
              </button>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {images.map((img, idx) => (
                  <div
                    key={`${idx}-${img.url.slice(0, 24)}`}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                      {!brokenImages[idx] ? (
                        <img
                          src={img.url}
                          alt={img.caption || `รูปที่ ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [idx]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                          <ImageOff className="w-6 h-6" />
                          <span className="text-xs">ไม่สามารถแสดงภาพนี้ได้</span>
                        </div>
                      )}
                      <div className="absolute top-2 right-2 flex items-center gap-1">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMoveImage(idx, -1)}
                            className="p-1.5 rounded-lg bg-slate-900/75 text-white hover:bg-slate-900"
                            title="เลื่อนไปก่อนหน้า"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {idx < images.length - 1 && (
                          <button
                            type="button"
                            onClick={() => handleMoveImage(idx, 1)}
                            className="p-1.5 rounded-lg bg-slate-900/75 text-white hover:bg-slate-900"
                            title="เลื่อนไปถัดไป"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(idx)}
                          className="p-1.5 rounded-lg bg-rose-600/90 text-white hover:bg-rose-700"
                          title="ลบรูปภาพ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="p-2.5 border-t border-slate-100">
                      <input
                        type="text"
                        value={img.caption || ''}
                        onChange={(e) => handleCaptionChange(idx, e.target.value)}
                        placeholder={`คำบรรยายใต้รูปที่ ${idx + 1} (ไม่บังคับ)`}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-slate-400"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Featured toggle */}
          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:bg-slate-50 transition-colors">
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <div className="min-w-0">
              <span className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                <Star className="w-4 h-4 text-amber-500" />
                ปักหมุดเป็นผลงานเด่นประจำเล่ม
              </span>
              <p className="text-xs text-slate-500 mt-0.5">
                รายการที่ปักหมุดจะแสดงลำดับต้นๆ และถูกสรุปไว้ในหน้าประวัติส่วนตัวของเล่ม PDF
              </p>
            </div>
          </label>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving || uploading}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold whitespace-nowrap transition-colors"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className={`px-5 py-2 rounded-xl text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap transition-colors disabled:opacity-60 ${theme.bgSolid} ${theme.bgSolidHover}`}
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {saving
              ? 'กำลังบันทึก...'
              : editingEntry
                ? 'บันทึกการแก้ไข'
                : 'บันทึกลง Portfolio'}
          </button>
        </div>
      </form>
    </div>
  );
};
