import React, { useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Download, Loader2, User, Star, AlertCircle } from 'lucide-react';
import {
  PortfolioSectionConfig,
  SchoolPortfolioTemplate,
  StudentPortfolioEntry,
} from '../types';
import { PDFPrintHelper } from './PDFPrintHelper';
import {
  DEFAULT_SCHOOL_EMBLEM_URL,
  formatThaiFullDate,
  formatThaiShortDate,
  getPortfolioTheme,
  getRoleDisplayLabel,
} from '../lib/portfolioDefaults';
import { useSchoolConfig } from '../contexts/SchoolConfigContext';

export interface PortfolioStudentProfile {
  id: string;
  studentId: string;
  firstName: string;
  lastName: string;
  nickname?: string;
  photoURL?: string;
  grade: string;
  dob?: string;
  bloodType?: string;
  fatherName?: string;
  motherName?: string;
  parentPhone?: string;
}

interface PortfolioPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: PortfolioStudentProfile;
  template: SchoolPortfolioTemplate;
  entries: StudentPortfolioEntry[];
  customLogo?: string | null;
  defaultAcademicYear?: string;
}

interface PaginatedSectionPage {
  section: PortfolioSectionConfig;
  sectionIndex: number;
  pageInSection: number;
  totalPagesInSection: number;
  items: StudentPortfolioEntry[];
}

export const PortfolioPrintModal: React.FC<PortfolioPrintModalProps> = ({
  isOpen,
  onClose,
  student,
  template,
  entries,
  customLogo,
  defaultAcademicYear = '2568',
}) => {
  const { logoUrl } = useSchoolConfig();
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportProgress, setExportProgress] = useState<string>('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [emblemFailed, setEmblemFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const pagesContainerRef = useRef<HTMLDivElement | null>(null);

  const availableYears = useMemo(() => {
    const years: string[] = Array.from(
      new Set<string>(entries.map((e) => e.academicYear).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a));
    return years;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (selectedYear === 'all') return entries;
    return entries.filter((e) => e.academicYear === selectedYear);
  }, [entries, selectedYear]);

  const activeSections = useMemo(
    () => template.sections.filter((s) => s.enabled).sort((a, b) => a.order - b.order),
    [template.sections]
  );

  const hasCoverProfileSection = activeSections.some(
    (s) => s.type === 'cover_profile'
  );
  const contentSections = activeSections.filter(
    (s) => s.type !== 'cover_profile'
  );

  // Automatically paginate entries per section so cards/images never split across A4 sheets
  const sectionPages = useMemo<PaginatedSectionPage[]>(() => {
    const pages: PaginatedSectionPage[] = [];

    contentSections.forEach((section, secIdx) => {
      const secEntries = filteredEntries.filter((e) => e.sectionId === section.id);
      if (secEntries.length === 0) return;

      const chunks: StudentPortfolioEntry[][] = [];
      let currentChunk: StudentPortfolioEntry[] = [];
      let currentWeight = 0;

      // Weight budget = 4 units per A4 page:
      // - Entry with 3-4 images: 3 units (own spacious slot or paired with 1 text note)
      // - Entry with 1-2 images: 2 units (fits 2 illustrated entries cleanly per A4 page)
      // - Text-only entry: 1.3 units (fits up to 3 text notes per A4 page)
      secEntries.forEach((entry) => {
        const imgCount = entry.images?.length || 0;
        const entryWeight = imgCount >= 3 ? 3 : imgCount >= 1 ? 2 : 1.3;
        if (currentChunk.length > 0 && currentWeight + entryWeight > 4.05) {
          chunks.push(currentChunk);
          currentChunk = [entry];
          currentWeight = entryWeight;
        } else {
          currentChunk.push(entry);
          currentWeight += entryWeight;
        }
      });

      if (currentChunk.length > 0) {
        chunks.push(currentChunk);
      }

      chunks.forEach((items, chunkIdx) => {
        pages.push({
          section,
          sectionIndex: secIdx + 1,
          pageInSection: chunkIdx + 1,
          totalPagesInSection: chunks.length,
          items,
        });
      });
    });

    return pages;
  }, [contentSections, filteredEntries]);

  if (!isOpen) return null;

  const theme = getPortfolioTheme(template.themeColor);
  const emblemUrl = template.customEmblemUrl || customLogo || logoUrl;
  const fullName = `${student.firstName} ${student.lastName}`.trim();
  const displayYear =
    selectedYear === 'all'
      ? availableYears.length > 0
        ? availableYears.join(', ')
        : defaultAcademicYear
      : selectedYear;

  const featuredEntries = filteredEntries.filter((e) => e.isFeatured).slice(0, 6);
  const totalPages = (hasCoverProfileSection ? 2 : 1) + sectionPages.length;

  const handleDownloadPDF = async () => {
    if (!pagesContainerRef.current) return;
    setExportError(null);
    setExportingPdf(true);

    try {
      const pageNodes: HTMLElement[] = Array.from(
        pagesContainerRef.current.querySelectorAll('.portfolio-a4-page')
      ) as HTMLElement[];
      if (pageNodes.length === 0) {
        setExportError('ไม่พบหน้าเอกสารสำหรับสร้างไฟล์ PDF');
        return;
      }

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      for (let i = 0; i < pageNodes.length; i++) {
        setExportProgress(`กำลังสร้างไฟล์ PDF หน้า ${i + 1} / ${pageNodes.length}...`);
        const node = pageNodes[i];

        const canvas = await html2canvas(node, {
          scale: 2,
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          logging: false,
          windowWidth: node.scrollWidth,
          windowHeight: node.scrollHeight,
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        if (i > 0) pdf.addPage('a4', 'portrait');
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }

      const safeFileName = `Portfolio_${student.studentId || student.id}_${student.firstName.replace(/\s+/g, '_')}.pdf`;
      pdf.save(safeFileName);
      setExportProgress('');
    } catch (err) {
      console.error('PDF export error:', err);
      setExportError(
        'ไม่สามารถสร้างไฟล์ PDF อัตโนมัติได้ในสภาพแวดล้อมนี้ กรุณากดปุ่ม "พิมพ์ / บันทึก PDF" เพื่อสั่งพิมพ์เป็น PDF จากเบราว์เซอร์'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <PDFPrintHelper
      layout="portrait"
      onClose={onClose}
      documentTitle={`Portfolio_${student.studentId}_${fullName}`}
      extraControls={
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none"
            aria-label="เลือกปีการศึกษา"
          >
            <option value="all">ทุกปีการศึกษา ({entries.length} รายการ)</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                ปีการศึกษา {yr}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={exportingPdf}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {exportingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {exportingPdf ? exportProgress || 'กำลังสร้าง PDF...' : 'ดาวน์โหลดไฟล์ PDF (A4)'}
          </button>
        </div>
      }
    >
      {exportError && (
        <div className="print:hidden w-[210mm] max-w-full mb-4 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{exportError}</span>
        </div>
      )}

      <div ref={pagesContainerRef} className="flex flex-col items-center">
        {/* ================= PAGE 1: FULL A4 COVER ================= */}
        <div
          className="portfolio-a4-page print-container w-[210mm] h-[297mm] bg-white shadow-xl print:shadow-none mx-auto mb-8 print:mb-0 relative overflow-hidden text-slate-900 box-border"
          style={{
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
          }}
        >
          {template.coverStyle === 'classic' ? (
            <div className="w-full h-full p-[14mm] box-border">
              <div
                className="w-full h-full border-[3px] p-[2mm] box-border"
                style={{ borderColor: theme.hexPrimary }}
              >
                <div
                  className="w-full h-full border px-[14mm] py-[14mm] flex flex-col justify-between box-border"
                  style={{ borderColor: theme.hexBorder }}
                >
                  {/* Top school header */}
                  <div className="text-center space-y-3">
                    {template.showSchoolEmblem && (
                      <div className="w-24 h-24 mx-auto flex items-center justify-center">
                        {!emblemFailed ? (
                          <img
                            src={emblemUrl}
                            alt="ตราโรงเรียน"
                            referrerPolicy="no-referrer"
                            crossOrigin="anonymous"
                            onError={() => setEmblemFailed(true)}
                            className="w-24 h-24 object-contain"
                          />
                        ) : (
                          <div
                            className="w-20 h-20 rounded-full flex items-center justify-center text-white text-lg font-bold"
                            style={{ backgroundColor: theme.hexPrimary }}
                          >
                            ร.ร.
                          </div>
                        )}
                      </div>
                    )}
                    <div>
                      <h1 className="text-2xl font-bold text-slate-900 tracking-wide">
                        {template.schoolNameTh}
                      </h1>
                      {template.schoolNameEn && (
                        <p className="text-xs tracking-[0.22em] text-slate-500 uppercase mt-1">
                          {template.schoolNameEn}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Center portfolio title + portrait */}
                  <div className="text-center space-y-5 my-4">
                    <div
                      className="w-24 h-0.5 mx-auto"
                      style={{ backgroundColor: theme.hexPrimary }}
                    />
                    <div>
                      <p
                        className="text-xs font-semibold tracking-[0.28em] uppercase mb-2"
                        style={{ color: theme.hexPrimary }}
                      >
                        {template.coverTitleEn || 'STUDENT PORTFOLIO'}
                      </p>
                      <h2
                        className="text-4xl font-bold tracking-tight"
                        style={{ color: theme.hexDark }}
                      >
                        {template.coverTitleTh}
                      </h2>
                    </div>

                    {/* Student portrait */}
                    <div className="pt-2">
                      <div
                        className="w-40 h-48 mx-auto rounded-2xl overflow-hidden border-2 bg-slate-50 flex items-center justify-center"
                        style={{ borderColor: theme.hexBorder }}
                      >
                        {student.photoURL && !avatarFailed ? (
                          <img
                            src={student.photoURL}
                            alt={fullName}
                            referrerPolicy="no-referrer"
                            crossOrigin="anonymous"
                            onError={() => setAvatarFailed(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-16 h-16 text-slate-300" />
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2">
                      <p className="text-2xl font-bold text-slate-900">{fullName}</p>
                      {student.nickname && (
                        <p className="text-base text-slate-600">
                          ชื่อเล่น {student.nickname}
                        </p>
                      )}
                      <p className="text-sm text-slate-600 tabular-nums pt-1">
                        รหัสนักเรียน {student.studentId || '-'} · ชั้น {student.grade || '-'} · ปีการศึกษา {displayYear}
                      </p>
                    </div>
                  </div>

                  {/* Bottom motto */}
                  <div className="text-center border-t border-slate-200 pt-5 space-y-1.5">
                    {template.motto && (
                      <p className="text-sm text-slate-700 font-medium">
                        “{template.motto}”
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400">
                      {template.footerNote}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Modern Editorial Cover */
            <div className="w-full h-full flex flex-col justify-between box-border">
              <div
                className="px-[18mm] pt-[18mm] pb-[16mm] text-white"
                style={{ backgroundColor: theme.hexPrimary }}
              >
                <div className="flex items-center justify-between gap-6">
                  <div className="space-y-1">
                    <p className="text-lg font-bold">{template.schoolNameTh}</p>
                    {template.schoolNameEn && (
                      <p className="text-[11px] tracking-[0.2em] uppercase opacity-80">
                        {template.schoolNameEn}
                      </p>
                    )}
                  </div>
                  {template.showSchoolEmblem && (
                    <div className="w-20 h-20 rounded-2xl bg-white p-2 flex items-center justify-center shrink-0">
                      {!emblemFailed ? (
                        <img
                          src={emblemUrl}
                          alt="ตราโรงเรียน"
                          referrerPolicy="no-referrer"
                          crossOrigin="anonymous"
                          onError={() => setEmblemFailed(true)}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span
                          className="text-sm font-bold"
                          style={{ color: theme.hexPrimary }}
                        >
                          ร.ร.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-12 space-y-2">
                  <p className="text-xs tracking-[0.3em] uppercase opacity-80">
                    {template.coverTitleEn || 'STUDENT PORTFOLIO'}
                  </p>
                  <h1 className="text-4xl font-bold tracking-tight">
                    {template.coverTitleTh}
                  </h1>
                  <p className="text-sm opacity-90 pt-1 tabular-nums">
                    ปีการศึกษา {displayYear}
                  </p>
                </div>
              </div>

              <div className="flex-1 px-[18mm] py-[16mm] flex flex-col justify-between bg-white">
                <div className="flex items-center gap-8 my-auto">
                  <div
                    className="w-44 h-56 rounded-2xl overflow-hidden border bg-slate-50 flex items-center justify-center shrink-0"
                    style={{ borderColor: theme.hexBorder }}
                  >
                    {student.photoURL && !avatarFailed ? (
                      <img
                        src={student.photoURL}
                        alt={fullName}
                        referrerPolicy="no-referrer"
                        crossOrigin="anonymous"
                        onError={() => setAvatarFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-16 h-16 text-slate-300" />
                    )}
                  </div>

                  <div className="space-y-3 min-w-0">
                    <p
                      className="text-xs font-semibold tracking-[0.2em] uppercase"
                      style={{ color: theme.hexPrimary }}
                    >
                      STUDENT PROFILE
                    </p>
                    <h2 className="text-3xl font-bold text-slate-900 leading-tight">
                      {fullName}
                    </h2>
                    {student.nickname && (
                      <p className="text-base text-slate-600">
                        ชื่อเล่น {student.nickname}
                      </p>
                    )}
                    <div className="pt-3 space-y-1.5 text-sm text-slate-700 tabular-nums border-t border-slate-200">
                      <p>
                        <span className="text-slate-500">รหัสนักเรียน:</span>{' '}
                        <span className="font-semibold">{student.studentId || '-'}</span>
                      </p>
                      <p>
                        <span className="text-slate-500">ระดับชั้น:</span>{' '}
                        <span className="font-semibold">{student.grade || '-'}</span>
                      </p>
                      <p>
                        <span className="text-slate-500">จำนวนผลงานที่บันทึก:</span>{' '}
                        <span className="font-semibold">{filteredEntries.length} รายการ</span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-5 flex items-end justify-between gap-4">
                  <p className="text-sm text-slate-600 max-w-[75%]">
                    {template.motto}
                  </p>
                  <p className="text-[11px] text-slate-400 text-right shrink-0">
                    {template.footerNote}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ================= PAGE 2: PERSONAL PROFILE & OVERVIEW ================= */}
        {hasCoverProfileSection && (
          <div
            className="portfolio-a4-page print-container w-[210mm] h-[297mm] bg-white shadow-xl print:shadow-none mx-auto mb-8 print:mb-0 relative overflow-hidden text-slate-900 px-[16mm] py-[14mm] flex flex-col justify-between box-border"
            style={{
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact',
            }}
          >
            <div className="space-y-6">
              {/* Running page header */}
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <p
                    className="text-[11px] font-semibold uppercase tracking-[0.2em]"
                    style={{ color: theme.hexPrimary }}
                  >
                    PERSONAL PROFILE &amp; SUMMARY
                  </p>
                  <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                    ประวัติส่วนตัวนักเรียนและสารบัญผลงาน
                  </h2>
                </div>
                <p className="text-xs text-slate-500 text-right">
                  {template.schoolNameTh}
                </p>
              </div>

              {/* Student personal info table */}
              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/40">
                <div className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm">
                  <div className="flex justify-between border-b border-slate-200/80 pb-2">
                    <span className="text-slate-500">ชื่อ - นามสกุล</span>
                    <span className="font-semibold text-slate-900">{fullName}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200/80 pb-2">
                    <span className="text-slate-500">ชื่อเล่น</span>
                    <span className="font-semibold text-slate-900">
                      {student.nickname || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200/80 pb-2">
                    <span className="text-slate-500">รหัสนักเรียน</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {student.studentId || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200/80 pb-2">
                    <span className="text-slate-500">ระดับชั้น</span>
                    <span className="font-semibold text-slate-900">
                      {student.grade || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200/80 pb-2">
                    <span className="text-slate-500">วันเดือนปีเกิด</span>
                    <span className="font-semibold text-slate-900">
                      {formatThaiFullDate(student.dob)}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200/80 pb-2">
                    <span className="text-slate-500">หมู่เลือด</span>
                    <span className="font-semibold text-slate-900">
                      {student.bloodType || 'ไม่ระบุ'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200/80 pb-2">
                    <span className="text-slate-500">ชื่อบิดา</span>
                    <span className="font-semibold text-slate-900">
                      {student.fatherName || 'ไม่ระบุ'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200/80 pb-2">
                    <span className="text-slate-500">ชื่อมารดา</span>
                    <span className="font-semibold text-slate-900">
                      {student.motherName || 'ไม่ระบุ'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Section Summary / Table of Contents */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  สารบัญหมวดหมู่ในแฟ้มสะสมผลงาน
                </h3>
                <div className="divide-y divide-slate-200 border-y border-slate-200">
                  {contentSections.map((sec, idx) => {
                    const count = filteredEntries.filter(
                      (e) => e.sectionId === sec.id
                    ).length;
                    return (
                      <div
                        key={sec.id}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-baseline gap-3">
                          <span
                            className="font-mono text-sm font-bold tabular-nums"
                            style={{ color: theme.hexPrimary }}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <div>
                            <p className="text-sm font-bold text-slate-900">
                              {sec.titleTh}
                            </p>
                            {sec.titleEn && (
                              <p className="text-xs text-slate-500">{sec.titleEn}</p>
                            )}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-slate-600 tabular-nums shrink-0">
                          {count} รายการ
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Featured Highlights */}
              {featuredEntries.length > 0 && (
                <div className="space-y-3 pt-1">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-amber-500" />
                    ผลงานเด่นประจำเล่มที่คัดเลือกไว้
                  </h3>
                  <div className="space-y-2">
                    {featuredEntries.map((item) => {
                      const secName =
                        contentSections.find((s) => s.id === item.sectionId)
                          ?.titleTh || '';
                      return (
                        <div
                          key={item.id}
                          className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white flex items-baseline justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-slate-500">
                              {[
                                secName,
                                item.subjectOrCategory,
                                item.achievementLevel,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                          <span className="text-xs text-slate-500 tabular-nums shrink-0">
                            {item.activityDate
                              ? formatThaiShortDate(item.activityDate)
                              : `ปี ${item.academicYear}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-[11px] text-slate-500">
              <span>{template.footerNote}</span>
              <span className="tabular-nums font-medium">
                หน้า 2 / {totalPages}
              </span>
            </div>
          </div>
        )}

        {/* ================= PAGE 3+: AUTO-PAGINATED SECTION PAGES ================= */}
        {sectionPages.map((pg, idx) => {
          const pageNumber = (hasCoverProfileSection ? 3 : 2) + idx;
          return (
            <div
              key={`${pg.section.id}-p${pg.pageInSection}`}
              className="portfolio-a4-page print-container w-[210mm] h-[297mm] bg-white shadow-xl print:shadow-none mx-auto mb-8 print:mb-0 relative overflow-hidden text-slate-900 px-[16mm] py-[14mm] flex flex-col justify-between box-border"
              style={{
                WebkitPrintColorAdjust: 'exact',
                printColorAdjust: 'exact',
              }}
            >
              <div className="space-y-5 flex-1 overflow-hidden">
                {/* Section running header */}
                <div className="flex items-end justify-between border-b-2 pb-2.5" style={{ borderColor: theme.hexPrimary }}>
                  <div>
                    <p
                      className="text-[11px] font-semibold uppercase tracking-[0.2em] tabular-nums"
                      style={{ color: theme.hexPrimary }}
                    >
                      SECTION {String(pg.sectionIndex).padStart(2, '0')} · {pg.section.titleEn}
                    </p>
                    <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                      {pg.section.titleTh}
                      {pg.totalPagesInSection > 1 && (
                        <span className="text-sm font-medium text-slate-500 ml-2 tabular-nums">
                          ({pg.pageInSection}/{pg.totalPagesInSection})
                        </span>
                      )}
                    </h2>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    <p className="font-semibold text-slate-700">{fullName}</p>
                    <p className="tabular-nums">ชั้น {student.grade}</p>
                  </div>
                </div>

                {/* Entries on this A4 sheet */}
                <div className="space-y-5">
                  {pg.items.map((entry) => {
                    const metaLine = [
                      entry.subjectOrCategory,
                      entry.achievementLevel,
                      entry.activityDate
                        ? formatThaiShortDate(entry.activityDate)
                        : `ภาคเรียนที่ ${entry.semester}/${entry.academicYear}`,
                      `บันทึกโดย ${entry.createdByName} (${getRoleDisplayLabel(entry.createdByRole)})`,
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    const imgs = entry.images || [];

                    return (
                      <article
                        key={entry.id}
                        className="print-break-avoid border border-slate-200 rounded-xl p-4 bg-white space-y-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-3">
                            <h3 className="text-base font-bold text-slate-900 leading-snug">
                              {entry.title}
                            </h3>
                            {entry.isFeatured && (
                              <span
                                className="text-[11px] font-semibold shrink-0 flex items-center gap-1"
                                style={{ color: theme.hexPrimary }}
                              >
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                                ผลงานเด่น
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">{metaLine}</p>
                        </div>

                        {imgs.length > 0 && (
                          <div
                            className={`grid gap-3 ${
                              imgs.length === 1
                                ? 'grid-cols-1 max-w-[118mm]'
                                : 'grid-cols-2'
                            }`}
                          >
                            {imgs.slice(0, 4).map((img, iIdx) => (
                              <figure key={iIdx} className="space-y-1">
                                <div className="aspect-[4/3] w-full rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                                  <img
                                    src={img.url}
                                    alt={img.caption || entry.title}
                                    referrerPolicy="no-referrer"
                                    crossOrigin="anonymous"
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                {img.caption && (
                                  <figcaption className="text-[11px] text-slate-500 leading-snug">
                                    {img.caption}
                                  </figcaption>
                                )}
                              </figure>
                            ))}
                          </div>
                        )}

                        {entry.description && (
                          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                            {entry.description}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>

              {/* Footer */}
              <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-[11px] text-slate-500">
                <span>{template.footerNote}</span>
                <span className="tabular-nums font-medium">
                  หน้า {pageNumber} / {totalPages}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </PDFPrintHelper>
  );
};
