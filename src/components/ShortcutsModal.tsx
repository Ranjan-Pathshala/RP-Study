import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Space', desc: 'Start / Pause active floating study clock' },
  { keys: 'D', desc: 'Mark next pending slot on Today’s Schedule as Completed' },
  { keys: 'S', desc: 'Toggle Quick Scratchpad drawer' },
  { keys: 'Z', desc: 'Toggle Zen Focus Mode (distraction blocker)' },
  { keys: 'Ctrl + K', desc: 'Open Quick Command Palette (views, portals, audio)' },
  { keys: '?', desc: 'Open / Close this Keyboard Shortcuts Cheat-Sheet' },
  { keys: 'Esc', desc: 'Exit Zen Mode or close open overlay' },
];

export default function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Keyboard Shortcuts Cheat-Sheet"
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Keyboard className="w-4 h-4 accent-text" />
            <span>Study Keyboard Shortcuts</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-700 dark:text-slate-300">{s.desc}</span>
              <kbd className="px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100 shrink-0">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-slate-400">
          Single-key shortcuts pause automatically while you type inside any input or textarea.
        </p>
      </div>
    </div>
  );
}
