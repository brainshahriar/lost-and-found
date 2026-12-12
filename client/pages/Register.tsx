import { useCallback, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { landingPathFor, useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import {
  GOOGLE_REQUIRED_MESSAGE,
  isValidEmail,
  requiresGoogleSignIn,
} from "@shared/api";
import {
  Mail,
  Lock,
  User,
  AlertCircle,
  CheckCircle,
  Package,
} from "lucide-react";

export default function Register() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { register, loginWithGoogle } = useAuth();

  // Only steer people to Google when Google Sign-In is actually available.
  const googleEnabled = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
  const mustUseGoogle = googleEnabled && requiresGoogleSignIn(email);

  const validateForm = (): string | null => {
    if (!fullName.trim()) return "Full name is required";
    if (!email.trim()) return "Email is required";
    // Same checks the API runs, so the two can never disagree.
    if (!isValidEmail(email))
      return "Please enter a valid email address, e.g. you@northsouth.edu";
    if (googleEnabled && requiresGoogleSignIn(email))
      return GOOGLE_REQUIRED_MESSAGE;
    if (password.length < 6) return "Password must be at least 6 characters";
    if (password !== confirmPassword) return "Passwords do not match";
    return null;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    void (async () => {
      setError("");
      setIsLoading(true);

      const result = await register(email, password, fullName);
      if (result.success) {
        navigate(landingPathFor(result.user));
      } else {
        setError(result.error ?? "Email already registered or invalid input");
      }

      setIsLoading(false);
    })();
  };

  // Stable so the Google button never re-initializes on a keystroke.
  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      setError("");
      setIsLoading(true);

      const result = await loginWithGoogle(credential);
      if (result.success) {
        navigate(landingPathFor(result.user));
      } else {
        setError(result.error ?? "Google Sign-In failed");
      }

      setIsLoading(false);
    },
    [loginWithGoogle, navigate],
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-4">
            <Package className="w-10 h-10 text-orange-600" />
            <h1 className="text-2xl font-bold text-gray-900">
              Lost & Found Portal
            </h1>
          </div>
          <p className="text-gray-600">North South University</p>
        </div>

        {/* Form Card */}
        <div className="bg-white rounded-2xl shadow-xl p-8 space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Create Account</h2>
            <p className="text-gray-600 text-sm mt-1">
              Join the campus lost & found community
            </p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <GoogleSignInButton
            onCredential={handleGoogleCredential}
            text="signup_with"
            disabled={isLoading}
          />

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-white px-3 text-xs uppercase tracking-wide text-gray-400">
                or sign up with email
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="fullName"
                className="block text-sm font-medium text-gray-900 mb-2"
              >
                Full Name
              </label>
              <div className="relative">
                <User className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
                <input
                  id="fullName"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-gray-900 mb-2"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  className={`w-full pl-10 pr-4 py-2.5 border rounded-lg focus:ring-2 focus:border-transparent outline-none transition ${
                    mustUseGoogle
                      ? "border-amber-400 focus:ring-amber-400"
                      : "border-gray-300 focus:ring-orange-500"
                  }`}
                  required
                />
              </div>

              {/* Flagged while typing, so the rule is clear before submitting. */}
              {mustUseGoogle && (
                <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                  Gmail addresses can't use a password here — use{" "}
                  <strong>Sign up with Google</strong> above so we can confirm
                  the account is really yours.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-gray-900 mb-2"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="block text-sm font-medium text-gray-900 mb-2"
              >
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
                <input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm your password"
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition"
                  required
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white font-semibold py-2.5 rounded-lg transition"
            >
              {isLoading ? "Creating account..." : "Create Account"}
            </Button>
          </form>

          {/* Password requirements */}
          <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
            <p className="text-xs font-semibold text-orange-900 uppercase tracking-wide mb-3">
              Password Requirements:
            </p>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <CheckCircle
                  className={`w-4 h-4 ${password.length >= 6 ? "text-green-600" : "text-gray-400"}`}
                />
                <span className="text-sm text-gray-700">
                  At least 6 characters
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle
                  className={`w-4 h-4 ${password === confirmPassword && password ? "text-green-600" : "text-gray-400"}`}
                />
                <span className="text-sm text-gray-700">Passwords match</span>
              </div>
            </div>
          </div>

          <div className="border-t border-gray-200 pt-6">
            <p className="text-center text-gray-600 text-sm">
              Already have an account?{" "}
              <Link
                to="/login"
                className="text-orange-600 hover:text-orange-700 font-semibold transition"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>

        <div className="text-center mt-6">
          <Link to="/" className="text-sm text-gray-500 hover:text-gray-700">
            &larr; Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
