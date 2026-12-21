import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Layers,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  DailyTask,
  GoalRangePlan,
  HolidayDateItem,
  MasterRoutineSlot,
  PriorityQuadrant,
} from '../types/study';
import {
  addDaysISO,
  buildGoalRangeTasks,
  computeGoalPlanProgress,
  formatTime12h,
  minutesToTime,
  timeToMinutes,
} from '../utils/routineEngine';
import { filterTasksDirectory, TaskDirectoryTab } from '../utils/studyToolkit';

interface GoalInputPayload {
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
}

interface TasksGoalsHubViewProps {
  tasks: DailyTask[];
  masterSlots: MasterRoutineSlot[];
  goalPlans: GoalRangePlan[];
  holidayDates: HolidayDateItem[];
  selectedDate: string;
  todayDate: string;
  showStenoTools?: boolean;
  onCreateTask: (payload: Partial<DailyTask> & { autoSlot?: boolean }) => Promise<void>;
  onUpdateTask: (id: string, payload: Partial<DailyTask>) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onSmartPush: (id: string, targetDate: string) => Promise<void>;
  onCreateGoalRange: (payload: GoalInputPayload) => Promise<string>;
  onCreateGoalRangeBatch: (goals: GoalInputPayload[]) => Promise<string>;
  onRebalanceGoalRange: (planId: string, fromDate: string) => Promise<string>;
  onDeleteGoalRange: (planId: string, removePending: boolean) => Promise<void>;
  onJumpToDate?: (date: string) => void;
}

const BASE_SUBJECTS = [
  'English',
  'Reasoning',
  'GK & GS',
  'Quant',
  'Computer',
  'Revision',
  'Mock',
];

const DURATIONS = [25, 45, 60, 90];

const GOAL_QUICK_PRESETS: {
  label: string;
  subject: string;
  title: string;
  startNum: number;
  endNum: number;
  perDay: number;
  durationMins: number;
}[] = [
  { label: 'Synonyms 1–200 (20/d)', subject: 'English', title: 'Synonyms', startNum: 1, endNum: 200, perDay: 20, durationMins: 30 },
  { label: 'Reasoning Qs 1–300 (30/d)', subject: 'Reasoning', title: 'Reasoning Practice Qs', startNum: 1, endNum: 300, perDay: 30, durationMins: 40 },
  { label: 'GK Topics 1–60 (2/d)', subject: 'GK & GS', title: 'Static GK Topics', startNum: 1, endNum: 60, perDay: 2, durationMins: 30 },
  { label: 'Quant PYQs 1–250 (25/d)', subject: 'Quant', title: 'Quant PYQs', startNum: 1, endNum: 250, perDay: 25, durationMins: 45 },
];

export const TasksGoalsHubView: React.FC<TasksGoalsHubViewProps> = ({
  tasks,
  masterSlots,
  goalPlans,
  holidayDates,
  selectedDate,
  todayDate,
  showStenoTools = true,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onSmartPush,
  onCreateGoalRange,
  onCreateGoalRangeBatch,
  onRebalanceGoalRange,
  onDeleteGoalRange,
  onJumpToDate,
}) => {
  const subjects = useMemo(
    () => (showStenoTools ? [...BASE_SUBJECTS, 'Shorthand', 'Typing'] : BASE_SUBJECTS),
    [showStenoTools]
  );

  // Composer mode: Fast Task vs Goal Auto-Fit
  const [composerMode, setComposerMode] = useState<'task' | 'goal'>('task');

  // Minimal-input Quick Task state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskSubject, setTaskSubject] = useState('English');
  const [taskDuration, setTaskDuration] = useState(45);
  const [taskDate, setTaskDate] = useState(selectedDate || todayDate);
  const [taskMoreOpen, setTaskMoreOpen] = useState(false);
  const [taskStartTime, setTaskStartTime] = useState('09:00');
  const [taskAutoSlot, setTaskAutoSlot] = useState(true);
  const [taskPriority, setTaskPriority] = useState<PriorityQuadrant>('Q1');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskBusy, setTaskBusy] = useState(false);
  const taskBusyRef = useRef(false);
  const goalBusyRef = useRef(false);

  // Minimal-input Goal Auto-Fit state
  const [goalSubject, setGoalSubject] = useState('English');
  const [goalCustomSubject, setGoalCustomSubject] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalStartNum, setGoalStartNum] = useState(1);
  const [goalEndNum, setGoalEndNum] = useState(200);
  const [goalPerDay, setGoalPerDay] = useState(20);
  const [goalDuration, setGoalDuration] = useState(30);
  const [goalStartDate, setGoalStartDate] = useState(selectedDate || todayDate);
  const [goalPreferredStart, setGoalPreferredStart] = useState('08:30');
  const [goalSkipHolidays, setGoalSkipHolidays] = useState(true);
  const [goalFitMode, setGoalFitMode] = useState<'existing-slot' | 'new-slot'>('existing-slot');
  const [goalTargetSlotTime, setGoalTargetSlotTime] = useState('');
  const [goalOptionsOpen, setGoalOptionsOpen] = useState(false);
  const [goalQueue, setGoalQueue] = useState<GoalInputPayload[]>([]);
  const [goalBusy, setGoalBusy] = useState(false);

  // Unified Task Directory Search & Filters
  const [directoryTab, setDirectoryTab] = useState<TaskDirectoryTab>('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const effectiveGoalSubject =
    goalSubject === '__custom__' ? goalCustomSubject.trim() || 'General' : goalSubject;

  const uniqueRoutineSlotOptions = useMemo(() => {
    const seen = new Map<string, { startTime: string; endTime: string; label: string }>();
    for (const s of masterSlots) {
      if (!seen.has(s.startTime)) {
        seen.set(s.startTime, {
          startTime: s.startTime,
          endTime: s.endTime,
          label: `${formatTime12h(s.startTime)}–${formatTime12h(s.endTime)} · ${s.subject}`,
        });
      }
    }
    for (const t of tasks) {
      if (t.date === todayDate && !seen.has(t.startTime)) {
        seen.set(t.startTime, {
          startTime: t.startTime,
          endTime: t.endTime,
          label: `${formatTime12h(t.startTime)}–${formatTime12h(t.endTime)} · ${t.subject}`,
        });
      }
    }
    return Array.from(seen.values()).sort(
      (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
    );
  }, [masterSlots, tasks, todayDate]);

  const goalPreview = useMemo(() => {
    const start = Math.max(1, Math.floor(Number(goalStartNum) || 1));
    const end = Math.max(start, Math.floor(Number(goalEndNum) || start));
    const per = Math.max(1, Math.floor(Number(goalPerDay) || 1));
    return buildGoalRangeTasks({
      planId: 'preview',
      title: goalTitle.trim() || 'Goal',
      subject: effectiveGoalSubject,
      startNum: start,
      endNum: end,
      perDay: per,
      durationMins: Math.max(15, Number(goalDuration) || 30),
      startDate: goalStartDate || todayDate,
      preferredStart: goalPreferredStart || '08:30',
      priority: 'Q1',
      skipHolidays: goalSkipHolidays,
      fitMode: goalFitMode,
      targetSlotTime: goalTargetSlotTime || undefined,
      holidayDates: holidayDates.map((h) => h.date),
      existingTasks: tasks,
      masterSlots,
    });
  }, [
    goalTitle,
    effectiveGoalSubject,
    goalStartNum,
    goalEndNum,
    goalPerDay,
    goalDuration,
    goalStartDate,
    goalPreferredStart,
    goalSkipHolidays,
    goalFitMode,
    goalTargetSlotTime,
    holidayDates,
    tasks,
    masterSlots,
    todayDate,
  ]);

  const counts = useMemo(() => {
    let upcoming = 0;
    let today = 0;
    let overdue = 0;
    let completed = 0;
    for (const t of tasks) {
      if (t.status === 'Completed') completed += 1;
      if (t.date === todayDate) today += 1;
      if (t.status !== 'Completed' && t.date >= todayDate) upcoming += 1;
      if (t.status !== 'Completed' && t.date < todayDate) overdue += 1;
    }
    return { all: tasks.length, upcoming, today, overdue, completed };
  }, [tasks, todayDate]);

  const allUsedSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.subject.trim()) set.add(t.subject.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const visibleTasks = useMemo(
    () => filterTasksDirectory(tasks, todayDate, directoryTab, searchQuery, subjectFilter),
    [tasks, todayDate, directoryTab, searchQuery, subjectFilter]
  );

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    if (type === 'ok') {
      window.setTimeout(() => {
        setFeedback((prev) => (prev?.text === text ? null : prev));
      }, 3600);
    }
  };

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taskBusyRef.current) return;
    const title = taskTitle.trim();
    if (!title) return;
    taskBusyRef.current = true;
    setTaskBusy(true);
    setFeedback(null);
    try {
      const startMins = timeToMinutes(taskStartTime || '09:00');
      const endTime = minutesToTime(Math.min(23 * 60 + 45, startMins + taskDuration));
      await onCreateTask({
        date: taskDate || todayDate,
        startTime: taskStartTime || '09:00',
        endTime,
        autoSlot: taskAutoSlot,
        subject: taskSubject,
        taskName: title,
        priority: taskPriority,
        status: 'Pending',
        notes: taskNotes.trim(),
      });
      setTaskTitle('');
      setTaskNotes('');
      showToast('ok', `Added "${title}" (${taskDuration}m) to ${taskDate === todayDate ? 'Today' : taskDate}.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not add task.');
    } finally {
      taskBusyRef.current = false;
      setTaskBusy(false);
    }
  };

  const buildCurrentGoalPayload = (): GoalInputPayload | null => {
    const title = goalTitle.trim();
    if (!title) return null;
    const startNum = Math.max(1, Math.floor(Number(goalStartNum) || 1));
    const endNum = Math.max(startNum, Math.floor(Number(goalEndNum) || startNum));
    const perDay = Math.max(1, Math.floor(Number(goalPerDay) || 1));
    return {
      title,
      subject: effectiveGoalSubject,
      startNum,
      endNum,
      perDay,
      durationMins: Math.max(15, Number(goalDuration) || 30),
      startDate: goalStartDate || todayDate,
      preferredStart: goalPreferredStart || '08:30',
      priority: 'Q1',
      skipHolidays: goalSkipHolidays,
      fitMode: goalFitMode,
      targetSlotTime: goalTargetSlotTime || undefined,
    };
  };

  const handleQueueGoal = () => {
    const item = buildCurrentGoalPayload();
    if (!item) {
      showToast('err', 'Enter a goal name first (e.g. Synonyms or Polity Articles).');
      return;
    }
    setGoalQueue((prev) => [...prev, item]);
    setGoalTitle('');
  };

  const handleApplyGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    if (goalBusyRef.current) return;
    setFeedback(null);
    const current = buildCurrentGoalPayload();
    const list = current ? [...goalQueue, current] : [...goalQueue];
    if (list.length === 0) {
      showToast('err', 'Enter a goal name (e.g. Synonyms 1–200) to auto-fit.');
      return;
    }
    goalBusyRef.current = true;
    setGoalBusy(true);
    try {
      const summary =
        list.length === 1
          ? await onCreateGoalRange(list[0])
          : await onCreateGoalRangeBatch(list);
      setGoalQueue([]);
      setGoalTitle('');
      setDirectoryTab('upcoming');
      showToast('ok', summary);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not auto-fit goal.');
    } finally {
      goalBusyRef.current = false;
      setGoalBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'err'
              ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
              : 'accent-soft-bg accent-ring'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Minimal-Input Creator: Quick Task OR Goal Auto-Fit */}
      <section className="surface-card bg-white dark:bg-[#0f1623] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2
              className="text-lg font-bold text-slate-900 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Quick Add &amp; Goal Auto-Fit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add a single task in 1 click or split any range goal automatically across free days.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Creation mode"
            className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={composerMode === 'task'}
              onClick={() => setComposerMode('task')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                composerMode === 'task'
                  ? 'btn-accent shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Quick Task</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={composerMode === 'goal'}
              onClick={() => setComposerMode('goal')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                composerMode === 'goal'
                  ? 'btn-accent shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>Goal Auto-Fit</span>
            </button>
          </div>
        </div>

        {/* Mode A: 1-Line Minimal-Input Task Creator */}
        {composerMode === 'task' && (
          <form onSubmit={handleQuickAddTask} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="What will you study? (e.g. Polity Art 12–35, 2 Cloze Tests, Vocab 1–20)"
                aria-label="Task title"
                className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0b111d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={taskBusy || !taskTitle.trim()}
                className="btn-accent px-5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{taskBusy ? 'Adding...' : 'Auto-Add Task'}</span>
              </button>
            </div>

            {/* 1-Tap Subject, Duration & Day Chips (Zero Typing!) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {subjects.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setTaskSubject(sub)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      taskSubject === sub
                        ? 'accent-soft-bg accent-ring'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {DURATIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setTaskDuration(mins)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                      taskDuration === mins
                        ? 'accent-soft-bg accent-ring'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setTaskDate(todayDate)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    taskDate === todayDate
                      ? 'accent-soft-bg accent-ring'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setTaskDate(addDaysISO(todayDate, 1))}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    taskDate === addDaysISO(todayDate, 1)
                      ? 'accent-soft-bg accent-ring'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => setTaskMoreOpen((v) => !v)}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Options</span>
                  {taskMoreOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
            </div>

            {taskMoreOpen && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-1">
                  <label htmlFor="hub-task-date" className="block text-[11px] font-medium text-slate-500">
                    Date
                  </label>
                  <input
                    id="hub-task-date"
                    type="date"
                    value={taskDate}
                    onChange={(e) => setTaskDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="hub-task-start" className="block text-[11px] font-medium text-slate-500">
                    Preferred Start
                  </label>
                  <input
                    id="hub-task-start"
                    type="time"
                    value={taskStartTime}
                    onChange={(e) => setTaskStartTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="hub-task-prio" className="block text-[11px] font-medium text-slate-500">
                    Priority
                  </label>
                  <select
                    id="hub-task-prio"
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as PriorityQuadrant)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Q1">Q1 · Urgent &amp; Important</option>
                    <option value="Q2">Q2 · Important</option>
                    <option value="Q3">Q3 · Quick Drill</option>
                    <option value="Q4">Q4 · Optional</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="hub-task-note" className="block text-[11px] font-medium text-slate-500">
                    Quick Note
                  </label>
                  <input
                    id="hub-task-note"
                    type="text"
                    value={taskNotes}
                    onChange={(e) => setTaskNotes(e.target.value)}
                    placeholder="Page no. or note..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <label className="sm:col-span-4 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taskAutoSlot}
                    onChange={(e) => setTaskAutoSlot(e.target.checked)}
                    className="rounded"
                  />
                  <span>Auto-find next conflict-free slot if this time is busy</span>
                </label>
              </div>
            )}
          </form>
        )}

        {/* Mode B: Minimal-Input Goal Auto-Fit */}
        {composerMode === 'goal' && (
          <form onSubmit={handleApplyGoals} className="space-y-3.5">
            {/* 1-Tap Popular Templates */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 mr-1">1-Tap Fill:</span>
              {GOAL_QUICK_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setGoalSubject(p.subject);
                    setGoalTitle(p.title);
                    setGoalStartNum(p.startNum);
                    setGoalEndNum(p.endNum);
                    setGoalPerDay(p.perDay);
                    setGoalDuration(p.durationMins);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="hub-goal-subject" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Subject
                </label>
                <select
                  id="hub-goal-subject"
                  value={goalSubject}
                  onChange={(e) => setGoalSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {subjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="__custom__">Custom Subject...</option>
                </select>
              </div>

              <div className="sm:col-span-4 space-y-1">
                <label htmlFor="hub-goal-title" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Goal Topic
                </label>
                <input
                  id="hub-goal-title"
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g. Synonyms, Number Series, Polity"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-3 sm:col-span-5 gap-2">
                <div className="space-y-1">
                  <label htmlFor="hub-goal-from" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    From
                  </label>
                  <input
                    id="hub-goal-from"
                    type="number"
                    min={1}
                    value={goalStartNum}
                    onChange={(e) => setGoalStartNum(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="hub-goal-to" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    To
                  </label>
                  <input
                    id="hub-goal-to"
                    type="number"
                    min={1}
                    value={goalEndNum}
                    onChange={(e) => setGoalEndNum(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="hub-goal-perday" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Per Day
                  </label>
                  <input
                    id="hub-goal-perday"
                    type="number"
                    min={1}
                    value={goalPerDay}
                    onChange={(e) => setGoalPerDay(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>

            {goalSubject === '__custom__' && (
              <input
                type="text"
                value={goalCustomSubject}
                onChange={(e) => setGoalCustomSubject(e.target.value)}
                placeholder="Type custom subject name (e.g. Hindi, Bihar GK, Science)..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            )}

            {/* Queued Multi-Subject Goals */}
            {goalQueue.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Queued subjects ({goalQueue.length}) — will auto-fit together conflict-free:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {goalQueue.map((g, i) => (
                    <span
                      key={`${g.subject}-${g.title}-${i}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <span className="font-semibold">{g.subject}:</span> {g.title} ({g.startNum}–{g.endNum}, {g.perDay}/d)
                      <button
                        type="button"
                        onClick={() => setGoalQueue((prev) => prev.filter((_, idx) => idx !== i))}
                        aria-label={`Remove ${g.title} from queue`}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-mono tabular-nums">
                  {goalPreview.attachedExistingCount + goalPreview.attachedRoutineCount > 0 &&
                  goalPreview.createdNewSlotCount === 0
                    ? `Fits inside your existing ${effectiveGoalSubject} slot · ${goalPreview.dayCount} day(s) · 0 new slots · ends ${goalPreview.endDate}`
                    : goalPreview.attachedExistingCount + goalPreview.attachedRoutineCount > 0
                    ? `Fits in ${goalPreview.attachedExistingCount + goalPreview.attachedRoutineCount} existing slot(s) + ${goalPreview.createdNewSlotCount} free slot(s) · ends ${goalPreview.endDate}`
                    : `${goalPreview.dayCount} day(s) · ${goalDuration}m/day · finishes ${goalPreview.endDate}`}
                </span>
                <button
                  type="button"
                  onClick={() => setGoalOptionsOpen((v) => !v)}
                  className="text-xs font-medium accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Slot &amp; timing options</span>
                  {goalOptionsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleQueueGoal}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  + Queue Another Subject
                </button>
                <button
                  type="submit"
                  disabled={goalBusy || (!goalTitle.trim() && goalQueue.length === 0)}
                  className="btn-accent px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>
                    {goalBusy
                      ? 'Fitting...'
                      : goalQueue.length > 0
                      ? `Fit All (${goalQueue.length + (goalTitle.trim() ? 1 : 0)})`
                      : goalFitMode === 'existing-slot'
                      ? 'Fit Inside Time Slot'
                      : 'Auto-Fit as New Slots'}
                  </span>
                </button>
              </div>
            </div>

            {goalOptionsOpen && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="hub-goal-fit-mode" className="block text-[11px] font-medium text-slate-500">
                    Placement Mode
                  </label>
                  <select
                    id="hub-goal-fit-mode"
                    value={goalFitMode}
                    onChange={(e) => setGoalFitMode(e.target.value as 'existing-slot' | 'new-slot')}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="existing-slot">Fit inside existing subject slot (No new slot)</option>
                    <option value="new-slot">Create separate new time slot</option>
                  </select>
                </div>
                {goalFitMode === 'existing-slot' && (
                  <div className="sm:col-span-2 space-y-1">
                    <label htmlFor="hub-goal-target-slot" className="block text-[11px] font-medium text-slate-500">
                      Target Routine Slot (Optional)
                    </label>
                    <select
                      id="hub-goal-target-slot"
                      value={goalTargetSlotTime}
                      onChange={(e) => setGoalTargetSlotTime(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">Auto-match by subject ({effectiveGoalSubject})</option>
                      {uniqueRoutineSlotOptions.map((opt) => (
                        <option key={opt.startTime} value={opt.startTime}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="space-y-1">
                  <label htmlFor="hub-goal-start-date" className="block text-[11px] font-medium text-slate-500">
                    Start Date
                  </label>
                  <input
                    id="hub-goal-start-date"
                    type="date"
                    value={goalStartDate}
                    onChange={(e) => setGoalStartDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                {goalFitMode === 'new-slot' && (
                  <>
                    <div className="space-y-1">
                      <label htmlFor="hub-goal-dur" className="block text-[11px] font-medium text-slate-500">
                        Minutes / Day
                      </label>
                      <input
                        id="hub-goal-dur"
                        type="number"
                        min={15}
                        max={240}
                        value={goalDuration}
                        onChange={(e) => setGoalDuration(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="hub-goal-pref-time" className="block text-[11px] font-medium text-slate-500">
                        Preferred Time
                      </label>
                      <input
                        id="hub-goal-pref-time"
                        type="time"
                        value={goalPreferredStart}
                        onChange={(e) => setGoalPreferredStart(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </>
                )}
                <label className="sm:col-span-4 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={goalSkipHolidays}
                    onChange={(e) => setGoalSkipHolidays(e.target.checked)}
                    className="rounded"
                  />
                  <span>Skip marked holiday dates automatically</span>
                </label>
              </div>
            )}
          </form>
        )}
      </section>

      {/* 2. Active Auto-Fit Goal Progress */}
      {goalPlans.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-4 h-4 accent-text" />
              <span>Active Auto-Fit Goals ({goalPlans.length})</span>
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {goalPlans.map((plan) => {
              const prog = computeGoalPlanProgress(plan, tasks);
              return (
                <div
                  key={plan.id}
                  className="surface-card bg-white dark:bg-[#0f1623] border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold accent-text truncate">{plan.subject}</p>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {plan.title}
                      </h4>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {plan.startNum}–{plan.endNum} · {plan.perDay}/day
                      </p>
                    </div>
                    <span className="text-xs font-mono font-bold tabular-nums accent-text">
                      {prog.pct}%
                    </span>
                  </div>

                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full accent-bg transition-all"
                      style={{ width: `${prog.pct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="font-mono tabular-nums">
                      {prog.completedItems}/{prog.totalItems} done
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const msg = await onRebalanceGoalRange(plan.id, todayDate);
                            showToast('ok', msg);
                          } catch (err) {
                            showToast('err', err instanceof Error ? err.message : 'Rebalance failed.');
                          }
                        }}
                        className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        title="Shift missed batches forward starting today"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Rebalance</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGoalRange(plan.id, true)}
                        aria-label={`Remove ${plan.title} goal`}
                        className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Unified Searchable Task Directory (All · Upcoming · Today · Overdue · Completed) */}
      <section className="surface-card bg-white dark:bg-[#0f1623] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2
              className="text-lg font-bold text-slate-900 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              All Tasks Directory
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Search and manage every upcoming, today, overdue, and completed task in one list.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, subjects, dates..."
                aria-label="Search all tasks"
                className="w-full sm:w-64 pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0b111d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filter tasks by subject"
              className="px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b111d] text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All Subjects</option>
              {allUsedSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div
          role="tablist"
          aria-label="Task status filter"
          className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-3"
        >
          {(
            [
              ['upcoming', `Upcoming (${counts.upcoming})`],
              ['today', `Today (${counts.today})`],
              ['overdue', `Overdue (${counts.overdue})`],
              ['completed', `Completed (${counts.completed})`],
              ['all', `All (${counts.all})`],
            ] as [TaskDirectoryTab, string][]
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              role="tab"
              aria-selected={directoryTab === tabKey}
              onClick={() => setDirectoryTab(tabKey)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                directoryTab === tabKey
                  ? 'btn-accent'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Task List */}
        {visibleTasks.length === 0 ? (
          <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {searchQuery.trim()
                ? `No tasks match "${searchQuery.trim()}"`
                : `No ${directoryTab === 'all' ? '' : directoryTab + ' '}tasks yet`}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Use Quick Task or Goal Auto-Fit above to schedule your study plan in seconds.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
            {visibleTasks.map((task) => {
              const isDone = task.status === 'Completed';
              const isOverdue = !isDone && task.date < todayDate;
              return (
                <div
                  key={task.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white dark:bg-[#0f1623] hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTask(task.id, { status: isDone ? 'Pending' : 'Completed' })
                      }
                      aria-label={isDone ? `Mark "${task.taskName}" pending` : `Complete "${task.taskName}"`}
                      className="mt-0.5 text-slate-400 hover:text-emerald-600 transition-colors cursor-pointer shrink-0"
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />
                      ) : (
                        <Circle className="w-4.5 h-4.5" />
                      )}
                    </button>

                    <div className="min-w-0 space-y-0.5">
                      <p
                        className={`text-sm font-semibold truncate ${
                          isDone
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {task.taskName}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {task.subject}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono tabular-nums inline-flex items-center gap-1 ${
                            isOverdue ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          {task.date === todayDate ? 'Today' : task.date}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTime12h(task.startTime)} – {formatTime12h(task.endTime)}
                        </span>
                        {task.notes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-xs">{task.notes}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                    {!isDone && task.date !== todayDate && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await onSmartPush(task.id, todayDate);
                            showToast('ok', `Moved "${task.taskName}" into Today's schedule.`);
                          } catch (err) {
                            showToast('err', err instanceof Error ? err.message : 'Could not move task.');
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <ArrowRight className="w-3 h-3" />
                        <span>Move to Today</span>
                      </button>
                    )}
                    {onJumpToDate && (
                      <button
                        type="button"
                        onClick={() => onJumpToDate(task.date)}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                        title="Open this date in Today view"
                      >
                        Open
                      </button>
                    )}
                    {!isDone && (
                      <button
                        type="button"
                        onClick={() => onUpdateTask(task.id, { status: 'Completed' })}
                        className="px-2 py-1 rounded-lg accent-soft-bg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>Done</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      aria-label={`Delete "${task.taskName}"`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
