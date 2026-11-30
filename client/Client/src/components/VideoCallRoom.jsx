import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Users,
} from "lucide-react";

import { useWebRTCCall } from "../hooks/useWebRTCCall";

const VideoCallRoom = ({
  roomType,
  roomId,
  token,
  maxParticipants = 4,
}) => {
  const {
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
  } = useWebRTCCall({ roomType, roomId, token });

  const videoTileStyle = {
    position: "relative",
    minHeight: "160px",
    background: "#020617",
    border: "1px solid #334155",
    borderRadius: "10px",
    overflow: "hidden",
  };

  const videoStyle = {
    width: "100%",
    height: "100%",
    minHeight: "160px",
    objectFit: "cover",
    display: "block",
    background: "#020617",
  };

  const controlStyle = (background) => ({
    width: "42px",
    height: "42px",
    border: "none",
    borderRadius: "50%",
    background,
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  });

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        color: "#e2e8f0",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <div>
          <div style={{ fontSize: "13px", fontWeight: 700 }}>
            Audio / Video Call
          </div>
          <div style={{ color: "#94a3b8", fontSize: "11px", marginTop: 4 }}>
            {connected
              ? "Connected"
              : connecting
                ? "Connecting..."
                : "Ready to join"}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "5px",
            color: "#94a3b8",
            fontSize: "11px",
          }}
        >
          <Users size={14} />
          {connected ? participants.length + 1 : 0}/{maxParticipants}
        </div>
      </div>

      {!connected && (
        <div
          style={{
            padding: "24px 12px",
            background: "#0f172a",
            border: "1px solid #1e293b",
            borderRadius: "10px",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: "13px", fontWeight: 600 }}>
            Join the call
          </div>
          <p
            style={{
              color: "#94a3b8",
              fontSize: "11px",
              lineHeight: 1.6,
              margin: "8px 0 16px",
            }}
          >
            Allow camera and microphone access when your browser asks.
          </p>

          <button
            type="button"
            onClick={joinCall}
            disabled={connecting}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              padding: "10px 18px",
              border: 0,
              borderRadius: "8px",
              background: "#4f46e5",
              color: "#fff",
              fontWeight: 600,
              cursor: connecting ? "wait" : "pointer",
              opacity: connecting ? 0.6 : 1,
            }}
          >
            <Phone size={15} />
            {connecting ? "Joining..." : "Join Call"}
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            padding: "10px",
            background: "#450a0a",
            border: "1px solid #7f1d1d",
            color: "#fecaca",
            borderRadius: "8px",
            fontSize: "11px",
            lineHeight: 1.5,
          }}
        >
          {error}
        </div>
      )}

      {connected && (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
              gap: "9px",
            }}
          >
            <div style={videoTileStyle}>
              <video
                autoPlay
                muted
                playsInline
                ref={(element) => {
                  if (element && localStream && element.srcObject !== localStream) {
                    element.srcObject = localStream;
                  }
                }}
                style={{
                  ...videoStyle,
                  opacity: cameraOff ? 0 : 1,
                }}
              />

              {cameraOff && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#94a3b8",
                    fontSize: "12px",
                  }}
                >
                  Camera off
                </div>
              )}

              <div
                style={{
                  position: "absolute",
                  left: 8,
                  bottom: 8,
                  padding: "4px 7px",
                  borderRadius: "5px",
                  background: "#0f172acc",
                  fontSize: "10px",
                }}
              >
                You
              </div>
            </div>

            {participants.map((peerId) => {
              const stream = remoteStreams[peerId];

              return (
                <div key={peerId} style={videoTileStyle}>
                  {stream ? (
                    <video
                      autoPlay
                      playsInline
                      ref={(element) => {
                        if (element && element.srcObject !== stream) {
                          element.srcObject = stream;
                        }
                      }}
                      style={videoStyle}
                    />
                  ) : (
                    <div
                      style={{
                        minHeight: "160px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#94a3b8",
                        fontSize: "11px",
                      }}
                    >
                      Connecting participant...
                    </div>
                  )}

                  <div
                    style={{
                      position: "absolute",
                      left: 8,
                      bottom: 8,
                      padding: "4px 7px",
                      borderRadius: "5px",
                      background: "#0f172acc",
                      fontSize: "10px",
                    }}
                  >
                    Participant {peerId}
                  </div>
                </div>
              );
            })}
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "12px",
              padding: "12px",
              background: "#0f172a",
              border: "1px solid #1e293b",
              borderRadius: "10px",
            }}
          >
            <button
              type="button"
              onClick={toggleMicrophone}
              title={muted ? "Unmute microphone" : "Mute microphone"}
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              style={controlStyle(muted ? "#b91c1c" : "#334155")}
            >
              {muted ? <MicOff size={18} /> : <Mic size={18} />}
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              title={cameraOff ? "Turn camera on" : "Turn camera off"}
              aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}
              style={controlStyle(cameraOff ? "#b91c1c" : "#334155")}
            >
              {cameraOff ? <CameraOff size={18} /> : <Camera size={18} />}
            </button>

            <button
              type="button"
              onClick={leaveCall}
              title="Leave call"
              aria-label="Leave call"
              style={controlStyle("#dc2626")}
            >
              <PhoneOff size={18} />
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default VideoCallRoom;