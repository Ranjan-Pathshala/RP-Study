import { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Moon,
  Search,
  Sun,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { AmbientSoundMode } from '../utils/audioStudio';
import { normalizeSafeUrl } from '../utils/routineEngine';
import { OFFICIAL_PORTALS } from '../utils/studyToolkit';

export interface CommandPaletteAction {
  id: string;
  label: string;
  category: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  darkMode: boolean;
  ambientMode: AmbientSoundMode;
  zenMode?: boolean;
  lang?: 'en' | 'hi';
  eyeBreakEnabled?: boolean;
  onToggleDark: () => void;
  onToggleZen?: () => void;
  onToggleLang?: () => void;
  onToggleEyeBreak?: () => void;
  onSetAmbient: (mode: AmbientSoundMode) => void;
  onNavigate: (tab: string) => void;
  customDriveUrl?: string;
  showStenoTools?: boolean;
}

export default function CommandPalette({
  open,
  onClose,
  darkMode,
  ambientMode,
  zenMode = false,
  lang = 'en',
  eyeBreakEnabled = false,
  onToggleDark,
  onToggleZen,
  onToggleLang,
  onToggleEyeBreak,
  onSetAmbient,
  onNavigate,
  customDriveUrl,
  showStenoTools = true,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const list: CommandPaletteAction[] = [
      { id: 'nav-today', label: 'Today · Focus Schedule & Clock', category: 'Navigate', onSelect: () => onNavigate('today') },
      { id: 'nav-tasks', label: 'Tasks & Goals · Add, Goal Auto-Fit & Search All', category: 'Navigate', onSelect: () => onNavigate('tasksGoals') },
      { id: 'nav-pdf', label: 'Routines · Routine Cases (4 PDF + Custom)', category: 'Navigate', onSelect: () => onNavigate('pdfCases') },
      { id: 'nav-master', label: 'Routines · Weekly Master Grid & Share', category: 'Navigate', onSelect: () => onNavigate('master') },
      { id: 'nav-pyq', label: 'Study · SSC Master PYQ Test Tracker & Testbook Guide', category: 'Navigate', onSelect: () => onNavigate('pyqTests') },
      { id: 'nav-gk', label: 'Study · 30-Day High-Yield GK Checklist', category: 'Navigate', onSelect: () => onNavigate('gk30') },
      {
        id: 'nav-mock',
        label: showStenoTools ? 'Study · Mocks & RP Skill Tracker' : 'Study · Mocks & Scores',
        category: 'Navigate',
        onSelect: () => onNavigate('mockAudit'),
      },
      { id: 'nav-flashcards', label: 'Study · Revision Deck & Rule Vault', category: 'Navigate', onSelect: () => onNavigate('flashcards') },
      ...(showStenoTools
        ? [{ id: 'nav-mains', label: 'Study · Mains & Steno Studio', category: 'Navigate', onSelect: () => onNavigate('mains') }]
        : []),
      { id: 'nav-analytics', label: 'Study & Progress · Analytics & Streaks', category: 'Navigate', onSelect: () => onNavigate('analytics') },
      { id: 'nav-exams', label: 'Study & Progress · Exams, Forms & Syllabus', category: 'Navigate', onSelect: () => onNavigate('exams') },
      { id: 'nav-groups', label: 'Study Groups & Partial Routine Share', category: 'Navigate', onSelect: () => onNavigate('groups') },
      { id: 'nav-scratch', label: 'Open Quick Notes', category: 'Navigate', onSelect: () => onNavigate('scratchpad') },
      { id: 'act-theme', label: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode', category: 'Action', onSelect: onToggleDark },
      ...(onToggleZen
        ? [{ id: 'act-zen', label: zenMode ? 'Exit Zen Focus Mode' : 'Enter Zen Focus Mode', category: 'Action', onSelect: onToggleZen }]
        : []),
      ...(onToggleLang
        ? [{ id: 'act-lang', label: lang === 'en' ? 'Switch Interface to Hindi (हिंदी)' : 'Switch Interface to English (EN)', category: 'Action', onSelect: onToggleLang }]
        : []),
      ...(onToggleEyeBreak
        ? [{ id: 'act-eye', label: eyeBreakEnabled ? 'Disable 20-20-20 Eye Break' : 'Enable 20-20-20 Eye Break (45m)', category: 'Action', onSelect: onToggleEyeBreak }]
        : []),
      { id: 'snd-off', label: 'Focus Audio: Off', category: 'Focus Audio', onSelect: () => onSetAmbient('off') },
      { id: 'snd-brown', label: 'Focus Audio: Brown Noise', category: 'Focus Audio', onSelect: () => onSetAmbient('brown') },
      { id: 'snd-rain', label: 'Focus Audio: Soft Rain', category: 'Focus Audio', onSelect: () => onSetAmbient('rain') },
      { id: 'snd-lib', label: 'Focus Audio: Library Hum', category: 'Focus Audio', onSelect: () => onSetAmbient('library') },
    ];

    for (const p of OFFICIAL_PORTALS) {
      if (!showStenoTools && p.name === 'RP Skill Portal') continue;
      list.push({
        id: `ext-${p.name}`,
        label: `Open ${p.name}`,
        category: 'External Portal',
        onSelect: () => {
          const a = document.createElement('a');
          a.href = p.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.click();
        },
      });
    }

    const safeDriveUrl = customDriveUrl ? normalizeSafeUrl(customDriveUrl) : null;
    if (safeDriveUrl) {
      list.push({
        id: 'ext-drive',
        label: 'Open My Google Drive Notes',
        category: 'External Portal',
        onSelect: () => {
          const a = document.createElement('a');
          a.href = safeDriveUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.click();
        },
      });
    }
    return list;
  }, [
    darkMode,
    zenMode,
    lang,
    eyeBreakEnabled,
    onToggleDark,
    onToggleZen,
    onToggleLang,
    onToggleEyeBreak,
    onSetAmbient,
    onNavigate,
    customDriveUrl,
    showStenoTools,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)
    );
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-start justify-center pt-16 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && filtered[0]) {
                filtered[0].onSelect();
                onClose();
              }
            }}
            placeholder="Jump to any section, portal, sound, or action..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {filtered.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-400">No matching commands.</div>
          )}
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                item.onSelect();
                onClose();
              }}
              className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
            >
              <span className="text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-2">
                {item.category === 'Focus Audio' && <Volume2 className="w-3.5 h-3.5 accent-text" />}
                {item.category === 'External Portal' && (
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                )}
                {item.id === 'act-theme' &&
                  (darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />)}
                {item.label}
                {item.id === `snd-${ambientMode}` && (
                  <span className="text-[10px] font-mono accent-text">(Active)</span>
                )}
              </span>
              <span className="text-[10px] font-mono uppercase text-slate-400">
                {item.category}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-semibold flex items-center justify-center gap-2">
      <WifiOff className="w-3.5 h-3.5" />
      Connection lost — reconnect to sync with server
    </div>
  );
}
