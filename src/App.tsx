import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Command,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Keyboard,
  Languages,
  Layers,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sun,
  Target,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AccentTheme, AuthScreen, BrandLogo } from './components/AuthScreen';
import CommandPalette, { OfflineIndicator } from './components/CommandPalette';
import { DailyScheduleView } from './components/DailyScheduleView';
import ShortcutsModal from './components/ShortcutsModal';
import { TasksGoalsHubView } from './components/TasksGoalsHubView';
import type { RevisionDeckSubTab } from './components/ToolsViews';
import {
  authApi,
  clearApiCache,
  getAuthToken,
  groupsApi,
  isAppsScriptBackend,
  setAuthToken,
  setUnauthorizedHandler,
  StudyGroupWithMembership,
  workspaceApi,
  WorkspacePayload,
} from './services/api';
import {
  DailyReflection,
  DailyTask,
  MockExamTemplateId,
  RpSkillLogEntry,
  SharedRoutineBundle,
  StudyGroup,
  StudyHubExtras,
  TestbookMockEntry,
  UserProfile,
} from './types/study';
import { autoSyncCompletedTask, computePyqSummary } from './data/pyqCatalog';
import { AmbientSoundMode, audioStudio } from './utils/audioStudio';
import {
  addDaysISO,
  computeGkStats,
  formatTime12h,
  getLocalDateISO,
  normalizeSafeUrl,
  timeToMinutes,
} from './utils/routineEngine';
import {
  computeExamDayMode,
  computePreExamTaper,
  computeWeeklySummary,
  createDefaultExtras,
  getMockExamTemplate,
  isStenoTargetExam,
  OFFICIAL_PORTALS,
  RP_SKILL_URL,
  TESTBOOK_URL,
} from './utils/studyToolkit';

// Lazy-load secondary views so initial load is lean and fast without browser caching.
const PdfRoutinesView = lazy(() =>
  import('./components/PdfRoutinesView').then((m) => ({ default: m.PdfRoutinesView }))
);
const PyqTrackerView = lazy(() =>
  import('./components/PyqTrackerView').then((m) => ({ default: m.PyqTrackerView }))
);
const MockAuditView = lazy(() => import('./components/MockAuditView'));
const MainsStudioView = lazy(() => import('./components/MainsStudioView'));
const GkChecklistView = lazy(() =>
  import('./components/GkChecklistView').then((m) => ({ default: m.GkChecklistView }))
);
const StudyGroupsView = lazy(() =>
  import('./components/StudyGroupsView').then((m) => ({ default: m.StudyGroupsView }))
);
const MasterRoutineView = lazy(() =>
  import('./components/ToolsViews').then((m) => ({ default: m.MasterRoutineView }))
);
const RevisionDeckView = lazy(() =>
  import('./components/ToolsViews').then((m) => ({ default: m.RevisionDeckView }))
);
const AnalyticsView = lazy(() =>
  import('./components/ToolsViews').then((m) => ({ default: m.AnalyticsView }))
);
const ExamsView = lazy(() =>
  import('./components/ToolsViews').then((m) => ({ default: m.ExamsView }))
);

type NavSection = 'today' | 'tasks' | 'routines' | 'study' | 'groups';
type RoutinesSubTab = 'cases' | 'master';
type StudyHubId = 'progress' | 'tests' | 'subjects' | 'practice';
type StudySubTab = 'pyq' | 'gk' | 'mocks' | 'revision' | 'mains' | 'analytics' | 'exams';

const SECTION_LABELS: Record<NavSection, string> = {
  today: 'Today',
  tasks: 'Tasks & Goals',
  routines: 'Routines',
  study: 'Study & Progress',
  groups: 'Study Groups',
};

const SECTION_LABELS_HI: Record<NavSection, string> = {
  today: 'आज का शेड्यूल',
  tasks: 'टास्क व लक्ष्य',
  routines: 'रूटीन',
  study: 'अध्ययन व प्रगति',
  groups: 'स्टडी ग्रुप',
};

const VALID_ACCENTS: AccentTheme[] = ['indigo', 'emerald', 'cobalt', 'amber', 'rose', 'violet'];

const ACCENT_OPTIONS: { id: AccentTheme; label: string; hex: string }[] = [
  { id: 'indigo', label: 'Royal Indigo theme', hex: '#4338ca' },
  { id: 'emerald', label: 'Forest Sage theme', hex: '#047857' },
  { id: 'cobalt', label: 'Ocean Sapphire theme', hex: '#1d4ed8' },
  { id: 'amber', label: 'Warm Ochre theme', hex: '#b45309' },
  { id: 'rose', label: 'Crimson Rose theme', hex: '#be123c' },
  { id: 'violet', label: 'Violet Dusk theme', hex: '#6d28d9' },
];

const AMBIENT_MODES: { id: AmbientSoundMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'brown', label: 'Brown Noise' },
  { id: 'rain', label: 'Soft Rain' },
  { id: 'library', label: 'Library' },
];

function getTodayISO(): string {
  return getLocalDateISO();
}

function ViewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading section" className="space-y-4 animate-pulse">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="h-5 w-44 rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-3 w-72 max-w-full rounded bg-slate-100 dark:bg-slate-800/70" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="h-44 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
        <div className="h-44 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
      </div>
    </div>
  );
}

export default function App() {
  // Pure in-memory UI state; hydrated from backend workspace.extras on sign-in (zero browser storage).
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [accentTheme, setAccentTheme] = useState<AccentTheme>('indigo');
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [alarmsEnabled, setAlarmsEnabled] = useState<boolean>(false);
  const [eyeBreakEnabled, setEyeBreakEnabled] = useState<boolean>(false);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [userGroups, setUserGroups] = useState<StudyGroup[]>([]);

  // 5-Section Navigation + Clean 4-Hub Study & Progress Layout
  const [activeSection, setActiveSection] = useState<NavSection>('today');
  const [routinesSubTab, setRoutinesSubTab] = useState<RoutinesSubTab>('cases');
  const [studyHub, setStudyHub] = useState<StudyHubId>('progress');
  const [testsTool, setTestsTool] = useState<'pyq' | 'mocks'>('pyq');
  const [subjectsTool, setSubjectsTool] = useState<'gk' | 'exams'>('gk');
  const [practiceTool, setPracticeTool] = useState<'revision' | 'mains'>('revision');
  const [revisionSubTab, setRevisionSubTab] = useState<RevisionDeckSubTab>('cards');

  const studySubTab: StudySubTab =
    studyHub === 'progress'
      ? 'analytics'
      : studyHub === 'tests'
      ? testsTool
      : studyHub === 'subjects'
      ? subjectsTool
      : practiceTool;

  const openStudySubTab = useCallback((tab: StudySubTab) => {
    if (tab === 'analytics') {
      setStudyHub('progress');
    } else if (tab === 'pyq' || tab === 'mocks') {
      setStudyHub('tests');
      setTestsTool(tab);
    } else if (tab === 'gk' || tab === 'exams') {
      setStudyHub('subjects');
      setSubjectsTool(tab);
    } else if (tab === 'revision' || tab === 'mains') {
      setStudyHub('practice');
      setPracticeTool(tab);
    }
  }, []);

  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [scratchpadDraft, setScratchpadDraft] = useState('');
  const scratchpadTimer = useRef<number | null>(null);

  // Clean consolidated Tools popover & overlays
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsPopoverRef = useRef<HTMLDivElement | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [driveUrlDraft, setDriveUrlDraft] = useState('');
  const [ambientMode, setAmbientMode] = useState<AmbientSoundMode>('off');
  const [alarmToast, setAlarmToast] = useState<string | null>(null);
  const alertedSlotsRef = useRef<Set<string>>(new Set());
  const autoCarryRanForDateRef = useRef<string>('');

  const [zenMode, setZenMode] = useState(false);
  const [eyeBreakToast, setEyeBreakToast] = useState(false);
  const [pendingInviteCode] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('invite')?.trim().toUpperCase() || '';
    } catch {
      return '';
    }
  });
  const [pendingRoutineCode] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('routine')?.trim().toUpperCase() || '';
    } catch {
      return '';
    }
  });
  const [sharedRoutinePreview, setSharedRoutinePreview] = useState<SharedRoutineBundle | null>(null);
  const [sharedRoutineError, setSharedRoutineError] = useState<string | null>(null);
  const [sharedImportBusy, setSharedImportBusy] = useState(false);

  // Floating Mini-Clock + Undo Shift & Keyboard Shortcuts Modal
  const [miniClockOpen, setMiniClockOpen] = useState(false);
  const [miniClockSec, setMiniClockSec] = useState(30 * 60);
  const [miniClockInitial, setMiniClockInitial] = useState(30 * 60);
  const [miniClockRunning, setMiniClockRunning] = useState(false);
  const [canUndoShift, setCanUndoShift] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Sync theme classes & CSS variables on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accentTheme);
    const activeHex = ACCENT_OPTIONS.find((a) => a.id === accentTheme)?.hex || '#4338ca';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', darkMode ? '#080c14' : activeHex);
    }
  }, [accentTheme, darkMode]);

  // Close Tools popover when clicking outside
  useEffect(() => {
    if (!toolsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (toolsPopoverRef.current && !toolsPopoverRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [toolsOpen]);

  const handleUpdateExtrasRef = useRef<(patch: Partial<StudyHubExtras>) => Promise<void>>(
    async () => {}
  );

  // Global Keyboard Shortcuts (Ctrl+K, Space, D, S, Z, ?, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setToolsOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        if (toolsOpen) {
          setToolsOpen(false);
          return;
        }
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (scratchpadOpen) {
          setScratchpadOpen(false);
          return;
        }
        if (zenMode) {
          setZenMode(false);
          return;
        }
      }
      if (!user || !workspace) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setZenMode((prev) => !prev);
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setScratchpadOpen((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setMiniClockOpen(true);
        setMiniClockRunning((prev) => !prev);
      } else if (e.key.toLowerCase() === 'd') {
        const nextPending = workspace.tasks
          .filter((t) => t.date === selectedDate && t.status !== 'Completed')
          .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))[0];
        if (nextPending) {
          e.preventDefault();
          const prevWs = workspace;
          setWorkspace((curr) =>
            curr
              ? {
                  ...curr,
                  tasks: curr.tasks.map((t) =>
                    t.id === nextPending.id ? { ...t, status: 'Completed' } : t
                  ),
                }
              : curr
          );
          workspaceApi
            .updateTask(nextPending.id, { status: 'Completed' })
            .then(async (res) => {
              setWorkspace(res.workspace);
              const sync = autoSyncCompletedTask(
                nextPending,
                res.workspace.gkProgress,
                latestExtrasRef.current,
                latestExtrasRef.current.mockTemplateId
              );
              for (const day of sync.gkDaysToMarkDone) {
                const gkRes = await workspaceApi.updateGkDay(day, { done: true }).catch(() => null);
                if (gkRes) setWorkspace(gkRes.workspace);
              }
              if (Object.keys(sync.extrasPatch).length > 0) {
                await handleUpdateExtrasRef.current(sync.extrasPatch);
              }
              setAlarmToast(
                sync.matchedLabels.length > 0
                  ? `Completed "${nextPending.subject}" · Auto-ticked: ${sync.matchedLabels.join(' · ')}`
                  : `Completed "${nextPending.subject}" via shortcut (D).`
              );
              window.setTimeout(() => setAlarmToast(null), 3500);
            })
            .catch(() => {
              setWorkspace(prevWs);
            });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toolsOpen, zenMode, shortcutsOpen, scratchpadOpen, user, workspace, selectedDate]);

  // 20-20-20 Eye & Wrist Stretch Reminder (every 45 minutes)
  useEffect(() => {
    if (!eyeBreakEnabled) return;
    const id = window.setInterval(() => {
      audioStudio.playChime();
      setEyeBreakToast(true);
    }, 45 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [eyeBreakEnabled]);

  // Load public read-only shared routine when ?routine=CODE is present in URL
  useEffect(() => {
    if (!pendingRoutineCode) return;
    let cancelled = false;
    workspaceApi
      .getSharedRoutine(pendingRoutineCode)
      .then((res) => {
        if (!cancelled) setSharedRoutinePreview(res.bundle);
      })
      .catch((err) => {
        if (!cancelled) {
          setSharedRoutineError(
            err instanceof Error ? err.message : 'Shared routine link could not be loaded.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pendingRoutineCode]);

  const handleClockFinishedAutoLog = useCallback(
    async (minutesElapsed: number): Promise<string | null> => {
      if (!workspace) return null;
      const dayCandidates = workspace.tasks
        .filter((t) => t.date === selectedDate && t.status !== 'Completed')
        .sort((a, b) => {
          if (a.status === 'In Progress' && b.status !== 'In Progress') return -1;
          if (b.status === 'In Progress' && a.status !== 'In Progress') return 1;
          return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
        });
      const target = dayCandidates[0];
      if (!target) {
        return `Focus session (${minutesElapsed}m) finished — no pending slot to auto-complete on ${selectedDate}.`;
      }
      const focusStamp = `[Focus Clock: ${minutesElapsed}m logged]`;
      const nextNotes = target.notes ? `${target.notes} · ${focusStamp}` : focusStamp;
      const res = await workspaceApi.updateTask(target.id, {
        status: 'Completed',
        notes: nextNotes,
      });
      setWorkspace(res.workspace);
      const sync = autoSyncCompletedTask(
        target,
        res.workspace.gkProgress,
        latestExtrasRef.current,
        latestExtrasRef.current.mockTemplateId
      );
      for (const day of sync.gkDaysToMarkDone) {
        const gkRes = await workspaceApi.updateGkDay(day, { done: true }).catch(() => null);
        if (gkRes) setWorkspace(gkRes.workspace);
      }
      if (Object.keys(sync.extrasPatch).length > 0) {
        await handleUpdateExtrasRef.current(sync.extrasPatch);
      }
      const autoNote =
        sync.matchedLabels.length > 0
          ? ` · Auto-ticked: ${sync.matchedLabels.join(' · ')}`
          : '';
      return `Completed "${target.subject}" & logged ${minutesElapsed}m focus.${autoNote}`;
    },
    [workspace, selectedDate]
  );

  // Floating Mini-Clock tick
  useEffect(() => {
    if (!miniClockRunning) return;
    const id = window.setInterval(() => {
      setMiniClockSec((prev) => {
        if (prev <= 1) {
          setMiniClockRunning(false);
          audioStudio.playChime();
          const autoLog = workspace?.extras?.pomodoroAutoComplete !== false;
          if (autoLog) {
            handleClockFinishedAutoLog(Math.max(1, Math.round(miniClockInitial / 60)))
              .then((msg) => {
                if (msg) {
                  setAlarmToast(msg);
                  window.setTimeout(() => setAlarmToast(null), 4000);
                }
              })
              .catch(() => {});
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    miniClockRunning,
    miniClockInitial,
    workspace?.extras?.pomodoroAutoComplete,
    handleClockFinishedAutoLog,
  ]);

  // 5-Min Pre-Slot Alarm watcher
  useEffect(() => {
    if (!alarmsEnabled || !workspace) return;
    const checkUpcoming = () => {
      const today = getTodayISO();
      const now = new Date();
      const nowMins = now.getHours() * 60 + now.getMinutes();
      for (const task of workspace.tasks) {
        if (task.date !== today || task.status === 'Completed') continue;
        const startMins = timeToMinutes(task.startTime);
        const diff = startMins - nowMins;
        const key = `${task.id}-${today}`;
        if (diff >= 1 && diff <= 5 && !alertedSlotsRef.current.has(key)) {
          alertedSlotsRef.current.add(key);
          audioStudio.playChime();
          const msg = `Starting in ${diff}m: ${task.subject} — ${task.taskName}`;
          setAlarmToast(msg);
          window.setTimeout(() => setAlarmToast(null), 8000);
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('Ranjan Pathshala · Upcoming Slot', { body: msg });
          }
        }
      }
    };
    checkUpcoming();
    const id = window.setInterval(checkUpcoming, 30_000);
    return () => window.clearInterval(id);
  }, [alarmsEnabled, workspace]);

  const showApiError = useCallback((err: unknown, fallback = 'Action failed. Please try again.') => {
    const message = err instanceof Error && err.message ? err.message : fallback;
    setApiError(message);
  }, []);

  const runSafe = useCallback(
    async <T,>(fn: () => Promise<T>, fallback = 'Unable to sync changes.'): Promise<T | undefined> => {
      try {
        setApiError(null);
        return await fn();
      } catch (err) {
        showApiError(err, fallback);
        return undefined;
      }
    },
    [showApiError]
  );

  // Coalesced background sync for workspace.extras so rapid clicks stay instant & light on Apps Script.
  const latestExtrasRef = useRef<StudyHubExtras>(createDefaultExtras());
  const pendingExtrasPatchRef = useRef<Partial<StudyHubExtras>>({});
  const extrasSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    latestExtrasRef.current = workspace?.extras || createDefaultExtras();
  }, [workspace?.extras]);

  const flushPendingExtras = useCallback(async () => {
    if (extrasSyncTimerRef.current !== null) {
      window.clearTimeout(extrasSyncTimerRef.current);
      extrasSyncTimerRef.current = null;
    }
    const patchToSend = pendingExtrasPatchRef.current;
    if (Object.keys(patchToSend).length === 0) return;
    pendingExtrasPatchRef.current = {};
    try {
      setApiError(null);
      const res = await workspaceApi.updateExtras(patchToSend);
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              extras: {
                ...res.workspace.extras,
                ...latestExtrasRef.current,
                ...pendingExtrasPatchRef.current,
              },
            }
          : res.workspace
      );
    } catch (err) {
      pendingExtrasPatchRef.current = {
        ...patchToSend,
        ...pendingExtrasPatchRef.current,
      };
      showApiError(err, 'Failed to save settings.');
    }
  }, [showApiError]);

  const handleUpdateExtras = useCallback(
    async (patch: Partial<StudyHubExtras>) => {
      const mergedExtras = { ...latestExtrasRef.current, ...patch };
      latestExtrasRef.current = mergedExtras;
      setWorkspace((prev) => (prev ? { ...prev, extras: mergedExtras } : prev));
      pendingExtrasPatchRef.current = { ...pendingExtrasPatchRef.current, ...patch };

      if (extrasSyncTimerRef.current !== null) {
        window.clearTimeout(extrasSyncTimerRef.current);
      }
      extrasSyncTimerRef.current = window.setTimeout(() => {
        flushPendingExtras().catch(() => {});
      }, 150);
    },
    [flushPendingExtras]
  );

  useEffect(() => {
    handleUpdateExtrasRef.current = handleUpdateExtras;
  }, [handleUpdateExtras]);

  // Unified task update with automatic cross-tracker ticking (PYQ Test PDF, 30-Day GK, and Exam Syllabus)
  const handleUpdateTaskWithAutoTick = useCallback(
    async (id: string, payload: Partial<DailyTask>) => {
      if (!workspace) return;
      const prev = workspace;
      const existingTask = workspace.tasks.find((t) => t.id === id);
      const isTransitionToCompleted =
        payload.status === 'Completed' && existingTask && existingTask.status !== 'Completed';

      setWorkspace((curr) =>
        curr
          ? {
              ...curr,
              tasks: curr.tasks.map((t) => (t.id === id ? { ...t, ...payload } : t)),
            }
          : curr
      );
      try {
        const res = await workspaceApi.updateTask(id, payload);
        let latestWs = res.workspace;
        setWorkspace(latestWs);

        if (isTransitionToCompleted && existingTask) {
          const updatedTask: DailyTask = { ...existingTask, ...payload };
          const sync = autoSyncCompletedTask(
            updatedTask,
            latestWs.gkProgress,
            latestExtrasRef.current,
            latestExtrasRef.current.mockTemplateId
          );

          for (const day of sync.gkDaysToMarkDone) {
            const gkRes = await workspaceApi.updateGkDay(day, { done: true }).catch(() => null);
            if (gkRes) {
              latestWs = gkRes.workspace;
              setWorkspace(latestWs);
            }
          }

          if (Object.keys(sync.extrasPatch).length > 0) {
            await handleUpdateExtras(sync.extrasPatch);
          }

          if (sync.matchedLabels.length > 0) {
            setAlarmToast(`Auto-ticked: ${sync.matchedLabels.join(' · ')}`);
            window.setTimeout(() => setAlarmToast(null), 4500);
          }
        }
      } catch (err) {
        setWorkspace(prev);
        showApiError(err, 'Failed to update task.');
      }
    },
    [workspace, handleUpdateExtras, showApiError]
  );

  // Server-synced UI preference toggles (instant in-memory update + backend save, zero localStorage)
  const handleToggleDarkMode = useCallback(() => {
    const next = !darkMode;
    setDarkMode(next);
    if (user) {
      handleUpdateExtras({ uiTheme: next ? 'dark' : 'light' }).catch(() => {});
    }
  }, [darkMode, user, handleUpdateExtras]);

  const handleChangeAccent = useCallback(
    (next: AccentTheme) => {
      setAccentTheme(next);
      if (user) {
        handleUpdateExtras({ uiAccent: next }).catch(() => {});
      }
    },
    [user, handleUpdateExtras]
  );

  const handleToggleLang = useCallback(() => {
    const next = lang === 'en' ? 'hi' : 'en';
    setLang(next);
    if (user) {
      handleUpdateExtras({ uiLang: next }).catch(() => {});
    }
  }, [lang, user, handleUpdateExtras]);

  const handleToggleAlarms = useCallback(async () => {
    const next = !alarmsEnabled;
    if (next && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => {});
    }
    setAlarmsEnabled(next);
    if (user) {
      handleUpdateExtras({ uiAlarms: next }).catch(() => {});
    }
    if (next) {
      audioStudio.playChime();
      setAlarmToast('5-min pre-slot alarms enabled.');
      window.setTimeout(() => setAlarmToast(null), 2600);
    }
  }, [alarmsEnabled, user, handleUpdateExtras]);

  const handleToggleEyeBreak = useCallback(() => {
    const next = !eyeBreakEnabled;
    setEyeBreakEnabled(next);
    if (user) {
      handleUpdateExtras({ uiEyeBreak: next }).catch(() => {});
    }
    if (next) {
      audioStudio.playChime();
      setEyeBreakToast(true);
    } else {
      setEyeBreakToast(false);
    }
  }, [eyeBreakEnabled, user, handleUpdateExtras]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (extrasSyncTimerRef.current !== null) {
        window.clearTimeout(extrasSyncTimerRef.current);
        extrasSyncTimerRef.current = null;
      }
      if (scratchpadTimer.current !== null) {
        window.clearTimeout(scratchpadTimer.current);
        scratchpadTimer.current = null;
      }
      pendingExtrasPatchRef.current = {};
      audioStudio.stopAmbient();
      clearApiCache();
      setAmbientMode('off');
      setUser(null);
      setWorkspace(null);
      setUserGroups([]);
      setScratchpadDraft('');
      setDriveUrlDraft('');
      setAlarmToast(null);
      setEyeBreakToast(false);
      setWorkspaceLoadError(null);
      setApiError(null);
      setSessionNotice('Your session expired. Please sign in again.');
    });

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      showApiError(event.reason, 'A network request failed. Please retry.');
    };

    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      setUnauthorizedHandler(null);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      if (scratchpadTimer.current !== null) {
        window.clearTimeout(scratchpadTimer.current);
        scratchpadTimer.current = null;
      }
      if (extrasSyncTimerRef.current !== null) {
        window.clearTimeout(extrasSyncTimerRef.current);
        extrasSyncTimerRef.current = null;
      }
    };
  }, [showApiError]);

  const loadWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    setWorkspaceLoadError(null);
    try {
      const ws = await workspaceApi.getWorkspace();
      setWorkspace(ws);
      setScratchpadDraft(ws.scratchpad || '');
      setDriveUrlDraft(ws.extras?.customDriveUrl || '');
      // Fetch group memberships asynchronously so Apps Script LockService serialization never delays workspace render.
      groupsApi
        .listGroups(getTodayISO())
        .then((grpRes) => setUserGroups(grpRes.groups.filter((g) => g.isMember)))
        .catch(() => setUserGroups([]));

      // Hydrate user's server-saved UI preferences cleanly into memory.
      if (ws.extras?.uiTheme === 'dark' || ws.extras?.uiTheme === 'light') {
        setDarkMode(ws.extras.uiTheme === 'dark');
      }
      if (ws.extras?.uiAccent && VALID_ACCENTS.includes(ws.extras.uiAccent)) {
        setAccentTheme(ws.extras.uiAccent);
      }
      if (ws.extras?.uiLang === 'hi' || ws.extras?.uiLang === 'en') {
        setLang(ws.extras.uiLang);
      }
      if (typeof ws.extras?.uiAlarms === 'boolean') {
        setAlarmsEnabled(ws.extras.uiAlarms);
      }
      if (typeof ws.extras?.uiEyeBreak === 'boolean') {
        setEyeBreakEnabled(ws.extras.uiEyeBreak);
      }

      // Automatically shift unfinished previous-day tasks forward until completed (once per day/session).
      const todayIso = getTodayISO();
      const autoCarryOn = ws.extras?.autoCarryOverdue !== false;
      const hasOverdue = (ws.tasks || []).some(
        (t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.date < todayIso && t.status !== 'Completed'
      );
      if (autoCarryOn && hasOverdue && autoCarryRanForDateRef.current !== todayIso) {
        autoCarryRanForDateRef.current = todayIso;
        const carriedRes = await workspaceApi
          .carryUnfinishedTasks({
            sourceDate: addDaysISO(todayIso, -1),
            targetDate: todayIso,
            includeAllPrevious: true,
          })
          .catch(() => null);
        if (carriedRes && carriedRes.movedCount > 0) {
          setWorkspace(carriedRes.workspace);
          setCanUndoShift(true);
          setAlarmToast(carriedRes.summary);
          window.setTimeout(
            () => setAlarmToast((prev) => (prev === carriedRes.summary ? null : prev)),
            6000
          );
        }
      }
    } catch (err) {
      setWorkspaceLoadError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to load your workspace. Please check your connection and try again.'
      );
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (token: string, profile: UserProfile) => {
      setSessionNotice(null);
      setApiError(null);
      clearApiCache();
      setAuthToken(token);
      setUser(profile);
      await loadWorkspace();
      if (pendingInviteCode) {
        setActiveSection('groups');
      }
    },
    [loadWorkspace, pendingInviteCode]
  );

  useEffect(() => {
    // On Apps Script, tokens live strictly in memory—skip cold-start /me round-trip when logged out.
    if (isAppsScriptBackend() && !getAuthToken()) {
      setCheckingSession(false);
      return;
    }
    let cancelled = false;
    authApi
      .me()
      .then(async (res) => {
        if (cancelled) return;
        if (res.user) {
          setUser(res.user);
          await loadWorkspace();
        }
      })
      .catch(() => {
        // Not signed in yet
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace]);

  const handleLogout = () => {
    if (extrasSyncTimerRef.current !== null) {
      window.clearTimeout(extrasSyncTimerRef.current);
      extrasSyncTimerRef.current = null;
    }
    if (scratchpadTimer.current !== null) {
      window.clearTimeout(scratchpadTimer.current);
      scratchpadTimer.current = null;
    }
    pendingExtrasPatchRef.current = {};
    audioStudio.stopAmbient();
    setAmbientMode('off');
    authApi.logout().catch(() => {});
    setAuthToken(null);
    clearApiCache();
    setUser(null);
    setWorkspace(null);
    setUserGroups([]);
    setScratchpadDraft('');
    setDriveUrlDraft('');
    setAlarmToast(null);
    setEyeBreakToast(false);
    setWorkspaceLoadError(null);
    setApiError(null);
    setSessionNotice(null);
    setToolsOpen(false);
    setActiveSection('today');
  };

  const handleScratchpadChange = (val: string) => {
    setScratchpadDraft(val);
    if (scratchpadTimer.current) window.clearTimeout(scratchpadTimer.current);
    scratchpadTimer.current = window.setTimeout(() => {
      workspaceApi.saveScratchpad(val).catch((err) => {
        showApiError(err, 'Could not save scratchpad note.');
      });
    }, 500);
  };

  const handleSetAmbient = useCallback((mode: AmbientSoundMode) => {
    const applied = audioStudio.setAmbient(mode);
    setAmbientMode(applied);
  }, []);

  const handleEmergencyDay = useCallback(async (sourceDate: string) => {
    const res = await workspaceApi.emergencyModeDay(sourceDate);
    setWorkspace(res.workspace);
    setCanUndoShift(true);
    return res.summary;
  }, []);

  const handleUndoShift = useCallback(async () => {
    const res = await workspaceApi.undoLastShift();
    setWorkspace(res.workspace);
    setCanUndoShift(false);
    return res.summary;
  }, []);

  const handleFlipChronotype = useCallback(
    async (mode: 'early-bird' | 'night-owl') => {
      const res = await workspaceApi.flipChronotype(mode, selectedDate);
      setWorkspace(res.workspace);
      setCanUndoShift(true);
      return res.summary;
    },
    [selectedDate]
  );

  const handleRedistributeHoliday = useCallback(async (date: string) => {
    const res = await workspaceApi.redistributeHoliday(date);
    setWorkspace(res.workspace);
    setCanUndoShift(true);
    return res.summary;
  }, []);

  const handleToggleFreezeDay = async (date: string) => {
    if (!workspace) return;
    const current = workspace.extras?.frozenDates || [];
    const next = current.includes(date)
      ? current.filter((d) => d !== date)
      : [...current, date];
    await handleUpdateExtras({ frozenDates: next });
  };

  const handleGroupsChanged = useCallback((list: StudyGroupWithMembership[]) => {
    setUserGroups(list.filter((g) => g.isMember));
  }, []);

  const pinnedExamCountdown = useMemo(() => {
    if (!workspace || workspace.exams.length === 0) return null;
    const pinned =
      workspace.exams.find((e) => e.title === workspace.pinnedExamTitle) ||
      [...workspace.exams].sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!pinned) return null;
    const todayNoon = new Date(`${getTodayISO()}T12:00:00`).getTime();
    const examNoon = new Date(`${pinned.date}T12:00:00`).getTime();
    const days = Math.max(0, Math.round((examNoon - todayNoon) / (1000 * 60 * 60 * 24)));
    return { title: pinned.title, days };
  }, [workspace]);

  const currentReflection: DailyReflection = useMemo(() => {
    if (!workspace) return { date: selectedDate, score: '', journal: '' };
    return (
      workspace.reflections.find((r) => r.date === selectedDate) || {
        date: selectedDate,
        score: '',
        journal: '',
      }
    );
  }, [workspace, selectedDate]);

  const extras: StudyHubExtras = useMemo(
    () => workspace?.extras || createDefaultExtras(),
    [workspace]
  );

  const taperStatus = useMemo(
    () =>
      computePreExamTaper(
        workspace?.exams || [],
        getTodayISO(),
        Boolean(extras.taperModeOverride)
      ),
    [workspace?.exams, extras.taperModeOverride]
  );

  const holidayForDate = useMemo(
    () => (extras.holidayDates || []).find((h) => h.date === selectedDate) || null,
    [extras.holidayDates, selectedDate]
  );

  const isStenoEnabled =
    extras.showStenoTools !== undefined
      ? extras.showStenoTools
      : isStenoTargetExam(user?.targetExam);

  useEffect(() => {
    if (!isStenoEnabled && activeSection === 'study' && studySubTab === 'mains') {
      setPracticeTool('revision');
    }
  }, [isStenoEnabled, activeSection, studySubTab]);

  const handlePublishShareRoutine = useCallback(async (): Promise<string | void> => {
    const res = await workspaceApi.publishSharedRoutine(
      `${user?.name || 'Study'} Weekly Routine`
    );
    setWorkspace(res.workspace);
    return res.shareCode;
  }, [user?.name]);

  const handleImportSharedPreview = async () => {
    if (!sharedRoutinePreview) return;
    setSharedImportBusy(true);
    setSharedRoutineError(null);
    try {
      const res = await workspaceApi.importSharedRoutine(sharedRoutinePreview.code, selectedDate);
      setWorkspace(res.workspace);
      setSharedRoutinePreview(null);
      setActiveSection('routines');
      setRoutinesSubTab('master');
      setAlarmToast(`Copied ${res.importedCount} routine slot(s) into Weekly Master Grid.`);
      window.setTimeout(() => setAlarmToast(null), 3500);
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('routine');
        window.history.replaceState({}, '', nextUrl.toString());
      } catch {
        // ignore
      }
    } catch (err) {
      setSharedRoutineError(
        err instanceof Error ? err.message : 'Unable to copy shared routine.'
      );
    } finally {
      setSharedImportBusy(false);
    }
  };

  const dismissSharedPreview = () => {
    setSharedRoutinePreview(null);
    setSharedRoutineError(null);
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('routine');
      window.history.replaceState({}, '', nextUrl.toString());
    } catch {
      // ignore
    }
  };

  const sharedRoutineModal = (sharedRoutinePreview || sharedRoutineError) && (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Public Read-Only Routine Preview"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 accent-text" />
              <span>
                {sharedRoutinePreview ? sharedRoutinePreview.title : 'Shared Routine Link'}
              </span>
            </h2>
            {sharedRoutinePreview && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                By {sharedRoutinePreview.ownerName} · {sharedRoutinePreview.targetExam} ·{' '}
                {sharedRoutinePreview.slots.length} weekly slots
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={dismissSharedPreview}
            aria-label="Close shared routine preview"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {sharedRoutineError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {sharedRoutineError}
            </div>
          )}

          {sharedRoutinePreview && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {sharedRoutinePreview.slots.slice(0, 35).map((slot, idx) => (
                <div
                  key={`${slot.id}-${idx}`}
                  className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold text-slate-500 w-20 shrink-0">
                      {slot.dayOfWeek.slice(0, 3)}
                    </span>
                    <span className="font-mono accent-text shrink-0">
                      {formatTime12h(slot.startTime)}–{formatTime12h(slot.endTime)}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                      {slot.subject}
                    </span>
                  </div>
                  {slot.defaultTask && slot.defaultTask !== slot.subject && (
                    <span className="text-[11px] text-slate-500 truncate">
                      {slot.defaultTask}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/60">
          {user ? (
            <>
              <span className="text-[11px] text-slate-500">
                Replaces your Weekly Master Grid with these read-only slots so you can customize them.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={dismissSharedPreview}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Close
                </button>
                {sharedRoutinePreview && (
                  <button
                    type="button"
                    disabled={sharedImportBusy}
                    onClick={handleImportSharedPreview}
                    className="btn-accent px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{sharedImportBusy ? 'Copying...' : 'Copy to My Routine'}</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Sign in or create a free account below to copy this routine into your workspace.
              </span>
              <button
                type="button"
                onClick={dismissSharedPreview}
                className="btn-accent px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Continue to Sign In
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  const studyHubStats = useMemo(() => {
    const todayIso = getTodayISO();
    const weekly = computeWeeklySummary(workspace?.tasks || [], extras, todayIso);
    const pyq = computePyqSummary(
      extras.pyqProgress || {},
      extras.pyqPyctProgress || {},
      extras.pyqPystProgress || {}
    );
    const gk = computeGkStats(workspace?.gkProgress || {});
    return {
      weeklyHours: weekly.totalHoursStudied,
      weeklyPct: weekly.completionRate,
      pyqDone: pyq.totalFullDone,
      pyqTotal: pyq.totalShifts,
      mocksCount: (extras.mockLogs || []).length,
      gkDone: gk.doneCount,
      gkTotal: gk.totalDays,
      examsCount: (workspace?.exams || []).length,
      cardsCount: (workspace?.flashcards || []).length,
      mistakesCount: (extras.wrongSnippets || []).length,
    };
  }, [workspace, extras]);

  if (!user) {
    if (checkingSession) {
      return (
        <div className="min-h-screen app-canvas flex items-center justify-center p-6">
          <div className="w-8 h-8 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-indigo-600 animate-spin" />
        </div>
      );
    }
    return (
      <>
        <OfflineIndicator />
        <AuthScreen
          darkMode={darkMode}
          accentTheme={accentTheme}
          onToggleTheme={handleToggleDarkMode}
          onChangeAccent={handleChangeAccent}
          onAuthenticated={handleAuthenticated}
          sessionNotice={sessionNotice}
        />
        {sharedRoutineModal}
      </>
    );
  }

  const sectionLabels = lang === 'hi' ? SECTION_LABELS_HI : SECTION_LABELS;

  const mainNav: { id: NavSection; label: string; hint: string; icon: React.ReactNode }[] = [
    {
      id: 'today',
      label: sectionLabels.today,
      hint: lang === 'hi' ? 'फोकस शेड्यूल व क्लॉक' : 'Daily Focus & Clock',
      icon: <Calendar className="w-4 h-4" />,
    },
    {
      id: 'tasks',
      label: sectionLabels.tasks,
      hint: lang === 'hi' ? 'ऑटो-फिट · आगामी · पूर्ण' : 'Auto-Fit · Search · All Tasks',
      icon: <Target className="w-4 h-4" />,
    },
    {
      id: 'routines',
      label: sectionLabels.routines,
      hint: lang === 'hi' ? 'केस · साप्ताहिक ग्रिड' : 'Cases · Weekly Grid',
      icon: <Layers className="w-4 h-4" />,
    },
    {
      id: 'study',
      label: sectionLabels.study,
      hint: lang === 'hi' ? 'PYQ · GK · मॉक · एनालिटिक्स' : 'PYQ · GK · Mocks · Analytics',
      icon: <BookOpen className="w-4 h-4" />,
    },
    {
      id: 'groups',
      label: sectionLabels.groups,
      hint: lang === 'hi' ? 'आंशिक रूटीन व लाइव चैट' : 'Shared Routines & Chat',
      icon: <Users className="w-4 h-4" />,
    },
  ];

  const selectSection = (section: NavSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
    setToolsOpen(false);
  };

  const handlePaletteNavigate = (key: string) => {
    if (key === 'scratchpad') {
      setScratchpadOpen(true);
      return;
    }
    if (key === 'today') {
      setActiveSection('today');
    } else if (key === 'tasksGoals' || key === 'backlog') {
      setActiveSection('tasks');
    } else if (key === 'pdfCases') {
      setActiveSection('routines');
      setRoutinesSubTab('cases');
    } else if (key === 'master') {
      setActiveSection('routines');
      setRoutinesSubTab('master');
    } else if (key === 'pyqTests') {
      setActiveSection('study');
      openStudySubTab('pyq');
    } else if (key === 'gk30') {
      setActiveSection('study');
      openStudySubTab('gk');
    } else if (key === 'mockAudit') {
      setActiveSection('study');
      openStudySubTab('mocks');
    } else if (key === 'flashcards') {
      setActiveSection('study');
      openStudySubTab('revision');
      setRevisionSubTab('cards');
    } else if (key === 'mains') {
      setActiveSection('study');
      openStudySubTab(isStenoEnabled ? 'mains' : 'revision');
    } else if (key === 'analytics') {
      setActiveSection('study');
      openStudySubTab('analytics');
    } else if (key === 'exams') {
      setActiveSection('study');
      openStudySubTab('exams');
    } else if (key === 'groups') {
      setActiveSection('groups');
    }
  };

  // Segmented sub-tabs for Routines (Study & Progress uses its dedicated 4-Card Hub Navigator)
  const activeSubTabs: { id: string; label: string }[] =
    activeSection === 'routines'
      ? [
          { id: 'cases', label: lang === 'hi' ? 'रूटीन केस' : 'Routine Cases' },
          { id: 'master', label: lang === 'hi' ? 'साप्ताहिक मास्टर ग्रिड' : 'Weekly Master Grid' },
        ]
      : [];

  const activeSubTabValue =
    activeSection === 'routines'
      ? routinesSubTab
      : activeSection === 'study'
      ? `${studyHub}-${studySubTab}`
      : '';

  const handleSelectSubTab = (subId: string) => {
    if (activeSection === 'routines') setRoutinesSubTab(subId as RoutinesSubTab);
  };

  const viewAnimationKey = `${activeSection}-${activeSubTabValue}`;
  const safeDriveUrl = normalizeSafeUrl(extras.customDriveUrl || '');

  return (
    <div className="min-h-screen app-canvas text-slate-900 dark:text-slate-100 ambient-mesh flex flex-col">
      <OfflineIndicator />

      <div className="flex flex-1 min-h-0">
        {/* Clean 5-Section Desktop Sidebar */}
        {!zenMode && (
          <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white/95 dark:bg-[#0f1623]/95 backdrop-blur border-r border-slate-200/80 dark:border-slate-800/90 z-30">
            <div className="h-16 px-4 flex items-center gap-3 border-b border-slate-200/80 dark:border-slate-800/90">
              <BrandLogo size="sm" />
              <div className="min-w-0">
                <span
                  className="block font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {lang === 'hi' ? 'रंजन पाठशाला' : 'Ranjan Pathshala'}
                </span>
              </div>
            </div>

            <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto p-3.5 space-y-1.5">
              {mainNav.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                      isActive
                        ? 'accent-soft-bg shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <div className={`text-sm leading-tight truncate ${isActive ? 'font-bold' : 'font-medium'}`}>
                        {item.label}
                      </div>
                      <div className="text-[11px] opacity-70 truncate mt-0.5">{item.hint}</div>
                    </div>
                  </button>
                );
              })}
            </nav>

            {/* Sidebar Footer: Theme Swatches, Steno Mode, User & Sign Out */}
            <div className="p-3.5 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Theme</span>
                <div className="flex items-center gap-1.5">
                  {ACCENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeAccent(opt.id)}
                      aria-label={opt.label}
                      className={`w-4 h-4 rounded-full transition-transform hover:scale-110 cursor-pointer ${
                        accentTheme === opt.id
                          ? 'ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-slate-900 scale-110'
                          : 'opacity-70'
                      }`}
                      style={{ backgroundColor: opt.hex }}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleUpdateExtras({ showStenoTools: !isStenoEnabled })}
                className={`w-full py-1.5 px-2.5 text-[11px] font-semibold rounded-lg border inline-flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                  isStenoEnabled
                    ? 'accent-soft-bg accent-ring'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Show or hide Mains Studio & Steno skill tools"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>Steno &amp; Court Tools</span>
                </span>
                <span className="font-mono text-[10px] shrink-0">
                  {isStenoEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {user.name}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleDarkMode}
                  className="flex-1 py-1.5 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{darkMode ? 'Light' : 'Dark'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex-1 py-1.5 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-300 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'लॉग आउट' : 'Sign Out'}</span>
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* Mobile Navigation Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 lg:hidden flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 bg-slate-950/60"
                onClick={() => setMobileMenuOpen(false)}
                aria-hidden="true"
              />
              <motion.div
                initial={{ x: -280 }}
                animate={{ x: 0 }}
                exit={{ x: -280 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800"
              >
                <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BrandLogo size="sm" />
                    <span
                      className="font-bold text-base text-slate-900 dark:text-white truncate"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Ranjan Pathshala
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation menu"
                    className="p-2 text-slate-500 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                  {mainNav.map((item) => {
                    const isActive = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectSection(item.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left ${
                          isActive
                            ? 'accent-soft-bg font-semibold'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {item.icon}
                        <div className="min-w-0">
                          <div className="text-sm">{item.label}</div>
                          <div className="text-[11px] opacity-70 truncate">{item.hint}</div>
                        </div>
                      </button>
                    );
                  })}
                </nav>
                <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="mobile-drawer-date"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                    >
                      Active Study Date
                    </label>
                    <input
                      id="mobile-drawer-date"
                      type="date"
                      value={selectedDate}
                      onChange={(e) => {
                        if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                          setSelectedDate(e.target.value);
                        }
                      }}
                      className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleUpdateExtras({ showStenoTools: !isStenoEnabled })}
                    className={`w-full py-1.5 px-2.5 text-[11px] font-semibold rounded-lg border inline-flex items-center justify-between gap-1.5 cursor-pointer ${
                      isStenoEnabled
                        ? 'accent-soft-bg accent-ring'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Steno &amp; Court Tools</span>
                    </span>
                    <span className="font-mono text-[10px]">{isStenoEnabled ? 'ON' : 'OFF'}</span>
                  </button>

                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs text-slate-500">Theme</span>
                    <div className="flex items-center gap-2">
                      {ACCENT_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleChangeAccent(opt.id)}
                          aria-label={opt.label}
                          className={`w-5 h-5 rounded-full cursor-pointer ${
                            accentTheme === opt.id ? 'ring-2 ring-offset-2 ring-slate-400' : 'opacity-75'
                          }`}
                          style={{ backgroundColor: opt.hex }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleToggleDarkMode}
                      className="flex-1 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      {darkMode ? 'Light' : 'Dark'}
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex-1 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content Area */}
        <div className={`flex-1 flex flex-col min-w-0 ${zenMode ? '' : 'lg:pl-64'}`}>
          {zenMode ? (
            <div className="no-print fixed top-3 right-4 z-40 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZenMode(false)}
                className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold shadow-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'ज़ेन मोड बंद (Esc)' : 'Exit Zen (Esc)'}</span>
              </button>
            </div>
          ) : (
            <header className="no-print sticky top-0 z-20 h-14 sm:h-16 bg-white/85 dark:bg-[#0f1623]/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/90 px-4 sm:px-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation menu"
                  className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div
                  className="font-bold text-base sm:text-lg tracking-tight text-slate-900 dark:text-white truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {sectionLabels[activeSection]}
                </div>
                {pinnedExamCountdown && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('study');
                      openStudySubTab('exams');
                    }}
                    className="hidden md:inline-flex items-center gap-1.5 ml-2 pl-3 border-l border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <span className="font-medium truncate max-w-40">{pinnedExamCountdown.title}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold tabular-nums accent-text">
                      {pinnedExamCountdown.days}d
                    </span>
                  </button>
                )}
              </div>

              {/* Minimal, Calm 3-Item Header Right Controls */}
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                      setSelectedDate(e.target.value);
                    }
                  }}
                  aria-label="Select active study date"
                  className="hidden sm:block px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b111d] text-slate-900 dark:text-white"
                />

                <button
                  type="button"
                  onClick={() => setScratchpadOpen(true)}
                  aria-label="Open quick scratchpad"
                  title="Scratchpad (S)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Notes</span>
                </button>

                <div className="relative" ref={toolsPopoverRef}>
                  <button
                    type="button"
                    onClick={() => setToolsOpen((v) => !v)}
                    aria-expanded={toolsOpen}
                    aria-label="Open study tools menu"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      toolsOpen || ambientMode !== 'off' || alarmsEnabled || eyeBreakEnabled
                        ? 'accent-soft-bg accent-ring'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Tools</span>
                  </button>

                  {toolsOpen && (
                    <div
                      role="dialog"
                      aria-label="Study tools and portals"
                      className="absolute right-0 mt-2 w-72 sm:w-80 max-w-[92vw] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] shadow-2xl p-4 space-y-4 z-40"
                    >
                      {/* Focus Audio */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1.5">
                            {ambientMode !== 'off' ? (
                              <Volume2 className="w-3.5 h-3.5 accent-text" />
                            ) : (
                              <VolumeX className="w-3.5 h-3.5" />
                            )}
                            Focus Audio
                          </span>
                          <button
                            type="button"
                            onClick={() => setToolsOpen(false)}
                            aria-label="Close tools menu"
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {AMBIENT_MODES.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => handleSetAmbient(m.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                ambientMode === m.id
                                  ? 'accent-soft-bg accent-ring font-semibold'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Comfort & Focus Toggles */}
                      <div className="grid grid-cols-2 gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={handleToggleAlarms}
                          className={`px-2.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                            alarmsEnabled
                              ? 'accent-soft-bg accent-ring'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {alarmsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                          <span>{alarmsEnabled ? 'Alarms ON' : 'Alarms'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleEyeBreak}
                          className={`px-2.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                            eyeBreakEnabled
                              ? 'accent-soft-bg accent-ring'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{eyeBreakEnabled ? 'Eye Break ON' : 'Eye Break'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleLang}
                          className={`px-2.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                            lang === 'hi'
                              ? 'accent-soft-bg accent-ring'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Languages className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? 'हिंदी' : 'English'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setToolsOpen(false);
                            setZenMode(true);
                          }}
                          className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Zen Mode</span>
                        </button>
                      </div>

                      {/* Quick Portals & Drive Notes */}
                      <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Study Portals &amp; Notes
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {isStenoEnabled && (
                            <a
                              href={RP_SKILL_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold accent-soft-bg inline-flex items-center justify-center gap-1 hover:opacity-90"
                            >
                              RP Skill <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <a
                            href={TESTBOOK_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1 hover:opacity-90"
                          >
                            Testbook <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <div className="max-h-28 overflow-y-auto space-y-0.5">
                          {OFFICIAL_PORTALS.filter(
                            (p) =>
                              p.name !== 'RP Skill Portal' &&
                              p.name !== 'Testbook' &&
                              p.name !== 'Testbook CBT'
                          ).map((p) => (
                            <a
                              key={p.name}
                              href={p.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <span className="truncate">{p.name}</span>
                              <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                            </a>
                          ))}
                          {safeDriveUrl && (
                            <a
                              href={safeDriveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between px-2 py-1 rounded-lg text-xs font-semibold accent-soft-bg"
                            >
                              <span>My Drive Notes</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          )}
                        </div>
                        <div className="flex gap-1.5 pt-1">
                          <input
                            value={driveUrlDraft}
                            onChange={(e) => setDriveUrlDraft(e.target.value)}
                            placeholder="Google Drive folder URL..."
                            className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateExtras({
                                customDriveUrl: normalizeSafeUrl(driveUrlDraft) || '',
                              })
                            }
                            className="btn-accent px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>

                      {/* Quick Jump & Shortcuts */}
                      <div className="flex items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setToolsOpen(false);
                            setPaletteOpen(true);
                          }}
                          className="flex-1 py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Command className="w-3.5 h-3.5" />
                          <span>Quick Jump</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setToolsOpen(false);
                            setShortcutsOpen(true);
                          }}
                          className="flex-1 py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Keyboard className="w-3.5 h-3.5" />
                          <span>Shortcuts</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </header>
          )}

          {apiError && (
            <div
              role="alert"
              className="no-print mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 flex items-center justify-between gap-2 text-xs font-semibold"
            >
              <span className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{apiError}</span>
              </span>
              <button
                type="button"
                onClick={() => setApiError(null)}
                aria-label="Dismiss error message"
                className="p-0.5 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {alarmToast && (
            <div className="no-print mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl accent-soft-bg border accent-ring flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-2">
                <Bell className="w-3.5 h-3.5" /> {alarmToast}
              </span>
              <button
                type="button"
                onClick={() => setAlarmToast(null)}
                aria-label="Dismiss notification"
                className="p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {eyeBreakToast && (
            <div className="no-print mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2 text-xs font-semibold">
              <span className="flex items-center gap-2">
                <Eye className="w-4 h-4 shrink-0" />
                20-20-20 Eye &amp; Wrist Stretch: Look 20 ft away for 20 seconds and gently flex both wrists.
              </span>
              <button
                type="button"
                onClick={() => setEyeBreakToast(false)}
                className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] cursor-pointer shrink-0"
              >
                Done
              </button>
            </div>
          )}

          <main
            className={`flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 ${
              miniClockOpen ? 'pb-24' : ''
            }`}
          >
            {loadingWorkspace ? (
              <div aria-busy="true" aria-label="Loading workspace" className="space-y-6 animate-pulse">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-2">
                      <div className="h-6 w-48 rounded-lg bg-slate-200 dark:bg-slate-800" />
                      <div className="h-3.5 w-32 rounded bg-slate-100 dark:bg-slate-800/70" />
                    </div>
                    <div className="flex gap-2">
                      <div className="h-9 w-24 rounded-lg bg-slate-200 dark:bg-slate-800" />
                      <div className="h-9 w-28 rounded-lg bg-slate-200 dark:bg-slate-800" />
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-8 space-y-3">
                    {[0, 1, 2, 3].map((row) => (
                      <div
                        key={row}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-2 flex-1">
                          <div className="h-4 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                          <div className="h-3 w-3/4 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </div>
                        <div className="h-8 w-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
                      </div>
                    ))}
                  </div>
                  <div className="lg:col-span-4 space-y-4">
                    <div className="h-44 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
                    <div className="h-52 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
                  </div>
                </div>
              </div>
            ) : workspaceLoadError || !workspace ? (
              <div
                role="alert"
                className="max-w-md mx-auto my-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 text-center space-y-4 shadow-sm"
              >
                <div className="mx-auto w-11 h-11 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-300 flex items-center justify-center">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Could not load study workspace
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {workspaceLoadError || 'Workspace data was unavailable.'}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => loadWorkspace()}
                    className="flex-1 btn-accent px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex-1 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Clean 4-Card Study & Progress Hub Navigator */}
                {activeSection === 'study' && !zenMode && (
                  <div className="no-print space-y-3">
                    <div
                      role="tablist"
                      aria-label={lang === 'hi' ? 'अध्ययन व प्रगति हब' : 'Study and Progress hubs'}
                      className="grid grid-cols-2 lg:grid-cols-4 gap-3"
                    >
                      {(
                        [
                          {
                            id: 'progress' as StudyHubId,
                            title: lang === 'hi' ? 'प्रगति व सारांश' : 'Progress',
                            metric: `${studyHubStats.weeklyHours}h · ${studyHubStats.weeklyPct}%`,
                            desc:
                              lang === 'hi'
                                ? 'साप्ताहिक रिपोर्ट, कमजोर विषय व घंटे'
                                : 'Weekly summary, weak subject & targets',
                            Icon: BarChart3,
                          },
                          {
                            id: 'tests' as StudyHubId,
                            title: lang === 'hi' ? 'टेस्ट व PYQ' : 'Tests & PYQs',
                            metric: `${studyHubStats.pyqDone}/${studyHubStats.pyqTotal} · ${studyHubStats.mocksCount} mocks`,
                            desc:
                              lang === 'hi'
                                ? 'PYQ शिफ्ट चेकलिस्ट, PDF व मॉक स्कोर'
                                : 'PYQ checklist, PDFs & mock scores',
                            Icon: ClipboardCheck,
                          },
                          {
                            id: 'subjects' as StudyHubId,
                            title: lang === 'hi' ? 'विषय व GK' : 'Subjects & GK',
                            metric: `${studyHubStats.gkDone}/${studyHubStats.gkTotal} GK · ${studyHubStats.examsCount} exams`,
                            desc:
                              lang === 'hi'
                                ? '30-दिन GK प्लान, सिलेबस व परीक्षा तिथि'
                                : '30-day GK plan, syllabus & exam dates',
                            Icon: BookOpen,
                          },
                          {
                            id: 'practice' as StudyHubId,
                            title: lang === 'hi' ? 'अभ्यास व नोट्स' : 'Practice & Notes',
                            metric: `${studyHubStats.cardsCount} cards · ${studyHubStats.mistakesCount} rules`,
                            desc: isStenoEnabled
                              ? lang === 'hi'
                                ? 'फ्लैशकार्ड, मिस्टेक बुक व स्टेनो स्टूडियो'
                                : 'Flashcards, mistake log & steno studio'
                              : lang === 'hi'
                              ? 'फ्लैशकार्ड व मिस्टेक नोटबुक'
                              : 'Flashcards & mistake notebook',
                            Icon: Layers,
                          },
                        ] as const
                      ).map(({ id, title, metric, desc, Icon }) => {
                        const active = studyHub === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setStudyHub(id)}
                            className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                              active
                                ? 'accent-soft-bg accent-ring'
                                : 'bg-white dark:bg-[#0f1623] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5 truncate">
                                <Icon className={`w-4 h-4 shrink-0 ${active ? 'accent-text' : 'text-slate-400'}`} />
                                <span className="truncate">{title}</span>
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs font-mono font-semibold tabular-nums accent-text truncate">
                              {metric}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                              {desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {/* Clean 2-Tool Switcher inside Tests, Subjects, or Practice */}
                    {studyHub === 'tests' && (
                      <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setTestsTool('pyq')}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            testsTool === 'pyq'
                              ? 'btn-accent'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {lang === 'hi' ? 'PYQ शिफ्ट चेकलिस्ट व PDF' : 'PYQ Shift Checklist & PDF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTestsTool('mocks')}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            testsTool === 'mocks'
                              ? 'btn-accent'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {lang === 'hi' ? 'मॉक स्कोर ट्रैकर' : 'Mock Score Tracker'}
                        </button>
                      </div>
                    )}

                    {studyHub === 'subjects' && (
                      <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setSubjectsTool('gk')}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            subjectsTool === 'gk'
                              ? 'btn-accent'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {lang === 'hi' ? '30-दिवसीय GK चेकलिस्ट' : '30-Day GK Checklist'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubjectsTool('exams')}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            subjectsTool === 'exams'
                              ? 'btn-accent'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {lang === 'hi' ? 'परीक्षा व सिलेबस' : 'Exams & Syllabus'}
                        </button>
                      </div>
                    )}

                    {studyHub === 'practice' && isStenoEnabled && (
                      <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setPracticeTool('revision')}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            practiceTool === 'revision'
                              ? 'btn-accent'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {lang === 'hi' ? 'फ्लैशकार्ड व मिस्टेक बुक' : 'Flashcards & Mistakes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPracticeTool('mains')}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            practiceTool === 'mains'
                              ? 'btn-accent'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {lang === 'hi' ? 'स्टेनो व मेन्स स्टूडियो' : 'Steno & Mains Studio'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Clean Segmented Sub-Tab Bar inside Routines */}
                {activeSubTabs.length > 0 && !zenMode && (
                  <div
                    role="tablist"
                    aria-label={`${sectionLabels[activeSection]} views`}
                    className="no-print inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white/90 dark:bg-[#0f1623]/90 border border-slate-200/90 dark:border-slate-800 shadow-xs"
                  >
                    {activeSubTabs.map((sub) => {
                      const selected = activeSubTabValue === sub.id;
                      return (
                        <button
                          key={sub.id}
                          role="tab"
                          type="button"
                          aria-selected={selected}
                          onClick={() => handleSelectSubTab(sub.id)}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            selected
                              ? 'btn-accent shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          {sub.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <motion.div
                  key={viewAnimationKey}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                >
                  <Suspense fallback={<ViewSkeleton />}>
                      {/* SECTION 1: TODAY */}
                      {activeSection === 'today' && (
                        <DailyScheduleView
                          selectedDate={selectedDate}
                          todayDate={getTodayISO()}
                          userName={user.name}
                          tasks={workspace.tasks}
                          allTasks={workspace.tasks}
                          gkProgress={workspace.gkProgress}
                          masterSlots={workspace.masterSlots}
                          reflection={currentReflection}
                          isFrozenDay={(extras.frozenDates || []).includes(selectedDate)}
                          onCreateTask={async (payload) => {
                            const res = await workspaceApi.createTask(payload);
                            setWorkspace(res.workspace);
                          }}
                          onUpdateTask={handleUpdateTaskWithAutoTick}
                          onDeleteTask={async (id) => {
                            const prev = workspace;
                            setWorkspace((curr) =>
                              curr
                                ? { ...curr, tasks: curr.tasks.filter((t) => t.id !== id) }
                                : curr
                            );
                            try {
                              const res = await workspaceApi.deleteTask(id);
                              setWorkspace(res.workspace);
                            } catch (err) {
                              setWorkspace(prev);
                              showApiError(err, 'Failed to delete task.');
                            }
                          }}
                          onAdjustTask={async (id, payload) => {
                            const res = await workspaceApi.adjustTask(id, payload);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return res.summary;
                          }}
                          onAdjustDayRoutine={async (payload) => {
                            const res = await workspaceApi.adjustDayRoutine(payload);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return {
                              summary: res.summary,
                              targetDate: res.targetDate,
                              movedCount: res.movedCount,
                            };
                          }}
                          onSelectDate={setSelectedDate}
                          onSwapTaskOrder={async (sourceId, targetId) => {
                            await runSafe(async () => {
                              const res = await workspaceApi.swapTaskOrder(sourceId, targetId);
                              setWorkspace(res.workspace);
                            }, 'Failed to reorder slots.');
                          }}
                          onSaveReflection={async (payload) => {
                            const res = await workspaceApi.saveReflection(payload);
                            setWorkspace(res.workspace);
                          }}
                          onToggleFreezeDay={handleToggleFreezeDay}
                          onGenerateDay={async () => {
                            await runSafe(async () => {
                              const res = await workspaceApi.generateDayFromRoutine(selectedDate, true);
                              setWorkspace(res.workspace);
                            }, 'Failed to generate daily schedule.');
                          }}
                          onNavigatePresets={() => {
                            setActiveSection('routines');
                            setRoutinesSubTab('cases');
                          }}
                          onNavigateMockAudit={() => {
                            setActiveSection('study');
                            openStudySubTab('mocks');
                          }}
                          onOpenMiniClock={(seconds, running) => {
                            setMiniClockInitial(seconds);
                            setMiniClockSec(seconds);
                            setMiniClockRunning(running);
                            setMiniClockOpen(true);
                          }}
                          showStenoTools={isStenoEnabled}
                          pomodoroAutoComplete={extras.pomodoroAutoComplete !== false}
                          onTogglePomodoroAutoComplete={async (val) => {
                            await handleUpdateExtras({ pomodoroAutoComplete: val });
                          }}
                          onClockFinishedAutoLog={handleClockFinishedAutoLog}
                          canUndoShift={canUndoShift}
                          holidayForDate={holidayForDate}
                          taperStatus={taperStatus}
                          taperBedtime={extras.taperBedtime || '22:30'}
                          onEmergencyDay={handleEmergencyDay}
                          onUndoShift={handleUndoShift}
                          onRedistributeHoliday={handleRedistributeHoliday}
                          goalPlans={extras.goalPlans || []}
                          holidayDates={extras.holidayDates || []}
                          onCreateGoalRange={async (payload) => {
                            const res = await workspaceApi.createGoalRangePlan(payload);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return res.summary;
                          }}
                          onCreateGoalRangeBatch={async (goals) => {
                            const res = await workspaceApi.createGoalRangeBatch(goals);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return res.summary;
                          }}
                          onRebalanceGoalRange={async (planId, fromDate) => {
                            const res = await workspaceApi.rebalanceGoalRangePlan(planId, fromDate);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return res.summary;
                          }}
                          onDeleteGoalRange={async (planId, removePending) => {
                            const res = await workspaceApi.deleteGoalRangePlan(planId, removePending);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                          }}
                          dailyStartTime={extras.dailyStartTimes?.[selectedDate] || ''}
                          onLogStartTime={async () => {
                            const now = new Date();
                            const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
                              now.getMinutes()
                            ).padStart(2, '0')}`;
                            const nextStarts = {
                              ...(latestExtrasRef.current.dailyStartTimes || {}),
                              [selectedDate]: hhmm,
                            };
                            await handleUpdateExtras({ dailyStartTimes: nextStarts });
                          }}
                          onCarryUnfinished={async (payload) => {
                            const res = await workspaceApi.carryUnfinishedTasks(payload);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return {
                              summary: res.summary,
                              targetDate: res.targetDate,
                              movedCount: res.movedCount,
                            };
                          }}
                          autoCarryOverdue={extras.autoCarryOverdue !== false}
                          onToggleAutoCarryOverdue={async (val) => {
                            await handleUpdateExtras({ autoCarryOverdue: val });
                          }}
                          onQuickLogResult={async (task, result) => {
                            const cur = latestExtrasRef.current;
                            if (result.kind === 'mock') {
                              const tpl = getMockExamTemplate(cur.mockTemplateId || 'ssc-steno');
                              const total = Number(
                                (result.eng + result.reas + result.gk).toFixed(2)
                              );
                              const existingLogs = cur.mockLogs || [];
                              const entry: TestbookMockEntry = {
                                id: `mock-${Date.now()}`,
                                date: task.date || getTodayISO(),
                                title:
                                  task.taskName.trim().slice(0, 60) ||
                                  `${tpl.shortLabel} #${existingLogs.length + 1}`,
                                templateId: tpl.id,
                                totalMax: tpl.totalMax,
                                eng: result.eng,
                                reas: result.reas,
                                gk: result.gk,
                                total,
                                percentile: 0,
                                wrongCount: 0,
                                guessedCount: 0,
                                negativePerWrong: tpl.negativePerWrong,
                                mistakes: {
                                  silly: 0,
                                  timePressure: 0,
                                  blindGuess: 0,
                                  conceptGap: 0,
                                },
                                weakTopics: [],
                                testUrl: normalizeSafeUrl(task.refLink || '') || TESTBOOK_URL,
                              };
                              await handleUpdateExtras({ mockLogs: [...existingLogs, entry] });
                              const msg = `Logged mock score ${total}/${tpl.totalMax} to Mock Tracker.`;
                              setAlarmToast(msg);
                              window.setTimeout(
                                () => setAlarmToast((prev) => (prev === msg ? null : prev)),
                                4000
                              );
                              return msg;
                            }
                            const existingRp = cur.rpSkillLogs || [];
                            const rpEntry: RpSkillLogEntry = {
                              id: `rp-${Date.now()}`,
                              date: task.date || getTodayISO(),
                              wpm: result.wpm,
                              errorPct: result.errorPct,
                              passageType: task.taskName.trim().slice(0, 50) || 'Skill Drill',
                              notes: 'Auto-logged from Today',
                            };
                            await handleUpdateExtras({ rpSkillLogs: [...existingRp, rpEntry] });
                            const msg = `Logged ${result.wpm} WPM (${result.errorPct}% err) to Skill Tracker.`;
                            setAlarmToast(msg);
                            window.setTimeout(
                              () => setAlarmToast((prev) => (prev === msg ? null : prev)),
                              4000
                            );
                            return msg;
                          }}
                          examDayMode={computeExamDayMode(workspace.exams, getTodayISO())}
                          examBagChecklist={(() => {
                            const mode = computeExamDayMode(workspace.exams, getTodayISO());
                            return (
                              extras.examBagChecklists?.[mode.examId || 'default'] || {}
                            );
                          })()}
                          onToggleExamBagItem={async (itemKey) => {
                            const mode = computeExamDayMode(workspace.exams, getTodayISO());
                            const bagKey = mode.examId || 'default';
                            const allBags = latestExtrasRef.current.examBagChecklists || {};
                            const curBag = allBags[bagKey] || {};
                            await handleUpdateExtras({
                              examBagChecklists: {
                                ...allBags,
                                [bagKey]: {
                                  ...curBag,
                                  [itemKey]: !curBag[itemKey],
                                },
                              },
                            });
                          }}
                          weeklySummary={computeWeeklySummary(
                            workspace.tasks,
                            extras,
                            getTodayISO()
                          )}
                          onNavigateAnalytics={() => {
                            setActiveSection('study');
                            openStudySubTab('analytics');
                          }}
                          stenoAttendance={extras.stenoAttendance || []}
                          pyqProgress={extras.pyqProgress || {}}
                          onLogStenoAttendance={async (date, status, topic) => {
                            const existing = Array.isArray(latestExtrasRef.current.stenoAttendance)
                              ? latestExtrasRef.current.stenoAttendance
                              : [];
                            const next = existing.filter((e) => e.date !== date);
                            next.push({
                              date,
                              status,
                              topic: (topic || '').trim().slice(0, 120) || undefined,
                              updatedAt: new Date().toISOString(),
                            });
                            next.sort((a, b) => a.date.localeCompare(b.date));
                            await handleUpdateExtras({ stenoAttendance: next });
                          }}
                          examForms={extras.examForms || []}
                          pinnedExamTitle={workspace.pinnedExamTitle}
                          preferredExamShift={extras.preferredExamShift || 'morning'}
                          examShiftStart={extras.examShiftStart || '09:00'}
                          examShiftEnd={extras.examShiftEnd || '11:00'}
                          onUpdateExamShift={async (patch) => {
                            await handleUpdateExtras(patch);
                          }}
                          onNavigateExams={() => {
                            setActiveSection('study');
                            openStudySubTab('exams');
                          }}
                        />
                      )}

                      {/* SECTION 2: DEDICATED TASKS & GOALS HUB */}
                      {activeSection === 'tasks' && (
                        <TasksGoalsHubView
                          selectedDate={selectedDate}
                          todayDate={getTodayISO()}
                          tasks={workspace.tasks}
                          masterSlots={workspace.masterSlots}
                          goalPlans={extras.goalPlans || []}
                          holidayDates={extras.holidayDates || []}
                          onCreateTask={async (payload) => {
                            const res = await workspaceApi.createTask(payload);
                            setWorkspace(res.workspace);
                          }}
                          onUpdateTask={handleUpdateTaskWithAutoTick}
                          onDeleteTask={async (id) => {
                            const prev = workspace;
                            setWorkspace((curr) =>
                              curr
                                ? { ...curr, tasks: curr.tasks.filter((t) => t.id !== id) }
                                : curr
                            );
                            try {
                              const res = await workspaceApi.deleteTask(id);
                              setWorkspace(res.workspace);
                            } catch (err) {
                              setWorkspace(prev);
                              showApiError(err, 'Failed to delete task.');
                            }
                          }}
                          onSmartPush={async (id, targetDate) => {
                            const res = await workspaceApi.smartPushTask(id, targetDate);
                            setWorkspace(res.workspace);
                          }}
                          onCreateGoalRange={async (payload) => {
                            const res = await workspaceApi.createGoalRangePlan(payload);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return res.summary;
                          }}
                          onCreateGoalRangeBatch={async (goals) => {
                            const res = await workspaceApi.createGoalRangeBatch(goals);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return res.summary;
                          }}
                          onRebalanceGoalRange={async (planId, fromDate) => {
                            const res = await workspaceApi.rebalanceGoalRangePlan(planId, fromDate);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return res.summary;
                          }}
                          onDeleteGoalRange={async (planId, removePending) => {
                            const res = await workspaceApi.deleteGoalRangePlan(planId, removePending);
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                          }}
                          onJumpToDate={(date) => {
                            setSelectedDate(date);
                            setActiveSection('today');
                          }}
                        />
                      )}

                      {/* SECTION 2: ROUTINES */}
                      {activeSection === 'routines' && routinesSubTab === 'cases' && (
                        <PdfRoutinesView
                          activePresetId={workspace.activePresetId}
                          selectedDate={selectedDate}
                          savedCaseRoutines={extras.savedCaseRoutines || {}}
                          chronotype={extras.chronotype || 'early-bird'}
                          customCases={extras.customCases || []}
                          masterSlotsCount={workspace.masterSlots.length}
                          onApplyPreset={async (caseId, includeBreaks, resetToDefault) => {
                            const res = await workspaceApi.applyPdfPreset(
                              caseId,
                              selectedDate,
                              includeBreaks,
                              resetToDefault
                            );
                            setWorkspace(res.workspace);
                            setCanUndoShift(true);
                            return {
                              appliedSlots: res.appliedSlots,
                              preservedCompletedToday: res.preservedCompletedToday,
                              restoredSavedRoutine: res.restoredSavedRoutine,
                            };
                          }}
                          onFlipChronotype={handleFlipChronotype}
                          onCreateCustomCase={async (payload) => {
                            const res = await workspaceApi.createCustomCase(payload);
                            setWorkspace(res.workspace);
                            return res.customCase;
                          }}
                          onDeleteCustomCase={async (caseId) => {
                            const res = await workspaceApi.deleteCustomCase(caseId);
                            setWorkspace(res.workspace);
                          }}
                        />
                      )}

                      {activeSection === 'routines' && routinesSubTab === 'master' && (
                        <MasterRoutineView
                          slots={workspace.masterSlots}
                          chronotype={extras.chronotype || 'early-bird'}
                          sharedRoutineCode={extras.sharedRoutineCode || ''}
                          onAddSlot={async (payload) => {
                            const res = await workspaceApi.addMasterSlot(payload);
                            setWorkspace(res.workspace);
                          }}
                          onDeleteSlot={async (id) => {
                            const prev = workspace;
                            setWorkspace((curr) =>
                              curr
                                ? {
                                    ...curr,
                                    masterSlots: curr.masterSlots.filter((s) => s.id !== id),
                                  }
                                : curr
                            );
                            try {
                              const res = await workspaceApi.deleteMasterSlot(id);
                              setWorkspace(res.workspace);
                            } catch (err) {
                              setWorkspace(prev);
                              showApiError(err, 'Failed to delete master routine slot.');
                            }
                          }}
                          onOpenPresets={() => setRoutinesSubTab('cases')}
                          onFlipChronotype={handleFlipChronotype}
                          onPublishShare={handlePublishShareRoutine}
                        />
                      )}

                      {/* SECTION 3: STUDY & PRACTICE */}
                      {activeSection === 'study' && studySubTab === 'pyq' && (
                        <PyqTrackerView
                          extras={extras}
                          selectedDate={selectedDate}
                          onUpdateExtras={handleUpdateExtras}
                          onScheduleTask={async (payload) => {
                            const res = await workspaceApi.createTask(payload);
                            setWorkspace(res.workspace);
                          }}
                        />
                      )}

                      {activeSection === 'study' && studySubTab === 'gk' && (
                        <GkChecklistView
                          progress={workspace.gkProgress}
                          selectedDate={selectedDate}
                          onToggleDay={async (day, patch) => {
                            const prev = workspace;
                            setWorkspace((curr) => {
                              if (!curr) return curr;
                              const currentDay = curr.gkProgress[day] || {
                                done: false,
                                revised: false,
                              };
                              return {
                                ...curr,
                                gkProgress: {
                                  ...curr.gkProgress,
                                  [day]: { ...currentDay, ...patch },
                                },
                              };
                            });
                            try {
                              const res = await workspaceApi.updateGkDay(day, patch);
                              setWorkspace(res.workspace);
                            } catch (err) {
                              setWorkspace(prev);
                              showApiError(err, 'Failed to update GK progress.');
                            }
                          }}
                          onScheduleGkDay={async (dayNum, topicSummary) => {
                            const res = await workspaceApi.createTask({
                              date: selectedDate,
                              startTime: '12:00',
                              endTime: '13:00',
                              autoSlot: true,
                              subject: '30-Day GK',
                              taskName: topicSummary,
                              priority: 'Q1',
                              status: 'Pending',
                              linkedTracker: {
                                kind: 'gk-day',
                                id: String(dayNum),
                                label: `30-Day GK Day ${String(dayNum).padStart(2, '0')}`,
                              },
                            });
                            setWorkspace(res.workspace);
                          }}
                        />
                      )}

                      {activeSection === 'study' && studySubTab === 'mocks' && (
                        <MockAuditView
                          extras={extras}
                          todayDate={selectedDate}
                          showStenoTools={isStenoEnabled}
                          onUpdateExtras={handleUpdateExtras}
                          onApplyRecommendedCase={async (caseId) => {
                            const res = await workspaceApi.applyPdfPreset(
                              caseId,
                              selectedDate,
                              false
                            );
                            setWorkspace(res.workspace);
                            setActiveSection('today');
                          }}
                          onScheduleTask={async (task) => {
                            const res = await workspaceApi.createTask(task);
                            setWorkspace(res.workspace);
                          }}
                          onOpenRevisionVault={() => {
                            setRevisionSubTab('vault');
                            openStudySubTab('revision');
                          }}
                        />
                      )}

                      {activeSection === 'study' && studySubTab === 'revision' && (
                        <RevisionDeckView
                          flashcards={workspace.flashcards}
                          snippets={extras.wrongSnippets || []}
                          todayDate={getTodayISO()}
                          activeSubTab={revisionSubTab}
                          onChangeSubTab={setRevisionSubTab}
                          onAddFlashcard={async (payload) => {
                            const res = await workspaceApi.addFlashcard(payload);
                            setWorkspace(res.workspace);
                          }}
                          onReviewFlashcard={async (id, quality) => {
                            await runSafe(async () => {
                              const res = await workspaceApi.reviewFlashcard(
                                id,
                                quality,
                                getTodayISO()
                              );
                              setWorkspace(res.workspace);
                            }, 'Failed to record flashcard review.');
                          }}
                          onBulkImportFlashcards={async (cards) => {
                            const res = await workspaceApi.bulkImportFlashcards(cards);
                            setWorkspace(res.workspace);
                            return res.added;
                          }}
                          onDeleteFlashcard={async (id) => {
                            const prev = workspace;
                            setWorkspace((curr) =>
                              curr
                                ? {
                                    ...curr,
                                    flashcards: curr.flashcards.filter((f) => f.id !== id),
                                  }
                                : curr
                            );
                            try {
                              const res = await workspaceApi.deleteFlashcard(id);
                              setWorkspace(res.workspace);
                            } catch (err) {
                              setWorkspace(prev);
                              showApiError(err, 'Failed to delete flashcard.');
                            }
                          }}
                          onUpdateSnippets={async (wrongSnippets) => {
                            await handleUpdateExtras({ wrongSnippets });
                          }}
                        />
                      )}

                      {activeSection === 'study' && studySubTab === 'mains' && isStenoEnabled && (
                        <MainsStudioView
                          extras={extras}
                          todayDate={selectedDate}
                          groups={userGroups}
                          onUpdateExtras={handleUpdateExtras}
                          onAddFlashcard={async (question, answer, subject) => {
                            const res = await workspaceApi.addFlashcard({
                              question,
                              answer,
                              subject,
                            });
                            setWorkspace(res.workspace);
                          }}
                          onShareToGroup={async (groupId, text) => {
                            await groupsApi.postMessage(groupId, text);
                          }}
                        />
                      )}

                      {activeSection === 'study' && studySubTab === 'analytics' && (
                        <AnalyticsView
                          tasks={workspace.tasks}
                          reflections={workspace.reflections}
                          todayDate={getTodayISO()}
                          extras={extras}
                          onUpdateExtras={handleUpdateExtras}
                          onQuickAddFocusSlot={async (subject, taskName) => {
                            const res = await workspaceApi.createTask({
                              date: getTodayISO(),
                              startTime: '17:00',
                              endTime: '17:30',
                              autoSlot: true,
                              subject,
                              taskName,
                              priority: 'Q1',
                              status: 'Pending',
                            });
                            setWorkspace(res.workspace);
                          }}
                        />
                      )}

                      {activeSection === 'study' && studySubTab === 'exams' && (
                        <ExamsView
                          exams={workspace.exams}
                          milestones={workspace.milestones}
                          pinnedExamTitle={workspace.pinnedExamTitle}
                          examForms={extras.examForms || []}
                          examBagChecklists={extras.examBagChecklists || {}}
                          todayDate={getTodayISO()}
                          holidayDates={extras.holidayDates || []}
                          taperModeOverride={Boolean(extras.taperModeOverride)}
                          taperBedtime={extras.taperBedtime || '22:30'}
                          syllabusTrackId={
                            extras.mockTemplateId || (isStenoEnabled ? 'ssc-steno' : 'ssc-cgl')
                          }
                          syllabusProgress={extras.syllabusProgress || {}}
                          syllabusCustomTopics={extras.syllabusCustomTopics || []}
                          onChangeSyllabusTrack={async (trackId: MockExamTemplateId) => {
                            await handleUpdateExtras({ mockTemplateId: trackId });
                          }}
                          onToggleSyllabusTopic={async (topicId) => {
                            const cur = latestExtrasRef.current.syllabusProgress || {};
                            await handleUpdateExtras({
                              syllabusProgress: { ...cur, [topicId]: !cur[topicId] },
                            });
                          }}
                          onAddCustomSyllabusTopic={async (subject, topic) => {
                            const cur = latestExtrasRef.current.syllabusCustomTopics || [];
                            const trackId: MockExamTemplateId =
                              latestExtrasRef.current.mockTemplateId ||
                              (isStenoEnabled ? 'ssc-steno' : 'ssc-cgl');
                            await handleUpdateExtras({
                              syllabusCustomTopics: [
                                ...cur,
                                { id: `custom-${Date.now()}`, trackId, subject, topic },
                              ],
                            });
                          }}
                          onDeleteCustomSyllabusTopic={async (id) => {
                            const cur = latestExtrasRef.current.syllabusCustomTopics || [];
                            await handleUpdateExtras({
                              syllabusCustomTopics: cur.filter((c) => c.id !== id),
                            });
                          }}
                          onScheduleSyllabusTopic={async (subject, topic, topicId) => {
                            const res = await workspaceApi.createTask({
                              date: selectedDate,
                              startTime: '09:00',
                              endTime: '10:00',
                              autoSlot: true,
                              subject,
                              taskName: topic,
                              priority: 'Q1',
                              status: 'Pending',
                              linkedTracker: topicId
                                ? { kind: 'syllabus', id: topicId, label: topic }
                                : undefined,
                            });
                            setWorkspace(res.workspace);
                          }}
                          onUpdateHolidays={async (holidayDates) => {
                            await handleUpdateExtras({ holidayDates });
                          }}
                          onRedistributeHoliday={handleRedistributeHoliday}
                          onUpdateTaperSettings={async (patch) => {
                            await handleUpdateExtras(patch);
                          }}
                          onUpdateExamForms={async (examForms) => {
                            await handleUpdateExtras({ examForms });
                          }}
                          onUpdateExamBagChecklists={async (examBagChecklists) => {
                            await handleUpdateExtras({ examBagChecklists });
                          }}
                          onAddExam={async (payload) => {
                            const res = await workspaceApi.addExam(payload);
                            setWorkspace(res.workspace);
                          }}
                          onDeleteExam={async (id) => {
                            await runSafe(async () => {
                              const res = await workspaceApi.deleteExam(id);
                              setWorkspace(res.workspace);
                            }, 'Failed to delete exam.');
                          }}
                          onPinExam={async (title) => {
                            await runSafe(async () => {
                              const res = await workspaceApi.pinExam(title);
                              setWorkspace(res.workspace);
                            }, 'Failed to pin exam.');
                          }}
                          onAddMilestone={async (payload) => {
                            const res = await workspaceApi.addMilestone(payload);
                            setWorkspace(res.workspace);
                          }}
                          onUpdateMilestone={async (id, status) => {
                            await runSafe(async () => {
                              const res = await workspaceApi.updateMilestone(id, status);
                              setWorkspace(res.workspace);
                            }, 'Failed to update milestone.');
                          }}
                          onDeleteMilestone={async (id) => {
                            await runSafe(async () => {
                              const res = await workspaceApi.deleteMilestone(id);
                              setWorkspace(res.workspace);
                            }, 'Failed to delete milestone.');
                          }}
                        />
                      )}

                      {/* SECTION 5: STUDY GROUPS */}
                      {activeSection === 'groups' && (
                        <StudyGroupsView
                          user={user}
                          selectedDate={selectedDate}
                          userMasterSlots={workspace.masterSlots}
                          userTodayTasks={workspace.tasks.filter((t) => t.date === selectedDate)}
                          importedSlotSignatures={extras.importedSlotSignatures || {}}
                          initialInviteCode={pendingInviteCode}
                          partnerByGroup={extras.partnerByGroup || {}}
                          onSelectPartner={async (groupId, partnerId) => {
                            const nextMap = { ...(extras.partnerByGroup || {}) };
                            if (!partnerId) delete nextMap[groupId];
                            else nextMap[groupId] = partnerId;
                            await handleUpdateExtras({ partnerByGroup: nextMap });
                          }}
                          onWorkspaceUpdated={(ws) => setWorkspace(ws)}
                          onGroupsChanged={handleGroupsChanged}
                        />
                      )}
                  </Suspense>
                </motion.div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Persistent Floating Mini-Clock */}
      {miniClockOpen && (
        <div className="no-print fixed bottom-4 right-4 z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur shadow-2xl px-4 py-3 flex items-center gap-3">
          <span className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
            {String(Math.floor(miniClockSec / 60)).padStart(2, '0')}:
            {String(miniClockSec % 60).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => setMiniClockRunning((r) => !r)}
            className="btn-accent p-1.5 rounded-lg cursor-pointer"
            title={miniClockRunning ? 'Pause' : 'Start'}
            aria-label={miniClockRunning ? 'Pause timer' : 'Start timer'}
          >
            {miniClockRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setMiniClockRunning(false);
              setMiniClockSec(30 * 60);
            }}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Reset 30m"
            aria-label="Reset timer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMiniClockOpen(false)}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            title="Close mini-clock"
            aria-label="Close mini-clock"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Command Palette (Ctrl+K) */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        darkMode={darkMode}
        ambientMode={ambientMode}
        zenMode={zenMode}
        lang={lang}
        eyeBreakEnabled={eyeBreakEnabled}
        onToggleDark={handleToggleDarkMode}
        onToggleZen={() => setZenMode((z) => !z)}
        onToggleLang={handleToggleLang}
        onToggleEyeBreak={handleToggleEyeBreak}
        onSetAmbient={handleSetAmbient}
        onNavigate={handlePaletteNavigate}
        customDriveUrl={extras.customDriveUrl}
        showStenoTools={isStenoEnabled}
      />

      {sharedRoutineModal}

      {/* Keyboard Shortcuts Modal (?) */}
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {/* Quick Scratchpad Drawer */}
      <AnimatePresence>
        {scratchpadOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Quick Scratchpad"
            className="fixed inset-0 z-50 flex justify-end"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-slate-950/40"
              onClick={() => setScratchpadOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: 320 }}
              animate={{ x: 0 }}
              exit={{ x: 320 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-80 max-w-[90vw] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full p-5 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Quick Notes</h2>
                <button
                  type="button"
                  onClick={() => setScratchpadOpen(false)}
                  aria-label="Close scratchpad"
                  className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <textarea
                value={scratchpadDraft}
                onChange={(e) => handleScratchpadChange(e.target.value)}
                placeholder="Quick notes, outlines, or formulas..."
                className="flex-1 w-full p-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
