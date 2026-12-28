import { ShieldCheck, LogIn, AlertTriangle } from 'lucide-react'
import { fetchSecurityOverview } from '../lib/api'
import { useRemote } from '../lib/hooks'

const SecurityOverview = () => {
  const { data } = useRemote(fetchSecurityOverview, null)
  const show = (n?: number) => (n === undefined ? '—' : n.toLocaleString())

  const stats = [
    {
      title: 'Total Logins',
      value: show(data?.totalLogins),
      description: 'Successful login records',
      icon: LogIn,
      color: 'emerald',
    },
    {
      title: 'Failed Login Attempts',
      value: show(data?.failedLogins),
      description: 'Unsuccessful login attempts',
      icon: ShieldCheck,
      color: 'amber',
    },
    {
      title: 'Security Alerts',
      value: show(data?.securityAlerts),
      description: 'Alerts requiring attention',
      icon: AlertTriangle,
      color: 'red',
    },
  ]

  return (
    <div className="space-y-5">

      <div>
        <p className="text-xs text-[#8b8792]">
          ORGANIZATION SECURITY
        </p>

        <h2 className="mt-1 text-xl font-semibold text-[#292633]">
          Security Overview
        </h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {stats.map((item) => {
          const Icon = item.icon

          const styles = {
            emerald: {
              border: 'border-l-emerald-500',
              icon: 'bg-emerald-50 text-emerald-600',
            },
            amber: {
              border: 'border-l-amber-500',
              icon: 'bg-amber-50 text-amber-600',
            },
            red: {
              border: 'border-l-red-500',
              icon: 'bg-red-50 text-red-500',
            },
          }

          const style = styles[item.color as keyof typeof styles]

          return (
            <div
              key={item.title}
              className={`rounded-2xl border border-[#e8e2d8] border-l-4 ${style.border} bg-white/80 p-5 shadow-sm`}
            >
              <div className="flex items-center justify-between">

                <p className="text-sm font-medium text-[#777381]">
                  {item.title}
                </p>

                <div className={`rounded-xl p-2 ${style.icon}`}>
                  <Icon size={20} />
                </div>

              </div>

              <h3 className="mt-5 text-3xl font-bold text-[#292633]">
                {item.value}
              </h3>

              <p className="mt-2 text-xs text-[#85818d]">
                {item.description}
              </p>

            </div>
          )
        })}

      </div>
    </div>
  )
}

export default SecurityOverview