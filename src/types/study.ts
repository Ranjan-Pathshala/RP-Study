export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type TaskStatus = 'Pending' | 'In Progress' | 'Completed';
export type PriorityQuadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  targetExam: string;
  createdAt: string;
}

export interface TaskTrackerLink {
  kind: 'pyq-shift' | 'pyq-pyct' | 'pyq-pyst' | 'gk-day' | 'syllabus';
  id: string;
  section?: 'english' | 'reasoning' | 'ga' | 'full';
  sections?: ('english' | 'reasoning' | 'ga')[];
  label?: string;
}

export interface CustomPyqShiftItem {
  id: string;
  part: 'steno' | 'cgl' | 'chsl' | 'other';
  year: string;
  exam: string;
  examDate: string;
  shift: string;
  fullLabel: string;
}

export interface GoalBatchAttachment {
  planId: string;
  title: string;
  batchLabel: string;
  itemCount: number;
}

export interface DailyTask {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  subject: string;
  taskName: string;
  status: TaskStatus;
  notes: string;
  priority: PriorityQuadrant;
  refLink: string;
  sourcePreset?: string;
  goalPlanId?: string;
  goalBatches?: GoalBatchAttachment[];
  linkedTracker?: TaskTrackerLink;
}

export interface MasterRoutineSlot {
  id: string;
  dayOfWeek: DayOfWeek;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  subject: string;
  defaultTask?: string;
  priority?: PriorityQuadrant;
}

export interface DailyReflection {
  date: string;
  score: string;
  journal: string;
  sleepHours?: number;
  energy?: 'Low' | 'Med' | 'High';
}

export interface Flashcard {
  id: string;
  question: string;
  answer: string;
  subject?: string;
  intervalDays?: number;
  easeFactor?: number;
  repetitions?: number;
  nextReviewDate?: string; // YYYY-MM-DD
}

export interface ExamItem {
  id: string;
  title: string;
  date: string;
}

export interface MilestoneItem {
  id: string;
  title: string;
  status: TaskStatus;
  date: string;
}

export interface GkDayProgress {
  done: boolean;
  revised: boolean;
}

export interface GkChecklistDay {
  day: number;
  label: string;
  staticGk: string;
  coreGs: string;
  currentAffairs: string;
  isRevision?: boolean;
}

export interface PdfRoutineTimeRow {
  startTime: string;
  endTime: string;
  displaySlot: string;
  weekdaySubject: string;
  weekdayTask: string;
  altDays?: {
    days: DayOfWeek[];
    subject: string;
    task: string;
  }[];
  saturdaySubject: string;
  saturdayTask: string;
  sundaySubject: string;
  sundayTask: string;
  priority: PriorityQuadrant;
  isBreak?: boolean;
}

export interface PdfRoutinePreset {
  id: string;
  caseNumber: number;
  shortTitle: string;
  title: string;
  targetSummary: string;
  accentHex: string;
  tips: { title: string; detail: string }[];
  rows: PdfRoutineTimeRow[];
  isCustom?: boolean;
}

export type MockExamTemplateId = 'ssc-steno' | 'ssc-cgl' | 'banking-pre' | 'upsc-gs';

export interface SyllabusCustomTopic {
  id: string;
  trackId: MockExamTemplateId;
  subject: string;
  topic: string;
}

export interface SharedRoutineBundle {
  code: string;
  title: string;
  ownerName: string;
  targetExam: string;
  slots: MasterRoutineSlot[];
  createdAt: string;
}

// --- Companion Tools (Zero edits to RP Skill) ---
export interface TestbookMockEntry {
  id: string;
  date: string;
  title: string;
  templateId?: MockExamTemplateId;
  totalMax?: number;
  eng: number;
  reas: number;
  gk: number;
  total: number;
  percentile: number;
  wrongCount: number;
  guessedCount: number;
  negativePerWrong: number;
  mistakes: {
    silly: number;
    timePressure: number;
    blindGuess: number;
    conceptGap: number;
  };
  weakTopics: string[];
  testKind?: 'full' | 'sectional';
  sectionKey?: 'english' | 'reasoning' | 'ga' | 'mixed';
  sectionMax?: number;
  testUrl?: string;
  reattemptDate?: string;
  firstHalfAcc?: number;
  secondHalfAcc?: number;
}

export interface RpSkillLogEntry {
  id: string;
  date: string;
  wpm: number;
  errorPct: number;
  passageType: string;
  notes?: string;
}

export interface ReasoningSinkEntry {
  id: string;
  date: string;
  topic: string;
  seconds: number;
  notes: string;
}

export interface WrongQuestionSnippet {
  id: string;
  subject: string;
  rule: string;
  example: string;
  createdAt: string;
}

export interface DailyDrillCounters {
  date: string;
  clozeCount: number;
  rcCount: number;
  vocabSynonyms: number;
  vocabIdioms: number;
  vocabOws: number;
}

export interface EssayDraft {
  id: string;
  date: string;
  title: string;
  targetType: 'Essay' | 'Letter' | 'Precis';
  intro: string;
  body: string;
  conclusion: string;
  sourceWords?: number;
}

export interface EditorialSkeleton {
  id: string;
  date: string;
  topic: string;
  issue: string;
  points: string;
  conclusion: string;
}

export interface TranslationEntry {
  id: string;
  date: string;
  direction: 'HI-EN' | 'EN-HI';
  sourceText: string;
  translatedText: string;
}

export interface FormattingAuditEntry {
  id: string;
  date: string;
  checks: Record<string, boolean>;
  score: number;
  notes: string;
}

export interface LandmarkJudgment {
  id: string;
  caseName: string;
  year: string;
  article: string;
  holding: string;
}

export interface ExamFormEntry {
  id: string;
  examName: string;
  lastDate: string;
  feePaid: boolean;
  applied: boolean;
  admitCardReady: boolean;
  cityIntimationReady?: boolean;
  examDate?: string;
  leadDays?: number;
  rollNumber: string;
  portalUrl: string;
}

export interface CbtSectionPlan {
  name: string;
  plannedMins: number;
  actualMins: number;
}

export interface CutoffConfig {
  category: 'UR' | 'OBC' | 'EWS' | 'SC' | 'ST';
  targets: Record<string, number>;
}

export interface PitmanDrillItem {
  id: string;
  word: string;
  count: number;
  mastered: boolean;
}

export interface EssayQuoteItem {
  id: string;
  category: string;
  text: string;
  citation: string;
}

export interface EssayRubricScore {
  structure: number;
  legal: number;
  grammar: number;
  wordLimit: number;
  conclusion: number;
}

export interface HolidayDateItem {
  id: string;
  date: string; // YYYY-MM-DD
  label: string;
}

export interface DictationPassageEntry {
  id: string;
  series: 'Kailash Chandra' | 'Legal Court' | 'Editorial';
  volume: number;
  passageNo: number;
  date: string;
  wpm: number;
  errorPct: number;
  notes?: string;
}

export interface LegalPhraseItem {
  id: string;
  phrase: string;
  cue: string;
  category: string;
}

export interface GuessTrackerStats {
  right: number;
  wrong: number;
  correctMark: number;
  wrongPenalty: number;
}

export interface PyqShiftProgress {
  english: boolean;
  reasoning: boolean;
  ga: boolean;
  full: boolean;
  score?: string;
}

export interface PyqWeeklyLogEntry {
  week: number;
  target: string;
  english: string;
  reasoning: string;
  ga: string;
  total: string;
}

export interface StenoClassCheckIn {
  date: string; // YYYY-MM-DD
  status: 'attended' | 'missed';
  topic?: string;
  updatedAt: string;
}

export interface StudyHubExtras {
  frozenDates: string[];
  customDriveUrl: string;
  mockLogs: TestbookMockEntry[];
  rpSkillLogs: RpSkillLogEntry[];
  reasoningSinks: ReasoningSinkEntry[];
  wrongSnippets: WrongQuestionSnippet[];
  drillCounters: Record<string, DailyDrillCounters>;
  essays: EssayDraft[];
  editorials: EditorialSkeleton[];
  translations: TranslationEntry[];
  formattingAudits: FormattingAuditEntry[];
  judgments: LandmarkJudgment[];
  examForms: ExamFormEntry[];
  importedSlotSignatures: Record<string, string[]>;
  lastBackupAt?: string;
  cbtStrategy?: { sections: CbtSectionPlan[] };
  cutoffConfig?: CutoffConfig;
  examBagChecklists?: Record<string, Record<string, boolean>>;
  pitmanDrills?: PitmanDrillItem[];
  essayQuotes?: EssayQuoteItem[];
  essayRubrics?: Record<string, EssayRubricScore>;
  partnerByGroup?: Record<string, string>;
  // New v7 fields
  savedCaseRoutines?: Record<string, MasterRoutineSlot[]>;
  chronotype?: 'early-bird' | 'night-owl';
  holidayDates?: HolidayDateItem[];
  passageTracker?: DictationPassageEntry[];
  legalPhrasebook?: LegalPhraseItem[];
  grammarErrorTally?: Record<string, number>;
  guessTracker?: GuessTrackerStats;
  pyqMastered?: Record<string, boolean>;
  taperModeOverride?: boolean;
  taperBedtime?: string;
  mockTemplateId?: MockExamTemplateId;
  syllabusProgress?: Record<string, boolean>;
  syllabusCustomTopics?: SyllabusCustomTopic[];
  pomodoroAutoComplete?: boolean;
  showStenoTools?: boolean;
  sharedRoutineCode?: string;
  goalPlans?: GoalRangePlan[];
  customCases?: PdfRoutinePreset[];
  uiTheme?: 'light' | 'dark';
  uiAccent?: 'indigo' | 'emerald' | 'cobalt' | 'amber' | 'rose' | 'violet';
  uiLang?: 'en' | 'hi';
  uiAlarms?: boolean;
  uiEyeBreak?: boolean;
  // New v14 student-friendly trackers
  pyqProgress?: Record<string, PyqShiftProgress>;
  pyqPystProgress?: Record<string, boolean>;
  pyqPystAccuracy?: Record<string, string>;
  pyqPyctProgress?: Record<string, boolean>;
  pyqMatrixProgress?: Record<string, boolean>;
  pyqWeeklyLogs?: PyqWeeklyLogEntry[];
  dailyStartTimes?: Record<string, string>;
  weeklySubjectTargets?: Record<string, number>;
  autoCarryOverdue?: boolean;
  customPyqShifts?: CustomPyqShiftItem[];
  stenoAttendance?: StenoClassCheckIn[];
  preferredExamShift?: 'morning' | 'afternoon' | 'evening' | 'custom';
  examShiftStart?: string; // HH:MM (24h)
  examShiftEnd?: string;   // HH:MM (24h)
}

export interface GoalRangePlan {
  id: string;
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
  skipHolidays?: boolean;
  fitMode?: 'existing-slot' | 'new-slot';
  targetSlotTime?: string;
  createdAt: string;
}

export interface GroupSharedSlot {
  id: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  subject: string;
  taskName: string;
  note?: string;
}

export interface GroupMember {
  userId: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  joinedAt: string;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface GroupCheckIn {
  userId: string;
  userName: string;
  date: string;
  time: string;
}

export interface GroupLeaderboardEntry {
  userId: string;
  name: string;
  completed: number;
  total: number;
  percent: number;
}

export interface GroupSharedTimer {
  label: string;
  durationSec: number;
  endsAt: number;
  startedBy: string;
}

export interface GroupRaisedHand {
  userId: string;
  name: string;
  raisedAt: string;
}

export interface GroupWeeklyChallenge {
  title: string;
  target: number;
  progressByUser: Record<string, number>;
  updatedAt: string;
}

export interface GroupResourceItem {
  id: string;
  title: string;
  url: string;
  category: string;
  addedBy: string;
  createdAt: string;
}

export interface GroupCallAttendanceEntry {
  id: string;
  userId: string;
  userName: string;
  date: string;
  joinedAt: string;
  durationMins: number;
}

export interface GroupPollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface GroupPoll {
  id: string;
  question: string;
  options: GroupPollOption[];
  createdBy: string;
  createdAt: string;
}

export interface GroupDictationSubmission {
  userId: string;
  userName: string;
  errorPct: number;
  wpm: number;
  netTypingWpm?: number;
  submittedAt: string;
}

export interface GroupDictationSync {
  id: string;
  passageTitle: string;
  wpm: number;
  startsAt: number; // epoch ms (countdown ends at startsAt)
  startedBy: string;
  submissions: GroupDictationSubmission[];
}

export interface GroupPeerEssayReview {
  reviewerId: string;
  reviewerName: string;
  structure: number;
  legal: number;
  grammar: number;
  wordLimit: number;
  conclusion: number;
  total: number;
  comment: string;
  reviewedAt: string;
}

export interface GroupPeerEssay {
  id: string;
  authorId: string;
  authorName: string;
  type: 'Essay' | 'Letter';
  title: string;
  content: string;
  wordCount: number;
  createdAt: string;
  reviews: GroupPeerEssayReview[];
}

export interface GroupMemberStreak {
  userId: string;
  name: string;
  streak: number;
  activeToday: boolean;
}

export interface GroupTravelTag {
  userId: string;
  userName: string;
  examName: string;
  city: string;
  shift: string;
  date: string;
  updatedAt: string;
}

export interface GroupStudyStatus {
  userId: string;
  userName: string;
  subject: string;
  updatedAt: number; // epoch ms
}

export interface GroupSilentSprint {
  id: string;
  label: string;
  durationMin: number;
  startedById: string;
  startedByName: string;
  startedAt: number; // epoch ms
  endsAt: number; // epoch ms
  participants: { userId: string; userName: string; joinedAt: number }[];
}

export interface GroupDailyChallengeSubmission {
  userId: string;
  userName: string;
  completed: boolean;
  score?: number;
  maxScore?: number;
  note?: string;
  submittedAt: string;
}

export interface GroupDailyChallenge {
  id: string;
  date: string;
  title: string;
  targetType: 'pyq' | 'mock' | 'custom';
  maxScore: number;
  setBy: string;
  updatedAt: string;
  submissions: GroupDailyChallengeSubmission[];
}

export interface GroupShiftComparisonEntry {
  id: string;
  shiftLabel: string;
  userId: string;
  userName: string;
  eng: number;
  reas: number;
  gk: number;
  total: number;
  updatedAt: string;
}

export interface StudyGroup {
  id: string;
  name: string;
  description: string;
  examFocus: string;
  inviteCode: string;
  adminId: string;
  adminName: string;
  members: GroupMember[];
  sharedSlots: GroupSharedSlot[];
  sharedUpdatedAt?: string;
  pinnedNotice?: string;
  meetLink?: string;
  checkIns?: GroupCheckIn[];
  leaderboard?: GroupLeaderboardEntry[];
  sharedTimer?: GroupSharedTimer | null;
  raisedHands?: GroupRaisedHand[];
  weeklyChallenge?: GroupWeeklyChallenge | null;
  dailyChallenge?: GroupDailyChallenge | null;
  shiftComparisons?: GroupShiftComparisonEntry[];
  sharedResources?: GroupResourceItem[];
  callAttendance?: GroupCallAttendanceEntry[];
  polls?: GroupPoll[];
  dictationSync?: GroupDictationSync | null;
  weeklySkillScores?: GroupDictationSubmission[];
  peerEssays?: GroupPeerEssay[];
  memberStreaks?: GroupMemberStreak[];
  travelTags?: GroupTravelTag[];
  studyStatuses?: GroupStudyStatus[];
  silentSprint?: GroupSilentSprint | null;
  activeCall?: {
    mode: 'audio' | 'video';
    silentStudy?: boolean;
    participants: { userId: string; name: string; videoEnabled: boolean; audioEnabled: boolean }[];
    startedAt: string;
  } | null;
  createdAt: string;
}

export interface AnalyticsSummary {
  total: number;
  completed: number;
  rateNumber: number;
  rate: string;
  monthlyConsistency: Record<string, { total: number; completed: number }>;
  subjectDurations: Record<string, number>;
  currentStreak: number;
  avgScore: string;
}
