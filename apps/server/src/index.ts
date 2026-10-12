import http from 'http';
import path from 'path';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { config } from './config';
import { roomRouter } from './routes/roomRoutes';
import { setupSocketHandlers } from './socket/socketHandler';

const app = express();
const webDistPath = path.resolve(__dirname, '../../web/dist');

app.use(
  cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  })
);
app.use(express.json());
app.use(express.static(webDistPath));

// REST APIs
app.use('/api/rooms', roomRouter);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('*', (req, res, next) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) {
    return next();
  }
  return res.sendFile(path.join(webDistPath, 'index.html'), (error) => {
    if (error) next(error);
  });
});

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

setupSocketHandlers(io);

server.listen(config.port, '0.0.0.0', () => {
  console.log(`🚀 Ban/Pick Backend Server is running on port ${config.port}`);
  console.log(`🔌 WebSocket Gateway initialized`);
});
