import assert from 'node:assert/strict';
import test from 'node:test';
import type { DailyTask } from '../types/study';
import { GK_30_DAY_CHECKLIST, PDF_ROUTINE_PRESETS } from '../data/pdfRoutines';
import {
  addDaysISO,
  buildGoalRangeTasks,
  buildMultiSubjectGoalPlans,
  buildSundayCatchUpPlan,
  carryAllOverdueTasks,
  carryUnfinishedTasks,
  cleanTimeDisplay,
  compressToEmergencyDay,
  computeAnalytics,
  computeGkStats,
  computeGoalPlanProgress,
  detachGoalPlanFromTasks,
  expandPdfCaseToWeeklyRoutine,
  findFreeTimeGaps,
  findNextFreeSlotOnDate,
  flipMasterRoutineChronotype,
  generateDailyTasksForDate,
  getNextSundayISO,
  hasTimeConflict,
  isSafeHttpUrl,
  rebalanceGoalPlanTasks,
  shiftDayRoutine,
  shiftSingleTask,
  timeToMinutes,
} from './routineEngine';
import {
  analyzeTranscriptionRedPen,
  build90DayHeatmap,
  calculateNegativePenalty,
  calculateShorthandAccuracy,
  calculateTypingNetWpm,
  computeExamDayMode,
  computeExamFormAlerts,
  computeMonthlyConsistencyCard,
  computePracticeSplit,
  computePreExamTaper,
  computeScoreGapForecast,
  computeSleepCorrelation,
  computeSm2NextReview,
  computeStenoAttendanceStats,
  computeSyllabusProgress,
  computeWeeklySubjectHours,
  computeWeeklySummary,
  computeWeeklyWeakSubject,
  computeWpmRampPlan,
  createDefaultExtras,
  detectExternalLauncher,
  detectForgottenSubjects,
  detectTaskResultKind,
  evaluateEssayStructure,
  evaluateExamShiftBioClock,
  evaluateGuessExpectation,
  filterTasksDirectory,
  formatWhatsAppSchedule,
  getMockExamTemplate,
  isStenoTargetExam,
  parseFlashcardsCsv,
  recommendRoutineCase,
} from './studyToolkit';
import {
  ALL_PYQ_SHIFTS,
  PYQ_PYCT_ITEMS,
  autoSyncCompletedTask,
  computePyqSummary,
} from '../data/pyqCatalog';

test('PDF bundle contains all 4 cases and all 30 GK days', () => {
  assert.equal(PDF_ROUTINE_PRESETS.length, 4);
  assert.equal(GK_30_DAY_CHECKLIST.length, 30);
  assert.equal(GK_30_DAY_CHECKLIST[0].label, 'Day 01');
  assert.equal(GK_30_DAY_CHECKLIST[29].label, 'Day 30');
});

test('time cleaning and minute math handle 12h and 24h formats', () => {
  assert.equal(cleanTimeDisplay('06:15 AM'), '06:15');
  assert.equal(cleanTimeDisplay('01:45 PM'), '13:45');
  assert.equal(cleanTimeDisplay('12:00 AM'), '00:00');
  assert.equal(cleanTimeDisplay('12:30 PM'), '12:30');
  assert.equal(timeToMinutes('08:30'), 510);
});

test('time conflict detection catches overlaps and allows adjacent slots', () => {
  const existing = [{ id: '1', startTime: '08:00', endTime: '11:00' }];
  assert.equal(hasTimeConflict(existing, '10:30', '12:00').conflict, true);
  assert.equal(hasTimeConflict(existing, '11:00', '12:00').conflict, false);
  assert.equal(hasTimeConflict(existing, '09:00', '08:30').conflict, true);
});

test('Case 3 dual routine runs CBT Survival on weekdays and Full Mock on Saturday & Sunday', () => {
  const weekly = expandPdfCaseToWeeklyRoutine('case-3-dual-ahc-dhc', false);
  const monAfternoon = weekly.find((s) => s.dayOfWeek === 'Monday' && s.startTime === '16:00');
  const satAfternoon = weekly.find((s) => s.dayOfWeek === 'Saturday' && s.startTime === '16:00');
  const sunAfternoon = weekly.find((s) => s.dayOfWeek === 'Sunday' && s.startTime === '16:00');
  assert.ok(monAfternoon?.defaultTask?.includes('CBT Survival Slot'));
  assert.ok(satAfternoon?.defaultTask?.includes('CBT Survival Full Mock'));
  assert.ok(sunAfternoon?.defaultTask?.includes('CBT Survival Full Mock'));
});

test('generateDailyTasksForDate produces non-overlapping ordered tasks', () => {
  const weekly = expandPdfCaseToWeeklyRoutine('case-1-ahc-ps', false);
  const tasks = generateDailyTasksForDate(weekly, '2026-12-14', 'case-1-ahc-ps');
  assert.ok(tasks.length >= 7);
  for (let i = 1; i < tasks.length; i++) {
    assert.ok(timeToMinutes(tasks[i].startTime) >= timeToMinutes(tasks[i - 1].endTime));
  }
});

test('computeAnalytics calculates rate, streak (with frozen exam days), duration, and average score', () => {
  const tasks = [
    {
      id: 't1',
      date: '2026-12-10',
      startTime: '06:15',
      endTime: '07:15',
      subject: 'Shorthand',
      taskName: 'Dictation',
      status: 'Completed' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 't2',
      date: '2026-12-12',
      startTime: '08:00',
      endTime: '10:00',
      subject: 'English',
      taskName: 'Grammar',
      status: 'Completed' as const,
      notes: '',
      priority: 'Q2' as const,
      refLink: '',
    },
  ];
  const reflections = [{ date: '2026-12-12', score: '9', journal: 'Focused', sleepHours: 8 }];
  const stats = computeAnalytics(tasks, reflections, '2026-12-12', ['2026-12-11']);
  assert.equal(stats.total, 2);
  assert.equal(stats.completed, 2);
  assert.equal(stats.rateNumber, 100);
  assert.equal(stats.currentStreak, 2); // Dec 11 frozen preserved streak back to Dec 10!
  assert.equal(stats.avgScore, '9.0');
});

test('computeGkStats computes completion percentages accurately', () => {
  const stats = computeGkStats({
    1: { done: true, revised: true },
    2: { done: true, revised: false },
    3: { done: true, revised: true },
  });
  assert.equal(stats.doneCount, 3);
  assert.equal(stats.revisedCount, 2);
  assert.equal(stats.percentDone, 10);
});

test('URL validators block unsafe schemes and auto-slot finds conflict-free pockets', () => {
  assert.equal(isSafeHttpUrl('https://ranjan-pathshala.github.io/Skill/'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  const slot = findNextFreeSlotOnDate(
    [{ id: '1', startTime: '09:00', endTime: '10:00' }],
    '09:00',
    '09:30'
  );
  assert.equal(slot.startTime, '10:00');
  assert.equal(slot.endTime, '10:30');
});

test('studyToolkit external launcher, case recommender, practice split, and negative penalty', () => {
  assert.equal(detectExternalLauncher('Shorthand Session 1', '110 WPM Dictation')?.platform, 'rp-skill');
  assert.equal(detectExternalLauncher('Full 2-Hour Mock CBT', 'SSC Mock')?.platform, 'testbook');
  assert.equal(detectExternalLauncher('30-Day GK', 'Polity Preamble'), null);

  assert.equal(recommendRoutineCase(152, 105, 3).caseId, 'case-4-ssc-cbt-reset');
  assert.equal(recommendRoutineCase(182, 112, 2.5).caseId, 'case-3-dual-ahc-dhc');

  const split = computePracticeSplit([
    {
      id: 'a',
      date: '2026-12-12',
      startTime: '11:00',
      endTime: '12:00',
      subject: 'Shorthand',
      taskName: 'Dictation',
      status: 'Pending',
      notes: '',
      priority: 'Q1',
      refLink: '',
    },
    {
      id: 'b',
      date: '2026-12-12',
      startTime: '13:45',
      endTime: '15:45',
      subject: 'CBT Mock',
      taskName: 'Testbook Mock',
      status: 'Pending',
      notes: '',
      priority: 'Q1',
      refLink: '',
    },
  ]);
  assert.equal(split.rpSkillMins, 60);
  assert.equal(split.testbookMins, 120);

  const pen = calculateNegativePenalty(16, 8, 0.25);
  assert.equal(pen.totalPenalty, 4);
  assert.equal(pen.guessLeak, 2);
});

test('studyToolkit essay structure, WhatsApp formatter, and sleep correlation', () => {
  const essay = evaluateEssayStructure(
    'One two three four five',
    Array(250).fill('word').join(' '),
    'End'
  );
  assert.equal(essay.totalWords, 256);
  assert.equal(essay.overLimit, true);

  const tasks = [
    {
      id: 't-wa-1',
      date: '2026-12-12',
      startTime: '06:15',
      endTime: '07:15',
      subject: 'Vocab',
      taskName: 'Blackbook',
      status: 'Completed' as const,
      notes: 'Done',
      priority: 'Q1' as const,
      refLink: '',
    },
  ];

  const wa = formatWhatsAppSchedule('2026-12-12', tasks, 'Ranjan');
  assert.ok(wa.includes('*Ranjan Pathshala · 2026-12-12*') && wa.includes('[x]'));

  const corr = computeSleepCorrelation(tasks, [
    { date: '2026-12-12', score: '9', journal: '', sleepHours: 8 },
  ]);
  assert.equal(corr.wellRestedRate, 100);
  assert.equal(corr.trackedDays, 1);
});

test('busy reschedule engine shifts single slot and whole routine conflict-free', () => {
  assert.equal(addDaysISO('2026-12-12', 1), '2026-12-13');
  const sampleTasks = [
    {
      id: 'd1',
      date: '2026-12-12',
      startTime: '08:00',
      endTime: '09:00',
      subject: 'Shorthand',
      taskName: 'Done already',
      status: 'Completed' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 'p1',
      date: '2026-12-12',
      startTime: '11:00',
      endTime: '12:00',
      subject: 'English',
      taskName: 'Grammar',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 'p2',
      date: '2026-12-12',
      startTime: '14:00',
      endTime: '15:00',
      subject: 'GK',
      taskName: 'Polity',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q2' as const,
      refLink: '',
    },
    {
      id: 'tom1',
      date: '2026-12-13',
      startTime: '11:00',
      endTime: '12:00',
      subject: 'Existing Tomorrow',
      taskName: 'Occupied slot',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
  ];

  // Single slot to next day auto-avoids 11:00-12:00 conflict on Dec 13
  const singleRes = shiftSingleTask(sampleTasks, 'p1', { mode: 'next-day' });
  assert.equal(singleRes.updatedTask?.date, '2026-12-13');
  assert.equal(singleRes.updatedTask?.startTime, '12:00');
  assert.equal(singleRes.updatedTask?.endTime, '13:00');

  // Move all pending today to next day leaves Completed task on Dec 12
  const moveRes = shiftDayRoutine(sampleTasks, '2026-12-12', { mode: 'move-pending-next-day' });
  assert.equal(moveRes.movedCount, 2);
  assert.equal(moveRes.tasks.find((t) => t.id === 'd1')?.date, '2026-12-12');
  assert.equal(moveRes.tasks.find((t) => t.id === 'p1')?.date, '2026-12-13');
  assert.equal(moveRes.tasks.find((t) => t.id === 'p2')?.date, '2026-12-13');

  // Cascade forward +1 day moves tom1 -> Dec 14 first, then p1/p2 -> Dec 13 at original times!
  const cascadeRes = shiftDayRoutine(sampleTasks, '2026-12-12', { mode: 'cascade-forward-1-day' });
  assert.equal(cascadeRes.movedCount, 3);
  assert.equal(cascadeRes.tasks.find((t) => t.id === 'tom1')?.date, '2026-12-14');
  assert.equal(cascadeRes.tasks.find((t) => t.id === 'p1')?.date, '2026-12-13');
  assert.equal(cascadeRes.tasks.find((t) => t.id === 'p1')?.startTime, '11:00');

  // Shift later today by +60 mins
  const laterRes = shiftDayRoutine(sampleTasks, '2026-12-12', {
    mode: 'shift-later-today',
    offsetMins: 60,
  });
  assert.equal(laterRes.tasks.find((t) => t.id === 'p1')?.startTime, '12:00');
  assert.equal(laterRes.tasks.find((t) => t.id === 'p2')?.startTime, '15:00');
});

test('SM-2 spaced repetition, CSV flashcard import, forgetting curve, shorthand & typing calculators, and 90-day heatmap', () => {
  const sm2 = computeSm2NextReview(
    { id: 'c1', question: 'Q', answer: 'A' },
    4,
    '2026-12-12'
  );
  assert.equal(sm2.intervalDays, 1);
  assert.equal(sm2.nextReviewDate, '2026-12-13');

  const sm2Second = computeSm2NextReview(
    { id: 'c1', question: 'Q', answer: 'A', repetitions: 1, intervalDays: 1, easeFactor: 2.5 },
    5,
    '2026-12-13'
  );
  assert.equal(sm2Second.intervalDays, 8);

  const imported = parseFlashcardsCsv('Question,Answer,Subject\nArt 21,Right to Life,Polity\nArt 32,Writs,Polity');
  assert.equal(imported.length, 2);
  assert.equal(imported[0].subject, 'Polity');

  const stale = detectForgottenSubjects([], {}, '2026-12-12', 7);
  assert.ok(stale.length >= 4);

  const steno = calculateShorthandAccuracy(550, 5, 4, 120);
  assert.equal(steno.totalErrors, 7);
  assert.equal(steno.dhcPenaltyMarks, 28);
  assert.equal(steno.dhcNetMarks, 92);
  assert.equal(steno.dhcPass, true);

  const typing = calculateTypingNetWpm(450, 10, 10, 25);
  assert.equal(typing.grossWpm, 45);
  assert.equal(typing.netWpm, 44);
  assert.ok(typing.accuracyPct > 97);

  const heatmap = build90DayHeatmap(
    [
      {
        id: 'h1',
        date: '2026-12-12',
        startTime: '08:00',
        endTime: '09:00',
        subject: 'GK',
        taskName: 'Rev',
        status: 'Completed',
        notes: '',
        priority: 'Q1',
        refLink: '',
      },
    ],
    '2026-12-12'
  );
  assert.equal(heatmap.length, 90);
  assert.equal(heatmap[89].completed, 1);
  assert.equal(heatmap[89].level, 1);
});

test('v7 routine helpers: free gaps, emergency 3h compression, and chronotype flip', () => {
  const sampleTasks = [
    {
      id: 't1',
      date: '2026-12-12',
      startTime: '08:00',
      endTime: '11:00',
      subject: 'Class',
      taskName: 'Live class',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q2' as const,
      refLink: '',
    },
    {
      id: 't2',
      date: '2026-12-12',
      startTime: '12:00',
      endTime: '13:00',
      subject: '30-Day GK',
      taskName: 'Polity',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 't3',
      date: '2026-12-12',
      startTime: '13:45',
      endTime: '15:45',
      subject: 'CBT Mock',
      taskName: 'Full Mock',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 't4',
      date: '2026-12-12',
      startTime: '18:00',
      endTime: '19:30',
      subject: 'Shorthand',
      taskName: '100 WPM Dictation',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 't5',
      date: '2026-12-12',
      startTime: '20:00',
      endTime: '21:00',
      subject: 'Revision',
      taskName: 'Extra notes',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q3' as const,
      refLink: '',
    },
  ];

  const gaps = findFreeTimeGaps(sampleTasks, 30);
  assert.ok(gaps.some((g) => g.startTime === '11:00' && g.endTime === '12:00' && g.durationMins === 60));
  assert.ok(gaps.some((g) => g.startTime === '15:45' && g.endTime === '18:00'));

  const emergency = compressToEmergencyDay(sampleTasks, '2026-12-12');
  assert.ok(emergency.keptEssentialCount >= 2 && emergency.keptEssentialCount <= 3);
  assert.ok(emergency.deferredCount >= 2);
  assert.equal(
    emergency.tasks.filter((t) => t.date === '2026-12-13').length,
    emergency.deferredCount
  );

  const weekly = expandPdfCaseToWeeklyRoutine('case-1-ahc-ps', false);
  const nightOwl = flipMasterRoutineChronotype(weekly, 'night-owl');
  const firstMon = nightOwl.find((s) => s.dayOfWeek === 'Monday');
  assert.ok(firstMon && timeToMinutes(firstMon.startTime) >= 9 * 60);
});

test('v7 toolkit helpers: red-pen checker, WPM ramp, guess tracker, and taper mode', () => {
  const redPen = analyzeTranscriptionRedPen(
    'the court heard the petition of i and ordered status quo  immediately'
  );
  assert.ok(redPen.issues.length >= 3);
  assert.ok(redPen.issues.some((i) => i.type === 'capitalization'));
  assert.ok(redPen.issues.some((i) => i.type === 'punctuation'));

  const ramp = computeWpmRampPlan(85, 110, 2.2);
  assert.equal(ramp.accuracyGatePassed, true);
  assert.ok(ramp.steps.length >= 4);
  assert.equal(ramp.steps[0].tierWpm, 80);
  assert.equal(ramp.steps[0].status, 'achieved');

  const guessGood = evaluateGuessExpectation(7, 3, 1, 0.25);
  assert.equal(guessGood.verdict, 'keep-guessing');
  assert.equal(guessGood.accuracyPct, 70);

  const guessBad = evaluateGuessExpectation(1, 9, 1, 0.25);
  assert.equal(guessBad.verdict, 'stop-guessing');

  const taper = computePreExamTaper(
    [{ id: 'e1', title: 'AHC PS Stage-II', date: '2026-12-17' }],
    '2026-12-12',
    false
  );
  assert.equal(taper.active, true);
  assert.equal(taper.reason, 'auto');
  assert.equal(taper.daysLeft, 5);
});

test('v8 toolkit helpers: exam-specific mock templates, conditional steno detection, and syllabus progress', () => {
  const bank = getMockExamTemplate('banking-pre');
  assert.equal(bank.totalMax, 100);
  assert.equal(bank.sections[0].label, 'English Lang');
  assert.equal(bank.sections[2].max, 35);

  const fallback = getMockExamTemplate('unknown-id');
  assert.equal(fallback.id, 'ssc-steno');
  assert.equal(fallback.totalMax, 200);

  assert.equal(isStenoTargetExam('AHC PS Only'), true);
  assert.equal(isStenoTargetExam('Delhi HC SPA Only'), true);
  assert.equal(isStenoTargetExam('SSC Steno / Judiciary'), true);
  assert.equal(isStenoTargetExam('Banking PO / IBPS / SBI'), false);
  assert.equal(isStenoTargetExam('UPSC / State PCS'), false);

  const emptySyl = computeSyllabusProgress('banking-pre', {}, []);
  assert.equal(emptySyl.doneCount, 0);
  assert.equal(emptySyl.pct, 0);
  assert.ok(emptySyl.totalCount >= 12);

  const partialSyl = computeSyllabusProgress(
    'banking-pre',
    { 'bank-1': true, 'bank-2': true, 'custom-1': true },
    [{ id: 'custom-1', trackId: 'banking-pre', subject: 'Quant', topic: 'Boat & Stream' }]
  );
  assert.equal(partialSyl.doneCount, 3);
  assert.equal(partialSyl.totalCount, emptySyl.totalCount + 1);
  assert.ok(partialSyl.pct > 0);
});

test('v9 Goal Range Auto-Scheduler splits 1-200 at 20/day across 10 conflict-free days', () => {
  // Sunday 2026-12-13 has an existing task at 09:00-10:00, and Monday 2026-12-14 has a Master Routine slot at 09:00-10:00
  const built = buildGoalRangeTasks({
    planId: 'goal-syno-1',
    title: 'Synonyms',
    subject: 'English',
    startNum: 1,
    endNum: 200,
    perDay: 20,
    durationMins: 30,
    startDate: '2026-12-13',
    preferredStart: '09:00',
    priority: 'Q1',
    skipHolidays: true,
    holidayDates: ['2026-12-15'],
    existingTasks: [
      {
        id: 'existing-day1',
        date: '2026-12-13',
        startTime: '09:00',
        endTime: '10:00',
        subject: 'GK',
        taskName: 'Morning GK',
        status: 'Pending',
        notes: '',
        priority: 'Q1',
        refLink: '',
      },
    ],
    masterSlots: [
      {
        id: 'ms-mon-1',
        dayOfWeek: 'Monday',
        startTime: '09:00',
        endTime: '10:00',
        subject: 'Quant',
        defaultTask: 'Quant Drills',
        priority: 'Q1',
      },
    ],
  });

  assert.equal(built.dayCount, 10);
  assert.equal(built.tasks.length, 10);
  assert.equal(built.tasks[0].taskName, 'Synonyms (1–20)');
  assert.equal(built.tasks[0].date, '2026-12-13');
  // Must avoid 09:00-10:00 existing task on Day 1
  assert.equal(built.tasks[0].startTime, '10:00');
  assert.equal(built.tasks[0].endTime, '10:30');
  // Day 2 (Monday 2026-12-14) must avoid 09:00-10:00 Master Routine slot
  assert.equal(built.tasks[1].taskName, 'Synonyms (21–40)');
  assert.equal(built.tasks[1].date, '2026-12-14');
  assert.equal(built.tasks[1].startTime, '10:00');
  // Holiday 2026-12-15 skipped -> Batch 3 goes to 2026-12-16
  assert.equal(built.tasks[2].date, '2026-12-16');
  assert.equal(built.tasks[9].taskName, 'Synonyms (181–200)');

  // Mark 2 batches completed and check progress
  const modified = built.tasks.map((t, idx) =>
    idx < 2 ? { ...t, status: 'Completed' as const } : t
  );
  const progress = computeGoalPlanProgress(built.plan, modified);
  assert.equal(progress.completedBatches, 2);
  assert.equal(progress.completedItems, 40);
  assert.equal(progress.totalItems, 200);
  assert.equal(progress.pct, 20);
});

test('v10 Custom Case expansion supports user-created Case 5 alongside 4 PDF cases', () => {
  const customCase = {
    id: 'custom-case-5',
    caseNumber: 5,
    shortTitle: 'Case 5: SSC CGL Mains',
    title: 'Case 5: SSC CGL Mains + Typing Routine',
    targetSummary: '330+ / 390 Tier-II Target',
    accentHex: '#0F766E',
    isCustom: true,
    tips: [{ title: 'Daily Mock', detail: 'Take 1 sectional mock every morning.' }],
    rows: [
      {
        startTime: '07:00',
        endTime: '08:30',
        displaySlot: '07:00 – 08:30 AM',
        weekdaySubject: 'Quant',
        weekdayTask: 'Arithmetic & Geometry 40 PYQs',
        saturdaySubject: 'Quant Mock',
        saturdayTask: 'Full Tier-II Quant Sectional',
        sundaySubject: 'Rest',
        sundayTask: 'Holiday / Rest',
        priority: 'Q1' as const,
      },
    ],
  };

  const slots = expandPdfCaseToWeeklyRoutine('custom-case-5', false, [customCase]);
  // 5 weekdays + Saturday (Sunday Holiday/Rest excluded when includeBreaks=false)
  assert.equal(slots.length, 6);
  assert.equal(slots[0].subject, 'Quant');
  assert.equal(slots[5].dayOfWeek, 'Saturday');
});

test('v10 Multi-Subject Goal Auto-Fit schedules English, Reasoning & GK conflict-free and rebalances missed batches', () => {
  const res = buildMultiSubjectGoalPlans(
    [
      {
        planId: 'eng-1',
        title: 'Synonyms',
        subject: 'English',
        startNum: 1,
        endNum: 60,
        perDay: 20,
        durationMins: 30,
        startDate: '2026-12-13',
        preferredStart: '08:30',
        priority: 'Q1',
        skipHolidays: true,
      },
      {
        planId: 'reas-1',
        title: 'Number Series Qs',
        subject: 'Reasoning',
        startNum: 1,
        endNum: 90,
        perDay: 30,
        durationMins: 30,
        startDate: '2026-12-13',
        preferredStart: '08:30', // same preferred time -> must auto-shift after English!
        priority: 'Q1',
        skipHolidays: true,
      },
      {
        planId: 'gk-1',
        title: 'Polity Articles',
        subject: 'GK & GS',
        startNum: 1,
        endNum: 45,
        perDay: 15,
        durationMins: 30,
        startDate: '2026-12-13',
        preferredStart: '08:30', // must auto-shift after Reasoning!
        priority: 'Q2',
        skipHolidays: true,
      },
    ],
    [],
    [],
    []
  );

  assert.equal(res.plans.length, 3);
  assert.equal(res.totalAddedSlots, 9); // 3 days x 3 subjects
  const day1 = res.tasks.filter((t) => t.date === '2026-12-13');
  assert.equal(day1.length, 3);
  assert.equal(day1[0].subject, 'English');
  assert.equal(day1[0].startTime, '08:30');
  assert.equal(day1[1].subject, 'Reasoning');
  assert.equal(day1[1].startTime, '09:00');
  assert.equal(day1[2].subject, 'GK & GS');
  assert.equal(day1[2].startTime, '09:30');

  // Mark English batch 1 completed, simulate user missed Dec 14, rebalance English from Dec 15
  const withCompleted = res.tasks.map((t) =>
    t.goalPlanId === 'eng-1' && t.date === '2026-12-13' ? { ...t, status: 'Completed' as const } : t
  );
  const rebalanced = rebalanceGoalPlanTasks(res.plans[0], withCompleted, [], '2026-12-15', []);
  assert.equal(rebalanced.rebalancedCount, 2);
  const engTasks = rebalanced.tasks
    .filter((t) => t.goalPlanId === 'eng-1')
    .sort((a, b) => a.date.localeCompare(b.date));
  assert.equal(engTasks[0].date, '2026-12-13'); // completed kept untouched
  assert.equal(engTasks[1].date, '2026-12-15'); // shifted forward to Dec 15
  assert.equal(engTasks[2].date, '2026-12-16'); // shifted forward to Dec 16
});

test('v11 Apps Script envelope formats route, method, token, and parsed body safely', async () => {
  const { buildAppsScriptEnvelope, isAppsScriptBackend } = await import('../services/api');
  assert.equal(typeof isAppsScriptBackend(), 'boolean');
  const raw = buildAppsScriptEnvelope(
    '/api/tasks/goal-range',
    'post',
    'tok_abc123',
    JSON.stringify({ title: 'Synonyms', startNum: 1, endNum: 200, perDay: 20 })
  );
  const parsed = JSON.parse(raw);
  assert.equal(parsed.route, '/api/tasks/goal-range');
  assert.equal(parsed.method, 'POST');
  assert.equal(parsed.token, 'tok_abc123');
  assert.equal(parsed.body.title, 'Synonyms');
  assert.equal(parsed.body.perDay, 20);
});

test('v12 Zero browser storage in src/ and in-memory API cache helper works', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { clearApiCache } = await import('../services/api');
  assert.equal(typeof clearApiCache, 'function');
  clearApiCache();

  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) out.push(full);
    }
    return out;
  };

  const files = walk(path.resolve('src'));
  const offenders: string[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    if (/\b(localStorage|sessionStorage|indexedDB)\s*\./.test(content)) {
      offenders.push(file);
    }
  }
  assert.deepEqual(offenders, []);
});

test('v13 Unified Tasks & Goals directory filters Upcoming/Today/Overdue/Completed/Search and zero ICS code remains', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  const sample = [
    {
      id: 'past-1',
      date: '2026-12-10',
      startTime: '08:00',
      endTime: '09:00',
      subject: 'English',
      taskName: 'Synonyms (1-20)',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 'today-1',
      date: '2026-12-13',
      startTime: '09:00',
      endTime: '09:30',
      subject: 'Reasoning',
      taskName: 'Number Series',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 'up-1',
      date: '2026-12-15',
      startTime: '10:00',
      endTime: '10:30',
      subject: 'English',
      taskName: 'Synonyms (21-40)',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 'done-1',
      date: '2026-12-12',
      startTime: '11:00',
      endTime: '12:00',
      subject: 'GK & GS',
      taskName: 'Polity Articles',
      status: 'Completed' as const,
      notes: '',
      priority: 'Q2' as const,
      refLink: '',
    },
  ];

  assert.deepEqual(
    filterTasksDirectory(sample, '2026-12-13', 'upcoming').map((t) => t.id),
    ['today-1', 'up-1']
  );
  assert.deepEqual(
    filterTasksDirectory(sample, '2026-12-13', 'today').map((t) => t.id),
    ['today-1']
  );
  assert.deepEqual(
    filterTasksDirectory(sample, '2026-12-13', 'overdue').map((t) => t.id),
    ['past-1']
  );
  assert.deepEqual(
    filterTasksDirectory(sample, '2026-12-13', 'completed').map((t) => t.id),
    ['done-1']
  );
  assert.deepEqual(
    filterTasksDirectory(sample, '2026-12-13', 'all', 'synonyms', 'English').map((t) => t.id),
    ['past-1', 'up-1']
  );

  // Confirm zero .ics export code remains anywhere in src/
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) out.push(full);
    }
    return out;
  };
  const icsMatches: string[] = [];
  for (const file of walk(path.resolve('src'))) {
    const content = fs.readFileSync(file, 'utf8');
    if (/generateRoutineIcs|generateWeeklyRoutineIcs|Day \.ics|Week \.ics|text\/calendar/i.test(content)) {
      icsMatches.push(file);
    }
  }
  assert.deepEqual(icsMatches, []);
});

test('v14 Carry Unfinished Tasks pulls yesterday pending tasks to Today, Sunday Rest Day, and preferred time slot conflict-free', () => {
  // 2026-12-10 is Thursday -> next Sunday is 2026-12-13
  assert.equal(getNextSundayISO('2026-12-10'), '2026-12-13');
  // 2026-12-13 is Sunday -> next Sunday is 2026-12-20
  assert.equal(getNextSundayISO('2026-12-13'), '2026-12-20');

  const sample = [
    {
      id: 'y-done',
      date: '2026-12-11',
      startTime: '06:15',
      endTime: '07:15',
      subject: 'English',
      taskName: 'Completed Yesterday',
      status: 'Completed' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 'y-pend-1',
      date: '2026-12-11',
      startTime: '09:00',
      endTime: '10:00',
      subject: 'Reasoning',
      taskName: 'Series Drill',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 'y-pend-2',
      date: '2026-12-11',
      startTime: '11:00',
      endTime: '11:30',
      subject: 'GK & GS',
      taskName: 'Polity Revision',
      status: 'In Progress' as const,
      notes: '',
      priority: 'Q2' as const,
      refLink: '',
    },
    {
      id: 'today-busy',
      date: '2026-12-12',
      startTime: '19:00',
      endTime: '20:00',
      subject: 'Shorthand',
      taskName: 'Dictation Slot',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
  ];

  // Carry to Today starting at 19:00 -> must skip occupied 19:00-20:00 and stack 20:00-21:00 & 21:00-21:30
  const carriedToday = carryUnfinishedTasks(sample, '2026-12-11', '2026-12-12', '19:00');
  assert.equal(carriedToday.movedCount, 2);
  assert.equal(carriedToday.tasks.find((t) => t.id === 'y-done')?.date, '2026-12-11');
  const p1 = carriedToday.tasks.find((t) => t.id === 'y-pend-1');
  const p2 = carriedToday.tasks.find((t) => t.id === 'y-pend-2');
  assert.equal(p1?.date, '2026-12-12');
  assert.equal(p1?.startTime, '20:00');
  assert.equal(p1?.endTime, '21:00');
  assert.ok(p1?.notes.includes('[Carried from 2026-12-11]'));
  assert.equal(p2?.date, '2026-12-12');
  assert.equal(p2?.startTime, '21:00');
  assert.equal(p2?.endTime, '21:30');

  // Carry to next Sunday rest day (2026-12-13)
  const restDay = getNextSundayISO('2026-12-12');
  const carriedRest = carryUnfinishedTasks(sample, '2026-12-11', restDay, '10:00');
  assert.equal(carriedRest.movedCount, 2);
  assert.equal(carriedRest.tasks.find((t) => t.id === 'y-pend-1')?.date, '2026-12-13');
  assert.equal(carriedRest.tasks.find((t) => t.id === 'y-pend-1')?.startTime, '10:00');
});

test('v14 Auto-Tick Engine syncs PYQ shifts, PYCT chapters, 30-Day GK, and Syllabus topics via linkedTracker and smart text match', () => {
  assert.ok(ALL_PYQ_SHIFTS.length >= 100);
  assert.equal(PYQ_PYCT_ITEMS.length, 24);
  const firstSteno = ALL_PYQ_SHIFTS.find((s) => s.part === 'steno')!;
  const baseExtras = createDefaultExtras();

  // 1a. Explicit linkedTracker: PYQ Shift English only
  const resEng = autoSyncCompletedTask(
    {
      id: 't-eng',
      date: '2026-12-12',
      startTime: '10:00',
      endTime: '11:00',
      subject: 'English',
      taskName: 'Steno English Sectional',
      status: 'Completed',
      notes: '',
      priority: 'Q1',
      refLink: '',
      linkedTracker: { kind: 'pyq-shift', id: firstSteno.id, section: 'english' },
    },
    {},
    baseExtras,
    'ssc-steno'
  );
  assert.equal(resEng.extrasPatch.pyqProgress?.[firstSteno.id]?.english, true);
  assert.equal(resEng.extrasPatch.pyqProgress?.[firstSteno.id]?.full, false);
  assert.ok(resEng.matchedLabels.length >= 1);

  // 1b. Explicit linkedTracker: PYQ Shift Full CBT ticks english, reasoning, ga, and full
  const resFull = autoSyncCompletedTask(
    {
      id: 't-full',
      date: '2026-12-12',
      startTime: '13:45',
      endTime: '15:45',
      subject: 'CBT Mock',
      taskName: 'Steno Full CBT',
      status: 'Completed',
      notes: '',
      priority: 'Q1',
      refLink: '',
      linkedTracker: { kind: 'pyq-shift', id: firstSteno.id, section: 'full' },
    },
    {},
    baseExtras,
    'ssc-steno'
  );
  assert.equal(resFull.extrasPatch.pyqProgress?.[firstSteno.id]?.full, true);
  assert.equal(resFull.extrasPatch.pyqProgress?.[firstSteno.id]?.english, true);
  assert.equal(resFull.extrasPatch.pyqProgress?.[firstSteno.id]?.reasoning, true);
  assert.equal(resFull.extrasPatch.pyqProgress?.[firstSteno.id]?.ga, true);

  const summary = computePyqSummary(
    resFull.extrasPatch.pyqProgress,
    resFull.extrasPatch.pyqPyctProgress,
    resFull.extrasPatch.pyqPystProgress
  );
  assert.equal(summary.stenoDone, 1);

  // 2. Smart text matching (no linkedTracker) -> Shift date + English
  const smartShift = autoSyncCompletedTask(
    {
      id: 't-smart-1',
      date: '2026-12-12',
      startTime: '10:00',
      endTime: '11:00',
      subject: 'English',
      taskName: 'SSC Steno 09 Sep 2026 Shift 1 English PYQ',
      status: 'Completed',
      notes: '',
      priority: 'Q1',
      refLink: '',
    },
    {},
    baseExtras,
    'ssc-steno'
  );
  assert.equal(smartShift.extrasPatch.pyqProgress?.[firstSteno.id]?.english, true);

  // 3. Smart text matching -> 30-Day GK Day 05
  const smartGk = autoSyncCompletedTask(
    {
      id: 't-smart-gk',
      date: '2026-12-12',
      startTime: '12:00',
      endTime: '13:00',
      subject: '30-Day GK',
      taskName: 'Day 05 Static GK Temples & Parliament',
      status: 'Completed',
      notes: '',
      priority: 'Q1',
      refLink: '',
    },
    {},
    baseExtras,
    'ssc-steno'
  );
  assert.deepEqual(smartGk.gkDaysToMarkDone, [5]);

  // 4. Smart text matching -> Syllabus topic (Active & Passive Voice)
  const smartSyl = autoSyncCompletedTask(
    {
      id: 't-smart-syl',
      date: '2026-12-12',
      startTime: '16:00',
      endTime: '17:00',
      subject: 'English',
      taskName: 'Active & Passive Voice (10 Marks)',
      status: 'Completed',
      notes: '',
      priority: 'Q1',
      refLink: '',
    },
    {},
    baseExtras,
    'ssc-steno'
  );
  assert.equal(smartSyl.extrasPatch.syllabusProgress?.['steno-1'], true);
});

test('v14 Weekly Summary Card, Subject Weekly Targets, Weak-Subject Auto-Suggestion, and Countdown Exam-Day Mode', () => {
  const extras = {
    ...createDefaultExtras(),
    dailyStartTimes: {
      '2026-12-08': '06:00',
      '2026-12-10': '06:30',
      '2026-12-13': '06:30',
    },
    weeklySubjectTargets: {
      English: 10,
      Reasoning: 6,
      'GK & GS': 5,
    },
  };

  const tasks = [
    {
      id: 'w1',
      date: '2026-12-09',
      startTime: '08:00',
      endTime: '10:00',
      subject: 'English',
      taskName: 'Grammar & Cloze',
      status: 'Completed' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
      goalPlanId: 'gp-1',
    },
    {
      id: 'w2',
      date: '2026-12-10',
      startTime: '08:00',
      endTime: '10:00',
      subject: 'English',
      taskName: 'Reading Comp',
      status: 'Completed' as const,
      notes: '',
      priority: 'Q1' as const,
      refLink: '',
    },
    {
      id: 'w3',
      date: '2026-12-11',
      startTime: '12:00',
      endTime: '13:00',
      subject: 'GK & GS',
      taskName: 'Polity Notes',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q2' as const,
      refLink: '',
    },
    {
      id: 'w4',
      date: '2026-12-12',
      startTime: '12:00',
      endTime: '13:00',
      subject: 'GK & GS',
      taskName: 'Static GK',
      status: 'Pending' as const,
      notes: '',
      priority: 'Q2' as const,
      refLink: '',
    },
  ];

  // Subject weekly hours (2026-12-13 is Sunday of Mon Dec 07 – Sun Dec 13 week)
  const weeklyHours = computeWeeklySubjectHours(tasks, extras.weeklySubjectTargets, '2026-12-13');
  const engRow = weeklyHours.find((r) => r.subject === 'English');
  assert.equal(engRow?.loggedHours, 4);
  assert.equal(engRow?.targetHours, 10);
  assert.equal(engRow?.pct, 40);

  // Weak subject auto-suggestion picks GK & GS (0/2 completed = 0%)
  const weak = computeWeeklyWeakSubject(tasks, extras, '2026-12-13');
  assert.equal(weak?.subject, 'GK & GS');
  assert.equal(weak?.completionPct, 0);

  // Weekly Sunday Summary Card
  const summary = computeWeeklySummary(tasks, extras, '2026-12-13');
  assert.equal(summary.isSunday, true);
  assert.equal(summary.totalHoursStudied, 4);
  assert.equal(summary.tasksCompleted, 2);
  assert.equal(summary.goalsCompletedBatches, 1);
  assert.equal(summary.strongestSubject?.name, 'English');
  assert.equal(summary.weakestSubject?.subject, 'GK & GS');
  assert.equal(summary.avgStartTime, '06:20 AM');

  // Countdown Exam-Day Mode (0-3 days active, >3 days inactive)
  const modeActive = computeExamDayMode(
    [{ id: 'ex-1', title: 'SSC Steno CBT', date: '2026-12-15' }],
    '2026-12-13'
  );
  assert.equal(modeActive.active, true);
  assert.equal(modeActive.daysLeft, 2);

  const modeOff = computeExamDayMode(
    [{ id: 'ex-2', title: 'SSC Steno CBT', date: '2026-12-20' }],
    '2026-12-13'
  );
  assert.equal(modeOff.active, false);
});

test('v15 Goal Auto-Fit attaches inside existing subject time slots (0 new slots), supports multiple goals in same slot, and detaches cleanly', () => {
  // Expand Case 4 (Mon-Sat English @ 06:15-07:15, GK @ 12:00-13:00; Sunday has NO English slot)
  const masterSlots = expandPdfCaseToWeeklyRoutine('case-4-ssc-reset', false);
  // Generate Monday 2026-12-14 existing daily schedule
  const mondayTasks = generateDailyTasksForDate(masterSlots, '2026-12-14', 'case-4-ssc-reset');
  const mondayOriginalCount = mondayTasks.length;

  // 1) Auto-fit English Synonyms 1-60 (20/day = 3 days) starting Monday 2026-12-14
  const built1 = buildGoalRangeTasks({
    planId: 'syno-in-slot',
    title: 'Synonyms',
    subject: 'English',
    startNum: 1,
    endNum: 60,
    perDay: 20,
    durationMins: 30,
    startDate: '2026-12-14',
    preferredStart: '06:15',
    priority: 'Q1',
    skipHolidays: true,
    existingTasks: mondayTasks,
    masterSlots,
  });

  // Zero new separate time slots created!
  assert.equal(built1.createdNewSlotCount, 0);
  assert.equal(built1.attachedExistingCount, 1); // Monday existing slot updated in place
  assert.equal(built1.attachedRoutineCount, 2); // Tuesday & Wednesday fitted at exact 06:15 routine time
  assert.equal(
    built1.mergedAllTasks.filter((t) => t.date === '2026-12-14').length,
    mondayOriginalCount
  );
  const monEng = built1.mergedAllTasks.find(
    (t) => t.date === '2026-12-14' && t.startTime === '06:15'
  );
  assert.ok(monEng);
  assert.ok(monEng.taskName.includes('Synonyms (1–20)'));
  assert.equal(monEng.goalBatches?.length, 1);

  // 2) Add a second English goal (Idioms 1-40 @ 20/day = 2 days) -> attaches into the SAME 06:15 slot!
  const built2 = buildGoalRangeTasks({
    planId: 'idiom-in-slot',
    title: 'Idioms',
    subject: 'English',
    startNum: 1,
    endNum: 40,
    perDay: 20,
    durationMins: 20,
    startDate: '2026-12-14',
    preferredStart: '06:15',
    priority: 'Q1',
    skipHolidays: true,
    existingTasks: built1.mergedAllTasks,
    masterSlots,
  });
  assert.equal(built2.createdNewSlotCount, 0);
  assert.equal(
    built2.mergedAllTasks.filter((t) => t.date === '2026-12-14').length,
    mondayOriginalCount
  );
  const monEngBoth = built2.mergedAllTasks.find(
    (t) => t.date === '2026-12-14' && t.startTime === '06:15'
  );
  assert.ok(monEngBoth?.taskName.includes('Synonyms (1–20)'));
  assert.ok(monEngBoth?.taskName.includes('Idioms (1–20)'));
  assert.equal(monEngBoth?.goalBatches?.length, 2);

  // Marking Monday slot Completed tracks progress for BOTH goals accurately!
  const afterDone = built2.mergedAllTasks.map((t) =>
    t.id === monEngBoth?.id ? { ...t, status: 'Completed' as const } : t
  );
  const prog1 = computeGoalPlanProgress(built1.plan, afterDone);
  const prog2 = computeGoalPlanProgress(built2.plan, afterDone);
  assert.equal(prog1.completedBatches, 1);
  assert.equal(prog1.completedItems, 20);
  assert.equal(prog2.completedBatches, 1);
  assert.equal(prog2.completedItems, 20);

  // 3) Deleting Goal 1 detaches ONLY Synonyms from pending days while keeping Monday's underlying routine slot & Idioms intact
  const detached = detachGoalPlanFromTasks(built2.mergedAllTasks, 'syno-in-slot', true);
  const monAfterDetach = detached.tasks.find(
    (t) => t.date === '2026-12-14' && t.startTime === '06:15'
  );
  assert.ok(monAfterDetach, 'Underlying English routine slot must NOT be deleted');
  assert.ok(!monAfterDetach.taskName.includes('Synonyms (1–20)'));
  assert.ok(monAfterDetach.taskName.includes('Idioms (1–20)'));
  assert.equal(monAfterDetach.goalBatches?.length, 1);

  // 4) Starting on Sunday (2026-12-13, no English slot) skips Sunday and fits into Monday 06:15 slot
  const sunStart = buildGoalRangeTasks({
    planId: 'sun-skip',
    title: 'One Word Substitutions',
    subject: 'English',
    startNum: 1,
    endNum: 20,
    perDay: 20,
    durationMins: 30,
    startDate: '2026-12-13', // Sunday
    preferredStart: '06:15',
    priority: 'Q1',
    skipHolidays: true,
    existingTasks: [],
    masterSlots,
  });
  assert.equal(sunStart.createdNewSlotCount, 0);
  assert.equal(sunStart.tasks[0].date, '2026-12-14'); // Skipped Sunday Rest Day -> Monday!
  assert.equal(sunStart.tasks[0].startTime, '06:15');
});

test('v16 Auto-rollover shifts all unfinished previous-day tasks forward until done and detectTaskResultKind classifies mocks/skills cleanly', () => {
  const sample: DailyTask[] = [
    {
      id: 't-old-done',
      date: '2026-12-18',
      startTime: '08:00',
      endTime: '09:00',
      subject: 'English',
      taskName: 'Old completed vocab',
      priority: 'Q2',
      status: 'Completed',
      notes: '',
      refLink: '',
    },
    {
      id: 't-old-pending',
      date: '2026-12-18',
      startTime: '09:00',
      endTime: '10:00',
      subject: 'GK & GS',
      taskName: 'Day 09 Polity',
      priority: 'Q1',
      status: 'Pending',
      notes: '',
      refLink: '',
    },
    {
      id: 't-yest-ip',
      date: '2026-12-19',
      startTime: '11:00',
      endTime: '12:00',
      subject: 'Shorthand',
      taskName: 'Dictation 100 WPM',
      priority: 'Q1',
      status: 'In Progress',
      notes: '',
      refLink: '',
    },
    {
      id: 't-today-busy',
      date: '2026-12-20',
      startTime: '09:00',
      endTime: '10:00',
      subject: 'Mock CBT',
      taskName: 'Full 2-Hour Mock CBT',
      priority: 'Q1',
      status: 'Pending',
      notes: '',
      refLink: '',
    },
  ];

  // First rollover moves 2 overdue unfinished tasks to 2026-12-20 without conflicting with 09:00–10:00
  const rolled = carryAllOverdueTasks(sample, '2026-12-20');
  assert.equal(rolled.movedCount, 2);
  assert.deepEqual(rolled.fromDates, ['2026-12-18', '2026-12-19']);
  assert.equal(rolled.tasks.find((t) => t.id === 't-old-done')?.date, '2026-12-18');
  const movedOld = rolled.tasks.find((t) => t.id === 't-old-pending')!;
  const movedYest = rolled.tasks.find((t) => t.id === 't-yest-ip')!;
  assert.equal(movedOld.date, '2026-12-20');
  assert.equal(movedYest.date, '2026-12-20');
  assert.equal(movedYest.status, 'In Progress');
  assert.ok(movedOld.notes.includes('[Carried from 2026-12-18]'));
  assert.ok(movedYest.notes.includes('[Carried from 2026-12-19]'));
  assert.equal(
    hasTimeConflict(
      rolled.tasks.filter((t) => t.date === '2026-12-20' && t.id !== movedOld.id),
      movedOld.startTime,
      movedOld.endTime
    ).conflict,
    false
  );

  // Idempotent on same day
  const second = carryAllOverdueTasks(rolled.tasks, '2026-12-20');
  assert.equal(second.movedCount, 0);

  // Rolls forward again on next day if still unfinished, without duplicating [Carried from] tag
  const nextDay = carryAllOverdueTasks(rolled.tasks, '2026-12-21');
  assert.equal(nextDay.movedCount, 3);
  const oldOnNext = nextDay.tasks.find((t) => t.id === 't-old-pending')!;
  assert.equal(oldOnNext.date, '2026-12-21');
  assert.equal((oldOnNext.notes.match(/\[Carried from/g) || []).length, 1);

  // detectTaskResultKind classifications
  assert.equal(detectTaskResultKind({ subject: 'Mock CBT', taskName: 'Full 2-Hour Mock CBT', refLink: '' }), 'mock');
  assert.equal(detectTaskResultKind({ subject: 'Testbook', taskName: 'SSC Steno Sectional Test', refLink: '' }), 'mock');
  assert.equal(detectTaskResultKind({ subject: 'Shorthand', taskName: 'Unseen Legal Dictation 100 WPM', refLink: '' }), 'skill');
  assert.equal(detectTaskResultKind({ subject: 'Typing', taskName: '45 WPM English Typing Sprint', refLink: '' }), 'skill');
  assert.equal(detectTaskResultKind({ subject: 'Audit', taskName: 'Deep Mock Analysis & Mistake Log', refLink: '' }), null);
  assert.equal(detectTaskResultKind({ subject: '30-Day GK', taskName: 'Polity Preamble', refLink: '' }), null);
});

test('v17 Mixed-section PYQ linkedTracker.sections auto-ticks chosen sections and marks full only when all 3 are ticked', () => {
  const shift = ALL_PYQ_SHIFTS.find((s) => s.part === 'steno')!;
  const baseExtras = createDefaultExtras();

  // Completing English + GA mix ticks only english & ga, keeping reasoning & full false
  const mixRes = autoSyncCompletedTask(
    {
      id: 't-mix-eng-ga',
      date: '2026-12-21',
      startTime: '10:00',
      endTime: '11:15',
      subject: 'CBT Mock',
      taskName: `${shift.exam} ${shift.examDate} ${shift.shift} (Eng + GK Mix)`,
      status: 'Completed',
      notes: '',
      priority: 'Q1',
      refLink: '',
      linkedTracker: {
        kind: 'pyq-shift',
        id: shift.id,
        sections: ['english', 'ga'],
      },
    },
    {},
    baseExtras,
    'ssc-steno'
  );
  const afterMix = mixRes.extrasPatch.pyqProgress?.[shift.id];
  assert.equal(afterMix?.english, true);
  assert.equal(afterMix?.ga, true);
  assert.equal(afterMix?.reasoning, false);
  assert.equal(afterMix?.full, false);

  // Adding the remaining Reasoning section flips full to true automatically
  const finishRes = autoSyncCompletedTask(
    {
      id: 't-reas',
      date: '2026-12-21',
      startTime: '11:30',
      endTime: '12:05',
      subject: 'Reasoning',
      taskName: `${shift.exam} ${shift.examDate} ${shift.shift} Reasoning`,
      status: 'Completed',
      notes: '',
      priority: 'Q1',
      refLink: '',
      linkedTracker: {
        kind: 'pyq-shift',
        id: shift.id,
        sections: ['reasoning'],
      },
    },
    {},
    { ...baseExtras, pyqProgress: mixRes.extrasPatch.pyqProgress },
    'ssc-steno'
  );
  const afterAll = finishRes.extrasPatch.pyqProgress?.[shift.id];
  assert.equal(afterAll?.english, true);
  assert.equal(afterAll?.reasoning, true);
  assert.equal(afterAll?.ga, true);
  assert.equal(afterAll?.full, true);
});

test('v18 Expanded 2016–2026 SSC PYQ catalog and personalized 7-slot timetable with Mon–Tue typing split and Sunday Catch-Up Buffer across Cases 1–4', () => {
  // Verify newly added real SSC exam dates across 2016–2026
  const hasExamDate = (match: string) =>
    ALL_PYQ_SHIFTS.some((s) => `${s.exam} ${s.examDate}`.includes(match));

  assert.ok(hasExamDate('09 Aug 2025'), 'SSC Steno 09 Aug 2025 missing');
  assert.ok(hasExamDate('11 Aug 2025'), 'SSC Steno 11 Aug 2025 missing');
  assert.ok(hasExamDate('14 Oct 2025'), 'SSC CGL Re-exam 14 Oct 2025 missing');
  assert.ok(hasExamDate('27 Aug – 11 Sep 2016'), 'SSC CGL 2016 missing');
  assert.ok(hasExamDate('21 Dec 2026'), 'SSC CHSL 21 Dec 2026 missing');
  assert.ok(hasExamDate('07 Jan – 08 Feb 2017'), 'SSC CHSL 2016 cycle missing');
  assert.ok(hasExamDate('Selection Post Phase-VI'), 'Selection Post Phase-VI missing');
  assert.ok(hasExamDate('SSC GD Constable'), 'SSC GD Constable missing');
  assert.ok(hasExamDate('SSC JE Paper-1'), 'SSC JE Paper-1 missing');
  assert.ok(hasExamDate('SSC JHT Paper-1'), 'SSC JHT Paper-1 missing');

  // Verify all 4 personalized cases match the uploaded PDF slots (08:11–11:00 Steno Offline Class + complete Sat/Sun)
  for (const preset of PDF_ROUTINE_PRESETS) {
    const slot08 = preset.rows.find((r) => r.startTime === '08:11' && r.endTime === '11:00');
    assert.ok(slot08, `${preset.id} missing 08:11–11:00 slot`);
    assert.equal(slot08.weekdaySubject, 'Shorthand');
    assert.ok(/Steno Offline Class/i.test(slot08.weekdayTask));
    assert.ok(/No Offline Class/i.test(slot08.saturdayTask));

    const slot11 = preset.rows.find((r) => r.startTime === '11:00' && r.endTime === '12:00');
    assert.ok(slot11?.isBreak, `${preset.id} should keep 11:00–12:00 as break/rest`);

    const nonBreakRows = preset.rows.filter((r) => !r.isBreak);
    assert.equal(nonBreakRows.length, 7, `${preset.id} should have 7 core study slots`);
    for (const row of nonBreakRows) {
      assert.ok(row.saturdaySubject.trim().length > 0 && row.saturdayTask.trim().length > 0);
      assert.ok(row.sundaySubject.trim().length > 0 && row.sundayTask.trim().length > 0);
    }

    const hasSundayBuffer = preset.rows.some((r) => r.sundaySubject === 'Buffer');
    assert.ok(hasSundayBuffer, `${preset.id} missing Sunday Catch-Up Buffer`);
  }

  // Case-specific slot verification against PDF
  const case1 = PDF_ROUTINE_PRESETS.find((p) => p.id === 'case-1-ahc-ps');
  assert.ok(case1?.rows.some((r) => r.startTime === '12:00' && r.endTime === '13:30'));
  assert.ok(case1?.rows.some((r) => r.startTime === '14:15' && r.endTime === '15:45'));
  assert.ok(case1?.rows.some((r) => r.startTime === '20:30' && r.endTime === '23:00'));

  const case3 = PDF_ROUTINE_PRESETS.find((p) => p.id === 'case-3-dual-ahc-dhc');
  assert.ok(case3?.rows.some((r) => r.startTime === '06:15' && r.endTime === '07:00'));
  assert.ok(case3?.rows.some((r) => r.startTime === '12:00' && r.endTime === '13:45'));
  assert.ok(case3?.rows.some((r) => r.startTime === '14:30' && r.endTime === '15:30'));
  assert.ok(case3?.rows.some((r) => r.startTime === '18:15' && r.endTime === '20:00'));

  const case4 = PDF_ROUTINE_PRESETS.find((p) => p.id === 'case-4-ssc-reset');
  assert.ok(case4?.rows.some((r) => r.startTime === '12:00' && r.endTime === '13:15'));
  assert.ok(case4?.rows.some((r) => r.startTime === '13:45' && r.endTime === '15:45'));
  assert.ok(case4?.rows.some((r) => r.startTime === '18:00' && r.endTime === '20:00'));
  assert.ok(case4?.rows.some((r) => r.startTime === '20:45' && r.endTime === '23:00'));

  // Verify default extras initializes pyqWeeklyLogs & customPyqShifts as arrays
  const defaults = createDefaultExtras();
  assert.equal(Array.isArray(defaults.pyqWeeklyLogs), true);
  assert.equal(Array.isArray(defaults.customPyqShifts), true);
  assert.equal(defaults.autoCarryOverdue, true);
  assert.equal(Array.isArray(defaults.stenoAttendance), true);
});

test('v19 180–190 Gap Forecast, Steno Attendance stats, and Smart Sunday Catch-Up Planner', () => {
  // 1) Baseline forecast when no full mocks are logged (ignores sectional mocks)
  const baseline = computeScoreGapForecast([
    {
      id: 'sec-1',
      date: '2026-12-18',
      title: 'English Sectional',
      eng: 88,
      reas: 0,
      gk: 0,
      total: 88,
      percentile: 92,
      wrongCount: 10,
      guessedCount: 2,
      negativePerWrong: 0.25,
      mistakes: { silly: 2, timePressure: 2, blindGuess: 2, conceptGap: 4 },
      weakTopics: [],
      testKind: 'sectional',
      sectionKey: 'english',
    },
  ]);
  assert.equal(baseline.usingBaseline, true);
  assert.equal(baseline.currentTotal, 140);
  assert.equal(baseline.gapToLow, 40);
  assert.equal(baseline.gapToHigh, 50);
  assert.equal(baseline.topFocusSection.key, 'gk');
  assert.equal(baseline.trendPerMock, null);

  // 2) Full mock forecast calculates averages, gaps, trend, and estimated mocks to 180
  const baseMockFields = {
    percentile: 85,
    negativePerWrong: 0.25,
    mistakes: { silly: 2, timePressure: 2, blindGuess: 2, conceptGap: 6 },
    weakTopics: [] as string[],
  };
  const forecast = computeScoreGapForecast([
    { id: 'm1', date: '2026-12-01', title: 'M1', eng: 80, reas: 42, gk: 22, total: 144, wrongCount: 16, guessedCount: 4, ...baseMockFields },
    { id: 'm2', date: '2026-12-08', title: 'M2', eng: 84, reas: 44, gk: 26, total: 154, wrongCount: 14, guessedCount: 3, ...baseMockFields },
    { id: 'm3', date: '2026-12-15', title: 'M3', eng: 88, reas: 46, gk: 30, total: 164, wrongCount: 12, guessedCount: 2, ...baseMockFields },
  ]);
  assert.equal(forecast.usingBaseline, false);
  assert.equal(forecast.sampleCount, 3);
  assert.equal(forecast.currentTotal, 154);
  assert.equal(forecast.gapToLow, 26);
  assert.equal(forecast.gapToHigh, 36);
  assert.equal(forecast.topFocusSection.key, 'gk');
  assert.equal(forecast.trendPerMock, 10);
  assert.equal(forecast.estMocksToLow, 3);

  // 3) Steno Attendance monthly stats, ratePct, streak, and todayEntry
  const ts = '2026-12-18T06:00:00.000Z';
  const att = computeStenoAttendanceStats(
    [
      { date: '2026-11-30', status: 'attended', updatedAt: ts },
      { date: '2026-12-14', status: 'attended', updatedAt: ts },
      { date: '2026-12-15', status: 'missed', updatedAt: ts },
      { date: '2026-12-16', status: 'attended', updatedAt: ts },
      { date: '2026-12-17', status: 'attended', updatedAt: ts },
      { date: '2026-12-18', status: 'attended', topic: 'Kailash Chandra Vol 4', updatedAt: ts },
    ],
    '2026-12-18'
  );
  assert.equal(att.monthKey, '2026-12');
  assert.equal(att.attended, 4);
  assert.equal(att.missed, 1);
  assert.equal(att.totalLogged, 5);
  assert.equal(att.ratePct, 80);
  assert.equal(att.streak, 3);
  assert.equal(att.todayEntry?.topic, 'Kailash Chandra Vol 4');

  // 4) Smart Sunday Catch-Up Planner ranks Q1 before Q2/Q3, skips completed & older weeks, checks GK & PYQ
  const sampleTasks: DailyTask[] = [
    { id: 'c-old', date: '2026-12-10', startTime: '09:00', endTime: '10:00', subject: 'GK', taskName: 'Prev week', status: 'Pending', notes: '', priority: 'Q1', refLink: '' },
    { id: 'c-done', date: '2026-12-15', startTime: '09:00', endTime: '10:00', subject: 'Eng', taskName: 'Done', status: 'Completed', notes: '', priority: 'Q1', refLink: '' },
    { id: 'c-q3', date: '2026-12-15', startTime: '10:00', endTime: '11:00', subject: 'Notes', taskName: 'Low Prio', status: 'Pending', notes: '', priority: 'Q3', refLink: '' },
    { id: 'c-q1', date: '2026-12-17', startTime: '12:00', endTime: '13:00', subject: 'Mock', taskName: 'High Prio', status: 'Pending', notes: '', priority: 'Q1', refLink: '' },
    { id: 'c-q2', date: '2026-12-16', startTime: '11:00', endTime: '12:00', subject: 'Reas', taskName: 'Med Prio', status: 'Pending', notes: '', priority: 'Q2', refLink: '' },
    { id: 'c-sun', date: '2026-12-20', startTime: '10:00', endTime: '11:00', subject: 'Buffer', taskName: 'On Sunday', status: 'Pending', notes: '', priority: 'Q1', refLink: '' },
  ];
  const plan = buildSundayCatchUpPlan(
    sampleTasks,
    '2026-12-18', // Friday -> upcoming Sunday is 2026-12-20
    { 1: { done: true }, 2: { done: true }, 3: { done: false } },
    {
      'shift-partial': { english: true, reasoning: false, ga: false, full: false },
      'shift-done': { english: true, reasoning: true, ga: true, full: true },
    }
  );
  assert.equal(plan.sundayDate, '2026-12-20');
  assert.equal(plan.weekStart, '2026-12-14');
  assert.equal(plan.totalPendingCount, 3);
  assert.deepEqual(
    plan.items.map((t) => t.id),
    ['c-q1', 'c-q2', 'c-q3']
  );
  assert.equal(plan.nextGkDay, 3);
  assert.equal(plan.pendingPyqCount, 1);
});

test('v20 Monthly Consistency Card, Exam Shift Bio-Clock, Exam Form Expiry Alerts, and PYQ Untouched High-Yield Spotter', async () => {
  const { spotUntouchedHighYieldPyqs } = await import('../data/pyqCatalog');

  // 1) Monthly Consistency Card aggregates month hours, completion %, steno rate, mock jump (ignoring sectionals), topSubject
  const baseMock = {
    percentile: 85,
    wrongCount: 10,
    guessedCount: 2,
    negativePerWrong: 0.25,
    mistakes: { silly: 2, timePressure: 2, blindGuess: 2, conceptGap: 4 },
    weakTopics: [] as string[],
  };
  const extras = {
    ...createDefaultExtras(),
    stenoAttendance: [
      { date: '2026-12-01', status: 'attended' as const, updatedAt: '2026-12-01T06:00:00Z' },
      { date: '2026-12-02', status: 'missed' as const, updatedAt: '2026-12-02T06:00:00Z' },
      { date: '2026-12-03', status: 'attended' as const, updatedAt: '2026-12-03T06:00:00Z' },
      { date: '2026-11-30', status: 'attended' as const, updatedAt: '2026-11-30T06:00:00Z' },
    ],
    mockLogs: [
      { id: 'm1', date: '2026-12-02', title: 'Full 1', eng: 75, reas: 40, gk: 25, total: 140, ...baseMock },
      { id: 'sec', date: '2026-12-05', title: 'Eng Sec', eng: 90, reas: 0, gk: 0, total: 90, testKind: 'sectional' as const, sectionKey: 'english' as const, ...baseMock },
      { id: 'm2', date: '2026-12-18', title: 'Full 2', eng: 85, reas: 44, gk: 31, total: 160, ...baseMock },
    ],
  };
  const tasks: DailyTask[] = [
    { id: 't1', date: '2026-12-04', startTime: '06:00', endTime: '08:00', subject: 'English', taskName: 'Vocab', status: 'Completed', notes: '', priority: 'Q1', refLink: '' },
    { id: 't2', date: '2026-12-05', startTime: '09:00', endTime: '10:00', subject: 'Reasoning', taskName: 'Series', status: 'Completed', notes: '', priority: 'Q1', refLink: '' },
    { id: 't3', date: '2026-12-06', startTime: '12:00', endTime: '13:00', subject: 'GK & GS', taskName: 'Polity', status: 'Pending', notes: '', priority: 'Q2', refLink: '' },
    { id: 't4', date: '2026-11-29', startTime: '06:00', endTime: '09:00', subject: 'GK & GS', taskName: 'Old month', status: 'Completed', notes: '', priority: 'Q1', refLink: '' },
  ];
  const card = computeMonthlyConsistencyCard(tasks, extras, '2026-12', 6);
  assert.equal(card.hoursStudied, 3);
  assert.equal(card.tasksCompleted, 2);
  assert.equal(card.tasksTotal, 3);
  assert.equal(card.completionRate, 67);
  assert.equal(card.stenoAttended, 2);
  assert.equal(card.stenoTotal, 3);
  assert.equal(card.stenoRatePct, 67);
  assert.equal(card.mockCount, 2);
  assert.equal(card.mockJump, 20);
  assert.equal(card.currentStreak, 6);
  assert.equal(card.topSubject, 'English');

  // 2) Exam Shift Bio-Clock Alert states: upcoming, live, done
  assert.equal(evaluateExamShiftBioClock('08:30', '09:00', '11:00', 'SSC Steno').status, 'upcoming');
  assert.equal(evaluateExamShiftBioClock('09:45', '09:00', '11:00', 'SSC Steno').status, 'live');
  assert.equal(evaluateExamShiftBioClock('12:00', '09:00', '11:00', 'SSC Steno').status, 'done');

  // 3) Exam Form & Admit Card Expiry Alerts
  const alerts = computeExamFormAlerts(
    [
      { id: 'f1', examName: 'SSC Steno', lastDate: '2026-12-10', applied: false, feePaid: false, admitCardReady: false, rollNumber: '', portalUrl: '' },
      { id: 'f2', examName: 'SSC CHSL', lastDate: '2026-12-15', applied: true, feePaid: false, admitCardReady: false, rollNumber: '', portalUrl: '' },
      { id: 'f3', examName: 'AHC PS', lastDate: '2026-11-01', examDate: '2026-12-16', leadDays: 7, applied: true, feePaid: true, cityIntimationReady: false, admitCardReady: false, rollNumber: '123', portalUrl: '' },
      { id: 'f4', examName: 'Done Form', lastDate: '2026-12-12', examDate: '2026-12-16', applied: true, feePaid: true, cityIntimationReady: true, admitCardReady: true, rollNumber: '999', portalUrl: '' },
    ],
    '2026-12-12'
  );
  assert.ok(alerts.some((a) => a.formId === 'f1' && a.kind === 'deadline' && a.severity === 'overdue'));
  assert.ok(alerts.some((a) => a.formId === 'f2' && a.kind === 'fee'));
  assert.ok(alerts.some((a) => a.formId === 'f3' && a.kind === 'city'));
  assert.ok(alerts.some((a) => a.formId === 'f3' && a.kind === 'admit-card'));
  assert.equal(alerts.some((a) => a.formId === 'f4'), false);

  // 4) PYQ Untouched High-Yield Spotter excludes full:true, boosts partial shifts, respects limit
  const sampleShifts = [
    { id: 's-done', part: 'steno' as const, year: '2026', exam: 'SSC Steno', examDate: '09 Sep 2026', shift: 'Shift 1', fullLabel: 'Full' },
    { id: 's-untouched', part: 'steno' as const, year: '2026', exam: 'SSC Steno', examDate: '09 Sep 2026', shift: 'Shift 2', fullLabel: 'Full' },
    { id: 's-partial', part: 'steno' as const, year: '2025', exam: 'SSC Steno', examDate: '06 Aug 2025', shift: 'Shift 1', fullLabel: 'Full' },
    { id: 's-cgl', part: 'cgl' as const, year: '2025', exam: 'SSC CGL', examDate: '12 Sep 2025', shift: 'Shift 1', fullLabel: 'Full' },
  ];
  const spotted = spotUntouchedHighYieldPyqs(
    sampleShifts,
    {
      's-done': { english: true, reasoning: true, ga: true, full: true },
      's-partial': { english: true, reasoning: false, ga: false, full: false },
    },
    2
  );
  assert.equal(spotted.length, 2);
  assert.equal(spotted[0].shift.id, 's-partial');
  assert.equal(spotted[1].shift.id, 's-untouched');
  assert.equal(spotted.some((s) => s.shift.id === 's-done'), false);
});







