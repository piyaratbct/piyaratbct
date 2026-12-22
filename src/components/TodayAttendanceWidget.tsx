import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  Clock,
  Printer,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  BellRing,
  ArrowRight,
  CalendarOff,
  Loader2,
  History,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { collection, query, where, onSnapshot, doc, writeBatch } from 'firebase/firestore';
import { Student, AttendanceSession, Teacher } from '../types';
import { hasAnyRole } from '../lib/roleUtils';
import { DailyAttendanceReportModal } from './DailyAttendanceReportModal';
import { RetroactiveAttendanceAuditModal } from './RetroactiveAttendanceAuditModal';
import {
  computeDailyAttendanceCompleteness,
  formatThaiShortDate,
  getBangkokTodayDate,
  getAuthoritativeSessionsByGrade,
  RetroactiveAttendanceAudit,
} from '../lib/dailyAttendanceUtils';

interface TodayAttendanceWidgetProps {
  students: Student[];
  teachers?: Teacher[];
  currentTeacher?: Teacher;
  semester?: string;
  academicYear?: string;
  todaySessions?: AttendanceSession[];
  holidays?: Array<{ date: string; name?: string } | string>;
  termStartDate?: string;
  termEndDate?: string;
  retroactiveAudit?: RetroactiveAttendanceAudit | null;
  onOpenRetroactiveAudit?: () => void;
  onNavigateToAttendance?: (gradeLevel: string, date?: string) => void;
}

export function TodayAttendanceWidget({
  students,
  teachers = [],
  currentTeacher,
  semester = '1',
  academicYear = '2567',
  todaySessions,
  holidays: propHolidays,
  termStartDate,
  termEndDate,
  retroactiveAudit,
  onOpenRetroactiveAudit,
  onNavigateToAttendance,
}: TodayAttendanceWidgetProps) {
  const [internalSessions, setInternalSessions] = useState<AttendanceSession[]>([]);
  const [internalHolidays, setInternalHolidays] = useState<Array<{ date: string; name?: string }>>([]);
  const [loading, setLoading] = useState(todaySessions === undefined);
  const [showDailyReportModal, setShowDailyReportModal] = useState(false);
  const [showLocalRetroModal, setShowLocalRetroModal] = useState(false);
  const [showIncompleteDetails, setShowIncompleteDetails] = useState(true);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [remindedToday, setRemindedToday] = useState(false);

  // Get today's date in YYYY-MM-DD format (Bangkok timezone)
  const today = getBangkokTodayDate();

  // Only open internal attendanceSessions listener if parent didn't pass todaySessions
  useEffect(() => {
    if (todaySessions !== undefined) {
      setLoading(false);
      return;
    }

    const q = query(collection(db, 'attendanceSessions'), where('date', '==', today));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fetchedSessions: AttendanceSession[] = [];
        snapshot.forEach((docSnap) => {
          fetchedSessions.push({ id: docSnap.id, ...docSnap.data() } as AttendanceSession);
        });
        setInternalSessions(fetchedSessions);
        setLoading(false);
      },
      (error) => {
        const msg = error?.message || String(error);
        if (
          msg.includes('Quota') ||
          msg.includes('quota') ||
          msg.includes('resource-exhausted') ||
          msg.includes('Free daily read')
        ) {
          console.warn(
            'Notice: Quota limit reached in TodayAttendanceWidget, serving available cached attendance sessions.'
          );
        } else {
          console.error('Error fetching today attendance:', error);
        }
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [today, todaySessions]);

  // Only open internal schoolCalendar listener if parent didn't pass holidays
  useEffect(() => {
    if (propHolidays !== undefined || !academicYear || !semester) return;
    const calendarDocId = `${academicYear}_${semester}`;
    const unsub = onSnapshot(
      doc(db, 'schoolCalendar', calendarDocId),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (Array.isArray(data.holidays)) {
            setInternalHolidays(data.holidays);
          }
        }
      },
      () => {
        // Ignore holiday read errors silently
      }
    );
    return () => unsub();
  }, [academicYear, semester, propHolidays]);

  const sessions = todaySessions !== undefined ? todaySessions : internalSessions;
  const holidays = propHolidays !== undefined ? propHolidays : internalHolidays;

  const completeness = useMemo(
    () =>
      computeDailyAttendanceCompleteness({
        date: today,
        students,
        sessions,
        teachers,
        holidays,
      }),
    [today, students, sessions, teachers, holidays]
  );

  // Authoritative session per grade (prefer homeroom, else latest updated)
  const validSessions = useMemo(
    () => Array.from(getAuthoritativeSessionsByGrade(sessions).values()),
    [sessions]
  );

  // Active students only (strictly exclude transferred or resigned students)
  const activeStudents = useMemo(
    () => students.filter((s) => s.status !== 'inactive' && s.status !== 'graduated'),
    [students]
  );
  const activeStudentIds = useMemo(() => new Set(activeStudents.map((s) => s.id)), [activeStudents]);

  // Categorize students by level
  const kgStudents = activeStudents.filter((s) => (s.gradeLevel || '').includes('อนุบาล'));
  const prStudents = activeStudents.filter((s) => (s.gradeLevel || '').includes('ประถม'));

  const totalKg = kgStudents.length;
  const totalPr = prStudents.length;
  const totalStudents = activeStudents.length;

  let presentKg = 0;
  let presentPr = 0;

  let absentKg = 0;
  let absentPr = 0;

  let checkedKg = 0;
  let checkedPr = 0;

  // Compute attendance from sessions strictly for active students
  validSessions.forEach((session) => {
    const isKg = (session.gradeLevel || '').includes('อนุบาล');
    const isPr = (session.gradeLevel || '').includes('ประถม');

    const activeEntries = Object.entries(session.attendanceData || {}).filter(([studentId]) =>
      activeStudentIds.has(studentId)
    );

    const present = activeEntries.filter(([, s]) => s === 'present' || s === 'late').length;
    const absent = activeEntries.filter(([, s]) => s === 'absent' || s === 'sick' || s === 'leave').length;

    if (isKg) {
      presentKg += present;
      absentKg += absent;
      checkedKg += activeEntries.length;
    } else if (isPr) {
      presentPr += present;
      absentPr += absent;
      checkedPr += activeEntries.length;
    }
  });

  const presentTotal = presentKg + presentPr;
  const absentTotal = absentKg + absentPr;
  const checkedTotal = checkedKg + checkedPr;

  const kgPercent = totalKg > 0 ? (presentKg / totalKg) * 100 : 0;
  const prPercent = totalPr > 0 ? (presentPr / totalPr) * 100 : 0;
  const totalPercent = totalStudents > 0 ? (presentTotal / totalStudents) * 100 : 0;

  // Check if current teacher's homeroom class is among incomplete classes
  const myIncompleteRooms = useMemo(() => {
    if (!currentTeacher) return [];
    const myGrades = [currentTeacher.homeroomClass, currentTeacher.coHomeroomClass].filter(Boolean);
    if (myGrades.length === 0) return [];
    return completeness.incompleteGrades.filter((g) => myGrades.includes(g.gradeLevel));
  }, [currentTeacher, completeness.incompleteGrades]);

  const canSendReminders = hasAnyRole(currentTeacher, [
    'admin',
    'deputy',
    'academic',
    'discipline',
    'staff',
  ]);

  const handleSendHomeroomReminders = async () => {
    if (!currentTeacher || sendingReminders || completeness.incompleteGrades.length === 0) return;

    const targetMap = new Map<string, { teacher: Teacher; grades: string[] }>();
    completeness.incompleteGrades.forEach((item) => {
      item.homeroomTeachers.forEach((t) => {
        if (!t.id) return;
        const existing = targetMap.get(t.id);
        if (existing) {
          if (!existing.grades.includes(item.gradeLevel)) {
            existing.grades.push(item.gradeLevel);
          }
        } else {
          targetMap.set(t.id, { teacher: t, grades: [item.gradeLevel] });
        }
      });
    });

    if (targetMap.size === 0) {
      window.dispatchEvent(
        new CustomEvent('app-custom-toast', {
          detail: {
            title: 'ไม่พบข้อมูลครูประจำชั้น',
            message: 'ห้องที่ยังบันทึกไม่ครบยังไม่ได้กำหนดครูประจำชั้นในระบบ',
            type: 'warning',
          },
        })
      );
      return;
    }

    setSendingReminders(true);
    try {
      const batch = writeBatch(db);
      const senderName = currentTeacher.thaiName || currentTeacher.displayName || 'ผู้ดูแลระบบ';
      const nowIso = new Date().toISOString();

      targetMap.forEach(({ grades }, teacherId) => {
        const notifRef = doc(collection(db, 'notifications'));
        const gradesLabel = grades.join(', ');
        batch.set(notifRef, {
          id: notifRef.id,
          userId: teacherId,
          type: 'daily_attendance_reminder',
          gradeLevel: grades[0],
          date: today,
          message: `แจ้งเตือนสถิติประจำวัน (${today}): กรุณาบันทึกการเช็กชื่อชั้น ${gradesLabel} ให้ครบถ้วน (ส่งโดย ${senderName})`,
          read: false,
          createdAt: nowIso,
        });
      });

      await batch.commit();
      setRemindedToday(true);
      window.dispatchEvent(
        new CustomEvent('app-custom-toast', {
          detail: {
            title: 'ส่งแจ้งเตือนเรียบร้อยแล้ว',
            message: `ส่งแจ้งเตือนไปยังครูประจำชั้นที่ยังบันทึกสถิติไม่ครบจำนวน ${targetMap.size} ท่านแล้ว`,
            type: 'success',
          },
        })
      );
    } catch (error) {
      console.error('Error sending daily attendance reminders:', error);
      window.dispatchEvent(
        new CustomEvent('app-custom-toast', {
          detail: {
            title: 'ไม่สามารถส่งแจ้งเตือนได้',
            message: 'เกิดข้อผิดพลาดในการส่งข้อความแจ้งเตือน กรุณาลองใหม่อีกครั้ง',
            type: 'error',
          },
        })
      );
    } finally {
      setSendingReminders(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm animate-pulse h-32 flex items-center justify-center">
        <div className="text-slate-400 text-sm font-medium">กำลังโหลดข้อมูลการมาเรียน...</div>
      </div>
    );
  }

  const thaiDateStr = new Date().toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    timeZone: 'Asia/Bangkok',
  });

  const showIncompleteWarning = completeness.isSchoolDay && completeness.incompleteGrades.length > 0;

  // Retroactive summary for current teacher's homeroom vs school-wide
  const myRetroMissedInfo = useMemo(() => {
    if (!retroactiveAudit || !currentTeacher) return { totalMissedDays: 0, grades: [] as Array<{ gradeLevel: string; dates: string[] }> };
    const myGrades = [currentTeacher.homeroomClass, currentTeacher.coHomeroomClass].filter(Boolean) as string[];
    if (myGrades.length === 0) return { totalMissedDays: 0, grades: [] as Array<{ gradeLevel: string; dates: string[] }> };
    const matched = retroactiveAudit.byGradeSummary
      .filter((g) => myGrades.includes(g.gradeLevel) && g.incompleteDates.length > 0)
      .map((g) => ({ gradeLevel: g.gradeLevel, dates: g.incompleteDates }));
    const uniqueDates = new Set<string>();
    matched.forEach((m) => m.dates.forEach((d) => uniqueDates.add(d)));
    return { totalMissedDays: uniqueDates.size, grades: matched };
  }, [retroactiveAudit, currentTeacher]);

  const retroIncompleteDaysCount = retroactiveAudit ? retroactiveAudit.incompleteDays.length : 0;
  const retroPartialDaysCount = retroactiveAudit ? retroactiveAudit.partialSchoolDays.length : 0;

  const handleOpenRetro = () => {
    if (onOpenRetroactiveAudit) {
      onOpenRetroactiveAudit();
    } else {
      setShowLocalRetroModal(true);
    }
  };

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col mb-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-500" />
            สรุปยอดนักเรียนวันนี้
          </h3>
          <p className="text-xs text-slate-500 font-medium mt-0.5">{thaiDateStr} (อัปเดตเรียลไทม์)</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!completeness.isSchoolDay ? (
            <div className="bg-slate-100 px-3 py-1.5 rounded-full flex items-center gap-1.5 border border-slate-200">
              <CalendarOff className="h-3.5 w-3.5 text-slate-500" />
              <span className="text-xs font-bold text-slate-600">
                {completeness.isHoliday
                  ? `วันหยุดเรียน${completeness.holidayName ? ` (${completeness.holidayName})` : ''}`
                  : 'วันหยุดเสาร์-อาทิตย์'}
              </span>
            </div>
          ) : completeness.isComplete ? (
            <div className="bg-emerald-50 px-3 py-1.5 rounded-full flex items-center gap-1.5 border border-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span className="text-xs font-bold text-emerald-700">
                บันทึกครบทุกห้อง ({completeness.completeGrades.length}/{completeness.totalActiveGrades} ห้อง)
              </span>
            </div>
          ) : (
            <div className="bg-amber-50 px-3 py-1.5 rounded-full flex items-center gap-1.5 border border-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              <span className="text-xs font-bold text-amber-800">
                บันทึกแล้ว {completeness.completeGrades.length}/{completeness.totalActiveGrades} ห้อง (ยังไม่ครบ{' '}
                {completeness.incompleteGrades.length} ห้อง)
              </span>
            </div>
          )}

          <div className="bg-indigo-50 px-3 py-1.5 rounded-full flex items-center gap-1.5 border border-indigo-100">
            <Clock className="h-3.5 w-3.5 text-indigo-500" />
            <span className="text-xs font-bold text-indigo-700">
              เช็คแล้ว {checkedTotal} / {totalStudents} คน
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenRetro}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold shadow-xs transition-all border active:scale-95 ${
              retroIncompleteDaysCount > 0
                ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
            }`}
            title="ตรวจสอบสถิติการเช็กชื่อย้อนหลังอัตโนมัติ"
          >
            <History className="h-3.5 w-3.5 text-amber-600" />
            <span>ตรวจสอบย้อนหลัง</span>
            {retroIncompleteDaysCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black leading-tight">
                {retroIncompleteDaysCount} วัน
              </span>
            )}
          </button>

          <button
            onClick={() => setShowDailyReportModal(true)}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold shadow-sm transition-all hover:shadow active:scale-95"
            title="พิมพ์สถิตินักเรียนประจำวัน (PDF)"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>พิมพ์สถิติประจำวัน (PDF)</span>
          </button>
        </div>
      </div>

      {/* Automatic Retroactive Incomplete Strip (Past 7 School Days) */}
      {retroactiveAudit && retroIncompleteDaysCount > 0 && (
        <div className="mb-3.5 rounded-xl border border-violet-200 bg-gradient-to-r from-violet-50/80 via-indigo-50/50 to-amber-50/50 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start sm:items-center gap-2 text-xs text-slate-800">
            <History className="h-4 w-4 text-violet-600 shrink-0 mt-0.5 sm:mt-0" />
            <div className="leading-snug">
              {myRetroMissedInfo.totalMissedDays > 0 ? (
                <span>
                  <b className="text-rose-700">พบวันย้อนหลังที่ห้องประจำชั้นของคุณยังไม่ได้เช็กชื่อ:</b>{' '}
                  {myRetroMissedInfo.grades
                    .map(
                      (g) =>
                        `${g.gradeLevel} (${g.dates.length} วัน เช่น ${g.dates
                          .slice(0, 2)
                          .map(formatThaiShortDate)
                          .join(', ')})`
                    )
                    .join(' • ')}
                </span>
              ) : (
                <span>
                  <b className="text-violet-900">ตรวจสอบย้อนหลังอัตโนมัติ ({retroactiveAudit.dates.length} วันเรียนล่าสุด):</b>{' '}
                  พบ <b className="text-rose-700">{retroIncompleteDaysCount} วัน</b> ที่ยังบันทึกสถิติไม่ครบ
                  {retroPartialDaysCount > 0 && (
                    <span className="text-amber-800 font-bold">
                      {' '}(ขาดบางห้อง {retroPartialDaysCount} วัน)
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            {myRetroMissedInfo.grades.length > 0 && onNavigateToAttendance && (
              <button
                type="button"
                onClick={() =>
                  onNavigateToAttendance(
                    myRetroMissedInfo.grades[0].gradeLevel,
                    myRetroMissedInfo.grades[0].dates[0]
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors"
              >
                เช็กชื่อย้อนหลังทันที
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenRetro}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-violet-100 text-violet-800 border border-violet-200 text-[11px] font-bold transition-colors"
            >
              เปิดตารางตรวจสอบย้อนหลัง
            </button>
          </div>
        </div>
      )}

      {/* Incomplete Daily Statistics Alert Panel */}
      {showIncompleteWarning && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50/90 via-orange-50/60 to-rose-50/50 p-3.5 sm:p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-amber-100 text-amber-700 shrink-0 mt-0.5">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs sm:text-sm font-black text-amber-950">
                    แจ้งเตือนสถิติประจำวัน: บันทึกข้อมูลยังไม่ครบถ้วน
                  </h4>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 border border-rose-200">
                    ขาด {completeness.incompleteGrades.length} ห้อง • ยังไม่เช็ก {completeness.uncheckedStudents} คน
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-amber-900/80 font-medium mt-0.5">
                  {completeness.missingGrades.length > 0 && (
                    <span>ยังไม่ได้บันทึกเช็กชื่อ {completeness.missingGrades.length} ห้อง</span>
                  )}
                  {completeness.missingGrades.length > 0 && completeness.partialGrades.length > 0 && (
                    <span> และ </span>
                  )}
                  {completeness.partialGrades.length > 0 && (
                    <span>บันทึกไม่ครบรายบุคคล {completeness.partialGrades.length} ห้อง</span>
                  )}
                  <span> — ยอดรวมทั้งโรงเรียนอาจยังไม่ตรงตามจริงจนกว่าจะบันทึกครบทุกห้อง</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {canSendReminders && (
                <button
                  type="button"
                  onClick={handleSendHomeroomReminders}
                  disabled={sendingReminders || remindedToday}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                    remindedToday
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                      : 'bg-amber-600 hover:bg-amber-700 text-white border-amber-700 shadow-xs active:scale-95 disabled:opacity-60'
                  }`}
                >
                  {sendingReminders ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : remindedToday ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <BellRing className="h-3.5 w-3.5" />
                  )}
                  <span>{remindedToday ? 'ส่งแจ้งเตือนแล้ว' : 'แจ้งเตือนครูประจำชั้น'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowIncompleteDetails((prev) => !prev)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white/90 hover:bg-white text-amber-900 border border-amber-200 transition-colors"
              >
                <span>{showIncompleteDetails ? 'ซ่อนรายชื่อห้อง' : 'ดูห้องที่ยังไม่ครบ'}</span>
                {showIncompleteDetails ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Personal homeroom priority notice */}
          {myIncompleteRooms.length > 0 && (
            <div className="mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-bold text-rose-800 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
                <span>
                  ห้องประจำชั้นของคุณที่ยังบันทึกไม่ครบ:{' '}
                  {myIncompleteRooms
                    .map((r) =>
                      r.status === 'missing'
                        ? `${r.gradeLevel} (ยังไม่เช็กชื่อ)`
                        : `${r.gradeLevel} (เช็กแล้ว ${r.checkedStudents}/${r.totalStudents} คน)`
                    )
                    .join(', ')}
                </span>
              </div>
              {onNavigateToAttendance && (
                <button
                  type="button"
                  onClick={() => onNavigateToAttendance(myIncompleteRooms[0].gradeLevel)}
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors shrink-0 shadow-xs"
                >
                  <span>ไปเช็กชื่อห้องของฉันทันที</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Expandable classroom checklist */}
          {showIncompleteDetails && (
            <div className="mt-3 pt-3 border-t border-amber-200/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {completeness.incompleteGrades.map((item) => {
                const isMissing = item.status === 'missing';
                return (
                  <div
                    key={item.gradeLevel}
                    className="bg-white/95 rounded-lg border border-amber-200/80 px-3 py-2 flex items-center justify-between gap-2 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black text-slate-800 truncate">{item.gradeLevel}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            isMissing
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isMissing
                            ? `ยังไม่บันทึก (${item.totalStudents} คน)`
                            : `ไม่ครบ ${item.checkedStudents}/${item.totalStudents} คน`}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        ครูประจำชั้น: {item.homeroomTeacherNames}
                      </p>
                    </div>
                    {onNavigateToAttendance && (
                      <button
                        type="button"
                        onClick={() => onNavigateToAttendance(item.gradeLevel)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold border border-indigo-200 transition-colors shrink-0"
                      >
                        เช็กชื่อ
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Total Box */}
        <div className="bg-slate-50 border border-slate-100 p-4 rounded-xl flex flex-col relative overflow-hidden">
          <div className="absolute top-0 right-0 p-3 opacity-10">
            <Users className="h-12 w-12 text-slate-900" />
          </div>
          <span className="text-xs font-bold text-slate-500 mb-1">ยอดรวมทั้งโรงเรียน</span>
          <div className="flex items-end gap-2 mb-3">
            <span className="text-3xl font-black text-slate-800 leading-none">{presentTotal}</span>
            <span className="text-sm font-bold text-slate-400 leading-none mb-1">/ {totalStudents}</span>
          </div>
          <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mt-auto">
            <div
              className="h-full bg-indigo-500 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, totalPercent)}%` }}
            ></div>
          </div>
          <div className="flex justify-between text-[10px] font-bold text-slate-500 mt-1.5">
            <span className="flex items-center gap-1">
              <UserCheck className="h-3 w-3 text-emerald-500" /> มา {presentTotal}
            </span>
            <span className="flex items-center gap-1">
              <UserX className="h-3 w-3 text-rose-500" /> ลา/ขาด {absentTotal}
            </span>
          </div>
        </div>

        {/* Kindergarten Box */}
        <div className="bg-pink-50/30 border border-pink-100 p-4 rounded-xl flex flex-col relative overflow-hidden">
          <span className="text-xs font-bold text-pink-600 mb-1">อนุบาล</span>
          <div className="flex items-end gap-2 mb-3">
            <span className="text-3xl font-black text-pink-700 leading-none">{presentKg}</span>
            <span className="text-sm font-bold text-pink-400 leading-none mb-1">/ {totalKg}</span>
          </div>
          <div className="w-full bg-pink-200/50 h-2 rounded-full overflow-hidden mt-auto">
            <div
              className="h-full bg-pink-500 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, kgPercent)}%` }}
            ></div>
          </div>
          <div className="flex justify-between text-[10px] font-bold text-pink-500 mt-1.5">
            <span>มา {presentKg}</span>
            <span>ลา/ขาด {absentKg}</span>
          </div>
        </div>

        {/* Primary Box */}
        <div className="bg-sky-50/30 border border-sky-100 p-4 rounded-xl flex flex-col relative overflow-hidden">
          <span className="text-xs font-bold text-sky-600 mb-1">ประถมศึกษา</span>
          <div className="flex items-end gap-2 mb-3">
            <span className="text-3xl font-black text-sky-700 leading-none">{presentPr}</span>
            <span className="text-sm font-bold text-sky-400 leading-none mb-1">/ {totalPr}</span>
          </div>
          <div className="w-full bg-sky-200/50 h-2 rounded-full overflow-hidden mt-auto">
            <div
              className="h-full bg-sky-500 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, prPercent)}%` }}
            ></div>
          </div>
          <div className="flex justify-between text-[10px] font-bold text-sky-500 mt-1.5">
            <span>มา {presentPr}</span>
            <span>ลา/ขาด {absentPr}</span>
          </div>
        </div>
      </div>

      {showDailyReportModal && (
        <DailyAttendanceReportModal
          initialDate={today}
          semester={semester}
          academicYear={academicYear}
          students={activeStudents}
          teachers={teachers}
          currentTeacher={currentTeacher}
          onClose={() => setShowDailyReportModal(false)}
        />
      )}

      {showLocalRetroModal && (
        <RetroactiveAttendanceAuditModal
          students={activeStudents}
          teachers={teachers}
          currentTeacher={currentTeacher}
          semester={semester}
          academicYear={academicYear}
          holidays={holidays}
          termStartDate={termStartDate}
          termEndDate={termEndDate}
          onClose={() => setShowLocalRetroModal(false)}
          onNavigateToAttendance={onNavigateToAttendance}
        />
      )}
    </div>
  );
}
