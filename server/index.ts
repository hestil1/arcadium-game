import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/types';
import { RoomManager } from './roomManager';

const PORT = Number(process.env.PORT) || 3000;

function resolveClientDistDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../dist'),
    path.resolve(process.cwd(), 'dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[0];
}

const app = express();
const httpServer = http.createServer(app);

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
  },
});

const roomManager = new RoomManager(io);

io.on('connection', (socket) => {
  roomManager.handleConnection(socket);
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    rooms: roomManager.getRoomCount(),
    uptimeSec: Math.round(process.uptime()),
  });
});

const clientDistDir = resolveClientDistDir();
const hasClientBuild = fs.existsSync(path.join(clientDistDir, 'index.html'));

if (hasClientBuild) {
  app.use(express.static(clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/socket.io') || req.path === '/health') {
      next();
      return;
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

httpServer.listen(PORT, () => {
  console.log(
    `[Arcadium Server] Listening on port ${PORT} (static=${hasClientBuild ? clientDistDir : 'dev-proxy'})`
  );
});
