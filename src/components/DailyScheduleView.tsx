import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Bell,
  Briefcase,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FastForward,
  GripVertical,
  Link2,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  Snowflake,
  Sparkles,
  Sunrise,
  Target,
  Trash2,
  Trophy,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import {
  DailyReflection,
  DailyTask,
  ExamFormEntry,
  GkDayProgress,
  GoalRangePlan,
  HolidayDateItem,
  MasterRoutineSlot,
  PriorityQuadrant,
  PyqShiftProgress,
  StenoClassCheckIn,
  TaskStatus,
} from '../types/study';
import {
  addDaysISO,
  buildGoalRangeTasks,
  buildMultiSubjectGoalPlans,
  buildSundayCatchUpPlan,
  computeGoalPlanProgress,
  DayAdjustMode,
  findFreeTimeGaps,
  formatTime12h,
  getDayOfWeekFromDate,
  getNextSundayISO,
  minutesToTime,
  normalizeSafeUrl,
  SingleAdjustMode,
  timeToMinutes,
} from '../utils/routineEngine';
import { audioStudio } from '../utils/audioStudio';
import {
  computeExamFormAlerts,
  computePracticeSplit,
  computeStenoAttendanceStats,
  detectExternalLauncher,
  detectForgottenSubjects,
  detectTaskResultKind,
  evaluateExamShiftBioClock,
  EXAM_BAG_ITEMS,
  ExamDayModeState,
  formatWhatsAppSchedule,
  RP_SKILL_URL,
  TESTBOOK_URL,
  WeeklySummaryCardData,
} from '../utils/studyToolkit';

interface DailyScheduleViewProps {
  selectedDate: string;
  todayDate: string;
  userName: string;
  tasks: DailyTask[];
  allTasks: DailyTask[];
  gkProgress: Record<number, GkDayProgress>;
  masterSlots: MasterRoutineSlot[];
  reflection: DailyReflection;
  isFrozenDay: boolean;
  onCreateTask: (payload: Partial<DailyTask> & { autoSlot?: boolean }) => Promise<void>;
  onUpdateTask: (id: string, payload: Partial<DailyTask>) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onAdjustTask: (
    id: string,
    payload: {
      mode: SingleAdjustMode;
      offsetMins?: number;
      targetDate?: string;
      targetStart?: string;
      targetEnd?: string;
    }
  ) => Promise<string>;
  onAdjustDayRoutine: (payload: {
    sourceDate: string;
    mode: DayAdjustMode;
    offsetMins?: number;
    autoFreezeDate?: boolean;
  }) => Promise<{ summary: string; targetDate: string; movedCount: number }>;
  onSelectDate: (date: string) => void;
  onSwapTaskOrder: (sourceId: string, targetId: string) => Promise<void>;
  onSaveReflection: (payload: DailyReflection) => Promise<void>;
  onToggleFreezeDay: (date: string) => Promise<void>;
  onGenerateDay: () => Promise<void>;
  onNavigatePresets: () => void;
  onNavigateMockAudit: () => void;
  onOpenMiniClock: (seconds: number, running: boolean) => void;
  canUndoShift?: boolean;
  holidayForDate?: HolidayDateItem | null;
  taperStatus?: {
    active: boolean;
    reason: 'auto' | 'manual' | 'off';
    examTitle: string;
    daysLeft: number | null;
    protocol: string[];
  };
  taperBedtime?: string;
  onEmergencyDay?: (sourceDate: string) => Promise<string>;
  onUndoShift?: () => Promise<string>;
  onRedistributeHoliday?: (date: string) => Promise<string>;
  showStenoTools?: boolean;
  pomodoroAutoComplete?: boolean;
  onTogglePomodoroAutoComplete?: (val: boolean) => Promise<void>;
  onClockFinishedAutoLog?: (minutesElapsed: number) => Promise<string | null>;
  goalPlans?: GoalRangePlan[];
  holidayDates?: HolidayDateItem[];
  onCreateGoalRange?: (payload: {
    title: string;
    subject: string;
    unitLabel?: string;
    startNum: number;
    endNum: number;
    perDay: number;
    durationMins: number;
    startDate: string;
    preferredStart: string;
    priority: PriorityQuadrant;
    skipHolidays: boolean;
    fitMode?: 'existing-slot' | 'new-slot';
    targetSlotTime?: string;
  }) => Promise<string>;
  onCreateGoalRangeBatch?: (
    goals: {
      title: string;
      subject: string;
      unitLabel?: string;
      startNum: number;
      endNum: number;
      perDay: number;
      durationMins: number;
      startDate: string;
      preferredStart: string;
      priority: PriorityQuadrant;
      skipHolidays: boolean;
      fitMode?: 'existing-slot' | 'new-slot';
      targetSlotTime?: string;
    }[]
  ) => Promise<string>;
  onRebalanceGoalRange?: (planId: string, fromDate: string) => Promise<string>;
  onDeleteGoalRange?: (planId: string, removePending: boolean) => Promise<void>;
  dailyStartTime?: string;
  onLogStartTime?: (date: string, hhmm: string) => Promise<void>;
  onCarryUnfinished?: (payload: {
    sourceDate: string;
    targetDate: string;
    preferredStart?: string;
    includeAllPrevious?: boolean;
  }) => Promise<{ summary: string; targetDate: string; movedCount: number }>;
  autoCarryOverdue?: boolean;
  onToggleAutoCarryOverdue?: (val: boolean) => Promise<void>;
  onQuickLogResult?: (
    task: DailyTask,
    result:
      | { kind: 'mock'; eng: number; reas: number; gk: number }
      | { kind: 'skill'; wpm: number; errorPct: number }
  ) => Promise<string>;
  examDayMode?: ExamDayModeState;
  examBagChecklist?: Record<string, boolean>;
  onToggleExamBagItem?: (examId: string, itemKey: string) => Promise<void>;
  weeklySummary?: WeeklySummaryCardData;
  onNavigateAnalytics?: () => void;
  stenoAttendance?: StenoClassCheckIn[];
  onLogStenoAttendance?: (date: string, status: 'attended' | 'missed', topic?: string) => Promise<void>;
  pyqProgress?: Record<string, PyqShiftProgress>;
  examForms?: ExamFormEntry[];
  pinnedExamTitle?: string;
  preferredExamShift?: 'morning' | 'afternoon' | 'evening' | 'custom';
  examShiftStart?: string;
  examShiftEnd?: string;
  onUpdateExamShift?: (patch: {
    preferredExamShift: 'morning' | 'afternoon' | 'evening' | 'custom';
    examShiftStart: string;
    examShiftEnd: string;
  }) => Promise<void>;
  onNavigateExams?: () => void;
}

interface GoalDraftItem {
  id: string;
  title: string;
  subject: string;
  startNum: number;
  endNum: number;
  perDay: number;
  durationMins: number;
  startDate: string;
  preferredStart: string;
  priority: PriorityQuadrant;
  skipHolidays: boolean;
}

const SUBJECT_GOAL_PRESETS: Record<
  string,
  { title: string; start: number; end: number; perDay: number; durationMins?: number }[]
> = {
  English: [
    { title: 'Synonyms', start: 1, end: 200, perDay: 20, durationMins: 30 },
    { title: 'Antonyms', start: 1, end: 200, perDay: 20, durationMins: 30 },
    { title: 'Idioms & Phrases', start: 1, end: 300, perDay: 25, durationMins: 30 },
    { title: 'One Word Sub', start: 1, end: 250, perDay: 25, durationMins: 30 },
    { title: 'Cloze Tests', start: 1, end: 60, perDay: 3, durationMins: 30 },
    { title: 'Grammar Rules', start: 1, end: 120, perDay: 10, durationMins: 30 },
  ],
  Reasoning: [
    { title: 'Number Series Qs', start: 1, end: 300, perDay: 30, durationMins: 30 },
    { title: 'Coding-Decoding Qs', start: 1, end: 200, perDay: 25, durationMins: 30 },
    { title: 'Syllogism Qs', start: 1, end: 150, perDay: 25, durationMins: 25 },
    { title: 'Analogy & Odd-One Qs', start: 1, end: 250, perDay: 25, durationMins: 30 },
    { title: 'Seating & Puzzles', start: 1, end: 100, perDay: 10, durationMins: 40 },
  ],
  'GK & GS': [
    { title: 'Polity Articles', start: 1, end: 150, perDay: 15, durationMins: 30 },
    { title: 'Static GK Topics', start: 1, end: 60, perDay: 2, durationMins: 30 },
    { title: 'Lucent GK Pages', start: 1, end: 200, perDay: 10, durationMins: 45 },
    { title: 'Science PYQ Qs', start: 1, end: 500, perDay: 50, durationMins: 30 },
    { title: 'Current Affairs Qs', start: 1, end: 300, perDay: 30, durationMins: 25 },
  ],
  Quant: [
    { title: 'Percentage–Ratio PYQs', start: 1, end: 300, perDay: 30, durationMins: 45 },
    { title: 'Geometry & Mensuration', start: 1, end: 200, perDay: 20, durationMins: 45 },
    { title: 'Trigonometry & Algebra', start: 1, end: 200, perDay: 20, durationMins: 40 },
    { title: 'DI Practice Sets', start: 1, end: 100, perDay: 5, durationMins: 30 },
  ],
  Computer: [
    { title: 'MS Word & Excel MCQs', start: 1, end: 200, perDay: 25, durationMins: 25 },
    { title: 'Networking & Shortcuts', start: 1, end: 150, perDay: 25, durationMins: 25 },
  ],
  Shorthand: [
    { title: 'Kailash Chandra Vol', start: 1, end: 24, perDay: 1, durationMins: 45 },
    { title: 'Legal Court Dictations', start: 1, end: 50, perDay: 2, durationMins: 45 },
  ],
  Hindi: [
    { title: 'Paryayvachi Shabd', start: 1, end: 200, perDay: 20, durationMins: 25 },
    { title: 'Muhavare & Lokoktiyan', start: 1, end: 200, perDay: 20, durationMins: 25 },
  ],
};

const GOAL_SUBJECT_TABS = [...Object.keys(SUBJECT_GOAL_PRESETS), 'Custom'];

const TIMER_PRESETS = [
  { label: '7m Pad', seconds: 7 * 60 },
  { label: '30m AHC', seconds: 30 * 60 },
  { label: '45m DHC', seconds: 45 * 60 },
  { label: '25m Focus', seconds: 25 * 60 },
];

export const DailyScheduleView: React.FC<DailyScheduleViewProps> = ({
  selectedDate,
  todayDate,
  userName,
  tasks,
  allTasks,
  gkProgress,
  masterSlots,
  reflection,
  isFrozenDay,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onAdjustTask,
  onAdjustDayRoutine,
  onSelectDate,
  onSwapTaskOrder,
  onSaveReflection,
  onToggleFreezeDay,
  onGenerateDay,
  onNavigatePresets,
  onNavigateMockAudit,
  onOpenMiniClock,
  canUndoShift = false,
  holidayForDate = null,
  taperStatus,
  taperBedtime = '22:30',
  onEmergencyDay,
  onUndoShift,
  onRedistributeHoliday,
  showStenoTools = true,
  pomodoroAutoComplete = true,
  onTogglePomodoroAutoComplete,
  onClockFinishedAutoLog,
  goalPlans = [],
  holidayDates = [],
  onCreateGoalRange,
  onCreateGoalRangeBatch,
  onRebalanceGoalRange,
  onDeleteGoalRange,
  dailyStartTime,
  onLogStartTime,
  onCarryUnfinished,
  autoCarryOverdue = true,
  onToggleAutoCarryOverdue,
  onQuickLogResult,
  examDayMode,
  examBagChecklist = {},
  onToggleExamBagItem,
  weeklySummary,
  onNavigateAnalytics,
  stenoAttendance = [],
  onLogStenoAttendance,
  pyqProgress = {},
  examForms = [],
  pinnedExamTitle = '',
  preferredExamShift = 'morning',
  examShiftStart = '09:00',
  examShiftEnd = '11:00',
  onUpdateExamShift,
  onNavigateExams,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [showCarryModal, setShowCarryModal] = useState(false);
  const [carryTargetChoice, setCarryTargetChoice] = useState<'selected' | 'tomorrow' | 'rest-day' | 'custom'>('selected');
  const [carryCustomDate, setCarryCustomDate] = useState(addDaysISO(selectedDate, 1));
  const [carryPreferredStart, setCarryPreferredStart] = useState('');
  const [carryBusy, setCarryBusy] = useState(false);
  const [startLogBusy, setStartLogBusy] = useState(false);
  const [showSundayRecap, setShowSundayRecap] = useState(Boolean(weeklySummary?.isSunday));
  const [stenoTopicDraft, setStenoTopicDraft] = useState('');
  const [stenoAttBusy, setStenoAttBusy] = useState(false);
  const [sundayPlanBusy, setSundayPlanBusy] = useState(false);
  const [sundayPlanNotice, setSundayPlanNotice] = useState<string | null>(null);
  const sundayPlanLockRef = useRef(false);
  const stenoAttLockRef = useRef(false);
  const [bioClockNow, setBioClockNow] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [shiftNotice, setShiftNotice] = useState<string | null>(null);
  const shiftMockLockRef = useRef(false);
  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      setBioClockNow(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
    }, 30000);
    return () => window.clearInterval(id);
  }, []);
  const [selectedSlotId, setSelectedSlotId] = useState('custom');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [subject, setSubject] = useState('');
  const [taskName, setTaskName] = useState('');
  const [refLink, setRefLink] = useState('');
  const [priority, setPriority] = useState<PriorityQuadrant>('Q2');
  const [status, setStatus] = useState<TaskStatus>('Pending');
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const savingTaskRef = useRef(false);
  const quickBusyRef = useRef(false);
  const goalSubmittingRef = useRef(false);
  const resultSavingRef = useRef(false);
  const [resultPrompt, setResultPrompt] = useState<{
    task: DailyTask;
    kind: 'mock' | 'skill';
  } | null>(null);
  const [resEng, setResEng] = useState('');
  const [resReas, setResReas] = useState('');
  const [resGk, setResGk] = useState('');
  const [resWpm, setResWpm] = useState('');
  const [resErrPct, setResErrPct] = useState('');
  const [resSaving, setResSaving] = useState(false);

  // Busy / Reschedule state
  const [showBusyModal, setShowBusyModal] = useState(false);
  const [busyMode, setBusyMode] = useState<DayAdjustMode>('move-pending-next-day');
  const [busyOffsetMins, setBusyOffsetMins] = useState(60);
  const [busyAutoFreeze, setBusyAutoFreeze] = useState(true);
  const [busySubmitting, setBusySubmitting] = useState(false);
  const [adjustBanner, setAdjustBanner] = useState<{ text: string; jumpDate?: string } | null>(null);
  const [customShiftTask, setCustomShiftTask] = useState<DailyTask | null>(null);
  const [customDate, setCustomDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [refScore, setRefScore] = useState(reflection.score || '');
  const [refJournal, setRefJournal] = useState(reflection.journal || '');
  const [refSleep, setRefSleep] = useState<number>(reflection.sleepHours ?? 7);
  const [refEnergy, setRefEnergy] = useState<'Low' | 'Med' | 'High'>(reflection.energy ?? 'Med');
  const [refSavedMsg, setRefSavedMsg] = useState<string | null>(null);

  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({});
  const [proofDrafts, setProofDrafts] = useState<Record<string, string>>({});
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [waCopied, setWaCopied] = useState(false);

  const [timerSeconds, setTimerSeconds] = useState(showStenoTools ? 30 * 60 : 25 * 60);
  const [timerInitial, setTimerInitial] = useState(showStenoTools ? 30 * 60 : 25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  // Goal Range Auto-Fit Planner state (works across English, Reasoning, GK, Quant, Computer, etc.)
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [goalSubjectTab, setGoalSubjectTab] = useState<string>('English');
  const [goalTitle, setGoalTitle] = useState('Synonyms');
  const [goalSubject, setGoalSubject] = useState('English');
  const [goalStartNum, setGoalStartNum] = useState(1);
  const [goalEndNum, setGoalEndNum] = useState(200);
  const [goalPerDay, setGoalPerDay] = useState(20);
  const [goalDurationMins, setGoalDurationMins] = useState(30);
  const [goalStartDate, setGoalStartDate] = useState(selectedDate);
  const [goalPreferredStart, setGoalPreferredStart] = useState('08:30');
  const [goalPriority, setGoalPriority] = useState<PriorityQuadrant>('Q1');
  const [goalSkipHolidays, setGoalSkipHolidays] = useState(true);
  const [goalFitMode, setGoalFitMode] = useState<'existing-slot' | 'new-slot'>('existing-slot');
  const [goalQueue, setGoalQueue] = useState<GoalDraftItem[]>([]);
  const [goalSubmitting, setGoalSubmitting] = useState(false);
  const [goalError, setGoalError] = useState<string | null>(null);

  useEffect(() => {
    setGoalStartDate(selectedDate);
  }, [selectedDate]);

  const goalPreview = useMemo(() => {
    if (!showGoalModal) return null;
    const hDates = holidayDates.map((h) => h.date);
    if (goalQueue.length > 0) {
      const multi = buildMultiSubjectGoalPlans(
        goalQueue.map((item, idx) => ({
          planId: `q-${idx}`,
          title: item.title,
          subject: item.subject,
          startNum: item.startNum,
          endNum: item.endNum,
          perDay: item.perDay,
          durationMins: item.durationMins,
          startDate: item.startDate,
          preferredStart: item.preferredStart,
          priority: item.priority,
          skipHolidays: item.skipHolidays,
          fitMode: goalFitMode,
        })),
        allTasks,
        masterSlots,
        hDates
      );
      const sortedTasks = [...multi.tasks].sort(
        (a, b) => a.date.localeCompare(b.date) || timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
      );
      const lastDate = sortedTasks[sortedTasks.length - 1]?.date || goalStartDate;
      return {
        tasks: sortedTasks,
        dayCount: multi.totalAddedSlots,
        inExistingCount: multi.totalFittedInExisting,
        newSlotCount: multi.totalCreatedNewSlots,
        endDate: lastDate,
        isMulti: true,
        goalCount: goalQueue.length,
      };
    }

    if (!goalTitle.trim() || goalEndNum < goalStartNum || goalPerDay < 1) {
      return null;
    }
    const single = buildGoalRangeTasks({
      planId: 'preview',
      title: goalTitle.trim(),
      subject: goalSubject.trim() || 'General',
      startNum: goalStartNum,
      endNum: goalEndNum,
      perDay: goalPerDay,
      durationMins: goalDurationMins,
      startDate: goalStartDate || selectedDate,
      preferredStart: goalPreferredStart || '08:30',
      priority: goalPriority,
      skipHolidays: goalSkipHolidays,
      fitMode: goalFitMode,
      holidayDates: hDates,
      existingTasks: allTasks,
      masterSlots,
    });
    const previewTasks = [...single.updatedTasks, ...single.tasks].sort(
      (a, b) => a.date.localeCompare(b.date) || timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
    );
    return {
      tasks: previewTasks,
      dayCount: single.dayCount,
      inExistingCount: single.attachedExistingCount + single.attachedRoutineCount,
      newSlotCount: single.createdNewSlotCount,
      endDate: single.endDate,
      isMulti: false,
      goalCount: 1,
    };
  }, [
    showGoalModal,
    goalQueue,
    goalTitle,
    goalSubject,
    goalStartNum,
    goalEndNum,
    goalPerDay,
    goalDurationMins,
    goalStartDate,
    goalPreferredStart,
    goalPriority,
    goalSkipHolidays,
    goalFitMode,
    holidayDates,
    allTasks,
    masterSlots,
    selectedDate,
  ]);

  useEffect(() => {
    setRefScore(reflection.score || '');
    setRefJournal(reflection.journal || '');
    setRefSleep(reflection.sleepHours ?? 7);
    setRefEnergy(reflection.energy ?? 'Med');
    setRefSavedMsg(null);
  }, [
    reflection.date,
    reflection.score,
    reflection.journal,
    reflection.sleepHours,
    reflection.energy,
    selectedDate,
  ]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          audioStudio.playChime();
          if (pomodoroAutoComplete && onClockFinishedAutoLog) {
            onClockFinishedAutoLog(Math.max(1, Math.round(timerInitial / 60)))
              .then((msg) => {
                if (msg) setAdjustBanner({ text: msg });
              })
              .catch(() => {});
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerInitial, pomodoroAutoComplete, onClockFinishedAutoLog]);

  const dayName = getDayOfWeekFromDate(selectedDate);
  const dayMasterSlots = useMemo(
    () =>
      masterSlots
        .filter((s) => s.dayOfWeek === dayName)
        .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)),
    [masterSlots, dayName]
  );

  const sortedTasks = useMemo(() => {
    return [...tasks]
      .filter((t) => t.date === selectedDate)
      .sort((a, b) => {
        if (a.status === 'Completed' && b.status !== 'Completed') return 1;
        if (a.status !== 'Completed' && b.status === 'Completed') return -1;
        return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
      });
  }, [tasks, selectedDate]);

  const completedCount = sortedTasks.filter((t) => t.status === 'Completed').length;
  const pendingCount = sortedTasks.length - completedCount;
  const percent =
    sortedTasks.length > 0 ? Math.round((completedCount / sortedTasks.length) * 100) : 0;

  const practiceSplit = useMemo(() => computePracticeSplit(sortedTasks), [sortedTasks]);
  const freeGaps = useMemo(() => findFreeTimeGaps(sortedTasks, 30), [sortedTasks]);
  const completedTotal = useMemo(
    () => allTasks.filter((t) => t.status === 'Completed').length,
    [allTasks]
  );
  const forgottenSubjects = useMemo(
    () =>
      completedTotal >= 3
        ? detectForgottenSubjects(allTasks, gkProgress, todayDate, 7)
        : [],
    [allTasks, completedTotal, gkProgress, todayDate]
  );

  const formattedDateHeading = useMemo(() => {
    const d = new Date(`${selectedDate}T12:00:00`);
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [selectedDate]);

  const handleSelectMasterSlot = (slotId: string) => {
    setSelectedSlotId(slotId);
    if (slotId === 'custom') return;
    const found = dayMasterSlots.find((s) => s.id === slotId);
    if (found) {
      setStartTime(found.startTime);
      setEndTime(found.endTime);
      setSubject(found.subject);
      setTaskName(found.defaultTask || found.subject);
      setPriority(found.priority || 'Q2');
    }
  };

  const handleSubmitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTaskRef.current) return;
    setModalError(null);
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setModalError('End time must be after start time.');
      return;
    }
    savingTaskRef.current = true;
    setSavingTask(true);
    try {
      await onCreateTask({
        date: selectedDate,
        startTime,
        endTime,
        subject: subject.trim() || 'General',
        taskName: taskName.trim(),
        refLink: refLink.trim(),
        priority,
        status,
      });
      setShowModal(false);
      setTaskName('');
      setRefLink('');
      setSelectedSlotId('custom');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not add task.');
    } finally {
      savingTaskRef.current = false;
      setSavingTask(false);
    }
  };

  const handleQuickAdjustSlot = async (
    task: DailyTask,
    mode: SingleAdjustMode,
    offsetMins?: number
  ) => {
    try {
      const summary = await onAdjustTask(task.id, { mode, offsetMins });
      setAdjustBanner({
        text: summary,
        jumpDate: mode === 'next-day' ? addDaysISO(task.date, 1) : undefined,
      });
    } catch (err) {
      setAdjustBanner({
        text: err instanceof Error ? err.message : 'Could not adjust slot.',
      });
    }
  };

  const handleCustomShiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customShiftTask) return;
    try {
      const summary = await onAdjustTask(customShiftTask.id, {
        mode: 'custom',
        targetDate: customDate,
        targetStart: customStart,
        targetEnd: customEnd,
      });
      setAdjustBanner({
        text: summary,
        jumpDate: customDate !== selectedDate ? customDate : undefined,
      });
      setCustomShiftTask(null);
    } catch (err) {
      setAdjustBanner({
        text: err instanceof Error ? err.message : 'Could not reschedule slot.',
      });
    }
  };

  const handleBusyDaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusySubmitting(true);
    try {
      const res = await onAdjustDayRoutine({
        sourceDate: selectedDate,
        mode: busyMode,
        offsetMins: busyOffsetMins,
        autoFreezeDate: busyMode !== 'shift-later-today' && busyAutoFreeze,
      });
      setShowBusyModal(false);
      setAdjustBanner({
        text: res.summary,
        jumpDate: res.targetDate !== selectedDate ? res.targetDate : undefined,
      });
    } catch (err) {
      setAdjustBanner({
        text: err instanceof Error ? err.message : 'Could not adjust routine.',
      });
    } finally {
      setBusySubmitting(false);
    }
  };

  const handleQuickAddForgotten = async (subjectName: string) => {
    if (quickBusyRef.current) return;
    quickBusyRef.current = true;
    setQuickBusy(true);
    try {
      await onCreateTask({
        date: selectedDate,
        startTime: '17:00',
        endTime: '17:45',
        autoSlot: true,
        subject: subjectName,
        taskName: `${subjectName} 45m Revival Sprint`,
        priority: 'Q1',
        status: 'Pending',
      });
      setAdjustBanner({ text: `Scheduled a 45m ${subjectName} revival slot for ${selectedDate}.` });
    } catch {
      setSubject(subjectName);
      setTaskName(`${subjectName} 45m Revival Sprint`);
      setPriority('Q1');
      setShowModal(true);
    } finally {
      quickBusyRef.current = false;
      setQuickBusy(false);
    }
  };

  const handleQuickPresetAdd = async (
    mins: number,
    defaultSubject: string,
    defaultTitle: string,
    slotPriority: PriorityQuadrant = 'Q2'
  ) => {
    if (quickBusyRef.current) return;
    const title = quickText.trim() || defaultTitle;
    const lower = title.toLowerCase();
    const detectedSubject = quickText.trim()
      ? lower.includes('mock') || lower.includes('testbook')
        ? 'Mock Test'
        : lower.includes('typing') || lower.includes('steno') || lower.includes('rp skill')
          ? 'Skill Practice'
          : lower.includes('gk') || lower.includes('polity') || lower.includes('history')
            ? 'GK & GS'
            : lower.includes('eng') || lower.includes('vocab') || lower.includes('grammar')
              ? 'English'
              : defaultSubject
      : defaultSubject;
    const now = new Date();
    const baseMins =
      selectedDate === todayDate
        ? Math.max(6 * 60, Math.min(22 * 60, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15))
        : 9 * 60;
    const startSlot = minutesToTime(baseMins);
    const endSlot = minutesToTime(Math.min(23 * 60 + 45, baseMins + mins));
    quickBusyRef.current = true;
    setQuickBusy(true);
    try {
      await onCreateTask({
        date: selectedDate,
        startTime: startSlot,
        endTime: endSlot,
        autoSlot: true,
        subject: detectedSubject,
        taskName: title,
        priority: slotPriority,
        status: 'Pending',
      });
      setQuickText('');
      setAdjustBanner({ text: `Added "${title}" (${mins}m) cleanly into ${selectedDate}.` });
    } catch (err) {
      setAdjustBanner({
        text: err instanceof Error ? err.message : 'Could not quick-add task.',
      });
    } finally {
      quickBusyRef.current = false;
      setQuickBusy(false);
    }
  };

  const handleSaveReflectionClick = async () => {
    try {
      await onSaveReflection({
        date: selectedDate,
        score: refScore,
        journal: refJournal,
        sleepHours: refSleep,
        energy: refEnergy,
      });
      setRefSavedMsg('Saved');
      window.setTimeout(() => setRefSavedMsg(null), 2000);
    } catch (err) {
      setRefSavedMsg(err instanceof Error ? err.message : 'Save failed');
      window.setTimeout(() => setRefSavedMsg(null), 3000);
    }
  };

  const handleCopyWhatsApp = async () => {
    const msg = formatWhatsAppSchedule(selectedDate, sortedTasks, userName);
    try {
      await navigator.clipboard.writeText(msg);
      setWaCopied(true);
      window.setTimeout(() => setWaCopied(false), 2000);
    } catch {
      // ignore clipboard fallback
    }
  };

  const yesterdayDate = useMemo(() => addDaysISO(selectedDate, -1), [selectedDate]);
  const nextRestDayDate = useMemo(() => getNextSundayISO(selectedDate), [selectedDate]);
  const yesterdayUnfinished = useMemo(
    () =>
      allTasks.filter(
        (t) => t.date === yesterdayDate && t.status !== 'Completed'
      ),
    [allTasks, yesterdayDate]
  );

  const handleLogMorningStart = async () => {
    if (!onLogStartTime || startLogBusy) return;
    setStartLogBusy(true);
    try {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      await onLogStartTime(selectedDate, hhmm);
      setAdjustBanner({
        text: `Morning study start time logged for ${selectedDate}: ${formatTime12h(hhmm)}.`,
      });
    } catch (err) {
      setAdjustBanner({
        text: err instanceof Error ? err.message : 'Unable to log study start time.',
      });
    } finally {
      setStartLogBusy(false);
    }
  };

  const handleQuickCarryYesterday = async () => {
    if (!onCarryUnfinished || carryBusy || yesterdayUnfinished.length === 0) return;
    setCarryBusy(true);
    try {
      const res = await onCarryUnfinished({
        sourceDate: yesterdayDate,
        targetDate: selectedDate,
      });
      setAdjustBanner({ text: res.summary });
    } catch (err) {
      setAdjustBanner({
        text: err instanceof Error ? err.message : 'Unable to carry unfinished tasks.',
      });
    } finally {
      setCarryBusy(false);
    }
  };

  const handleSubmitCarryModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCarryUnfinished || carryBusy) return;
    const resolvedTarget =
      carryTargetChoice === 'selected'
        ? selectedDate
        : carryTargetChoice === 'tomorrow'
          ? addDaysISO(selectedDate, 1)
          : carryTargetChoice === 'rest-day'
            ? nextRestDayDate
            : carryCustomDate || selectedDate;
    setCarryBusy(true);
    try {
      const res = await onCarryUnfinished({
        sourceDate: yesterdayDate,
        targetDate: resolvedTarget,
        preferredStart: carryPreferredStart || undefined,
      });
      setShowCarryModal(false);
      setAdjustBanner({
        text: res.summary,
        jumpDate: resolvedTarget !== selectedDate ? resolvedTarget : undefined,
      });
    } catch (err) {
      setAdjustBanner({
        text: err instanceof Error ? err.message : 'Unable to carry unfinished tasks.',
      });
    } finally {
      setCarryBusy(false);
    }
  };

  const mins = Math.floor(timerSeconds / 60);
  const secs = timerSeconds % 60;
  const clockProgress = timerInitial > 0 ? (timerSeconds / timerInitial) * 100 : 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Today&apos;s Schedule</h1>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
            {formattedDateHeading}
            {isFrozenDay ? ' · Streak Frozen (Exam/Rest Day)' : ''}
            {dailyStartTime ? ` · Started ${formatTime12h(dailyStartTime)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          {/* 1-Tap Morning Start-Time Log (#21) */}
          {onLogStartTime && (
            <button
              type="button"
              disabled={startLogBusy}
              onClick={handleLogMorningStart}
              className={`px-3 py-2 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                dailyStartTime
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                  : 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50'
              }`}
              title="Record your study start time for today in one tap"
            >
              <Sunrise className="w-3.5 h-3.5" />
              <span>
                {dailyStartTime ? `Started ${formatTime12h(dailyStartTime)}` : 'Started Studying'}
              </span>
            </button>
          )}

          {/* 1-Tap Carry Yesterday's Unfinished Tasks + Rest-Day/Slot Adjust (#1) */}
          {onCarryUnfinished && yesterdayUnfinished.length > 0 && (
            <div className="inline-flex items-stretch rounded-lg overflow-hidden border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40">
              <button
                type="button"
                disabled={carryBusy}
                onClick={handleQuickCarryYesterday}
                className="px-2.5 py-2 text-xs font-semibold text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                title={`Pull ${yesterdayUnfinished.length} unfinished task(s) from ${yesterdayDate} into today's free slots`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Carry Yesterday ({yesterdayUnfinished.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCarryTargetChoice('selected');
                  setCarryCustomDate(nextRestDayDate);
                  setCarryPreferredStart('');
                  setShowCarryModal(true);
                }}
                aria-label="Adjust carry day or time slot"
                title="Adjust target day (Rest Day / Custom Date) & preferred time slot"
                className="px-2 py-2 border-l border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer"
              >
                Adjust
              </button>
            </div>
          )}

          {weeklySummary && (
            <button
              type="button"
              onClick={() => setShowSundayRecap((v) => !v)}
              className={`px-2.5 py-2 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                showSundayRecap
                  ? 'accent-soft-bg accent-ring'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="Toggle Weekly Sunday Summary Card"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Weekly Card</span>
            </button>
          )}
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setShowBusyModal(true)}
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              title="Got busy? Shift pending slots later today or move routine to next day"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Busy? Adjust Day</span>
            </button>
          )}

          {pendingCount > 2 && onEmergencyDay && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const msg = await onEmergencyDay(selectedDate);
                  setAdjustBanner({ text: msg, jumpDate: addDaysISO(selectedDate, 1) });
                } catch (err) {
                  setAdjustBanner({
                    text: err instanceof Error ? err.message : 'Could not apply Emergency 3h Day.',
                  });
                }
              }}
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              title="Compress today into a 3-hour minimum-viable plan and shift extra slots to tomorrow"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Emergency 3h Day</span>
            </button>
          )}

          {canUndoShift && onUndoShift && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const msg = await onUndoShift();
                  setAdjustBanner({ text: msg });
                } catch (err) {
                  setAdjustBanner({
                    text: err instanceof Error ? err.message : 'Could not undo last shift.',
                  });
                }
              }}
              className="px-2.5 py-2 text-xs font-semibold rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo Last Shift</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleFreezeDay(selectedDate)}
            title="Freeze streak for exam or rest day"
            className={`px-2.5 py-2 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              isFrozenDay
                ? 'border-sky-400 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Snowflake className="w-3.5 h-3.5" />
            <span>{isFrozenDay ? 'Frozen' : 'Freeze'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            title="Copy WhatsApp-ready schedule"
          >
            {waCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{waCopied ? 'Copied' : 'WhatsApp'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            title="Print clean A4 schedule"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          {masterSlots.length > 0 && (
            <button
              type="button"
              onClick={onGenerateDay}
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              Sync {dayName}
            </button>
          )}
          {onCreateGoalRange && (
            <button
              type="button"
              onClick={() => {
                setGoalError(null);
                setGoalStartDate(selectedDate);
                setShowGoalModal(true);
              }}
              className="px-3 py-2 text-xs font-semibold rounded-lg border accent-soft-bg accent-ring hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity cursor-pointer"
              title="Auto-fit range goals (e.g. Syno 1–200, 20/day) into your schedule"
            >
              <Target className="w-3.5 h-3.5" />
              <span>Goal Auto-Fit</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setShowModal(true);
            }}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg btn-accent inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Countdown Exam-Day Mode (Final 3 Days: Light Revision + Admit Card Checklist) (#13) */}
      {examDayMode?.active && (
        <div className="surface-card rounded-xl border-2 border-amber-400/80 dark:border-amber-600/70 bg-amber-50/90 dark:bg-amber-950/35 p-4 space-y-3 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
              <h2 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                Countdown Exam-Day Mode — {examDayMode.examTitle}{' '}
                <span className="font-mono">
                  ({examDayMode.daysLeft === 0 ? 'TODAY!' : `${examDayMode.daysLeft}d left`})
                </span>
              </h2>
            </div>
            <span className="text-[11px] font-mono font-semibold text-amber-800 dark:text-amber-200">
              Light Revision + Admit Card Check
            </span>
          </div>
          <ul className="text-xs text-amber-900/90 dark:text-amber-200/90 space-y-1 list-disc pl-4">
            {examDayMode.lightRevisionTips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
          {onToggleExamBagItem && (
            <div className="pt-2 border-t border-amber-200/80 dark:border-amber-800/70 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                Admit Card &amp; Exam Bag Checklist (
                {EXAM_BAG_ITEMS.filter((it) => examBagChecklist[it.key]).length}/{EXAM_BAG_ITEMS.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                {EXAM_BAG_ITEMS.map((item) => {
                  const checked = Boolean(examBagChecklist[item.key]);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onToggleExamBagItem(examDayMode.examId, item.key)}
                      aria-pressed={checked}
                      className={`px-2.5 py-1.5 rounded-lg border text-left text-xs flex items-center gap-2 transition-colors cursor-pointer ${
                        checked
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 line-through'
                          : 'bg-white/90 dark:bg-slate-900/80 border-amber-200 dark:border-amber-800 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-amber-400 bg-white dark:bg-slate-950 text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Weekly Sunday Summary Card (#22) */}
      {weeklySummary && showSundayRecap && (
        <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 accent-text" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Weekly Summary ({weeklySummary.weekStart} → {weeklySummary.weekEnd})
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {onNavigateAnalytics && (
                <button
                  type="button"
                  onClick={onNavigateAnalytics}
                  className="text-xs font-semibold accent-text hover:underline cursor-pointer"
                >
                  Open Full Analytics →
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSundayRecap(false)}
                aria-label="Hide weekly summary card"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 uppercase">Hours Studied</p>
              <p className="text-base font-bold font-mono tabular-nums accent-text mt-0.5">
                {weeklySummary.totalHoursStudied}h
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 uppercase">Tasks Done</p>
              <p className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                {weeklySummary.tasksCompleted}/{weeklySummary.tasksTotal}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 uppercase">Goals / PYQs</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {weeklySummary.goalsCompletedBatches} · {weeklySummary.pyqFullCompleted}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 uppercase">Avg Start</p>
              <p className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-1">
                {weeklySummary.avgStartTime || '—'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900">
              <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase">Strongest</p>
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-100 truncate mt-1">
                {weeklySummary.strongestSubject
                  ? `${weeklySummary.strongestSubject.name} (${weeklySummary.strongestSubject.hours}h)`
                  : '—'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900">
              <p className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 uppercase">Needs Focus</p>
              <p className="text-xs font-bold text-rose-900 dark:text-rose-100 truncate mt-1">
                {weeklySummary.weakestSubject
                  ? `${weeklySummary.weakestSubject.subject} (${weeklySummary.weakestSubject.completionPct}%)`
                  : 'All balanced'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Target Exam Shift Bio-Clock Alert */}
      {(() => {
        const bio = evaluateExamShiftBioClock(
          bioClockNow,
          examShiftStart,
          examShiftEnd,
          pinnedExamTitle
        );
        const presets: {
          id: 'morning' | 'afternoon' | 'evening';
          label: string;
          start: string;
          end: string;
        }[] = [
          { id: 'morning', label: '09–11 AM', start: '09:00', end: '11:00' },
          { id: 'afternoon', label: '01–03 PM', start: '13:00', end: '15:00' },
          { id: 'evening', label: '04–06 PM', start: '16:00', end: '18:00' },
        ];
        const statusCls =
          bio.status === 'live'
            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30'
            : bio.status === 'upcoming'
              ? 'border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/50 dark:bg-indigo-950/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900';
        return (
          <div className={`surface-card rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 no-print ${statusCls}`}>
            <div className="min-w-0 flex items-center gap-2">
              <Clock className={`w-4 h-4 shrink-0 ${bio.status === 'live' ? 'text-emerald-600 dark:text-emerald-400 animate-pulse' : 'accent-text'}`} />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Exam Shift Bio-Clock ({bio.displayWindow})
                  {bio.status === 'live' && (
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                      LIVE
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {shiftNotice || bio.message}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {onUpdateExamShift &&
                presets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      onUpdateExamShift({
                        preferredExamShift: p.id,
                        examShiftStart: p.start,
                        examShiftEnd: p.end,
                      })
                    }
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                      preferredExamShift === p.id
                        ? 'btn-accent'
                        : 'bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              {onUpdateExamShift && (
                <input
                  type="time"
                  value={examShiftStart}
                  aria-label="Custom exam shift start time"
                  onChange={(e) => {
                    const start = e.target.value || '09:00';
                    const endMins = Math.min(23 * 60 + 55, timeToMinutes(start) + 120);
                    onUpdateExamShift({
                      preferredExamShift: 'custom',
                      examShiftStart: start,
                      examShiftEnd: minutesToTime(endMins),
                    });
                  }}
                  className="px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[10px] font-mono text-slate-800 dark:text-slate-200"
                />
              )}
              <button
                type="button"
                onClick={async () => {
                  if (shiftMockLockRef.current) return;
                  shiftMockLockRef.current = true;
                  try {
                    const targetDate =
                      selectedDate === todayDate && bio.status === 'done'
                        ? addDaysISO(selectedDate, 1)
                        : selectedDate;
                    await onCreateTask({
                      date: targetDate,
                      startTime: examShiftStart,
                      endTime: examShiftEnd,
                      autoSlot: true,
                      subject: 'Mock CBT',
                      taskName: `${pinnedExamTitle || 'SSC'} Shift-Matched Mock CBT`,
                      priority: 'Q1',
                      status: 'Pending',
                      notes: 'Scheduled at your target exam shift bio-clock window.',
                    });
                    setShiftNotice(`Scheduled shift-matched mock on ${targetDate} (${bio.displayWindow}).`);
                    window.setTimeout(() => setShiftNotice(null), 3500);
                  } finally {
                    shiftMockLockRef.current = false;
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-semibold cursor-pointer"
              >
                + Mock at Shift
              </button>
            </div>
          </div>
        );
      })()}

      {/* Compact Exam Form & Admit Card Expiry Alerts */}
      {(() => {
        const urgentAlerts = computeExamFormAlerts(examForms, todayDate);
        if (urgentAlerts.length === 0) return null;
        return (
          <div className="surface-card rounded-xl border border-amber-300/80 dark:border-amber-800 bg-amber-50/75 dark:bg-amber-950/30 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="min-w-0 flex items-start gap-2">
              <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                {urgentAlerts.slice(0, 3).map((al, idx) => (
                  <p
                    key={`${al.formId}-${al.kind}-${idx}`}
                    className={`text-[11px] truncate ${
                      al.severity === 'overdue'
                        ? 'font-bold text-rose-700 dark:text-rose-300'
                        : 'font-semibold text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    {al.message}
                  </p>
                ))}
              </div>
            </div>
            {onNavigateExams && (
              <button
                type="button"
                onClick={onNavigateExams}
                className="px-2.5 py-1 rounded-lg border border-amber-400/70 dark:border-amber-700 bg-white/80 dark:bg-slate-900 text-[11px] font-semibold text-amber-900 dark:text-amber-200 cursor-pointer shrink-0"
              >
                Open Forms
              </button>
            )}
          </div>
        );
      })()}

      {/* Morning Stenography Class Check-In (08:00–11:00 AM Mon–Fri) */}
      {showStenoTools && onLogStenoAttendance && (() => {
        const dayOfWeek = getDayOfWeekFromDate(selectedDate);
        const isWeekday = dayOfWeek !== 'Saturday' && dayOfWeek !== 'Sunday';
        const attStats = computeStenoAttendanceStats(stenoAttendance, selectedDate);
        const curStatus = attStats.todayEntry?.status || null;
        const handleCheckIn = async (nextStatus: 'attended' | 'missed') => {
          if (stenoAttLockRef.current) return;
          stenoAttLockRef.current = true;
          setStenoAttBusy(true);
          try {
            const topicToSave =
              stenoTopicDraft.trim() || attStats.todayEntry?.topic || '';
            await onLogStenoAttendance(selectedDate, nextStatus, topicToSave);
            setStenoTopicDraft('');
          } finally {
            stenoAttLockRef.current = false;
            setStenoAttBusy(false);
          }
        };
        return (
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 no-print">
            <div className="min-w-0 flex items-center gap-2">
              <Sunrise className="w-4 h-4 accent-text shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Offline Stenography Class (08:00–11:00 AM)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {attStats.monthKey}: {attStats.attended} attended · {attStats.missed} missed
                  {attStats.totalLogged > 0 ? ` (${attStats.ratePct}%)` : ''}
                  {attStats.streak > 0 ? ` · ${attStats.streak}-day streak` : ''}
                  {attStats.todayEntry?.topic ? ` · “${attStats.todayEntry.topic}”` : ''}
                </p>
              </div>
            </div>
            {isWeekday ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  value={stenoTopicDraft}
                  onChange={(e) => setStenoTopicDraft(e.target.value)}
                  placeholder="Optional dictation topic..."
                  aria-label="Offline stenography class topic"
                  className="w-40 sm:w-48 px-2.5 py-1 text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={stenoAttBusy}
                  onClick={() => handleCheckIn('attended')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
                    curStatus === 'attended'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  {curStatus === 'attended' ? 'Attended ✓' : 'Attended'}
                </button>
                <button
                  type="button"
                  disabled={stenoAttBusy}
                  onClick={() => handleCheckIn('missed')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
                    curStatus === 'missed'
                      ? 'bg-rose-600 text-white'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100'
                  }`}
                >
                  {curStatus === 'missed' ? 'Missed' : 'Missed'}
                </button>
              </div>
            ) : (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Weekend (No offline class)
              </span>
            )}
          </div>
        );
      })()}

      {/* Smart Sunday Catch-Up Planner */}
      {(() => {
        const plan = buildSundayCatchUpPlan(allTasks, selectedDate, gkProgress, pyqProgress, 5);
        const dayOfWeek = getDayOfWeekFromDate(selectedDate);
        const showPlanner =
          plan.totalPendingCount > 0 && (dayOfWeek === 'Saturday' || dayOfWeek === 'Sunday' || plan.totalPendingCount >= 2);
        if (!showPlanner && !sundayPlanNotice) return null;
        return (
          <div className="surface-card rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 px-3.5 py-2.5 space-y-2 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-950 dark:text-amber-100 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Smart Sunday Catch-Up Buffer ({plan.sundayDate}) — {plan.totalPendingCount} pending this week
                  </span>
                </p>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80">
                  Ranked by exam priority (Q1 first)
                  {plan.nextGkDay ? ` · Next unchecked 30-Day GK: Day ${String(plan.nextGkDay).padStart(2, '0')}` : ''}
                  {plan.pendingPyqCount > 0 ? ` · ${plan.pendingPyqCount} partial PYQ shift${plan.pendingPyqCount > 1 ? 's' : ''}` : ''}
                </p>
              </div>
              {plan.items.length > 0 && (
                <button
                  type="button"
                  disabled={sundayPlanBusy}
                  onClick={async () => {
                    if (sundayPlanLockRef.current) return;
                    sundayPlanLockRef.current = true;
                    setSundayPlanBusy(true);
                    setSundayPlanNotice(null);
                    try {
                      let moved = 0;
                      for (const item of plan.items) {
                        if (item.date === plan.sundayDate) continue;
                        await onAdjustTask(item.id, {
                          mode: 'custom',
                          targetDate: plan.sundayDate,
                        });
                        moved += 1;
                      }
                      setSundayPlanNotice(
                        moved > 0
                          ? `Moved top ${moved} priority task${moved > 1 ? 's' : ''} into Sunday Catch-Up Buffer (${plan.sundayDate}).`
                          : `Top priority tasks are already queued on ${plan.sundayDate}.`
                      );
                    } finally {
                      sundayPlanLockRef.current = false;
                      setSundayPlanBusy(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {sundayPlanBusy ? 'Scheduling…' : `Move Top ${plan.items.length} to Sunday`}
                </button>
              )}
            </div>
            {sundayPlanNotice && (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {sundayPlanNotice}
              </p>
            )}
            {plan.items.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {plan.items.map((item) => (
                  <span
                    key={item.id}
                    className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-amber-200/70 dark:border-amber-800/60 text-[11px] text-slate-700 dark:text-slate-200 max-w-xs truncate"
                  >
                    <strong className="text-amber-700 dark:text-amber-400">{item.priority}</strong> · {item.subject}: {item.taskName}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Pre-Exam 7-Day Taper & Sleep Lock Banner (when 4-7 days left) */}
      {taperStatus?.active && !examDayMode?.active && (
        <div className="p-3.5 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 space-y-1.5 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
              <Moon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>
                Pre-Exam 7-Day Taper & Sleep Lock Active — {taperStatus.examTitle}
                {taperStatus.daysLeft !== null ? ` (${taperStatus.daysLeft}d left)` : ''}
              </span>
            </span>
            <span className="font-mono text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
              Sleep Lock: {taperBedtime}
            </span>
          </div>
          <p className="text-[11px] text-indigo-800/90 dark:text-indigo-200/80">
            {taperStatus.protocol[0]} · {taperStatus.protocol[1]}
          </p>
        </div>
      )}

      {/* Holiday / Exam-Travel Date Banner */}
      {holidayForDate && (
        <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
          <span className="font-semibold text-sky-900 dark:text-sky-200">
            Holiday / Travel Day: {holidayForDate.label} ({holidayForDate.date}) — streak protected automatically.
          </span>
          {onRedistributeHoliday && pendingCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const msg = await onRedistributeHoliday(selectedDate);
                  setAdjustBanner({ text: msg });
                } catch (err) {
                  setAdjustBanner({
                    text: err instanceof Error ? err.message : 'Could not redistribute slots.',
                  });
                }
              }}
              className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold cursor-pointer"
            >
              Redistribute Key Mocks Around Holiday
            </button>
          )}
        </div>
      )}

      {/* Reschedule Feedback Banner */}
      {adjustBanner && (
        <div
          role="status"
          className="p-3 rounded-xl accent-soft-bg border accent-ring flex flex-wrap items-center justify-between gap-2 text-xs font-medium no-print"
        >
          <span>{adjustBanner.text}</span>
          <div className="flex items-center gap-2">
            {canUndoShift && onUndoShift && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const msg = await onUndoShift();
                    setAdjustBanner({ text: msg });
                  } catch (err) {
                    setAdjustBanner({
                      text: err instanceof Error ? err.message : 'Could not undo last shift.',
                    });
                  }
                }}
                className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                <span>Undo</span>
              </button>
            )}
            {adjustBanner.jumpDate && (
              <button
                type="button"
                onClick={() => {
                  onSelectDate(adjustBanner.jumpDate!);
                  setAdjustBanner(null);
                }}
                className="px-2.5 py-1 rounded-md btn-accent text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open {adjustBanner.jumpDate}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setAdjustBanner(null)}
              className="text-[11px] underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Auto-Buffer Free Study Pockets */}
      {freeGaps.length > 0 && sortedTasks.length > 0 && (
        <div className="p-3 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
          <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 accent-text" />
            <span>Free Study Pockets ({freeGaps.length}):</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {freeGaps.slice(0, 4).map((gap) => (
              <button
                key={`${gap.startTime}-${gap.endTime}`}
                type="button"
                onClick={async () => {
                  const endSlot = minutesToTime(
                    Math.min(timeToMinutes(gap.endTime), timeToMinutes(gap.startTime) + 30)
                  );
                  try {
                    await onCreateTask({
                      date: selectedDate,
                      startTime: gap.startTime,
                      endTime: endSlot,
                      autoSlot: true,
                      subject: 'Quick Drill Sprint',
                      taskName: '30m Sectional Practice / Skill Pocket',
                      priority: 'Q2',
                      status: 'Pending',
                    });
                    setAdjustBanner({
                      text: `Dropped 30m Quick Drill into free pocket ${formatTime12h(gap.startTime)}–${formatTime12h(endSlot)}.`,
                    });
                  } catch (err) {
                    setAdjustBanner({
                      text: err instanceof Error ? err.message : 'Could not schedule quick pocket.',
                    });
                  }
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-mono text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer"
                title={`Drop a 30m quick drill into ${formatTime12h(gap.startTime)}–${formatTime12h(gap.endTime)}`}
              >
                + {formatTime12h(gap.startTime)} ({gap.durationMins}m)
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 7-Day Forgetting-Curve Warning */}
      {forgottenSubjects.length > 0 && (
        <div className="bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/60 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 no-print">
          <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong className="font-semibold">Forgetting-Curve Alert:</strong>{' '}
              {forgottenSubjects
                .slice(0, 3)
                .map((w) => (w.daysSince !== null ? `${w.subject} (${w.daysSince}d ago)` : w.subject))
                .join(' · ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleQuickAddForgotten(forgottenSubjects[0].subject)}
            className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            + Schedule {forgottenSubjects[0].subject}
          </button>
        </div>
      )}

      {/* Progress Strip + Practice Split */}
      <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 surface-card">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Daily Execution</span>
            <span className="font-mono font-semibold tabular-nums accent-text">
              {completedCount}/{sortedTasks.length} · {percent}%
            </span>
          </div>
          <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full accent-bg rounded-full transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 no-print">
            {showStenoTools && (
              <a
                href={RP_SKILL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <span>Open RP Skill</span>
                <ExternalLink className="w-3 h-3 opacity-75" />
              </a>
            )}
            <a
              href={TESTBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Open Testbook</span>
              <ExternalLink className="w-3 h-3 opacity-75" />
            </a>
            {onToggleAutoCarryOverdue && (
              <button
                type="button"
                onClick={() => onToggleAutoCarryOverdue(!autoCarryOverdue)}
                title="Automatically shift any unfinished task from previous days forward to Today until finished"
                className={`ml-auto px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  autoCarryOverdue
                    ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Auto-Shift Unfinished: {autoCarryOverdue ? 'ON' : 'OFF'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 1-Row Inline Result Logger (auto-opens when marking a Mock or RP Skill task Completed) */}
        {resultPrompt && onQuickLogResult && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (resultSavingRef.current) return;
              resultSavingRef.current = true;
              setResSaving(true);
              try {
                const msg =
                  resultPrompt.kind === 'mock'
                    ? await onQuickLogResult(resultPrompt.task, {
                        kind: 'mock',
                        eng: Number(resEng) || 0,
                        reas: Number(resReas) || 0,
                        gk: Number(resGk) || 0,
                      })
                    : await onQuickLogResult(resultPrompt.task, {
                        kind: 'skill',
                        wpm: Number(resWpm) || 0,
                        errorPct: Number(resErrPct) || 0,
                      });
                setAdjustBanner({ text: msg });
                setResultPrompt(null);
                setResEng('');
                setResReas('');
                setResGk('');
                setResWpm('');
                setResErrPct('');
              } catch (err) {
                setAdjustBanner({
                  text: err instanceof Error ? err.message : 'Unable to save result to tracker.',
                });
              } finally {
                resultSavingRef.current = false;
                setResSaving(false);
              }
            }}
            className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 no-print"
          >
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[220px]">
              Log {resultPrompt.kind === 'mock' ? 'Mock Score' : 'Skill Result'}:{' '}
              <span className="font-normal text-slate-500">{resultPrompt.task.taskName}</span>
            </span>
            {resultPrompt.kind === 'mock' ? (
              <>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={100}
                  value={resEng}
                  onChange={(e) => setResEng(e.target.value)}
                  placeholder="Eng"
                  aria-label="English marks"
                  className="w-16 px-2 py-1 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={100}
                  value={resReas}
                  onChange={(e) => setResReas(e.target.value)}
                  placeholder="Reas"
                  aria-label="Reasoning marks"
                  className="w-16 px-2 py-1 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={100}
                  value={resGk}
                  onChange={(e) => setResGk(e.target.value)}
                  placeholder="GK"
                  aria-label="GK marks"
                  className="w-16 px-2 py-1 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <span className="text-[11px] font-mono font-semibold accent-text">
                  = {((Number(resEng) || 0) + (Number(resReas) || 0) + (Number(resGk) || 0)).toFixed(2)}
                </span>
              </>
            ) : (
              <>
                <input
                  type="number"
                  min={1}
                  max={250}
                  required
                  value={resWpm}
                  onChange={(e) => setResWpm(e.target.value)}
                  placeholder="WPM"
                  aria-label="Words per minute"
                  className="w-20 px-2 py-1 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={100}
                  value={resErrPct}
                  onChange={(e) => setResErrPct(e.target.value)}
                  placeholder="Err %"
                  aria-label="Error percentage"
                  className="w-20 px-2 py-1 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </>
            )}
            <button
              type="submit"
              disabled={resSaving}
              className="btn-accent px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {resSaving ? 'Saving…' : 'Save to Tracker'}
            </button>
            <button
              type="button"
              onClick={() => setResultPrompt(null)}
              aria-label="Skip result logging"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        {practiceSplit.totalMins > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Practice Balance
              </span>
              <div className="flex items-center gap-3 font-mono tabular-nums">
                {showStenoTools && (
                  <span className="text-indigo-600 dark:text-indigo-400">
                    RP Skill {practiceSplit.rpSkillPct}%
                  </span>
                )}
                <span className="text-emerald-600 dark:text-emerald-400">
                  {showStenoTools ? 'Testbook' : 'Mock Tests'} {practiceSplit.testbookPct}%
                </span>
                <span className="text-slate-500">
                  Self{' '}
                  {showStenoTools
                    ? practiceSplit.selfStudyPct
                    : practiceSplit.selfStudyPct + practiceSplit.rpSkillPct}
                  %
                </span>
              </div>
            </div>
            <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
              {showStenoTools && (
                <div
                  className="h-full bg-indigo-500"
                  style={{ width: `${practiceSplit.rpSkillPct}%` }}
                />
              )}
              <div
                className="h-full bg-emerald-500"
                style={{ width: `${practiceSplit.testbookPct}%` }}
              />
              <div
                className="h-full bg-slate-400 dark:bg-slate-600"
                style={{
                  width: `${
                    showStenoTools
                      ? practiceSplit.selfStudyPct
                      : practiceSplit.selfStudyPct + practiceSplit.rpSkillPct
                  }%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Active Goal Range Trackers */}
      {goalPlans.length > 0 && (
        <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 surface-card no-print">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 accent-text" />
              <span>Active Range Goals ({goalPlans.length})</span>
            </h2>
            {onCreateGoalRange && (
              <button
                type="button"
                onClick={() => {
                  setGoalError(null);
                  setShowGoalModal(true);
                }}
                className="text-[11px] font-semibold accent-text hover:underline cursor-pointer"
              >
                + New Goal Range
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {goalPlans.map((plan) => {
              const prog = computeGoalPlanProgress(plan, allTasks);
              return (
                <div
                  key={plan.id}
                  className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {plan.title} ({plan.startNum}–{plan.endNum})
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {plan.subject} · {plan.perDay}/day · {prog.completedBatches}/{prog.scheduledBatches} days ({prog.pct}%)
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onRebalanceGoalRange && prog.pendingBatches > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            const msg = await onRebalanceGoalRange(plan.id, selectedDate);
                            setAdjustBanner({ text: msg });
                          }}
                          aria-label={`Rebalance ${plan.title}`}
                          title="Auto-adjust remaining pending batches forward from selected date"
                          className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:border-indigo-400 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Rebalance</span>
                        </button>
                      )}
                      {onDeleteGoalRange && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteGoalRange(plan.id, true);
                            setAdjustBanner({
                              text: `Removed "${plan.title}" goal tracker and its pending future slots.`,
                            });
                          }}
                          aria-label={`Remove goal ${plan.title}`}
                          className="p-1 text-slate-400 hover:text-rose-500 shrink-0 cursor-pointer"
                          title="Remove goal & pending batches"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full accent-bg transition-all duration-300"
                      style={{ width: `${prog.pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-3">
          {/* 1-Line Zero-Friction Quick Add */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleQuickPresetAdd(45, 'Core Study', '45m Focused Study Session', 'Q1');
            }}
            className="no-print bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 surface-card"
          >
            <input
              type="text"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Quick add study task (e.g. Polity Articles, Vocab, Mock) — auto-slots..."
              aria-label="Quick add study task"
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={quickBusy}
                onClick={() => handleQuickPresetAdd(25, 'Focus Sprint', '25m Quick Revision Sprint', 'Q2')}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold accent-soft-bg hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                + 25m Focus
              </button>
              <button
                type="button"
                disabled={quickBusy}
                onClick={() => handleQuickPresetAdd(60, 'Mock Test', '60m Practice Mock & Review', 'Q1')}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                + 60m Mock
              </button>
              <button
                type="button"
                disabled={quickBusy}
                onClick={() =>
                  handleQuickPresetAdd(
                    30,
                    showStenoTools ? 'Skill Practice' : 'Practice Drill',
                    showStenoTools ? '30m Typing / Skill Practice' : '30m Topic Practice Drill',
                    'Q2'
                  )
                }
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {showStenoTools ? '+ 30m Skill' : '+ 30m Drill'}
              </button>
              <button
                type="submit"
                disabled={quickBusy}
                className="btn-accent px-3 py-1.5 rounded-lg text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
              >
                + Auto Slot
              </button>
            </div>
          </form>

          {sortedTasks.length === 0 ? (
            <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 text-center space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  No tasks for {dayName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Start with a 1-tap session above, load a structured exam template, or create a custom slot.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onNavigatePresets}
                  className="px-4 py-2 rounded-lg btn-accent text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Load Exam Routine</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(true)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Custom Slot
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200/80 dark:divide-slate-800">
              {sortedTasks.map((task, idx) => {
                const safeHref = normalizeSafeUrl(task.refLink);
                const launcher = detectExternalLauncher(task.subject, task.taskName);
                const draftVal =
                  reviewDrafts[task.id] !== undefined ? reviewDrafts[task.id] : task.notes;
                const proofVal =
                  proofDrafts[task.id] !== undefined ? proofDrafts[task.id] : task.refLink;

                return (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={() => setDragTaskId(task.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragTaskId && dragTaskId !== task.id) {
                        onSwapTaskOrder(dragTaskId, task.id);
                      }
                      setDragTaskId(null);
                    }}
                    className={`p-4 space-y-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors ${
                      dragTaskId === task.id ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="flex flex-col items-center gap-0.5 pt-0.5 text-slate-300 dark:text-slate-600 shrink-0">
                          <GripVertical className="w-3.5 h-3.5 cursor-grab" />
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => onSwapTaskOrder(task.id, sortedTasks[idx - 1].id)}
                              title="Swap time slot up"
                              className="hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                          )}
                          {idx < sortedTasks.length - 1 && (
                            <button
                              type="button"
                              onClick={() => onSwapTaskOrder(task.id, sortedTasks[idx + 1].id)}
                              title="Swap time slot down"
                              className="hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            <span>
                              {formatTime12h(task.startTime)} – {formatTime12h(task.endTime)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans font-semibold accent-text">
                              {task.subject}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans">{task.priority}</span>
                          </div>
                          <p
                            className={`text-sm font-semibold ${
                              task.status === 'Completed'
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {task.taskName}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {launcher && (
                              <a
                                href={launcher.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold accent-soft-bg hover:opacity-85 transition-opacity"
                              >
                                <span>Open {launcher.label}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            {task.refLink && (
                              <>
                                {safeHref ? (
                                  <a
                                    href={safeHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs accent-text hover:underline"
                                  >
                                    <Link2 className="w-3 h-3" />
                                    <span className="truncate max-w-[200px]">Proof / Link</span>
                                  </a>
                                ) : (
                                  <span className="text-xs text-slate-500 dark:text-slate-400">
                                    {task.refLink}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 sm:pl-0 no-print">
                        {task.status !== 'Completed' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleQuickAdjustSlot(task, 'later-today', 60)}
                              title="Shift this slot +1 hour later today"
                              aria-label={`Shift ${task.taskName} +1 hour`}
                              className="px-2 py-1 text-[11px] font-mono font-semibold rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              +1h
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAdjustSlot(task, 'next-day')}
                              title="Busy right now? Move this slot to tomorrow conflict-free"
                              aria-label={`Move ${task.taskName} to next day`}
                              className="px-2 py-1 text-[11px] font-semibold rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FastForward className="w-3 h-3" />
                              <span>Next Day</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCustomShiftTask(task);
                                setCustomDate(addDaysISO(task.date, 1));
                                setCustomStart(task.startTime);
                                setCustomEnd(task.endTime);
                              }}
                              title="Pick custom date & time for this slot"
                              aria-label={`Reschedule ${task.taskName}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <label htmlFor={`status-${task.id}`} className="sr-only">
                          Status for {task.taskName}
                        </label>
                        <select
                          id={`status-${task.id}`}
                          value={task.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as TaskStatus;
                            onUpdateTask(task.id, { status: nextStatus });
                            if (
                              nextStatus === 'Completed' &&
                              task.status !== 'Completed' &&
                              onQuickLogResult
                            ) {
                              const kind = detectTaskResultKind(task);
                              if (kind) {
                                setResEng('');
                                setResReas('');
                                setResGk('');
                                setResWpm('');
                                setResErrPct('');
                                setResultPrompt({ task, kind });
                              }
                            }
                          }}
                          className={`text-xs font-medium rounded-lg px-2.5 py-1.5 border transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            task.status === 'Completed'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                              : task.status === 'In Progress'
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300'
                                : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <option value="Pending">Pending</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Delete task ${task.taskName}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {task.status === 'Completed' && (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <input
                          type="text"
                          value={draftVal}
                          onChange={(e) =>
                            setReviewDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                          }
                          onBlur={() => {
                            if (draftVal !== task.notes) {
                              onUpdateTask(task.id, { notes: draftVal });
                            }
                          }}
                          placeholder="WPM / error % / score note..."
                          aria-label={`Review note for ${task.taskName}`}
                          className="sm:col-span-6 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <input
                          type="text"
                          value={proofVal}
                          onChange={(e) =>
                            setProofDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                          }
                          onBlur={() => {
                            if (proofVal !== task.refLink) {
                              onUpdateTask(task.id, { refLink: proofVal });
                            }
                          }}
                          placeholder="Paste Testbook / Drive proof URL..."
                          aria-label={`Proof URL for ${task.taskName}`}
                          className="sm:col-span-4 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTask(task.id, { notes: draftVal, refLink: proofVal })
                          }
                          className="sm:col-span-2 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Rail: Radial Exam Clock + Reflection */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 surface-card">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 accent-text" />
                <span>Exam Clock</span>
              </h2>
              <button
                type="button"
                onClick={() => onOpenMiniClock(timerSeconds, timerRunning)}
                title="Pop out floating mini-clock across tabs"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold accent-soft-bg cursor-pointer"
              >
                <PictureInPicture2 className="w-3 h-3" />
                <span>Mini-Clock</span>
              </button>
            </div>

            <div className="flex items-center justify-center py-2">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                  <path
                    className="text-slate-100 dark:text-slate-800"
                    strokeWidth="2.8"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    strokeDasharray={`${clockProgress}, 100`}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    stroke="var(--accent)"
                    fill="none"
                    className="transition-all duration-300"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <span className="absolute font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {(showStenoTools
                ? TIMER_PRESETS
                : [
                    { label: '15m Rev', seconds: 15 * 60 },
                    { label: '25m Pom', seconds: 25 * 60 },
                    { label: '45m Deep', seconds: 45 * 60 },
                    { label: '60m Mock', seconds: 60 * 60 },
                  ]
              ).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerInitial(preset.seconds);
                    setTimerSeconds(preset.seconds);
                  }}
                  className={`py-1.5 text-[11px] font-semibold rounded-lg border transition-all whitespace-nowrap cursor-pointer ${
                    timerInitial === preset.seconds
                      ? 'accent-soft-bg accent-ring'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                className="flex-1 py-2 px-3 rounded-lg btn-accent text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{timerRunning ? 'Pause' : 'Start'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerSeconds(timerInitial);
                }}
                aria-label="Reset exam clock"
                className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              {onTogglePomodoroAutoComplete && (
                <label className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                  <span>Auto-complete active slot on finish</span>
                  <input
                    type="checkbox"
                    checked={pomodoroAutoComplete}
                    onChange={(e) => onTogglePomodoroAutoComplete(e.target.checked)}
                    className="rounded cursor-pointer"
                  />
                </label>
              )}
              {pendingCount > 0 && onClockFinishedAutoLog && (
                <button
                  type="button"
                  onClick={async () => {
                    const elapsed = Math.max(
                      1,
                      Math.round((timerInitial - timerSeconds || timerInitial) / 60)
                    );
                    const msg = await onClockFinishedAutoLog(elapsed);
                    if (msg) setAdjustBanner({ text: msg });
                    setTimerRunning(false);
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Complete Active Slot Now</span>
                </button>
              )}
            </div>
          </div>

          <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 surface-card">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 accent-text" />
                <span>Reflection & Energy</span>
              </h2>
              {refSavedMsg && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {refSavedMsg}
                </span>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Sleep Hours</span>
                <div className="flex items-center gap-1">
                  {[5, 6, 7, 8].map((hrs) => (
                    <button
                      key={hrs}
                      type="button"
                      onClick={() => setRefSleep(hrs)}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer ${
                        refSleep === hrs
                          ? 'btn-accent'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {hrs === 8 ? '8h+' : `${hrs}h`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Energy Level</span>
                <div className="flex items-center gap-1">
                  {(['Low', 'Med', 'High'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setRefEnergy(lvl)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                        refEnergy === lvl
                          ? 'btn-accent'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <input
              id="reflection-score"
              type="number"
              min={1}
              max={10}
              value={refScore}
              onChange={(e) => setRefScore(e.target.value)}
              aria-label="Productivity Score (1 to 10)"
              placeholder="Score (1–10)"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <textarea
              id="reflection-journal"
              rows={2}
              value={refJournal}
              onChange={(e) => setRefJournal(e.target.value)}
              aria-label="Journal Notes"
              placeholder="Today's key takeaway..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSaveReflectionClick}
                className="flex-1 py-2 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold transition-colors cursor-pointer"
              >
                Save Reflection
              </button>
              <button
                type="button"
                onClick={onNavigateMockAudit}
                className="py-2 px-3 rounded-lg accent-soft-bg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                title={showStenoTools ? 'Log Testbook Mock or RP Skill speed' : 'Log Mock Test score'}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Log Score</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Add Task Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-task-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 id="add-task-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Add Task
            </h3>

            {modalError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSubmitTask} className="space-y-3.5">
              {dayMasterSlots.length > 0 && (
                <select
                  id="modal-slot-preset"
                  aria-label="Routine Slot Preset"
                  value={selectedSlotId}
                  onChange={(e) => handleSelectMasterSlot(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="custom">Custom Time Slot</option>
                  {dayMasterSlots.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)} · {slot.subject}
                    </option>
                  ))}
                </select>
              )}

              <div className="grid grid-cols-2 gap-3">
                <input
                  id="modal-start"
                  type="time"
                  required
                  aria-label="Start Time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <input
                  id="modal-end"
                  type="time"
                  required
                  aria-label="End Time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <input
                id="modal-subject"
                type="text"
                required
                aria-label="Subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />

              <input
                id="modal-task-name"
                type="text"
                required
                aria-label="Task Name"
                value={taskName}
                onChange={(e) => setTaskName(e.target.value)}
                placeholder="Task / Chapter"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />

              <input
                id="modal-ref-link"
                type="text"
                aria-label="Reference Link"
                value={refLink}
                onChange={(e) => setRefLink(e.target.value)}
                placeholder="Reference link or note (optional)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />

              <div className="grid grid-cols-2 gap-3">
                <select
                  id="modal-priority"
                  aria-label="Priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityQuadrant)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="Q1">Q1: Urgent &amp; Important</option>
                  <option value="Q2">Q2: Important</option>
                  <option value="Q3">Q3: Urgent</option>
                  <option value="Q4">Q4: Low</option>
                </select>
                <select
                  id="modal-status"
                  aria-label="Status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTask}
                  className="px-4 py-2 text-sm font-semibold rounded-lg btn-accent disabled:opacity-50 cursor-pointer"
                >
                  {savingTask ? 'Saving...' : 'Save Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Busy? Whole Routine Adjuster Modal */}
      {showBusyModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="busy-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="space-y-1">
              <h3
                id="busy-modal-title"
                className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"
              >
                <CalendarClock className="w-5 h-5 text-amber-500" />
                <span>Busy? Adjust Routine</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pendingCount} pending slot(s) on {selectedDate}. Completed tasks stay untouched.
              </p>
            </div>

            <form onSubmit={handleBusyDaySubmit} className="space-y-3">
              {(
                [
                  {
                    key: 'move-pending-next-day',
                    title: 'Move All Pending → Next Day',
                    desc: `Moves all ${pendingCount} remaining slots to ${addDaysISO(selectedDate, 1)} into conflict-free times.`,
                  },
                  {
                    key: 'shift-later-today',
                    title: 'Push Remaining Later Today',
                    desc: 'Shifts pending slots forward by your chosen break duration; late slots spill to tomorrow.',
                  },
                  {
                    key: 'cascade-forward-1-day',
                    title: 'Cascade Whole Routine Forward +1 Day',
                    desc: 'Pushes today AND any already-scheduled future days forward by 1 day so nothing overlaps.',
                  },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.key}
                  className={`block p-3 rounded-xl border cursor-pointer transition-colors ${
                    busyMode === opt.key
                      ? 'accent-soft-bg accent-ring'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="busy-mode"
                      value={opt.key}
                      checked={busyMode === opt.key}
                      onChange={() => setBusyMode(opt.key)}
                      className="mt-0.5"
                    />
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{opt.title}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                    </div>
                  </div>
                </label>
              ))}

              {busyMode === 'shift-later-today' ? (
                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Shift By</span>
                  <div className="flex items-center gap-1.5">
                    {[30, 60, 90, 120].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setBusyOffsetMins(m)}
                        className={`px-2.5 py-1 rounded-md font-mono font-semibold cursor-pointer ${
                          busyOffsetMins === m
                            ? 'btn-accent'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        +{m}m
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={busyAutoFreeze}
                    onChange={(e) => setBusyAutoFreeze(e.target.checked)}
                    className="rounded"
                  />
                  <span>Auto-freeze {selectedDate} so my study streak stays protected</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBusyModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busySubmitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg btn-accent disabled:opacity-50 cursor-pointer"
                >
                  {busySubmitting ? 'Adjusting...' : 'Apply Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Single-Slot Reschedule Modal */}
      {customShiftTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-shift-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-sm w-full p-6 space-y-4">
            <h3 id="custom-shift-title" className="text-base font-bold text-slate-900 dark:text-white">
              Reschedule: {customShiftTask.subject}
            </h3>
            <form onSubmit={handleCustomShiftSubmit} className="space-y-3">
              <div>
                <label htmlFor="cs-date" className="block text-xs text-slate-500 mb-1">
                  Target Date
                </label>
                <input
                  id="cs-date"
                  type="date"
                  required
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="cs-start" className="block text-xs text-slate-500 mb-1">
                    Start
                  </label>
                  <input
                    id="cs-start"
                    type="time"
                    required
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="cs-end" className="block text-xs text-slate-500 mb-1">
                    End
                  </label>
                  <input
                    id="cs-end"
                    type="time"
                    required
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                If occupied, it automatically picks the nearest free slot on that date.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCustomShiftTask(null)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg btn-accent cursor-pointer"
                >
                  Move Slot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Goal Range Auto-Fit Modal (Every Subject + Multi-Subject Queue) */}
      {showGoalModal && onCreateGoalRange && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="goal-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="goal-modal-title" className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Target className="w-4 h-4 accent-text" />
                  <span>Universal Goal Auto-Fit (Every Subject)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Split any range target across English, Reasoning, GK, Quant, Computer, Shorthand, Hindi, or custom subjects—and queue multiple subjects together conflict-free.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGoalModal(false)}
                aria-label="Close goal auto-fit dialog"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Subject Switcher */}
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Goal subjects">
                {GOAL_SUBJECT_TABS.map((subj) => {
                  const active = goalSubjectTab === subj;
                  return (
                    <button
                      key={subj}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setGoalSubjectTab(subj);
                        if (subj !== 'Custom') {
                          setGoalSubject(subj);
                          const first = SUBJECT_GOAL_PRESETS[subj]?.[0];
                          if (first) {
                            setGoalTitle(first.title);
                            setGoalStartNum(first.start);
                            setGoalEndNum(first.end);
                            setGoalPerDay(first.perDay);
                            if (first.durationMins) setGoalDurationMins(first.durationMins);
                          }
                        } else {
                          setGoalSubject('');
                          setGoalTitle('');
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'btn-accent'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {subj}
                    </button>
                  );
                })}
              </div>

              {SUBJECT_GOAL_PRESETS[goalSubjectTab] && (
                <div className="flex flex-wrap gap-1.5">
                  {SUBJECT_GOAL_PRESETS[goalSubjectTab].map((preset) => (
                    <button
                      key={`${goalSubjectTab}-${preset.title}`}
                      type="button"
                      onClick={() => {
                        setGoalTitle(preset.title);
                        setGoalSubject(goalSubjectTab);
                        setGoalStartNum(preset.start);
                        setGoalEndNum(preset.end);
                        setGoalPerDay(preset.perDay);
                        if (preset.durationMins) setGoalDurationMins(preset.durationMins);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer"
                    >
                      {preset.title} ({preset.start}–{preset.end} · {preset.perDay}/d)
                    </button>
                  ))}
                </div>
              )}
            </div>

            {goalError && (
              <div role="alert" className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {goalError}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (goalSubmittingRef.current) return;
                setGoalError(null);
                goalSubmittingRef.current = true;
                setGoalSubmitting(true);
                try {
                  if (goalQueue.length > 0 && onCreateGoalRangeBatch) {
                    const summary = await onCreateGoalRangeBatch(
                      goalQueue.map((item) => ({
                        title: item.title,
                        subject: item.subject,
                        startNum: item.startNum,
                        endNum: item.endNum,
                        perDay: item.perDay,
                        durationMins: item.durationMins,
                        startDate: item.startDate,
                        preferredStart: item.preferredStart,
                        priority: item.priority,
                        skipHolidays: item.skipHolidays,
                        fitMode: goalFitMode,
                      }))
                    );
                    setGoalQueue([]);
                    setShowGoalModal(false);
                    setAdjustBanner({ text: summary });
                    return;
                  }

                  if (!goalTitle.trim()) {
                    setGoalError('Please enter a goal title.');
                    return;
                  }
                  if (goalEndNum < goalStartNum) {
                    setGoalError('End number must be greater than or equal to start number.');
                    return;
                  }
                  if (goalPerDay < 1) {
                    setGoalError('Per-day target must be at least 1.');
                    return;
                  }
                  const summary = await onCreateGoalRange({
                    title: goalTitle.trim(),
                    subject: goalSubject.trim() || 'General',
                    startNum: goalStartNum,
                    endNum: goalEndNum,
                    perDay: goalPerDay,
                    durationMins: goalDurationMins,
                    startDate: goalStartDate || selectedDate,
                    preferredStart: goalPreferredStart || '08:30',
                    priority: goalPriority,
                    skipHolidays: goalSkipHolidays,
                    fitMode: goalFitMode,
                  });
                  setShowGoalModal(false);
                  setAdjustBanner({ text: summary });
                } catch (err) {
                  setGoalError(err instanceof Error ? err.message : 'Failed to schedule goal range.');
                } finally {
                  goalSubmittingRef.current = false;
                  setGoalSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="goal-title" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Goal / Topic Name
                  </label>
                  <input
                    id="goal-title"
                    type="text"
                    required={goalQueue.length === 0}
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="e.g. Synonyms, Number Series, Polity"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="goal-subject" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Subject (Any Subject)
                  </label>
                  <input
                    id="goal-subject"
                    type="text"
                    value={goalSubject}
                    onChange={(e) => setGoalSubject(e.target.value)}
                    placeholder="e.g. English, Reasoning, GK & GS"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="goal-start-num" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    From #
                  </label>
                  <input
                    id="goal-start-num"
                    type="number"
                    min={0}
                    required
                    value={goalStartNum}
                    onChange={(e) => setGoalStartNum(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="goal-end-num" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    To #
                  </label>
                  <input
                    id="goal-end-num"
                    type="number"
                    min={1}
                    required
                    value={goalEndNum}
                    onChange={(e) => setGoalEndNum(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="goal-per-day" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Each Day
                  </label>
                  <input
                    id="goal-per-day"
                    type="number"
                    min={1}
                    required
                    value={goalPerDay}
                    onChange={(e) => setGoalPerDay(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="goal-start-date" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Start Date
                  </label>
                  <input
                    id="goal-start-date"
                    type="date"
                    required
                    value={goalStartDate}
                    onChange={(e) => setGoalStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="goal-pref-time" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Preferred Time
                  </label>
                  <input
                    id="goal-pref-time"
                    type="time"
                    value={goalPreferredStart}
                    onChange={(e) => setGoalPreferredStart(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="goal-duration" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Slot Mins
                  </label>
                  <select
                    id="goal-duration"
                    value={goalDurationMins}
                    onChange={(e) => setGoalDurationMins(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value={15}>15 min</option>
                    <option value={20}>20 min</option>
                    <option value={25}>25 min</option>
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>60 min</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="goal-priority" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    id="goal-priority"
                    value={goalPriority}
                    onChange={(e) => setGoalPriority(e.target.value as PriorityQuadrant)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="Q1">Q1 · Urgent</option>
                    <option value="Q2">Q2 · Focus</option>
                    <option value="Q3">Q3 · Routine</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => setGoalFitMode('existing-slot')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                        goalFitMode === 'existing-slot'
                          ? 'btn-accent'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Fit in existing slot (No new slot)
                    </button>
                    <button
                      type="button"
                      onClick={() => setGoalFitMode('new-slot')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                        goalFitMode === 'new-slot'
                          ? 'btn-accent'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      New separate slot
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={goalSkipHolidays}
                      onChange={(e) => setGoalSkipHolidays(e.target.checked)}
                      className="rounded cursor-pointer"
                    />
                    <span>Skip Holidays</span>
                  </label>
                </div>

                {onCreateGoalRangeBatch && (
                  <button
                    type="button"
                    onClick={() => {
                      setGoalError(null);
                      if (!goalTitle.trim()) {
                        setGoalError('Enter a topic name before adding to queue.');
                        return;
                      }
                      if (goalEndNum < goalStartNum || goalPerDay < 1) {
                        setGoalError('Enter a valid range and per-day target.');
                        return;
                      }
                      if (goalQueue.length >= 10) {
                        setGoalError('You can queue up to 10 subject goals at once.');
                        return;
                      }
                      setGoalQueue((prev) => [
                        ...prev,
                        {
                          id: `qd-${Date.now()}-${prev.length}`,
                          title: goalTitle.trim(),
                          subject: goalSubject.trim() || 'General',
                          startNum: goalStartNum,
                          endNum: goalEndNum,
                          perDay: goalPerDay,
                          durationMins: goalDurationMins,
                          startDate: goalStartDate || selectedDate,
                          preferredStart: goalPreferredStart || '08:30',
                          priority: goalPriority,
                          skipHolidays: goalSkipHolidays,
                        },
                      ]);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add to Multi-Subject Queue</span>
                  </button>
                )}
              </div>

              {/* Queued Multi-Subject Goals */}
              {goalQueue.length > 0 && (
                <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-indigo-900 dark:text-indigo-200">
                      Multi-Subject Queue ({goalQueue.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setGoalQueue([])}
                      className="text-[11px] text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      Clear Queue
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {goalQueue.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 rounded-lg px-2.5 py-1.5 border border-slate-200 dark:border-slate-800"
                      >
                        <span className="truncate text-slate-800 dark:text-slate-100">
                          <strong className="accent-text">{item.subject}</strong>: {item.title} ({item.startNum}–{item.endNum} · {item.perDay}/d)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setGoalQueue((prev) => prev.filter((q) => q.id !== item.id))
                          }
                          aria-label={`Remove ${item.title} from queue`}
                          className="text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {goalPreview && (
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {goalPreview.inExistingCount > 0 && goalPreview.newSlotCount === 0
                        ? `Fits inside existing slot · ${goalPreview.dayCount} day(s) · 0 extra slots`
                        : goalPreview.isMulti
                        ? `Auto-Fit Preview: ${goalPreview.goalCount} subjects · ${goalPreview.dayCount} slot(s)`
                        : `Auto-Fit Preview: ${goalPreview.dayCount} day(s)`}
                    </span>
                    <span className="font-mono text-[11px] accent-text">
                      {goalStartDate} → {goalPreview.endDate}
                    </span>
                  </div>
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 text-[11px]">
                    {goalPreview.tasks.slice(0, 15).map((t) => (
                      <div key={t.id} className="py-1 flex items-center justify-between gap-2">
                        <span className="font-mono text-slate-500 shrink-0">{t.date}</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                          [{t.subject}]
                        </span>
                        <span className="font-medium text-slate-800 dark:text-slate-100 truncate flex-1">
                          {t.taskName}
                        </span>
                        <span className="font-mono accent-text shrink-0">
                          {formatTime12h(t.startTime)}–{formatTime12h(t.endTime)}
                        </span>
                      </div>
                    ))}
                    {goalPreview.tasks.length > 15 && (
                      <div className="py-1 text-center text-slate-400">
                        + {goalPreview.tasks.length - 15} more slot(s)...
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowGoalModal(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={goalSubmitting || !goalPreview}
                  className="px-4 py-2 text-xs font-semibold rounded-lg btn-accent disabled:opacity-50 cursor-pointer"
                >
                  {goalSubmitting
                    ? 'Scheduling...'
                    : goalQueue.length > 0
                      ? `Auto-Fit All ${goalQueue.length} Subject Goals (${goalPreview?.dayCount || 0} Slots)`
                      : `Auto-Fit ${goalPreview?.dayCount || 0} Days into Schedule`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Carry Yesterday's Unfinished Tasks Adjust Modal (Rest Day & Preferred Time Slot) */}
      {showCarryModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="carry-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 id="carry-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                  Carry Yesterday&apos;s Unfinished ({yesterdayUnfinished.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  From {yesterdayDate} — move into free slots on Today, Sunday Rest Day, or any time slot.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCarryModal(false)}
                aria-label="Close carry tasks dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitCarryModal} className="space-y-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Move To Which Day?
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'selected', label: `Today (${selectedDate})` },
                      { id: 'tomorrow', label: `Tomorrow (${addDaysISO(selectedDate, 1)})` },
                      { id: 'rest-day', label: `Rest Day · Sun (${nextRestDayDate})` },
                      { id: 'custom', label: 'Pick Custom Date' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCarryTargetChoice(opt.id)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold text-left cursor-pointer ${
                        carryTargetChoice === opt.id
                          ? 'accent-soft-bg accent-ring'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {carryTargetChoice === 'custom' && (
                  <input
                    type="date"
                    required
                    value={carryCustomDate}
                    onChange={(e) => setCarryCustomDate(e.target.value)}
                    aria-label="Custom carry target date"
                    className="w-full mt-2 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="carry-pref-time"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Preferred Time Slot (Optional — Auto-Fits Free Slots)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Auto Free', val: '' },
                    { label: 'Morning 06:30', val: '06:30' },
                    { label: 'Afternoon 14:00', val: '14:00' },
                    { label: 'Evening 19:00', val: '19:00' },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setCarryPreferredStart(chip.val)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        carryPreferredStart === chip.val
                          ? 'btn-accent border-transparent'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                <input
                  id="carry-pref-time"
                  type="time"
                  value={carryPreferredStart}
                  onChange={(e) => setCarryPreferredStart(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCarryModal(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={carryBusy}
                  className="btn-accent px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {carryBusy ? 'Carrying...' : `Carry ${yesterdayUnfinished.length} Task(s)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
