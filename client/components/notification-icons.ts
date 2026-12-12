import {
  Bell,
  CheckCircle2,
  Shield,
  Sparkles,
  UserCog,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { NotificationType } from "@shared/api";

/** An icon and colour per notification type — the meaning never rests on colour alone. */
const ICONS: Record<NotificationType, { Icon: LucideIcon; tone: string }> = {
  welcome: { Icon: Bell, tone: "bg-orange-100 text-orange-700" },
  match_found: { Icon: Sparkles, tone: "bg-amber-100 text-amber-700" },
  match_confirmed: { Icon: CheckCircle2, tone: "bg-green-100 text-green-700" },
  match_rejected: { Icon: XCircle, tone: "bg-gray-100 text-gray-600" },
  match_closed: { Icon: XCircle, tone: "bg-gray-100 text-gray-600" },
  report_moderated: { Icon: Shield, tone: "bg-blue-100 text-blue-700" },
  account: { Icon: UserCog, tone: "bg-violet-100 text-violet-700" },
};

export function notificationIcon(type: NotificationType) {
  return ICONS[type] ?? ICONS.welcome;
}
