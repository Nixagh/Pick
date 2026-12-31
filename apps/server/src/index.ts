import express from "express";
import http from "http";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import { config } from "./config";
import { connectMongoDB, mongoose } from "./store/mongoService";
import { createRateLimiter } from "./middleware/rateLimit";
import { roomRouter } from "./routes/roomRoutes";
import { roomPresetRouter } from "./routes/roomPresetRoutes";
import { adminRouter } from "./routes/adminRoutes";
import { clanRouter } from "./routes/clanRoutes";
import { leaderboardRouter } from "./routes/leaderboardRoutes";
import { seasonRouter } from "./routes/seasonRoutes";
import { recapRouter } from "./routes/recapRoutes";
import { roundStatsRouter } from "./routes/roundStatsRoutes";
import { authRouter } from "./routes/authRoutes";
import { accountRouter } from "./routes/accountRoutes";
import { rankSyncRouter } from "./routes/rankSyncRoutes";
import { bgmRouter } from "./routes/bgmRoutes";
import { badgeRouter } from "./routes/badgeRoutes";
import { cosmeticRouter } from "./routes/cosmeticRoutes";
import { paymentSheetRouter } from "./routes/paymentSheetRoutes";
import { userRouter } from "./routes/userRoutes";
import { Server } from "socket.io";
import { setupSocketHandlers } from "./socket/socketHandler";
import { RoomStore } from "./store/roomStore";
import { TimerManager } from "./services/timerManager";
import { spinConfigService } from "./services/spinConfigService";
import { seasonService } from "./services/seasons/seasonService";
import { refreshGlobalTierMap } from "./services/leaderboard/globalTiers";
import { refreshRoomTiers } from "./services/room/tiers";
import { dataEvents } from "./services/dataEvents";
import type { DataScope } from "@banpick/shared";

const app = express();
const webDistPath = path.resolve(__dirname, "../../web/dist");
/**
 * Đuôi tệp tĩnh của bản build. Danh sách tường minh chứ không "có dấu chấm là tệp":
 * route `/changelog/v1.5.1` cũng có dấu chấm nhưng vẫn phải rơi vào index.html.
 */
const STATIC_ASSET_PATTERN =
  /\.(?:js|mjs|css|map|json|md|txt|csv|png|jpe?g|gif|webp|avif|ico|svg|woff2?|ttf|otf|mp3|mp4|webmanifest)$/i;
const server = http.createServer(app);

const allowedOrigins = config.corsOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// middleware
if (config.trustProxy) {
  app.set("trust proxy", config.trustProxy);
}

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "blob:"],
        mediaSrc: ["'self'", "https:", "http:", "blob:"],
        connectSrc: ["'self'", "ws:", "wss:"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: config.httpsEnabled ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    // COOP và Origin-Agent-Cluster là "powerful feature": trình duyệt bỏ qua trên origin không
    // bảo mật nên chỉ tổ hai dòng lỗi ở console. Bật lại khi deploy có HTTPS.
    crossOriginOpenerPolicy: config.httpsEnabled ? { policy: "same-origin" } : false,
    originAgentCluster: config.httpsEnabled ? true : false,
    strictTransportSecurity: config.httpsEnabled ? undefined : false,
  })
);
app.disable("x-powered-by");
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

app.get("/health", (_req, res) => {
  const mongoConnected = mongoose.connection.readyState === 1;
  res.status(mongoConnected ? 200 : 503).json({
    status: mongoConnected ? "ok" : "degraded",
    mongo: mongoConnected ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api", createRateLimiter({
  windowMs: 60_000,
  limit: 600,
  message: "Quá nhiều yêu cầu, vui lòng thử lại sau",
}));

// Ảnh tộc/hệ gửi dạng base64 nên chỉ nới hạn mức body cho route clan; phần còn lại 1 MB.
app.use("/api/clans", express.json({ limit: "20mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(webDistPath));
// Frontend có thể deploy ở origin khác (theo DEPLOY_GUIDE) nên tệp nhạc phải nhúng được đa origin.
app.use("/media/bgm", (_req, res, next) => {
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  next();
});
app.use(
  "/media/bgm",
  express.static(config.bgmUploadDir, {
    maxAge: "1y",
    immutable: true,
    index: false,
  }),
);
app.use("/media/bgm", (_req, res) => res.status(404).end());

app.use("/media/badges", (_req, res, next) => {
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  next();
});
app.use(
  "/media/badges",
  express.static(config.badgeAssetsDir, {
    maxAge: "1y",
    immutable: true,
    index: false,
  }),
);
app.use(
  "/media/badges",
  express.static(config.badgeUploadDir, {
    maxAge: "30d",
    index: false,
  }),
);
app.use("/media/badges", (_req, res) => res.status(404).end());

app.use("/media/cosmetics", (_req, res, next) => {
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  next();
});
app.use(
  "/media/cosmetics",
  express.static(config.cosmeticsDir, {
    maxAge: "30d",
    immutable: true,
    index: false,
  }),
);
app.use("/media/cosmetics", (_req, res) => res.status(404).end());

// Ảnh icon + catalog Round statistics (mirror kèm repo, deploy bằng --with-assets).
app.use("/media/round-stats", (_req, res, next) => {
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  next();
});
app.use(
  "/media/round-stats",
  express.static(config.roundStatsDir, {
    maxAge: "30d",
    immutable: true,
    index: false,
  }),
);
app.use("/media/round-stats", (_req, res) => res.status(404).end());

// Ảnh đại diện người dùng tải lên; tên tệp theo mẫu duy nhất nên cache dài được.
app.use("/media/avatars", (_req, res, next) => {
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  next();
});
app.use(
  "/media/avatars",
  express.static(config.avatarUploadDir, {
    maxAge: "30d",
    immutable: true,
    index: false,
  }),
);
app.use("/media/avatars", (_req, res) => res.status(404).end());

// routes
app.use("/api/rooms", roomRouter);
app.use("/api/room-presets", roomPresetRouter);
app.use("/api/admin", adminRouter);
app.use("/api/bgm", bgmRouter);
app.use("/api/badges", badgeRouter);
app.use("/api/cosmetics", cosmeticRouter);
app.use("/api/payment-sheets", paymentSheetRouter);
app.use("/api/clans", clanRouter);
app.use("/api/leaderboard", leaderboardRouter);
app.use("/api/seasons", seasonRouter);
app.use("/api/recap", recapRouter);
app.use("/api/round-stats", roundStatsRouter);
app.use("/api/auth", authRouter);
app.use("/api/accounts", accountRouter);
app.use("/api/users", userRouter);
app.use("/api/rank-sync", rankSyncRouter);

app.get("*", (req, res, next) => {
  if (req.path === "/api" || req.path.startsWith("/api/")) {
    return next();
  }
  // express.static đã chạy mà vẫn tới đây nghĩa là tệp thiếu. Trả index.html cho đường dẫn
  // có đuôi tĩnh khiến bundle thiếu file chỉ hiện ra thành lỗi MIME khó đọc thay vì 404 rõ ràng.
  if (STATIC_ASSET_PATTERN.test(req.path)) {
    return res.status(404).type("text/plain").send(`Not found: ${req.path}`);
  }
  return res.sendFile(path.join(webDistPath, "index.html"), (error) => {
    if (error) next(error);
  });
});

app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: "Dữ liệu gửi lên quá lớn" });
  }
  return next(err);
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

dataEvents.on('changed', (scopes: DataScope[]) => {
  io.emit('DATA_CHANGED', { scopes });
  if (scopes.includes('leaderboard') || scopes.includes('account')) {
    refreshGlobalTierMap()
      .then(() => {
        const store = RoomStore.getInstance();
        for (const room of store.getAllRooms()) {
          refreshRoomTiers(room);
          io.to(room.code).emit('ROOM_STATE_UPDATE', { state: room });
        }
      })
      .catch((error) => {
        console.error('Không tính lại được Tier toàn cục:', error?.message || error);
      });
  }
});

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
    if (config.isProduction && !config.httpsEnabled) {
      console.warn('HTTPS_ENABLED=false: cookie đăng nhập không có Secure — chỉ dùng khi deploy HTTP.');
    }

    // Connect to MongoDB
    await connectMongoDB();

    // Cấu hình Spin method lưu trong DB, nạp vào cache trước khi nhận request
    await spinConfigService.hydrate();
    // Danh sách mùa (mặc định tự theo năm dương lịch); chưa có thì tự tạo khi đọc.
    await seasonService.hydrate();

    try {
      await refreshGlobalTierMap();
    } catch (error: any) {
      console.error('Không nạp được Tier toàn cục:', error?.message || error);
    }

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
