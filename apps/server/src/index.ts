import http from 'http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { config } from './config';
import { roomRouter } from './routes/roomRoutes';
import { setupSocketHandlers } from './socket/socketHandler';

const app = express();

app.use(
  cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  })
);
app.use(express.json());

// REST APIs
app.use('/api/rooms', roomRouter);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

setupSocketHandlers(io);

server.listen(config.port, () => {
  console.log(`🚀 Ban/Pick Backend Server is running on port ${config.port}`);
  console.log(`🔌 WebSocket Gateway initialized`);
});
