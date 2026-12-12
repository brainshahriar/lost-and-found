import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, Loader2, Mail, User } from "lucide-react";
import type { PublicConfig, UserRecord } from "@shared/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import SiteHeader from "@/components/SiteHeader";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-6">
      <div className="flex items-start gap-3 mb-5">
        <span className="w-9 h-9 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center flex-shrink-0">
          {icon}
        </span>
        <div>
          <h2 className="font-semibold text-gray-900">{title}</h2>
          {description && (
            <p className="text-sm text-gray-500 mt-0.5">{description}</p>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

function Status({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <p
      role="status"
      className={`text-sm mt-3 ${ok ? "text-green-700" : "text-red-600"}`}
    >
      {children}
    </p>
  );
}

export default function Settings() {
  const {
    isAuthenticated,
    currentUser,
    authLoading,
    token,
    updateCurrentUser,
  } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [nameState, setNameState] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [savingName, setSavingName] = useState(false);

  const [emailEnabledOnServer, setEmailEnabledOnServer] = useState<
    boolean | null
  >(null);
  const [emailState, setEmailState] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordState, setPasswordState] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate("/login");
  }, [authLoading, isAuthenticated, navigate]);

  useEffect(() => {
    if (currentUser) setFullName(currentUser.fullName);
  }, [currentUser]);

  useEffect(() => {
    apiRequest<PublicConfig>("/api/config").then((result) => {
      setEmailEnabledOnServer(
        result.ok ? Boolean(result.data?.emailNotifications) : false,
      );
    });
  }, []);

  if (authLoading || !currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-orange-600" />
      </div>
    );
  }

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    setSavingName(true);
    setNameState(null);
    const result = await apiRequest<{ user: UserRecord }>("/api/auth/me", {
      method: "PATCH",
      body: { fullName },
      token,
    });
    setSavingName(false);
    if (result.ok && result.data) {
      updateCurrentUser(result.data.user);
      setNameState({ ok: true, text: "Name updated" });
    } else {
      setNameState({
        ok: false,
        text: result.error ?? "Could not save your name",
      });
    }
  };

  const toggleEmail = async (enabled: boolean) => {
    setEmailState(null);
    const result = await apiRequest<{ user: UserRecord }>("/api/auth/me", {
      method: "PATCH",
      body: { emailNotifications: enabled },
      token,
    });
    if (result.ok && result.data) {
      updateCurrentUser(result.data.user);
      setEmailState({
        ok: true,
        text: enabled ? "Email notifications on" : "Email notifications off",
      });
    } else {
      setEmailState({
        ok: false,
        text: result.error ?? "Could not update the setting",
      });
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordState(null);
    if (newPassword.length < 6) {
      return setPasswordState({
        ok: false,
        text: "The new password must be at least 6 characters",
      });
    }
    if (newPassword !== confirmPassword) {
      return setPasswordState({
        ok: false,
        text: "The two new passwords do not match",
      });
    }

    setSavingPassword(true);
    const result = await apiRequest<{ user: UserRecord }>(
      "/api/auth/password",
      {
        method: "POST",
        body: {
          currentPassword: currentUser.hasPassword
            ? currentPassword
            : undefined,
          newPassword,
        },
        token,
      },
    );
    setSavingPassword(false);

    if (result.ok && result.data) {
      updateCurrentUser(result.data.user);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordState({
        ok: true,
        text: currentUser.hasPassword
          ? "Password changed"
          : "Password set — you can now also sign in with your email and password",
      });
    } else {
      setPasswordState({
        ok: false,
        text: result.error ?? "Could not change your password",
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50">
      <SiteHeader />
      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
          <p className="text-gray-500 text-sm mt-1">{currentUser.email}</p>
        </div>

        <Section
          icon={<User className="w-4 h-4" />}
          title="Profile"
          description="Shown on your reports and to students you're matched with"
        >
          <form onSubmit={saveName} className="flex flex-col sm:flex-row gap-2">
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              aria-label="Full name"
              minLength={2}
              maxLength={80}
              required
            />
            <Button
              type="submit"
              disabled={savingName || fullName.trim() === currentUser.fullName}
            >
              {savingName ? "Saving…" : "Save"}
            </Button>
          </form>
          {nameState && <Status ok={nameState.ok}>{nameState.text}</Status>}
        </Section>

        <Section
          icon={<Mail className="w-4 h-4" />}
          title="Notifications"
          description="You always get notifications here in the portal — the bell at the top"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-gray-900">
                Also send them by email
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {emailEnabledOnServer === false
                  ? "Email delivery isn't set up on this server yet, so only in-portal notifications are sent."
                  : `New matches and decisions are emailed to ${currentUser.email}.`}
              </p>
            </div>
            <Switch
              checked={currentUser.emailNotifications}
              onCheckedChange={(checked) => void toggleEmail(checked)}
              aria-label="Email notifications"
            />
          </div>
          {emailState && <Status ok={emailState.ok}>{emailState.text}</Status>}
        </Section>

        <Section
          icon={<KeyRound className="w-4 h-4" />}
          title={currentUser.hasPassword ? "Change password" : "Set a password"}
          description={
            currentUser.hasPassword
              ? undefined
              : "You sign in with Google. Setting a password lets you also sign in with your email."
          }
        >
          <form onSubmit={savePassword} className="space-y-3">
            {currentUser.hasPassword && (
              <Input
                type="password"
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            )}
            <Input
              type="password"
              placeholder="New password (6+ characters)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
            <Input
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
            <Button type="submit" disabled={savingPassword}>
              {savingPassword
                ? "Saving…"
                : currentUser.hasPassword
                  ? "Change password"
                  : "Set password"}
            </Button>
          </form>
          {passwordState && (
            <Status ok={passwordState.ok}>{passwordState.text}</Status>
          )}
        </Section>
      </main>
    </div>
  );
}
