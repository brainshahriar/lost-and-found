import { useState } from "react";
import type { ItemPhoto } from "@shared/api";
import { cn } from "@/lib/utils";

/** The report's photos: one large view plus thumbnails to switch between them. */
export default function PhotoGallery({
  photos,
  title,
}: {
  photos: ItemPhoto[];
  title: string;
}) {
  const [selected, setSelected] = useState(0);
  if (photos.length === 0) return null;

  const current = photos[Math.min(selected, photos.length - 1)];

  return (
    <div className="mb-5">
      <a
        href={current.url}
        target="_blank"
        rel="noreferrer"
        title="Open full size"
      >
        <img
          src={current.url}
          alt={`Photo ${selected + 1} of ${photos.length}: ${title}`}
          className="w-full max-h-[28rem] object-contain rounded-xl bg-gray-100 border border-gray-200"
        />
      </a>
      {photos.length > 1 && (
        <div className="flex gap-2 mt-2" role="group" aria-label="Photos">
          {photos.map((photo, index) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => setSelected(index)}
              aria-label={`Show photo ${index + 1}`}
              aria-pressed={index === selected}
              className={cn(
                "w-16 h-16 rounded-lg overflow-hidden border-2 transition",
                index === selected
                  ? "border-orange-500"
                  : "border-transparent opacity-70 hover:opacity-100",
              )}
            >
              <img
                src={photo.url}
                alt=""
                className="w-full h-full object-cover"
                loading="lazy"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
