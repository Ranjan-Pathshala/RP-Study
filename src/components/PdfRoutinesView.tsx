import React, { useMemo, useState } from 'react';
import {
  Check,
  FileText,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { PDF_ROUTINE_PRESETS } from '../data/pdfRoutines';
import { MasterRoutineSlot, PdfRoutinePreset, PdfRoutineTimeRow } from '../types/study';

interface PdfRoutinesViewProps {
  activePresetId: string | null;
  selectedDate: string;
  savedCaseRoutines?: Record<string, MasterRoutineSlot[]>;
  chronotype?: 'early-bird' | 'night-owl';
  customCases?: PdfRoutinePreset[];
  masterSlotsCount?: number;
  onApplyPreset: (
    caseId: string,
    includeBreaks: boolean,
    resetToDefault?: boolean
  ) => Promise<{
    appliedSlots: number;
    preservedCompletedToday?: number;
    restoredSavedRoutine?: boolean;
  }>;
  onFlipChronotype: (mode: 'early-bird' | 'night-owl') => Promise<string>;
  onCreateCustomCase?: (payload: {
    title: string;
    shortTitle?: string;
    targetSummary?: string;
    accentHex?: string;
    cloneFromCaseId?: string;
    fromCurrentRoutine?: boolean;
    rows?: Partial<PdfRoutineTimeRow>[];
  }) => Promise<PdfRoutinePreset>;
  onDeleteCustomCase?: (caseId: string) => Promise<void>;
}

interface DraftSlotRow {
  startTime: string;
  endTime: string;
  weekdaySubject: string;
  weekdayTask: string;
  saturdayTask: string;
}

const DEFAULT_DRAFT_ROWS: DraftSlotRow[] = [
  {
    startTime: '06:30',
    endTime: '08:00',
    weekdaySubject: 'English',
    weekdayTask: 'Vocab (Synonyms / Idioms / OWS) + Grammar Drill',
    saturdayTask: 'Weekly English Revision & Mock',
  },
  {
    startTime: '09:00',
    endTime: '11:00',
    weekdaySubject: 'Reasoning',
    weekdayTask: 'Topic-Wise PYQs + 50-Q Speed Set',
    saturdayTask: 'Sectional Reasoning Speed Test',
  },
  {
    startTime: '12:00',
    endTime: '13:30',
    weekdaySubject: 'GK & GS',
    weekdayTask: 'Static GK + Core GS + Current Affairs',
    saturdayTask: 'Weekly GK Checklist Revision',
  },
];

export const PdfRoutinesView: React.FC<PdfRoutinesViewProps> = ({
  activePresetId,
  selectedDate,
  savedCaseRoutines = {},
  chronotype = 'early-bird',
  customCases = [],
  masterSlotsCount = 0,
  onApplyPreset,
  onFlipChronotype,
  onCreateCustomCase,
  onDeleteCustomCase,
}) => {
  const allCases = useMemo(
    () => [...PDF_ROUTINE_PRESETS, ...customCases],
    [customCases]
  );

  const [selectedCaseId, setSelectedCaseId] = useState<string>(
    activePresetId || PDF_ROUTINE_PRESETS[0].id
  );
  const [includeBreaks, setIncludeBreaks] = useState(false);
  const [applying, setApplying] = useState(false);
  const [flipping, setFlipping] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Add New Case modal state
  const [showAddCaseModal, setShowAddCaseModal] = useState(false);
  const [caseSourceMode, setCaseSourceMode] = useState<'custom' | 'clone' | 'current'>('custom');
  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [newCaseTarget, setNewCaseTarget] = useState('');
  const [cloneFromId, setCloneFromId] = useState(PDF_ROUTINE_PRESETS[0].id);
  const [draftRows, setDraftRows] = useState<DraftSlotRow[]>(DEFAULT_DRAFT_ROWS);
  const [creatingCase, setCreatingCase] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const activePreset =
    allCases.find((p) => p.id === selectedCaseId) || PDF_ROUTINE_PRESETS[0];
  const hasSavedCustom = Boolean(savedCaseRoutines[activePreset.id]?.length);

  const handleApply = async (resetToDefault = false) => {
    setApplying(true);
    setStatusMessage(null);
    try {
      const res = await onApplyPreset(activePreset.id, includeBreaks, resetToDefault);
      const restoreNote = res.restoredSavedRoutine
        ? 'Restored your previously saved custom routine for this case.'
        : 'Loaded case routine slots.';
      const keptNote =
        res.preservedCompletedToday && res.preservedCompletedToday > 0
          ? ` Kept ${res.preservedCompletedToday} already-completed slot(s) today.`
          : '';
      setStatusMessage(
        `Switched to ${activePreset.shortTitle} for ${selectedDate}. ${restoreNote}${keptNote}`
      );
    } finally {
      setApplying(false);
    }
  };

  const handleFlip = async (mode: 'early-bird' | 'night-owl') => {
    setFlipping(true);
    setStatusMessage(null);
    try {
      const msg = await onFlipChronotype(mode);
      setStatusMessage(msg);
    } finally {
      setFlipping(false);
    }
  };

  const handleCreateCaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateCustomCase) return;
    setCreateError(null);
    const cleanTitle = newCaseTitle.trim();
    if (!cleanTitle) {
      setCreateError('Please enter a name for this case (e.g. SSC CGL Mains or Bihar Court).');
      return;
    }

    setCreatingCase(true);
    try {
      const created = await onCreateCustomCase({
        title: cleanTitle,
        shortTitle: cleanTitle,
        targetSummary: newCaseTarget.trim() || undefined,
        cloneFromCaseId: caseSourceMode === 'clone' ? cloneFromId : undefined,
        fromCurrentRoutine: caseSourceMode === 'current',
        rows:
          caseSourceMode === 'custom'
            ? draftRows
                .filter((r) => r.weekdaySubject.trim())
                .map((r) => ({
                  startTime: r.startTime,
                  endTime: r.endTime,
                  weekdaySubject: r.weekdaySubject.trim(),
                  weekdayTask: r.weekdayTask.trim() || r.weekdaySubject.trim(),
                  saturdaySubject: r.weekdaySubject.trim(),
                  saturdayTask: r.saturdayTask.trim() || `Weekly ${r.weekdaySubject.trim()} Mock`,
                  sundaySubject: 'Rest',
                  sundayTask: 'Holiday / Rest',
                  priority: 'Q1',
                }))
            : undefined,
      });
      setSelectedCaseId(created.id);
      setShowAddCaseModal(false);
      setNewCaseTitle('');
      setNewCaseTarget('');
      setDraftRows(DEFAULT_DRAFT_ROWS);
      setStatusMessage(
        `Added ${created.shortTitle}. Click "Apply ${created.shortTitle}" whenever you want to switch to it.`
      );
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create custom case.');
    } finally {
      setCreatingCase(false);
    }
  };

  const handleDeleteCustom = async (preset: PdfRoutinePreset) => {
    if (!onDeleteCustomCase) return;
    await onDeleteCustomCase(preset.id);
    if (selectedCaseId === preset.id) {
      setSelectedCaseId(PDF_ROUTINE_PRESETS[0].id);
    }
    setStatusMessage(`Deleted custom routine "${preset.shortTitle}".`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Routine Cases ({allCases.length})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>
              4 built-in PDF cases + add your own Case 5, Case 6+. Safe switching auto-saves custom edits and keeps all completed tasks, streaks &amp; mocks intact.
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              disabled={flipping}
              onClick={() => handleFlip('early-bird')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
                chronotype === 'early-bird'
                  ? 'accent-bg text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Early Bird (5:30 AM)</span>
            </button>
            <button
              type="button"
              disabled={flipping}
              onClick={() => handleFlip('night-owl')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
                chronotype === 'night-owl'
                  ? 'accent-bg text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Night Owl (9:00 AM)</span>
            </button>
          </div>
          {onCreateCustomCase && (
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setShowAddCaseModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg btn-accent whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add New Case</span>
            </button>
          )}
          <a
            href={`${import.meta.env.BASE_URL}assets/aistudio/master_steno_routine_and_gk_bundle_fefe1005.pdf`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>View PDF</span>
          </a>
        </div>
      </div>

      {/* Built-In + Custom Case Cards */}
      <div
        role="tablist"
        aria-label="Routine cases"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {allCases.map((preset) => {
          const isSelected = preset.id === activePreset.id;
          const isApplied = preset.id === activePresetId;
          const isSaved = Boolean(savedCaseRoutines[preset.id]?.length);
          return (
            <div
              key={preset.id}
              className={`relative rounded-xl border surface-card surface-card-hover transition-all ${
                isSelected
                  ? 'accent-ring accent-soft-bg'
                  : 'border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setSelectedCaseId(preset.id);
                  setStatusMessage(null);
                }}
                className="w-full text-left p-4 space-y-1 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pr-5">
                  <span className="font-mono font-semibold">
                    Case {String(preset.caseNumber).padStart(2, '0')}
                    {preset.isCustom ? ' · Custom' : ''}
                  </span>
                  <span className="flex items-center gap-1.5">
                    {isSaved && !isApplied && (
                      <span className="text-[10px] font-mono accent-text font-semibold">Saved</span>
                    )}
                    {isApplied && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Active
                      </span>
                    )}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug pr-4">
                  {preset.shortTitle.replace(/^Case \d+:\s*/i, '')}
                </p>
              </button>
              {preset.isCustom && onDeleteCustomCase && (
                <button
                  type="button"
                  onClick={() => handleDeleteCustom(preset)}
                  aria-label={`Delete ${preset.shortTitle}`}
                  title="Delete custom case"
                  className="absolute top-3 right-2.5 p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Action Bar */}
      <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {activePreset.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{activePreset.targetSummary}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeBreaks}
              onChange={(e) => setIncludeBreaks(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Include breaks</span>
          </label>
          {hasSavedCustom && (
            <button
              type="button"
              onClick={() => handleApply(true)}
              disabled={applying}
              className="px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleApply(false)}
            disabled={applying}
            className="px-4 py-2.5 rounded-lg btn-accent text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50 cursor-pointer"
          >
            <Zap className="w-4 h-4" />
            <span>
              {applying
                ? 'Applying...'
                : hasSavedCustom
                  ? `Switch to ${activePreset.shortTitle} (Saved)`
                  : `Apply ${activePreset.shortTitle}`}
            </span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Timetable */}
      <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Slot</th>
                <th className="py-3 px-4">Mon – Fri</th>
                <th className="py-3 px-4">Saturday</th>
                <th className="py-3 px-4">Sunday</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {activePreset.rows.map((row, idx) => (
                <tr
                  key={`${row.displaySlot}-${idx}`}
                  className={
                    row.isBreak
                      ? 'bg-slate-50/60 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors'
                  }
                >
                  <td className="py-3 px-4 font-mono text-xs font-medium tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                    {row.displaySlot}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900 dark:text-white text-xs">
                      {row.weekdaySubject}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {row.weekdayTask}
                    </p>
                    {row.altDays?.map((alt) => (
                      <p key={alt.days.join('-')} className="text-xs accent-text mt-1 font-medium">
                        {alt.days.map((d) => d.slice(0, 3)).join('/')}: {alt.task}
                      </p>
                    ))}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                    {row.saturdayTask}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                    {row.sundayTask}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Strategy Rules */}
      {activePreset.tips.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {activePreset.tips.map((tip) => (
            <div
              key={tip.title}
              className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1"
            >
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">{tip.title}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {tip.detail}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Add New Routine Case Modal */}
      {showAddCaseModal && onCreateCustomCase && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-case-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3
                  id="add-case-modal-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  Add New Routine Case (Case {allCases.length + 1})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Add extra exam scenarios alongside your 4 PDF cases so you can switch anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddCaseModal(false)}
                aria-label="Close add case dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setCaseSourceMode('custom')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  caseSourceMode === 'custom'
                    ? 'accent-ring accent-soft-bg'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Build Custom Slots
              </button>
              <button
                type="button"
                onClick={() => setCaseSourceMode('clone')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  caseSourceMode === 'clone'
                    ? 'accent-ring accent-soft-bg'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Clone Existing Case
              </button>
              <button
                type="button"
                disabled={masterSlotsCount === 0}
                onClick={() => setCaseSourceMode('current')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-40 ${
                  caseSourceMode === 'current'
                    ? 'accent-ring accent-soft-bg'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Save Master Routine ({masterSlotsCount})
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
              >
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateCaseSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-case-title"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Case Name
                  </label>
                  <input
                    id="new-case-title"
                    type="text"
                    required
                    value={newCaseTitle}
                    onChange={(e) => setNewCaseTitle(e.target.value)}
                    placeholder="e.g. SSC CGL Mains / Bihar Court"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-case-target"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Target Summary (Optional)
                  </label>
                  <input
                    id="new-case-target"
                    type="text"
                    value={newCaseTarget}
                    onChange={(e) => setNewCaseTarget(e.target.value)}
                    placeholder="e.g. 165+ CBT · Daily Vocab & Reasoning"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {caseSourceMode === 'clone' && (
                <div>
                  <label
                    htmlFor="clone-case-select"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Copy Slots From
                  </label>
                  <select
                    id="clone-case-select"
                    value={cloneFromId}
                    onChange={(e) => setCloneFromId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {allCases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortTitle}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {caseSourceMode === 'current' && (
                <p className="text-xs text-slate-600 dark:text-slate-300 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  Snapshots your current {masterSlotsCount} Master Routine slots into a reusable new Case card.
                </p>
              )}

              {caseSourceMode === 'custom' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Daily Time Slots ({draftRows.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftRows((prev) => [
                          ...prev,
                          {
                            startTime: '15:00',
                            endTime: '16:30',
                            weekdaySubject: 'Mock & Revision',
                            weekdayTask: 'Full Sectional Mock + Error Review',
                            saturdayTask: 'Weekly Benchmark Mock',
                          },
                        ])
                      }
                      className="text-xs font-semibold accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Slot</span>
                    </button>
                  </div>

                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {draftRows.map((row, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                      >
                        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                          <input
                            type="time"
                            aria-label={`Slot ${idx + 1} start time`}
                            value={row.startTime}
                            onChange={(e) =>
                              setDraftRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, startTime: e.target.value } : r))
                              )
                            }
                            className="sm:col-span-3 px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                          <input
                            type="time"
                            aria-label={`Slot ${idx + 1} end time`}
                            value={row.endTime}
                            onChange={(e) =>
                              setDraftRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, endTime: e.target.value } : r))
                              )
                            }
                            className="sm:col-span-3 px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                          <input
                            type="text"
                            aria-label={`Slot ${idx + 1} subject`}
                            value={row.weekdaySubject}
                            onChange={(e) =>
                              setDraftRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, weekdaySubject: e.target.value } : r
                                )
                              )
                            }
                            placeholder="Subject (e.g. English)"
                            className="col-span-2 sm:col-span-5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                          {draftRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setDraftRows((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label={`Remove slot ${idx + 1}`}
                              className="sm:col-span-1 p-1.5 text-slate-400 hover:text-rose-500 justify-self-end cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          aria-label={`Slot ${idx + 1} task`}
                          value={row.weekdayTask}
                          onChange={(e) =>
                            setDraftRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, weekdayTask: e.target.value } : r
                              )
                            )
                          }
                          placeholder="Mon–Fri Task / Study Goal"
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCaseModal(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCase}
                  className="px-4 py-2 text-xs font-semibold rounded-lg btn-accent disabled:opacity-50 cursor-pointer"
                >
                  {creatingCase ? 'Saving Case...' : `Save Case ${allCases.length + 1}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
