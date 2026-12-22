import React, { useMemo, useRef, useState } from "react";
import { Save, Eye, Sparkles, Loader2, Check } from "lucide-react";

function renderPreviewText(text, name, role) {
  return (text || "")
    .replaceAll("{{name}}", name)
    .replaceAll("{{Name}}", name)
    .replaceAll("{{NAME}}", name)
    .replaceAll("{{role}}", role)
    .replaceAll("{{Role}}", role);
}

export default function TemplateSection({
  subject,
  body,
  updatedAt,
  onSubjectChange,
  onBodyChange,
  onSave,
  saving,
  dirty,
  testMode,
  recipients,
}) {
  const bodyRef = useRef(null);
  const [selectedPreviewId, setSelectedPreviewId] = useState("sample");

  const previewTarget = useMemo(() => {
    if (selectedPreviewId === "sample") {
      return recipients[0] || { name: "Aarav Sharma", role: "Client", email: "aarav.sharma@example.com" };
    }
    return (
      recipients.find((r) => String(r.id) === String(selectedPreviewId)) || {
        name: "Aarav Sharma",
        role: "Client",
        email: "aarav.sharma@example.com",
      }
    );
  }, [selectedPreviewId, recipients]);

  const renderedSubject = renderPreviewText(subject, previewTarget.name, previewTarget.role);
  const renderedBody = renderPreviewText(body, previewTarget.name, previewTarget.role);

  const insertPlaceholder = (token) => {
    const el = bodyRef.current;
    if (!el) {
      onBodyChange(`${body}${token}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const updated = `${body.slice(0, start)}${token}${body.slice(end)}`;
    onBodyChange(updated);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  return (
    <section
      id="template"
      className="scroll-mt-32 rounded-2xl border border-slate-200/80 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Email Template Editor
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            One shared template personalized individually with placeholders like{" "}
            <code className="rounded bg-aeora-50 px-1.5 py-0.5 text-xs font-semibold text-aeora-800">
              {"{{name}}"}
            </code>
            .
          </p>
        </div>

        <div className="flex items-center gap-3">
          {updatedAt && !dirty && (
            <span className="hidden items-center gap-1 text-xs text-slate-400 sm:inline-flex">
              <Check className="h-3.5 w-3.5 text-emerald-500" />
              Saved {updatedAt}
            </span>
          )}
          <button
            onClick={onSave}
            disabled={saving || !subject.trim() || !body.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-aeora-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-aeora-800 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {dirty ? "Save Template" : "Saved"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-2">
        {/* Editor column */}
        <div className="space-y-4">
          <div>
            <label
              htmlFor="template-subject"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Email Subject
            </label>
            <input
              id="template-subject"
              type="text"
              value={subject}
              onChange={(e) => onSubjectChange(e.target.value)}
              placeholder="Welcome to Aeora!"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="template-body"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Email Body
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => insertPlaceholder("{{name}}")}
                  className="inline-flex items-center gap-1 rounded-full border border-aeora-200 bg-aeora-50 px-2.5 py-0.5 text-[11px] font-semibold text-aeora-800 transition hover:bg-aeora-100"
                >
                  <Sparkles className="h-3 w-3" />
                  Insert {"{{name}}"}
                </button>
                <button
                  type="button"
                  onClick={() => insertPlaceholder("{{role}}")}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  + {"{{role}}"}
                </button>
              </div>
            </div>
            <textarea
              ref={bodyRef}
              id="template-body"
              rows={9}
              value={body}
              onChange={(e) => onBodyChange(e.target.value)}
              placeholder="Hello {{name}},&#10;&#10;Thank you for connecting with Aeora."
              className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 focus:border-aeora-500 focus:outline-none focus:ring-2 focus:ring-aeora-100"
            />
          </div>
        </div>

        {/* Live preview column */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/70">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <Eye className="h-4 w-4 text-aeora-600" />
              Live Email Preview
            </div>
            <select
              value={selectedPreviewId}
              onChange={(e) => setSelectedPreviewId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 focus:border-aeora-500 focus:outline-none"
              aria-label="Choose recipient for preview"
            >
              <option value="sample">
                Preview as: {previewTarget.name}
              </option>
              {recipients.slice(0, 25).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.role})
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 p-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="space-y-1.5 border-b border-slate-100 pb-3 text-xs">
                <p className="text-slate-500">
                  <span className="font-semibold text-slate-700">To:</span>{" "}
                  {previewTarget.name}{" "}
                  <span className="text-slate-400">
                    ({testMode ? "test address in Test Mode" : previewTarget.email})
                  </span>
                </p>
                <p className="text-slate-800">
                  <span className="font-semibold text-slate-700">Subject:</span>{" "}
                  <span className="font-medium">
                    {testMode ? `[TEST] ${renderedSubject}` : renderedSubject}
                  </span>
                </p>
              </div>

              {testMode && (
                <div className="mt-3 rounded-lg border border-aeora-200 bg-aeora-50 px-3 py-2 text-[11px] text-aeora-800">
                  <strong>TEST MODE NOTICE:</strong> This message is marked as{" "}
                  <code>[TEST]</code> and will only be sent to your configured test email.
                </div>
              )}

              <div className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {renderedBody || (
                  <span className="italic text-slate-400">
                    Your email body preview will appear here...
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
