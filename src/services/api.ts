import {
  DailyReflection,
  DailyTask,
  ExamItem,
  Flashcard,
  GkDayProgress,
  GoalRangePlan,
  GroupMessage,
  MasterRoutineSlot,
  MilestoneItem,
  PdfRoutinePreset,
  PdfRoutineTimeRow,
  PriorityQuadrant,
  SharedRoutineBundle,
  StudyGroup,
  StudyHubExtras,
  UserProfile,
} from '../types/study';

export interface WorkspacePayload {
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

export interface StudyGroupWithMembership extends StudyGroup {
  isMember: boolean;
}

let memoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
const REQUEST_TIMEOUT_MS = 20_000;
const APPS_SCRIPT_TIMEOUT_MS = 35_000;
const GET_CACHE_TTL_MS = 15_000;

// Pure in-memory GET response cache & in-flight deduplication (zero browser storage).
const memoryGetCache = new Map<string, { data: unknown; expiresAt: number }>();
const inflightGetRequests = new Map<string, Promise<unknown>>();
const inflightMutations = new Map<string, Promise<unknown>>();

export function clearApiCache(): void {
  memoryGetCache.clear();
  inflightGetRequests.clear();
  inflightMutations.clear();
}

const APPS_SCRIPT_ENDPOINT = (() => {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const raw = env?.VITE_APPS_SCRIPT_URL?.trim() || '';
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && parsed.hostname === 'script.google.com') {
      return parsed.toString();
    }
  } catch {
    // Ignore malformed env value
  }
  return '';
})();

export function isAppsScriptBackend(): boolean {
  return Boolean(APPS_SCRIPT_ENDPOINT);
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  if (!token) clearApiCache();
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function buildAppsScriptEnvelope(
  path: string,
  method: string,
  token: string | null,
  rawBody?: BodyInit | null
): string {
  let parsedBody: unknown = undefined;
  if (typeof rawBody === 'string' && rawBody.length > 0) {
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      parsedBody = rawBody;
    }
  }
  return JSON.stringify({
    route: path,
    method: method.toUpperCase(),
    token: token || undefined,
    body: parsedBody,
  });
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isCacheableGet =
    method === 'GET' &&
    !options.signal &&
    (path === '/api/workspace' || path.startsWith('/api/groups'));

  const isDeduplicableMutation =
    method !== 'GET' &&
    !options.signal &&
    (options.body === undefined || options.body === null || typeof options.body === 'string');
  const mutationKey = isDeduplicableMutation
    ? `${method}:${path}:${typeof options.body === 'string' ? options.body : ''}`
    : '';

  if (isDeduplicableMutation) {
    const pendingMutation = inflightMutations.get(mutationKey);
    if (pendingMutation) {
      return pendingMutation as Promise<T>;
    }
  }

  if (method !== 'GET') {
    memoryGetCache.clear();
  }

  if (isCacheableGet) {
    const cached = memoryGetCache.get(path);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const existing = inflightGetRequests.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const exec = (async (): Promise<T> => {
    // Give a clear error on static GitHub Pages hosts if VITE_APPS_SCRIPT_URL was not configured during build.
    if (
      !APPS_SCRIPT_ENDPOINT &&
      typeof window !== 'undefined' &&
      /\.github\.io$/i.test(window.location.hostname)
    ) {
      throw new Error(
        'Backend URL is missing. Add VITE_APPS_SCRIPT_URL under GitHub Settings -> Secrets and variables -> Actions -> Variables, then re-run Deploy.'
      );
    }

    const controller = new AbortController();
    const timeoutMs = APPS_SCRIPT_ENDPOINT ? APPS_SCRIPT_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      if (APPS_SCRIPT_ENDPOINT) {
        // Google Apps Script Web Apps do not respond to CORS OPTIONS preflight;
        // sending text/plain;charset=utf-8 avoids preflight and follows the 302 redirect cleanly.
        const envelope = buildAppsScriptEnvelope(
          path,
          method,
          memoryToken,
          options.body
        );
        res = await fetch(APPS_SCRIPT_ENDPOINT, {
          method: 'POST',
          credentials: 'omit',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: envelope,
          signal: options.signal ?? controller.signal,
        });
      } else {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...((options.headers as Record<string, string>) || {}),
        };
        if (memoryToken) {
          headers['Authorization'] = `Bearer ${memoryToken}`;
        }
        res = await fetch(path, {
          ...options,
          credentials: options.credentials ?? 'same-origin',
          headers,
          signal: options.signal ?? controller.signal,
        });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Request timed out. Check your connection and try again.');
      }
      throw new Error('Network connection error. Please check your internet and retry.');
    } finally {
      window.clearTimeout(timeoutId);
    }

    const rawText = await res.text().catch(() => '');
    let data: Record<string, unknown> = {};
    let parsedOk = false;
    if (rawText.trim()) {
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object') {
          data = parsed as Record<string, unknown>;
          parsedOk = true;
        }
      } catch {
        parsedOk = false;
      }
    }

    if (!parsedOk) {
      if (APPS_SCRIPT_ENDPOINT) {
        throw new Error(
          'Backend returned an unexpected response. Confirm your Google Apps Script Web App URL ends with /exec and Access is set to Anyone.'
        );
      }
      if (!res.ok) {
        throw new Error(`Request failed (${res.status}). Please retry.`);
      }
      throw new Error('Server returned an unexpected response. Please retry.');
    }

    const logicalStatus =
      typeof data.status === 'number' && APPS_SCRIPT_ENDPOINT ? data.status : res.status;

    if (!res.ok || (APPS_SCRIPT_ENDPOINT && (logicalStatus >= 400 || Boolean(data.error)))) {
      const isAuthEndpoint =
        path === '/api/auth/me' ||
        path === '/api/auth/login' ||
        path === '/api/auth/signup' ||
        path === '/api/auth/forgot-password' ||
        path === '/api/auth/reset-password' ||
        path.startsWith('/api/routine/share/');
      if (logicalStatus === 401 && !isAuthEndpoint && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw new Error(
        typeof data.error === 'string' && data.error
          ? data.error
          : `Request failed (${logicalStatus})`
      );
    }

    // Normalize workspace shapes so partial or older sheet rows never crash UI views.
    if (path === '/api/workspace') {
      data = normalizeWorkspacePayload(data) as unknown as Record<string, unknown>;
    } else if (data.workspace && typeof data.workspace === 'object') {
      data = {
        ...data,
        workspace: normalizeWorkspacePayload(data.workspace as Record<string, unknown>),
      };
    }

    if (isCacheableGet) {
      memoryGetCache.set(path, {
        data,
        expiresAt: Date.now() + GET_CACHE_TTL_MS,
      });
    }
    return data as T;
  })();

  if (isCacheableGet) {
    inflightGetRequests.set(path, exec);
    exec.finally(() => {
      if (inflightGetRequests.get(path) === exec) {
        inflightGetRequests.delete(path);
      }
    });
  }

  if (isDeduplicableMutation) {
    inflightMutations.set(mutationKey, exec);
    exec.finally(() => {
      if (inflightMutations.get(mutationKey) === exec) {
        inflightMutations.delete(mutationKey);
      }
    });
  }

  return exec;
}

function normalizeWorkspacePayload(raw: Record<string, unknown>): WorkspacePayload {
  const rawExtras =
    raw.extras && typeof raw.extras === 'object'
      ? (raw.extras as Record<string, unknown>)
      : {};
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const obj = <T extends Record<string, unknown>>(v: unknown): T =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : ({} as T);

  return {
    tasks: arr(raw.tasks),
    masterSlots: arr(raw.masterSlots),
    reflections: arr(raw.reflections),
    flashcards: arr(raw.flashcards),
    exams: arr(raw.exams),
    milestones: arr(raw.milestones),
    scratchpad: typeof raw.scratchpad === 'string' ? raw.scratchpad : '',
    gkProgress: obj(raw.gkProgress),
    activePresetId: typeof raw.activePresetId === 'string' ? raw.activePresetId : null,
    pinnedExamTitle: typeof raw.pinnedExamTitle === 'string' ? raw.pinnedExamTitle : '',
    extras: {
      ...(rawExtras as unknown as StudyHubExtras),
      frozenDates: arr(rawExtras.frozenDates),
      mockLogs: arr(rawExtras.mockLogs),
      rpSkillLogs: arr(rawExtras.rpSkillLogs),
      reasoningSinks: arr(rawExtras.reasoningSinks),
      wrongSnippets: arr(rawExtras.wrongSnippets),
      essays: arr(rawExtras.essays),
      editorials: arr(rawExtras.editorials),
      translations: arr(rawExtras.translations),
      formattingAudits: arr(rawExtras.formattingAudits),
      judgments: arr(rawExtras.judgments),
      examForms: arr(rawExtras.examForms),
      pitmanDrills: arr(rawExtras.pitmanDrills),
      essayQuotes: arr(rawExtras.essayQuotes),
      holidayDates: arr(rawExtras.holidayDates),
      passageTracker: arr(rawExtras.passageTracker),
      legalPhrasebook: arr(rawExtras.legalPhrasebook),
      syllabusCustomTopics: arr(rawExtras.syllabusCustomTopics),
      goalPlans: arr(rawExtras.goalPlans),
      customCases: arr(rawExtras.customCases),
      pyqWeeklyLogs: arr(rawExtras.pyqWeeklyLogs),
      customPyqShifts: arr(rawExtras.customPyqShifts),
      stenoAttendance: arr(rawExtras.stenoAttendance),
      drillCounters: obj(rawExtras.drillCounters),
      importedSlotSignatures: obj(rawExtras.importedSlotSignatures),
      examBagChecklists: obj(rawExtras.examBagChecklists),
      essayRubrics: obj(rawExtras.essayRubrics),
      partnerByGroup: obj(rawExtras.partnerByGroup),
      savedCaseRoutines: obj(rawExtras.savedCaseRoutines),
      grammarErrorTally: obj(rawExtras.grammarErrorTally),
      pyqMastered: obj(rawExtras.pyqMastered),
      syllabusProgress: obj(rawExtras.syllabusProgress),
      pyqProgress: obj(rawExtras.pyqProgress),
      pyqPystProgress: obj(rawExtras.pyqPystProgress),
      pyqPystAccuracy: obj(rawExtras.pyqPystAccuracy),
      pyqPyctProgress: obj(rawExtras.pyqPyctProgress),
      pyqMatrixProgress: obj(rawExtras.pyqMatrixProgress),
      dailyStartTimes: obj(rawExtras.dailyStartTimes),
      weeklySubjectTargets: obj(rawExtras.weeklySubjectTargets),
    },
  };
}

export const authApi = {
  signup(payload: { name: string; email: string; password: string; targetExam: string }) {
    return apiRequest<{ token: string; user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  login(payload: { email: string; password: string }) {
    return apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  forgotPassword(email: string) {
    return apiRequest<{ ok: boolean; message: string }>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    );
  },
  resetPassword(payload: { email: string; code: string; newPassword: string }) {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  me() {
    return apiRequest<{ authenticated: boolean; user: UserProfile | null }>('/api/auth/me');
  },
  logout() {
    return apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },
};

export const workspaceApi = {
  getWorkspace() {
    return apiRequest<WorkspacePayload>('/api/workspace');
  },
  createTask(payload: Partial<DailyTask> & { autoSlot?: boolean }) {
    return apiRequest<{ task: DailyTask; workspace: WorkspacePayload }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateTask(id: string, payload: Partial<DailyTask>) {
    return apiRequest<{ task: DailyTask; workspace: WorkspacePayload }>(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  deleteTask(id: string) {
    return apiRequest<{ workspace: WorkspacePayload }>(`/api/tasks/${id}`, {
      method: 'DELETE',
    });
  },
  smartPushTask(id: string, targetDate: string) {
    return apiRequest<{ task: DailyTask; workspace: WorkspacePayload }>(
      `/api/tasks/${id}/smart-push`,
      {
        method: 'POST',
        body: JSON.stringify({ targetDate }),
      }
    );
  },
  adjustTask(
    id: string,
    payload: {
      mode: 'next-day' | 'later-today' | 'custom';
      offsetMins?: number;
      targetDate?: string;
      targetStart?: string;
      targetEnd?: string;
    }
  ) {
    return apiRequest<{ task: DailyTask; summary: string; workspace: WorkspacePayload }>(
      `/api/tasks/${id}/adjust`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  adjustDayRoutine(payload: {
    sourceDate: string;
    mode: 'move-pending-next-day' | 'shift-later-today' | 'cascade-forward-1-day';
    offsetMins?: number;
    autoFreezeDate?: boolean;
  }) {
    return apiRequest<{
      movedCount: number;
      targetDate: string;
      summary: string;
      canUndo?: boolean;
      workspace: WorkspacePayload;
    }>('/api/tasks/adjust-day', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  carryUnfinishedTasks(payload: {
    sourceDate: string;
    targetDate: string;
    preferredStart?: string;
    includeAllPrevious?: boolean;
  }) {
    return apiRequest<{
      movedCount: number;
      fromDates?: string[];
      targetDate: string;
      summary: string;
      canUndo?: boolean;
      workspace: WorkspacePayload;
    }>('/api/tasks/carry-unfinished', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  emergencyModeDay(sourceDate: string, moveDeferredToNextDay = true) {
    return apiRequest<{
      keptEssentialCount: number;
      deferredCount: number;
      summary: string;
      canUndo?: boolean;
      workspace: WorkspacePayload;
    }>('/api/tasks/emergency-mode', {
      method: 'POST',
      body: JSON.stringify({ sourceDate, moveDeferredToNextDay }),
    });
  },
  undoLastShift() {
    return apiRequest<{ summary: string; workspace: WorkspacePayload }>('/api/tasks/undo-shift', {
      method: 'POST',
    });
  },
  createGoalRangePlan(payload: {
    title: string;
    subject: string;
    unitLabel?: string;
    startNum: number;
    endNum: number;
    perDay: number;
    durationMins: number;
    startDate: string;
    preferredStart: string;
    priority?: PriorityQuadrant;
    skipHolidays?: boolean;
    fitMode?: 'existing-slot' | 'new-slot';
    targetSlotTime?: string;
  }) {
    return apiRequest<{
      plan: GoalRangePlan;
      addedCount: number;
      endDate: string;
      summary: string;
      workspace: WorkspacePayload;
    }>('/api/tasks/goal-range', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  deleteGoalRangePlan(planId: string, removePending = true) {
    return apiRequest<{ workspace: WorkspacePayload }>(
      `/api/tasks/goal-range/${encodeURIComponent(planId)}?removePending=${removePending ? 'true' : 'false'}`,
      {
        method: 'DELETE',
      }
    );
  },
  createGoalRangeBatch(
    goals: {
      title: string;
      subject: string;
      unitLabel?: string;
      startNum: number;
      endNum: number;
      perDay: number;
      durationMins: number;
      startDate: string;
      preferredStart: string;
      priority?: PriorityQuadrant;
      skipHolidays?: boolean;
      fitMode?: 'existing-slot' | 'new-slot';
      targetSlotTime?: string;
    }[]
  ) {
    return apiRequest<{
      plans: GoalRangePlan[];
      addedCount: number;
      summary: string;
      workspace: WorkspacePayload;
    }>('/api/tasks/goal-range/batch', {
      method: 'POST',
      body: JSON.stringify({ goals }),
    });
  },
  rebalanceGoalRangePlan(planId: string, fromDate: string) {
    return apiRequest<{
      rebalancedCount: number;
      endDate: string;
      summary: string;
      workspace: WorkspacePayload;
    }>(`/api/tasks/goal-range/${encodeURIComponent(planId)}/rebalance`, {
      method: 'POST',
      body: JSON.stringify({ fromDate }),
    });
  },
  createCustomCase(payload: {
    title: string;
    shortTitle?: string;
    targetSummary?: string;
    accentHex?: string;
    cloneFromCaseId?: string;
    fromCurrentRoutine?: boolean;
    rows?: Partial<PdfRoutineTimeRow>[];
  }) {
    return apiRequest<{ customCase: PdfRoutinePreset; workspace: WorkspacePayload }>(
      '/api/routine/cases',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  deleteCustomCase(caseId: string) {
    return apiRequest<{ workspace: WorkspacePayload }>(
      `/api/routine/cases/${encodeURIComponent(caseId)}`,
      {
        method: 'DELETE',
      }
    );
  },
  addMasterSlot(payload: Partial<MasterRoutineSlot>) {
    return apiRequest<{ slot: MasterRoutineSlot; workspace: WorkspacePayload }>(
      '/api/routine/slots',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  deleteMasterSlot(id: string) {
    return apiRequest<{ workspace: WorkspacePayload }>(`/api/routine/slots/${id}`, {
      method: 'DELETE',
    });
  },
  applyPdfPreset(caseId: string, date: string, includeBreaks: boolean, resetToDefault = false) {
    return apiRequest<{
      workspace: WorkspacePayload;
      appliedSlots: number;
      preservedCompletedToday?: number;
      restoredSavedRoutine?: boolean;
    }>('/api/routine/apply-preset', {
      method: 'POST',
      body: JSON.stringify({ caseId, date, includeBreaks, resetToDefault }),
    });
  },
  flipChronotype(mode: 'early-bird' | 'night-owl', date: string, applyToday = true) {
    return apiRequest<{ mode: 'early-bird' | 'night-owl'; summary: string; workspace: WorkspacePayload }>(
      '/api/routine/flip-chronotype',
      {
        method: 'POST',
        body: JSON.stringify({ mode, date, applyToday }),
      }
    );
  },
  redistributeHoliday(date: string) {
    return apiRequest<{ moved: number; summary: string; workspace: WorkspacePayload }>(
      '/api/routine/redistribute-holiday',
      {
        method: 'POST',
        body: JSON.stringify({ date }),
      }
    );
  },
  generateDayFromRoutine(date: string, force = false) {
    return apiRequest<{ workspace: WorkspacePayload; added: number; skippedHoliday?: string }>(
      '/api/routine/generate-day',
      {
        method: 'POST',
        body: JSON.stringify({ date, force }),
      }
    );
  },
  saveReflection(payload: DailyReflection) {
    return apiRequest<{ workspace: WorkspacePayload }>('/api/reflections', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  addFlashcard(payload: { question: string; answer: string; subject: string }) {
    return apiRequest<{ workspace: WorkspacePayload }>('/api/flashcards', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  reviewFlashcard(id: string, quality: 0 | 2 | 4 | 5, todayDate?: string) {
    return apiRequest<{ workspace: WorkspacePayload; nextReviewDate: string; intervalDays: number }>(
      `/api/flashcards/${id}/review`,
      {
        method: 'PATCH',
        body: JSON.stringify({ quality, todayDate }),
      }
    );
  },
  bulkImportFlashcards(cards: { question: string; answer: string; subject: string }[]) {
    return apiRequest<{ workspace: WorkspacePayload; added: number }>('/api/flashcards/bulk', {
      method: 'POST',
      body: JSON.stringify({ cards }),
    });
  },
  deleteFlashcard(id: string) {
    return apiRequest<{ workspace: WorkspacePayload }>(`/api/flashcards/${id}`, {
      method: 'DELETE',
    });
  },
  addExam(payload: { title: string; date: string }) {
    return apiRequest<{ workspace: WorkspacePayload }>('/api/exams', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateExam(id: string, payload: { title: string; date: string }) {
    return apiRequest<{ workspace: WorkspacePayload }>(`/api/exams/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  deleteExam(id: string) {
    return apiRequest<{ workspace: WorkspacePayload }>(`/api/exams/${id}`, {
      method: 'DELETE',
    });
  },
  pinExam(title: string) {
    return apiRequest<{ workspace: WorkspacePayload }>('/api/exams/pin/select', {
      method: 'PUT',
      body: JSON.stringify({ title }),
    });
  },
  addMilestone(payload: { title: string; date: string }) {
    return apiRequest<{ workspace: WorkspacePayload }>('/api/milestones', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateMilestone(id: string, status: MilestoneItem['status']) {
    return apiRequest<{ workspace: WorkspacePayload }>(`/api/milestones/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  deleteMilestone(id: string) {
    return apiRequest<{ workspace: WorkspacePayload }>(`/api/milestones/${id}`, {
      method: 'DELETE',
    });
  },
  saveScratchpad(content: string) {
    return apiRequest<{ ok: boolean }>('/api/scratchpad', {
      method: 'PUT',
      body: JSON.stringify({ content }),
    });
  },
  updateGkDay(day: number, payload: Partial<GkDayProgress>) {
    return apiRequest<{ workspace: WorkspacePayload }>('/api/gk-progress', {
      method: 'PUT',
      body: JSON.stringify({ day, ...payload }),
    });
  },
  swapTaskOrder(sourceId: string, targetId: string) {
    return apiRequest<{ workspace: WorkspacePayload }>('/api/tasks/swap-order', {
      method: 'POST',
      body: JSON.stringify({ sourceId, targetId }),
    });
  },
  updateExtras(extras: Partial<StudyHubExtras>) {
    return apiRequest<{ workspace: WorkspacePayload }>('/api/workspace/extras', {
      method: 'PUT',
      body: JSON.stringify({ extras }),
    });
  },
  publishSharedRoutine(title?: string) {
    return apiRequest<{ shareCode: string; bundle: SharedRoutineBundle; workspace: WorkspacePayload }>(
      '/api/routine/share',
      {
        method: 'POST',
        body: JSON.stringify({ title }),
      }
    );
  },
  getSharedRoutine(code: string) {
    return apiRequest<{ bundle: SharedRoutineBundle }>(
      `/api/routine/share/${encodeURIComponent(code)}`
    );
  },
  importSharedRoutine(code: string, date: string) {
    return apiRequest<{ workspace: WorkspacePayload; importedCount: number }>(
      `/api/routine/import-share/${encodeURIComponent(code)}`,
      {
        method: 'POST',
        body: JSON.stringify({ date }),
      }
    );
  },
};

export const groupsApi = {
  listGroups(date?: string) {
    const q = date ? `?date=${encodeURIComponent(date)}` : '';
    return apiRequest<{ groups: StudyGroupWithMembership[] }>(`/api/groups${q}`);
  },
  createGroup(payload: { name: string; description: string; examFocus: string }) {
    return apiRequest<{ group: StudyGroupWithMembership }>('/api/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  joinGroup(payload: { inviteCode: string }) {
    return apiRequest<{ group: StudyGroupWithMembership }>('/api/groups/join', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  shareSlots(groupId: string, payload: Record<string, unknown>) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/share-slots`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  importSlots(groupId: string, date: string, slotIds?: string[]) {
    return apiRequest<{
      workspace: WorkspacePayload;
      importedMaster: number;
      importedTasks: number;
    }>(`/api/groups/${groupId}/import-slots`, {
      method: 'POST',
      body: JSON.stringify(
        slotIds && slotIds.length > 0 ? { date, slotIds } : { date }
      ),
    });
  },
  listMessages(groupId: string) {
    return apiRequest<{ messages: GroupMessage[] }>(`/api/groups/${groupId}/messages`);
  },
  postMessage(groupId: string, text: string) {
    return apiRequest<{ message: GroupMessage }>(`/api/groups/${groupId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  },
  pinNotice(groupId: string, notice: string) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/pin-notice`, {
      method: 'PUT',
      body: JSON.stringify({ notice }),
    });
  },
  checkIn(groupId: string, date: string) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/check-in`, {
      method: 'POST',
      body: JSON.stringify({ date }),
    });
  },
  setWeeklyChallenge(groupId: string, payload: { title: string; target: number }) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/challenge`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  incrementChallenge(groupId: string, delta = 1) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/challenge/increment`,
      {
        method: 'POST',
        body: JSON.stringify({ delta }),
      }
    );
  },
  setDailyChallenge(
    groupId: string,
    payload: { title: string; date: string; targetType: 'pyq' | 'mock' | 'custom'; maxScore: number }
  ) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/daily-challenge`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },
  submitDailyChallenge(
    groupId: string,
    payload: { completed: boolean; score?: number; note?: string }
  ) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/daily-challenge/submit`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  submitShiftComparison(
    groupId: string,
    payload: { shiftLabel: string; eng: number; reas: number; gk: number }
  ) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/shift-comparisons`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  addResource(groupId: string, payload: { title: string; url: string; category: string }) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/resources`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  deleteResource(groupId: string, resId: string) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/resources/${resId}`,
      {
        method: 'DELETE',
      }
    );
  },
  createPoll(groupId: string, payload: { question: string; options: string[] }) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/polls`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  votePoll(groupId: string, pollId: string, optionId: string) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/polls/${pollId}/vote`,
      {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      }
    );
  },
  startDictationSync(
    groupId: string,
    payload: { passageTitle: string; wpm: number; countdownSec?: number }
  ) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/dictation-sync`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  submitDictationScore(
    groupId: string,
    payload: { errorPct: number; wpm: number; netTypingWpm?: number }
  ) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/dictation-sync/submit`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  submitPeerEssay(groupId: string, payload: { type: 'Essay' | 'Letter'; title: string; content: string }) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/peer-essays`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  reviewPeerEssay(
    groupId: string,
    essayId: string,
    payload: {
      structure: number;
      legal: number;
      grammar: number;
      wordLimit: number;
      conclusion: number;
      comment: string;
    }
  ) {
    return apiRequest<{ group: StudyGroupWithMembership }>(
      `/api/groups/${groupId}/peer-essays/${essayId}/review`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  saveTravelTag(
    groupId: string,
    payload: { examName: string; city: string; shift: string; date: string }
  ) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/travel-tag`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateStudyStatus(groupId: string, subject: string) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/study-status`, {
      method: 'POST',
      body: JSON.stringify({ subject }),
    });
  },
  manageSilentSprint(
    groupId: string,
    payload: { action: 'start' | 'join' | 'leave' | 'stop'; label?: string; durationMin?: number }
  ) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/sprint`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateMeetLink(groupId: string, meetLink: string) {
    return apiRequest<{ group: StudyGroupWithMembership }>(`/api/groups/${groupId}/meet-link`, {
      method: 'PUT',
      body: JSON.stringify({ meetLink }),
    });
  },
  leaveGroup(groupId: string) {
    return apiRequest<{ ok: boolean }>(`/api/groups/${groupId}/leave`, {
      method: 'POST',
    });
  },
  deleteGroup(groupId: string) {
    return apiRequest<{ ok: boolean }>(`/api/groups/${groupId}`, {
      method: 'DELETE',
    });
  },
};
