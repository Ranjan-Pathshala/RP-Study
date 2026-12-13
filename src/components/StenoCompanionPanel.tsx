import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileSearch,
  Gauge,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DictationPassageEntry,
  LegalPhraseItem,
  StudyHubExtras,
} from '../types/study';
import {
  HOMOPHONE_QUIZ_ITEMS,
  analyzeTranscriptionRedPen,
  computeWpmRampPlan,
} from '../utils/studyToolkit';

interface StenoCompanionPanelProps {
  extras: StudyHubExtras;
  todayDate: string;
  onUpdateExtras: (patch: Partial<StudyHubExtras>) => Promise<void>;
}

export default function StenoCompanionPanel({
  extras,
  todayDate,
  onUpdateExtras,
}: StenoCompanionPanelProps) {
  // 6. Dictation Passage Tracker (Kailash Chandra & Legal Vol 1-24)
  const passages = extras.passageTracker || [];
  const [series, setSeries] = useState<'Kailash Chandra' | 'Legal Court' | 'Editorial'>('Kailash Chandra');
  const [volume, setVolume] = useState(1);
  const [passageNo, setPassageNo] = useState(1);
  const [passageWpm, setPassageWpm] = useState(100);
  const [passageErr, setPassageErr] = useState(0);
  const [passageFilter, setPassageFilter] = useState<'ALL' | 'Kailash Chandra' | 'Legal Court' | 'Editorial'>('ALL');

  // 7. Homophone & Confusion Pair Drill
  const [quizIdx, setQuizIdx] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [quizCorrect, setQuizCorrect] = useState(0);
  const [quizAttempted, setQuizAttempted] = useState(0);

  // 8. Punctuation & Capitalization Red-Pen Checker
  const [redPenText, setRedPenText] = useState('');
  const redPenReport = useMemo(() => analyzeTranscriptionRedPen(redPenText), [redPenText]);

  // 9. Personal Legal & Court Phrasebook Builder
  const phrasebook = extras.legalPhrasebook || [];
  const [phraseInput, setPhraseInput] = useState('');
  const [cueInput, setCueInput] = useState('');
  const [phraseCategory, setPhraseCategory] = useState('High Court');

  // 10. WPM Speed Ramp Planner
  const latestRp =
    extras.rpSkillLogs && extras.rpSkillLogs.length > 0
      ? extras.rpSkillLogs[extras.rpSkillLogs.length - 1]
      : undefined;
  const [curWpm, setCurWpm] = useState(latestRp?.wpm || 80);
  const [targetWpm, setTargetWpm] = useState(120);
  const [avgErr, setAvgErr] = useState(latestRp?.errorPct ?? 0);
  const rampPlan = useMemo(
    () => computeWpmRampPlan(curWpm, targetWpm, avgErr),
    [curWpm, targetWpm, avgErr]
  );

  const filteredPassages = useMemo(() => {
    if (passageFilter === 'ALL') return passages;
    return passages.filter((p) => p.series === passageFilter);
  }, [passages, passageFilter]);

  const handleLogPassage = async (e: React.FormEvent) => {
    e.preventDefault();
    const entry: DictationPassageEntry = {
      id: `pass_${Date.now()}`,
      series,
      volume: Math.max(1, Math.min(24, Number(volume) || 1)),
      passageNo: Math.max(1, Math.min(50, Number(passageNo) || 1)),
      date: todayDate,
      wpm: Math.max(60, Math.min(140, Number(passageWpm) || 100)),
      errorPct: Math.max(0, Math.min(100, Number(passageErr) || 0)),
    };
    await onUpdateExtras({ passageTracker: [entry, ...passages] });
    setPassageNo((n) => (n < 24 ? n + 1 : 1));
  };

  const handleDeletePassage = async (id: string) => {
    await onUpdateExtras({ passageTracker: passages.filter((p) => p.id !== id) });
  };

  const currentQuestion = HOMOPHONE_QUIZ_ITEMS[quizIdx % HOMOPHONE_QUIZ_ITEMS.length];
  const handleAnswerHomophone = (choice: string) => {
    if (selectedChoice) return;
    setSelectedChoice(choice);
    setQuizAttempted((n) => n + 1);
    if (choice === currentQuestion.answer) {
      setQuizCorrect((c) => c + 1);
    }
  };

  const handleNextHomophone = () => {
    setSelectedChoice(null);
    setQuizIdx((i) => (i + 1) % HOMOPHONE_QUIZ_ITEMS.length);
  };

  const handleAddPhrase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phraseInput.trim()) return;
    const item: LegalPhraseItem = {
      id: `lp_${Date.now()}`,
      phrase: phraseInput.trim(),
      cue: cueInput.trim() || 'Custom Pitman outline',
      category: phraseCategory,
    };
    await onUpdateExtras({ legalPhrasebook: [item, ...phrasebook] });
    setPhraseInput('');
    setCueInput('');
  };

  const handleDeletePhrase = async (id: string) => {
    await onUpdateExtras({ legalPhrasebook: phrasebook.filter((p) => p.id !== id) });
  };

  return (
    <div className="space-y-6 pt-2">
      {/* Row 1: Kailash Chandra & Legal Passage Tracker + Homophone Confusion Quiz */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 6. Dictation Passage Tracker */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 accent-text" />
                <span>Dictation Passage Tracker (KC & Legal Vol 1–24)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Log completed passages so you never unknowingly repeat the same dictation.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold accent-text">
              {passages.length} logged
            </span>
          </div>

          <form onSubmit={handleLogPassage} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select
              aria-label="Passage series"
              value={series}
              onChange={(e) => setSeries(e.target.value as typeof series)}
              className="col-span-2 px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option value="Kailash Chandra">Kailash Chandra</option>
              <option value="Legal Court">Legal Court</option>
              <option value="Editorial">Editorial</option>
            </select>
            <input
              type="number"
              min={1}
              max={24}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Volume number"
              placeholder="Vol #"
              title="Volume number"
              className="min-w-0 px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
            />
            <input
              type="number"
              min={1}
              max={50}
              value={passageNo}
              onChange={(e) => setPassageNo(Number(e.target.value))}
              aria-label="Passage number"
              placeholder="Ex #"
              title="Passage / Exercise number"
              className="min-w-0 px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
            />
            <input
              type="number"
              min={60}
              max={140}
              value={passageWpm}
              onChange={(e) => setPassageWpm(Number(e.target.value))}
              aria-label="Dictation WPM"
              placeholder="WPM"
              title="Dictation WPM"
              className="min-w-0 px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
            />
            <input
              type="number"
              step="0.1"
              min={0}
              max={100}
              value={passageErr}
              onChange={(e) => setPassageErr(Number(e.target.value))}
              aria-label="Error percent"
              placeholder="Err %"
              title="Error percentage"
              className="min-w-0 px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
            />
            <button
              type="submit"
              aria-label="Log completed passage"
              className="col-span-2 px-3 py-2 rounded-lg btn-accent text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Passage</span>
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'Kailash Chandra', 'Legal Court', 'Editorial'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPassageFilter(tab)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  passageFilter === tab
                    ? 'accent-bg text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filteredPassages.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No passages logged in this filter yet.</p>
            ) : (
              filteredPassages.map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {p.series} · Vol {p.volume} · Ex #{p.passageNo}
                    </span>
                    <span className="ml-2 text-[11px] font-mono text-slate-500">
                      {p.wpm} WPM ·{' '}
                      <span className={p.errorPct <= 3 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 font-semibold'}>
                        {p.errorPct}% err
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono text-slate-400">{p.date}</span>
                    <button
                      type="button"
                      onClick={() => handleDeletePassage(p.id)}
                      aria-label={`Delete ${p.series} volume ${p.volume} exercise ${p.passageNo}`}
                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 7. Common Homophone & Confusion Pair Drill */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 accent-text" />
                <span>Steno Homophone & Confusion Pair Drill</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Eliminate -4 full-mistake traps like counsel/council & affect/effect.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              {quizCorrect}/{quizAttempted} right
            </span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase text-slate-500">
              <span>{currentQuestion.pair}</span>
              <span>
                Pair {(quizIdx % HOMOPHONE_QUIZ_ITEMS.length) + 1}/{HOMOPHONE_QUIZ_ITEMS.length}
              </span>
            </div>
            <p className="text-sm font-medium text-slate-900 dark:text-white leading-relaxed">
              {currentQuestion.sentence}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {currentQuestion.options.map((opt) => {
                const isChosen = selectedChoice === opt;
                const isRight = opt === currentQuestion.answer;
                let cls =
                  'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-indigo-400';
                if (selectedChoice) {
                  if (isRight) {
                    cls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 font-bold';
                  } else if (isChosen) {
                    cls = 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300';
                  }
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleAnswerHomophone(opt)}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${cls}`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {selectedChoice && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <p className="text-xs text-slate-600 dark:text-slate-300">{currentQuestion.tip}</p>
                <button
                  type="button"
                  onClick={handleNextHomophone}
                  className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Next Pair →
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Row 2: Punctuation & Capitalization Red-Pen Checker + WPM Speed Ramp Planner */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 8. Punctuation & Capitalization Red-Pen Checker */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSearch className="w-4 h-4 accent-text" />
                <span>Punctuation & Capitalization Red-Pen Checker</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste your RP Skill transcription to catch double spaces, repeated words & cap slips offline.
              </p>
            </div>
            {redPenText.trim() && (
              <span
                className={`text-xs font-mono font-bold ${
                  redPenReport.issues.length === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                Cleanliness: {redPenReport.cleanScore}%
              </span>
            )}
          </div>

          <textarea
            rows={4}
            value={redPenText}
            onChange={(e) => setRedPenText(e.target.value)}
            placeholder="Paste your typed shorthand transcription here (e.g. the supreme court  held that the the petitioner must comply ,otherwise relief fails)..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white resize-y"
          />

          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-mono">
              {redPenReport.wordCount} words · {redPenReport.sentenceCount} sentences · {redPenReport.issues.length} flag(s)
            </span>
            {redPenText && (
              <button
                type="button"
                onClick={() => setRedPenText('')}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Clear
              </button>
            )}
          </div>

          {redPenText.trim() && (
            <div className="max-h-36 overflow-y-auto space-y-1.5">
              {redPenReport.issues.length === 0 ? (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Clean passage! Zero spacing, duplicate-word, or capitalization red flags.</span>
                </div>
              ) : (
                redPenReport.issues.map((issue, idx) => (
                  <div
                    key={`${issue.type}-${idx}`}
                    className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-medium">{issue.message}</p>
                      <p className="text-[11px] font-mono opacity-80">{issue.excerpt}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        {/* 10. WPM Speed Ramp Planner (80 -> 100 -> 110 -> 120 WPM) */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Gauge className="w-4 h-4 accent-text" />
                <span>WPM Speed Ramp Planner (80 → 120 WPM)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Accuracy-gated milestone ladder so you climb speed without breaking ≤3% error rate.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold accent-text">
              ~{rampPlan.totalWeeks}w to {targetWpm} WPM
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="text-[11px] text-slate-500 space-y-1">
              <span>Current WPM</span>
              <input
                type="number"
                min={60}
                max={130}
                value={curWpm}
                onChange={(e) => setCurWpm(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-[11px] text-slate-500 space-y-1">
              <span>Target WPM</span>
              <select
                value={targetWpm}
                onChange={(e) => setTargetWpm(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value={100}>100 WPM (AHC/SSC C)</option>
                <option value={110}>110 WPM (DHC SPA)</option>
                <option value={120}>120 WPM (Cushion)</option>
              </select>
            </label>
            <label className="text-[11px] text-slate-500 space-y-1">
              <span>Avg Error %</span>
              <input
                type="number"
                step="0.1"
                min={0}
                max={20}
                value={avgErr}
                onChange={(e) => setAvgErr(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <div
            className={`p-2.5 rounded-xl text-xs font-medium ${
              rampPlan.accuracyGatePassed
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-900'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-900'
            }`}
          >
            {rampPlan.gateMessage}
          </div>

          <div className="space-y-1.5">
            {rampPlan.steps.map((step) => (
              <div
                key={step.tierWpm}
                className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between ${
                  step.status === 'achieved'
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : step.status === 'current'
                      ? 'accent-ring accent-soft-bg'
                      : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {step.tierWpm} WPM
                  </span>
                  <span className="ml-2 text-slate-600 dark:text-slate-300">{step.label}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {step.status === 'achieved'
                    ? 'Achieved'
                    : `${step.dailyPassages} passages/day · ${step.weeksNeeded}w`}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Row 3: 9. Personal Legal & Court Phrasebook Builder + Printable PDF Sheet */}
      <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Personal Legal & Court Phrasebook Builder
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Save High Court / SC judicial phrases with Pitman outline cues and print a clean revision sheet.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Phrasebook PDF</span>
          </button>
        </div>

        <form onSubmit={handleAddPhrase} className="no-print grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={phraseInput}
            onChange={(e) => setPhraseInput(e.target.value)}
            placeholder="Legal phrase (e.g. Writ of Certiorari)"
            className="sm:col-span-5 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={cueInput}
            onChange={(e) => setCueInput(e.target.value)}
            placeholder="Pitman stroke / pronunciation cue"
            className="sm:col-span-4 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <select
            value={phraseCategory}
            onChange={(e) => setPhraseCategory(e.target.value)}
            aria-label="Phrase category"
            className="sm:col-span-2 px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option>High Court</option>
            <option>Constitutional</option>
            <option>Latin Maxim</option>
            <option>Statutory</option>
            <option>Drafting</option>
          </select>
          <button
            type="submit"
            className="sm:col-span-1 px-3 py-2 rounded-lg btn-accent text-xs font-semibold cursor-pointer"
          >
            Add
          </button>
        </form>

        {phrasebook.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            No legal phrases saved yet. Add your first High Court or Pitman outline phrase above.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {phrasebook.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{item.phrase}</p>
                  <p className="text-[11px] font-mono accent-text mt-0.5">{item.cue}</p>
                  <p className="text-[10px] text-slate-400 mt-1">{item.category}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeletePhrase(item.id)}
                  aria-label={`Delete phrase ${item.phrase}`}
                  className="no-print text-slate-400 hover:text-red-500 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
