import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.static(path.join(__dirname, "public")));

const server = http.createServer(app);
const io = new Server(server);

const MAX_PLAYERS = 8;
const TICK_MS = 50; // 20 updates/sec
const players = new Map(); // id -> { id, name, x, z, rot, color }

const COLORS = ["#e74c3c", "#3498db", "#2ecc71", "#f1c40f", "#9b59b6", "#e67e22", "#1abc9c", "#ecf0f1"];

function freeColor() {
  const used = new Set([...players.values()].map((p) => p.color));
  return COLORS.find((c) => !used.has(c)) ?? COLORS[0];
}

io.on("connection", (socket) => {
  if (players.size >= MAX_PLAYERS) {
    socket.emit("full");
    socket.disconnect(true);
    return;
  }

  socket.on("join", (name) => {
    const player = {
      id: socket.id,
      name: String(name || "Player").slice(0, 16),
      x: (Math.random() - 0.5) * 12,
      z: (Math.random() - 0.5) * 12,
      rot: 0,
      color: freeColor(),
    };
    players.set(socket.id, player);
    socket.emit("init", { selfId: socket.id, players: [...players.values()] });
    socket.broadcast.emit("playerJoined", player);
  });

  socket.on("move", ({ x, z, rot }) => {
    const p = players.get(socket.id);
    if (!p) return;
    // Simple bounds check so nobody walks off the map
    p.x = Math.max(-25, Math.min(25, Number(x) || 0));
    p.z = Math.max(-25, Math.min(25, Number(z) || 0));
    p.rot = Number(rot) || 0;
  });

  // Voice signaling: relay WebRTC offer/answer/ICE between two players.
  // The server never touches the audio itself.
  socket.on("signal", ({ to, data }) => {
    if (!players.has(socket.id) || !players.has(to)) return;
    io.to(to).emit("signal", { from: socket.id, data });
  });

  socket.on("disconnect", () => {
    if (players.delete(socket.id)) io.emit("playerLeft", socket.id);
  });
});

// Broadcast all positions at a fixed rate
setInterval(() => {
  if (players.size === 0) return;
  io.emit("state", [...players.values()].map(({ id, x, z, rot }) => ({ id, x, z, rot })));
}, TICK_MS);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`BBQ party running on http://localhost:${PORT}`));
