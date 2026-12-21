import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  DailyReflection,
  DailyTask,
  ExamItem,
  Flashcard,
  GkDayProgress,
  GroupMessage,
  GroupRaisedHand,
  GroupSharedSlot,
  GroupSharedTimer,
  MasterRoutineSlot,
  MilestoneItem,
  PdfRoutinePreset,
  PdfRoutineTimeRow,
  PriorityQuadrant,
  SharedRoutineBundle,
  StudyGroup,
  StudyHubExtras,
  UserProfile,
} from './src/types/study.ts';
import { PDF_ROUTINE_PRESETS } from './src/data/pdfRoutines.ts';
import {
  buildGoalRangeTasks,
  buildMultiSubjectGoalPlans,
  carryAllOverdueTasks,
  carryUnfinishedTasks,
  cleanTimeDisplay,
  compressToEmergencyDay,
  computeAnalytics,
  detachGoalPlanFromTasks,
  expandPdfCaseToWeeklyRoutine,
  findNextFreeSlotOnDate,
  flipMasterRoutineChronotype,
  formatTime12h,
  generateDailyTasksForDate,
  getDayOfWeekFromDate,
  getLocalDateISO,
  hasTimeConflict,
  normalizeSafeUrl,
  rebalanceGoalPlanTasks,
  resolveCanonicalCaseId,
  shiftDayRoutine,
  shiftSingleTask,
  addDaysISO,
} from './src/utils/routineEngine.ts';
import type { DayAdjustMode, SingleAdjustMode } from './src/utils/routineEngine.ts';
import {
  computeSm2NextReview,
  countWords,
  createDefaultExtras,
  getMockExamTemplate,
  isStenoTargetExam,
  slotSignature,
} from './src/utils/studyToolkit.ts';

interface StoredUser extends UserProfile {
  passwordSalt: string;
  passwordHash: string;
}

interface UserWorkspace {
  tasks: DailyTask[];
  masterSlots: MasterRoutineSlot[];
  reflections: DailyReflection[];
  flashcards: Flashcard[];
  exams: ExamItem[];
  milestones: MilestoneItem[];
  scratchpad: string;
  gkProgress: Record<number, GkDayProgress>;
  activePresetId: string | null;
  pinnedExamTitle: string;
  extras: StudyHubExtras;
}

interface DatabaseSchema {
  users: StoredUser[];
  workspaces: Record<string, UserWorkspace>;
  groups: StudyGroup[];
  messages: Record<string, GroupMessage[]>;
  sharedRoutines?: Record<string, SharedRoutineBundle>;
}

interface AuthedRequest extends Request {
  user?: StoredUser;
}

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'study-hub-db.json');

const resetCodeStore = new Map<
  string,
  { codeHash: string; expiresAt: number; attempts: number }
>();

function createRateLimiter(maxRequests: number, windowMs: number, errorMessage: string) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response): boolean => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    if (buckets.size > 2000) {
      for (const [key, b] of buckets.entries()) {
        if (b.resetAt <= now) buckets.delete(key);
      }
    }
    const bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      return true;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      res.status(429).json({ error: errorMessage });
      return false;
    }
    return true;
  };
}

const checkAuthRateLimit = createRateLimiter(
  25,
  15 * 60 * 1000,
  'Too many authentication attempts. Please try again later.'
);
const checkLookupRateLimit = createRateLimiter(
  30,
  15 * 60 * 1000,
  'Too many code lookup attempts. Please wait a few minutes.'
);
const checkApiWriteRateLimit = createRateLimiter(
  240,
  5 * 60 * 1000,
  'Rate limit reached. Please slow down and try again shortly.'
);

const ALLOWED_EXTRAS_KEYS = new Set<string>([
  'frozenDates',
  'customDriveUrl',
  'mockLogs',
  'rpSkillLogs',
  'reasoningSinks',
  'wrongSnippets',
  'drillCounters',
  'essays',
  'editorials',
  'translations',
  'formattingAudits',
  'judgments',
  'examForms',
  'importedSlotSignatures',
  'cbtStrategy',
  'cutoffConfig',
  'examBagChecklists',
  'pitmanDrills',
  'essayQuotes',
  'essayRubrics',
  'partnerByGroup',
  'lastBackupAt',
  'savedCaseRoutines',
  'chronotype',
  'holidayDates',
  'passageTracker',
  'legalPhrasebook',
  'grammarErrorTally',
  'guessTracker',
  'pyqMastered',
  'taperModeOverride',
  'taperBedtime',
  'mockTemplateId',
  'syllabusProgress',
  'syllabusCustomTopics',
  'pomodoroAutoComplete',
  'showStenoTools',
  'sharedRoutineCode',
  'goalPlans',
  'customCases',
  'uiTheme',
  'uiAccent',
  'uiLang',
  'uiAlarms',
  'uiEyeBreak',
  'pyqProgress',
  'pyqPystProgress',
  'pyqPystAccuracy',
  'pyqPyctProgress',
  'pyqMatrixProgress',
  'pyqWeeklyLogs',
  'customPyqShifts',
  'autoCarryOverdue',
  'stenoAttendance',
  'preferredExamShift',
  'examShiftStart',
  'examShiftEnd',
  'dailyStartTimes',
  'weeklySubjectTargets',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_UI_ACCENTS = new Set(['indigo', 'emerald', 'cobalt', 'amber', 'rose', 'violet']);

function stripUnsafeKeys(val: unknown, depth = 0): unknown {
  if (depth > 6 || val === null || val === undefined) return val;
  if (typeof val === 'string') return val.slice(0, 8000);
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'boolean') return val;
  if (Array.isArray(val)) {
    return val.slice(0, 500).map((item) => stripUnsafeKeys(item, depth + 1));
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    let count = 0;
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      if (count >= 800) break;
      out[k] = stripUnsafeKeys(v, depth + 1);
      count += 1;
    }
    return out;
  }
  return undefined;
}

function sanitizeExtrasPatch(rawPatch: unknown): Partial<StudyHubExtras> {
  if (!rawPatch || typeof rawPatch !== 'object' || Array.isArray(rawPatch)) return {};
  const clean: Record<string, unknown> = {};
  for (const [key, rawVal] of Object.entries(rawPatch as Record<string, unknown>)) {
    if (!ALLOWED_EXTRAS_KEYS.has(key) || FORBIDDEN_KEYS.has(key)) continue;
    const val = stripUnsafeKeys(rawVal, 0);
    if (key === 'customDriveUrl') {
      const s = String(val || '').trim();
      clean[key] = s ? normalizeSafeUrl(s) || '' : '';
    } else if (key === 'uiTheme') {
      clean[key] = val === 'dark' ? 'dark' : 'light';
    } else if (key === 'uiAccent') {
      clean[key] = typeof val === 'string' && VALID_UI_ACCENTS.has(val) ? val : 'indigo';
    } else if (key === 'uiLang') {
      clean[key] = val === 'hi' ? 'hi' : 'en';
    } else if (key === 'uiAlarms' || key === 'uiEyeBreak' || key === 'autoCarryOverdue') {
      clean[key] = Boolean(val);
    } else if (key === 'pyqWeeklyLogs' || key === 'customPyqShifts' || key === 'stenoAttendance') {
      clean[key] = Array.isArray(val) ? val : [];
    } else if (key === 'preferredExamShift') {
      clean[key] =
        val === 'afternoon' || val === 'evening' || val === 'custom' ? val : 'morning';
    } else if (key === 'examShiftStart' || key === 'examShiftEnd') {
      const s = String(val || '').trim();
      clean[key] = /^\d{2}:\d{2}$/.test(s) ? s : key === 'examShiftStart' ? '09:00' : '11:00';
    } else if (key === 'mockLogs' && Array.isArray(val)) {
      clean[key] = val.slice(0, 500).map((item) => {
        if (!item || typeof item !== 'object') return item;
        const m = item as Record<string, unknown>;
        return {
          ...m,
          testUrl: m.testUrl ? normalizeSafeUrl(String(m.testUrl)) || '' : '',
        };
      });
    } else if (key === 'examForms' && Array.isArray(val)) {
      clean[key] = val.slice(0, 100).map((item) => {
        if (!item || typeof item !== 'object') return item;
        const f = item as Record<string, unknown>;
        return {
          ...f,
          portalUrl: f.portalUrl ? normalizeSafeUrl(String(f.portalUrl)) || '' : '',
        };
      });
    } else {
      clean[key] = val;
    }
  }
  return clean as Partial<StudyHubExtras>;
}

const lastTaskUndoStore = new Map<
  string,
  {
    tasks: DailyTask[];
    frozenDates: string[];
    label: string;
  }
>();

function saveUndoSnapshot(userId: string, ws: UserWorkspace, label: string) {
  lastTaskUndoStore.set(userId, {
    tasks: ws.tasks.map((t) => ({ ...t })),
    frozenDates: [...(ws.extras.frozenDates || [])],
    label,
  });
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid: string;
      exp: number;
    };
    if (!parsed.uid || parsed.exp < Date.now()) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    targetExam: u.targetExam,
    createdAt: u.createdAt,
  };
}

function todayISO(): string {
  return getLocalDateISO();
}

function createEmptyWorkspace(): UserWorkspace {
  return {
    tasks: [],
    masterSlots: [],
    reflections: [],
    flashcards: [],
    exams: [],
    milestones: [],
    scratchpad: '',
    gkProgress: {},
    activePresetId: null,
    pinnedExamTitle: '',
    extras: createDefaultExtras(),
  };
}

function createEmptyDatabase(): DatabaseSchema {
  return {
    users: [],
    workspaces: {},
    groups: [],
    messages: {},
  };
}

function loadDatabase(): DatabaseSchema {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (
        parsed &&
        Array.isArray(parsed.users) &&
        parsed.workspaces &&
        typeof parsed.workspaces === 'object' &&
        Array.isArray(parsed.groups)
      ) {
        parsed.groups.forEach((g) => {
          g.activeCall = null;
        });
        if (!parsed.sharedRoutines || typeof parsed.sharedRoutines !== 'object') {
          parsed.sharedRoutines = {};
        }
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read db file, initializing clean db:', err);
  }
  const fresh = createEmptyDatabase();
  saveDatabase(fresh);
  return fresh;
}

function saveDatabase(data: DatabaseSchema): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const sanitized: DatabaseSchema = {
      ...data,
      groups: data.groups.map((g) => ({ ...g, activeCall: null })),
    };
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(sanitized, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error('Failed to persist db:', err);
  }
}

const db: DatabaseSchema = loadDatabase();

function getUserWorkspace(userId: string): UserWorkspace {
  if (!db.workspaces[userId]) {
    db.workspaces[userId] = createEmptyWorkspace();
    saveDatabase(db);
  }
  const ws = db.workspaces[userId];
  const defaults = createDefaultExtras();
  if (!ws.extras) {
    ws.extras = defaults;
    saveDatabase(db);
  } else {
    let patched = false;
    for (const [key, val] of Object.entries(defaults)) {
      if ((ws.extras as unknown as Record<string, unknown>)[key] === undefined) {
        (ws.extras as unknown as Record<string, unknown>)[key] = val;
        patched = true;
      }
    }
    if (!Array.isArray(ws.extras.pyqWeeklyLogs)) {
      ws.extras.pyqWeeklyLogs = [];
      patched = true;
    }
    if (!Array.isArray(ws.extras.customPyqShifts)) {
      ws.extras.customPyqShifts = [];
      patched = true;
    }
    if (!Array.isArray(ws.extras.stenoAttendance)) {
      ws.extras.stenoAttendance = [];
      patched = true;
    }
    if (patched) saveDatabase(db);
  }
  return ws;
}

// --- Real-time Room & Call State ---
interface WsClientMeta {
  ws: WebSocket;
  userId: string;
  userName: string;
  groupId: string | null;
}

interface CallParticipantState {
  userId: string;
  name: string;
  audioEnabled: boolean;
  videoEnabled: boolean;
  joinedAtMs: number;
  joinedAtLabel: string;
}

interface ActiveCallRoom {
  mode: 'audio' | 'video';
  silentStudy: boolean;
  startedAt: string;
  participants: Map<string, CallParticipantState>;
  sharedTimer: GroupSharedTimer | null;
  raisedHands: Map<string, GroupRaisedHand>;
}

const wsClients = new Set<WsClientMeta>();
const activeCalls = new Map<string, ActiveCallRoom>();

function getGroupCallSummary(groupId: string): StudyGroup['activeCall'] {
  const call = activeCalls.get(groupId);
  if (!call || call.participants.size === 0) return null;
  return {
    mode: call.mode,
    silentStudy: call.silentStudy,
    startedAt: call.startedAt,
    participants: Array.from(call.participants.values()),
  };
}

function getGroupSharedTimer(groupId: string): GroupSharedTimer | null {
  const call = activeCalls.get(groupId);
  if (!call || !call.sharedTimer) return null;
  if (call.sharedTimer.endsAt <= Date.now()) {
    call.sharedTimer = null;
    return null;
  }
  return call.sharedTimer;
}

function getGroupRaisedHands(groupId: string): GroupRaisedHand[] {
  const call = activeCalls.get(groupId);
  if (!call) return [];
  return Array.from(call.raisedHands.values());
}

function broadcastToGroup(groupId: string, payload: Record<string, unknown>, excludeUserId?: string) {
  const serialized = JSON.stringify(payload);
  for (const client of wsClients) {
    if (client.groupId === groupId && client.ws.readyState === WebSocket.OPEN) {
      if (excludeUserId && client.userId === excludeUserId) continue;
      client.ws.send(serialized);
    }
  }
}

function getGroupOnlineUserIds(groupId: string): string[] {
  const online = new Set<string>();
  for (const client of wsClients) {
    if (client.groupId === groupId && client.ws.readyState === WebSocket.OPEN) {
      online.add(client.userId);
    }
  }
  return Array.from(online);
}

// --- Express App ---
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});
app.use(express.json({ limit: '2mb' }));

function isSameOriginHeader(req: Request): boolean {
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;
  const origin = String(req.headers.origin || '').trim();
  const referer = String(req.headers.referer || '').trim();
  const candidate = origin || referer;
  if (!candidate) return false;
  try {
    return new URL(candidate).host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

// CSRF protection & write rate limiting on state-changing /api/* routes
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  if (!checkApiWriteRateLimit(req, res)) return;

  const authHeader = req.headers.authorization || '';
  const hasBearer = authHeader.startsWith('Bearer ') && authHeader.length > 10;
  const hasCookie = Boolean(parseCookie(req.headers.cookie, 'rp_session'));
  if (hasCookie && !hasBearer) {
    const hasCustomHeader =
      String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
    if (!hasCustomHeader && !isSameOriginHeader(req)) {
      res.status(403).json({ error: 'Cross-site request blocked for account safety.' });
      return;
    }
  }
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

function parseCookie(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const maxAgeSec = 7 * 24 * 60 * 60;
  const parts = [
    `rp_session=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    'rp_session=',
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookieToken = parseCookie(req.headers.cookie, 'rp_session');
  const token = bearerToken || cookieToken;
  const userId = verifySessionToken(token);
  if (!userId) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    res.status(401).json({ error: 'Account session expired.' });
    return;
  }
  req.user = user;
  next();
}

// --- Auth Routes ---
app.post('/api/auth/signup', (req: Request, res: Response) => {
  if (!checkAuthRateLimit(req, res)) return;
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 140);
  const password = String(req.body?.password || '');
  const targetExam = String(req.body?.targetExam || 'AHC PS / DHC SPA / SSC Steno').trim().slice(0, 80);

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters long.' });
    return;
  }
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const newUser: StoredUser = {
    id: `usr_${crypto.randomBytes(6).toString('hex')}`,
    name,
    email,
    targetExam,
    createdAt: new Date().toISOString(),
    passwordSalt: salt,
    passwordHash: hashPassword(password, salt),
  };

  const emptyWs = createEmptyWorkspace();
  const examLower = targetExam.toLowerCase();
  const initialTemplateId = examLower.includes('bank')
    ? 'banking-pre'
    : examLower.includes('upsc') || examLower.includes('pcs')
      ? 'upsc-gs'
      : examLower.includes('cgl') || examLower.includes('chsl')
        ? 'ssc-cgl'
        : 'ssc-steno';
  const tpl = getMockExamTemplate(initialTemplateId);
  emptyWs.extras.mockTemplateId = tpl.id;
  emptyWs.extras.cutoffConfig = { category: 'UR', targets: { ...tpl.defaultCutoffs } };
  emptyWs.extras.showStenoTools = isStenoTargetExam(targetExam);

  db.users.push(newUser);
  db.workspaces[newUser.id] = emptyWs;
  saveDatabase(db);

  const token = signSessionToken(newUser.id);
  setSessionCookie(req, res, token);
  res.status(201).json({ token, user: toPublicUser(newUser) });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  if (!checkAuthRateLimit(req, res)) return;
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = db.users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signSessionToken(user.id);
  setSessionCookie(req, res, token);
  res.json({ token, user: toPublicUser(user) });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  if (!checkAuthRateLimit(req, res)) return;
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  // Standalone Express mode does not include an outbound SMTP/email transport.
  // Returning a uniform 503 avoids leaking whether an account exists and avoids trapping users.
  res.status(503).json({
    error:
      'Password reset emails are not configured on this server. If you signed up using the Google Apps Script backend, reset your password there or contact the administrator.',
  });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  if (!checkAuthRateLimit(req, res)) return;
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!email || !/^\d{6}$/.test(code) || newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({
      error: 'Email, valid 6-digit reset code, and a new password (8–128 chars) are required.',
    });
    return;
  }

  const record = resetCodeStore.get(email);
  if (!record || record.expiresAt < Date.now() || record.attempts >= 5) {
    resetCodeStore.delete(email);
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const providedBuf = Buffer.from(codeHash, 'hex');
  const storedBuf = Buffer.from(record.codeHash, 'hex');
  if (providedBuf.length !== storedBuf.length || !crypto.timingSafeEqual(providedBuf, storedBuf)) {
    record.attempts += 1;
    if (record.attempts >= 5) resetCodeStore.delete(email);
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  const user = db.users.find((u) => u.email === email);
  if (!user) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  const newSalt = crypto.randomBytes(16).toString('hex');
  user.passwordSalt = newSalt;
  user.passwordHash = hashPassword(newPassword, newSalt);
  resetCodeStore.delete(email);
  saveDatabase(db);

  res.json({ ok: true, message: 'Password reset successfully. You can now sign in.' });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookieToken = parseCookie(req.headers.cookie, 'rp_session');
  const token = bearerToken || cookieToken;
  const userId = verifySessionToken(token);
  const user = userId ? db.users.find((u) => u.id === userId) : null;
  if (!user) {
    res.json({ authenticated: false, user: null });
    return;
  }
  res.json({ authenticated: true, user: toPublicUser(user) });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// --- Workspace Routes ---
app.get('/api/workspace', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  res.json(ws);
});

app.post('/api/tasks', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const date = String(req.body?.date || todayISO()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    return;
  }
  let startTime = cleanTimeDisplay(req.body?.startTime || '09:00');
  let endTime = cleanTimeDisplay(req.body?.endTime || '10:00');
  const autoSlot = Boolean(req.body?.autoSlot);
  const subject = String(req.body?.subject || 'General').trim();
  const taskName = String(req.body?.taskName || '').trim();
  const status = (req.body?.status || 'Pending') as DailyTask['status'];
  const priority = (req.body?.priority || 'Q2') as DailyTask['priority'];
  const refLink = String(req.body?.refLink || '').trim();
  const notes = String(req.body?.notes || '').trim();

  if (!taskName) {
    res.status(400).json({ error: 'Task name is required.' });
    return;
  }
  const lowerRef = refLink.toLowerCase();
  if (lowerRef.startsWith('javascript:') || lowerRef.startsWith('data:') || lowerRef.startsWith('vbscript:')) {
    res.status(400).json({ error: 'Invalid reference link protocol.' });
    return;
  }

  const sameDayTasks = ws.tasks.filter((t) => t.date === date);
  const conflict = hasTimeConflict(sameDayTasks, startTime, endTime);
  if (conflict.conflict) {
    if (autoSlot && conflict.overlappingItem) {
      const freeSlot = findNextFreeSlotOnDate(sameDayTasks, startTime, endTime);
      startTime = freeSlot.startTime;
      endTime = freeSlot.endTime;
    } else {
      res.status(conflict.overlappingItem ? 409 : 400).json({
        error: conflict.overlappingItem
          ? `Time slot conflict with existing task (${conflict.overlappingItem.startTime} – ${conflict.overlappingItem.endTime}).`
          : 'End time must be after start time.',
      });
      return;
    }
  }

  const validStatuses: DailyTask['status'][] = ['Pending', 'In Progress', 'Completed'];
  const validPriorities: DailyTask['priority'][] = ['Q1', 'Q2', 'Q3', 'Q4'];
  const safeStatus: DailyTask['status'] = validStatuses.includes(status) ? status : 'Pending';
  const safePriority: DailyTask['priority'] = validPriorities.includes(priority) ? priority : 'Q2';
  const safeRefLink = refLink ? normalizeSafeUrl(refLink) || '' : '';

  const rawLink = req.body?.linkedTracker;
  const validLinkKinds = new Set(['pyq-shift', 'pyq-pyct', 'pyq-pyst', 'gk-day', 'syllabus']);
  const validLinkSections = new Set(['english', 'reasoning', 'ga', 'full']);
  const validMultiSections = new Set(['english', 'reasoning', 'ga']);
  const rawSections: unknown[] = Array.isArray(rawLink?.sections) ? rawLink.sections : [];
  const safeSections = Array.from(
    new Set(
      rawSections
        .map((s) => String(s || '').trim())
        .filter((s): s is 'english' | 'reasoning' | 'ga' => validMultiSections.has(s))
    )
  );
  const safeLinkedTracker: DailyTask['linkedTracker'] =
    rawLink &&
    typeof rawLink === 'object' &&
    validLinkKinds.has(String(rawLink.kind)) &&
    String(rawLink.id || '').trim()
      ? {
          kind: rawLink.kind,
          id: String(rawLink.id).trim().slice(0, 100),
          section: validLinkSections.has(String(rawLink.section))
            ? rawLink.section
            : undefined,
          sections: safeSections.length > 0 ? safeSections : undefined,
          label: rawLink.label ? String(rawLink.label).trim().slice(0, 120) : undefined,
        }
      : undefined;

  const newTask: DailyTask = {
    id: `tsk_${crypto.randomBytes(6).toString('hex')}`,
    date,
    startTime,
    endTime,
    subject: subject.slice(0, 80),
    taskName: taskName.slice(0, 240),
    status: safeStatus,
    notes: notes.slice(0, 1000),
    priority: safePriority,
    refLink: safeRefLink,
    linkedTracker: safeLinkedTracker,
  };
  ws.tasks.push(newTask);
  saveDatabase(db);
  res.status(201).json({ task: newTask, workspace: ws });
});

app.post('/api/tasks/carry-unfinished', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const sourceDate = String(req.body?.sourceDate || '').trim();
  const targetDate = String(req.body?.targetDate || '').trim();
  const includeAllPrevious = Boolean(req.body?.includeAllPrevious);
  const preferredStart = req.body?.preferredStart
    ? cleanTimeDisplay(String(req.body.preferredStart))
    : undefined;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(targetDate) ||
    (!includeAllPrevious && !/^\d{4}-\d{2}-\d{2}$/.test(sourceDate))
  ) {
    res.status(400).json({ error: 'Valid sourceDate and targetDate (YYYY-MM-DD) are required.' });
    return;
  }
  saveUndoSnapshot(
    req.user!.id,
    ws,
    includeAllPrevious
      ? `auto-carry overdue -> ${targetDate}`
      : `carry unfinished (${sourceDate} -> ${targetDate})`
  );
  const result = includeAllPrevious
    ? carryAllOverdueTasks(ws.tasks, targetDate, preferredStart)
    : carryUnfinishedTasks(ws.tasks, sourceDate, targetDate, preferredStart);
  ws.tasks = result.tasks;
  saveDatabase(db);
  res.json({
    movedCount: result.movedCount,
    fromDates: 'fromDates' in result ? result.fromDates : [sourceDate],
    targetDate: result.targetDate,
    summary: result.summary,
    workspace: ws,
  });
});

app.patch('/api/tasks/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const task = ws.tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  const validStatuses: DailyTask['status'][] = ['Pending', 'In Progress', 'Completed'];
  const validPriorities: DailyTask['priority'][] = ['Q1', 'Q2', 'Q3', 'Q4'];
  if (req.body?.status && validStatuses.includes(req.body.status)) task.status = req.body.status;
  if (req.body?.notes !== undefined) task.notes = String(req.body.notes).slice(0, 1000);
  if (req.body?.priority && validPriorities.includes(req.body.priority)) task.priority = req.body.priority;
  if (req.body?.taskName) task.taskName = String(req.body.taskName).trim().slice(0, 240);
  if (req.body?.refLink !== undefined) {
    const nextRef = String(req.body.refLink).trim();
    const safeNext = nextRef ? normalizeSafeUrl(nextRef) : '';
    if (nextRef && !safeNext) {
      res.status(400).json({ error: 'Invalid reference link protocol.' });
      return;
    }
    task.refLink = safeNext || '';
  }
  saveDatabase(db);
  res.json({ task, workspace: ws });
});

app.post('/api/tasks/:id/smart-push', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const task = ws.tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  const targetDate = String(req.body?.targetDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    res.status(400).json({ error: 'Please select a valid target date.' });
    return;
  }
  const sameDay = ws.tasks.filter((t) => t.date === targetDate && t.id !== task.id);
  const conflict = hasTimeConflict(sameDay, task.startTime, task.endTime);
  if (conflict.conflict) {
    res.status(409).json({
      error: `Slot ${task.startTime}–${task.endTime} is already occupied on ${targetDate}.`,
    });
    return;
  }
  task.date = targetDate;
  saveDatabase(db);
  res.json({ task, workspace: ws });
});

app.post('/api/tasks/:id/adjust', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const mode = String(req.body?.mode || 'next-day') as SingleAdjustMode;
  if (!['next-day', 'later-today', 'custom'].includes(mode)) {
    res.status(400).json({ error: 'Invalid adjust mode.' });
    return;
  }
  const offsetMins = req.body?.offsetMins !== undefined ? Number(req.body.offsetMins) : undefined;
  const targetDate = req.body?.targetDate ? String(req.body.targetDate).trim() : undefined;
  if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    res.status(400).json({ error: 'Invalid target date format.' });
    return;
  }
  const result = shiftSingleTask(ws.tasks, req.params.id, {
    mode,
    offsetMins,
    targetDate,
    targetStart: req.body?.targetStart ? String(req.body.targetStart) : undefined,
    targetEnd: req.body?.targetEnd ? String(req.body.targetEnd) : undefined,
  });
  if (!result.updatedTask) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  saveUndoSnapshot(req.user!.id, ws, 'single slot reschedule');
  ws.tasks = result.tasks;
  saveDatabase(db);
  res.json({ task: result.updatedTask, summary: result.summary, canUndo: true, workspace: ws });
});

app.post('/api/tasks/adjust-day', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const sourceDate = String(req.body?.sourceDate || todayISO()).trim();
  const mode = String(req.body?.mode || 'move-pending-next-day') as DayAdjustMode;
  const rawOffset = req.body?.offsetMins !== undefined ? Number(req.body.offsetMins) : 60;
  const offsetMins = Number.isFinite(rawOffset) ? rawOffset : 60;
  const autoFreezeDate = Boolean(req.body?.autoFreezeDate);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) {
    res.status(400).json({ error: 'Please provide a valid source date.' });
    return;
  }
  if (!['move-pending-next-day', 'shift-later-today', 'cascade-forward-1-day'].includes(mode)) {
    res.status(400).json({ error: 'Invalid routine shift mode.' });
    return;
  }

  saveUndoSnapshot(req.user!.id, ws, `day shift (${sourceDate})`);
  const result = shiftDayRoutine(ws.tasks, sourceDate, { mode, offsetMins });
  ws.tasks = result.tasks;

  if (autoFreezeDate && result.movedCount > 0) {
    const existingFrozen = ws.extras.frozenDates || [];
    if (!existingFrozen.includes(sourceDate)) {
      ws.extras.frozenDates = [...existingFrozen, sourceDate];
    }
  }
  saveDatabase(db);
  res.json({
    movedCount: result.movedCount,
    targetDate: result.targetDate,
    summary: result.summary,
    canUndo: result.movedCount > 0,
    workspace: ws,
  });
});

app.post('/api/tasks/emergency-mode', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const sourceDate = String(req.body?.sourceDate || todayISO()).trim();
  const moveDeferredToNextDay = req.body?.moveDeferredToNextDay !== false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) {
    res.status(400).json({ error: 'Please provide a valid date.' });
    return;
  }
  saveUndoSnapshot(req.user!.id, ws, `Emergency 3h Day (${sourceDate})`);
  const result = compressToEmergencyDay(ws.tasks, sourceDate, moveDeferredToNextDay);
  ws.tasks = result.tasks;
  saveDatabase(db);
  res.json({
    keptEssentialCount: result.keptEssentialCount,
    deferredCount: result.deferredCount,
    summary: result.summary,
    canUndo: true,
    workspace: ws,
  });
});

app.post('/api/tasks/undo-shift', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const snap = lastTaskUndoStore.get(req.user!.id);
  if (!snap) {
    res.status(400).json({ error: 'No recent routine shift to undo.' });
    return;
  }
  ws.tasks = snap.tasks.map((t) => ({ ...t }));
  ws.extras.frozenDates = [...snap.frozenDates];
  lastTaskUndoStore.delete(req.user!.id);
  saveDatabase(db);
  res.json({
    summary: `Undid ${snap.label} — previous schedule restored.`,
    workspace: ws,
  });
});

app.post('/api/tasks/goal-range', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const title = String(req.body?.title || '').trim();
  const subject = String(req.body?.subject || 'General').trim() || 'General';
  const unitLabel = String(req.body?.unitLabel || '').trim().slice(0, 24);
  const startNum = Number(req.body?.startNum);
  const endNum = Number(req.body?.endNum);
  const perDay = Number(req.body?.perDay);
  const durationMins = Number(req.body?.durationMins || 30);
  const startDate = String(req.body?.startDate || todayISO()).trim();
  const preferredStart = cleanTimeDisplay(String(req.body?.preferredStart || '09:00'));
  const rawPriority = String(req.body?.priority || 'Q1');
  const priority: PriorityQuadrant = (['Q1', 'Q2', 'Q3', 'Q4'].includes(rawPriority)
    ? rawPriority
    : 'Q1') as PriorityQuadrant;
  const skipHolidays = req.body?.skipHolidays !== false;
  const fitMode = req.body?.fitMode === 'new-slot' ? 'new-slot' : 'existing-slot';
  const targetSlotTime = req.body?.targetSlotTime
    ? cleanTimeDisplay(String(req.body.targetSlotTime))
    : undefined;

  if (!title) {
    res.status(400).json({ error: 'Goal title is required (e.g. Synonyms).' });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    res.status(400).json({ error: 'Valid YYYY-MM-DD start date is required.' });
    return;
  }
  if (!Number.isFinite(startNum) || !Number.isFinite(endNum) || endNum < startNum) {
    res.status(400).json({ error: 'End number must be greater than or equal to start number.' });
    return;
  }
  if (!Number.isFinite(perDay) || perDay < 1) {
    res.status(400).json({ error: 'Daily target (per day) must be at least 1.' });
    return;
  }

  saveUndoSnapshot(req.user!.id, ws, `Goal Range (${title} ${startNum}–${endNum})`);
  const planId = `gplan_${crypto.randomBytes(5).toString('hex')}`;
  const holidayDates = (ws.extras.holidayDates || []).map((h) => h.date);

  const built = buildGoalRangeTasks({
    planId,
    title,
    subject,
    unitLabel,
    startNum,
    endNum,
    perDay,
    durationMins,
    startDate,
    preferredStart,
    priority,
    skipHolidays,
    fitMode,
    targetSlotTime,
    holidayDates,
    existingTasks: ws.tasks,
    masterSlots: ws.masterSlots,
  });

  ws.tasks = built.mergedAllTasks;
  const prevPlans = Array.isArray(ws.extras.goalPlans) ? ws.extras.goalPlans : [];
  ws.extras.goalPlans = [built.plan, ...prevPlans].slice(0, 40);
  saveDatabase(db);

  res.status(201).json({
    plan: built.plan,
    addedCount: built.dayCount,
    endDate: built.endDate,
    summary: built.summary,
    workspace: ws,
  });
});

app.delete('/api/tasks/goal-range/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const planId = String(req.params.id || '').trim();
  const removePending = req.query.removePending !== 'false';
  if (!planId) {
    res.status(400).json({ error: 'Goal plan id is required.' });
    return;
  }
  saveUndoSnapshot(req.user!.id, ws, 'remove Goal Range plan');
  ws.extras.goalPlans = (ws.extras.goalPlans || []).filter((p) => p.id !== planId);
  if (removePending) {
    ws.tasks = detachGoalPlanFromTasks(ws.tasks, planId, true).tasks;
  }
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.post('/api/tasks/goal-range/batch', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const rawGoals = Array.isArray(req.body?.goals) ? req.body.goals : [];
  if (rawGoals.length === 0 || rawGoals.length > 10) {
    res.status(400).json({ error: 'Provide between 1 and 10 subject goals to auto-fit.' });
    return;
  }

  const parsedItems = [];
  for (const g of rawGoals) {
    if (!g || typeof g !== 'object') continue;
    const item = g as Record<string, unknown>;
    const title = String(item.title || '').trim().slice(0, 80);
    const subject = String(item.subject || 'General').trim().slice(0, 60) || 'General';
    const unitLabel = String(item.unitLabel || '').trim().slice(0, 24);
    const startNum = Number(item.startNum);
    const endNum = Number(item.endNum);
    const perDay = Number(item.perDay);
    const durationMins = Number(item.durationMins || 30);
    const startDate = String(item.startDate || todayISO()).trim();
    const preferredStart = cleanTimeDisplay(String(item.preferredStart || '08:30'));
    const rawPriority = String(item.priority || 'Q1');
    const priority: PriorityQuadrant = (['Q1', 'Q2', 'Q3', 'Q4'].includes(rawPriority)
      ? rawPriority
      : 'Q1') as PriorityQuadrant;
    const skipHolidays = item.skipHolidays !== false;
    const fitMode = item.fitMode === 'new-slot' ? ('new-slot' as const) : ('existing-slot' as const);
    const targetSlotTime = item.targetSlotTime
      ? cleanTimeDisplay(String(item.targetSlotTime))
      : undefined;

    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      res.status(400).json({ error: 'Each goal requires a title and valid start date.' });
      return;
    }
    if (!Number.isFinite(startNum) || !Number.isFinite(endNum) || endNum < startNum) {
      res.status(400).json({ error: `Invalid number range for "${title}".` });
      return;
    }
    if (!Number.isFinite(perDay) || perDay < 1) {
      res.status(400).json({ error: `Daily target must be at least 1 for "${title}".` });
      return;
    }

    parsedItems.push({
      planId: `gplan_${crypto.randomBytes(5).toString('hex')}`,
      title,
      subject,
      unitLabel,
      startNum,
      endNum,
      perDay,
      durationMins,
      startDate,
      preferredStart,
      priority,
      skipHolidays,
      fitMode,
      targetSlotTime,
    });
  }

  if (parsedItems.length === 0) {
    res.status(400).json({ error: 'No valid goals found in batch.' });
    return;
  }

  saveUndoSnapshot(req.user!.id, ws, `Multi-Subject Goal Auto-Fit (${parsedItems.length} goals)`);
  const holidayDates = (ws.extras.holidayDates || []).map((h) => h.date);
  const built = buildMultiSubjectGoalPlans(parsedItems, ws.tasks, ws.masterSlots, holidayDates);

  ws.tasks = built.mergedAllTasks;
  const prevPlans = Array.isArray(ws.extras.goalPlans) ? ws.extras.goalPlans : [];
  ws.extras.goalPlans = [...built.plans.reverse(), ...prevPlans].slice(0, 40);
  saveDatabase(db);

  const summary =
    built.totalFittedInExisting > 0 && built.totalCreatedNewSlots === 0
      ? `Fitted ${built.plans.length} subject goal(s) inside your existing subject slots (${built.totalFittedInExisting} day batches · 0 extra time slots created).`
      : `Auto-fitted ${built.plans.length} subject goal(s) (${built.totalFittedInExisting} inside existing slots, ${built.totalCreatedNewSlots} new free slot(s)).`;

  res.status(201).json({
    plans: built.plans,
    addedCount: built.totalAddedSlots,
    summary,
    workspace: ws,
  });
});

app.post('/api/tasks/goal-range/:id/rebalance', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const planId = String(req.params.id || '').trim();
  const fromDate = String(req.body?.fromDate || todayISO()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
    res.status(400).json({ error: 'Valid YYYY-MM-DD start date is required.' });
    return;
  }
  const plan = (ws.extras.goalPlans || []).find((p) => p.id === planId);
  if (!plan) {
    res.status(404).json({ error: 'Goal range plan not found.' });
    return;
  }
  saveUndoSnapshot(req.user!.id, ws, `Rebalance ${plan.title}`);
  const holidayDates = (ws.extras.holidayDates || []).map((h) => h.date);
  const result = rebalanceGoalPlanTasks(plan, ws.tasks, ws.masterSlots, fromDate, holidayDates);
  ws.tasks = result.tasks;
  saveDatabase(db);
  res.json({
    rebalancedCount: result.rebalancedCount,
    endDate: result.endDate,
    summary:
      result.rebalancedCount > 0
        ? `Rebalanced ${result.rebalancedCount} pending batch(es) of "${plan.title}" from ${fromDate} to ${result.endDate} conflict-free.`
        : `All batches for "${plan.title}" are already completed!`,
    workspace: ws,
  });
});

app.post('/api/tasks/swap-order', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const sourceId = String(req.body?.sourceId || '');
  const targetId = String(req.body?.targetId || '');
  const source = ws.tasks.find((t) => t.id === sourceId);
  const target = ws.tasks.find((t) => t.id === targetId);
  if (!source || !target || source.date !== target.date) {
    res.status(400).json({ error: 'Tasks must exist on the same date to swap.' });
    return;
  }
  const tmpStart = source.startTime;
  const tmpEnd = source.endTime;
  source.startTime = target.startTime;
  source.endTime = target.endTime;
  target.startTime = tmpStart;
  target.endTime = tmpEnd;
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.delete('/api/tasks/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  ws.tasks = ws.tasks.filter((t) => t.id !== req.params.id);
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.post('/api/routine/slots', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const validDays: MasterRoutineSlot['dayOfWeek'][] = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];
  const rawDay = String(req.body?.dayOfWeek || '').trim() as MasterRoutineSlot['dayOfWeek'];
  const startTime = cleanTimeDisplay(req.body?.startTime);
  const endTime = cleanTimeDisplay(req.body?.endTime);
  const subject = String(req.body?.subject || '').trim().slice(0, 80);
  const defaultTask = String(req.body?.defaultTask || '').trim().slice(0, 200);
  const rawPriority = String(req.body?.priority || 'Q2');
  const priority = (['Q1', 'Q2', 'Q3', 'Q4'].includes(rawPriority) ? rawPriority : 'Q2') as MasterRoutineSlot['priority'];

  if (!validDays.includes(rawDay) || !subject) {
    res.status(400).json({ error: 'Valid day of week and subject are required.' });
    return;
  }
  const daySlots = ws.masterSlots.filter((s) => s.dayOfWeek === rawDay);
  const conflict = hasTimeConflict(daySlots, startTime, endTime);
  if (conflict.conflict) {
    res.status(conflict.overlappingItem ? 409 : 400).json({
      error: conflict.overlappingItem
        ? `Time slot overlaps with an existing ${rawDay} slot.`
        : 'End time must be after start time.',
    });
    return;
  }
  const slot: MasterRoutineSlot = {
    id: `slot_${crypto.randomBytes(6).toString('hex')}`,
    dayOfWeek: rawDay,
    startTime,
    endTime,
    subject,
    defaultTask: defaultTask || subject,
    priority,
  };
  ws.masterSlots.push(slot);
  saveDatabase(db);
  res.status(201).json({ slot, workspace: ws });
});

app.delete('/api/routine/slots/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  ws.masterSlots = ws.masterSlots.filter((s) => s.id !== req.params.id);
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.post('/api/routine/cases', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const existingCustom = Array.isArray(ws.extras.customCases) ? ws.extras.customCases : [];
  if (existingCustom.length >= 20) {
    res.status(400).json({ error: 'Maximum of 20 custom routine cases reached.' });
    return;
  }

  const rawTitle = String(req.body?.title || '').trim().slice(0, 110);
  const rawShort = String(req.body?.shortTitle || '').trim().slice(0, 48);
  const targetSummary = String(req.body?.targetSummary || '').trim().slice(0, 220);
  const accentHexRaw = String(req.body?.accentHex || '#0F766E').trim();
  const accentHex = /^#[0-9a-fA-F]{6}$/.test(accentHexRaw) ? accentHexRaw : '#0F766E';
  const cloneFromCaseId = String(req.body?.cloneFromCaseId || '').trim();
  const fromCurrentRoutine = Boolean(req.body?.fromCurrentRoutine);

  if (!rawTitle && !rawShort) {
    res.status(400).json({ error: 'Please provide a name for the new routine case.' });
    return;
  }

  const nextCaseNumber =
    Math.max(
      4,
      ...PDF_ROUTINE_PRESETS.map((p) => p.caseNumber),
      ...existingCustom.map((p) => p.caseNumber)
    ) + 1;

  let rows: PdfRoutineTimeRow[] = [];
  let tips: { title: string; detail: string }[] = [
    {
      title: 'Custom Case Workflow',
      detail: 'Edit slots anytime in Master Routine—changes auto-save to this case when you switch.',
    },
  ];

  if (fromCurrentRoutine && ws.masterSlots.length > 0) {
    const slotMap = new Map<string, PdfRoutineTimeRow>();
    const sorted = [...ws.masterSlots].sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (const s of sorted) {
      const key = `${s.startTime}-${s.endTime}`;
      const existing = slotMap.get(key);
      const displaySlot = `${formatTime12h(s.startTime)} – ${formatTime12h(s.endTime)}`;
      if (!existing) {
        slotMap.set(key, {
          startTime: s.startTime,
          endTime: s.endTime,
          displaySlot,
          weekdaySubject: s.dayOfWeek !== 'Saturday' && s.dayOfWeek !== 'Sunday' ? s.subject : 'Study Slot',
          weekdayTask:
            s.dayOfWeek !== 'Saturday' && s.dayOfWeek !== 'Sunday'
              ? s.defaultTask || s.subject
              : 'Core Study Session',
          saturdaySubject: s.dayOfWeek === 'Saturday' ? s.subject : s.subject,
          saturdayTask: s.dayOfWeek === 'Saturday' ? s.defaultTask || s.subject : 'Weekly Revision & Mock',
          sundaySubject: s.dayOfWeek === 'Sunday' ? s.subject : 'Rest',
          sundayTask: s.dayOfWeek === 'Sunday' ? s.defaultTask || s.subject : 'Holiday / Rest',
          priority: s.priority || 'Q1',
        });
      } else {
        if (s.dayOfWeek === 'Saturday') {
          existing.saturdaySubject = s.subject;
          existing.saturdayTask = s.defaultTask || s.subject;
        } else if (s.dayOfWeek === 'Sunday') {
          existing.sundaySubject = s.subject;
          existing.sundayTask = s.defaultTask || s.subject;
        } else if (existing.weekdaySubject === 'Study Slot') {
          existing.weekdaySubject = s.subject;
          existing.weekdayTask = s.defaultTask || s.subject;
        }
      }
    }
    rows = Array.from(slotMap.values()).slice(0, 24);
  } else if (cloneFromCaseId) {
    const source =
      PDF_ROUTINE_PRESETS.find((p) => p.id === cloneFromCaseId) ||
      existingCustom.find((p) => p.id === cloneFromCaseId);
    if (!source) {
      res.status(400).json({ error: 'Selected base case to clone was not found.' });
      return;
    }
    rows = source.rows.map((r) => ({ ...r }));
    tips = source.tips.map((t) => ({ ...t }));
  } else if (Array.isArray(req.body?.rows)) {
    const rawRows = req.body.rows.slice(0, 24);
    for (const r of rawRows) {
      if (!r || typeof r !== 'object') continue;
      const obj = r as Record<string, unknown>;
      const startTime = cleanTimeDisplay(String(obj.startTime || '09:00'));
      const endTime = cleanTimeDisplay(String(obj.endTime || '10:00'));
      const weekdaySubject = String(obj.weekdaySubject || '').trim().slice(0, 80);
      const weekdayTask = String(obj.weekdayTask || '').trim().slice(0, 240);
      if (!weekdaySubject) continue;
      const satSub = String(obj.saturdaySubject || weekdaySubject).trim().slice(0, 80);
      const satTask = String(obj.saturdayTask || `Weekly ${weekdaySubject} Mock / Revision`)
        .trim()
        .slice(0, 240);
      const sunSub = String(obj.sundaySubject || 'Rest').trim().slice(0, 80);
      const sunTask = String(obj.sundayTask || 'Holiday / Rest').trim().slice(0, 240);
      const rawPri = String(obj.priority || 'Q1');
      const priority: PriorityQuadrant = (['Q1', 'Q2', 'Q3', 'Q4'].includes(rawPri)
        ? rawPri
        : 'Q1') as PriorityQuadrant;
      rows.push({
        startTime,
        endTime,
        displaySlot: `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`,
        weekdaySubject,
        weekdayTask: weekdayTask || weekdaySubject,
        saturdaySubject: satSub,
        saturdayTask: satTask,
        sundaySubject: sunSub,
        sundayTask: sunTask,
        priority,
        isBreak: Boolean(obj.isBreak),
      });
    }
  }

  if (rows.length === 0) {
    res.status(400).json({ error: 'Add at least one time slot or choose a base routine to create a case.' });
    return;
  }

  const label = rawShort || rawTitle;
  const shortTitle = /^Case\s+\d+/i.test(label) ? label : `Case ${nextCaseNumber}: ${label}`;
  const newCase: PdfRoutinePreset = {
    id: `custom-case-${crypto.randomBytes(5).toString('hex')}`,
    caseNumber: nextCaseNumber,
    shortTitle: shortTitle.slice(0, 60),
    title: rawTitle || shortTitle,
    targetSummary: targetSummary || 'Custom user-defined study case routine',
    accentHex,
    tips,
    rows,
    isCustom: true,
  };

  ws.extras.customCases = [...existingCustom, newCase];
  saveDatabase(db);
  res.status(201).json({ customCase: newCase, workspace: ws });
});

app.delete('/api/routine/cases/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const caseId = String(req.params.id || '').trim();
  const existingCustom = Array.isArray(ws.extras.customCases) ? ws.extras.customCases : [];
  if (!existingCustom.some((c) => c.id === caseId)) {
    res.status(404).json({ error: 'Custom routine case not found.' });
    return;
  }
  ws.extras.customCases = existingCustom.filter((c) => c.id !== caseId);
  if (ws.extras.savedCaseRoutines && ws.extras.savedCaseRoutines[caseId]) {
    delete ws.extras.savedCaseRoutines[caseId];
  }
  if (ws.activePresetId === caseId) {
    ws.activePresetId = null;
  }
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.post('/api/routine/apply-preset', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const caseId = resolveCanonicalCaseId(String(req.body?.caseId || ''));
  const date = String(req.body?.date || todayISO()).trim();
  const includeBreaks = Boolean(req.body?.includeBreaks);
  const resetToDefault = Boolean(req.body?.resetToDefault);

  const defaultExpanded = expandPdfCaseToWeeklyRoutine(
    caseId,
    includeBreaks,
    ws.extras.customCases || []
  );
  if (defaultExpanded.length === 0) {
    res.status(400).json({ error: 'Unknown routine preset case.' });
    return;
  }

  saveUndoSnapshot(req.user!.id, ws, `case switch to ${caseId}`);

  // Auto-save the current active case's customized masterSlots before switching away!
  if (!ws.extras.savedCaseRoutines) ws.extras.savedCaseRoutines = {};
  if (ws.activePresetId && ws.masterSlots.length > 0) {
    ws.extras.savedCaseRoutines[ws.activePresetId] = ws.masterSlots.map((s) => ({ ...s }));
  }

  const savedForTarget = !resetToDefault ? ws.extras.savedCaseRoutines[caseId] : undefined;
  let nextMasterSlots =
    savedForTarget && savedForTarget.length > 0
      ? savedForTarget.map((s) => ({ ...s }))
      : defaultExpanded;

  // Apply user's preferred chronotype if switching to a fresh preset
  if ((!savedForTarget || savedForTarget.length === 0) && ws.extras.chronotype === 'night-owl') {
    nextMasterSlots = flipMasterRoutineChronotype(nextMasterSlots, 'night-owl');
  }

  ws.masterSlots = nextMasterSlots;
  ws.activePresetId = caseId;
  ws.extras.savedCaseRoutines[caseId] = nextMasterSlots.map((s) => ({ ...s }));

  // Preserve ALL other days AND preserve completed + custom/goal pending slots on today's date!
  const keptOtherDays = ws.tasks.filter((t) => t.date !== date);
  const preservedToday = ws.tasks.filter(
    (t) => t.date === date && (t.status === 'Completed' || !t.sourcePreset)
  );
  const completedCountToday = preservedToday.filter((t) => t.status === 'Completed').length;
  const rawToday = generateDailyTasksForDate(nextMasterSlots, date, caseId);
  const safeToday: DailyTask[] = [...preservedToday];
  const usedIds = new Set(ws.tasks.map((t) => t.id));
  let addedToday = 0;
  for (const cand of rawToday) {
    if (!hasTimeConflict(safeToday, cand.startTime, cand.endTime).conflict) {
      if (usedIds.has(cand.id)) {
        cand.id = `${cand.id}-${crypto.randomBytes(3).toString('hex')}`;
      }
      usedIds.add(cand.id);
      safeToday.push(cand);
      addedToday += 1;
    }
  }
  ws.tasks = [...keptOtherDays, ...safeToday];
  saveDatabase(db);
  res.json({
    workspace: ws,
    appliedSlots: addedToday,
    preservedCompletedToday: completedCountToday,
    restoredSavedRoutine: Boolean(savedForTarget && savedForTarget.length > 0),
  });
});

app.post('/api/routine/flip-chronotype', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const mode = req.body?.mode === 'night-owl' ? 'night-owl' : 'early-bird';
  const date = String(req.body?.date || todayISO()).trim();
  const applyToday = req.body?.applyToday !== false;

  saveUndoSnapshot(req.user!.id, ws, `chronotype flip to ${mode}`);
  ws.masterSlots = flipMasterRoutineChronotype(ws.masterSlots, mode);
  ws.extras.chronotype = mode;
  if (ws.activePresetId) {
    if (!ws.extras.savedCaseRoutines) ws.extras.savedCaseRoutines = {};
    ws.extras.savedCaseRoutines[ws.activePresetId] = ws.masterSlots.map((s) => ({ ...s }));
  }

  if (applyToday && ws.masterSlots.length > 0) {
    const keptOther = ws.tasks.filter((t) => t.date !== date);
    const preservedToday = ws.tasks.filter(
      (t) => t.date === date && (t.status === 'Completed' || !t.sourcePreset)
    );
    const freshToday = generateDailyTasksForDate(ws.masterSlots, date, ws.activePresetId || undefined);
    const placed: DailyTask[] = [...preservedToday];
    const usedIds = new Set(ws.tasks.map((t) => t.id));
    for (const t of freshToday) {
      if (!hasTimeConflict(placed, t.startTime, t.endTime).conflict) {
        if (usedIds.has(t.id)) {
          t.id = `${t.id}-${crypto.randomBytes(3).toString('hex')}`;
        }
        usedIds.add(t.id);
        placed.push(t);
      }
    }
    ws.tasks = [...keptOther, ...placed];
  }
  saveDatabase(db);
  res.json({
    mode,
    summary:
      mode === 'night-owl'
        ? 'Switched routine to Night Owl mode (09:00 AM start).'
        : 'Switched routine to Early Bird mode (05:30 AM start).',
    workspace: ws,
  });
});

app.post('/api/routine/redistribute-holiday', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const holidayDate = String(req.body?.date || todayISO()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(holidayDate)) {
    res.status(400).json({ error: 'Valid holiday date is required.' });
    return;
  }
  saveUndoSnapshot(req.user!.id, ws, `holiday redistribute (${holidayDate})`);
  const pendingOnHoliday = ws.tasks.filter(
    (t) => t.date === holidayDate && t.status !== 'Completed'
  );
  const dayBefore = addDaysISO(holidayDate, -1);
  const dayAfter = addDaysISO(holidayDate, 1);
  let moved = 0;
  for (const task of pendingOnHoliday) {
    const hay = `${task.subject} ${task.taskName}`.toLowerCase();
    const isKeyMock = hay.includes('mock') || hay.includes('shorthand') || hay.includes('mains');
    const target = isKeyMock ? dayBefore : dayAfter;
    const occupied = ws.tasks.filter((t) => t.date === target && t.id !== task.id);
    const safe = findNextFreeSlotOnDate(occupied, task.startTime, task.endTime, task.id);
    task.date = target;
    task.startTime = safe.startTime;
    task.endTime = safe.endTime;
    moved += 1;
  }
  const existingFrozen = ws.extras.frozenDates || [];
  if (!existingFrozen.includes(holidayDate)) {
    ws.extras.frozenDates = [...existingFrozen, holidayDate];
  }
  saveDatabase(db);
  res.json({
    moved,
    summary: `Protected ${holidayDate} as Holiday & redistributed ${moved} slot(s) to ${dayBefore} / ${dayAfter}.`,
    workspace: ws,
  });
});

app.post('/api/routine/generate-day', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const date = String(req.body?.date || todayISO()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    return;
  }
  const forceOnHoliday = Boolean(req.body?.force);
  const holidayMatch = (ws.extras.holidayDates || []).find((h) => h.date === date);
  if (holidayMatch && !forceOnHoliday) {
    res.json({
      workspace: ws,
      added: 0,
      skippedHoliday: holidayMatch.label,
    });
    return;
  }
  const generated = generateDailyTasksForDate(ws.masterSlots, date, ws.activePresetId || undefined);
  const existing = ws.tasks.filter((t) => t.date === date);
  const usedIds = new Set(ws.tasks.map((t) => t.id));
  let added = 0;
  for (const task of generated) {
    if (!hasTimeConflict(existing, task.startTime, task.endTime).conflict) {
      if (usedIds.has(task.id)) {
        task.id = `${task.id}-${crypto.randomBytes(3).toString('hex')}`;
      }
      usedIds.add(task.id);
      ws.tasks.push(task);
      existing.push(task);
      added += 1;
    }
  }
  saveDatabase(db);
  res.json({ workspace: ws, added });
});

app.put('/api/reflections', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const date = String(req.body?.date || todayISO()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    return;
  }
  const score = String(req.body?.score ?? '').trim().slice(0, 10);
  const journal = String(req.body?.journal ?? '').trim().slice(0, 2000);
  const rawSleep =
    req.body?.sleepHours !== undefined && req.body?.sleepHours !== '' && req.body?.sleepHours !== null
      ? Number(req.body.sleepHours)
      : undefined;
  const sleepHours =
    rawSleep !== undefined && Number.isFinite(rawSleep)
      ? Math.max(0, Math.min(24, rawSleep))
      : undefined;
  const rawEnergy = req.body?.energy;
  const energy = (['Low', 'Med', 'High'].includes(String(rawEnergy))
    ? rawEnergy
    : undefined) as DailyReflection['energy'] | undefined;
  const existing = ws.reflections.find((r) => r.date === date);
  if (existing) {
    existing.score = score;
    existing.journal = journal;
    if (sleepHours !== undefined) existing.sleepHours = sleepHours;
    if (energy) existing.energy = energy;
  } else {
    ws.reflections.push({ date, score, journal, sleepHours, energy });
  }
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.put('/api/workspace/extras', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const patch = req.body?.extras;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    res.status(400).json({ error: 'Invalid extras payload.' });
    return;
  }
  const cleanPatch = sanitizeExtrasPatch(patch);
  ws.extras = {
    ...ws.extras,
    ...cleanPatch,
  };
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.post('/api/workspace/import', requireAuth, (req: AuthedRequest, res: Response) => {
  const incoming = req.body?.workspace;
  if (!incoming || typeof incoming !== 'object' || !Array.isArray(incoming.tasks)) {
    res.status(400).json({ error: 'Invalid backup JSON structure.' });
    return;
  }
  const base = createEmptyWorkspace();
  const validDays = new Set([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ]);
  const safeTasks: DailyTask[] = incoming.tasks.slice(0, 2000).map((t: Record<string, unknown>) => ({
    id: String(t?.id || `tsk_${crypto.randomBytes(5).toString('hex')}`),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(t?.date || '')) ? String(t.date) : todayISO(),
    startTime: cleanTimeDisplay(String(t?.startTime || '09:00')),
    endTime: cleanTimeDisplay(String(t?.endTime || '10:00')),
    subject: String(t?.subject || 'General').slice(0, 80),
    taskName: String(t?.taskName || 'Task').slice(0, 240),
    status: (['Pending', 'In Progress', 'Completed'].includes(String(t?.status))
      ? t.status
      : 'Pending') as DailyTask['status'],
    notes: String(t?.notes || '').slice(0, 1000),
    priority: (['Q1', 'Q2', 'Q3', 'Q4'].includes(String(t?.priority))
      ? t.priority
      : 'Q2') as DailyTask['priority'],
    refLink: t?.refLink ? normalizeSafeUrl(String(t.refLink)) || '' : '',
    sourcePreset: t?.sourcePreset ? String(t.sourcePreset).slice(0, 80) : undefined,
    goalPlanId: t?.goalPlanId ? String(t.goalPlanId).slice(0, 80) : undefined,
  }));

  const safeMasterSlots: MasterRoutineSlot[] = Array.isArray(incoming.masterSlots)
    ? incoming.masterSlots
        .slice(0, 500)
        .filter((s: unknown): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s: Record<string, unknown>) => ({
          id: String(s.id || `slot_${crypto.randomBytes(5).toString('hex')}`),
          dayOfWeek: (validDays.has(String(s.dayOfWeek))
            ? String(s.dayOfWeek)
            : 'Monday') as MasterRoutineSlot['dayOfWeek'],
          startTime: cleanTimeDisplay(String(s.startTime || '09:00')),
          endTime: cleanTimeDisplay(String(s.endTime || '10:00')),
          subject: String(s.subject || 'General').slice(0, 80),
          defaultTask: String(s.defaultTask || s.subject || 'Task').slice(0, 200),
          priority: (['Q1', 'Q2', 'Q3', 'Q4'].includes(String(s.priority))
            ? s.priority
            : 'Q2') as MasterRoutineSlot['priority'],
        }))
    : base.masterSlots;

  const safeFlashcards: Flashcard[] = Array.isArray(incoming.flashcards)
    ? incoming.flashcards
        .slice(0, 1000)
        .filter((f: unknown): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f: Record<string, unknown>) => ({
          id: String(f.id || `fc_${crypto.randomBytes(5).toString('hex')}`),
          question: String(f.question || '').slice(0, 300),
          answer: String(f.answer || '').slice(0, 600),
          subject: String(f.subject || 'General').slice(0, 60),
          ...(typeof f.nextReviewDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.nextReviewDate)
            ? { nextReviewDate: f.nextReviewDate }
            : {}),
          ...(typeof f.intervalDays === 'number' ? { intervalDays: Math.max(0, f.intervalDays) } : {}),
          ...(typeof f.easeFactor === 'number' ? { easeFactor: Math.max(1.3, f.easeFactor) } : {}),
          ...(typeof f.repetitions === 'number' ? { repetitions: Math.max(0, f.repetitions) } : {}),
        }))
        .filter((f: Flashcard) => Boolean(f.question && f.answer))
    : base.flashcards;

  const safeExams: ExamItem[] = Array.isArray(incoming.exams)
    ? incoming.exams
        .slice(0, 100)
        .filter((e: unknown): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e: Record<string, unknown>) => ({
          id: String(e.id || `ex_${crypto.randomBytes(5).toString('hex')}`),
          title: String(e.title || '').slice(0, 120),
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) ? String(e.date) : todayISO(),
        }))
        .filter((e: ExamItem) => Boolean(e.title))
    : base.exams;

  const safeGkProgress: Record<number, GkDayProgress> = {};
  if (incoming.gkProgress && typeof incoming.gkProgress === 'object' && !Array.isArray(incoming.gkProgress)) {
    for (let day = 1; day <= 30; day += 1) {
      const item = (incoming.gkProgress as Record<string, unknown>)[String(day)];
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        safeGkProgress[day] = { done: Boolean(obj.done), revised: Boolean(obj.revised) };
      }
    }
  }

  db.workspaces[req.user!.id] = {
    tasks: safeTasks,
    masterSlots: safeMasterSlots,
    reflections: Array.isArray(incoming.reflections)
      ? incoming.reflections
          .slice(0, 500)
          .filter((r: unknown): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .map((r: Record<string, unknown>) => ({
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) ? String(r.date) : todayISO(),
            score: String(r.score ?? '').slice(0, 10),
            journal: String(r.journal ?? '').slice(0, 2000),
            ...(typeof r.sleepHours === 'number' ? { sleepHours: r.sleepHours } : {}),
            ...(['Low', 'Med', 'High'].includes(String(r.energy))
              ? { energy: r.energy as DailyReflection['energy'] }
              : {}),
          }))
      : base.reflections,
    flashcards: safeFlashcards,
    exams: safeExams,
    milestones: Array.isArray(incoming.milestones)
      ? incoming.milestones
          .slice(0, 200)
          .filter((m: unknown): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
          .map((m: Record<string, unknown>) => ({
            id: String(m.id || `ms_${crypto.randomBytes(5).toString('hex')}`),
            title: String(m.title || '').slice(0, 160),
            status: (m.status === 'Completed' ? 'Completed' : 'Pending') as MilestoneItem['status'],
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(m.date || '')) ? String(m.date) : '',
          }))
          .filter((m: MilestoneItem) => Boolean(m.title))
      : base.milestones,
    scratchpad: typeof incoming.scratchpad === 'string' ? incoming.scratchpad.slice(0, 20000) : '',
    gkProgress: safeGkProgress,
    activePresetId: typeof incoming.activePresetId === 'string' ? incoming.activePresetId.slice(0, 80) : null,
    pinnedExamTitle: typeof incoming.pinnedExamTitle === 'string' ? incoming.pinnedExamTitle.slice(0, 120) : '',
    extras: { ...base.extras, ...sanitizeExtrasPatch(incoming.extras) },
  };
  saveDatabase(db);
  res.json({ workspace: db.workspaces[req.user!.id] });
});

app.post('/api/flashcards', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const question = String(req.body?.question || '').trim().slice(0, 300);
  const answer = String(req.body?.answer || '').trim().slice(0, 600);
  const subject = String(req.body?.subject || 'General').trim().slice(0, 60);
  if (!question || !answer) {
    res.status(400).json({ error: 'Question and answer are required.' });
    return;
  }
  ws.flashcards.unshift({
    id: `fc_${crypto.randomBytes(5).toString('hex')}`,
    question,
    answer,
    subject,
  });
  if (ws.flashcards.length > 1000) ws.flashcards = ws.flashcards.slice(0, 1000);
  saveDatabase(db);
  res.status(201).json({ workspace: ws });
});

app.patch('/api/flashcards/:id/review', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const card = ws.flashcards.find((f) => f.id === req.params.id);
  if (!card) {
    res.status(404).json({ error: 'Flashcard not found.' });
    return;
  }
  const rawQuality = Number(req.body?.quality);
  const quality = ([0, 2, 4, 5].includes(rawQuality) ? rawQuality : 4) as 0 | 2 | 4 | 5;
  const todayDate =
    typeof req.body?.todayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.todayDate)
      ? req.body.todayDate
      : todayISO();
  const next = computeSm2NextReview(card, quality, todayDate);
  card.intervalDays = next.intervalDays;
  card.easeFactor = next.easeFactor;
  card.repetitions = next.repetitions;
  card.nextReviewDate = next.nextReviewDate;
  saveDatabase(db);
  res.json({
    workspace: ws,
    nextReviewDate: next.nextReviewDate,
    intervalDays: next.intervalDays,
  });
});

app.post('/api/flashcards/bulk', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const incoming = Array.isArray(req.body?.cards) ? req.body.cards : [];
  if (incoming.length === 0) {
    res.status(400).json({ error: 'Provide at least one valid flashcard row.' });
    return;
  }
  let added = 0;
  for (const row of incoming.slice(0, 200)) {
    const question = String(row?.question || '').trim().slice(0, 300);
    const answer = String(row?.answer || '').trim().slice(0, 600);
    const subject = String(row?.subject || 'Imported').trim().slice(0, 60);
    if (!question || !answer) continue;
    ws.flashcards.unshift({
      id: `fc_${crypto.randomBytes(5).toString('hex')}`,
      question,
      answer,
      subject,
    });
    added += 1;
  }
  if (added === 0) {
    res.status(400).json({ error: 'No valid question/answer pairs found.' });
    return;
  }
  saveDatabase(db);
  res.status(201).json({ workspace: ws, added });
});

app.delete('/api/flashcards/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  ws.flashcards = ws.flashcards.filter((f) => f.id !== req.params.id);
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.post('/api/exams', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const date = String(req.body?.date || '').trim();
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Exam title and valid date are required.' });
    return;
  }
  ws.exams.push({ id: `ex_${crypto.randomBytes(5).toString('hex')}`, title, date });
  if (!ws.pinnedExamTitle) ws.pinnedExamTitle = title;
  saveDatabase(db);
  res.status(201).json({ workspace: ws });
});

app.put('/api/exams/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const exam = ws.exams.find((e) => e.id === req.params.id);
  if (!exam) {
    res.status(404).json({ error: 'Exam not found.' });
    return;
  }
  const oldTitle = exam.title;
  if (req.body?.title !== undefined) {
    const trimmedTitle = String(req.body.title).trim().slice(0, 120);
    if (trimmedTitle) exam.title = trimmedTitle;
  }
  if (req.body?.date) {
    const nextDate = String(req.body.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      res.status(400).json({ error: 'Invalid exam date format.' });
      return;
    }
    exam.date = nextDate;
  }
  if (ws.pinnedExamTitle === oldTitle) ws.pinnedExamTitle = exam.title;
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.delete('/api/exams/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const target = ws.exams.find((e) => e.id === req.params.id);
  ws.exams = ws.exams.filter((e) => e.id !== req.params.id);
  if (target && ws.pinnedExamTitle === target.title) {
    ws.pinnedExamTitle = ws.exams[0]?.title || '';
  }
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.put('/api/exams/pin/select', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  ws.pinnedExamTitle = String(req.body?.title || '').trim();
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.post('/api/milestones', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const title = String(req.body?.title || '').trim().slice(0, 160);
  const rawDate = String(req.body?.date || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
  if (!title) {
    res.status(400).json({ error: 'Milestone title is required.' });
    return;
  }
  ws.milestones.push({
    id: `ms_${crypto.randomBytes(5).toString('hex')}`,
    title,
    status: 'Pending',
    date,
  });
  if (ws.milestones.length > 200) ws.milestones = ws.milestones.slice(-200);
  saveDatabase(db);
  res.status(201).json({ workspace: ws });
});

app.patch('/api/milestones/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const m = ws.milestones.find((item) => item.id === req.params.id);
  if (!m) {
    res.status(404).json({ error: 'Milestone not found.' });
    return;
  }
  const validStatuses: MilestoneItem['status'][] = ['Pending', 'In Progress', 'Completed'];
  if (req.body?.status && validStatuses.includes(req.body.status)) m.status = req.body.status;
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.delete('/api/milestones/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  ws.milestones = ws.milestones.filter((m) => m.id !== req.params.id);
  saveDatabase(db);
  res.json({ workspace: ws });
});

app.put('/api/scratchpad', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  ws.scratchpad = String(req.body?.content ?? '').slice(0, 20000);
  saveDatabase(db);
  res.json({ ok: true });
});

app.put('/api/gk-progress', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  const day = Number(req.body?.day);
  if (!Number.isInteger(day) || day < 1 || day > 30) {
    res.status(400).json({ error: 'Invalid GK day.' });
    return;
  }
  const current = ws.gkProgress[day] || { done: false, revised: false };
  ws.gkProgress[day] = {
    done: req.body?.done !== undefined ? Boolean(req.body.done) : current.done,
    revised: req.body?.revised !== undefined ? Boolean(req.body.revised) : current.revised,
  };
  saveDatabase(db);
  res.json({ workspace: ws });
});

// --- Study Group Routes ---
function computeGroupLeaderboard(group: StudyGroup, dateStr: string) {
  return group.members
    .map((m) => {
      const ws = db.workspaces[m.userId];
      const dayTasks = ws ? ws.tasks.filter((t) => t.date === dateStr) : [];
      const completed = dayTasks.filter((t) => t.status === 'Completed').length;
      const total = dayTasks.length;
      const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
      return { userId: m.userId, name: m.name, completed, total, percent };
    })
    .sort((a, b) => b.percent - a.percent || b.completed - a.completed);
}

function computeGroupMemberStreaks(group: StudyGroup, dateStr: string) {
  return group.members
    .map((m) => {
      const ws = db.workspaces[m.userId];
      if (!ws) return { userId: m.userId, name: m.name, streak: 0, activeToday: false };
      const holidayIso = (ws.extras?.holidayDates || []).map((h) => h.date);
      const frozen = Array.from(new Set([...(ws.extras?.frozenDates || []), ...holidayIso]));
      const summary = computeAnalytics(ws.tasks, ws.reflections, dateStr, frozen);
      const activeToday = ws.tasks.some((t) => t.date === dateStr && t.status === 'Completed');
      return {
        userId: m.userId,
        name: m.name,
        streak: summary.currentStreak,
        activeToday,
      };
    })
    .sort((a, b) => b.streak - a.streak);
}

function formatGroupForUser(
  group: StudyGroup,
  userId: string,
  dateStr = todayISO()
): StudyGroup & { isMember: boolean } {
  const isMember = group.members.some((m) => m.userId === userId);
  return {
    ...group,
    inviteCode: isMember ? group.inviteCode : '',
    sharedSlots: isMember ? group.sharedSlots : [],
    pinnedNotice: isMember ? group.pinnedNotice : '',
    activeCall: isMember ? getGroupCallSummary(group.id) : null,
    sharedTimer: isMember ? getGroupSharedTimer(group.id) : null,
    raisedHands: isMember ? getGroupRaisedHands(group.id) : [],
    leaderboard: isMember ? computeGroupLeaderboard(group, dateStr) : [],
    checkIns: isMember ? (group.checkIns || []).filter((c) => c.date === dateStr) : [],
    weeklyChallenge: isMember ? group.weeklyChallenge || null : null,
    dailyChallenge: isMember ? group.dailyChallenge || null : null,
    shiftComparisons: isMember ? (group.shiftComparisons || []).slice(0, 100) : [],
    sharedResources: isMember ? group.sharedResources || [] : [],
    callAttendance: isMember ? (group.callAttendance || []).slice(0, 30) : [],
    polls: isMember ? group.polls || [] : [],
    dictationSync: isMember ? group.dictationSync || null : null,
    weeklySkillScores: isMember ? (group.weeklySkillScores || []).slice(0, 50) : [],
    peerEssays: isMember ? (group.peerEssays || []).slice(0, 25) : [],
    memberStreaks: isMember ? computeGroupMemberStreaks(group, dateStr) : [],
    travelTags: isMember ? group.travelTags || [] : [],
    isMember,
    members: isMember
      ? group.members
      : group.members.map((m) => ({ ...m, email: '' })),
  };
}

app.get('/api/groups', requireAuth, (req: AuthedRequest, res: Response) => {
  const dateStr = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
    ? req.query.date
    : todayISO();
  const list = db.groups.map((g) => formatGroupForUser(g, req.user!.id, dateStr));
  res.json({ groups: list });
});

app.post('/api/groups', requireAuth, (req: AuthedRequest, res: Response) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const description = String(req.body?.description || '').trim().slice(0, 300);
  const examFocus = String(req.body?.examFocus || 'Steno / SSC / High Court').trim().slice(0, 80);
  if (name.length < 3) {
    res.status(400).json({ error: 'Group name must be at least 3 characters.' });
    return;
  }
  const inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  const newGroup: StudyGroup = {
    id: `grp_${crypto.randomBytes(6).toString('hex')}`,
    name,
    description: description || 'Collaborative study room with shared time slots and live audio/video sessions.',
    examFocus,
    inviteCode,
    adminId: req.user!.id,
    adminName: req.user!.name,
    members: [
      {
        userId: req.user!.id,
        name: req.user!.name,
        email: req.user!.email,
        role: 'admin',
        joinedAt: new Date().toISOString(),
      },
    ],
    sharedSlots: [],
    activeCall: null,
    createdAt: new Date().toISOString(),
  };
  db.groups.unshift(newGroup);
  db.messages[newGroup.id] = [
    {
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      groupId: newGroup.id,
      userId: req.user!.id,
      userName: req.user!.name,
      text: `Created study group "${name}". Share invite code ${inviteCode} with study partners.`,
      createdAt: new Date().toISOString(),
    },
  ];
  saveDatabase(db);
  res.status(201).json({ group: formatGroupForUser(newGroup, req.user!.id) });
});

app.post('/api/groups/join', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!checkLookupRateLimit(req, res)) return;
  const inviteCode = String(req.body?.inviteCode || '').trim().toUpperCase().slice(0, 16);
  if (!inviteCode) {
    res.status(400).json({ error: 'A valid group invite code is required to join.' });
    return;
  }
  const group = db.groups.find((g) => g.inviteCode.toUpperCase() === inviteCode);
  if (!group) {
    res.status(404).json({ error: 'Study group not found. Check the invite code and try again.' });
    return;
  }
  if (!group.members.some((m) => m.userId === req.user!.id)) {
    group.members.push({
      userId: req.user!.id,
      name: req.user!.name,
      email: req.user!.email,
      role: 'member',
      joinedAt: new Date().toISOString(),
    });
    saveDatabase(db);
    broadcastToGroup(group.id, {
      type: 'group:updated',
      group: formatGroupForUser(group, req.user!.id),
    });
  }
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/share-slots', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) {
    res.status(404).json({ error: 'Study group not found.' });
    return;
  }
  if (group.adminId !== req.user!.id) {
    res.status(403).json({ error: 'Only the group admin can publish shared time slots.' });
    return;
  }

  const mode = String(req.body?.mode || 'custom');
  let slotsToShare: GroupSharedSlot[] = [];

  if (mode === 'my-routine') {
    const ws = getUserWorkspace(req.user!.id);
    const filterDay = req.body?.dayOfWeek ? String(req.body.dayOfWeek) : null;
    const source = filterDay
      ? ws.masterSlots.filter((s) => s.dayOfWeek === filterDay)
      : ws.masterSlots;
    slotsToShare = source.map((s) => ({
      id: `shr_${crypto.randomBytes(4).toString('hex')}`,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      subject: s.subject,
      taskName: s.defaultTask || s.subject,
      note: String(req.body?.note || '').trim(),
    }));
  } else if (mode === 'preset') {
    const caseId = String(req.body?.caseId || '');
    const expanded = expandPdfCaseToWeeklyRoutine(caseId, false);
    slotsToShare = expanded.map((s) => ({
      id: `shr_${crypto.randomBytes(4).toString('hex')}`,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      subject: s.subject,
      taskName: s.defaultTask || s.subject,
      note: String(req.body?.note || '').trim(),
    }));
  } else if (mode === 'append-slot') {
    const dayOfWeek = req.body?.dayOfWeek as GroupSharedSlot['dayOfWeek'];
    const startTime = cleanTimeDisplay(req.body?.startTime);
    const endTime = cleanTimeDisplay(req.body?.endTime);
    const subject = String(req.body?.subject || '').trim();
    const taskName = String(req.body?.taskName || '').trim();
    const note = String(req.body?.note || '').trim();
    if (!dayOfWeek || !subject || !taskName) {
      res.status(400).json({ error: 'Day, subject, and task title are required.' });
      return;
    }
    slotsToShare = [
      ...group.sharedSlots,
      {
        id: `shr_${crypto.randomBytes(4).toString('hex')}`,
        dayOfWeek,
        startTime,
        endTime,
        subject,
        taskName,
        note,
      },
    ];
  } else if (Array.isArray(req.body?.slots)) {
    const validDays = new Set([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ]);
    const incoming: GroupSharedSlot[] = req.body.slots
      .slice(0, 120)
      .filter((s: unknown): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s: Record<string, unknown>) => ({
        id: `shr_${crypto.randomBytes(4).toString('hex')}`,
        dayOfWeek: (validDays.has(String(s.dayOfWeek))
          ? String(s.dayOfWeek)
          : 'Monday') as GroupSharedSlot['dayOfWeek'],
        startTime: cleanTimeDisplay(String(s.startTime || '09:00')),
        endTime: cleanTimeDisplay(String(s.endTime || '10:00')),
        subject: String(s.subject || 'General').trim().slice(0, 80),
        taskName: String(s.taskName || s.subject || 'Study Slot').trim().slice(0, 200),
        note: String(s.note || req.body?.note || '').trim().slice(0, 200),
      }));

    if (req.body?.append === true) {
      const seen = new Set(group.sharedSlots.map(slotSignature));
      const merged = [...group.sharedSlots];
      for (const item of incoming) {
        const sig = slotSignature(item);
        if (!seen.has(sig)) {
          seen.add(sig);
          merged.push(item);
        }
      }
      slotsToShare = merged.slice(0, 120);
    } else {
      slotsToShare = incoming;
    }
  }

  if (slotsToShare.length === 0) {
    res.status(400).json({ error: 'No time slots found to share. Select at least one slot first.' });
    return;
  }

  group.sharedSlots = slotsToShare;
  group.sharedUpdatedAt = new Date().toISOString();
  saveDatabase(db);

  broadcastToGroup(group.id, {
    type: 'group:slots_updated',
    groupId: group.id,
    sharedSlots: group.sharedSlots,
    sharedUpdatedAt: group.sharedUpdatedAt,
  });

  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/import-slots', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) {
    res.status(404).json({ error: 'Study group not found.' });
    return;
  }
  if (!group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Join this group first to import its shared time slots.' });
    return;
  }
  if (group.sharedSlots.length === 0) {
    res.status(400).json({ error: 'Admin has not shared any time slots yet.' });
    return;
  }

  const requestedIds = Array.isArray(req.body?.slotIds)
    ? new Set(req.body.slotIds.map((id: unknown) => String(id)))
    : null;
  const slotsToImport =
    requestedIds && requestedIds.size > 0
      ? group.sharedSlots.filter((s) => requestedIds.has(s.id))
      : group.sharedSlots;

  if (slotsToImport.length === 0) {
    res.status(400).json({ error: 'No matching shared slots selected to import.' });
    return;
  }

  const ws = getUserWorkspace(req.user!.id);
  const date = String(req.body?.date || todayISO()).trim();
  const targetDay = getDayOfWeekFromDate(date);
  let importedMaster = 0;
  let importedTasks = 0;

  for (const shared of slotsToImport) {
    const sameDayMaster = ws.masterSlots.filter((s) => s.dayOfWeek === shared.dayOfWeek);
    if (!hasTimeConflict(sameDayMaster, shared.startTime, shared.endTime).conflict) {
      ws.masterSlots.push({
        id: `imp_${crypto.randomBytes(5).toString('hex')}`,
        dayOfWeek: shared.dayOfWeek,
        startTime: shared.startTime,
        endTime: shared.endTime,
        subject: shared.subject,
        defaultTask: shared.taskName,
        priority: 'Q1',
      });
      importedMaster += 1;
    }

    if (shared.dayOfWeek === targetDay) {
      const sameDayTasks = ws.tasks.filter((t) => t.date === date);
      if (!hasTimeConflict(sameDayTasks, shared.startTime, shared.endTime).conflict) {
        ws.tasks.push({
          id: `impt_${crypto.randomBytes(5).toString('hex')}`,
          date,
          startTime: shared.startTime,
          endTime: shared.endTime,
          subject: shared.subject,
          taskName: `[${group.name}] ${shared.taskName}`,
          status: 'Pending',
          notes: shared.note || `Imported from ${group.adminName}'s shared slot`,
          priority: 'Q1',
          refLink: '',
        });
        importedTasks += 1;
      }
    }
  }

  // Merge imported slot signatures so future admin changes highlight cleanly
  const prevSigs = ws.extras.importedSlotSignatures?.[group.id] || [];
  const mergedSigs = Array.from(new Set([...prevSigs, ...slotsToImport.map(slotSignature)]));
  ws.extras.importedSlotSignatures = {
    ...(ws.extras.importedSlotSignatures || {}),
    [group.id]: mergedSigs,
  };
  saveDatabase(db);
  res.json({ workspace: ws, importedMaster, importedTasks });
});

app.put('/api/groups/:id/pin-notice', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) {
    res.status(404).json({ error: 'Study group not found.' });
    return;
  }
  if (group.adminId !== req.user!.id) {
    res.status(403).json({ error: 'Only admin can pin announcements.' });
    return;
  }
  group.pinnedNotice = String(req.body?.notice || '').trim().slice(0, 240);
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:notice_updated',
    groupId: group.id,
    pinnedNotice: group.pinnedNotice,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/check-in', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Join this group first to check in.' });
    return;
  }
  const rawDate = String(req.body?.date || todayISO()).trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayISO();
  if (!group.checkIns) group.checkIns = [];
  const exists = group.checkIns.some((c) => c.userId === req.user!.id && c.date === date);
  if (!exists) {
    group.checkIns.push({
      userId: req.user!.id,
      userName: req.user!.name,
      date,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    if (group.checkIns.length > 200) group.checkIns = group.checkIns.slice(-200);
    saveDatabase(db);
    broadcastToGroup(group.id, {
      type: 'group:checkin_updated',
      groupId: group.id,
      checkIns: group.checkIns.filter((c) => c.date === date),
    });
  }
  res.json({ group: formatGroupForUser(group, req.user!.id, date) });
});

app.put('/api/groups/:id/challenge', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) {
    res.status(404).json({ error: 'Study group not found.' });
    return;
  }
  if (group.adminId !== req.user!.id) {
    res.status(403).json({ error: 'Only the group admin can set the weekly challenge.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const target = Math.max(1, Math.min(500, Number(req.body?.target) || 10));
  if (!title) {
    res.status(400).json({ error: 'Challenge title is required.' });
    return;
  }
  group.weeklyChallenge = {
    title,
    target,
    progressByUser: {},
    updatedAt: new Date().toISOString(),
  };
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:challenge_updated',
    groupId: group.id,
    weeklyChallenge: group.weeklyChallenge,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/challenge/increment', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Join this group first to log challenge progress.' });
    return;
  }
  if (!group.weeklyChallenge) {
    res.status(400).json({ error: 'No active weekly challenge yet.' });
    return;
  }
  const delta = Math.max(-5, Math.min(10, Number(req.body?.delta) || 1));
  const cur = group.weeklyChallenge.progressByUser[req.user!.id] || 0;
  group.weeklyChallenge.progressByUser[req.user!.id] = Math.max(0, cur + delta);
  group.weeklyChallenge.updatedAt = new Date().toISOString();
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:challenge_updated',
    groupId: group.id,
    weeklyChallenge: group.weeklyChallenge,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.put('/api/groups/:id/daily-challenge', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Join this group first to set today’s shared challenge.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 140);
  if (!title) {
    res.status(400).json({ error: 'Challenge title is required.' });
    return;
  }
  const rawDate = String(req.body?.date || todayISO()).trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayISO();
  const rawType = String(req.body?.targetType || 'pyq');
  const targetType: 'pyq' | 'mock' | 'custom' =
    rawType === 'mock' ? 'mock' : rawType === 'custom' ? 'custom' : 'pyq';
  const maxScore = Math.max(1, Math.min(500, Math.round(Number(req.body?.maxScore) || 200)));
  const reuseExisting =
    group.dailyChallenge &&
    group.dailyChallenge.date === date &&
    group.dailyChallenge.title === title;
  group.dailyChallenge = {
    id: reuseExisting ? group.dailyChallenge!.id : `dc_${crypto.randomBytes(4).toString('hex')}`,
    date,
    title,
    targetType,
    maxScore,
    setBy: req.user!.name,
    updatedAt: new Date().toISOString(),
    submissions: reuseExisting ? group.dailyChallenge!.submissions : [],
  };
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:daily_challenge_updated',
    groupId: group.id,
    dailyChallenge: group.dailyChallenge,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/daily-challenge/submit', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Join this group first to log daily challenge progress.' });
    return;
  }
  if (!group.dailyChallenge) {
    res.status(400).json({ error: 'No active daily challenge yet.' });
    return;
  }
  const completed = req.body?.completed !== false;
  const rawScore = req.body?.score;
  const hasScore = rawScore !== undefined && rawScore !== null && String(rawScore).trim() !== '';
  const score = hasScore
    ? Math.max(0, Math.min(group.dailyChallenge.maxScore, Number(rawScore) || 0))
    : undefined;
  const note = String(req.body?.note || '').trim().slice(0, 120);
  const subs = (group.dailyChallenge.submissions || []).filter((s) => s.userId !== req.user!.id);
  subs.push({
    userId: req.user!.id,
    userName: req.user!.name,
    completed,
    score,
    maxScore: group.dailyChallenge.maxScore,
    note: note || undefined,
    submittedAt: new Date().toISOString(),
  });
  group.dailyChallenge.submissions = subs;
  group.dailyChallenge.updatedAt = new Date().toISOString();
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:daily_challenge_updated',
    groupId: group.id,
    dailyChallenge: group.dailyChallenge,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/shift-comparisons', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Join this group first to compare shift scores.' });
    return;
  }
  const shiftLabel = String(req.body?.shiftLabel || '').trim().slice(0, 100);
  if (!shiftLabel) {
    res.status(400).json({ error: 'Shift name is required.' });
    return;
  }
  const eng = Math.max(0, Math.min(100, Number(req.body?.eng) || 0));
  const reas = Math.max(0, Math.min(50, Number(req.body?.reas) || 0));
  const gk = Math.max(0, Math.min(50, Number(req.body?.gk) || 0));
  const total = Number((eng + reas + gk).toFixed(2));
  const normKey = shiftLabel.toLowerCase();
  const existing = (group.shiftComparisons || []).filter(
    (e) => !(e.userId === req.user!.id && e.shiftLabel.trim().toLowerCase() === normKey)
  );
  existing.unshift({
    id: `sc_${crypto.randomBytes(4).toString('hex')}`,
    shiftLabel,
    userId: req.user!.id,
    userName: req.user!.name,
    eng,
    reas,
    gk,
    total,
    updatedAt: new Date().toISOString(),
  });
  group.shiftComparisons = existing.slice(0, 100);
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:shift_comparison_updated',
    groupId: group.id,
    shiftComparisons: group.shiftComparisons,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/resources', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) {
    res.status(404).json({ error: 'Study group not found.' });
    return;
  }
  if (group.adminId !== req.user!.id) {
    res.status(403).json({ error: 'Only the group admin can pin shared resource links.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const safeUrl = normalizeSafeUrl(String(req.body?.url || ''));
  const category = String(req.body?.category || 'Study Link').trim().slice(0, 40);
  if (!title || !safeUrl) {
    res.status(400).json({ error: 'Provide a title and a valid http(s) URL.' });
    return;
  }
  if (!group.sharedResources) group.sharedResources = [];
  group.sharedResources.unshift({
    id: `res_${crypto.randomBytes(5).toString('hex')}`,
    title,
    url: safeUrl,
    category,
    addedBy: req.user!.name,
    createdAt: new Date().toISOString(),
  });
  if (group.sharedResources.length > 50) group.sharedResources = group.sharedResources.slice(0, 50);
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:resources_updated',
    groupId: group.id,
    sharedResources: group.sharedResources,
  });
  res.status(201).json({ group: formatGroupForUser(group, req.user!.id) });
});

app.delete('/api/groups/:id/resources/:resId', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) {
    res.status(404).json({ error: 'Study group not found.' });
    return;
  }
  if (group.adminId !== req.user!.id) {
    res.status(403).json({ error: 'Only the group admin can remove shared resources.' });
    return;
  }
  group.sharedResources = (group.sharedResources || []).filter((r) => r.id !== req.params.resId);
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:resources_updated',
    groupId: group.id,
    sharedResources: group.sharedResources,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/polls', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const question = String(req.body?.question || '').trim().slice(0, 180);
  const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
  const cleanOptions = rawOptions
    .map((o: unknown) => String(o || '').trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 5);
  if (!question || cleanOptions.length < 2) {
    res.status(400).json({ error: 'Provide a poll question and at least 2 options.' });
    return;
  }
  if (!group.polls) group.polls = [];
  group.polls.unshift({
    id: `poll_${crypto.randomBytes(5).toString('hex')}`,
    question,
    options: cleanOptions.map((label: string, i: number) => ({
      id: `opt_${i}_${crypto.randomBytes(3).toString('hex')}`,
      label,
      voterIds: [],
    })),
    createdBy: req.user!.name,
    createdAt: new Date().toISOString(),
  });
  if (group.polls.length > 20) group.polls = group.polls.slice(0, 20);
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:polls_updated',
    groupId: group.id,
    polls: group.polls,
  });
  res.status(201).json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/polls/:pollId/vote', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const poll = (group.polls || []).find((p) => p.id === req.params.pollId);
  if (!poll) {
    res.status(404).json({ error: 'Poll not found.' });
    return;
  }
  const optionId = String(req.body?.optionId || '');
  const chosen = poll.options.find((o) => o.id === optionId);
  if (!chosen) {
    res.status(400).json({ error: 'Invalid poll option.' });
    return;
  }
  for (const opt of poll.options) {
    opt.voterIds = opt.voterIds.filter((uid) => uid !== req.user!.id);
  }
  chosen.voterIds.push(req.user!.id);
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:polls_updated',
    groupId: group.id,
    polls: group.polls,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/study-status', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const subject = String(req.body?.subject || '').trim().slice(0, 60);
  const existing = (group.studyStatuses || []).filter((s) => s.userId !== req.user!.id);
  if (subject) {
    existing.unshift({
      userId: req.user!.id,
      userName: req.user!.name,
      subject,
      updatedAt: Date.now(),
    });
  }
  group.studyStatuses = existing.slice(0, 100);
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:study_status_updated',
    groupId: group.id,
    studyStatuses: group.studyStatuses,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/sprint', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const action = String(req.body?.action || 'start');
  const now = Date.now();
  if (action === 'start') {
    const durationMin = Math.max(5, Math.min(180, Math.round(Number(req.body?.durationMin) || 50)));
    const label = String(req.body?.label || `${durationMin}m Silent Study Sprint`).trim().slice(0, 80);
    group.silentSprint = {
      id: `spr_${crypto.randomBytes(4).toString('hex')}`,
      label,
      durationMin,
      startedAt: now,
      endsAt: now + durationMin * 60 * 1000,
      startedById: req.user!.id,
      startedByName: req.user!.name,
      participants: [{ userId: req.user!.id, userName: req.user!.name, joinedAt: now }],
    };
  } else if (action === 'join') {
    if (!group.silentSprint || group.silentSprint.endsAt <= now) {
      res.status(400).json({ error: 'No active silent sprint to join.' });
      return;
    }
    if (!group.silentSprint.participants.some((p) => p.userId === req.user!.id)) {
      group.silentSprint.participants.push({
        userId: req.user!.id,
        userName: req.user!.name,
        joinedAt: now,
      });
    }
  } else if (action === 'leave') {
    if (group.silentSprint) {
      group.silentSprint.participants = group.silentSprint.participants.filter(
        (p) => p.userId !== req.user!.id
      );
      if (group.silentSprint.participants.length === 0) {
        group.silentSprint = null;
      }
    }
  } else if (action === 'stop') {
    if (
      group.silentSprint &&
      group.adminId !== req.user!.id &&
      group.silentSprint.startedById !== req.user!.id
    ) {
      res.status(403).json({ error: 'Only the sprint host or group admin can stop this sprint.' });
      return;
    }
    group.silentSprint = null;
  } else {
    res.status(400).json({ error: 'Invalid sprint action.' });
    return;
  }
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:sprint_updated',
    groupId: group.id,
    silentSprint: group.silentSprint || null,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.put('/api/groups/:id/meet-link', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || group.adminId !== req.user!.id) {
    res.status(403).json({ error: 'Only the group admin can set the meeting room link.' });
    return;
  }
  const raw = String(req.body?.meetLink || '').trim();
  const safe = raw ? normalizeSafeUrl(raw) : '';
  if (raw && !safe) {
    res.status(400).json({ error: 'Please provide a valid https:// meeting URL.' });
    return;
  }
  group.meetLink = safe || '';
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:meet_link_updated',
    groupId: group.id,
    meetLink: group.meetLink,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/dictation-sync', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const passageTitle = String(req.body?.passageTitle || 'Unseen Legal Dictation (550w)').trim().slice(0, 120);
  const wpm = Math.max(60, Math.min(140, Number(req.body?.wpm) || 100));
  const countdownSec = Math.max(3, Math.min(15, Number(req.body?.countdownSec) || 5));
  group.dictationSync = {
    id: `ds_${crypto.randomBytes(4).toString('hex')}`,
    passageTitle,
    wpm,
    startsAt: Date.now() + countdownSec * 1000,
    startedBy: req.user!.name,
    submissions: [],
  };
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:dictation_sync',
    groupId: group.id,
    dictationSync: group.dictationSync,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/dictation-sync/submit', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const errorPct = Math.max(0, Math.min(100, Number(req.body?.errorPct ?? 0)));
  const wpm = Math.max(40, Math.min(150, Number(req.body?.wpm ?? 100)));
  const netTypingWpm =
    req.body?.netTypingWpm !== undefined && req.body?.netTypingWpm !== ''
      ? Math.max(0, Math.min(150, Number(req.body.netTypingWpm)))
      : undefined;
  const entry = {
    userId: req.user!.id,
    userName: req.user!.name,
    errorPct: Number(errorPct.toFixed(2)),
    wpm,
    netTypingWpm,
    submittedAt: new Date().toISOString(),
  };

  if (group.dictationSync) {
    group.dictationSync.submissions = [
      entry,
      ...group.dictationSync.submissions.filter((s) => s.userId !== req.user!.id),
    ];
  }
  if (!group.weeklySkillScores) group.weeklySkillScores = [];
  group.weeklySkillScores = [
    entry,
    ...group.weeklySkillScores.filter((s) => s.userId !== req.user!.id),
  ];
  saveDatabase(db);
  broadcastToGroup(group.id, {
    type: 'group:dictation_sync',
    groupId: group.id,
    dictationSync: group.dictationSync,
    weeklySkillScores: group.weeklySkillScores,
  });
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/peer-essays', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const type = req.body?.type === 'Letter' ? 'Letter' : 'Essay';
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const content = String(req.body?.content || '').trim().slice(0, 4000);
  if (!title || content.length < 20) {
    res.status(400).json({ error: 'Please enter a title and at least 20 characters of text.' });
    return;
  }
  if (!group.peerEssays) group.peerEssays = [];
  group.peerEssays.unshift({
    id: `pe_${crypto.randomBytes(5).toString('hex')}`,
    authorId: req.user!.id,
    authorName: req.user!.name,
    type,
    title,
    content,
    wordCount: countWords(content),
    createdAt: new Date().toISOString(),
    reviews: [],
  });
  if (group.peerEssays.length > 30) group.peerEssays = group.peerEssays.slice(0, 30);
  saveDatabase(db);
  res.status(201).json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post(
  '/api/groups/:id/peer-essays/:essayId/review',
  requireAuth,
  (req: AuthedRequest, res: Response) => {
    const group = db.groups.find((g) => g.id === req.params.id);
    if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
      res.status(403).json({ error: 'Access restricted to group members.' });
      return;
    }
    const essay = (group.peerEssays || []).find((e) => e.id === req.params.essayId);
    if (!essay) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    const clamp20 = (v: unknown) => Math.max(0, Math.min(20, Number(v) || 0));
    const structure = clamp20(req.body?.structure);
    const legal = clamp20(req.body?.legal);
    const grammar = clamp20(req.body?.grammar);
    const wordLimit = clamp20(req.body?.wordLimit);
    const conclusion = clamp20(req.body?.conclusion);
    const comment = String(req.body?.comment || '').trim().slice(0, 500);
    const review = {
      reviewerId: req.user!.id,
      reviewerName: req.user!.name,
      structure,
      legal,
      grammar,
      wordLimit,
      conclusion,
      total: structure + legal + grammar + wordLimit + conclusion,
      comment,
      reviewedAt: new Date().toISOString(),
    };
    essay.reviews = [review, ...essay.reviews.filter((r) => r.reviewerId !== req.user!.id)];
    saveDatabase(db);
    res.json({ group: formatGroupForUser(group, req.user!.id) });
  }
);

app.post('/api/groups/:id/travel-tag', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const examName = String(req.body?.examName || '').trim().slice(0, 80);
  const city = String(req.body?.city || '').trim().slice(0, 60);
  const shift = String(req.body?.shift || 'Shift 1 (Morning)').trim().slice(0, 40);
  const rawDate = String(req.body?.date || todayISO()).trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayISO();
  if (!examName || !city) {
    res.status(400).json({ error: 'Exam name and allotted city are required.' });
    return;
  }
  if (!group.travelTags) group.travelTags = [];
  group.travelTags = [
    {
      userId: req.user!.id,
      userName: req.user!.name,
      examName,
      city,
      shift,
      date,
      updatedAt: new Date().toISOString(),
    },
    ...group.travelTags.filter((t) => !(t.userId === req.user!.id && t.examName === examName)),
  ];
  saveDatabase(db);
  res.json({ group: formatGroupForUser(group, req.user!.id) });
});

app.post('/api/groups/:id/leave', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) {
    res.status(404).json({ error: 'Study group not found.' });
    return;
  }
  if (!group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'You are not a member of this group.' });
    return;
  }
  if (group.adminId === req.user!.id) {
    res.status(400).json({ error: 'Admins should delete the group instead of leaving.' });
    return;
  }
  group.members = group.members.filter((m) => m.userId !== req.user!.id);
  let statusChanged = false;
  if (Array.isArray(group.studyStatuses)) {
    const prevLen = group.studyStatuses.length;
    group.studyStatuses = group.studyStatuses.filter((s) => s.userId !== req.user!.id);
    statusChanged = group.studyStatuses.length !== prevLen;
  }
  let sprintChanged = false;
  if (group.silentSprint && Array.isArray(group.silentSprint.participants)) {
    const prevLen = group.silentSprint.participants.length;
    group.silentSprint.participants = group.silentSprint.participants.filter(
      (p) => p.userId !== req.user!.id
    );
    sprintChanged = group.silentSprint.participants.length !== prevLen;
    if (group.silentSprint.participants.length === 0) {
      group.silentSprint = null;
      sprintChanged = true;
    }
  }
  const call = activeCalls.get(group.id);
  if (call && call.participants.has(req.user!.id)) {
    call.participants.delete(req.user!.id);
    call.raisedHands.delete(req.user!.id);
    if (call.participants.size === 0) {
      activeCalls.delete(group.id);
    }
    broadcastToGroup(group.id, {
      type: 'call:peer_left',
      groupId: group.id,
      userId: req.user!.id,
    });
    broadcastToGroup(group.id, {
      type: 'call:state',
      groupId: group.id,
      activeCall: getGroupCallSummary(group.id),
    });
    broadcastToGroup(group.id, {
      type: 'call:hands_state',
      groupId: group.id,
      raisedHands: getGroupRaisedHands(group.id),
    });
  }
  saveDatabase(db);
  if (statusChanged) {
    broadcastToGroup(group.id, {
      type: 'group:study_status_updated',
      groupId: group.id,
      studyStatuses: group.studyStatuses || [],
    });
  }
  if (sprintChanged) {
    broadcastToGroup(group.id, {
      type: 'group:sprint_updated',
      groupId: group.id,
      silentSprint: group.silentSprint || null,
    });
  }
  broadcastToGroup(group.id, {
    type: 'group:updated',
    group: formatGroupForUser(group, group.adminId),
  });
  res.json({ ok: true });
});

app.delete('/api/groups/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) {
    res.status(404).json({ error: 'Study group not found.' });
    return;
  }
  if (group.adminId !== req.user!.id) {
    res.status(403).json({ error: 'Only the group admin can delete this group.' });
    return;
  }
  db.groups = db.groups.filter((g) => g.id !== group.id);
  delete db.messages[group.id];
  activeCalls.delete(group.id);
  for (const client of wsClients) {
    if (client.groupId === group.id) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify({ type: 'group:deleted', groupId: group.id }));
      }
      client.groupId = null;
    }
  }
  saveDatabase(db);
  res.json({ ok: true });
});

app.get('/api/groups/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  res.json({ messages: db.messages[group.id] || [] });
});

app.post('/api/groups/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group || !group.members.some((m) => m.userId === req.user!.id)) {
    res.status(403).json({ error: 'Access restricted to group members.' });
    return;
  }
  const text = String(req.body?.text || '').trim();
  if (!text) {
    res.status(400).json({ error: 'Message text cannot be empty.' });
    return;
  }
  const msg: GroupMessage = {
    id: `msg_${crypto.randomBytes(6).toString('hex')}`,
    groupId: group.id,
    userId: req.user!.id,
    userName: req.user!.name,
    text: text.slice(0, 2500),
    createdAt: new Date().toISOString(),
  };
  if (!db.messages[group.id]) db.messages[group.id] = [];
  db.messages[group.id].push(msg);
  if (db.messages[group.id].length > 120) {
    db.messages[group.id] = db.messages[group.id].slice(-120);
  }
  saveDatabase(db);
  broadcastToGroup(group.id, { type: 'group:message', message: msg });
  res.status(201).json({ message: msg });
});

// --- Public Read-Only Routine Share Links ---
app.post('/api/routine/share', requireAuth, (req: AuthedRequest, res: Response) => {
  const ws = getUserWorkspace(req.user!.id);
  if (ws.masterSlots.length === 0) {
    res.status(400).json({ error: 'Add at least one slot or load a preset before sharing.' });
    return;
  }
  if (!db.sharedRoutines) db.sharedRoutines = {};
  const existingCode = ws.extras.sharedRoutineCode;
  const code =
    existingCode && db.sharedRoutines[existingCode]
      ? existingCode
      : `RP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const customTitle = String(req.body?.title || '').trim().slice(0, 100);
  const bundle: SharedRoutineBundle = {
    code,
    title: customTitle || `${req.user!.name}'s Study Routine`,
    ownerName: req.user!.name.split(' ')[0] || req.user!.name,
    targetExam: req.user!.targetExam || 'Competitive Exams',
    slots: ws.masterSlots.map((s) => ({ ...s })),
    createdAt: new Date().toISOString(),
  };
  db.sharedRoutines[code] = bundle;
  ws.extras.sharedRoutineCode = code;
  saveDatabase(db);
  res.json({ shareCode: code, bundle, workspace: ws });
});

app.get('/api/routine/share/:code', (req: Request, res: Response) => {
  if (!checkLookupRateLimit(req, res)) return;
  const code = String(req.params.code || '').trim().toUpperCase().slice(0, 24);
  const bundle = db.sharedRoutines?.[code];
  if (!bundle) {
    res.status(404).json({ error: 'Shared routine link was not found or has expired.' });
    return;
  }
  res.json({ bundle });
});

app.post('/api/routine/import-share/:code', requireAuth, (req: AuthedRequest, res: Response) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const bundle = db.sharedRoutines?.[code];
  if (!bundle) {
    res.status(404).json({ error: 'Shared routine link was not found.' });
    return;
  }
  const ws = getUserWorkspace(req.user!.id);
  const date = String(req.body?.date || todayISO()).trim();
  const clonedSlots: MasterRoutineSlot[] = bundle.slots.map((s) => ({
    ...s,
    id: `shr_${crypto.randomBytes(5).toString('hex')}`,
  }));
  ws.masterSlots = clonedSlots;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const generated = generateDailyTasksForDate(ws.masterSlots, date, ws.activePresetId || undefined);
    const completedIds = new Set(
      ws.tasks.filter((t) => t.date === date && t.status === 'Completed').map((t) => t.id)
    );
    const keptCompleted = ws.tasks.filter((t) => t.date === date && completedIds.has(t.id));
    const freshTasks = generated.filter(
      (g) => !hasTimeConflict(keptCompleted, g.startTime, g.endTime).conflict
    );
    ws.tasks = [
      ...ws.tasks.filter((t) => t.date !== date),
      ...keptCompleted,
      ...freshTasks,
    ];
  }
  saveDatabase(db);
  res.json({ workspace: ws, importedCount: clonedSlots.length });
});

// Global JSON / Error Handler (prevents unhandled crashes and stack leaks)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof SyntaxError) {
    res.status(400).json({ error: 'Invalid JSON request payload.' });
    return;
  }
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

// --- Server & WebSocket Boot ---
async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      const origin = String(req.headers.origin || '').trim();
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (origin && expectedHost) {
        try {
          if (new URL(origin).host.toLowerCase() !== expectedHost) {
            socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
            socket.destroy();
            return;
          }
        } catch {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws, req) => {
    let meta: WsClientMeta | null = null;
    const authTimer = setTimeout(() => {
      if (!meta && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 10_000);

    const recordCallAttendance = (groupId: string, participant: CallParticipantState) => {
      const group = db.groups.find((g) => g.id === groupId);
      if (!group) return;
      const elapsedMins = Math.max(1, Math.round((Date.now() - participant.joinedAtMs) / 60000));
      if (!group.callAttendance) group.callAttendance = [];
      group.callAttendance.unshift({
        id: `att_${crypto.randomBytes(4).toString('hex')}`,
        userId: participant.userId,
        userName: participant.name,
        date: todayISO(),
        joinedAt: participant.joinedAtLabel,
        durationMins: elapsedMins,
      });
      if (group.callAttendance.length > 60) group.callAttendance = group.callAttendance.slice(0, 60);
      saveDatabase(db);
      broadcastToGroup(groupId, {
        type: 'group:attendance_updated',
        groupId,
        callAttendance: group.callAttendance.slice(0, 30),
      });
    };

    const cleanupClient = () => {
      clearTimeout(authTimer);
      if (!meta) return;
      const prevGroupId = meta.groupId;
      const prevUserId = meta.userId;
      wsClients.delete(meta);

      if (prevGroupId) {
        const hasAnotherSocketInGroup = Array.from(wsClients).some(
          (c) => c.userId === prevUserId && c.groupId === prevGroupId
        );
        const call = activeCalls.get(prevGroupId);
        if (!hasAnotherSocketInGroup && call && call.participants.has(prevUserId)) {
          const leftParticipant = call.participants.get(prevUserId)!;
          call.participants.delete(prevUserId);
          call.raisedHands.delete(prevUserId);
          recordCallAttendance(prevGroupId, leftParticipant);
          if (call.participants.size === 0) {
            activeCalls.delete(prevGroupId);
          }
          broadcastToGroup(prevGroupId, {
            type: 'call:peer_left',
            groupId: prevGroupId,
            userId: prevUserId,
          });
          broadcastToGroup(prevGroupId, {
            type: 'call:state',
            groupId: prevGroupId,
            activeCall: getGroupCallSummary(prevGroupId),
          });
          broadcastToGroup(prevGroupId, {
            type: 'call:hands_state',
            groupId: prevGroupId,
            raisedHands: getGroupRaisedHands(prevGroupId),
          });
        }
        broadcastToGroup(prevGroupId, {
          type: 'room:presence',
          groupId: prevGroupId,
          onlineUserIds: getGroupOnlineUserIds(prevGroupId),
        });
      }
      meta = null;
    };

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'auth') {
          const rawToken =
            String(msg.token || '').trim() || parseCookie(req.headers.cookie, 'rp_session');
          const userId = verifySessionToken(rawToken);
          const user = userId ? db.users.find((u) => u.id === userId) : null;
          if (!user) {
            ws.send(JSON.stringify({ type: 'auth:error', error: 'Unauthorized' }));
            ws.close();
            return;
          }
          clearTimeout(authTimer);
          meta = { ws, userId: user.id, userName: user.name, groupId: null };
          wsClients.add(meta);
          ws.send(JSON.stringify({ type: 'auth:ok', userId: user.id }));
          return;
        }

        if (!meta) {
          ws.send(JSON.stringify({ type: 'error', error: 'Authenticate first' }));
          return;
        }

        if (type === 'room:join') {
          const groupId = String(msg.groupId || '');
          const group = db.groups.find((g) => g.id === groupId);
          if (!group || !group.members.some((m) => m.userId === meta!.userId)) {
            return;
          }
          meta.groupId = groupId;
          broadcastToGroup(groupId, {
            type: 'room:presence',
            groupId,
            onlineUserIds: getGroupOnlineUserIds(groupId),
          });
          ws.send(
            JSON.stringify({
              type: 'call:state',
              groupId,
              activeCall: getGroupCallSummary(groupId),
            })
          );
          return;
        }

        if (type === 'call:join') {
          const groupId = String(msg.groupId || meta.groupId || '');
          const group = db.groups.find((g) => g.id === groupId);
          if (!group || !group.members.some((m) => m.userId === meta!.userId)) return;
          meta.groupId = groupId;
          const mode = msg.mode === 'audio' ? 'audio' : 'video';
          const silentStudy = Boolean(msg.silentStudy);
          const audioEnabled = silentStudy ? false : msg.audioEnabled !== false;
          const videoEnabled = mode === 'video' && msg.videoEnabled !== false;

          let call = activeCalls.get(groupId);
          if (!call) {
            call = {
              mode,
              silentStudy,
              startedAt: new Date().toISOString(),
              participants: new Map(),
              sharedTimer: null,
              raisedHands: new Map(),
            };
            activeCalls.set(groupId, call);
          }
          const existingPeers = Array.from(call.participants.keys()).filter(
            (id) => id !== meta!.userId
          );
          call.participants.set(meta.userId, {
            userId: meta.userId,
            name: meta.userName,
            audioEnabled,
            videoEnabled,
            joinedAtMs: Date.now(),
            joinedAtLabel: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          });

          broadcastToGroup(
            groupId,
            {
              type: 'call:peer_joined',
              groupId,
              userId: meta.userId,
              userName: meta.userName,
              mode,
            },
            meta.userId
          );
          ws.send(
            JSON.stringify({
              type: 'call:existing_peers',
              groupId,
              peerIds: existingPeers,
            })
          );
          broadcastToGroup(groupId, {
            type: 'call:state',
            groupId,
            activeCall: getGroupCallSummary(groupId),
          });
          ws.send(
            JSON.stringify({
              type: 'call:timer_state',
              groupId,
              sharedTimer: getGroupSharedTimer(groupId),
            })
          );
          ws.send(
            JSON.stringify({
              type: 'call:hands_state',
              groupId,
              raisedHands: getGroupRaisedHands(groupId),
            })
          );
          return;
        }

        if (type === 'call:timer_start') {
          const groupId = String(msg.groupId || meta.groupId || '');
          const group = db.groups.find((g) => g.id === groupId);
          if (!group || group.adminId !== meta.userId) return;
          const call = activeCalls.get(groupId);
          if (!call) return;
          const durationSec = Math.max(60, Math.min(7200, Number(msg.durationSec) || 1800));
          const label = String(msg.label || 'Group Timer').slice(0, 40);
          call.sharedTimer = {
            label,
            durationSec,
            endsAt: Date.now() + durationSec * 1000,
            startedBy: meta.userName,
          };
          broadcastToGroup(groupId, {
            type: 'call:timer_state',
            groupId,
            sharedTimer: call.sharedTimer,
          });
          return;
        }

        if (type === 'call:timer_stop') {
          const groupId = String(msg.groupId || meta.groupId || '');
          const group = db.groups.find((g) => g.id === groupId);
          if (!group || group.adminId !== meta.userId) return;
          const call = activeCalls.get(groupId);
          if (!call) return;
          call.sharedTimer = null;
          broadcastToGroup(groupId, {
            type: 'call:timer_state',
            groupId,
            sharedTimer: null,
          });
          return;
        }

        if (type === 'call:hand_toggle') {
          const groupId = String(msg.groupId || meta.groupId || '');
          const group = db.groups.find((g) => g.id === groupId);
          if (!group || !group.members.some((m) => m.userId === meta!.userId)) return;
          const call = activeCalls.get(groupId);
          if (!call) return;
          if (call.raisedHands.has(meta.userId)) {
            call.raisedHands.delete(meta.userId);
          } else {
            call.raisedHands.set(meta.userId, {
              userId: meta.userId,
              name: meta.userName,
              raisedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            });
          }
          broadcastToGroup(groupId, {
            type: 'call:hands_state',
            groupId,
            raisedHands: getGroupRaisedHands(groupId),
          });
          return;
        }

        if (type === 'call:toggle_media') {
          const groupId = String(msg.groupId || meta.groupId || '');
          const group = db.groups.find((g) => g.id === groupId);
          if (!group || !group.members.some((m) => m.userId === meta!.userId)) return;
          const call = activeCalls.get(groupId);
          if (!call) return;
          const existing = call.participants.get(meta.userId);
          if (!existing) return;
          if (typeof msg.audioEnabled === 'boolean') existing.audioEnabled = msg.audioEnabled;
          if (typeof msg.videoEnabled === 'boolean') existing.videoEnabled = msg.videoEnabled;
          broadcastToGroup(groupId, {
            type: 'call:state',
            groupId,
            activeCall: getGroupCallSummary(groupId),
          });
          return;
        }

        if (type === 'call:signal') {
          const groupId = String(msg.groupId || meta.groupId || '');
          const group = db.groups.find((g) => g.id === groupId);
          if (!group || !group.members.some((m) => m.userId === meta!.userId)) return;
          const rawSignalType = String(msg.signalType || '');
          const signalType = rawSignalType === 'ice' ? 'ice-candidate' : rawSignalType;
          if (!['offer', 'answer', 'ice-candidate'].includes(signalType)) return;
          const targetUserId = String(msg.targetUserId || '');
          if (!group.members.some((m) => m.userId === targetUserId)) return;
          for (const client of wsClients) {
            if (
              client.groupId === groupId &&
              client.userId === targetUserId &&
              client.ws.readyState === WebSocket.OPEN
            ) {
              client.ws.send(
                JSON.stringify({
                  type: 'call:signal',
                  groupId,
                  fromUserId: meta.userId,
                  fromUserName: meta.userName,
                  signalType,
                  payload: msg.payload,
                })
              );
            }
          }
          return;
        }

        if (type === 'call:leave') {
          const groupId = String(msg.groupId || meta.groupId || '');
          const call = activeCalls.get(groupId);
          if (call && call.participants.has(meta.userId)) {
            const leftParticipant = call.participants.get(meta.userId)!;
            call.participants.delete(meta.userId);
            call.raisedHands.delete(meta.userId);
            recordCallAttendance(groupId, leftParticipant);
            if (call.participants.size === 0) {
              activeCalls.delete(groupId);
            }
            broadcastToGroup(groupId, {
              type: 'call:peer_left',
              groupId,
              userId: meta.userId,
            });
            broadcastToGroup(groupId, {
              type: 'call:state',
              groupId,
              activeCall: getGroupCallSummary(groupId),
            });
            broadcastToGroup(groupId, {
              type: 'call:hands_state',
              groupId,
              raisedHands: getGroupRaisedHands(groupId),
            });
          }
        }
      } catch (err) {
        console.error('WS message error:', err);
      }
    });

    ws.on('close', cleanupClient);
    ws.on('error', cleanupClient);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? { server, path: '/__vite_ws' } : false,
        watch: hmrEnabled ? {} : null,
      },
      appType: 'spa',
    });
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (path.extname(req.path)) {
        res.status(404).end();
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ranjan Pathshala Study Hub running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    for (const client of wsClients) {
      try {
        client.ws.close(1001, 'Server shutting down');
      } catch {
        // ignore
      }
    }
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer();
