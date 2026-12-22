import React, { useState } from "react";
import {
  Send,
  Users,
  Stethoscope,
  GraduationCap,
  HeartHandshake,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  X,
  CheckCircle2,
} from "lucide-react";
import { api } from "../api";

const BUTTONS = [
  {
    category: "Clients",
    roleKey: "Client",
    label: "Send to Clients",
    icon: HeartHandshake,
    color: "border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100 hover:border-sky-300",
    iconBg: "bg-sky-100 text-sky-700",
  },
  {
    category: "Therapists",
    roleKey: "Therapist",
    label: "Send to Therapists",
    icon: Stethoscope,
    color: "border-purple-200 bg-purple-50/70 text-purple-900 hover:bg-purple-100 hover:border-purple-300",
    iconBg: "bg-purple-100 text-purple-700",
  },
  {
    category: "Trainees",
    roleKey: "Trainee",
    label: "Send to Trainees",
    icon: GraduationCap,
    color: "border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100 hover:border-teal-300",
    iconBg: "bg-teal-100 text-teal-700",
  },
  {
    category: "Everyone",
    roleKey: "All",
    label: "Send to Everyone",
    icon: Users,
    color: "border-aeora-700 bg-aeora-700 text-white hover:bg-aeora-800 shadow-sm",
    iconBg: "bg-white/15 text-white",
  },
];

export default function SendSection({
  stats,
  config,
  testMode,
  activeJob,
  templateDirty,
  onSaveTemplateFirst,
  onJobStarted,
  notify,
}) {
  const [loadingCategory, setLoadingCategory] = useState("");
  const [previewData, setPreviewData] = useState(null);
  const [testEmailInput, setTestEmailInput] = useState("");
  const [liveCheck, setLiveCheck] = useState(false);
  const [liveConfirmText, setLiveConfirmText] = useState("");
  const [startingSend, setStartingSend] = useState(false);

  const getCountForButton = (roleKey) => {
    if (!stats) return 0;
    if (roleKey === "All") return stats.total_recipients || 0;
    return stats.roles?.[roleKey] || 0;
  };

  const openConfirmation = async (category) => {
    if (templateDirty) {
      notify("Please save your email template changes before sending.", "info");
      onSaveTemplateFirst?.();
      return;
    }

    setLoadingCategory(category);
    setLiveCheck(false);
    setLiveConfirmText("");
    setTestEmailInput("");
    try {
      const data = await api.previewSend({
        category,
        test_mode: testMode,
      });
      setPreviewData(data);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoadingCategory("");
    }
  };

  const handleConfirmSend = async () => {
    if (!previewData) return;

    if (!testMode && (!liveCheck || liveConfirmText.trim() !== "SEND")) {
      notify("Please check the box and type SEND to confirm live sending.", "error");
      return;
    }

    if (
      testMode &&
      !previewData.test_recipient_ready &&
      !testEmailInput.trim()
    ) {
      notify(
        "Enter a valid test recipient email address (or set TEST_RECIPIENT_EMAIL in backend/.env).",
        "error"
      );
      return;
    }

    setStartingSend(true);
    try {
      const result = await api.startSend({
        category: previewData.category,
        test_mode: testMode,
        confirmed: true,
        confirmation_text: testMode ? "" : liveConfirmText.trim(),
        test_recipient_email: testMode && testEmailInput.trim() ? testEmailInput.trim() : undefined,
      });
      notify(result.message, "success");
      setPreviewData(null);
      onJobStarted(result.job);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setStartingSend(false);
    }
  };

  const isRunning = activeJob && activeJob.state === "running";
  const progressPercent =
    activeJob && activeJob.total > 0
      ? Math.round((activeJob.processed / activeJob.total) * 100)
      : 0;

  return (
    <section
      id="send"
      className="scroll-mt-32 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Send Individual Emails
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Every recipient gets a separate, personalized email (never CC or BCC).
            Rate delay: <strong>{config?.email_delay_seconds ?? 2}s</strong> between messages.
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
            testMode
              ? "border-aeora-200 bg-aeora-50 text-aeora-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {testMode ? (
            <>
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                Safe <strong>Test Mode</strong>: messages route only to{" "}
                <strong>
                  {config?.test_recipient_masked || "your chosen test email"}
                </strong>
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                <strong>Live Mode active</strong>: emails will go to real recipients
              </span>
            </>
          )}
        </div>
      </div>

      {/* SMTP warning banner */}
      {config && !config.smtp_configured && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <strong>Gmail SMTP is not configured yet.</strong> Before sending emails,
            copy <code className="rounded bg-amber-100 px-1">backend/.env.example</code> to{" "}
            <code className="rounded bg-amber-100 px-1">backend/.env</code> and add your{" "}
            <code className="rounded bg-amber-100 px-1">GMAIL_SENDER_EMAIL</code> and{" "}
            16-character <code className="rounded bg-amber-100 px-1">GMAIL_APP_PASSWORD</code>.
            Credentials always stay safely on the backend and are never sent to the browser.
          </div>
        </div>
      )}

      {/* 4 Action Buttons */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {BUTTONS.map((btn) => {
          const Icon = btn.icon;
          const count = getCountForButton(btn.roleKey);
          const isLoading = loadingCategory === btn.category;
          return (
            <button
              key={btn.category}
              onClick={() => openConfirmation(btn.category)}
              disabled={isRunning || isLoading}
              className={`group flex items-center justify-between rounded-2xl border px-4 py-4 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${btn.color}`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${btn.iconBg}`}
                >
                  {isLoading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Icon className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold">{btn.label}</p>
                  <p
                    className={`text-xs ${
                      btn.category === "Everyone" ? "text-aeora-100" : "opacity-75"
                    }`}
                  >
                    {count} recipient{count === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
              <Send className="h-4 w-4 opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
            </button>
          );
        })}
      </div>

      {/* Live sending progress bar */}
      {activeJob && (
        <div
          className={`mt-5 rounded-xl border p-4 ${
            activeJob.state === "running"
              ? "border-aeora-200 bg-aeora-50/70"
              : activeJob.state === "failed"
              ? "border-rose-200 bg-rose-50"
              : "border-emerald-200 bg-emerald-50"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
            <div className="flex items-center gap-2">
              {activeJob.state === "running" ? (
                <Loader2 className="h-4 w-4 animate-spin text-aeora-700" />
              ) : activeJob.state === "failed" ? (
                <AlertTriangle className="h-4 w-4 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              <span>
                {activeJob.state === "running"
                  ? `Sending ${activeJob.test_mode ? "TEST " : ""}emails to ${activeJob.category}...`
                  : activeJob.state === "failed"
                  ? "Sending stopped with an error"
                  : `${activeJob.test_mode ? "Test run" : "Campaign"} finished for ${activeJob.category}`}
              </span>
            </div>
            <span className="text-xs font-medium text-slate-600">
              {activeJob.processed} / {activeJob.total} ({progressPercent}%)
            </span>
          </div>

          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/80">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                activeJob.state === "failed"
                  ? "bg-rose-500"
                  : activeJob.state === "completed"
                  ? "bg-emerald-500"
                  : "bg-aeora-600"
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Sent: <strong>{activeJob.sent}</strong> · Failed:{" "}
              <strong>{activeJob.failed}</strong> · Skipped:{" "}
              <strong>{activeJob.skipped}</strong>
            </span>
            {activeJob.current_recipient && activeJob.state === "running" && (
              <span>Current: {activeJob.current_recipient}</span>
            )}
          </div>

          {activeJob.error && (
            <p className="mt-2 text-xs font-medium text-rose-700">
              {activeJob.error}
            </p>
          )}
        </div>
      )}

      {/* Confirmation Dialog */}
      {previewData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                    testMode
                      ? "bg-aeora-100 text-aeora-800"
                      : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {testMode ? "Safe Test Mode" : "Live Email Sending"}
                </span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  Confirm Email Dispatch
                </h3>
              </div>
              <button
                onClick={() => setPreviewData(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Selected Category</span>
                <span className="font-semibold text-slate-900">
                  {previewData.category}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Number of Recipients</span>
                <span className="font-semibold text-slate-900">
                  {previewData.recipient_count}
                </span>
              </div>
              {!testMode && previewData.already_sent_skipped > 0 && (
                <div className="flex justify-between gap-4 text-xs">
                  <span className="text-slate-500">
                    Already Sent (auto-skipped)
                  </span>
                  <span className="font-semibold text-emerald-700">
                    {previewData.already_sent_skipped}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Email Subject</span>
                <span className="max-w-[260px] truncate font-semibold text-slate-900">
                  {previewData.subject}
                </span>
              </div>
              <div className="flex justify-between gap-4 text-xs">
                <span className="text-slate-500">Delay Between Emails</span>
                <span className="font-medium text-slate-700">
                  {previewData.delay_seconds} second(s)
                </span>
              </div>
            </div>

            {/* Test Mode target inbox input / confirmation */}
            {testMode ? (
              <div className="mt-4 space-y-2 rounded-xl border border-aeora-200 bg-aeora-50/70 p-4 text-xs text-aeora-900">
                <p>
                  <strong>No actual recipients will be emailed.</strong> All{" "}
                  {previewData.recipient_count} test message(s) will be sent ONLY to
                  your test address and saved in <strong>Test Logs</strong>.
                </p>
                <label className="block pt-1 font-semibold">
                  Test Recipient Email{" "}
                  {previewData.test_recipient_ready && (
                    <span className="font-normal text-aeora-700">
                      (default: {previewData.test_recipient_email_masked})
                    </span>
                  )}
                </label>
                <input
                  type="email"
                  value={testEmailInput}
                  onChange={(e) => setTestEmailInput(e.target.value)}
                  placeholder={
                    previewData.test_recipient_ready
                      ? "Leave blank to use configured test email, or enter another"
                      : "Enter test recipient email (e.g., sister@gmail.com)"
                  }
                  className="w-full rounded-lg border border-aeora-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
                />
              </div>
            ) : (
              <div className="mt-4 space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
                <p className="font-medium">
                  This will send <strong>{previewData.recipient_count} real individual email(s)</strong> through Gmail SMTP. Sent messages cannot be undone.
                </p>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={liveCheck}
                    onChange={(e) => setLiveCheck(e.target.checked)}
                    className="mt-0.5 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>
                    I have verified the recipients and template, and I authorize sending live emails.
                  </span>
                </label>
                <div>
                  <label className="block font-semibold">
                    Type <code>SEND</code> to confirm:
                  </label>
                  <input
                    type="text"
                    value={liveConfirmText}
                    onChange={(e) => setLiveConfirmText(e.target.value)}
                    placeholder="SEND"
                    className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-semibold uppercase tracking-wider text-slate-900 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-100"
                  />
                </div>
              </div>
            )}

            {!previewData.smtp_configured && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  <strong>Sending is disabled:</strong> please replace the placeholder values for{" "}
                  <code>GMAIL_SENDER_EMAIL</code> and <code>GMAIL_APP_PASSWORD</code> in{" "}
                  <code>backend/.env</code>, then restart the backend server and refresh this page.
                </span>
              </div>
            )}

            {previewData.recipient_count === 0 && (
              <p className="mt-3 text-xs font-medium text-amber-700">
                No eligible recipients are available in this category right now.
              </p>
            )}

            {previewData.exceeds_batch_limit && (
              <p className="mt-3 text-xs font-medium text-rose-700">
                This batch exceeds the safety limit of {previewData.max_batch_limit} emails.
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                onClick={() => setPreviewData(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmSend}
                disabled={
                  startingSend ||
                  previewData.recipient_count === 0 ||
                  previewData.exceeds_batch_limit ||
                  !previewData.smtp_configured ||
                  (!testMode && (!liveCheck || liveConfirmText.trim() !== "SEND"))
                }
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  testMode
                    ? "bg-aeora-700 hover:bg-aeora-800"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {startingSend ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {testMode
                  ? `Send ${previewData.recipient_count} Test Email(s)`
                  : `Send ${previewData.recipient_count} Real Email(s)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
