/**
 * Shared code between client and server
 * Useful to share types between client and server
 * and/or small pure JS functions that can be used on both client and server
 */

// ─── Auth & User Types ───────────────────────────────────────

/** How the account was originally created. Both methods can end up usable. */
export type AuthProvider = "password" | "google";

/** Admins can open the backend dashboard at /admin; everyone else is a student. */
export type UserRole = "student" | "admin";

/** A suspended account cannot sign in or use the API until an admin reactivates it. */
export type AccountStatus = "active" | "suspended";

export interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
  role: UserRole;
  /** Original signup method — informational, shown on the dashboard. */
  authProvider: AuthProvider;
  /** Google profile picture, when the account is linked to Google. */
  avatarUrl?: string;
  /** True when this account can sign in with Google. */
  hasGoogle: boolean;
  /** True when this account can sign in with an email + password. */
  hasPassword: boolean;
  /** Whether notifications are also sent by email (when the server has email set up). */
  emailNotifications: boolean;
}

/** Body for PATCH /api/auth/me. */
export interface UpdateProfileRequest {
  fullName?: string;
  emailNotifications?: boolean;
}

/** Body for POST /api/auth/password. currentPassword is not needed to set a first password. */
export interface ChangePasswordRequest {
  currentPassword?: string;
  newPassword: string;
}

/** GET /api/config — public server capabilities the client adapts to. */
export interface PublicConfig {
  emailNotifications: boolean;
}

// ─── Notifications ───────────────────────────────────────────

export type NotificationType =
  | "welcome"
  | "match_found"
  | "match_confirmed"
  | "match_rejected"
  | "match_closed"
  | "report_moderated"
  | "account";

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  /** In-app path to open, e.g. /item/…; null when there is nothing to open. */
  link: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationsResponse {
  rows: NotificationRecord[];
  total: number;
  unread: number;
  page: number;
  pageSize: number;
}

export interface AuthResponse {
  token: string;
  user: UserRecord;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  fullName: string;
}

/** Body for POST /api/auth/google — the ID token issued by Google Identity Services. */
export interface GoogleAuthRequest {
  credential: string;
}

/**
 * Requires a local part, an "@", a domain, and a dot-separated TLD of at least
 * two letters. Deliberately stricter than `email.includes("@")`: it rejects
 * "student@nsu" and "a@b", which look plausible but can never receive mail —
 * and mail is the only way a finder reaches an owner in this app.
 *
 * Not the full RFC 5322 grammar. That accepts addresses no student will ever
 * type and is famously unreadable; this covers real-world addresses instead.
 */
const EMAIL_PATTERN =
  /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

/**
 * Consumer domains hosted by Google, where signing in with Google *proves* the
 * person owns the mailbox.
 *
 * Password registration is refused for these so nobody can claim an address they
 * do not control — "sdd@gmail.com" is syntactically perfect and gmail.com really
 * does accept mail, so this OAuth round trip is the only cheap way to tell a real
 * mailbox from an invented one.
 *
 * Google Workspace domains (a university's own Google-hosted mail) cannot be
 * detected from the address alone, so those still get a password account.
 */
const GOOGLE_HOSTED_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

export function emailDomain(email: string): string {
  const at = email.indexOf("@");
  return at === -1
    ? ""
    : email
        .slice(at + 1)
        .trim()
        .toLowerCase();
}

/** True when this address must be registered through Google rather than a password. */
export function requiresGoogleSignIn(email: string): boolean {
  return GOOGLE_HOSTED_DOMAINS.has(emailDomain(email));
}

/** Message shown when a Gmail address is typed into the password form. */
export const GOOGLE_REQUIRED_MESSAGE =
  "Gmail addresses must be registered with the Google button above, which verifies you own the account.";

/** Shared by the client forms and the API so both reject exactly the same inputs. */
export function isValidEmail(email: string): boolean {
  const value = email.trim();

  // Length caps from RFC 5321: 254 for the address, 64 for the local part.
  if (value.length === 0 || value.length > 254) return false;
  // ".." is invalid anywhere outside a quoted local part, which we don't allow.
  if (value.includes("..")) return false;

  const local = value.slice(0, value.indexOf("@"));
  if (local.length > 64) return false;
  if (local.startsWith(".") || local.endsWith(".")) return false;

  return EMAIL_PATTERN.test(value);
}

export interface ApiError {
  error: string;
}

// ─── Lost & Found Types ─────────────────────────────────────

export type ItemType = "lost" | "found";

/**
 * "lost"/"found" mirror the report type while the item is still open.
 * "resolved" is set automatically when a match is confirmed.
 */
export type ItemStatus = "lost" | "found" | "resolved";

/**
 * Single source of truth for categories — the <select> on the report form and
 * the CHECK constraint in the database are both built from this list.
 */
export const ITEM_CATEGORIES = [
  { value: "electronics", label: "Electronics" },
  { value: "books", label: "Books" },
  { value: "id-card", label: "ID Card" },
  { value: "wallet", label: "Wallet" },
  { value: "keys", label: "Keys" },
  { value: "clothing", label: "Clothing" },
  { value: "accessories", label: "Accessories" },
  { value: "other", label: "Other" },
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number]["value"];

export function categoryLabel(value: string): string {
  return ITEM_CATEGORIES.find((c) => c.value === value)?.label ?? "Other";
}

export function isItemCategory(value: string): value is ItemCategory {
  return ITEM_CATEGORIES.some((c) => c.value === value);
}

export interface ItemRecord {
  id: string;
  type: ItemType;
  status: ItemStatus;
  title: string;
  description: string;
  category: ItemCategory;
  location: string;
  date: string; // YYYY-MM-DD — when it was lost/found
  reportedBy: string; // userId
  reportedByName: string;
  createdAt: string;
  updatedAt: string;
  /** Only present for signed-in requests — guests never receive contact details. */
  contactEmail?: string;
  contactPhone?: string;
  /** The cover photo (the first of `photos`), when there is one. */
  photoUrl?: string;
  /** Every photo, cover first. Each URL is permanent, so browsers cache it. */
  photos: ItemPhoto[];
}

export interface ItemPhoto {
  id: string;
  url: string;
}

/** Attribution for one sample photo (GET /api/credits). */
export interface PhotoCredit {
  title: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}

/** Largest photo the server stores, after the browser has resized it. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** Photos per report. */
export const MAX_PHOTOS = 4;

export interface CreateItemRequest {
  type: ItemType;
  title: string;
  description: string;
  category: ItemCategory;
  location: string;
  date: string;
  contactPhone?: string;
  /** Up to MAX_PHOTOS photos as data URLs (data:image/jpeg;base64,…), cover first. */
  photos?: string[];
  /** Single-photo form, still accepted. */
  photo?: string;
}

export interface ItemsResponse {
  items: ItemRecord[];
  total: number;
}

export interface ItemResponse {
  item: ItemRecord;
}

/** Response for POST /api/items — reporting an item runs the matcher immediately. */
export interface CreateItemResponse {
  item: ItemRecord;
  matches: MatchRecord[];
}

/** Body for PUT /api/items/:id — every field except type/status is editable. */
export interface UpdateItemRequest {
  title: string;
  description: string;
  category: ItemCategory;
  location: string;
  date: string;
  contactPhone?: string;
  /**
   * The report's complete photo list after the edit, cover first. Each entry is
   * either the id of a photo it already has (kept, possibly moved) or a data URL
   * (added). Photos left out are deleted. Omit to leave the photos unchanged.
   */
  photos?: string[];
  /** Single-photo form, still accepted: replaces all photos with this one. */
  photo?: string;
  /** True to delete every photo. */
  removePhoto?: boolean;
}

/** Response for PUT /api/items/:id — an edit re-runs the matcher, same as creating. */
export interface UpdateItemResponse {
  item: ItemRecord;
  matches: MatchRecord[];
}

export interface ItemStats {
  total: number;
  lost: number;
  found: number;
  resolved: number;
}

export interface ItemSearchParams {
  q?: string;
  type?: ItemType;
  category?: ItemCategory;
  status?: ItemStatus;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

// ─── Match Types ─────────────────────────────────────────────

export type MatchStatus = "pending" | "confirmed" | "rejected";

export interface MatchRecord {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostItemTitle: string;
  foundItemTitle: string;
  lostItemOwner: string;
  foundItemOwner: string;
  score: number; // 0-100
  reasons: string[];
  status: MatchStatus;
  createdAt: string;
  /**
   * Email of the *other* party, revealed only once the match is confirmed.
   * This is how an owner and a finder actually reach each other.
   */
  counterpartEmail?: string;
}

export interface MatchesResponse {
  matches: MatchRecord[];
}

export interface MatchResponse {
  match: MatchRecord;
}

export interface RunMatchesResponse {
  matches: MatchRecord[];
  message: string;
}

export interface UpdateMatchRequest {
  status: "confirmed" | "rejected";
}

// ─── Admin dashboard ─────────────────────────────────────────

/** One page of an admin table. */
export interface Paginated<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DailyReportCount {
  day: string; // YYYY-MM-DD
  lost: number;
  found: number;
}

export interface CategoryBreakdown {
  category: ItemCategory;
  lost: number;
  found: number;
  resolved: number;
}

/** Match scores grouped into ten-point bands, split by how each match was decided. */
export interface ScoreBand {
  band: string; // e.g. "40–49"
  pending: number;
  confirmed: number;
  rejected: number;
}

export interface AdminOverview {
  users: {
    total: number;
    admins: number;
    suspended: number;
    googleLinked: number;
    newLast7Days: number;
  };
  items: ItemStats & {
    newLast7Days: number;
    /** resolved ÷ total, as a whole percentage. */
    recoveryRate: number;
  };
  matches: {
    total: number;
    pending: number;
    confirmed: number;
    rejected: number;
    /** Mean score of confirmed matches; null until one exists. */
    avgConfirmedScore: number | null;
    avgRejectedScore: number | null;
    /** Mean hours from the lost report being filed to its match being confirmed. */
    avgHoursToRecovery: number | null;
  };
  dailyReports: DailyReportCount[];
  categories: CategoryBreakdown[];
  scoreBands: ScoreBand[];
  matchThreshold: number;
  database: { engine: string; sizeBytes: number };
  recentActions: AdminActionRecord[];
}

export interface AdminUserRecord extends UserRecord {
  status: AccountStatus;
  lastLoginAt: string | null;
  reportCount: number;
  openReportCount: number;
  resolvedReportCount: number;
}

export interface AdminItemRecord extends ItemRecord {
  reporterEmail: string;
  matchCount: number;
}

/**
 * Who closed a match: a report owner, an admin override, or the system (another
 * match for the same item was confirmed first). Null while pending.
 */
export type DecisionSource = "owner" | "admin" | "system";

export interface AdminMatchRecord extends MatchRecord {
  lostItemStatus: ItemStatus;
  foundItemStatus: ItemStatus;
  lostOwnerEmail: string;
  foundOwnerEmail: string;
  decidedAt: string | null;
  decidedByName: string | null;
  decisionSource: DecisionSource | null;
}

export type AdminTargetType = "user" | "item" | "match" | "system";

export interface AdminActionRecord {
  id: string;
  adminEmail: string;
  action: string;
  targetType: AdminTargetType;
  targetId: string | null;
  summary: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminUpdateUserRequest {
  role?: UserRole;
  status?: AccountStatus;
}

/** "open" puts a report back in the feed (status = its type); "resolved" closes it. */
export interface AdminUpdateItemRequest {
  status: "open" | "resolved";
}

export interface AdminUpdateMatchRequest {
  status: MatchStatus;
}

export interface AdminRerunResponse {
  scannedItems: number;
  createdMatches: number;
}
