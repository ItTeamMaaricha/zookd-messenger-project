import React, { useState, useEffect } from 'react';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import { CallMode, CallStatus, Friendship } from '@messenger/shared';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  UserPlus,
  Users,
  Wifi,
  Volume2,
  X,
  ShieldCheck,
  Minimize2,
  Maximize2,
} from 'lucide-react';

export const AudioCallModal: React.FC = () => {
  const { api, user } = useAuth();
  const {
    activeCall,
    incomingCall,
    callMode,
    isMuted,
    networkQuality,
    callTelemetry,
    keyState,
    sfuParticipants,
    audioDevices,
    selectedSinkId,
    callNotice,
    isCallMinimized,
    acceptCall,
    rejectCall,
    endCall,
    minimizeCall,
    restoreCall,
    toggleMute,
    escalateCallToGroup,
    removeCallParticipant,
    selectAudioOutput,
    clearCallNotice,
  } = useSocket();

  const [duration, setDuration] = useState(0);
  const [showAddParticipant, setShowAddParticipant] = useState(false);
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [showAudioMenu, setShowAudioMenu] = useState(false);

  const isConnected = activeCall?.status === CallStatus.CONNECTED;

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (isConnected) {
      timer = setInterval(() => setDuration((prev) => prev + 1), 1000);
    } else {
      setDuration(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isConnected]);

  useEffect(() => {
    if (!activeCall || isCallMinimized) return;
    const onPopState = () => minimizeCall();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showAddParticipant) minimizeCall();
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeCall, isCallMinimized, showAddParticipant, minimizeCall]);

  const openAddParticipant = async () => {
    setShowAddParticipant(true);
    try {
      const res = await api.getFriends();
      if (res.success && res.data) {
        setFriends(res.data.friends);
      }
    } catch {}
  };

  const handleInviteFriend = async (friendId: string) => {
    await escalateCallToGroup([friendId]);
    setShowAddParticipant(false);
  };

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remaining = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remaining.toString().padStart(2, '0')}`;
  };

  return (
    <>
      {callNotice && (
        <div className="fixed top-4 right-4 z-50 bg-wa-bg-header border border-wa-green/40 text-wa-text-primary px-4 py-2.5 rounded-xl flex items-center gap-3 text-xs">
          <span>{callNotice}</span>
          <button onClick={clearCallNotice} className="text-wa-text-secondary hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Incoming Call Prompt */}
      {incomingCall && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-wa-bg-header border border-wa-border rounded-3xl p-8 max-w-sm w-full text-center">
            <div className="w-20 h-20 rounded-full bg-wa-green/20 text-wa-green flex items-center justify-center mx-auto mb-4 ring-4 ring-wa-green/30">
              {incomingCall.isGroupInvite ? (
                <Users className="w-10 h-10 animate-pulse" />
              ) : (
                <Phone className="w-10 h-10 animate-pulse" />
              )}
            </div>
            <h3 className="text-xl font-medium text-wa-text-primary mb-1">
              {incomingCall.isGroupInvite
                ? 'Group Audio Call Invitation'
                : incomingCall.callRecord?.caller?.profile?.displayName || 'Incoming Audio Call'}
            </h3>
            <p className="text-sm text-wa-text-secondary mb-8">
              {incomingCall.isGroupInvite
                ? 'Encrypted LiveKit SFU voice session'
                : 'Zookd Messenger encrypted WebRTC audio call'}
            </p>

            <div className="flex justify-center gap-8">
              <button
                onClick={rejectCall}
                title="Decline"
                className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-600/30 transition-all"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
              <button
                onClick={acceptCall}
                title="Accept"
                className="w-14 h-14 rounded-full bg-wa-green hover:bg-wa-green-dark text-white font-bold flex items-center justify-center shadow-lg shadow-wa-green/30 transition-all"
              >
                <Phone className="w-6 h-6" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Active Call Window or Floating Mini-Call Card */}
      {activeCall && isCallMinimized && (
        <div
          onClick={restoreCall}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && restoreCall()}
          className="fixed bottom-5 right-5 z-50 bg-wa-bg-header border border-wa-green/60 rounded-2xl px-4 py-2.5 shadow-2xl flex items-center gap-3 cursor-pointer hover:border-wa-green transition-all max-w-xs"
        >
          <div className="relative w-9 h-9 rounded-full bg-wa-green/20 text-wa-green flex items-center justify-center shrink-0">
            {callMode === CallMode.SFU_GROUP ? <Users className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-wa-bg-header animate-pulse" />
          </div>
          <div className="min-w-0 flex-1 text-left">
            <p className="text-sm font-medium text-wa-text-primary truncate">
              {callMode === CallMode.SFU_GROUP
                ? `Group Call (${sfuParticipants.length || 1})`
                : activeCall.callerId === user?.id
                  ? activeCall.recipient?.profile?.displayName || 'Friend'
                  : activeCall.caller?.profile?.displayName || 'Friend'}
            </p>
            <p className="text-[11px] text-wa-green font-mono">
              {isConnected ? `Connected • ${formatDuration(duration)}` : activeCall.status}
            </p>
          </div>
          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={toggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                isMuted ? 'bg-amber-500/20 text-amber-400' : 'bg-wa-bg-panel text-wa-text-primary hover:bg-wa-bg-active'
              }`}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              onClick={restoreCall}
              title="Expand call"
              className="w-8 h-8 rounded-full bg-wa-bg-panel text-wa-text-primary hover:bg-wa-bg-active flex items-center justify-center transition-colors"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              onClick={endCall}
              title="End call"
              className="w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {activeCall && !isCallMinimized && (
        <div className="fixed bottom-6 right-6 bg-wa-bg-header border border-wa-green/40 rounded-2xl p-5 z-50 w-80 text-center shadow-2xl">
          <div className="flex items-center justify-between text-[11px] text-wa-text-secondary mb-3">
            <span className={`inline-flex items-center gap-1 ${keyState === 'failed' ? 'text-rose-400' : 'text-wa-green'}`}>
              <ShieldCheck className="w-3.5 h-3.5" />
              {keyState === 'failed'
                ? 'Key Error'
                : callMode === CallMode.SFU_GROUP
                  ? 'SFU E2EE'
                  : keyState === 'ready'
                    ? 'E2EE Verified'
                    : 'P2P Encrypted'}
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 ${
                  networkQuality === 'GOOD'
                    ? 'text-emerald-400'
                    : networkQuality === 'FAIR'
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }`}
                title={
                  callTelemetry
                    ? `RTT: ${callTelemetry.rttMs}ms • Jitter: ${callTelemetry.jitterMs}ms • Loss: ${callTelemetry.packetLossPct}%`
                    : `Network quality: ${networkQuality}`
                }
              >
                <Wifi className="w-3.5 h-3.5" />
                {callTelemetry ? `${networkQuality} (${callTelemetry.rttMs}ms)` : networkQuality}
              </span>
              <button
                onClick={minimizeCall}
                title="Minimize call"
                className="p-1 rounded-lg hover:bg-wa-bg-panel text-wa-text-secondary hover:text-wa-text-primary transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="w-14 h-14 rounded-full bg-wa-green/20 text-wa-green flex items-center justify-center mx-auto mb-2.5">
            {callMode === CallMode.SFU_GROUP ? (
              <Users className="w-7 h-7" />
            ) : (
              <Phone className="w-7 h-7" />
            )}
          </div>

          <h4 className="text-base font-medium text-wa-text-primary">
            {callMode === CallMode.SFU_GROUP
              ? `Group Call (${sfuParticipants.length || 1})`
              : activeCall.callerId === user?.id
              ? activeCall.recipient?.profile?.displayName || 'Friend'
              : activeCall.caller?.profile?.displayName || 'Friend'}
          </h4>
          <p className="text-xs text-wa-green font-mono mt-1">
            {isConnected
              ? formatDuration(duration)
              : activeCall.status === CallStatus.CONNECTING
                ? 'Connecting audio...'
                : activeCall.status === CallStatus.RINGING
                  ? 'Ringing...'
                  : activeCall.status === CallStatus.INITIATING
                    ? 'Calling...'
                    : activeCall.status}
          </p>

          {/* Active SFU Participants */}
          {callMode === CallMode.SFU_GROUP && sfuParticipants.length > 0 && (
            <div className="mt-3 max-h-28 overflow-y-auto bg-wa-bg-panel rounded-xl p-2 space-y-1 text-left">
              {sfuParticipants.map((p) => {
                const canRemove = activeCall.callerId === user?.id && p.userId !== user?.id;
                return (
                  <div key={p.userId} className="flex items-center justify-between text-xs px-2 py-1">
                    <span className={`truncate ${p.isSpeaking ? 'text-wa-green-light font-medium' : 'text-wa-text-primary'}`}>
                      {p.name}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-wa-text-secondary">
                        {p.isMuted ? 'Muted' : p.isSpeaking ? 'Speaking' : 'Live'}
                      </span>
                      {canRemove && (
                        <button
                          onClick={() => void removeCallParticipant(p.userId)}
                          title={`Remove ${p.name}`}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Audio Output Device Picker */}
          {showAudioMenu && audioDevices.length > 0 && (
            <div className="mt-3 bg-wa-bg-panel border border-wa-bg-active rounded-xl p-2 text-left text-xs space-y-1">
              <div className="text-[10px] uppercase text-wa-text-secondary px-1">Audio Output</div>
              {audioDevices.map((d) => (
                <button
                  key={d.deviceId}
                  onClick={() => {
                    selectAudioOutput(d.deviceId);
                    setShowAudioMenu(false);
                  }}
                  className={`w-full text-left px-2 py-1 rounded truncate ${
                    selectedSinkId === d.deviceId
                      ? 'bg-wa-green/20 text-wa-green'
                      : 'text-wa-text-primary hover:bg-wa-bg-header'
                  }`}
                >
                  {d.label || `Speaker (${d.deviceId.slice(0, 6)})`}
                </button>
              ))}
            </div>
          )}

          {/* Call Controls */}
          <div className="flex justify-center items-center gap-3 mt-5">
            <button
              onClick={toggleMute}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`p-3 rounded-full transition-colors ${
                isMuted ? 'bg-rose-600/20 text-rose-400' : 'bg-wa-bg-panel text-wa-text-secondary hover:text-white'
              }`}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <button
              onClick={openAddParticipant}
              title="Add participant to active call"
              className="p-3 rounded-full bg-wa-bg-panel text-wa-text-secondary hover:text-wa-green transition-colors"
            >
              <UserPlus className="w-5 h-5" />
            </button>

            {audioDevices.length > 0 && (
              <button
                onClick={() => setShowAudioMenu(!showAudioMenu)}
                title="Switch audio output device"
                className="p-3 rounded-full bg-wa-bg-panel text-wa-text-secondary hover:text-white transition-colors"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            )}

            <button
              onClick={endCall}
              title="End call"
              className="p-3.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}

      {/* 3. Add Participant Modal During Active Call */}
      {showAddParticipant && (
        <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4">
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-sm overflow-hidden">
            <div className="p-4 border-b border-wa-border flex items-center justify-between">
              <h3 className="text-sm font-medium text-wa-text-primary flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-wa-green" />
                Add Participant to Call
              </h3>
              <button onClick={() => setShowAddParticipant(false)} className="text-wa-text-secondary hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-72 overflow-y-auto space-y-1.5 bg-wa-bg-panel">
              {friends.length === 0 ? (
                <p className="text-xs text-wa-text-secondary text-center py-4">No accepted friends available to invite.</p>
              ) : (
                friends
                  .filter(
                    (f) =>
                      f.friendId !== activeCall?.callerId &&
                      f.friendId !== activeCall?.recipientId &&
                      !sfuParticipants.some((p) => p.userId === f.friendId)
                  )
                  .map((f) => (
                    <button
                      key={f.id}
                      onClick={() => handleInviteFriend(f.friendId)}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-wa-bg-header hover:bg-wa-bg-active text-left transition-colors"
                    >
                      <div>
                        <p className="text-sm text-wa-text-primary">{f.friend.profile?.displayName || 'Friend'}</p>
                        <p className="text-xs text-wa-text-secondary">@{f.friend.profile?.username}</p>
                      </div>
                      <span className="text-xs px-2.5 py-1 rounded-full bg-wa-green/20 text-wa-green font-medium">
                        Invite
                      </span>
                    </button>
                  ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
