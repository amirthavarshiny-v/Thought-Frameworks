import { fetchLoginActivity } from '../lib/api'
import { formatTime } from '../lib/format'
import { useRemote } from '../lib/hooks'
import type { LoginEvent } from '../types'

const LoginActivity = () => {
  const { data: events, error } = useRemote(fetchLoginActivity, [] as LoginEvent[])
  const activities = events.map((e) => ({ ...e, time: formatTime(e.occurredAt) }))

  return (
    <div className="rounded-2xl border border-[#e8e2d8] bg-white/80 p-6 shadow-sm">

      {/* Header */}
      <div className="mb-7 flex flex-col items-center justify-center gap-3 text-center">

        <div>
          <p className="text-xs tracking-wide text-[#8b8792]">
            ACCESS MONITORING
          </p>

          <h2 className="mt-2 text-xl font-semibold text-[#292633]">
            Login Activity
          </h2>

          <p className="mt-2 text-sm text-[#85818d]">
            Monitor recent organization login activities.
          </p>
        </div>

        <span className="rounded-full bg-[#f0edff] px-4 py-1.5 text-xs font-medium text-[#7560d9]">
          Recent Activity
        </span>

      </div>

      {/* Table */}
      <div className="overflow-x-auto">

        <table className="w-full text-left">

          <thead>
            <tr className="border-b border-[#eee9e1] bg-[#faf8f4] text-xs uppercase tracking-wide text-[#85818d]">

              <th className="px-4 py-4 font-medium">User</th>
              <th className="px-4 py-4 font-medium">Activity</th>
              <th className="px-4 py-4 font-medium">IP Address</th>
              <th className="px-4 py-4 font-medium">Time</th>
              <th className="px-4 py-4 font-medium">Status</th>

            </tr>
          </thead>

          <tbody>
            {activities.map((item) => (

              <tr
                key={item.id}
                className="border-b border-[#f1ede6] last:border-0 hover:bg-[#faf8f4] transition-colors"
              >

                <td className="px-4 py-4">
                  <span className="text-sm font-medium text-[#292633]">
                    {item.user}
                  </span>
                </td>

                <td className="px-4 py-4 text-sm text-[#777381]">
                  {item.activity}
                </td>

                <td className="px-4 py-4 text-sm text-[#777381]">
                  {item.ip}
                </td>

                <td className="px-4 py-4 text-sm text-[#777381]">
                  {item.time}
                </td>

                <td className="px-4 py-4">
                  <span
                    className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${
                      item.status === 'Success'
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-red-50 text-red-500'
                    }`}
                  >
                    {item.status}
                  </span>
                </td>

              </tr>

            ))}
          </tbody>

        </table>

      </div>

      {/* Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-[#eee9e1] pt-4">

        <p className="text-xs text-[#85818d]">
          {error ? 'Couldn’t load login activity' : `Showing ${activities.length} recent records`}
        </p>

        <span className="text-xs font-medium text-[#7560d9]">
          Security Logs
        </span>

      </div>

    </div>
  )
}

export default LoginActivity