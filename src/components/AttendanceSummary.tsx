import { useAvailableSubjects } from '../hooks/useAvailableSubjects';
import React, { useState, useEffect, useMemo } from 'react';
import { collection, query, where, getDocs, orderBy, deleteDoc, doc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { AttendanceSession, GRADE_LEVELS, SUBJECTS } from '../types';
import { CalendarDays, Clock, CheckCircle2, XCircle, AlertCircle, HelpCircle, FileText, Users, Loader2, Edit3, Trash2, BookOpen, Printer, History } from 'lucide-react';
import { AttendanceStudentCumulative } from './AttendanceStudentCumulative';
import { LearningHoursReport } from './LearningHoursReport';
import { AttendanceTracking } from './AttendanceTracking';
import { DailyAttendanceReportModal } from './DailyAttendanceReportModal';
import { RetroactiveAttendanceAuditModal } from './RetroactiveAttendanceAuditModal';

import { Student } from '../types';

interface AttendanceSummaryProps {
  systemAcademicYear?: string;
  systemSemester?: string;
  students: Student[];
}

export function AttendanceSummary({ systemAcademicYear, systemSemester, students }: AttendanceSummaryProps) {
  const [selectedGrade, setSelectedGrade] = useState<string>(GRADE_LEVELS[0]);
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'daily' | 'cumulative'>('daily');
  const [editingSession, setEditingSession] = useState<AttendanceSession | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [termStartDate, setTermStartDate] = useState<string>('');
  const [termEndDate, setTermEndDate] = useState<string>('');
  const [showDailyReport, setShowDailyReport] = useState<boolean>(false);
  const [showRetroAudit, setShowRetroAudit] = useState<boolean>(false);

  // Filter out inactive/transferred/graduated students completely
  const activeStudents = useMemo(() => {
    return (students || []).filter(s => s.status !== 'inactive' && s.status !== 'graduated');
  }, [students]);

  const activeStudentIds = useMemo(() => {
    return new Set(activeStudents.map(s => s.id));
  }, [activeStudents]);

  const activeGradeStudents = useMemo(() => {
    return activeStudents.filter(s => s.gradeLevel === selectedGrade);
  }, [activeStudents, selectedGrade]);

  const uniqueGrades = useMemo(() => {
    const dbGrades = new Set(activeStudents.map(s => s.gradeLevel));
    const hideIfEmpty = ['ประถมศึกษาปีที่ 1', 'ประถมศึกษาปีที่ 2'];
    const filteredGradeLevels = GRADE_LEVELS.filter(g => !hideIfEmpty.includes(g) || dbGrades.has(g));
    const extraGrades = Array.from(dbGrades).filter(g => typeof g === 'string' && !GRADE_LEVELS.includes(g) && g !== 'จบการศึกษา') as string[];
    extraGrades.sort();
    return [...filteredGradeLevels, ...extraGrades];
  }, [activeStudents]);


  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "config", "school"),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data.termStartDate) setTermStartDate(data.termStartDate);
          if (data.termEndDate) setTermEndDate(data.termEndDate);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, "config/school")
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (viewMode === 'cumulative') return;

    const fetchAttendance = async () => {
      setIsLoading(true);
      try {
        let q = query(
          collection(db, 'attendanceSessions'),
          where('gradeLevel', '==', selectedGrade),
          where('date', '==', selectedDate)
        );
        
        if (systemAcademicYear) {
          q = query(q, where('academicYear', '==', systemAcademicYear));
        }
        if (systemSemester) {
          q = query(q, where('semester', '==', systemSemester));
        }

        const querySnapshot = await getDocs(q);
        const data: AttendanceSession[] = [];
        querySnapshot.forEach((doc) => {
          data.push({ id: doc.id, ...doc.data() } as AttendanceSession);
        });
        
        // Sort by period
        data.sort((a, b) => a.period.localeCompare(b.period));
        
        setSessions(data);
      } catch (error) {
        console.error("Error fetching attendance summary:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchAttendance();
  }, [selectedGrade, selectedDate, systemAcademicYear, systemSemester, viewMode, refreshTrigger]);

  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null);
  const availableSubjects = useAvailableSubjects();
  const [selectedSubject, setSelectedSubject] = useState<string>(SUBJECTS[0]);

  const handleDeleteSession = async (sessionId: string) => {
    try {
      await deleteDoc(doc(db, 'attendanceSessions', sessionId));
      setRefreshTrigger(prev => prev + 1);
      setSessionToDelete(null);
      window.dispatchEvent(new CustomEvent('app-custom-toast', {
        detail: {
          message: 'ลบข้อมูลการเช็กชื่อเรียบร้อยแล้ว',
          type: 'success',
          title: 'ลบสำเร็จ'
        }
      }));
    } catch (error) {
      console.error('Error deleting session:', error);
    }
  };

  // Compute daily totals across all sessions for the selected grade and date
  const totalStudents = activeGradeStudents.length;
  
  return (
    <div className="p-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-6 gap-4 border-b border-slate-100 pb-6">
        <div>
          <h3 className="text-lg font-black text-slate-800">รายงานชั่วโมงเรียนและการเช็กชื่อ</h3>
          <p className="text-sm text-slate-500">รายงานสรุปการเข้าเรียนประจำวันและรายคาบเรียน รวมถึงสถิติสะสม</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-1 rounded-xl border border-slate-100">
            <button
              onClick={() => setViewMode('daily')}
              className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors ${
                viewMode === 'daily' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <CalendarDays className="h-4 w-4" /> สรุปรายวัน
            </button>
            <button
              onClick={() => setViewMode('cumulative')}
              className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors ${
                viewMode === 'cumulative' ? 'bg-white shadow-sm text-emerald-700' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Users className="h-4 w-4" /> สรุปสะสมรายบุคคล
            </button>
          </div>

          <button
            onClick={() => setShowRetroAudit(true)}
            className="px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 shadow-xs transition-all active:scale-95"
            title="ตรวจสอบสถิติการเช็กชื่อย้อนหลังอัตโนมัติ"
          >
            <History className="h-4 w-4 text-amber-600" /> ตรวจสอบย้อนหลัง
          </button>

          <button
            onClick={() => setShowDailyReport(true)}
            className="px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-all hover:shadow active:scale-95"
            title="พิมพ์สถิตินักเรียนประจำวัน (PDF)"
          >
            <Printer className="h-4 w-4" /> พิมพ์สถิติประจำวัน (PDF)
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-6">
        <select 
          value={selectedGrade}
          onChange={(e) => setSelectedGrade(e.target.value)}
          className="border border-slate-200 rounded-lg px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none shadow-sm"
        >
          {uniqueGrades.map(g => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>

        {viewMode === 'cumulative' && (
          <div className="relative shadow-sm">
            <BookOpen className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <select 
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            >
              
              {availableSubjects.map((s: any, idx: number) => {
                if (typeof s === 'string') {
                  return <option key={`s-${idx}`} value={s}>{s}</option>;
                } else if (s.type === 'header') { return <option key={`h-${idx}`} disabled className="font-bold text-slate-500 bg-slate-50">{s.label}</option>; } else if (s.type === 'single') {
                  return <option key={`s-${idx}`} value={s.name}>{s.label || s.name}</option>;
                } else if (s.type === 'group') {
                  return (
                    <optgroup key={`g-${idx}`} label={s.groupName}>
                      {s.subjects.map((sub: string) => <option key={sub} value={sub}>{sub}</option>)}
                    </optgroup>
                  );
                }
                return null;
              })}

            </select>
          </div>
        )}

        {viewMode === 'daily' && (
          <div className="relative shadow-sm">
            <CalendarDays className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input 
              type="date"
              value={selectedDate}
              min={termStartDate}
              max={termEndDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        )}
      </div>

      {viewMode === 'cumulative' ? (
        <>
          <AttendanceStudentCumulative 
            gradeLevel={selectedGrade}
            systemAcademicYear={systemAcademicYear}
            systemSemester={systemSemester}
            selectedSubject={selectedSubject}
          />
          <div className="mt-8 pt-8 border-t border-slate-200 border-dashed">
            <LearningHoursReport 
              systemAcademicYear={systemAcademicYear}
              systemSemester={systemSemester}
              students={students}
              selectedGrade={selectedGrade}
            />
          </div>
        </>
      ) : (
        <>
      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center text-slate-400">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mb-4"></div>
          <p className="text-sm font-bold">กำลังโหลดข้อมูล...</p>
        </div>
      ) : sessions.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
          <FileText className="h-12 w-12 mb-3 text-slate-300" />
          <h4 className="text-lg font-black text-slate-500">ไม่พบข้อมูลการเช็กชื่อ</h4>
          <p className="text-sm mt-1">ยังไม่มีการบันทึกการเช็กชื่อสำหรับชั้น {selectedGrade} ในวันที่เลือก</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Daily Overview */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6">
            <h4 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-indigo-500" />
              ภาพรวมประจำวัน ({selectedDate}) - ชั้น {selectedGrade}
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {(() => {
                let totalPresent = 0, totalLeave = 0, totalSick = 0, totalAbsent = 0, totalLate = 0;
                sessions.forEach(session => {
                  Object.entries(session.attendanceData || {}).forEach(([studentId, status]) => {
                    if (activeStudentIds.has(studentId)) {
                      if (status === 'present') totalPresent++;
                      else if (status === 'leave') totalLeave++;
                      else if (status === 'sick') totalSick++;
                      else if (status === 'absent') totalAbsent++;
                      else if (status === 'late') totalLate++;
                    }
                  });
                });
                
                // Average out based on number of sessions to get an approximate daily summary
                const numSessions = sessions.length || 1;
                const avgPresent = Math.round(totalPresent / numSessions);
                const avgLeave = Math.round(totalLeave / numSessions);
                const avgSick = Math.round(totalSick / numSessions);
                const avgAbsent = Math.round(totalAbsent / numSessions);
                const avgLate = Math.round(totalLate / numSessions);
                
                return (
                  <>
                    <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
                      <div className="text-sm font-bold text-emerald-600 mb-1 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /> มาเรียนเฉลี่ย</div>
                      <div className="text-2xl font-black text-slate-800">{avgPresent} <span className="text-sm font-medium text-slate-500">คน</span></div>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
                      <div className="text-sm font-bold text-amber-500 mb-1 flex items-center gap-1.5"><HelpCircle className="h-4 w-4" /> ลาเฉลี่ย</div>
                      <div className="text-2xl font-black text-slate-800">{avgLeave} <span className="text-sm font-medium text-slate-500">คน</span></div>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
                      <div className="text-sm font-bold text-orange-500 mb-1 flex items-center gap-1.5"><AlertCircle className="h-4 w-4" /> ป่วยเฉลี่ย</div>
                      <div className="text-2xl font-black text-slate-800">{avgSick} <span className="text-sm font-medium text-slate-500">คน</span></div>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
                      <div className="text-sm font-bold text-blue-500 mb-1 flex items-center gap-1.5"><Clock className="h-4 w-4" /> สายเฉลี่ย</div>
                      <div className="text-2xl font-black text-slate-800">{avgLate} <span className="text-sm font-medium text-slate-500">คน</span></div>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
                      <div className="text-sm font-bold text-rose-500 mb-1 flex items-center gap-1.5"><XCircle className="h-4 w-4" /> ขาดเฉลี่ย</div>
                      <div className="text-2xl font-black text-slate-800">{avgAbsent} <span className="text-sm font-medium text-slate-500">คน</span></div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          <h4 className="font-bold text-slate-800 pt-2 flex items-center gap-2">
             <Clock className="h-5 w-5 text-indigo-500" /> สรุปรายคาบเรียน
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {sessions.map((session, idx) => {
              const activeEntries = Object.entries(session.attendanceData || {}).filter(([id]) => activeStudentIds.has(id));
              const stats = {
                present: activeEntries.filter(([, s]) => s === 'present').length,
                leave: activeEntries.filter(([, s]) => s === 'leave').length,
                sick: activeEntries.filter(([, s]) => s === 'sick').length,
                absent: activeEntries.filter(([, s]) => s === 'absent').length,
                late: activeEntries.filter(([, s]) => s === 'late').length,
              };
              const total = stats.present + stats.leave + stats.sick + stats.absent + stats.late;
              
              return (
                <div key={session.id} className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start mb-3">
                    <div className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                      <Clock className="h-4 w-4 text-indigo-500" /> {session.period}
                      {session.subject && <span className="text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded text-xs ml-1">{session.subject}</span>}
                      {session.teacherName && <span className="text-slate-500 text-xs font-normal">({session.teacherName})</span>}
                    </div>
                    <div className="text-xs font-bold px-2 py-1 bg-indigo-50 text-indigo-600 rounded-full">
                      {total} คน
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="flex items-center gap-1.5 text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" /> มา: {stats.present}
                    </div>
                    <div className="flex items-center gap-1.5 text-amber-500">
                      <HelpCircle className="h-3.5 w-3.5" /> ลา: {stats.leave}
                    </div>
                    <div className="flex items-center gap-1.5 text-orange-500">
                      <AlertCircle className="h-3.5 w-3.5" /> ป่วย: {stats.sick}
                    </div>
                    <div className="flex items-center gap-1.5 text-blue-500">
                      <Clock className="h-3.5 w-3.5" /> สาย: {stats.late}
                    </div>
                    <div className="flex items-center gap-1.5 text-rose-500">
                      <XCircle className="h-3.5 w-3.5" /> ขาด: {stats.absent}
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end gap-2">
                    <button
                      onClick={() => setEditingSession(session)}
                      className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      title="แก้ไข"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setSessionToDelete(session.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      title="ลบ"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      </>
      )}

      {sessionToDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 text-center animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-black text-slate-800 mb-2">ยืนยันการลบข้อมูล</h3>
            <p className="text-sm text-slate-500 mb-6">คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูลการเช็กชื่อของคาบเรียนนี้? การดำเนินการนี้ไม่สามารถเรียกคืนได้</p>
            <div className="flex gap-3">
              <button
                onClick={() => setSessionToDelete(null)}
                className="flex-1 px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 transition-colors"
              >
                ยกเลิก
              </button>
              <button
                onClick={() => handleDeleteSession(sessionToDelete)}
                className="flex-1 px-4 py-2 bg-rose-500 text-white font-bold rounded-xl hover:bg-rose-600 transition-colors"
              >
                ลบข้อมูล
              </button>
            </div>
          </div>
        </div>
      )}

      {editingSession && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <AttendanceTracking
              students={activeStudents}
              gradeLevel={editingSession.gradeLevel}
              teacherId={editingSession.teacherId}
              teacherName={editingSession.teacherName}
              semester={systemSemester || ''}
              academicYear={systemAcademicYear || ''}
              initialDate={editingSession.date}
              initialPeriod={editingSession.period}
              onClose={() => {
                setEditingSession(null);
                setRefreshTrigger(prev => prev + 1);
              }}
            />
          </div>
        </div>
      )}

      {showDailyReport && (
        <DailyAttendanceReportModal
          initialDate={selectedDate}
          semester={systemSemester}
          academicYear={systemAcademicYear}
          students={activeStudents}
          onClose={() => setShowDailyReport(false)}
        />
      )}

      {showRetroAudit && (
        <RetroactiveAttendanceAuditModal
          students={activeStudents}
          semester={systemSemester}
          academicYear={systemAcademicYear}
          termStartDate={termStartDate}
          termEndDate={termEndDate}
          onClose={() => setShowRetroAudit(false)}
          onNavigateToAttendance={(grade, date) => {
            setSelectedGrade(grade);
            setSelectedDate(date);
            setViewMode('daily');
          }}
        />
      )}
    </div>
  );
}
