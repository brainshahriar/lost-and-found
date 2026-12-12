import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import type { ItemCategory, ItemType } from "../../shared/api";
import { decideMatchAsOwner, runMatchesForItem } from "../lib/match-service";
import { notify } from "../lib/notifications";
import { logAdminAction } from "./admin-repo";
import { insertItem, replaceItemPhotos } from "./items-repo";
import {
  execute,
  isLocalDatabase,
  query,
  queryOne,
  withTransaction,
} from "./postgres";
import { countUsers, insertUser, type UserRow } from "./users-repo";

/**
 * Sample data: a month of campus activity, replayed in time order.
 *
 * Students join, report things, the real matcher suggests pairs, students
 * confirm or reject them through the real decision code, and every step sends
 * the real notifications. Each step is then backdated to when it "happened", so
 * the admin charts, dashboards and notification bells all look lived-in.
 *
 * Runs once, on an EMPTY database (any existing user → no-op), inside a single
 * transaction so a failure leaves nothing half-seeded. SEED_DEMO_DATA=false
 * turns it off. Outside production it also creates a demo admin.
 *
 * All seeded accounts use password demo1234 and have email notifications off —
 * their addresses are made up, and must never actually be emailed.
 */

export const DEMO_PASSWORD = "demo1234";
export const DEMO_ADMIN_EMAIL = "admin@northsouth.edu";
export const DEMO_ADMIN_PASSWORD = "admin1234";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type StudentKey =
  | "demo"
  | "safal"
  | "nabila"
  | "tanvir"
  | "farhana"
  | "rafiq"
  | "sadia"
  | "arif"
  | "nusrat"
  | "imran"
  | "tasnim"
  | "rakib";

const STUDENTS: Record<
  StudentKey,
  { email: string; name: string; joinedDaysAgo: number }
> = {
  demo: { email: "demo@northsouth.edu", name: "Demo User", joinedDaysAgo: 40 },
  safal: {
    email: "safal@northsouth.edu",
    name: "Mohaiminul Safal",
    joinedDaysAgo: 38,
  },
  nabila: {
    email: "nabila@northsouth.edu",
    name: "Nabila Rahman",
    joinedDaysAgo: 36,
  },
  tanvir: {
    email: "tanvir@northsouth.edu",
    name: "Tanvir Ahmed",
    joinedDaysAgo: 33,
  },
  farhana: {
    email: "farhana@northsouth.edu",
    name: "Farhana Akter",
    joinedDaysAgo: 31,
  },
  rafiq: {
    email: "rafiq@northsouth.edu",
    name: "Rafiqul Islam",
    joinedDaysAgo: 29,
  },
  sadia: {
    email: "sadia@northsouth.edu",
    name: "Sadia Chowdhury",
    joinedDaysAgo: 27,
  },
  arif: {
    email: "arif@northsouth.edu",
    name: "Arif Hossain",
    joinedDaysAgo: 24,
  },
  nusrat: {
    email: "nusrat@northsouth.edu",
    name: "Nusrat Jahan",
    joinedDaysAgo: 20,
  },
  imran: {
    email: "imran@northsouth.edu",
    name: "Imran Kabir",
    joinedDaysAgo: 18,
  },
  tasnim: {
    email: "tasnim@northsouth.edu",
    name: "Tasnim Haque",
    joinedDaysAgo: 16,
  },
  rakib: {
    email: "rakib@northsouth.edu",
    name: "Rakibul Hasan",
    joinedDaysAgo: 5,
  },
};

interface SeedItem {
  key: string;
  owner: StudentKey;
  type: ItemType;
  /** Days before today that the item was lost / found. */
  daysAgo: number;
  /** Hours after 09:00 that day when it was reported. */
  reportedAfter: number;
  title: string;
  description: string;
  category: ItemCategory;
  location: string;
  phone?: string;
}

/** Sample owners' emails by key — used by scripts/attach-seed-photos.ts. */
export const SEED_STUDENT_EMAILS = Object.fromEntries(
  Object.entries(STUDENTS).map(([key, student]) => [key, student.email]),
) as Record<StudentKey, string>;

export const SEED_ITEMS: SeedItem[] = [
  // Electronics
  {
    key: "phone-lost",
    owner: "safal",
    type: "lost",
    daysAgo: 27,
    reportedAfter: 4,
    title: "iPhone 13 in a blue case",
    description:
      "Blue silicone case with a cracked screen protector. The lock screen has a photo of a cat.",
    category: "electronics",
    location: "NAC cafeteria",
    phone: "+8801711000222",
  },
  {
    key: "phone-found",
    owner: "nabila",
    type: "found",
    daysAgo: 26,
    reportedAfter: 2,
    title: "Phone in a blue silicone case",
    description:
      "Someone left a phone in a blue silicone case on a cafeteria table. The screen protector is cracked.",
    category: "electronics",
    location: "NAC cafeteria",
  },
  {
    key: "calc-lost",
    owner: "tanvir",
    type: "lost",
    daysAgo: 21,
    reportedAfter: 6,
    title: "Casio fx-991EX scientific calculator",
    description:
      "Grey Casio fx-991EX with my initials T.A. scratched on the back cover. Left it after the MAT120 midterm.",
    category: "electronics",
    location: "SAC 405 exam hall",
  },
  {
    key: "calc-found",
    owner: "farhana",
    type: "found",
    daysAgo: 21,
    reportedAfter: 7,
    title: "Casio calculator left after the midterm",
    description:
      "Found a grey Casio fx-991EX calculator on a desk in the exam hall. Initials scratched on the back.",
    category: "electronics",
    location: "SAC 405 exam hall",
  },
  {
    key: "airpods-lost",
    owner: "rafiq",
    type: "lost",
    daysAgo: 18,
    reportedAfter: 10,
    title: "White AirPods Pro charging case",
    description:
      "AirPods Pro in the white charging case, with a small blue sticker on the lid.",
    category: "electronics",
    location: "Gym",
    phone: "+8801711000333",
  },
  {
    key: "airpods-found",
    owner: "sadia",
    type: "found",
    daysAgo: 18,
    reportedAfter: 11,
    title: "AirPods case found near the gym lockers",
    description:
      "White AirPods Pro charging case with a blue sticker, lying on the bench beside the lockers.",
    category: "electronics",
    location: "Gym",
  },
  {
    key: "charger-lost",
    owner: "sadia",
    type: "lost",
    daysAgo: 11,
    reportedAfter: 5,
    title: "Dell 65W laptop charger",
    description:
      "Black Dell 65W laptop charger with a round pin. Left it plugged in under a desk in the CSE lab.",
    category: "electronics",
    location: "SAC 7th floor CSE lab",
  },
  {
    key: "charger-found",
    owner: "rafiq",
    type: "found",
    daysAgo: 10,
    reportedAfter: 2,
    title: "Laptop charger (Dell) left in CSE lab",
    description:
      "Dell laptop charger still plugged in under a desk in the CSE lab after the evening class.",
    category: "electronics",
    location: "SAC 7th floor CSE lab",
  },
  {
    key: "headphones-lost",
    owner: "demo",
    type: "lost",
    daysAgo: 4,
    reportedAfter: 8,
    title: "Sony WH-1000XM4 headphones",
    description:
      "Black Sony over-ear headphones in a grey zip case. Probably left on a library study table.",
    category: "electronics",
    location: "Library 4th floor",
  },
  {
    key: "pendrive-found",
    owner: "rakib",
    type: "found",
    daysAgo: 2,
    reportedAfter: 3,
    title: "SanDisk 32GB pen drive",
    description:
      "Red SanDisk pen drive left in a computer in the library lab. It has thesis files on it.",
    category: "electronics",
    location: "Library computer lab",
  },

  // Wallets
  {
    key: "wallet-lost",
    owner: "demo",
    type: "lost",
    daysAgo: 25,
    reportedAfter: 2,
    title: "Black leather wallet with student ID",
    description:
      "Black leather wallet containing my NSU student ID card, a debit card and around 500 taka. There is a small tear on the side.",
    category: "wallet",
    location: "Library 3rd floor",
    phone: "+8801711000111",
  },
  {
    key: "wallet-found",
    owner: "safal",
    type: "found",
    daysAgo: 24,
    reportedAfter: 1,
    title: "Black wallet found near the library",
    description:
      "Found a black leather wallet with a student ID card inside, left on a table on the third floor of the library.",
    category: "wallet",
    location: "Library 3rd floor",
  },
  {
    key: "purse-lost",
    owner: "nusrat",
    type: "lost",
    daysAgo: 6,
    reportedAfter: 9,
    title: "Brown purse with a bKash card",
    description:
      "Small brown purse with a zip, holding a bKash card, some cash and a photo of my family.",
    category: "wallet",
    location: "Food court",
  },

  // ID cards
  {
    key: "idgate-lost",
    owner: "nabila",
    type: "lost",
    daysAgo: 16,
    reportedAfter: 7,
    title: "NSU student ID card",
    description:
      "Lost my student ID card somewhere between the bus stop and gate 2 during the afternoon rush.",
    category: "id-card",
    location: "Gate 2",
  },
  {
    key: "idgate-found",
    owner: "demo",
    type: "found",
    daysAgo: 16,
    reportedAfter: 9,
    title: "Student ID card found at gate 2",
    description:
      "Picked up an NSU student ID card lying on the pavement just outside gate 2. Handed nothing in yet.",
    category: "id-card",
    location: "Gate 2",
  },
  {
    key: "idbus-lost",
    owner: "sadia",
    type: "lost",
    daysAgo: 8,
    reportedAfter: 3,
    title: "ID card lost at the bus stop",
    description:
      "My NSU ID card in a pink card holder fell out of my bag while boarding the university bus.",
    category: "id-card",
    location: "Bashundhara bus stop",
  },
  {
    key: "idbus-found",
    owner: "nabila",
    type: "found",
    daysAgo: 8,
    reportedAfter: 5,
    title: "ID card in a pink holder at the bus stop",
    description:
      "Found an NSU ID card in a pink card holder on the ground at the bus stop.",
    category: "id-card",
    location: "Bashundhara bus stop",
  },

  // Keys
  {
    key: "keys-found",
    owner: "demo",
    type: "found",
    daysAgo: 23,
    reportedAfter: 1,
    title: "Set of keys with a red keychain",
    description:
      "Found a bunch of three keys attached to a red plastic keychain near parking lot B.",
    category: "keys",
    location: "Parking lot B",
  },
  {
    key: "keys-lost",
    owner: "imran",
    type: "lost",
    daysAgo: 23,
    reportedAfter: 5,
    title: "Toyota car key with a red keychain",
    description:
      "Toyota car key plus two house keys on a red plastic keychain. Dropped it walking from parking lot B.",
    category: "keys",
    location: "Parking lot B",
    phone: "+8801711000444",
  },
  {
    key: "roomkeys-lost",
    owner: "arif",
    type: "lost",
    daysAgo: 3,
    reportedAfter: 4,
    title: "Room keys on a Barcelona keyring",
    description: "Two silver keys on a blue and red FC Barcelona keyring.",
    category: "keys",
    location: "SAC 2nd floor",
  },

  // Books
  {
    key: "clrs-lost",
    owner: "safal",
    type: "lost",
    daysAgo: 15,
    reportedAfter: 6,
    title: "Introduction to Algorithms textbook",
    description:
      "Hardcover CLRS textbook with my name written inside the front cover and yellow sticky notes.",
    category: "books",
    location: "SAC 6th floor lab",
  },
  {
    key: "clrs-found",
    owner: "imran",
    type: "found",
    daysAgo: 13,
    reportedAfter: 2,
    title: "CLRS algorithms textbook with sticky notes",
    description:
      "Hardcover Introduction to Algorithms textbook full of yellow sticky notes, left on a lab bench.",
    category: "books",
    location: "SAC 6th floor lab",
  },
  {
    key: "notebook-lost",
    owner: "tasnim",
    type: "lost",
    daysAgo: 7,
    reportedAfter: 8,
    title: "Blue physics notebook (PHY107)",
    description:
      "Blue spiral notebook with all my PHY107 lecture notes. My name is on the first page.",
    category: "books",
    location: "NAC 7th floor",
  },
  {
    key: "notebook-found",
    owner: "arif",
    type: "found",
    daysAgo: 6,
    reportedAfter: 1,
    title: "Notebook with physics notes",
    description:
      "Blue spiral notebook full of PHY107 physics lecture notes, left in a classroom.",
    category: "books",
    location: "NAC 7th floor",
  },

  // Clothing
  {
    key: "hoodie-lost",
    owner: "tanvir",
    type: "lost",
    daysAgo: 12,
    reportedAfter: 7,
    title: "Grey NSU hoodie, size L",
    description:
      "Grey hoodie with the NSU logo on the front, size L. Left it on a bench at the plaza.",
    category: "clothing",
    location: "Plaza",
  },
  {
    key: "jacket-found",
    owner: "nusrat",
    type: "found",
    daysAgo: 12,
    reportedAfter: 9,
    title: "Black denim jacket",
    description:
      "Black denim jacket with silver buttons left on a chair in the cafeteria.",
    category: "clothing",
    location: "NAC cafeteria",
  },
  {
    key: "hoodie-found",
    owner: "tasnim",
    type: "found",
    daysAgo: 5,
    reportedAfter: 3,
    title: "Grey hoodie with the NSU logo",
    description:
      "Grey NSU hoodie, size L, found folded on a seat after the auditorium event.",
    category: "clothing",
    location: "Auditorium",
  },

  // Accessories
  {
    key: "backpack-lost",
    owner: "arif",
    type: "lost",
    daysAgo: 20,
    reportedAfter: 3,
    title: "Black Nike backpack with laptop sleeve",
    description:
      "Black Nike backpack with a padded laptop sleeve and a calculator in the front pocket.",
    category: "accessories",
    location: "Library ground floor",
    phone: "+8801711000555",
  },
  {
    key: "backpack-adidas-found",
    owner: "nusrat",
    type: "found",
    daysAgo: 19,
    reportedAfter: 2,
    title: "Black Adidas backpack",
    description:
      "Black Adidas backpack with three white stripes, left near the library entrance.",
    category: "accessories",
    location: "Library entrance",
  },
  {
    key: "backpack-nike-found",
    owner: "imran",
    type: "found",
    daysAgo: 17,
    reportedAfter: 4,
    title: "Black Nike backpack found in the library",
    description:
      "Black Nike backpack with a laptop sleeve and a calculator in the front pocket, under a library table.",
    category: "accessories",
    location: "Library ground floor",
  },
  {
    key: "glasses-lost",
    owner: "farhana",
    type: "lost",
    daysAgo: 10,
    reportedAfter: 6,
    title: "Prescription glasses, black frame",
    description: "Black-framed prescription glasses in a grey hard case.",
    category: "accessories",
    location: "Library 5th floor",
  },
  {
    key: "glasses-found",
    owner: "tasnim",
    type: "found",
    daysAgo: 9,
    reportedAfter: 2,
    title: "Black-framed glasses in a grey case",
    description:
      "Prescription glasses with a black frame, in a grey hard case, left in the reading room.",
    category: "accessories",
    location: "Library 5th floor",
  },
  {
    key: "umbrella-lost",
    owner: "nusrat",
    type: "lost",
    daysAgo: 2,
    reportedAfter: 7,
    title: "Blue folding umbrella",
    description:
      "Navy blue folding umbrella with a wooden handle, left at the NAC entrance in the rain.",
    category: "accessories",
    location: "NAC entrance",
  },
  {
    key: "umbrella-found",
    owner: "tanvir",
    type: "found",
    daysAgo: 1,
    reportedAfter: 1,
    title: "Blue umbrella with a wooden handle",
    description:
      "Navy blue folding umbrella with a wooden handle left by the NAC entrance.",
    category: "accessories",
    location: "NAC entrance",
  },
  {
    key: "bracelet-found",
    owner: "rakib",
    type: "found",
    daysAgo: 3,
    reportedAfter: 2,
    title: "Silver bracelet",
    description: "Thin silver chain bracelet with a small heart charm.",
    category: "accessories",
    location: "Central mosque",
  },

  // Other
  {
    key: "bottle-lost",
    owner: "tasnim",
    type: "lost",
    daysAgo: 14,
    reportedAfter: 5,
    title: "Steel water bottle with stickers",
    description: "Silver Milton steel water bottle covered in anime stickers.",
    category: "other",
    location: "Auditorium",
  },
  {
    key: "bottle-found",
    owner: "farhana",
    type: "found",
    daysAgo: 13,
    reportedAfter: 1,
    title: "Steel water bottle (Milton) with stickers",
    description:
      "Silver Milton steel water bottle with lots of stickers, left under an auditorium seat.",
    category: "other",
    location: "Auditorium",
  },
  {
    key: "labcoat-lost",
    owner: "rakib",
    type: "lost",
    daysAgo: 1,
    reportedAfter: 2,
    title: "White lab coat with name tag",
    description:
      "White chemistry lab coat with a name tag 'Rakib' on the pocket.",
    category: "other",
    location: "SAC 9th floor chemistry lab",
  },
];

interface SeedDecision {
  lost: string;
  found: string;
  /** Which owner decides. */
  by: "lost" | "found";
  decision: "confirmed" | "rejected";
  /** Hours after the later of the two reports. */
  after: number;
}

/** Correct pairs are confirmed; plausible-but-wrong ones rejected. Some stay pending. */
const SEED_DECISIONS: SeedDecision[] = [
  {
    lost: "phone-lost",
    found: "phone-found",
    by: "lost",
    decision: "confirmed",
    after: 20,
  },
  {
    lost: "wallet-lost",
    found: "wallet-found",
    by: "lost",
    decision: "confirmed",
    after: 6,
  },
  {
    lost: "keys-lost",
    found: "keys-found",
    by: "lost",
    decision: "confirmed",
    after: 10,
  },
  {
    lost: "calc-lost",
    found: "calc-found",
    by: "found",
    decision: "confirmed",
    after: 3,
  },
  {
    lost: "airpods-lost",
    found: "airpods-found",
    by: "lost",
    decision: "confirmed",
    after: 30,
  },
  {
    lost: "backpack-lost",
    found: "backpack-adidas-found",
    by: "lost",
    decision: "rejected",
    after: 5,
  },
  {
    lost: "backpack-lost",
    found: "backpack-nike-found",
    by: "lost",
    decision: "confirmed",
    after: 8,
  },
  {
    lost: "hoodie-lost",
    found: "jacket-found",
    by: "lost",
    decision: "rejected",
    after: 7,
  },
  {
    lost: "bottle-lost",
    found: "bottle-found",
    by: "lost",
    decision: "confirmed",
    after: 50,
  },
  {
    lost: "glasses-lost",
    found: "glasses-found",
    by: "found",
    decision: "confirmed",
    after: 26,
  },
  {
    lost: "idbus-lost",
    found: "idbus-found",
    by: "lost",
    decision: "confirmed",
    after: 4,
  },
  {
    lost: "notebook-lost",
    found: "notebook-found",
    by: "lost",
    decision: "confirmed",
    after: 12,
  },
  {
    lost: "headphones-lost",
    found: "pendrive-found",
    by: "lost",
    decision: "rejected",
    after: 2,
  },
];
// Left pending on purpose, for live demos: idgate (demo can confirm it), charger,
// clrs, hoodie ↔ hoodie-found, umbrella.

/**
 * Real photos for the sample reports: seed/photos/<item key>.jpg, sourced from
 * Wikimedia Commons under free licenses (authors and licenses in credits.json
 * beside them). A report without a file simply has no photo.
 */
const SEED_PHOTOS_DIR =
  process.env.SEED_PHOTOS_DIR ?? path.resolve(process.cwd(), "seed", "photos");

function seedPhoto(key: string): Buffer | null {
  const file = path.join(SEED_PHOTOS_DIR, `${key}.jpg`);
  try {
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  } catch {
    return null;
  }
}

/** Weak, old suggestions that were never acted on are rejected by their owner. */
const STALE_SCORE_BELOW = 45;
const STALE_AFTER_DAYS = 5;

export async function seedDatabase(): Promise<void> {
  if (process.env.SEED_DEMO_DATA?.trim().toLowerCase() === "false") return;
  if ((await countUsers()) > 0) return;

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  // The demo admin's password is published in the README, so it is created only
  // on a local database — never on a hosted one (Neon, Railway…), even when a
  // developer runs `npm run dev` against it.
  const withDemoAdmin =
    process.env.NODE_ENV !== "production" && isLocalDatabase();
  const adminHash = withDemoAdmin
    ? await bcrypt.hash(DEMO_ADMIN_PASSWORD, 10)
    : "";

  // Event times are placed before the transaction's own now(), which is what
  // lets "rows still stamped now()" mean "created by the step just run".
  const start = Date.now() - 60_000;
  const clamp = (ms: number) => new Date(Math.min(ms, start)).toISOString();
  const today = new Date(start);
  today.setUTCHours(0, 0, 0, 0);
  const dayOf = (daysAgo: number) => new Date(today.getTime() - daysAgo * DAY);

  const counts = await withTransaction(async () => {
    /** Stamps everything the last step created with the time it "happened". */
    const backdate = async (at: string) => {
      await execute(
        "UPDATE matches SET created_at = $1 WHERE created_at = now()",
        [at],
      );
      await execute(
        "UPDATE matches SET decided_at = $1 WHERE decided_at = now()",
        [at],
      );
      await execute(
        "UPDATE items SET updated_at = $1 WHERE updated_at = now()",
        [at],
      );
      await execute(
        "UPDATE notifications SET created_at = $1 WHERE created_at = now()",
        [at],
      );
    };

    // ── Accounts ────────────────────────────────────────────
    const users = {} as Record<StudentKey, UserRow>;
    const joins = (Object.keys(STUDENTS) as StudentKey[]).sort(
      (a, b) => STUDENTS[b].joinedDaysAgo - STUDENTS[a].joinedDaysAgo,
    );
    for (const key of joins) {
      const s = STUDENTS[key];
      const joined = clamp(dayOf(s.joinedDaysAgo).getTime() + 10 * HOUR);
      const row = await insertUser({
        email: s.email,
        fullName: s.name,
        passwordHash,
      });
      await execute(
        `UPDATE users SET created_at = $2, email_notifications = false,
                          last_login_at = now() - ($3 || ' hours')::interval
         WHERE id = $1`,
        [row.id, joined, String(Math.floor(Math.random() * 72) + 1)],
      );
      users[key] = row;
      await notify(row.id, {
        type: "welcome",
        title: "Welcome to NSU Lost & Found",
        body:
          "Report something you lost or found and we will check it against every open report. " +
          "You'll be notified here the moment a possible match turns up.",
        link: "/post-item",
      });
      await backdate(joined);
    }

    let adminId: string | null = null;
    if (withDemoAdmin) {
      const admin = await insertUser({
        email: DEMO_ADMIN_EMAIL,
        fullName: "Portal Admin",
        passwordHash: adminHash,
        role: "admin",
      });
      await execute(
        "UPDATE users SET created_at = $2, email_notifications = false WHERE id = $1",
        [admin.id, clamp(dayOf(45).getTime())],
      );
      adminId = admin.id;
    }

    // A suspended account, so the admin pages show one.
    const spammer = await insertUser({
      email: "fake.seller@northsouth.edu",
      fullName: "Fake Seller",
      passwordHash,
    });
    await execute(
      `UPDATE users SET status = 'suspended', email_notifications = false, created_at = $2
       WHERE id = $1`,
      [spammer.id, clamp(dayOf(12).getTime())],
    );

    // ── Timeline: reports and decisions, oldest first ───────
    const reportedAt = (item: SeedItem) =>
      dayOf(item.daysAgo).getTime() + (9 + item.reportedAfter) * HOUR;
    const byKey = new Map(SEED_ITEMS.map((item) => [item.key, item]));

    type Step =
      | { at: number; kind: "report"; item: SeedItem }
      | { at: number; kind: "decide"; decision: SeedDecision };
    const steps: Step[] = [
      ...SEED_ITEMS.map((item) => ({
        at: reportedAt(item),
        kind: "report" as const,
        item,
      })),
      ...SEED_DECISIONS.map((decision) => ({
        at:
          Math.max(
            reportedAt(byKey.get(decision.lost)!),
            reportedAt(byKey.get(decision.found)!),
          ) +
          decision.after * HOUR,
        kind: "decide" as const,
        decision,
      })),
    ].sort((a, b) => a.at - b.at);

    const itemIds = new Map<string, string>();

    for (const step of steps) {
      const at = clamp(step.at);

      if (step.kind === "report") {
        const { item } = step;
        const owner = users[item.owner];
        const row = await insertItem({
          type: item.type,
          title: item.title,
          description: item.description,
          category: item.category,
          location: item.location,
          date: dayOf(item.daysAgo).toISOString().slice(0, 10),
          contactEmail: owner.email,
          contactPhone: item.phone,
          reportedBy: owner.id,
          createdAt: at,
        });
        itemIds.set(item.key, row.id);
        const photo = seedPhoto(item.key);
        if (photo) {
          await replaceItemPhotos(row.id, [
            { mime: "image/jpeg", data: photo },
          ]);
          await execute(
            "UPDATE item_photos SET updated_at = $1 WHERE item_id = $2",
            [at, row.id],
          );
        }
        await runMatchesForItem(row.id);
        await backdate(at);
        continue;
      }

      const { decision } = step;
      const match = await queryOne<{ id: string; status: string }>(
        "SELECT id, status FROM matches WHERE lost_item_id = $1 AND found_item_id = $2",
        [itemIds.get(decision.lost), itemIds.get(decision.found)],
      );
      if (!match || match.status !== "pending") {
        console.warn(
          `🌱 Seed: no pending match for ${decision.lost} ↔ ${decision.found}`,
        );
        continue;
      }
      const decider =
        users[
          byKey.get(decision.by === "lost" ? decision.lost : decision.found)!
            .owner
        ];
      await decideMatchAsOwner(match.id, decider.id, decision.decision);
      await backdate(at);
      // Acting on a suggestion means the student had seen their notifications.
      await execute(
        `UPDATE notifications SET read_at = $2
         WHERE user_id = $1 AND read_at IS NULL AND created_at <= $2`,
        [decider.id, at],
      );
    }

    // ── Weak suggestions nobody wanted ──────────────────────
    const stale = await query<{
      id: string;
      created_at: string;
      lost_owner: string;
    }>(
      `SELECT m.id, m.created_at, li.reported_by AS lost_owner
       FROM matches m JOIN items li ON li.id = m.lost_item_id
       WHERE m.status = 'pending' AND m.score < $1
         AND m.created_at < now() - ($2 || ' days')::interval
       ORDER BY m.created_at`,
      [STALE_SCORE_BELOW, String(STALE_AFTER_DAYS)],
    );
    for (const row of stale) {
      await decideMatchAsOwner(row.id, row.lost_owner, "rejected");
      await backdate(clamp(Date.parse(row.created_at) + 20 * HOUR));
    }

    // ── Admin activity ──────────────────────────────────────
    if (adminId) {
      await logAdminAction({
        adminId,
        adminEmail: DEMO_ADMIN_EMAIL,
        action: "user.update",
        targetType: "user",
        targetId: spammer.id,
        summary: "fake.seller@northsouth.edu suspended",
        details: {
          reason: "Posted fake 'found phone' reports asking for payment",
        },
      });
      await execute(
        "UPDATE admin_actions SET created_at = $1 WHERE created_at = now()",
        [clamp(dayOf(11).getTime() + 3 * HOUR)],
      );
    }

    // Students have seen their older notifications; the last three days are new.
    await execute(
      `UPDATE notifications SET read_at = created_at + interval '3 hours'
       WHERE created_at < now() - interval '3 days'`,
    );

    const totals = await queryOne<{
      items: number;
      matches: number;
      confirmed: number;
    }>(
      `SELECT (SELECT COUNT(*)::int FROM items) AS items,
              (SELECT COUNT(*)::int FROM matches) AS matches,
              (SELECT COUNT(*)::int FROM matches WHERE status = 'confirmed') AS confirmed`,
    );
    return totals!;
  });

  console.log(
    `🌱 Seeded ${Object.keys(STUDENTS).length} students, ${counts.items} reports, ` +
      `${counts.matches} matches (${counts.confirmed} confirmed) — password ${DEMO_PASSWORD}` +
      (withDemoAdmin
        ? ` · demo admin ${DEMO_ADMIN_EMAIL} / ${DEMO_ADMIN_PASSWORD}`
        : ""),
  );
}
