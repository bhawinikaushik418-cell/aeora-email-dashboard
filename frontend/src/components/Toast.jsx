import React from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

const STYLES = {
  success: {
    wrap: "bg-emerald-50 border-emerald-200 text-emerald-900",
    icon: <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />,
  },
  error: {
    wrap: "bg-rose-50 border-rose-200 text-rose-900",
    icon: <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />,
  },
  info: {
    wrap: "bg-aeora-50 border-aeora-200 text-aeora-900",
    icon: <Info className="h-5 w-5 text-aeora-600 shrink-0" />,
  },
};

export default function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0">
      {toasts.map((toast) => {
        const style = STYLES[toast.type] || STYLES.info;
        return (
          <div
            key={toast.id}
            role="status"
            className={`flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg transition-all ${style.wrap}`}
          >
            {style.icon}
            <p className="flex-1 text-sm font-medium leading-snug">
              {toast.message}
            </p>
            <button
              onClick={() => onDismiss(toast.id)}
              className="rounded-md p-0.5 opacity-60 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
