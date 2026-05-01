#!/usr/bin/env node

import http from "http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./mcp-server.js";

const PORT = parseInt(process.env.PORT || "8000", 10);
const MCP_PATH = process.env.MCP_PATH || "/mcp";

// Stateless mode: each MCP HTTP request is independent. The AI SDK's
// MCP client uses one logical session per chat turn (open → list_tools
// → call_tool → close), which works fine without server-side session
// state.
const { server, sessionId } = createMcpServer();
const transport = new StreamableHTTPServerTransport({
  sessionIdGenerator: undefined,
});
await server.connect(transport);

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS,DELETE");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
  );
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Mcp-Session-Id, Mcp-Protocol-Version",
  );
}

const httpServer = http.createServer(async (req, res) => {
  setCors(res);

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "GET" && url.pathname === "/health") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        status: "ok",
        session_id: sessionId,
        uptime_seconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      }),
    );
  }

  if (url.pathname !== MCP_PATH) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({ status: "error", error_message: "Not Found" }),
    );
  }

  try {
    if (req.method === "POST") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8");
      const body = raw ? JSON.parse(raw) : undefined;
      await transport.handleRequest(req, res, body);
      return;
    }

    // GET (SSE stream) and DELETE (session terminate) — let the
    // transport handle these natively.
    await transport.handleRequest(req, res);
  } catch (err) {
    console.error("MCP HTTP handler error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({ status: "error", error_message: err.message }),
      );
    }
  }
});

httpServer.listen(PORT, () => {
  console.error(
    `Healthcare MCP (Streamable HTTP) listening on http://localhost:${PORT}${MCP_PATH}`,
  );
  console.error(`Health check: http://localhost:${PORT}/health`);
});
