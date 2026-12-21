import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  BarChart2,
  Bookmark,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Hand,
  Handshake,
  Headphones,
  Link2,
  LogOut,
  Maximize2,
  Megaphone,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneCall,
  PhoneOff,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  Share2,
  Sunrise,
  Timer,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
  Zap,
} from 'lucide-react';
import { PDF_ROUTINE_PRESETS } from '../data/pdfRoutines';
import {
  getAuthToken,
  groupsApi,
  isAppsScriptBackend,
  StudyGroupWithMembership,
  WorkspacePayload,
} from '../services/api';
import { DailyTask, DayOfWeek, GroupMessage, MasterRoutineSlot, UserProfile } from '../types/study';
import {
  DAYS_OF_WEEK,
  formatTime12h,
  getDayOfWeekFromDate,
  normalizeSafeUrl,
  timeToMinutes,
} from '../utils/routineEngine';
import { slotSignature } from '../utils/studyToolkit';
import GroupExtrasPanel from './GroupExtrasPanel';

interface StudyGroupsViewProps {
  user: UserProfile;
  selectedDate: string;
  userMasterSlots?: MasterRoutineSlot[];
  userTodayTasks?: DailyTask[];
  importedSlotSignatures: Record<string, string[]>;
  initialInviteCode?: string;
  partnerByGroup?: Record<string, string>;
  onSelectPartner?: (groupId: string, partnerId: string) => Promise<void>;
  onWorkspaceUpdated: (ws: WorkspacePayload) => void;
  onGroupsChanged?: (list: StudyGroupWithMembership[]) => void;
}

interface RemoteStreamEntry {
  userId: string;
  stream: MediaStream;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export const StudyGroupsView: React.FC<StudyGroupsViewProps> = ({
  user,
  selectedDate,
  userMasterSlots = [],
  userTodayTasks = [],
  importedSlotSignatures,
  initialInviteCode,
  partnerByGroup = {},
  onSelectPartner,
  onWorkspaceUpdated,
  onGroupsChanged,
}) => {
  const [groups, setGroups] = useState<StudyGroupWithMembership[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create / Join controls
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupFocus, setNewGroupFocus] = useState('AHC PS & Delhi HC SPA');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState(initialInviteCode || '');

  // Weekly Challenge, Shared Resources & Polls forms
  const [editingChallenge, setEditingChallenge] = useState(false);
  const [challengeTitle, setChallengeTitle] = useState('');
  const [challengeTarget, setChallengeTarget] = useState(30);
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resCategory, setResCategory] = useState('PDF / Notes');
  const [showNewPoll, setShowNewPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsInput, setPollOptionsInput] = useState('');

  // Admin partial / full routine share modal state
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareMode, setShareMode] = useState<'partial' | 'my-routine' | 'preset' | 'append-slot'>('partial');
  const [partialSource, setPartialSource] = useState<'master' | 'today'>('master');
  const [partialDayFilter, setPartialDayFilter] = useState<string>('ALL');
  const [partialSubjectFilter, setPartialSubjectFilter] = useState<string>('ALL');
  const [selectedShareKeys, setSelectedShareKeys] = useState<string[]>([]);
  const [partialAppendMode, setPartialAppendMode] = useState<boolean>(false);
  const [selectedImportSlotIds, setSelectedImportSlotIds] = useState<string[]>([]);
  const [sharePresetId, setSharePresetId] = useState(PDF_ROUTINE_PRESETS[2].id);
  const [slotDay, setSlotDay] = useState<DayOfWeek>('Monday');
  const [slotStart, setSlotStart] = useState('11:00');
  const [slotEnd, setSlotEnd] = useState('12:00');
  const [slotSubject, setSlotSubject] = useState('');
  const [slotTaskName, setSlotTaskName] = useState('');
  const [slotNote, setSlotNote] = useState('');

  // Chat, Notice, QR & PeerJS Relay controls
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [editingNotice, setEditingNotice] = useState(false);
  const [pinnedDraft, setPinnedDraft] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  // Live Call & WebRTC state
  const [inCall, setInCall] = useState(false);
  const [callMode, setCallMode] = useState<'audio' | 'video'>('audio');
  const [silentStudyMode, setSilentStudyMode] = useState(false);
  const [focusStageWide, setFocusStageWide] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [callSeconds, setCallSeconds] = useState(0);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const [timerTickNow, setTimerTickNow] = useState(Date.now());
  const [statusBusy, setStatusBusy] = useState(false);
  const [sprintBusy, setSprintBusy] = useState(false);
  const [editingMeetLink, setEditingMeetLink] = useState(false);
  const [meetLinkDraft, setMeetLinkDraft] = useState('');
  const [refreshingGroup, setRefreshingGroup] = useState(false);
  const [groupActionBusy, setGroupActionBusy] = useState(false);
  const [confirmGroupAction, setConfirmGroupAction] = useState<'leave' | 'delete' | null>(null);
  const [busyActions, setBusyActions] = useState<Record<string, boolean>>({});
  const actionLockRef = useRef<Set<string>>(new Set());

  const runLocked = useCallback(async (key: string, fn: () => Promise<void>) => {
    if (actionLockRef.current.has(key)) return;
    actionLockRef.current.add(key);
    setBusyActions((prev) => ({ ...prev, [key]: true }));
    try {
      await fn();
    } finally {
      actionLockRef.current.delete(key);
      setBusyActions((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const selectedGroupIdRef = useRef<string | null>(null);
  const selectedDateRef = useRef<string>(selectedDate);
  const inCallRef = useRef<boolean>(false);
  const onGroupsChangedRef = useRef(onGroupsChanged);

  selectedGroupIdRef.current = selectedGroupId;
  selectedDateRef.current = selectedDate;
  inCallRef.current = inCall;
  onGroupsChangedRef.current = onGroupsChanged;

  useEffect(() => {
    if (initialInviteCode) {
      setJoinCodeInput(initialInviteCode.toUpperCase());
    }
  }, [initialInviteCode]);

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) || null;
  const isAdmin = Boolean(selectedGroup && selectedGroup.adminId === user.id);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await groupsApi.listGroups(selectedDate);
      setGroups(res.groups);
      onGroupsChangedRef.current?.(res.groups);
      if (!selectedGroupIdRef.current && res.groups.length > 0) {
        const myFirst = res.groups.find((g) => g.isMember) || res.groups[0];
        setSelectedGroupId(myFirst.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load study groups.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    const id = window.setInterval(() => setTimerTickNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Call duration timer
  useEffect(() => {
    if (!inCall) {
      setCallSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [inCall]);

  // Load messages when selecting a member group
  useEffect(() => {
    setConfirmGroupAction(null);
    if (!selectedGroup || !selectedGroup.isMember) {
      setMessages([]);
      return;
    }
    groupsApi
      .listMessages(selectedGroup.id)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [selectedGroup?.id, selectedGroup?.isMember]);

  // Clean up WebRTC peers & local tracks
  const stopLocalCall = useCallback((notifyServer = true) => {
    if (notifyServer && wsRef.current?.readyState === WebSocket.OPEN && selectedGroupIdRef.current) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:leave',
          groupId: selectedGroupIdRef.current,
        })
      );
    }
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setRemoteStreams([]);
    setInCall(false);
    setCamEnabled(false);
    setMediaNotice(null);
  }, []);

  const createPeerConnection = useCallback((remoteUserId: string, groupId: string) => {
    const existing = peersRef.current.get(remoteUserId);
    if (existing) existing.close();

    const pc = new RTCPeerConnection(RTC_CONFIG);
    peersRef.current.set(remoteUserId, pc);

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }

    pc.onicecandidate = (evt) => {
      if (evt.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'call:signal',
            groupId,
            targetUserId: remoteUserId,
            signalType: 'ice-candidate',
            payload: evt.candidate,
          })
        );
      }
    };

    pc.ontrack = (evt) => {
      const [stream] = evt.streams;
      if (!stream) return;
      setRemoteStreams((prev) => {
        if (prev.some((r) => r.userId === remoteUserId)) {
          return prev.map((r) => (r.userId === remoteUserId ? { userId: remoteUserId, stream } : r));
        }
        return [...prev, { userId: remoteUserId, stream }];
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        setRemoteStreams((prev) => prev.filter((r) => r.userId !== remoteUserId));
      }
    };

    return pc;
  }, []);

  // WebSocket Connection (Express backend) OR visibility-aware HTTP polling (Google Apps Script backend)
  useEffect(() => {
    const token = getAuthToken();

    if (isAppsScriptBackend()) {
      if (!token) return;
      let pollingBusy = false;
      let disposed = false;
      const intervalId = window.setInterval(async () => {
        if (disposed || pollingBusy || document.visibilityState !== 'visible') return;
        pollingBusy = true;
        const activeId = selectedGroupIdRef.current;
        try {
          const listRes = await groupsApi.listGroups(selectedDateRef.current);
          if (!disposed) setGroups(listRes.groups);
          if (activeId && !disposed) {
            const msgRes = await groupsApi.listMessages(activeId);
            if (!disposed) setMessages(msgRes.messages);
          }
        } catch {
          // Ignore transient polling errors
        } finally {
          pollingBusy = false;
        }
      }, 15000);
      return () => {
        disposed = true;
        window.clearInterval(intervalId);
      };
    }

    let disposed = false;
    let authRejected = false;
    let reconnectTimer: number | null = null;
    let reconnectAttempt = 0;
    let activeWs: WebSocket | null = null;

    const connectWs = () => {
      if (disposed || authRejected) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      activeWs = ws;
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttempt = 0;
        const currentToken = getAuthToken();
        ws.send(JSON.stringify({ type: 'auth', token: currentToken || '' }));
      };

      ws.onerror = () => {
        // Transient disconnects are handled cleanly by onclose reconnect
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (disposed || authRejected) return;
        const delayMs = Math.min(15_000, 1_000 * Math.pow(2, reconnectAttempt));
        reconnectAttempt += 1;
        reconnectTimer = window.setTimeout(connectWs, delayMs);
      };

      ws.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);

          if (data.type === 'auth:error') {
            authRejected = true;
            return;
          }

          if (data.type === 'auth:ok') {
            if (selectedGroupIdRef.current) {
              ws.send(JSON.stringify({ type: 'room:join', groupId: selectedGroupIdRef.current }));
            }
            return;
          }

        if (data.type === 'room:presence' && data.groupId === selectedGroupIdRef.current) {
          setOnlineUserIds(data.onlineUserIds || []);
          return;
        }

        if (data.type === 'group:deleted' && data.groupId) {
          setGroups((prev) => prev.filter((g) => g.id !== data.groupId));
          if (selectedGroupIdRef.current === data.groupId) {
            setSelectedGroupId(null);
            setMessages([]);
            setOnlineUserIds([]);
          }
          return;
        }

        if (data.type === 'group:message' && data.message) {
          if (data.message.groupId === selectedGroupIdRef.current) {
            setMessages((prev) =>
              prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
            );
          }
          return;
        }

        if (data.type === 'group:slots_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId
                ? { ...g, sharedSlots: data.sharedSlots, sharedUpdatedAt: data.sharedUpdatedAt }
                : g
            )
          );
          return;
        }

        if (data.type === 'group:notice_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, pinnedNotice: data.pinnedNotice } : g
            )
          );
          return;
        }

        if (data.type === 'group:checkin_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, checkIns: data.checkIns || [] } : g
            )
          );
          return;
        }

        if (data.type === 'call:timer_state') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, sharedTimer: data.sharedTimer } : g
            )
          );
          return;
        }

        if (data.type === 'call:hands_state') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, raisedHands: data.raisedHands || [] } : g
            )
          );
          return;
        }

        if (data.type === 'group:challenge_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, weeklyChallenge: data.weeklyChallenge } : g
            )
          );
          return;
        }

        if (data.type === 'group:daily_challenge_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, dailyChallenge: data.dailyChallenge || null } : g
            )
          );
          return;
        }

        if (data.type === 'group:shift_comparison_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId
                ? { ...g, shiftComparisons: data.shiftComparisons || [] }
                : g
            )
          );
          return;
        }

        if (data.type === 'group:resources_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, sharedResources: data.sharedResources || [] } : g
            )
          );
          return;
        }

        if (data.type === 'group:polls_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, polls: data.polls || [] } : g
            )
          );
          return;
        }

        if (data.type === 'group:attendance_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, callAttendance: data.callAttendance || [] } : g
            )
          );
          return;
        }

        if (data.type === 'group:study_status_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, studyStatuses: data.studyStatuses || [] } : g
            )
          );
          return;
        }

        if (data.type === 'group:sprint_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, silentSprint: data.silentSprint || null } : g
            )
          );
          return;
        }

        if (data.type === 'group:meet_link_updated') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId ? { ...g, meetLink: data.meetLink || '' } : g
            )
          );
          return;
        }

        if (data.type === 'group:dictation_sync') {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.groupId
                ? {
                    ...g,
                    dictationSync: data.dictationSync ?? null,
                    ...(Array.isArray(data.weeklySkillScores)
                      ? { weeklySkillScores: data.weeklySkillScores }
                      : {}),
                  }
                : g
            )
          );
          return;
        }

        if (data.type === 'group:updated' && data.group?.id) {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === data.group.id
                ? { ...g, ...data.group, isMember: g.isMember }
                : g
            )
          );
          return;
        }

        if (data.type === 'call:state') {
          setGroups((prev) =>
            prev.map((g) => (g.id === data.groupId ? { ...g, activeCall: data.activeCall } : g))
          );
          return;
        }

        if (data.type === 'call:peer_joined' && inCallRef.current && data.groupId === selectedGroupIdRef.current) {
          const pc = createPeerConnection(data.userId, data.groupId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(
            JSON.stringify({
              type: 'call:signal',
              groupId: data.groupId,
              targetUserId: data.userId,
              signalType: 'offer',
              payload: offer,
            })
          );
          return;
        }

        if (data.type === 'call:peer_left') {
          const pc = peersRef.current.get(data.userId);
          if (pc) {
            pc.close();
            peersRef.current.delete(data.userId);
          }
          setRemoteStreams((prev) => prev.filter((r) => r.userId !== data.userId));
          return;
        }

        if (data.type === 'call:signal' && inCallRef.current && data.groupId === selectedGroupIdRef.current) {
          const fromId = data.fromUserId as string;
          if (data.signalType === 'offer') {
            const pc = createPeerConnection(fromId, data.groupId);
            await pc.setRemoteDescription(new RTCSessionDescription(data.payload));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            ws.send(
              JSON.stringify({
                type: 'call:signal',
                groupId: data.groupId,
                targetUserId: fromId,
                signalType: 'answer',
                payload: answer,
              })
            );
          } else if (data.signalType === 'answer') {
            const pc = peersRef.current.get(fromId);
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(data.payload));
            }
          } else if (data.signalType === 'ice-candidate' || data.signalType === 'ice') {
            const pc = peersRef.current.get(fromId);
            if (pc) {
              await pc.addIceCandidate(new RTCIceCandidate(data.payload)).catch(() => {});
            }
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      stopLocalCall(false);
      if (activeWs) {
        activeWs.close();
      }
      wsRef.current = null;
    };
  }, [createPeerConnection, stopLocalCall]);

  // Join selected group's WS room whenever active group changes
  useEffect(() => {
    if (selectedGroup && selectedGroup.isMember && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'room:join', groupId: selectedGroup.id }));
    }
  }, [selectedGroup?.id, selectedGroup?.isMember]);

  // Sync local video element when stream or cam changes
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [inCall, camEnabled]);

  const startGroupCall = async (mode: 'audio' | 'video', silentStudy = false) => {
    if (!selectedGroup || !selectedGroup.isMember) return;
    if (isAppsScriptBackend()) {
      setNotice(
        'Live audio/video calls require a WebSocket signaling server. Chat, shared routines, check-ins, polls, and dictation challenges are fully active.'
      );
      return;
    }
    setError(null);
    setMediaNotice(null);

    let stream: MediaStream | null = null;
    let audioOk = !silentStudy;
    let videoOk = mode === 'video';

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: !silentStudy,
          video: mode === 'video',
        });
        if (silentStudy) {
          stream.getAudioTracks().forEach((t) => {
            t.enabled = false;
          });
        }
      } catch {
        if (mode === 'video') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            videoOk = false;
            if (silentStudy) {
              stream.getAudioTracks().forEach((t) => {
                t.enabled = false;
              });
              audioOk = false;
            }
            setMediaNotice('Camera unavailable — joined audio room.');
          } catch {
            audioOk = false;
            videoOk = false;
            setMediaNotice(
              'No camera/microphone detected on this device — joined in listen-only room mode.'
            );
          }
        } else {
          audioOk = false;
          videoOk = false;
          setMediaNotice('No microphone detected — joined in listen-only audio mode.');
        }
      }
    } else {
      audioOk = false;
      videoOk = false;
      setMediaNotice('Media devices unavailable — joined in listen-only room mode.');
    }

    localStreamRef.current = stream;
    setCallMode(mode);
    setSilentStudyMode(silentStudy);
    setMicEnabled(audioOk);
    setCamEnabled(videoOk);
    setInCall(true);

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:join',
          groupId: selectedGroup.id,
          mode,
          silentStudy,
          audioEnabled: audioOk,
          videoEnabled: videoOk,
        })
      );
    }
  };

  const handleStartSyncedTimer = (label: string, durationSec: number) => {
    if (!selectedGroup || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'call:timer_start',
        groupId: selectedGroup.id,
        label,
        durationSec,
      })
    );
  };

  const handleStopSyncedTimer = () => {
    if (!selectedGroup || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'call:timer_stop',
        groupId: selectedGroup.id,
      })
    );
  };

  const handleToggleHand = () => {
    if (!selectedGroup || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'call:hand_toggle',
        groupId: selectedGroup.id,
      })
    );
  };

  const handleOpenQrModal = async () => {
    if (!selectedGroup) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?invite=${selectedGroup.inviteCode}`;
    try {
      const dataUrl = await QRCode.toDataURL(shareUrl, { width: 240, margin: 2 });
      setQrDataUrl(dataUrl);
    } catch {
      setError('Could not generate QR code.');
    }
  };

  const handleSavePinnedNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    try {
      const res = await groupsApi.pinNotice(selectedGroup.id, pinnedDraft.trim());
      setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      setEditingNotice(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update notice.');
    }
  };

  const handleWakeUpCheckIn = async () => {
    if (!selectedGroup) return;
    try {
      const res = await groupsApi.checkIn(selectedGroup.id, selectedDate);
      setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      setNotice('Morning study check-in stamped.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check in.');
    }
  };

  const handleSetStudyStatus = async (subject: string) => {
    if (!selectedGroup) return;
    setStatusBusy(true);
    setError(null);
    try {
      const res = await groupsApi.updateStudyStatus(selectedGroup.id, subject);
      setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      setNotice(subject ? `Live status updated: Studying ${subject}` : 'Cleared live study status.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update live study status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleManageSprint = async (
    action: 'start' | 'join' | 'leave' | 'stop',
    durationMin = 50,
    label?: string
  ) => {
    if (!selectedGroup) return;
    setSprintBusy(true);
    setError(null);
    try {
      const res = await groupsApi.manageSilentSprint(selectedGroup.id, {
        action,
        durationMin,
        label,
      });
      setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      if (action === 'start') setNotice(`Started ${durationMin}m Silent Study Sprint! Members can join in 1 tap.`);
      else if (action === 'join') setNotice('Joined the Silent Study Sprint! Focus mode active.');
      else if (action === 'stop') setNotice('Ended Silent Study Sprint.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update silent study sprint.');
    } finally {
      setSprintBusy(false);
    }
  };

  const handleSaveMeetLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    setError(null);
    const trimmed = meetLinkDraft.trim();
    const safeUrl = trimmed
      ? normalizeSafeUrl(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
      : '';
    if (trimmed && !safeUrl) {
      setError('Enter a valid Google Meet or Jitsi URL (https://...).');
      return;
    }
    try {
      const res = await groupsApi.updateMeetLink(selectedGroup.id, safeUrl || '');
      setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      setEditingMeetLink(false);
      setNotice(safeUrl ? 'Saved group Voice/Video room link.' : 'Reset to default Jitsi room.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save meeting room link.');
    }
  };

  const handleRefreshGroup = async () => {
    if (refreshingGroup) return;
    setRefreshingGroup(true);
    setError(null);
    try {
      const listRes = await groupsApi.listGroups(selectedDate);
      setGroups(listRes.groups);
      onGroupsChangedRef.current?.(listRes.groups);
      if (selectedGroup?.id && selectedGroup.isMember) {
        const msgRes = await groupsApi.listMessages(selectedGroup.id);
        setMessages(msgRes.messages);
      }
      setNotice('Group synced.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh group.');
    } finally {
      setRefreshingGroup(false);
    }
  };

  const handleLeaveGroup = async () => {
    if (!selectedGroup || groupActionBusy) return;
    setGroupActionBusy(true);
    setError(null);
    try {
      await groupsApi.leaveGroup(selectedGroup.id);
      const removedId = selectedGroup.id;
      const nextGroups = groups.filter((g) => g.id !== removedId);
      setGroups(nextGroups);
      onGroupsChangedRef.current?.(nextGroups);
      setSelectedGroupId(nextGroups.find((g) => g.isMember)?.id || nextGroups[0]?.id || null);
      setMessages([]);
      setConfirmGroupAction(null);
      setNotice(`Left "${selectedGroup.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to leave group.');
    } finally {
      setGroupActionBusy(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!selectedGroup || !isAdmin || groupActionBusy) return;
    setGroupActionBusy(true);
    setError(null);
    try {
      await groupsApi.deleteGroup(selectedGroup.id);
      const removedId = selectedGroup.id;
      const nextGroups = groups.filter((g) => g.id !== removedId);
      setGroups(nextGroups);
      onGroupsChangedRef.current?.(nextGroups);
      setSelectedGroupId(nextGroups.find((g) => g.isMember)?.id || nextGroups[0]?.id || null);
      setMessages([]);
      setConfirmGroupAction(null);
      setNotice(`Deleted "${selectedGroup.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete group.');
    } finally {
      setGroupActionBusy(false);
    }
  };

  const toggleMic = () => {
    const next = !micEnabled;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
    if (wsRef.current?.readyState === WebSocket.OPEN && selectedGroup) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:toggle_media',
          groupId: selectedGroup.id,
          audioEnabled: next,
          videoEnabled: camEnabled,
        })
      );
    }
  };

  const toggleCamera = async () => {
    if (!selectedGroup) return;
    const next = !camEnabled;
    const videoTracks = localStreamRef.current?.getVideoTracks() || [];
    if (videoTracks.length > 0) {
      videoTracks.forEach((t) => {
        t.enabled = next;
      });
      setCamEnabled(next);
    } else if (next && navigator.mediaDevices?.getUserMedia) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const track = camStream.getVideoTracks()[0];
        if (track) {
          if (!localStreamRef.current) localStreamRef.current = new MediaStream();
          localStreamRef.current.addTrack(track);
          peersRef.current.forEach((pc) => pc.addTrack(track, localStreamRef.current!));
          setCamEnabled(true);
          setCallMode('video');
        }
      } catch {
        setMediaNotice('Could not access webcam.');
        return;
      }
    } else {
      setCamEnabled(false);
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:toggle_media',
          groupId: selectedGroup.id,
          audioEnabled: micEnabled,
          videoEnabled: next,
        })
      );
    }
  };

  const shareScreen = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia || !inCall) {
      setMediaNotice('Screen sharing is not supported in this browser.');
      return;
    }
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) return;
      if (!localStreamRef.current) localStreamRef.current = new MediaStream();
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
      localStreamRef.current.addTrack(screenTrack);
      peersRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(screenTrack);
        else pc.addTrack(screenTrack, localStreamRef.current!);
      });
      setCamEnabled(true);
      if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      screenTrack.onended = () => setCamEnabled(false);
    } catch {
      setMediaNotice('Screen share cancelled.');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLocked('createGroup', async () => {
      setError(null);
      try {
        const res = await groupsApi.createGroup({
          name: newGroupName,
          examFocus: newGroupFocus,
          description: newGroupDesc,
        });
        setGroups((prev) => [res.group, ...prev]);
        setSelectedGroupId(res.group.id);
        setShowCreateModal(false);
        setNewGroupName('');
        setNewGroupDesc('');
        setNotice(
          `Created group "${res.group.name}". Invite code: ${res.group.inviteCode}. As admin, you can now publish your time slots.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to create group.');
      }
    });
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    await runLocked('joinGroup', async () => {
      setError(null);
      try {
        const res = await groupsApi.joinGroup({ inviteCode: joinCodeInput.trim() });
        setGroups((prev) => {
          const exists = prev.some((g) => g.id === res.group.id);
          return exists
            ? prev.map((g) => (g.id === res.group.id ? res.group : g))
            : [res.group, ...prev];
        });
        setSelectedGroupId(res.group.id);
        setJoinCodeInput('');
        setNotice(`Joined study group "${res.group.name}".`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid invite code.');
      }
    });
  };

  const partialCandidateSlots = React.useMemo(() => {
    const todayDayName = getDayOfWeekFromDate(selectedDate);
    if (partialSource === 'today') {
      return userTodayTasks
        .slice()
        .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))
        .map((t) => ({
          key: `today:${t.id}`,
          dayOfWeek: todayDayName,
          startTime: t.startTime,
          endTime: t.endTime,
          subject: t.subject,
          taskName: t.taskName,
        }));
    }
    return userMasterSlots
      .slice()
      .sort(
        (a, b) =>
          DAYS_OF_WEEK.indexOf(a.dayOfWeek) - DAYS_OF_WEEK.indexOf(b.dayOfWeek) ||
          timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
      )
      .map((s) => ({
        key: `master:${s.id}`,
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        subject: s.subject,
        taskName: s.defaultTask || s.subject,
      }));
  }, [partialSource, userMasterSlots, userTodayTasks, selectedDate]);

  const partialSubjects = React.useMemo(() => {
    return Array.from(new Set(partialCandidateSlots.map((s) => s.subject).filter(Boolean))).sort();
  }, [partialCandidateSlots]);

  const filteredPartialSlots = React.useMemo(() => {
    return partialCandidateSlots.filter((s) => {
      if (partialSource === 'master' && partialDayFilter !== 'ALL' && s.dayOfWeek !== partialDayFilter) {
        return false;
      }
      if (partialSubjectFilter !== 'ALL' && s.subject !== partialSubjectFilter) {
        return false;
      }
      return true;
    });
  }, [partialCandidateSlots, partialSource, partialDayFilter, partialSubjectFilter]);

  const openShareModal = () => {
    const defaultSource: 'master' | 'today' =
      userMasterSlots.length > 0 ? 'master' : userTodayTasks.length > 0 ? 'today' : 'master';
    setPartialSource(defaultSource);
    setPartialDayFilter('ALL');
    setPartialSubjectFilter('ALL');
    setPartialAppendMode(false);
    setShareMode(
      userMasterSlots.length > 0 || userTodayTasks.length > 0 ? 'partial' : 'append-slot'
    );
    setSelectedShareKeys([]);
    setShowShareModal(true);
  };

  const togglePartialKey = (key: string) => {
    setSelectedShareKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleShareSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    await runLocked('shareSlots', async () => {
      setError(null);
      try {
        let payload: Record<string, unknown>;
        if (shareMode === 'partial') {
          const chosen = partialCandidateSlots.filter((s) => selectedShareKeys.includes(s.key));
          if (chosen.length === 0) {
            setError('Select at least one slot to share your partial routine.');
            return;
          }
          payload = {
            slots: chosen.map((s) => ({
              dayOfWeek: s.dayOfWeek,
              startTime: s.startTime,
              endTime: s.endTime,
              subject: s.subject,
              taskName: s.taskName,
              note: slotNote,
            })),
            append: partialAppendMode,
            note: slotNote,
          };
        } else if (shareMode === 'my-routine') {
          payload = { mode: 'my-routine', note: slotNote };
        } else if (shareMode === 'preset') {
          payload = { mode: 'preset', caseId: sharePresetId, note: slotNote };
        } else {
          payload = {
            mode: 'append-slot',
            dayOfWeek: slotDay,
            startTime: slotStart,
            endTime: slotEnd,
            subject: slotSubject,
            taskName: slotTaskName,
            note: slotNote,
          };
        }
        const res = await groupsApi.shareSlots(selectedGroup.id, payload);
        setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
        setShowShareModal(false);
        setSelectedShareKeys([]);
        setNotice(
          shareMode === 'partial'
            ? `Shared ${Array.isArray(payload.slots) ? payload.slots.length : 0} selected slot(s) with ${selectedGroup.name}.`
            : 'Published shared time slots to all group members.'
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not publish time slots.');
      }
    });
  };

  const handleImportSharedSlots = async (onlySelected = false) => {
    if (!selectedGroup) return;
    await runLocked('importSlots', async () => {
      setError(null);
      try {
        const slotIds =
          onlySelected && selectedImportSlotIds.length > 0 ? selectedImportSlotIds : undefined;
        const res = await groupsApi.importSlots(selectedGroup.id, selectedDate, slotIds);
        onWorkspaceUpdated(res.workspace);
        if (onlySelected) setSelectedImportSlotIds([]);
        setNotice(
          `Imported ${res.importedMaster} weekly slot(s) and ${res.importedTasks} task(s) for ${selectedDate} from ${selectedGroup.adminName}.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not import shared time slots.');
      }
    });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !chatText.trim()) return;
    const text = chatText.trim();
    await runLocked('sendMessage', async () => {
      setChatText('');
      try {
        await groupsApi.postMessage(selectedGroup.id, text);
      } catch (err) {
        setChatText(text);
        setError(err instanceof Error ? err.message : 'Message failed to send.');
      }
    });
  };

  const handleCopyInvite = () => {
    if (!selectedGroup) return;
    navigator.clipboard?.writeText(selectedGroup.inviteCode).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleSaveChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !challengeTitle.trim()) return;
    await runLocked('saveChallenge', async () => {
      setError(null);
      try {
        const res = await groupsApi.setWeeklyChallenge(selectedGroup.id, {
          title: challengeTitle.trim(),
          target: Math.max(1, Number(challengeTarget) || 10),
        });
        setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
        setEditingChallenge(false);
        setNotice('Weekly group challenge updated.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save weekly challenge.');
      }
    });
  };

  const handleIncrementChallenge = async () => {
    if (!selectedGroup) return;
    await runLocked('incChallenge', async () => {
      setError(null);
      try {
        const res = await groupsApi.incrementChallenge(selectedGroup.id, 1);
        setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to log challenge progress.');
      }
    });
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    if (!resTitle.trim() || !resUrl.trim()) {
      setError('Enter both a resource title and link URL.');
      return;
    }
    const trimmedUrl = resUrl.trim();
    const withProtocol = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
    const safeUrl = normalizeSafeUrl(withProtocol);
    if (!safeUrl) {
      setError('Please enter a valid web URL (starting with https:// or http://).');
      return;
    }
    await runLocked('addResource', async () => {
      setError(null);
      try {
        const res = await groupsApi.addResource(selectedGroup.id, {
          title: resTitle.trim(),
          url: safeUrl,
          category: resCategory.trim() || 'Notes',
        });
        setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
        setResTitle('');
        setResUrl('');
        setNotice('Pinned shared resource link.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to add resource link.');
      }
    });
  };

  const handleDeleteResource = async (resId: string) => {
    if (!selectedGroup) return;
    await runLocked(`delResource:${resId}`, async () => {
      try {
        const res = await groupsApi.deleteResource(selectedGroup.id, resId);
        setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to delete resource.');
      }
    });
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !pollQuestion.trim()) return;
    const options = pollOptionsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (options.length < 2) {
      setError('Provide at least 2 comma-separated poll options.');
      return;
    }
    await runLocked('createPoll', async () => {
      setError(null);
      try {
        const res = await groupsApi.createPoll(selectedGroup.id, {
          question: pollQuestion.trim(),
          options,
        });
        setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
        setPollQuestion('');
        setPollOptionsInput('');
        setShowNewPoll(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to create poll.');
      }
    });
  };

  const handleVotePoll = async (pollId: string, optionId: string) => {
    if (!selectedGroup) return;
    await runLocked(`votePoll:${pollId}`, async () => {
      try {
        const res = await groupsApi.votePoll(selectedGroup.id, pollId, optionId);
        setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to record vote.');
      }
    });
  };

  const callMins = String(Math.floor(callSeconds / 60)).padStart(2, '0');
  const callSecs = String(callSeconds % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Study Groups
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleJoinByCode} className="flex items-center gap-1.5">
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder="Invite code"
              aria-label="Study group invite code"
              className="w-36 px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
            <button
              type="submit"
              disabled={busyActions.joinGroup}
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{busyActions.joinGroup ? 'Joining…' : 'Join'}</span>
            </button>
          </form>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="btn-accent px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Group</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {/* Main Split: Left Group List + Right Active Group Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar List of Groups */}
        <div className="lg:col-span-4 space-y-3">
          <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {loading ? (
              <div className="p-6 text-sm text-slate-500">Loading...</div>
            ) : groups.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">No groups yet.</div>
            ) : (
              groups.map((grp) => {
                const active = grp.id === selectedGroupId;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => {
                      if (inCall && grp.id !== selectedGroupId) {
                        stopLocalCall(true);
                      }
                      setSelectedGroupId(grp.id);
                    }}
                    className={`w-full text-left p-4 transition-colors space-y-1 ${
                      active
                        ? 'accent-soft-bg'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {grp.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {grp.inviteCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{grp.members.length} members</span>
                      <span aria-hidden="true">·</span>
                      <span>{grp.sharedSlots.length} slots</span>
                      {grp.adminId === user.id && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="accent-text font-semibold">Admin</span>
                        </>
                      )}
                    </div>
                    {grp.activeCall && grp.activeCall.participants.length > 0 && (
                      <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 pt-0.5">
                        Live {grp.activeCall.mode} · {grp.activeCall.participants.length} in call
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Active Group Detail */}
        <div className="lg:col-span-8 space-y-5">
          {!selectedGroup ? (
            <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
              Select or create a group.
            </div>
          ) : !selectedGroup.isMember ? (
            <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  {selectedGroup.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Admin: {selectedGroup.adminName} · {selectedGroup.examFocus}
                </p>
                {selectedGroup.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 pt-1">
                    {selectedGroup.description}
                  </p>
                )}
              </div>
              <form onSubmit={handleJoinByCode} className="flex flex-wrap items-center gap-2 pt-2">
                <input
                  type="text"
                  required
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter group invite code"
                  className="px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={busyActions.joinGroup}
                  className="btn-accent px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{busyActions.joinGroup ? 'Joining…' : 'Join with Invite Code'}</span>
                </button>
              </form>
            </div>
          ) : (
            <>
              {/* Pinned Group Announcement Strip */}
              {(selectedGroup.pinnedNotice || isAdmin) && (
                <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Megaphone className="w-4 h-4 accent-text mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Pinned Announcement
                        </div>
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-100 mt-0.5">
                          {selectedGroup.pinnedNotice || 'No pinned notice yet.'}
                        </p>
                      </div>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setPinnedDraft(selectedGroup.pinnedNotice || '');
                          setEditingNotice((v) => !v);
                        }}
                        className="text-xs font-semibold accent-text shrink-0 cursor-pointer"
                      >
                        {editingNotice ? 'Cancel' : 'Edit'}
                      </button>
                    )}
                  </div>
                  {editingNotice && isAdmin && (
                    <form onSubmit={handleSavePinnedNotice} className="flex gap-2">
                      <input
                        value={pinnedDraft}
                        onChange={(e) => setPinnedDraft(e.target.value)}
                        placeholder="Exam notice, dictation timing, or admit card link..."
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                      <button
                        type="submit"
                        className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        Pin
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Group Summary & Call Launch Bar */}
              <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                      {selectedGroup.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>Admin: {selectedGroup.adminName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedGroup.examFocus}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {Math.max(1, onlineUserIds.length)}/{selectedGroup.members.length} online
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleRefreshGroup}
                      disabled={refreshingGroup}
                      title="Refresh group updates & chat"
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingGroup ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">Refresh</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      className="px-3 py-1.5 text-xs font-mono font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedCode ? 'Copied' : selectedGroup.inviteCode}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenQrModal}
                      title="Show Invite QR Code"
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>QR</span>
                    </button>
                    {selectedGroup.isMember && !isAdmin && (
                      confirmGroupAction === 'leave' ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleLeaveGroup}
                            disabled={groupActionBusy}
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-60"
                          >
                            {groupActionBusy ? 'Leaving…' : 'Confirm Leave'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmGroupAction(null)}
                            className="px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmGroupAction('leave')}
                          title="Leave this study group"
                          className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Leave</span>
                        </button>
                      )
                    )}
                    {isAdmin && (
                      confirmGroupAction === 'delete' ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleDeleteGroup}
                            disabled={groupActionBusy}
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-60"
                          >
                            {groupActionBusy ? 'Deleting…' : 'Confirm Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmGroupAction(null)}
                            className="px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmGroupAction('delete')}
                          title="Delete this study group"
                          className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Delete</span>
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* 100% Free Live Voice, Video & Silent Study Room Controls */}
                {(() => {
                  const defaultJitsiUrl = `https://meet.jit.si/RanjanPathshala-${encodeURIComponent(selectedGroup.inviteCode)}`;
                  const customMeetUrl = normalizeSafeUrl(selectedGroup.meetLink || '');
                  const roomUrl = customMeetUrl || defaultJitsiUrl;
                  const voiceOnlyUrl = customMeetUrl || `${defaultJitsiUrl}#config.startWithVideoMuted=true`;

                  if (isAppsScriptBackend()) {
                    return (
                      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                              <Video className="w-4 h-4 accent-text" />
                              <span>Free Voice &amp; Video Study Room (Jitsi / Google Meet)</span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              100% free &amp; unlimited · works directly on GitHub Pages + Apps Script with zero paid servers.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={voiceOnlyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Free Voice Room</span>
                              <ExternalLink className="w-3 h-3 opacity-60" />
                            </a>
                            <a
                              href={roomUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-accent px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span>{customMeetUrl ? 'Join Group Meet' : 'Free Video Room'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMeetLinkDraft(selectedGroup.meetLink || '');
                                  setEditingMeetLink((v) => !v);
                                }}
                                className="px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                              >
                                {editingMeetLink ? 'Cancel' : 'Pin Meet URL'}
                              </button>
                            )}
                          </div>
                        </div>
                        {editingMeetLink && isAdmin && (
                          <form onSubmit={handleSaveMeetLink} className="flex flex-wrap gap-2">
                            <input
                              value={meetLinkDraft}
                              onChange={(e) => setMeetLinkDraft(e.target.value)}
                              placeholder="Paste free Google Meet or Jitsi URL (leave blank for auto free Jitsi room)"
                              className="flex-1 min-w-48 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                            />
                            <button
                              type="submit"
                              className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                            >
                              Save Link
                            </button>
                          </form>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                          <Headphones className="w-4 h-4 accent-text" />
                          <span className="font-mono tabular-nums">
                            {inCall
                              ? `${silentStudyMode ? 'Silent Study' : `Live ${callMode}`} · ${callMins}:${callSecs}`
                              : selectedGroup.activeCall
                                ? `${selectedGroup.activeCall.participants.length} in ${selectedGroup.activeCall.silentStudy ? 'silent study' : selectedGroup.activeCall.mode}`
                                : 'Free Audio, Video & Study Room'}
                          </span>
                        </div>

                        {!inCall ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startGroupCall('audio', false)}
                              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                            >
                              <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Audio Call</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startGroupCall('video', true)}
                              className="px-3 py-2 text-xs font-semibold rounded-lg accent-soft-bg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <MicOff className="w-3.5 h-3.5" />
                              <span>Silent Study</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startGroupCall('video', false)}
                              className="btn-accent px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span>Video Call</span>
                            </button>
                            <a
                              href={roomUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="100% free Jitsi / Google Meet room — works on GitHub Pages + Apps Script too"
                              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <span>{customMeetUrl ? 'Open Group Meet' : 'Free Jitsi Room'}</span>
                              <ExternalLink className="w-3 h-3 opacity-60" />
                            </a>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMeetLinkDraft(selectedGroup.meetLink || '');
                                  setEditingMeetLink((v) => !v);
                                }}
                                className="px-2.5 py-2 text-xs font-medium rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
                              >
                                {editingMeetLink ? 'Cancel' : 'Pin Meet URL'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={toggleMic}
                              aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                micEnabled
                                  ? 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                                  : 'border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                              }`}
                            >
                              {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                              <span>{micEnabled ? 'Mic On' : 'Muted'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={toggleCamera}
                              aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                camEnabled
                                  ? 'accent-ring accent-soft-bg'
                                  : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              {camEnabled ? (
                                <Video className="w-3.5 h-3.5" />
                              ) : (
                                <VideoOff className="w-3.5 h-3.5" />
                              )}
                              <span>{camEnabled ? 'Cam On' : 'Cam Off'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={shareScreen}
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <MonitorUp className="w-3.5 h-3.5" />
                              <span>Screen</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setFocusStageWide((v) => !v)}
                              title="Toggle 85% Review Stage"
                              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 cursor-pointer ${
                                focusStageWide
                                  ? 'accent-soft-bg accent-ring'
                                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {focusStageWide ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                              <span>Stage</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleToggleHand}
                              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 cursor-pointer ${
                                (selectedGroup.raisedHands || []).some((h) => h.userId === user.id)
                                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <Hand className="w-3.5 h-3.5" />
                              <span>Raise</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => stopLocalCall(true)}
                              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <PhoneOff className="w-3.5 h-3.5" />
                              <span>Leave</span>
                            </button>
                          </div>
                        )}
                      </div>
                      {editingMeetLink && isAdmin && (
                        <form onSubmit={handleSaveMeetLink} className="flex flex-wrap gap-2">
                          <input
                            value={meetLinkDraft}
                            onChange={(e) => setMeetLinkDraft(e.target.value)}
                            placeholder="Paste free Google Meet or Jitsi URL (leave blank for auto free Jitsi room)"
                            className="flex-1 min-w-48 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                          <button
                            type="submit"
                            className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Save Link
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })()}

                {/* Live Call Stage + Admin Synchronized Timer + Raise Hand Queue */}
                {inCall && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    {/* Synced Group Exam Timer Strip */}
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <Clock className="w-4 h-4 accent-text" />
                        {selectedGroup.sharedTimer ? (
                          (() => {
                            const rem = Math.max(
                              0,
                              Math.floor((selectedGroup.sharedTimer.endsAt - timerTickNow) / 1000)
                            );
                            const rm = String(Math.floor(rem / 60)).padStart(2, '0');
                            const rs = String(rem % 60).padStart(2, '0');
                            return (
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {selectedGroup.sharedTimer.label} ·{' '}
                                <span className="font-mono tabular-nums accent-text">
                                  {rm}:{rs}
                                </span>
                              </span>
                            );
                          })()
                        ) : (
                          <span className="text-slate-500">Synchronized Group Timer</span>
                        )}
                      </div>
                      {isAdmin && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStartSyncedTimer('30m AHC Sprint', 30 * 60)}
                            className="px-2 py-1 rounded text-[11px] font-semibold accent-soft-bg cursor-pointer"
                          >
                            30m AHC
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartSyncedTimer('45m DHC Sprint', 45 * 60)}
                            className="px-2 py-1 rounded text-[11px] font-semibold accent-soft-bg cursor-pointer"
                          >
                            45m DHC
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartSyncedTimer('120m CBT Mock', 120 * 60)}
                            className="px-2 py-1 rounded text-[11px] font-semibold accent-soft-bg cursor-pointer"
                          >
                            120m CBT
                          </button>
                          {selectedGroup.sharedTimer && (
                            <button
                              type="button"
                              onClick={handleStopSyncedTimer}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 cursor-pointer"
                            >
                              Stop
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Raised Hands Queue */}
                    {(selectedGroup.raisedHands || []).length > 0 && (
                      <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex flex-wrap items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                        <Hand className="w-3.5 h-3.5" />
                        <span className="font-semibold">Queue:</span>
                        {(selectedGroup.raisedHands || []).map((h, i) => (
                          <span key={h.userId} className="font-mono">
                            #{i + 1} {h.name}
                          </span>
                        ))}
                      </div>
                    )}

                    {mediaNotice && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
                        {mediaNotice}
                      </p>
                    )}
                    <div
                      className={
                        focusStageWide
                          ? 'grid grid-cols-1 gap-3'
                          : 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                      }
                    >
                      {/* Local Participant Tile */}
                      <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-slate-700 aspect-video flex flex-col items-center justify-center">
                        {camEnabled ? (
                          <video
                            ref={localVideoRef}
                            autoPlay
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-2 text-slate-200">
                            <div className="w-14 h-14 rounded-full accent-bg flex items-center justify-center text-lg font-bold shadow-md">
                              {user.name.slice(0, 2).toUpperCase()}
                            </div>
                            <span className="text-xs text-slate-300">
                              {silentStudyMode
                                ? 'Silent Study Mode'
                                : callMode === 'audio'
                                  ? 'Audio Active'
                                  : 'Camera Paused'}
                            </span>
                          </div>
                        )}
                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between px-2.5 py-1 rounded-md bg-slate-950/75 text-white text-xs">
                          <span className="font-medium truncate">{user.name} (You)</span>
                          <span className="font-mono text-[11px] tabular-nums">
                            {micEnabled ? 'Mic On' : 'Muted'}
                          </span>
                        </div>
                      </div>

                      {/* Remote Peer Tiles */}
                      {remoteStreams.map((entry) => {
                        const member = selectedGroup.members.find((m) => m.userId === entry.userId);
                        return (
                          <RemoteMediaTile
                            key={entry.userId}
                            name={member?.name || 'Study Partner'}
                            stream={entry.stream}
                          />
                        );
                      })}

                      {remoteStreams.length === 0 && (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 aspect-video flex flex-col items-center justify-center p-4 text-center space-y-1">
                          <Users className="w-5 h-5 text-slate-400" />
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Waiting for members ·{' '}
                            <span className="font-mono">{selectedGroup.inviteCode}</span>
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* #17 1-Tap "Studying Now" Live Status + #20 50-Min Silent Study Sprint Invites */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* #17 Studying Now Live Status */}
                <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Radio className="w-4 h-4 text-emerald-500" />
                      <span>Studying Now</span>
                    </h3>
                    <span className="text-[11px] text-slate-400">1-Tap Live Subject</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {['English', 'Reasoning', 'GK & GS', 'Shorthand', 'Mock CBT', 'Break'].map((subj) => {
                      const myStatus = (selectedGroup.studyStatuses || []).find(
                        (s) => s.userId === user.id
                      );
                      const isActive = myStatus?.subject === subj;
                      return (
                        <button
                          key={subj}
                          type="button"
                          disabled={statusBusy}
                          onClick={() => handleSetStudyStatus(isActive ? '' : subj)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                            isActive
                              ? 'btn-accent shadow-xs'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {subj}
                        </button>
                      );
                    })}
                  </div>

                  {(() => {
                    const fourHoursMs = 4 * 60 * 60 * 1000;
                    const activeStatuses = (selectedGroup.studyStatuses || []).filter(
                      (s) => s.subject && timerTickNow - s.updatedAt <= fourHoursMs
                    );
                    if (activeStatuses.length === 0) {
                      return (
                        <p className="text-xs text-slate-400">
                          Tap a subject chip above so groupmates see what you are studying right now.
                        </p>
                      );
                    }
                    return (
                      <div className="space-y-1.5 pt-1">
                        {activeStatuses.map((s) => (
                          <div
                            key={s.userId}
                            className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800"
                          >
                            <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 truncate">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                              <span className="truncate">{s.userName}</span>
                            </span>
                            <span className="px-2 py-0.5 rounded accent-soft-bg text-[11px] font-semibold shrink-0">
                              {s.subject}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* #20 Silent Study Sprint Invites (works natively on Apps Script & Express) */}
                <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Timer className="w-4 h-4 accent-text" />
                      <span>Silent Study Sprint</span>
                    </h3>
                    <span className="text-[11px] text-slate-400">1-Tap Group Focus</span>
                  </div>

                  {(() => {
                    const sprint = selectedGroup.silentSprint;
                    const remainingSec = sprint
                      ? Math.max(0, Math.floor((sprint.endsAt - timerTickNow) / 1000))
                      : 0;
                    const isSprintActive = Boolean(sprint && remainingSec > 0);
                    const isJoined = Boolean(
                      sprint?.participants?.some((p) => p.userId === user.id)
                    );

                    if (isSprintActive && sprint) {
                      const mins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
                      const secs = String(remainingSec % 60).padStart(2, '0');
                      return (
                        <div className="space-y-2.5">
                          <div className="p-3 rounded-xl accent-soft-bg border accent-ring flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {sprint.label}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Started by {sprint.startedByName} · {sprint.participants.length} focusing
                              </p>
                            </div>
                            <span className="text-xl font-bold font-mono tabular-nums accent-text shrink-0">
                              {mins}:{secs}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {sprint.participants.map((p) => (
                              <span
                                key={p.userId}
                                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                              >
                                {p.userName}
                              </span>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {!isJoined ? (
                              <button
                                type="button"
                                disabled={sprintBusy}
                                onClick={() => handleManageSprint('join')}
                                className="flex-1 btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <Zap className="w-3.5 h-3.5" />
                                <span>Join Sprint in 1 Tap</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={sprintBusy}
                                onClick={() => handleManageSprint('leave')}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                              >
                                Leave Sprint
                              </button>
                            )}
                            {(isAdmin || sprint.startedById === user.id) && (
                              <button
                                type="button"
                                disabled={sprintBusy}
                                onClick={() => handleManageSprint('stop')}
                                className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                End Sprint
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-2.5">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Start a synchronized silent timer — everyone in the group can jump in with one tap.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={sprintBusy}
                            onClick={() => handleManageSprint('start', 50, '50m Silent Study Sprint')}
                            className="btn-accent px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span>Start 50m Silent Sprint</span>
                          </button>
                          <button
                            type="button"
                            disabled={sprintBusy}
                            onClick={() => handleManageSprint('start', 25, '25m Quick Sprint')}
                            className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                          >
                            25m
                          </button>
                          <button
                            type="button"
                            disabled={sprintBusy}
                            onClick={() => handleManageSprint('start', 90, '90m Deep Mock Sprint')}
                            className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                          >
                            90m
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* 6:00 AM Check-In & Daily Execution Leaderboard */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Sunrise className="w-4 h-4 accent-text" />
                      <span>Morning Check-In ({selectedDate})</span>
                    </h3>
                    <button
                      type="button"
                      onClick={handleWakeUpCheckIn}
                      className="btn-accent px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Check In
                    </button>
                  </div>
                  {(selectedGroup.checkIns || []).filter((c) => c.date === selectedDate).length ===
                  0 ? (
                    <p className="text-xs text-slate-400">No morning check-ins stamped yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {(selectedGroup.checkIns || [])
                        .filter((c) => c.date === selectedDate)
                        .map((c) => (
                          <div
                            key={`${c.userId}-${c.date}`}
                            className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950"
                          >
                            <span className="font-semibold text-slate-800 dark:text-slate-100">
                              {c.userName}
                            </span>
                            <span className="font-mono text-emerald-600 dark:text-emerald-400">
                              {c.time}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Trophy className="w-4 h-4 accent-text" />
                      <span>Daily Execution Leaderboard</span>
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400">{selectedDate}</span>
                  </div>
                  <div className="space-y-2">
                    {(selectedGroup.leaderboard || []).map((entry, idx) => {
                      const partnerId = partnerByGroup[selectedGroup.id];
                      const isPartner = partnerId === entry.userId;
                      return (
                        <div
                          key={entry.userId}
                          className={`space-y-1 p-1.5 rounded-lg ${
                            isPartner ? 'accent-soft-bg' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5 min-w-0 truncate">
                              #{idx + 1} {entry.name}
                              {isPartner && (
                                <span className="text-[10px] font-bold uppercase tracking-wide accent-text">
                                  Partner
                                </span>
                              )}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono tabular-nums accent-text font-semibold">
                                {entry.percent}% ({entry.completed}/{entry.total})
                              </span>
                              {entry.userId !== user.id && onSelectPartner && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelectPartner(
                                      selectedGroup.id,
                                      isPartner ? '' : entry.userId
                                    )
                                  }
                                  title={
                                    isPartner
                                      ? 'Unpair accountability partner'
                                      : 'Pair as Accountability Partner'
                                  }
                                  className={`p-1 rounded transition-colors cursor-pointer ${
                                    isPartner
                                      ? 'btn-accent'
                                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                  }`}
                                >
                                  <Handshake className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full accent-bg rounded-full"
                              style={{ width: `${entry.percent}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Weekly Group Challenge + Shared Resource Links Board */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Group Weekly Challenge Goal */}
                <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Flame className="w-4 h-4 accent-text" />
                      <span>Weekly Group Challenge</span>
                    </h3>
                    <div className="flex items-center gap-1.5">
                      {selectedGroup.weeklyChallenge && (
                        <button
                          type="button"
                          onClick={handleIncrementChallenge}
                          disabled={busyActions.incChallenge}
                          className="btn-accent px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {busyActions.incChallenge ? 'Saving…' : '+1 Done'}
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedGroup.weeklyChallenge) {
                              setChallengeTitle(selectedGroup.weeklyChallenge.title);
                              setChallengeTarget(selectedGroup.weeklyChallenge.target);
                            }
                            setEditingChallenge((v) => !v);
                          }}
                          className="text-xs font-semibold accent-text cursor-pointer"
                        >
                          {editingChallenge ? 'Cancel' : 'Set Goal'}
                        </button>
                      )}
                    </div>
                  </div>

                  {editingChallenge && isAdmin && (
                    <form onSubmit={handleSaveChallenge} className="space-y-2">
                      <input
                        value={challengeTitle}
                        onChange={(e) => setChallengeTitle(e.target.value)}
                        placeholder="Challenge title (e.g. 30 Dictations)"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={1}
                          value={challengeTarget}
                          onChange={(e) => setChallengeTarget(Number(e.target.value))}
                          className="w-24 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={busyActions.saveChallenge}
                          className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {busyActions.saveChallenge ? 'Saving…' : 'Save Goal'}
                        </button>
                      </div>
                    </form>
                  )}

                  {selectedGroup.weeklyChallenge ? (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {selectedGroup.weeklyChallenge.title}{' '}
                        <span className="font-mono text-slate-400">
                          (Target: {selectedGroup.weeklyChallenge.target})
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {selectedGroup.members.map((m) => {
                          const prog =
                            selectedGroup.weeklyChallenge?.progressByUser?.[m.userId] || 0;
                          const pct = Math.min(
                            100,
                            Math.round((prog / Math.max(1, selectedGroup.weeklyChallenge!.target)) * 100)
                          );
                          return (
                            <div key={m.userId} className="space-y-0.5">
                              <div className="flex justify-between text-[11px]">
                                <span className="text-slate-700 dark:text-slate-300">{m.name}</span>
                                <span className="font-mono font-semibold accent-text">
                                  {prog}/{selectedGroup.weeklyChallenge!.target}
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full accent-bg rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      No weekly challenge active. {isAdmin ? 'Click "Set Goal" to start one.' : ''}
                    </p>
                  )}
                </div>

                {/* Shared Resource Links Board */}
                <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Bookmark className="w-4 h-4 accent-text" />
                      <span>Shared Resource Links ({(selectedGroup.sharedResources || []).length})</span>
                    </h3>
                  </div>

                  {isAdmin && (
                    <form onSubmit={handleAddResource} className="space-y-1.5">
                      <div className="grid grid-cols-3 gap-1.5">
                        <input
                          value={resTitle}
                          onChange={(e) => setResTitle(e.target.value)}
                          placeholder="Title (e.g. KC Vol 1)"
                          className="col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                        <input
                          value={resCategory}
                          onChange={(e) => setResCategory(e.target.value)}
                          placeholder="Tag"
                          className="px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="url"
                          value={resUrl}
                          onChange={(e) => setResUrl(e.target.value)}
                          placeholder="https://..."
                          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={busyActions.addResource}
                          className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {busyActions.addResource ? 'Pinning…' : 'Pin'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {(selectedGroup.sharedResources || []).length === 0 ? (
                      <p className="text-xs text-slate-400">No shared links pinned yet.</p>
                    ) : (
                      (selectedGroup.sharedResources || []).map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
                        >
                          {(() => {
                            const safeResourceUrl = normalizeSafeUrl(r.url || '');
                            return safeResourceUrl ? (
                              <a
                                href={safeResourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:underline truncate"
                              >
                                <Link2 className="w-3.5 h-3.5 accent-text shrink-0" />
                                <span className="truncate">{r.title}</span>
                                <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                              </a>
                            ) : (
                              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 truncate">
                                <Link2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{r.title}</span>
                              </span>
                            );
                          })()}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-mono text-slate-400">{r.category}</span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteResource(r.id)}
                                className="text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Audio/Video Call Attendance Log */}
              {(selectedGroup.callAttendance || []).length > 0 && (
                <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Clock className="w-4 h-4 accent-text" />
                      <span>Call Attendance Log</span>
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      Auto-logged on audio/video sessions
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="text-slate-400 border-b border-slate-100 dark:border-slate-800">
                          <th className="py-1.5 pr-3">Member</th>
                          <th className="py-1.5 px-3">Date</th>
                          <th className="py-1.5 px-3">Joined</th>
                          <th className="py-1.5 pl-3 text-right">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(selectedGroup.callAttendance || []).slice(0, 8).map((entry) => (
                          <tr key={entry.id}>
                            <td className="py-1.5 pr-3 font-medium text-slate-800 dark:text-slate-200">
                              {entry.userName}
                            </td>
                            <td className="py-1.5 px-3 font-mono text-slate-500">{entry.date}</td>
                            <td className="py-1.5 px-3 font-mono text-slate-500">{entry.joinedAt}</td>
                            <td className="py-1.5 pl-3 font-mono font-semibold text-right accent-text">
                              {entry.durationMins}m
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Synced Dictation Countdown, Error-Rate Leaderboard, Peer Essays, No-Zero-Day Wall & Travel Buddies */}
              <GroupExtrasPanel
                group={selectedGroup}
                user={user}
                todayDate={selectedDate}
                onGroupUpdated={(updated) => {
                  setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
                }}
              />

              {/* Admin Shared Time Slots Panel (Supports Partial Routine Share & Partial Import) */}
              <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CalendarCheck className="w-4 h-4 accent-text" />
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Shared Routine Slots
                    </h3>
                    <span className="text-xs text-slate-400">
                      · {selectedGroup.sharedSlots.length} slot
                      {selectedGroup.sharedSlots.length === 1 ? '' : 's'} · {selectedGroup.adminName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={openShareModal}
                        className="btn-accent px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share Routine / Partial</span>
                      </button>
                    )}
                    {selectedGroup.sharedSlots.length > 0 && selectedImportSlotIds.length > 0 && (
                      <button
                        type="button"
                        disabled={busyActions.importSlots}
                        onClick={() => handleImportSharedSlots(true)}
                        className="btn-accent px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{busyActions.importSlots ? 'Importing…' : `Import Selected (${selectedImportSlotIds.length})`}</span>
                      </button>
                    )}
                    {selectedGroup.sharedSlots.length > 0 && (
                      <button
                        type="button"
                        disabled={busyActions.importSlots}
                        onClick={() => handleImportSharedSlots(false)}
                        className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{busyActions.importSlots ? 'Importing…' : 'Import All'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {selectedGroup.sharedSlots.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    {isAdmin
                      ? 'No slots shared yet. Click "Share Routine / Partial" to share full or specific slots.'
                      : 'Waiting for admin to share routine slots.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                          <th className="py-2.5 pl-3 pr-2 w-8">
                            <input
                              type="checkbox"
                              aria-label="Select all shared slots to import"
                              checked={
                                selectedGroup.sharedSlots.length > 0 &&
                                selectedImportSlotIds.length === selectedGroup.sharedSlots.length
                              }
                              onChange={(e) =>
                                setSelectedImportSlotIds(
                                  e.target.checked ? selectedGroup.sharedSlots.map((s) => s.id) : []
                                )
                              }
                              className="rounded border-slate-300 dark:border-slate-600 cursor-pointer"
                            />
                          </th>
                          <th className="py-2.5 px-3">Day</th>
                          <th className="py-2.5 px-3">Time</th>
                          <th className="py-2.5 px-3">Subject</th>
                          <th className="py-2.5 px-3">Session Plan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {[...selectedGroup.sharedSlots]
                          .sort(
                            (a, b) =>
                              DAYS_OF_WEEK.indexOf(a.dayOfWeek) -
                                DAYS_OF_WEEK.indexOf(b.dayOfWeek) ||
                              timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
                          )
                          .slice(0, 40)
                          .map((slot) => {
                            const prevSigs = importedSlotSignatures[selectedGroup.id] || [];
                            const isNewOrUpdated =
                              prevSigs.length > 0 && !prevSigs.includes(slotSignature(slot));
                            const checked = selectedImportSlotIds.includes(slot.id);
                            return (
                              <tr
                                key={slot.id}
                                className={
                                  checked
                                    ? 'accent-soft-bg'
                                    : isNewOrUpdated
                                      ? 'bg-amber-50/50 dark:bg-amber-950/20'
                                      : ''
                                }
                              >
                                <td className="py-2.5 pl-3 pr-2">
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${slot.dayOfWeek} ${slot.subject}`}
                                    checked={checked}
                                    onChange={() =>
                                      setSelectedImportSlotIds((prev) =>
                                        prev.includes(slot.id)
                                          ? prev.filter((id) => id !== slot.id)
                                          : [...prev, slot.id]
                                      )
                                    }
                                    className="rounded border-slate-300 dark:border-slate-600 cursor-pointer"
                                  />
                                </td>
                                <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                  {slot.dayOfWeek}
                                  {isNewOrUpdated && (
                                    <span className="ml-1.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                      NEW
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-400">
                                  {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                  {slot.subject}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                                  {slot.taskName}
                                  {slot.note ? ` · ${slot.note}` : ''}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Group Chat & Quick Polls */}
              <div className="surface-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Group Chat & Polls
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowNewPoll((v) => !v)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold accent-soft-bg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <BarChart2 className="w-3.5 h-3.5" />
                    <span>{showNewPoll ? 'Close Poll' : '+ Quick Poll'}</span>
                  </button>
                </div>

                {showNewPoll && (
                  <form
                    onSubmit={handleCreatePoll}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <input
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="Poll question (e.g. Tomorrow's 11 AM dictation speed?)"
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <div className="flex gap-2">
                      <input
                        value={pollOptionsInput}
                        onChange={(e) => setPollOptionsInput(e.target.value)}
                        placeholder="Comma-separated options"
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={busyActions.createPoll}
                        className="btn-accent px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {busyActions.createPoll ? 'Posting…' : 'Post Poll'}
                      </button>
                    </div>
                  </form>
                )}

                {(selectedGroup.polls || []).length > 0 && (
                  <div className="space-y-2.5">
                    {(selectedGroup.polls || []).slice(0, 3).map((poll) => {
                      const totalVotes = poll.options.reduce((a, o) => a + o.voterIds.length, 0);
                      return (
                        <div
                          key={poll.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {poll.question}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {totalVotes} vote{totalVotes === 1 ? '' : 's'} · {poll.createdBy}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {poll.options.map((opt) => {
                              const voted = opt.voterIds.includes(user.id);
                              const pct =
                                totalVotes > 0
                                  ? Math.round((opt.voterIds.length / totalVotes) * 100)
                                  : 0;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => handleVotePoll(poll.id, opt.id)}
                                  className={`w-full text-left p-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                                    voted
                                      ? 'accent-soft-bg accent-ring'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                                  }`}
                                >
                                  <div className="flex justify-between">
                                    <span className="font-medium text-slate-800 dark:text-slate-100">
                                      {opt.label}
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-500">
                                      {pct}% ({opt.voterIds.length})
                                    </span>
                                  </div>
                                  <div className="mt-1 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full accent-bg rounded-full"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="max-h-60 overflow-y-auto space-y-2.5 pr-1">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-500">No messages yet.</p>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {m.userName}
                          </span>
                          <span className="font-mono tabular-nums">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-300">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Message group..."
                    aria-label="Group message"
                    className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={busyActions.sendMessage || !chatText.trim()}
                    className="btn-accent px-4 py-2 text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{busyActions.sendMessage ? 'Sending…' : 'Send'}</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create Group Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-group-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 id="create-group-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Create Study Group
            </h3>
            <form onSubmit={handleCreateGroup} className="space-y-3.5">
              <div className="space-y-1">
                <label
                  htmlFor="new-group-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Group Name
                </label>
                <input
                  id="new-group-name"
                  type="text"
                  required
                  minLength={3}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g., Patna High Court Steno Batch"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="new-group-focus"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Exam Focus
                </label>
                <input
                  id="new-group-focus"
                  type="text"
                  value={newGroupFocus}
                  onChange={(e) => setNewGroupFocus(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="new-group-desc"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Description
                </label>
                <textarea
                  id="new-group-desc"
                  rows={3}
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="Daily dictation speed, call timings, and accountability goals..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyActions.createGroup}
                  className="btn-accent px-4 py-2 text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {busyActions.createGroup ? 'Creating…' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Share Time Slots Modal (Partial Routine + Full Routine + PDF Case + 1 Slot) */}
      {showShareModal && selectedGroup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-slots-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 id="share-slots-title" className="text-base font-bold text-slate-900 dark:text-white">
                  Share Routine with {selectedGroup.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Share specific days/subjects (partial routine) or your full schedule.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                aria-label="Close share modal"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    ['partial', 'Partial Routine'],
                    ['my-routine', 'Full Routine'],
                    ['preset', 'PDF Case'],
                    ['append-slot', 'Add 1 Slot'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setShareMode(k)}
                    className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      shareMode === k
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleShareSlots} className="space-y-3.5">
                {shareMode === 'partial' && (
                  <div className="space-y-3">
                    {/* Source toggle: Weekly Master vs Today's Tasks */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950">
                        <button
                          type="button"
                          onClick={() => {
                            setPartialSource('master');
                            setPartialDayFilter('ALL');
                            setPartialSubjectFilter('ALL');
                          }}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                            partialSource === 'master'
                              ? 'btn-accent'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Master Routine ({userMasterSlots.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPartialSource('today');
                            setPartialDayFilter('ALL');
                            setPartialSubjectFilter('ALL');
                          }}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                            partialSource === 'today'
                              ? 'btn-accent'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Today&apos;s Tasks ({userTodayTasks.length})
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedShareKeys((prev) =>
                              Array.from(new Set([...prev, ...filteredPartialSlots.map((s) => s.key)]))
                            )
                          }
                          className="font-semibold accent-text hover:underline cursor-pointer"
                        >
                          Select shown ({filteredPartialSlots.length})
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => setSelectedShareKeys([])}
                          className="font-medium text-slate-500 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {/* Day Filter Chips for Master Routine */}
                    {partialSource === 'master' && (
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => setPartialDayFilter('ALL')}
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            partialDayFilter === 'ALL'
                              ? 'btn-accent'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          All Days
                        </button>
                        {DAYS_OF_WEEK.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setPartialDayFilter(d)}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                              partialDayFilter === d
                                ? 'btn-accent'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {d.slice(0, 3)}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Subject Filter */}
                    {partialSubjects.length > 1 && (
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => setPartialSubjectFilter('ALL')}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                            partialSubjectFilter === 'ALL'
                              ? 'accent-soft-bg accent-ring font-semibold'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          All Subjects
                        </button>
                        {partialSubjects.slice(0, 10).map((subj) => (
                          <button
                            key={subj}
                            type="button"
                            onClick={() => setPartialSubjectFilter(subj)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                              partialSubjectFilter === subj
                                ? 'accent-soft-bg accent-ring font-semibold'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {subj}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Checkable Slot List */}
                    <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredPartialSlots.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-500">
                          No slots in this view yet. Add tasks in Today/Master Routine or switch to &ldquo;Add 1 Slot&rdquo;.
                        </div>
                      ) : (
                        filteredPartialSlots.map((slot) => {
                          const checked = selectedShareKeys.includes(slot.key);
                          return (
                            <label
                              key={slot.key}
                              className={`flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer transition-colors ${
                                checked
                                  ? 'accent-soft-bg'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePartialKey(slot.key)}
                                className="rounded border-slate-300 dark:border-slate-600 cursor-pointer shrink-0"
                              />
                              <span className="font-mono text-[11px] text-slate-500 w-9 shrink-0">
                                {slot.dayOfWeek.slice(0, 3)}
                              </span>
                              <span className="font-mono text-[11px] accent-text shrink-0">
                                {formatTime12h(slot.startTime)}–{formatTime12h(slot.endTime)}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-white shrink-0">
                                {slot.subject}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 truncate">
                                {slot.taskName}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>

                    {/* Replace vs Append mode */}
                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={partialAppendMode}
                        onChange={(e) => setPartialAppendMode(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-600"
                      />
                      <span>Add to existing group slots (keep already shared slots)</span>
                    </label>
                  </div>
                )}

                {shareMode === 'my-routine' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Publishes all {userMasterSlots.length} slot(s) from your Weekly Master Routine to this group.
                  </p>
                )}

                {shareMode === 'preset' && (
                  <div className="space-y-1">
                    <label
                      htmlFor="share-pdf-preset"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Select PDF Case to Publish
                    </label>
                    <select
                      id="share-pdf-preset"
                      value={sharePresetId}
                      onChange={(e) => setSharePresetId(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    >
                      {PDF_ROUTINE_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.shortTitle}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {shareMode === 'append-slot' && (
                  <>
                    <div className="space-y-1">
                      <label
                        htmlFor="share-slot-day"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Day
                      </label>
                      <select
                        id="share-slot-day"
                        value={slotDay}
                        onChange={(e) => setSlotDay(e.target.value as DayOfWeek)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      >
                        {DAYS_OF_WEEK.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="share-slot-start"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                          Start
                        </label>
                        <input
                          id="share-slot-start"
                          type="time"
                          required
                          value={slotStart}
                          onChange={(e) => setSlotStart(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="share-slot-end"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                          End
                        </label>
                        <input
                          id="share-slot-end"
                          type="time"
                          required
                          value={slotEnd}
                          onChange={(e) => setSlotEnd(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="share-slot-subject"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Subject
                      </label>
                      <input
                        id="share-slot-subject"
                        type="text"
                        required
                        value={slotSubject}
                        onChange={(e) => setSlotSubject(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="share-slot-task"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Session Details
                      </label>
                      <input
                        id="share-slot-task"
                        type="text"
                        required
                        value={slotTaskName}
                        onChange={(e) => setSlotTaskName(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                    </div>
                  </>
                )}

                <div className="space-y-1">
                  <label
                    htmlFor="share-slot-note"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Admin Note (Optional)
                  </label>
                  <input
                    id="share-slot-note"
                    type="text"
                    value={slotNote}
                    onChange={(e) => setSlotNote(e.target.value)}
                    placeholder="e.g., Morning English + Shorthand batch only"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowShareModal(false)}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyActions.shareSlots || (shareMode === 'partial' && selectedShareKeys.length === 0)}
                    className="btn-accent px-4 py-2 text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {busyActions.shareSlots
                      ? 'Publishing…'
                      : shareMode === 'partial'
                        ? `Publish Selected (${selectedShareKeys.length})`
                        : 'Publish'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Invite QR Code Modal */}
      {qrDataUrl && selectedGroup && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQrDataUrl(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xs w-full p-6 text-center space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Invite QR · {selectedGroup.name}
              </h3>
              <button
                type="button"
                onClick={() => setQrDataUrl(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={qrDataUrl}
              alt={`QR invite for ${selectedGroup.name}`}
              className="w-52 h-52 mx-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2"
            />
            <p className="font-mono text-sm font-bold tracking-widest accent-text">
              {selectedGroup.inviteCode}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

const RemoteMediaTile: React.FC<{ name: string; stream: MediaStream }> = ({ name, stream }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideo = stream.getVideoTracks().some((t) => t.enabled);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-slate-700 aspect-video flex items-center justify-center">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={hasVideo ? 'w-full h-full object-cover' : 'sr-only'}
      />
      {!hasVideo && (
        <div className="flex flex-col items-center gap-2 text-slate-200">
          <div className="w-14 h-14 rounded-full bg-emerald-600 flex items-center justify-center text-lg font-bold">
            {name.slice(0, 2).toUpperCase()}
          </div>
          <span className="text-xs text-slate-300">Audio Connected</span>
        </div>
      )}
      <div className="absolute bottom-2 left-2 right-2 px-2.5 py-1 rounded-md bg-slate-950/75 text-white text-xs font-medium truncate">
        {name}
      </div>
    </div>
  );
};
