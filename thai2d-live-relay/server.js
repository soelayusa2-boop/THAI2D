const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
const { io: connectSocket } = require("socket.io-client");

const app = express();
app.use(cors({ origin: true }));
app.get("/health", (_req, res) =>
  res.json({ ok: true, service: "thai2d-live-proxy" })
);

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const API_BASE = process.env.UPSTREAM_API_BASE || "http://139.59.103.80:3330";
const HOLIDAYS_URL =
  process.env.UPSTREAM_HOLIDAYS_URL ||
  "http://139.59.103.80:3070/get_holidays";
const HISTORY3D_URL =
  process.env.UPSTREAM_HISTORY3D_URL ||
  "http://167.99.75.224:3000/get_history_3d";

async function relay(res, url) {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: { accept: "application/json" }
    });
    res.status(response.status);
    res.type(response.headers.get("content-type") || "application/json");
    res.send(await response.text());
  } catch (error) {
    res.status(502).json({
      error: "Upstream API unavailable",
      detail: error.message
    });
  }
}

app.get("/api/history", (_req, res) =>
  relay(res, API_BASE + "/get_history")
);
app.get("/api/thai3d", (_req, res) =>
  relay(res, API_BASE + "/get_thai3d_data?rowsPerPage=1000&page=0")
);
app.get("/api/ttdlive", (_req, res) =>
  relay(res, API_BASE + "/get_ttdlive_id")
);
app.get("/api/holidays", (_req, res) => relay(res, HOLIDAYS_URL));
app.get("/api/history3d", (_req, res) => relay(res, HISTORY3D_URL));

const upstream = connectSocket(API_BASE, {
  transports: ["websocket"],
  reconnection: true,
  reconnectionAttempts: Infinity,
  timeout: 10000,
  forceNew: true
});

upstream.on("connect", () =>
  io.emit("upstream_status", { connected: true })
);
upstream.on("live_price", data => io.emit("live_price", data));
upstream.on("disconnect", reason =>
  io.emit("upstream_status", { connected: false, message: reason })
);
upstream.on("connect_error", error =>
  io.emit("upstream_status", {
    connected: false,
    message: error.message
  })
);

const port = Number(process.env.PORT || 3000);
server.listen(port, () =>
  console.log("THAI2D relay listening on " + port)
);
