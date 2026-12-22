import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  BrainCircuit,
  CheckCircle2,
  Sparkles,
  Printer,
  HelpCircle,
  AlertCircle,
  Save,
} from 'lucide-react';
import {
  AttendanceSession,
  CompetencyAssessment,
  DisciplineIncident,
  GRADE_LEVELS,
  Student,
  SubjectScore,
} from '../types';
import { hasAnyRole } from '../lib/roleUtils';
import {
  auth,
  cleanFirestoreData,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  PDFPrintHelper,
  PrintHeader,
  PrintPageContainer,
  PrintSignatureBox,
} from './PDFPrintHelper';

interface CompetencyAssessmentViewProps {
  students: Student[];
  systemAcademicYear?: string;
  systemSemester?: string;
  currentTeacher?: any;
}

type CompKey = 'c1' | 'c2' | 'c3' | 'c4' | 'c5';

export const OBEC_COMPETENCIES: {
  id: CompKey;
  number: number;
  label: string;
  short: string;
  criteria: string;
}[] = [
  {
    id: 'c1',
    number: 1,
    label: '1. ความสามารถในการสื่อสาร',
    short: 'การสื่อสาร',
    criteria:
      'รับและส่งสาร ถ่ายทอดความรู้ ความคิด ความเข้าใจ และเลือกใช้วิธีสื่อสารได้อย่างมีประสิทธิภาพเหมาะสมกับกาลเทศะ',
  },
  {
    id: 'c2',
    number: 2,
    label: '2. ความสามารถในการคิด',
    short: 'การคิด',
    criteria:
      'คิดวิเคราะห์ คิดสังเคราะห์ คิดอย่างสร้างสรรค์ คิดอย่างมีวิจารณญาณ และคิดเป็นระบบเพื่อสร้างองค์ความรู้และตัดสินใจ',
  },
  {
    id: 'c3',
    number: 3,
    label: '3. ความสามารถในการแก้ปัญหา',
    short: 'แก้ปัญหา',
    criteria:
      'เข้าใจความสัมพันธ์ของปัญหา แสวงหาความรู้ ประยุกต์ความรู้มาวิเคราะห์แนวทาง และตัดสินใจแก้ปัญหาอย่างมีเหตุผล',
  },
  {
    id: 'c4',
    number: 4,
    label: '4. ความสามารถในการใช้ทักษะชีวิต',
    short: 'ทักษะชีวิต',
    criteria:
      'เรียนรู้ด้วยตนเองอย่างต่อเนื่อง ทำงานและอยู่ร่วมกับผู้อื่นได้ดี ปรับตัวและจัดการปัญหาความขัดแย้งอย่างเหมาะสม',
  },
  {
    id: 'c5',
    number: 5,
    label: '5. ความสามารถในการใช้เทคโนโลยี',
    short: 'เทคโนโลยี',
    criteria:
      'เลือกและใช้เทคโนโลยีด้านต่างๆ เพื่อการเรียนรู้ การสื่อสาร การทำงาน และการแก้ปัญหาอย่างสร้างสรรค์และมีคุณธรรม',
  },
];

function mapCompetencyKeyword(text: string): CompKey | null {
  const s = (text || '').toLowerCase();
  if (s.includes('สื่อสาร') || s.includes('communication') || s.startsWith('1.')) return 'c1';
  if (s.includes('แก้ปัญหา') || s.includes('problem') || s.startsWith('3.')) return 'c3';
  if (s.includes('การคิด') || s.includes('คิด') || s.includes('thinking') || s.startsWith('2.')) return 'c2';
  if (s.includes('ทักษะชีวิต') || s.includes('life') || s.startsWith('4.')) return 'c4';
  if (s.includes('เทคโนโลยี') || s.includes('ดิจิทัล') || s.includes('tech') || s.startsWith('5.')) return 'c5';
  return null;
}

export function evaluateCompetencyOverall(data?: Partial<CompetencyAssessment>) {
  if (!data) {
    return {
      label: '-',
      code: 'pending' as const,
      className: 'text-slate-400 bg-slate-50',
    };
  }

  let count3 = 0;
  let count2 = 0;
  let count1 = 0;
  let count0 = 0;
  let assessed = 0;

  OBEC_COMPETENCIES.forEach((c) => {
    const v = data[c.id];
    if (v === 3) count3++;
    else if (v === 2) count2++;
    else if (v === 1) count1++;
    else if (v === 0) count0++;
    if (v !== undefined && v !== null) assessed++;
  });

  if (assessed < 5) {
    return {
      label: '-',
      code: 'pending' as const,
      className: 'text-slate-400 bg-slate-50',
    };
  }
  if (count0 > 0) {
    return {
      label: 'ไม่ผ่าน',
      code: 'fail' as const,
      className: 'text-rose-700 bg-rose-50 font-bold',
    };
  }
  if (count3 >= 3 && count1 === 0) {
    return {
      label: 'ดีเยี่ยม',
      code: 'excellent' as const,
      className: 'text-emerald-700 bg-emerald-50 font-bold',
    };
  }
  if (count2 + count3 >= 3) {
    return {
      label: 'ดี',
      code: 'good' as const,
      className: 'text-indigo-700 bg-indigo-50 font-bold',
    };
  }
  return {
    label: 'ผ่าน',
    code: 'pass' as const,
    className: 'text-amber-700 bg-amber-50 font-bold',
  };
}

export const CompetencyAssessmentView: React.FC<CompetencyAssessmentViewProps> = ({
  students,
  systemAcademicYear = '2568',
  systemSemester = '1',
  currentTeacher,
}) => {
  // Primary / non-kindergarten classrooms
  const uniqueGrades = useMemo(() => {
    const hideGrades = ['ประถมศึกษาปีที่ 1', 'ประถมศึกษาปีที่ 2'];
    const baseGrades = GRADE_LEVELS.filter(
      (g) => !g.includes('อนุบาล') && !hideGrades.includes(g)
    );
    const dbGrades = Array.from(
      new Set<string>(
        students
          .filter((s) => (s.status === 'active' || !s.status) && s.gradeLevel)
          .map((s) => s.gradeLevel)
          .filter(
            (g) =>
              !g.includes('อนุบาล') &&
              g !== 'จบการศึกษา' &&
              !baseGrades.includes(g) &&
              !hideGrades.includes(g)
          )
      )
    ).sort();
    return [...baseGrades, ...dbGrades];
  }, [students]);

  const initialGrade = useMemo(() => {
    const hr = currentTeacher?.homeroomClass || currentTeacher?.coHomeroomClass;
    if (hr && uniqueGrades.includes(hr)) return hr;
    return uniqueGrades[0] || 'ประถมศึกษาปีที่ 1/1';
  }, [currentTeacher?.homeroomClass, currentTeacher?.coHomeroomClass, uniqueGrades]);

  const [selectedGrade, setSelectedGrade] = useState<string>(initialGrade);
  const [assessments, setAssessments] = useState<
    Record<string, Partial<CompetencyAssessment>>
  >({});
  const [scoresData, setScoresData] = useState<SubjectScore[]>([]);
  const [lessonRecords, setLessonRecords] = useState<any[]>([]);
  const [attendanceData, setAttendanceData] = useState<AttendanceSession[]>([]);
  const [disciplineData, setDisciplineData] = useState<DisciplineIncident[]>([]);

  const [isSaving, setIsSaving] = useState(false);
  const [showRubric, setShowRubric] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (uniqueGrades.length > 0 && !uniqueGrades.includes(selectedGrade)) {
      setSelectedGrade(uniqueGrades[0]);
    }
  }, [uniqueGrades, selectedGrade]);

  // Active students only (never include transferred / resigned students)
  const filteredStudents = useMemo(() => {
    return students
      .filter(
        (s) =>
          (s.status === 'active' || !s.status) && s.gradeLevel === selectedGrade
      )
      .sort((a, b) => Number(a.number || '999') - Number(b.number || '999'));
  }, [students, selectedGrade]);

  // Load saved competencyAssessments
  useEffect(() => {
    if (!auth?.currentUser || !systemAcademicYear || !systemSemester) return;

    const q = query(
      collection(db, 'competencyAssessments'),
      where('academicYear', '==', systemAcademicYear),
      where('semester', '==', systemSemester)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data: Record<string, Partial<CompetencyAssessment>> = {};
        snapshot.docs.forEach((d) => {
          const item = d.data() as CompetencyAssessment;
          if (item.studentId) {
            data[item.studentId] = { id: d.id, ...item };
          }
        });
        setAssessments(data);
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'competencyAssessments')
    );

    return () => unsubscribe();
  }, [systemAcademicYear, systemSemester]);

  // Load supporting evidence data for smart suggestions
  useEffect(() => {
    if (!auth?.currentUser || !systemAcademicYear || !systemSemester) return;

    const unsubScores = onSnapshot(
      query(
        collection(db, 'subject_scores'),
        where('academicYear', '==', systemAcademicYear),
        where('semester', '==', systemSemester)
      ),
      (snap) => {
        setScoresData(
          snap.docs.map((d) => ({ id: d.id, ...d.data() } as SubjectScore))
        );
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'subject_scores')
    );

    const unsubRecords = onSnapshot(
      collection(db, 'records'),
      (snap) => {
        setLessonRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'records')
    );

    const unsubAttendance = onSnapshot(
      query(
        collection(db, 'attendanceSessions'),
        where('academicYear', '==', systemAcademicYear),
        where('semester', '==', systemSemester)
      ),
      (snap) => {
        setAttendanceData(
          snap.docs.map((d) => ({ id: d.id, ...d.data() } as AttendanceSession))
        );
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'attendanceSessions')
    );

    const unsubDiscipline = onSnapshot(
      collection(db, 'disciplineIncidents'),
      (snap) => {
        setDisciplineData(
          snap.docs.map((d) => ({ id: d.id, ...d.data() } as DisciplineIncident))
        );
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'disciplineIncidents')
    );

    return () => {
      unsubScores();
      unsubRecords();
      unsubAttendance();
      unsubDiscipline();
    };
  }, [systemAcademicYear, systemSemester]);

  const isTeacherActionAllowed = useMemo(() => {
    if (!currentTeacher) return false;
    if (currentTeacher.email === 'piyarat.bct@gmail.com') return true;
    return hasAnyRole(currentTeacher, ['admin', 'academic', 'deputy', 'teacher', 'special_teacher']);
  }, [currentTeacher]);

  // Compute data-driven evidence & suggested scores per student
  const studentEvidenceMap = useMemo(() => {
    const map: Record<
      string,
      {
        suggested: Record<CompKey, number>;
        notes: string[];
      }
    > = {};

    const badBehaviorTypes = [
      'fight',
      'assault',
      'feud',
      'bullying',
      'vandalism',
      'disruption',
    ];

    filteredStudents.forEach((student) => {
      const lessonBuckets: Record<CompKey, number[]> = {
        c1: [],
        c2: [],
        c3: [],
        c4: [],
        c5: [],
      };
      const subjectBuckets: Record<CompKey, number[]> = {
        c1: [],
        c2: [],
        c3: [],
        c4: [],
        c5: [],
      };
      const notes: string[] = [];

      // 1. Classroom post-teaching competency evaluations
      lessonRecords.forEach((rec) => {
        const stuScores = rec.studentCompetencyScores?.[student.id];
        if (!stuScores) return;
        Object.entries(stuScores).forEach(([compLabel, rawScore]) => {
          const key = mapCompetencyKeyword(compLabel);
          const num = Number(rawScore);
          if (key && !isNaN(num)) {
            lessonBuckets[key].push(num);
          }
        });
      });

      // 2. Subject scores mapped to the 5 competencies
      const stuSubjectScores = scoresData.filter(
        (s) => s.studentId === student.id && typeof s.totalScore === 'number' && s.totalScore > 0
      );
      stuSubjectScores.forEach((s) => {
        const sub = (s.subject || '').toLowerCase();
        const sc = s.totalScore || 0;
        if (
          sub.includes('ภาษาไทย') ||
          sub.includes('ภาษาอังกฤษ') ||
          sub.includes('ภาษาจีน')
        ) {
          subjectBuckets.c1.push(sc);
        }
        if (sub.includes('คณิตศาสตร์') || sub.includes('วิทยาศาสตร์')) {
          subjectBuckets.c2.push(sc);
          subjectBuckets.c3.push(sc);
        }
        if (
          sub.includes('สังคม') ||
          sub.includes('การงาน') ||
          sub.includes('สุขศึกษา') ||
          sub.includes('พลศึกษา') ||
          sub.includes('ศิลปะ') ||
          sub.includes('แนะแนว')
        ) {
          subjectBuckets.c4.push(sc);
        }
        if (
          sub.includes('เทคโนโลยี') ||
          sub.includes('คอมพิวเตอร์') ||
          sub.includes('วิทยาการคำนวณ') ||
          sub.includes('วิทยาศาสตร์')
        ) {
          subjectBuckets.c5.push(sc);
        }
      });

      // 3. Attendance & discipline for Life Skills (c4)
      let present = 0;
      let totalAtt = 0;
      attendanceData.forEach((sess) => {
        const st = sess.attendanceData?.[student.id];
        if (st) {
          totalAtt++;
          if (st === 'present') present++;
        }
      });
      const attPct = totalAtt > 0 ? (present / totalAtt) * 100 : null;
      const hasInfraction = disciplineData.some(
        (inc) =>
          inc.offenderIds?.includes(student.id) &&
          badBehaviorTypes.includes(inc.type)
      );

      // Build suggested scores (0-3)
      const suggested: Record<CompKey, number> = {
        c1: 2,
        c2: 2,
        c3: 2,
        c4: 2,
        c5: 2,
      };

      const avg = (arr: number[]) =>
        arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

      OBEC_COMPETENCIES.forEach(({ id, short }) => {
        const lessonAvg = avg(lessonBuckets[id]);
        const subAvg = avg(subjectBuckets[id]);

        if (lessonAvg !== null) {
          const rounded = Math.max(0, Math.min(3, Math.round(lessonAvg)));
          suggested[id] = rounded;
          notes.push(`หลังสอน(${short}) ${lessonAvg.toFixed(1)}`);
        } else if (subAvg !== null) {
          if (subAvg >= 80) suggested[id] = 3;
          else if (subAvg >= 65) suggested[id] = 2;
          else if (subAvg >= 50) suggested[id] = 1;
          else suggested[id] = 0;
        }
      });

      if (attPct !== null) {
        if (attPct >= 90 && !hasInfraction && suggested.c4 < 3) {
          suggested.c4 = 3;
        }
        notes.push(`มาเรียน ${attPct.toFixed(0)}%`);
      }
      if (hasInfraction) {
        suggested.c4 = Math.min(suggested.c4, 1);
        notes.push('มีบันทึกพฤติกรรม');
      }
      if (stuSubjectScores.length > 0) {
        const overallSubAvg =
          stuSubjectScores.reduce((acc, s) => acc + (s.totalScore || 0), 0) /
          stuSubjectScores.length;
        notes.push(`คะแนนเฉลี่ย ${overallSubAvg.toFixed(0)}%`);
      }

      map[student.id] = { suggested, notes };
    });

    return map;
  }, [filteredStudents, lessonRecords, scoresData, attendanceData, disciplineData]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const handleAutoEvaluate = () => {
    setAssessments((prev) => {
      const next = { ...prev };
      filteredStudents.forEach((student) => {
        const suggested = studentEvidenceMap[student.id]?.suggested || {
          c1: 2,
          c2: 2,
          c3: 2,
          c4: 2,
          c5: 2,
        };
        next[student.id] = {
          ...(next[student.id] || {}),
          studentId: student.id,
          academicYear: systemAcademicYear,
          semester: systemSemester,
          c1: suggested.c1,
          c2: suggested.c2,
          c3: suggested.c3,
          c4: suggested.c4,
          c5: suggested.c5,
        };
      });
      return next;
    });
    showToast(
      'success',
      'คำนวณคะแนนแนะนำจากข้อมูลการเรียนและบันทึกหลังสอนเรียบร้อยแล้ว กรุณาตรวจสอบและกดบันทึก'
    );
  };

  const handleBulkSetScore = (score: number) => {
    setAssessments((prev) => {
      const next = { ...prev };
      filteredStudents.forEach((student) => {
        next[student.id] = {
          ...(next[student.id] || {}),
          studentId: student.id,
          academicYear: systemAcademicYear,
          semester: systemSemester,
          c1: score,
          c2: score,
          c3: score,
          c4: score,
          c5: score,
        };
      });
      return next;
    });
  };

  const handleScoreChange = (studentId: string, compId: CompKey, value: number) => {
    setAssessments((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {
          studentId,
          academicYear: systemAcademicYear,
          semester: systemSemester,
        }),
        [compId]: value,
      },
    }));
  };

  const handleSave = async () => {
    if (!systemAcademicYear || !systemSemester) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      const updatedByName =
        currentTeacher?.thaiName || currentTeacher?.displayName || 'ครูผู้สอน';
      const now = new Date().toISOString();

      const writes = filteredStudents
        .map((student) => {
          const data = assessments[student.id];
          if (!data) return null;
          const hasAny = OBEC_COMPETENCIES.some((c) => data[c.id] !== undefined);
          if (!hasAny) return null;

          const docId = `${student.id}_${systemAcademicYear}_${systemSemester}`;
          const payload = cleanFirestoreData({
            studentId: student.id,
            academicYear: systemAcademicYear,
            semester: systemSemester,
            c1: data.c1 ?? 2,
            c2: data.c2 ?? 2,
            c3: data.c3 ?? 2,
            c4: data.c4 ?? 2,
            c5: data.c5 ?? 2,
            updatedAt: now,
            updatedByName,
          });
          return setDoc(doc(db, 'competencyAssessments', docId), payload, {
            merge: true,
          });
        })
        .filter(Boolean) as Promise<void>[];

      if (writes.length === 0) {
        showToast('error', 'ยังไม่มีคะแนนสมรรถนะที่ถูกกรอกในห้องเรียนนี้');
        setIsSaving(false);
        return;
      }

      await Promise.all(writes);
      showToast(
        'success',
        `บันทึกผลประเมินสมรรถนะสำคัญ 5 ประการ (${writes.length} คน) เรียบร้อยแล้ว`
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'competencyAssessments');
      } catch {
        // Displayed cleanly via inline toast
      }
      showToast('error', 'เกิดข้อผิดพลาดในการบันทึก กรุณาตรวจสอบสิทธิ์ผู้ใช้งาน');
    } finally {
      setIsSaving(false);
    }
  };

  // Classroom summary counts
  const summaryStats = useMemo(() => {
    const counts = {
      total: filteredStudents.length,
      assessed: 0,
      excellent: 0,
      good: 0,
      pass: 0,
      fail: 0,
    };
    filteredStudents.forEach((s) => {
      const res = evaluateCompetencyOverall(assessments[s.id]);
      if (res.code !== 'pending') counts.assessed++;
      if (res.code === 'excellent') counts.excellent++;
      else if (res.code === 'good') counts.good++;
      else if (res.code === 'pass') counts.pass++;
      else if (res.code === 'fail') counts.fail++;
    });
    return counts;
  }, [filteredStudents, assessments]);

  const getSelectClass = (score: number | undefined) => {
    if (score === 3) return 'bg-emerald-50 text-emerald-800 border-emerald-200 font-bold';
    if (score === 2) return 'bg-white text-slate-800 border-slate-200 font-semibold';
    if (score === 1) return 'bg-amber-50 text-amber-800 border-amber-200 font-semibold';
    if (score === 0) return 'bg-rose-50 text-rose-700 border-rose-200 font-bold';
    return 'bg-slate-50 text-slate-400 border-slate-200';
  };

  const STUDENTS_PER_PRINT_PAGE = 26;
  const printPages = useMemo(() => {
    const chunks: Student[][] = [];
    for (let i = 0; i < filteredStudents.length; i += STUDENTS_PER_PRINT_PAGE) {
      chunks.push(filteredStudents.slice(i, i + STUDENTS_PER_PRINT_PAGE));
    }
    if (chunks.length === 0) chunks.push([]);
    return chunks;
  }, [filteredStudents]);

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-black text-slate-800 flex items-center gap-2">
            <BrainCircuit className="h-5 w-5 text-emerald-600 shrink-0" />
            ประเมินสมรรถนะสำคัญของผู้เรียน 5 ประการ (ตาม สพฐ.)
          </h2>
          <p className="text-sm text-slate-500">
            ปีการศึกษา {systemAcademicYear} · ภาคเรียนที่ {systemSemester} · ประเมินระดับคุณภาพ 0–3 พร้อมระบบดึงหลักฐานจากบันทึกหลังสอนและผลการเรียนมาช่วยแนะนำ
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-700 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            aria-label="เลือกชั้นเรียน"
          >
            {uniqueGrades.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowRubric((prev) => !prev)}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              showRubric
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <HelpCircle className="w-4 h-4" />
            เกณฑ์ สพฐ.
          </button>

          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            พิมพ์สรุปผล (A4)
          </button>
        </div>
      </div>

      {/* Collapsible OBEC Rubric Guide */}
      {showRubric && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-800">
              กรอบสมรรถนะสำคัญของผู้เรียน 5 ประการ และเกณฑ์สรุปผลตามหลักสูตรแกนกลางฯ สพฐ.
            </h3>
            <span className="text-xs text-slate-500">
              3 = ดีเยี่ยม · 2 = ดี · 1 = ผ่าน · 0 = ปรับปรุง/ไม่ผ่าน
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            {OBEC_COMPETENCIES.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1"
              >
                <p className="font-bold text-slate-800">{c.label}</p>
                <p className="text-slate-600 leading-relaxed">{c.criteria}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 pt-1">
            <strong>เกณฑ์สรุปผลรวม:</strong> ดีเยี่ยม = ได้ระดับ 3 อย่างน้อย 3 ด้าน และไม่มีด้านใดต่ำกว่า 2 · ดี = ได้ระดับ 2 ขึ้นไปอย่างน้อย 3 ด้าน และไม่มีระดับ 0 · ผ่าน = ไม่มีด้านใดได้ระดับ 0 · ไม่ผ่าน = มีด้านใดด้านหนึ่งได้ระดับ 0
          </p>
        </div>
      )}

      {/* Classroom Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
          <p className="text-xs text-slate-500">ประเมินแล้ว</p>
          <p className="text-xl font-black text-slate-800 tabular-nums mt-0.5">
            {summaryStats.assessed}
            <span className="text-xs font-semibold text-slate-400 ml-1">
              / {summaryStats.total} คน
            </span>
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
          <p className="text-xs text-slate-500">ดีเยี่ยม (3)</p>
          <p className="text-xl font-black text-emerald-700 tabular-nums mt-0.5">
            {summaryStats.excellent}
            <span className="text-xs font-medium text-slate-400 ml-1">คน</span>
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
          <p className="text-xs text-slate-500">ดี (2)</p>
          <p className="text-xl font-black text-indigo-700 tabular-nums mt-0.5">
            {summaryStats.good}
            <span className="text-xs font-medium text-slate-400 ml-1">คน</span>
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
          <p className="text-xs text-slate-500">ผ่าน (1)</p>
          <p className="text-xl font-black text-amber-700 tabular-nums mt-0.5">
            {summaryStats.pass}
            <span className="text-xs font-medium text-slate-400 ml-1">คน</span>
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 col-span-2 sm:col-span-1">
          <p className="text-xs text-slate-500">ไม่ผ่าน (0)</p>
          <p className="text-xl font-black text-rose-700 tabular-nums mt-0.5">
            {summaryStats.fail}
            <span className="text-xs font-medium text-slate-400 ml-1">คน</span>
          </p>
        </div>
      </div>

      {/* Inline Feedback Toast */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span className="font-medium">{feedback.text}</span>
        </div>
      )}

      {/* Main Assessment Table Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        {/* Action Bar */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAutoEvaluate}
              disabled={!isTeacherActionAllowed || filteredStudents.length === 0}
              className="px-3.5 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              ประเมินอัตโนมัติ (ดึงข้อมูลประกอบ)
            </button>
            <button
              type="button"
              onClick={() => handleBulkSetScore(2)}
              disabled={!isTeacherActionAllowed || filteredStudents.length === 0}
              className="px-3 py-2 bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
            >
              ตั้งทั้งห้องเป็น ดี (2)
            </button>
            <button
              type="button"
              onClick={() => handleBulkSetScore(3)}
              disabled={!isTeacherActionAllowed || filteredStudents.length === 0}
              className="px-3 py-2 bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
            >
              ตั้งทั้งห้องเป็น ดีเยี่ยม (3)
            </button>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !isTeacherActionAllowed || filteredStudents.length === 0}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors disabled:opacity-50 shadow-sm whitespace-nowrap"
          >
            <Save className="h-4 w-4" />
            {isSaving ? 'กำลังบันทึก...' : 'บันทึกผลการประเมิน'}
          </button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="px-2 py-3 text-center w-12 sticky left-0 bg-slate-100 z-20 border-r border-slate-200">
                  ที่
                </th>
                <th className="px-4 py-3 min-w-[230px] sticky left-[48px] bg-slate-100 z-20 border-r border-slate-200">
                  ชื่อ - นามสกุล / ข้อมูลประกอบการประเมิน
                </th>
                {OBEC_COMPETENCIES.map((c) => (
                  <th
                    key={c.id}
                    className="px-2 py-3 text-center w-24 border-r border-slate-200 leading-tight"
                    title={`${c.label}: ${c.criteria}`}
                  >
                    <div className="text-[10px] font-semibold text-slate-400 tabular-nums">
                      ด้านที่ {c.number}
                    </div>
                    <div className="text-xs font-bold text-slate-800 mt-0.5">
                      {c.short}
                    </div>
                  </th>
                ))}
                <th className="px-3 py-3 text-center w-24 bg-emerald-50/80 font-bold text-emerald-800 leading-tight">
                  สรุปผล
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length > 0 ? (
                filteredStudents.map((student) => {
                  const rowData = assessments[student.id];
                  const summary = evaluateCompetencyOverall(rowData);
                  const evidenceNotes = studentEvidenceMap[student.id]?.notes || [];

                  return (
                    <tr
                      key={student.id}
                      className="hover:bg-slate-50/80 transition-colors group"
                    >
                      <td className="px-2 py-3 text-center sticky left-0 bg-white group-hover:bg-slate-50 z-10 border-r border-slate-200 font-medium text-slate-500 tabular-nums">
                        {student.number || '-'}
                      </td>
                      <td className="px-4 py-3 sticky left-[48px] bg-white group-hover:bg-slate-50 z-10 border-r border-slate-200">
                        <div className="font-bold text-slate-800 leading-snug">
                          {student.firstName} {student.lastName}
                          {student.nickname && (
                            <span className="text-xs font-normal text-slate-400 ml-1.5">
                              ({student.nickname})
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          {evidenceNotes.length > 0
                            ? evidenceNotes.join(' · ')
                            : 'ยังไม่มีข้อมูลหลักฐานอัตโนมัติในภาคเรียนนี้'}
                        </p>
                      </td>
                      {OBEC_COMPETENCIES.map((c) => {
                        const score = rowData?.[c.id];
                        return (
                          <td
                            key={c.id}
                            className="px-2 py-2.5 text-center border-r border-slate-200"
                          >
                            <select
                              value={score !== undefined ? score : ''}
                              onChange={(e) =>
                                handleScoreChange(
                                  student.id,
                                  c.id,
                                  Number(e.target.value)
                                )
                              }
                              disabled={!isTeacherActionAllowed}
                              aria-label={`${student.firstName} ${c.label}`}
                              className={`w-full text-center py-1.5 px-1.5 rounded-lg border cursor-pointer outline-none transition-colors text-sm tabular-nums ${getSelectClass(
                                score
                              )}`}
                            >
                              <option value="" disabled>
                                -
                              </option>
                              <option value={3}>3</option>
                              <option value={2}>2</option>
                              <option value={1}>1</option>
                              <option value={0}>0</option>
                            </select>
                          </td>
                        );
                      })}
                      <td
                        className={`px-2 py-2.5 text-center text-xs ${summary.className}`}
                      >
                        {summary.label}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-slate-500"
                  >
                    ไม่พบรายชื่อนักเรียนที่กำลังศึกษาในชั้น {selectedGrade}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Legend Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            ระดับคุณภาพ: <strong>3</strong> ดีเยี่ยม · <strong>2</strong> ดี ·{' '}
            <strong>1</strong> ผ่าน · <strong>0</strong> ไม่ผ่าน/ปรับปรุง
          </span>
          <span>
            ผลประเมินจะถูกส่งเชื่อมโยงไปยัง SAR มาตรฐานที่ 1 โดยอัตโนมัติ
          </span>
        </div>
      </div>

      {/* A4 Print Preview Modal */}
      {showPrintModal && (
        <PDFPrintHelper
          layout="portrait"
          onClose={() => setShowPrintModal(false)}
          documentTitle={`แบบประเมินสมรรถนะสำคัญ_5_ประการ_${selectedGrade}_ปี_${systemAcademicYear}`}
        >
          {printPages.map((pageStudents, pIdx) => (
            <PrintPageContainer key={pIdx} layout="portrait">
              <PrintHeader
                title="แบบสรุปผลการประเมินสมรรถนะสำคัญของผู้เรียน 5 ประการ (ตามหลักสูตรแกนกลางฯ สพฐ.)"
                subtitle={
                  <div className="flex justify-center flex-wrap gap-x-6 gap-y-1 text-xs sm:text-sm font-semibold text-slate-700 mt-1">
                    <span>
                      <strong>ระดับชั้น:</strong> {selectedGrade}
                    </span>
                    <span>
                      <strong>ภาคเรียนที่:</strong> {systemSemester}
                    </span>
                    <span>
                      <strong>ปีการศึกษา:</strong> {systemAcademicYear}
                    </span>
                    <span>
                      <strong>จำนวนนักเรียน:</strong> {filteredStudents.length} คน
                    </span>
                  </div>
                }
              />

              <table className="w-full border-collapse border border-black text-black text-xs mt-3">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-black py-1.5 px-1.5 text-center w-10">
                      เลขที่
                    </th>
                    <th className="border border-black py-1.5 px-2 text-center w-24">
                      เลขประจำตัว
                    </th>
                    <th className="border border-black py-1.5 px-2.5 text-left">
                      ชื่อ - นามสกุล
                    </th>
                    {OBEC_COMPETENCIES.map((c) => (
                      <th
                        key={c.id}
                        className="border border-black py-1.5 px-1 text-center w-16 leading-tight"
                      >
                        <div className="text-[10px]">ข้อ {c.number}</div>
                        <div className="text-[10px] font-bold">{c.short}</div>
                      </th>
                    ))}
                    <th className="border border-black py-1.5 px-1.5 text-center w-20">
                      สรุปผล
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageStudents.map((stu, idx) => {
                    const row = assessments[stu.id];
                    const res = evaluateCompetencyOverall(row);
                    return (
                      <tr key={stu.id} className="h-6">
                        <td className="border border-black px-1.5 py-1 text-center tabular-nums">
                          {stu.number || pIdx * STUDENTS_PER_PRINT_PAGE + idx + 1}
                        </td>
                        <td className="border border-black px-2 py-1 text-center tabular-nums">
                          {stu.studentId || '-'}
                        </td>
                        <td className="border border-black px-2.5 py-1 whitespace-nowrap">
                          {stu.firstName} {stu.lastName}
                        </td>
                        {OBEC_COMPETENCIES.map((c) => (
                          <td
                            key={c.id}
                            className="border border-black px-1 py-1 text-center tabular-nums"
                          >
                            {row?.[c.id] !== undefined ? row[c.id] : '-'}
                          </td>
                        ))}
                        <td className="border border-black px-1.5 py-1 text-center font-bold">
                          {res.label}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {pIdx === printPages.length - 1 && (
                <div className="mt-6 space-y-4 text-xs">
                  <div className="border border-slate-300 rounded p-3 bg-slate-50/70 flex flex-wrap justify-between gap-2 tabular-nums">
                    <span>
                      <strong>สรุปผลระดับชั้น {selectedGrade}:</strong> ประเมินแล้ว{' '}
                      {summaryStats.assessed}/{summaryStats.total} คน
                    </span>
                    <span>
                      ดีเยี่ยม {summaryStats.excellent} คน · ดี {summaryStats.good}{' '}
                      คน · ผ่าน {summaryStats.pass} คน · ไม่ผ่าน {summaryStats.fail}{' '}
                      คน
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-8 pt-2">
                    <PrintSignatureBox
                      role="ครูประจำชั้น / ผู้ประเมิน"
                      name={
                        currentTeacher?.thaiName ||
                        currentTeacher?.displayName ||
                        ''
                      }
                      isCompact
                    />
                    <PrintSignatureBox
                      role="หัวหน้าฝ่ายวิชาการ / ผู้ตรวจสอบ"
                      isCompact
                    />
                  </div>
                </div>
              )}

              <div className="text-right text-[10px] text-slate-500 mt-3 tabular-nums">
                หน้า {pIdx + 1} จาก {printPages.length}
              </div>
            </PrintPageContainer>
          ))}
        </PDFPrintHelper>
      )}
    </div>
  );
};
