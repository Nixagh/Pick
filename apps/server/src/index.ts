import express from 'express';
import http from 'http';
import cors from 'cors';
import { config } from './config';
import { connectMongoDB } from './store/mongoService';
import { roomRouter } from './routes/roomRoutes';
import { adminRouter } from './routes/adminRoutes';
import { Server } from 'socket.io';
import { setupSocketHandlers } from './socket/socketHandler';

const app = express();
const server = http.createServer(app);

// middleware
app.use(cors({ origin: '*' }));
app.use(express.json());

// routes
app.use('/api/rooms', roomRouter);
app.use('/api/admin', adminRouter);

// socket.io
const io = new Server(server, {
  cors: {
    origin: config.corsOrigin,
    methods: ['GET', 'POST'],
  },
});

// Setup socket handlers
setupSocketHandlers(io);

// Start server
const startServer = async () => {
  try {
    // Connect to MongoDB
    await connectMongoDB();

    const PORT = config.port;
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log('MongoDB connected');
      console.log('Socket.IO handlers configured');
    });

    // Handle graceful shutdown
    process.on('SIGTERM', async () => {
      console.log('SIGTERM signal received: closing HTTP server');
      server.close(async () => {
        console.log('HTTP server closed');
        await io.close();
        console.log('Socket.IO closed');
        process.exit(0);
      });
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();