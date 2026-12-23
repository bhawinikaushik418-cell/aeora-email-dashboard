import React, { useCallback, useEffect, useRef, useState } from "react";
import { ShieldAlert, X, AlertCircle, Loader2 } from "lucide-react";
import { api, setAuthToken, setUnauthorizedHandler } from "./api";
import Header from "./components/Header";
import StatsCards from "./components/StatsCards";
import RecipientSection from "./components/RecipientSection";
import TemplateSection from "./components/TemplateSection";
import SendSection from "./components/SendSection";
import LogsSection from "./components/LogsSection";
import LoginScreen from "./components/LoginScreen";
import ToastContainer from "./components/Toast";

export default function App() {
  // Authentication state
  const [authChecking, setAuthChecking] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminUsername, setAdminUsername] = useState("");

  const [config, setConfig] = useState(null);
  const [stats, setStats] = useState(null);
  const [testMode, setTestMode] = useState(true);
  const [liveModeModalOpen, setLiveModeModalOpen] = useState(false);

  // Recipients
  const [recipients, setRecipients] = useState([]);
  const [allRecipientsForPreview, setAllRecipientsForPreview] = useState([]);
  const [loadingRecipients, setLoadingRecipients] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // Template
  const [templateSubject, setTemplateSubject] = useState("");
  const [templateBody, setTemplateBody] = useState("");
  const [savedSubject, setSavedSubject] = useState("");
  const [savedBody, setSavedBody] = useState("");
  const [templateUpdatedAt, setTemplateUpdatedAt] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Sending job
  const [activeJob, setActiveJob] = useState(null);
  const pollRef = useRef(null);

  // Logs
  const [logMode, setLogMode] = useState("production");
  const [logStatus, setLogStatus] = useState("All");
  const [logSearch, setLogSearch] = useState("");
  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(true);

  // Global status
  const [loadingStats, setLoadingStats] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [backendError, setBackendError] = useState("");
  const [toasts, setToasts] = useState([]);

  const templateDirty =
    templateSubject !== savedSubject || templateBody !== savedBody;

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

  const fetchStatsAndConfig = useCallback(async () => {
    const [cfg, st] = await Promise.all([api.getConfig(), api.getStats()]);
    setConfig(cfg);
    setStats(st);
    setBackendError("");
    return cfg;
  }, []);

  const fetchRecipients = useCallback(async () => {
    setLoadingRecipients(true);
    try {
      const [filteredRes, allRes] = await Promise.all([
        api.listRecipients({ search, role: roleFilter, status: statusFilter }),
        api.listRecipients(),
      ]);
      setRecipients(filteredRes.recipients);
      setAllRecipientsForPreview(allRes.recipients);
    } finally {
      setLoadingRecipients(false);
    }
  }, [search, roleFilter, statusFilter]);

  const fetchTemplate = useCallback(async () => {
    const res = await api.getTemplate();
    setTemplateSubject(res.template.subject);
    setTemplateBody(res.template.body);
    setSavedSubject(res.template.subject);
    setSavedBody(res.template.body);
    setTemplateUpdatedAt(res.template.updated_at);
  }, []);

  const fetchLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await api.listLogs({
        mode: logMode,
        status: logStatus,
        search: logSearch,
      });
      setLogs(res.logs);
    } finally {
      setLoadingLogs(false);
    }
  }, [logMode, logStatus, logSearch]);

  const clearPrivateState = useCallback(() => {
    setConfig(null);
    setStats(null);
    setRecipients([]);
    setAllRecipientsForPreview([]);
    setLogs([]);
    setTemplateSubject("");
    setTemplateBody("");
    setSavedSubject("");
    setSavedBody("");
    setActiveJob(null);
    setIsAuthenticated(false);
    setAdminUsername("");
  }, []);

  // Register global 401 handler so expired tokens return to Sign In immediately
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearPrivateState();
      notify("Your session expired. Please sign in again.", "info");
    });
    return () => setUnauthorizedHandler(null);
  }, [clearPrivateState, notify]);

  // Step 1: check auth status on boot (no private data requested until signed in)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const status = await api.getAuthStatus();
        if (!mounted) return;
        setAuthConfigured(Boolean(status.configured));
        if (status.authenticated) {
          setIsAuthenticated(true);
          setAdminUsername(status.username || "admin");
        } else {
          setAuthToken("");
          setIsAuthenticated(false);
        }
        setBackendError("");
      } catch (err) {
        if (mounted) {
          setBackendError(
            `Cannot reach the Aeora backend API (${err.message}). Wait ~30 seconds if Render is waking up, then refresh.`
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

  // Step 2: load dashboard data only AFTER authentication
  useEffect(() => {
    if (!isAuthenticated) return;
    let mounted = true;
    setLoadingStats(true);
    (async () => {
      try {
        const cfg = await fetchStatsAndConfig();
        if (mounted) setTestMode(cfg.test_mode_default);
        await fetchTemplate();
        const active = await api.getActiveJob();
        if (mounted && active.job) {
          setActiveJob(active.job);
        }
      } catch (err) {
        if (mounted && err.status !== 401) {
          setBackendError(
            `Cannot reach the Aeora backend API (${err.message}). Make sure the FastAPI server is running.`
          );
        }
      } finally {
        if (mounted) setLoadingStats(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [isAuthenticated, fetchStatsAndConfig, fetchTemplate]);

  // Reload recipients when filters change (only when authenticated)
  useEffect(() => {
    if (!isAuthenticated) return;
    fetchRecipients().catch(() => {});
  }, [isAuthenticated, fetchRecipients]);

  // Reload logs when filters/mode change (only when authenticated)
  useEffect(() => {
    if (!isAuthenticated) return;
    fetchLogs().catch(() => {});
  }, [isAuthenticated, fetchLogs]);

  const handleLogin = async (username, password) => {
    const res = await api.login(username, password);
    setAuthToken(res.token);
    setAdminUsername(res.username || username);
    setBackendError("");
    setIsAuthenticated(true);
    notify("Signed in to Aeora Admin Dashboard.", "success");
  };

  const handleLogout = async () => {
    await api.logout();
    setAuthToken("");
    clearPrivateState();
    notify("Signed out successfully.", "info");
  };

  // Poll active background send job until finished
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
          await Promise.all([
            fetchStatsAndConfig(),
            fetchRecipients(),
            fetchLogs(),
          ]);
          if (res.job.state === "completed") {
            notify(
              `${res.job.test_mode ? "Test run" : "Email campaign"} complete: ${res.job.sent} sent, ${res.job.failed} failed.`,
              res.job.failed > 0 ? "info" : "success"
            );
          } else {
            notify(res.job.error || "Sending job failed.", "error");
          }
        }
      } catch {
        // Silently retry on next tick if transient hiccup occurs.
      }
    }, 1000);

    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [activeJob, fetchStatsAndConfig, fetchRecipients, fetchLogs, notify]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        fetchStatsAndConfig(),
        fetchRecipients(),
        fetchTemplate(),
        fetchLogs(),
      ]);
      notify("Dashboard refreshed.", "info");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setRefreshing(false);
    }
  };

  const handleRecipientsChanged = async () => {
    await Promise.all([fetchStatsAndConfig(), fetchRecipients()]);
  };

  const handleSaveTemplate = async () => {
    setSavingTemplate(true);
    try {
      const res = await api.saveTemplate({
        subject: templateSubject,
        body: templateBody,
      });
      setSavedSubject(res.template.subject);
      setSavedBody(res.template.body);
      setTemplateUpdatedAt(res.template.updated_at);
      notify("Email template saved successfully.", "success");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleToggleMode = () => {
    if (testMode) {
      setLiveModeModalOpen(true);
    } else {
      setTestMode(true);
      notify("Switched back to safe Test Mode.", "info");
    }
  };

  const handleJobStarted = (job) => {
    setActiveJob(job);
    setLogMode(job.test_mode ? "test" : "production");
  };

  const handleClearTestLogs = async () => {
    try {
      const res = await api.clearTestLogs();
      notify(res.message, "success");
      await Promise.all([fetchStatsAndConfig(), fetchLogs()]);
    } catch (err) {
      notify(err.message, "error");
    }
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-sand">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-aeora-700" />
          <p className="text-xs font-medium">Checking secure session...</p>
        </div>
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

  return (
    <div className="min-h-screen bg-sand">
      <Header
        testMode={testMode}
        onToggleMode={handleToggleMode}
        smtpConfigured={Boolean(config?.smtp_configured)}
        emailProvider={config?.email_provider || "none"}
        onRefresh={handleRefreshAll}
        refreshing={refreshing}
        adminUsername={adminUsername}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {backendError && (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800 shadow-sm">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Backend Connection Error</p>
              <p className="mt-0.5 text-xs text-rose-700">{backendError}</p>
            </div>
          </div>
        )}

        <StatsCards stats={stats} loading={loadingStats} />

        <RecipientSection
          recipients={recipients}
          loading={loadingRecipients}
          search={search}
          onSearchChange={setSearch}
          roleFilter={roleFilter}
          onRoleFilterChange={setRoleFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          onChanged={handleRecipientsChanged}
          notify={notify}
        />

        <TemplateSection
          subject={templateSubject}
          body={templateBody}
          updatedAt={templateUpdatedAt}
          onSubjectChange={setTemplateSubject}
          onBodyChange={setTemplateBody}
          onSave={handleSaveTemplate}
          saving={savingTemplate}
          dirty={templateDirty}
          testMode={testMode}
          recipients={allRecipientsForPreview}
        />

        <SendSection
          stats={stats}
          config={config}
          testMode={testMode}
          activeJob={activeJob}
          templateDirty={templateDirty}
          onSaveTemplateFirst={handleSaveTemplate}
          onJobStarted={handleJobStarted}
          notify={notify}
        />

        <LogsSection
          logs={logs}
          loading={loadingLogs}
          logMode={logMode}
          onLogModeChange={(mode) => {
            setLogMode(mode);
            setLogStatus("All");
          }}
          logStatus={logStatus}
          onLogStatusChange={setLogStatus}
          logSearch={logSearch}
          onLogSearchChange={setLogSearch}
          prodCount={stats?.production_logs_count ?? 0}
          testCount={stats?.test_logs_count ?? 0}
          onClearTestLogs={handleClearTestLogs}
        />
      </main>

      <footer className="border-t border-slate-200/80 bg-white/60 py-5 text-center text-xs text-slate-500">
        AEORA – Email Management Dashboard · Secure individual delivery via Gmail SMTP · Credentials stay strictly on the backend
      </footer>

      {/* Switch to Live Mode confirmation modal */}
      {liveModeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-700">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  Switch to Live Mode?
                </h3>
              </div>
              <button
                onClick={() => setLiveModeModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              In <strong>Live Mode</strong>, clicking any Send button will prepare real emails for actual Clients, Therapists, and Trainees (you will still be asked to type <code>SEND</code> before anything goes out).
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Only switch after confirming your Test Mode emails look perfect.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                onClick={() => setLiveModeModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Stay in Test Mode
              </button>
              <button
                onClick={() => {
                  setTestMode(false);
                  setLiveModeModalOpen(false);
                  notify("Live Mode enabled. Explicit SEND confirmation is still required before sending.", "info");
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Enable Live Mode
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
