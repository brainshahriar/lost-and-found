import fs from "node:fs";
import path from "node:path";
import { createServer } from "./index";
import * as express from "express";
import { initDatabase } from "./db/init";
import { closePool } from "./db/postgres";
import { findItemById, toItemRecord } from "./db/items-repo";
import {
  injectShareMeta,
  itemShareMeta,
  publicBaseUrl,
} from "./lib/share-meta";

const app = createServer();
const port = process.env.PORT || 3000;

// In production, serve the built SPA files
const __dirname = import.meta.dirname;
const distPath = path.join(__dirname, "../spa");

// Serve static files
app.use(express.static(distPath));

// A shared report link (/item/:id) gets the report's own title, description and
// cover photo in its HTML, so WhatsApp / Facebook show a proper preview. The
// React app then takes over in the browser exactly as on any other page.
const indexHtml = fs.readFileSync(path.join(distPath, "index.html"), "utf8");
app.get("/item/:id", async (req, res, next) => {
  try {
    const row = await findItemById(String(req.params.id));
    if (!row) return next();
    const meta = itemShareMeta(toItemRecord(row, false), publicBaseUrl(req));
    res.setHeader("Cache-Control", "no-cache");
    res.type("html").send(injectShareMeta(indexHtml, meta));
  } catch {
    next(); // fall back to the plain page rather than fail the visit
  }
});

// Handle React Router - serve index.html for all non-API routes.
// Express 5 requires a named wildcard ("/*splat"); a bare "*" throws.
app.get("/*splat", (req, res) => {
  // Don't serve index.html for API routes
  if (req.path.startsWith("/api/") || req.path.startsWith("/health")) {
    return res.status(404).json({ error: "API endpoint not found" });
  }

  res.sendFile(path.join(distPath, "index.html"));
});

// Prepare the database before accepting traffic, so a wrong DATABASE_URL fails
// the deployment loudly instead of serving 503s.
try {
  await initDatabase();
} catch (error) {
  console.error(
    "❌ Could not prepare the database:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}

const server = app.listen(port, () => {
  console.log(`🚀 NSU Lost & Found running on port ${port}`);
  console.log(`📱 Frontend: http://localhost:${port}`);
  console.log(`🔧 API: http://localhost:${port}/api`);
  console.log(`🛠  Admin dashboard: http://localhost:${port}/admin`);
});

// Graceful shutdown: stop taking requests, let in-flight ones finish, then
// close the database pool. Hosts send SIGTERM before every redeploy.
function shutdown(signal: string) {
  console.log(`🛑 Received ${signal}, shutting down gracefully`);
  server.close(() => {
    closePool().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
