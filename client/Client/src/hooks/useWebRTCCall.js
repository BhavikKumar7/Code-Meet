import { useCallback, useEffect, useRef, useState } from "react";

const SIGNALING_URL =
  import.meta.env.VITE_SIGNALING_URL ||
  "ws://localhost:5000/signaling";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },

    // Add a TURN server here for reliable connections across
    // restrictive NATs and firewalls.
  ],
};

export const useWebRTCCall = ({ roomType, roomId, token }) => {
  const socketRef = useRef(null);
  const localStreamRef = useRef(null);
  const peerConnectionsRef = useRef(new Map());
  const pendingCandidatesRef = useRef(new Map());
  const selfIdRef = useRef(null);
  const joiningRef = useRef(false);

  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [participants, setParticipants] = useState([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [error, setError] = useState("");

  // Stop local media and close all peer connections.
  const cleanupMedia = useCallback(() => {
    peerConnectionsRef.current.forEach((pc) => {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.close();
    });

    peerConnectionsRef.current.clear();
    pendingCandidatesRef.current.clear();

    localStreamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });

    localStreamRef.current = null;
    selfIdRef.current = null;

    setLocalStream(null);
    setRemoteStreams({});
    setParticipants([]);
    setMuted(false);
    setCameraOff(false);
  }, []);

  const sendSignal = useCallback(
    (targetUserId, signalType, signal) => {
      const socket = socketRef.current;

      if (!socket || socket.readyState !== WebSocket.OPEN) {
        return;
      }

      socket.send(
        JSON.stringify({
          type: "signal",
          targetUserId,
          signalType,
          signal,
        })
      );
    },
    []
  );

  const removePeer = useCallback((peerId) => {
    const pc = peerConnectionsRef.current.get(peerId);

    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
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

  const createPeerConnection = useCallback(
    (peerId) => {
      const existing = peerConnectionsRef.current.get(peerId);

      if (existing) {
        return existing;
      }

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
        const remoteStream = event.streams?.[0];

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
    },
    [removePeer, sendSignal]
  );

  const createOffer = useCallback(
    async (peerId) => {
      try {
        const pc = createPeerConnection(peerId);

        if (pc.signalingState !== "stable") {
          return;
        }

        const offer = await pc.createOffer();

        await pc.setLocalDescription(offer);

        sendSignal(peerId, "offer", pc.localDescription);
      } catch (err) {
        console.error("WebRTC offer error:", err);
        setError(
          "Could not establish a connection with a participant."
        );
      }
    },
    [createPeerConnection, sendSignal]
  );

  const handleSignal = useCallback(
    async (message) => {
      const peerId = Number(message.fromUserId);

      if (!Number.isSafeInteger(peerId)) {
        return;
      }

      try {
        const pc = createPeerConnection(peerId);

        if (message.signalType === "offer") {
          await pc.setRemoteDescription(
            new RTCSessionDescription(message.signal)
          );

          const answer = await pc.createAnswer();

          await pc.setLocalDescription(answer);

          sendSignal(peerId, "answer", pc.localDescription);
        } else if (message.signalType === "answer") {
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(
              new RTCSessionDescription(message.signal)
            );
          }
        } else if (message.signalType === "ice-candidate") {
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

        // Apply ICE candidates that arrived before the remote description.
        const pending =
          pendingCandidatesRef.current.get(peerId) || [];

        if (pc.remoteDescription && pending.length > 0) {
          for (const candidate of pending) {
            try {
              await pc.addIceCandidate(candidate);
            } catch (candidateError) {
              console.error(
                "Pending ICE candidate error:",
                candidateError
              );
            }
          }

          pendingCandidatesRef.current.delete(peerId);
        }

        setParticipants((current) =>
          current.includes(peerId)
            ? current
            : [...current, peerId]
        );
      } catch (err) {
        console.error("WebRTC signaling error:", err);

        setError(
          "A connection error occurred with another participant."
        );
      }
    },
    [createPeerConnection, sendSignal]
  );

  const joinCall = useCallback(async () => {
    if (joiningRef.current || connected) {
      return;
    }

    if (!token || !roomType || !roomId) {
      setError("Missing call room or authentication details.");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera and microphone access requires HTTPS or localhost."
      );
      return;
    }

    joiningRef.current = true;
    setConnecting(true);
    setError("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true,
      });

      // The user may have left while the permission prompt was open.
      if (!joiningRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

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
          socket.close();
          return;
        }

        if (message.type === "room-joined") {
          const myId = Number(message.selfId);

          if (!Number.isSafeInteger(myId)) {
            setError("The signaling server returned an invalid user ID.");
            socket.close();
            return;
          }

          selfIdRef.current = myId;

          const peers = (message.peers || [])
            .map(Number)
            .filter(Number.isSafeInteger);

          setParticipants(peers);
          setConnected(true);
          setConnecting(false);

          // The lower user ID creates the initial offer.
          for (const peerId of peers) {
            if (myId < peerId) {
              await createOffer(peerId);
            }
          }
        } else if (message.type === "peer-joined") {
          const peerId = Number(message.userId);

          if (!Number.isSafeInteger(peerId)) {
            return;
          }

          setParticipants((current) =>
            current.includes(peerId)
              ? current
              : [...current, peerId]
          );

          if (
            selfIdRef.current !== null &&
            selfIdRef.current < peerId
          ) {
            await createOffer(peerId);
          }
        } else if (message.type === "peer-left") {
          const peerId = Number(message.userId);

          if (Number.isSafeInteger(peerId)) {
            removePeer(peerId);
          }
        } else if (message.type === "signal") {
          await handleSignal(message);
        }
      };

      socket.onerror = () => {
        setError(
          "Unable to connect to the call signaling server."
        );

        setConnecting(false);
        socket.close();
      };

      socket.onclose = () => {
        if (socketRef.current === socket) {
          socketRef.current = null;
          joiningRef.current = false;

          setConnected(false);
          setConnecting(false);

          cleanupMedia();
        }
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

      cleanupMedia();

      joiningRef.current = false;
      setConnecting(false);
    }
  }, [
    connected,
    token,
    roomType,
    roomId,
    createOffer,
    handleSignal,
    removePeer,
    cleanupMedia,
  ]);

  const toggleMicrophone = useCallback(() => {
    const tracks =
      localStreamRef.current?.getAudioTracks() || [];

    if (!tracks.length) {
      return;
    }

    const nextMuted = tracks[0].enabled;

    tracks.forEach((track) => {
      track.enabled = !nextMuted;
    });

    setMuted(nextMuted);
  }, []);

  const toggleCamera = useCallback(() => {
    const tracks =
      localStreamRef.current?.getVideoTracks() || [];

    if (!tracks.length) {
      return;
    }

    const nextCameraOff = tracks[0].enabled;

    tracks.forEach((track) => {
      track.enabled = !nextCameraOff;
    });

    setCameraOff(nextCameraOff);
  }, []);

  const leaveCall = useCallback(() => {
    joiningRef.current = false;

    const socket = socketRef.current;
    socketRef.current = null;

    if (socket) {
      socket.close();
    }

    cleanupMedia();

    setConnected(false);
    setConnecting(false);
    setError("");
  }, [cleanupMedia]);

  useEffect(() => {
    return () => {
      joiningRef.current = false;

      const socket = socketRef.current;
      socketRef.current = null;

      if (socket) {
        socket.close();
      }

      peerConnectionsRef.current.forEach((pc) => {
        pc.close();
      });

      peerConnectionsRef.current.clear();
      pendingCandidatesRef.current.clear();

      localStreamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });

      localStreamRef.current = null;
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
