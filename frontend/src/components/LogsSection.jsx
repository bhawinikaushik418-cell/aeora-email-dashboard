import React, { useState } from "react";
import { Search, Download, Trash2, Loader2, ScrollText } from "lucide-react";

const STATUS_STYLE = {
  Sent: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "Test Sent": "bg-aeora-50 text-aeora-700 ring-aeora-200",
  Failed: "bg-rose-50 text-rose-700 ring-rose-200",
  Skipped: "bg-amber-50 text-amber-700 ring-amber-200",
};

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function LogsSection({
  logs,
  loading,
  logMode,
  onLogModeChange,
  logStatus,
  onLogStatusChange,
  logSearch,
  onLogSearchChange,
  prodCount,
  testCount,
  onClearTestLogs,
}) {
  const [clearing, setClearing] = useState(false);

  const exportCsv = () => {
    if (!logs.length) return;
    const headers =
      logMode === "test"
        ? [
            "Recipient Name",
            "Recipient Email",
            "Role",
            "Delivered To",
            "Subject",
            "Date & Time",
            "Status",
            "Error Message",
          ]
        : [
            "Recipient Name",
            "Recipient Email",
            "Role",
            "Subject",
            "Date & Time",
            "Status",
            "Error Message",
          ];

    const lines = [headers.join(",")];
    for (const row of logs) {
      const cells =
        logMode === "test"
          ? [
              row.recipient_name,
              row.recipient_email,
              row.recipient_role,
              row.delivered_to,
              row.subject,
              row.sent_at,
              row.status,
              row.error_message,
            ]
          : [
              row.recipient_name,
              row.recipient_email,
              row.recipient_role,
              row.subject,
              row.sent_at,
              row.status,
              row.error_message,
            ];
      lines.push(cells.map(escapeCsvCell).join(","));
    }

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      logMode === "test" ? "aeora_test_email_logs.csv" : "aeora_email_logs.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearTestLogs();
    } finally {
      setClearing(false);
    }
  };

  return (
    <section
      id="logs"
      className="scroll-mt-32 rounded-2xl border border-slate-200/80 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ScrollText className="h-5 w-5 text-aeora-600" />
            Email Delivery Logs
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Production delivery logs and Test Mode logs are kept strictly separate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              onClick={() => onLogModeChange("production")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                logMode === "production"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Production Logs ({prodCount})
            </button>
            <button
              onClick={() => onLogModeChange("test")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                logMode === "test"
                  ? "bg-white text-aeora-800 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Test Logs ({testCount})
            </button>
          </div>

          <button
            onClick={exportCsv}
            disabled={!logs.length}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>

          {logMode === "test" && testCount > 0 && (
            <button
              onClick={handleClear}
              disabled={clearing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              {clearing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Clear Test Logs
            </button>
          )}
        </div>
      </div>

      {/* Log filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={logSearch}
            onChange={(e) => onLogSearchChange(e.target.value)}
            placeholder="Search logs by name, email, or subject..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
          />
        </div>

        <select
          value={logStatus}
          onChange={(e) => onLogStatusChange(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
          aria-label="Filter logs by status"
        >
          <option value="All">All Statuses</option>
          {logMode === "test" ? (
            <option value="Test Sent">Test Sent</option>
          ) : (
            <option value="Sent">Sent</option>
          )}
          <option value="Failed">Failed</option>
          <option value="Skipped">Skipped</option>
        </select>
      </div>

      {/* Logs table */}
      <div className="table-scroll overflow-x-auto border-t border-slate-100">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-6 py-3">Recipient</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Subject</th>
              {logMode === "test" && <th className="px-4 py-3">Delivered To</th>}
              <th className="px-4 py-3">Date &amp; Time</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-6 py-3">Error Message</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td
                  colSpan={logMode === "test" ? 7 : 6}
                  className="px-6 py-10 text-center text-slate-500"
                >
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-aeora-600" />
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td
                  colSpan={logMode === "test" ? 7 : 6}
                  className="px-6 py-12 text-center text-slate-500"
                >
                  No {logMode === "test" ? "test" : "production"} email logs yet.
                </td>
              </tr>
            ) : (
              logs.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3">
                    <p className="font-semibold text-slate-900">
                      {row.recipient_name}
                    </p>
                    <p className="text-slate-500">{row.recipient_email}</p>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-700">
                    {row.recipient_role}
                  </td>
                  <td className="max-w-[200px] truncate px-4 py-3 text-slate-700">
                    {row.subject}
                  </td>
                  {logMode === "test" && (
                    <td className="px-4 py-3 text-aeora-700">
                      {row.delivered_to || "—"}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {row.sent_at}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                        STATUS_STYLE[row.status] ||
                        "bg-slate-100 text-slate-700 ring-slate-200"
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="max-w-[220px] px-6 py-3 text-rose-600">
                    {row.error_message || (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
