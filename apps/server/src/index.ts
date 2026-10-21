import express from "express";
import http from "http";
import cors from "cors";
import path from "path";
import { config } from "./config";
import { connectMongoDB } from "./store/mongoService";
import { roomRouter } from "./routes/roomRoutes";
import { adminRouter } from "./routes/adminRoutes";
import { clanRouter } from "./routes/clanRoutes";
import { Server } from "socket.io";
import { setupSocketHandlers } from "./socket/socketHandler";

const app = express();
const webDistPath = path.resolve(__dirname, "../../web/dist");
const server = http.createServer(app);

// middleware
app.use(cors({ origin: "*" }));
app.use(express.json({ limit: '20mb' })); // allow large base64 images
app.use(express.static(webDistPath));

// routes
app.use("/api/rooms", roomRouter);
app.use("/api/admin", adminRouter);
app.use("/api/clans", clanRouter);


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
    origin: config.corsOrigin,
    methods: ["GET", "POST"],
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
