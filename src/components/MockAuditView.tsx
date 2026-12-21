import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Keyboard,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  CbtSectionPlan,
  CutoffConfig,
  DailyTask,
  MockExamTemplateId,
  RpSkillLogEntry,
  StudyHubExtras,
  TestbookMockEntry,
} from '../types/study';
import { normalizeSafeUrl } from '../utils/routineEngine';
import {
  MOCK_EXAM_TEMPLATES,
  RP_SKILL_URL,
  TESTBOOK_URL,
  calculateNegativePenalty,
  calculateTypingNetWpm,
  computeScoreGapForecast,
  getMockExamTemplate,
  recommendRoutineCase,
} from '../utils/studyToolkit';
import MockCompanionPanel from './MockCompanionPanel';

interface MockAuditViewProps {
  extras: StudyHubExtras;
  todayDate: string;
  showStenoTools?: boolean;
  onUpdateExtras: (patch: Partial<StudyHubExtras>) => Promise<void>;
  onApplyRecommendedCase: (caseId: string) => Promise<void>;
  onScheduleTask: (task: Omit<DailyTask, 'id'> & { autoSlot?: boolean }) => Promise<void>;
  onOpenRevisionVault?: () => void;
}

type AuditSubTab = 'scoreboard' | 'mistakes' | 'drills' | 'sunday';

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export default function MockAuditView({
  extras,
  todayDate,
  showStenoTools = true,
  onUpdateExtras,
  onApplyRecommendedCase,
  onScheduleTask,
  onOpenRevisionVault,
}: MockAuditViewProps) {
  const [subTab, setSubTab] = useState<AuditSubTab>('scoreboard');
  const [showAddMock, setShowAddMock] = useState(false);
  const [mockEntryMode, setMockEntryMode] = useState<'single' | 'batch-full' | 'batch-sectional'>('single');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'full' | 'sectional'>('all');
  const [showMockDetails, setShowMockDetails] = useState(false);
  const [showAddRp, setShowAddRp] = useState(false);
  const [savingFlags, setSavingFlags] = useState<Record<string, boolean>>({});
  const lockRef = useRef<Set<string>>(new Set());

  const runLocked = async (key: string, fn: () => Promise<void>) => {
    if (lockRef.current.has(key)) return;
    lockRef.current.add(key);
    setSavingFlags((prev) => ({ ...prev, [key]: true }));
    try {
      await fn();
    } finally {
      lockRef.current.delete(key);
      setSavingFlags((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  // Add Testbook Mock form
  const [mockTitle, setMockTitle] = useState('');
  const [eng, setEng] = useState('');
  const [reas, setReas] = useState('');
  const [gk, setGk] = useState('');
  const [percentile, setPercentile] = useState('');
  const [wrongCount, setWrongCount] = useState('');
  const [guessedCount, setGuessedCount] = useState('');
  const [silly, setSilly] = useState('');
  const [timePressure, setTimePressure] = useState('');
  const [blindGuess, setBlindGuess] = useState('');
  const [conceptGap, setConceptGap] = useState('');
  const [weakTopicsInput, setWeakTopicsInput] = useState('');
  const [testUrl, setTestUrl] = useState('');

  // Batch Full Mock rows
  const [batchFullRows, setBatchFullRows] = useState<
    Array<{ id: string; date: string; title: string; eng: string; reas: string; gk: string; percentile: string }>
  >([
    { id: 'bf-1', date: todayDate, title: '', eng: '', reas: '', gk: '', percentile: '' },
    { id: 'bf-2', date: todayDate, title: '', eng: '', reas: '', gk: '', percentile: '' },
  ]);

  // Batch Sectional Test rows
  const [batchSecRows, setBatchSecRows] = useState<
    Array<{
      id: string;
      date: string;
      title: string;
      sectionKey: 'english' | 'reasoning' | 'ga' | 'mixed';
      score: string;
      maxMarks: string;
      percentile: string;
    }>
  >([
    { id: 'bs-1', date: todayDate, title: '', sectionKey: 'english', score: '', maxMarks: '100', percentile: '' },
    { id: 'bs-2', date: todayDate, title: '', sectionKey: 'reasoning', score: '', maxMarks: '50', percentile: '' },
  ]);

  // Add RP Skill Log form
  const [rpWpm, setRpWpm] = useState('');
  const [rpErrorPct, setRpErrorPct] = useState('');
  const [rpPassageType, setRpPassageType] = useState('');
  const [rpNotes, setRpNotes] = useState('');

  // Negative marking interactive simulator
  const [simWrong, setSimWrong] = useState(0);
  const [simGuessed, setSimGuessed] = useState(0);
  const [simNeg, setSimNeg] = useState(0.25);

  // Reasoning 45s Sink form
  const [sinkTopic, setSinkTopic] = useState('');
  const [sinkSeconds, setSinkSeconds] = useState('');
  const [sinkNotes, setSinkNotes] = useState('');

  const [busyMsg, setBusyMsg] = useState<string | null>(null);

  // Mock Comparison Mode
  const [compareAId, setCompareAId] = useState('');
  const [compareBId, setCompareBId] = useState('');

  // Typing Net-WPM Calculator
  const [typeGrossWords, setTypeGrossWords] = useState(520);
  const [typeMins, setTypeMins] = useState(10);
  const [typeErrors, setTypeErrors] = useState(10);
  const [typeBackspaces, setTypeBackspaces] = useState(35);

  const mockLogs = extras.mockLogs || [];
  const rpLogs = extras.rpSkillLogs || [];
  const sinks = extras.reasoningSinks || [];
  const snippets = extras.wrongSnippets || [];

  const templateId: MockExamTemplateId = extras.mockTemplateId || 'ssc-steno';
  const template = useMemo(() => getMockExamTemplate(templateId), [templateId]);

  const cutoffConfig: CutoffConfig = extras.cutoffConfig || {
    category: 'UR',
    targets: template.defaultCutoffs,
  };

  const handleSelectMockTemplate = async (nextId: MockExamTemplateId) => {
    const nextTpl = getMockExamTemplate(nextId);
    setSimNeg(nextTpl.negativePerWrong);
    await onUpdateExtras({
      mockTemplateId: nextId,
      cutoffConfig: {
        category: cutoffConfig.category,
        targets: nextTpl.defaultCutoffs,
      },
    });
    notifyStatus(`Switched Mock Pattern to ${nextTpl.label}.`);
  };

  const cbtSections: CbtSectionPlan[] = extras.cbtStrategy?.sections || [
    { name: 'English (100 Q)', plannedMins: 55, actualMins: 0 },
    { name: 'Reasoning (50 Q)', plannedMins: 35, actualMins: 0 },
    { name: 'General Awareness (50 Q)', plannedMins: 15, actualMins: 0 },
    { name: 'Review & Marked Qs', plannedMins: 15, actualMins: 0 },
  ];

  const typingCalc = useMemo(
    () => calculateTypingNetWpm(typeGrossWords, typeMins, typeErrors, typeBackspaces),
    [typeGrossWords, typeMins, typeErrors, typeBackspaces]
  );

  const effectiveCompareA =
    mockLogs.find((m) => m.id === compareAId) ||
    (mockLogs.length >= 2 ? mockLogs[mockLogs.length - 2] : mockLogs[0]);
  const effectiveCompareB =
    mockLogs.find((m) => m.id === compareBId) ||
    (mockLogs.length >= 1 ? mockLogs[mockLogs.length - 1] : undefined);

  const todayDrill = extras.drillCounters?.[todayDate] || {
    date: todayDate,
    clozeCount: 0,
    rcCount: 0,
    vocabSynonyms: 0,
    vocabIdioms: 0,
    vocabOws: 0,
  };

  const fullMockLogs = useMemo(
    () => mockLogs.filter((m) => (m.testKind || 'full') === 'full'),
    [mockLogs]
  );

  const filteredHistoryLogs = useMemo(() => {
    if (historyFilter === 'full') return fullMockLogs;
    if (historyFilter === 'sectional') {
      return mockLogs.filter((m) => m.testKind === 'sectional');
    }
    return mockLogs;
  }, [mockLogs, fullMockLogs, historyFilter]);

  // Averages & Recommendation (Full CBTs only so /50 sectionals don't skew /200 avg)
  const averages = useMemo(() => {
    if (fullMockLogs.length === 0) {
      return { eng: 0, reas: 0, gk: 0, total: 0, percentile: 0 };
    }
    const recent = fullMockLogs.slice(-5);
    const avg = (fn: (m: TestbookMockEntry) => number) =>
      recent.reduce((acc, item) => acc + fn(item), 0) / recent.length;
    return {
      eng: Number(avg((m) => m.eng).toFixed(1)),
      reas: Number(avg((m) => m.reas).toFixed(1)),
      gk: Number(avg((m) => m.gk).toFixed(1)),
      total: Number(avg((m) => m.total).toFixed(1)),
      percentile: Number(avg((m) => m.percentile).toFixed(1)),
    };
  }, [fullMockLogs]);

  const latestRp: RpSkillLogEntry | undefined = rpLogs[rpLogs.length - 1];

  const recommendation = useMemo(() => {
    const normalized200 =
      template.totalMax > 0
        ? Math.round((averages.total / template.totalMax) * 200)
        : averages.total;
    return recommendRoutineCase(
      normalized200,
      latestRp?.wpm ?? 100,
      latestRp?.errorPct ?? 4.5
    );
  }, [averages.total, template.totalMax, latestRp]);

  const mistakeTotals = useMemo(() => {
    return mockLogs.reduce(
      (acc, m) => {
        acc.silly += m.mistakes?.silly || 0;
        acc.timePressure += m.mistakes?.timePressure || 0;
        acc.blindGuess += m.mistakes?.blindGuess || 0;
        acc.conceptGap += m.mistakes?.conceptGap || 0;
        return acc;
      },
      { silly: 0, timePressure: 0, blindGuess: 0, conceptGap: 0 }
    );
  }, [mockLogs]);

  const totalMistakes =
    mistakeTotals.silly +
    mistakeTotals.timePressure +
    mistakeTotals.blindGuess +
    mistakeTotals.conceptGap;

  // Sunday Audit weak topics aggregation
  const sundayWeakTopics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of mockLogs) {
      for (const topic of m.weakTopics || []) {
        const clean = topic.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    for (const s of sinks) {
      const clean = s.topic.trim();
      if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [mockLogs, sinks]);

  const penaltySim = calculateNegativePenalty(simWrong, simGuessed, simNeg);

  const notifyStatus = (msg: string, ms = 2800) => {
    setBusyMsg(msg);
    window.setTimeout(() => {
      setBusyMsg((curr) => (curr === msg ? null : curr));
    }, ms);
  };

  const handleSaveMock = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLocked('mock', async () => {
      const engN = Number(eng) || 0;
      const reasN = Number(reas) || 0;
      const gkN = Number(gk) || 0;
      const totalN = Number((engN + reasN + gkN).toFixed(2));
      const safeUrl = normalizeSafeUrl(testUrl.trim()) || TESTBOOK_URL;
      const entry: TestbookMockEntry = {
        id: `mock-${Date.now()}`,
        date: todayDate,
        title: mockTitle.trim() || `${template.shortLabel} #${mockLogs.length + 1}`,
        templateId: template.id,
        totalMax: template.totalMax,
        eng: engN,
        reas: reasN,
        gk: gkN,
        total: totalN,
        percentile: Number(percentile) || 0,
        wrongCount: Number(wrongCount) || 0,
        guessedCount: Number(guessedCount) || 0,
        negativePerWrong: template.negativePerWrong,
        mistakes: {
          silly: Number(silly) || 0,
          timePressure: Number(timePressure) || 0,
          blindGuess: Number(blindGuess) || 0,
          conceptGap: Number(conceptGap) || 0,
        },
        weakTopics: weakTopicsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        testKind: 'full',
        testUrl: safeUrl,
      };
      try {
        await onUpdateExtras({ mockLogs: [...mockLogs, entry] });
        setMockTitle('');
        setEng('');
        setReas('');
        setGk('');
        setPercentile('');
        setWrongCount('');
        setGuessedCount('');
        setSilly('');
        setTimePressure('');
        setBlindGuess('');
        setConceptGap('');
        setWeakTopicsInput('');
        setTestUrl('');
        setShowAddMock(false);
        setShowMockDetails(false);
        notifyStatus(`Logged ${entry.title} (${totalN}/${template.totalMax}).`);
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : 'Unable to save mock log.', 4000);
      }
    });
  };

  const defaultMaxForSection = (key: 'english' | 'reasoning' | 'ga' | 'mixed'): string => {
    if (key === 'english') return String(template.sections[0].max);
    if (key === 'reasoning') return String(template.sections[1].max);
    if (key === 'ga') return String(template.sections[2].max);
    return String(template.totalMax);
  };

  const addBatchFullRows = (count: number) => {
    const now = Date.now();
    setBatchFullRows((prev) => [
      ...prev,
      ...Array.from({ length: count }, (_, i) => ({
        id: `bf-${now}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        date: todayDate,
        title: '',
        eng: '',
        reas: '',
        gk: '',
        percentile: '',
      })),
    ]);
  };

  const addBatchSecRows = (
    count: number,
    sec: 'english' | 'reasoning' | 'ga' | 'mixed' = 'english'
  ) => {
    const now = Date.now();
    const maxStr = defaultMaxForSection(sec);
    setBatchSecRows((prev) => [
      ...prev,
      ...Array.from({ length: count }, (_, i) => ({
        id: `bs-${now}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        date: todayDate,
        title: '',
        sectionKey: sec,
        score: '',
        maxMarks: maxStr,
        percentile: '',
      })),
    ]);
  };

  const handleSaveBatchFull = async (e: React.FormEvent) => {
    e.preventDefault();
    const populated = batchFullRows.filter(
      (r) => r.eng.trim() !== '' || r.reas.trim() !== '' || r.gk.trim() !== '' || r.title.trim() !== ''
    );
    if (populated.length === 0) {
      notifyStatus('Enter scores for at least one full mock row.', 3000);
      return;
    }
    await runLocked('mock-batch', async () => {
      const baseTs = Date.now();
      const newEntries: TestbookMockEntry[] = populated.map((r, idx) => {
        const engN = Number(r.eng) || 0;
        const reasN = Number(r.reas) || 0;
        const gkN = Number(r.gk) || 0;
        const totalN = Number((engN + reasN + gkN).toFixed(2));
        return {
          id: `mock-${baseTs}-${idx}`,
          date: r.date || todayDate,
          title: r.title.trim() || `${template.shortLabel} Full #${fullMockLogs.length + idx + 1}`,
          templateId: template.id,
          testKind: 'full',
          totalMax: template.totalMax,
          eng: engN,
          reas: reasN,
          gk: gkN,
          total: totalN,
          percentile: Number(r.percentile) || 0,
          wrongCount: 0,
          guessedCount: 0,
          negativePerWrong: template.negativePerWrong,
          mistakes: { silly: 0, timePressure: 0, blindGuess: 0, conceptGap: 0 },
          weakTopics: [],
          testUrl: TESTBOOK_URL,
        };
      });
      try {
        await onUpdateExtras({ mockLogs: [...mockLogs, ...newEntries] });
        setBatchFullRows([
          { id: `bf-${baseTs}-r1`, date: todayDate, title: '', eng: '', reas: '', gk: '', percentile: '' },
          { id: `bf-${baseTs}-r2`, date: todayDate, title: '', eng: '', reas: '', gk: '', percentile: '' },
        ]);
        setShowAddMock(false);
        notifyStatus(`Saved ${newEntries.length} full mock test${newEntries.length > 1 ? 's' : ''}.`);
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : 'Unable to save batch mocks.', 4000);
      }
    });
  };

  const handleSaveBatchSectional = async (e: React.FormEvent) => {
    e.preventDefault();
    const populated = batchSecRows.filter((r) => r.score.trim() !== '' || r.title.trim() !== '');
    if (populated.length === 0) {
      notifyStatus('Enter scores for at least one sectional test row.', 3000);
      return;
    }
    await runLocked('mock-batch', async () => {
      const baseTs = Date.now();
      const labelForSec = {
        english: 'English',
        reasoning: 'Reasoning',
        ga: 'GK / GA',
        mixed: 'Mixed',
      } as const;
      const newEntries: TestbookMockEntry[] = populated.map((r, idx) => {
        const sc = Number(r.score) || 0;
        const maxM = Number(r.maxMarks) || Number(defaultMaxForSection(r.sectionKey)) || 50;
        return {
          id: `mock-${baseTs}-s${idx}`,
          date: r.date || todayDate,
          title: r.title.trim() || `${labelForSec[r.sectionKey]} Sectional #${idx + 1}`,
          templateId: template.id,
          testKind: 'sectional',
          sectionKey: r.sectionKey,
          sectionMax: maxM,
          totalMax: maxM,
          eng: r.sectionKey === 'english' ? sc : 0,
          reas: r.sectionKey === 'reasoning' ? sc : 0,
          gk: r.sectionKey === 'ga' ? sc : 0,
          total: sc,
          percentile: Number(r.percentile) || 0,
          wrongCount: 0,
          guessedCount: 0,
          negativePerWrong: template.negativePerWrong,
          mistakes: { silly: 0, timePressure: 0, blindGuess: 0, conceptGap: 0 },
          weakTopics: [],
          testUrl: TESTBOOK_URL,
        };
      });
      try {
        await onUpdateExtras({ mockLogs: [...mockLogs, ...newEntries] });
        setBatchSecRows([
          {
            id: `bs-${baseTs}-r1`,
            date: todayDate,
            title: '',
            sectionKey: 'english',
            score: '',
            maxMarks: defaultMaxForSection('english'),
            percentile: '',
          },
          {
            id: `bs-${baseTs}-r2`,
            date: todayDate,
            title: '',
            sectionKey: 'reasoning',
            score: '',
            maxMarks: defaultMaxForSection('reasoning'),
            percentile: '',
          },
        ]);
        setShowAddMock(false);
        notifyStatus(`Saved ${newEntries.length} sectional test${newEntries.length > 1 ? 's' : ''}.`);
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : 'Unable to save sectional tests.', 4000);
      }
    });
  };

  const handleSaveRpLog = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLocked('rp', async () => {
      const entry: RpSkillLogEntry = {
        id: `rp-${Date.now()}`,
        date: todayDate,
        wpm: Number(rpWpm) || 100,
        errorPct: Number(rpErrorPct) || 0,
        passageType: rpPassageType.trim() || 'Skill Dictation / Typing',
        notes: rpNotes.trim(),
      };
      try {
        await onUpdateExtras({ rpSkillLogs: [...rpLogs, entry] });
        setRpWpm('');
        setRpErrorPct('');
        setRpNotes('');
        setShowAddRp(false);
        notifyStatus(`Saved ${entry.wpm} WPM skill log.`);
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : 'Unable to save skill log.', 4000);
      }
    });
  };

  const handleScheduleReattempt = async (mock: TestbookMockEntry) => {
    await runLocked(`reattempt:${mock.id}`, async () => {
      const targetDate = addDays(mock.date || todayDate, 14);
      setBusyMsg(`Scheduling ${mock.title}...`);
      try {
        const maxMarks = mock.totalMax || template.totalMax;
        await onScheduleTask({
          date: targetDate,
          startTime: '13:45',
          endTime: '15:45',
          autoSlot: true,
          subject: 'Mock Re-Attempt (14d)',
          taskName: `Re-attempt: ${mock.title} (Prev: ${mock.total}/${maxMarks})`,
          status: 'Pending',
          notes: `Target +15 marks over previous ${mock.total}/${maxMarks}`,
          priority: 'Q1',
          refLink: normalizeSafeUrl(mock.testUrl || '') || TESTBOOK_URL,
        });
        const updated = mockLogs.map((m) =>
          m.id === mock.id ? { ...m, reattemptDate: targetDate } : m
        );
        await onUpdateExtras({ mockLogs: updated });
        notifyStatus(`Scheduled re-attempt for ${targetDate}.`);
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : 'Could not schedule re-attempt.', 4000);
      }
    });
  };

  const handleAddSink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sinkTopic.trim()) return;
    await runLocked('sink', async () => {
      const entry = {
        id: `sink-${Date.now()}`,
        date: todayDate,
        topic: sinkTopic.trim(),
        seconds: Number(sinkSeconds) || 60,
        notes: sinkNotes.trim(),
      };
      try {
        await onUpdateExtras({ reasoningSinks: [entry, ...sinks] });
        setSinkTopic('');
        setSinkSeconds('');
        setSinkNotes('');
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : 'Unable to add time sink.', 4000);
      }
    });
  };

  const handleUpdateDrill = async (
    field: 'clozeCount' | 'rcCount' | 'vocabSynonyms' | 'vocabIdioms' | 'vocabOws',
    delta: number
  ) => {
    const nextVal = Math.max(0, (todayDrill[field] || 0) + delta);
    try {
      await onUpdateExtras({
        drillCounters: {
          ...(extras.drillCounters || {}),
          [todayDate]: {
            ...todayDrill,
            [field]: nextVal,
          },
        },
      });
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : 'Unable to update drill counter.', 4000);
    }
  };

  const handleScheduleWeakTopic = async (topic: string, slot: 'morning' | 'evening') => {
    const tomorrow = addDays(todayDate, 1);
    try {
      await onScheduleTask({
        date: tomorrow,
        startTime: slot === 'morning' ? '06:15' : '18:00',
        endTime: slot === 'morning' ? '07:15' : '20:00',
        autoSlot: true,
        subject: 'Weak Area Audit',
        taskName: `Fix Weak Topic: ${topic}`,
        status: 'Pending',
        notes: 'Auto-scheduled from Sunday Audit',
        priority: 'Q1',
        refLink: TESTBOOK_URL,
      });
      notifyStatus(`Scheduled "${topic}" for ${tomorrow}.`);
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : 'Could not schedule weak topic.', 4000);
    }
  };

  const handleUpdateCutoffCategory = async (category: CutoffConfig['category']) => {
    try {
      await onUpdateExtras({
        cutoffConfig: { ...cutoffConfig, category },
      });
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : 'Unable to update category.', 4000);
    }
  };

  const handleUpdateCutoffTarget = async (examKey: string, val: number) => {
    try {
      await onUpdateExtras({
        cutoffConfig: {
          ...cutoffConfig,
          targets: {
            ...cutoffConfig.targets,
            [examKey]: Math.max(0, Math.min(200, val)),
          },
        },
      });
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : 'Unable to update target.', 4000);
    }
  };

  const handleMoveCbtSection = async (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= cbtSections.length) return;
    const copy = [...cbtSections];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    try {
      await onUpdateExtras({ cbtStrategy: { sections: copy } });
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : 'Unable to reorder CBT sections.', 4000);
    }
  };

  const handleUpdateCbtMinutes = async (
    idx: number,
    field: 'plannedMins' | 'actualMins',
    val: number
  ) => {
    const copy = cbtSections.map((s, i) =>
      i === idx ? { ...s, [field]: Math.max(0, Math.min(120, val)) } : s
    );
    try {
      await onUpdateExtras({ cbtStrategy: { sections: copy } });
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : 'Unable to update CBT timing.', 4000);
    }
  };

  const handleSaveTypingToRp = async () => {
    const errPct = Number((100 - typingCalc.accuracyPct).toFixed(1));
    const entry: RpSkillLogEntry = {
      id: `rp-${Date.now()}`,
      date: todayDate,
      wpm: Math.round(typingCalc.netWpm),
      errorPct: errPct,
      passageType: `Typing Drill (${typeMins}m · ${typeGrossWords}w)`,
      notes: `Gross ${typingCalc.grossWpm} WPM · Net ${typingCalc.netWpm} WPM · Backspace ${typingCalc.backspaceRatio}%`,
    };
    try {
      await onUpdateExtras({ rpSkillLogs: [...rpLogs, entry] });
      notifyStatus(`Saved ${typingCalc.netWpm} Net WPM to RP Skill Logs.`);
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : 'Unable to save typing score.', 4000);
    }
  };

  // SVG chart points for Full CBT Marks & Percentile
  const chartData = fullMockLogs.slice(-10);
  const svgW = 540;
  const svgH = 160;
  const padX = 28;
  const padY = 18;

  const marksPoints = chartData
    .map((m, idx) => {
      const x =
        chartData.length === 1
          ? svgW / 2
          : padX + (idx / (chartData.length - 1)) * (svgW - padX * 2);
      const y =
        svgH -
        padY -
        (Math.min(template.totalMax, Math.max(0, m.total)) / template.totalMax) * (svgH - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const pctPoints = chartData
    .map((m, idx) => {
      const x =
        chartData.length === 1
          ? svgW / 2
          : padX + (idx / (chartData.length - 1)) * (svgW - padX * 2);
      const y =
        svgH - padY - (Math.min(100, Math.max(0, m.percentile)) / 100) * (svgH - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const sectionTargets = [
    {
      label: template.sections[0].label,
      value: averages.eng,
      target: template.sections[0].target,
      max: template.sections[0].max,
    },
    {
      label: template.sections[1].label,
      value: averages.reas,
      target: template.sections[1].target,
      max: template.sections[1].max,
    },
    {
      label: template.sections[2].label,
      value: averages.gk,
      target: template.sections[2].target,
      max: template.sections[2].max,
    },
    {
      label: 'Total CBT',
      value: averages.total,
      target: template.targetTotal,
      max: template.totalMax,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            {showStenoTools ? 'Mock Audit & Skill Tracker' : 'Mock Score & Audit Tracker'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {template.label}
            {showStenoTools ? ' · RP Skill WPM & accuracy logs' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={TESTBOOK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 transition-colors"
          >
            Testbook <ExternalLink className="w-3.5 h-3.5" />
          </a>
          {showStenoTools && (
            <a
              href={RP_SKILL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 transition-colors"
            >
              RP Skill <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            onClick={() => {
              setSubTab('scoreboard');
              setShowAddMock((v) => !v);
              setShowAddRp(false);
            }}
            className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Log Mock
          </button>
          {showStenoTools && (
            <button
              onClick={() => {
                setSubTab('scoreboard');
                setShowAddRp((v) => !v);
                setShowAddMock(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Log RP Skill
            </button>
          )}
        </div>
      </div>

      {/* Exam Pattern Template Switcher */}
      <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Exam Pattern Template:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.values(MOCK_EXAM_TEMPLATES)).map((tpl) => {
            const active = tpl.id === templateId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectMockTemplate(tpl.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'btn-accent'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tpl.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-tab navigation */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        {(
          [
            { id: 'scoreboard', label: 'Scoreboard & Logs', icon: BarChart3 },
            { id: 'mistakes', label: 'Mistakes & 45s Sinks', icon: AlertTriangle },
            { id: 'drills', label: 'Daily Drills & Prep', icon: BookOpen },
            { id: 'sunday', label: 'Sunday Audit', icon: CalendarPlus },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                active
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

      {busyMsg && (
        <div className="px-3 py-2 rounded-lg text-xs font-medium accent-soft-bg">
          {busyMsg}
        </div>
      )}

      {/* TAB 1: SCOREBOARD & LOGS */}
      {subTab === 'scoreboard' && (
        <div className="space-y-5">
          {/* 180–190 Gap Forecast Card */}
          {(() => {
            const forecast = computeScoreGapForecast(extras.mockLogs || [], 180, 190);
            return (
              <div className="surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Target className="w-4 h-4 accent-text" />
                      <span>180–190 Gap Forecast (SSC Steno /200)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {forecast.usingBaseline
                        ? 'Baseline 140/200 (Eng 78 · Reas 41 · GK 21) — auto-updates from your full mocks.'
                        : `Avg of last ${forecast.sampleCount} full mock${forecast.sampleCount > 1 ? 's' : ''}: ${forecast.currentTotal}/200`}
                      {forecast.trendPerMock !== null && (
                        <span>
                          {' '}· Trend {forecast.trendPerMock >= 0 ? `+${forecast.trendPerMock}` : forecast.trendPerMock}/mock
                          {forecast.estMocksToLow !== null && forecast.estMocksToLow > 0
                            ? ` (~${forecast.estMocksToLow} mocks to 180)`
                            : ''}
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(savingFlags['gap-drill'])}
                    onClick={() =>
                      runLocked('gap-drill', async () => {
                        const sec = forecast.topFocusSection;
                        await onScheduleTask({
                          date: todayDate,
                          startTime: '18:00',
                          endTime: '19:00',
                          subject: sec.key === 'eng' ? 'English' : sec.key === 'reas' ? 'Reasoning' : 'GK & GS',
                          taskName: `Gap Boost Drill: ${sec.label} (+${sec.gap180} marks to 180 target)`,
                          priority: 'Q1',
                          status: 'Pending',
                          notes: 'Auto-scheduled from 180–190 Gap Forecast Card',
                          refLink: TESTBOOK_URL,
                          autoSlot: true,
                        });
                        setBusyMsg(`Scheduled ${sec.label} Gap Boost Drill on ${todayDate}.`);
                      })
                    }
                    className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>Schedule {forecast.topFocusSection.label} Drill</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {forecast.sections.map((sec) => {
                    const isTop = sec.key === forecast.topFocusSection.key && sec.gap180 > 0;
                    return (
                      <div
                        key={sec.key}
                        className={`p-3 rounded-xl border ${
                          isTop
                            ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/70'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200/80 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {sec.label}
                          </span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                            {sec.currentAvg}/{sec.maxMarks}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200/90 dark:bg-slate-800 mt-2 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isTop ? 'bg-amber-500' : 'bg-indigo-600 dark:bg-indigo-400'
                            }`}
                            style={{ width: `${sec.pctOf180}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                          <span>180 tgt: {sec.target180} ({sec.gap180 > 0 ? `-${sec.gap180}` : 'Hit'})</span>
                          <span>190 tgt: {sec.target190} ({sec.gap190 > 0 ? `-${sec.gap190}` : 'Hit'})</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Gap to <strong>180</strong>: <span className="font-mono font-semibold tabular-nums">{forecast.gapToLow > 0 ? `-${forecast.gapToLow}` : 'Reached!'}</span>
                  {' '}· Gap to <strong>190</strong>: <span className="font-mono font-semibold tabular-nums">{forecast.gapToHigh > 0 ? `-${forecast.gapToHigh}` : 'Reached!'}</span>
                  {forecast.topFocusSection.gap180 > 0 && (
                    <span> · Fastest jump: <strong>{forecast.topFocusSection.label}</strong> (+{forecast.topFocusSection.gap180} marks)</span>
                  )}
                </p>
              </div>
            );
          })()}

          {/* Fast Mock Log / Batch Full Mocks / Batch Sectional Tests */}
          {showAddMock && (
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'single', label: 'Single Mock' },
                      { id: 'batch-full', label: 'Multiple Full Mocks' },
                      { id: 'batch-sectional', label: 'Multiple Sectional Tests' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setMockEntryMode(mode.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                        mockEntryMode === mode.id
                          ? 'btn-accent'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddMock(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Close
                </button>
              </div>

              {mockEntryMode === 'batch-full' && (
                <form onSubmit={handleSaveBatchFull} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500">
                      Add multiple full {template.totalMax}-mark CBTs at once. Blank rows are skipped.
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => addBatchFullRows(1)}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        +1 Row
                      </button>
                      <button
                        type="button"
                        onClick={() => addBatchFullRows(3)}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        +3 Rows
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px] min-w-[680px]">
                      <thead>
                        <tr className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                          <th className="py-1.5 pr-2 font-semibold">Date</th>
                          <th className="py-1.5 pr-2 font-semibold">Test / Shift Title</th>
                          <th className="py-1.5 pr-2 font-semibold">Eng (/{template.sections[0].max})</th>
                          <th className="py-1.5 pr-2 font-semibold">Reas (/{template.sections[1].max})</th>
                          <th className="py-1.5 pr-2 font-semibold">GK (/{template.sections[2].max})</th>
                          <th className="py-1.5 pr-2 font-semibold">Total</th>
                          <th className="py-1.5 pr-2 font-semibold">%ile</th>
                          <th className="py-1.5 w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {batchFullRows.map((row) => {
                          const rowTotal = (Number(row.eng) || 0) + (Number(row.reas) || 0) + (Number(row.gk) || 0);
                          return (
                            <tr key={row.id}>
                              <td className="py-1.5 pr-2">
                                <input
                                  type="date"
                                  value={row.date}
                                  onChange={(e) =>
                                    setBatchFullRows((prev) =>
                                      prev.map((x) => (x.id === row.id ? { ...x, date: e.target.value } : x))
                                    )
                                  }
                                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                                />
                              </td>
                              <td className="py-1.5 pr-2">
                                <input
                                  type="text"
                                  placeholder="e.g. Steno 09 Sep S1"
                                  value={row.title}
                                  onChange={(e) =>
                                    setBatchFullRows((prev) =>
                                      prev.map((x) => (x.id === row.id ? { ...x, title: e.target.value } : x))
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white"
                                />
                              </td>
                              <td className="py-1.5 pr-2">
                                <input
                                  type="number"
                                  step="0.25"
                                  min={0}
                                  max={template.sections[0].max}
                                  value={row.eng}
                                  onChange={(e) =>
                                    setBatchFullRows((prev) =>
                                      prev.map((x) => (x.id === row.id ? { ...x, eng: e.target.value } : x))
                                    )
                                  }
                                  className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                                />
                              </td>
                              <td className="py-1.5 pr-2">
                                <input
                                  type="number"
                                  step="0.25"
                                  min={0}
                                  max={template.sections[1].max}
                                  value={row.reas}
                                  onChange={(e) =>
                                    setBatchFullRows((prev) =>
                                      prev.map((x) => (x.id === row.id ? { ...x, reas: e.target.value } : x))
                                    )
                                  }
                                  className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                                />
                              </td>
                              <td className="py-1.5 pr-2">
                                <input
                                  type="number"
                                  step="0.25"
                                  min={0}
                                  max={template.sections[2].max}
                                  value={row.gk}
                                  onChange={(e) =>
                                    setBatchFullRows((prev) =>
                                      prev.map((x) => (x.id === row.id ? { ...x, gk: e.target.value } : x))
                                    )
                                  }
                                  className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                                />
                              </td>
                              <td className="py-1.5 pr-2 font-mono font-bold text-slate-900 dark:text-white">
                                {rowTotal.toFixed(1)}
                              </td>
                              <td className="py-1.5 pr-2">
                                <input
                                  type="number"
                                  step="0.1"
                                  min={0}
                                  max={100}
                                  value={row.percentile}
                                  onChange={(e) =>
                                    setBatchFullRows((prev) =>
                                      prev.map((x) => (x.id === row.id ? { ...x, percentile: e.target.value } : x))
                                    )
                                  }
                                  className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                                />
                              </td>
                              <td className="py-1.5">
                                {batchFullRows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBatchFullRows((prev) => prev.filter((x) => x.id !== row.id))
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                                    title="Remove row"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingFlags['mock-batch']}
                      className="btn-accent px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingFlags['mock-batch']
                        ? 'Saving…'
                        : `Save All Full Mocks (${batchFullRows.filter((r) => r.eng || r.reas || r.gk || r.title).length})`}
                    </button>
                  </div>
                </form>
              )}

              {mockEntryMode === 'batch-sectional' && (
                <form onSubmit={handleSaveBatchSectional} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500">
                      Log multiple sectional tests (English, Reasoning, GK, or Mixed) together. Kept separate from Full CBT averages.
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => addBatchSecRows(1, 'english')}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        + Eng
                      </button>
                      <button
                        type="button"
                        onClick={() => addBatchSecRows(1, 'reasoning')}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        + Reas
                      </button>
                      <button
                        type="button"
                        onClick={() => addBatchSecRows(1, 'ga')}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        + GK
                      </button>
                      <button
                        type="button"
                        onClick={() => addBatchSecRows(3, 'english')}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        +3 Rows
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px] min-w-[660px]">
                      <thead>
                        <tr className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                          <th className="py-1.5 pr-2 font-semibold">Date</th>
                          <th className="py-1.5 pr-2 font-semibold">Section</th>
                          <th className="py-1.5 pr-2 font-semibold">Test Name</th>
                          <th className="py-1.5 pr-2 font-semibold">Score</th>
                          <th className="py-1.5 pr-2 font-semibold">Out Of</th>
                          <th className="py-1.5 pr-2 font-semibold">%ile</th>
                          <th className="py-1.5 w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {batchSecRows.map((row) => (
                          <tr key={row.id}>
                            <td className="py-1.5 pr-2">
                              <input
                                type="date"
                                value={row.date}
                                onChange={(e) =>
                                  setBatchSecRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? { ...x, date: e.target.value } : x))
                                  )
                                }
                                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              <select
                                value={row.sectionKey}
                                onChange={(e) => {
                                  const nextSec = e.target.value as 'english' | 'reasoning' | 'ga' | 'mixed';
                                  setBatchSecRows((prev) =>
                                    prev.map((x) =>
                                      x.id === row.id
                                        ? {
                                            ...x,
                                            sectionKey: nextSec,
                                            maxMarks: defaultMaxForSection(nextSec),
                                          }
                                        : x
                                    )
                                  );
                                }}
                                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white"
                              >
                                <option value="english">English</option>
                                <option value="reasoning">Reasoning</option>
                                <option value="ga">GK / GA</option>
                                <option value="mixed">Mixed</option>
                              </select>
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="text"
                                placeholder="e.g. PYST #12 Cloze/Eng"
                                value={row.title}
                                onChange={(e) =>
                                  setBatchSecRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? { ...x, title: e.target.value } : x))
                                  )
                                }
                                className="w-full px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="number"
                                step="0.25"
                                min={0}
                                value={row.score}
                                onChange={(e) =>
                                  setBatchSecRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? { ...x, score: e.target.value } : x))
                                  )
                                }
                                className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="number"
                                min={1}
                                max={300}
                                value={row.maxMarks}
                                onChange={(e) =>
                                  setBatchSecRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? { ...x, maxMarks: e.target.value } : x))
                                  )
                                }
                                className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                max={100}
                                value={row.percentile}
                                onChange={(e) =>
                                  setBatchSecRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? { ...x, percentile: e.target.value } : x))
                                  )
                                }
                                className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="py-1.5">
                              {batchSecRows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBatchSecRows((prev) => prev.filter((x) => x.id !== row.id))
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                                  title="Remove row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingFlags['mock-batch']}
                      className="btn-accent px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingFlags['mock-batch']
                        ? 'Saving…'
                        : `Save All Sectionals (${batchSecRows.filter((r) => r.score || r.title).length})`}
                    </button>
                  </div>
                </form>
              )}

              {mockEntryMode === 'single' && (
                <form onSubmit={handleSaveMock} className="space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Fast Mock Log (Just 3 Scores)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Total:{' '}
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {((Number(eng) || 0) + (Number(reas) || 0) + (Number(gk) || 0)).toFixed(2)}
                      </span>
                      /{template.totalMax} · Title defaults to {template.shortLabel} #{fullMockLogs.length + 1}
                    </p>
                  </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  {template.sections[0].label} (/{template.sections[0].max})
                  <input
                    type="number"
                    step="0.25"
                    min={0}
                    max={template.sections[0].max}
                    placeholder={`e.g. ${template.sections[0].placeholder}`}
                    value={eng}
                    onChange={(e) => setEng(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  {template.sections[1].label} (/{template.sections[1].max})
                  <input
                    type="number"
                    step="0.25"
                    min={0}
                    max={template.sections[1].max}
                    placeholder={`e.g. ${template.sections[1].placeholder}`}
                    value={reas}
                    onChange={(e) => setReas(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  {template.sections[2].label} (/{template.sections[2].max})
                  <input
                    type="number"
                    step="0.25"
                    min={0}
                    max={template.sections[2].max}
                    placeholder={`e.g. ${template.sections[2].placeholder}`}
                    value={gk}
                    onChange={(e) => setGk(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  Percentile (%)
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={100}
                    placeholder="Optional"
                    value={percentile}
                    onChange={(e) => setPercentile(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </label>
              </div>

              {showMockDetails && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <input
                    value={mockTitle}
                    onChange={(e) => setMockTitle(e.target.value)}
                    placeholder={`Mock Title (default: Mock CBT #${mockLogs.length + 1})`}
                    className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    value={testUrl}
                    onChange={(e) => setTestUrl(e.target.value)}
                    placeholder="Analysis Link (optional)"
                    className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                  <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                    Total Wrong
                    <input
                      type="number"
                      min={0}
                      value={wrongCount}
                      onChange={(e) => setWrongCount(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                    Blind Guesses
                    <input
                      type="number"
                      min={0}
                      value={guessedCount}
                      onChange={(e) => setGuessedCount(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                    Silly / Time / Guess / Gap
                    <div className="grid grid-cols-4 gap-1">
                      <input
                        type="number"
                        min={0}
                        value={silly}
                        onChange={(e) => setSilly(e.target.value)}
                        title="Silly"
                        className="px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-center text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        min={0}
                        value={timePressure}
                        onChange={(e) => setTimePressure(e.target.value)}
                        title="Time Pressure"
                        className="px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-center text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        min={0}
                        value={blindGuess}
                        onChange={(e) => setBlindGuess(e.target.value)}
                        title="Blind Guess"
                        className="px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-center text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        min={0}
                        value={conceptGap}
                        onChange={(e) => setConceptGap(e.target.value)}
                        title="Concept Gap"
                        className="px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-center text-slate-900 dark:text-white"
                      />
                    </div>
                  </label>
                  <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                    Weak Topics (comma-separated)
                    <input
                      value={weakTopicsInput}
                      onChange={(e) => setWeakTopicsInput(e.target.value)}
                      placeholder="Cloze Test, Series, Polity"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowMockDetails((v) => !v)}
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 underline cursor-pointer"
                >
                  {showMockDetails
                    ? 'Hide Optional Analysis Fields'
                    : '+ Optional Title, Mistakes & Weak Topics'}
                </button>
                <button
                  type="submit"
                  disabled={savingFlags.mock}
                  className="btn-accent px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingFlags.mock ? 'Saving…' : 'Save Mock Entry'}
                </button>
              </div>
                </form>
              )}
            </div>
          )}

          {/* Quick RP Skill Log Form */}
          {showAddRp && (
            <form
              onSubmit={handleSaveRpLog}
              className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Quick RP Skill Practice Log
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddRp(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-500">WPM Preset:</span>
                {[80, 100, 110, 120].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setRpWpm(String(spd))}
                    className={`px-2 py-0.5 rounded font-mono font-semibold cursor-pointer ${
                      Number(rpWpm) === spd
                        ? 'btn-accent'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {spd}
                  </button>
                ))}
                <span className="text-slate-400 mx-1">·</span>
                {['Kailash Chandra', 'Legal Court', 'Typing Net WPM'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRpPassageType(preset)}
                    className={`px-2 py-0.5 rounded font-medium cursor-pointer ${
                      rpPassageType === preset
                        ? 'accent-soft-bg'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  Speed (WPM)
                  <input
                    type="number"
                    min={10}
                    max={220}
                    placeholder="100"
                    value={rpWpm}
                    onChange={(e) => setRpWpm(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  Error %
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={100}
                    placeholder="2.5"
                    value={rpErrorPct}
                    onChange={(e) => setRpErrorPct(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex flex-col gap-1 sm:col-span-2">
                  Passage / Drill Type
                  <input
                    value={rpPassageType}
                    onChange={(e) => setRpPassageType(e.target.value)}
                    placeholder="Skill Dictation / Typing (optional)"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <input
                  value={rpNotes}
                  onChange={(e) => setRpNotes(e.target.value)}
                  placeholder="Outline or typing note (optional)"
                  className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingFlags.rp}
                  className="btn-accent px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingFlags.rp ? 'Saving…' : 'Save RP Skill Log'}
                </button>
              </div>
            </form>
          )}

          {/* Smart Case Recommender Strip (Steno / Court tracks) */}
          {showStenoTools && template.id === 'ssc-steno' && (
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg accent-soft-bg flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Smart Case Recommender
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {recommendation.caseLabel}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {recommendation.reason}
                  </div>
                </div>
              </div>
              <button
                onClick={() => onApplyRecommendedCase(recommendation.caseId)}
                className="btn-accent px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
              >
                Apply Recommended Case
              </button>
            </div>
          )}

          {/* Testbook Sectional Target Bars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {sectionTargets.map((sec) => {
              const pct = Math.min(100, Math.round((sec.value / sec.max) * 100));
              const targetPct = Math.round((sec.target / sec.max) * 100);
              const met = sec.value >= sec.target;
              return (
                <div
                  key={sec.label}
                  className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium">{sec.label}</span>
                    <span className="font-mono tabular-nums">Target {sec.target}+</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {sec.value}
                    </span>
                    <span className="text-xs font-mono text-slate-400">/ {sec.max}</span>
                    {met && <CheckCircle2 className="w-4 h-4 text-emerald-500 ml-auto" />}
                  </div>
                  <div className="relative mt-3 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        met ? 'bg-emerald-500' : 'accent-bg'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white opacity-70"
                      style={{ left: `${targetPct}%` }}
                      title={`Target ${sec.target}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Target Cutoff Gap Tracker */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Target Cutoff Gap Tracker ({cutoffConfig.category})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Compares your recent mock average ({averages.total}/{template.totalMax}) against editable exam cutoffs.
                </p>
              </div>
              <div className="flex items-center gap-1">
                {(['UR', 'OBC', 'EWS', 'SC', 'ST'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleUpdateCutoffCategory(cat)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                      cutoffConfig.category === cat
                        ? 'btn-accent'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {Object.entries(cutoffConfig.targets).map(([examKey, targetScore]) => {
                const gap = Number((averages.total - targetScore).toFixed(1));
                const cleared = gap >= 0;
                return (
                  <div
                    key={examKey}
                    className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {examKey}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] text-slate-500 flex items-center gap-1">
                        Target:
                        <input
                          type="number"
                          min={0}
                          max={template.totalMax}
                          value={targetScore}
                          onChange={(e) =>
                            handleUpdateCutoffTarget(examKey, Number(e.target.value))
                          }
                          className="w-14 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs text-slate-900 dark:text-white"
                        />
                      </label>
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          cleared
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {cleared ? `+${gap}` : gap} m
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Marks vs Percentile SVG Chart + Negative-Marking Leak Calculator */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 accent-text" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Score & Percentile Trajectory
                  </h3>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 accent-bg inline-block" /> Marks (/{template.totalMax})
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-emerald-500 inline-block" /> Percentile (%)
                  </span>
                </div>
              </div>
              {chartData.length === 0 ? (
                <div className="h-40 flex items-center justify-center text-xs text-slate-400">
                  Log your first mock to visualize score trends.
                </div>
              ) : (
                <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-44 overflow-visible">
                  <line
                    x1={padX}
                    x2={svgW - padX}
                    y1={svgH - padY - (template.targetTotal / template.totalMax) * (svgH - padY * 2)}
                    y2={svgH - padY - (template.targetTotal / template.totalMax) * (svgH - padY * 2)}
                    stroke="currentColor"
                    strokeDasharray="4 4"
                    className="text-slate-300 dark:text-slate-700"
                  />
                  {chartData.length > 1 && (
                    <>
                      <polyline
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2.5"
                        points={marksPoints}
                      />
                      <polyline
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2"
                        strokeDasharray="4 3"
                        points={pctPoints}
                      />
                    </>
                  )}
                  {chartData.map((m, idx) => {
                    const x =
                      chartData.length === 1
                        ? svgW / 2
                        : padX + (idx / (chartData.length - 1)) * (svgW - padX * 2);
                    const y =
                      svgH -
                      padY -
                      (Math.min(template.totalMax, Math.max(0, m.total)) / template.totalMax) *
                        (svgH - padY * 2);
                    return (
                      <g key={m.id}>
                        <circle cx={x} cy={y} r="4" fill="var(--accent)" />
                        <text
                          x={x}
                          y={y - 8}
                          textAnchor="middle"
                          className="fill-slate-700 dark:fill-slate-200 text-[10px] font-mono"
                        >
                          {m.total}
                        </text>
                        <text
                          x={x}
                          y={svgH - 2}
                          textAnchor="middle"
                          className="fill-slate-400 text-[9px] font-mono"
                        >
                          {m.date.slice(5)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>

            {/* Negative-Marking Leak Calculator */}
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Target className="w-4 h-4 accent-text" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Negative-Marking Leak
                  </h3>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                    Wrong Qs
                    <input
                      type="number"
                      min={0}
                      value={simWrong}
                      onChange={(e) => setSimWrong(Number(e.target.value))}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                    Guessed
                    <input
                      type="number"
                      min={0}
                      value={simGuessed}
                      onChange={(e) => setSimGuessed(Number(e.target.value))}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                    Penalty
                    <select
                      value={simNeg}
                      onChange={(e) => setSimNeg(Number(e.target.value))}
                      className="px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                    >
                      <option value={0.25}>-0.25</option>
                      <option value={0.33}>-0.33</option>
                      <option value={0.5}>-0.50</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Total Penalty Lost</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    -{penaltySim.totalPenalty} marks
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Recoverable (Skip Guesses)</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    +{penaltySim.recoverableIfSkipped} marks
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Mock Score Comparison Mode */}
          {mockLogs.length >= 2 && effectiveCompareA && effectiveCompareB && (
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 accent-text" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Mock Score Comparison Mode
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={effectiveCompareA.id}
                    onChange={(e) => setCompareAId(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  >
                    {mockLogs.map((m) => (
                      <option key={m.id} value={m.id}>
                        A: {m.title} ({m.date})
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-slate-400 font-semibold">vs</span>
                  <select
                    value={effectiveCompareB.id}
                    onChange={(e) => setCompareBId(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  >
                    {mockLogs.map((m) => (
                      <option key={m.id} value={m.id}>
                        B: {m.title} ({m.date})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    { label: template.sections[0].label, a: effectiveCompareA.eng, b: effectiveCompareB.eng, unit: '' },
                    { label: template.sections[1].label, a: effectiveCompareA.reas, b: effectiveCompareB.reas, unit: '' },
                    { label: template.sections[2].label, a: effectiveCompareA.gk, b: effectiveCompareB.gk, unit: '' },
                    { label: 'Total', a: effectiveCompareA.total, b: effectiveCompareB.total, unit: '' },
                    {
                      label: 'Percentile',
                      a: effectiveCompareA.percentile,
                      b: effectiveCompareB.percentile,
                      unit: '%',
                    },
                  ] as const
                ).map((col) => {
                  const delta = Number((col.b - col.a).toFixed(1));
                  const positive = delta >= 0;
                  return (
                    <div
                      key={col.label}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
                    >
                      <div className="text-[11px] text-slate-500">{col.label}</div>
                      <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {col.a}
                        {col.unit} →{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {col.b}
                          {col.unit}
                        </strong>
                      </div>
                      <div
                        className={`text-[11px] font-mono font-bold mt-0.5 ${
                          positive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {positive ? `+${delta}` : delta}
                        {col.unit}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mock History + RP Skill Log History */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div
              className={`${
                showStenoTools ? 'lg:col-span-2' : 'lg:col-span-3'
              } surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden`}
            >
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Mock Exam History ({filteredHistoryLogs.length})
                </h3>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'full', label: `Full (${fullMockLogs.length})` },
                      { id: 'sectional', label: `Sectional (${mockLogs.length - fullMockLogs.length})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHistoryFilter(f.id)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                        historyFilter === f.id
                          ? 'accent-soft-bg'
                          : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredHistoryLogs.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No mock logs in this filter yet.
                  </div>
                )}
                {[...filteredHistoryLogs].reverse().map((m) => {
                  const isSectional = m.testKind === 'sectional';
                  const secLabel =
                    m.sectionKey === 'english'
                      ? 'Eng'
                      : m.sectionKey === 'reasoning'
                        ? 'Reas'
                        : m.sectionKey === 'ga'
                          ? 'GK'
                          : 'Mix';
                  return (
                  <div
                    key={m.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {m.title}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            isSectional
                              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                              : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          {isSectional ? `Sectional · ${secLabel}` : 'Full CBT'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">{m.date}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {isSectional ? (
                          <>
                            {secLabel}{' '}
                            <strong className="text-slate-900 dark:text-white">
                              {m.total}/{m.sectionMax || m.totalMax || template.totalMax}
                            </strong>
                            {m.percentile > 0 ? ` · ${m.percentile}%ile` : ''}
                          </>
                        ) : (
                          <>
                            {template.sections[0].label.slice(0, 6)} {m.eng} · {template.sections[1].label.slice(0, 6)} {m.reas} · {template.sections[2].label.slice(0, 6)} {m.gk} ·{' '}
                            <strong className="text-slate-900 dark:text-white">
                              {m.total}/{m.totalMax || template.totalMax}
                            </strong>{' '}
                            · {m.percentile}%ile
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(() => {
                        const safeMockUrl = normalizeSafeUrl(m.testUrl || '');
                        return safeMockUrl ? (
                          <a
                            href={safeMockUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400"
                          >
                            Open <ArrowUpRight className="w-3 h-3 inline" />
                          </a>
                        ) : null;
                      })()}
                      <button
                        onClick={() => handleScheduleReattempt(m)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold accent-soft-bg cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3 inline mr-1" />
                        {m.reattemptDate ? `Queued ${m.reattemptDate.slice(5)}` : '14d Re-Attempt'}
                      </button>
                      <button
                        onClick={() =>
                          onUpdateExtras({
                            mockLogs: mockLogs.filter((item) => item.id !== m.id),
                          })
                        }
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>

            {showStenoTools && (
              <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    RP Skill Logs ({rpLogs.length})
                  </h3>
                  <a
                    href={RP_SKILL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold accent-text"
                  >
                    Open Portal
                  </a>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rpLogs.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No RP Skill sessions logged yet.
                    </div>
                  )}
                  {[...rpLogs].reverse().map((r) => (
                    <div key={r.id} className="px-4 py-3 flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {r.wpm} WPM
                          </span>
                          <span
                            className={`text-xs font-mono font-semibold ${
                              r.errorPct <= 3
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {r.errorPct}% err
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {r.passageType}
                        </div>
                        {r.notes && (
                          <div className="text-[11px] text-slate-400 mt-0.5">{r.notes}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-mono text-slate-400">
                          {r.date.slice(5)}
                        </span>
                        <button
                          onClick={() =>
                            onUpdateExtras({
                              rpSkillLogs: rpLogs.filter((item) => item.id !== r.id),
                            })
                          }
                          className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MISTAKES & 45s REASONING SINKS */}
      {subTab === 'mistakes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Mock Mistake Breakdown ({totalMistakes} logged)
            </h3>
            {(
              [
                { label: 'Silly Slip', count: mistakeTotals.silly, color: 'bg-amber-500' },
                {
                  label: 'Time Pressure',
                  count: mistakeTotals.timePressure,
                  color: 'bg-blue-500',
                },
                { label: 'Blind Guess', count: mistakeTotals.blindGuess, color: 'bg-rose-500' },
                { label: 'Concept Gap', count: mistakeTotals.conceptGap, color: 'accent-bg' },
              ] as const
            ).map((row) => {
              const pct =
                totalMistakes > 0 ? Math.round((row.count / totalMistakes) * 100) : 0;
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {row.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className={`h-full ${row.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 accent-text" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                45-Second Reasoning Time-Sink Log
              </h3>
            </div>
            <form onSubmit={handleAddSink} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={sinkTopic}
                onChange={(e) => setSinkTopic(e.target.value)}
                placeholder="Topic (e.g. Series)"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="number"
                value={sinkSeconds}
                onChange={(e) => setSinkSeconds(e.target.value)}
                placeholder="Seconds spent"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={savingFlags.sink}
                className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingFlags.sink ? 'Logging…' : 'Log Sink'}
              </button>
              <input
                value={sinkNotes}
                onChange={(e) => setSinkNotes(e.target.value)}
                placeholder="Pattern or skip takeaway..."
                className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {sinks.map((s) => (
                <div key={s.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {s.topic}{' '}
                      <span className="font-mono text-rose-500">{s.seconds}s</span>
                    </div>
                    {s.notes && <div className="text-[11px] text-slate-500">{s.notes}</div>}
                  </div>
                  <button
                    onClick={() =>
                      onUpdateExtras({
                        reasoningSinks: sinks.filter((item) => item.id !== s.id),
                      })
                    }
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* CBT Exam-Hall Attempt Strategy Planner */}
          <div className="lg:col-span-2 surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  CBT Exam-Hall Attempt Strategy Planner (120 Min)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Lock your exact section attempt sequence and compare planned vs actual mock minutes.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                Planned:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {cbtSections.reduce((a, s) => a + s.plannedMins, 0)}m
                </strong>{' '}
                · Actual:{' '}
                <strong
                  className={
                    cbtSections.reduce((a, s) => a + s.actualMins, 0) <= 120
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }
                >
                  {cbtSections.reduce((a, s) => a + s.actualMins, 0)}m
                </strong>
              </div>
            </div>
            <div className="space-y-2">
              {cbtSections.map((sec, idx) => {
                const diff = sec.actualMins - sec.plannedMins;
                return (
                  <div
                    key={sec.name}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md accent-soft-bg text-[11px] font-mono font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {sec.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-[11px] text-slate-500 flex items-center gap-1">
                        Plan:
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={sec.plannedMins}
                          onChange={(e) =>
                            handleUpdateCbtMinutes(idx, 'plannedMins', Number(e.target.value))
                          }
                          className="w-14 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs text-slate-900 dark:text-white"
                        />
                        m
                      </label>
                      <label className="text-[11px] text-slate-500 flex items-center gap-1">
                        Actual:
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={sec.actualMins}
                          onChange={(e) =>
                            handleUpdateCbtMinutes(idx, 'actualMins', Number(e.target.value))
                          }
                          className="w-14 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs text-slate-900 dark:text-white"
                        />
                        m
                      </label>
                      <span
                        className={`text-[11px] font-mono font-semibold w-12 text-right ${
                          diff <= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {diff > 0 ? `+${diff}m` : `${diff}m`}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveCbtSection(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                          title="Move earlier"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveCbtSection(idx, 1)}
                          disabled={idx === cbtSections.length - 1}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                          title="Move later"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DRILLS & SNIPPET VAULT */}
      {subTab === 'drills' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Daily Cloze & RC Counter */}
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Daily Cloze & RC Quota ({todayDate})
                </h3>
                <span className="text-[11px] font-mono text-slate-400">Case 4 Target</span>
              </div>
              {(
                [
                  { key: 'clozeCount', label: 'Cloze Tests', target: 3 },
                  { key: 'rcCount', label: 'Reading Comprehensions', target: 2 },
                ] as const
              ).map((item) => {
                const val = todayDrill[item.key] || 0;
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {item.label}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {val} / {item.target} today
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleUpdateDrill(item.key, -1)}
                        className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        -
                      </button>
                      <button
                        onClick={() => handleUpdateDrill(item.key, 1)}
                        className="btn-accent px-2.5 h-7 rounded-md text-xs font-semibold cursor-pointer"
                      >
                        +1
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Blackbook PYQ Vocab Counter */}
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Blackbook PYQ Vocab Counter
                </h3>
                <span className="text-[11px] font-mono text-slate-400">06:15 AM Drill</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { key: 'vocabSynonyms', label: 'Synonyms' },
                    { key: 'vocabIdioms', label: 'Idioms' },
                    { key: 'vocabOws', label: 'OWS' },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.key}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-center"
                  >
                    <div className="text-[11px] text-slate-500">{item.label}</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white my-1">
                      {todayDrill[item.key] || 0}
                    </div>
                    <div className="flex justify-center gap-1">
                      <button
                        onClick={() => handleUpdateDrill(item.key, 5)}
                        className="px-2 py-0.5 rounded text-[11px] font-semibold accent-soft-bg cursor-pointer"
                      >
                        +5
                      </button>
                      <button
                        onClick={() => handleUpdateDrill(item.key, 10)}
                        className="btn-accent px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer"
                      >
                        +10
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Typing Net-WPM Calculator (only for Steno / Skill users) */}
          {showStenoTools && (
            <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Keyboard className="w-4 h-4 accent-text" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Typing Net-WPM &amp; Backspace Penalty Calculator
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Calculate real exam net speed from your RP Skill typing session and log it in 1 click.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSaveTypingToRp}
                  className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                >
                  Save to RP Skill Logs
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  Gross Words Typed
                  <input
                    type="number"
                    min={0}
                    value={typeGrossWords}
                    onChange={(e) => setTypeGrossWords(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  Duration (Mins)
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={typeMins}
                    onChange={(e) => setTypeMins(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  Word Errors
                  <input
                    type="number"
                    min={0}
                    value={typeErrors}
                    onChange={(e) => setTypeErrors(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex flex-col gap-1">
                  Backspaces Used
                  <input
                    type="number"
                    min={0}
                    value={typeBackspaces}
                    onChange={(e) => setTypeBackspaces(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Gross Speed</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {typingCalc.grossWpm} WPM
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Net Speed</div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums ${
                      typingCalc.netWpm >= 45
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'accent-text'
                    }`}
                  >
                    {typingCalc.netWpm} WPM
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Accuracy</div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums ${
                      typingCalc.accuracyPct >= 97
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {typingCalc.accuracyPct}%
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Backspace Ratio</div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums ${
                      typingCalc.backspaceRatio <= 4
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {typingCalc.backspaceRatio}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Unified Revision Deck Callout (Replaces duplicate Snippet Vault) */}
          <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Wrong-Question Rule &amp; Snippet Vault ({snippets.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Merged with SM-2 Flashcards inside the unified Revision Deck so all revision stays in one place.
              </p>
            </div>
            {onOpenRevisionVault && (
              <button
                type="button"
                onClick={onOpenRevisionVault}
                className="btn-accent px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
              >
                Open Revision Deck Vault
              </button>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SUNDAY AUDIT */}
      {subTab === 'sunday' && (
        <div className="surface-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Sunday Auto-Aggregated Weak Topics
              </h3>
              <p className="text-xs text-slate-500">
                Pulled from Testbook mock logs + 45s reasoning sinks. Push directly to tomorrow.
              </p>
            </div>
          </div>
          {sundayWeakTopics.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Add weak topics in Mock Logs or Reasoning Sinks to populate your Sunday Audit.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sundayWeakTopics.map(([topic, count]) => (
                <div
                  key={topic}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {topic}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {count}x flagged
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleScheduleWeakTopic(topic, 'morning')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold accent-soft-bg cursor-pointer"
                    >
                      + Tomorrow 06:15 AM
                    </button>
                    <button
                      onClick={() => handleScheduleWeakTopic(topic, 'evening')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      + Tomorrow 06:00 PM
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <MockCompanionPanel
        extras={extras}
        mockLogs={mockLogs}
        onUpdateExtras={onUpdateExtras}
      />
    </div>
  );
}
