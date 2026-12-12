import { MAX_PHOTO_BYTES } from "../../shared/api";

/**
 * Validates an uploaded photo sent as a data URL.
 *
 * The declared type is not trusted on its own: the first bytes must also match
 * a real JPEG, PNG or WebP signature, so a renamed script or HTML file can never
 * be stored and later served back as an "image".
 */

export type PhotoMime = "image/jpeg" | "image/png" | "image/webp";

export interface ParsedPhoto {
  mime: PhotoMime;
  data: Buffer;
}

function sniff(data: Buffer): PhotoMime | null {
  if (
    data.length >= 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    data.length >= 8 &&
    data
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function parsePhotoDataUrl(
  value: unknown,
): ParsedPhoto | { error: string } {
  if (typeof value !== "string") return { error: "photo must be a data URL" };

  const match =
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!match) return { error: "Photo must be a JPEG, PNG or WebP image" };

  const data = Buffer.from(match[2], "base64");
  if (data.length === 0) return { error: "The photo is empty" };
  if (data.length > MAX_PHOTO_BYTES) {
    return {
      error: `The photo is too large (max ${MAX_PHOTO_BYTES / 1024 / 1024} MB)`,
    };
  }

  const actual = sniff(data);
  if (!actual || actual !== match[1])
    return { error: "That file is not a valid image" };

  return { mime: actual, data };
}
