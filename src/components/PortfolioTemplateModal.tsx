import React, { useState, useEffect } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import {
  X,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Check,
  RotateCcw,
  Save,
  Palette,
  Layout,
  ListChecks,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  PortfolioCoverStyle,
  PortfolioSectionConfig,
  PortfolioSectionType,
  PortfolioThemeColor,
  SchoolPortfolioTemplate,
  Teacher,
} from '../types';
import { db, cleanFirestoreData, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE,
  DEFAULT_SCHOOL_EMBLEM_URL,
  PORTFOLIO_THEME_MAP,
  getPortfolioTheme,
} from '../lib/portfolioDefaults';
import { useSchoolConfig } from '../contexts/SchoolConfigContext';

interface PortfolioTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  template: SchoolPortfolioTemplate;
  currentTeacher: Teacher | null;
  customLogo?: string | null;
  onSaved?: (updated: SchoolPortfolioTemplate) => void;
}

const SECTION_TYPE_OPTIONS: { value: PortfolioSectionType; label: string }[] = [
  { value: 'work_gallery', label: 'ผลงาน / ชิ้นงาน (รูปภาพ + คำบรรยาย)' },
  { value: 'activities_awards', label: 'กิจกรรม / เกียรติบัตร / รางวัล' },
  { value: 'custom_notes', label: 'บันทึกข้อความ / หัวข้อเพิ่มเติม' },
];

export const PortfolioTemplateModal: React.FC<PortfolioTemplateModalProps> = ({
  isOpen,
  onClose,
  template,
  currentTeacher,
  customLogo,
  onSaved,
}) => {
  const { schoolName, schoolNameEn, logoUrl } = useSchoolConfig();
  const [draft, setDraft] = useState<SchoolPortfolioTemplate>(template);
  const [activePanel, setActivePanel] = useState<'identity' | 'sections'>('identity');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [emblemBroken, setEmblemBroken] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft({
        ...template,
        sections: template.sections.map((s) => ({ ...s })),
      });
      setErrorMsg(null);
      setConfirmReset(false);
      setEmblemBroken(false);
    }
  }, [isOpen, template]);

  if (!isOpen) return null;

  const theme = getPortfolioTheme(draft.themeColor);
  const emblemSrc = draft.customEmblemUrl || customLogo || logoUrl;

  const handleMoveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.sections.length) return;
    const next = [...draft.sections];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setDraft((prev) => ({
      ...prev,
      sections: next.map((sec, idx) => ({ ...sec, order: idx })),
    }));
  };

  const handleUpdateSection = (
    id: string,
    patch: Partial<PortfolioSectionConfig>
  ) => {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) =>
        sec.id === id ? { ...sec, ...patch } : sec
      ),
    }));
  };

  const handleAddSection = () => {
    const newId = `sec-${Date.now()}`;
    const nextOrder = draft.sections.length;
    const newSection: PortfolioSectionConfig = {
      id: newId,
      titleTh: 'หมวดหมู่เพิ่มเติมใหม่',
      titleEn: 'Additional Section',
      description: 'คำแนะนำสำหรับครูผู้สอนในการบันทึกผลงานหรือข้อความในหมวดหมู่นี้',
      type: 'custom_notes',
      order: nextOrder,
      enabled: true,
      isDefault: false,
    };
    setDraft((prev) => ({
      ...prev,
      sections: [...prev.sections, newSection],
    }));
  };

  const handleDeleteSection = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections
        .filter((s) => s.id !== id)
        .map((sec, idx) => ({ ...sec, order: idx })),
    }));
  };

  const handleResetDefault = () => {
    setDraft({
      ...DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE,
      schoolNameTh: schoolName,
      schoolNameEn: schoolNameEn,
      sections: DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE.sections.map((s) => ({ ...s })),
    });
    setConfirmReset(false);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (!draft.schoolNameTh.trim() || !draft.coverTitleTh.trim()) {
      setErrorMsg('กรุณาระบุชื่อโรงเรียนและชื่อหัวข้อหน้าปกภาษาไทย');
      setActivePanel('identity');
      return;
    }
    const enabledNonCover = draft.sections.filter(
      (s) => s.enabled && s.type !== 'cover_profile'
    );
    if (enabledNonCover.length === 0) {
      setErrorMsg('ต้องเปิดใช้งานหมวดหมู่เนื้อหาอย่างน้อย 1 หมวดหมู่');
      setActivePanel('sections');
      return;
    }
    const invalidSection = draft.sections.find((s) => !s.titleTh.trim());
    if (invalidSection) {
      setErrorMsg('กรุณาระบุชื่อภาษาไทยให้ครบทุกหมวดหมู่');
      setActivePanel('sections');
      return;
    }

    setSaving(true);
    try {
      const payload: SchoolPortfolioTemplate = {
        ...draft,
        id: 'portfolioTemplate',
        schoolNameTh: draft.schoolNameTh.trim(),
        schoolNameEn: draft.schoolNameEn.trim(),
        coverTitleTh: draft.coverTitleTh.trim(),
        coverTitleEn: draft.coverTitleEn.trim(),
        motto: draft.motto.trim(),
        footerNote: draft.footerNote.trim(),
        sections: draft.sections.map((s, idx) => ({
          ...s,
          titleTh: s.titleTh.trim(),
          titleEn: s.titleEn.trim(),
          description: s.description.trim(),
          order: idx,
        })),
        updatedAt: new Date().toISOString(),
        updatedByName:
          currentTeacher?.thaiName || currentTeacher?.displayName || 'ผู้ดูแลระบบ',
      };

      await setDoc(
        doc(db, 'config', 'portfolioTemplate'),
        cleanFirestoreData(payload),
        { merge: true }
      );
      onSaved?.(payload);
      onClose();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'config/portfolioTemplate');
      } catch {
        // Error surfaced cleanly via inline message
      }
      setErrorMsg(
        'ไม่สามารถบันทึกเท็มเพลตได้ กรุณาตรวจสอบสิทธิ์ผู้ใช้งาน (เฉพาะแอดมินและฝ่ายวิชาการ)'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white w-full max-w-4xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">
              ตั้งค่าเท็มเพลต Portfolio ประจำโรงเรียน
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              การเปลี่ยนแปลงจะมีผลกับโครงสร้างและหน้าปก Portfolio ของนักเรียนทุกคนในโรงเรียน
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

        {/* Navigation Switch */}
        <div className="px-6 pt-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActivePanel('identity')}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                activePanel === 'identity'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Palette className="w-4 h-4" />
              อัตลักษณ์และหน้าปกโรงเรียน
            </button>
            <button
              type="button"
              onClick={() => setActivePanel('sections')}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                activePanel === 'sections'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <ListChecks className="w-4 h-4" />
              หมวดหมู่ในเท็มเพลต ({draft.sections.filter((s) => s.enabled).length}/{draft.sections.length})
            </button>
          </div>

          <div className="pb-2">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-slate-200/60 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                คืนค่าเริ่มต้น
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-rose-700 font-medium">ยืนยันคืนค่าเริ่มต้น?</span>
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold hover:bg-rose-700"
                >
                  ยืนยัน
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1 rounded bg-slate-200 text-slate-700 hover:bg-slate-300"
                >
                  ยกเลิก
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="mx-6 mt-4 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {activePanel === 'identity' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Form inputs */}
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ชื่อโรงเรียน (ภาษาไทย) *
                    </label>
                    <input
                      type="text"
                      value={draft.schoolNameTh}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, schoolNameTh: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                      placeholder="เช่น โรงเรียนศิริมงคลศึกษา บางบัวทอง"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ชื่อโรงเรียน (ภาษาอังกฤษ)
                    </label>
                    <input
                      type="text"
                      value={draft.schoolNameEn}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, schoolNameEn: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                      placeholder="SIRIMONGKOLSUKSA SCHOOL"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ชื่อหัวข้อหน้าปก (ภาษาไทย) *
                    </label>
                    <input
                      type="text"
                      value={draft.coverTitleTh}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, coverTitleTh: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ชื่อหัวข้อหน้าปก (ภาษาอังกฤษ)
                    </label>
                    <input
                      type="text"
                      value={draft.coverTitleEn}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, coverTitleEn: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    คำขวัญ / ข้อความประจำหน้าปก
                  </label>
                  <input
                    type="text"
                    value={draft.motto}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, motto: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ข้อความท้ายกระดาษ A4
                  </label>
                  <input
                    type="text"
                    value={draft.footerNote}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, footerNote: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                  />
                </div>

                {/* Theme color selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    ชุดสีประจำโรงเรียน (School Accent)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(Object.keys(PORTFOLIO_THEME_MAP) as PortfolioThemeColor[]).map(
                      (colorKey) => {
                        const item = PORTFOLIO_THEME_MAP[colorKey];
                        const isSelected = draft.themeColor === colorKey;
                        return (
                          <button
                            key={colorKey}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({ ...prev, themeColor: colorKey }))
                            }
                            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
                              isSelected
                                ? 'border-slate-900 bg-slate-50 shadow-xs'
                                : 'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                              style={{ backgroundColor: item.hexPrimary }}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                            </span>
                            <span className="text-xs font-semibold text-slate-800 truncate">
                              {item.labelTh}
                            </span>
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* Cover style + Emblem toggle */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-2">
                      รูปแบบหน้าปก (Cover Layout)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'classic', label: 'คลาสสิกทางการ' },
                          { id: 'modern', label: 'โมเดิร์นเรียบหรู' },
                        ] as { id: PortfolioCoverStyle; label: string }[]
                      ).map((style) => (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, coverStyle: style.id }))
                          }
                          className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                            draft.coverStyle === style.id
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <Layout className="w-3.5 h-3.5" />
                          {style.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-2">
                      ตราสัญลักษณ์โรงเรียน
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          showSchoolEmblem: !prev.showSchoolEmblem,
                        }))
                      }
                      className={`w-full px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors ${
                        draft.showSchoolEmblem
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      <span>แสดงตราโรงเรียนบนหน้าปก</span>
                      <span>{draft.showSchoolEmblem ? 'เปิดใช้งาน' : 'ปิดไว้'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Cover Preview */}
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  ตัวอย่างหน้าปกขนาดย่อ (A4)
                </p>
                <div className="aspect-[210/297] w-full max-w-[280px] mx-auto bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col relative">
                  {draft.coverStyle === 'classic' ? (
                    <div
                      className="h-full flex flex-col justify-between p-5 border-[6px] border-double"
                      style={{ borderColor: theme.hexPrimary }}
                    >
                      <div className="text-center space-y-1.5">
                        {draft.showSchoolEmblem && (
                          <div className="w-12 h-12 mx-auto flex items-center justify-center">
                            {!emblemBroken ? (
                              <img
                                src={emblemSrc}
                                alt="ตราโรงเรียน"
                                referrerPolicy="no-referrer"
                                onError={() => setEmblemBroken(true)}
                                className="w-12 h-12 object-contain"
                              />
                            ) : (
                              <div
                                className="w-11 h-11 rounded-full flex items-center justify-center text-white text-xs font-bold"
                                style={{ backgroundColor: theme.hexPrimary }}
                              >
                                ร.ร.
                              </div>
                            )}
                          </div>
                        )}
                        <p className="text-[11px] font-bold text-slate-900 leading-tight">
                          {draft.schoolNameTh || 'ชื่อโรงเรียน'}
                        </p>
                        <p className="text-[8px] tracking-[0.14em] text-slate-500 uppercase">
                          {draft.schoolNameEn}
                        </p>
                      </div>

                      <div className="text-center space-y-2 my-2">
                        <div
                          className="h-0.5 w-14 mx-auto"
                          style={{ backgroundColor: theme.hexPrimary }}
                        />
                        <p
                          className="text-base font-bold leading-snug"
                          style={{ color: theme.hexPrimary }}
                        >
                          {draft.coverTitleTh || 'แฟ้มสะสมผลงานนักเรียน'}
                        </p>
                        <p className="text-[9px] tracking-[0.2em] text-slate-500 uppercase">
                          {draft.coverTitleEn}
                        </p>
                        <div className="w-16 h-20 mx-auto rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[9px] text-slate-400 mt-3">
                          รูปนักเรียน
                        </div>
                        <p className="text-xs font-bold text-slate-900 pt-1">
                          ด.ช. ตัวอย่าง นักเรียนดี
                        </p>
                        <p className="text-[10px] text-slate-500 tabular-nums">
                          รหัส 68001 · ชั้น ป.4/1
                        </p>
                      </div>

                      <div className="text-center border-t border-slate-200 pt-2">
                        <p className="text-[9px] text-slate-500 line-clamp-2">
                          {draft.motto}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col justify-between">
                      <div
                        className="p-5 text-white"
                        style={{ backgroundColor: theme.hexPrimary }}
                      >
                        <div className="flex items-center gap-2.5">
                          {draft.showSchoolEmblem && (
                            <div className="w-9 h-9 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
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
                                  className="text-[10px] font-bold"
                                  style={{ color: theme.hexPrimary }}
                                >
                                  ร.ร.
                                </span>
                              )}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold truncate">
                              {draft.schoolNameTh || 'ชื่อโรงเรียน'}
                            </p>
                            <p className="text-[7px] opacity-80 tracking-wider uppercase truncate">
                              {draft.schoolNameEn}
                            </p>
                          </div>
                        </div>
                        <div className="mt-5">
                          <p className="text-[8px] tracking-[0.22em] opacity-80 uppercase">
                            {draft.coverTitleEn}
                          </p>
                          <p className="text-base font-bold leading-snug mt-0.5">
                            {draft.coverTitleTh || 'แฟ้มสะสมผลงานนักเรียน'}
                          </p>
                        </div>
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between bg-white">
                        <div className="flex items-center gap-3">
                          <div className="w-14 h-16 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[8px] text-slate-400 shrink-0">
                            รูปนักเรียน
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              ด.ช. ตัวอย่าง นักเรียนดี
                            </p>
                            <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                              รหัส 68001 · ชั้น ป.4/1
                            </p>
                          </div>
                        </div>
                        <p className="text-[9px] text-slate-500 border-t border-slate-100 pt-2.5 line-clamp-2">
                          {draft.motto}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Sections management panel */
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    โครงสร้างหมวดหมู่ภายในเล่ม Portfolio
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ปรับแต่งชื่อหัวข้อ เรียงลำดับ เปิด-ปิด หรือเพิ่มหมวดหมู่เฉพาะของโรงเรียนได้อิสระ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddSection}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  เพิ่มหมวดหมู่ใหม่
                </button>
              </div>

              <div className="space-y-3">
                {draft.sections.map((section, idx) => {
                  const isCover = section.type === 'cover_profile';
                  return (
                    <div
                      key={section.id}
                      className={`p-4 rounded-xl border transition-colors ${
                        section.enabled
                          ? 'bg-white border-slate-200'
                          : 'bg-slate-50 border-slate-200/70 opacity-70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-700 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span>·</span>
                          <span className="font-medium text-slate-600">
                            {isCover
                              ? 'หน้าปกและประวัติส่วนตัว (ดึงข้อมูลนักเรียนอัตโนมัติ)'
                              : SECTION_TYPE_OPTIONS.find((o) => o.value === section.type)
                                  ?.label || 'หมวดหมู่เนื้อหา'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSection(idx, -1)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                            title="เลื่อนขึ้น"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.sections.length - 1}
                            onClick={() => handleMoveSection(idx, 1)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                            title="เลื่อนลง"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSection(section.id, {
                                enabled: !section.enabled,
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${
                              section.enabled
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                            }`}
                          >
                            {section.enabled ? (
                              <>
                                <Eye className="w-3.5 h-3.5" /> แสดงผล
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3.5 h-3.5" /> ซ่อนไว้
                              </>
                            )}
                          </button>
                          {!isCover && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSection(section.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              title="ลบหมวดหมู่นี้"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            ชื่อหัวข้อภาษาไทย *
                          </label>
                          <input
                            type="text"
                            value={section.titleTh}
                            onChange={(e) =>
                              handleUpdateSection(section.id, {
                                titleTh: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            ชื่อภาษาอังกฤษ
                          </label>
                          <input
                            type="text"
                            value={section.titleEn}
                            onChange={(e) =>
                              handleUpdateSection(section.id, {
                                titleEn: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            ประเภทหมวดหมู่
                          </label>
                          {isCover ? (
                            <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500">
                              หน้าปกอัตโนมัติ
                            </div>
                          ) : (
                            <select
                              value={section.type}
                              onChange={(e) =>
                                handleUpdateSection(section.id, {
                                  type: e.target.value as PortfolioSectionType,
                                })
                              }
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-slate-800 bg-white focus:outline-none focus:border-slate-400"
                            >
                              {SECTION_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        <div className="sm:col-span-12">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            คำอธิบาย / แนวทางสำหรับครูผู้บันทึก
                          </label>
                          <input
                            type="text"
                            value={section.description}
                            onChange={(e) =>
                              handleUpdateSection(section.id, {
                                description: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-slate-400"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500 hidden sm:block">
            สิทธิ์แก้ไขเท็มเพลต: เฉพาะผู้ดูแลระบบ (Admin) และฝ่ายวิชาการ (Academic)
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold whitespace-nowrap transition-colors"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className={`px-5 py-2 rounded-xl text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap transition-colors disabled:opacity-60 ${theme.bgSolid} ${theme.bgSolidHover}`}
            >
              <Save className="w-4 h-4" />
              {saving ? 'กำลังบันทึก...' : 'บันทึกเท็มเพลตโรงเรียน'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
