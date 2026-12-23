import React from "react";
import { ShieldCheck, Radio, Leaf, RefreshCw, LogOut } from "lucide-react";

const NAV_LINKS = [
  { id: "overview", label: "Overview" },
  { id: "recipients", label: "Recipients" },
  { id: "template", label: "Template" },
  { id: "send", label: "Send Emails" },
  { id: "logs", label: "Logs" },
];

export default function Header({
  testMode,
  onToggleMode,
  smtpConfigured,
  emailProvider,
  onRefresh,
  refreshing,
  adminUsername,
  onLogout,
}) {
  const providerLabel = !smtpConfigured
    ? "Email Setup Needed"
    : emailProvider === "brevo"
    ? "Brevo HTTPS Ready"
    : "Gmail SMTP Ready";
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-aeora-700 text-white shadow-sm">
            <Leaf className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              AEORA <span className="font-normal text-slate-400">–</span>{" "}
              <span className="text-aeora-700">Email Management Dashboard</span>
            </h1>
            <p className="text-xs text-slate-500">
              Manage recipients, edit templates, and send personalized individual emails
            </p>
          </div>
        </div>

        {/* Right controls */}
        <div className="flex items-center gap-2.5">
          <span
            className={`hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium sm:inline-flex ${
              smtpConfigured
                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
            }`}
            title={
              smtpConfigured
                ? emailProvider === "brevo"
                  ? "Brevo HTTPS API is configured securely on the backend (port 443)"
                  : "Gmail SMTP credentials are configured securely on the backend"
                : "Add BREVO_API_KEY (recommended on Render) or Gmail SMTP credentials on the backend"
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                smtpConfigured ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {providerLabel}
          </span>

          <button
            onClick={onToggleMode}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ring-1 ${
              testMode
                ? "bg-aeora-50 text-aeora-800 ring-aeora-300 hover:bg-aeora-100"
                : "bg-rose-50 text-rose-700 ring-rose-300 hover:bg-rose-100"
            }`}
            title="Click to switch between safe Test Mode and Live Sending Mode"
          >
            {testMode ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5" />
                TEST MODE: ON
              </>
            ) : (
              <>
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                LIVE MODE
              </>
            )}
          </button>

          <button
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
            title="Refresh dashboard data"
            aria-label="Refresh dashboard data"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>

          {onLogout && (
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700"
              title={`Sign out${adminUsername ? ` (${adminUsername})` : ""}`}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick section nav */}
      <div className="border-t border-slate-100 bg-slate-50/70">
        <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-6 lg:px-8">
          {NAV_LINKS.map((link) => (
            <a
              key={link.id}
              href={`#${link.id}`}
              className="whitespace-nowrap rounded-lg px-3 py-1 text-xs font-medium text-slate-600 transition hover:bg-white hover:text-aeora-700 hover:shadow-sm"
            >
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </header>
  );
}
