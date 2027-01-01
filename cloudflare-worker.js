import { DurableObject } from "cloudflare:workers";

const UPSTREAM_HTTP = "http://139-59-103-80.nip.io:3330";
const UPSTREAM_WS = "ws://139-59-103-80.nip.io:3330/socket.io/?EIO=4&transport=websocket";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (url.pathname === "/health") {
      return Response.json({
        status: "Worker online",
        service: "THAI2D",
        liveRelay: "Durable Object"
      }, { headers: CORS });
    }

    if (url.pathname === "/live") {
      const id = env.LIVE_RELAY.idFromName("thai2d-live");
      return env.LIVE_RELAY.get(id).fetch(request);
    }

    const routes = {
      "/api/history": "/get_history",
      "/api/thai3d": "/get_thai3d_data?rowsPerPage=1000&page=0",
      "/api/ttdlive": "/get_ttdlive_id"
    };

    const endpoint = routes[url.pathname];
    if (!endpoint) {
      return Response.json({ error: "Route not found" }, {
        status: 404,
        headers: CORS
      });
    }

    try {
      const response = await fetch(UPSTREAM_HTTP + endpoint, {
        headers: { "Accept": "application/json" }
      });
      return new Response(await response.text(), {
        status: response.status,
        headers: {
          ...CORS,
          "Content-Type": response.headers.get("Content-Type") || "application/json",
          "Cache-Control": "no-store"
        }
      });
    } catch (error) {
      return Response.json({
        error: "Upstream server unavailable",
        detail: error.message
      }, { status: 502, headers: CORS });
    }
  }
};

export class LiveRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.upstream = null;
    this.latest = null;
    this.retryTimer = null;
    this.retryDelay = 3000;
    this.isConnecting = false;
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);

    server.send(JSON.stringify({
      type: "upstream_status",
      connected: this.upstream?.readyState === WebSocket.OPEN
    }));

    if (this.latest) {
      server.send(JSON.stringify({ type: "live_price", data: this.latest }));
    }

    this.connectUpstream();
    return new Response(null, { status: 101, webSocket: client });
  }

  connectUpstream() {
    if (this.isConnecting || this.upstream?.readyState === WebSocket.OPEN ||
        this.upstream?.readyState === WebSocket.CONNECTING) return;

    this.isConnecting = true;
    try {
      const ws = new WebSocket(UPSTREAM_WS);
      this.upstream = ws;

      ws.addEventListener("open", () => {
        this.isConnecting = false;
        this.retryDelay = 3000;
        this.broadcast({ type: "upstream_status", connected: true });
      });

      ws.addEventListener("message", event => {
        const packet = String(event.data);

        // Engine.IO v4 open packet -> connect the default Socket.IO namespace.
        if (packet.startsWith("0{")) {
          try { ws.send("40"); } catch {}
          return;
        }

        // Engine.IO server heartbeat.
        if (packet === "2") {
          try { ws.send("3"); } catch {}
          return;
        }

        // Socket.IO event packet: 42["live_price", {...}]
        if (packet.startsWith("42")) {
          try {
            const eventData = JSON.parse(packet.slice(2));
            if (Array.isArray(eventData) && eventData[0] === "live_price") {
              this.latest = eventData[1];
              this.broadcast({ type: "live_price", data: this.latest });
            }
          } catch {}
        }
      });

      ws.addEventListener("close", () => {
        this.isConnecting = false;
        this.broadcast({ type: "upstream_status", connected: false });
        this.scheduleReconnect();
      });

      ws.addEventListener("error", () => {
        this.isConnecting = false;
        this.broadcast({ type: "upstream_status", connected: false });
        try { ws.close(); } catch {}
        this.scheduleReconnect();
      });
    } catch {
      this.isConnecting = false;
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (this.retryTimer) return;
    const delay = this.retryDelay;
    this.retryDelay = Math.min(this.retryDelay * 2, 30000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connectUpstream();
    }, delay);
  }

  broadcast(message) {
    const payload = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(payload);
      } catch {}
    }
  }

  webSocketClose() {}
  webSocketError() {}
}
