import { Download, Facebook, Link2, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import type { ItemRecord } from "@shared/api";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDate } from "@/lib/format";

/**
 * Share a report — with its photo — to where students already talk: WhatsApp,
 * Facebook groups, Messenger, or anywhere via a copied link.
 *
 * On phones, "Share…" opens the system share sheet and attaches the cover photo
 * itself where the target app accepts files. Everywhere else the link is shared;
 * the server gives /item/:id links a preview with the photo (share-meta.ts).
 */

function shareText(item: ItemRecord): string {
  const label = item.type === "lost" ? "LOST" : "FOUND";
  const ask = item.type === "lost" ? "Have you seen it?" : "Is it yours?";
  return `${label}: ${item.title} — ${item.location}, ${formatDate(item.date)}. ${ask}`;
}

async function coverPhotoFile(item: ItemRecord): Promise<File | null> {
  if (!item.photoUrl) return null;
  try {
    const blob = await (await fetch(item.photoUrl)).blob();
    const extension = blob.type.split("/")[1] ?? "jpg";
    return new File([blob], `${item.type}-item.${extension}`, {
      type: blob.type,
    });
  } catch {
    return null;
  }
}

export default function ShareButton({
  item,
  size = "sm",
}: {
  item: ItemRecord;
  size?: "sm" | "default";
}) {
  const url = `${window.location.origin}/item/${item.id}`;
  const text = shareText(item);
  const canNativeShare =
    typeof navigator !== "undefined" && "share" in navigator;

  const nativeShare = async () => {
    const data: ShareData = { title: text, text, url };
    const file = await coverPhotoFile(item);
    // Apps that receive a file often drop the separate url field, so the link
    // also goes into the text.
    if (file && navigator.canShare?.({ files: [file] })) {
      data.files = [file];
      data.text = `${text}\n${url}`;
    }
    try {
      await navigator.share(data);
    } catch (error) {
      if ((error as DOMException).name !== "AbortError") {
        toast.error("Sharing didn't work here — copy the link instead");
      }
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied — paste it anywhere to share this report");
    } catch {
      toast.error("Couldn't copy automatically. The link is: " + url);
    }
  };

  const open = (target: string) =>
    window.open(target, "_blank", "noopener,noreferrer");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={size}>
          <Share2 className="w-4 h-4 mr-1.5" />
          Share
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {canNativeShare && (
          <>
            <DropdownMenuItem onSelect={() => void nativeShare()}>
              <Share2 className="w-4 h-4 mr-2" />
              Share{item.photoUrl ? " with photo" : ""}…
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          onSelect={() =>
            open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`)
          }
        >
          <MessageCircle className="w-4 h-4 mr-2" />
          WhatsApp
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            open(
              `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
            )
          }
        >
          <Facebook className="w-4 h-4 mr-2" />
          Facebook
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void copyLink()}>
          <Link2 className="w-4 h-4 mr-2" />
          Copy link
        </DropdownMenuItem>
        {item.photoUrl && (
          <DropdownMenuItem asChild>
            <a
              href={item.photoUrl}
              download={`${item.type}-${item.id.slice(0, 8)}.jpg`}
            >
              <Download className="w-4 h-4 mr-2" />
              Download photo
            </a>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
