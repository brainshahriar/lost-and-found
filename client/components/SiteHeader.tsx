import { Link, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  LogOut,
  Package,
  PlusCircle,
  Settings,
  Shield,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import NotificationBell from "@/components/NotificationBell";
import { useAuth } from "@/context/AuthContext";

/**
 * The one header every public and student page shares: logo, report button,
 * notification bell, and an account menu (with the admin dashboard for admins).
 */
export default function SiteHeader() {
  const { isAuthenticated, currentUser, logout } = useAuth();
  const navigate = useNavigate();

  const signOut = () => {
    logout();
    navigate("/");
  };

  return (
    <nav className="bg-white/80 backdrop-blur border-b border-gray-200 sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2 min-w-0">
          <Package className="w-7 h-7 text-orange-600 flex-shrink-0" />
          <span className="text-lg sm:text-xl font-bold text-gray-900 truncate">
            NSU Lost &amp; Found
          </span>
        </Link>

        {isAuthenticated && currentUser ? (
          <div className="flex items-center gap-1 sm:gap-2">
            <Link to="/post-item" className="hidden sm:block">
              <Button
                size="sm"
                className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600"
              >
                <PlusCircle className="w-4 h-4 mr-1" />
                Report item
              </Button>
            </Link>
            <Link to="/dashboard">
              <Button
                variant="ghost"
                size="sm"
                className="hidden md:inline-flex"
              >
                Dashboard
              </Button>
            </Link>
            {currentUser.role === "admin" && (
              <Link to="/admin">
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden md:inline-flex"
                >
                  <Shield className="w-4 h-4 mr-1" />
                  Admin
                </Button>
              </Link>
            )}

            <NotificationBell />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-1.5"
                  aria-label="Account menu"
                >
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-gradient-to-br from-orange-500 to-red-500 text-white flex items-center justify-center text-xs font-semibold">
                      {currentUser.fullName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <p className="font-medium text-gray-900 truncate">
                    {currentUser.fullName}
                  </p>
                  <p className="text-xs text-gray-500 truncate">
                    {currentUser.email}
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => navigate("/post-item")}
                  className="sm:hidden"
                >
                  <PlusCircle className="w-4 h-4 mr-2" />
                  Report an item
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate("/dashboard")}>
                  <LayoutDashboard className="w-4 h-4 mr-2" />
                  My dashboard
                </DropdownMenuItem>
                {currentUser.role === "admin" && (
                  <DropdownMenuItem onSelect={() => navigate("/admin")}>
                    <Shield className="w-4 h-4 mr-2" />
                    Admin dashboard
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => navigate("/settings")}>
                  <Settings className="w-4 h-4 mr-2" />
                  Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={signOut}>
                  <LogOut className="w-4 h-4 mr-2" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link to="/login">
              <Button variant="ghost" size="sm">
                <User className="w-4 h-4 mr-1 sm:hidden" />
                Sign in
              </Button>
            </Link>
            <Link to="/register">
              <Button
                size="sm"
                className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600"
              >
                Get started
              </Button>
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}
