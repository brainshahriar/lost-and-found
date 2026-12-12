import "./global.css";

import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { ItemsProvider } from "@/context/ItemsContext";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import PostItem from "./pages/PostItem";
import ItemDetail from "./pages/ItemDetail";
import Settings from "./pages/Settings";
import Notifications from "./pages/Notifications";
import Credits from "./pages/Credits";
import NotFound from "./pages/NotFound";
import { lazy, Suspense } from "react";

// The admin dashboard (and its chart library) loads only when an admin opens
// it, so students never download that code.
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout"));
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminItems = lazy(() => import("./pages/admin/AdminItems"));
const AdminMatches = lazy(() => import("./pages/admin/AdminMatches"));
const AdminActivity = lazy(() => import("./pages/admin/AdminActivity"));

function PageLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-orange-600" />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ItemsProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Suspense fallback={<PageLoading />}>
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/post-item" element={<PostItem />} />
                <Route path="/post-item/:id" element={<PostItem />} />
                <Route path="/item/:id" element={<ItemDetail />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route path="/credits" element={<Credits />} />
                {/* Backend dashboard — admins only (the API enforces it too). */}
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<AdminOverview />} />
                  <Route path="users" element={<AdminUsers />} />
                  <Route path="items" element={<AdminItems />} />
                  <Route path="matches" element={<AdminMatches />} />
                  <Route path="activity" element={<AdminActivity />} />
                </Route>
                {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </TooltipProvider>
      </ItemsProvider>
    </AuthProvider>
  );
}
