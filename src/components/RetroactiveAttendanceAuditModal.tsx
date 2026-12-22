import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  History,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Printer,
  BellRing,
  Loader2,
  ChevronDown,
  ChevronUp,
  Filter,
  Users,
  CalendarDays,
  RefreshCw,
} from 'lucide-react';
import { collection, query, where, getDocs, doc, getDoc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AttendanceSession, Student, Teacher } from '../types';
import { hasAnyRole } from '../lib/roleUtils';
import { DailyAttendanceReportModal } from './DailyAttendanceReportModal';
import {
  computeRetroactiveAttendanceAudit,
  formatDateYYYYMMDD,
  formatThaiShortDate,
  getBangkokTodayDate,
  getSchoolDatesInRange,
  parseDateStr,
  shiftDateStr,
} from '../lib/dailyAttendanceUtils';

interface RetroactiveAttendanceAuditModalProps {
  students: Student[];
  teachers?: Teacher[];
  currentTeacher?: Teacher;
  semester?: string;
  academicYear?: string;
  holidays?: Array<{ date: string; name?: string } | string>;
  termStartDate?: string;
  termEndDate?: string;
  initialPreset?: '7d' | '14d' | '30d' | 'thisMonth' | 'lastMonth';
  onClose: () => void;
  onNavigateToAttendance?: (gradeLevel: string, date: string) => void;
}

type RangePreset = '7d' | '14d' | '30d' | 'thisMonth' | 'lastMonth' | 'custom';

export const RetroactiveAttendanceAuditModal: React.FC<RetroactiveAttendanceAuditModalProps> = ({
  students,
  teachers = [],
  currentTeacher,
  semester = '1',
  academicYear = '2569',
  holidays: propHolidays,
  termStartDate: propTermStartDate,
  termEndDate: propTermEndDate,
  initialPreset = '14d' as Exclude<RangePreset, 'custom'>,
  onClose,
  onNavigateToAttendance,
}) => {
  const today = getBangkokTodayDate();
  const yesterday = shiftDateStr(today, -1);

  const computePresetRange = (preset: Exclude<RangePreset, 'custom'>) => {
    const todayObj = parseDateStr(today);
    if (preset === '7d') {
      return { start: shiftDateStr(today, -10), end: yesterday };
    }
    if (preset === '14d') {
      return { start: shiftDateStr(today, -21), end: yesterday };
    }
    if (preset === '30d') {
      return { start: shiftDateStr(today, -42), end: yesterday };
    }
    if (preset === 'thisMonth') {
      const firstOfMonth = new Date(todayObj.getFullYear(), todayObj.getMonth(), 1);
      const startStr = formatDateYYYYMMDD(firstOfMonth);
      return { start: startStr <= yesterday ? startStr : today, end: yesterday >= startStr ? yesterday : today };
    }
    // lastMonth
    const firstOfLastMonth = new Date(todayObj.getFullYear(), todayObj.getMonth() - 1, 1);
    const lastOfLastMonth = new Date(todayObj.getFullYear(), todayObj.getMonth(), 0);
    return {
      start: formatDateYYYYMMDD(firstOfLastMonth),
      end: formatDateYYYYMMDD(lastOfLastMonth),
    };
  };

  const initialRange = computePresetRange(initialPreset);
  const [preset, setPreset] = useState<RangePreset>(initialPreset);
  const [startDate, setStartDate] = useState<string>(initialRange.start);
  const [endDate, setEndDate] = useState<string>(initialRange.end);
  const [viewMode, setViewMode] = useState<'byDate' | 'byGrade'>('byDate');
  const [statusFilter, setStatusFilter] = useState<'incomplete' | 'partialOnly' | 'all'>('incomplete');
  const [gradeFilter, setGradeFilter] = useState<string>('all');

  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [holidays, setHolidays] = useState<Array<{ date: string; name?: string } | string>>(propHolidays || []);
  const [termStartDate, setTermStartDate] = useState<string>(propTermStartDate || '');
  const [termEndDate, setTermEndDate] = useState<string>(propTermEndDate || '');
  const [loading, setLoading] = useState<boolean>(true);
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const [reportDate, setReportDate] = useState<string | null>(null);
  const [sendingReminders, setSendingReminders] = useState<boolean>(false);
  const [remindersSent, setRemindersSent] = useState<boolean>(false);

  const myHomeroomGrades = useMemo(() => {
    if (!currentTeacher) return [];
    return [currentTeacher.homeroomClass, currentTeacher.coHomeroomClass].filter(Boolean) as string[];
  }, [currentTeacher]);

  const canSendReminders = hasAnyRole(currentTeacher, [
    'admin',
    'deputy',
    'academic',
    'discipline',
    'staff',
  ]);

  // Fetch school calendar & term dates if not provided by parent
  useEffect(() => {
    let active = true;
    const loadMeta = async () => {
      try {
        if (propTermStartDate === undefined || propTermEndDate === undefined) {
          const cfgSnap = await getDoc(doc(db, 'config', 'school'));
          if (active && cfgSnap.exists()) {
            const d = cfgSnap.data();
            if (d.termStartDate) setTermStartDate(d.termStartDate);
            if (d.termEndDate) setTermEndDate(d.termEndDate);
          }
        }
        if (propHolidays === undefined && academicYear && semester) {
          const calSnap = await getDoc(doc(db, 'schoolCalendar', `${academicYear}_${semester}`));
          if (active && calSnap.exists()) {
            const d = calSnap.data();
            if (Array.isArray(d.holidays)) setHolidays(d.holidays);
          }
        }
      } catch (err) {
        console.warn('Could not fetch calendar metadata for retroactive audit:', err);
      }
    };
    loadMeta();
    return () => {
      active = false;
    };
  }, [academicYear, semester, propHolidays, propTermStartDate, propTermEndDate]);

  const fetchRangeSessions = async () => {
    if (!startDate || !endDate || startDate > endDate) {
      setSessions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setRemindersSent(false);
    try {
      const q = query(
        collection(db, 'attendanceSessions'),
        where('date', '>=', startDate),
        where('date', '<=', endDate)
      );
      const snap = await getDocs(q);
      const fetched: AttendanceSession[] = [];
      snap.forEach((d) => {
        fetched.push({ id: d.id, ...d.data() } as AttendanceSession);
      });
      setSessions(fetched);
    } catch (err) {
      console.error('Error fetching retroactive attendance sessions:', err);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRangeSessions();
  }, [startDate, endDate]);

  const handleSelectPreset = (nextPreset: Exclude<RangePreset, 'custom'>) => {
    setPreset(nextPreset);
    const range = computePresetRange(nextPreset);
    setStartDate(range.start);
    setEndDate(range.end);
  };

  const activeStudents = useMemo(
    () => students.filter((s) => s.status !== 'inactive' && s.status !== 'graduated'),
    [students]
  );

  // Filter students if user picked a single grade or "my homerooms"
  const scopedStudents = useMemo(() => {
    if (gradeFilter === 'all') return activeStudents;
    if (gradeFilter === '__my_rooms__') {
      return activeStudents.filter((s) => myHomeroomGrades.includes(s.gradeLevel));
    }
    return activeStudents.filter((s) => s.gradeLevel === gradeFilter);
  }, [activeStudents, gradeFilter, myHomeroomGrades]);

  const allAvailableGrades = useMemo(() => {
    const set = new Set<string>();
    activeStudents.forEach((s) => {
      if (s.gradeLevel && s.gradeLevel !== 'จบการศึกษา') set.add(s.gradeLevel);
    });
    return Array.from(set);
  }, [activeStudents]);

  const schoolDates = useMemo(() => {
    const maxDays = preset === '7d' ? 7 : preset === '14d' ? 14 : preset === '30d' ? 30 : 90;
    return getSchoolDatesInRange({
      startDate,
      endDate,
      holidays,
      termStartDate: termStartDate || undefined,
      termEndDate: termEndDate || undefined,
      maxDays,
    });
  }, [startDate, endDate, holidays, termStartDate, termEndDate, preset]);

  const audit = useMemo(
    () =>
      computeRetroactiveAttendanceAudit({
        dates: schoolDates,
        students: scopedStudents,
        sessions,
        teachers,
        holidays,
      }),
    [schoolDates, scopedStudents, sessions, teachers, holidays]
  );

  const visibleDailyResults = useMemo(() => {
    if (statusFilter === 'all') return audit.dailyResults;
    if (statusFilter === 'partialOnly') return audit.partialSchoolDays;
    return audit.incompleteDays;
  }, [audit, statusFilter]);

  const toggleExpandDate = (date: string) => {
    setExpandedDates((prev) => ({ ...prev, [date]: !prev[date] }));
  };

  const handleJumpToAttendance = (gradeLevel: string, date: string) => {
    if (onNavigateToAttendance) {
      onClose();
      onNavigateToAttendance(gradeLevel, date);
    }
  };

  const handleSendRetroactiveReminders = async () => {
    if (!currentTeacher || sendingReminders) return;

    // Collect incomplete dates per homeroom teacher from currently filtered incomplete days
    const sourceDays = statusFilter === 'partialOnly' ? audit.partialSchoolDays : audit.incompleteDays;
    const teacherMap = new Map<
      string,
      {
        teacher: Teacher;
        gradeDates: Map<string, string[]>;
      }
    >();

    sourceDays.forEach((day) => {
      day.incompleteGrades.forEach((g) => {
        g.homeroomTeachers.forEach((t) => {
          if (!t.id) return;
          if (!teacherMap.has(t.id)) {
            teacherMap.set(t.id, { teacher: t, gradeDates: new Map() });
          }
          const entry = teacherMap.get(t.id)!;
          if (!entry.gradeDates.has(g.gradeLevel)) {
            entry.gradeDates.set(g.gradeLevel, []);
          }
          const list = entry.gradeDates.get(g.gradeLevel)!;
          if (!list.includes(day.date)) list.push(day.date);
        });
      });
    });

    if (teacherMap.size === 0) {
      window.dispatchEvent(
        new CustomEvent('app-custom-toast', {
          detail: {
            title: 'ไม่พบครูประจำชั้นที่จะแจ้งเตือน',
            message: 'ไม่มีวันค้างบันทึกที่ตรงกับเงื่อนไข หรือยังไม่ได้กำหนดครูประจำชั้นในห้องที่ค้าง',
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

      teacherMap.forEach(({ gradeDates }, teacherId) => {
        const summaries: string[] = [];
        let primaryGrade = '';
        let primaryDate = '';

        gradeDates.forEach((datesList, gradeLevel) => {
          if (!primaryGrade) {
            primaryGrade = gradeLevel;
            primaryDate = datesList[0];
          }
          const previewDates = datesList.slice(0, 3).map(formatThaiShortDate).join(', ');
          const extra = datesList.length > 3 ? ` และอีก ${datesList.length - 3} วัน` : '';
          summaries.push(`${gradeLevel} (${datesList.length} วัน: ${previewDates}${extra})`);
        });

        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          id: notifRef.id,
          userId: teacherId,
          type: 'daily_attendance_reminder',
          gradeLevel: primaryGrade,
          date: primaryDate,
          message: `แจ้งเตือนสถิติย้อนหลัง: กรุณาตรวจสอบและบันทึกการเช็กชื่อ ${summaries.join(' | ')} (ส่งโดย ${senderName})`,
          read: false,
          createdAt: nowIso,
        });
      });

      await batch.commit();
      setRemindersSent(true);
      window.dispatchEvent(
        new CustomEvent('app-custom-toast', {
          detail: {
            title: 'ส่งแจ้งเตือนย้อนหลังสำเร็จ',
            message: `ส่งแจ้งเตือนไปยังครูประจำชั้นที่มีข้อมูลค้างย้อนหลังจำนวน ${teacherMap.size} ท่านเรียบร้อยแล้ว`,
            type: 'success',
          },
        })
      );
    } catch (err) {
      console.error('Error sending retroactive reminders:', err);
      window.dispatchEvent(
        new CustomEvent('app-custom-toast', {
          detail: {
            title: 'ส่งแจ้งเตือนไม่สำเร็จ',
            message: 'เกิดข้อผิดพลาดในการส่งการแจ้งเตือน กรุณาลองใหม่อีกครั้ง',
            type: 'error',
          },
        })
      );
    } finally {
      setSendingReminders(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <History className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black tracking-tight truncate">
                ตรวจสอบสถิติประจำวันย้อนหลังอัตโนมัติ
              </h2>
              <p className="text-xs text-white/85 truncate">
                สแกนวันเปิดเรียนที่ผ่านมา (ข้ามเสาร์-อาทิตย์และวันหยุดตามปฏิทินโรงเรียนอัตโนมัติ)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/20 transition-colors shrink-0"
            title="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: '7d', label: '7 วันเรียนล่าสุด' },
                  { id: '14d', label: '14 วันเรียนล่าสุด' },
                  { id: '30d', label: '30 วันเรียนล่าสุด' },
                  { id: 'thisMonth', label: 'เดือนนี้' },
                  { id: 'lastMonth', label: 'เดือนที่แล้ว' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                    preset === p.id
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Custom Date Inputs */}
            <div className="flex items-center gap-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="date"
                value={startDate}
                max={endDate}
                onChange={(e) => {
                  setPreset('custom');
                  setStartDate(e.target.value);
                }}
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700"
              />
              <span className="text-slate-400 font-bold">ถึง</span>
              <input
                type="date"
                value={endDate}
                min={startDate}
                max={today}
                onChange={(e) => {
                  setPreset('custom');
                  setEndDate(e.target.value);
                }}
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700"
              />
              <button
                type="button"
                onClick={fetchRangeSessions}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-indigo-600 hover:border-indigo-300"
                title="โหลดข้อมูลใหม่"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
            {/* View Mode + Grade Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setViewMode('byDate')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
                    viewMode === 'byDate'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <CalendarDays className="h-3.5 w-3.5" /> แยกตามวันที่
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('byGrade')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
                    viewMode === 'byGrade'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" /> แยกตามห้องเรียน
                </button>
              </div>

              <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                <Filter className="h-3.5 w-3.5 text-slate-400" />
                <select
                  value={gradeFilter}
                  onChange={(e) => setGradeFilter(e.target.value)}
                  className="text-xs font-bold text-slate-700 bg-transparent outline-none"
                >
                  <option value="all">ทุกชั้นเรียน ({allAvailableGrades.length} ห้อง)</option>
                  {myHomeroomGrades.length > 0 && (
                    <option value="__my_rooms__">
                      เฉพาะห้องประจำชั้นของฉัน ({myHomeroomGrades.join(', ')})
                    </option>
                  )}
                  {allAvailableGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              {viewMode === 'byDate' && (
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-700 outline-none"
                >
                  <option value="incomplete">เฉพาะวันที่บันทึกไม่ครบ ({audit.incompleteDays.length} วัน)</option>
                  <option value="partialOnly">
                    เฉพาะวันที่ขาดบางห้อง — เปิดเรียนแน่ชัด ({audit.partialSchoolDays.length} วัน)
                  </option>
                  <option value="all">แสดงทุกวันเปิดเรียน ({audit.dailyResults.length} วัน)</option>
                </select>
              )}
            </div>

            {canSendReminders && audit.incompleteDays.length > 0 && (
              <button
                type="button"
                onClick={handleSendRetroactiveReminders}
                disabled={sendingReminders || remindersSent}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                  remindersSent
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                    : 'bg-amber-600 hover:bg-amber-700 text-white border-amber-700 shadow-xs active:scale-95 disabled:opacity-60'
                }`}
              >
                {sendingReminders ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : remindersSent ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <BellRing className="h-3.5 w-3.5" />
                )}
                <span>{remindersSent ? 'ส่งแจ้งเตือนย้อนหลังแล้ว' : 'แจ้งเตือนครูที่ค้างย้อนหลัง'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-5 py-3 bg-white border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-[11px] font-bold text-slate-500">วันเปิดเรียนที่ตรวจ</div>
            <div className="text-xl font-black text-slate-800 mt-0.5">
              {audit.dailyResults.length} <span className="text-xs font-semibold text-slate-400">วัน</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
            <div className="text-[11px] font-bold text-emerald-700">บันทึกครบทุกห้อง</div>
            <div className="text-xl font-black text-emerald-800 mt-0.5">
              {audit.completeDays.length} <span className="text-xs font-semibold text-emerald-600">วัน</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/70">
            <div className="text-[11px] font-bold text-rose-700">ขาดบางห้อง (ควรเร่งบันทึก)</div>
            <div className="text-xl font-black text-rose-800 mt-0.5">
              {audit.partialSchoolDays.length} <span className="text-xs font-semibold text-rose-600">วัน</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
            <div className="text-[11px] font-bold text-amber-800">ยังไม่บันทึกทั้งโรงเรียน</div>
            <div className="text-xl font-black text-amber-900 mt-0.5">
              {audit.zeroRecordDays.length} <span className="text-xs font-semibold text-amber-700">วัน</span>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-slate-50/40">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-slate-400">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600 mb-3" />
              <p className="text-sm font-bold">กำลังสแกนข้อมูลสถิติย้อนหลัง...</p>
            </div>
          ) : audit.dailyResults.length === 0 ? (
            <div className="py-14 text-center bg-white rounded-2xl border border-dashed border-slate-200 p-6">
              <Calendar className="h-10 w-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-600">ไม่พบวันเปิดเรียนในช่วงวันที่ที่เลือก</p>
              <p className="text-xs text-slate-400 mt-1">
                {termStartDate
                  ? `ระบบนับเฉพาะวันเปิดเรียนตั้งแต่วันเปิดภาคเรียน (${formatThaiShortDate(termStartDate)}) เป็นต้นไป`
                  : 'ลองขยายช่วงวันที่หรือเลือกเดือนก่อนหน้า'}
              </p>
            </div>
          ) : viewMode === 'byDate' ? (
            visibleDailyResults.length === 0 ? (
              <div className="py-14 text-center bg-emerald-50/60 rounded-2xl border border-emerald-200 p-6">
                <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-2" />
                <p className="text-base font-black text-emerald-800">
                  ยอดเยี่ยม! ไม่พบวันย้อนหลังที่บันทึกไม่ครบตามเงื่อนไขที่เลือก
                </p>
                <p className="text-xs text-emerald-700/80 mt-1">
                  ทุกชั้นเรียนบันทึกสถิติการมาเรียนครบถ้วนแล้วในช่วงเวลาที่ตรวจสอบ
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleDailyResults.map((day) => {
                  const isZero = day.checkedStudents === 0;
                  const isComplete = day.isComplete;
                  const isExpanded =
                    expandedDates[day.date] !== undefined
                      ? expandedDates[day.date]
                      : !isComplete && !isZero && visibleDailyResults.length <= 8;

                  return (
                    <div
                      key={day.date}
                      className={`rounded-xl border bg-white shadow-2xs overflow-hidden ${
                        isComplete
                          ? 'border-emerald-200'
                          : isZero
                          ? 'border-amber-200'
                          : 'border-rose-200'
                      }`}
                    >
                      <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                          <div
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-black shrink-0 border ${
                              isComplete
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : isZero
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {formatThaiShortDate(day.date)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isComplete ? (
                                <span className="text-xs font-black text-emerald-700 flex items-center gap-1">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  บันทึกครบทุกชั้นเรียน ({day.completeGrades.length}/{day.totalActiveGrades} ห้อง)
                                </span>
                              ) : isZero ? (
                                <span className="text-xs font-black text-amber-800 flex items-center gap-1">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  ยังไม่พบการบันทึกทั้งโรงเรียน (0/{day.totalActiveGrades} ห้อง)
                                </span>
                              ) : (
                                <span className="text-xs font-black text-rose-700 flex items-center gap-1">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  บันทึกแล้ว {day.completeGrades.length}/{day.totalActiveGrades} ห้อง • ยังไม่ครบ{' '}
                                  {day.incompleteGrades.length} ห้อง
                                </span>
                              )}
                            </div>
                            {!isComplete && (
                              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                {isZero
                                  ? 'หากวันดังกล่าวเป็นวันหยุดพิเศษ สามารถเพิ่มลงในปฏิทินโรงเรียนเพื่อยกเว้นการแจ้งเตือนได้'
                                  : `ห้องที่ขาด: ${day.incompleteGrades
                                      .slice(0, 5)
                                      .map((g) => g.gradeLevel)
                                      .join(', ')}${
                                      day.incompleteGrades.length > 5
                                        ? ` และอีก ${day.incompleteGrades.length - 5} ห้อง`
                                        : ''
                                    }`}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                          <button
                            type="button"
                            onClick={() => setReportDate(day.date)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-bold transition-colors"
                            title="เปิดดูใบสถิติประจำวัน (PDF) ของวันดังกล่าว"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>ใบสถิติ (PDF)</span>
                          </button>

                          {!isComplete && (
                            <button
                              type="button"
                              onClick={() => toggleExpandDate(day.date)}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition-colors"
                            >
                              <span>{isExpanded ? 'ซ่อน' : `ดู ${day.incompleteGrades.length} ห้อง`}</span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {!isComplete && isExpanded && (
                        <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {day.incompleteGrades.map((item) => (
                            <div
                              key={`${day.date}-${item.gradeLevel}`}
                              className="bg-white rounded-lg border border-slate-200 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-black text-slate-800">{item.gradeLevel}</span>
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                      item.status === 'missing'
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                                    }`}
                                  >
                                    {item.status === 'missing'
                                      ? `ยังไม่เช็ก (${item.totalStudents} คน)`
                                      : `ไม่ครบ ${item.checkedStudents}/${item.totalStudents} คน`}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {item.homeroomTeacherNames}
                                </p>
                              </div>
                              {onNavigateToAttendance && (
                                <button
                                  type="button"
                                  onClick={() => handleJumpToAttendance(item.gradeLevel, day.date)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shrink-0 transition-colors"
                                >
                                  เช็กย้อนหลัง
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            /* By Classroom Summary View */
            <div className="space-y-3">
              {audit.byGradeSummary.map((row) => {
                const isAllGood = row.incompleteDates.length === 0;
                const pct =
                  row.totalSchoolDays > 0 ? Math.round((row.completeDays / row.totalSchoolDays) * 100) : 100;

                return (
                  <div
                    key={row.gradeLevel}
                    className={`rounded-xl border bg-white p-4 shadow-2xs ${
                      isAllGood ? 'border-emerald-200' : 'border-amber-200'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-black text-slate-800">{row.gradeLevel}</h4>
                          {isAllGood ? (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              ครบทุกวัน ({row.completeDays}/{row.totalSchoolDays} วัน)
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                              ค้างบันทึก {row.incompleteDates.length} วัน (ครบ {row.completeDays}/{row.totalSchoolDays} วัน)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">ครูประจำชั้น: {row.homeroomTeacherNames}</p>
                      </div>
                      <div className="w-full sm:w-40">
                        <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1">
                          <span>ความครบถ้วน</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${isAllGood ? 'bg-emerald-500' : 'bg-amber-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {!isAllGood && (
                      <div className="pt-2.5 border-t border-slate-100">
                        <div className="text-[11px] font-bold text-slate-500 mb-1.5">
                          วันที่ยังบันทึกไม่ครบ (คลิกเพื่อไปเช็กชื่อย้อนหลังวันนั้นทันที):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {row.incompleteDates.map((d) => {
                            const isPartial = row.partialDates.includes(d);
                            return (
                              <button
                                key={`${row.gradeLevel}-${d}`}
                                type="button"
                                onClick={() => handleJumpToAttendance(row.gradeLevel, d)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                  isPartial
                                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                    : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                }`}
                                title={
                                  isPartial
                                    ? 'บันทึกไม่ครบรายบุคคล — คลิกเพื่อแก้ไขย้อนหลัง'
                                    : 'ยังไม่ได้เช็กชื่อ — คลิกเพื่อเช็กชื่อย้อนหลัง'
                                }
                              >
                                {formatThaiShortDate(d)} {isPartial ? '(ไม่ครบ)' : '(ขาด)'}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 shrink-0">
          <div>
            {termStartDate ? (
              <span>
                อ้างอิงวันเปิดภาคเรียน: <b className="text-slate-700">{formatThaiShortDate(termStartDate)}</b>
                {holidays.length > 0 ? ` • ยกเว้นวันหยุดตามปฏิทิน ${holidays.length} วัน` : ''}
              </span>
            ) : (
              <span>ยกเว้นวันเสาร์-อาทิตย์{holidays.length > 0 ? ` และวันหยุดโรงเรียน ${holidays.length} วัน` : ''} อัตโนมัติ</span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold transition-colors self-end sm:self-auto"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>

      {/* Nested Daily Attendance PDF Preview Modal for any clicked past date */}
      {reportDate && (
        <DailyAttendanceReportModal
          initialDate={reportDate}
          semester={semester}
          academicYear={academicYear}
          students={activeStudents}
          teachers={teachers}
          currentTeacher={currentTeacher}
          onClose={() => setReportDate(null)}
        />
      )}
    </div>
  );
};
