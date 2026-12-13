import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Printer,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  ALL_PYQ_SHIFTS,
  computePyqSummary,
  PDF_ASSETS,
  PYQ_EXAM_MATRIX,
  PYQ_PYCT_ITEMS,
  PYQ_PYST_ROWS,
  PYQ_SHIFTS_BY_PART,
  PyqPartId,
  PyqShiftItem,
  TESTBOOK_DIRECTORY,
  TESTBOOK_SECTION_GUIDE,
  TESTBOOK_YEAR_PRIORITY,
} from '../data/pyqCatalog';
import {
  DailyTask,
  PyqShiftProgress,
  PyqWeeklyLogEntry,
  StudyHubExtras,
} from '../types/study';

type PyqViewTab = PyqPartId | 'part5' | 'guide';

interface PyqTrackerViewProps {
  selectedDate: string;
  extras: StudyHubExtras;
  onUpdateExtras: (patch: Partial<StudyHubExtras>) => Promise<void>;
  onScheduleTask: (payload: Partial<DailyTask> & { autoSlot?: boolean }) => Promise<void>;
}

export const PyqTrackerView: React.FC<PyqTrackerViewProps> = ({
  selectedDate,
  extras,
  onUpdateExtras,
  onScheduleTask,
}) => {
  const [activeTab, setActiveTab] = useState<PyqViewTab>('steno');
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [showAllRows, setShowAllRows] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const progressMap = extras.pyqProgress || {};
  const pystMap = extras.pyqPystProgress || {};
  const pystAccuracy = extras.pyqPystAccuracy || {};
  const pyctMap = extras.pyqPyctProgress || {};
  const matrixMap = extras.pyqMatrixProgress || {};
  const weeklyLogs: PyqWeeklyLogEntry[] = useMemo(() => {
    const existing = extras.pyqWeeklyLogs || [];
    return Array.from({ length: 8 }, (_, idx) => {
      const week = idx + 1;
      const found = existing.find((r) => r.week === week);
      return (
        found || {
          week,
          target: '',
          english: '',
          reasoning: '',
          ga: '',
          total: '',
        }
      );
    });
  }, [extras.pyqWeeklyLogs]);

  const summary = useMemo(
    () => computePyqSummary(progressMap, pyctMap, pystMap),
    [progressMap, pyctMap, pystMap]
  );

  const partShifts = useMemo(() => {
    if (activeTab === 'part5' || activeTab === 'guide') return [];
    return PYQ_SHIFTS_BY_PART[activeTab] || [];
  }, [activeTab]);

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    partShifts.forEach((s) => yrs.add(s.year));
    return ['ALL', ...Array.from(yrs)];
  }, [partShifts]);

  const filteredShifts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return partShifts.filter((s) => {
      if (yearFilter !== 'ALL' && s.year !== yearFilter) return false;
      const p = progressMap[s.id];
      const isDone = Boolean(p?.full);
      if (statusFilter === 'pending' && isDone) return false;
      if (statusFilter === 'done' && !isDone) return false;
      if (q) {
        const hay = `${s.year} ${s.exam} ${s.examDate} ${s.shift}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [partShifts, yearFilter, statusFilter, searchQuery, progressMap]);

  const visibleShifts = showAllRows ? filteredShifts : filteredShifts.slice(0, 45);

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3600);
  };

  const toggleShiftField = async (
    shift: PyqShiftItem,
    field: 'english' | 'reasoning' | 'ga' | 'full'
  ) => {
    const cur: PyqShiftProgress = progressMap[shift.id] || {
      english: false,
      reasoning: false,
      ga: false,
      full: false,
    };
    const next: PyqShiftProgress = { ...cur };
    if (field === 'full') {
      const targetVal = !cur.full;
      next.full = targetVal;
      next.english = targetVal;
      next.reasoning = targetVal;
      next.ga = targetVal;
    } else {
      next[field] = !cur[field];
      next.full = Boolean(next.english && next.reasoning && next.ga);
    }
    await onUpdateExtras({
      pyqProgress: {
        ...progressMap,
        [shift.id]: next,
      },
    });
  };

  const updateShiftScore = async (shiftId: string, score: string) => {
    const cur: PyqShiftProgress = progressMap[shiftId] || {
      english: false,
      reasoning: false,
      ga: false,
      full: false,
    };
    await onUpdateExtras({
      pyqProgress: {
        ...progressMap,
        [shiftId]: { ...cur, score: score.slice(0, 12) },
      },
    });
  };

  const handleScheduleShift = async (
    shift: PyqShiftItem,
    section: 'full' | 'english' | 'reasoning' | 'ga'
  ) => {
    const key = `${shift.id}-${section}`;
    setBusyId(key);
    try {
      const secLabel =
        section === 'full'
          ? shift.fullLabel
          : section === 'english'
            ? 'English PYQ'
            : section === 'reasoning'
              ? 'Reasoning PYQ'
              : 'GA PYQ';
      const subject =
        section === 'english'
          ? 'English'
          : section === 'reasoning'
            ? 'Reasoning'
            : section === 'ga'
              ? 'GK & GS'
              : 'PYQ Mock CBT';
      const durationMins = section === 'full' ? 120 : section === 'english' ? 60 : 35;
      const startTime = section === 'full' ? '13:45' : '16:00';
      const endMins =
        (section === 'full' ? 13 * 60 + 45 : 16 * 60) + durationMins;
      const endTime = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;

      await onScheduleTask({
        date: selectedDate,
        startTime,
        endTime,
        autoSlot: true,
        subject,
        taskName: `${shift.exam} · ${shift.examDate} ${shift.shift} (${secLabel})`,
        priority: 'Q1',
        status: 'Pending',
        notes: 'Scheduled from PYQ Test Tracker — marking Completed will auto-tick this test.',
        linkedTracker: {
          kind: 'pyq-shift',
          id: shift.id,
          section,
          label: `${shift.examDate} ${shift.shift} (${secLabel})`,
        },
      });
      notify(
        `Added ${shift.examDate} ${shift.shift} (${secLabel}) to ${selectedDate}. Complete it in Today to auto-tick here!`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to schedule PYQ test.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSchedulePyct = async (id: string, subject: string, title: string) => {
    setBusyId(id);
    try {
      await onScheduleTask({
        date: selectedDate,
        startTime: '17:00',
        endTime: '17:45',
        autoSlot: true,
        subject: subject === 'General Awareness' ? 'GK & GS' : subject,
        taskName: `PYCT Chapter Test: ${title}`,
        priority: 'Q2',
        status: 'Pending',
        notes: 'Scheduled from Chapter-Wise PYCT Checklist — marking Completed auto-ticks it.',
        linkedTracker: {
          kind: 'pyq-pyct',
          id,
          label: title,
        },
      });
      notify(`Scheduled PYCT "${title}" on ${selectedDate}. Complete it to auto-tick!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not schedule chapter test.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSchedulePyst = async (
    secId: 'english' | 'reasoning' | 'ga',
    batch: string,
    sectionName: string
  ) => {
    const key = `${secId}:${batch}`;
    setBusyId(key);
    try {
      const subject = secId === 'english' ? 'English' : secId === 'reasoning' ? 'Reasoning' : 'GK & GS';
      await onScheduleTask({
        date: selectedDate,
        startTime: '16:00',
        endTime: '16:45',
        autoSlot: true,
        subject,
        taskName: `PYST Sectional Batch ${batch} — ${sectionName}`,
        priority: 'Q1',
        status: 'Pending',
        notes: 'Scheduled from Sectional PYST Tracker — marking Completed auto-ticks batch.',
        linkedTracker: {
          kind: 'pyq-pyst',
          id: key,
          label: `${subject} PYST ${batch}`,
        },
      });
      notify(`Scheduled ${subject} PYST Batch ${batch} on ${selectedDate}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not schedule PYST batch.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateWeeklyLog = async (
    week: number,
    field: keyof PyqWeeklyLogEntry,
    value: string
  ) => {
    const nextLogs = weeklyLogs.map((row) =>
      row.week === week ? { ...row, [field]: value.slice(0, 80) } : row
    );
    await onUpdateExtras({ pyqWeeklyLogs: nextLogs });
  };

  const tabItems: { id: PyqViewTab; label: string; count?: string }[] = [
    { id: 'steno', label: 'SSC Steno Shifts', count: `${summary.stenoDone}/${summary.stenoTotal}` },
    { id: 'cgl', label: 'SSC CGL', count: String(PYQ_SHIFTS_BY_PART.cgl.length) },
    { id: 'chsl', label: 'SSC CHSL', count: String(PYQ_SHIFTS_BY_PART.chsl.length) },
    { id: 'other', label: 'CPO / Sel / MTS', count: String(PYQ_SHIFTS_BY_PART.other.length) },
    { id: 'part5', label: 'Sectional & Chapter Tests', count: `${summary.pyctDone}/${summary.pyctTotal}` },
    { id: 'guide', label: 'Testbook PYQ Guide' },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Direct PDF Links */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            PYQ Shift &amp; Test Checklist
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Schedule any paper into Today — marking it Completed in Today automatically ticks it here (2016–2026).
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <a
            href={PDF_ASSETS.pyqChecklist}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 accent-text" />
            <span>Checklist PDF</span>
            <ExternalLink className="w-3 h-3 opacity-60" />
          </a>
          <a
            href={PDF_ASSETS.testbookGuide}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
            <span>Testbook Guide PDF</span>
            <ExternalLink className="w-3 h-3 opacity-60" />
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Auto-Tick Info Strip + Live KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Steno Full CBT</p>
          <p className="text-xl font-bold font-mono tabular-nums accent-text mt-0.5">
            {summary.stenoDone}/{summary.stenoTotal}
          </p>
          <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
            <div
              className="h-full accent-bg rounded-full transition-all"
              style={{ width: `${Math.round((summary.stenoDone / Math.max(1, summary.stenoTotal)) * 100)}%` }}
            />
          </div>
        </div>
        <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">All Shifts Done</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {summary.totalFullDone}/{ALL_PYQ_SHIFTS.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{summary.totalSectionTicks} section ticks</p>
        </div>
        <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">PYCT Chapters</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {summary.pyctDone}/{summary.pyctTotal}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Eng · Reas · GA topics</p>
        </div>
        <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">PYST Batches</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {summary.pystDone}/{summary.pystTotal}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">10 tests per batch</p>
        </div>
      </div>

      <div className="no-print rounded-xl border accent-ring accent-soft-bg px-4 py-2.5 flex items-center gap-2 text-xs">
        <Sparkles className="w-4 h-4 shrink-0" />
        <span>
          <strong>Auto-Tick Sync:</strong> Click <strong>+ Today</strong> on any shift, section, or chapter below — when you mark that task <strong>Completed</strong> in Today, its checkbox automatically ticks here!
        </span>
      </div>

      {toastMsg && (
        <div
          role="status"
          className="no-print rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Part Navigation Tabs */}
      <div className="no-print flex flex-wrap gap-1.5">
        {tabItems.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setYearFilter('ALL');
                setSearchQuery('');
                setShowAllRows(false);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                active
                  ? 'btn-accent shadow-xs'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count && (
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* PARTS 1 - 4: SHIFT-WISE INTERACTIVE TABLE */}
      {activeTab !== 'part5' && activeTab !== 'guide' && (
        <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {/* Filter Bar */}
          <div className="no-print p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search date (e.g. 09 Sep 2026), shift, or exam..."
                aria-label="Search PYQ shifts"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                aria-label="Filter by exam year"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr === 'ALL' ? 'All Years' : yr}
                  </option>
                ))}
              </select>
              {(['all', 'pending', 'done'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    statusFilter === st
                      ? 'accent-soft-bg accent-ring'
                      : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st}
                </button>
              ))}
              <span className="text-[11px] font-mono text-slate-500 ml-1">
                {filteredShifts.length} shifts
              </span>
            </div>
          </div>

          {/* Responsive Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3">Date &amp; Shift</th>
                  <th className="py-2.5 px-2 text-center">Eng</th>
                  <th className="py-2.5 px-2 text-center">Reas</th>
                  <th className="py-2.5 px-2 text-center">GA</th>
                  {activeTab !== 'steno' && (
                    <th className="py-2.5 px-2 text-center">Quant</th>
                  )}
                  <th className="py-2.5 px-2 text-center">
                    {activeTab === 'steno' ? 'Full CBT' : 'All 3'}
                  </th>
                  <th className="py-2.5 px-2 w-24">Score</th>
                  <th className="no-print py-2.5 px-3 text-right">Schedule</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleShifts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No matching shifts found.
                    </td>
                  </tr>
                ) : (
                  visibleShifts.map((shift) => {
                    const p = progressMap[shift.id] || {
                      english: false,
                      reasoning: false,
                      ga: false,
                      full: false,
                      score: '',
                    };
                    return (
                      <tr
                        key={shift.id}
                        className={
                          p.full
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                        }
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {shift.examDate} · <span className="accent-text">{shift.shift}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {shift.exam} ({shift.year})
                          </div>
                        </td>

                        {(['english', 'reasoning', 'ga'] as const).map((field) => {
                          const checked = Boolean(p[field]);
                          return (
                            <td key={field} className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => toggleShiftField(shift, field)}
                                aria-label={`Mark ${shift.examDate} ${shift.shift} ${field} ${checked ? 'pending' : 'completed'}`}
                                aria-pressed={checked}
                                className={`w-6 h-6 rounded-md border inline-flex items-center justify-center transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-transparent hover:border-indigo-400'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          );
                        })}

                        {activeTab !== 'steno' && (
                          <td className="py-2 px-2 text-center">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 font-mono text-[10px] font-bold">
                              SKIP
                            </span>
                          </td>
                        )}

                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => toggleShiftField(shift, 'full')}
                            aria-label={`Mark ${shift.examDate} ${shift.shift} ${shift.fullLabel} ${p.full ? 'pending' : 'completed'}`}
                            aria-pressed={Boolean(p.full)}
                            className={`w-6 h-6 rounded-md border inline-flex items-center justify-center transition-colors cursor-pointer ${
                              p.full
                                ? 'accent-bg border-transparent text-white'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-transparent hover:border-indigo-400'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </td>

                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={p.score || ''}
                            onChange={(e) => updateShiftScore(shift.id, e.target.value)}
                            placeholder={activeTab === 'steno' ? '/200' : 'Score'}
                            aria-label={`Score for ${shift.examDate} ${shift.shift}`}
                            className="w-20 px-2 py-1 text-[11px] font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                        </td>

                        <td className="no-print py-2 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyId === `${shift.id}-full`}
                              onClick={() => handleScheduleShift(shift, 'full')}
                              className="px-2 py-1 rounded-md btn-accent text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                              title={`Add ${shift.examDate} ${shift.shift} to ${selectedDate}`}
                            >
                              <CalendarPlus className="w-3 h-3" />
                              <span>+ Today</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === `${shift.id}-english`}
                              onClick={() => handleScheduleShift(shift, 'english')}
                              className="px-1.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Schedule English section only"
                            >
                              +Eng
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredShifts.length > 45 && !showAllRows && (
            <div className="no-print p-3 text-center border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAllRows(true)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Show All {filteredShifts.length} Shifts
              </button>
            </div>
          )}
        </div>
      )}

      {/* PART 5: EXAM MATRIX, SECTIONAL PYST, 24 CHAPTER-WISE PYCT & 8-WEEK MOCK LOG */}
      {activeTab === 'part5' && (
        <div className="space-y-5">
          {/* 5A. Sectional PYST */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              SSC Stenographer Sectional PYST (10 Tests per Batch)
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {PYQ_PYST_ROWS.map((row) => (
                <div
                  key={row.id}
                  className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{row.sectionName}</p>
                    <p className="text-[11px] text-slate-500">{row.totalLabel} on Testbook</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.batches.map((batch) => {
                      const key = `${row.id}:${batch}`;
                      const checked = Boolean(pystMap[key]);
                      return (
                        <div key={key} className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateExtras({
                                pyqPystProgress: { ...pystMap, [key]: !checked },
                              })
                            }
                            aria-pressed={checked}
                            className={`px-2 py-1 text-[11px] font-mono font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              checked
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                            <span>{batch}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSchedulePyst(row.id, batch, row.sectionName)}
                            title={`Schedule ${row.sectionName} batch ${batch} on ${selectedDate}`}
                            aria-label={`Schedule ${row.sectionName} batch ${batch}`}
                            className="no-print px-1.5 py-1 bg-slate-50 dark:bg-slate-900 text-[10px] text-slate-500 hover:accent-text border-l border-slate-200 dark:border-slate-700 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      );
                    })}
                    <input
                      type="text"
                      value={pystAccuracy[row.id] || ''}
                      onChange={(e) =>
                        onUpdateExtras({
                          pyqPystAccuracy: {
                            ...pystAccuracy,
                            [row.id]: e.target.value.slice(0, 10),
                          },
                        })
                      }
                      placeholder="Acc %"
                      aria-label={`Average accuracy for ${row.sectionName}`}
                      className="w-16 px-2 py-1 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 5B. Chapter-Wise PYCT (24 Chapters) */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Testbook Chapter-Wise PYCT Checklist ({summary.pyctDone}/{summary.pyctTotal})
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['English', 'Reasoning', 'General Awareness'] as const).map((subj) => (
                <div
                  key={subj}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 bg-slate-50/50 dark:bg-slate-950/40"
                >
                  <h3 className="text-xs font-bold uppercase tracking-wider accent-text">
                    {subj}
                  </h3>
                  <div className="space-y-2">
                    {PYQ_PYCT_ITEMS.filter((c) => c.subject === subj).map((item) => {
                      const done = Boolean(pyctMap[item.id]);
                      return (
                        <div
                          key={item.id}
                          className="flex items-start justify-between gap-2 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateExtras({
                                pyqPyctProgress: { ...pyctMap, [item.id]: !done },
                              })
                            }
                            aria-pressed={done}
                            className="flex items-start gap-2 text-left cursor-pointer flex-1 min-w-0"
                          >
                            <span
                              className={`mt-0.5 w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                                done
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-transparent'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                            </span>
                            <span
                              className={
                                done
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-800 dark:text-slate-200 font-medium'
                              }
                            >
                              {item.title}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleSchedulePyct(item.id, item.subject, item.title)}
                            className="no-print px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:accent-soft-bg shrink-0 cursor-pointer"
                            title={`Schedule "${item.title}" on ${selectedDate}`}
                          >
                            + Today
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 5C. Exam-Wise Master Matrix */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Exam-Wise Master Matrix (CPO Paper-2, CHSL Tier-2, GD, Delhi Police, JE/JHT)
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2 pr-3">Exam &amp; Relevance</th>
                  <th className="py-2 px-2">English PYQs</th>
                  <th className="py-2 px-2">Reasoning PYQs</th>
                  <th className="py-2 px-2">GA PYQs</th>
                  <th className="py-2 pl-2">Quant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {PYQ_EXAM_MATRIX.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{row.exam}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.relevance} · {row.years}
                      </p>
                    </td>
                    {(
                      [
                        { key: 'eng', tags: row.englishTags },
                        { key: 'reas', tags: row.reasoningTags },
                        { key: 'ga', tags: row.gaTags },
                      ] as const
                    ).map((col) => (
                      <td key={col.key} className="py-2 px-2">
                        {col.tags.length === 0 ? (
                          <span className="text-slate-400 text-[11px]">N/A</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {col.tags.map((tag) => {
                              const k = `${row.id}:${col.key}:${tag}`;
                              const checked = Boolean(matrixMap[k]);
                              return (
                                <button
                                  key={k}
                                  type="button"
                                  onClick={() =>
                                    onUpdateExtras({
                                      pyqMatrixProgress: { ...matrixMap, [k]: !checked },
                                    })
                                  }
                                  aria-pressed={checked}
                                  className={`px-2 py-0.5 rounded text-[11px] font-mono border inline-flex items-center gap-1 cursor-pointer ${
                                    checked
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {checked && <Check className="w-2.5 h-2.5" />}
                                  <span>{tag}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    ))}
                    <td className="py-2 pl-2">
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                          row.quantLabel === 'SKIP'
                            ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.quantLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 5D. 8-Week Full PYQ Mock Score Log */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Weekly Revision &amp; Full PYQ Mock Score Log (Target: 155+ / 200)
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2 pr-2 w-16">Week</th>
                  <th className="py-2 px-2">Target PYQ Shift / Batch</th>
                  <th className="py-2 px-1 w-20">Eng (/100)</th>
                  <th className="py-2 px-1 w-20">Reas (/50)</th>
                  <th className="py-2 px-1 w-20">GA (/50)</th>
                  <th className="py-2 pl-1 w-20">Total (/200)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {weeklyLogs.map((row) => (
                  <tr key={row.week}>
                    <td className="py-1.5 pr-2 font-mono font-semibold text-slate-600 dark:text-slate-300">
                      Week {row.week}
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        value={row.target}
                        onChange={(e) => handleUpdateWeeklyLog(row.week, 'target', e.target.value)}
                        placeholder="e.g. Steno 2025 Aug Shifts"
                        aria-label={`Week ${row.week} target PYQ shift`}
                        className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </td>
                    {(['english', 'reasoning', 'ga', 'total'] as const).map((col) => (
                      <td key={col} className="py-1.5 px-1">
                        <input
                          value={row[col]}
                          onChange={(e) => handleUpdateWeeklyLog(row.week, col, e.target.value)}
                          aria-label={`Week ${row.week} ${col} score`}
                          className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TESTBOOK SECTION-WISE PYQ GUIDE */}
      {activeTab === 'guide' && (
        <div className="space-y-5">
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              1. Master Directory of SSC PYQ Repositories on Testbook
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2 pr-3">SSC Exam Category</th>
                  <th className="py-2 px-2">Available Papers</th>
                  <th className="py-2 px-2">Steno Utility</th>
                  <th className="py-2 pl-2">Recommended Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {TESTBOOK_DIRECTORY.map((row) => (
                  <tr key={row.exam}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{row.exam}</p>
                      <p className="text-[11px] text-slate-500">{row.sections}</p>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {row.availablePapers}
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          row.utility === 'Essential' || row.utility.startsWith('High')
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : row.utility === 'Moderate'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {row.utility}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-slate-700 dark:text-slate-300">{row.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {TESTBOOK_SECTION_GUIDE.map((sec) => (
              <div
                key={sec.title}
                className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
              >
                <h3 className="text-xs font-bold accent-text">{sec.title}</h3>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{sec.goal}</p>
                <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-400 list-disc pl-4">
                  {sec.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              3. Year-Wise SSC Stenographer PYQ Priority Order
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {TESTBOOK_YEAR_PRIORITY.map((item) => (
                <div
                  key={item.year}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="sm:w-52 shrink-0">
                    <p className="font-bold text-slate-900 dark:text-white">{item.year}</p>
                    <p className="text-[11px] text-slate-500">{item.shifts}</p>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 flex-1">{item.priority}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
