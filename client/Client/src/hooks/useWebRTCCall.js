import { useCallback, useEffect, useRef, useState } from "react";

const SIGNALING_URL = "ws://localhost:1237";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

export const useWebRTCCall = ({ roomType, roomId, token }) => {
  const socketRef = useRef(null);
  const localStreamRef = useRef(null);
  const peerConnectionsRef = useRef(new Map());
  const pendingCandidatesRef = useRef(new Map());
  const selfIdRef = useRef(null);

  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [participants, setParticipants] = useState([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [error, setError] = useState("");

  const sendSignal = useCallback((targetUserId, signalType, signal) => {
    const socket = socketRef.current;

    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    socket.send(
      JSON.stringify({
        type: "signal",
        targetUserId,
        signalType,
        signal,
      })
    );
  }, []);

  const removePeer = useCallback((peerId) => {
    const pc = peerConnectionsRef.current.get(peerId);

    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.close();
      peerConnectionsRef.current.delete(peerId);
    }

    pendingCandidatesRef.current.delete(peerId);

    setRemoteStreams((current) => {
      const updated = { ...current };
      delete updated[peerId];
      return updated;
    });

    setParticipants((current) =>
      current.filter((id) => id !== peerId)
    );
  }, []);

  const createPeerConnection = useCallback((peerId) => {
    const existing = peerConnectionsRef.current.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(ICE_SERVERS);
    const stream = localStreamRef.current;

    if (stream) {
      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal(
          peerId,
          "ice-candidate",
          event.candidate.toJSON()
        );
      }
    };

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;

      if (remoteStream) {
        setRemoteStreams((current) => ({
          ...current,
          [peerId]: remoteStream,
        }));
      }
    };

    pc.onconnectionstatechange = () => {
      if (
        pc.connectionState === "failed" ||
        pc.connectionState === "closed"
      ) {
        removePeer(peerId);
      }
    };

    peerConnectionsRef.current.set(peerId, pc);
    return pc;
  }, [removePeer, sendSignal]);

  const createOffer = useCallback(async (peerId) => {
    try {
      const pc = createPeerConnection(peerId);

      if (pc.signalingState !== "stable") return;

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      sendSignal(peerId, "offer", pc.localDescription);
    } catch (err) {
      console.error("WebRTC offer error:", err);
      setError("Could not establish a connection with a participant.");
    }
  }, [createPeerConnection, sendSignal]);

  const handleSignal = useCallback(async (message) => {
    const peerId = Number(message.fromUserId);

    if (!Number.isInteger(peerId)) return;

    try {
      const pc = createPeerConnection(peerId);

      if (message.signalType === "offer") {
        await pc.setRemoteDescription(
          new RTCSessionDescription(message.signal)
        );

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        sendSignal(peerId, "answer", pc.localDescription);
      }

      if (message.signalType === "answer") {
        if (pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(
            new RTCSessionDescription(message.signal)
          );
        }
      }

      if (message.signalType === "ice-candidate") {
        const candidate = new RTCIceCandidate(message.signal);

        if (pc.remoteDescription) {
          await pc.addIceCandidate(candidate);
        } else {
          const pending =
            pendingCandidatesRef.current.get(peerId) || [];

          pending.push(candidate);
          pendingCandidatesRef.current.set(peerId, pending);
        }
      }

      const pending =
        pendingCandidatesRef.current.get(peerId) || [];

      if (pc.remoteDescription && pending.length) {
        for (const candidate of pending) {
          await pc.addIceCandidate(candidate);
        }

        pendingCandidatesRef.current.delete(peerId);
      }

      setParticipants((current) =>
        current.includes(peerId) ? current : [...current, peerId]
      );
    } catch (err) {
      console.error("WebRTC signaling error:", err);
      setError("A connection error occurred with another participant.");
    }
  }, [createPeerConnection, sendSignal]);

  const joinCall = useCallback(async () => {
    if (connecting || connected) return;

    if (!token || !roomType || !roomId) {
      setError("Missing call room or authentication details.");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera and microphone access requires HTTPS or localhost.");
      return;
    }

    setConnecting(true);
    setError("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true,
      });

      localStreamRef.current = stream;
      setLocalStream(stream);

      const url = new URL(SIGNALING_URL);
      url.searchParams.set("token", token);
      url.searchParams.set("roomType", roomType);
      url.searchParams.set("roomId", String(roomId));

      const socket = new WebSocket(url.toString());
      socketRef.current = socket;

      socket.onmessage = async (event) => {
        let message;

        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }

        if (message.type === "error") {
          setError(message.message || "Call connection failed.");
          return;
        }

        if (message.type === "room-joined") {
          const myId = Number(message.selfId);
          selfIdRef.current = myId;

          const peers = (message.peers || []).map(Number);
          setParticipants(peers);

          setConnected(true);
          setConnecting(false);

          // Only the lower user ID creates the initial offer.
          for (const peerId of peers) {
            if (myId < peerId) {
              await createOffer(peerId);
            }
          }
        }

        if (message.type === "peer-joined") {
          const peerId = Number(message.userId);

          setParticipants((current) =>
            current.includes(peerId) ? current : [...current, peerId]
          );

          if (
            selfIdRef.current !== null &&
            selfIdRef.current < peerId
          ) {
            await createOffer(peerId);
          }
        }

        if (message.type === "peer-left") {
          removePeer(Number(message.userId));
        }

        if (message.type === "signal") {
          await handleSignal(message);
        }
      };

      socket.onerror = () => {
        setError("Unable to connect to the call signaling server.");
        setConnecting(false);
      };

      socket.onclose = () => {
        setConnected(false);
        setConnecting(false);
      };
    } catch (err) {
      console.error("Unable to join call:", err);

      if (err.name === "NotAllowedError") {
        setError("Please allow camera and microphone access.");
      } else if (err.name === "NotFoundError") {
        setError("No camera or microphone was found.");
      } else {
        setError(err.message || "Unable to start the call.");
      }

      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      setLocalStream(null);
      setConnecting(false);
    }
  }, [
    connecting,
    connected,
    token,
    roomType,
    roomId,
    createOffer,
    handleSignal,
    removePeer,
  ]);

  const toggleMicrophone = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    if (!tracks.length) return;

    const nextMuted = tracks[0].enabled;
    tracks.forEach((track) => {
      track.enabled = !nextMuted;
    });

    setMuted(nextMuted);
  }, []);

  const toggleCamera = useCallback(() => {
    const tracks = localStreamRef.current?.getVideoTracks() || [];
    if (!tracks.length) return;

    const nextCameraOff = tracks[0].enabled;
    tracks.forEach((track) => {
      track.enabled = !nextCameraOff;
    });

    setCameraOff(nextCameraOff);
  }, []);

  const leaveCall = useCallback(() => {
    socketRef.current?.close();
    socketRef.current = null;

    peerConnectionsRef.current.forEach((pc) => pc.close());
    peerConnectionsRef.current.clear();
    pendingCandidatesRef.current.clear();

    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    selfIdRef.current = null;

    setLocalStream(null);
    setRemoteStreams({});
    setParticipants([]);
    setConnected(false);
    setConnecting(false);
    setMuted(false);
    setCameraOff(false);
    setError("");
  }, []);

  useEffect(() => {
    return () => {
      socketRef.current?.close();

      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();

      localStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return {
    localStream,
    remoteStreams,
    participants,
    connected,
    connecting,
    muted,
    cameraOff,
    error,
    joinCall,
    leaveCall,
    toggleMicrophone,
    toggleCamera,
  };
};
