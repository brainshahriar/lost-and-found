import "dotenv/config";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import bcrypt from "bcryptjs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * End-to-end tests of the HTTP API against a real PostgreSQL database.
 *
 * Runs only when TEST_DATABASE_URL is set (in .env or the environment), because
 * it WIPES that database. With the template .env:
 *
 *   npm run db:up      # local Postgres in Docker
 *   npm test
 *
 * As a guard, the database name must end in "_test".
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL?.trim();

function isSafeTestDatabase(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url).pathname.replace(/^\//, "").endsWith("_test");
  } catch {
    return false;
  }
}

if (TEST_DATABASE_URL && !isSafeTestDatabase(TEST_DATABASE_URL)) {
  throw new Error(
    "TEST_DATABASE_URL must point at a database whose name ends in _test",
  );
}

interface ApiResult {
  status: number;
  body: any;
  text: string;
}

describe.skipIf(!TEST_DATABASE_URL)("API against PostgreSQL", () => {
  let server: Server;
  let base: string;
  let closePool: () => Promise<void>;
  let insertUser: typeof import("./db/users-repo").insertUser;
  let seed: typeof import("./db/seed");

  async function api(
    method: string,
    path: string,
    { token, body }: { token?: string; body?: unknown } = {},
  ): Promise<ApiResult> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // CSV and other non-JSON bodies stay as text.
    }
    return { status: response.status, body: parsed, text };
  }

  async function login(email: string, password: string): Promise<string> {
    const result = await api("POST", "/api/auth/login", {
      body: { email, password },
    });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    return result.body.token;
  }

  /** Creates a student directly (registration's DNS check needs the internet). */
  async function makeStudent(
    name: string,
  ): Promise<{ id: string; email: string; token: string }> {
    const email = `${name}@test.northsouth.edu`;
    const row = await insertUser({
      email,
      fullName: name,
      passwordHash: await bcrypt.hash("password1", 4),
    });
    return { id: row.id, email, token: await login(email, "password1") };
  }

  type Created = {
    item: {
      id: string;
      photoUrl?: string;
      photos: { id: string; url: string }[];
    };
    matches: {
      id: string;
      score: number;
      lostItemId: string;
      foundItemId: string;
    }[];
  };

  async function report(
    token: string,
    item: Record<string, unknown>,
  ): Promise<Created> {
    const result = await api("POST", "/api/items", { token, body: item });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return result.body;
  }

  const base_url = () => base;

  /** The suggestion pairing two specific reports (the seed adds others). */
  function pairOf(created: Created, otherItemId: string) {
    const match = created.matches.find(
      (m) => m.lostItemId === otherItemId || m.foundItemId === otherItemId,
    );
    expect(match, "expected the two reports to be matched").toBeDefined();
    return match!;
  }

  const today = new Date().toISOString().slice(0, 10);
  const umbrellaLost = {
    type: "lost",
    title: "Green folding umbrella with wooden handle",
    description:
      "Dark green folding umbrella, wooden curved handle, left after the lecture.",
    category: "accessories",
    location: "NAC 501",
    date: today,
  };
  const umbrellaFound = {
    ...umbrellaLost,
    type: "found",
    title: "Green umbrella with wooden handle found",
    description:
      "Found a dark green folding umbrella with a wooden handle under a desk.",
  };

  beforeAll(async () => {
    // Start from an empty schema every run.
    const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
    await admin.connect();
    await admin.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await admin.end();

    process.env.DATABASE_URL = TEST_DATABASE_URL;
    delete process.env.ADMIN_EMAIL;
    delete process.env.SEED_DEMO_DATA;

    const { createServer } = await import("./index");
    ({ closePool } = await import("./db/postgres"));
    ({ insertUser } = await import("./db/users-repo"));
    seed = await import("./db/seed");

    server = createServer().listen(0);
    await new Promise<void>((resolve) =>
      server.once("listening", () => resolve()),
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await closePool?.();
  });

  // ─── Schema and seed ───────────────────────────────────────

  it("migrates and seeds an empty database on first request", async () => {
    const stats = await api("GET", "/api/items/stats");
    expect(stats.status).toBe(200);
    expect(stats.body.total).toBe(seed.SEED_ITEMS.length);
    // Ten seeded pairs were confirmed, which closes twenty reports.
    expect(stats.body.resolved).toBe(20);

    const health = await api("GET", "/api/health");
    expect(health.body).toEqual({ status: "ok", database: true });
  });

  it("scores the seeded wallet and ID-card pairs exactly as before", async () => {
    const token = await login("demo@northsouth.edu", "demo1234");
    const { body } = await api("GET", "/api/matches", { token });
    const byTitle = (title: string) =>
      body.matches.find(
        (m: { lostItemTitle: string }) => m.lostItemTitle === title,
      );

    expect(byTitle("Black leather wallet with student ID")).toMatchObject({
      score: 66,
      status: "confirmed",
    });
    expect(byTitle("NSU student ID card")).toMatchObject({
      score: 69,
      status: "pending",
    });
  });

  it("gives seeded students a backdated notification history", async () => {
    const token = await login("demo@northsouth.edu", "demo1234");
    const { body } = await api("GET", "/api/notifications?pageSize=50", {
      token,
    });
    expect(body.total).toBeGreaterThan(2);
    expect(body.rows.map((n: { type: string }) => n.type)).toContain("welcome");
    const times = body.rows.map((n: { createdAt: string }) =>
      Date.parse(n.createdAt),
    );
    expect(Math.min(...times)).toBeLessThan(Date.now() - 20 * 24 * 3600_000);
  });

  it("returns dates as YYYY-MM-DD and timestamps as ISO strings", async () => {
    const { body } = await api("GET", "/api/items?limit=1");
    expect(body.items[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.items[0].createdAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });

  // ─── Public API behaviour ──────────────────────────────────

  it("searches case-insensitively and treats LIKE wildcards literally", async () => {
    expect(
      (await api("GET", "/api/items?q=WALLET")).body.total,
    ).toBeGreaterThanOrEqual(2);
    expect((await api("GET", "/api/items?q=%25")).body.total).toBe(0);
  });

  it("hides contact details from guests but not from signed-in students", async () => {
    const guest = await api("GET", "/api/items?limit=1");
    expect(guest.body.items[0].contactEmail).toBeUndefined();

    const token = await login("nabila@northsouth.edu", "demo1234");
    const member = await api("GET", "/api/items?limit=1", { token });
    expect(member.body.items[0].contactEmail).toMatch(/@northsouth\.edu$/);
  });

  it("answers 404, not 500, for a malformed id", async () => {
    expect((await api("GET", "/api/items/not-a-uuid")).status).toBe(404);
  });

  it("rejects invalid registrations before touching the database", async () => {
    const bad = await api("POST", "/api/auth/register", {
      body: { email: "student@nsu", password: "secret12", fullName: "X" },
    });
    expect(bad.status).toBe(400);

    const short = await api("POST", "/api/auth/register", {
      body: { email: "someone@northsouth.edu", password: "123", fullName: "X" },
    });
    expect(short.status).toBe(400);

    const taken = await api("POST", "/api/auth/register", {
      body: {
        email: "demo@northsouth.edu",
        password: "secret12",
        fullName: "X",
      },
    });
    expect(taken.status).toBe(409);
  });

  // ─── Matching and confirmation ─────────────────────────────

  it("matches a new report and resolves both items on confirmation", async () => {
    const owner = await makeStudent("owner1");
    const finder = await makeStudent("finder1");

    const lost = await report(owner.token, umbrellaLost);
    const found = await report(finder.token, umbrellaFound);
    const pair = pairOf(found, lost.item.id);
    expect(pair.score).toBeGreaterThanOrEqual(60);

    const matchId = pair.id;
    const confirmed = await api("PUT", `/api/matches/${matchId}`, {
      token: owner.token,
      body: { status: "confirmed" },
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.match.counterpartEmail).toBe(finder.email);

    const again = await api("PUT", `/api/matches/${matchId}`, {
      token: finder.token,
      body: { status: "rejected" },
    });
    expect(again.status).toBe(409);

    const mine = await api("GET", "/api/items/my", { token: owner.token });
    expect(mine.body.items[0].status).toBe("resolved");
  });

  it("lets exactly one of two simultaneous confirmations win the same item", async () => {
    const finder = await makeStudent("finder2");
    const ownerA = await makeStudent("ownerA");
    const ownerB = await makeStudent("ownerB");

    const bag = {
      title: "Black Nike backpack with laptop sleeve",
      description:
        "Black Nike backpack, laptop sleeve, a calculator in the front pocket.",
      category: "accessories",
      location: "SAC 7th floor",
      date: today,
    };
    const found = await report(finder.token, { ...bag, type: "found" });
    const a = await report(ownerA.token, { ...bag, type: "lost" });
    const b = await report(ownerB.token, { ...bag, type: "lost" });
    const matchA = pairOf(a, found.item.id);
    const matchB = pairOf(b, found.item.id);

    const [first, second] = await Promise.all([
      api("PUT", `/api/matches/${matchA.id}`, {
        token: ownerA.token,
        body: { status: "confirmed" },
      }),
      api("PUT", `/api/matches/${matchB.id}`, {
        token: ownerB.token,
        body: { status: "confirmed" },
      }),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);

    const { body } = await api("GET", `/api/matches/item/${found.item.id}`, {
      token: finder.token,
    });
    const statusOf = (id: string) =>
      body.matches.find((m: { id: string; status: string }) => m.id === id)
        .status;
    // The loser's suggestion is closed automatically, never left confirmable.
    expect([statusOf(matchA.id), statusOf(matchB.id)].sort()).toEqual([
      "confirmed",
      "rejected",
    ]);

    // …and the loser is told why, in their notifications.
    const loser = first.status === 409 ? ownerA : ownerB;
    const notes = await api("GET", "/api/notifications", {
      token: loser.token,
    });
    expect(notes.body.rows.map((n: { type: string }) => n.type)).toContain(
      "match_closed",
    );
  });

  // ─── Admin dashboard ───────────────────────────────────────

  it("keeps the admin API closed to students and guests", async () => {
    const student = await login("demo@northsouth.edu", "demo1234");
    expect(
      (await api("GET", "/api/admin/overview", { token: student })).status,
    ).toBe(403);
    expect((await api("GET", "/api/admin/overview")).status).toBe(401);
  });

  it("serves overview statistics to an admin", async () => {
    const token = await login("admin@northsouth.edu", "admin1234");
    const { status, body } = await api("GET", "/api/admin/overview", { token });
    expect(status).toBe(200);
    expect(body.users.admins).toBe(1);
    expect(body.users.suspended).toBe(1);
    expect(body.matches.confirmed).toBeGreaterThanOrEqual(10);
    expect(body.recentActions.length).toBeGreaterThan(0);
    expect(body.dailyReports).toHaveLength(30);
    expect(body.categories).toHaveLength(8);
    expect(body.database.engine).toBe("PostgreSQL");
  });

  it("suspends an account immediately, and reactivates it", async () => {
    const adminToken = await login("admin@northsouth.edu", "admin1234");
    const target = await makeStudent("suspendme");

    const suspend = await api("PATCH", `/api/admin/users/${target.id}`, {
      token: adminToken,
      body: { status: "suspended" },
    });
    expect(suspend.status).toBe(200);
    expect(suspend.body.user.status).toBe("suspended");

    // The existing token stops working at once, and so does signing in.
    expect(
      (await api("GET", "/api/auth/me", { token: target.token })).status,
    ).toBe(403);
    const relogin = await api("POST", "/api/auth/login", {
      body: { email: target.email, password: "password1" },
    });
    expect(relogin.status).toBe(403);

    await api("PATCH", `/api/admin/users/${target.id}`, {
      token: adminToken,
      body: { status: "active" },
    });
    expect(
      (await api("GET", "/api/auth/me", { token: target.token })).status,
    ).toBe(200);
  });

  it("never lets the last admin be demoted, suspended or deleted", async () => {
    const adminToken = await login("admin@northsouth.edu", "admin1234");
    const me = (await api("GET", "/api/auth/me", { token: adminToken })).body
      .user;

    const self = await api("PATCH", `/api/admin/users/${me.id}`, {
      token: adminToken,
      body: { role: "student" },
    });
    expect(self.status).toBe(400);

    const deleteSelf = await api("DELETE", `/api/admin/users/${me.id}`, {
      token: adminToken,
    });
    expect(deleteSelf.status).toBe(400);

    // A second admin can be created and removed again.
    const helper = await makeStudent("helper");
    const promote = await api("PATCH", `/api/admin/users/${helper.id}`, {
      token: adminToken,
      body: { role: "admin" },
    });
    expect(promote.body.user.role).toBe("admin");
    const demote = await api("PATCH", `/api/admin/users/${helper.id}`, {
      token: adminToken,
      body: { role: "student" },
    });
    expect(demote.body.user.role).toBe("student");
  });

  it("reverses a confirmed match and reopens both reports", async () => {
    const adminToken = await login("admin@northsouth.edu", "admin1234");
    const confirmed = await api("GET", "/api/admin/matches?status=confirmed", {
      token: adminToken,
    });
    const match = confirmed.body.rows.find(
      (m: { lostItemTitle: string }) => m.lostItemTitle === umbrellaLost.title,
    );
    expect(match.lostItemStatus).toBe("resolved");

    const reverse = await api("PATCH", `/api/admin/matches/${match.id}`, {
      token: adminToken,
      body: { status: "rejected" },
    });
    expect(reverse.status).toBe(200);
    expect(reverse.body.match.lostItemStatus).toBe("lost");
    expect(reverse.body.match.foundItemStatus).toBe("found");
    expect(reverse.body.match.decisionSource).toBe("admin");
  });

  it("moderates reports and records every change in the audit log", async () => {
    const adminToken = await login("admin@northsouth.edu", "admin1234");
    const spammer = await makeStudent("spammer");
    const spam = await report(spammer.token, {
      type: "found",
      title: "Buy cheap followers now",
      description: "Visit my page for cheap followers and likes.",
      category: "other",
      location: "Online",
      date: today,
    });

    const removed = await api("DELETE", `/api/admin/items/${spam.item.id}`, {
      token: adminToken,
    });
    expect(removed.status).toBe(200);
    expect((await api("GET", `/api/items/${spam.item.id}`)).status).toBe(404);

    const log = await api("GET", "/api/admin/activity", { token: adminToken });
    const actions = log.body.rows.map((row: { action: string }) => row.action);
    expect(actions).toContain("item.delete");
    expect(actions).toContain("match.rejected");
    expect(actions).toContain("user.update");
  });

  it("exports matches as CSV with spreadsheet formulas neutralised", async () => {
    const adminToken = await login("admin@northsouth.edu", "admin1234");
    const owner = await makeStudent("csv");
    const finder = await makeStudent("csvfinder");
    const trick = {
      title: "=HYPERLINK(evil) calculator",
      description: "Casio scientific calculator fx-991 with a name sticker.",
      category: "electronics",
      location: "Library 2nd floor",
      date: today,
    };
    await report(owner.token, { ...trick, type: "lost" });
    await report(finder.token, { ...trick, type: "found" });

    const csv = await api("GET", "/api/admin/matches/export.csv", {
      token: adminToken,
    });
    expect(csv.status).toBe(200);
    expect(csv.text.split("\n")[0]).toBe(
      "match_id,created_at,score,status,decision_source,decided_at,lost_item_id," +
        "lost_item_title,found_item_id,found_item_title,reasons",
    );
    expect(csv.text).toContain("'=HYPERLINK(evil) calculator");
    expect(csv.text).not.toMatch(/,=HYPERLINK/);
  });

  // ─── Notifications ─────────────────────────────────────────

  it("notifies the other student about a new match, and tracks read state", async () => {
    const owner = await makeStudent("notelost");
    const finder = await makeStudent("notefound");
    const lost = await report(owner.token, {
      type: "lost",
      title: "Yellow raincoat with a hood",
      description: "Bright yellow raincoat with a hood and two front pockets.",
      category: "clothing",
      location: "Gate 8",
      date: today,
    });
    await report(finder.token, {
      type: "found",
      title: "Yellow hooded raincoat",
      description:
        "Yellow raincoat with a hood and front pockets hanging at gate 8.",
      category: "clothing",
      location: "Gate 8",
      date: today,
    });

    const unread = await api("GET", "/api/notifications/unread-count", {
      token: owner.token,
    });
    expect(unread.body.unread).toBeGreaterThanOrEqual(1);

    const list = await api("GET", "/api/notifications", { token: owner.token });
    const note = list.body.rows.find(
      (n: { type: string }) => n.type === "match_found",
    );
    expect(note.link).toBe(`/item/${lost.item.id}`);
    expect(note.read).toBe(false);

    // Somebody else's notification cannot be marked read.
    const other = await api("POST", `/api/notifications/${note.id}/read`, {
      token: finder.token,
    });
    expect(other.status).toBe(404);

    expect(
      (
        await api("POST", `/api/notifications/${note.id}/read`, {
          token: owner.token,
        })
      ).status,
    ).toBe(200);
    await api("POST", "/api/notifications/read-all", { token: owner.token });
    const after = await api("GET", "/api/notifications/unread-count", {
      token: owner.token,
    });
    expect(after.body.unread).toBe(0);
  });

  // ─── Profile, photos, limits ───────────────────────────────

  it("updates the profile and changes the password", async () => {
    const student = await makeStudent("profile");
    const renamed = await api("PATCH", "/api/auth/me", {
      token: student.token,
      body: { fullName: "Profile Person", emailNotifications: false },
    });
    expect(renamed.body.user).toMatchObject({
      fullName: "Profile Person",
      emailNotifications: false,
    });

    const wrong = await api("POST", "/api/auth/password", {
      token: student.token,
      body: { currentPassword: "nope", newPassword: "newpass99" },
    });
    expect(wrong.status).toBe(400);

    const changed = await api("POST", "/api/auth/password", {
      token: student.token,
      body: { currentPassword: "password1", newPassword: "newpass99" },
    });
    expect(changed.status).toBe(200);
    await login(student.email, "newpass99");
  });

  it("stores a report photo in the database and serves it back", async () => {
    const student = await makeStudent("photographer");
    // The smallest valid PNG: 1×1 pixel.
    const png =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const created = await report(student.token, {
      type: "found",
      title: "Pencil case with a photo",
      description: "Green pencil case found on a bench.",
      category: "other",
      location: "Plaza",
      date: today,
      photo: png,
    });
    expect(created.item.photoUrl).toMatch(/^\/api\/photos\/[0-9a-f-]{36}$/);

    const image = await fetch(`${base}${created.item.photoUrl}`);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("cache-control")).toContain("immutable");

    // The older single-photo address still serves the cover.
    const cover = await fetch(`${base}/api/items/${created.item.id}/photo`);
    expect(cover.status).toBe(200);

    // A file that only claims to be an image is refused.
    const fake = await api("POST", "/api/items", {
      token: student.token,
      body: {
        type: "found",
        title: "Not really a photo",
        description: "This upload is HTML pretending to be a PNG.",
        category: "other",
        location: "Plaza",
        date: today,
        photo: `data:image/png;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`,
      },
    });
    expect(fake.status).toBe(400);
  });

  it("keeps up to four photos per report, in order, and edits them safely", async () => {
    const student = await makeStudent("gallery");
    const other = await makeStudent("galleryother");
    const png = (pixel: string) => `data:image/png;base64,${pixel}`;
    const red =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const base = {
      type: "found",
      title: "Red umbrella with photos",
      description: "A red umbrella photographed from several sides.",
      category: "accessories",
      location: "Gym",
      date: today,
    };

    const created = await report(student.token, {
      ...base,
      photos: [png(red), png(red), png(red)],
    });
    const [first, second, third] = created.item.photos as unknown as {
      id: string;
      url: string;
    }[];
    expect(created.item.photos).toHaveLength(3);
    expect(created.item.photoUrl).toBe(first.url);

    // Reorder (third becomes the cover), drop the second, add a new one.
    const edited = await api("PUT", `/api/items/${created.item.id}`, {
      token: student.token,
      body: { ...base, photos: [third.id, first.id, png(red)] },
    });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    const after = edited.body.item.photos.map((p: { id: string }) => p.id);
    expect(after).toHaveLength(3);
    expect(after.slice(0, 2)).toEqual([third.id, first.id]);
    expect(after).not.toContain(second.id);
    expect((await fetch(`${base_url()}/api/photos/${second.id}`)).status).toBe(
      404,
    );

    // Leaving `photos` out keeps them as they are.
    const untouched = await api("PUT", `/api/items/${created.item.id}`, {
      token: student.token,
      body: { ...base, title: "Red umbrella, renamed" },
    });
    expect(untouched.body.item.photos.map((p: { id: string }) => p.id)).toEqual(
      after,
    );

    // Too many photos, and another report's photo, are both refused.
    const tooMany = await api("POST", "/api/items", {
      token: student.token,
      body: { ...base, photos: Array(5).fill(png(red)) },
    });
    expect(tooMany.status).toBe(400);

    const othersReport = await report(other.token, {
      ...base,
      photos: [png(red)],
    });
    const stolen = await api("PUT", `/api/items/${created.item.id}`, {
      token: student.token,
      body: { ...base, photos: [othersReport.item.photos[0].id] },
    });
    expect(stolen.status).toBe(400);
  });

  it("rate-limits repeated sign-in attempts for one account", async () => {
    const { resetRateLimits } = await import("./middleware/rate-limit");
    resetRateLimits();
    let last = 0;
    for (let attempt = 0; attempt < 16; attempt++) {
      last = (
        await api("POST", "/api/auth/login", {
          body: { email: "victim@northsouth.edu", password: `guess${attempt}` },
        })
      ).status;
    }
    expect(last).toBe(429);
    resetRateLimits();
  });

  it("signs out a deleted account's still-valid token", async () => {
    const adminToken = await login("admin@northsouth.edu", "admin1234");
    const doomed = await makeStudent("doomed");
    expect(
      (
        await api("DELETE", `/api/admin/users/${doomed.id}`, {
          token: adminToken,
        })
      ).status,
    ).toBe(200);
    expect(
      (await api("GET", "/api/auth/me", { token: doomed.token })).status,
    ).toBe(401);
  });
});
