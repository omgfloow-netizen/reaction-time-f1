const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

const rooms = new Map();
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function roomCode() {
  let code;
  do {
    code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  } while (rooms.has(code));
  return code;
}
function publicRoom(room) {
  return {
    code: room.code,
    status: room.status,
    round: room.round,
    totalRounds: room.totalRounds,
    players: [...room.players.values()].map(p => ({
      id: p.id, name: p.name, ready: p.ready,
      lastTime: p.lastTime, falseStart: p.falseStart, points: p.points || 0
    }))
  };
}
function broadcast(room) {
  io.to(room.code).emit("room:update", publicRoom(room));
}
function cleanName(value) {
  return String(value || "Driver").trim().replace(/[<>]/g, "").slice(0, 18) || "Driver";
}

io.on("connection", socket => {
  socket.on("room:create", ({ name, rounds }, reply) => {
    const code = roomCode();
    const room = {
      code, host: socket.id, status: "lobby", round: 0,
      totalRounds: Math.min(10, Math.max(1, Number(rounds) || 5)),
      players: new Map(), startAt: null, goAt: null, falseStartLock: false
    };
    room.players.set(socket.id, {
      id: socket.id, name: cleanName(name), ready: true, lastTime: null, falseStart: false, points: 0
    });
    rooms.set(code, room);
    socket.join(code);
    reply?.({ ok: true, room: publicRoom(room), isHost: true });
    broadcast(room);
  });

  socket.on("room:join", ({ code, name }, reply) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room) return reply?.({ ok: false, error: "No existe esa sala." });
    if (room.status !== "lobby") return reply?.({ ok: false, error: "La partida ya ha comenzado." });
    if (room.players.size >= 12) return reply?.({ ok: false, error: "La sala está llena (máximo 12)." });
    const player = { id: socket.id, name: cleanName(name), ready: true, lastTime: null, falseStart: false, points: 0 };
    room.players.set(socket.id, player);
    socket.join(room.code);
    reply?.({ ok: true, room: publicRoom(room), isHost: room.host === socket.id });
    broadcast(room);
  });

  socket.on("player:ready", () => {
    for (const room of rooms.values()) {
      const p = room.players.get(socket.id);
      if (p && room.status === "lobby") { p.ready = true; broadcast(room); }
    }
  });

  socket.on("race:start", async (_, reply) => {
    const room = [...rooms.values()].find(r => r.host === socket.id);
    if (!room || room.status !== "lobby") return reply?.({ ok: false, error: "No se puede iniciar ahora." });
    if (room.players.size < 2) return reply?.({ ok: false, error: "Necesitáis al menos 2 pilotos." });
    room.status = "countdown";
    room.round = 1;
    room.players.forEach(p => { p.lastTime = null; p.falseStart = false; });
    broadcast(room);
    io.to(room.code).emit("race:lights", { count: 0 });
    for (let i = 1; i <= 5; i++) {
      await sleep(650);
      if (!rooms.has(room.code) || room.status !== "countdown") return;
      io.to(room.code).emit("race:lights", { count: i });
    }
    await sleep(700 + Math.floor(Math.random() * 2300));
    if (!rooms.has(room.code) || room.status !== "countdown") return;
    room.status = "racing";
    room.goAt = Date.now();
    io.to(room.code).emit("race:go", { serverTime: room.goAt });
    broadcast(room);
    setTimeout(() => {
      if (rooms.has(room.code) && room.status === "racing") finishRound(room);
    }, 5000);
    reply?.({ ok: true });
  });

  socket.on("race:reaction", (_, reply) => {
    const room = [...rooms.values()].find(r => r.players.has(socket.id));
    if (!room) return reply?.({ ok: false });
    const p = room.players.get(socket.id);
    if (room.status === "countdown") {
      p.falseStart = true;
      p.lastTime = null;
      io.to(room.code).emit("race:falseStart", { playerId: socket.id });
      broadcast(room);
      return reply?.({ ok: true, falseStart: true });
    }
    if (room.status !== "racing" || p.lastTime !== null || p.falseStart) return reply?.({ ok: false });
    p.lastTime = Math.max(0, Date.now() - room.goAt);
    io.to(room.code).emit("race:result", { playerId: socket.id, time: p.lastTime });
    broadcast(room);
    if ([...room.players.values()].every(x => x.lastTime !== null || x.falseStart)) finishRound(room);
    reply?.({ ok: true, time: p.lastTime });
  });

  socket.on("race:next", (_, reply) => {
    const room = [...rooms.values()].find(r => r.host === socket.id);
    if (!room || room.status !== "results") return reply?.({ ok: false });
    if (room.round >= room.totalRounds) {
      room.status = "finished";
      broadcast(room);
      io.to(room.code).emit("race:champion");
      return reply?.({ ok: true, finished: true });
    }
    room.round++;
    room.status = "lobby";
    room.players.forEach(p => { p.lastTime = null; p.falseStart = false; });
    broadcast(room);
    reply?.({ ok: true });
  });

  socket.on("disconnect", () => {
    for (const [code, room] of rooms.entries()) {
      if (room.players.delete(socket.id)) {
        if (room.host === socket.id) {
          const next = room.players.keys().next().value;
          room.host = next || null;
        }
        if (room.players.size === 0) rooms.delete(code);
        else broadcast(room);
      }
    }
  });
});

function finishRound(room) {
  if (room.status !== "racing") return;
  room.status = "results";
  const points = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const ranked = [...room.players.values()]
    .filter(p => !p.falseStart && p.lastTime !== null)
    .sort((a, b) => a.lastTime - b.lastTime);
  ranked.forEach((p, index) => { p.points = (p.points || 0) + (points[index] || 0); });
  broadcast(room);
  io.to(room.code).emit("race:roundOver");
}

server.listen(PORT, () => console.log(`Reaction Time F1 listening on ${PORT}`));
