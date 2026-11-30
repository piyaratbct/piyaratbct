import { AttendanceSession, GRADE_LEVELS, Student, Teacher } from '../types';

export interface GradeCompletenessItem {
  gradeLevel: string;
  totalStudents: number;
  checkedStudents: number;
  missingStudentCount: number;
  missingStudents: Student[];
  hasRecord: boolean;
  status: 'complete' | 'partial' | 'missing';
  homeroomTeachers: Teacher[];
  homeroomTeacherNames: string;
  lastUpdatedBy?: string;
  lastUpdatedAt?: string;
}

export interface DailyAttendanceCompleteness {
  date: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName?: string;
  isSchoolDay: boolean;
  totalActiveGrades: number;
  completeGrades: GradeCompletenessItem[];
  partialGrades: GradeCompletenessItem[];
  missingGrades: GradeCompletenessItem[];
  incompleteGrades: GradeCompletenessItem[];
  allGradeItems: GradeCompletenessItem[];
  totalStudents: number;
  checkedStudents: number;
  uncheckedStudents: number;
  isComplete: boolean;
  completionRate: number;
}

export interface RetroactiveGradeSummary {
  gradeLevel: string;
  homeroomTeachers: Teacher[];
  homeroomTeacherNames: string;
  missingDates: string[];
  partialDates: string[];
  incompleteDates: string[];
  totalSchoolDays: number;
  completeDays: number;
}

export interface RetroactiveAttendanceAudit {
  dates: string[];
  dailyResults: DailyAttendanceCompleteness[];
  incompleteDays: DailyAttendanceCompleteness[];
  partialSchoolDays: DailyAttendanceCompleteness[]; // some rooms checked, some missing
  zeroRecordDays: DailyAttendanceCompleteness[]; // 0 rooms checked on that weekday
  completeDays: DailyAttendanceCompleteness[];
  byGradeSummary: RetroactiveGradeSummary[];
}

export function getBangkokTodayDate(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
}

export function formatDateYYYYMMDD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateStr(dateStr: string): Date {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return new Date();
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return formatDateYYYYMMDD(d);
}

export function formatThaiShortDate(dateStr: string): string {
  try {
    const d = parseDateStr(dateStr);
    return d.toLocaleDateString('th-TH', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

export function formatThaiFullDate(dateStr: string): string {
  try {
    const d = parseDateStr(dateStr);
    return d.toLocaleDateString('th-TH', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  return parseDateStr(dateStr).getDay();
}

export function isHolidayDate(
  dateStr: string,
  holidays: Array<{ date: string; name?: string } | string> = []
): { isHoliday: boolean; holidayName?: string } {
  for (const h of holidays) {
    if (typeof h === 'string') {
      if (h === dateStr) return { isHoliday: true };
    } else if (h && h.date === dateStr) {
      return { isHoliday: true, holidayName: h.name };
    }
  }
  return { isHoliday: false };
}

/**
 * Generates an array of school-day dates (YYYY-MM-DD, newest first) within [startDate, endDate],
 * automatically skipping weekends, configured school holidays, and dates outside termStartDate/termEndDate.
 */
export function getSchoolDatesInRange(params: {
  startDate: string;
  endDate: string;
  holidays?: Array<{ date: string; name?: string } | string>;
  termStartDate?: string;
  termEndDate?: string;
  maxDays?: number;
}): string[] {
  const { startDate, endDate, holidays = [], termStartDate, termEndDate, maxDays = 120 } = params;
  if (!startDate || !endDate || startDate > endDate) return [];

  const effectiveStart = termStartDate && termStartDate > startDate ? termStartDate : startDate;
  const effectiveEnd = termEndDate && termEndDate < endDate ? termEndDate : endDate;
  if (effectiveStart > effectiveEnd) return [];

  const dates: string[] = [];
  const cursor = parseDateStr(effectiveEnd);
  const startObj = parseDateStr(effectiveStart);
  let safety = 0;

  while (cursor >= startObj && safety < 400 && dates.length < maxDays) {
    const dateStr = formatDateYYYYMMDD(cursor);
    const dow = cursor.getDay();
    const isWeekend = dow === 0 || dow === 6;
    const { isHoliday } = isHolidayDate(dateStr, holidays);
    if (!isWeekend && !isHoliday) {
      dates.push(dateStr);
    }
    cursor.setDate(cursor.getDate() - 1);
    safety += 1;
  }

  return dates;
}

export function getAuthoritativeSessionsByGrade(
  sessions: AttendanceSession[]
): Map<string, AttendanceSession> {
  const gradeMap = new Map<string, AttendanceSession>();

  sessions.forEach((session) => {
    const existing = gradeMap.get(session.gradeLevel);
    if (!existing) {
      gradeMap.set(session.gradeLevel, session);
      return;
    }

    const isCurrentHomeroom = Boolean(session.period && session.period.includes('โฮมรูม'));
    const isExistingHomeroom = Boolean(existing.period && existing.period.includes('โฮมรูม'));

    if (isCurrentHomeroom && !isExistingHomeroom) {
      gradeMap.set(session.gradeLevel, session);
    } else if (isCurrentHomeroom === isExistingHomeroom) {
      const currentTime = new Date(session.updatedAt || session.createdAt || 0).getTime();
      const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
      if (currentTime > existingTime) {
        gradeMap.set(session.gradeLevel, session);
      }
    }
  });

  return gradeMap;
}

export function computeDailyAttendanceCompleteness(params: {
  date: string;
  students: Student[];
  sessions: AttendanceSession[];
  teachers?: Teacher[];
  holidays?: Array<{ date: string; name?: string } | string>;
}): DailyAttendanceCompleteness {
  const { date, students, sessions, teachers = [], holidays = [] } = params;

  const dayOfWeek = getDayOfWeekFromDateStr(date);
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const { isHoliday, holidayName } = isHolidayDate(date, holidays);
  const isSchoolDay = !isWeekend && !isHoliday;

  // Strictly active students only (exclude inactive/transferred/graduated)
  const activeStudents = (students || []).filter(
    (s) => s.status !== 'inactive' && s.status !== 'graduated'
  );

  // Group active students by gradeLevel
  const studentsByGrade = new Map<string, Student[]>();
  activeStudents.forEach((s) => {
    const g = s.gradeLevel;
    if (!g || g === 'จบการศึกษา') return;
    if (!studentsByGrade.has(g)) studentsByGrade.set(g, []);
    studentsByGrade.get(g)!.push(s);
  });

  // Sort grades: standard GRADE_LEVELS first, then any extra grades alphabetically
  const standardGrades = GRADE_LEVELS.filter((g) => studentsByGrade.has(g));
  const extraGrades = Array.from(studentsByGrade.keys())
    .filter((g) => !GRADE_LEVELS.includes(g))
    .sort((a, b) => a.localeCompare(b, 'th'));
  const orderedGrades = [...standardGrades, ...extraGrades];

  const sessionMap = getAuthoritativeSessionsByGrade(sessions);

  const allGradeItems: GradeCompletenessItem[] = orderedGrades.map((gradeLevel) => {
    const gradeStudents = studentsByGrade.get(gradeLevel) || [];
    const session = sessionMap.get(gradeLevel);
    const attendanceData = session?.attendanceData || {};
    const hasRecord = Boolean(session);

    const missingStudents: Student[] = [];
    let checkedStudents = 0;

    gradeStudents.forEach((st) => {
      const val = attendanceData[st.id];
      if (val === 'present' || val === 'late' || val === 'absent' || val === 'sick' || val === 'leave') {
        checkedStudents += 1;
      } else {
        missingStudents.push(st);
      }
    });

    const homeroomTeachers = teachers.filter(
      (t) => t.homeroomClass === gradeLevel || t.coHomeroomClass === gradeLevel
    );
    const homeroomTeacherNames =
      homeroomTeachers.length > 0
        ? homeroomTeachers.map((t) => t.thaiName || t.displayName).join(', ')
        : session?.teacherName || 'ยังไม่ระบุครูประจำชั้น';

    let status: 'complete' | 'partial' | 'missing' = 'missing';
    if (hasRecord) {
      status = missingStudents.length === 0 ? 'complete' : 'partial';
    }

    return {
      gradeLevel,
      totalStudents: gradeStudents.length,
      checkedStudents,
      missingStudentCount: missingStudents.length,
      missingStudents,
      hasRecord,
      status,
      homeroomTeachers,
      homeroomTeacherNames,
      lastUpdatedBy: session?.teacherName,
      lastUpdatedAt: session?.updatedAt || session?.createdAt,
    };
  });

  const completeGrades = allGradeItems.filter((g) => g.status === 'complete');
  const partialGrades = allGradeItems.filter((g) => g.status === 'partial');
  const missingGrades = allGradeItems.filter((g) => g.status === 'missing');
  const incompleteGrades = [...missingGrades, ...partialGrades];

  const totalStudents = allGradeItems.reduce((sum, g) => sum + g.totalStudents, 0);
  const checkedStudents = allGradeItems.reduce((sum, g) => sum + g.checkedStudents, 0);
  const uncheckedStudents = Math.max(0, totalStudents - checkedStudents);
  const totalActiveGrades = allGradeItems.length;
  const isComplete = totalActiveGrades > 0 && incompleteGrades.length === 0;
  const completionRate =
    totalActiveGrades > 0 ? Math.round((completeGrades.length / totalActiveGrades) * 100) : 100;

  return {
    date,
    isWeekend,
    isHoliday,
    holidayName,
    isSchoolDay,
    totalActiveGrades,
    completeGrades,
    partialGrades,
    missingGrades,
    incompleteGrades,
    allGradeItems,
    totalStudents,
    checkedStudents,
    uncheckedStudents,
    isComplete,
    completionRate,
  };
}

export function computeRetroactiveAttendanceAudit(params: {
  dates: string[];
  students: Student[];
  sessions: AttendanceSession[];
  teachers?: Teacher[];
  holidays?: Array<{ date: string; name?: string } | string>;
}): RetroactiveAttendanceAudit {
  const { dates, students, sessions, teachers = [], holidays = [] } = params;

  const sessionsByDate = new Map<string, AttendanceSession[]>();
  sessions.forEach((s) => {
    if (!s.date) return;
    if (!sessionsByDate.has(s.date)) sessionsByDate.set(s.date, []);
    sessionsByDate.get(s.date)!.push(s);
  });

  const dailyResults = dates.map((date) =>
    computeDailyAttendanceCompleteness({
      date,
      students,
      sessions: sessionsByDate.get(date) || [],
      teachers,
      holidays,
    })
  );

  const completeDays = dailyResults.filter((d) => d.isComplete);
  const incompleteDays = dailyResults.filter((d) => d.totalActiveGrades > 0 && !d.isComplete);
  const partialSchoolDays = incompleteDays.filter((d) => d.checkedStudents > 0);
  const zeroRecordDays = incompleteDays.filter((d) => d.checkedStudents === 0);

  // Build per-grade retroactive summary across all scanned dates
  const gradeSummaryMap = new Map<string, RetroactiveGradeSummary>();
  dailyResults.forEach((day) => {
    day.allGradeItems.forEach((item) => {
      if (!gradeSummaryMap.has(item.gradeLevel)) {
        gradeSummaryMap.set(item.gradeLevel, {
          gradeLevel: item.gradeLevel,
          homeroomTeachers: item.homeroomTeachers,
          homeroomTeacherNames: item.homeroomTeacherNames,
          missingDates: [],
          partialDates: [],
          incompleteDates: [],
          totalSchoolDays: dates.length,
          completeDays: 0,
        });
      }
      const entry = gradeSummaryMap.get(item.gradeLevel)!;
      if (item.status === 'complete') {
        entry.completeDays += 1;
      } else if (item.status === 'missing') {
        entry.missingDates.push(day.date);
        entry.incompleteDates.push(day.date);
      } else {
        entry.partialDates.push(day.date);
        entry.incompleteDates.push(day.date);
      }
    });
  });

  const byGradeSummary = Array.from(gradeSummaryMap.values()).sort(
    (a, b) => b.incompleteDates.length - a.incompleteDates.length
  );

  return {
    dates,
    dailyResults,
    incompleteDays,
    partialSchoolDays,
    zeroRecordDays,
    completeDays,
    byGradeSummary,
  };
}
