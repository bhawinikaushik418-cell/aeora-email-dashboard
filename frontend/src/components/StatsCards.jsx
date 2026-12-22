import React from "react";
import { Users, MailCheck, Clock, AlertTriangle } from "lucide-react";

export default function StatsCards({ stats, loading }) {
  const roles = stats?.roles || { Client: 0, Therapist: 0, Trainee: 0 };

  const cards = [
    {
      title: "Total Recipients",
      value: stats?.total_recipients ?? 0,
      subtitle: `${roles.Client} Clients · ${roles.Therapist} Therapists · ${roles.Trainee} Trainees`,
      icon: Users,
      accent: "bg-aeora-50 text-aeora-700 ring-aeora-100",
    },
    {
      title: "Total Emails Sent",
      value: stats?.total_sent ?? 0,
      subtitle:
        stats?.test_sent_count > 0
          ? `${stats.test_sent_count} test email(s) logged separately`
          : "Production emails delivered",
      icon: MailCheck,
      accent: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    },
    {
      title: "Pending Emails",
      value: stats?.pending_emails ?? 0,
      subtitle: "Ready to be emailed",
      icon: Clock,
      accent: "bg-amber-50 text-amber-700 ring-amber-100",
    },
    {
      title: "Failed Emails",
      value: stats?.failed_emails ?? 0,
      subtitle:
        (stats?.failed_emails ?? 0) > 0
          ? "Check Email Logs for details"
          : "No delivery failures",
      icon: AlertTriangle,
      accent: "bg-rose-50 text-rose-700 ring-rose-100",
    },
  ];

  return (
    <section id="overview" className="scroll-mt-32">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:border-aeora-200 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {card.title}
                  </p>
                  <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                    {loading ? "—" : card.value}
                  </p>
                </div>
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${card.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">{card.subtitle}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
