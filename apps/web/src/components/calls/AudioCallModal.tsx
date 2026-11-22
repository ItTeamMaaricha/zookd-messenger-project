import React, { useState, useEffect } from 'react';
import { useSocket } from '../../context/SocketContext';
import { Phone, PhoneOff, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';

export const AudioCallModal: React.FC = () => {
  const { activeCall, incomingCall, acceptCall, rejectCall, endCall } = useSocket();
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [duration, setDuration] = useState(0);

  const isConnected = activeCall?.status === 'CONNECTED';

  useEffect(() => {
    let timer: any;
    if (isConnected) {
      timer = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);
    } else {
      setDuration(0);
    }
    return () => clearInterval(timer);
  }, [isConnected]);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remaining = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remaining.toString().padStart(2, '0')}`;
  };

  // 1. Incoming Call Prompt
  if (incomingCall) {
    const callerName = incomingCall.caller?.profile?.displayName || 'Unknown Friend';
    return (
      <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-sm w-full text-center shadow-2xl animate-bounce">
          <div className="w-20 h-20 rounded-full bg-yellow-500/20 text-yellow-400 flex items-center justify-center mx-auto mb-4 ring-4 ring-yellow-500/30">
            <Phone className="w-10 h-10 animate-pulse" />
          </div>
          <h3 className="text-xl font-bold text-white mb-1">{callerName}</h3>
          <p className="text-sm text-slate-400 mb-8">Incoming Audio Call...</p>

          <div className="flex justify-center gap-8">
            <button
              onClick={rejectCall}
              className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-600/30 transition-all"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              onClick={acceptCall}
              className="w-14 h-14 rounded-full bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-bold flex items-center justify-center shadow-lg shadow-yellow-500/30 transition-all"
            >
              <Phone className="w-6 h-6" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Active Call Window
  if (activeCall) {
    const displayName =
      activeCall.recipient?.profile?.displayName || activeCall.caller?.profile?.displayName || 'Friend';

    return (
      <div className="fixed bottom-6 right-6 bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl z-50 w-80 text-center ring-1 ring-yellow-500/20">
        <div className="w-16 h-16 rounded-full bg-yellow-500/20 text-yellow-400 flex items-center justify-center mx-auto mb-3">
          <Phone className="w-8 h-8" />
        </div>
        <h4 className="text-base font-bold text-white">{displayName}</h4>
        <p className="text-xs text-yellow-400 font-mono mt-1">
          {isConnected ? formatDuration(duration) : 'Connecting WebRTC audio...'}
        </p>

        {/* Call Controls */}
        <div className="flex justify-center items-center gap-4 mt-6">
          <button
            onClick={() => setIsMuted(!isMuted)}
            className={`p-3 rounded-full ${
              isMuted ? 'bg-rose-600/20 text-rose-400' : 'bg-slate-800 text-slate-300'
            }`}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            onClick={endCall}
            className="p-3.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30"
          >
            <PhoneOff className="w-6 h-6" />
          </button>

          <button
            onClick={() => setIsSpeakerOn(!isSpeakerOn)}
            className={`p-3 rounded-full ${
              isSpeakerOn ? 'bg-yellow-500/20 text-yellow-400' : 'bg-slate-800 text-slate-300'
            }`}
          >
            {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
        </div>
      </div>
    );
  }

  return null;
};

