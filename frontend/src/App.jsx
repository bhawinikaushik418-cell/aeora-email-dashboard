import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, LogOut, CheckCircle2, AlertCircle, X, Upload, Leaf, Send } from "lucide-react";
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

  // Subtle role loader & Excel upload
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
        }. Click a group button to load emails.`,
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
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#EEF5F3] via-[#F4F8F7] to-[#E6F0EC] px-4 py-8 sm:px-6 lg:px-8">
      <div className="w-full max-w-6xl overflow-hidden rounded-3xl border border-[#D5E4DF] bg-white shadow-[0_12px_38px_rgba(19,79,74,0.08)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#134F4A] via-[#2C7E75] to-[#63AEA4]" />
        <div className="p-6 sm:p-8">
        {/* Heading row */}
        <div className="mb-6 flex items-center justify-between gap-4 border-b border-[#EBF2EF] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDF5F3] text-[#1B645D] ring-1 ring-[#CFE0DB]">
              <Leaf className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#134F4A] sm:text-2xl">
                Aeora Email Sender
              </h1>
              <p className="text-xs text-slate-500">
                Individual email delivery for Clients, Therapists &amp; Trainees
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D5E4DF] bg-[#FAFDFC] px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-[#EDF5F3] hover:text-[#134F4A]"
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>

        {/* Two-column layout matching reference */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            {/* From Email */}
            <div>
              <label
                htmlFor="from-email"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                From Email
              </label>
              <input
                id="from-email"
                type="text"
                readOnly
                value={fromEmailDisplay}
                className="w-full cursor-default rounded-xl border border-[#CFE0DB] bg-[#EDF5F3] px-3.5 py-2.5 text-sm font-medium text-[#134F4A] focus:outline-none"
              />
            </div>

            {/* To Emails */}
            <div className="flex flex-1 flex-col">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="to-emails"
                  className="text-xs font-semibold text-slate-700"
                >
                  To Emails (one email per line)
                </label>
                <span className="rounded-full bg-[#EDF5F3] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B645D]">
                  {parsed.valid.length}{" "}
                  {parsed.valid.length === 1 ? "recipient" : "recipients"}
                </span>
              </div>

              {/* Subtle group quick-fill chips + Excel upload */}
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { key: "Client", label: "Clients" },
                    { key: "Therapist", label: "Therapists" },
                    { key: "Trainee", label: "Trainees" },
                    { key: "All", label: "All" },
                  ].map((chip) => {
                    const active = activeRoleChip === chip.key;
                    const busy = loadingRole === chip.key;
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => handleLoadRoleEmails(chip.key)}
                        disabled={Boolean(loadingRole)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          active
                            ? "bg-[#1B645D] text-white shadow-sm"
                            : "bg-[#EDF5F3] text-[#28534E] hover:bg-[#DDECE7]"
                        }`}
                      >
                        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingExcel}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CFE0DB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B645D] transition hover:bg-[#EDF5F3] disabled:opacity-60"
                  title="Upload Excel (.xlsx) or CSV with Name, Email, Role columns"
                >
                  {uploadingExcel ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Upload className="h-3 w-3" />
                  )}
                  Excel
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => handleExcelUpload(e.target.files?.[0])}
                />
              </div>

              <textarea
                id="to-emails"
                value={toEmailsText}
                onChange={(e) => {
                  setToEmailsText(e.target.value);
                  setActiveRoleChip("");
                }}
                placeholder={"alice@example.com\nbob@example.com"}
                className="min-h-[230px] w-full flex-1 resize-y rounded-xl border border-[#CFE0DB] bg-[#FAFDFC] px-3.5 py-3 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-[#1B645D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#CBE4DF]"
              />
              {(parsed.invalid.length > 0 || parsed.duplicates > 0) && (
                <p className="mt-1.5 text-[11px] text-rose-600">
                  {parsed.invalid.length > 0 && (
                    <span>
                      {parsed.invalid.length} invalid email(s) ignored
                    </span>
                  )}
                  {parsed.invalid.length > 0 && parsed.duplicates > 0 && " · "}
                  {parsed.duplicates > 0 && (
                    <span>{parsed.duplicates} duplicate(s) removed</span>
                  )}
                </p>
              )}
            </div>

            {/* Subject */}
            <div>
              <label
                htmlFor="email-subject"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Subject
              </label>
              <input
                id="email-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Enter email subject"
                className="w-full rounded-xl border border-[#CFE0DB] bg-[#FAFDFC] px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#1B645D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#CBE4DF]"
              />
            </div>

            {/* Send button */}
            <button
              type="button"
              onClick={handleSendClick}
              disabled={isSending}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B645D] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#134F4A] disabled:cursor-not-allowed disabled:opacity-60"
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

            {/* Compact status bar when sending or just finished */}
            {activeJob && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  activeJob.state === "running"
                    ? "border-[#CBE4DF] bg-[#EDF5F3] text-[#134F4A]"
                    : activeJob.state === "failed"
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="flex items-center gap-1.5">
                    {activeJob.state === "running" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : activeJob.state === "failed" ? (
                      <AlertCircle className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    {activeJob.state === "running"
                      ? `Sending to ${activeJob.current_recipient || "..."}`
                      : activeJob.state === "failed"
                      ? "Stopped with error"
                      : `Sent ${activeJob.sent} · Failed ${activeJob.failed}`}
                  </span>
                  <span>{progressPct}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/80">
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
          </div>

          {/* Right Column: Body (HTML supported) + HTML / Preview toggle */}
          <div className="flex flex-col lg:col-span-7">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="email-body"
                className="text-xs font-semibold text-slate-700"
              >
                Body (HTML supported)
              </label>
              <div className="inline-flex items-center gap-1 rounded-lg bg-[#EDF5F3] p-0.5">
                <button
                  type="button"
                  onClick={() => setBodyTab("html")}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    bodyTab === "html"
                      ? "bg-[#1B645D] text-white shadow-sm"
                      : "text-[#28534E] hover:text-[#134F4A]"
                  }`}
                >
                  HTML
                </button>
                <button
                  type="button"
                  onClick={() => setBodyTab("preview")}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    bodyTab === "preview"
                      ? "bg-[#1B645D] text-white shadow-sm"
                      : "text-[#28534E] hover:text-[#134F4A]"
                  }`}
                >
                  Preview
                </button>
              </div>
            </div>

            {bodyTab === "html" ? (
              <textarea
                id="email-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={"<h1>Hello!</h1>\n<p>Your HTML email body goes here.</p>"}
                spellCheck={false}
                className="min-h-[430px] w-full flex-1 resize-y rounded-xl border border-[#CFE0DB] bg-[#FAFDFC] px-4 py-3 font-mono text-[13px] leading-relaxed text-slate-700 placeholder:text-slate-400 focus:border-[#1B645D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#CBE4DF]"
              />
            ) : (
              <div className="min-h-[430px] w-full flex-1 overflow-hidden rounded-xl border border-[#CFE0DB] bg-white">
                <iframe
                  title="Email HTML Preview"
                  sandbox=""
                  srcDoc={body || "<p style='color:#94a3b8;font-family:sans-serif'>Nothing to preview yet.</p>"}
                  className="h-full min-h-[430px] w-full border-0 bg-white"
                />
              </div>
            )}
          </div>
        </div>
        </div>
      </div>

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
