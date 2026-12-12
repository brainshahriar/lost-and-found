import "dotenv/config";
import express from "express";
import cors from "cors";
import {
  handleChangePassword,
  handleConfig,
  handleGoogleAuth,
  handleLogin,
  handleMe,
  handleRegister,
  handleUpdateProfile,
} from "./routes/auth";
import {
  handleListNotifications,
  handleMarkAllRead,
  handleMarkRead,
  handleUnreadCount,
} from "./routes/notifications";
import { rateLimit } from "./middleware/rate-limit";
import { handleCredits } from "./routes/credits";
import { flushEmailQueue } from "./lib/notifications";
import { emailProvider } from "./lib/email";
import { isGoogleAuthConfigured } from "./auth/google";
import {
  handleCreateItem,
  handleDeleteItem,
  handleGetItem,
  handleGetItemPhoto,
  handleGetPhoto,
  handleItemStats,
  handleListItems,
  handleMyItems,
  handleUpdateItem,
} from "./routes/items";
import {
  handleGetItemMatches,
  handleGetMatches,
  handleRunMatches,
  handleUpdateMatch,
} from "./routes/matches";
import {
  handleAdminActivity,
  handleAdminDeleteItem,
  handleAdminDeleteUser,
  handleAdminExportMatches,
  handleAdminListItems,
  handleAdminListMatches,
  handleAdminListUsers,
  handleAdminOverview,
  handleAdminRerunMatches,
  handleAdminUpdateItem,
  handleAdminUpdateMatch,
  handleAdminUpdateUser,
} from "./routes/admin";
import { optionalAuth, requireAdmin, requireAuth } from "./middleware/auth";
import { initDatabase } from "./db/init";
import { pingDatabase } from "./db/postgres";
import { sendServerError } from "./lib/http";

export function createServer() {
  const app = express();

  // Hosts such as Railway and Render put one proxy in front of the app; trusting
  // it makes req.ip the student's address (used by the rate limiter).
  app.set("trust proxy", 1);

  // Middleware
  app.use(cors());
  // Raised from the 100 KB default for report photos, which arrive as base64:
  // up to 4 per report, each capped at 2 MB (the browser shrinks them first,
  // typically to 100–300 KB).
  app.use(express.json({ limit: "12mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Notification emails are sent after the response, once the transaction that
  // created them has committed.
  app.use("/api", (_req, res, next) => {
    res.on("finish", flushEmailQueue);
    next();
  });

  /**
   * The database is prepared (migrations, demo seed, admin bootstrap) on the
   * first API request, not here.
   *
   * createServer() is imported by vite.config.ts, so it runs in every process
   * that loads the config — including `vitest` and `vite build`. Deferring the
   * connection means only a process that actually serves requests needs a
   * database. The production entry point (node-build.ts) calls initDatabase()
   * before listening, so a deployment fails fast if DATABASE_URL is wrong.
   */
  app.use("/api", async (_req, res, next) => {
    try {
      await initDatabase();
      next();
    } catch (error) {
      sendServerError(res, "The database is not ready", error);
    }
  });

  console.log(
    isGoogleAuthConfigured()
      ? "🔑 Google Sign-In: enabled"
      : "🔑 Google Sign-In: disabled (set VITE_GOOGLE_CLIENT_ID in .env to enable)",
  );
  const provider = emailProvider();
  console.log(
    provider
      ? `📧 Email notifications: enabled via ${provider}`
      : "📧 Email notifications: off (in-app only — set BREVO_API_KEY or RESEND_API_KEY and EMAIL_FROM)",
  );

  const loginLimit = rateLimit({
    name: "login",
    windowMs: 15 * 60_000,
    perAccount: 15,
    perIp: 300,
  });
  const signupLimit = rateLimit({
    name: "signup",
    windowMs: 60 * 60_000,
    perIp: 30,
  });
  const passwordLimit = rateLimit({
    name: "password",
    windowMs: 15 * 60_000,
    perIp: 20,
  });

  // Health checks
  app.get("/api/ping", (_req, res) => {
    const ping = process.env.PING_MESSAGE ?? "ping";
    res.json({ message: ping });
  });

  // Used by Railway / Docker health checks: 200 only when the database answers.
  app.get("/api/health", async (_req, res) => {
    const database = await pingDatabase();
    res
      .status(database ? 200 : 503)
      .json({ status: database ? "ok" : "degraded", database });
  });

  // ─── Auth ──────────────────────────────────────────────────
  app.get("/api/config", handleConfig);
  app.get("/api/credits", handleCredits);
  app.post("/api/auth/register", signupLimit, handleRegister);
  app.post("/api/auth/login", loginLimit, handleLogin);
  app.post("/api/auth/google", loginLimit, handleGoogleAuth);
  app.get("/api/auth/me", requireAuth, handleMe);
  app.patch("/api/auth/me", requireAuth, handleUpdateProfile);
  app.post(
    "/api/auth/password",
    requireAuth,
    passwordLimit,
    handleChangePassword,
  );

  // ─── Notifications ─────────────────────────────────────────
  app.get("/api/notifications", requireAuth, handleListNotifications);
  app.get("/api/notifications/unread-count", requireAuth, handleUnreadCount);
  app.post("/api/notifications/read-all", requireAuth, handleMarkAllRead);
  app.post("/api/notifications/:id/read", requireAuth, handleMarkRead);

  // ─── Items ─────────────────────────────────────────────────
  // Guests may browse the feed; contact details are added for signed-in users.
  app.get("/api/items", optionalAuth, handleListItems);
  app.get("/api/items/stats", handleItemStats);
  // Registered before "/api/items/:id" so the literal paths are not swallowed.
  app.get("/api/items/my", requireAuth, handleMyItems);
  app.get("/api/items/:id", optionalAuth, handleGetItem);
  app.get("/api/items/:id/photo", handleGetItemPhoto);
  app.get("/api/photos/:id", handleGetPhoto);
  app.post("/api/items", requireAuth, handleCreateItem);
  app.put("/api/items/:id", requireAuth, handleUpdateItem);
  app.delete("/api/items/:id", requireAuth, handleDeleteItem);

  // ─── Matches ───────────────────────────────────────────────
  app.post("/api/matches/run", requireAuth, handleRunMatches);
  app.get("/api/matches", requireAuth, handleGetMatches);
  app.get("/api/matches/item/:id", requireAuth, handleGetItemMatches);
  app.put("/api/matches/:id", requireAuth, handleUpdateMatch);

  // ─── Admin dashboard (admin role only) ─────────────────────
  app.get("/api/admin/overview", requireAdmin, handleAdminOverview);
  app.get("/api/admin/users", requireAdmin, handleAdminListUsers);
  app.patch("/api/admin/users/:id", requireAdmin, handleAdminUpdateUser);
  app.delete("/api/admin/users/:id", requireAdmin, handleAdminDeleteUser);
  app.get("/api/admin/items", requireAdmin, handleAdminListItems);
  app.patch("/api/admin/items/:id", requireAdmin, handleAdminUpdateItem);
  app.delete("/api/admin/items/:id", requireAdmin, handleAdminDeleteItem);
  // Literal paths before "/api/admin/matches/:id", as with /api/items/my.
  app.post("/api/admin/matches/rerun", requireAdmin, handleAdminRerunMatches);
  app.get(
    "/api/admin/matches/export.csv",
    requireAdmin,
    handleAdminExportMatches,
  );
  app.get("/api/admin/matches", requireAdmin, handleAdminListMatches);
  app.patch("/api/admin/matches/:id", requireAdmin, handleAdminUpdateMatch);
  app.get("/api/admin/activity", requireAdmin, handleAdminActivity);

  return app;
}
