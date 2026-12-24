import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Loader2,
  LogOut,
  CheckCircle2,
  AlertCircle,
  X,
  Upload,
  Leaf,
  Send,
  Mail,
  Users,
  Code2,
  Eye,
} from "lucide-react";
import { api, setAuthToken, setUnauthorizedHandler } from "./api";
import LoginScreen from "./components/LoginScreen";
import ToastContainer from "./components/Toast";

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

const DEFAULT_HTML_BODY = `<h1>Hello!</h1>
<p>Your HTML email body goes here.</p>`;

function parseEmailsText(rawText) {
  const lines = rawText.split(/\r?\n/);
  const valid = [];
  const invalid = [];
  const seen = new Set();
  let duplicates = 0;

  for (const line of lines) {
    const cleaned = line.trim();
    if (!cleaned) continue;
    if (!EMAIL_RE.test(cleaned)) {
      invalid.push(cleaned);
      continue;
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    valid.push(cleaned);
  }

  return { valid, invalid, duplicates };
}

const ROLE_TILES = [
  { key: "Client", label: "Clients" },
  { key: "Therapist", label: "Therapists" },
  { key: "Trainee", label: "Trainees" },
  { key: "All", label: "All" },
];

export default function App() {
  // Authentication state
  const [authChecking, setAuthChecking] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [backendError, setBackendError] = useState("");

  // Email sender config & form state
  const [config, setConfig] = useState(null);
  const [toEmailsText, setToEmailsText] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState(DEFAULT_HTML_BODY);
  const [bodyTab, setBodyTab] = useState("html"); // "html" | "preview"

  // Sending & confirmation state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [startingSend, setStartingSend] = useState(false);
  const [activeJob, setActiveJob] = useState(null);
  const pollRef = useRef(null);

  // Role loader & Excel upload
  const fileInputRef = useRef(null);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [loadingRole, setLoadingRole] = useState("");
  const [activeRoleChip, setActiveRoleChip] = useState("");

  const [toasts, setToasts] = useState([]);

  const parsed = useMemo(() => parseEmailsText(toEmailsText), [toEmailsText]);
  const isSending = activeJob && activeJob.state === "running";

  const notify = useCallback((message, type = "info") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearPrivateState = useCallback(() => {
    setConfig(null);
    setActiveJob(null);
    setIsAuthenticated(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearPrivateState();
      notify("Your session expired. Please sign in again.", "info");
    });
    return () => setUnauthorizedHandler(null);
  }, [clearPrivateState, notify]);

  // Check authentication status on load
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const status = await api.getAuthStatus();
        if (!mounted) return;
        setAuthConfigured(Boolean(status.configured));
        setIsAuthenticated(Boolean(status.authenticated));
        if (!status.authenticated) setAuthToken("");
        setBackendError("");
      } catch (err) {
        if (mounted) {
          setBackendError(
            `Cannot reach the Aeora backend (${err.message}). If Render is waking up, wait ~30 seconds and refresh.`
          );
        }
      } finally {
        if (mounted) setAuthChecking(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Load sender config once signed in
  useEffect(() => {
    if (!isAuthenticated) return;
    let mounted = true;
    (async () => {
      try {
        const cfg = await api.getConfig();
        if (mounted) {
          setConfig(cfg);
          setBackendError("");
        }
        const active = await api.getActiveJob();
        if (mounted && active.job) setActiveJob(active.job);
      } catch (err) {
        if (mounted && err.status !== 401) {
          notify(err.message, "error");
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [isAuthenticated, notify]);

  // Poll active send job for live progress
  useEffect(() => {
    if (!activeJob || activeJob.state !== "running") {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }

    pollRef.current = setInterval(async () => {
      try {
        const res = await api.getJobStatus(activeJob.job_id);
        setActiveJob(res.job);
        if (res.job.state !== "running") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          if (res.job.state === "completed") {
            notify(
              `Done! Sent ${res.job.sent} email(s)${
                res.job.failed > 0 ? `, ${res.job.failed} failed` : ""
              }.`,
              res.job.failed > 0 ? "info" : "success"
            );
          } else {
            notify(res.job.error || "Sending failed.", "error");
          }
        }
      } catch {
        // Retry on next tick
      }
    }, 1000);

    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [activeJob, notify]);

  const handleLogin = async (username, password) => {
    const res = await api.login(username, password);
    setAuthToken(res.token);
    setBackendError("");
    setIsAuthenticated(true);
  };

  const handleLogout = async () => {
    await api.logout();
    setAuthToken("");
    clearPrivateState();
  };

  const handleLoadRoleEmails = async (role) => {
    setLoadingRole(role);
    try {
      const res = await api.listRecipients({ role: role === "All" ? "" : role });
      const emails = (res.recipients || []).map((r) => r.email).filter(Boolean);
      setToEmailsText(emails.join("\n"));
      setActiveRoleChip(role);
      const label = role === "All" ? "recipient(s)" : `${role.toLowerCase()}(s)`;
      notify(
        emails.length
          ? `Loaded ${emails.length} ${label} into To Emails.`
          : `No ${label} found yet. Upload an Excel file first.`,
        emails.length ? "success" : "info"
      );
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoadingRole("");
    }
  };

  const handleExcelUpload = async (file) => {
    if (!file) return;
    setUploadingExcel(true);
    try {
      const res = await api.uploadExcel(file);
      notify(
        `Uploaded: ${res.added_count} added${
          res.skipped_count ? `, ${res.skipped_count} skipped` : ""
        }.`,
        "success"
      );
      await handleLoadRoleEmails(activeRoleChip || "All");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setUploadingExcel(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSendClick = () => {
    if (parsed.valid.length === 0) {
      notify("Please enter at least one valid email address.", "error");
      return;
    }
    if (!subject.trim()) {
      notify("Please enter an email subject.", "error");
      return;
    }
    if (!body.trim()) {
      notify("Please enter an email body.", "error");
      return;
    }
    if (config && !config.smtp_configured) {
      notify("Email provider is not configured on the backend yet.", "error");
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSend = async () => {
    setStartingSend(true);
    try {
      const res = await api.sendDirect({
        emails: parsed.valid,
        subject: subject.trim(),
        body,
        is_html: true,
      });
      setActiveJob(res.job);
      setConfirmOpen(false);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setStartingSend(false);
    }
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#EEF5F3] via-[#F4F8F7] to-[#E6F0EC]">
        <Loader2 className="h-7 w-7 animate-spin text-[#1B645D]" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginScreen
          onLogin={handleLogin}
          authConfigured={authConfigured}
          backendError={backendError}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const fromEmailDisplay =
    config?.sender_email || config?.sender_email_masked || "Not configured";
  const progressPct =
    activeJob && activeJob.total > 0
      ? Math.round((activeJob.processed / activeJob.total) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#EEF5F3] via-[#F6FAF9] to-[#E4EFEA]">
      {/* Standalone Top Brand Bar */}
      <header className="sticky top-0 z-20 border-b border-[#D5E4DF]/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1B645D] text-white shadow-sm">
              <Leaf className="h-4.5 w-4.5" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight text-[#134F4A] sm:text-lg">
                Aeora Email Sender
              </h1>
              <p className="text-[11px] text-slate-500">
                Simple individual email studio
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-1.5 rounded-full border border-[#CFE0DB] bg-[#EDF5F3] px-3 py-1 text-xs font-medium text-[#134F4A] sm:flex">
              <Mail className="h-3.5 w-3.5 text-[#1B645D]" />
              <span className="max-w-[220px] truncate">{fromEmailDisplay}</span>
            </div>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D5E4DF] bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-[#EDF5F3] hover:text-[#134F4A]"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Asymmetric Two-Card Workspace */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Progress banner (only visible while sending or just completed) */}
        {activeJob && (
          <div
            className={`mb-5 rounded-2xl border px-4 py-3 shadow-sm ${
              activeJob.state === "running"
                ? "border-[#CBE4DF] bg-white text-[#134F4A]"
                : activeJob.state === "failed"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <span className="flex items-center gap-2">
                {activeJob.state === "running" ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#1B645D]" />
                ) : activeJob.state === "failed" ? (
                  <AlertCircle className="h-4 w-4 text-rose-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
                {activeJob.state === "running"
                  ? `Sending ${activeJob.processed + 1} of ${activeJob.total}: ${activeJob.current_recipient || "..."}`
                  : activeJob.state === "failed"
                  ? "Sending stopped with an error"
                  : `Completed — ${activeJob.sent} sent, ${activeJob.failed} failed`}
              </span>
              <span>{progressPct}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  activeJob.state === "failed"
                    ? "bg-rose-500"
                    : activeJob.state === "completed"
                    ? "bg-emerald-500"
                    : "bg-[#1B645D]"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {activeJob.error && (
              <p className="mt-1.5 text-[11px]">{activeJob.error}</p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT CARD (HERO): Composer — Subject + HTML Body + Preview + Send */}
          <section className="flex flex-col overflow-hidden rounded-2xl border border-[#D5E4DF] bg-white shadow-[0_6px_24px_rgba(19,79,74,0.06)] lg:col-span-7">
            {/* Subject row */}
            <div className="border-b border-[#EBF2EF] px-5 py-4 sm:px-6">
              <label
                htmlFor="email-subject"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                Subject
              </label>
              <input
                id="email-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Write a clear email subject..."
                className="w-full bg-transparent text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            {/* Body toolbar */}
            <div className="flex items-center justify-between gap-3 border-b border-[#EBF2EF] bg-[#FAFDFC] px-5 py-2.5 sm:px-6">
              <span className="text-xs font-semibold text-slate-600">
                Email Body (HTML supported)
              </span>
              <div className="inline-flex rounded-lg border border-[#D5E4DF] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setBodyTab("html")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                    bodyTab === "html"
                      ? "bg-[#1B645D] text-white shadow-sm"
                      : "text-slate-600 hover:text-[#134F4A]"
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  HTML
                </button>
                <button
                  type="button"
                  onClick={() => setBodyTab("preview")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                    bodyTab === "preview"
                      ? "bg-[#1B645D] text-white shadow-sm"
                      : "text-slate-600 hover:text-[#134F4A]"
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </button>
              </div>
            </div>

            {/* Editor / Preview canvas */}
            <div className="flex-1 p-5 sm:p-6">
              {bodyTab === "html" ? (
                <textarea
                  id="email-body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={"<h1>Hello!</h1>\n<p>Your HTML email body goes here.</p>"}
                  spellCheck={false}
                  className="min-h-[340px] w-full resize-y rounded-xl border border-[#DCE8E4] bg-[#FAFDFC] p-4 font-mono text-[13px] leading-relaxed text-slate-700 placeholder:text-slate-400 focus:border-[#1B645D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#CBE4DF]"
                />
              ) : (
                <div className="min-h-[340px] overflow-hidden rounded-xl border border-[#DCE8E4] bg-white">
                  <iframe
                    title="Email HTML Preview"
                    sandbox=""
                    srcDoc={
                      body ||
                      "<p style='color:#94a3b8;font-family:sans-serif'>Nothing to preview yet.</p>"
                    }
                    className="h-full min-h-[340px] w-full border-0 bg-white"
                  />
                </div>
              )}
            </div>

            {/* Composer Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EBF2EF] bg-[#FAFDFC] px-5 py-4 sm:px-6">
              <p className="text-[11px] text-slate-500">
                Each recipient gets a separate email · no CC or BCC
              </p>
              <button
                type="button"
                onClick={handleSendClick}
                disabled={isSending}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B645D] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#134F4A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sending ({activeJob.processed}/{activeJob.total})...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Send Emails Individually
                  </>
                )}
              </button>
            </div>
          </section>

          {/* RIGHT CARD: Recipients Panel */}
          <aside className="flex flex-col gap-4 rounded-2xl border border-[#D5E4DF] bg-white p-5 shadow-[0_6px_24px_rgba(19,79,74,0.06)] sm:p-6 lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-[#EBF2EF] pb-3.5">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#1B645D]" />
                <h2 className="text-sm font-bold text-[#134F4A]">
                  Recipients
                </h2>
              </div>
              <span className="rounded-full bg-[#1B645D] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {parsed.valid.length}{" "}
                {parsed.valid.length === 1 ? "recipient" : "recipients"}
              </span>
            </div>

            {/* Mobile From Email display */}
            <div className="sm:hidden">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                From Email
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-[#CFE0DB] bg-[#EDF5F3] px-3 py-2 text-xs font-medium text-[#134F4A]">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#1B645D]" />
                <span className="truncate">{fromEmailDisplay}</span>
              </div>
            </div>

            {/* Quick group 2x2 selector tiles */}
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Load Group
              </p>
              <div className="grid grid-cols-2 gap-2">
                {ROLE_TILES.map((tile) => {
                  const active = activeRoleChip === tile.key;
                  const busy = loadingRole === tile.key;
                  return (
                    <button
                      key={tile.key}
                      type="button"
                      onClick={() => handleLoadRoleEmails(tile.key)}
                      disabled={Boolean(loadingRole)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        active
                          ? "border-[#1B645D] bg-[#1B645D] text-white shadow-sm"
                          : "border-[#DCE8E4] bg-[#FAFDFC] text-[#1E4641] hover:border-[#1B645D]/40 hover:bg-[#EDF5F3]"
                      }`}
                    >
                      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {tile.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Upload Excel / CSV button */}
            <div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingExcel}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#A7C8BE] bg-[#F4FAF8] px-3 py-2.5 text-xs font-semibold text-[#1B645D] transition hover:border-[#1B645D] hover:bg-[#E7F3EF] disabled:opacity-60"
                title="Upload Excel (.xlsx) or CSV with Name, Email, Role columns"
              >
                {uploadingExcel ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                {uploadingExcel ? "Importing Excel..." : "Upload Excel / CSV List"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => handleExcelUpload(e.target.files?.[0])}
              />
            </div>

            {/* To Emails textarea */}
            <div className="flex flex-1 flex-col">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="to-emails"
                  className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                >
                  To Emails (one per line)
                </label>
                {toEmailsText.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setToEmailsText("");
                      setActiveRoleChip("");
                    }}
                    className="text-[11px] font-medium text-slate-400 hover:text-rose-600"
                  >
                    Clear
                  </button>
                )}
              </div>
              <textarea
                id="to-emails"
                value={toEmailsText}
                onChange={(e) => {
                  setToEmailsText(e.target.value);
                  setActiveRoleChip("");
                }}
                placeholder={"alice@example.com\nbob@example.com"}
                className="min-h-[210px] w-full flex-1 resize-y rounded-xl border border-[#DCE8E4] bg-[#FAFDFC] px-3.5 py-3 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-[#1B645D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#CBE4DF]"
              />
              {(parsed.invalid.length > 0 || parsed.duplicates > 0) && (
                <p className="mt-1.5 text-[11px] text-rose-600">
                  {parsed.invalid.length > 0 && (
                    <span>{parsed.invalid.length} invalid email(s) ignored</span>
                  )}
                  {parsed.invalid.length > 0 && parsed.duplicates > 0 && " · "}
                  {parsed.duplicates > 0 && (
                    <span>{parsed.duplicates} duplicate(s) removed</span>
                  )}
                </p>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Minimal Send Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[#D5E4DF] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-base font-bold text-[#134F4A]">
                Confirm Sending
              </h2>
              <button
                onClick={() => setConfirmOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2.5 text-sm text-slate-600">
              Send <strong>{parsed.valid.length}</strong> individual email
              {parsed.valid.length === 1 ? "" : "s"} with subject{" "}
              <strong>“{subject.trim()}”</strong>?
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              Each recipient receives a separate email (no CC/BCC).
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmSend}
                disabled={startingSend}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B645D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#134F4A] disabled:opacity-60"
              >
                {startingSend && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Send Now
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
