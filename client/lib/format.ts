/** Small display helpers shared across pages. */

/** "2026-08-14" → "14 Aug 2026" */
export function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** An ISO timestamp as a short relative age: "just now", "3h ago", "2d ago". */
export function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";

  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  return formatDate(iso);
}

/** Tailwind classes for a match score badge — stronger scores read greener. */
export function scoreTone(score: number): string {
  if (score >= 70) return "bg-green-100 text-green-700 border-green-200";
  if (score >= 45) return "bg-amber-100 text-amber-700 border-amber-200";
  return "bg-gray-100 text-gray-600 border-gray-200";
}

/**
 * A glyph per category, so a wall of cards is scannable at a glance instead of
 * being a uniform block of text. Keyed to the ITEM_CATEGORIES values in
 * shared/api.ts; anything unmapped falls back to the generic box.
 */
const CATEGORY_ICONS: Record<string, string> = {
  electronics: "💻",
  books: "📚",
  "id-card": "🪪",
  wallet: "👛",
  keys: "🔑",
  clothing: "👕",
  accessories: "🎒",
  other: "📦",
};

export function categoryIcon(category: string): string {
  return CATEGORY_ICONS[category] ?? "📦";
}
