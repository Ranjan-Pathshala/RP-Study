import {
  DailyTask,
  GkDayProgress,
  MockExamTemplateId,
  PyqShiftProgress,
  StudyHubExtras,
} from '../types/study';
import { SYLLABUS_BLUEPRINTS } from '../utils/studyToolkit';

export type PyqPartId = 'steno' | 'cgl' | 'chsl' | 'other';

export interface PyqShiftItem {
  id: string;
  part: PyqPartId;
  year: string;
  exam: string;
  examDate: string;
  shift: string;
  fullLabel: string;
}

export interface PyqPystRow {
  id: 'english' | 'reasoning' | 'ga';
  sectionName: string;
  totalLabel: string;
  batches: string[];
}

export interface PyqPyctItem {
  id: string;
  subject: 'English' | 'Reasoning' | 'General Awareness';
  title: string;
}

export interface PyqExamMatrixRow {
  id: string;
  exam: string;
  relevance: string;
  years: string;
  englishTags: string[];
  reasoningTags: string[];
  gaTags: string[];
  quantLabel: string;
}

export interface TestbookDirectoryRow {
  exam: string;
  sections: string;
  availablePapers: string;
  utility: string;
  action: string;
}

export interface TestbookSectionGuideItem {
  title: string;
  goal: string;
  bullets: string[];
}

export interface TestbookYearPriorityItem {
  year: string;
  shifts: string;
  priority: string;
}

export const PDF_ASSETS = {
  masterRoutineBundle: './assets/aistudio/master_steno_routine_and_gk_bundle_fefe1005.pdf',
  pyqChecklist: './assets/aistudio/SSC_Steno_Master_Date_Shift_Exam_Checklist_2026_e8117da6.pdf',
  testbookGuide: './assets/aistudio/Testbook_SSC_Section_Wise_PYQ_Guide_cb7d2bf4.pdf',
} as const;

function slug(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function expandShiftDates(
  part: PyqPartId,
  year: string,
  exam: string,
  dates: string[],
  shifts: string[],
  fullLabel: string
): PyqShiftItem[] {
  const out: PyqShiftItem[] = [];
  for (const examDate of dates) {
    for (const shift of shifts) {
      out.push({
        id: `${part}-${slug(year)}-${slug(exam)}-${slug(examDate)}-${slug(shift)}`,
        part,
        year,
        exam,
        examDate,
        shift,
        fullLabel,
      });
    }
  }
  return out;
}

function dateRange(dayStart: number, dayEnd: number, monthYear: string): string[] {
  const out: string[] = [];
  for (let d = dayStart; d <= dayEnd; d += 1) {
    out.push(`${String(d).padStart(2, '0')} ${monthYear}`);
  }
  return out;
}

const STENO_SHIFTS: PyqShiftItem[] = [
  ...expandShiftDates(
    'steno',
    '2026',
    'SSC Steno Grade C & D',
    dateRange(9, 15, 'Sep 2026'),
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2025',
    'SSC Steno Grade C & D',
    ['06 Aug 2025', '07 Aug 2025', '08 Aug 2025'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2025',
    'SSC Steno Grade C & D',
    ['09 Aug 2025', '10 Aug 2025', '11 Aug 2025'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2024',
    'SSC Steno Grade C & D',
    ['10 Dec 2024', '11 Dec 2024'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2023',
    'SSC Steno Grade C & D',
    ['12 Oct 2023', '13 Oct 2023'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2022',
    'SSC Steno Grade C & D',
    ['17 Nov 2022', '18 Nov 2022'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2021',
    'SSC Steno (2020 Cycle)',
    ['11 Nov 2021', '12 Nov 2021', '15 Nov 2021'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2020',
    'SSC Steno (2019 Cycle)',
    ['22 Dec 2020', '23 Dec 2020', '24 Dec 2020'],
    ['Shift 1', 'Shift 2'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2019',
    'SSC Steno (2018 Cycle)',
    ['05 Feb 2019', '06 Feb 2019', '07 Feb 2019', '08 Feb 2019'],
    ['Shift 1', 'Shift 2'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2017',
    'SSC Steno (2017 Cycle)',
    ['04–07 Sep 2017', '11–14 Sep 2017'],
    ['Shift 1', 'Shift 2'],
    'Full CBT (200Q)'
  ),
  ...expandShiftDates(
    'steno',
    '2016',
    'SSC Steno (2016 Archive)',
    ['31 Jul 2016'],
    ['Morning', 'Evening'],
    'Full CBT (200Q)'
  ),
];

const CGL_SHIFTS: PyqShiftItem[] = [
  ...expandShiftDates(
    'cgl',
    '2026',
    'SSC CGL Tier-1',
    ['30 Sep 2026', ...dateRange(1, 30, 'Oct 2026')],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2025',
    'SSC CGL Tier-1',
    dateRange(12, 26, 'Sep 2025'),
    ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2025',
    'SSC CGL Tier-1 (Re-exam)',
    ['14 Oct 2025'],
    ['Shift 1'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2024',
    'SSC CGL Tier-2 (Mains)',
    ['18 Jan 2025', '19 Jan 2025', '20 Jan 2025'],
    ['Paper-1 (Mains)'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2024',
    'SSC CGL Tier-1',
    [
      '09 Sep 2024',
      '10 Sep 2024',
      '11 Sep 2024',
      '12 Sep 2024',
      '13 Sep 2024',
      '17 Sep 2024',
      '18 Sep 2024',
      '19 Sep 2024',
      '23 Sep 2024',
      '24 Sep 2024',
      '25 Sep 2024',
      '26 Sep 2024',
    ],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2023',
    'SSC CGL Tier-1',
    ['14–27 Jul 2023'],
    ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2022',
    'SSC CGL Tier-1',
    ['01–13 Dec 2022'],
    ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2021',
    'SSC CGL Tier-1 (Held Apr 2022)',
    ['11–21 Apr 2022'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2020',
    'SSC CGL Tier-1 (Held Aug 2021)',
    ['13–24 Aug 2021'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2019',
    'SSC CGL Tier-1 (Held Mar 2020)',
    ['02–11 Mar 2020'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2018',
    'SSC CGL Tier-1 (Held Jun 2019)',
    ['04–13 Jun 2019'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2017',
    'SSC CGL Tier-1',
    ['05–24 Aug 2017'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'cgl',
    '2016',
    'SSC CGL Tier-1',
    ['27 Aug – 11 Sep 2016'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
];

const CHSL_SHIFTS: PyqShiftItem[] = [
  ...expandShiftDates(
    'chsl',
    '2026',
    'SSC CHSL Tier-1 (Ongoing)',
    dateRange(3, 8, 'Dec 2026'),
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2026',
    'SSC CHSL Tier-1 (Dec 2026)',
    [...dateRange(14, 19, 'Dec 2026'), '21 Dec 2026'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2025',
    'SSC CHSL Tier-1',
    dateRange(12, 30, 'Nov 2025'),
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2024',
    'SSC CHSL Tier-1',
    dateRange(1, 11, 'Jul 2024'),
    ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2023',
    'SSC CHSL Tier-1',
    ['02–22 Aug 2023'],
    ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2022',
    'SSC CHSL Tier-1 (Held Mar 2023)',
    ['09–21 Mar 2023'],
    ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2021',
    'SSC CHSL Tier-1 (Held May–Jun 2022)',
    ['24 May – 10 Jun 2022'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2020',
    'SSC CHSL Tier-1 (Held Apr & Aug 2021)',
    ['12–27 Apr 2021', '04–12 Aug 2021'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2019',
    'SSC CHSL Tier-1 (Held Mar & Oct 2020)',
    ['17–19 Mar 2020', '12–26 Oct 2020'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2018',
    'SSC CHSL Tier-1 (Held Jul 2019)',
    ['02–26 Jul 2019'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2017',
    'SSC CHSL Tier-1 (Held Mar 2018)',
    ['04–26 Mar 2018'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'chsl',
    '2016',
    'SSC CHSL Tier-1 (Held Jan–Feb 2017)',
    ['07 Jan – 08 Feb 2017'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
];

const OTHER_SHIFTS: PyqShiftItem[] = [
  ...expandShiftDates(
    'other',
    '2026',
    'SSC CPO Paper-1',
    dateRange(23, 28, 'Nov 2026'),
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2026',
    'SSC CPO Paper-1 (Re-exam)',
    ['02 Dec 2026'],
    ['Shift 1'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2025',
    'SSC CPO Paper-1',
    ['09 Dec 2025', '10 Dec 2025', '11 Dec 2025', '12 Dec 2025'],
    ['Shift 1', 'Shift 2'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2024',
    'SSC CPO Paper-1',
    ['27 Jun 2024', '28 Jun 2024', '29 Jun 2024'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2023',
    'SSC CPO Paper-1',
    ['03–05 Oct 2023'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2022',
    'SSC CPO Paper-1',
    ['09–11 Nov 2022'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2020',
    'SSC CPO Paper-1',
    ['23–26 Nov 2020'],
    ['Shift 1', 'Shift 2'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2019',
    'SSC CPO Paper-1',
    ['09–13 Dec 2019'],
    ['Shift 1', 'Shift 2'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2018',
    'SSC CPO Paper-1 (Held Mar 2019)',
    ['12–16 Mar 2019'],
    ['Shift 1', 'Shift 2'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2017',
    'SSC CPO Paper-1',
    ['01–07 Jul 2017'],
    ['Shift 1', 'Shift 2'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2016',
    'SSC CPO Paper-1',
    ['04 Jun 2016'],
    ['Morning', 'Evening'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2026',
    'Selection Post Phase-XIV',
    ['16–19 Sep 2026', '20–23 Sep 2026', '24–26 Sep 2026'],
    ['Shift 1 (Grad)', 'Shift 2 (10+2)', 'Shift 3 (10th)'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2025',
    'Selection Post Phase-XIII',
    ['24–26 Jul 2025', '28–31 Jul 2025', '01 & 29 Aug 2025'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2024',
    'Selection Post Phase-XII',
    ['20–26 Jun 2024'],
    ['Shift 1 (Grad)', 'Shift 2 (10+2)', 'Shift 3 (10th)'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2023',
    'Selection Post Phase-XI',
    ['27–30 Jun 2023'],
    ['Shift 1 (Grad)', 'Shift 2 (10+2)', 'Shift 3 (10th)'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2022',
    'Selection Post Phase-X',
    ['01–05 Aug 2022'],
    ['Shift 1 (Grad)', 'Shift 2 (10+2)', 'Shift 3 (10th)'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2021',
    'Selection Post Phase-IX (Held Feb–Mar 2022)',
    ['02–10 Feb 2022', '14–16 Mar 2022'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2020',
    'Selection Post Phase-VIII',
    ['06–10 Nov 2020'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2019',
    'Selection Post Phase-VII',
    ['14–18 Oct 2019'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2018',
    'Selection Post Phase-VI (Held Jan 2019)',
    ['16–18 Jan 2019'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2026',
    'SSC MTS & Havaldar',
    ['04–09 Feb 2026', '10–15 Feb 2026'],
    ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2024',
    'SSC MTS & Havaldar',
    ['30 Sep – 14 Nov 2024'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2023',
    'SSC MTS & Havaldar',
    ['01–14 Sep 2023'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2022',
    'SSC MTS & Havaldar (Held May–Jun 2023)',
    ['02 May – 20 Jun 2023'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2021',
    'SSC MTS & Havaldar (Held Jul 2022)',
    ['05–26 Jul 2022'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2020',
    'SSC MTS (Held Oct–Nov 2021)',
    ['05 Oct – 02 Nov 2021'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2019',
    'SSC MTS',
    ['02–22 Aug 2019'],
    ['Shift 1', 'Shift 2', 'Shift 3'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2017',
    'SSC MTS',
    ['16 Sep – 14 Nov 2017'],
    ['Shift 1', 'Shift 2'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2016',
    'SSC MTS (Held Apr–Jun 2017)',
    ['30 Apr – 11 Jun 2017'],
    ['Shift 1', 'Shift 2'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2026',
    'SSC GD Constable',
    ['Apr–May 2026'],
    ['All Shifts Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2025',
    'SSC GD Constable',
    ['27 Apr – 30 May 2025'],
    ['All Shifts Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2024',
    'SSC GD Constable',
    ['20 Feb – 12 Mar 2024'],
    ['All Shifts Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2022',
    'SSC GD Constable (Held Jan–Feb 2023)',
    ['10 Jan – 14 Feb 2023'],
    ['All Shifts Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2021',
    'SSC GD Constable',
    ['16 Nov – 16 Dec 2021'],
    ['All Shifts Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2018',
    'SSC GD Constable (Held Feb–Mar 2019)',
    ['11 Feb – 11 Mar 2019'],
    ['All Shifts Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2026',
    'SSC JE Paper-1 (Non-Tech)',
    ['02–06 Nov 2026'],
    ['Reas & GA Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2025',
    'SSC JE Paper-1 (Non-Tech)',
    ['27–31 Oct 2025'],
    ['Reas & GA Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2024',
    'SSC JE Paper-1 (Non-Tech)',
    ['05–07 Jun 2024'],
    ['Reas & GA Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2023',
    'SSC JE Paper-1 (Non-Tech)',
    ['09–11 Oct 2023'],
    ['Reas & GA Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2020',
    'SSC JE Paper-1 (Held Mar 2021)',
    ['22–25 Mar 2021'],
    ['Reas & GA Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2019',
    'SSC JE Paper-1 (Held Oct 2020)',
    ['27–30 Oct 2020'],
    ['Reas & GA Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2018',
    'SSC JE Paper-1 (Held Sep 2019)',
    ['23–29 Sep 2019'],
    ['Reas & GA Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2026',
    'SSC JHT Paper-1',
    ['08 Sep 2026'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2025',
    'SSC JHT Paper-1',
    ['12 Aug 2025'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2024',
    'SSC JHT Paper-1',
    ['09 Dec 2024'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2023',
    'SSC JHT Paper-1',
    ['16 Oct 2023'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2022',
    'SSC JHT Paper-1',
    ['01 Oct 2022'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2021',
    'SSC JHT Paper-1',
    ['31 Dec 2021'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2020',
    'SSC JHT Paper-1',
    ['01 Oct 2020'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2019',
    'SSC JHT Paper-1',
    ['26 Nov 2019'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2018',
    'SSC JHT Paper-1',
    ['26 Nov 2018'],
    ['English Set'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2023',
    'CGL / CHSL / CPO / Ph-XI',
    ['Jul–Nov 2023'],
    ['CGL (39 Sh)', 'CHSL (40 Sh)', 'CPO (9 Sh)', 'Phase-XI (12 Sh)'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '2022',
    'CGL / CHSL / CPO / Ph-X',
    ['May–Dec 2022'],
    ['CGL (40 Sh)', 'CHSL (42 Sh)', 'CPO (9 Sh)', 'Phase-X (12 Sh)'],
    'All 3 Sections'
  ),
  ...expandShiftDates(
    'other',
    '18–21',
    'CGL / CHSL / CPO Archives',
    ['2018–2021 Cycles'],
    ['CGL Archives', 'CHSL Archives', 'CPO Archives'],
    'All 3 Sections'
  ),
];

export const PYQ_SHIFTS_BY_PART: Record<PyqPartId, PyqShiftItem[]> = {
  steno: STENO_SHIFTS,
  cgl: CGL_SHIFTS,
  chsl: CHSL_SHIFTS,
  other: OTHER_SHIFTS,
};

export const ALL_PYQ_SHIFTS: PyqShiftItem[] = [
  ...STENO_SHIFTS,
  ...CGL_SHIFTS,
  ...CHSL_SHIFTS,
  ...OTHER_SHIFTS,
];

export const PYQ_PYST_ROWS: PyqPystRow[] = [
  {
    id: 'english',
    sectionName: 'English Language (100 Qs / Test)',
    totalLabel: '50+ Tests',
    batches: ['1–10', '11–20', '21–30', '31–40', '41–50+'],
  },
  {
    id: 'reasoning',
    sectionName: 'General Intelligence & Reasoning (50 Qs)',
    totalLabel: '50+ Tests',
    batches: ['1–10', '11–20', '21–30', '31–40', '41–50+'],
  },
  {
    id: 'ga',
    sectionName: 'General Awareness (50 Qs)',
    totalLabel: '50+ Tests',
    batches: ['1–10', '11–20', '21–30', '31–40', '41–50+'],
  },
];

export const PYQ_PYCT_ITEMS: PyqPyctItem[] = [
  // English (8)
  { id: 'pyct-eng-1', subject: 'English', title: 'Reading Comprehension (Passages)' },
  { id: 'pyct-eng-2', subject: 'English', title: 'Cloze Test (15–20 Qs in Steno)' },
  { id: 'pyct-eng-3', subject: 'English', title: 'Active & Passive Voice (10 Qs)' },
  { id: 'pyct-eng-4', subject: 'English', title: 'Direct & Indirect Speech / Narration (10 Qs)' },
  { id: 'pyct-eng-5', subject: 'English', title: 'Spotting Errors & Sentence Improvement' },
  { id: 'pyct-eng-6', subject: 'English', title: 'Para Jumbles (PQRS Rearrangement)' },
  { id: 'pyct-eng-7', subject: 'English', title: 'Fill in the Blanks (Prepositions & Phrasal Verbs)' },
  { id: 'pyct-eng-8', subject: 'English', title: 'Synonyms, Antonyms, Idioms & One-Word Sub.' },
  // Reasoning (8)
  { id: 'pyct-reas-1', subject: 'Reasoning', title: 'Analogy & Classification (Odd One Out)' },
  { id: 'pyct-reas-2', subject: 'Reasoning', title: 'Number, Letter & Mixed Series' },
  { id: 'pyct-reas-3', subject: 'Reasoning', title: 'Coding-Decoding (Letter & Number)' },
  { id: 'pyct-reas-4', subject: 'Reasoning', title: 'Syllogism & Statement-Conclusion' },
  { id: 'pyct-reas-5', subject: 'Reasoning', title: 'Blood Relations & Direction Sense' },
  { id: 'pyct-reas-6', subject: 'Reasoning', title: 'Sitting Arrangement & Order/Ranking' },
  { id: 'pyct-reas-7', subject: 'Reasoning', title: 'Mathematical Operations & Missing Number' },
  { id: 'pyct-reas-8', subject: 'Reasoning', title: 'Non-Verbal (Mirror, Paper Folding, Embedded)' },
  // General Awareness (8)
  { id: 'pyct-ga-1', subject: 'General Awareness', title: 'Static GK (Dance, Festivals, Awards, Books)' },
  { id: 'pyct-ga-2', subject: 'General Awareness', title: 'Indian History (Ancient, Medieval, Modern)' },
  { id: 'pyct-ga-3', subject: 'General Awareness', title: 'Indian Polity & Constitution (Articles)' },
  { id: 'pyct-ga-4', subject: 'General Awareness', title: 'Geography (Indian & World, Rivers, Parks)' },
  { id: 'pyct-ga-5', subject: 'General Awareness', title: 'General Science (Physics, Chemistry, Bio)' },
  { id: 'pyct-ga-6', subject: 'General Awareness', title: 'Indian Economy & Union Budget / Schemes' },
  { id: 'pyct-ga-7', subject: 'General Awareness', title: 'Current Affairs (Last 12 Months on Testbook)' },
  { id: 'pyct-ga-8', subject: 'General Awareness', title: 'Sports, Appointments & Important Days' },
];

export const PYQ_EXAM_MATRIX: PyqExamMatrixRow[] = [
  {
    id: 'cpo-p2',
    exam: 'SSC CPO Paper-2',
    relevance: '200-Q English Goldmine',
    years: '2017 – Nov 2026',
    englishTags: ['2024–26', '2017–23'],
    reasoningTags: [],
    gaTags: [],
    quantLabel: 'N/A',
  },
  {
    id: 'chsl-t2',
    exam: 'SSC CHSL Tier-2',
    relevance: 'High-Level Comprehension',
    years: '2023 – Dec 2026',
    englishTags: ['2025–26', '2023–24'],
    reasoningTags: ['2025–26', '2023–24'],
    gaTags: ['2025–26', '2023–24'],
    quantLabel: 'SKIP',
  },
  {
    id: 'gd',
    exam: 'SSC GD Constable',
    relevance: 'Fast Reasoning & Static GK',
    years: '2019 – May 2026',
    englishTags: ['2025–26', '2022–24'],
    reasoningTags: ['2025–26', '2022–24'],
    gaTags: ['2025–26', '2022–24'],
    quantLabel: 'SKIP',
  },
  {
    id: 'dp',
    exam: 'Delhi Police (Constable / HCM / AWO)',
    relevance: 'HCM English & Reas/GA Sets',
    years: '2017 – 2026',
    englishTags: ['HCM Sets'],
    reasoningTags: ['2023–26', '2017–22'],
    gaTags: ['2023–26', '2017–22'],
    quantLabel: 'SKIP',
  },
  {
    id: 'je-jht',
    exam: 'SSC JE & SSC JHT',
    relevance: 'Non-Tech Paper-1 Sets',
    years: '2018 – 2026',
    englishTags: ['JHT Eng Sets'],
    reasoningTags: ['JE Reas Sets'],
    gaTags: ['JE GA Sets'],
    quantLabel: 'N/A',
  },
];

export const TESTBOOK_DIRECTORY: TestbookDirectoryRow[] = [
  {
    exam: 'SSC Stenographer Grade C & D',
    sections: 'English (100), Reasoning (50), GA (50)',
    availablePapers: '80+ Full Shifts (2017–2025)',
    utility: 'Essential',
    action: 'Attempt Full Papers & Sectional PYSTs',
  },
  {
    exam: 'SSC CGL (Tier-1 & Tier-2)',
    sections: 'English, Reasoning, GA, Quant',
    availablePapers: '350+ Shifts (2018–2025)',
    utility: 'High (Sectional)',
    action: 'Use English & GA PYSTs; skip Quant',
  },
  {
    exam: 'SSC CHSL (10+2)',
    sections: 'English, Reasoning, GA, Quant',
    availablePapers: '300+ Shifts (2018–2025)',
    utility: 'High (Sectional)',
    action: 'Use Reasoning & English PYSTs',
  },
  {
    exam: 'SSC CPO (SI)',
    sections: 'English (Tier-1 & 2), Reasoning, GA, Quant',
    availablePapers: '120+ Shifts (2018–2025)',
    utility: 'High (English)',
    action: 'Best for 200-mark Tier-2 English PYQs',
  },
  {
    exam: 'SSC Selection Post (Phase VIII–XIII)',
    sections: 'English, Reasoning, GA, Quant',
    availablePapers: '200+ Shifts (Matric, 10+2, Grad)',
    utility: 'Moderate',
    action: 'Attempt 10+2 & Grad level Reasoning/GA',
  },
  {
    exam: 'SSC MTS & Havaldar',
    sections: 'English, GA, Reasoning, Quant',
    availablePapers: '250+ Shifts (2019–2025)',
    utility: 'Moderate',
    action: 'Good for Static GK & Basic Vocab drills',
  },
  {
    exam: 'SSC GD Constable',
    sections: 'Reasoning, GA, Elementary Maths, English/Hindi',
    availablePapers: '300+ Shifts (2019–2025)',
    utility: 'Low-Mod',
    action: 'Use only for quick Reasoning speed drills',
  },
  {
    exam: 'Delhi Police (Constable / HCM / AWO)',
    sections: 'GA, Reasoning, Quant, Computer, English (HCM)',
    availablePapers: '100+ Shifts (2020–2025)',
    utility: 'Low-Mod',
    action: 'Use HCM English & Reasoning PYSTs',
  },
  {
    exam: 'SSC JE / JHT',
    sections: 'Paper-1 Reasoning/GA (JE); English/Hindi (JHT)',
    availablePapers: '150+ Shifts',
    utility: 'Optional',
    action: 'JHT English passages for advanced reading',
  },
];

export const TESTBOOK_SECTION_GUIDE: TestbookSectionGuideItem[] = [
  {
    title: 'Section A: English Language & Comprehension (100 Questions | 100 Marks)',
    goal: 'Build stamina for 100 questions and master comprehension, voice/narration, and vocabulary.',
    bullets: [
      'SSC Stenographer English PYSTs: All official 100-question English sectional papers from 2019 to 2025.',
      'SSC CPO Tier-2 English PYQs: 200-question English papers; ideal for heavy Reading Comprehension, Cloze Tests, and Para Jumbles.',
      'SSC CGL Tier-1 & Tier-2 English PYSTs: Best source for updated TCS/vendor grammar rules, idioms, and one-word substitutions.',
      'Testbook Chapter Tests (PYCT): Focus on Active/Passive Voice (10 marks in Steno), Direct/Indirect Speech (10 marks), Cloze Test (20 marks), and Reading Comprehension (15–20 marks).',
    ],
  },
  {
    title: 'Section B: General Intelligence & Reasoning (50 Questions | 50 Marks)',
    goal: 'Achieve 45+ accuracy within 35–40 minutes across verbal and non-verbal reasoning.',
    bullets: [
      'SSC Stenographer Reasoning PYSTs: Official 50-question sets (2019–2025) reflecting the exact mix of seating arrangement, syllogism, and figure series.',
      'SSC CHSL & CGL Tier-1 Reasoning PYSTs: 25-question sets; combine two sets back-to-back to simulate a 50-question Steno block.',
      'SSC Selection Post (10+2 Level) Reasoning PYQs: Great for tricky number series, coding-decoding, and mathematical operations.',
    ],
  },
  {
    title: 'Section C: General Awareness (50 Questions | 50 Marks)',
    goal: 'Cover Static GK (arts, culture, awards, books) and NCERT-based Science, Polity, and History.',
    bullets: [
      'SSC Stenographer GA PYSTs: Official 50-question GA sets (2022–2025) to understand the heavy weightage on Static GK and classical dance/music.',
      'SSC MTS & CHSL GA PYSTs: High overlap in Static GK, festivals, census, and modern history questions.',
      'SSC CGL Tier-1 GA PYSTs: Useful for Polity articles, Geography, and General Science PYQs.',
    ],
  },
];

export const TESTBOOK_YEAR_PRIORITY: TestbookYearPriorityItem[] = [
  {
    year: '2024 – 2025',
    shifts: 'Latest Cycle Shifts (Grade C & D)',
    priority:
      'Priority 1 (Must Attempt): Most accurate reflection of current GK trends, vocabulary level, and reasoning length.',
  },
  {
    year: '2023',
    shifts: '4 Shifts (Oct 2023)',
    priority:
      'Priority 1 (Must Attempt): Benchmark papers for time management and English comprehension difficulty.',
  },
  {
    year: '2022',
    shifts: '6 Shifts (Nov 2022)',
    priority:
      'Priority 2 (High Value): Excellent for practicing Voice, Narration, and Static GK patterns.',
  },
  {
    year: '2020 (Held in 2021)',
    shifts: '6 Shifts (Nov 2021)',
    priority:
      'Priority 2 (High Value): Good pool for Reasoning puzzles and English grammar error spotting.',
  },
  {
    year: '2019 (Held in 2020)',
    shifts: '6 Shifts (Dec 2020)',
    priority:
      'Priority 3 (Revision): Use as sectional tests for English and Reasoning; skip outdated Current Affairs.',
  },
];

export interface PyqSummary {
  stenoDone: number;
  stenoTotal: number;
  totalFullDone: number;
  totalShifts: number;
  totalSectionTicks: number;
  pyctDone: number;
  pyctTotal: number;
  pystDone: number;
  pystTotal: number;
}

export function computePyqSummary(
  progressMap: Record<string, PyqShiftProgress> = {},
  pyctMap: Record<string, boolean> = {},
  pystMap: Record<string, boolean> = {}
): PyqSummary {
  let stenoDone = 0;
  let totalFullDone = 0;
  let totalSectionTicks = 0;

  for (const shift of ALL_PYQ_SHIFTS) {
    const p = progressMap[shift.id];
    if (!p) continue;
    if (p.english) totalSectionTicks += 1;
    if (p.reasoning) totalSectionTicks += 1;
    if (p.ga) totalSectionTicks += 1;
    if (p.full) {
      totalFullDone += 1;
      if (shift.part === 'steno') stenoDone += 1;
    }
  }

  const pyctTotal = PYQ_PYCT_ITEMS.length;
  const pyctDone = PYQ_PYCT_ITEMS.filter((item) => Boolean(pyctMap[item.id])).length;

  const pystTotal = PYQ_PYST_ROWS.reduce((sum, r) => sum + r.batches.length, 0);
  const pystDone = PYQ_PYST_ROWS.reduce(
    (sum, r) => sum + r.batches.filter((b) => Boolean(pystMap[`${r.id}:${b}`])).length,
    0
  );

  return {
    stenoDone,
    stenoTotal: STENO_SHIFTS.length,
    totalFullDone,
    totalShifts: ALL_PYQ_SHIFTS.length,
    totalSectionTicks,
    pyctDone,
    pyctTotal,
    pystDone,
    pystTotal,
  };
}

export interface AutoSyncResult {
  gkDaysToMarkDone: number[];
  extrasPatch: Partial<StudyHubExtras>;
  matchedLabels: string[];
}

function emptyProgress(): PyqShiftProgress {
  return { english: false, reasoning: false, ga: false, full: false };
}

function inferSectionFromText(hay: string): 'english' | 'reasoning' | 'ga' | 'full' {
  if (/\b(english|eng|vocab|cloze|rc|grammar)\b/.test(hay)) return 'english';
  if (/\b(reasoning|reas|puzzle|series)\b/.test(hay)) return 'reasoning';
  if (/\b(ga|gk|general awareness|static)\b/.test(hay)) return 'ga';
  return 'full';
}

function applyShiftTick(
  map: Record<string, PyqShiftProgress>,
  shiftId: string,
  section: 'english' | 'reasoning' | 'ga' | 'full',
  sections?: ('english' | 'reasoning' | 'ga')[]
): Record<string, PyqShiftProgress> {
  const cur = map[shiftId] || emptyProgress();
  const next: PyqShiftProgress = { ...cur };
  if (sections && sections.length > 0) {
    for (const sec of sections) {
      next[sec] = true;
    }
    next.full = Boolean(next.english && next.reasoning && next.ga);
  } else if (section === 'full') {
    next.english = true;
    next.reasoning = true;
    next.ga = true;
    next.full = true;
  } else {
    next[section] = true;
    next.full = Boolean(next.english && next.reasoning && next.ga);
  }
  return { ...map, [shiftId]: next };
}

export function autoSyncCompletedTask(
  task: DailyTask,
  gkProgress: Record<number, GkDayProgress> = {},
  extras: StudyHubExtras,
  templateId?: MockExamTemplateId
): AutoSyncResult {
  const gkDays = new Set<number>();
  const matchedLabels: string[] = [];
  const extrasPatch: Partial<StudyHubExtras> = {};

  let nextPyqProgress = extras.pyqProgress ? { ...extras.pyqProgress } : {};
  let pyqChanged = false;
  let nextPyct = extras.pyqPyctProgress ? { ...extras.pyqPyctProgress } : {};
  let pyctChanged = false;
  let nextPyst = extras.pyqPystProgress ? { ...extras.pyqPystProgress } : {};
  let pystChanged = false;
  let nextSyllabus = extras.syllabusProgress ? { ...extras.syllabusProgress } : {};
  let syllabusChanged = false;

  const link = task.linkedTracker;
  if (link) {
    if (link.kind === 'pyq-shift' && link.id) {
      const section = link.section || 'full';
      nextPyqProgress = applyShiftTick(nextPyqProgress, link.id, section, link.sections);
      pyqChanged = true;
      matchedLabels.push(link.label || `PYQ Shift (${link.sections?.join(' + ') || section})`);
    } else if (link.kind === 'pyq-pyct' && link.id) {
      nextPyct[link.id] = true;
      pyctChanged = true;
      matchedLabels.push(link.label || 'PYCT Chapter');
    } else if (link.kind === 'pyq-pyst' && link.id) {
      nextPyst[link.id] = true;
      pystChanged = true;
      matchedLabels.push(link.label || 'PYST Batch');
    } else if (link.kind === 'gk-day') {
      const dayNum = Number(link.id);
      if (Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 30) {
        if (!gkProgress[dayNum]?.done) gkDays.add(dayNum);
        matchedLabels.push(link.label || `Day ${String(dayNum).padStart(2, '0')} GK`);
      }
    } else if (link.kind === 'syllabus' && link.id) {
      nextSyllabus[link.id] = true;
      syllabusChanged = true;
      matchedLabels.push(link.label || 'Syllabus Topic');
    }
  } else {
    const rawHay = `${task.subject} ${task.taskName} ${task.notes || ''}`;
    const hay = rawHay.toLowerCase();

    // 1. Smart match PYQ shift by exam date + shift
    const matchedShift = ALL_PYQ_SHIFTS.find(
      (s) =>
        hay.includes(s.examDate.toLowerCase()) &&
        hay.includes(s.shift.toLowerCase())
    );
    if (matchedShift) {
      const sec = inferSectionFromText(hay);
      nextPyqProgress = applyShiftTick(nextPyqProgress, matchedShift.id, sec);
      pyqChanged = true;
      matchedLabels.push(`${matchedShift.examDate} ${matchedShift.shift} (${sec})`);
    }

    // 2. Smart match 30-Day GK day number
    const gkMatch = rawHay.match(/\bday\s*0*([1-9]|[12][0-9]|30)\b/i);
    if (gkMatch && /\b(gk|gs|static|polity|history|geography|economy|science|ca)\b/i.test(rawHay)) {
      const dayNum = Number(gkMatch[1]);
      if (dayNum >= 1 && dayNum <= 30) {
        if (!gkProgress[dayNum]?.done) gkDays.add(dayNum);
        matchedLabels.push(`Day ${String(dayNum).padStart(2, '0')} GK`);
      }
    }

    // 3. Smart match PYCT chapter title keywords
    for (const item of PYQ_PYCT_ITEMS) {
      const baseTitle = item.title.replace(/\s*\([^)]*\)\s*/g, '').toLowerCase();
      if (baseTitle.length >= 6 && hay.includes(baseTitle)) {
        nextPyct[item.id] = true;
        pyctChanged = true;
        matchedLabels.push(item.title);
      }
    }

    // 4. Smart match Syllabus Blueprint topic (checks normalized phrases)
    const track: MockExamTemplateId = templateId || extras.mockTemplateId || 'ssc-steno';
    const blueprint = SYLLABUS_BLUEPRINTS[track] || SYLLABUS_BLUEPRINTS['ssc-steno'];
    const normHay = hay.replace(/[^a-z0-9]+/g, ' ').trim();
    const hayTokens = new Set(normHay.split(' ').filter((w) => w.length >= 4));
    for (const bp of blueprint) {
      const normTopic = bp.topic.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const topicWords = normTopic.split(' ').filter((w) => w.length >= 4);
      const overlap = topicWords.filter((w) => hayTokens.has(w));
      if (overlap.length >= 2 || (topicWords.length > 0 && normHay.includes(normTopic))) {
        nextSyllabus[bp.id] = true;
        syllabusChanged = true;
        matchedLabels.push(bp.topic);
      }
    }
  }

  if (pyqChanged) extrasPatch.pyqProgress = nextPyqProgress;
  if (pyctChanged) extrasPatch.pyqPyctProgress = nextPyct;
  if (pystChanged) extrasPatch.pyqPystProgress = nextPyst;
  if (syllabusChanged) extrasPatch.syllabusProgress = nextSyllabus;

  return {
    gkDaysToMarkDone: Array.from(gkDays).sort((a, b) => a - b),
    extrasPatch,
    matchedLabels,
  };
}

export interface PyqHighYieldSpot {
  shift: PyqShiftItem;
  priorityScore: number;
  reason: string;
  missingSections: ('english' | 'reasoning' | 'ga')[];
}

/**
 * Spots the highest-yield untouched (or partially attempted) SSC shifts from 2016–2026.
 * Ranks SSC Steno shifts first, then recent 2026→2023 CGL/CHSL shifts, boosting partial shifts
 * so quick section clean-ups rise to the top.
 */
export function spotUntouchedHighYieldPyqs(
  allShifts: PyqShiftItem[],
  progressMap: Record<string, PyqShiftProgress> = {},
  limit = 6
): PyqHighYieldSpot[] {
  const spots: PyqHighYieldSpot[] = [];

  for (const shift of allShifts) {
    const p = progressMap[shift.id];
    if (p?.full) continue;

    const missingSections: ('english' | 'reasoning' | 'ga')[] = [];
    if (!p?.english) missingSections.push('english');
    if (!p?.reasoning) missingSections.push('reasoning');
    if (!p?.ga) missingSections.push('ga');
    if (missingSections.length === 0) continue;

    const yrMatch = shift.year.match(/\d{4}/);
    const yr = yrMatch ? Number(yrMatch[0]) : 2020;
    const partWeight =
      shift.part === 'steno' ? 100 : shift.part === 'cgl' ? 55 : shift.part === 'chsl' ? 45 : 20;
    const yearWeight = Math.max(0, (yr - 2015) * 4);
    const isPartial = missingSections.length < 3;
    const partialBoost = isPartial ? 28 : 0;

    const priorityScore = partWeight + yearWeight + partialBoost;
    const reason = isPartial
      ? `Partial — ${missingSections.map((s) => (s === 'english' ? 'Eng' : s === 'reasoning' ? 'Reas' : 'GK')).join(' + ')} left`
      : shift.part === 'steno'
        ? `Core SSC Steno (${shift.year})`
        : `High-yield ${shift.part.toUpperCase()} (${shift.year})`;

    spots.push({ shift, priorityScore, reason, missingSections });
  }

  return spots
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, Math.max(1, limit));
}

