import express from "express";
import http from "http";
import cors from "cors";
import path from "path";
import { config } from "./config";
import { connectMongoDB } from "./store/mongoService";
import { roomRouter } from "./routes/roomRoutes";
import { adminRouter } from "./routes/adminRoutes";
import { clanRouter } from "./routes/clanRoutes";
import { leaderboardRouter } from "./routes/leaderboardRoutes";
import { authRouter } from "./routes/authRoutes";
import { profileRouter } from "./routes/profileRoutes";
import { Server } from "socket.io";
import { setupSocketHandlers } from "./socket/socketHandler";
import { RoomStore } from "./store/roomStore";
import { TimerManager } from "./services/timerManager";

const app = express();
const webDistPath = path.resolve(__dirname, "../../web/dist");
const server = http.createServer(app);

const allowedOrigins = config.corsOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// middleware
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    // Không set CORS header cho origin lạ; request same-origin vẫn hoạt động bình thường
    return callback(null, false);
  },
  credentials: true,
}));
app.use(express.json({ limit: '20mb' })); // allow large base64 images
app.use(express.static(webDistPath));

// routes
app.use("/api/rooms", roomRouter);
app.use("/api/admin", adminRouter);
app.use("/api/clans", clanRouter);
app.use("/api/leaderboard", leaderboardRouter);
app.use("/api/auth", authRouter);
app.use("/api/profiles", profileRouter);


app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.get("*", (req, res, next) => {
  if (req.path === "/api" || req.path.startsWith("/api/")) {
    return next();
  }
  return res.sendFile(path.join(webDistPath, "index.html"), (error) => {
    if (error) next(error);
  });
});

// socket.io
const io = new Server(server, {
  cors: {
    origin: allowedOrigins.includes('*') ? true : allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Setup socket handlers
setupSocketHandlers(io);
app.set('io', io);

// Dọn phòng FINISHED cũ khỏi RAM (lịch sử vẫn còn trong MongoDB)
const roomStore = RoomStore.getInstance();
setInterval(() => {
  const removed = roomStore.cleanupFinishedRooms(6 * 60 * 60 * 1000);
  removed.forEach((code) => TimerManager.getInstance().clearTurnTimer(code));
}, 10 * 60 * 1000).unref();

// Start server
const startServer = async () => {
  try {
    if (config.isProduction && !config.jwtSecret) {
      console.warn('WARNING: JWT_SECRET chưa được cấu hình — các API đăng nhập sẽ trả lỗi 503.');
    }

    // Connect to MongoDB
    await connectMongoDB();

    const PORT = config.port;
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
      console.log("MongoDB connected");
      console.log("Socket.IO handlers configured");
    });

    // Handle graceful shutdown
    process.on("SIGTERM", async () => {
      console.log("SIGTERM signal received: closing HTTP server");
      server.close(async () => {
        console.log("HTTP server closed");
        await io.close();
        console.log("Socket.IO closed");
        process.exit(0);
      });
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
