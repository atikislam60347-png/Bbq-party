// Voice chat: WebRTC mesh. Each player connects directly to every other player.
// With 8 players that is 7 audio connections per person, which is fine for voice.
// Socket.io (server.js) only relays the connection setup messages.

const ICE_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }];

let socket = null;
let localStream = null;
let muted = false;
const peers = new Map();    // playerId -> RTCPeerConnection
const audioEls = new Map(); // playerId -> <audio> element

function setStatus(text) {
  const el = document.getElementById("mic");
  if (el) el.textContent = text;
}

function updateStatus() {
  if (!localStream) return setStatus("Mic: nai (shudhu shunte parba)");
  setStatus(muted ? "Mic: bondho (M = chalu)" : "Mic: chalu (M = bondho)");
}

// Call once, from a user click (browsers need that to ask for the mic).
export async function initVoice(sock) {
  socket = sock;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false,
    });
  } catch (err) {
    console.warn("Mic pawa jaini:", err);
    localStream = null;
  }
  updateStatus();
}

function createPeer(id) {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  peers.set(id, pc);

  if (localStream) {
    localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
  } else {
    // No mic: still receive other people's voice.
    pc.addTransceiver("audio", { direction: "recvonly" });
  }

  pc.onicecandidate = (e) => {
    if (e.candidate) socket.emit("signal", { to: id, data: { candidate: e.candidate } });
  };

  pc.ontrack = (e) => {
    let el = audioEls.get(id);
    if (!el) {
      el = document.createElement("audio");
      el.autoplay = true;
      document.body.appendChild(el);
      audioEls.set(id, el);
    }
    el.srcObject = e.streams[0];
  };

  return pc;
}

// Newcomer calls every player already in the room.
export async function connectToPlayers(ids) {
  for (const id of ids) {
    const pc = createPeer(id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit("signal", { to: id, data: { sdp: pc.localDescription } });
  }
}

// Handles offers, answers and ICE candidates from other players.
export async function onSignal(from, data) {
  let pc = peers.get(from);

  if (data.sdp) {
    if (data.sdp.type === "offer") {
      if (!pc) pc = createPeer(from);
      await pc.setRemoteDescription(data.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit("signal", { to: from, data: { sdp: pc.localDescription } });
    } else if (pc) {
      await pc.setRemoteDescription(data.sdp);
    }
  } else if (data.candidate && pc) {
    try {
      await pc.addIceCandidate(data.candidate);
    } catch (err) {
      // Harmless: can happen with late or duplicate candidates.
    }
  }
}

export function onPlayerLeft(id) {
  peers.get(id)?.close();
  peers.delete(id);
  audioEls.get(id)?.remove();
  audioEls.delete(id);
}

export function toggleMute() {
  if (!localStream) return;
  muted = !muted;
  localStream.getAudioTracks().forEach((t) => (t.enabled = !muted));
  updateStatus();
}
