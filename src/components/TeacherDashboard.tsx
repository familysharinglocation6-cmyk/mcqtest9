import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FileSpreadsheet,
  LogOut,
  PauseCircle,
  Pencil,
  PlayCircle,
  Printer,
  Trash2,
} from 'lucide-react';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import {
  getActiveEditionBoard,
  getActiveEditionClass,
  getBoardEditionShortBadge,
  getEditionAllowedGrades,
  getEditionShortBadge,
  isBoardRestricted,
  isEditionRestricted,
  isTestBoardAllowed,
} from '../config/appEdition';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  deleteMCQTest,
  recordTeacherActivity,
  releaseAttemptResult,
  toggleTestActiveStatus,
} from '../services/mcqService';
import {
  GRADE_LABELS,
  GradeLevel,
  MCQTest,
  TestAttempt,
  getAttemptBreakdown,
  getResultModeShortLabel,
} from '../types';
import { TestGeneratorPanel } from './TestGeneratorPanel';
import { TestRunner } from './TestRunner';
import { PrintablePaperModal } from './PrintablePaperModal';
import { ScheduleAccessModal } from './ScheduleAccessModal';
import { AccountPasswordButton } from './AccountPasswordModal';
import { DeveloperFooter } from './DeveloperFooter';
import { getEffectiveTestEndMs, parseRecordTimestampMs } from '../utils/studentRecord';
import {
  ExcelResultExportRow,
  TimeOfDaySlot,
  exportTestResultsToExcel,
  formatPaperTimeSlot,
  getTestStartTimestampMs,
  matchesTimeOfDaySlot,
  toLocalDateInputValue,
} from '../utils/excelExport';

export function TeacherDashboard() {
  const { firebaseUser, userProfile, systemSettings, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<'create' | 'bank' | 'submissions'>('create');
  const [myTests, setMyTests] = useState<MCQTest[]>([]);
  const [submissions, setSubmissions] = useState<TestAttempt[]>([]);
  const [previewTest, setPreviewTest] = useState<MCQTest | null>(null);
  const [printingTest, setPrintingTest] = useState<MCQTest | null>(null);
  const [editingTest, setEditingTest] = useState<MCQTest | null>(null);
  const [subClassFilter, setSubClassFilter] = useState<GradeLevel | 'All'>('All');
  const [subSubjectFilter, setSubSubjectFilter] = useState<string>('All');
  const [subDateFilter, setSubDateFilter] = useState<string>('');
  const [subTimeSlotFilter, setSubTimeSlotFilter] = useState<TimeOfDaySlot>('all');
  const [subTestFilter, setSubTestFilter] = useState<string>('all');
  const [subSearchQuery, setSubSearchQuery] = useState<string>('');
  const [schedulingState, setSchedulingState] = useState<{
    test: MCQTest;
    initialActive?: boolean;
    expiredNotice?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!userProfile) return;

    const testsQuery = query(
      collection(db, 'tests'),
      where('createdBy', '==', userProfile.uid),
    );
    const unsubTests = onSnapshot(
      testsQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MCQTest);
        list.sort((a, b) => {
          const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return bSec - aSec;
        });
        setMyTests(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'tests');
      },
    );

    const attemptsQuery = query(
      collection(db, 'attempts'),
      where('testCreatorId', '==', userProfile.uid),
    );
    const unsubAttempts = onSnapshot(
      attemptsQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TestAttempt);
        list.sort((a, b) => {
          const aSec = (a.submittedAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const bSec = (b.submittedAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return bSec - aSec;
        });
        setSubmissions(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'attempts');
      },
    );

    return () => {
      unsubTests();
      unsubAttempts();
    };
  }, [userProfile]);

  const activeEdition = getActiveEditionClass();
  const isRestrictedEdition = isEditionRestricted(activeEdition);
  const editionGrades = getEditionAllowedGrades(activeEdition);
  const singleLockedGrade = editionGrades.length === 1 ? editionGrades[0] : undefined;
  const activeBoard = getActiveEditionBoard();
  const isRestrictedBoard = isBoardRestricted(activeBoard);
  const boardBadge = getBoardEditionShortBadge(activeBoard);
  const myTestBoardById = new Map(myTests.map((t) => [t.id, t.board]));
  const visibleTests = myTests.filter((t) => {
    const allowed = t.allowedGrades && t.allowedGrades.length > 0 ? t.allowedGrades : [t.grade];
    const gradeOk = !isRestrictedEdition || allowed.some((g) => editionGrades.includes(g));
    const boardOk = !isRestrictedBoard || isTestBoardAllowed(t.board, activeBoard);
    return gradeOk && boardOk;
  });
  const visibleSubmissions = submissions.filter((s) => {
    const gradeOk = !isRestrictedEdition || editionGrades.includes(s.grade as GradeLevel);
    const boardOk = !isRestrictedBoard || isTestBoardAllowed(myTestBoardById.get(s.testId), activeBoard);
    return gradeOk && boardOk;
  });
  const teacherPaperCreationAllowed = systemSettings.allowTeacherPaperCreation !== false;

  const visibleTestById = useMemo(
    () => new Map(visibleTests.map((t) => [t.id, t])),
    [visibleTests],
  );

  const subSubjectOptions = useMemo(() => {
    const set = new Set<string>();
    visibleTests.forEach((t) => {
      if (subClassFilter !== 'All') {
        const allowed =
          t.allowedGrades && t.allowedGrades.length > 0 ? t.allowedGrades : [t.grade];
        if (!allowed.some((g) => String(g).trim() === subClassFilter)) return;
      }
      if (t.subject) set.add(t.subject);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [visibleTests, subClassFilter]);

  const subTestsDropdownOptions = useMemo(() => {
    return visibleTests
      .filter((t) => {
        if (subClassFilter !== 'All') {
          const allowed =
            t.allowedGrades && t.allowedGrades.length > 0 ? t.allowedGrades : [t.grade];
          if (!allowed.some((g) => String(g).trim() === subClassFilter)) return false;
        }
        if (subSubjectFilter !== 'All' && t.subject !== subSubjectFilter) {
          return false;
        }
        if (subDateFilter) {
          if (toLocalDateInputValue(getTestStartTimestampMs(t)) !== subDateFilter) {
            return false;
          }
        }
        if (!matchesTimeOfDaySlot(t, subTimeSlotFilter)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (getTestStartTimestampMs(b) ?? 0) - (getTestStartTimestampMs(a) ?? 0));
  }, [visibleTests, subClassFilter, subSubjectFilter, subDateFilter, subTimeSlotFilter]);

  useEffect(() => {
    if (
      subTestFilter !== 'all' &&
      !subTestsDropdownOptions.some((t) => t.id === subTestFilter)
    ) {
      setSubTestFilter('all');
    }
  }, [subTestFilter, subTestsDropdownOptions]);

  const selectedSubTestObj = useMemo(
    () =>
      subTestFilter === 'all'
        ? null
        : subTestsDropdownOptions.find((t) => t.id === subTestFilter) ?? null,
    [subTestsDropdownOptions, subTestFilter],
  );

  const scopedSubmissions = useMemo(() => {
    const allowedTestIds = new Set(subTestsDropdownOptions.map((t) => t.id));
    const hasExtraTestFilter =
      Boolean(subDateFilter) ||
      subSubjectFilter !== 'All' ||
      subTimeSlotFilter !== 'all';
    return visibleSubmissions.filter((s) => {
      if (subClassFilter !== 'All' && String(s.grade).trim() !== subClassFilter) {
        return false;
      }
      if (subSubjectFilter !== 'All' && s.subject !== subSubjectFilter) {
        return false;
      }
      if (subTestFilter !== 'all') {
        return s.testId === subTestFilter;
      }
      if (hasExtraTestFilter) {
        if (allowedTestIds.has(s.testId)) return true;
        const parentTest = visibleTestById.get(s.testId);
        if (parentTest) {
          if (
            subDateFilter &&
            toLocalDateInputValue(getTestStartTimestampMs(parentTest)) !== subDateFilter
          ) {
            return false;
          }
          if (!matchesTimeOfDaySlot(parentTest, subTimeSlotFilter)) {
            return false;
          }
          return true;
        }
        if (
          subDateFilter &&
          toLocalDateInputValue(parseRecordTimestampMs(s.submittedAt)) !== subDateFilter
        ) {
          return false;
        }
        return subTimeSlotFilter === 'all';
      }
      return true;
    });
  }, [
    visibleSubmissions,
    subClassFilter,
    subSubjectFilter,
    subTestFilter,
    subDateFilter,
    subTimeSlotFilter,
    subTestsDropdownOptions,
    visibleTestById,
  ]);

  const filteredSubmissions = useMemo(() => {
    const q = subSearchQuery.trim().toLowerCase();
    if (!q) return scopedSubmissions;
    return scopedSubmissions.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        (s.studentIdentifier || '').toLowerCase().includes(q) ||
        s.testTitle.toLowerCase().includes(q) ||
        s.subject.toLowerCase().includes(q),
    );
  }, [scopedSubmissions, subSearchQuery]);

  const submissionSummary = useMemo(() => {
    const present = scopedSubmissions.filter((s) => !s.autoCancelled);
    const cancelledCount = scopedSubmissions.filter((s) => s.autoCancelled).length;
    const presentCount = present.length;
    const passPct = systemSettings.passingPercentage;
    const passCount = present.filter((s) => (s.percentage ?? 0) >= passPct).length;
    const failCount = presentCount - passCount;
    const averagePercentage =
      presentCount > 0
        ? Math.round(
            (present.reduce((sum, s) => sum + (s.percentage ?? 0), 0) / presentCount) * 10,
          ) / 10
        : 0;
    const highestPercentage =
      presentCount > 0 ? Math.max(...present.map((s) => s.percentage ?? 0)) : 0;
    const lowestPercentage =
      presentCount > 0 ? Math.min(...present.map((s) => s.percentage ?? 0)) : 0;

    return {
      testsCount: selectedSubTestObj ? 1 : subTestsDropdownOptions.length,
      presentCount,
      cancelledCount,
      passCount,
      failCount,
      averagePercentage,
      highestPercentage,
      lowestPercentage,
    };
  }, [
    scopedSubmissions,
    selectedSubTestObj,
    subTestsDropdownOptions.length,
    systemSettings.passingPercentage,
  ]);

  function handleExportTeacherExcel() {
    const passPct = systemSettings.passingPercentage;
    const sorted = [...scopedSubmissions].sort((a, b) => {
      if (Boolean(a.autoCancelled) !== Boolean(b.autoCancelled)) {
        return a.autoCancelled ? 1 : -1;
      }
      return (b.percentage ?? 0) - (a.percentage ?? 0);
    });

    const exportRows: ExcelResultExportRow[] = sorted.map((s) => {
      const parentTest = visibleTestById.get(s.testId);
      const breakdown = getAttemptBreakdown(s);
      const obtained = Math.round((s.obtainedMarks ?? s.score ?? 0) * 100) / 100;
      const total = Math.round((s.totalMarks ?? s.totalQuestions ?? 0) * 100) / 100;
      const pct = s.percentage ?? 0;
      const isCancelled = Boolean(s.autoCancelled);
      const submittedMs = parseRecordTimestampMs(s.submittedAt);

      return {
        rollNo: s.studentIdentifier || s.studentId.slice(0, 8),
        studentName: s.studentName,
        grade: s.grade,
        subject: s.subject,
        paperTitle: s.testTitle,
        paperTime: parentTest ? formatPaperTimeSlot(parentTest) : '-',
        attendanceStatus: isCancelled ? 'Cancelled' : 'Present',
        obtainedMarks: obtained,
        totalMarks: total,
        percentage: pct,
        passStatus: isCancelled ? 'Cancelled' : pct >= passPct ? 'Pass' : 'Fail',
        correctCount: breakdown.correct,
        wrongCount: breakdown.wrong,
        skippedCount: breakdown.skipped,
        releaseStatus: s.resultReleased ? 'Released' : 'Held',
        timestampLabel: submittedMs ? new Date(submittedMs).toLocaleString() : '-',
      };
    });

    const classLabel =
      subClassFilter === 'All' ? 'All Classes' : GRADE_LABELS[subClassFilter];

    exportTestResultsToExcel({
      filenameBase: selectedSubTestObj
        ? `Result_${selectedSubTestObj.grade}_${selectedSubTestObj.subject}_${selectedSubTestObj.title}`
        : `Teacher_Result_Sheet_${subClassFilter === 'All' ? 'All_Classes' : subClassFilter}`,
      classLabel,
      dateLabel: subDateFilter || 'All Dates',
      paperTitle: selectedSubTestObj ? selectedSubTestObj.title : 'All Selected Papers',
      paperTimeLabel: selectedSubTestObj
        ? formatPaperTimeSlot(selectedSubTestObj)
        : subDateFilter || 'All Dates & Times',
      subjectLabel: selectedSubTestObj ? selectedSubTestObj.subject : userProfile?.subject || 'All',
      passingPercentage: passPct,
      includeAbsentSummary: false,
      summary: {
        totalEnrolledStudents: null,
        totalTestsCount: submissionSummary.testsCount,
        presentCount: submissionSummary.presentCount,
        cancelledCount: submissionSummary.cancelledCount,
        absentCount: null,
        passCount: submissionSummary.passCount,
        failAppearedCount: submissionSummary.failCount,
        averagePercentage: submissionSummary.averagePercentage,
        highestPercentage: submissionSummary.highestPercentage,
        lowestPercentage: submissionSummary.lowestPercentage,
        attendanceRatePercentage: null,
      },
      rows: exportRows,
    });
  }

  if (!userProfile) return null;

  if (previewTest) {
    return (
      <TestRunner
        test={previewTest}
        studentProfile={userProfile}
        systemSettings={systemSettings}
        previewMode
        onExit={() => setPreviewTest(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="h-1 w-full bg-gradient-to-r from-teal-600 via-blue-600 to-amber-500" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
          <div className="font-display text-base sm:text-lg font-bold text-slate-900 whitespace-nowrap shrink-0 inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-gradient-to-br from-teal-600 to-emerald-600 shrink-0" />
            <span>MeritExam Teacher</span>
            {isRestrictedBoard && (
              <span
                className={`px-2 py-0.5 text-[11px] font-bold border rounded ${
                  activeBoard === 'punjab_ptb'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                }`}
              >
                {boardBadge}
              </span>
            )}
            {isRestrictedEdition && (
              <span className="px-2 py-0.5 text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200 rounded">
                {getEditionShortBadge(activeEdition)}
              </span>
            )}
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'create'
                  ? 'border-blue-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Create MCQ Test
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bank')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'bank'
                  ? 'border-blue-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              My Tests ({visibleTests.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('submissions')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'submissions'
                  ? 'border-blue-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Submissions ({visibleSubmissions.length})
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <AccountPasswordButton />
            <button
              type="button"
              onClick={() => void logout()}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full min-w-0 mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6 flex-1">
        <nav aria-label="Teacher sections" className="grid grid-cols-3 gap-2 md:hidden">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`px-2.5 py-2.5 text-xs font-semibold rounded-lg border text-center whitespace-nowrap truncate cursor-pointer transition-colors ${
              activeTab === 'create'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Create Paper
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bank')}
            className={`px-2.5 py-2.5 text-xs font-semibold rounded-lg border text-center whitespace-nowrap truncate cursor-pointer transition-colors ${
              activeTab === 'bank'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            My Tests ({visibleTests.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('submissions')}
            className={`px-2.5 py-2.5 text-xs font-semibold rounded-lg border text-center whitespace-nowrap truncate cursor-pointer transition-colors ${
              activeTab === 'submissions'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Results ({visibleSubmissions.length})
          </button>
        </nav>

        <div className="bg-white border border-teal-200/80 rounded-xl overflow-hidden shadow-xs">
          <div className="h-1.5 w-full bg-gradient-to-r from-teal-600 to-emerald-600" />
          <div className="bg-gradient-to-r from-teal-50/60 via-white to-emerald-50/40 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                {userProfile.fullName}
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Verified Teacher · Subject: <span className="font-semibold text-teal-800">{userProfile.subject}</span> · Class Focus: <span className="font-semibold text-slate-800">{userProfile.grade}</span>
              </p>
            </div>
            <div className="text-left md:text-right">
              <p className="text-xs text-slate-500">Admin Examination Policy</p>
              <p className="text-sm font-semibold text-teal-800 mt-0.5">
                {getResultModeShortLabel(systemSettings.resultMode)}
              </p>
              {!teacherPaperCreationAllowed && (
                <p className="text-xs font-semibold text-orange-700 mt-1 inline-flex items-center gap-1">
                  <PauseCircle className="w-3.5 h-3.5" />
                  New Paper Creation Paused by Admin
                </p>
              )}
            </div>
          </div>
        </div>

        {activeTab === 'create' && (
          teacherPaperCreationAllowed || editingTest ? (
            <TestGeneratorPanel
              creatorUid={userProfile.uid}
              creatorName={userProfile.fullName}
              creatorRole="teacher"
              defaultGrade={
                userProfile.grade !== 'All' && editionGrades.includes(userProfile.grade as GradeLevel)
                  ? userProfile.grade
                  : editionGrades[0]
              }
              lockedGrade={singleLockedGrade}
              defaultSubject={userProfile.subject}
              systemSettings={systemSettings}
              editingTest={editingTest}
              onCancelEdit={() => {
                setEditingTest(null);
                setActiveTab('bank');
              }}
              onPublished={() => {
                setEditingTest(null);
                setActiveTab('bank');
              }}
            />
          ) : (
            <div className="bg-white border border-orange-200 rounded-xl p-8 text-center space-y-3 shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-orange-50 border border-orange-200 text-orange-700 flex items-center justify-center mx-auto">
                <PauseCircle className="w-6 h-6" />
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Paper Creation Paused by Administrator
              </h2>
              <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                The Administrator has temporarily turned off new paper generation for teachers. You can still view, preview, or print your existing saved tests until the Administrator re-enables paper creation.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('bank')}
                  className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Open My Existing Papers ({myTests.length})
                </button>
              </div>
            </div>
          )
        )}

        {activeTab === 'bank' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Published MCQ Assessments
              </h2>
              {teacherPaperCreationAllowed && (
                <button
                  type="button"
                  onClick={() => setActiveTab('create')}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  New Test
                </button>
              )}
            </div>

            {visibleTests.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                You have not published any MCQ tests yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Title</th>
                      <th className="py-3 px-4">Class · Subject</th>
                      <th className="py-3 px-4">Questions</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {visibleTests.map((t) => {
                      const permittedClasses =
                        t.allowedGrades && t.allowedGrades.length > 0 ? t.allowedGrades : [t.grade];
                      const startMs = t.scheduledReleaseAt ? new Date(t.scheduledReleaseAt).getTime() : NaN;
                      const effectiveEndMs = getEffectiveTestEndMs(t);
                      const now = Date.now();
                      const isExpired = effectiveEndMs !== null && effectiveEndMs < now;
                      const isScheduled = !Number.isNaN(startMs) && startMs > now;
                      return (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-medium text-slate-900">{t.title}</td>
                        <td className="py-3 px-4 text-slate-600">
                          <div>{t.grade} · {t.subject}</div>
                          <div className="text-[11px] text-slate-500">
                            {t.board === 'punjab_ptb' ? 'Punjab Board (PTB)' : 'Federal Board (NBF)'} · Permitted: {permittedClasses.join(', ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-700">
                          <div>
                            {t.questionCount} MCQs
                            {(t.shortQuestions?.length ?? 0) > 0 ? ` · ${t.shortQuestions!.length} Short` : ''}
                            {(t.longQuestions?.length ?? 0) > 0 ? ` · ${t.longQuestions!.length} Long` : ''}{' '}
                            ({t.marksPerQuestion ?? 1} mk/MCQ) · {t.durationMinutes} min
                          </div>
                          {t.negativeMarking && (
                            <div className="text-[11px] font-semibold text-rose-700 mt-0.5">
                              Negative Marking: −{t.negativeMarksPerWrong ?? 1} / Wrong MCQ
                            </div>
                          )}
                          {t.shuffleQuestions && (
                            <div className="text-[11px] font-semibold text-indigo-700 mt-0.5">
                              In-Room Shuffle ON (Unique Order / Student)
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {t.isActive ? (
                            isExpired ? (
                              <span className="text-xs font-semibold text-red-700">Expired (Auto-Hidden)</span>
                            ) : isScheduled ? (
                              <span className="text-xs font-semibold text-amber-700">Scheduled (Countdown Active)</span>
                            ) : (
                              <span className="text-xs font-semibold text-emerald-700">Active</span>
                            )
                          ) : (
                            <span className="text-xs font-semibold text-slate-500">Paused</span>
                          )}
                          {t.scheduledReleaseAt && (
                            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              Starts: {new Date(t.scheduledReleaseAt).toLocaleString()}
                            </div>
                          )}
                          {effectiveEndMs !== null && (
                            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              Closes: {new Date(effectiveEndMs).toLocaleString()}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right align-middle">
                          <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-[235px] max-w-[290px] ml-auto">
                            <button
                              type="button"
                              onClick={() => {
                                setSubClassFilter(singleLockedGrade ?? t.grade);
                                setSubSubjectFilter('All');
                                setSubDateFilter('');
                                setSubTimeSlotFilter('all');
                                setSubSearchQuery('');
                                setSubTestFilter(t.id);
                                setActiveTab('submissions');
                              }}
                              className="px-2 py-1 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              title="View submissions, percentages, and Download Excel sheet for this paper"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" /> Result / Excel
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSchedulingState({
                                  test: t,
                                  expiredNotice: isExpired,
                                })
                              }
                              className="px-2 py-1 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" /> Set Time / Access
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTest(t);
                                setActiveTab('create');
                              }}
                              className="px-2 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Edit Questions
                            </button>
                            <button
                              type="button"
                              onClick={() => setPrintingTest(t)}
                              className="px-2 py-1 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" /> Print Paper
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewTest(t)}
                              className="px-2 py-1 text-xs font-semibold text-blue-700 bg-blue-50/70 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> Preview
                            </button>
                            <button
                              type="button"
                              title={isExpired ? 'Re-Activate & Set Time' : undefined}
                              onClick={() => {
                                if (isExpired) {
                                  setSchedulingState({
                                    test: t,
                                    initialActive: true,
                                    expiredNotice: true,
                                  });
                                } else {
                                  const activating = !t.isActive;
                                  void toggleTestActiveStatus(t.id, activating).then(() => {
                                    const teacherEmail = firebaseUser?.email || userProfile.email || '';
                                    if (activating && teacherEmail) {
                                      void recordTeacherActivity({
                                        teacherId: userProfile.uid,
                                        teacherName: userProfile.fullName,
                                        teacherEmail,
                                        action: 'paper_published',
                                        paperTitle: t.title,
                                        grade: t.grade,
                                        subject: t.subject,
                                        board: t.board,
                                        mcqCount: t.questionCount ?? t.questions?.length ?? 0,
                                        shortCount: t.shortQuestions?.length ?? t.shortQuestionCount ?? 0,
                                        longCount: t.longQuestions?.length ?? t.longQuestionCount ?? 0,
                                        testId: t.id,
                                      }).catch(() => {});
                                    }
                                  });
                                }
                              }}
                              className="px-2 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              {isExpired ? (
                                <>
                                  <PlayCircle className="w-3.5 h-3.5 text-emerald-700" /> Re-Activate
                                </>
                              ) : t.isActive ? (
                                <>
                                  <PauseCircle className="w-3.5 h-3.5" /> Pause
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="w-3.5 h-3.5" /> Activate
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteMCQTest(t.id)}
                              className="px-2 py-1 text-xs font-semibold text-red-700 bg-red-50/70 hover:bg-red-100 border border-red-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'submissions' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <p className="text-xs font-medium text-slate-500">Tests Matching Filter</p>
                <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                  {submissionSummary.testsCount}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {subClassFilter === 'All' ? 'All Classes' : GRADE_LABELS[subClassFilter]}
                </p>
              </div>
              <div className="bg-white border border-emerald-200 rounded-xl p-4 shadow-xs">
                <p className="text-xs font-medium text-emerald-700">Present / Submitted</p>
                <p className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                  {submissionSummary.presentCount}
                  {submissionSummary.cancelledCount > 0 && (
                    <span className="text-xs font-semibold text-orange-700 ml-1.5">
                      (+{submissionSummary.cancelledCount} Cancelled)
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-emerald-700/80 mt-0.5">Submitted Students</p>
              </div>
              <div className="bg-white border border-teal-200 rounded-xl p-4 shadow-xs">
                <p className="text-xs font-medium text-teal-800">
                  Pass / Fail (&ge;{systemSettings.passingPercentage}%)
                </p>
                <p className="font-display text-2xl font-bold text-teal-700 tabular-nums mt-1">
                  {submissionSummary.passCount}{' '}
                  <span className="text-sm font-semibold text-slate-500">Pass</span>
                </p>
                <p className="text-[11px] text-rose-700 font-semibold mt-0.5 tabular-nums">
                  {submissionSummary.failCount} Failed
                </p>
              </div>
              <div className="bg-white border border-indigo-200 rounded-xl p-4 shadow-xs">
                <p className="text-xs font-medium text-indigo-700">Average Score %</p>
                <p className="font-display text-2xl font-bold text-indigo-800 tabular-nums mt-1">
                  {submissionSummary.averagePercentage}%
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  Highest: {submissionSummary.highestPercentage}% · Lowest: {submissionSummary.lowestPercentage}%
                </p>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      Student Test Submissions &amp; Excel Sheet
                    </h2>
                    <p className="text-xs text-slate-500">
                      Filter by class, date, or paper time slot and download the marks &amp; percentage sheet in Excel (.xlsx). (Full class absent roster is visible in Admin Results.)
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={scopedSubmissions.length === 0}
                    onClick={handleExportTeacherExcel}
                    className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-center shadow-xs"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Download Excel (.xlsx)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={subClassFilter}
                    onChange={(e) => {
                      setSubClassFilter(e.target.value as GradeLevel | 'All');
                      setSubSubjectFilter('All');
                      setSubTestFilter('all');
                    }}
                    aria-label="Filter submissions by class"
                    className="px-3 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="All">All Classes</option>
                    {editionGrades.map((g) => (
                      <option key={g} value={g}>
                        {GRADE_LABELS[g]}
                      </option>
                    ))}
                  </select>

                  <select
                    value={subSubjectFilter}
                    onChange={(e) => {
                      setSubSubjectFilter(e.target.value);
                      setSubTestFilter('all');
                    }}
                    aria-label="Filter submissions by subject"
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="All">All Subjects</option>
                    {subSubjectOptions.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>

                  <div className="inline-flex items-center gap-1">
                    <input
                      type="date"
                      value={subDateFilter}
                      onChange={(e) => {
                        setSubDateFilter(e.target.value);
                        setSubTestFilter('all');
                      }}
                      aria-label="Filter teacher papers by date"
                      className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                    />
                    {subDateFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          setSubDateFilter('');
                          setSubTestFilter('all');
                        }}
                        className="px-2 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        All Dates
                      </button>
                    )}
                  </div>

                  <select
                    value={subTimeSlotFilter}
                    onChange={(e) => {
                      setSubTimeSlotFilter(e.target.value as TimeOfDaySlot);
                      setSubTestFilter('all');
                    }}
                    aria-label="Filter papers by time of day"
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="all">All Paper Times</option>
                    <option value="morning">Morning (Before 12 PM)</option>
                    <option value="afternoon">Afternoon (12 PM – 5 PM)</option>
                    <option value="evening">Evening (After 5 PM)</option>
                  </select>

                  <select
                    value={subTestFilter}
                    onChange={(e) => setSubTestFilter(e.target.value)}
                    aria-label="Filter submissions by paper and time"
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg max-w-sm"
                  >
                    <option value="all">
                      All My Papers ({subTestsDropdownOptions.length})
                    </option>
                    {subTestsDropdownOptions.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} · {t.subject} ({t.grade}) — {formatPaperTimeSlot(t)}
                      </option>
                    ))}
                  </select>

                  <input
                    type="search"
                    value={subSearchQuery}
                    onChange={(e) => setSubSearchQuery(e.target.value)}
                    placeholder="Search student or roll no..."
                    aria-label="Search student submissions"
                    className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg w-48 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />

                  {(subClassFilter !== 'All' ||
                    subSubjectFilter !== 'All' ||
                    subDateFilter !== '' ||
                    subTimeSlotFilter !== 'all' ||
                    subTestFilter !== 'all' ||
                    subSearchQuery !== '') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubClassFilter('All');
                        setSubSubjectFilter('All');
                        setSubDateFilter('');
                        setSubTimeSlotFilter('all');
                        setSubTestFilter('all');
                        setSubSearchQuery('');
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              </div>

              {filteredSubmissions.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No student submissions match the selected filters yet.
                </div>
              ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Assessment</th>
                      <th className="py-3 px-4">Class · Subject</th>
                      <th className="py-3 px-4">Score</th>
                      <th className="py-3 px-4">Question Summary</th>
                      <th className="py-3 px-4">Release Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredSubmissions.map((sub) => {
                      const breakdown = getAttemptBreakdown(sub);
                      return (
                      <tr key={sub.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{sub.studentName}</div>
                          <div className="text-xs text-slate-500 font-mono">
                            {sub.studentIdentifier || sub.studentId.slice(0, 8)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-800">{sub.testTitle}</div>
                          {sub.autoCancelled && (
                            <div className="text-[11px] font-semibold text-red-700 mt-0.5">
                              Auto-Cancelled (Left Screen Lock)
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {sub.grade} · {sub.subject}
                        </td>
                        <td className="py-3 px-4 tabular-nums font-semibold text-slate-900">
                          <div>
                            {sub.obtainedMarks ?? sub.score} / {sub.totalMarks ?? sub.totalQuestions} ({sub.percentage}%)
                          </div>
                          {sub.negativeMarking && (
                            <div className="text-[11px] font-medium text-rose-700 mt-0.5">
                              Negative: −{Math.round(breakdown.wrong * (sub.negativeMarksPerWrong ?? 1) * 100) / 100}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums text-slate-600 whitespace-nowrap">
                          {breakdown.total === 0 ? (
                            <span className="text-slate-500">Subjective Paper</span>
                          ) : (
                            <>
                              <div>
                                Attempted: <strong className="text-slate-900">{breakdown.attempted} / {breakdown.total}</strong>
                              </div>
                              <div className="text-[11px] mt-0.5">
                                <span className="text-emerald-700 font-semibold">{breakdown.correct} Correct</span> ·{' '}
                                <span className="text-red-700 font-semibold">{breakdown.wrong} Wrong</span> ·{' '}
                                <span className="text-amber-700 font-semibold">{breakdown.skipped} Left</span>
                              </div>
                            </>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {sub.resultReleased ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Released
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                              <Clock className="w-3.5 h-3.5" /> Held
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {!sub.resultReleased && (
                            <button
                              type="button"
                              onClick={() => void releaseAttemptResult(sub.id, userProfile.uid)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                            >
                              Release Result
                            </button>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            </div>
          </div>
        )}
      </main>

      <DeveloperFooter />

      {printingTest && (
        <PrintablePaperModal
          title={printingTest.title}
          board={printingTest.board}
          schoolName={printingTest.schoolName}
          examLabel={printingTest.examLabel}
          paperDate={printingTest.paperDate}
          grade={printingTest.grade}
          subject={printingTest.subject}
          topic={printingTest.topic}
          durationMinutes={printingTest.durationMinutes}
          sectionATimeMinutes={printingTest.sectionATimeMinutes}
          patternLabel={printingTest.patternLabel}
          marksPerQuestion={printingTest.marksPerQuestion}
          negativeMarking={printingTest.negativeMarking}
          negativeMarksPerWrong={printingTest.negativeMarksPerWrong}
          questions={printingTest.questions}
          shortQuestions={printingTest.shortQuestions}
          longQuestions={printingTest.longQuestions}
          shortChoiceNote={printingTest.shortChoiceNote}
          longChoiceNote={printingTest.longChoiceNote}
          onExportAction={(format, exportedTitle) => {
            const teacherEmail = firebaseUser?.email || userProfile.email || '';
            if (!teacherEmail) return;
            void recordTeacherActivity({
              teacherId: userProfile.uid,
              teacherName: userProfile.fullName,
              teacherEmail,
              action: format === 'pdf' ? 'pdf_downloaded' : 'word_downloaded',
              paperTitle: exportedTitle || printingTest.title,
              grade: printingTest.grade,
              subject: printingTest.subject,
              board: printingTest.board,
              mcqCount: printingTest.questionCount ?? printingTest.questions?.length ?? 0,
              shortCount: printingTest.shortQuestions?.length ?? printingTest.shortQuestionCount ?? 0,
              longCount: printingTest.longQuestions?.length ?? printingTest.longQuestionCount ?? 0,
              testId: printingTest.id,
            }).catch(() => {});
          }}
          onClose={() => setPrintingTest(null)}
        />
      )}

      {schedulingState && (
        <ScheduleAccessModal
          test={schedulingState.test}
          initialActive={schedulingState.initialActive}
          expiredNotice={schedulingState.expiredNotice}
          currentUser={{
            uid: userProfile.uid,
            name: userProfile.fullName,
            role: 'teacher',
          }}
          onClose={() => setSchedulingState(null)}
        />
      )}
    </div>
  );
}
