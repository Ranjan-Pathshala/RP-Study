import {
  DailyReflection,
  DailyTask,
  ExamItem,
  Flashcard,
  GkDayProgress,
  GroupSharedSlot,
  MockExamTemplateId,
  StudyHubExtras,
  SyllabusCustomTopic,
} from '../types/study';
import {
  addDaysISO,
  formatTime12h,
  timeToMinutes,
} from './routineEngine';

export const RP_SKILL_URL = 'https://ranjan-pathshala.github.io/Skill/';
export const TESTBOOK_URL = 'https://testbook.com/';

export interface MockTemplateSection {
  key: 'eng' | 'reas' | 'gk';
  label: string;
  max: number;
  target: number;
  placeholder: string;
}

export interface MockExamTemplate {
  id: MockExamTemplateId;
  label: string;
  shortLabel: string;
  totalMax: number;
  targetTotal: number;
  negativePerWrong: number;
  durationMins: number;
  sections: [MockTemplateSection, MockTemplateSection, MockTemplateSection];
  defaultCutoffs: Record<string, number>;
}

export const MOCK_EXAM_TEMPLATES: Record<MockExamTemplateId, MockExamTemplate> = {
  'ssc-steno': {
    id: 'ssc-steno',
    label: 'SSC Steno / High Court (200 Marks)',
    shortLabel: 'SSC Steno (200)',
    totalMax: 200,
    targetTotal: 180,
    negativePerWrong: 0.25,
    durationMins: 120,
    sections: [
      { key: 'eng', label: 'English', max: 100, target: 93, placeholder: '88' },
      { key: 'reas', label: 'Reasoning', max: 50, target: 48, placeholder: '44' },
      { key: 'gk', label: 'General Awareness', max: 50, target: 39, placeholder: '32' },
    ],
    defaultCutoffs: {
      'SSC Steno Grade C': 168,
      'SSC Steno Grade D': 156,
      'AHC PS Stage-I': 165,
      'Delhi HC SPA CBT': 172,
    },
  },
  'ssc-cgl': {
    id: 'ssc-cgl',
    label: 'SSC CGL / CHSL Tier-I (200 Marks)',
    shortLabel: 'SSC CGL (200)',
    totalMax: 200,
    targetTotal: 165,
    negativePerWrong: 0.5,
    durationMins: 60,
    sections: [
      { key: 'eng', label: 'Eng + Quant', max: 100, target: 85, placeholder: '78' },
      { key: 'reas', label: 'Reasoning', max: 50, target: 45, placeholder: '42' },
      { key: 'gk', label: 'General Awareness', max: 50, target: 35, placeholder: '28' },
    ],
    defaultCutoffs: {
      'SSC CGL UR Tier-I': 152,
      'SSC CGL OBC': 144,
      'SSC CHSL Safe': 158,
      'Selection Post': 146,
    },
  },
  'banking-pre': {
    id: 'banking-pre',
    label: 'Banking PO / Clerk Prelims (100 Marks)',
    shortLabel: 'Banking Pre (100)',
    totalMax: 100,
    targetTotal: 80,
    negativePerWrong: 0.25,
    durationMins: 60,
    sections: [
      { key: 'eng', label: 'English Lang', max: 30, target: 24, placeholder: '22' },
      { key: 'reas', label: 'Reasoning Ability', max: 35, target: 29, placeholder: '27' },
      { key: 'gk', label: 'Quant Aptitude', max: 35, target: 27, placeholder: '25' },
    ],
    defaultCutoffs: {
      'IBPS PO Prelims': 62,
      'SBI PO Prelims': 65,
      'IBPS Clerk Pre': 76,
      'SBI Clerk Pre': 75,
    },
  },
  'upsc-gs': {
    id: 'upsc-gs',
    label: 'UPSC / State PCS Prelims GS (200 Marks)',
    shortLabel: 'UPSC GS (200)',
    totalMax: 200,
    targetTotal: 112,
    negativePerWrong: 0.66,
    durationMins: 120,
    sections: [
      { key: 'eng', label: 'Polity & Economy', max: 70, target: 42, placeholder: '38' },
      { key: 'reas', label: 'History & Geo', max: 70, target: 38, placeholder: '34' },
      { key: 'gk', label: 'Env, Sci & CA', max: 60, target: 32, placeholder: '28' },
    ],
    defaultCutoffs: {
      'UPSC CSE UR': 98,
      'UPSC EWS / OBC': 92,
      'UPSC IFoS Pre': 112,
      'State PCS GS': 125,
    },
  },
};

export function getMockExamTemplate(id?: string): MockExamTemplate {
  if (id && id in MOCK_EXAM_TEMPLATES) {
    return MOCK_EXAM_TEMPLATES[id as MockExamTemplateId];
  }
  return MOCK_EXAM_TEMPLATES['ssc-steno'];
}

export function isStenoTargetExam(targetExam?: string): boolean {
  const lower = (targetExam || '').toLowerCase();
  return (
    lower.includes('steno') ||
    lower.includes('shorthand') ||
    lower.includes('ahc') ||
    lower.includes('dhc') ||
    lower.includes('spa') ||
    lower.includes('court') ||
    lower.includes('judiciary') ||
    /\bps\b/.test(lower)
  );
}

export interface SyllabusBlueprintItem {
  id: string;
  subject: string;
  topic: string;
}

export const SYLLABUS_BLUEPRINTS: Record<MockExamTemplateId, SyllabusBlueprintItem[]> = {
  'ssc-steno': [
    { id: 'steno-1', subject: 'English', topic: 'Active/Passive Voice & Direct/Indirect Narration' },
    { id: 'steno-2', subject: 'English', topic: 'Cloze Test, Para Jumbles & RC Strategy' },
    { id: 'steno-3', subject: 'English', topic: 'Blackbook Synonyms, Antonyms, Idioms & OWS' },
    { id: 'steno-4', subject: 'Reasoning', topic: 'Number Series, Missing Numbers & Coding Traps' },
    { id: 'steno-5', subject: 'Reasoning', topic: 'Syllogism, Analogy, Dice & Non-Verbal Figures' },
    { id: 'steno-6', subject: 'GK & GS', topic: 'Polity: Fundamental Rights, Parliament & Amendments' },
    { id: 'steno-7', subject: 'GK & GS', topic: 'Static GK: Census 2011, Dances, Awards & Books' },
    { id: 'steno-8', subject: 'GK & GS', topic: 'Modern History, Economy & Last 6M Current Affairs' },
    { id: 'steno-9', subject: 'Shorthand', topic: 'Kailash Chandra Vol 1–6 Unseen Dictations (100 WPM)' },
    { id: 'steno-10', subject: 'Shorthand', topic: 'High Court Legal Judgment Dictations & Phrases' },
    { id: 'steno-11', subject: 'Formatting', topic: 'MS Word Page Margins, Tables, Headers & Tabs' },
    { id: 'steno-12', subject: 'Mains', topic: '250-Word Legal Essays & Précis / Translation' },
  ],
  'ssc-cgl': [
    { id: 'cgl-1', subject: 'Quant', topic: 'Percentage, Profit-Loss, SI/CI & Ratio' },
    { id: 'cgl-2', subject: 'Quant', topic: 'Time & Work, Time-Speed-Distance & Mixture' },
    { id: 'cgl-3', subject: 'Quant', topic: 'Geometry, Mensuration 2D/3D & Trigonometry' },
    { id: 'cgl-4', subject: 'Quant', topic: 'Algebra Identities & Data Interpretation' },
    { id: 'cgl-5', subject: 'English', topic: 'Grammar Error Spotting, Voice & Narration' },
    { id: 'cgl-6', subject: 'English', topic: 'PYQ Vocab, Cloze Test & Comprehension' },
    { id: 'cgl-7', subject: 'Reasoning', topic: 'Number Series, Analogy, Coding & Syllogism' },
    { id: 'cgl-8', subject: 'Reasoning', topic: 'Puzzles, Blood Relations & Mirror/Paper Fold' },
    { id: 'cgl-9', subject: 'GK & GS', topic: 'Polity, Geography & Five-Year Plans' },
    { id: 'cgl-10', subject: 'GK & GS', topic: 'Ancient, Medieval & Modern Indian History' },
    { id: 'cgl-11', subject: 'GK & GS', topic: 'Physics, Chemistry & Biology NCERT High-Yield' },
    { id: 'cgl-12', subject: 'GK & GS', topic: 'Static GK + Monthly Current Affairs + Computer' },
  ],
  'banking-pre': [
    { id: 'bank-1', subject: 'Quant', topic: 'Simplification, Approximation & Quadratic Eq' },
    { id: 'bank-2', subject: 'Quant', topic: 'Missing & Wrong Number Series Drills' },
    { id: 'bank-3', subject: 'Quant', topic: 'Data Interpretation (Bar, Pie, Table, Caselet)' },
    { id: 'bank-4', subject: 'Quant', topic: 'Arithmetic Word Problems (Ratio, Profit, Boats)' },
    { id: 'bank-5', subject: 'Reasoning', topic: 'Floor, Box & Scheduling Seating Puzzles' },
    { id: 'bank-6', subject: 'Reasoning', topic: 'Linear & Circular Facing-In/Out Arrangements' },
    { id: 'bank-7', subject: 'Reasoning', topic: 'Syllogism, Inequality & Alphanumeric Series' },
    { id: 'bank-8', subject: 'Reasoning', topic: 'Blood Relations, Direction Sense & Order-Ranking' },
    { id: 'bank-9', subject: 'English', topic: 'Banking Reading Comprehension & Inference' },
    { id: 'bank-10', subject: 'English', topic: 'Cloze Test, Para Jumbles & Sentence Connectors' },
    { id: 'bank-11', subject: 'English', topic: 'Error Detection, Word Swap & Phrase Replacement' },
    { id: 'bank-12', subject: 'Awareness', topic: 'RBI Circulars, Banking Terms & 6M Financial CA' },
  ],
  'upsc-gs': [
    { id: 'upsc-1', subject: 'Polity', topic: 'Laxmikanth: Constitutional Framework, Rights & DPSP' },
    { id: 'upsc-2', subject: 'Polity', topic: 'Parliament, Judiciary, Federalism & Bodies' },
    { id: 'upsc-3', subject: 'Economy', topic: 'Banking, Monetary Policy, Budget & External Sector' },
    { id: 'upsc-4', subject: 'History', topic: 'Ancient India, Indus-Vedic, Buddhism & Art-Culture' },
    { id: 'upsc-5', subject: 'History', topic: 'Modern Indian Freedom Struggle (1857–1947)' },
    { id: 'upsc-6', subject: 'Geography', topic: 'Geomorphology, Climatology & Indian Monsoon/Rivers' },
    { id: 'upsc-7', subject: 'Geography', topic: 'Resources, Agriculture & World Map Locations' },
    { id: 'upsc-8', subject: 'Environment', topic: 'Biodiversity, Protected Areas & Climate Treaties' },
    { id: 'upsc-9', subject: 'Sci & Tech', topic: 'Space, Defence, Biotech & AI/Emerging Tech' },
    { id: 'upsc-10', subject: 'CSAT', topic: 'RC Passages, Number System & Reasoning Qualifying' },
    { id: 'upsc-11', subject: 'Current', topic: 'PT-365 Schemes, Reports & International Orgs' },
    { id: 'upsc-12', subject: 'Revision', topic: '10-Year UPSC Prelims PYQ Trend Analysis' },
  ],
};

export function computeSyllabusProgress(
  trackId: MockExamTemplateId,
  progressMap: Record<string, boolean> = {},
  customTopics: SyllabusCustomTopic[] = []
): {
  items: SyllabusBlueprintItem[];
  doneCount: number;
  totalCount: number;
  pct: number;
  nextPendingTopic: SyllabusBlueprintItem | null;
} {
  const base = SYLLABUS_BLUEPRINTS[trackId] || SYLLABUS_BLUEPRINTS['ssc-steno'];
  const customForTrack = customTopics
    .filter((t) => t.trackId === trackId)
    .map((t) => ({ id: t.id, subject: t.subject, topic: t.topic }));
  const items = [...base, ...customForTrack];
  const doneCount = items.filter((i) => Boolean(progressMap[i.id])).length;
  const totalCount = items.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const nextPendingTopic = items.find((i) => !progressMap[i.id]) || null;
  return { items, doneCount, totalCount, pct, nextPendingTopic };
}

export const OFFICIAL_PORTALS = [
  { name: 'RP Skill Portal', url: RP_SKILL_URL },
  { name: 'Testbook CBT', url: TESTBOOK_URL },
  { name: 'Allahabad HC', url: 'https://www.allahabadhighcourt.in/' },
  { name: 'Delhi HC', url: 'https://delhihighcourt.nic.in/' },
  { name: 'SSC Official', url: 'https://ssc.gov.in/' },
  { name: 'Patna HC', url: 'https://patnahighcourt.gov.in/' },
];

export const FORMATTING_AUDIT_ITEMS = [
  { key: 'margins', label: 'Page Margins (1" / Exact Spec)' },
  { key: 'font', label: 'Font Family & Size (Times/Calibri 12pt)' },
  { key: 'spacing', label: 'Line Spacing (1.15 / 1.5 Exact)' },
  { key: 'alignment', label: 'Justify / Center / Right Alignment' },
  { key: 'boldItalic', label: 'Bold, Italics & Underline Accuracy' },
  { key: 'indentation', label: 'First-Line & Hanging Indentation' },
  { key: 'tables', label: 'Table Borders, Merge & Cell Padding' },
  { key: 'tabs', label: 'Tabular Column Alignment (Tab Stops)' },
  { key: 'headerFooter', label: 'Header, Footer & Page Numbering' },
  { key: 'spelling', label: 'Zero Extra Spaces / Spelling Slips' },
];

export const EXAM_BAG_ITEMS = [
  { key: 'admitCard', label: 'Printed Admit Card (2 copies)' },
  { key: 'photos', label: '2 Passport-Size Photographs' },
  { key: 'govtId', label: 'Original Govt Photo ID (Aadhaar / PAN)' },
  { key: 'pencils', label: 'Steno Pencils (HB/2B) + Sharpener' },
  { key: 'stenoPad', label: 'Shorthand Notebook / Pad' },
  { key: 'pens', label: '2 Black/Blue Ballpoint Pens' },
  { key: 'bottleWatch', label: 'Transparent Water Bottle & Analog Watch' },
];

export function createDefaultExtras(): StudyHubExtras {
  return {
    frozenDates: [],
    customDriveUrl: '',
    mockLogs: [],
    rpSkillLogs: [],
    reasoningSinks: [],
    wrongSnippets: [],
    drillCounters: {},
    essays: [],
    editorials: [],
    translations: [],
    formattingAudits: [],
    judgments: [],
    examForms: [],
    importedSlotSignatures: {},
    cbtStrategy: {
      sections: [
        { name: 'English (100 Q)', plannedMins: 55, actualMins: 0 },
        { name: 'Reasoning (50 Q)', plannedMins: 35, actualMins: 0 },
        { name: 'General Awareness (50 Q)', plannedMins: 15, actualMins: 0 },
        { name: 'Review & Marked Qs', plannedMins: 15, actualMins: 0 },
      ],
    },
    cutoffConfig: {
      category: 'UR',
      targets: {
        'SSC Steno Grade C': 168,
        'SSC Steno Grade D': 156,
        'AHC PS Stage-I': 165,
        'Delhi HC SPA CBT': 172,
      },
    },
    examBagChecklists: {},
    pitmanDrills: [],
    essayQuotes: [],
    essayRubrics: {},
    partnerByGroup: {},
    savedCaseRoutines: {},
    chronotype: 'early-bird',
    holidayDates: [],
    passageTracker: [],
    legalPhrasebook: [],
    grammarErrorTally: {},
    guessTracker: {
      right: 0,
      wrong: 0,
      correctMark: 1,
      wrongPenalty: 0.25,
    },
    pyqMastered: {},
    taperModeOverride: false,
    taperBedtime: '22:30',
    mockTemplateId: 'ssc-steno',
    syllabusProgress: {},
    syllabusCustomTopics: [],
    pomodoroAutoComplete: true,
    goalPlans: [],
    customCases: [],
    pyqProgress: {},
    pyqPystProgress: {},
    pyqPystAccuracy: {},
    pyqPyctProgress: {},
    pyqMatrixProgress: {},
    pyqWeeklyLogs: [],
    dailyStartTimes: {},
    weeklySubjectTargets: {},
  };
}

export function detectExternalLauncher(
  subject: string,
  taskName: string
): { label: string; url: string; platform: 'rp-skill' | 'testbook' } | null {
  const hay = `${subject} ${taskName}`.toLowerCase();
  if (
    hay.includes('shorthand') ||
    hay.includes('pitman') ||
    hay.includes('steno') ||
    hay.includes('dictation') ||
    hay.includes('typing') ||
    hay.includes('outline') ||
    hay.includes('transcription')
  ) {
    return { label: 'RP Skill', url: RP_SKILL_URL, platform: 'rp-skill' };
  }
  if (
    hay.includes('mock cbt') ||
    hay.includes('cbt') ||
    hay.includes('testbook') ||
    hay.includes('cloze') ||
    hay.includes('reasoning') ||
    hay.includes('pyq') ||
    hay.includes('ssc')
  ) {
    return { label: 'Testbook', url: TESTBOOK_URL, platform: 'testbook' };
  }
  return null;
}

export function recommendRoutineCase(
  avgMockTotal: number,
  latestWpm: number,
  latestErrorPct: number
): { caseId: string; caseLabel: string; reason: string } {
  if (avgMockTotal > 0 && avgMockTotal < 165) {
    return {
      caseId: 'case-4-ssc-cbt-reset',
      caseLabel: 'Case 4 · SSC CBT 180+ & 98% Steno Reset',
      reason: `Mock avg ${avgMockTotal.toFixed(0)}/200 — build CBT 180+ base + 98% accuracy.`,
    };
  }
  if (latestWpm >= 110 && latestErrorPct <= 4) {
    return {
      caseId: 'case-3-dual-ahc-dhc',
      caseLabel: 'Case 3 · Dual AHC PS + Delhi HC SPA',
      reason: `${latestWpm} WPM (${latestErrorPct}% err) — ready for alternating 30m/45m clocks.`,
    };
  }
  if (latestWpm >= 105) {
    return {
      caseId: 'case-2-dhc-spa',
      caseLabel: 'Case 2 · Delhi HC SPA (110 WPM + Mains)',
      reason: `${latestWpm} WPM — sharpen 45m transcription + 250w Descriptive Mains.`,
    };
  }
  return {
    caseId: 'case-1-ahc-ps',
    caseLabel: 'Case 1 · AHC PS Stage-II Skill & Formatting',
    reason: 'Focus on 100 WPM legal shorthand + 30m clock + MS Word formatting.',
  };
}

export function computePracticeSplit(tasks: DailyTask[]): {
  rpSkillMins: number;
  testbookMins: number;
  selfStudyMins: number;
  totalMins: number;
  rpSkillPct: number;
  testbookPct: number;
  selfStudyPct: number;
} {
  let rpSkillMins = 0;
  let testbookMins = 0;
  let selfStudyMins = 0;

  for (const t of tasks) {
    const mins = Math.max(0, timeToMinutes(t.endTime) - timeToMinutes(t.startTime));
    const launcher = detectExternalLauncher(t.subject, t.taskName);
    if (launcher?.platform === 'rp-skill') rpSkillMins += mins;
    else if (launcher?.platform === 'testbook') testbookMins += mins;
    else selfStudyMins += mins;
  }

  const totalMins = rpSkillMins + testbookMins + selfStudyMins;
  return {
    rpSkillMins,
    testbookMins,
    selfStudyMins,
    totalMins,
    rpSkillPct: totalMins > 0 ? Math.round((rpSkillMins / totalMins) * 100) : 0,
    testbookPct: totalMins > 0 ? Math.round((testbookMins / totalMins) * 100) : 0,
    selfStudyPct: totalMins > 0 ? Math.round((selfStudyMins / totalMins) * 100) : 0,
  };
}

export function calculateNegativePenalty(
  wrongCount: number,
  guessedCount: number,
  negativePerWrong = 0.25
): { totalPenalty: number; guessLeak: number; recoverableIfSkipped: number } {
  const safeWrong = Math.max(0, wrongCount);
  const safeGuess = Math.max(0, Math.min(guessedCount, safeWrong));
  const totalPenalty = Number((safeWrong * negativePerWrong).toFixed(2));
  const guessLeak = Number((safeGuess * negativePerWrong).toFixed(2));
  return {
    totalPenalty,
    guessLeak,
    recoverableIfSkipped: guessLeak,
  };
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function evaluateEssayStructure(intro: string, body: string, conclusion: string) {
  const introWords = countWords(intro);
  const bodyWords = countWords(body);
  const conclusionWords = countWords(conclusion);
  const totalWords = introWords + bodyWords + conclusionWords;
  return {
    introWords,
    bodyWords,
    conclusionWords,
    totalWords,
    overLimit: totalWords > 250,
    inSweetSpot: totalWords >= 225 && totalWords <= 255,
  };
}

export function formatWhatsAppSchedule(
  date: string,
  tasks: DailyTask[],
  userName: string
): string {
  const done = tasks.filter((t) => t.status === 'Completed').length;
  const header = `*Ranjan Pathshala · ${date}* (${userName}) — ${done}/${tasks.length} Done`;
  const rows = [...tasks]
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))
    .map((t) => {
      const mark = t.status === 'Completed' ? '[x]' : t.status === 'In Progress' ? '[~]' : '[ ]';
      return `${mark} ${formatTime12h(t.startTime)}–${formatTime12h(t.endTime)} · ${t.subject}: ${t.taskName}`;
    });
  return [header, ...rows].join('\n');
}

export function computeSleepCorrelation(
  tasks: DailyTask[],
  reflections: DailyReflection[]
): { wellRestedRate: number | null; lowSleepRate: number | null; trackedDays: number } {
  const byDate = new Map<string, { total: number; done: number }>();
  for (const t of tasks) {
    const cur = byDate.get(t.date) || { total: 0, done: 0 };
    cur.total += 1;
    if (t.status === 'Completed') cur.done += 1;
    byDate.set(t.date, cur);
  }

  let highSum = 0;
  let highCount = 0;
  let lowSum = 0;
  let lowCount = 0;

  for (const ref of reflections) {
    if (typeof ref.sleepHours !== 'number' || ref.sleepHours <= 0) continue;
    const stats = byDate.get(ref.date);
    if (!stats || stats.total === 0) continue;
    const rate = (stats.done / stats.total) * 100;
    if (ref.sleepHours >= 7) {
      highSum += rate;
      highCount += 1;
    } else {
      lowSum += rate;
      lowCount += 1;
    }
  }

  return {
    wellRestedRate: highCount > 0 ? Math.round(highSum / highCount) : null,
    lowSleepRate: lowCount > 0 ? Math.round(lowSum / lowCount) : null,
    trackedDays: highCount + lowCount,
  };
}

export function slotSignature(slot: GroupSharedSlot): string {
  return `${slot.dayOfWeek}|${slot.startTime}|${slot.endTime}|${slot.subject}|${slot.taskName}`;
}

export function computeSm2NextReview(
  card: Flashcard,
  quality: 0 | 2 | 4 | 5,
  todayDate: string
): { intervalDays: number; easeFactor: number; repetitions: number; nextReviewDate: string } {
  const prevEase = card.easeFactor ?? 2.5;
  const prevInterval = card.intervalDays ?? 0;
  const prevReps = card.repetitions ?? 0;

  let repetitions = prevReps;
  let intervalDays = prevInterval;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = quality === 0 ? 1 : 2;
  } else {
    repetitions = prevReps + 1;
    if (repetitions === 1) intervalDays = 1;
    else if (repetitions === 2) intervalDays = 6;
    else intervalDays = Math.max(2, Math.round(prevInterval * prevEase));
    if (quality === 5) intervalDays = Math.round(intervalDays * 1.25);
  }

  const easeDelta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const easeFactor = Number(Math.max(1.3, prevEase + easeDelta).toFixed(2));
  const nextReviewDate = addDaysISO(todayDate, intervalDays);

  return { intervalDays, easeFactor, repetitions, nextReviewDate };
}

export function parseFlashcardsCsv(
  rawText: string,
  defaultSubject = 'Imported'
): { question: string; answer: string; subject: string }[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const results: { question: string; answer: string; subject: string }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && /^question\s*[,;\t]/i.test(line)) continue;
    const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const parts = line
      .split(sep)
      .map((p) => p.trim().replace(/^"|"$/g, ''));
    if (parts.length >= 2 && parts[0] && parts[1]) {
      results.push({
        question: parts[0].slice(0, 300),
        answer: parts[1].slice(0, 600),
        subject: (parts[2] || defaultSubject).slice(0, 60),
      });
    }
  }
  return results;
}

export function detectForgottenSubjects(
  tasks: DailyTask[],
  gkProgress: Record<number, GkDayProgress>,
  todayDate: string,
  staleDays = 7
): { subject: string; daysSince: number | null; suggestion: string }[] {
  const coreSubjects = [
    { name: 'Shorthand', keywords: ['shorthand', 'steno', 'pitman', 'dictation', 'transcription'] },
    { name: 'Typing & Formatting', keywords: ['typing', 'word', 'formatting'] },
    { name: 'English & Mains', keywords: ['english', 'vocab', 'essay', 'editorial', 'translation', 'grammar'] },
    { name: 'Reasoning', keywords: ['reasoning', 'cbt', 'mock'] },
    { name: 'Static GK & GS', keywords: ['gk', 'gs', 'polity', 'history', 'current'] },
  ];

  const todayMs = new Date(`${todayDate}T12:00:00`).getTime();
  const warnings: { subject: string; daysSince: number | null; suggestion: string }[] = [];

  for (const subj of coreSubjects) {
    let latestDate: string | null = null;
    for (const t of tasks) {
      if (t.status !== 'Completed') continue;
      const hay = `${t.subject} ${t.taskName}`.toLowerCase();
      if (subj.keywords.some((k) => hay.includes(k))) {
        if (!latestDate || t.date > latestDate) latestDate = t.date;
      }
    }

    // GK checklist counts if any day is marked done recently
    if (subj.name === 'Static GK & GS' && !latestDate) {
      const doneGk = Object.values(gkProgress).filter((v) => v.done).length;
      if (doneGk >= 5) continue;
    }

    if (!latestDate) {
      warnings.push({
        subject: subj.name,
        daysSince: null,
        suggestion: `No completed ${subj.name} slot logged yet — add a 45m sprint today.`,
      });
    } else {
      const diffDays = Math.floor(
        (todayMs - new Date(`${latestDate}T12:00:00`).getTime()) / 86400000
      );
      if (diffDays >= staleDays) {
        warnings.push({
          subject: subj.name,
          daysSince: diffDays,
          suggestion: `Not completed for ${diffDays} days — schedule a revision slot today.`,
        });
      }
    }
  }
  return warnings;
}

export function calculateShorthandAccuracy(
  totalWords: number,
  fullMistakes: number,
  halfMistakes: number,
  maxDhcMarks = 120
): {
  totalErrors: number;
  sscErrorPct: number;
  dhcPenaltyMarks: number;
  dhcNetMarks: number;
  sscPass: boolean;
  dhcPass: boolean;
} {
  const safeWords = Math.max(1, totalWords);
  const safeFull = Math.max(0, fullMistakes);
  const safeHalf = Math.max(0, halfMistakes);
  const totalErrors = Number((safeFull + safeHalf * 0.5).toFixed(2));
  const sscErrorPct = Number(((totalErrors / safeWords) * 100).toFixed(2));
  const dhcPenaltyMarks = Number((safeFull * 4 + safeHalf * 2).toFixed(2));
  const dhcNetMarks = Number(Math.max(0, maxDhcMarks - dhcPenaltyMarks).toFixed(2));
  return {
    totalErrors,
    sscErrorPct,
    dhcPenaltyMarks,
    dhcNetMarks,
    sscPass: sscErrorPct <= 5,
    dhcPass: sscErrorPct <= 5 && totalErrors <= 27.5,
  };
}

export function calculateTypingNetWpm(
  grossWords: number,
  minutes: number,
  errors: number,
  backspaces = 0
): {
  grossWpm: number;
  netWpm: number;
  accuracyPct: number;
  backspaceRatio: number;
} {
  const safeMins = Math.max(0.5, minutes);
  const safeWords = Math.max(0, grossWords);
  const safeErrors = Math.max(0, errors);
  const safeBackspaces = Math.max(0, backspaces);
  const grossWpm = Number((safeWords / safeMins).toFixed(1));
  const netWpm = Number(Math.max(0, (safeWords - safeErrors) / safeMins).toFixed(1));
  const accuracyPct =
    safeWords > 0
      ? Number(Math.max(0, ((safeWords - safeErrors) / safeWords) * 100).toFixed(1))
      : 100;
  const backspaceRatio =
    safeWords > 0 ? Number(((safeBackspaces / (safeWords * 5)) * 100).toFixed(1)) : 0;
  return { grossWpm, netWpm, accuracyPct, backspaceRatio };
}

export function build90DayHeatmap(
  tasks: DailyTask[],
  todayDate: string
): { date: string; completed: number; total: number; level: 0 | 1 | 2 | 3 | 4 }[] {
  const byDate = new Map<string, { completed: number; total: number }>();
  for (const t of tasks) {
    const cur = byDate.get(t.date) || { completed: 0, total: 0 };
    cur.total += 1;
    if (t.status === 'Completed') cur.completed += 1;
    byDate.set(t.date, cur);
  }

  const buckets: { date: string; completed: number; total: number; level: 0 | 1 | 2 | 3 | 4 }[] = [];
  for (let i = 89; i >= 0; i--) {
    const date = addDaysISO(todayDate, -i);
    const stat = byDate.get(date) || { completed: 0, total: 0 };
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (stat.completed >= 6) level = 4;
    else if (stat.completed >= 4) level = 3;
    else if (stat.completed >= 2) level = 2;
    else if (stat.completed >= 1) level = 1;
    buckets.push({ date, completed: stat.completed, total: stat.total, level });
  }
  return buckets;
}

export interface HomophoneQuizItem {
  id: string;
  pair: string;
  sentence: string;
  options: [string, string];
  answer: string;
  tip: string;
}

export const HOMOPHONE_QUIZ_ITEMS: HomophoneQuizItem[] = [
  {
    id: 'hq-1',
    pair: 'Council / Counsel',
    sentence: 'The learned ___ for the petitioner sought an adjournment before the Bench.',
    options: ['council', 'counsel'],
    answer: 'counsel',
    tip: 'Counsel = lawyer/advice; Council = assembly/body.',
  },
  {
    id: 'hq-2',
    pair: 'Affect / Effect',
    sentence: 'The amendment shall take ___ from the first day of April.',
    options: ['affect', 'effect'],
    answer: 'effect',
    tip: 'Effect (noun) = result/operation; Affect (verb) = influence.',
  },
  {
    id: 'hq-3',
    pair: 'Principal / Principle',
    sentence: 'Natural justice is a fundamental ___ of administrative law.',
    options: ['principal', 'principle'],
    answer: 'principle',
    tip: 'Principle = rule/doctrine; Principal = head/main sum.',
  },
  {
    id: 'hq-4',
    pair: 'Stationary / Stationery',
    sentence: 'The registry placed a fresh requisition for office ___.',
    options: ['stationary', 'stationery'],
    answer: 'stationery',
    tip: 'Stationery (e for envelope) = paper/pens; Stationary = not moving.',
  },
  {
    id: 'hq-5',
    pair: 'Waive / Wave',
    sentence: 'The respondent cannot ___ a mandatory statutory safeguard.',
    options: ['waive', 'wave'],
    answer: 'waive',
    tip: 'Waive = give up a right/claim; Wave = gesture/tide.',
  },
  {
    id: 'hq-6',
    pair: 'Statute / Statue',
    sentence: 'Every clause of the ___ must be read harmoniously.',
    options: ['statute', 'statue'],
    answer: 'statute',
    tip: 'Statute = written law/Act; Statue = carved figure.',
  },
  {
    id: 'hq-7',
    pair: 'Ordinance / Ordnance',
    sentence: 'The Governor promulgated an ___ under Article 213.',
    options: ['ordinance', 'ordnance'],
    answer: 'ordinance',
    tip: 'Ordinance = law/decree; Ordnance = military weapons/ammunition.',
  },
  {
    id: 'hq-8',
    pair: 'Cite / Site',
    sentence: 'The advocate failed to ___ any binding precedent in support.',
    options: ['cite', 'site'],
    answer: 'cite',
    tip: 'Cite = quote a case/authority; Site = physical location.',
  },
  {
    id: 'hq-9',
    pair: 'Assent / Ascent',
    sentence: 'A Money Bill becomes an Act upon receiving Presidential ___.',
    options: ['assent', 'ascent'],
    answer: 'assent',
    tip: 'Assent = official approval; Ascent = upward climb.',
  },
  {
    id: 'hq-10',
    pair: 'Bail / Bale',
    sentence: 'The High Court granted anticipatory ___ subject to conditions.',
    options: ['bail', 'bale'],
    answer: 'bail',
    tip: 'Bail = security for release; Bale = tightly bound bundle.',
  },
  {
    id: 'hq-11',
    pair: 'Elicit / Illicit',
    sentence: 'Cross-examination is meant to ___ the truth from the witness.',
    options: ['elicit', 'illicit'],
    answer: 'elicit',
    tip: 'Elicit = draw out information; Illicit = unlawful.',
  },
  {
    id: 'hq-12',
    pair: 'Discreet / Discrete',
    sentence: 'The tribunal examined three ___ issues separately.',
    options: ['discreet', 'discrete'],
    answer: 'discrete',
    tip: 'Discrete = distinct/separate; Discreet = careful/prudent.',
  },
  {
    id: 'hq-13',
    pair: 'Compliment / Complement',
    sentence: 'Digital transcription tools ___ traditional Pitman accuracy.',
    options: ['compliment', 'complement'],
    answer: 'complement',
    tip: 'Complement = complete/enhance; Compliment = praise.',
  },
  {
    id: 'hq-14',
    pair: 'Defer / Differ',
    sentence: 'The Bench decided to ___ the hearing until next Monday.',
    options: ['defer', 'differ'],
    answer: 'defer',
    tip: 'Defer = postpone; Differ = disagree.',
  },
];

export interface RedPenIssue {
  type: 'spacing' | 'punctuation' | 'capitalization' | 'duplicate' | 'grammar';
  message: string;
  excerpt: string;
}

export function analyzeTranscriptionRedPen(rawText: string): {
  wordCount: number;
  sentenceCount: number;
  issues: RedPenIssue[];
  cleanScore: number;
} {
  const text = rawText.trim();
  if (!text) {
    return { wordCount: 0, sentenceCount: 0, issues: [], cleanScore: 100 };
  }

  const wordCount = countWords(text);
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const issues: RedPenIssue[] = [];

  // 1. Double or multiple spaces
  const doubleSpaceMatches = rawText.match(/ {2,}/g);
  if (doubleSpaceMatches) {
    issues.push({
      type: 'spacing',
      message: `Found ${doubleSpaceMatches.length} extra double-space gap(s) — penalised in strict typing/steno checks.`,
      excerpt: '"  " extra whitespace',
    });
  }

  // 2. Space before punctuation
  const badPunctSpace = text.match(/\s+[,.;:!?]/g);
  if (badPunctSpace) {
    issues.push({
      type: 'punctuation',
      message: `Space detected before punctuation (${badPunctSpace.length} occurrence${badPunctSpace.length > 1 ? 's' : ''}).`,
      excerpt: badPunctSpace.slice(0, 3).join(' | '),
    });
  }

  // 3. Missing space after comma/period (excluding numbers like 2.5 or abbreviations like Art.21)
  const missingSpaceAfter = text.match(/[,;!?][A-Za-z]/g);
  if (missingSpaceAfter) {
    issues.push({
      type: 'spacing',
      message: `Missing space after punctuation (${missingSpaceAfter.length} place${missingSpaceAfter.length > 1 ? 's' : ''}).`,
      excerpt: missingSpaceAfter.slice(0, 3).join(' | '),
    });
  }

  // 4. Repeated consecutive words ("the the", "is is")
  const dupRegex = /\b([A-Za-z]+)\s+\1\b/gi;
  let dupMatch: RegExpExecArray | null;
  while ((dupMatch = dupRegex.exec(text)) !== null) {
    issues.push({
      type: 'duplicate',
      message: `Repeated word "${dupMatch[0]}" — counts as a full mistake.`,
      excerpt: dupMatch[0],
    });
  }

  // 5. Lowercase start of sentence
  for (const s of sentences) {
    if (/^[a-z]/.test(s)) {
      issues.push({
        type: 'capitalization',
        message: 'Sentence begins with a lowercase letter (half-mistake in SSC/DHC).',
        excerpt: s.slice(0, 40),
      });
    }
  }

  // 6. Missing terminal punctuation at end of passage
  if (!/[.!?]["')\]]*$/.test(text)) {
    issues.push({
      type: 'punctuation',
      message: 'Passage does not end with a full stop (.), ? or !.',
      excerpt: text.slice(-30),
    });
  }

  // 7. Standalone lowercase "i"
  if (/\bi\b/.test(text)) {
    issues.push({
      type: 'capitalization',
      message: 'Standalone lowercase pronoun "i" found — must be capitalized as "I".',
      excerpt: '... i ...',
    });
  }

  // 8. Legal proper noun lowercase check
  const legalNouns = ['supreme court', 'high court', 'constitution of india', 'parliament'];
  for (const noun of legalNouns) {
    if (text.includes(noun)) {
      issues.push({
        type: 'capitalization',
        message: `Formal legal term "${noun}" should be capitalized.`,
        excerpt: noun,
      });
    }
  }

  const cleanScore = Math.max(0, 100 - issues.length * 8);
  return {
    wordCount,
    sentenceCount: sentences.length,
    issues,
    cleanScore,
  };
}

export interface WpmTierStep {
  tierWpm: number;
  label: string;
  dailyPassages: number;
  weeksNeeded: number;
  status: 'achieved' | 'current' | 'upcoming';
}

export function computeWpmRampPlan(
  currentWpm: number,
  targetWpm: number,
  avgErrorPct: number
): {
  accuracyGatePassed: boolean;
  gateMessage: string;
  steps: WpmTierStep[];
  totalWeeks: number;
} {
  const safeCur = Math.max(60, Math.min(140, Math.round(currentWpm)));
  const safeTarget = Math.max(safeCur, Math.min(140, Math.round(targetWpm)));
  const accuracyGatePassed = avgErrorPct <= 3.0;
  const gateMessage = accuracyGatePassed
    ? `Accuracy (${avgErrorPct.toFixed(1)}%) is within <=3% gate — safe to push +10 WPM.`
    : `Hold speed at ${safeCur} WPM until error rate drops from ${avgErrorPct.toFixed(1)}% to <=3.0%.`;

  const tiers = [80, 90, 100, 110, 120];
  const steps: WpmTierStep[] = tiers
    .filter((t) => t <= Math.max(safeTarget, 100))
    .map((tierWpm) => {
      const status: WpmTierStep['status'] =
        safeCur >= tierWpm
          ? 'achieved'
          : safeCur >= tierWpm - 10
            ? 'current'
            : 'upcoming';
      const dailyPassages = tierWpm >= 110 ? 4 : tierWpm >= 100 ? 3 : 2;
      const weeksNeeded = status === 'achieved' ? 0 : accuracyGatePassed ? 2 : 3;
      const label =
        tierWpm === 80
          ? 'SSC Grade D Baseline'
          : tierWpm === 100
            ? 'SSC Grade C & AHC PS Exam Speed'
            : tierWpm === 110
              ? 'Delhi HC SPA Exam Speed'
              : tierWpm === 120
                ? 'Over-Speed Safety Cushion'
                : 'Bridge Speed Tier';
      return { tierWpm, label, dailyPassages, weeksNeeded, status };
    });

  const totalWeeks = steps.reduce((sum, s) => sum + s.weeksNeeded, 0);
  return { accuracyGatePassed, gateMessage, steps, totalWeeks };
}

export function evaluateGuessExpectation(
  right: number,
  wrong: number,
  correctMark = 1,
  wrongPenalty = 0.25
): {
  total: number;
  accuracyPct: number;
  netMarks: number;
  breakEvenPct: number;
  verdict: 'keep-guessing' | 'borderline' | 'stop-guessing';
  advice: string;
} {
  const safeR = Math.max(0, right);
  const safeW = Math.max(0, wrong);
  const total = safeR + safeW;
  const accuracyPct = total > 0 ? Number(((safeR / total) * 100).toFixed(1)) : 0;
  const netMarks = Number((safeR * correctMark - safeW * wrongPenalty).toFixed(2));
  const breakEvenPct = Number(((wrongPenalty / (correctMark + wrongPenalty)) * 100).toFixed(1));

  let verdict: 'keep-guessing' | 'borderline' | 'stop-guessing' = 'borderline';
  let advice = 'Log at least 5 educated 50-50 guesses to calibrate your break-even edge.';
  if (total >= 3) {
    if (netMarks > 0 && accuracyPct >= breakEvenPct + 10) {
      verdict = 'keep-guessing';
      advice = `Net +${netMarks} marks (${accuracyPct}% > ${breakEvenPct}% break-even). Keep attempting eliminated 50-50 choices.`;
    } else if (netMarks >= 0) {
      verdict = 'borderline';
      advice = `Near break-even (${accuracyPct}% vs ${breakEvenPct}% needed). Only attempt when 2 options are clearly eliminated.`;
    } else {
      verdict = 'stop-guessing';
      advice = `Leaking ${netMarks} marks (${accuracyPct}% < ${breakEvenPct}% break-even). Skip uncertain 50-50s to protect score.`;
    }
  }

  return { total, accuracyPct, netMarks, breakEvenPct, verdict, advice };
}

export interface PyqHeatTopic {
  id: string;
  topic: string;
  subject: 'English' | 'Reasoning' | 'Static GK' | 'Polity & Legal' | 'Computer';
  exams: ('SSC' | 'AHC' | 'DHC')[];
  frequency: 'Very High' | 'High';
}

export const PYQ_HEAT_TOPICS: PyqHeatTopic[] = [
  { id: 'pyq-1', topic: 'Active & Passive Voice (10 Qs)', subject: 'English', exams: ['SSC', 'AHC'], frequency: 'Very High' },
  { id: 'pyq-2', topic: 'Direct & Indirect Narration (10 Qs)', subject: 'English', exams: ['SSC', 'AHC'], frequency: 'Very High' },
  { id: 'pyq-3', topic: 'Cloze Test & Reading Comprehension (25 Qs)', subject: 'English', exams: ['SSC', 'DHC'], frequency: 'Very High' },
  { id: 'pyq-4', topic: 'Blackbook Idioms, OWS & Synonyms', subject: 'English', exams: ['SSC', 'AHC', 'DHC'], frequency: 'Very High' },
  { id: 'pyq-5', topic: 'Formal Letter & 250-Word Legal Essay', subject: 'English', exams: ['DHC'], frequency: 'Very High' },
  { id: 'pyq-6', topic: 'Number Series & Missing Number Traps', subject: 'Reasoning', exams: ['SSC', 'AHC'], frequency: 'Very High' },
  { id: 'pyq-7', topic: 'Syllogism, Coding-Decoding & Blood Relations', subject: 'Reasoning', exams: ['SSC', 'AHC'], frequency: 'High' },
  { id: 'pyq-8', topic: 'Seating Arrangement & Mathematical Operations', subject: 'Reasoning', exams: ['SSC'], frequency: 'High' },
  { id: 'pyq-9', topic: 'Classical Dances, Instruments & Gharanas', subject: 'Static GK', exams: ['SSC'], frequency: 'Very High' },
  { id: 'pyq-10', topic: 'Census 2011 (Literacy, Sex Ratio, Tribes)', subject: 'Static GK', exams: ['SSC', 'AHC'], frequency: 'Very High' },
  { id: 'pyq-11', topic: 'Five-Year Plans, RBI & National Income', subject: 'Static GK', exams: ['SSC'], frequency: 'High' },
  { id: 'pyq-12', topic: 'Fundamental Rights (Art 12-35), Writs & DPSP', subject: 'Polity & Legal', exams: ['SSC', 'AHC', 'DHC'], frequency: 'Very High' },
  { id: 'pyq-13', topic: 'Supreme Court, High Courts & Landmark Judgments', subject: 'Polity & Legal', exams: ['AHC', 'DHC'], frequency: 'Very High' },
  { id: 'pyq-14', topic: 'Constitutional Amendments & Schedules (1-12)', subject: 'Polity & Legal', exams: ['SSC', 'AHC', 'DHC'], frequency: 'High' },
  { id: 'pyq-15', topic: 'MS Word Shortcuts, Margins, Tabs & Formatting', subject: 'Computer', exams: ['AHC'], frequency: 'Very High' },
  { id: 'pyq-16', topic: 'MS Excel Formulas, Networking & Cyber Security', subject: 'Computer', exams: ['SSC', 'AHC', 'DHC'], frequency: 'High' },
];

export type TaskDirectoryTab = 'all' | 'upcoming' | 'today' | 'overdue' | 'completed';

export function filterTasksDirectory(
  tasks: DailyTask[],
  todayDate: string,
  tab: TaskDirectoryTab,
  query = '',
  subjectFilter = 'ALL'
): DailyTask[] {
  const q = query.trim().toLowerCase();
  const filtered = tasks.filter((t) => {
    if (tab === 'completed' && t.status !== 'Completed') return false;
    if (tab === 'today' && t.date !== todayDate) return false;
    if (tab === 'upcoming' && (t.status === 'Completed' || t.date < todayDate)) return false;
    if (tab === 'overdue' && (t.status === 'Completed' || t.date >= todayDate)) return false;

    if (subjectFilter !== 'ALL' && t.subject.toLowerCase() !== subjectFilter.toLowerCase()) {
      return false;
    }

    if (q) {
      const hay = `${t.taskName} ${t.subject} ${t.notes || ''} ${t.date}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (tab === 'completed') {
      return (
        b.date.localeCompare(a.date) ||
        timeToMinutes(b.startTime) - timeToMinutes(a.startTime)
      );
    }
    return (
      a.date.localeCompare(b.date) ||
      timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
    );
  });
}

export function computePreExamTaper(
  exams: ExamItem[],
  todayDate: string,
  manualOverride = false
): {
  active: boolean;
  reason: 'auto' | 'manual' | 'off';
  examTitle: string;
  daysLeft: number | null;
  protocol: string[];
} {
  const todayMs = new Date(`${todayDate}T00:00:00`).getTime();
  let nearest: { title: string; days: number } | null = null;
  for (const ex of exams) {
    if (!ex.date) continue;
    const ms = new Date(`${ex.date}T00:00:00`).getTime();
    const diffDays = Math.ceil((ms - todayMs) / 86400000);
    if (diffDays >= 0 && diffDays <= 7) {
      if (!nearest || diffDays < nearest.days) {
        nearest = { title: ex.title, days: diffDays };
      }
    }
  }

  const protocol = [
    'Take only 1 mock per day at your exact allotted exam shift timing.',
    'Zero new bulky topics — revise Mistake Diary, Pitman outlines & 30-Day GK only.',
    'Keep daily dictation speed steady at exam WPM (no frantic over-speed cramming).',
    'Hard screen-off & sleep lock by 10:30 PM to protect recall & finger steadiness.',
  ];

  if (nearest) {
    return {
      active: true,
      reason: 'auto',
      examTitle: nearest.title,
      daysLeft: nearest.days,
      protocol,
    };
  }
  if (manualOverride) {
    return {
      active: true,
      reason: 'manual',
      examTitle: exams[0]?.title || 'Upcoming Exam',
      daysLeft: null,
      protocol,
    };
  }
  return {
    active: false,
    reason: 'off',
    examTitle: '',
    daysLeft: null,
    protocol,
  };
}

/**
 * Returns the ISO date string for the Monday starting the week containing `todayDate`.
 */
export function getWeekStartMondayISO(todayDate: string): string {
  const dt = new Date(`${todayDate}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return todayDate;
  const dow = dt.getDay(); // 0 = Sun, 1 = Mon, ...
  const daysBack = dow === 0 ? 6 : dow - 1;
  return addDaysISO(todayDate, -daysBack);
}

export interface WeeklySubjectHourItem {
  subject: string;
  loggedHours: number;
  targetHours: number;
  pct: number;
}

/**
 * Computes weekly logged hours (from Completed tasks in the last 7 days / current Mon-Sun week)
 * against each subject's weekly target hours.
 */
export function computeWeeklySubjectHours(
  tasks: DailyTask[],
  targets: Record<string, number> = {},
  todayDate: string
): WeeklySubjectHourItem[] {
  const weekStart = getWeekStartMondayISO(todayDate);
  const weekEnd = addDaysISO(weekStart, 6);

  const minsBySubject = new Map<string, number>();
  for (const t of tasks) {
    if (t.status !== 'Completed') continue;
    if (t.date < weekStart || t.date > weekEnd) continue;
    const mins = Math.max(0, timeToMinutes(t.endTime) - timeToMinutes(t.startTime));
    const key = t.subject.trim() || 'General';
    minsBySubject.set(key, (minsBySubject.get(key) || 0) + mins);
  }

  const allSubjects = new Set<string>([
    ...Object.keys(targets),
    ...Array.from(minsBySubject.keys()),
  ]);

  const rows: WeeklySubjectHourItem[] = [];
  for (const subj of allSubjects) {
    const targetHours = Number(targets[subj] || 0);
    // Match logged minutes case-insensitively or by prefix (e.g., "English" matches "English Grammar")
    let matchedMins = 0;
    const sLow = subj.toLowerCase();
    for (const [loggedSubj, m] of minsBySubject.entries()) {
      const lLow = loggedSubj.toLowerCase();
      if (lLow === sLow || (targetHours > 0 && (lLow.includes(sLow) || sLow.includes(lLow)))) {
        matchedMins += m;
      }
    }
    if (targetHours <= 0 && matchedMins <= 0) continue;
    const loggedHours = Number((matchedMins / 60).toFixed(1));
    const pct = targetHours > 0 ? Math.min(100, Math.round((loggedHours / targetHours) * 100)) : 100;
    rows.push({ subject: subj, loggedHours, targetHours, pct });
  }

  return rows.sort((a, b) => {
    if (a.targetHours > 0 && b.targetHours === 0) return -1;
    if (b.targetHours > 0 && a.targetHours === 0) return 1;
    return b.targetHours - a.targetHours || b.loggedHours - a.loggedHours;
  });
}

export interface WeakSubjectSuggestion {
  subject: string;
  completionPct: number;
  completedCount: number;
  totalCount: number;
  source: 'tasks' | 'mock';
  reason: string;
  recommendedTaskName: string;
}

/**
 * Analyzes the last 7 days of task completion and recent mock section scores
 * to identify the #1 weakest subject needing immediate attention.
 */
export function computeWeeklyWeakSubject(
  tasks: DailyTask[],
  extras: StudyHubExtras,
  todayDate: string
): WeakSubjectSuggestion | null {
  const start7d = addDaysISO(todayDate, -6);
  const recentTasks = tasks.filter((t) => t.date >= start7d && t.date <= todayDate);

  const bySubj = new Map<string, { total: number; done: number }>();
  for (const t of recentTasks) {
    const subj = t.subject.trim() || 'General';
    if (/break|lunch|dinner|wake|rest|holiday/i.test(subj)) continue;
    const cur = bySubj.get(subj) || { total: 0, done: 0 };
    cur.total += 1;
    if (t.status === 'Completed') cur.done += 1;
    bySubj.set(subj, cur);
  }

  let worstTaskSubj: { subject: string; pct: number; done: number; total: number } | null = null;
  for (const [subject, stat] of bySubj.entries()) {
    const pct = Math.round((stat.done / stat.total) * 100);
    if (
      !worstTaskSubj ||
      pct < worstTaskSubj.pct ||
      (pct === worstTaskSubj.pct && stat.total - stat.done > worstTaskSubj.total - worstTaskSubj.done)
    ) {
      worstTaskSubj = { subject, pct, done: stat.done, total: stat.total };
    }
  }

  // Also inspect recent mocks (last 5) to spot lowest section % score
  const recentMocks = (extras.mockLogs || []).slice(-5);
  let worstMockSec: { subject: string; pct: number; avgScore: number; maxScore: number } | null = null;
  if (recentMocks.length > 0) {
    const tpl = getMockExamTemplate(extras.mockTemplateId);
    const secSums = [0, 0, 0];
    for (const m of recentMocks) {
      secSums[0] += Number(m.eng || 0);
      secSums[1] += Number(m.reas || 0);
      secSums[2] += Number(m.gk || 0);
    }
    for (let idx = 0; idx < tpl.sections.length; idx++) {
      const sec = tpl.sections[idx];
      const avg = secSums[idx] / recentMocks.length;
      const pct = sec.max > 0 ? Math.round((avg / sec.max) * 100) : 0;
      if (!worstMockSec || pct < worstMockSec.pct) {
        worstMockSec = {
          subject: sec.label,
          pct,
          avgScore: Number(avg.toFixed(1)),
          maxScore: sec.max,
        };
      }
    }
  }

  if (worstMockSec && (!worstTaskSubj || worstMockSec.pct < 65 && worstTaskSubj.pct >= 75)) {
    return {
      subject: worstMockSec.subject,
      completionPct: worstMockSec.pct,
      completedCount: 0,
      totalCount: recentMocks.length,
      source: 'mock',
      reason: `Lowest mock section avg over last ${recentMocks.length} test(s): ${worstMockSec.avgScore}/${worstMockSec.maxScore} (${worstMockSec.pct}%).`,
      recommendedTaskName: `30m Targeted ${worstMockSec.subject} Weak-Topic Drill`,
    };
  }

  if (worstTaskSubj && worstTaskSubj.pct < 100) {
    return {
      subject: worstTaskSubj.subject,
      completionPct: worstTaskSubj.pct,
      completedCount: worstTaskSubj.done,
      totalCount: worstTaskSubj.total,
      source: 'tasks',
      reason: `Lowest 7-day completion rate: ${worstTaskSubj.done}/${worstTaskSubj.total} tasks (${worstTaskSubj.pct}%).`,
      recommendedTaskName: `30m ${worstTaskSubj.subject} Catch-Up Sprint`,
    };
  }

  if (worstMockSec) {
    return {
      subject: worstMockSec.subject,
      completionPct: worstMockSec.pct,
      completedCount: 0,
      totalCount: recentMocks.length,
      source: 'mock',
      reason: `Strong task consistency! Next score gain opportunity: ${worstMockSec.subject} (${worstMockSec.avgScore}/${worstMockSec.maxScore}).`,
      recommendedTaskName: `30m ${worstMockSec.subject} Accuracy Booster`,
    };
  }

  return null;
}

export interface WeeklySummaryCardData {
  weekStart: string;
  weekEnd: string;
  isSunday: boolean;
  totalHoursStudied: number;
  tasksCompleted: number;
  tasksTotal: number;
  completionRate: number;
  goalsCompletedBatches: number;
  pyqFullCompleted: number;
  avgStartTime: string | null;
  strongestSubject: { name: string; hours: number } | null;
  weakestSubject: WeakSubjectSuggestion | null;
}

/**
 * Generates the Weekly Sunday Summary Card data (hours studied, tasks & goals completed,
 * average morning start time, strongest subject, weakest subject).
 */
export function computeWeeklySummary(
  tasks: DailyTask[],
  extras: StudyHubExtras,
  todayDate: string
): WeeklySummaryCardData {
  const weekStart = getWeekStartMondayISO(todayDate);
  const weekEnd = addDaysISO(weekStart, 6);
  const dt = new Date(`${todayDate}T12:00:00`);
  const isSunday = !Number.isNaN(dt.getTime()) && dt.getDay() === 0;

  const weekTasks = tasks.filter((t) => t.date >= weekStart && t.date <= weekEnd);
  const completedTasks = weekTasks.filter((t) => t.status === 'Completed');

  let totalMins = 0;
  const subjMins = new Map<string, number>();
  let goalsCompletedBatches = 0;

  for (const t of completedTasks) {
    const mins = Math.max(0, timeToMinutes(t.endTime) - timeToMinutes(t.startTime));
    totalMins += mins;
    const subj = t.subject.trim() || 'General';
    if (!/break|lunch|dinner|wake|rest/i.test(subj)) {
      subjMins.set(subj, (subjMins.get(subj) || 0) + mins);
    }
    if (t.goalPlanId) goalsCompletedBatches += 1;
  }

  let strongestSubject: { name: string; hours: number } | null = null;
  for (const [name, mins] of subjMins.entries()) {
    if (!strongestSubject || mins > strongestSubject.hours * 60) {
      strongestSubject = { name, hours: Number((mins / 60).toFixed(1)) };
    }
  }

  // Average Morning Start Time across this week's logged start times
  const startTimesMap = extras.dailyStartTimes || {};
  const weekStarts: number[] = [];
  for (const [dateKey, hhmm] of Object.entries(startTimesMap)) {
    if (dateKey >= weekStart && dateKey <= weekEnd && /^\d{2}:\d{2}$/.test(hhmm)) {
      weekStarts.push(timeToMinutes(hhmm));
    }
  }
  let avgStartTime: string | null = null;
  if (weekStarts.length > 0) {
    const avgMins = Math.round(weekStarts.reduce((a, b) => a + b, 0) / weekStarts.length);
    const hh = String(Math.floor(avgMins / 60)).padStart(2, '0');
    const mm = String(avgMins % 60).padStart(2, '0');
    avgStartTime = formatTime12h(`${hh}:${mm}`);
  }

  const pyqFullCompleted = Object.values(extras.pyqProgress || {}).filter((p) => p?.full).length;
  const weakestSubject = computeWeeklyWeakSubject(tasks, extras, todayDate);

  return {
    weekStart,
    weekEnd,
    isSunday,
    totalHoursStudied: Number((totalMins / 60).toFixed(1)),
    tasksCompleted: completedTasks.length,
    tasksTotal: weekTasks.length,
    completionRate:
      weekTasks.length > 0 ? Math.round((completedTasks.length / weekTasks.length) * 100) : 0,
    goalsCompletedBatches,
    pyqFullCompleted,
    avgStartTime,
    strongestSubject,
    weakestSubject,
  };
}

export interface ExamDayModeState {
  active: boolean;
  examId: string;
  examTitle: string;
  examDate: string;
  daysLeft: number;
  lightRevisionTips: string[];
}

/**
 * Countdown Exam-Day Mode (#13):
 * Automatically activates during the final 3 days (0–3 days) before any upcoming exam.
 */
export function computeExamDayMode(
  exams: ExamItem[],
  todayDate: string
): ExamDayModeState {
  const todayMs = new Date(`${todayDate}T00:00:00`).getTime();
  let nearest: { id: string; title: string; date: string; daysLeft: number } | null = null;

  for (const ex of exams) {
    if (!ex.date) continue;
    const ms = new Date(`${ex.date}T00:00:00`).getTime();
    if (Number.isNaN(ms)) continue;
    const diffDays = Math.ceil((ms - todayMs) / 86400000);
    if (diffDays >= 0 && diffDays <= 3) {
      if (!nearest || diffDays < nearest.daysLeft) {
        nearest = { id: ex.id, title: ex.title, date: ex.date, daysLeft: diffDays };
      }
    }
  }

  const lightRevisionTips = [
    'Switch to light revision only — formulas, Static GK tables, grammar rules & Mistake Diary.',
    'Skip heavy new chapters and late-night cramming; sleep 7.5+ hours before exam day.',
    'Verify your Admit Card printout, original Photo ID, 2 passport photos & center reporting time.',
  ];

  if (!nearest) {
    return {
      active: false,
      examId: '',
      examTitle: '',
      examDate: '',
      daysLeft: -1,
      lightRevisionTips,
    };
  }

  return {
    active: true,
    examId: nearest.id,
    examTitle: nearest.title,
    examDate: nearest.date,
    daysLeft: nearest.daysLeft,
    lightRevisionTips,
  };
}


