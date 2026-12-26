import React, { useState, useEffect, useRef } from 'react';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import { CallMode, CallStatus, CallType, Friendship } from '@messenger/shared';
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
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  Camera,
  Subtitles,
} from 'lucide-react';

const StreamVideo: React.FC<{
  stream: MediaStream;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}> = ({ stream, muted = false, mirror = false, className = '' }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.play().catch(() => {});
    return () => {
      if (el.srcObject === stream) {
        el.srcObject = null;
      }
    };
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${mirror ? '-scale-x-100 ' : ''}${className}`}
    />
  );
};

export const AudioCallModal: React.FC = () => {
  const { api, user } = useAuth();
  const {
    activeCall,
    incomingCall,
    callMode,
    callType,
    isMuted,
    isVideoEnabled,
    isScreenSharing,
    localVideoStream,
    remoteStreams,
    remoteScreenStreams,
    relayVideoFrames,
    isRelayActive,
    remoteMediaState,
    networkQuality,
    callTelemetry,
    keyState,
    sfuParticipants,
    audioDevices,
    videoDevices,
    selectedSinkId,
    selectedVideoDeviceId,
    callNotice,
    isCallMinimized,
    audioPlaybackBlocked,
    subtitlesEnabled,
    subtitleStatus,
    activeSubtitles,
    subtitleLanguage,
    showOriginalSubtitles,
    subtitleTextSize,
    acceptCall,
    rejectCall,
    endCall,
    minimizeCall,
    restoreCall,
    toggleMute,
    toggleVideo,
    toggleScreenShare,
    toggleSubtitles,
    unlockCallAudio,
    escalateCallToGroup,
    removeCallParticipant,
    selectAudioOutput,
    selectVideoInput,
    clearCallNotice,
  } = useSocket();

  const [duration, setDuration] = useState(0);
  const [showAddParticipant, setShowAddParticipant] = useState(false);
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showVideoMenu, setShowVideoMenu] = useState(false);
  const [isTheaterExpanded, setIsTheaterExpanded] = useState(false);

  const isConnected = activeCall?.status === CallStatus.CONNECTED;
  const hasRemoteVideo = Object.values(remoteStreams).some((s) => s.getVideoTracks().length > 0);
  const screenEntries = Object.entries(remoteScreenStreams);
  const isVideoExperience =
    callType === CallType.VIDEO ||
    isVideoEnabled ||
    isScreenSharing ||
    hasRemoteVideo ||
    screenEntries.length > 0;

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

  const peerUserId = activeCall
    ? activeCall.callerId === user?.id
      ? activeCall.recipientId
      : activeCall.callerId
    : '';
  const peerName = activeCall
    ? activeCall.callerId === user?.id
      ? activeCall.recipient?.profile?.displayName || 'Friend'
      : activeCall.caller?.profile?.displayName || 'Friend'
    : 'Friend';

  const remoteEntries = Object.entries(remoteStreams);
  const firstRemoteVideoEntry = remoteEntries.find(([, s]) => s.getVideoTracks().length > 0);
  const firstRemoteScreenEntry = screenEntries[0];
  const minimizableVideoStream =
    firstRemoteScreenEntry?.[1] || firstRemoteVideoEntry?.[1] || localVideoStream;

  const isIncomingVideo =
    incomingCall?.callType === CallType.VIDEO ||
    incomingCall?.callRecord?.callType === CallType.VIDEO;

  return (
    <>
      {audioPlaybackBlocked && activeCall && (
        <button
          onClick={unlockCallAudio}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[65] bg-amber-500 hover:bg-amber-400 text-black font-semibold px-4 py-2 rounded-full shadow-xl flex items-center gap-2 text-xs animate-pulse"
        >
          <Volume2 className="w-4 h-4" />
          <span>Browser paused call audio — Click here to enable speaker</span>
        </button>
      )}

      {callNotice && (
        <div className="fixed top-4 right-4 z-[60] bg-wa-bg-header border border-wa-green/40 text-wa-text-primary px-4 py-2.5 rounded-xl flex items-center gap-3 text-xs shadow-lg">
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
              {isIncomingVideo ? (
                <Video className="w-10 h-10 animate-pulse" />
              ) : incomingCall.isGroupInvite ? (
                <Users className="w-10 h-10 animate-pulse" />
              ) : (
                <Phone className="w-10 h-10 animate-pulse" />
              )}
            </div>
            <h3 className="text-xl font-medium text-wa-text-primary mb-1">
              {incomingCall.isGroupInvite
                ? `Group ${isIncomingVideo ? 'Video' : 'Audio'} Call`
                : incomingCall.callRecord?.caller?.profile?.displayName ||
                  `Incoming ${isIncomingVideo ? 'Video' : 'Audio'} Call`}
            </h3>
            <p className="text-sm text-wa-text-secondary mb-8">
              {incomingCall.isGroupInvite
                ? `Encrypted ${isIncomingVideo ? 'video conference' : 'voice session'}`
                : `Zookd Messenger encrypted ${isIncomingVideo ? 'video' : 'audio'} call`}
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
                {isIncomingVideo ? <Video className="w-6 h-6" /> : <Phone className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Floating Minimized Mini-Call Card (Supports Live Video PiP!) */}
      {activeCall && isCallMinimized && (
        <div
          onClick={restoreCall}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && restoreCall()}
          className="fixed bottom-5 right-5 z-50 bg-wa-bg-header border border-wa-green/60 rounded-2xl overflow-hidden shadow-2xl cursor-pointer hover:border-wa-green transition-all w-72"
        >
          {isVideoExperience && minimizableVideoStream && (
            <div className="relative h-36 w-full bg-black">
              <StreamVideo
                stream={minimizableVideoStream}
                muted
                mirror={!firstRemoteVideoEntry && !firstRemoteScreenEntry && !isScreenSharing}
                className="w-full h-full object-cover"
              />
              <span className="absolute top-2 left-2 text-[10px] px-2 py-0.5 rounded-full bg-black/60 text-white">
                {firstRemoteScreenEntry ? 'Screen' : 'Live Video'}
              </span>
            </div>
          )}
          <div className="px-3.5 py-2.5 flex items-center gap-3">
            <div className="relative w-9 h-9 rounded-full bg-wa-green/20 text-wa-green flex items-center justify-center shrink-0">
              {isVideoExperience ? (
                <Video className="w-4 h-4" />
              ) : callMode === CallMode.SFU_GROUP ? (
                <Users className="w-4 h-4" />
              ) : (
                <Phone className="w-4 h-4" />
              )}
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-wa-bg-header animate-pulse" />
            </div>
            <div className="min-w-0 flex-1 text-left">
              <p className="text-sm font-medium text-wa-text-primary truncate">
                {callMode === CallMode.SFU_GROUP
                  ? `Group (${sfuParticipants.length || 1})`
                  : peerName}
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
        </div>
      )}

      {/* 3. Active Video / Conference Stage OR Compact Audio Card */}
      {activeCall && !isCallMinimized && isVideoExperience && (
        <div className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-2 sm:p-5">
          <div
            className={`bg-[#0b141a] border border-wa-border rounded-3xl flex flex-col overflow-hidden shadow-2xl transition-all ${
              isTheaterExpanded ? 'w-full h-full' : 'w-full max-w-5xl h-[min(720px,92vh)]'
            }`}
          >
            {/* Top Status Bar */}
            <div className="px-5 py-3 bg-[#111b21] border-b border-wa-border flex items-center justify-between text-xs text-wa-text-secondary">
              <div className="flex items-center gap-3">
                <span className={`inline-flex items-center gap-1.5 font-medium ${keyState === 'failed' ? 'text-rose-400' : 'text-wa-green'}`}>
                  <ShieldCheck className="w-4 h-4" />
                  {keyState === 'failed'
                    ? 'Key Error'
                    : callMode === CallMode.SFU_GROUP
                      ? 'Encrypted Conference'
                      : keyState === 'ready'
                        ? 'E2EE Video'
                        : 'Encrypted Video'}
                </span>
                <span className="text-wa-text-primary font-medium truncate max-w-[200px]">
                  {callMode === CallMode.SFU_GROUP
                    ? `Conference (${Math.max(1, sfuParticipants.length)})`
                    : peerName}
                </span>
                <span className="font-mono text-wa-green">
                  {isConnected
                    ? formatDuration(duration)
                    : activeCall.status === CallStatus.CONNECTING
                      ? 'Connecting...'
                      : activeCall.status === CallStatus.RINGING
                        ? 'Ringing...'
                        : 'Calling...'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 font-medium px-2 py-0.5 rounded-full bg-black/30 ${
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
                  {isRelayActive
                    ? 'E2EE Relay'
                    : callTelemetry
                      ? `${networkQuality} (${callTelemetry.rttMs}ms)`
                      : isConnected
                        ? networkQuality
                        : 'Connecting...'}
                </span>
                <button
                  onClick={() => setIsTheaterExpanded((v) => !v)}
                  title={isTheaterExpanded ? 'Exit full size' : 'Expand theater view'}
                  className="p-1.5 rounded-lg hover:bg-wa-bg-active text-wa-text-secondary hover:text-white"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
                <button
                  onClick={minimizeCall}
                  title="Minimize to floating PiP"
                  className="p-1.5 rounded-lg hover:bg-wa-bg-active text-wa-text-secondary hover:text-white"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Video Conference / 1-on-1 Stage */}
            <div className="relative flex-1 min-h-0 p-3 flex flex-col gap-3 overflow-hidden">
              {firstRemoteScreenEntry && (
                <div className="relative flex-1 min-h-[220px] rounded-2xl overflow-hidden bg-black border border-wa-green/40">
                  <StreamVideo
                    stream={firstRemoteScreenEntry[1]}
                    muted
                    className="w-full h-full object-contain"
                  />
                  <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/70 text-xs text-white flex items-center gap-1.5">
                    <MonitorUp className="w-3.5 h-3.5 text-wa-green" />
                    <span>Shared screen</span>
                  </div>
                </div>
              )}

              {callMode === CallMode.P2P ? (
                <div className="relative flex-1 min-h-0 rounded-2xl overflow-hidden bg-[#182229] flex items-center justify-center">
                  {isConnected && !isRelayActive && peerUserId && remoteStreams[peerUserId]?.getVideoTracks().length ? (
                    <StreamVideo
                      stream={remoteStreams[peerUserId]}
                      muted
                      className="w-full h-full object-cover"
                    />
                  ) : peerUserId && relayVideoFrames[peerUserId] ? (
                    <img
                      src={relayVideoFrames[peerUserId]}
                      alt={peerName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center space-y-3">
                      <div className="w-24 h-24 rounded-full bg-wa-green/20 text-wa-green flex items-center justify-center mx-auto text-3xl font-semibold">
                        {peerName[0]?.toUpperCase() || 'F'}
                      </div>
                      <p className="text-lg font-medium text-white">{peerName}</p>
                      <p className="text-xs text-wa-text-secondary">
                        {remoteMediaState[peerUserId]?.isVideoEnabled === false
                          ? 'Camera is off'
                          : isConnected
                            ? 'Audio connected — waiting for video stream'
                            : 'Establishing encrypted media...'}
                      </p>
                    </div>
                  )}

                  {remoteMediaState[peerUserId]?.isMuted && (
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-rose-600/80 text-white text-xs flex items-center gap-1">
                      <MicOff className="w-3.5 h-3.5" /> Muted
                    </div>
                  )}

                  {/* Local Self-View PiP */}
                  <div className="absolute bottom-3 right-3 w-36 sm:w-44 aspect-video rounded-xl overflow-hidden bg-[#202c33] border border-white/20 shadow-xl flex items-center justify-center">
                    {localVideoStream ? (
                      <StreamVideo
                        stream={localVideoStream}
                        muted
                        mirror={!isScreenSharing}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center text-wa-text-secondary text-[11px] flex flex-col items-center gap-1">
                        <VideoOff className="w-4 h-4" />
                        <span>Camera Off</span>
                      </div>
                    )}
                    <span className="absolute bottom-1 left-1.5 text-[10px] px-1.5 py-0.5 rounded bg-black/60 text-white">
                      {isScreenSharing ? 'Your Screen' : 'You'}
                    </span>
                  </div>
                </div>
              ) : (
                /* Multi-Participant Group Video Conference Grid */
                <div
                  className={`flex-1 min-h-0 grid gap-2.5 overflow-y-auto ${
                    (sfuParticipants.length || 1) <= 2
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : (sfuParticipants.length || 1) <= 4
                        ? 'grid-cols-2'
                        : 'grid-cols-2 lg:grid-cols-3'
                  }`}
                >
                  {(sfuParticipants.length > 0
                    ? sfuParticipants
                    : [
                        {
                          userId: user?.id || 'local',
                          name: 'You',
                          isMuted,
                          isSpeaking: false,
                          isVideoEnabled,
                          isScreenSharing,
                        },
                      ]
                  ).map((p) => {
                    const isLocalTile = p.userId === user?.id || p.userId === 'local';
                    const tileStream = isLocalTile ? localVideoStream : remoteStreams[p.userId];
                    const hasTileVideo = Boolean(tileStream && tileStream.getVideoTracks().length > 0);
                    const canRemove =
                      !isLocalTile && activeCall.callerId === user?.id;

                    return (
                      <div
                        key={p.userId}
                        className={`relative rounded-2xl overflow-hidden bg-[#182229] flex items-center justify-center min-h-[160px] border-2 transition-colors ${
                          p.isSpeaking ? 'border-wa-green' : 'border-transparent'
                        }`}
                      >
                        {hasTileVideo && tileStream ? (
                          <StreamVideo
                            stream={tileStream}
                            muted
                            mirror={isLocalTile && !isScreenSharing}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center space-y-2">
                            <div className="w-16 h-16 rounded-full bg-wa-green/20 text-wa-green flex items-center justify-center mx-auto text-xl font-semibold">
                              {p.name[0]?.toUpperCase() || 'U'}
                            </div>
                            <p className="text-xs text-wa-text-secondary">
                              {p.isMuted ? 'Mic Muted' : 'Audio Active'}
                            </p>
                          </div>
                        )}

                        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-black/65 text-xs text-white truncate flex items-center gap-1.5">
                            {p.isMuted && <MicOff className="w-3 h-3 text-rose-400 shrink-0" />}
                            <span className="truncate">{isLocalTile ? 'You' : p.name}</span>
                          </span>

                          {canRemove && (
                            <button
                              onClick={() => void removeCallParticipant(p.userId)}
                              title={`Remove ${p.name}`}
                              className="p-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white"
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

              {/* Live Translated Subtitles Overlay */}
              {subtitlesEnabled && (
                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 w-[92%] max-w-xl z-20 flex flex-col items-center gap-1.5">
                  {activeSubtitles.length > 0 ? (
                    activeSubtitles.map((sub) => (
                      <div
                        key={sub.id}
                        className="w-full px-3.5 py-2 rounded-xl bg-black/80 backdrop-blur-md border border-white/10 text-center shadow-lg"
                      >
                        <p
                          className={`font-medium text-white leading-snug ${
                            subtitleTextSize === 'LARGE'
                              ? 'text-base'
                              : subtitleTextSize === 'SMALL'
                                ? 'text-xs'
                                : 'text-sm'
                          }`}
                        >
                          <span className="text-wa-green font-semibold mr-1.5">
                            {sub.speakerName}:
                          </span>
                          {sub.translatedText}
                        </p>
                        {showOriginalSubtitles &&
                          sub.originalText &&
                          sub.originalText.toLowerCase() !== sub.translatedText.toLowerCase() && (
                            <p className="text-[11px] text-white/70 mt-0.5 italic">
                              {sub.originalText}
                            </p>
                          )}
                      </div>
                    ))
                  ) : (
                    <div className="px-3 py-1 rounded-full bg-black/70 border border-white/10 text-[11px] text-white/80">
                      {subtitleStatus || `Live captions (${subtitleLanguage.toUpperCase()})`}
                    </div>
                  )}
                </div>
              )}

              {/* Device Selectors Popovers */}
              {showAudioMenu && audioDevices.length > 0 && (
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-[#202c33] border border-wa-border rounded-xl p-2 text-xs space-y-1 w-64 shadow-2xl z-20">
                  <div className="text-[10px] uppercase text-wa-text-secondary px-1">Audio Output</div>
                  {audioDevices.map((d) => (
                    <button
                      key={d.deviceId}
                      onClick={() => {
                        void selectAudioOutput(d.deviceId);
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

              {showVideoMenu && videoDevices.length > 0 && (
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-[#202c33] border border-wa-border rounded-xl p-2 text-xs space-y-1 w-64 shadow-2xl z-20">
                  <div className="text-[10px] uppercase text-wa-text-secondary px-1">Select Camera</div>
                  {videoDevices.map((d, idx) => (
                    <button
                      key={d.deviceId}
                      onClick={() => {
                        void selectVideoInput(d.deviceId);
                        setShowVideoMenu(false);
                      }}
                      className={`w-full text-left px-2 py-1 rounded truncate ${
                        selectedVideoDeviceId === d.deviceId
                          ? 'bg-wa-green/20 text-wa-green'
                          : 'text-wa-text-primary hover:bg-wa-bg-header'
                      }`}
                    >
                      {d.label || `Camera ${idx + 1}`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Bottom Control Bar */}
            <div className="px-6 py-4 bg-[#111b21] border-t border-wa-border flex flex-wrap justify-center items-center gap-3">
              <button
                onClick={toggleMute}
                title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`p-3 rounded-full transition-colors ${
                  isMuted ? 'bg-rose-600/25 text-rose-400' : 'bg-[#202c33] text-wa-text-primary hover:bg-wa-bg-active'
                }`}
              >
                {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              <button
                onClick={() => void toggleVideo()}
                title={isVideoEnabled ? 'Turn camera off' : 'Turn camera on'}
                className={`p-3 rounded-full transition-colors ${
                  !isVideoEnabled ? 'bg-rose-600/25 text-rose-400' : 'bg-[#202c33] text-wa-text-primary hover:bg-wa-bg-active'
                }`}
              >
                {isVideoEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
              </button>

              {videoDevices.length > 1 && (
                <button
                  onClick={() => {
                    setShowVideoMenu((v) => !v);
                    setShowAudioMenu(false);
                  }}
                  title="Switch camera"
                  className="p-3 rounded-full bg-[#202c33] text-wa-text-primary hover:bg-wa-bg-active transition-colors"
                >
                  <Camera className="w-5 h-5" />
                </button>
              )}

              <button
                onClick={() => void toggleScreenShare()}
                title={isScreenSharing ? 'Stop screen sharing' : 'Share screen'}
                className={`p-3 rounded-full transition-colors ${
                  isScreenSharing ? 'bg-wa-green text-white' : 'bg-[#202c33] text-wa-text-primary hover:bg-wa-bg-active'
                }`}
              >
                {isScreenSharing ? <MonitorOff className="w-5 h-5" /> : <MonitorUp className="w-5 h-5" />}
              </button>

              <button
                onClick={toggleSubtitles}
                title={subtitlesEnabled ? 'Turn off live captions' : 'Turn on live translated captions'}
                className={`p-3 rounded-full transition-colors ${
                  subtitlesEnabled
                    ? 'bg-wa-green/25 text-wa-green ring-1 ring-wa-green/60'
                    : 'bg-[#202c33] text-wa-text-primary hover:bg-wa-bg-active'
                }`}
              >
                <Subtitles className="w-5 h-5" />
              </button>

              <button
                onClick={openAddParticipant}
                title="Add participant to conference"
                className="p-3 rounded-full bg-[#202c33] text-wa-text-primary hover:text-wa-green hover:bg-wa-bg-active transition-colors"
              >
                <UserPlus className="w-5 h-5" />
              </button>

              {audioDevices.length > 0 && (
                <button
                  onClick={() => {
                    setShowAudioMenu((v) => !v);
                    setShowVideoMenu(false);
                  }}
                  title="Switch audio output device"
                  className="p-3 rounded-full bg-[#202c33] text-wa-text-primary hover:bg-wa-bg-active transition-colors"
                >
                  <Volume2 className="w-5 h-5" />
                </button>
              )}

              <button
                onClick={endCall}
                title="End call"
                className="px-5 py-3 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30 flex items-center gap-2 font-medium text-sm"
              >
                <PhoneOff className="w-5 h-5" />
                <span>End</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Compact Audio Call Floating Card (with seamless Video/Screen upgrade buttons!) */}
      {activeCall && !isCallMinimized && !isVideoExperience && (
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
                className={`inline-flex items-center gap-1 font-medium ${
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
                {isRelayActive
                    ? 'E2EE Relay'
                    : callTelemetry
                      ? `${networkQuality} (${callTelemetry.rttMs}ms)`
                      : isConnected
                        ? networkQuality
                        : 'Connecting...'}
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
              : peerName}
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
                    void selectAudioOutput(d.deviceId);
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

          {/* Live Translated Subtitles Panel */}
          {subtitlesEnabled && (
            <div className="mt-3 px-3 py-2 rounded-xl bg-black/65 border border-white/10 text-left space-y-1.5">
              {activeSubtitles.length > 0 ? (
                activeSubtitles.map((sub) => (
                  <div key={sub.id}>
                    <p
                      className={`text-white leading-snug ${
                        subtitleTextSize === 'LARGE'
                          ? 'text-sm'
                          : subtitleTextSize === 'SMALL'
                            ? 'text-[11px]'
                            : 'text-xs'
                      }`}
                    >
                      <span className="text-wa-green font-semibold mr-1">
                        {sub.speakerName}:
                      </span>
                      {sub.translatedText}
                    </p>
                    {showOriginalSubtitles &&
                      sub.originalText &&
                      sub.originalText.toLowerCase() !== sub.translatedText.toLowerCase() && (
                        <p className="text-[10px] text-white/65 italic">{sub.originalText}</p>
                      )}
                  </div>
                ))
              ) : (
                <p className="text-[11px] text-wa-text-secondary text-center">
                  {subtitleStatus || `Listening for captions (${subtitleLanguage.toUpperCase()})`}
                </p>
              )}
            </div>
          )}

          {/* Call Controls */}
          <div className="flex justify-center items-center gap-2.5 mt-5">
            <button
              onClick={toggleMute}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`p-2.5 rounded-full transition-colors ${
                isMuted ? 'bg-rose-600/20 text-rose-400' : 'bg-wa-bg-panel text-wa-text-secondary hover:text-white'
              }`}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <button
              onClick={() => void toggleVideo()}
              title="Switch to video call"
              className="p-2.5 rounded-full bg-wa-bg-panel text-wa-text-secondary hover:text-wa-green transition-colors"
            >
              <Video className="w-5 h-5" />
            </button>

            <button
              onClick={toggleSubtitles}
              title={subtitlesEnabled ? 'Turn off live captions' : 'Turn on live translated captions'}
              className={`p-2.5 rounded-full transition-colors ${
                subtitlesEnabled
                  ? 'bg-wa-green/25 text-wa-green ring-1 ring-wa-green/60'
                  : 'bg-wa-bg-panel text-wa-text-secondary hover:text-wa-green'
              }`}
            >
              <Subtitles className="w-5 h-5" />
            </button>

            <button
              onClick={openAddParticipant}
              title="Add participant to active call"
              className="p-2.5 rounded-full bg-wa-bg-panel text-wa-text-secondary hover:text-wa-green transition-colors"
            >
              <UserPlus className="w-5 h-5" />
            </button>

            {audioDevices.length > 0 && (
              <button
                onClick={() => setShowAudioMenu(!showAudioMenu)}
                title="Switch audio output device"
                className="p-2.5 rounded-full bg-wa-bg-panel text-wa-text-secondary hover:text-white transition-colors"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            )}

            <button
              onClick={endCall}
              title="End call"
              className="p-3 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* 5. Add Participant Modal During Active Call */}
      {showAddParticipant && (
        <div className="fixed inset-0 bg-black/65 z-[60] flex items-center justify-center p-4">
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
