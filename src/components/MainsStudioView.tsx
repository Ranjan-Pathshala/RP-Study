import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookMarked,
  Calculator,
  CheckSquare,
  FileText,
  Languages,
  ListChecks,
  Pause,
  Play,
  Plus,
  Quote,
  RotateCcw,
  Save,
  Scale,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import {
  EssayDraft,
  EssayQuoteItem,
  EssayRubricScore,
  PitmanDrillItem,
  StudyGroup,
  StudyHubExtras,
} from '../types/study';
import {
  FORMATTING_AUDIT_ITEMS,
  calculateShorthandAccuracy,
  countWords,
  evaluateEssayStructure,
} from '../utils/studyToolkit';
import { audioStudio } from '../utils/audioStudio';
import StenoCompanionPanel from './StenoCompanionPanel';

interface MainsStudioViewProps {
  extras: StudyHubExtras;
  todayDate: string;
  groups: StudyGroup[];
  onUpdateExtras: (patch: Partial<StudyHubExtras>) => Promise<void>;
  onAddFlashcard: (question: string, answer: string, subject: string) => Promise<void>;
  onShareToGroup: (groupId: string, text: string) => Promise<void>;
}

type MainsTab = 'essay' | 'editorial' | 'audit' | 'steno';

const DHC_STAGES = [
  { label: 'Essay (250w)', mins: 40 },
  { label: 'Formal Letter', mins: 15 },
  { label: 'Grammar & Comp', mins: 25 },
  { label: 'Translation', mins: 20 },
  { label: 'Audit & Proof', mins: 20 },
];

const LETTER_TEMPLATES: Record<string, { intro: string; body: string; conclusion: string }> = {
  'Formal Letter': {
    intro:
      'To,\nThe Registrar General,\nHigh Court of Delhi, New Delhi.\nSubject: Application regarding administrative inquiry.',
    body: 'Respected Sir/Madam,\nWith due respect, I wish to bring to your kind notice the relevant facts concisely and chronologically for necessary official action.',
    conclusion:
      'I shall remain grateful for your prompt consideration.\nYours faithfully,\n[Name]',
  },
  'Official Notice': {
    intro: 'OFFICE OF THE REGISTRAR · NOTICE\nRef. No.: ____  Date: ____',
    body: 'All concerned candidates and staff members are hereby informed of the updated procedural schedule and mandatory compliance guidelines.',
    conclusion: 'By Order,\nAdministrative Officer',
  },
  'Precis (1/3rd)': {
    intro: 'Title: [Concise 4–6 Word Heading]',
    body: 'Summarize only the central thesis and supporting arguments in your own words without examples or quotations.',
    conclusion: 'Concluding synthesis sentence capturing the author’s core stance.',
  },
};

export default function MainsStudioView({
  extras,
  todayDate,
  groups,
  onUpdateExtras,
  onAddFlashcard,
  onShareToGroup,
}: MainsStudioViewProps) {
  const [subTab, setSubTab] = useState<MainsTab>('essay');

  // Chained 120-min DHC Timer
  const [stageIdx, setStageIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(DHC_STAGES[0].mins * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  // Essay & Letter Composer
  const [draftType, setDraftType] = useState<'Essay' | 'Letter' | 'Precis'>('Essay');
  const [essayTitle, setEssayTitle] = useState('');
  const [intro, setIntro] = useState('');
  const [body, setBody] = useState('');
  const [conclusion, setConclusion] = useState('');
  const [precisSourceWords, setPrecisSourceWords] = useState(360);
  const [selectedGroupId, setSelectedGroupId] = useState(groups[0]?.id || '');
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Editorial Skeleton
  const [edTopic, setEdTopic] = useState('');
  const [edIssue, setEdIssue] = useState('');
  const [edPoints, setEdPoints] = useState('');
  const [edConclusion, setEdConclusion] = useState('');

  // Translation Pad
  const [direction, setDirection] = useState<'HI-EN' | 'EN-HI'>('HI-EN');
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [termFront, setTermFront] = useState('');
  const [termBack, setTermBack] = useState('');
  const [cardFeedback, setCardFeedback] = useState<string | null>(null);

  // MS Word Audit Checklist
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [auditNotes, setAuditNotes] = useState('');

  // Landmark Judgments
  const [caseName, setCaseName] = useState('');
  const [caseYear, setCaseYear] = useState('');
  const [caseArticle, setCaseArticle] = useState('');
  const [caseHolding, setCaseHolding] = useState('');
  const [judgmentSearch, setJudgmentSearch] = useState('');

  // Essay Self-Grading Rubric (/40)
  const [rubric, setRubric] = useState<EssayRubricScore>({
    structure: 6,
    legal: 6,
    grammar: 6,
    wordLimit: 7,
    conclusion: 6,
  });

  // Essay Quote Bank
  const [quoteSearch, setQuoteSearch] = useState('');
  const [newQuoteCategory, setNewQuoteCategory] = useState('Judiciary');
  const [newQuoteText, setNewQuoteText] = useState('');
  const [newQuoteCitation, setNewQuoteCitation] = useState('');

  // Shorthand -4/-2 & SSC % Calculator
  const [stenoWords, setStenoWords] = useState(550);
  const [stenoFull, setStenoFull] = useState(5);
  const [stenoHalf, setStenoHalf] = useState(8);
  const [stenoFeedback, setStenoFeedback] = useState<string | null>(null);

  // Pitman 10x Mistake-Outline Drill
  const [newPitmanWord, setNewPitmanWord] = useState('');

  useEffect(() => {
    if (!selectedGroupId && groups[0]?.id) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (!timerRunning || secondsLeft > 0) return;
    audioStudio.playChime();
    if (stageIdx < DHC_STAGES.length - 1) {
      const next = stageIdx + 1;
      setStageIdx(next);
      setSecondsLeft(DHC_STAGES[next].mins * 60);
    } else {
      setTimerRunning(false);
    }
  }, [secondsLeft, timerRunning, stageIdx]);

  const essayStats = useMemo(
    () => evaluateEssayStructure(intro, body, conclusion),
    [intro, body, conclusion]
  );

  const precisLimit = Math.max(10, Math.round(precisSourceWords / 3));
  const auditScore = useMemo(() => {
    const passed = FORMATTING_AUDIT_ITEMS.filter((item) => checks[item.key]).length;
    return Math.round((passed / FORMATTING_AUDIT_ITEMS.length) * 100);
  }, [checks]);

  const filteredJudgments = useMemo(() => {
    const q = judgmentSearch.trim().toLowerCase();
    const list = extras.judgments || [];
    if (!q) return list;
    return list.filter(
      (j) =>
        j.caseName.toLowerCase().includes(q) ||
        j.article.toLowerCase().includes(q) ||
        j.holding.toLowerCase().includes(q)
    );
  }, [extras.judgments, judgmentSearch]);

  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    const list = extras.essayQuotes || [];
    if (!q) return list;
    return list.filter(
      (item) =>
        item.category.toLowerCase().includes(q) ||
        item.text.toLowerCase().includes(q) ||
        item.citation.toLowerCase().includes(q)
    );
  }, [extras.essayQuotes, quoteSearch]);

  const rubricTotal =
    rubric.structure +
    rubric.legal +
    rubric.grammar +
    rubric.wordLimit +
    rubric.conclusion;

  const stenoCalc = useMemo(
    () => calculateShorthandAccuracy(Math.max(1, stenoWords || 50), stenoFull, stenoHalf, 120),
    [stenoWords, stenoFull, stenoHalf]
  );

  const pitmanDrills: PitmanDrillItem[] = extras.pitmanDrills || [];

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleSelectStage = (idx: number) => {
    setStageIdx(idx);
    setSecondsLeft(DHC_STAGES[idx].mins * 60);
    setTimerRunning(false);
  };

  const handleApplyTemplate = (key: string) => {
    const tpl = LETTER_TEMPLATES[key];
    if (!tpl) return;
    setDraftType(key === 'Precis (1/3rd)' ? 'Precis' : 'Letter');
    setEssayTitle(key);
    setIntro(tpl.intro);
    setBody(tpl.body);
    setConclusion(tpl.conclusion);
  };

  const handleSaveEssay = async () => {
    if (!essayTitle.trim() && essayStats.totalWords === 0) return;
    const entry: EssayDraft = {
      id: `essay-${Date.now()}`,
      date: todayDate,
      title: essayTitle.trim() || `${draftType} Draft (${essayStats.totalWords}w)`,
      targetType: draftType,
      intro,
      body,
      conclusion,
      sourceWords: draftType === 'Precis' ? precisSourceWords : undefined,
    };
    try {
      await onUpdateExtras({ essays: [entry, ...(extras.essays || [])] });
      setShareFeedback('Draft saved.');
    } catch (err) {
      setShareFeedback(err instanceof Error ? err.message : 'Unable to save draft.');
    }
    window.setTimeout(() => setShareFeedback(null), 2400);
  };

  const handlePostPeerReview = async () => {
    if (!selectedGroupId) return;
    const fullText = [
      `[${draftType} Peer Review · ${essayStats.totalWords}w] ${essayTitle || 'Untitled'}`,
      intro.trim(),
      body.trim(),
      conclusion.trim(),
    ]
      .filter(Boolean)
      .join('\n\n');
    if (!fullText.trim()) return;
    try {
      await onShareToGroup(selectedGroupId, fullText);
      setShareFeedback('Posted to study group chat.');
    } catch (err) {
      setShareFeedback(err instanceof Error ? err.message : 'Unable to post to group.');
    }
    window.setTimeout(() => setShareFeedback(null), 2600);
  };

  const handleSaveEditorial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edTopic.trim()) return;
    const entry = {
      id: `ed-${Date.now()}`,
      date: todayDate,
      topic: edTopic.trim(),
      issue: edIssue.trim(),
      points: edPoints.trim(),
      conclusion: edConclusion.trim(),
    };
    try {
      await onUpdateExtras({ editorials: [entry, ...(extras.editorials || [])] });
      setEdTopic('');
      setEdIssue('');
      setEdPoints('');
      setEdConclusion('');
      setShareFeedback('Editorial skeleton saved.');
    } catch (err) {
      setShareFeedback(err instanceof Error ? err.message : 'Unable to save editorial.');
    }
    window.setTimeout(() => setShareFeedback(null), 2400);
  };

  const handleSaveTranslation = async () => {
    if (!sourceText.trim() && !translatedText.trim()) return;
    const entry = {
      id: `tr-${Date.now()}`,
      date: todayDate,
      direction,
      sourceText: sourceText.trim(),
      translatedText: translatedText.trim(),
    };
    try {
      await onUpdateExtras({ translations: [entry, ...(extras.translations || [])] });
      setSourceText('');
      setTranslatedText('');
      setCardFeedback('Translation passage saved.');
    } catch (err) {
      setCardFeedback(err instanceof Error ? err.message : 'Unable to save passage.');
    }
    window.setTimeout(() => setCardFeedback(null), 2400);
  };

  const handleSaveGlossaryCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termFront.trim() || !termBack.trim()) return;
    try {
      await onAddFlashcard(termFront.trim(), termBack.trim(), 'Legal Glossary');
      setTermFront('');
      setTermBack('');
      setCardFeedback('Added to Flashcards.');
    } catch (err) {
      setCardFeedback(err instanceof Error ? err.message : 'Unable to save card.');
    }
    window.setTimeout(() => setCardFeedback(null), 2200);
  };

  const handleSaveFormattingAudit = async () => {
    const entry = {
      id: `fmt-${Date.now()}`,
      date: todayDate,
      checks: { ...checks },
      score: auditScore,
      notes: auditNotes.trim(),
    };
    try {
      await onUpdateExtras({
        formattingAudits: [entry, ...(extras.formattingAudits || [])],
      });
      setAuditNotes('');
    } catch {
      // handled gracefully
    }
  };

  const handleAddJudgment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseName.trim() || !caseHolding.trim()) return;
    const entry = {
      id: `jd-${Date.now()}`,
      caseName: caseName.trim(),
      year: caseYear.trim() || '2024',
      article: caseArticle.trim() || 'Art. 21',
      holding: caseHolding.trim(),
    };
    try {
      await onUpdateExtras({ judgments: [entry, ...(extras.judgments || [])] });
      setCaseName('');
      setCaseYear('');
      setCaseArticle('');
      setCaseHolding('');
    } catch {
      // handled gracefully
    }
  };

  const handleSaveRubric = async () => {
    const key = essayTitle.trim() || `draft-${todayDate}`;
    await onUpdateExtras({
      essayRubrics: {
        ...(extras.essayRubrics || {}),
        [key]: rubric,
      },
    });
    setShareFeedback(`Rubric ${rubricTotal}/40 saved.`);
    window.setTimeout(() => setShareFeedback(null), 2200);
  };

  const handleAddQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuoteText.trim()) return;
    const item: EssayQuoteItem = {
      id: `eq-${Date.now()}`,
      category: newQuoteCategory.trim() || 'General',
      text: newQuoteText.trim(),
      citation: newQuoteCitation.trim() || 'Reference',
    };
    await onUpdateExtras({ essayQuotes: [item, ...(extras.essayQuotes || [])] });
    setNewQuoteText('');
    setNewQuoteCitation('');
  };

  const handleInsertQuote = (quote: EssayQuoteItem, target: 'body' | 'conclusion') => {
    const formatted = `"${quote.text}" (${quote.citation})`;
    if (target === 'body') {
      setBody((prev) => (prev.trim() ? `${prev.trim()} ${formatted}` : formatted));
    } else {
      setConclusion((prev) => (prev.trim() ? `${prev.trim()} ${formatted}` : formatted));
    }
  };

  const handleSaveStenoToRp = async () => {
    const estimatedWpm = stenoWords === 550 ? 110 : stenoWords === 500 ? 100 : stenoWords === 1000 ? 100 : 80;
    const entry = {
      id: `rp-${Date.now()}`,
      date: todayDate,
      wpm: estimatedWpm,
      errorPct: stenoCalc.sscErrorPct,
      passageType: `Shorthand Audit (${stenoWords}w)`,
      notes: `Full: ${stenoFull}, Half: ${stenoHalf} · DHC Net ${stenoCalc.dhcNetMarks}/120`,
    };
    await onUpdateExtras({ rpSkillLogs: [...(extras.rpSkillLogs || []), entry] });
    setStenoFeedback(`Logged ${stenoCalc.sscErrorPct}% error to RP Skill Logs.`);
    window.setTimeout(() => setStenoFeedback(null), 2500);
  };

  const handleAddPitmanDrill = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPitmanWord.trim();
    if (!cleaned) return;
    const item: PitmanDrillItem = {
      id: `pd-${Date.now()}`,
      word: cleaned,
      count: 0,
      mastered: false,
    };
    await onUpdateExtras({ pitmanDrills: [item, ...pitmanDrills] });
    setNewPitmanWord('');
  };

  const handleTogglePitmanBox = async (id: string, boxNum: number) => {
    const updated = pitmanDrills.map((d) => {
      if (d.id !== id) return d;
      const nextCount = d.count === boxNum ? boxNum - 1 : boxNum;
      return { ...d, count: nextCount, mastered: nextCount >= 10 };
    });
    await onUpdateExtras({ pitmanDrills: updated });
  };

  const overTarget =
    draftType === 'Precis'
      ? essayStats.totalWords > precisLimit
      : draftType === 'Essay' && essayStats.overLimit;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Descriptive Mains & Formatting Studio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            DHC 120-min chained clock · 250w essay discipline · AHC MS Word audit
          </p>
        </div>
      </div>

      {/* Persistent DHC 120-Min Chained Timer Strip */}
      <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatClock(secondsLeft)}
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {DHC_STAGES[stageIdx].label}
              </div>
              <div className="text-[11px] text-slate-500">
                Stage {stageIdx + 1}/{DHC_STAGES.length} · Auto-chimes & advances
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {DHC_STAGES.map((st, idx) => (
              <button
                key={st.label}
                onClick={() => handleSelectStage(idx)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  idx === stageIdx
                    ? 'btn-accent'
                    : idx < stageIdx
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st.mins}m {st.label.split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setTimerRunning((v) => !v)}
              className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {timerRunning ? 'Pause' : 'Start'}
            </button>
            <button
              onClick={() => handleSelectStage(0)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Reset 120m sequence"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        {(
          [
            { id: 'essay', label: '250w Essay, Letter & Precis', icon: FileText },
            { id: 'editorial', label: 'Editorials & Translation', icon: Languages },
            { id: 'audit', label: 'MS Word Audit & Judgments', icon: Scale },
            { id: 'steno', label: 'Steno & Pitman Drills', icon: Calculator },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                subTab === tab.id
                  ? 'accent-soft-bg'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ESSAY, LETTER & PRECIS */}
      {subTab === 'essay' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {(['Essay', 'Letter', 'Precis'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setDraftType(mode)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      draftType === mode
                        ? 'btn-accent'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {Object.keys(LETTER_TEMPLATES).map((tpl) => (
                  <button
                    key={tpl}
                    onClick={() => handleApplyTemplate(tpl)}
                    className="px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400 cursor-pointer"
                  >
                    {tpl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={essayTitle}
                onChange={(e) => setEssayTitle(e.target.value)}
                placeholder="Topic title (e.g. Digital Courts & Access to Justice)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
              />
              {draftType === 'Precis' && (
                <label className="flex items-center gap-2 text-xs text-slate-500">
                  Source words:
                  <input
                    type="number"
                    value={precisSourceWords}
                    onChange={(e) => setPrecisSourceWords(Number(e.target.value))}
                    className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                  />
                  <span className="font-mono font-semibold accent-text">
                    Limit: {precisLimit}w
                  </span>
                </label>
              )}
            </div>

            {/* Live Word Gauge */}
            <div
              className={`px-3 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums ${
                overTarget
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
              }`}
            >
              <span>Intro: {essayStats.introWords}/50</span>
              <span>Body: {essayStats.bodyWords}/150</span>
              <span>Conclusion: {essayStats.conclusionWords}/50</span>
              <span className="font-bold">
                Total: {essayStats.totalWords} / {draftType === 'Precis' ? precisLimit : 250}w
                {overTarget ? ' (OVER LIMIT)' : ''}
              </span>
            </div>

            <div className="space-y-2.5">
              <textarea
                rows={2}
                value={intro}
                onChange={(e) => setIntro(e.target.value)}
                placeholder="Introduction (~50 words)..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <textarea
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Core Body (~150 words)..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <textarea
                rows={2}
                value={conclusion}
                onChange={(e) => setConclusion(e.target.value)}
                placeholder="Conclusion (~50 words)..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                {groups.length > 0 && (
                  <>
                    <select
                      value={selectedGroupId}
                      aria-label="Target study group for peer review"
                      onChange={(e) => setSelectedGroupId(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                    >
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={handlePostPeerReview}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold accent-soft-bg cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> Peer Review
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {shareFeedback && (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {shareFeedback}
                  </span>
                )}
                <button
                  onClick={handleSaveEssay}
                  className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Draft
                </button>
              </div>
            </div>

            {/* Self-Grading Rubric (/40) */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <Award className="w-3.5 h-3.5 accent-text" />
                  Self-Grading Rubric
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold accent-text tabular-nums">
                    {rubricTotal} / 40
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveRubric}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold accent-soft-bg cursor-pointer"
                  >
                    Save Score
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    { key: 'structure', label: 'Structure' },
                    { key: 'legal', label: 'Legal Depth' },
                    { key: 'grammar', label: 'Grammar' },
                    { key: 'wordLimit', label: 'Word Limit' },
                    { key: 'conclusion', label: 'Conclusion' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 flex flex-col gap-1 text-[11px] text-slate-500"
                  >
                    <span className="flex justify-between">
                      <span>{item.label}</span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {rubric[item.key]}/8
                      </strong>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      value={rubric[item.key]}
                      onChange={(e) =>
                        setRubric((prev) => ({
                          ...prev,
                          [item.key]: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Right column: Saved Drafts + Quote & Constitutional Article Bank */}
          <div className="space-y-4">
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Saved Drafts ({(extras.essays || []).length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
                {(extras.essays || []).length === 0 && (
                  <div className="p-5 text-center text-xs text-slate-400">
                    Saved essays & letters appear here.
                  </div>
                )}
                {(extras.essays || []).map((draft) => {
                  const words =
                    countWords(draft.intro) +
                    countWords(draft.body) +
                    countWords(draft.conclusion);
                  const savedScore = extras.essayRubrics?.[draft.title];
                  const savedTotal = savedScore
                    ? savedScore.structure +
                      savedScore.legal +
                      savedScore.grammar +
                      savedScore.wordLimit +
                      savedScore.conclusion
                    : null;
                  return (
                    <div
                      key={draft.id}
                      className="p-3 flex items-start justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <button
                        onClick={() => {
                          setDraftType(draft.targetType);
                          setEssayTitle(draft.title);
                          setIntro(draft.intro);
                          setBody(draft.body);
                          setConclusion(draft.conclusion);
                          if (savedScore) setRubric(savedScore);
                        }}
                        className="text-left flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {draft.title}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {draft.targetType} · {words}w · {draft.date}
                          {savedTotal !== null ? ` · ${savedTotal}/40` : ''}
                        </div>
                      </button>
                      <button
                        onClick={() =>
                          onUpdateExtras({
                            essays: (extras.essays || []).filter((e) => e.id !== draft.id),
                          })
                        }
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Essay Quote & Constitutional Article Bank */}
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <Quote className="w-3.5 h-3.5 accent-text" />
                  Quote & Article Bank
                </div>
                <input
                  value={quoteSearch}
                  onChange={(e) => setQuoteSearch(e.target.value)}
                  placeholder="Filter quotes..."
                  className="w-28 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {filteredQuotes.map((q) => (
                  <div
                    key={q.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wide accent-text">
                        {q.category}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleInsertQuote(q, 'body')}
                          className="px-1.5 py-0.5 rounded text-[10px] font-semibold accent-soft-bg cursor-pointer"
                        >
                          + Body
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInsertQuote(q, 'conclusion')}
                          className="px-1.5 py-0.5 rounded text-[10px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          + Concl
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">
                      “{q.text}”
                    </p>
                    <div className="text-[10px] text-slate-400">{q.citation}</div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddQuote} className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={newQuoteCategory}
                    onChange={(e) => setNewQuoteCategory(e.target.value)}
                    placeholder="Category"
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white"
                  />
                  <input
                    value={newQuoteCitation}
                    onChange={(e) => setNewQuoteCitation(e.target.value)}
                    placeholder="Source / Article"
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={newQuoteText}
                    onChange={(e) => setNewQuoteText(e.target.value)}
                    placeholder="Add custom quote or constitutional maxim..."
                    className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="btn-accent px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EDITORIALS & TRANSLATION */}
      {subTab === 'editorial' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Editorial 3-Bullet Skeleton Saver */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <BookMarked className="w-4 h-4 accent-text" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Editorial 3-Bullet Skeletons
              </h3>
            </div>
            <form onSubmit={handleSaveEditorial} className="space-y-2">
              <input
                value={edTopic}
                onChange={(e) => setEdTopic(e.target.value)}
                placeholder="Editorial Headline / Topic"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={edIssue}
                onChange={(e) => setEdIssue(e.target.value)}
                placeholder="1. Core Issue (1 line)"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={edPoints}
                onChange={(e) => setEdPoints(e.target.value)}
                placeholder="2. Key Arguments / Data / Articles"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <div className="flex gap-2">
                <input
                  value={edConclusion}
                  onChange={(e) => setEdConclusion(e.target.value)}
                  placeholder="3. Way Forward / Conclusion"
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Save
                </button>
              </div>
            </form>
            <div className="space-y-2 max-h-64 overflow-y-auto pt-1">
              {(extras.editorials || []).map((ed) => (
                <div
                  key={ed.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {ed.topic}
                    </span>
                    <button
                      onClick={() =>
                        onUpdateExtras({
                          editorials: (extras.editorials || []).filter((x) => x.id !== ed.id),
                        })
                      }
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    • {ed.issue}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    • {ed.points}
                  </div>
                  <div className="text-[11px] accent-text font-medium">• {ed.conclusion}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Hindi <-> English Legal Translation Split Pad */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Hindi ↔ English Legal Translation Pad
              </h3>
              <button
                onClick={() =>
                  setDirection((d) => (d === 'HI-EN' ? 'EN-HI' : 'HI-EN'))
                }
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold accent-soft-bg cursor-pointer"
              >
                {direction === 'HI-EN' ? 'Hindi → English' : 'English → Hindi'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <textarea
                rows={4}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder={
                  direction === 'HI-EN' ? 'Paste Hindi passage...' : 'Paste English passage...'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <textarea
                rows={4}
                value={translatedText}
                onChange={(e) => setTranslatedText(e.target.value)}
                placeholder="Type your translation..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end">
              <button
                onClick={handleSaveTranslation}
                className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Save Passage ({(extras.translations || []).length})
              </button>
            </div>

            {/* 1-Click Save Legal Term to Flashcards */}
            <form
              onSubmit={handleSaveGlossaryCard}
              className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 accent-text" /> Save Legal Term to Flashcards
                </span>
                {cardFeedback && (
                  <span className="text-[11px] font-medium text-emerald-500">
                    {cardFeedback}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <input
                  value={termFront}
                  onChange={(e) => setTermFront(e.target.value)}
                  placeholder="Hindi / Term (e.g. अधिसूचना)"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
                <input
                  value={termBack}
                  onChange={(e) => setTermBack(e.target.value)}
                  placeholder="English (e.g. Notification)"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="btn-accent px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  + Card
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: MS WORD AUDIT & LANDMARK JUDGMENTS */}
      {subTab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* AHC MS Word Formatting Checklist */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                AHC MS Word Formatting Audit
              </h3>
              <span className="text-lg font-bold font-mono tabular-nums accent-text">
                {auditScore}/100
              </span>
            </div>
            <div className="space-y-1.5">
              {FORMATTING_AUDIT_ITEMS.map((item) => {
                const checked = !!checks[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setChecks((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                      checked
                        ? 'accent-soft-bg font-semibold'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 shrink-0 text-slate-400" />
                    )}
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                value={auditNotes}
                onChange={(e) => setAuditNotes(e.target.value)}
                placeholder="Formatting slip note..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <button
                onClick={handleSaveFormattingAudit}
                className="btn-accent px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Save Score
              </button>
            </div>
            {(extras.formattingAudits || []).length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                {(extras.formattingAudits || []).slice(0, 4).map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300"
                  >
                    <span className="font-mono">{a.date}</span>
                    <span className="truncate mx-2 text-slate-400">{a.notes || 'Audit logged'}</span>
                    <span className="font-mono font-bold accent-text">{a.score}/100</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Landmark SC / HC Judgments */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Landmark SC / HC Judgments ({(extras.judgments || []).length})
              </h3>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={judgmentSearch}
                  onChange={(e) => setJudgmentSearch(e.target.value)}
                  placeholder="Search article/case..."
                  className="pl-8 pr-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <form onSubmit={handleAddJudgment} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                value={caseName}
                onChange={(e) => setCaseName(e.target.value)}
                placeholder="Case Name"
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <input
                value={caseYear}
                onChange={(e) => setCaseYear(e.target.value)}
                placeholder="Year"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
              />
              <input
                value={caseArticle}
                onChange={(e) => setCaseArticle(e.target.value)}
                placeholder="Article (Art. 21)"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
              />
              <input
                value={caseHolding}
                onChange={(e) => setCaseHolding(e.target.value)}
                placeholder="1-line constitutional holding..."
                className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                + Case
              </button>
            </form>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {filteredJudgments.map((j) => (
                <div
                  key={j.id}
                  className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {j.caseName} ({j.year})
                      </span>
                      <span className="text-[11px] font-mono font-semibold accent-text">
                        {j.article}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {j.holding}
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateExtras({
                        judgments: (extras.judgments || []).filter((x) => x.id !== j.id),
                      })
                    }
                    className="p-1 text-slate-400 hover:text-rose-500 self-start cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SHORTHAND -4/-2 CALCULATOR & PITMAN 10x MISTAKE DRILL */}
      {subTab === 'steno' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Shorthand Accuracy Error Calculator (-4 / -2 DHC & % SSC) */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 accent-text" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Shorthand Error Calculator (-4/-2 DHC & % SSC)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Exact DHC SPA (max 27.5 errors / 120m) & SSC Steno (≤5%) audit.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSaveStenoToRp}
                className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0"
              >
                Save to RP Logs
              </button>
            </div>

            {stenoFeedback && (
              <div className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                {stenoFeedback}
              </div>
            )}

            {/* Passage word presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: 'DHC 550w (110 WPM)', words: 550 },
                { label: 'AHC 500w (100 WPM)', words: 500 },
                { label: 'SSC Gr. D 800w', words: 800 },
                { label: 'SSC Gr. C 1000w', words: 1000 },
              ].map((preset) => (
                <button
                  key={preset.words}
                  type="button"
                  onClick={() => setStenoWords(preset.words)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    stenoWords === preset.words
                      ? 'btn-accent'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                Total Words
                <input
                  type="number"
                  min={50}
                  value={stenoWords}
                  onChange={(e) => setStenoWords(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                Full Mistakes (-4m)
                <input
                  type="number"
                  min={0}
                  value={stenoFull}
                  onChange={(e) => setStenoFull(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                Half Mistakes (-2m)
                <input
                  type="number"
                  min={0}
                  value={stenoHalf}
                  onChange={(e) => setStenoHalf(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Total Errors</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {stenoCalc.totalErrors}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">SSC Error %</div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums ${
                    stenoCalc.sscPass
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {stenoCalc.sscErrorPct}%
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">DHC Penalty</div>
                <div className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                  -{stenoCalc.dhcPenaltyMarks}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">DHC Net /120</div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums ${
                    stenoCalc.dhcPass
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {stenoCalc.dhcNetMarks}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  stenoCalc.sscPass
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                }`}
              >
                SSC (≤5%): {stenoCalc.sscPass ? 'PASS' : 'FAIL'}
              </span>
              <span
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  stenoCalc.dhcPass
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                }`}
              >
                DHC SPA (≤27.5 err): {stenoCalc.dhcPass ? 'QUALIFIED' : 'OVER CAP'}
              </span>
            </div>
          </div>

          {/* Pitman Mistake-Outline 10x Drill Checklist */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListChecks className="w-4 h-4 accent-text" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Pitman Mistake-Outline 10x Drill ({pitmanDrills.filter((d) => d.mastered).length}/
                    {pitmanDrills.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Write every misread shorthand outline 10 times on your pad and tap off each box.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleAddPitmanDrill} className="flex gap-2">
              <input
                value={newPitmanWord}
                onChange={(e) => setNewPitmanWord(e.target.value)}
                placeholder="Add misread word / legal phrase (e.g. notwithstanding)..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="btn-accent inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {pitmanDrills.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-400">
                  Add misread outlines from your dictation audit to drill them 10x.
                </div>
              )}
              {pitmanDrills.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {item.word}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                          item.mastered
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {item.mastered ? 'Mastered 10/10' : `${item.count}/10`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateExtras({
                          pitmanDrills: pitmanDrills.filter((d) => d.id !== item.id),
                        })
                      }
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-10 gap-1">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => {
                      const done = item.count >= num;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => handleTogglePitmanBox(item.id, num)}
                          className={`h-6 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                            done
                              ? 'btn-accent'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-400 hover:border-slate-400'
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-2">
            <StenoCompanionPanel
              extras={extras}
              todayDate={todayDate}
              onUpdateExtras={onUpdateExtras}
            />
          </div>
        </div>
      )}
    </div>
  );
}
