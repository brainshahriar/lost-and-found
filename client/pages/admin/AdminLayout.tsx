import { useEffect } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  GitCompareArrows,
  LayoutDashboard,
  Loader2,
  LogOut,
  Package,
  ShieldAlert,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/items", label: "Reports", icon: Package },
  { to: "/admin/matches", label: "Matches", icon: GitCompareArrows },
  { to: "/admin/activity", label: "Activity log", icon: Activity },
];

/**
 * Shell for every /admin page. The role check here only decides what to show;
 * the real gate is requireAdmin on every /api/admin route.
 */
export default function AdminLayout() {
  const { isAuthenticated, currentUser, authLoading, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate("/login");
  }, [authLoading, isAuthenticated, navigate]);

  if (authLoading || !currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-8 h-8 animate-spin text-orange-600" />
      </div>
    );
  }

  if (currentUser.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
        <div className="bg-white border border-gray-200 rounded-2xl p-8 max-w-md text-center">
          <ShieldAlert className="w-10 h-10 text-orange-600 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-gray-900">
            Admin access required
          </h1>
          <p className="text-gray-500 mt-2 text-sm">
            The backend dashboard is only available to administrators.
          </p>
          <Link to="/dashboard">
            <Button className="mt-6">Back to my dashboard</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 lg:flex">
      <aside className="bg-white border-b lg:border-b-0 lg:border-r border-gray-200 lg:w-60 lg:min-h-screen lg:sticky lg:top-0 lg:h-screen flex lg:flex-col">
        <div className="hidden lg:flex items-center gap-2 px-5 py-5 border-b border-gray-100">
          <Package className="w-6 h-6 text-orange-600" />
          <div>
            <p className="font-bold text-gray-900 leading-tight">
              Lost &amp; Found
            </p>
            <p className="text-xs text-gray-500">Admin dashboard</p>
          </div>
        </div>

        <nav
          className="flex lg:flex-col gap-1 p-2 lg:p-3 overflow-x-auto flex-1"
          aria-label="Admin"
        >
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-orange-50 text-orange-700"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
                )
              }
            >
              <Icon className="w-4 h-4" />
              {label}
            </NavLink>
          ))}
          <Link
            to="/"
            className="lg:hidden flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Portal
          </Link>
        </nav>

        <div className="hidden lg:block border-t border-gray-100 p-3 space-y-1">
          <p
            className="px-3 text-xs text-gray-500 truncate"
            title={currentUser.email}
          >
            {currentUser.email}
          </p>
          <Link
            to="/"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to portal
          </Link>
          <button
            onClick={() => {
              logout();
              navigate("/");
            }}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
        <div className="max-w-6xl mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
