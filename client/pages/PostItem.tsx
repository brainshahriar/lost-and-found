import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useItems } from "@/context/ItemsContext";
import {
  ITEM_CATEGORIES,
  type ItemCategory,
  type ItemRecord,
  type ItemType,
  type MatchRecord,
} from "@shared/api";
import { apiRequest } from "@/lib/api";
import { scoreTone } from "@/lib/format";
import { resizeImageFile } from "@/lib/photo";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Loader2,
  LogOut,
  MapPin,
  Package,
  ImagePlus,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import SiteHeader from "@/components/SiteHeader";

export default function PostItem() {
  const { isAuthenticated, currentUser, logout, authLoading, token } =
    useAuth();
  const { createItem, updateItem } = useItems();
  const navigate = useNavigate();
  // Present on /post-item/:id, absent on /post-item - the one flag that
  // switches this page between creating and editing a report.
  const { id: editId } = useParams<{ id: string }>();
  const isEditing = Boolean(editId);

  const [type, setType] = useState<ItemType>("lost");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ItemCategory | "">("");
  const [location, setLocation] = useState("");
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  // A newly chosen photo (resized data URL), the report's current photo when
  // editing, and whether the owner asked to remove it.
  const [photo, setPhoto] = useState<string | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{
    type: ItemType;
    matches: MatchRecord[];
  } | null>(null);
  const [loadingItem, setLoadingItem] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/login");
    }
  }, [authLoading, isAuthenticated, navigate]);
  // In edit mode, pull the existing report and pre-fill the form from it.
  const loadForEdit = useCallback(async () => {
    if (!editId || !token) return;

    setLoadingItem(true);
    setLoadError(null);

    const result = await apiRequest<{ item: ItemRecord }>(
      `/api/items/${editId}`,
      { token },
    );

    if (!result.ok || !result.data) {
      setLoadError(result.error ?? "Could not load that report");
      setLoadingItem(false);
      return;
    }

    const item = result.data.item;

    // The API refuses the edit anyway; catching it here saves a pointless
    // round trip and explains the problem before anything is typed.
    if (currentUser && item.reportedBy !== currentUser.id) {
      setLoadError("You can only edit your own reports");
      setLoadingItem(false);
      return;
    }
    if (item.status === "resolved") {
      setLoadError(
        "This report is already resolved and can no longer be edited",
      );
      setLoadingItem(false);
      return;
    }

    setType(item.type);
    setTitle(item.title);
    setCategory(item.category);
    setLocation(item.location);
    setDate(item.date);
    setDescription(item.description);
    setContactPhone(item.contactPhone ?? "");
    setExistingPhotoUrl(item.photoUrl ?? null);
    setLoadingItem(false);
  }, [editId, token, currentUser]);

  useEffect(() => {
    void loadForEdit();
  }, [loadForEdit]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-600" />
      </div>
    );
  }

  if (!isAuthenticated || !currentUser) {
    return null;
  }

  // Nothing can be lost or found in the future.
  const today = new Date().toISOString().slice(0, 10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!title.trim()) return setError("Please provide a title for your item");
    if (!category) return setError("Please select a category");
    if (!location.trim()) return setError("Please provide a location");
    if (!date) return setError("Please select a date");
    if (date > today) return setError("The date cannot be in the future");
    if (!description.trim()) return setError("Please provide a description");

    setIsSubmitting(true);
    setResult(null);

    const fields = {
      title: title.trim(),
      category,
      location: location.trim(),
      date,
      description: description.trim(),
      contactPhone: contactPhone.trim() || undefined,
      photo: photo ?? undefined,
    };

    // Editing keeps the original lost/found type; only a new report picks it.
    const response =
      isEditing && editId
        ? await updateItem(editId, {
            ...fields,
            removePhoto: removePhoto && !photo,
          })
        : await createItem({ type, ...fields });

    setIsSubmitting(false);

    if (!response.ok) {
      setError(
        response.error ??
          (isEditing
            ? "Could not save your changes"
            : "Could not submit your report"),
      );
      return;
    }

    // An edit returns to the report so the change is visible immediately;
    // a new report stays put and shows its matches inline.
    if (isEditing && editId) {
      navigate(`/item/${editId}`);
      return;
    }

    setResult({ type, matches: response.matches ?? [] });

    // Reset the form so another report can be filed straight away.
    setTitle("");
    setCategory("");
    setLocation("");
    setDate("");
    setDescription("");
    setContactPhone("");
    setPhoto(null);
  };

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    setPhotoBusy(true);
    try {
      setPhoto(await resizeImageFile(file));
      setRemovePhoto(false);
    } catch (photoError) {
      setError(
        photoError instanceof Error
          ? photoError.message
          : "Could not use that image",
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const shownPhoto = photo ?? (removePhoto ? null : existingPhotoUrl);

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50">
      <SiteHeader />

      {/* Post Item Form */}
      <div className="max-w-2xl mx-auto px-6 py-12">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>

        <div className="bg-white rounded-2xl shadow-xl p-8 border border-gray-200">
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-gray-900">
              {isEditing ? "Edit Your Report" : "Report an Item"}
            </h2>
            <p className="text-gray-600 text-sm mt-1">
              {isEditing
                ? "Update the details - we will re-check for matches when you save"
                : "Report a lost or found item on campus"}
            </p>
          </div>

          {loadingItem && (
            <div className="flex items-center gap-3 text-sm text-gray-500 mb-6">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading your report...
            </div>
          )}

          {loadError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <p className="text-sm text-red-700">{loadError}</p>
              <Link to="/dashboard">
                <Button variant="outline" size="sm" className="mt-3">
                  Back to Dashboard
                </Button>
              </Link>
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          {/* The matcher runs the moment a report is saved, so results appear here. */}
          {result && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
                <p className="text-sm text-green-800 font-medium">
                  Your {result.type} report has been saved.
                </p>
              </div>

              {result.matches.length > 0 ? (
                <div className="mt-4 pt-4 border-t border-green-200">
                  <p className="text-sm font-semibold text-green-900 flex items-center gap-2 mb-3">
                    <Sparkles className="w-4 h-4" />
                    {result.matches.length} potential match
                    {result.matches.length === 1 ? "" : "es"} found
                  </p>
                  <div className="space-y-2">
                    {result.matches.map((match) => (
                      <div
                        key={match.id}
                        className="bg-white rounded-lg border border-green-200 p-3 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">
                            {result.type === "lost"
                              ? match.foundItemTitle
                              : match.lostItemTitle}
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {match.reasons.slice(0, 2).join(" · ")}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-bold px-2 py-1 rounded-full border flex-shrink-0 ${scoreTone(match.score)}`}
                        >
                          {match.score}%
                        </span>
                      </div>
                    ))}
                  </div>
                  <Link to="/dashboard">
                    <Button
                      size="sm"
                      className="mt-4 bg-green-600 hover:bg-green-700 text-white"
                    >
                      Review matches on your dashboard
                    </Button>
                  </Link>
                </div>
              ) : (
                <p className="text-sm text-green-700 mt-3 pt-3 border-t border-green-200">
                  No matches yet — we'll keep comparing your report against new
                  items automatically.
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Report Type */}
            <div>
              <label className="block text-sm font-medium text-gray-900 mb-2">
                Report Type
              </label>
              <div className="grid grid-cols-2 gap-4">
                <button
                  type="button"
                  disabled={isEditing}
                  onClick={() => setType("lost")}
                  className={`p-4 rounded-xl border-2 transition flex items-center gap-3 ${
                    type === "lost"
                      ? "border-red-500 bg-red-50"
                      : "border-gray-200 hover:border-gray-300"
                  } ${isEditing ? "opacity-60 cursor-not-allowed" : ""}`}
                >
                  <AlertTriangle
                    className={`w-5 h-5 ${type === "lost" ? "text-red-500" : "text-gray-400"}`}
                  />
                  <div className="text-left">
                    <p className="font-semibold text-gray-900">Lost Item</p>
                    <p className="text-xs text-gray-500">I lost something</p>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={isEditing}
                  onClick={() => setType("found")}
                  className={`p-4 rounded-xl border-2 transition flex items-center gap-3 ${
                    type === "found"
                      ? "border-green-500 bg-green-50"
                      : "border-gray-200 hover:border-gray-300"
                  } ${isEditing ? "opacity-60 cursor-not-allowed" : ""}`}
                >
                  <CheckCircle2
                    className={`w-5 h-5 ${type === "found" ? "text-green-500" : "text-gray-400"}`}
                  />
                  <div className="text-left">
                    <p className="font-semibold text-gray-900">Found Item</p>
                    <p className="text-xs text-gray-500">I found something</p>
                  </div>
                </button>
              </div>
              {isEditing && (
                <p className="text-xs text-gray-500 mt-2">
                  A report cannot switch between lost and found - delete it and
                  file a new one instead.
                </p>
              )}
            </div>

            {/* Title */}
            <div>
              <label
                htmlFor="title"
                className="block text-sm font-medium text-gray-900 mb-2"
              >
                Item Title
              </label>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  type === "lost"
                    ? "e.g. Black wallet with ID card"
                    : "e.g. Blue backpack found in library"
                }
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition"
                required
              />
            </div>

            {/* Category */}
            <div>
              <label
                htmlFor="category"
                className="block text-sm font-medium text-gray-900 mb-2"
              >
                Category
              </label>
              <div className="relative">
                <Tag className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
                <select
                  id="category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition bg-white"
                  required
                >
                  <option value="">Select a category</option>
                  {ITEM_CATEGORIES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                Category is the strongest matching signal — pick the closest
                one.
              </p>
            </div>

            {/* Location & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="location"
                  className="block text-sm font-medium text-gray-900 mb-2"
                >
                  Location
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
                  <input
                    id="location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Library 3rd floor"
                    className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition"
                    required
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="date"
                  className="block text-sm font-medium text-gray-900 mb-2"
                >
                  Date
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
                  <input
                    id="date"
                    type="date"
                    value={date}
                    max={today}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition"
                    required
                  />
                </div>
              </div>
            </div>

            {/* Description */}
            <div>
              <label
                htmlFor="description"
                className="block text-sm font-medium text-gray-900 mb-2"
              >
                Description
              </label>
              <textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Provide details about the item - color, brand, distinguishing features, etc."
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition min-h-[120px]"
                required
              />
            </div>

            {/* Photo */}
            <div>
              <p className="block text-sm font-medium text-gray-900 mb-2">
                Photo{" "}
                <span className="text-gray-400">
                  (optional, but it helps a lot)
                </span>
              </p>
              {shownPhoto ? (
                <div className="relative">
                  <img
                    src={shownPhoto}
                    alt="Selected photo"
                    className="w-full max-h-72 object-contain rounded-lg bg-gray-100 border border-gray-200"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      setRemovePhoto(true);
                    }}
                    className="absolute top-2 right-2 bg-white/90 hover:bg-white rounded-full p-1.5 shadow border border-gray-200"
                    aria-label="Remove photo"
                  >
                    <X className="w-4 h-4 text-gray-700" />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="photo"
                  className="flex flex-col items-center justify-center gap-2 w-full rounded-lg border-2 border-dashed border-gray-300 hover:border-orange-400 hover:bg-orange-50/40 transition cursor-pointer py-8 text-sm text-gray-500"
                >
                  {photoBusy ? (
                    <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
                  ) : (
                    <ImagePlus className="w-6 h-6 text-gray-400" />
                  )}
                  {photoBusy ? "Preparing photo…" : "Add a photo of the item"}
                </label>
              )}
              <input
                id="photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  void choosePhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <p className="text-xs text-gray-500 mt-2">
                {type === "found"
                  ? "Tip: photograph the item but keep one detail back (what's inside, a mark) so you can check a claimant really is the owner. Never show ID numbers or card numbers."
                  : "A photo of the item, or one like it, makes your report much easier to recognise."}
              </p>
            </div>

            {/* Contact Info */}
            <div>
              <label
                htmlFor="contactPhone"
                className="block text-sm font-medium text-gray-900 mb-2"
              >
                Phone Number <span className="text-gray-400">(optional)</span>
              </label>
              <input
                id="contactPhone"
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="e.g. +8801XXXXXXXXX"
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition"
              />
              <p className="text-xs text-gray-500 mt-2">
                Signed-in students will always see{" "}
                <strong>{currentUser.email}</strong> as your contact address.
                Add a phone number only if you want to be reached faster.
              </p>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white font-semibold py-2.5 rounded-lg transition"
            >
              {isSubmitting
                ? isEditing
                  ? "Saving…"
                  : "Submitting…"
                : isEditing
                  ? "Save Changes"
                  : `Submit ${type === "lost" ? "Lost" : "Found"} Report`}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
