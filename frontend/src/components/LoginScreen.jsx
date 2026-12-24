import React, { useState } from "react";
import { Leaf, Lock, Eye, EyeOff, Loader2, AlertTriangle } from "lucide-react";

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
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#EEF5F3] via-[#F4F8F7] to-[#E6F0EC] px-4 py-12">
      <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-[#D5E4DF] bg-white shadow-[0_12px_36px_rgba(19,79,74,0.09)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#134F4A] via-[#2C7E75] to-[#63AEA4]" />
        <div className="p-8">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EDF5F3] text-[#1B645D] ring-1 ring-[#CFE0DB]">
              <Leaf className="h-5 w-5" />
            </div>
            <h1 className="mt-3.5 text-2xl font-bold tracking-tight text-[#134F4A]">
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
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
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
                className="mt-1.5 w-full rounded-xl border border-[#CFE0DB] bg-[#FAFDFC] px-3.5 py-2.5 text-sm text-slate-800 focus:border-[#1B645D] focus:outline-none focus:ring-2 focus:ring-[#CBE4DF]"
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
                  className="w-full rounded-xl border border-[#CFE0DB] bg-[#FAFDFC] py-2.5 pl-3.5 pr-10 text-sm text-slate-800 focus:border-[#1B645D] focus:outline-none focus:ring-2 focus:ring-[#CBE4DF]"
                  placeholder="Enter admin password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#1B645D]"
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
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B645D] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#134F4A] disabled:cursor-not-allowed disabled:opacity-60"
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
    </div>
  );
}
