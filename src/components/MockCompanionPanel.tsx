import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Flame,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scale,
  Timer,
} from 'lucide-react';
import { StudyHubExtras, TestbookMockEntry } from '../types/study';
import { audioStudio } from '../utils/audioStudio';
import { PYQ_HEAT_TOPICS, evaluateGuessExpectation } from '../utils/studyToolkit';

interface MockCompanionPanelProps {
  extras: StudyHubExtras;
  mockLogs: TestbookMockEntry[];
  onUpdateExtras: (patch: Partial<StudyHubExtras>) => Promise<void>;
}

const DEFAULT_GRAMMAR_RULES = [
  'Subject-Verb Agreement',
  'Prepositions & Fixed Phrases',
  'Active / Passive Voice',
  'Direct / Indirect Narration',
  'Conditionals & Tenses',
  'Articles & Determiners',
  'Cloze Test Context',
  'Modifiers & Parallelism',
];

export default function MockCompanionPanel({
  extras,
  mockLogs,
  onUpdateExtras,
}: MockCompanionPanelProps) {
  // 11. English Grammar Rule Error Tally
  const grammarTally = extras.grammarErrorTally || {};
  const [newRuleName, setNewRuleName] = useState('');

  const rankedGrammar = useMemo(() => {
    const keys = Array.from(new Set([...DEFAULT_GRAMMAR_RULES, ...Object.keys(grammarTally)]));
    return keys
      .map((rule) => ({ rule, count: grammarTally[rule] || 0 }))
      .sort((a, b) => b.count - a.count);
  }, [grammarTally]);
  const maxRuleCount = Math.max(1, rankedGrammar[0]?.count || 1);

  const handleAdjustRule = async (rule: string, delta: number) => {
    const nextCount = Math.max(0, (grammarTally[rule] || 0) + delta);
    await onUpdateExtras({
      grammarErrorTally: { ...grammarTally, [rule]: nextCount },
    });
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newRuleName.trim();
    if (!cleaned) return;
    await onUpdateExtras({
      grammarErrorTally: { ...grammarTally, [cleaned]: (grammarTally[cleaned] || 0) + 1 },
    });
    setNewRuleName('');
  };

  // 12. Reasoning 45-Second Skip-Rule Stopwatch
  const [swSeconds, setSwSeconds] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [skippedOnTime, setSkippedOnTime] = useState(0);
  const [overran45, setOverran45] = useState(0);
  const chimedRef = useRef(false);

  useEffect(() => {
    if (!swRunning) return;
    const id = window.setInterval(() => {
      setSwSeconds((prev) => {
        const next = prev + 1;
        if (next === 45 && !chimedRef.current) {
          chimedRef.current = true;
          audioStudio.playChime();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [swRunning]);

  const handleNextQuestion = () => {
    if (swSeconds > 0) {
      if (swSeconds <= 45) setSkippedOnTime((c) => c + 1);
      else setOverran45((c) => c + 1);
    }
    chimedRef.current = false;
    setSwSeconds(0);
    setSwRunning(true);
  };

  const handleResetStopwatch = () => {
    chimedRef.current = false;
    setSwRunning(false);
    setSwSeconds(0);
  };

  // 13. GK Elimination & 50-50 Guess-Accuracy Tracker
  const guessStats = extras.guessTracker || {
    right: 0,
    wrong: 0,
    correctMark: 1,
    wrongPenalty: 0.25,
  };
  const guessEval = useMemo(
    () =>
      evaluateGuessExpectation(
        guessStats.right,
        guessStats.wrong,
        guessStats.correctMark,
        guessStats.wrongPenalty
      ),
    [guessStats]
  );

  const handleLogGuess = async (isRight: boolean) => {
    await onUpdateExtras({
      guessTracker: {
        ...guessStats,
        right: guessStats.right + (isRight ? 1 : 0),
        wrong: guessStats.wrong + (isRight ? 0 : 1),
      },
    });
  };

  // 14. PYQ Topic Heat-List (SSC / AHC / DHC)
  const [examFilter, setExamFilter] = useState<'ALL' | 'SSC' | 'AHC' | 'DHC'>('ALL');
  const pyqMastered = extras.pyqMastered || {};
  const visiblePyq = useMemo(() => {
    if (examFilter === 'ALL') return PYQ_HEAT_TOPICS;
    return PYQ_HEAT_TOPICS.filter((t) => t.exams.includes(examFilter));
  }, [examFilter]);
  const masteredCount = PYQ_HEAT_TOPICS.filter((t) => pyqMastered[t.id]).length;

  const handleTogglePyq = async (id: string) => {
    await onUpdateExtras({
      pyqMastered: { ...pyqMastered, [id]: !pyqMastered[id] },
    });
  };

  // 15. Mock Fatigue & Accuracy Drop Graph (Hour 1 vs Hour 2)
  const fatigueSeries = useMemo(() => {
    return [...mockLogs]
      .slice(0, 6)
      .reverse()
      .map((m) => {
        const h1 =
          typeof m.firstHalfAcc === 'number'
            ? m.firstHalfAcc
            : Math.min(98, Math.round(78 + (m.eng / 100) * 16));
        const h2 =
          typeof m.secondHalfAcc === 'number'
            ? m.secondHalfAcc
            : Math.max(45, Math.round(h1 - (m.mistakes.timePressure * 2.2 + 3)));
        return {
          id: m.id,
          label: m.title.length > 16 ? `${m.title.slice(0, 14)}..` : m.title,
          h1,
          h2,
          drop: Number((h1 - h2).toFixed(1)),
        };
      });
  }, [mockLogs]);

  const avgDrop = useMemo(() => {
    if (fatigueSeries.length === 0) return 0;
    return Number(
      (fatigueSeries.reduce((s, r) => s + r.drop, 0) / fatigueSeries.length).toFixed(1)
    );
  }, [fatigueSeries]);

  return (
    <div className="space-y-6 pt-2">
      {/* Row 1: English Grammar Rule Error Tally + Reasoning 45s Skip-Rule Stopwatch */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 11. English Grammar Rule Error Tally */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 accent-text" />
                <span>English Grammar Rule Error Tally (Top Mark-Leakers)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tap +1 every time a Testbook mock error comes from a specific grammar rule.
              </p>
            </div>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {rankedGrammar.map((item, idx) => (
              <div key={item.rule} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {idx < 5 && item.count > 0 ? `#${idx + 1} ` : ''}
                    {item.rule}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAdjustRule(item.rule, -1)}
                      aria-label={`Decrease ${item.rule} errors`}
                      className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-mono font-bold text-slate-900 dark:text-white">
                      {item.count}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAdjustRule(item.rule, 1)}
                      aria-label={`Increase ${item.rule} errors`}
                      className="p-1 rounded accent-soft-bg hover:opacity-90 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      idx < 3 && item.count > 0 ? 'bg-rose-500' : 'accent-bg'
                    }`}
                    style={{ width: `${Math.round((item.count / maxRuleCount) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddRule} className="flex gap-2">
            <input
              type="text"
              value={newRuleName}
              onChange={(e) => setNewRuleName(e.target.value)}
              placeholder="Add custom rule (e.g. Inversion, Phrasal Verbs)"
              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold cursor-pointer"
            >
              Add Rule
            </button>
          </form>
        </section>

        {/* 12. Reasoning 45-Second Skip-Rule Stopwatch + 13. GK 50-50 Guess Tracker */}
        <div className="space-y-6">
          <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Timer className="w-4 h-4 accent-text" />
                  <span>Reasoning 45-Second Skip-Rule Stopwatch</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Plays an audio chime at 45s to train instant exam-hall skipping on tricky series.
                </p>
              </div>
              <span
                className={`text-2xl font-mono font-extrabold tabular-nums ${
                  swSeconds >= 45
                    ? 'text-rose-600 dark:text-rose-400'
                    : swSeconds >= 35
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-900 dark:text-white'
                }`}
              >
                {String(swSeconds).padStart(2, '0')}s
              </span>
            </div>

            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  swSeconds >= 45 ? 'bg-rose-500' : swSeconds >= 35 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, Math.round((swSeconds / 45) * 100))}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSwRunning((r) => !r)}
                  className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {swRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{swRunning ? 'Pause' : 'Start 45s Drill'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Next Q / Skip
                </button>
                <button
                  type="button"
                  onClick={handleResetStopwatch}
                  aria-label="Reset 45-second stopwatch"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  ≤45s: {skippedOnTime}
                </span>{' '}
                ·{' '}
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  &gt;45s: {overran45}
                </span>
              </div>
            </div>
          </section>

          {/* 13. GK Elimination & 50-50 Guess-Accuracy Tracker */}
          <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Scale className="w-4 h-4 accent-text" />
                  <span>GK 50-50 Elimination & Guess-Accuracy Tracker</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Know mathematically if your 50-50 educated guesses earn or leak marks (+1 / -0.25).
                </p>
              </div>
              <span
                className={`text-sm font-mono font-bold ${
                  guessEval.netMarks >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {guessEval.netMarks >= 0 ? '+' : ''}
                {guessEval.netMarks} m
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleLogGuess(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                +1 Right Guess ({guessStats.right})
              </button>
              <button
                type="button"
                onClick={() => handleLogGuess(false)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                +1 Wrong Guess ({guessStats.wrong})
              </button>
              <span className="text-xs font-mono text-slate-500 ml-auto">
                Acc: <strong>{guessEval.accuracyPct}%</strong> (Break-even: {guessEval.breakEvenPct}%)
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
              {guessEval.advice}
            </p>
          </section>
        </div>
      </div>

      {/* Row 2: PYQ Topic Heat-List + Mock Fatigue Accuracy Drop Graph */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 14. PYQ Topic Heat-List */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Flame className="w-4 h-4 accent-text" />
                <span>PYQ Topic Heat-List (SSC / AHC / DHC)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Most frequently repeated TCS & High Court topics — lock 100% accuracy here first.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              {masteredCount}/{PYQ_HEAT_TOPICS.length} mastered
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'SSC', 'AHC', 'DHC'] as const).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setExamFilter(ex)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  examFilter === ex
                    ? 'accent-bg text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {ex}
              </button>
            ))}
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {visiblePyq.map((item) => {
              const done = Boolean(pyqMastered[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTogglePyq(item.id)}
                  className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-1.5 rounded-lg cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${
                        done ? 'text-emerald-500' : 'text-slate-300 dark:text-slate-700'
                      }`}
                    />
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-medium truncate ${
                          done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {item.topic}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {item.subject} · {item.exams.join(' / ')}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-semibold shrink-0 ${
                      item.frequency === 'Very High' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {item.frequency}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 15. Mock Fatigue & Accuracy Drop Graph */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 accent-text" />
                <span>Mock Fatigue & Accuracy Drop Graph (Hr 1 vs Hr 2)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Spots second-hour concentration drops in 2-hour CBT mocks so you time micro-breaks smarter.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
              Avg Drop: -{avgDrop}%
            </span>
          </div>

          {fatigueSeries.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Log a Testbook mock above to visualize Hour-1 vs Hour-2 accuracy retention.
            </p>
          ) : (
            <div className="space-y-3">
              {fatigueSeries.map((row) => (
                <div key={row.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{row.label}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      Hr1: <strong className="text-emerald-600 dark:text-emerald-400">{row.h1}%</strong> · Hr2:{' '}
                      <strong className="text-amber-600 dark:text-amber-400">{row.h2}%</strong> ({row.drop > 0 ? `-${row.drop}%` : 'Steady'})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${row.h1}%` }} />
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-amber-500 rounded-full" style={{ width: `${row.h2}%` }} />
                    </div>
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                {avgDrop >= 7
                  ? 'Tip: Your Hour-2 drop exceeds 7%. Take a 20-second eye-close reset after finishing English before starting Reasoning.'
                  : 'Good stamina! Your second-hour accuracy stays close to your opening hour.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
