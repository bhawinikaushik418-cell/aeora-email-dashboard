import React, { useState } from "react";
import { Lock, Eye, EyeOff, Loader2, AlertTriangle } from "lucide-react";

export default function LoginScreen({ onLogin, authConfigured, backendError }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("Please enter both username and password.");
      return;
    }

    setSubmitting(true);
    try {
      await onLogin(username.trim(), password);
    } catch (err) {
      setError(err.message || "Sign-in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FFF2E6] px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-[#F0D5DC] bg-white p-8 shadow-[0_8px_30px_rgba(186,104,126,0.10)]">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-[#BA687E]">
            Aeora Email Sender
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Admin Sign In
          </p>
        </div>

        {backendError && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{backendError}</span>
          </div>
        )}

        {authConfigured === false && !backendError && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Add <code className="rounded bg-amber-100 px-1">ADMIN_PASSWORD</code>{" "}
              in Render Environment Variables, then redeploy.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-semibold text-slate-700"
            >
              Username
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E8D5DB] bg-[#FFFDFB] px-3.5 py-2.5 text-sm text-slate-800 focus:border-[#BA687E] focus:outline-none focus:ring-2 focus:ring-[#F3D8DF]"
              placeholder="admin"
              required
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-slate-700"
            >
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-[#E8D5DB] bg-[#FFFDFB] py-2.5 pl-3.5 pr-10 text-sm text-slate-800 focus:border-[#BA687E] focus:outline-none focus:ring-2 focus:ring-[#F3D8DF]"
                placeholder="Enter admin password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#BA687E]"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || authConfigured === false}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#BA687E] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#A45469] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            Sign In
          </button>
        </form>
      </div>
    </div>
  );
}
