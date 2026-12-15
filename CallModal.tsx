import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { formatCallDuration } from '../lib/format';
import { acquireLocalMedia, fetchRtcConfiguration, stopMediaStream } from '../lib/webrtc';
import type { ActiveCallSession } from '../types';
import { Avatar } from './Avatar';

interface CallModalProps {
  session: ActiveCallSession | null;
  socket: Socket | null;
  onUpdateSession: (updater: (prev: ActiveCallSession | null) => ActiveCallSession | null) => void;
  onClose: () => void;
}

export function CallModal({ session, socket, onUpdateSession, onClose }: CallModalProps) {
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const initiatedRef = useRef<string | null>(null);

  const cleanupMediaAndPeer = useCallback(() => {
    stopMediaStream(localStreamRef.current);
    stopMediaStream(remoteStreamRef.current);
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    initiatedRef.current = null;

    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore peer close errors
      }
      pcRef.current = null;
    }
  }, []);

  const attachLocalStream = useCallback((stream: MediaStream) => {
    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }
  }, []);

  const createPeerConnection = useCallback(
    (targetUserId: number, localStream: MediaStream, rtcConfig: RTCConfiguration) => {
      const pc = new RTCPeerConnection(rtcConfig);
      pcRef.current = pc;

      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      pc.ontrack = (event) => {
        for (const streamTrack of event.streams[0]?.getTracks() ?? [event.track]) {
          remoteStream.addTrack(streamTrack);
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('call:ice-candidate', {
            targetUserId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      const syncConnectionState = () => {
        const state = pc.connectionState;
        const iceState = pc.iceConnectionState;
        if (state === 'connected' || iceState === 'connected' || iceState === 'completed') {
          onUpdateSession((prev) => (prev ? { ...prev, phase: 'connected' } : null));
        } else if (state === 'failed' || iceState === 'failed') {
          onUpdateSession((prev) =>
            prev
              ? {
                  ...prev,
                  phase: 'error',
                  errorMessage:
                    'Media connection failed. Check firewall or Twilio TURN server configuration.',
                }
              : null,
          );
        } else if (state === 'disconnected' || state === 'closed') {
          onUpdateSession((prev) =>
            prev && prev.phase === 'connected' ? { ...prev, phase: 'ended' } : prev,
          );
        }
      };

      pc.onconnectionstatechange = syncConnectionState;
      pc.oniceconnectionstatechange = syncConnectionState;
      return pc;
    },
    [socket, onUpdateSession],
  );

  // Start outgoing call when session enters 'calling'
  useEffect(() => {
    if (!session || session.isIncoming || session.phase !== 'calling' || !socket) return;
    const key = `${session.peer.id}-${session.callType}`;
    if (initiatedRef.current === key) return;
    initiatedRef.current = key;

    let cancelled = false;
    (async () => {
      try {
        const [stream, rtcConfig] = await Promise.all([
          acquireLocalMedia(session.callType),
          fetchRtcConfiguration(),
        ]);
        if (cancelled) {
          stopMediaStream(stream);
          return;
        }
        attachLocalStream(stream);
        const pc = createPeerConnection(session.peer.id, stream, rtcConfig);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('call:initiate', {
          targetUserId: session.peer.id,
          chatId: session.chatId,
          callType: session.callType,
          offer,
        });
      } catch (err) {
        cleanupMediaAndPeer();
        onUpdateSession((prev) =>
          prev
            ? {
                ...prev,
                phase: 'error',
                errorMessage: err instanceof Error ? err.message : 'Unable to start call.',
              }
            : null,
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session, socket, attachLocalStream, createPeerConnection, cleanupMediaAndPeer, onUpdateSession]);

  // Listen to WebRTC signaling replies
  useEffect(() => {
    if (!socket || !session) return;

    const handleAccepted = async (payload: {
      accepterId: number;
      answer: RTCSessionDescriptionInit;
    }) => {
      if (!pcRef.current) return;
      try {
        onUpdateSession((prev) => (prev ? { ...prev, phase: 'connecting' } : null));
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.answer));
        for (const candidate of pendingIceRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        }
        pendingIceRef.current = [];
      } catch {
        onUpdateSession((prev) =>
          prev ? { ...prev, phase: 'error', errorMessage: 'Failed to negotiate call media.' } : null,
        );
      }
    };

    const handleIce = async (payload: {
      fromUserId: number;
      candidate: RTCIceCandidateInit;
    }) => {
      if (!payload.candidate) return;
      if (pcRef.current && pcRef.current.remoteDescription) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } catch {
          // Ignore stale ICE candidate
        }
      } else {
        pendingIceRef.current.push(payload.candidate);
      }
    };

    const handleRejected = (payload: { reason?: string }) => {
      cleanupMediaAndPeer();
      onUpdateSession((prev) =>
        prev
          ? {
              ...prev,
              phase: 'error',
              errorMessage: payload.reason || 'Call declined.',
            }
          : null,
      );
    };

    const handleUnavailable = (payload: { reason?: string }) => {
      cleanupMediaAndPeer();
      onUpdateSession((prev) =>
        prev
          ? {
              ...prev,
              phase: 'error',
              errorMessage: payload.reason || 'Recipient is unavailable.',
            }
          : null,
      );
    };

    const handleEnded = () => {
      cleanupMediaAndPeer();
      onClose();
    };

    socket.on('call:accepted', handleAccepted);
    socket.on('call:ice-candidate', handleIce);
    socket.on('call:rejected', handleRejected);
    socket.on('call:unavailable', handleUnavailable);
    socket.on('call:ended', handleEnded);

    return () => {
      socket.off('call:accepted', handleAccepted);
      socket.off('call:ice-candidate', handleIce);
      socket.off('call:rejected', handleRejected);
      socket.off('call:unavailable', handleUnavailable);
      socket.off('call:ended', handleEnded);
    };
  }, [socket, session, cleanupMediaAndPeer, onUpdateSession, onClose]);

  // Call duration timer only runs while actually connected
  useEffect(() => {
    if (session?.phase !== 'connected') {
      setElapsedSeconds(0);
      return;
    }
    const id = window.setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [session?.phase]);

  // Cleanup on unmount or when session clears
  useEffect(() => {
    if (!session) {
      cleanupMediaAndPeer();
      setMicMuted(false);
      setCameraOff(false);
    }
    return () => {
      if (!session) cleanupMediaAndPeer();
    };
  }, [session, cleanupMediaAndPeer]);

  if (!session) return null;

  const handleAcceptIncoming = async () => {
    if (!socket || !session.offer) return;
    try {
      onUpdateSession((prev) => (prev ? { ...prev, phase: 'connecting' } : null));
      const [stream, rtcConfig] = await Promise.all([
        acquireLocalMedia(session.callType),
        fetchRtcConfiguration(),
      ]);
      attachLocalStream(stream);
      const pc = createPeerConnection(session.peer.id, stream, rtcConfig);
      await pc.setRemoteDescription(new RTCSessionDescription(session.offer));
      for (const candidate of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('call:accept', {
        callerId: session.peer.id,
        answer,
      });
    } catch (err) {
      cleanupMediaAndPeer();
      socket.emit('call:reject', {
        callerId: session.peer.id,
        reason: 'Recipient could not access media devices.',
      });
      onUpdateSession((prev) =>
        prev
          ? {
              ...prev,
              phase: 'error',
              errorMessage: err instanceof Error ? err.message : 'Unable to answer call.',
            }
          : null,
      );
    }
  };

  const handleRejectIncoming = () => {
    socket?.emit('call:reject', {
      callerId: session.peer.id,
      reason: `${session.peer.fullName} declined or missed the call.`,
    });
    cleanupMediaAndPeer();
    onClose();
  };

  const handleEndCall = () => {
    socket?.emit('call:end', { targetUserId: session.peer.id });
    cleanupMediaAndPeer();
    onClose();
  };

  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !micMuted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setMicMuted(nextMuted);
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !cameraOff;
    for (const track of stream.getVideoTracks()) {
      track.enabled = !nextOff;
    }
    setCameraOff(nextOff);
  };

  const statusLabel =
    session.phase === 'calling'
      ? 'Calling...'
      : session.phase === 'incoming'
        ? `Incoming ${session.callType} call`
        : session.phase === 'connecting'
          ? 'Connecting peer media...'
          : session.phase === 'connected'
            ? formatCallDuration(elapsedSeconds)
            : session.phase === 'error'
              ? 'Call failed'
              : 'Call ended';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${session.callType} call with ${session.peer.fullName}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
    >
      <div className="cx-card w-full max-w-2xl rounded-2xl overflow-hidden bg-[#1D1A18] text-[#F3EEE4] border border-white/10">
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

        {session.callType === 'video' ? (
          <div className="relative aspect-video bg-black flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            {session.phase !== 'connected' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60">
                <Avatar src={session.peer.avatarUrl} name={session.peer.fullName} size="xl" />
                <p className="font-display text-xl font-bold">{session.peer.fullName}</p>
                <p className="text-sm font-mono-tabular text-white/75">{statusLabel}</p>
              </div>
            )}
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-4 right-4 w-36 sm:w-44 aspect-video rounded-xl object-cover border border-white/25 bg-black/80"
            />
          </div>
        ) : (
          <div className="py-14 px-6 flex flex-col items-center justify-center text-center space-y-4">
            <Avatar src={session.peer.avatarUrl} name={session.peer.fullName} size="xl" />
            <div>
              <h3 className="font-display text-2xl font-bold">{session.peer.fullName}</h3>
              <p className="text-xs font-mono-tabular text-white/60 mt-0.5">
                @{session.peer.username}
              </p>
            </div>
            <p className="text-sm font-mono-tabular text-[#A2AFA3]">{statusLabel}</p>
          </div>
        )}

        {session.errorMessage && (
          <div className="px-6 py-3 bg-red-500/20 border-t border-red-500/30 text-xs text-red-200 text-center">
            {session.errorMessage}
          </div>
        )}

        <div className="p-5 flex items-center justify-center gap-4 border-t border-white/10 bg-[#23201C]">
          {session.phase === 'incoming' ? (
            <>
              <button
                type="button"
                onClick={handleRejectIncoming}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Decline</span>
              </button>
              <button
                type="button"
                onClick={handleAcceptIncoming}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>Accept</span>
              </button>
            </>
          ) : (
            <>
              {session.phase !== 'error' && (
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`p-3 rounded-xl border border-white/15 cursor-pointer ${
                    micMuted ? 'bg-red-600/80 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
              )}

              {session.callType === 'video' && session.phase !== 'error' && (
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`p-3 rounded-xl border border-white/15 cursor-pointer ${
                    cameraOff
                      ? 'bg-red-600/80 text-white'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {cameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
              )}

              <button
                type="button"
                onClick={session.phase === 'error' ? onClose : handleEndCall}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>{session.phase === 'error' ? 'Close' : 'End Call'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
