import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  BookOpenCheck,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  Flame,
  Moon,
  Pin,
  Plus,
  Printer,
  Search,
  Share2,
  Snowflake,
  Sparkles,
  Sun,
  Target,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  DailyReflection,
  DailyTask,
  DayOfWeek,
  ExamFormEntry,
  ExamItem,
  Flashcard,
  HolidayDateItem,
  MasterRoutineSlot,
  MilestoneItem,
  MockExamTemplateId,
  StudyHubExtras,
  SyllabusCustomTopic,
  TaskStatus,
  WrongQuestionSnippet,
} from '../types/study';
import {
  computeAnalytics,
  DAYS_OF_WEEK,
  formatTime12h,
  getLocalDateISO,
  normalizeSafeUrl,
  timeToMinutes,
} from '../utils/routineEngine';
import {
  build90DayHeatmap,
  computeExamFormAlerts,
  computeMonthlyConsistencyCard,
  computePracticeSplit,
  computePreExamTaper,
  computeSleepCorrelation,
  computeSyllabusProgress,
  computeWeeklySubjectHours,
  computeWeeklySummary,
  computeWeeklyWeakSubject,
  EXAM_BAG_ITEMS,
  MOCK_EXAM_TEMPLATES,
  parseFlashcardsCsv,
} from '../utils/studyToolkit';

// --- Master Routine View ---
export const MasterRoutineView: React.FC<{
  slots: MasterRoutineSlot[];
  chronotype?: 'early-bird' | 'night-owl';
  sharedRoutineCode?: string;
  onAddSlot: (payload: Partial<MasterRoutineSlot>) => Promise<void>;
  onDeleteSlot: (id: string) => Promise<void>;
  onOpenPresets: () => void;
  onFlipChronotype?: (mode: 'early-bird' | 'night-owl') => Promise<string>;
  onPublishShare?: () => Promise<string | void>;
}> = ({
  slots,
  chronotype = 'early-bird',
  sharedRoutineCode = '',
  onAddSlot,
  onDeleteSlot,
  onOpenPresets,
  onFlipChronotype,
  onPublishShare,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>('Monday');
  const [startTime, setStartTime] = useState('06:15');
  const [endTime, setEndTime] = useState('07:15');
  const [subject, setSubject] = useState('');
  const [defaultTask, setDefaultTask] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [localShareCode, setLocalShareCode] = useState(sharedRoutineCode);

  const effectiveShareCode = localShareCode || sharedRoutineCode;
  const shareUrl =
    effectiveShareCode && typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?routine=${encodeURIComponent(effectiveShareCode)}`
      : '';

  const handlePublishClick = async () => {
    if (!onPublishShare) return;
    setShareBusy(true);
    setError(null);
    try {
      const code = await onPublishShare();
      if (typeof code === 'string' && code) setLocalShareCode(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish routine share link.');
    } finally {
      setShareBusy(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2200);
    } catch {
      // Fallback ignored
    }
  };

  const grouped = useMemo(() => {
    const map: Record<DayOfWeek, MasterRoutineSlot[]> = {
      Monday: [],
      Tuesday: [],
      Wednesday: [],
      Thursday: [],
      Friday: [],
      Saturday: [],
      Sunday: [],
    };
    slots.forEach((s) => {
      if (map[s.dayOfWeek]) map[s.dayOfWeek].push(s);
    });
    DAYS_OF_WEEK.forEach((d) => {
      map[d].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    });
    return map;
  }, [slots]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await onAddSlot({ dayOfWeek, startTime, endTime, subject, defaultTask });
      setShowModal(false);
      setSubject('');
      setDefaultTask('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save routine slot.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Master Routine
        </h1>
        <div className="flex flex-wrap items-center gap-2 no-print">
          {onFlipChronotype && (
            <button
              type="button"
              onClick={() =>
                onFlipChronotype(chronotype === 'early-bird' ? 'night-owl' : 'early-bird')
              }
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {chronotype === 'early-bird' ? (
                <Moon className="w-3.5 h-3.5" />
              ) : (
                <Sun className="w-3.5 h-3.5" />
              )}
              <span>{chronotype === 'early-bird' ? 'Flip to Night Owl' : 'Flip to Early Bird'}</span>
            </button>
          )}
          {onPublishShare && slots.length > 0 && (
            <button
              type="button"
              disabled={shareBusy}
              onClick={handlePublishClick}
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{shareBusy ? 'Publishing...' : shareUrl ? 'Update Share Link' : 'Share Link'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print A4 Wall-Chart</span>
          </button>
          <button
            type="button"
            onClick={onOpenPresets}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap transition-colors cursor-pointer"
          >
            PDF Presets
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowModal(true);
            }}
            className="btn-accent px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Slot</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {shareUrl && (
        <div className="no-print surface-card rounded-xl border accent-ring accent-soft-bg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5 accent-text" />
              <span>Public Read-Only Routine Link ({effectiveShareCode})</span>
            </p>
            <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate mt-0.5">
              {shareUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyShareUrl}
            className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{shareCopied ? 'Copied!' : 'Copy Share Link'}</span>
          </button>
        </div>
      )}

      {slots.length === 0 ? (
        <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">No weekly slots yet.</p>
          <button
            type="button"
            onClick={onOpenPresets}
            className="btn-accent px-4 py-2 text-sm font-semibold rounded-lg"
          >
            Load PDF Routine
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {DAYS_OF_WEEK.map((day) => {
            const list = grouped[day];
            if (list.length === 0) return null;
            return (
              <div
                key={day}
                className="surface-card surface-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{day}</h2>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {list.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {list.map((slot) => (
                    <div
                      key={slot.id}
                      className="py-2 flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono tabular-nums accent-text font-medium">
                          {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                        </p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {slot.subject}
                        </p>
                        {slot.defaultTask && slot.defaultTask !== slot.subject && (
                          <p className="text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {slot.defaultTask}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteSlot(slot.id)}
                        aria-label={`Remove ${slot.subject} on ${day}`}
                        className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-master-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 id="add-master-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Add Master Routine Slot
            </h3>
            {error && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="m-day" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Day of Week
                </label>
                <select
                  id="m-day"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  {DAYS_OF_WEEK.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="m-start" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Start Time
                  </label>
                  <input
                    id="m-start"
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="m-end" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    End Time
                  </label>
                  <input
                    id="m-end"
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="m-subject" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Subject
                </label>
                <input
                  id="m-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Shorthand Session 1"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="m-default-task" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Default Task Description
                </label>
                <input
                  id="m-default-task"
                  type="text"
                  value={defaultTask}
                  onChange={(e) => setDefaultTask(e.target.value)}
                  placeholder="e.g., Two 5-min unseen dictations"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-accent px-4 py-2 text-sm font-semibold rounded-lg"
                >
                  Save Slot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Flashcards View (with SM-2 Spaced Repetition + Bulk CSV Import) ---
export const FlashcardsView: React.FC<{
  flashcards: Flashcard[];
  todayDate: string;
  onAddFlashcard: (payload: { question: string; answer: string; subject: string }) => Promise<void>;
  onReviewFlashcard: (id: string, quality: 0 | 2 | 4 | 5) => Promise<void>;
  onBulkImportFlashcards: (
    cards: { question: string; answer: string; subject: string }[]
  ) => Promise<number>;
  onDeleteFlashcard: (id: string) => Promise<void>;
}> = ({
  flashcards,
  todayDate,
  onAddFlashcard,
  onReviewFlashcard,
  onBulkImportFlashcards,
  onDeleteFlashcard,
}) => {
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [deckFilter, setDeckFilter] = useState<'all' | 'due'>('all');
  const [showModal, setShowModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [subject, setSubject] = useState('Static GK / Shorthand');
  const [csvText, setCsvText] = useState('');
  const [csvSubject, setCsvSubject] = useState('Blackbook Vocab');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const dueCards = useMemo(
    () => flashcards.filter((fc) => !fc.nextReviewDate || fc.nextReviewDate <= todayDate),
    [flashcards, todayDate]
  );

  const visibleCards = deckFilter === 'due' ? dueCards : flashcards;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !answer.trim()) return;
    try {
      await onAddFlashcard({
        question: question.trim(),
        answer: answer.trim(),
        subject: subject.trim() || 'General',
      });
      setQuestion('');
      setAnswer('');
      setShowModal(false);
      setStatusMsg('Flashcard added to deck.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to add flashcard.');
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFlashcardsCsv(csvText, csvSubject);
    if (parsed.length === 0) {
      setStatusMsg('No valid rows found. Use format: Question, Answer, Subject (one per line).');
      return;
    }
    try {
      const added = await onBulkImportFlashcards(parsed);
      setCsvText('');
      setShowCsvModal(false);
      setStatusMsg(`Imported ${added} flashcard(s) into your SM-2 revision deck.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to import flashcards.');
    }
  };

  const handleRate = async (fc: Flashcard, quality: 0 | 2 | 4 | 5) => {
    await onReviewFlashcard(fc.id, quality);
    setFlippedIds((prev) => ({ ...prev, [fc.id]: false }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Flashcards (SM-2)
          </h1>
          <p className="text-xs font-mono text-slate-500 mt-0.5">
            {dueCards.length} due today · {flashcards.length} total cards
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setDeckFilter('all')}
              className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                deckFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All ({flashcards.length})
            </button>
            <button
              type="button"
              onClick={() => setDeckFilter('due')}
              className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                deckFilter === 'due'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Due Today ({dueCards.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Pocket Cards</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className="no-print px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="no-print btn-accent px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Card</span>
          </button>
        </div>
      </div>

      {/* Cut-out Print-only Pocket Revision Card Sheet */}
      <div className="hidden print:grid print:grid-cols-2 print:gap-3">
        {visibleCards.map((fc) => (
          <div key={`print-${fc.id}`} className="border-2 border-dashed border-slate-400 p-3 rounded-lg break-inside-avoid">
            <p className="text-[10px] font-mono uppercase text-slate-500">{fc.subject || 'Revision'}</p>
            <p className="text-xs font-bold text-slate-900 mt-1">Q: {fc.question}</p>
            <p className="text-xs text-slate-700 mt-2 pt-1 border-t border-slate-200">A: {fc.answer}</p>
          </div>
        ))}
      </div>

      {/* 1-Line Quick Add Flashcard Strip (Minimal Data Entry) */}
      <form
        onSubmit={handleSubmit}
        className="no-print surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Quick Question / Term (e.g. Article 21)"
          aria-label="Quick flashcard question"
          className="sm:col-span-5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <input
          type="text"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Short Answer (e.g. Right to Life & Personal Liberty)"
          aria-label="Quick flashcard answer"
          className="sm:col-span-5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <button
          type="submit"
          disabled={!question.trim() || !answer.trim()}
          className="sm:col-span-2 btn-accent px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-45 cursor-pointer"
        >
          + Quick Card
        </button>
      </form>

      {statusMsg && (
        <div
          role="status"
          className="no-print p-3 rounded-xl accent-soft-bg border accent-ring text-xs font-medium flex items-center justify-between"
        >
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {visibleCards.length === 0 ? (
        <div className="no-print surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
          {deckFilter === 'due' ? 'All due cards reviewed for today!' : 'No flashcards yet.'}
        </div>
      ) : (
        <div className="no-print grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleCards.map((fc) => {
            const flipped = Boolean(flippedIds[fc.id]);
            const isDue = !fc.nextReviewDate || fc.nextReviewDate <= todayDate;
            return (
              <div key={fc.id} className="space-y-2">
                <button
                  type="button"
                  onClick={() => setFlippedIds((prev) => ({ ...prev, [fc.id]: !prev[fc.id] }))}
                  className="w-full h-48 text-left perspective-1000 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 rounded-xl cursor-pointer"
                >
                  <div
                    className={`relative w-full h-full transition-transform duration-500 transform-style-3d ${
                      flipped ? 'rotate-y-180' : ''
                    }`}
                  >
                    <div className="surface-card surface-card-hover absolute inset-0 backface-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold accent-text truncate">
                          {fc.subject || 'Revision'}
                        </span>
                        <span
                          className={`font-mono text-[11px] shrink-0 ${
                            isDue ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {fc.nextReviewDate ? `Next: ${fc.nextReviewDate}` : 'Due now'}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-4">
                        {fc.question}
                      </p>
                      <span className="text-xs text-slate-400">Tap to flip &amp; rate recall</span>
                    </div>
                    <div className="absolute inset-0 backface-hidden rotate-y-180 accent-bg text-white rounded-xl p-5 flex flex-col justify-between shadow-md">
                      <span className="text-xs font-medium text-white/80">Answer</span>
                      <p className="text-sm font-medium overflow-y-auto">{fc.answer}</p>
                      <span className="text-xs text-white/80">Rate below to schedule next review</span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center justify-between gap-1.5">
                  {flipped ? (
                    <div className="grid grid-cols-4 gap-1 flex-1">
                      {(
                        [
                          [0, 'Again', 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900'],
                          [2, 'Hard', 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900'],
                          [4, 'Good', 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'],
                          [5, 'Easy', 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-900'],
                        ] as const
                      ).map(([q, lbl, cls]) => (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() => handleRate(fc, q)}
                          className={`py-1 text-[11px] font-semibold rounded border cursor-pointer ${cls}`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] font-mono text-slate-400">
                      {fc.intervalDays ? `Interval: ${fc.intervalDays}d` : 'New card'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteFlashcard(fc.id)}
                    aria-label={`Delete flashcard ${fc.question}`}
                    className="text-xs text-slate-400 hover:text-red-600 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-fc-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 id="add-fc-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Add Flashcard
            </h3>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="fc-subj" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Subject
                </label>
                <input
                  id="fc-subj"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="fc-q" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Question
                </label>
                <textarea
                  id="fc-q"
                  required
                  rows={2}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="fc-a" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Answer
                </label>
                <textarea
                  id="fc-a"
                  required
                  rows={3}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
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
                  className="btn-accent px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Save Card
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCsvModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="csv-fc-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 id="csv-fc-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Bulk CSV / Anki Deck Import
            </h3>
            <p className="text-xs text-slate-500">
              Paste comma, semicolon, or tab-separated lines: <code className="font-mono">Question, Answer, Subject</code>
            </p>
            <form onSubmit={handleCsvImport} className="space-y-3">
              <input
                type="text"
                value={csvSubject}
                onChange={(e) => setCsvSubject(e.target.value)}
                placeholder="Default subject (if 3rd column omitted)"
                aria-label="Default Subject"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <textarea
                rows={6}
                required
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={'Abate, To reduce or lessen, Blackbook Vocab\nArticle 32, Constitutional Remedies (Writs), Polity'}
                aria-label="CSV Flashcards Input"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCsvModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-accent px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Import Cards
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Combined Revision Deck View (SM-2 Flashcards + Wrong-Question Rule Vault) ---
export type RevisionDeckSubTab = 'cards' | 'vault';

export const RevisionDeckView: React.FC<{
  flashcards: Flashcard[];
  snippets: WrongQuestionSnippet[];
  todayDate: string;
  activeSubTab: RevisionDeckSubTab;
  onChangeSubTab: (tab: RevisionDeckSubTab) => void;
  onAddFlashcard: (payload: { question: string; answer: string; subject: string }) => Promise<void>;
  onReviewFlashcard: (id: string, quality: 0 | 2 | 4 | 5) => Promise<void>;
  onBulkImportFlashcards: (
    cards: { question: string; answer: string; subject: string }[]
  ) => Promise<number>;
  onDeleteFlashcard: (id: string) => Promise<void>;
  onUpdateSnippets: (next: WrongQuestionSnippet[]) => Promise<void>;
}> = ({
  flashcards,
  snippets,
  todayDate,
  activeSubTab,
  onChangeSubTab,
  onAddFlashcard,
  onReviewFlashcard,
  onBulkImportFlashcards,
  onDeleteFlashcard,
  onUpdateSnippets,
}) => {
  const [snipSubject, setSnipSubject] = useState('Grammar');
  const [snipRule, setSnipRule] = useState('');
  const [snipExample, setSnipExample] = useState('');
  const [snipSearch, setSnipSearch] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);

  const filteredSnippets = useMemo(() => {
    const q = snipSearch.trim().toLowerCase();
    if (!q) return snippets;
    return snippets.filter(
      (s) =>
        s.subject.toLowerCase().includes(q) ||
        s.rule.toLowerCase().includes(q) ||
        s.example.toLowerCase().includes(q)
    );
  }, [snippets, snipSearch]);

  const handleAddSnippet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snipRule.trim()) return;
    setVaultError(null);
    const entry: WrongQuestionSnippet = {
      id: `snip-${Date.now()}`,
      subject: snipSubject.trim() || 'Grammar',
      rule: snipRule.trim(),
      example: snipExample.trim(),
      createdAt: new Date().toISOString(),
    };
    try {
      await onUpdateSnippets([entry, ...snippets]);
      setSnipRule('');
      setSnipExample('');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Unable to save rule snippet.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Revision Deck
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            SM-2 spaced-repetition flashcards and your wrong-question rule vault unified in one workspace.
          </p>
        </div>
        <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start">
          <button
            type="button"
            onClick={() => onChangeSubTab('cards')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'cards'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Flashcards ({flashcards.length})</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSubTab('vault')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'vault'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpenCheck className="w-3.5 h-3.5" />
            <span>Rule Vault ({snippets.length})</span>
          </button>
        </div>
      </div>

      {activeSubTab === 'cards' ? (
        <FlashcardsView
          flashcards={flashcards}
          todayDate={todayDate}
          onAddFlashcard={onAddFlashcard}
          onReviewFlashcard={onReviewFlashcard}
          onBulkImportFlashcards={onBulkImportFlashcards}
          onDeleteFlashcard={onDeleteFlashcard}
        />
      ) : (
        <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Wrong-Question Rule &amp; Formula Vault ({snippets.length})
            </h2>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={snipSearch}
                  onChange={(e) => setSnipSearch(e.target.value)}
                  placeholder="Search rules or traps..."
                  aria-label="Search rule vault"
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Rules</span>
              </button>
            </div>
          </div>

          {vaultError && (
            <div role="alert" className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {vaultError}
            </div>
          )}

          <form onSubmit={handleAddSnippet} className="no-print grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              value={snipSubject}
              onChange={(e) => setSnipSubject(e.target.value)}
              aria-label="Rule subject"
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            >
              <option value="Grammar">Grammar</option>
              <option value="Vocab">Vocab</option>
              <option value="Quant / Formula">Quant / Formula</option>
              <option value="GK / Polity">GK / Polity</option>
              <option value="Reasoning">Reasoning</option>
              <option value="Shorthand">Shorthand</option>
            </select>
            <input
              value={snipRule}
              onChange={(e) => setSnipRule(e.target.value)}
              placeholder="Core rule, formula or mistake trap..."
              className="sm:col-span-5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            />
            <input
              value={snipExample}
              onChange={(e) => setSnipExample(e.target.value)}
              placeholder="Example / trigger note (optional)"
              className="sm:col-span-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={!snipRule.trim()}
              className="sm:col-span-2 btn-accent px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              + Add Rule
            </button>
          </form>

          {filteredSnippets.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {snippets.length === 0
                ? 'Save rules from wrong mock questions above so you revise them quickly before tests.'
                : 'No rules match your search.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSnippets.map((s) => (
                <div key={s.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold accent-soft-bg mb-1">
                      {s.subject}
                    </span>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">{s.rule}</p>
                    {s.example && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {s.example}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateSnippets(snippets.filter((item) => item.id !== s.id))}
                    aria-label={`Delete rule ${s.rule}`}
                    className="no-print p-1 text-slate-400 hover:text-rose-500 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// --- Analytics View ---
export const AnalyticsView: React.FC<{
  tasks: DailyTask[];
  reflections: DailyReflection[];
  todayDate: string;
  extras: StudyHubExtras;
  onUpdateExtras?: (patch: Partial<StudyHubExtras>) => Promise<void>;
  onQuickAddFocusSlot?: (subject: string, taskName: string) => Promise<void>;
}> = ({ tasks, reflections, todayDate, extras, onUpdateExtras, onQuickAddFocusSlot }) => {
  const frozenDates = extras.frozenDates || [];
  const data = useMemo(
    () => computeAnalytics(tasks, reflections, todayDate, frozenDates),
    [tasks, reflections, todayDate, frozenDates]
  );

  const practiceSplit = useMemo(() => computePracticeSplit(tasks), [tasks]);
  const sleepStats = useMemo(
    () => computeSleepCorrelation(tasks, reflections),
    [tasks, reflections]
  );

  // Weekly Sunday Summary (#22), Weak-Subject Auto-Suggestion (#10), Subject Weekly Targets (#11)
  const weeklySummary = useMemo(
    () => computeWeeklySummary(tasks, extras, todayDate),
    [tasks, extras, todayDate]
  );
  const weakSubject = useMemo(
    () => computeWeeklyWeakSubject(tasks, extras, todayDate),
    [tasks, extras, todayDate]
  );
  const weeklyTargetsMap = extras.weeklySubjectTargets || {};
  const weeklyTargetRows = useMemo(
    () => computeWeeklySubjectHours(tasks, weeklyTargetsMap, todayDate),
    [tasks, weeklyTargetsMap, todayDate]
  );

  const [newTargetSubject, setNewTargetSubject] = useState('');
  const [newTargetHours, setNewTargetHours] = useState('8');
  const [focusSlotNotice, setFocusSlotNotice] = useState<string | null>(null);
  const [addingFocusSlot, setAddingFocusSlot] = useState(false);

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateExtras) return;
    const sub = newTargetSubject.trim();
    const hrs = Math.max(0.5, Math.min(80, Number(newTargetHours) || 0));
    if (!sub || hrs <= 0) return;
    await onUpdateExtras({
      weeklySubjectTargets: {
        ...weeklyTargetsMap,
        [sub]: Math.round(hrs * 2) / 2,
      },
    });
    setNewTargetSubject('');
  };

  const handleRemoveTarget = async (sub: string) => {
    if (!onUpdateExtras) return;
    const next = { ...weeklyTargetsMap };
    delete next[sub];
    await onUpdateExtras({ weeklySubjectTargets: next });
  };

  const handleApplyStenoTargets = async () => {
    if (!onUpdateExtras) return;
    await onUpdateExtras({
      weeklySubjectTargets: {
        ...weeklyTargetsMap,
        English: 12,
        'GK & GS': 8,
        Reasoning: 6,
        Shorthand: 10,
      },
    });
  };

  const handleAddWeakFocusSlot = async () => {
    if (!weakSubject || !onQuickAddFocusSlot) return;
    setAddingFocusSlot(true);
    try {
      await onQuickAddFocusSlot(
        weakSubject.subject,
        `Weak-Subject Focus Drill — ${weakSubject.subject} (30m)`
      );
      setFocusSlotNotice(`Added a 30-min focus slot for ${weakSubject.subject} into Today's schedule.`);
      window.setTimeout(() => setFocusSlotNotice(null), 3500);
    } finally {
      setAddingFocusSlot(false);
    }
  };

  const latestRp = extras.rpSkillLogs?.[extras.rpSkillLogs.length - 1];
  const avgMock = useMemo(() => {
    const logs = extras.mockLogs || [];
    if (logs.length === 0) return null;
    const sum = logs.reduce((acc, m) => acc + m.total, 0);
    return (sum / logs.length).toFixed(1);
  }, [extras.mockLogs]);

  const months = Object.entries(data.monthlyConsistency).sort(([a], [b]) => b.localeCompare(a));
  const subjects = Object.entries(data.subjectDurations).sort(([, a], [, b]) => b - a);

  const monthOptions = useMemo(() => {
    const cur = (todayDate || getLocalDateISO()).slice(0, 7);
    const set = new Set<string>([cur, ...months.map(([m]) => m)]);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [todayDate, months]);

  const [selectedMonth, setSelectedMonth] = useState(() => (todayDate || getLocalDateISO()).slice(0, 7));
  const [monthlyCardNotice, setMonthlyCardNotice] = useState<string | null>(null);

  const monthlyCard = useMemo(
    () => computeMonthlyConsistencyCard(tasks, extras, selectedMonth, data.currentStreak),
    [tasks, extras, selectedMonth, data.currentStreak]
  );

  const handleCopyMonthlyCard = async () => {
    const stenoLine =
      monthlyCard.stenoRatePct !== null
        ? `${monthlyCard.stenoAttended}/${monthlyCard.stenoTotal} (${monthlyCard.stenoRatePct}%)`
        : 'Not logged yet';
    const jumpLine =
      monthlyCard.mockJump !== null
        ? `${monthlyCard.mockJump >= 0 ? '+' : ''}${monthlyCard.mockJump} marks (${monthlyCard.mockStartScore} → ${monthlyCard.mockLatestScore})`
        : monthlyCard.mockCount === 1
          ? `${monthlyCard.mockLatestScore}/200 (1 mock)`
          : 'No full mocks';
    const text = [
      `Ranjan Pathshala Study Hub — ${monthlyCard.monthKey} Consistency Card`,
      `Hours Studied: ${monthlyCard.hoursStudied}h`,
      `Task Execution: ${monthlyCard.tasksCompleted}/${monthlyCard.tasksTotal} (${monthlyCard.completionRate}%)`,
      `Steno Class (08:00–11:00 AM): ${stenoLine}`,
      `Full Mock Jump: ${jumpLine}`,
      `Current Streak: ${monthlyCard.currentStreak}d`,
      `Top Subject: ${monthlyCard.topSubject}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setMonthlyCardNotice('Monthly summary copied to clipboard!');
    } catch {
      setMonthlyCardNotice('Clipboard unavailable — please copy from the card.');
    }
    window.setTimeout(() => setMonthlyCardNotice(null), 3200);
  };

  const handleDownloadMonthlyPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 620;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1080, 620);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.55, '#1e293b');
    grad.addColorStop(1, '#312e81');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 620);

    // Subtle accent bar
    ctx.fillStyle = '#6366f1';
    ctx.fillRect(0, 0, 1080, 10);

    ctx.fillStyle = '#a5b4fc';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.fillText('RANJAN PATHSHALA STUDY HUB', 56, 76);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Monthly Consistency Card · ${monthlyCard.monthKey}`, 56, 132);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '18px system-ui, -apple-system, sans-serif';
    ctx.fillText('SSC & Stenographer Focused Preparation Report', 56, 168);

    const tiles: { label: string; value: string; sub: string; color: string }[] = [
      { label: 'HOURS STUDIED', value: `${monthlyCard.hoursStudied}h`, sub: 'Completed slots', color: '#818cf8' },
      { label: 'TASK EXECUTION', value: `${monthlyCard.completionRate}%`, sub: `${monthlyCard.tasksCompleted}/${monthlyCard.tasksTotal} done`, color: '#34d399' },
      {
        label: 'STENO CLASS (MON–FRI)',
        value: monthlyCard.stenoRatePct !== null ? `${monthlyCard.stenoRatePct}%` : '—',
        sub: monthlyCard.stenoTotal > 0 ? `${monthlyCard.stenoAttended}/${monthlyCard.stenoTotal} attended` : '08:00–11:00 AM',
        color: '#fbbf24',
      },
      {
        label: 'FULL MOCK JUMP',
        value:
          monthlyCard.mockJump !== null
            ? `${monthlyCard.mockJump >= 0 ? '+' : ''}${monthlyCard.mockJump}`
            : monthlyCard.mockLatestScore !== null
              ? `${monthlyCard.mockLatestScore}`
              : '—',
        sub:
          monthlyCard.mockCount >= 2
            ? `${monthlyCard.mockStartScore} → ${monthlyCard.mockLatestScore}`
            : `${monthlyCard.mockCount} full mock(s)`,
        color: '#38bdf8',
      },
      { label: 'CURRENT STREAK', value: `${monthlyCard.currentStreak}d`, sub: 'No-Zero-Day run', color: '#fb923c' },
      { label: 'TOP SUBJECT', value: monthlyCard.topSubject.slice(0, 14), sub: 'Most hours logged', color: '#e879f9' },
    ];

    tiles.forEach((tile, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 56 + col * 328;
      const y = 212 + row * 168;
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.roundRect(x, y, 308, 144, 18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
      ctx.fillText(tile.label, x + 24, y + 36);

      ctx.fillStyle = tile.color;
      ctx.font = 'bold 40px system-ui, -apple-system, sans-serif';
      ctx.fillText(tile.value, x + 24, y + 88);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '15px system-ui, -apple-system, sans-serif';
      ctx.fillText(tile.sub, x + 24, y + 120);
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '15px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Generated ${new Date().toISOString().slice(0, 10)} · Ranjan Pathshala`, 56, 582);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `ranjan-pathshala-consistency-${monthlyCard.monthKey}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setMonthlyCardNotice(`Downloaded PNG card for ${monthlyCard.monthKey}.`);
    window.setTimeout(() => setMonthlyCardNotice(null), 3200);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Analytics &amp; Weekly Progress
        </h1>
        {frozenDates.length > 0 && (
          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-sky-600 dark:text-sky-400">
            <Snowflake className="w-3.5 h-3.5" />
            {frozenDates.length} streak-frozen day(s)
          </span>
        )}
      </div>

      {/* #22 Weekly Sunday Summary Card (1-Screen Weekly Recap) */}
      <div className="surface-card rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 dark:from-indigo-950/30 dark:via-slate-900 dark:to-slate-950 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 accent-text" />
              <span>Weekly Summary Card</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto-generated recap for {weeklySummary.weekStart} to {weeklySummary.weekEnd}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold accent-text tabular-nums">
            {weeklySummary.completionRate}% week execution
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
            <p className="text-[11px] text-slate-500">Hours Studied</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {weeklySummary.totalHoursStudied}h
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
            <p className="text-[11px] text-slate-500">Tasks Done</p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {weeklySummary.tasksCompleted}/{weeklySummary.tasksTotal}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
            <p className="text-[11px] text-slate-500">PYQ Tests Done</p>
            <p className="text-lg font-bold font-mono tabular-nums accent-text mt-0.5">
              {weeklySummary.pyqFullCompleted}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
            <p className="text-[11px] text-slate-500">Avg Start Time</p>
            <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{weeklySummary.avgStartTime || '—'}</span>
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60">
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Strongest</p>
            <p className="text-xs font-bold text-emerald-900 dark:text-emerald-100 mt-1 truncate">
              {weeklySummary.strongestSubject
                ? `${weeklySummary.strongestSubject.name} (${weeklySummary.strongestSubject.hours}h)`
                : 'No data yet'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60">
            <p className="text-[11px] text-amber-700 dark:text-amber-300">Needs Focus</p>
            <p className="text-xs font-bold text-amber-900 dark:text-amber-100 mt-1 truncate">
              {weeklySummary.weakestSubject
                ? `${weeklySummary.weakestSubject.subject} (${weeklySummary.weakestSubject.completionPct}%)`
                : 'All balanced'}
            </p>
          </div>
        </div>
      </div>

      {/* Shareable Monthly Consistency Card */}
      <div className="surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-widest uppercase text-indigo-300">
              Ranjan Pathshala · Shareable Monthly Card
            </p>
            <h2 className="text-base font-bold mt-0.5 flex items-center gap-2">
              <Share2 className="w-4 h-4 text-indigo-300" />
              <span>Monthly Consistency Report ({monthlyCard.monthKey})</span>
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Select month for consistency card"
              className="px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/20 text-xs font-mono text-white cursor-pointer"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m} className="text-slate-900">
                  {m}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCopyMonthlyCard}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Summary</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMonthlyPng}
              className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>
          </div>
        </div>
        {monthlyCardNotice && (
          <p role="status" className="text-xs font-semibold text-emerald-300">
            {monthlyCardNotice}
          </p>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="p-3 rounded-xl bg-white/10 border border-white/10">
            <p className="text-[10px] font-semibold uppercase text-slate-300">Hours</p>
            <p className="text-lg font-bold font-mono tabular-nums text-indigo-300 mt-0.5">
              {monthlyCard.hoursStudied}h
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/10">
            <p className="text-[10px] font-semibold uppercase text-slate-300">Execution</p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-300 mt-0.5">
              {monthlyCard.completionRate}%
            </p>
            <p className="text-[10px] text-slate-300 tabular-nums">
              {monthlyCard.tasksCompleted}/{monthlyCard.tasksTotal}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/10">
            <p className="text-[10px] font-semibold uppercase text-slate-300">Steno Class</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-300 mt-0.5">
              {monthlyCard.stenoRatePct !== null ? `${monthlyCard.stenoRatePct}%` : '—'}
            </p>
            <p className="text-[10px] text-slate-300 tabular-nums">
              {monthlyCard.stenoTotal > 0 ? `${monthlyCard.stenoAttended}/${monthlyCard.stenoTotal}` : '08–11 AM'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/10">
            <p className="text-[10px] font-semibold uppercase text-slate-300">Mock Jump</p>
            <p className="text-lg font-bold font-mono tabular-nums text-sky-300 mt-0.5">
              {monthlyCard.mockJump !== null
                ? `${monthlyCard.mockJump >= 0 ? '+' : ''}${monthlyCard.mockJump}`
                : monthlyCard.mockLatestScore !== null
                  ? monthlyCard.mockLatestScore
                  : '—'}
            </p>
            <p className="text-[10px] text-slate-300 tabular-nums">
              {monthlyCard.mockCount >= 2
                ? `${monthlyCard.mockStartScore} → ${monthlyCard.mockLatestScore}`
                : `${monthlyCard.mockCount} mock(s)`}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/10">
            <p className="text-[10px] font-semibold uppercase text-slate-300">Streak</p>
            <p className="text-lg font-bold font-mono tabular-nums text-orange-300 mt-0.5">
              {monthlyCard.currentStreak}d
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/10">
            <p className="text-[10px] font-semibold uppercase text-slate-300">Top Subject</p>
            <p className="text-sm font-bold text-fuchsia-300 mt-1 truncate">
              {monthlyCard.topSubject}
            </p>
          </div>
        </div>
      </div>

      {/* #10 Weekly Weak-Subject Auto-Suggestion + #11 Subject-Wise Target Hours Per Week */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* #10 Weak-Subject Auto-Suggestion */}
        <div className="lg:col-span-5 surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span>Weekly Weak-Subject Auto-Suggestion</span>
            </div>
            {weakSubject ? (
              <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    {weakSubject.subject}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/70 text-[11px] font-mono font-bold text-amber-900 dark:text-amber-100">
                    {weakSubject.completionPct}%
                  </span>
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  {weakSubject.reason} Schedule an extra focused 30-minute drill today to lift this subject before your next mock.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete tasks or log mock scores over the past 7 days to automatically detect your lowest-performing subject.
              </p>
            )}
            {focusSlotNotice && (
              <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {focusSlotNotice}
              </p>
            )}
          </div>

          {weakSubject && onQuickAddFocusSlot && (
            <button
              type="button"
              disabled={addingFocusSlot}
              onClick={handleAddWeakFocusSlot}
              className="w-full btn-accent px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {addingFocusSlot
                  ? 'Scheduling...'
                  : `+ Add 30m ${weakSubject.subject} Focus Slot Today`}
              </span>
            </button>
          )}
        </div>

        {/* #11 Subject-Wise Target Hours Per Week */}
        <div className="lg:col-span-7 surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Target className="w-4 h-4 accent-text" />
                <span>Subject-Wise Target Hours (This Week)</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Set weekly hour targets per subject and track live progress from completed tasks.
              </p>
            </div>
            {onUpdateExtras && Object.keys(weeklyTargetsMap).length === 0 && (
              <button
                type="button"
                onClick={handleApplyStenoTargets}
                className="px-2.5 py-1.5 rounded-lg accent-soft-bg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Load SSC Preset</span>
              </button>
            )}
          </div>

          {weeklyTargetRows.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              No weekly hour targets set yet — add English 12h, GK 8h, Reasoning 6h below or load the SSC preset.
            </p>
          ) : (
            <div className="space-y-3">
              {weeklyTargetRows.map((row) => (
                <div key={row.subject} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {row.subject}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          row.targetHours > 0 && row.pct >= 100
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'accent-text'
                        }`}
                      >
                        {row.targetHours > 0
                          ? `${row.loggedHours}h / ${row.targetHours}h (${row.pct}%)`
                          : `${row.loggedHours}h logged`}
                      </span>
                      {onUpdateExtras && row.targetHours > 0 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTarget(row.subject)}
                          aria-label={`Remove weekly target for ${row.subject}`}
                          className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        row.pct >= 100 ? 'bg-emerald-500' : 'accent-bg'
                      }`}
                      style={{ width: `${Math.min(100, row.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {onUpdateExtras && (
            <form onSubmit={handleSaveTarget} className="grid grid-cols-12 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <input
                value={newTargetSubject}
                onChange={(e) => setNewTargetSubject(e.target.value)}
                placeholder="Subject (e.g. English, GK & GS)"
                aria-label="Weekly target subject"
                className="col-span-6 sm:col-span-7 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="80"
                value={newTargetHours}
                onChange={(e) => setNewTargetHours(e.target.value)}
                aria-label="Target hours per week"
                placeholder="Hrs"
                className="col-span-3 sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={!newTargetSubject.trim()}
                className="col-span-3 btn-accent px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45"
              >
                + Set Target
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Cross-Platform Summary Card */}
      <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
            RP Skill Latest
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {latestRp ? `${latestRp.wpm} WPM · ${latestRp.errorPct}% err` : 'Not logged'}
          </p>
          <p className="text-xs text-slate-500">
            {latestRp ? latestRp.passageType : 'Log sessions in Mock Audit'}
          </p>
        </div>
        <div className="space-y-1 md:border-l md:border-slate-100 md:dark:border-slate-800 md:pl-4">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
            Testbook CBT Avg
          </p>
          <p className="text-xl font-bold font-mono tabular-nums accent-text">
            {avgMock ? `${avgMock} / 200` : 'No mocks yet'}
          </p>
          <p className="text-xs text-slate-500">
            {(extras.mockLogs || []).length} mock(s) audited
          </p>
        </div>
        <div className="space-y-1 md:border-l md:border-slate-100 md:dark:border-slate-800 md:pl-4">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
            Practice Time Split
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 pt-0.5">
            RP Skill {practiceSplit.rpSkillPct}% · Testbook {practiceSplit.testbookPct}% · Self{' '}
            {practiceSplit.selfStudyPct}%
          </p>
          <div className="w-full h-2 rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800 mt-1.5">
            <div className="h-full bg-indigo-500" style={{ width: `${practiceSplit.rpSkillPct}%` }} />
            <div className="h-full bg-emerald-500" style={{ width: `${practiceSplit.testbookPct}%` }} />
            <div className="h-full bg-slate-400 dark:bg-slate-600" style={{ width: `${practiceSplit.selfStudyPct}%` }} />
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card surface-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Recorded</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {data.total}
          </p>
        </div>
        <div className="surface-card surface-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Completed</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {data.completed}
          </p>
        </div>
        <div className="surface-card surface-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Streak</p>
          <p className="text-3xl font-bold font-mono tabular-nums accent-text mt-1">
            {data.currentStreak}d
          </p>
        </div>
        <div className="surface-card surface-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avg Rating</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {data.avgScore}/10
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Execution Ring + Sleep Correlation */}
        <div className="lg:col-span-4 space-y-4">
          <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col items-center justify-center text-center space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Execution Rate</h2>
            <div className="relative w-36 h-36 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                <path
                  className="text-slate-200 dark:text-slate-800"
                  strokeWidth="3.5"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path
                  strokeDasharray={`${data.rateNumber}, 100`}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  stroke="var(--accent)"
                  fill="none"
                  className="transition-all duration-700"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
              </svg>
              <span className="absolute text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {data.rate}
              </span>
            </div>
          </div>

          <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Moon className="w-4 h-4 accent-text" />
              <span>Sleep vs. Execution</span>
            </div>
            {sleepStats.trackedDays === 0 ? (
              <p className="text-xs text-slate-500">
                Log sleep hours in daily reflections to see your focus correlation.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">7h+ Sleep</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                    {sleepStats.wellRestedRate !== null ? `${sleepStats.wellRestedRate}%` : '—'}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900">
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">&lt;7h Sleep</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
                    {sleepStats.lowSleepRate !== null ? `${sleepStats.lowSleepRate}%` : '—'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Monthly Consistency & Subject Hours */}
        <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Monthly Consistency
            </h2>
            {months.length === 0 ? (
              <p className="text-xs text-slate-500">No data yet.</p>
            ) : (
              <div className="space-y-3">
                {months.map(([month, entry]) => {
                  const pct = entry.total > 0 ? Math.round((entry.completed / entry.total) * 100) : 0;
                  return (
                    <div key={month} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-mono text-slate-700 dark:text-slate-300">{month}</span>
                        <span className="font-mono tabular-nums accent-text font-semibold">
                          {pct}% ({entry.completed}/{entry.total})
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full accent-bg rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Subject Logged Duration
            </h2>
            {subjects.length === 0 ? (
              <p className="text-xs text-slate-500">No subject hours logged yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {subjects.map(([sub, mins]) => (
                  <div key={sub} className="py-2 flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {sub}
                    </span>
                    <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                      {(mins / 60).toFixed(1)} hrs
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 90-Day GitHub-Style Study Heatmap */}
      <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Flame className="w-4 h-4 accent-text" />
            <span>90-Day Study Consistency Heatmap</span>
          </h2>
          <div className="flex items-center gap-1 text-[11px] text-slate-500">
            <span>Less</span>
            {[
              'bg-slate-100 dark:bg-slate-800',
              'bg-emerald-200 dark:bg-emerald-900/60',
              'bg-emerald-400 dark:bg-emerald-700',
              'bg-emerald-500 dark:bg-emerald-500',
              'bg-emerald-700 dark:bg-emerald-400',
            ].map((cls, idx) => (
              <span key={idx} className={`w-3 h-3 rounded-xs inline-block ${cls}`} />
            ))}
            <span>More</span>
          </div>
        </div>
        <div className="grid grid-cols-15 sm:grid-cols-18 md:grid-cols-30 gap-1.5">
          {build90DayHeatmap(tasks, todayDate).map((cell) => {
            const levelCls = [
              'bg-slate-100 dark:bg-slate-800',
              'bg-emerald-200 dark:bg-emerald-900/60',
              'bg-emerald-400 dark:bg-emerald-700',
              'bg-emerald-500 dark:bg-emerald-500',
              'bg-emerald-700 dark:bg-emerald-400',
            ][cell.level];
            return (
              <div
                key={cell.date}
                title={`${cell.date}: ${cell.completed}/${cell.total} completed`}
                className={`aspect-square rounded-xs ${levelCls}`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};

// --- Exams, Forms & Milestones View ---
export const ExamsView: React.FC<{
  exams: ExamItem[];
  milestones: MilestoneItem[];
  pinnedExamTitle: string;
  examForms: ExamFormEntry[];
  examBagChecklists: Record<string, Record<string, boolean>>;
  todayDate?: string;
  holidayDates?: HolidayDateItem[];
  taperModeOverride?: boolean;
  taperBedtime?: string;
  syllabusTrackId?: MockExamTemplateId;
  syllabusProgress?: Record<string, boolean>;
  syllabusCustomTopics?: SyllabusCustomTopic[];
  onChangeSyllabusTrack?: (id: MockExamTemplateId) => Promise<void>;
  onToggleSyllabusTopic?: (topicId: string) => Promise<void>;
  onAddCustomSyllabusTopic?: (subject: string, topic: string) => Promise<void>;
  onDeleteCustomSyllabusTopic?: (id: string) => Promise<void>;
  onScheduleSyllabusTopic?: (subject: string, topic: string, topicId?: string) => Promise<void>;
  onUpdateHolidays?: (items: HolidayDateItem[]) => Promise<void>;
  onRedistributeHoliday?: (date: string) => Promise<string>;
  onUpdateTaperSettings?: (patch: { taperModeOverride?: boolean; taperBedtime?: string }) => Promise<void>;
  onUpdateExamForms: (forms: ExamFormEntry[]) => Promise<void>;
  onUpdateExamBagChecklists: (bag: Record<string, Record<string, boolean>>) => Promise<void>;
  onAddExam: (payload: { title: string; date: string }) => Promise<void>;
  onDeleteExam: (id: string) => Promise<void>;
  onPinExam: (title: string) => Promise<void>;
  onAddMilestone: (payload: { title: string; date: string }) => Promise<void>;
  onUpdateMilestone: (id: string, status: TaskStatus) => Promise<void>;
  onDeleteMilestone: (id: string) => Promise<void>;
}> = ({
  exams,
  milestones,
  pinnedExamTitle,
  examForms,
  examBagChecklists,
  todayDate = '',
  holidayDates = [],
  taperModeOverride = false,
  taperBedtime = '22:30',
  syllabusTrackId = 'ssc-steno',
  syllabusProgress = {},
  syllabusCustomTopics = [],
  onChangeSyllabusTrack,
  onToggleSyllabusTopic,
  onAddCustomSyllabusTopic,
  onDeleteCustomSyllabusTopic,
  onScheduleSyllabusTopic,
  onUpdateHolidays,
  onRedistributeHoliday,
  onUpdateTaperSettings,
  onUpdateExamForms,
  onUpdateExamBagChecklists,
  onAddExam,
  onDeleteExam,
  onPinExam,
  onAddMilestone,
  onUpdateMilestone,
  onDeleteMilestone,
}) => {
  const [modalType, setModalType] = useState<'exam' | 'milestone' | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [selectedBagKey, setSelectedBagKey] = useState('default');
  const [holidayDateInput, setHolidayDateInput] = useState('');
  const [holidayLabelInput, setHolidayLabelInput] = useState('');
  const [holidayMsg, setHolidayMsg] = useState<string | null>(null);
  const [customSubject, setCustomSubject] = useState('');
  const [customTopicText, setCustomTopicText] = useState('');
  const [syllabusNotice, setSyllabusNotice] = useState<string | null>(null);

  const syllabusSummary = useMemo(
    () => computeSyllabusProgress(syllabusTrackId, syllabusProgress, syllabusCustomTopics),
    [syllabusTrackId, syllabusProgress, syllabusCustomTopics]
  );
  const customTopicIds = useMemo(
    () => new Set(syllabusCustomTopics.map((c) => c.id)),
    [syllabusCustomTopics]
  );

  const taperInfo = useMemo(
    () => computePreExamTaper(exams, todayDate || getLocalDateISO(), taperModeOverride),
    [exams, todayDate, taperModeOverride]
  );

  // Exam Forms & Admit Card Tracker inputs
  const [formExamName, setFormExamName] = useState('');
  const [formLastDate, setFormLastDate] = useState('');
  const [formExamDate, setFormExamDate] = useState('');
  const [formLeadDays, setFormLeadDays] = useState(7);
  const [formRollNumber, setFormRollNumber] = useState('');
  const [formPortalUrl, setFormPortalUrl] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);
  const formLockRef = useRef(false);
  const modalLockRef = useRef(false);

  const formAlerts = useMemo(
    () => computeExamFormAlerts(examForms, todayDate || getLocalDateISO()),
    [examForms, todayDate]
  );

  const activeBagChecks = examBagChecklists[selectedBagKey] || {};
  const bagDoneCount = EXAM_BAG_ITEMS.filter((i) => activeBagChecks[i.key]).length;

  const toggleBagItem = async (itemKey: string) => {
    await onUpdateExamBagChecklists({
      ...examBagChecklists,
      [selectedBagKey]: {
        ...activeBagChecks,
        [itemKey]: !activeBagChecks[itemKey],
      },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalLockRef.current) return;
    modalLockRef.current = true;
    setModalBusy(true);
    try {
      if (modalType === 'exam') {
        await onAddExam({ title: title.trim(), date });
      } else if (modalType === 'milestone') {
        await onAddMilestone({ title: title.trim(), date });
      }
      setTitle('');
      setDate('');
      setModalType(null);
    } catch (err) {
      setHolidayMsg(err instanceof Error ? err.message : 'Unable to save item.');
    } finally {
      modalLockRef.current = false;
      setModalBusy(false);
    }
  };

  const handleAddForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formLockRef.current || !formExamName.trim()) return;
    formLockRef.current = true;
    setFormBusy(true);
    try {
      const entry: ExamFormEntry = {
        id: `form-${Date.now()}`,
        examName: formExamName.trim(),
        lastDate: formLastDate || 'TBD',
        examDate: formExamDate || undefined,
        leadDays: Math.max(1, Math.min(60, Number(formLeadDays) || 7)),
        applied: false,
        feePaid: false,
        cityIntimationReady: false,
        admitCardReady: false,
        rollNumber: formRollNumber.trim(),
        portalUrl: formPortalUrl.trim(),
      };
      await onUpdateExamForms([entry, ...examForms]);
      setFormExamName('');
      setFormLastDate('');
      setFormExamDate('');
      setFormLeadDays(7);
      setFormRollNumber('');
      setFormPortalUrl('');
    } finally {
      formLockRef.current = false;
      setFormBusy(false);
    }
  };

  const toggleFormFlag = async (
    id: string,
    field: 'applied' | 'feePaid' | 'cityIntimationReady' | 'admitCardReady'
  ) => {
    await onUpdateExamForms(
      examForms.map((f) => (f.id === id ? { ...f, [field]: !f[field] } : f))
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Exams, Syllabus &amp; Forms
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModalType('exam')}
            className="btn-accent px-3.5 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            Add Exam
          </button>
          <button
            type="button"
            onClick={() => setModalType('milestone')}
            className="px-3.5 py-2 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap transition-colors cursor-pointer"
          >
            Add Milestone
          </button>
        </div>
      </div>

      {/* Interactive Syllabus & Topic Progress Tracker */}
      <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpenCheck className="w-4 h-4 accent-text" />
              <span>Syllabus &amp; Topic Progress Tracker</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Starts at 0% completed — tick finished topics or push the next pending topic straight into your schedule.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {Object.values(MOCK_EXAM_TEMPLATES).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onChangeSyllabusTrack && onChangeSyllabusTrack(tpl.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                  syllabusTrackId === tpl.id
                    ? 'btn-accent'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tpl.shortLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Overall Coverage
              </span>
              <span className="font-mono font-bold accent-text tabular-nums">
                {syllabusSummary.doneCount}/{syllabusSummary.totalCount} ({syllabusSummary.pct}%)
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full accent-bg transition-all duration-300"
                style={{ width: `${syllabusSummary.pct}%` }}
              />
            </div>
          </div>
          {onScheduleSyllabusTopic && syllabusSummary.nextPendingTopic && (
            <button
              type="button"
              onClick={async () => {
                const nextTopic = syllabusSummary.nextPendingTopic;
                if (!nextTopic) return;
                await onScheduleSyllabusTopic(nextTopic.subject, nextTopic.topic, nextTopic.id);
                setSyllabusNotice(`Scheduled "${nextTopic.topic}" into your study schedule.`);
                window.setTimeout(() => setSyllabusNotice(null), 2800);
              }}
              className="btn-accent px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Schedule Next Topic</span>
            </button>
          )}
        </div>

        {syllabusNotice && (
          <div role="status" className="p-2.5 rounded-lg accent-soft-bg text-xs font-medium">
            {syllabusNotice}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {syllabusSummary.items.map((item) => {
            const done = Boolean(syllabusProgress[item.id]);
            const isCustom = customTopicIds.has(item.id);
            return (
              <div
                key={item.id}
                className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                  done
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900'
                    : 'bg-white dark:bg-slate-950/40 border-slate-200 dark:border-slate-800'
                }`}
              >
                <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={() => onToggleSyllabusTopic && onToggleSyllabusTopic(item.id)}
                    className="mt-0.5 rounded cursor-pointer"
                  />
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wide accent-text">
                      {item.subject}
                    </span>
                    <p
                      className={`text-xs font-medium ${
                        done
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {item.topic}
                    </p>
                  </div>
                </label>
                {isCustom && onDeleteCustomSyllabusTopic && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomSyllabusTopic(item.id)}
                    aria-label={`Remove custom topic ${item.topic}`}
                    className="p-1 text-slate-400 hover:text-rose-500 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {onAddCustomSyllabusTopic && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!customTopicText.trim()) return;
              await onAddCustomSyllabusTopic(
                customSubject.trim() || 'Custom',
                customTopicText.trim()
              );
              setCustomSubject('');
              setCustomTopicText('');
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1"
          >
            <input
              value={customSubject}
              onChange={(e) => setCustomSubject(e.target.value)}
              placeholder="Subject (e.g. Polity)"
              className="sm:col-span-3 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              value={customTopicText}
              onChange={(e) => setCustomTopicText(e.target.value)}
              placeholder="Add custom syllabus topic or chapter..."
              className="sm:col-span-7 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={!customTopicText.trim()}
              className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-45"
            >
              + Add Topic
            </button>
          </form>
        )}
      </div>

      {/* Exam Forms, Fees & Admit Card Tracker */}
      <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 accent-text" />
            <span>Exam Forms, Fees &amp; Admit Card Tracker</span>
          </h2>
          <span className="text-xs font-mono text-slate-400">{examForms.length} active</span>
        </div>

        {formAlerts.length > 0 && (
          <div className="rounded-xl border border-amber-300/80 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 space-y-1.5">
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{formAlerts.length} Form &amp; Admit Card Expiry Alert{formAlerts.length > 1 ? 's' : ''}</span>
            </p>
            <div className="space-y-1">
              {formAlerts.map((al, idx) => (
                <p
                  key={`${al.formId}-${al.kind}-${idx}`}
                  className={`text-[11px] font-medium ${
                    al.severity === 'overdue'
                      ? 'text-rose-700 dark:text-rose-300 font-bold'
                      : al.severity === 'urgent'
                        ? 'text-amber-800 dark:text-amber-200 font-semibold'
                        : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  • {al.message}
                </p>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleAddForm} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            value={formExamName}
            onChange={(e) => setFormExamName(e.target.value)}
            placeholder="Exam Notification (e.g. SSC Steno 2026)"
            className="sm:col-span-4 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <input
            type="date"
            value={formLastDate}
            onChange={(e) => setFormLastDate(e.target.value)}
            aria-label="Form last date"
            title="Application Last Date"
            className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <input
            type="date"
            value={formExamDate}
            onChange={(e) => setFormExamDate(e.target.value)}
            aria-label="Expected exam date"
            title="Exam Date (for City Intimation & Admit Card alerts)"
            className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <input
            type="number"
            min={1}
            max={60}
            value={formLeadDays}
            onChange={(e) => setFormLeadDays(Number(e.target.value))}
            aria-label="Alert lead days"
            title="Alert lead days before deadline/exam"
            placeholder="Lead d"
            className="sm:col-span-1 px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <input
            value={formRollNumber}
            onChange={(e) => setFormRollNumber(e.target.value)}
            placeholder="Roll No."
            className="sm:col-span-3 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <input
            value={formPortalUrl}
            onChange={(e) => setFormPortalUrl(e.target.value)}
            placeholder="Official Portal URL (https://ssc.gov.in)"
            className="sm:col-span-9 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={formBusy}
            className="sm:col-span-3 btn-accent px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
          >
            {formBusy ? 'Saving…' : '+ Track Form'}
          </button>
        </form>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {examForms.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">No exam forms tracked yet.</p>
          ) : (
            examForms.map((f) => {
              const safeUrl = normalizeSafeUrl(f.portalUrl);
              return (
                <div
                  key={f.id}
                  className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {f.examName}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        Last Date: {f.lastDate}
                      </span>
                      {f.examDate && (
                        <span className="text-xs font-mono text-indigo-600 dark:text-indigo-400">
                          Exam: {f.examDate}
                        </span>
                      )}
                      {f.rollNumber && (
                        <span className="text-xs font-mono accent-text">
                          Roll: {f.rollNumber}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(
                      [
                        ['applied', 'Applied'],
                        ['feePaid', 'Fee Paid'],
                        ['cityIntimationReady', 'City Slip'],
                        ['admitCardReady', 'Admit Card'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleFormFlag(f.id, key)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 border cursor-pointer ${
                          f[key]
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {label}
                      </button>
                    ))}
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
                      >
                        Portal <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onUpdateExamForms(examForms.filter((x) => x.id !== f.id))}
                      aria-label={`Delete form ${f.examName}`}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Upcoming Exams</h2>
          {exams.length === 0 ? (
            <p className="text-xs text-slate-500">No exams yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {exams.map((ex) => {
                const isPinned = ex.title === pinnedExamTitle;
                const refToday = todayDate || getLocalDateISO();
                const diffDays = Math.round(
                  (new Date(`${ex.date}T12:00:00`).getTime() -
                    new Date(`${refToday}T12:00:00`).getTime()) /
                    (1000 * 60 * 60 * 24)
                );
                return (
                  <div key={ex.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {ex.title}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums flex items-center gap-1.5 mt-0.5">
                        <Calendar className="w-3 h-3" />
                        <span>{ex.date}</span>
                        <span aria-hidden="true">·</span>
                        <span>{Math.max(0, diffDays)}d left</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPinExam(ex.title)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-lg border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                          isPinned
                            ? 'btn-accent border-transparent'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                        <span>{isPinned ? 'Pinned' : 'Pin'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteExam(ex.id)}
                        aria-label={`Delete exam ${ex.title}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Syllabus Milestones</h2>
          {milestones.length === 0 ? (
            <p className="text-xs text-slate-500">No milestones added yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {milestones.map((m) => (
                <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{m.title}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      Target: {m.date || 'Flexible'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={m.status}
                      aria-label={`Status for milestone ${m.title}`}
                      onChange={(e) => onUpdateMilestone(m.id, e.target.value as TaskStatus)}
                      className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                    >
                      <option value="Pending">Pending</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onDeleteMilestone(m.id)}
                      aria-label={`Delete milestone ${m.title}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Exam-Day Document & Bag Checklist */}
      <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Briefcase className="w-4 h-4 accent-text" />
            <span>Exam-Day Document &amp; Bag Checklist</span>
          </h2>
          <div className="flex items-center gap-2">
            <select
              value={selectedBagKey}
              onChange={(e) => setSelectedBagKey(e.target.value)}
              aria-label="Select exam bag checklist"
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
            >
              <option value="default">General Exam Kit</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title}
                </option>
              ))}
            </select>
            <span className="text-xs font-mono font-semibold accent-text">
              {bagDoneCount}/{EXAM_BAG_ITEMS.length} packed
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {EXAM_BAG_ITEMS.map((item) => {
            const checked = Boolean(activeBagChecks[item.key]);
            return (
              <label
                key={item.key}
                className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  checked
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleBagItem(item.key)}
                  className="rounded cursor-pointer"
                />
                <span>{item.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* 4. Festival / Exam-Travel Holiday Calendar & 25. Pre-Exam 7-Day Taper & Sleep Lock Mode */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 accent-text" />
              <span>Festival & Exam-Travel Holiday Calendar</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mark upcoming travel or family dates — auto-skips daily routine sync, protects your streak, and redistributes key mocks before/after.
            </p>
          </div>
          {onUpdateHolidays && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!holidayDateInput || !holidayLabelInput.trim()) return;
                const next: HolidayDateItem[] = [
                  {
                    id: `hol_${Date.now()}`,
                    date: holidayDateInput,
                    label: holidayLabelInput.trim(),
                  },
                  ...holidayDates.filter((h) => h.date !== holidayDateInput),
                ].sort((a, b) => a.date.localeCompare(b.date));
                await onUpdateHolidays(next);
                setHolidayDateInput('');
                setHolidayLabelInput('');
                setHolidayMsg('Holiday date saved.');
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="date"
                required
                value={holidayDateInput}
                onChange={(e) => setHolidayDateInput(e.target.value)}
                aria-label="Holiday date"
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                required
                value={holidayLabelInput}
                onChange={(e) => setHolidayLabelInput(e.target.value)}
                placeholder="Reason (e.g. Exam Travel to Delhi)"
                className="flex-1 min-w-[160px] px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold cursor-pointer"
              >
                Add Holiday
              </button>
            </form>
          )}
          {holidayMsg && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{holidayMsg}</p>
          )}
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {holidayDates.length === 0 ? (
              <p className="text-xs text-slate-400">No upcoming holidays or travel dates marked.</p>
            ) : (
              holidayDates.map((h) => (
                <div
                  key={h.id}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold accent-text">{h.date}</span>
                    <span className="ml-2 text-slate-800 dark:text-slate-100 font-medium">{h.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {onRedistributeHoliday && (
                      <button
                        type="button"
                        onClick={async () => {
                          const msg = await onRedistributeHoliday(h.date);
                          setHolidayMsg(msg);
                        }}
                        className="text-[11px] font-semibold accent-text hover:underline cursor-pointer"
                      >
                        Redistribute Mocks
                      </button>
                    )}
                    {onUpdateHolidays && (
                      <button
                        type="button"
                        onClick={() => onUpdateHolidays(holidayDates.filter((x) => x.id !== h.id))}
                        aria-label={`Delete holiday ${h.label}`}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Moon className="w-4 h-4 accent-text" />
                <span>Pre-Exam 7-Day Taper &amp; Sleep Lock Mode</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-activates within 7 days of any exam (or toggle manually) to protect sleep and exam-shift focus.
              </p>
            </div>
            {onUpdateTaperSettings && (
              <button
                type="button"
                onClick={() => onUpdateTaperSettings({ taperModeOverride: !taperModeOverride })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 ${
                  taperInfo.active
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {taperInfo.active ? 'Taper Active' : 'Enable Taper'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <label className="text-slate-500">Sleep Lock Bedtime:</label>
            <input
              type="time"
              value={taperBedtime}
              onChange={(e) =>
                onUpdateTaperSettings && onUpdateTaperSettings({ taperBedtime: e.target.value })
              }
              aria-label="Sleep lock bedtime"
              className="px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <span className="text-[11px] font-mono text-slate-400">
              {taperInfo.reason === 'auto'
                ? `Auto-active (${taperInfo.daysLeft}d to ${taperInfo.examTitle})`
                : taperInfo.reason === 'manual'
                  ? 'Manually enabled'
                  : 'Standby (>7d out)'}
            </span>
          </div>

          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
            {taperInfo.protocol.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </div>

      {modalType && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-modal-heading"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 id="exam-modal-heading" className="text-lg font-bold text-slate-900 dark:text-white">
              {modalType === 'exam' ? 'Add Upcoming Exam' : 'Add Syllabus Milestone'}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="ex-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Title
                </label>
                <input
                  id="ex-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ex-date" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Target Date
                </label>
                <input
                  id="ex-date"
                  type="date"
                  required={modalType === 'exam'}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalBusy}
                  className="btn-accent px-4 py-2 text-sm font-semibold rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {modalBusy ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
