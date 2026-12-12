import type { ItemRecord } from "../../shared/api";

/**
 * Link previews for shared reports.
 *
 * WhatsApp, Facebook and Messenger don't run JavaScript: they read Open Graph
 * <meta> tags from the raw HTML. The app is a single-page app, so the server
 * puts each report's title, description and cover photo into the HTML of
 * /item/:id before sending it. A pasted link then previews the item, photo
 * included. Contact details are never part of a preview.
 */

export interface ShareMeta {
  title: string;
  description: string;
  url: string;
  imageUrl?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function truncate(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

function formatDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** What a shared report says about itself. `baseUrl` has no trailing slash. */
export function itemShareMeta(item: ItemRecord, baseUrl: string): ShareMeta {
  const label = item.type === "lost" ? "Lost" : "Found";
  const recovered = item.status === "resolved" ? " (recovered)" : "";
  return {
    title: `${label}: ${item.title}${recovered}`,
    description:
      `${truncate(item.description, 160)} — ${item.location}, ${formatDay(item.date)}. ` +
      (item.type === "lost" ? "Seen it? " : "Is it yours? ") +
      "Reply on NSU Lost & Found.",
    url: `${baseUrl}/item/${item.id}`,
    imageUrl: item.photoUrl ? `${baseUrl}${item.photoUrl}` : undefined,
  };
}

/** Swaps the template's default title and preview tags for the report's own. */
export function injectShareMeta(html: string, meta: ShareMeta): string {
  const tags = [
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:site_name" content="NSU Lost &amp; Found" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.url)}" />`,
    ...(meta.imageUrl
      ? [
          `<meta property="og:image" content="${escapeHtml(meta.imageUrl)}" />`,
          `<meta property="og:image:alt" content="${escapeHtml(meta.title)}" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
        ]
      : [`<meta name="twitter:card" content="summary" />`]),
  ];

  return html
    .replace(
      /<title>[\s\S]*?<\/title>/,
      `<title>${escapeHtml(meta.title)} · NSU Lost &amp; Found</title>`,
    )
    .replace(/\s*<meta\b[^>]*\bdata-share-default\b[^>]*>/g, "")
    .replace("</head>", `    ${tags.join("\n    ")}\n  </head>`);
}

/**
 * The public address of the site, for absolute URLs in previews. APP_URL wins;
 * otherwise the request's own scheme and host (correct behind Railway/Render's
 * proxy because the app trusts one proxy hop).
 */
export function publicBaseUrl(req: {
  protocol: string;
  get(name: string): string | undefined;
}): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return `${req.protocol}://${req.get("host") ?? "localhost"}`;
}
