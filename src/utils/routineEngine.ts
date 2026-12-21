import type {
  AnalyticsSummary,
  DailyReflection,
  DailyTask,
  DayOfWeek,
  GkDayProgress,
  GoalBatchAttachment,
  GoalRangePlan,
  MasterRoutineSlot,
  PdfRoutinePreset,
  PriorityQuadrant,
} from '../types/study.ts';
import { GK_30_DAY_CHECKLIST, PDF_ROUTINE_PRESETS } from '../data/pdfRoutines.ts';

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const WEEKDAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export function cleanTimeDisplay(val: string | undefined | null): string {
  if (!val) return '00:00';
  const str = String(val).trim();
  const match = str.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (!match) return '00:00';
  let hours = parseInt(match[1], 10);
  const minsNum = Math.max(0, Math.min(59, parseInt(match[2], 10) || 0));
  const ampm = match[3]?.toLowerCase();
  if (ampm === 'pm' && hours < 12) hours += 12;
  if (ampm === 'am' && hours === 12) hours = 0;
  hours = Math.max(0, Math.min(23, hours));
  return `${String(hours).padStart(2, '0')}:${String(minsNum).padStart(2, '0')}`;
}

export function timeToMinutes(timeStr: string): number {
  const cleaned = cleanTimeDisplay(timeStr);
  const [h, m] = cleaned.split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

export function formatTime12h(time24: string): string {
  const cleaned = cleanTimeDisplay(time24);
  const [hRaw, m] = cleaned.split(':');
  let h = parseInt(hRaw, 10);
  const suffix = h >= 12 ? 'PM' : 'AM';
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
}

export function hasTimeConflict(
  existing: { id?: string; startTime: string; endTime: string }[],
  candidateStart: string,
  candidateEnd: string,
  ignoreId?: string
): { conflict: boolean; overlappingItem?: { id?: string; startTime: string; endTime: string } } {
  const newStart = timeToMinutes(candidateStart);
  const newEnd = timeToMinutes(candidateEnd);
  if (newEnd <= newStart) {
    return { conflict: true };
  }
  for (const item of existing) {
    if (ignoreId && item.id === ignoreId) continue;
    const exStart = timeToMinutes(item.startTime);
    const exEnd = timeToMinutes(item.endTime);
    if (Math.max(newStart, exStart) < Math.min(newEnd, exEnd)) {
      return { conflict: true, overlappingItem: item };
    }
  }
  return { conflict: false };
}

export function getDayOfWeekFromDate(dateStr: string): DayOfWeek {
  const d = new Date(`${dateStr}T12:00:00`);
  const dayNames: DayOfWeek[] = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  return dayNames[d.getDay()] || 'Monday';
}

export function resolveCanonicalCaseId(caseId: string): string {
  const trimmed = String(caseId || '').trim();
  if (trimmed === 'case-4-ssc-cbt-reset') return 'case-4-ssc-reset';
  return trimmed;
}

export function expandPdfCaseToWeeklyRoutine(
  caseId: string,
  includeBreaks = false,
  customCases: PdfRoutinePreset[] = []
): MasterRoutineSlot[] {
  const canonicalId = resolveCanonicalCaseId(caseId);
  const preset: PdfRoutinePreset | undefined =
    PDF_ROUTINE_PRESETS.find((p) => p.id === canonicalId) ||
    customCases.find((p) => p.id === canonicalId);
  if (!preset) return [];

  const slots: MasterRoutineSlot[] = [];
  let seq = 1;

  for (const row of preset.rows) {
    if (row.isBreak && !includeBreaks) continue;

    for (const day of WEEKDAYS) {
      const altMatch = row.altDays?.find((a) => a.days.includes(day));
      slots.push({
        id: `${caseId}-${day.toLowerCase()}-${seq++}`,
        dayOfWeek: day,
        startTime: row.startTime,
        endTime: row.endTime,
        subject: altMatch ? altMatch.subject : row.weekdaySubject,
        defaultTask: altMatch ? altMatch.task : row.weekdayTask,
        priority: row.priority,
      });
    }

    // Saturday
    slots.push({
      id: `${caseId}-saturday-${seq++}`,
      dayOfWeek: 'Saturday',
      startTime: row.startTime,
      endTime: row.endTime,
      subject: row.saturdaySubject,
      defaultTask: row.saturdayTask,
      priority: row.priority,
    });

    // Sunday (skip pure "Holiday / Rest" rows when breaks are excluded)
    const isSundayRest = row.sundayTask.toLowerCase().includes('holiday / rest');
    if (includeBreaks || !isSundayRest) {
      slots.push({
        id: `${caseId}-sunday-${seq++}`,
        dayOfWeek: 'Sunday',
        startTime: row.startTime,
        endTime: row.endTime,
        subject: row.sundaySubject,
        defaultTask: row.sundayTask,
        priority: row.priority,
      });
    }
  }

  return slots;
}

export function generateDailyTasksForDate(
  slots: MasterRoutineSlot[],
  dateStr: string,
  sourcePreset?: string
): DailyTask[] {
  const dayName = getDayOfWeekFromDate(dateStr);
  const matching = slots
    .filter((s) => s.dayOfWeek === dayName)
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  return matching.map((slot, index) => ({
    id: `task-${dateStr}-${index + 1}-${slot.startTime.replace(':', '')}`,
    date: dateStr,
    startTime: slot.startTime,
    endTime: slot.endTime,
    subject: slot.subject,
    taskName: slot.defaultTask || `${slot.subject} Study Session`,
    status: 'Pending',
    notes: '',
    priority: slot.priority || 'Q2',
    refLink: '',
    sourcePreset,
  }));
}

export function computeAnalytics(
  tasks: DailyTask[],
  reflections: DailyReflection[],
  todayDateStr: string,
  frozenDates: string[] = []
): AnalyticsSummary {
  let total = 0;
  let completed = 0;
  const monthlyConsistency: Record<string, { total: number; completed: number }> = {};
  const subjectDurations: Record<string, number> = {};
  const completedDays = new Set<string>();
  const frozenSet = new Set(frozenDates);

  for (const task of tasks) {
    if (!task.date) continue;
    total += 1;
    const isDone = task.status === 'Completed';
    if (isDone) {
      completed += 1;
      completedDays.add(task.date);
    }

    const monthKey = task.date.substring(0, 7);
    if (!monthlyConsistency[monthKey]) {
      monthlyConsistency[monthKey] = { total: 0, completed: 0 };
    }
    monthlyConsistency[monthKey].total += 1;
    if (isDone) monthlyConsistency[monthKey].completed += 1;

    const mins = Math.max(0, timeToMinutes(task.endTime) - timeToMinutes(task.startTime));
    const subject = task.subject || 'General';
    subjectDurations[subject] = (subjectDurations[subject] || 0) + mins;
  }

  let currentStreak = 0;
  const cursor = new Date(`${todayDateStr}T12:00:00`);
  for (let i = 0; i < 60; i++) {
    const iso = getLocalDateISO(cursor);
    if (completedDays.has(iso)) {
      currentStreak += 1;
    } else if (frozenSet.has(iso)) {
      // Frozen exam/rest day keeps streak alive without incrementing
    } else if (i > 0) {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }

  let scoreSum = 0;
  let scoreCount = 0;
  for (const ref of reflections) {
    const num = parseFloat(ref.score);
    if (!Number.isNaN(num)) {
      scoreSum += num;
      scoreCount += 1;
    }
  }

  const rateNumber = total > 0 ? Math.round((completed / total) * 100) : 0;
  return {
    total,
    completed,
    rateNumber,
    rate: `${rateNumber}%`,
    monthlyConsistency,
    subjectDurations,
    currentStreak,
    avgScore: scoreCount > 0 ? (scoreSum / scoreCount).toFixed(1) : '0.0',
  };
}

export function computeGkStats(progress: Record<number, GkDayProgress>): {
  doneCount: number;
  revisedCount: number;
  totalDays: number;
  percentDone: number;
} {
  const totalDays = GK_30_DAY_CHECKLIST.length;
  let doneCount = 0;
  let revisedCount = 0;
  for (const item of GK_30_DAY_CHECKLIST) {
    const p = progress[item.day];
    if (p?.done) doneCount += 1;
    if (p?.revised) revisedCount += 1;
  }
  return {
    doneCount,
    revisedCount,
    totalDays,
    percentDone: totalDays > 0 ? Math.round((doneCount / totalDays) * 100) : 0,
  };
}

export function isSafeHttpUrl(value: string): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  try {
    const normalized = trimmed.startsWith('www.') ? `https://${trimmed}` : trimmed;
    const parsed = new URL(normalized);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeSafeUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!isSafeHttpUrl(trimmed)) return null;
  return trimmed.startsWith('www.') ? `https://${trimmed}` : trimmed;
}

export function getLocalDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() + days);
  return getLocalDateISO(d);
}

export function minutesToTime(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes)) return '00:00';
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function findNextFreeSlotOnDate(
  existingOnDate: { id?: string; startTime: string; endTime: string }[],
  preferredStart: string,
  preferredEnd: string,
  ignoreId?: string
): { startTime: string; endTime: string; shiftedTime: boolean } {
  const duration = Math.max(15, timeToMinutes(preferredEnd) - timeToMinutes(preferredStart));
  const cleanPrefStart = cleanTimeDisplay(preferredStart);
  const cleanPrefEnd = minutesToTime(Math.min(23 * 60 + 59, timeToMinutes(cleanPrefStart) + duration));

  if (!hasTimeConflict(existingOnDate, cleanPrefStart, cleanPrefEnd, ignoreId).conflict) {
    return { startTime: cleanPrefStart, endTime: cleanPrefEnd, shiftedTime: false };
  }

  // Try scanning from preferred start forward first, then from 06:00 onward
  const prefMins = timeToMinutes(cleanPrefStart);
  const searchRanges: [number, number][] = [
    [prefMins + 15, 23 * 60 + 45],
    [6 * 60, Math.max(6 * 60, prefMins)],
  ];

  for (const [startMin, maxStart] of searchRanges) {
    for (let m = startMin; m <= maxStart; m += 15) {
      if (m + duration > 23 * 60 + 59) break;
      const candStart = minutesToTime(m);
      const candEnd = minutesToTime(m + duration);
      if (!hasTimeConflict(existingOnDate, candStart, candEnd, ignoreId).conflict) {
        return { startTime: candStart, endTime: candEnd, shiftedTime: true };
      }
    }
  }

  // Fallback: place at the end of the latest slot before midnight
  const latestEnd = existingOnDate.reduce(
    (max, t) => Math.max(max, timeToMinutes(t.endTime)),
    6 * 60
  );
  const fallbackStart = Math.min(latestEnd, 23 * 60 + 44);
  const fallbackEnd = Math.min(fallbackStart + duration, 23 * 60 + 59);
  return {
    startTime: minutesToTime(fallbackStart),
    endTime: minutesToTime(Math.max(fallbackStart + 15, fallbackEnd)),
    shiftedTime: true,
  };
}

export type SingleAdjustMode = 'next-day' | 'later-today' | 'custom';

export function shiftSingleTask(
  allTasks: DailyTask[],
  taskId: string,
  options: {
    mode: SingleAdjustMode;
    offsetMins?: number;
    targetDate?: string;
    targetStart?: string;
    targetEnd?: string;
  }
): {
  tasks: DailyTask[];
  updatedTask: DailyTask | null;
  summary: string;
} {
  const cloned = allTasks.map((t) => ({ ...t }));
  const task = cloned.find((t) => t.id === taskId);
  if (!task) {
    return { tasks: cloned, updatedTask: null, summary: 'Task not found.' };
  }

  const duration = Math.max(15, timeToMinutes(task.endTime) - timeToMinutes(task.startTime));

  if (options.mode === 'next-day') {
    const nextDate = addDaysISO(task.date, 1);
    const sameDay = cloned.filter((t) => t.date === nextDate && t.id !== task.id);
    const slot = findNextFreeSlotOnDate(sameDay, task.startTime, task.endTime, task.id);
    task.date = nextDate;
    task.startTime = slot.startTime;
    task.endTime = slot.endTime;
    return {
      tasks: cloned,
      updatedTask: task,
      summary: slot.shiftedTime
        ? `Moved "${task.subject}" to ${nextDate} (${formatTime12h(slot.startTime)}–${formatTime12h(slot.endTime)} free slot).`
        : `Moved "${task.subject}" to ${nextDate} at ${formatTime12h(slot.startTime)}.`,
    };
  }

  if (options.mode === 'later-today') {
    const offset = Math.max(15, Math.min(360, options.offsetMins || 60));
    const desiredStartMins = timeToMinutes(task.startTime) + offset;
    if (desiredStartMins + duration > 23 * 60 + 59) {
      // Spill over safely to tomorrow morning if shifting pushes past midnight
      return shiftSingleTask(cloned, taskId, { mode: 'next-day' });
    }
    const desiredStart = minutesToTime(desiredStartMins);
    const desiredEnd = minutesToTime(desiredStartMins + duration);
    const sameDay = cloned.filter((t) => t.date === task.date && t.id !== task.id);
    const slot = findNextFreeSlotOnDate(sameDay, desiredStart, desiredEnd, task.id);
    task.startTime = slot.startTime;
    task.endTime = slot.endTime;
    return {
      tasks: cloned,
      updatedTask: task,
      summary: `Shifted "${task.subject}" to ${formatTime12h(slot.startTime)}–${formatTime12h(slot.endTime)}.`,
    };
  }

  // Custom date & time
  const targetDate = options.targetDate || task.date;
  const prefStart = cleanTimeDisplay(options.targetStart || task.startTime);
  const prefEnd = cleanTimeDisplay(
    options.targetEnd || minutesToTime(timeToMinutes(prefStart) + duration)
  );
  const sameDay = cloned.filter((t) => t.date === targetDate && t.id !== task.id);
  const slot = findNextFreeSlotOnDate(sameDay, prefStart, prefEnd, task.id);
  task.date = targetDate;
  task.startTime = slot.startTime;
  task.endTime = slot.endTime;
  return {
    tasks: cloned,
    updatedTask: task,
    summary: `Rescheduled "${task.subject}" to ${targetDate} (${formatTime12h(slot.startTime)}–${formatTime12h(slot.endTime)}).`,
  };
}

export type DayAdjustMode =
  | 'move-pending-next-day'
  | 'shift-later-today'
  | 'cascade-forward-1-day';

export function shiftDayRoutine(
  allTasks: DailyTask[],
  sourceDate: string,
  options: {
    mode: DayAdjustMode;
    offsetMins?: number;
  }
): {
  tasks: DailyTask[];
  movedCount: number;
  targetDate: string;
  summary: string;
} {
  const cloned = allTasks.map((t) => ({ ...t }));
  const pendingToday = cloned
    .filter((t) => t.date === sourceDate && t.status !== 'Completed')
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  if (pendingToday.length === 0) {
    return {
      tasks: cloned,
      movedCount: 0,
      targetDate: addDaysISO(sourceDate, 1),
      summary: `No pending slots left on ${sourceDate} to adjust.`,
    };
  }

  if (options.mode === 'cascade-forward-1-day') {
    // Shift all pending tasks on sourceDate AND future dates forward by +1 day in descending date order
    const affectedDates = Array.from(
      new Set(cloned.filter((t) => t.date >= sourceDate && t.status !== 'Completed').map((t) => t.date))
    ).sort((a, b) => b.localeCompare(a));

    let movedCount = 0;
    for (const d of affectedDates) {
      const nextDate = addDaysISO(d, 1);
      const dayPending = cloned
        .filter((t) => t.date === d && t.status !== 'Completed')
        .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
      for (const task of dayPending) {
        const occupied = cloned.filter((t) => t.date === nextDate && t.id !== task.id);
        const slot = findNextFreeSlotOnDate(occupied, task.startTime, task.endTime, task.id);
        task.date = nextDate;
        task.startTime = slot.startTime;
        task.endTime = slot.endTime;
        movedCount += 1;
      }
    }

    const nextDate = addDaysISO(sourceDate, 1);
    return {
      tasks: cloned,
      movedCount,
      targetDate: nextDate,
      summary: `Cascaded ${movedCount} pending slot(s) forward by +1 day starting ${nextDate}.`,
    };
  }

  if (options.mode === 'move-pending-next-day') {
    const nextDate = addDaysISO(sourceDate, 1);
    let movedCount = 0;
    for (const task of pendingToday) {
      const occupied = cloned.filter((t) => t.date === nextDate && t.id !== task.id);
      const slot = findNextFreeSlotOnDate(occupied, task.startTime, task.endTime, task.id);
      task.date = nextDate;
      task.startTime = slot.startTime;
      task.endTime = slot.endTime;
      movedCount += 1;
    }
    return {
      tasks: cloned,
      movedCount,
      targetDate: nextDate,
      summary: `Moved ${movedCount} pending slot(s) from ${sourceDate} to ${nextDate} conflict-free.`,
    };
  }

  // shift-later-today
  const offset = Math.max(15, Math.min(360, options.offsetMins || 60));
  const nextDate = addDaysISO(sourceDate, 1);
  let shiftedToday = 0;
  let spilledTomorrow = 0;

  // Process in reverse chronological order so shifting earlier tasks doesn't collide with unshifted later tasks
  const reversed = [...pendingToday].reverse();
  for (const task of reversed) {
    const duration = Math.max(15, timeToMinutes(task.endTime) - timeToMinutes(task.startTime));
    const desiredStartMins = timeToMinutes(task.startTime) + offset;
    if (desiredStartMins + duration > 23 * 60 + 59) {
      const occupiedNext = cloned.filter((t) => t.date === nextDate && t.id !== task.id);
      const slot = findNextFreeSlotOnDate(occupiedNext, task.startTime, task.endTime, task.id);
      task.date = nextDate;
      task.startTime = slot.startTime;
      task.endTime = slot.endTime;
      spilledTomorrow += 1;
    } else {
      const occupiedSame = cloned.filter((t) => t.date === sourceDate && t.id !== task.id);
      const desiredStart = minutesToTime(desiredStartMins);
      const desiredEnd = minutesToTime(desiredStartMins + duration);
      const slot = findNextFreeSlotOnDate(occupiedSame, desiredStart, desiredEnd, task.id);
      task.startTime = slot.startTime;
      task.endTime = slot.endTime;
      shiftedToday += 1;
    }
  }

  return {
    tasks: cloned,
    movedCount: shiftedToday + spilledTomorrow,
    targetDate: spilledTomorrow > 0 && shiftedToday === 0 ? nextDate : sourceDate,
    summary:
      spilledTomorrow > 0
        ? `Shifted ${shiftedToday} slot(s) later by +${offset}m and moved ${spilledTomorrow} late slot(s) to ${nextDate}.`
        : `Shifted ${shiftedToday} pending slot(s) later today by +${offset}m.`,
  };
}

export interface FreeTimeGap {
  startTime: string;
  endTime: string;
  durationMins: number;
}

export function findFreeTimeGaps(
  dayTasks: { startTime: string; endTime: string }[],
  minGapMins = 30,
  dayStartMins = 6 * 60,
  dayEndMins = 23 * 60
): FreeTimeGap[] {
  const sorted = [...dayTasks]
    .map((t) => ({
      start: Math.max(dayStartMins, timeToMinutes(t.startTime)),
      end: Math.min(dayEndMins, timeToMinutes(t.endTime)),
    }))
    .filter((t) => t.end > t.start)
    .sort((a, b) => a.start - b.start);

  const merged: { start: number; end: number }[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (!last || interval.start > last.end) {
      merged.push({ ...interval });
    } else {
      last.end = Math.max(last.end, interval.end);
    }
  }

  const gaps: FreeTimeGap[] = [];
  let cursor = dayStartMins;
  for (const block of merged) {
    if (block.start - cursor >= minGapMins) {
      gaps.push({
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(block.start),
        durationMins: block.start - cursor,
      });
    }
    cursor = Math.max(cursor, block.end);
  }
  if (dayEndMins - cursor >= minGapMins) {
    gaps.push({
      startTime: minutesToTime(cursor),
      endTime: minutesToTime(dayEndMins),
      durationMins: dayEndMins - cursor,
    });
  }
  return gaps;
}

export function compressToEmergencyDay(
  allTasks: DailyTask[],
  sourceDate: string,
  moveDeferredToNextDay = true
): {
  tasks: DailyTask[];
  keptEssentialCount: number;
  deferredCount: number;
  summary: string;
} {
  const cloned = allTasks.map((t) => ({ ...t }));
  const completedToday = cloned.filter((t) => t.date === sourceDate && t.status === 'Completed');
  const pendingToday = cloned
    .filter((t) => t.date === sourceDate && t.status !== 'Completed')
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  if (pendingToday.length === 0) {
    return {
      tasks: cloned,
      keptEssentialCount: 0,
      deferredCount: 0,
      summary: `No pending slots on ${sourceDate} to compress.`,
    };
  }

  // Pick up to 3 core pillars (1 Shorthand/Steno, 1 Typing/Formatting/Mock, 1 GK/Vocab/Mains)
  const usedIds = new Set<string>();
  const pickByKeywords = (keywords: string[]): DailyTask | undefined =>
    pendingToday.find((t) => {
      if (usedIds.has(t.id)) return false;
      const hay = `${t.subject} ${t.taskName}`.toLowerCase();
      return keywords.some((k) => hay.includes(k));
    });

  const pillars: DailyTask[] = [];
  const p1 = pickByKeywords(['shorthand', 'steno', 'dictation', 'pitman', 'transcription']);
  if (p1) {
    usedIds.add(p1.id);
    pillars.push(p1);
  }
  const p2 = pickByKeywords(['typing', 'word', 'formatting', 'mock', 'cbt', 'mains', 'essay']);
  if (p2) {
    usedIds.add(p2.id);
    pillars.push(p2);
  }
  const p3 = pickByKeywords(['gk', 'gs', 'vocab', 'editorial', 'grammar', 'audit', 'revision']);
  if (p3) {
    usedIds.add(p3.id);
    pillars.push(p3);
  }
  for (const t of pendingToday) {
    if (pillars.length >= 3) break;
    if (!usedIds.has(t.id)) {
      usedIds.add(t.id);
      pillars.push(t);
    }
  }

  const deferred = pendingToday.filter((t) => !usedIds.has(t.id));
  const nextDate = addDaysISO(sourceDate, 1);

  // Compress each essential pillar to a tight 60-minute sprint (total 3 hours) placed conflict-free
  const preferredStarts = ['07:30', '18:00', '20:30'];
  const occupiedToday: DailyTask[] = [...completedToday];
  pillars.forEach((task, idx) => {
    const prefStart = preferredStarts[idx] || '21:30';
    const prefEnd = minutesToTime(timeToMinutes(prefStart) + 60);
    const slot = findNextFreeSlotOnDate(occupiedToday, prefStart, prefEnd, task.id);
    task.startTime = slot.startTime;
    task.endTime = slot.endTime;
    task.priority = 'Q1';
    if (!task.notes.includes('[Emergency 3h]')) {
      task.notes = task.notes ? `${task.notes} · [Emergency 3h]` : '[Emergency 3h Minimum-Viable Sprint]';
    }
    occupiedToday.push(task);
  });

  if (moveDeferredToNextDay) {
    for (const dTask of deferred) {
      const occupiedNext = cloned.filter((t) => t.date === nextDate && t.id !== dTask.id);
      const slot = findNextFreeSlotOnDate(occupiedNext, dTask.startTime, dTask.endTime, dTask.id);
      dTask.date = nextDate;
      dTask.startTime = slot.startTime;
      dTask.endTime = slot.endTime;
    }
  } else {
    const deferredIds = new Set(deferred.map((d) => d.id));
    for (let i = cloned.length - 1; i >= 0; i--) {
      if (deferredIds.has(cloned[i].id)) cloned.splice(i, 1);
    }
  }

  return {
    tasks: cloned,
    keptEssentialCount: pillars.length,
    deferredCount: deferred.length,
    summary: moveDeferredToNextDay
      ? `Emergency 3h Mode active: kept ${pillars.length} core 1h sprint(s) today and moved ${deferred.length} slot(s) to ${nextDate}.`
      : `Emergency 3h Mode active: compressed today into ${pillars.length} core 1h sprint(s) (cleared ${deferred.length} extra slot(s)).`,
  };
}

export function flipMasterRoutineChronotype(
  slots: MasterRoutineSlot[],
  targetMode: 'early-bird' | 'night-owl'
): MasterRoutineSlot[] {
  if (slots.length === 0) return [];

  // Determine current earliest start minute across weekdays
  const earliest = slots.reduce((min, s) => Math.min(min, timeToMinutes(s.startTime)), 24 * 60);
  const desiredAnchor = targetMode === 'early-bird' ? 5 * 60 + 30 : 9 * 60; // 05:30 AM vs 09:00 AM
  const delta = desiredAnchor - earliest;

  // Group by dayOfWeek so shifted slots stay strictly conflict-free within each day
  const byDay = new Map<DayOfWeek, MasterRoutineSlot[]>();
  for (const s of slots) {
    const list = byDay.get(s.dayOfWeek) || [];
    list.push({ ...s });
    byDay.set(s.dayOfWeek, list);
  }

  const result: MasterRoutineSlot[] = [];
  for (const [, daySlots] of byDay.entries()) {
    daySlots.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    const placed: MasterRoutineSlot[] = [];
    for (const s of daySlots) {
      const duration = Math.max(15, timeToMinutes(s.endTime) - timeToMinutes(s.startTime));
      const rawStart = Math.max(5 * 60, Math.min(23 * 60 + 40 - duration, timeToMinutes(s.startTime) + delta));
      const prefStart = minutesToTime(rawStart);
      const prefEnd = minutesToTime(rawStart + duration);
      const safe = findNextFreeSlotOnDate(placed, prefStart, prefEnd, s.id);
      const nextSlot: MasterRoutineSlot = {
        ...s,
        startTime: safe.startTime,
        endTime: safe.endTime,
      };
      placed.push(nextSlot);
      result.push(nextSlot);
    }
  }
  return result;
}

const GOAL_SUBJECT_ALIAS_GROUPS: Record<string, string[]> = {
  english: [
    'english',
    'eng',
    'vocab',
    'vocabulary',
    'synonym',
    'synonyms',
    'antonym',
    'idiom',
    'idioms',
    'ows',
    'grammar',
    'cloze',
    'comprehension',
    'blackbook',
    'spelling',
    'descriptive',
    'essay',
    'editorial',
  ],
  reasoning: [
    'reasoning',
    'reas',
    'puzzle',
    'series',
    'syllogism',
    'coding',
    'verbal',
    'non-verbal',
    'gi',
  ],
  gk: [
    'gk',
    'gs',
    'general awareness',
    'general knowledge',
    'static gk',
    'current affairs',
    'polity',
    'history',
    'geography',
    'science',
    'economics',
    'bihar gk',
    '30-day gk',
    'ga',
  ],
  quant: [
    'quant',
    'math',
    'maths',
    'arithmetic',
    'algebra',
    'geometry',
    'trigonometry',
    'mensuration',
  ],
  shorthand: [
    'shorthand',
    'steno',
    'stenography',
    'dictation',
    'pitman',
    'transcription',
    'kailash',
    'outline',
  ],
  typing: ['typing', 'ms word', 'formatting', 'word formatting', 'speed test'],
  computer: ['computer', 'ms excel', 'networking', 'dbms', 'hardware', 'cyber'],
  mock: ['mock', 'cbt', 'pyq', 'simulation'],
  revision: ['revision', 'audit', 'mistake', 'review', 'flashcard'],
  hindi: ['hindi', 'translation'],
};

const BREAK_KEYWORDS = [
  'wake up',
  'breakfast',
  'lunch',
  'dinner',
  'holiday / rest',
  'power rest',
  'evening rest',
  'short break',
  'eye & wrist break',
  'early sleep',
  'light reading / rest',
];

function isBreakOrRestSlot(subject: string, taskName: string): boolean {
  const hay = `${subject} ${taskName}`.toLowerCase();
  if (subject.trim().toLowerCase() === 'rest' || subject.trim().toLowerCase() === 'break') {
    return true;
  }
  return BREAK_KEYWORDS.some((kw) => hay.includes(kw));
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textHasToken(haystack: string, token: string): boolean {
  const clean = token.trim().toLowerCase();
  if (!clean) return false;
  if (clean.length <= 2) {
    return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(clean)}(?:$|[^a-z0-9])`, 'i').test(haystack);
  }
  return haystack.toLowerCase().includes(clean);
}

function getGoalSubjectGroup(subject: string): string | null {
  const norm = subject.trim().toLowerCase();
  for (const [group, aliases] of Object.entries(GOAL_SUBJECT_ALIAS_GROUPS)) {
    if (aliases.some((a) => textHasToken(norm, a))) {
      return group;
    }
  }
  return null;
}

/**
 * Scores how well a routine/daily slot matches a Goal Auto-Fit subject (0 = no match, 100 = exact).
 */
export function scoreSlotForGoalSubject(
  goalSubject: string,
  slotSubject: string,
  slotTaskName = '',
  targetSlotTime?: string,
  slotStartTime?: string
): number {
  if (targetSlotTime && slotStartTime) {
    if (cleanTimeDisplay(targetSlotTime) === cleanTimeDisplay(slotStartTime)) {
      return 120;
    }
  }

  if (isBreakOrRestSlot(slotSubject, slotTaskName)) return 0;

  const gNorm = goalSubject.trim().toLowerCase();
  const sNorm = slotSubject.trim().toLowerCase();
  const tNorm = slotTaskName.trim().toLowerCase();
  if (!gNorm) return 0;

  if (sNorm === gNorm) return 100;
  if (sNorm && textHasToken(sNorm, gNorm)) return 90;
  if (gNorm && sNorm && textHasToken(gNorm, sNorm)) return 82;

  const group = getGoalSubjectGroup(gNorm);
  if (group) {
    const aliases = GOAL_SUBJECT_ALIAS_GROUPS[group];
    if (aliases.some((a) => textHasToken(sNorm, a))) return 75;
    if (aliases.some((a) => textHasToken(tNorm, a))) return 60;
  } else if (tNorm && textHasToken(tNorm, gNorm)) {
    return 65;
  }

  return 0;
}

function appendBatchToTask(task: DailyTask, batch: GoalBatchAttachment): DailyTask {
  const existingBatches = Array.isArray(task.goalBatches) ? [...task.goalBatches] : [];
  if (!existingBatches.some((b) => b.planId === batch.planId && b.batchLabel === batch.batchLabel)) {
    existingBatches.push(batch);
  }
  const suffix = ` · ${batch.batchLabel}`;
  const nextTaskName = task.taskName.includes(batch.batchLabel)
    ? task.taskName
    : `${task.taskName}${suffix}`;
  return {
    ...task,
    taskName: nextTaskName,
    goalPlanId: task.goalPlanId || batch.planId,
    goalBatches: existingBatches,
  };
}

/**
 * Cleanly detaches a GoalRangePlan from tasks. If a batch was attached inside an existing
 * routine slot, the batch label is removed while keeping the user's underlying routine slot intact.
 */
export function detachGoalPlanFromTasks(
  allTasks: DailyTask[],
  planId: string,
  removePendingOnly = true
): { tasks: DailyTask[]; removedBatches: GoalBatchAttachment[] } {
  const nextTasks: DailyTask[] = [];
  const removedBatches: GoalBatchAttachment[] = [];

  for (const raw of allTasks) {
    const task: DailyTask = {
      ...raw,
      goalBatches: raw.goalBatches ? raw.goalBatches.map((b) => ({ ...b })) : undefined,
    };
    const batches = task.goalBatches || [];
    const matchingBatches = batches.filter((b) => b.planId === planId);
    const matchesLegacy = task.goalPlanId === planId;

    if (matchingBatches.length === 0 && !matchesLegacy) {
      nextTasks.push(task);
      continue;
    }

    if (removePendingOnly && task.status === 'Completed') {
      nextTasks.push(task);
      continue;
    }

    // Legacy standalone goal slot (no goalBatches, or standalone goal-* id with no other batches)
    const remainingBatches = batches.filter((b) => b.planId !== planId);
    const isStandaloneSlot =
      task.id.startsWith(`goal-${planId}`) && remainingBatches.length === 0 && !task.sourcePreset;

    if (matchingBatches.length > 0) {
      removedBatches.push(...matchingBatches);
    } else if (matchesLegacy) {
      removedBatches.push({
        planId,
        title: task.taskName,
        batchLabel: task.taskName,
        itemCount: 0,
      });
    }

    if (isStandaloneSlot || (matchingBatches.length === 0 && matchesLegacy)) {
      // Remove standalone task completely
      continue;
    }

    // Strip attached batch labels from taskName while preserving the routine slot
    let cleanedName = task.taskName;
    for (const mb of matchingBatches) {
      cleanedName = cleanedName
        .replace(` · ${mb.batchLabel}`, '')
        .replace(`${mb.batchLabel} · `, '')
        .replace(mb.batchLabel, '')
        .trim();
    }
    if (!cleanedName) {
      // Nothing left in the slot -> remove it
      continue;
    }

    task.taskName = cleanedName;
    task.goalBatches = remainingBatches.length > 0 ? remainingBatches : undefined;
    task.goalPlanId =
      task.goalPlanId === planId ? remainingBatches[0]?.planId || undefined : task.goalPlanId;
    nextTasks.push(task);
  }

  return { tasks: nextTasks, removedBatches };
}

export interface BuildGoalRangeOptions {
  planId: string;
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
  holidayDates?: string[];
  existingTasks: DailyTask[];
  masterSlots: MasterRoutineSlot[];
}

export function buildGoalRangeTasks(options: BuildGoalRangeOptions): {
  plan: GoalRangePlan;
  tasks: DailyTask[];
  updatedTasks: DailyTask[];
  mergedAllTasks: DailyTask[];
  dayCount: number;
  attachedExistingCount: number;
  attachedRoutineCount: number;
  createdNewSlotCount: number;
  endDate: string;
  summary: string;
} {
  const cleanTitle = String(options.title || 'Study Goal').trim().slice(0, 80);
  const cleanSubject = String(options.subject || 'General').trim().slice(0, 60);
  const unitLabel = String(options.unitLabel || '').trim().slice(0, 24);
  const rawStartNum = Number(options.startNum);
  const startNum = Math.max(0, Number.isFinite(rawStartNum) ? Math.floor(rawStartNum) : 1);
  const rawEndNum = Number(options.endNum);
  const endNum = Math.max(startNum, Number.isFinite(rawEndNum) ? Math.floor(rawEndNum) : startNum);
  const rawPerDay = Number(options.perDay);
  const perDay = Math.max(1, Number.isFinite(rawPerDay) ? Math.floor(rawPerDay) : 1);
  const durationMins = Math.max(15, Math.min(240, Math.round(Number(options.durationMins) || 30)));
  const preferredStart = cleanTimeDisplay(options.preferredStart || '09:00');
  const priority: PriorityQuadrant = options.priority || 'Q1';
  const fitMode: 'existing-slot' | 'new-slot' =
    options.fitMode === 'new-slot' ? 'new-slot' : 'existing-slot';
  const targetSlotTime = options.targetSlotTime ? cleanTimeDisplay(options.targetSlotTime) : undefined;
  const holidaySet = new Set(options.skipHolidays ? options.holidayDates || [] : []);

  const rawBatchCount = Math.ceil((endNum - startNum + 1) / perDay);
  const cappedBatchCount = Math.min(180, rawBatchCount);

  // Clone existing tasks so we can mutate matched slots cleanly in-place
  const mergedTasks: DailyTask[] = options.existingTasks.map((t) => ({
    ...t,
    goalBatches: t.goalBatches ? t.goalBatches.map((b) => ({ ...b })) : undefined,
  }));
  const createdTasks: DailyTask[] = [];
  const updatedTaskIds = new Set<string>();
  const usedIds = new Set(mergedTasks.map((t) => t.id));

  // Check if user has ANY matching slot in their routine or upcoming tasks (so rest days like Sunday can be skipped)
  const hasAnyMatchingRoutineOrTask =
    fitMode === 'existing-slot' &&
    (options.masterSlots.some(
      (s) =>
        scoreSlotForGoalSubject(
          cleanSubject,
          s.subject,
          s.defaultTask || '',
          targetSlotTime,
          s.startTime
        ) > 0
    ) ||
      mergedTasks.some(
        (t) =>
          t.date >= options.startDate &&
          t.status !== 'Completed' &&
          scoreSlotForGoalSubject(cleanSubject, t.subject, t.taskName, targetSlotTime, t.startTime) >
            0
      ));

  const prefMins = timeToMinutes(preferredStart);
  let attachedExistingCount = 0;
  let attachedRoutineCount = 0;
  let createdNewSlotCount = 0;
  let dayOffset = 0;
  let batchIdx = 0;
  let skippedNoMatchStreak = 0;
  let lastDate = options.startDate;

  while (batchIdx < cappedBatchCount && dayOffset < 365) {
    const dateStr = addDaysISO(options.startDate, dayOffset);
    dayOffset += 1;
    if (holidaySet.has(dateStr)) continue;

    const batchStart = startNum + batchIdx * perDay;
    const batchEnd = Math.min(endNum, batchStart + perDay - 1);
    const itemCount = batchEnd - batchStart + 1;
    const rangeLabel = batchStart === batchEnd ? `${batchStart}` : `${batchStart}–${batchEnd}`;
    const unitSuffix = unitLabel ? ` ${unitLabel}` : '';
    const batchLabel = `${cleanTitle} (${rangeLabel}${unitSuffix})`;
    const attachment: GoalBatchAttachment = {
      planId: options.planId,
      title: cleanTitle,
      batchLabel,
      itemCount,
    };

    const dayTasks = mergedTasks.filter((t) => t.date === dateStr);
    const weekday = getDayOfWeekFromDate(dateStr);
    const masterDaySlots = options.masterSlots.filter((s) => s.dayOfWeek === weekday);

    if (fitMode === 'existing-slot') {
      // 1) Try to attach inside an already-existing non-completed daily task on this date
      const bestExisting = dayTasks
        .filter((t) => t.status !== 'Completed')
        .map((t) => ({
          task: t,
          score: scoreSlotForGoalSubject(
            cleanSubject,
            t.subject,
            t.taskName,
            targetSlotTime,
            t.startTime
          ),
          dist: Math.abs(timeToMinutes(t.startTime) - prefMins),
        }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.dist - b.dist)[0];

      if (bestExisting) {
        const idxInMerged = mergedTasks.findIndex((t) => t.id === bestExisting.task.id);
        if (idxInMerged >= 0) {
          mergedTasks[idxInMerged] = appendBatchToTask(mergedTasks[idxInMerged], attachment);
          updatedTaskIds.add(mergedTasks[idxInMerged].id);
        }
        attachedExistingCount += 1;
        batchIdx += 1;
        skippedNoMatchStreak = 0;
        lastDate = dateStr;
        continue;
      }

      // 2) Try to fit inside the matching Master Routine slot for this weekday (instantiated at its exact routine time)
      const bestMaster = masterDaySlots
        .map((s) => ({
          slot: s,
          score: scoreSlotForGoalSubject(
            cleanSubject,
            s.subject,
            s.defaultTask || '',
            targetSlotTime,
            s.startTime
          ),
          dist: Math.abs(timeToMinutes(s.startTime) - prefMins),
        }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.dist - b.dist)[0];

      if (bestMaster) {
        const conflictCheck = hasTimeConflict(
          dayTasks,
          bestMaster.slot.startTime,
          bestMaster.slot.endTime
        );
        if (!conflictCheck.conflict) {
          let candidateId = `routine-goal-${options.planId}-${dateStr}-${batchIdx + 1}`;
          while (usedIds.has(candidateId)) {
            candidateId = `${candidateId}-${Math.random().toString(36).slice(2, 6)}`;
          }
          usedIds.add(candidateId);

          const baseName = bestMaster.slot.defaultTask || `${bestMaster.slot.subject} Study Session`;
          const newTask: DailyTask = {
            id: candidateId,
            date: dateStr,
            startTime: bestMaster.slot.startTime,
            endTime: bestMaster.slot.endTime,
            subject: bestMaster.slot.subject,
            taskName: `${baseName} · ${batchLabel}`,
            status: 'Pending',
            notes: '',
            priority: bestMaster.slot.priority || priority,
            refLink: '',
            sourcePreset: 'routine-slot',
            goalPlanId: options.planId,
            goalBatches: [attachment],
          };
          mergedTasks.push(newTask);
          createdTasks.push(newTask);
          attachedRoutineCount += 1;
          batchIdx += 1;
          skippedNoMatchStreak = 0;
          lastDate = dateStr;
          continue;
        } else if (conflictCheck.overlappingItem?.id) {
          // Attach into the task already occupying that routine slot window
          const overlapIdx = mergedTasks.findIndex((t) => t.id === conflictCheck.overlappingItem?.id);
          if (overlapIdx >= 0 && mergedTasks[overlapIdx].status !== 'Completed') {
            mergedTasks[overlapIdx] = appendBatchToTask(mergedTasks[overlapIdx], attachment);
            updatedTaskIds.add(mergedTasks[overlapIdx].id);
            attachedExistingCount += 1;
            batchIdx += 1;
            skippedNoMatchStreak = 0;
            lastDate = dateStr;
            continue;
          }
        }
      }

      // 3) No matching slot on this date (e.g. Sunday Rest Day) — skip day if other weekdays have matching slots
      if (hasAnyMatchingRoutineOrTask && skippedNoMatchStreak < 14) {
        skippedNoMatchStreak += 1;
        continue;
      }
    }

    // Fallback or explicit 'new-slot' mode: find conflict-free time slot
    const occupied = [
      ...dayTasks,
      ...masterDaySlots.map((s) => ({ id: s.id, startTime: s.startTime, endTime: s.endTime })),
    ];
    const prefEnd = minutesToTime(Math.min(23 * 60 + 55, timeToMinutes(preferredStart) + durationMins));
    const slot = findNextFreeSlotOnDate(occupied, preferredStart, prefEnd);

    let candidateId = `goal-${options.planId}-${dateStr}-${batchIdx + 1}`;
    while (usedIds.has(candidateId)) {
      candidateId = `${candidateId}-${Math.random().toString(36).slice(2, 6)}`;
    }
    usedIds.add(candidateId);

    const standaloneTask: DailyTask = {
      id: candidateId,
      date: dateStr,
      startTime: slot.startTime,
      endTime: slot.endTime,
      subject: cleanSubject,
      taskName: batchLabel,
      status: 'Pending',
      notes: `[Goal: ${cleanTitle} ${startNum}–${endNum} · ${perDay}/day]`,
      priority,
      refLink: '',
      goalPlanId: options.planId,
      goalBatches: [attachment],
    };
    mergedTasks.push(standaloneTask);
    createdTasks.push(standaloneTask);
    createdNewSlotCount += 1;
    batchIdx += 1;
    skippedNoMatchStreak = 0;
    lastDate = dateStr;
  }

  const updatedTasks = mergedTasks.filter((t) => updatedTaskIds.has(t.id));
  const totalScheduled = attachedExistingCount + attachedRoutineCount + createdNewSlotCount;
  const inSlotCount = attachedExistingCount + attachedRoutineCount;

  const plan: GoalRangePlan = {
    id: options.planId,
    title: cleanTitle,
    subject: cleanSubject,
    unitLabel: unitLabel || undefined,
    startNum,
    endNum,
    perDay,
    durationMins,
    startDate: options.startDate,
    preferredStart,
    priority,
    skipHolidays: Boolean(options.skipHolidays),
    fitMode,
    targetSlotTime,
    createdAt: new Date().toISOString(),
  };

  let summary: string;
  if (inSlotCount > 0 && createdNewSlotCount === 0) {
    summary = `Fitted "${cleanTitle}" (${startNum}–${endNum} @ ${perDay}/day) inside your existing ${cleanSubject} slot across ${totalScheduled} day(s) — 0 extra time slots created (${options.startDate} to ${lastDate}).`;
  } else if (inSlotCount > 0 && createdNewSlotCount > 0) {
    summary = `Fitted ${inSlotCount} day(s) of "${cleanTitle}" into existing ${cleanSubject} slots and added ${createdNewSlotCount} free slot(s) (${options.startDate} to ${lastDate}).`;
  } else {
    summary = `Auto-fitted ${totalScheduled} daily slot(s) for "${cleanTitle}" (${startNum}–${endNum} @ ${perDay}/day) from ${options.startDate} to ${lastDate}.`;
  }

  return {
    plan,
    tasks: createdTasks,
    updatedTasks,
    mergedAllTasks: mergedTasks,
    dayCount: totalScheduled,
    attachedExistingCount,
    attachedRoutineCount,
    createdNewSlotCount,
    endDate: lastDate,
    summary,
  };
}

export function computeGoalPlanProgress(
  plan: GoalRangePlan,
  allTasks: DailyTask[]
): {
  scheduledBatches: number;
  completedBatches: number;
  pendingBatches: number;
  totalItems: number;
  completedItems: number;
  pct: number;
} {
  const totalItems = Math.max(1, plan.endNum - plan.startNum + 1);
  let scheduledBatches = 0;
  let completedBatches = 0;
  let completedItemsRaw = 0;

  for (const t of allTasks) {
    const matchingBatches = (t.goalBatches || []).filter((b) => b.planId === plan.id);
    if (matchingBatches.length > 0) {
      scheduledBatches += matchingBatches.length;
      if (t.status === 'Completed') {
        completedBatches += matchingBatches.length;
        for (const b of matchingBatches) {
          completedItemsRaw += b.itemCount > 0 ? b.itemCount : plan.perDay;
        }
      }
    } else if (t.goalPlanId === plan.id) {
      scheduledBatches += 1;
      if (t.status === 'Completed') {
        completedBatches += 1;
        completedItemsRaw += plan.perDay;
      }
    }
  }

  const pendingBatches = scheduledBatches - completedBatches;
  const completedItems = Math.min(totalItems, completedItemsRaw);
  const denom = Math.max(1, scheduledBatches);
  return {
    scheduledBatches,
    completedBatches,
    pendingBatches,
    totalItems,
    completedItems,
    pct: scheduledBatches > 0 ? Math.round((completedBatches / denom) * 100) : 0,
  };
}

export interface MultiSubjectGoalInput {
  planId: string;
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
}

/**
 * Auto-fits multiple subject range goals (e.g. English Synonyms 1–200, Reasoning Series 1–300,
 * GK Polity Articles 1–150) sequentially inside existing matching subject slots (or conflict-free
 * slots when none exist).
 */
export function buildMultiSubjectGoalPlans(
  items: MultiSubjectGoalInput[],
  existingTasks: DailyTask[],
  masterSlots: MasterRoutineSlot[],
  holidayDates: string[] = []
): {
  plans: GoalRangePlan[];
  tasks: DailyTask[];
  mergedAllTasks: DailyTask[];
  totalAddedSlots: number;
  totalFittedInExisting: number;
  totalCreatedNewSlots: number;
} {
  const plans: GoalRangePlan[] = [];
  const affectedTasksMap = new Map<string, DailyTask>();
  let runningTasks: DailyTask[] = existingTasks.map((t) => ({
    ...t,
    goalBatches: t.goalBatches ? t.goalBatches.map((b) => ({ ...b })) : undefined,
  }));
  let totalScheduled = 0;
  let totalFittedInExisting = 0;
  let totalCreatedNewSlots = 0;

  for (const item of items) {
    const built = buildGoalRangeTasks({
      ...item,
      holidayDates,
      existingTasks: runningTasks,
      masterSlots,
    });
    plans.push(built.plan);
    runningTasks = built.mergedAllTasks;
    for (const t of built.tasks) affectedTasksMap.set(t.id, t);
    for (const t of built.updatedTasks) affectedTasksMap.set(t.id, t);
    totalScheduled += built.dayCount;
    totalFittedInExisting += built.attachedExistingCount + built.attachedRoutineCount;
    totalCreatedNewSlots += built.createdNewSlotCount;
  }

  return {
    plans,
    tasks: Array.from(affectedTasksMap.values()),
    mergedAllTasks: runningTasks,
    totalAddedSlots: totalScheduled,
    totalFittedInExisting,
    totalCreatedNewSlots,
  };
}

/**
 * Rebalances all pending (uncompleted) batches of a GoalRangePlan starting from `fromDate`
 * forward into matching subject slots (or conflict-free slots), leaving completed batches
 * and underlying routine slots intact.
 */
export function rebalanceGoalPlanTasks(
  plan: GoalRangePlan,
  allTasks: DailyTask[],
  masterSlots: MasterRoutineSlot[],
  fromDate: string,
  holidayDates: string[] = []
): {
  tasks: DailyTask[];
  rebalancedCount: number;
  endDate: string;
} {
  const holidaySet = new Set(plan.skipHolidays ? holidayDates : []);
  const fitMode: 'existing-slot' | 'new-slot' =
    plan.fitMode === 'new-slot' ? 'new-slot' : 'existing-slot';

  // Collect pending batches in chronological order
  const pendingBatches: GoalBatchAttachment[] = [];
  const sortedTasks = [...allTasks].sort(
    (a, b) => a.date.localeCompare(b.date) || timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
  );
  for (const t of sortedTasks) {
    if (t.status === 'Completed') continue;
    const matches = (t.goalBatches || []).filter((b) => b.planId === plan.id);
    if (matches.length > 0) {
      pendingBatches.push(...matches.map((m) => ({ ...m })));
    } else if (t.goalPlanId === plan.id) {
      pendingBatches.push({
        planId: plan.id,
        title: plan.title,
        batchLabel: t.taskName,
        itemCount: plan.perDay,
      });
    }
  }

  if (pendingBatches.length === 0) {
    return { tasks: allTasks.map((t) => ({ ...t })), rebalancedCount: 0, endDate: fromDate };
  }

  // Cleanly detach pending batches from their previous dates without deleting underlying routine slots
  const { tasks: cleanedTasks } = detachGoalPlanFromTasks(allTasks, plan.id, true);
  const working: DailyTask[] = cleanedTasks.map((t) => ({
    ...t,
    goalBatches: t.goalBatches ? t.goalBatches.map((b) => ({ ...b })) : undefined,
  }));
  const usedIds = new Set(working.map((t) => t.id));

  const hasAnyMatching =
    fitMode === 'existing-slot' &&
    (masterSlots.some(
      (s) =>
        scoreSlotForGoalSubject(
          plan.subject,
          s.subject,
          s.defaultTask || '',
          plan.targetSlotTime,
          s.startTime
        ) > 0
    ) ||
      working.some(
        (t) =>
          t.date >= fromDate &&
          t.status !== 'Completed' &&
          scoreSlotForGoalSubject(plan.subject, t.subject, t.taskName, plan.targetSlotTime, t.startTime) >
            0
      ));

  const prefStart = cleanTimeDisplay(plan.preferredStart || '09:00');
  const prefMins = timeToMinutes(prefStart);
  const duration = Math.max(15, plan.durationMins || 30);

  let dayOffset = 0;
  let batchIdx = 0;
  let skippedStreak = 0;
  let lastDate = fromDate;

  while (batchIdx < pendingBatches.length && dayOffset < 365) {
    const dateStr = addDaysISO(fromDate, dayOffset);
    dayOffset += 1;
    if (holidaySet.has(dateStr)) continue;

    const batch = pendingBatches[batchIdx];
    const dayTasks = working.filter((t) => t.date === dateStr);
    const weekday = getDayOfWeekFromDate(dateStr);
    const masterDaySlots = masterSlots.filter((s) => s.dayOfWeek === weekday);

    if (fitMode === 'existing-slot') {
      const bestExisting = dayTasks
        .filter((t) => t.status !== 'Completed')
        .map((t) => ({
          task: t,
          score: scoreSlotForGoalSubject(
            plan.subject,
            t.subject,
            t.taskName,
            plan.targetSlotTime,
            t.startTime
          ),
          dist: Math.abs(timeToMinutes(t.startTime) - prefMins),
        }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.dist - b.dist)[0];

      if (bestExisting) {
        const idx = working.findIndex((t) => t.id === bestExisting.task.id);
        if (idx >= 0) {
          working[idx] = appendBatchToTask(working[idx], batch);
        }
        batchIdx += 1;
        skippedStreak = 0;
        lastDate = dateStr;
        continue;
      }

      const bestMaster = masterDaySlots
        .map((s) => ({
          slot: s,
          score: scoreSlotForGoalSubject(
            plan.subject,
            s.subject,
            s.defaultTask || '',
            plan.targetSlotTime,
            s.startTime
          ),
          dist: Math.abs(timeToMinutes(s.startTime) - prefMins),
        }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.dist - b.dist)[0];

      if (bestMaster && !hasTimeConflict(dayTasks, bestMaster.slot.startTime, bestMaster.slot.endTime).conflict) {
        let cid = `routine-goal-${plan.id}-${dateStr}-${batchIdx + 1}`;
        while (usedIds.has(cid)) cid = `${cid}-${Math.random().toString(36).slice(2, 6)}`;
        usedIds.add(cid);
        const baseName = bestMaster.slot.defaultTask || `${bestMaster.slot.subject} Study Session`;
        working.push({
          id: cid,
          date: dateStr,
          startTime: bestMaster.slot.startTime,
          endTime: bestMaster.slot.endTime,
          subject: bestMaster.slot.subject,
          taskName: `${baseName} · ${batch.batchLabel}`,
          status: 'Pending',
          notes: '',
          priority: bestMaster.slot.priority || plan.priority,
          refLink: '',
          sourcePreset: 'routine-slot',
          goalPlanId: plan.id,
          goalBatches: [batch],
        });
        batchIdx += 1;
        skippedStreak = 0;
        lastDate = dateStr;
        continue;
      }

      if (hasAnyMatching && skippedStreak < 14) {
        skippedStreak += 1;
        continue;
      }
    }

    const occupied = [
      ...dayTasks,
      ...masterDaySlots.map((s) => ({ id: s.id, startTime: s.startTime, endTime: s.endTime })),
    ];
    const prefEnd = minutesToTime(Math.min(23 * 60 + 55, timeToMinutes(prefStart) + duration));
    const safeSlot = findNextFreeSlotOnDate(occupied, prefStart, prefEnd);
    let cid = `goal-${plan.id}-${dateStr}-${batchIdx + 1}`;
    while (usedIds.has(cid)) cid = `${cid}-${Math.random().toString(36).slice(2, 6)}`;
    usedIds.add(cid);
    working.push({
      id: cid,
      date: dateStr,
      startTime: safeSlot.startTime,
      endTime: safeSlot.endTime,
      subject: plan.subject,
      taskName: batch.batchLabel,
      status: 'Pending',
      notes: `[Goal: ${plan.title} ${plan.startNum}–${plan.endNum} · ${plan.perDay}/day]`,
      priority: plan.priority,
      refLink: '',
      goalPlanId: plan.id,
      goalBatches: [batch],
    });
    batchIdx += 1;
    skippedStreak = 0;
    lastDate = dateStr;
  }

  return {
    tasks: working,
    rebalancedCount: batchIdx,
    endDate: lastDate,
  };
}

/**
 * Returns the next upcoming Sunday (rest day) strictly after `fromDate` (or +7 days if fromDate is Sunday).
 */
export function getNextSundayISO(fromDate: string): string {
  const dt = new Date(`${fromDate}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return addDaysISO(fromDate, 1);
  const dow = dt.getDay(); // 0 = Sunday
  const delta = dow === 0 ? 7 : 7 - dow;
  return addDaysISO(fromDate, delta);
}

/**
 * Pulls unfinished (Pending / In Progress) tasks from `sourceDate` (default yesterday)
 * into conflict-free free slots on `targetDate` (Today, Tomorrow, Rest Day/Sunday, or Custom Date),
 * optionally starting around `preferredStart` (e.g., '06:30', '14:00', '19:00').
 */
export function carryUnfinishedTasks(
  allTasks: DailyTask[],
  sourceDate: string,
  targetDate: string,
  preferredStart?: string
): {
  tasks: DailyTask[];
  movedCount: number;
  targetDate: string;
  summary: string;
} {
  const cloned = allTasks.map((t) => ({ ...t }));
  if (sourceDate === targetDate) {
    return {
      tasks: cloned,
      movedCount: 0,
      targetDate,
      summary: 'Source and target dates are identical.',
    };
  }

  const unfinished = cloned
    .filter((t) => t.date === sourceDate && t.status !== 'Completed')
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  if (unfinished.length === 0) {
    return {
      tasks: cloned,
      movedCount: 0,
      targetDate,
      summary: `No unfinished tasks found on ${sourceDate}.`,
    };
  }

  const cleanPref = preferredStart ? cleanTimeDisplay(preferredStart) : '';
  let cursorStartMins = cleanPref ? timeToMinutes(cleanPref) : -1;

  for (const task of unfinished) {
    const occupied = cloned.filter((t) => t.date === targetDate && t.id !== task.id);
    const duration = Math.max(15, timeToMinutes(task.endTime) - timeToMinutes(task.startTime));

    let desiredStart = task.startTime;
    let desiredEnd = task.endTime;
    if (cursorStartMins >= 0) {
      const clampedStart = Math.max(5 * 60, Math.min(23 * 60 + 40 - duration, cursorStartMins));
      desiredStart = minutesToTime(clampedStart);
      desiredEnd = minutesToTime(clampedStart + duration);
    }

    const safeSlot = findNextFreeSlotOnDate(occupied, desiredStart, desiredEnd, task.id);
    task.date = targetDate;
    task.startTime = safeSlot.startTime;
    task.endTime = safeSlot.endTime;
    if (!task.notes.includes('[Carried from')) {
      const tag = `[Carried from ${sourceDate}]`;
      task.notes = task.notes ? `${task.notes} · ${tag}` : tag;
    }

    if (cursorStartMins >= 0) {
      cursorStartMins = timeToMinutes(safeSlot.endTime);
    }
  }

  return {
    tasks: cloned,
    movedCount: unfinished.length,
    targetDate,
    summary: `Carried ${unfinished.length} unfinished task${unfinished.length > 1 ? 's' : ''} from ${sourceDate} into free slots on ${targetDate}${cleanPref ? ` (from ${formatTime12h(cleanPref)})` : ''}.`,
  };
}

/**
 * Rolls ALL unfinished (Pending / In Progress) tasks from any previous date
 * (`t.date < targetDate`) forward into conflict-free free slots on `targetDate`.
 * Existing completed tasks remain untouched in history.
 */
export function carryAllOverdueTasks(
  allTasks: DailyTask[],
  targetDate: string,
  preferredStart?: string
): {
  tasks: DailyTask[];
  movedCount: number;
  fromDates: string[];
  targetDate: string;
  summary: string;
} {
  const cloned = allTasks.map((t) => ({ ...t }));
  const overdue = cloned
    .filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.date < targetDate && t.status !== 'Completed')
    .sort((a, b) => a.date.localeCompare(b.date) || timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  if (overdue.length === 0) {
    return {
      tasks: cloned,
      movedCount: 0,
      fromDates: [],
      targetDate,
      summary: `No unfinished previous-day tasks before ${targetDate}.`,
    };
  }

  const fromDatesSet = new Set<string>();
  const cleanPref = preferredStart ? cleanTimeDisplay(preferredStart) : '';
  let cursorStartMins = cleanPref ? timeToMinutes(cleanPref) : -1;

  for (const task of overdue) {
    const originalDate = task.date;
    fromDatesSet.add(originalDate);
    const occupied = cloned.filter((t) => t.date === targetDate && t.id !== task.id);
    const duration = Math.max(15, timeToMinutes(task.endTime) - timeToMinutes(task.startTime));

    let desiredStart = task.startTime;
    let desiredEnd = task.endTime;
    if (cursorStartMins >= 0) {
      const clampedStart = Math.max(5 * 60, Math.min(23 * 60 + 40 - duration, cursorStartMins));
      desiredStart = minutesToTime(clampedStart);
      desiredEnd = minutesToTime(clampedStart + duration);
    }

    const safeSlot = findNextFreeSlotOnDate(occupied, desiredStart, desiredEnd, task.id);
    task.date = targetDate;
    task.startTime = safeSlot.startTime;
    task.endTime = safeSlot.endTime;
    if (!task.notes.includes('[Carried from')) {
      const tag = `[Carried from ${originalDate}]`;
      task.notes = task.notes ? `${task.notes} · ${tag}` : tag;
    }

    if (cursorStartMins >= 0) {
      cursorStartMins = timeToMinutes(safeSlot.endTime);
    }
  }

  const fromDates = Array.from(fromDatesSet).sort();
  return {
    tasks: cloned,
    movedCount: overdue.length,
    fromDates,
    targetDate,
    summary: `Shifted ${overdue.length} unfinished task${overdue.length > 1 ? 's' : ''} from ${fromDates.length === 1 ? fromDates[0] : `${fromDates.length} previous days`} to ${targetDate}.`,
  };
}

export interface SundayCatchUpPlan {
  sundayDate: string;
  weekStart: string;
  items: DailyTask[];
  totalPendingCount: number;
  nextGkDay: number | null;
  pendingPyqCount: number;
}

/**
 * Gathers unfinished tasks before the upcoming Sunday Catch-Up Buffer, ranked
 * by Eisenhower priority (Q1 -> Q4) and oldest date first, plus the next
 * unchecked 30-Day GK day so Sunday stays focused and high-impact.
 */
export function buildSundayCatchUpPlan(
  allTasks: DailyTask[],
  referenceDate: string,
  gkProgress?: Record<number, { done?: boolean; revised?: boolean }>,
  pyqProgress?: Record<string, { full?: boolean; english?: boolean; reasoning?: boolean; ga?: boolean }>,
  maxItems = 6
): SundayCatchUpPlan {
  const dayName = getDayOfWeekFromDate(referenceDate);
  const sundayDate = dayName === 'Sunday' ? referenceDate : getNextSundayISO(referenceDate);
  const weekStart = addDaysISO(sundayDate, -6);

  const priorityRank: Record<PriorityQuadrant, number> = {
    Q1: 0,
    Q2: 1,
    Q3: 2,
    Q4: 3,
  };

  const pending = (Array.isArray(allTasks) ? allTasks : [])
    .filter((t) => t && t.status !== 'Completed' && t.date < sundayDate && t.date >= weekStart)
    .sort((a, b) => {
      const pa = priorityRank[a.priority] ?? 2;
      const pb = priorityRank[b.priority] ?? 2;
      if (pa !== pb) return pa - pb;
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.startTime.localeCompare(b.startTime);
    });

  let nextGkDay: number | null = null;
  if (gkProgress) {
    for (let d = 1; d <= 30; d += 1) {
      if (!gkProgress[d]?.done) {
        nextGkDay = d;
        break;
      }
    }
  }

  let pendingPyqCount = 0;
  if (pyqProgress) {
    for (const p of Object.values(pyqProgress)) {
      if (p && (p.english || p.reasoning || p.ga) && !p.full) {
        pendingPyqCount += 1;
      }
    }
  }

  return {
    sundayDate,
    weekStart,
    items: pending.slice(0, maxItems),
    totalPendingCount: pending.length,
    nextGkDay,
    pendingPyqCount,
  };
}
