import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  ExternalLink,
  FilePenLine,
  Flame,
  MapPin,
  Radio,
  Send,
  Timer,
  Trophy,
} from 'lucide-react';
import { groupsApi, StudyGroupWithMembership } from '../services/api';
import { UserProfile } from '../types/study';
import { audioStudio } from '../utils/audioStudio';
import { RP_SKILL_URL } from '../utils/studyToolkit';

interface GroupExtrasPanelProps {
  group: StudyGroupWithMembership;
  user: UserProfile;
  todayDate: string;
  onGroupUpdated: (updated: StudyGroupWithMembership) => void;
}

export default function GroupExtrasPanel({
  group,
  user,
  todayDate,
  onGroupUpdated,
}: GroupExtrasPanelProps) {
  // 16. Synchronized Group Dictation Countdown
  const [passageTitle, setPassageTitle] = useState('');
  const [syncWpm, setSyncWpm] = useState(100);
  const [nowMs, setNowMs] = useState(Date.now());
  const [myErrPct, setMyErrPct] = useState('');
  const [myWpm, setMyWpm] = useState('');
  const [myNetType, setMyNetType] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Shared Daily Challenge for Study Groups
  const [dcTitle, setDcTitle] = useState('');
  const [dcType, setDcType] = useState<'pyq' | 'mock' | 'custom'>('pyq');
  const [dcMax, setDcMax] = useState(200);
  const [dcScore, setDcScore] = useState('');
  const [dcNote, setDcNote] = useState('');
  const [dcBusy, setDcBusy] = useState(false);

  // 18. Peer Essay & Letter Review Exchange
  const [essayType, setEssayType] = useState<'Essay' | 'Letter'>('Essay');
  const [essayTitle, setEssayTitle] = useState('');
  const [essayContent, setEssayContent] = useState('');
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rStruct, setRStruct] = useState(16);
  const [rLegal, setRLegal] = useState(16);
  const [rGram, setRGram] = useState(15);
  const [rWord, setRWord] = useState(18);
  const [rConc, setRConc] = useState(16);
  const [rComment, setRComment] = useState('');

  // 20. Shared Exam-Center & Travel Buddy Matcher
  const [travelExam, setTravelExam] = useState('');
  const [travelCity, setTravelCity] = useState('');
  const [travelShift, setTravelShift] = useState('Shift 1 (Morning)');
  const [travelDate, setTravelDate] = useState(todayDate);

  // Group Same-Shift Comparison Matrix
  const [cmpShift, setCmpShift] = useState('');
  const [cmpEng, setCmpEng] = useState('');
  const [cmpReas, setCmpReas] = useState('');
  const [cmpGk, setCmpGk] = useState('');

  // Duplicate-click lock & single-shot countdown chime guard
  const actionLockRef = useRef(false);
  const [actionBusy, setActionBusy] = useState(false);
  const chimePlayedForIdRef = useRef<string | null>(null);

  useEffect(() => {
    setTravelDate(todayDate);
  }, [todayDate]);

  const countdownLeft = useMemo(() => {
    if (!group.dictationSync) return 0;
    return Math.max(0, Math.ceil((group.dictationSync.startsAt - nowMs) / 1000));
  }, [group.dictationSync, nowMs]);

  useEffect(() => {
    const sync = group.dictationSync;
    if (!sync || sync.startsAt <= Date.now()) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= sync.startsAt) {
        if (chimePlayedForIdRef.current !== sync.id) {
          chimePlayedForIdRef.current = sync.id;
          audioStudio.playChime();
        }
        window.clearInterval(id);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [group.dictationSync]);

  // 17. Weekly Group Error-Rate Leaderboard
  const skillLeaderboard = useMemo(() => {
    return [...(group.weeklySkillScores || [])].sort(
      (a, b) => a.errorPct - b.errorPct || (b.netTypingWpm || 0) - (a.netTypingWpm || 0)
    );
  }, [group.weeklySkillScores]);

  // 20. Group travel buddies by city
  const cityClusters = useMemo(() => {
    const map = new Map<string, typeof group.travelTags>();
    for (const tag of group.travelTags || []) {
      const key = tag.city.trim().toLowerCase();
      const arr = map.get(key) || [];
      arr.push(tag);
      map.set(key, arr);
    }
    return Array.from(map.values()).filter((v): v is NonNullable<typeof v> => Boolean(v));
  }, [group.travelTags]);

  const dailyLeaderboard = useMemo(() => {
    const subs = group.dailyChallenge?.submissions || [];
    return [...subs].sort((a, b) => {
      const scoreA = a.score !== undefined ? a.score : -1;
      const scoreB = b.score !== undefined ? b.score : -1;
      if (scoreA !== scoreB) return scoreB - scoreA;
      if (a.completed !== b.completed) return a.completed ? -1 : 1;
      return (a.submittedAt || '').localeCompare(b.submittedAt || '');
    });
  }, [group.dailyChallenge]);

  const myDailySubmission = useMemo(
    () => (group.dailyChallenge?.submissions || []).find((s) => s.userId === user.id) || null,
    [group.dailyChallenge, user.id]
  );

  const handleSetDailyChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dcBusy) return;
    const clean = dcTitle.trim();
    if (!clean) {
      setErrorMsg('Enter a PYQ shift, mock name, or study task for today’s challenge.');
      return;
    }
    setDcBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await groupsApi.setDailyChallenge(group.id, {
        title: clean,
        date: todayDate,
        targetType: dcType,
        maxScore: Math.max(1, Math.min(500, Number(dcMax) || 200)),
      });
      onGroupUpdated(res.group);
      setDcTitle('');
      setStatusMsg('Shared daily challenge updated for your group!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to set daily challenge.');
    } finally {
      setDcBusy(false);
    }
  };

  const handleSubmitDailyChallenge = async (completed = true) => {
    if (dcBusy) return;
    setDcBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const hasScore = dcScore.trim() !== '';
      const res = await groupsApi.submitDailyChallenge(group.id, {
        completed,
        score: hasScore ? Number(dcScore) : undefined,
        note: dcNote.trim() || undefined,
      });
      onGroupUpdated(res.group);
      setStatusMsg(completed ? 'Challenge completion logged to group board!' : 'Submission updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit challenge progress.');
    } finally {
      setDcBusy(false);
    }
  };

  const shiftComparisonGroups = useMemo(() => {
    const map = new Map<string, NonNullable<typeof group.shiftComparisons>>();
    for (const row of group.shiftComparisons || []) {
      const key = row.shiftLabel.trim().toLowerCase();
      if (!key) continue;
      const list = map.get(key) || [];
      list.push(row);
      map.set(key, list);
    }
    return Array.from(map.values()).map((rows) => {
      const sorted = [...rows].sort((a, b) => b.total - a.total);
      const maxEng = sorted.length > 0 ? Math.max(...sorted.map((r) => r.eng)) : 0;
      const maxReas = sorted.length > 0 ? Math.max(...sorted.map((r) => r.reas)) : 0;
      const maxGk = sorted.length > 0 ? Math.max(...sorted.map((r) => r.gk)) : 0;
      const maxTotal = sorted.length > 0 ? Math.max(...sorted.map((r) => r.total)) : 0;
      return {
        shiftLabel: sorted[0].shiftLabel,
        rows: sorted,
        maxEng,
        maxReas,
        maxGk,
        maxTotal,
      };
    });
  }, [group.shiftComparisons]);

  const handleSubmitShiftComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) return;
    const label = cmpShift.trim();
    if (!label) {
      setErrorMsg('Enter a PYQ shift name (e.g. SSC Steno 09 Sep 2026 Shift 1).');
      return;
    }
    if (cmpEng.trim() === '' || cmpReas.trim() === '' || cmpGk.trim() === '') {
      setErrorMsg('Enter Eng, Reas, and GK marks to add your row to the matrix.');
      return;
    }
    actionLockRef.current = true;
    setActionBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await groupsApi.submitShiftComparison(group.id, {
        shiftLabel: label,
        eng: Math.max(0, Math.min(100, Number(cmpEng) || 0)),
        reas: Math.max(0, Math.min(50, Number(cmpReas) || 0)),
        gk: Math.max(0, Math.min(50, Number(cmpGk) || 0)),
      });
      onGroupUpdated(res.group);
      setCmpEng('');
      setCmpReas('');
      setCmpGk('');
      setStatusMsg(`Added your marks for "${label}" to the Same-Shift Comparison Matrix.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save shift comparison.');
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  };

  const handleStartSync = async () => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setActionBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await groupsApi.startDictationSync(group.id, {
        passageTitle: passageTitle.trim() || 'Live Group Dictation',
        wpm: Math.max(60, Math.min(160, Number(syncWpm) || 100)),
        countdownSec: 5,
      });
      setNowMs(Date.now());
      onGroupUpdated(res.group);
      setStatusMsg('3-2-1 Synced Dictation Countdown started for everyone!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start synced countdown.');
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  };

  const handleSubmitSkillScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (myErrPct.trim() === '' || myWpm.trim() === '') {
      setErrorMsg('Enter both your Error % and WPM to post a score.');
      return;
    }
    actionLockRef.current = true;
    setActionBusy(true);
    try {
      const res = await groupsApi.submitDictationScore(group.id, {
        errorPct: Math.max(0, Math.min(100, Number(myErrPct) || 0)),
        wpm: Math.max(20, Math.min(200, Number(myWpm) || 100)),
        netTypingWpm: myNetType ? Math.max(0, Number(myNetType)) : undefined,
      });
      onGroupUpdated(res.group);
      setStatusMsg('Dictation & typing score posted to Weekly Error-Rate Leaderboard.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to post dictation score.');
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  };

  const handleSubmitEssay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (!essayTitle.trim() || essayContent.trim().length < 20) {
      setErrorMsg('Please enter a title and at least 20 characters of draft text.');
      return;
    }
    actionLockRef.current = true;
    setActionBusy(true);
    try {
      const res = await groupsApi.submitPeerEssay(group.id, {
        type: essayType,
        title: essayTitle.trim(),
        content: essayContent.trim(),
      });
      onGroupUpdated(res.group);
      setEssayTitle('');
      setEssayContent('');
      setStatusMsg('Submitted draft for peer 100-mark rubric review.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit essay for review.');
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  };

  const handleSubmitReview = async (essayId: string) => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setActionBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await groupsApi.reviewPeerEssay(group.id, essayId, {
        structure: rStruct,
        legal: rLegal,
        grammar: rGram,
        wordLimit: rWord,
        conclusion: rConc,
        comment: rComment.trim(),
      });
      onGroupUpdated(res.group);
      setReviewingId(null);
      setRComment('');
      setStatusMsg('Peer rubric grade submitted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit peer review.');
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  };

  const handleSaveTravel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (!travelCity.trim()) {
      setErrorMsg('Please enter your exam center city.');
      return;
    }
    actionLockRef.current = true;
    setActionBusy(true);
    try {
      const res = await groupsApi.saveTravelTag(group.id, {
        examName: travelExam.trim() || 'SSC / HC Exam',
        city: travelCity.trim(),
        shift: travelShift,
        date: travelDate,
      });
      onGroupUpdated(res.group);
      setTravelCity('');
      setStatusMsg('Exam-center city & shift saved to Travel Buddy Matcher.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save travel tag.');
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div role="alert" className="px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* Shared Daily Challenge (PYQ / Mock / Custom + Live Leaderboard) */}
      <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 accent-text" />
              <span>Shared Daily Challenge</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Pick one SSC PYQ shift or Mock for today—compare completion ticks and scores automatically.
            </p>
          </div>
          {group.dailyChallenge && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              {group.dailyChallenge.date} · {group.dailyChallenge.targetType.toUpperCase()} (/{group.dailyChallenge.maxScore})
            </span>
          )}
        </div>

        <form onSubmit={handleSetDailyChallenge} className="grid grid-cols-12 gap-2">
          <input
            type="text"
            value={dcTitle}
            onChange={(e) => setDcTitle(e.target.value)}
            placeholder="e.g. SSC Steno 09 Sep 2026 Shift 1 or Full Mock #12"
            aria-label="Daily challenge title"
            className="col-span-12 sm:col-span-5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <select
            value={dcType}
            onChange={(e) => {
              const v = e.target.value as 'pyq' | 'mock' | 'custom';
              setDcType(v);
              if (v === 'pyq' || v === 'mock') setDcMax(200);
            }}
            aria-label="Challenge type"
            className="col-span-4 sm:col-span-2 px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="pyq">PYQ Shift</option>
            <option value="mock">Full Mock</option>
            <option value="custom">Custom</option>
          </select>
          <input
            type="number"
            min={1}
            max={500}
            value={dcMax}
            onChange={(e) => setDcMax(Number(e.target.value))}
            aria-label="Challenge max score"
            placeholder="Max"
            className="col-span-4 sm:col-span-2 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={dcBusy}
            className="col-span-4 sm:col-span-3 px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            {group.dailyChallenge ? 'Update Target' : 'Set Challenge'}
          </button>
        </form>

        {group.dailyChallenge && (
          <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">
                Today: {group.dailyChallenge.title}
                <span className="ml-2 text-[11px] font-normal text-slate-500">
                  set by {group.dailyChallenge.setBy}
                </span>
              </p>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {dailyLeaderboard.filter((s) => s.completed).length}/{group.members.length} done
              </span>
            </div>

            <div className="grid grid-cols-12 gap-2">
              <input
                type="number"
                step="0.25"
                min={0}
                max={group.dailyChallenge.maxScore}
                value={dcScore}
                onChange={(e) => setDcScore(e.target.value)}
                placeholder={`Score (optional /${group.dailyChallenge.maxScore})`}
                aria-label="Your daily challenge score"
                className="col-span-6 sm:col-span-4 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={dcNote}
                onChange={(e) => setDcNote(e.target.value)}
                placeholder="Optional 1-line note"
                aria-label="Daily challenge note"
                className="col-span-6 sm:col-span-5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={dcBusy}
                onClick={() => handleSubmitDailyChallenge(true)}
                className="col-span-12 sm:col-span-3 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {myDailySubmission?.completed ? 'Update Score ✓' : 'Mark Done'}
              </button>
            </div>

            {dailyLeaderboard.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                {dailyLeaderboard.map((sub, idx) => (
                  <div
                    key={sub.userId}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-slate-50/70 dark:bg-slate-950/60"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="w-5 text-center font-mono font-bold text-slate-500">
                        #{idx + 1}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {sub.userName}
                      </span>
                      {sub.note && (
                        <span className="text-[11px] text-slate-500 truncate hidden sm:inline">
                          — {sub.note}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      {sub.score !== undefined && (
                        <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                          {sub.score}/{sub.maxScore || group.dailyChallenge?.maxScore}
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        sub.completed
                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}>
                        {sub.completed ? 'DONE' : 'PENDING'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                No submissions yet—be the first to tick today’s challenge!
              </p>
            )}
          </div>
        )}
      </section>

      {/* Group Same-Shift Comparison Matrix */}
      <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 accent-text" />
              <span>Group Same-Shift Comparison Matrix</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Log the same PYQ shift or full mock to compare Eng (/100), Reas (/50), GK (/50) &amp; gap vs group best.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {shiftComparisonGroups.length} shift{shiftComparisonGroups.length === 1 ? '' : 's'}
          </span>
        </div>

        <form onSubmit={handleSubmitShiftComparison} className="grid grid-cols-12 gap-2">
          <input
            type="text"
            list="group-shift-suggestions"
            value={cmpShift}
            onChange={(e) => setCmpShift(e.target.value)}
            placeholder="Shift (e.g. SSC Steno 09 Sep 2026 Shift 1)"
            aria-label="Comparison shift label"
            className="col-span-12 sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <datalist id="group-shift-suggestions">
            {shiftComparisonGroups.map((g) => (
              <option key={g.shiftLabel} value={g.shiftLabel} />
            ))}
            <option value="SSC Steno 09 Sep 2026 Shift 1" />
            <option value="SSC Steno 06 Aug 2025 Shift 1" />
            <option value="SSC Steno 10 Dec 2024 Shift 1" />
          </datalist>
          <input
            type="number"
            step="0.25"
            min={0}
            max={100}
            value={cmpEng}
            onChange={(e) => setCmpEng(e.target.value)}
            placeholder="Eng /100"
            aria-label="English marks out of 100"
            className="col-span-4 sm:col-span-2 px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <input
            type="number"
            step="0.25"
            min={0}
            max={50}
            value={cmpReas}
            onChange={(e) => setCmpReas(e.target.value)}
            placeholder="Reas /50"
            aria-label="Reasoning marks out of 50"
            className="col-span-4 sm:col-span-2 px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <input
            type="number"
            step="0.25"
            min={0}
            max={50}
            value={cmpGk}
            onChange={(e) => setCmpGk(e.target.value)}
            placeholder="GK /50"
            aria-label="GK marks out of 50"
            className="col-span-4 sm:col-span-2 px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={actionBusy}
            className="col-span-12 sm:col-span-2 px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            Add Score
          </button>
        </form>

        {shiftComparisonGroups.length === 0 ? (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            No shared shift scores yet—enter your Eng, Reas &amp; GK marks above to start a side-by-side matrix.
          </p>
        ) : (
          <div className="space-y-3">
            {shiftComparisonGroups.slice(0, 6).map((sg) => (
              <div
                key={sg.shiftLabel}
                className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
              >
                <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900 dark:text-white truncate">
                    {sg.shiftLabel}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 shrink-0">
                    Top: {sg.maxTotal}/200
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-wider text-slate-500 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                        <th className="text-left px-3 py-1.5 font-semibold">Member</th>
                        <th className="text-right px-2 py-1.5 font-semibold">Eng</th>
                        <th className="text-right px-2 py-1.5 font-semibold">Reas</th>
                        <th className="text-right px-2 py-1.5 font-semibold">GK</th>
                        <th className="text-right px-2 py-1.5 font-semibold">Total</th>
                        <th className="text-right px-3 py-1.5 font-semibold">Gap</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {sg.rows.map((row) => {
                        const gap = Number((sg.maxTotal - row.total).toFixed(2));
                        const isMe = row.userId === user.id;
                        return (
                          <tr
                            key={`${sg.shiftLabel}-${row.userId}`}
                            className={isMe ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''}
                          >
                            <td className="px-3 py-1.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                              {row.userName}
                              {isMe && (
                                <span className="ml-1.5 text-[10px] font-mono accent-text">(You)</span>
                              )}
                            </td>
                            <td
                              className={`text-right px-2 py-1.5 font-mono tabular-nums ${
                                sg.maxEng > 0 && row.eng === sg.maxEng ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {row.eng}
                            </td>
                            <td
                              className={`text-right px-2 py-1.5 font-mono tabular-nums ${
                                sg.maxReas > 0 && row.reas === sg.maxReas ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {row.reas}
                            </td>
                            <td
                              className={`text-right px-2 py-1.5 font-mono tabular-nums ${
                                sg.maxGk > 0 && row.gk === sg.maxGk ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {row.gk}
                            </td>
                            <td
                              className={`text-right px-2 py-1.5 font-mono tabular-nums font-bold ${
                                sg.maxTotal > 0 && row.total === sg.maxTotal ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {row.total}
                            </td>
                            <td className="text-right px-3 py-1.5 font-mono tabular-nums text-[11px]">
                              {sg.maxTotal > 0 && gap === 0 ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">Leader</span>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400">{sg.maxTotal === 0 ? '—' : `-${gap}`}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Row 1: 16. Synced Dictation 3-2-1 Countdown + 17. Weekly Error-Rate Leaderboard */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Radio className="w-4 h-4 accent-text" />
              <span>Synchronized Group Dictation Countdown</span>
            </h3>
            <a
              href={RP_SKILL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-semibold accent-text inline-flex items-center gap-1 hover:underline"
            >
              <span>Open RP Skill</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="grid grid-cols-12 gap-2">
            <input
              type="text"
              value={passageTitle}
              onChange={(e) => setPassageTitle(e.target.value)}
              placeholder="Passage title (e.g. KC Vol 4 Ex 12)"
              className="col-span-12 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              type="number"
              min={60}
              max={140}
              value={syncWpm}
              onChange={(e) => setSyncWpm(Number(e.target.value))}
              aria-label="Sync dictation WPM"
              placeholder="WPM"
              className="col-span-5 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleStartSync}
              className="col-span-7 px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Timer className="w-3.5 h-3.5 shrink-0" />
              <span>Start 5s Sync</span>
            </button>
          </div>

          {group.dictationSync && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {group.dictationSync.passageTitle} ({group.dictationSync.wpm} WPM)
                </p>
                <p className="text-[11px] text-slate-500">
                  Started by {group.dictationSync.startedBy}
                </p>
              </div>
              <span
                className={`text-lg font-mono font-extrabold ${
                  countdownLeft > 0 ? 'text-amber-600 dark:text-amber-400 animate-pulse' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {countdownLeft > 0 ? `PLAY IN ${countdownLeft}s` : 'GO! PLAY'}
              </span>
            </div>
          )}

          <form onSubmit={handleSubmitSkillScore} className="grid grid-cols-4 gap-2 pt-1">
            <input
              type="number"
              step="0.1"
              value={myErrPct}
              onChange={(e) => setMyErrPct(e.target.value)}
              aria-label="Your shorthand error percentage"
              placeholder="Err %"
              className="px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              type="number"
              value={myWpm}
              onChange={(e) => setMyWpm(e.target.value)}
              aria-label="Your shorthand WPM"
              placeholder="Steno WPM"
              className="px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              type="number"
              value={myNetType}
              onChange={(e) => setMyNetType(e.target.value)}
              aria-label="Your typing Net WPM"
              placeholder="Type WPM"
              className="px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={actionBusy}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              Submit Score
            </button>
          </form>
        </section>

        {/* 17. Weekly Group Error-Rate Leaderboard */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 accent-text" />
              <span>Weekly Group Error-Rate Leaderboard</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-400">Lowest Err% wins</span>
          </div>
          {skillLeaderboard.length === 0 ? (
            <p className="text-xs text-slate-400 py-5 text-center">
              Submit your shorthand error % & typing Net WPM on the left to rank this week.
            </p>
          ) : (
            <div className="space-y-2">
              {skillLeaderboard.map((s, idx) => (
                <div
                  key={s.userId}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-slate-900 dark:text-white">
                    #{idx + 1} {s.userName}
                  </span>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    <strong className="text-emerald-600 dark:text-emerald-400">{s.errorPct}% err</strong> · {s.wpm} WPM
                    {s.netTypingWpm ? ` · Type ${s.netTypingWpm}` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 2: 19. Group "No-Zero-Day" Wall + 20. Exam-Center & Travel Buddy Matcher */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* 19. Group No-Zero-Day Wall */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-500" />
              <span>Group "No-Zero-Day" Accountability Wall</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-400">Consecutive days</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(group.memberStreaks || []).map((st) => (
              <div
                key={st.userId}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between"
              >
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{st.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {st.activeToday ? 'Completed today' : 'Pending today'}
                  </p>
                </div>
                <span className="text-sm font-mono font-extrabold text-amber-600 dark:text-amber-400">
                  {st.streak}d
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 20. Shared Exam-Center & Travel Buddy Matcher */}
        <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 accent-text" />
              <span>Exam-Center & Travel Buddy Matcher</span>
            </h3>
          </div>

          <form onSubmit={handleSaveTravel} className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={travelExam}
              onChange={(e) => setTravelExam(e.target.value)}
              placeholder="Exam (AHC / SSC)"
              className="min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={travelCity}
              onChange={(e) => setTravelCity(e.target.value)}
              placeholder="City (e.g. Prayagraj)"
              className="min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <select
              value={travelShift}
              onChange={(e) => setTravelShift(e.target.value)}
              aria-label="Exam shift"
              className="min-w-0 px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option>Shift 1 (Morning)</option>
              <option>Shift 2 (Afternoon)</option>
              <option>Shift 3 (Evening)</option>
            </select>
            <input
              type="date"
              value={travelDate}
              onChange={(e) => setTravelDate(e.target.value)}
              aria-label="Exam date"
              className="min-w-0 px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={actionBusy}
              className="col-span-2 px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              Tag My Exam City &amp; Shift
            </button>
          </form>

          {cityClusters.length === 0 ? (
            <p className="text-xs text-slate-400">
              Tag your allotted exam city & shift to match with groupmates travelling to the same city.
            </p>
          ) : (
            <div className="space-y-2 max-h-36 overflow-y-auto">
              {cityClusters.map((cluster) => (
                <div
                  key={cluster[0].city}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {cluster[0].city}
                    </span>
                    <span className="text-[11px] font-mono accent-text">
                      {cluster.length} member{cluster.length > 1 ? 's' : ''}
                      {cluster.length > 1 ? ' · Buddy Match!' : ''}
                    </span>
                  </div>
                  {cluster.map((t) => (
                    <p key={`${t.userId}-${t.examName}`} className="text-[11px] text-slate-600 dark:text-slate-300">
                      {t.userName} · {t.examName} · {t.shift} ({t.date})
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 3: 18. Peer Essay & Letter Review Exchange */}
      <section className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FilePenLine className="w-4 h-4 accent-text" />
              <span>Peer Essay & Formal Letter Review Exchange (100-Mark Rubric)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Share your 250-word DHC essay or formal letter so a group partner can grade and annotate it.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmitEssay} className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <select
              value={essayType}
              onChange={(e) => setEssayType(e.target.value as 'Essay' | 'Letter')}
              aria-label="Draft type"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option value="Essay">250w Essay</option>
              <option value="Letter">Formal Letter</option>
            </select>
            <input
              type="text"
              value={essayTitle}
              onChange={(e) => setEssayTitle(e.target.value)}
              placeholder="Topic / Subject line"
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={actionBusy}
              className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Post Draft</span>
            </button>
          </div>
          <textarea
            rows={3}
            value={essayContent}
            onChange={(e) => setEssayContent(e.target.value)}
            placeholder="Paste your 250-word essay or formal letter draft here..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </form>

        <div className="space-y-3">
          {(group.peerEssays || []).length === 0 ? (
            <p className="text-xs text-slate-400">No drafts submitted for peer grading yet.</p>
          ) : (
            (group.peerEssays || []).map((pe) => (
              <div
                key={pe.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-mono uppercase accent-text font-bold mr-2">
                      {pe.type}
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{pe.title}</span>
                    <span className="text-[11px] text-slate-500 ml-2">
                      by {pe.authorName} · {pe.wordCount} words
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReviewingId(reviewingId === pe.id ? null : pe.id)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Award className="w-3 h-3" />
                    <span>{reviewingId === pe.id ? 'Cancel' : 'Grade /100'}</span>
                  </button>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap line-clamp-4">
                  {pe.content}
                </p>

                {reviewingId === pe.id && (
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                      {[
                        ['Structure /20', rStruct, setRStruct],
                        ['Legal /20', rLegal, setRLegal],
                        ['Grammar /20', rGram, setRGram],
                        ['Word Limit /20', rWord, setRWord],
                        ['Conclusion /20', rConc, setRConc],
                      ].map(([label, val, setter]) => (
                        <label key={label as string} className="space-y-0.5 text-slate-500">
                          <span>{label as string}</span>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={val as number}
                            onChange={(e) =>
                              (setter as React.Dispatch<React.SetStateAction<number>>)(
                                Math.max(0, Math.min(20, Number(e.target.value) || 0))
                              )
                            }
                            className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={rComment}
                        onChange={(e) => setRComment(e.target.value)}
                        placeholder={`Feedback for ${pe.authorName === user.name ? 'self-review' : pe.authorName}...`}
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleSubmitReview(pe.id)}
                        className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Save ({rStruct + rLegal + rGram + rWord + rConc}/100)
                      </button>
                    </div>
                  </div>
                )}

                {pe.reviews.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                    {pe.reviews.map((rev) => (
                      <p key={rev.reviewerId} className="text-[11px] text-slate-600 dark:text-slate-300">
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          {rev.total}/100
                        </strong>{' '}
                        by {rev.reviewerName}
                        {rev.comment ? ` — "${rev.comment}"` : ''}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
