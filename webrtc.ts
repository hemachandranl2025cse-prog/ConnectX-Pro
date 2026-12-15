import { apiFetch } from './api';

const FALLBACK_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface TurnCredentialsResponse {
  ice_servers?: RTCIceServer[];
  source?: string;
  ttl?: number;
}

export async function fetchRtcConfiguration(): Promise<RTCConfiguration> {
  try {
    const data = await apiFetch<TurnCredentialsResponse>('/api/turn-credentials');
    if (Array.isArray(data.ice_servers) && data.ice_servers.length > 0) {
      return {
        iceServers: data.ice_servers,
        iceCandidatePoolSize: 4,
      };
    }
  } catch {
    // Fall back to default public STUN servers if TURN token fetch fails
  }

  return {
    iceServers: FALLBACK_STUN_SERVERS,
    iceCandidatePoolSize: 4,
  };
}

export async function acquireLocalMedia(callType: 'audio' | 'video'): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      'Camera and microphone access require a secure HTTPS or localhost browser context.',
    );
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
      },
      video:
        callType === 'video'
          ? {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              facingMode: 'user',
            }
          : false,
    });
  } catch (err) {
    if (err instanceof DOMException) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        throw new Error(
          `Permission to use your ${callType === 'video' ? 'camera and microphone' : 'microphone'} was denied.`,
        );
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        throw new Error(
          `No ${callType === 'video' ? 'camera or microphone' : 'microphone'} device was detected.`,
        );
      }
      if (err.name === 'NotReadableError') {
        throw new Error('Your camera or microphone is currently in use by another application.');
      }
    }
    throw new Error('Unable to access media devices for this call.');
  }
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore already stopped tracks
    }
  }
}
