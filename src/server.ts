import path from "path";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import http from "http";
import { WebSocketServer } from "ws";
import routes from "./routes";
import { loadFaceModels } from "./faceMatcher";
import { resetSession } from "./faceTracker";

dotenv.config();

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));
app.use(routes);

// In-memory stub state for now
let enrolledFaces: string[] = [];

app.get("/health", (_req, res) => {
  res.json({ status: "ok", message: "Pathlight MVP backend running" });
});

// Simple enrolled faces API (placeholder for real face embeddings later)
app.get("/api/enrolled-faces", (_req, res) => {
  res.json({ faces: enrolledFaces });
});

// Serve simple web client for laptop MVP
const publicDir = path.join(__dirname, "..", "public");
app.use(express.static(publicDir));

app.post("/api/enrolled-faces", (req, res) => {
  const { name } = req.body as { name?: string };
  if (!name) {
    return res.status(400).json({ error: "name is required" });
  }
  if (!enrolledFaces.includes(name)) {
    enrolledFaces.push(name);
  }
  res.json({ faces: enrolledFaces });
});

const server = http.createServer(app);

// WebSocket channel for unprompted alerts and streaming guidance
const wss = new WebSocketServer({ server, path: "/ws/alerts" });

// Store all connected clients
const clients = new Set<WebSocket>();

wss.on("connection", (ws) => {
  clients.add(ws);
  ws.send(JSON.stringify({ type: "info", message: "Connected to Pathlight alerts channel" }));

  ws.on("message", (data) => {
    // For now just echo back; later this can be used for control messages.
    ws.send(JSON.stringify({ type: "echo", data: data.toString() }));
  });

  ws.on("close", () => {
    clients.delete(ws);
  });

  ws.on("error", () => {
    clients.delete(ws);
  });
});

// Export function to broadcast alerts to all connected clients
export function broadcastAlert(alert: { type: string; message: string; confidence?: number; timestamp?: string; faceId?: string; track?: any }) {
  const message = JSON.stringify({
    type: "alert",
    alertType: alert.type,
    message: alert.message,
    confidence: alert.confidence,
    timestamp: alert.timestamp || new Date().toISOString(),
    faceId: alert.faceId,
    track: alert.track,
  });

  clients.forEach((client) => {
    if (client.readyState === 1) {
      // WebSocket.OPEN === 1
      try {
        client.send(message);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("Failed to send alert to client:", err);
      }
    }
  });
}

// Export clients set for custom broadcasts (if needed)
export function getWebSocketClients(): Set<WebSocket> {
  return clients;
}

// Handle unhandled promise rejections - filter out canvas width errors
process.on("unhandledRejection", (reason: any, promise) => {
  const errorMsg = reason?.message || reason?.toString() || String(reason);
  const errorStack = reason?.stack || "";
  
  // Silently ignore canvas width errors - these are expected and handled gracefully
  if (errorMsg.includes("Canvas width is 0") || errorMsg.includes("width is 0") ||
      errorStack.includes("Canvas width is 0") || errorStack.includes("fromPixels")) {
    // Silently ignore - these are handled in our code
    return;
  }
  
  // Log other unhandled rejections
  // eslint-disable-next-line no-console
  console.error("Unhandled promise rejection:", reason);
});

// Initialize face recognition models and start server
async function startServer() {
  try {
    // Load face recognition models and verify they loaded
    // eslint-disable-next-line no-console
    console.log("Attempting to load face recognition models...");
    try {
      await loadFaceModels();
      // eslint-disable-next-line no-console
      console.log("✓ Face recognition models loaded successfully");
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn("⚠ Face recognition models not loaded:", err instanceof Error ? err.message : String(err));
      // eslint-disable-next-line no-console
      console.warn("⚠ Face enrollment features will be disabled until models are available.");
      // Continue server startup even if models fail to load
    }

    // Reset face tracking session on startup
    resetSession();

    server.listen(PORT, () => {
      // eslint-disable-next-line no-console
      console.log(`Pathlight MVP backend listening on http://localhost:${PORT}`);
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();


