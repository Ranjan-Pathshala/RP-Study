import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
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

  const countdownLeft = useMemo(() => {
    if (!group.dictationSync) return 0;
    return Math.max(0, Math.ceil((group.dictationSync.startsAt - nowMs) / 1000));
  }, [group.dictationSync, nowMs]);

  useEffect(() => {
    if (!group.dictationSync || group.dictationSync.startsAt <= Date.now()) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= group.dictationSync!.startsAt) {
        audioStudio.playChime();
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

  const handleStartSync = async () => {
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
    }
  };

  const handleSubmitSkillScore = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (myErrPct.trim() === '' || myWpm.trim() === '') {
      setErrorMsg('Enter both your Error % and WPM to post a score.');
      return;
    }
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
    }
  };

  const handleSubmitEssay = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!essayTitle.trim() || essayContent.trim().length < 20) {
      setErrorMsg('Please enter a title and at least 20 characters of draft text.');
      return;
    }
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
    }
  };

  const handleSubmitReview = async (essayId: string) => {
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
    }
  };

  const handleSaveTravel = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!travelCity.trim()) {
      setErrorMsg('Please enter your exam center city.');
      return;
    }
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
              rel="noreferrer"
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
              onClick={handleStartSync}
              className="col-span-7 px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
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
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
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
              className="col-span-2 px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold cursor-pointer"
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
              className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                        onClick={() => handleSubmitReview(pe.id)}
                        className="px-3 py-1.5 rounded-lg btn-accent text-xs font-semibold cursor-pointer"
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
