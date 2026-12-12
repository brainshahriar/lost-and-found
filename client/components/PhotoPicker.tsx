import { useState } from "react";
import { ImagePlus, Loader2, Star, X } from "lucide-react";
import { MAX_PHOTOS } from "@shared/api";
import { resizeImageFile } from "@/lib/photo";
import { cn } from "@/lib/utils";

/**
 * A photo on the report form: either one the report already has (`id` set,
 * `src` is its URL) or one just chosen (`src` is a resized data URL).
 */
export interface PhotoSlot {
  key: string;
  id?: string;
  src: string;
}

/** What the API expects: kept photos by id, new ones as data URLs, cover first. */
export function photosForRequest(slots: PhotoSlot[]): string[] {
  return slots.map((slot) => slot.id ?? slot.src);
}

let nextKey = 0;

/**
 * Up to MAX_PHOTOS photos. The first is the cover — shown on cards and in share
 * previews — and any other can be promoted to it. Images are shrunk in the
 * browser before upload (client/lib/photo.ts).
 */
export default function PhotoPicker({
  photos,
  onChange,
  onError,
}: {
  photos: PhotoSlot[];
  onChange: (photos: PhotoSlot[]) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const room = MAX_PHOTOS - photos.length;

  const add = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const chosen = Array.from(files).slice(0, room);
    if (files.length > room) {
      onError(
        `You can add up to ${MAX_PHOTOS} photos — only the first ${room} were added`,
      );
    }

    setBusy(true);
    const added: PhotoSlot[] = [];
    for (const file of chosen) {
      try {
        added.push({
          key: `new-${nextKey++}`,
          src: await resizeImageFile(file),
        });
      } catch (error) {
        onError(
          error instanceof Error ? error.message : "Could not use that image",
        );
      }
    }
    setBusy(false);
    if (added.length) onChange([...photos, ...added]);
  };

  const remove = (key: string) =>
    onChange(photos.filter((photo) => photo.key !== key));

  const makeCover = (key: string) => {
    const photo = photos.find((p) => p.key === key);
    if (photo) onChange([photo, ...photos.filter((p) => p.key !== key)]);
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {photos.map((photo, index) => (
        <div
          key={photo.key}
          className={cn(
            "relative aspect-square rounded-lg overflow-hidden border bg-gray-100",
            index === 0
              ? "border-orange-400 ring-2 ring-orange-200"
              : "border-gray-200",
          )}
        >
          <img
            src={photo.src}
            alt={`Photo ${index + 1}`}
            className="w-full h-full object-cover"
          />
          <button
            type="button"
            onClick={() => remove(photo.key)}
            className="absolute top-1.5 right-1.5 bg-white/90 hover:bg-white rounded-full p-1 shadow border border-gray-200"
            aria-label={`Remove photo ${index + 1}`}
          >
            <X className="w-3.5 h-3.5 text-gray-700" />
          </button>
          {index === 0 ? (
            <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-orange-600 text-white text-[0.7rem] font-semibold px-2 py-0.5">
              <Star className="w-3 h-3" />
              Cover
            </span>
          ) : (
            <button
              type="button"
              onClick={() => makeCover(photo.key)}
              className="absolute bottom-1.5 left-1.5 rounded-full bg-white/90 hover:bg-white text-gray-800 text-[0.7rem] font-medium px-2 py-0.5 shadow border border-gray-200"
            >
              Make cover
            </button>
          )}
        </div>
      ))}

      {room > 0 && (
        <label
          className={cn(
            "aspect-square flex flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-gray-300 text-center text-xs text-gray-500 transition",
            busy
              ? "cursor-wait"
              : "cursor-pointer hover:border-orange-400 hover:bg-orange-50/40",
          )}
        >
          {busy ? (
            <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
          ) : (
            <ImagePlus className="w-6 h-6 text-gray-400" />
          )}
          <span className="px-2">
            {busy
              ? "Preparing…"
              : photos.length === 0
                ? "Add photos"
                : "Add more"}
          </span>
          <span className="text-[0.7rem] text-gray-400">
            {photos.length}/{MAX_PHOTOS}
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              void add(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}
