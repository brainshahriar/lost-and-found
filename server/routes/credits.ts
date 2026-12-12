import fs from "node:fs";
import path from "node:path";
import { RequestHandler } from "express";
import type { PhotoCredit } from "../../shared/api";

/**
 * GET /api/credits — authors and licenses of the sample photos.
 *
 * The demo reports use photos from Wikimedia Commons under CC0 / public domain
 * / CC BY / CC BY-SA. The BY licenses require visible credit wherever the
 * photos are shown, so the public /credits page lists every one.
 */
const PHOTOS_DIR =
  process.env.SEED_PHOTOS_DIR ?? path.resolve(process.cwd(), "seed", "photos");
const CREDIT_FILES = ["credits.json", "credits-lost.json"];

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

let cache: PhotoCredit[] | null = null;

function loadCredits(): PhotoCredit[] {
  if (cache) return cache;
  const credits: PhotoCredit[] = [];
  for (const file of CREDIT_FILES) {
    try {
      const list = JSON.parse(
        fs.readFileSync(path.join(PHOTOS_DIR, file), "utf8"),
      );
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        credits.push({
          title: text(entry?.title),
          author: text(entry?.author) || "Unknown author",
          license: text(entry?.license) || "See source",
          licenseUrl: text(entry?.licenseUrl),
          sourceUrl: text(entry?.sourceUrl),
        });
      }
    } catch {
      // A missing or unreadable file just means no credits from it.
    }
  }
  cache = credits;
  return credits;
}

export const handleCredits: RequestHandler = (_req, res) => {
  res.status(200).json({ photos: loadCredits() });
};
