import React, { useRef, useState } from "react";
import {
  Search,
  UserPlus,
  Upload,
  Download,
  Pencil,
  Trash2,
  X,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { api } from "../api";

const ROLE_BADGE = {
  Client: "bg-sky-50 text-sky-700 ring-sky-200",
  Therapist: "bg-purple-50 text-purple-700 ring-purple-200",
  Trainee: "bg-teal-50 text-teal-700 ring-teal-200",
};

const STATUS_BADGE = {
  Pending: "bg-amber-50 text-amber-700 ring-amber-200",
  Sent: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Failed: "bg-rose-50 text-rose-700 ring-rose-200",
};

const EMPTY_FORM = { name: "", email: "", role: "Client", status: "Pending" };

export default function RecipientSection({
  recipients,
  loading,
  search,
  onSearchChange,
  roleFilter,
  onRoleFilterChange,
  statusFilter,
  onStatusFilterChange,
  onChanged,
  notify,
}) {
  const fileInputRef = useRef(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecipient, setEditingRecipient] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploadReport, setUploadReport] = useState(null);

  const openAddModal = () => {
    setEditingRecipient(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setModalOpen(true);
  };

  const openEditModal = (rec) => {
    setEditingRecipient(rec);
    setForm({
      name: rec.name,
      email: rec.email,
      role: rec.role,
      status: rec.status,
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSaveRecipient = async (e) => {
    e.preventDefault();
    setFormError("");

    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim();
    if (!trimmedName) {
      setFormError("Please enter the recipient's name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      if (editingRecipient) {
        await api.updateRecipient(editingRecipient.id, {
          name: trimmedName,
          email: trimmedEmail,
          role: form.role,
          status: form.status,
        });
        notify("Recipient updated successfully.", "success");
      } else {
        await api.createRecipient({
          name: trimmedName,
          email: trimmedEmail,
          role: form.role,
        });
        notify("Recipient added successfully.", "success");
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteRecipient(deleteTarget.id);
      notify(`Deleted ${deleteTarget.name}.`, "success");
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setDeleting(false);
    }
  };

  const processUploadFile = async (file) => {
    if (!file) return;
    setUploading(true);
    setUploadReport(null);
    try {
      const result = await api.uploadExcel(file);
      setUploadReport(result);
      notify(
        `Imported ${result.added_count} recipient(s)${
          result.skipped_count ? ` (${result.skipped_count} skipped)` : ""
        }.`,
        result.added_count > 0 ? "success" : "info"
      );
      await onChanged();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processUploadFile(file);
  };

  return (
    <section
      id="recipients"
      className="scroll-mt-32 rounded-2xl border border-slate-200/80 bg-white shadow-sm"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Recipient Management
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Add, edit, filter, or upload Excel files of Clients, Therapists, and Trainees.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={async () => {
              try {
                await api.downloadSampleExcel();
              } catch (err) {
                notify(err.message, "error");
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Sample Excel
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-aeora-200 bg-aeora-50 px-3.5 py-2 text-xs font-semibold text-aeora-800 transition hover:bg-aeora-100 disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            Upload Excel / CSV
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => processUploadFile(e.target.files?.[0])}
          />
          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-aeora-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-aeora-800"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Recipient
          </button>
        </div>
      </div>

      {/* Drag & drop zone */}
      <div className="px-6 pt-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-4 text-center transition sm:flex-row sm:gap-3 ${
            dragActive
              ? "border-aeora-500 bg-aeora-50"
              : "border-slate-200 bg-slate-50/60 hover:border-aeora-300 hover:bg-aeora-50/40"
          }`}
        >
          <FileSpreadsheet className="h-5 w-5 text-aeora-600" />
          <p className="text-xs text-slate-600">
            <span className="font-semibold text-aeora-700">
              Click to upload or drag & drop
            </span>{" "}
            an Excel (`.xlsx`) or CSV file with columns:{" "}
            <span className="font-semibold text-slate-800">Name</span>,{" "}
            <span className="font-semibold text-slate-800">Email</span>,{" "}
            <span className="font-semibold text-slate-800">Role</span>{" "}
            (duplicates & invalid emails are detected automatically).
          </p>
        </div>

        {/* Upload summary report */}
        {uploadReport && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {uploadReport.added_count > 0 ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                )}
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {uploadReport.message}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Added: <strong>{uploadReport.added_count}</strong> ·
                    Duplicates skipped:{" "}
                    <strong>{uploadReport.summary.duplicate_count}</strong> ·
                    Invalid skipped:{" "}
                    <strong>{uploadReport.summary.invalid_count}</strong> ·
                    Blank rows ignored:{" "}
                    <strong>{uploadReport.summary.empty_rows_ignored}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setUploadReport(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                aria-label="Close import summary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {uploadReport.skipped_rows?.length > 0 && (
              <div className="table-scroll mt-3 max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-3 py-1.5 font-semibold">Row</th>
                      <th className="px-3 py-1.5 font-semibold">Name</th>
                      <th className="px-3 py-1.5 font-semibold">Email</th>
                      <th className="px-3 py-1.5 font-semibold">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {uploadReport.skipped_rows.map((row, idx) => (
                      <tr key={`${row.row}-${idx}`}>
                        <td className="px-3 py-1.5 text-slate-500">{row.row}</td>
                        <td className="px-3 py-1.5 text-slate-800">{row.name}</td>
                        <td className="px-3 py-1.5 text-slate-600">{row.email}</td>
                        <td className="px-3 py-1.5 text-amber-700">{row.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Role pills */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {["All", "Client", "Therapist", "Trainee"].map((role) => (
              <button
                key={role}
                onClick={() => onRoleFilterChange(role)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  roleFilter === role
                    ? "bg-white text-aeora-800 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {role === "All" ? "All Roles" : `${role}s`}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
            aria-label="Filter by status"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Sent">Sent</option>
            <option value="Failed">Failed</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="table-scroll overflow-x-auto border-t border-slate-100">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-6 py-3">Name</th>
              <th className="px-6 py-3">Email Address</th>
              <th className="px-6 py-3">Role</th>
              <th className="px-6 py-3">Email Status</th>
              <th className="px-6 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-6 py-10 text-center text-slate-500">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-aeora-600" />
                  <p className="mt-2 text-xs">Loading recipients...</p>
                </td>
              </tr>
            ) : recipients.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    No recipients found
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Try clearing your filters, adding a recipient manually, or uploading an Excel file.
                  </p>
                </td>
              </tr>
            ) : (
              recipients.map((rec) => (
                <tr key={rec.id} className="transition hover:bg-slate-50/70">
                  <td className="px-6 py-3.5 font-medium text-slate-900">
                    {rec.name}
                  </td>
                  <td className="px-6 py-3.5 text-slate-600">{rec.email}</td>
                  <td className="px-6 py-3.5">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                        ROLE_BADGE[rec.role] || "bg-slate-100 text-slate-700 ring-slate-200"
                      }`}
                    >
                      {rec.role}
                    </span>
                  </td>
                  <td className="px-6 py-3.5">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                        STATUS_BADGE[rec.status] || "bg-slate-100 text-slate-700 ring-slate-200"
                      }`}
                    >
                      {rec.status}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => openEditModal(rec)}
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-aeora-50 hover:text-aeora-700"
                        title="Edit recipient"
                        aria-label={`Edit ${rec.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(rec)}
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                        title="Delete recipient"
                        aria-label={`Delete ${rec.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingRecipient ? "Edit Recipient" : "Add New Recipient"}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRecipient} className="mt-5 space-y-4">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Aarav Sharma"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="e.g., aarav@example.com"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Role
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
                  >
                    <option value="Client">Client</option>
                    <option value="Therapist">Therapist</option>
                    <option value="Trainee">Trainee</option>
                  </select>
                </div>

                {editingRecipient && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Email Status
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Sent">Sent</option>
                      <option value="Failed">Failed</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-aeora-700 px-4 py-2 text-xs font-semibold text-white hover:bg-aeora-800 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingRecipient ? "Save Changes" : "Add Recipient"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Delete Recipient?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Remove <strong>{deleteTarget.name}</strong> ({deleteTarget.email}) from Aeora? Existing email logs will remain intact.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
