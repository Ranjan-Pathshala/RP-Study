import React, { useMemo, useState } from 'react';
import { CalendarPlus, Check, ExternalLink, Eye, FileText, HelpCircle, Printer, RotateCcw, Search } from 'lucide-react';
import { GK_30_DAY_CHECKLIST } from '../data/pdfRoutines';
import { PDF_ASSETS } from '../data/pyqCatalog';
import { GkDayProgress } from '../types/study';
import { computeGkStats } from '../utils/routineEngine';

interface GkChecklistViewProps {
  progress: Record<number, GkDayProgress>;
  selectedDate: string;
  onToggleDay: (day: number, patch: Partial<GkDayProgress>) => Promise<void>;
  onScheduleGkDay: (dayNumber: number, topicSummary: string) => Promise<void>;
}

export const GkChecklistView: React.FC<GkChecklistViewProps> = ({
  progress,
  selectedDate,
  onToggleDay,
  onScheduleGkDay,
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'done' | 'needs-rev' | 'revisions'>('all');
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [quizMode, setQuizMode] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizRevealed, setQuizRevealed] = useState(false);

  const stats = useMemo(() => computeGkStats(progress), [progress]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GK_30_DAY_CHECKLIST.filter((item) => {
      const p = progress[item.day] || { done: false, revised: false };
      if (filter === 'pending' && p.done) return false;
      if (filter === 'done' && !p.done) return false;
      if (filter === 'needs-rev' && (!p.done || p.revised)) return false;
      if (filter === 'revisions' && !item.isRevision) return false;
      if (
        q &&
        !item.staticGk.toLowerCase().includes(q) &&
        !item.coreGs.toLowerCase().includes(q) &&
        !item.currentAffairs.toLowerCase().includes(q) &&
        !item.label.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [filter, progress, query]);

  const quizDeck = useMemo(() => {
    const doneRows = rows.filter((r) => progress[r.day]?.done);
    return doneRows.length > 0 ? doneRows : rows;
  }, [rows, progress]);

  const currentQuizCard = quizDeck[quizIndex % Math.max(1, quizDeck.length)];

  const handleSchedule = async (day: number, staticGk: string, coreGs: string) => {
    setFeedback(null);
    try {
      await onScheduleGkDay(day, `Day ${String(day).padStart(2, '0')} GK: ${staticGk} + ${coreGs}`);
      setFeedback(`Added Day ${String(day).padStart(2, '0')} to ${selectedDate}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not schedule GK slot.');
    }
  };

  const handleQuizGrade = async (mastered: boolean) => {
    if (!currentQuizCard) return;
    await onToggleDay(currentQuizCard.day, { done: true, revised: mastered });
    setQuizRevealed(false);
    setQuizIndex((prev) => (prev + 1) % Math.max(1, quizDeck.length));
    setFeedback(
      mastered
        ? `${currentQuizCard.label} marked Mastered & Revised.`
        : `${currentQuizCard.label} flagged for Needs Revision.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">30-Day GK Checklist</h1>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
            12:00–01:00 PM · 25m Static · 20m Core GS · 15m CA &amp; PYQs
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <span className="text-xs font-mono font-semibold tabular-nums accent-text mr-1">
            {stats.doneCount}/{stats.totalDays} ({stats.percentDone}%) · Rev {stats.revisedCount}
          </span>
          <button
            type="button"
            onClick={() => {
              setQuizMode((q) => !q);
              setQuizIndex(0);
              setQuizRevealed(false);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              quizMode
                ? 'btn-accent'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{quizMode ? 'Exit Quiz Mode' : 'Quiz Mode'}</span>
          </button>
          <a
            href={PDF_ASSETS.masterRoutineBundle}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 accent-text" />
            <span>GK PDF</span>
            <ExternalLink className="w-3 h-3 opacity-60" />
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print A4</span>
          </button>
        </div>
      </div>

      {/* Progress & Filter Toolbar */}
      <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 no-print">
        <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full accent-bg rounded-full transition-all duration-300"
            style={{ width: `${stats.percentDone}%` }}
          />
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            {(
              [
                ['all', 'All'],
                ['pending', 'Pending'],
                ['done', 'Done'],
                ['needs-rev', 'Needs Rev'],
                ['revisions', 'Weekly Rev'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  filter === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search topics..."
              aria-label="Search 30-day GK checklist"
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="p-3 rounded-xl accent-soft-bg border accent-ring text-xs font-medium"
        >
          {feedback}
        </div>
      )}

      {/* Active-Recall Quiz Mode */}
      {quizMode && currentQuizCard ? (
        <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-2xl mx-auto space-y-5 surface-card">
          <div className="flex items-center justify-between text-xs font-mono text-slate-500">
            <span className="font-semibold accent-text">
              Active Recall · {currentQuizCard.label}
            </span>
            <span>
              Card {(quizIndex % quizDeck.length) + 1} / {quizDeck.length}
            </span>
          </div>

          <div className="space-y-2 text-center py-4">
            <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
              Recall all 3 topic pillars before revealing
            </p>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {currentQuizCard.label}: Static GK · Core GS · 2026 CA &amp; Bihar PYQs
            </h2>
          </div>

          {!quizRevealed ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setQuizRevealed(true)}
                className="btn-accent px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>Reveal Topics</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <p className="font-semibold accent-text">Static GK (25m)</p>
                  <p className="text-slate-800 dark:text-slate-200">{currentQuizCard.staticGk}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <p className="font-semibold text-emerald-600 dark:text-emerald-400">Core GS (20m)</p>
                  <p className="text-slate-800 dark:text-slate-200">{currentQuizCard.coreGs}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <p className="font-semibold text-amber-600 dark:text-amber-400">CA, Bihar &amp; PYQs</p>
                  <p className="text-slate-800 dark:text-slate-200">{currentQuizCard.currentAffairs}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleQuizGrade(false)}
                  className="px-4 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Needs Revision</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuizGrade(true)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Mastered (Mark Revised)</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Checklist Table */
        <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Day</th>
                  <th className="py-3 px-4">Static GK (25m)</th>
                  <th className="py-3 px-4">Core GS (20m)</th>
                  <th className="py-3 px-4">CA, Bihar &amp; PYQs (15m)</th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">Done</th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">Rev</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap no-print">Add</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {rows.map((item) => {
                  const state = progress[item.day] || { done: false, revised: false };
                  return (
                    <tr
                      key={item.day}
                      className={
                        item.isRevision
                          ? 'bg-amber-50/50 dark:bg-amber-950/20'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors'
                      }
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold whitespace-nowrap text-slate-900 dark:text-white">
                        {item.label}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-800 dark:text-slate-200">
                        {item.staticGk}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        {item.coreGs}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        {item.currentAffairs}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={state.done}
                          onChange={(e) => onToggleDay(item.day, { done: e.target.checked })}
                          aria-label={`Mark ${item.label} done`}
                          className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={state.revised}
                          onChange={(e) => onToggleDay(item.day, { revised: e.target.checked })}
                          aria-label={`Mark ${item.label} revised`}
                          className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4 text-right no-print">
                        <button
                          type="button"
                          onClick={() => handleSchedule(item.day, item.staticGk, item.coreGs)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>Schedule</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
