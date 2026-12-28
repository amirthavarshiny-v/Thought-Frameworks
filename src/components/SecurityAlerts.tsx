import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react'
import { fetchSecurityAlerts } from '../lib/api'
import { useRemote } from '../lib/hooks'
import type { SecurityAlertItem } from '../types'

const SecurityAlerts = () => {
  const { data: alerts, error } = useRemote(fetchSecurityAlerts, [] as SecurityAlertItem[])

  return (
    <div className="rounded-2xl border border-[#e8e2d8] bg-white/80 p-6 shadow-sm">

      <div className="mb-7 flex flex-col items-center gap-3 text-center">
        <div>
          <p className="text-xs tracking-wide text-[#8b8792]">
            THREAT MONITORING
          </p>

          <h2 className="mt-2 text-xl font-semibold text-[#292633]">
            Security Alerts
          </h2>

          <p className="mt-2 text-sm text-[#85818d]">
            Review potential security issues across your organization.
          </p>
        </div>

        <span className="rounded-full bg-red-50 px-4 py-1.5 text-xs font-medium text-red-500">
          {alerts.filter(alert => alert.status === 'Open').length} Open Alerts
        </span>
      </div>

      <div className="space-y-3">
        {alerts.map((alert) => (
          <div
            key={alert.id}
            className="flex flex-col gap-4 rounded-xl border border-[#eee9e1] bg-[#fffefa] p-4 transition-colors hover:bg-[#faf8f4] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-[#f5f1ff] p-2 text-[#7560d9]">
                {alert.severity === 'High' ? (
                  <ShieldAlert size={20} />
                ) : alert.severity === 'Medium' ? (
                  <AlertTriangle size={20} />
                ) : (
                  <ShieldCheck size={20} />
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#292633]">
                  {alert.title}
                </h3>

                <p className="mt-1 text-xs text-[#85818d]">
                  {alert.description}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <span
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  alert.severity === 'High'
                    ? 'bg-red-50 text-red-500'
                    : alert.severity === 'Medium'
                    ? 'bg-amber-50 text-amber-600'
                    : 'bg-emerald-50 text-emerald-600'
                }`}
              >
                {alert.severity}
              </span>

              <span className="rounded-full bg-[#f0edff] px-3 py-1 text-xs font-medium text-[#7560d9]">
                {alert.status}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 border-t border-[#eee9e1] pt-4">
        <p className="text-xs text-[#85818d]">
          {error ? 'Couldn’t load security alerts' : `Showing ${alerts.length} security alerts`}
        </p>
      </div>

    </div>
  )
}

export default SecurityAlerts