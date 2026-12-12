import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Mail,
  MapPin,
  Phone,
  User,
} from "lucide-react";
import type { ItemRecord } from "@shared/api";
import { categoryLabel } from "@shared/api";
import { categoryIcon, formatDate, formatRelative } from "@/lib/format";

interface ItemCardProps {
  item: ItemRecord;
  /** Buttons rendered in a footer strip — used on the dashboard for owner actions. */
  actions?: ReactNode;
}

/**
 * Single report card, shared by the public feed, the dashboard and search
 * results so all three stay visually identical.
 *
 * A coloured top edge encodes lost vs found before any text is read, and the
 * title is a link through to the full report.
 */
export default function ItemCard({ item, actions }: ItemCardProps) {
  const isLost = item.type === "lost";
  const isResolved = item.status === "resolved";

  return (
    <div
      className={`group relative bg-white rounded-2xl shadow-sm hover:shadow-xl border overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-1 ${
        isResolved
          ? "border-green-200"
          : "border-gray-200 hover:border-orange-200"
      }`}
    >
      {/* Colour-coded top edge: red for lost, green for found, solid green once recovered. */}
      <div
        className={`h-1.5 w-full ${
          isResolved
            ? "bg-green-500"
            : isLost
              ? "bg-gradient-to-r from-red-400 to-red-500"
              : "bg-gradient-to-r from-green-400 to-emerald-500"
        }`}
      />

      {/* Every card has an image area, so the feed reads as a grid of items:
          the cover photo, or a category placeholder when there is none. */}
      <Link
        to={`/item/${item.id}`}
        className="block bg-gray-100"
        tabIndex={-1}
        aria-hidden="true"
      >
        {item.photoUrl ? (
          <span className="relative block">
            <img
              src={item.photoUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className={`w-full aspect-[4/3] object-cover ${isResolved ? "opacity-80" : ""}`}
            />
            {item.photos.length > 1 && (
              <span className="absolute bottom-2 right-2 rounded-full bg-black/60 text-white text-xs font-medium px-2 py-0.5">
                {item.photos.length} photos
              </span>
            )}
          </span>
        ) : (
          <span
            className={`flex flex-col items-center justify-center gap-1 w-full aspect-[4/3] ${
              isLost
                ? "bg-gradient-to-br from-red-50 to-orange-50"
                : "bg-gradient-to-br from-green-50 to-emerald-50"
            }`}
          >
            <span className="text-5xl" aria-hidden="true">
              {categoryIcon(item.category)}
            </span>
            <span className="text-xs text-gray-400">No photo yet</span>
          </span>
        )}
      </Link>

      <div className="p-6 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3 mb-4">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
              isLost ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"
            }`}
          >
            {isLost ? (
              <AlertTriangle className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {isLost ? "Lost" : "Found"}
          </span>

          <div className="flex items-center gap-2 flex-shrink-0">
            {isResolved && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-600 text-white">
                <CheckCircle2 className="w-3 h-3" />
                Recovered
              </span>
            )}
            <span
              className="inline-flex items-center gap-1.5 text-xs text-gray-500 bg-gray-50 border border-gray-100 px-2 py-1 rounded-full"
              title={categoryLabel(item.category)}
            >
              <span aria-hidden="true">{categoryIcon(item.category)}</span>
              {categoryLabel(item.category)}
            </span>
          </div>
        </div>

        <Link to={`/item/${item.id}`} className="group/title block mb-2">
          <h4 className="text-lg font-bold text-gray-900 group-hover/title:text-orange-600 transition-colors inline-flex items-start gap-1">
            <span className="line-clamp-2">{item.title}</span>
            <ArrowUpRight className="w-4 h-4 mt-1 flex-shrink-0 opacity-0 group-hover:opacity-100 text-orange-500 transition-opacity" />
          </h4>
        </Link>

        <p className="text-sm text-gray-600 mb-4 line-clamp-2">
          {item.description}
        </p>

        <div className="space-y-2 text-sm text-gray-500 mt-auto">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-gray-400 flex-shrink-0" />
            <span className="truncate">{item.location}</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-gray-400 flex-shrink-0" />
            {formatDate(item.date)}
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <User className="w-4 h-4 text-gray-400 flex-shrink-0" />
            <span className="truncate">{item.reportedByName}</span>
            <span className="text-xs text-gray-300 flex-shrink-0">
              · {formatRelative(item.createdAt)}
            </span>
          </div>
        </div>

        {/* Contact details only arrive from the API for signed-in requests. */}
        {(item.contactEmail || item.contactPhone) && (
          <div className="mt-4 pt-4 border-t border-gray-100 space-y-2 text-sm">
            {item.contactEmail && (
              <a
                href={`mailto:${item.contactEmail}`}
                className="flex items-center gap-2 text-orange-600 hover:text-orange-700 font-medium"
              >
                <Mail className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">{item.contactEmail}</span>
              </a>
            )}
            {item.contactPhone && (
              <div className="flex items-center gap-2 text-gray-600">
                <Phone className="w-4 h-4 text-gray-400 flex-shrink-0" />
                {item.contactPhone}
              </div>
            )}
          </div>
        )}

        {actions && (
          <div className="mt-4 pt-4 border-t border-gray-100 flex gap-2">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
