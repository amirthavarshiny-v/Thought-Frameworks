import { fetchAuditLogs } from '../lib/api'
import { formatDate, formatTime } from '../lib/format'
import { useRemote } from '../lib/hooks'
import type { AuditLogEntry } from '../types'

const AuditLogs = ({ refreshKey = 0 }: { refreshKey?: number }) => {
  const { data: entries, error } = useRemote(fetchAuditLogs, [] as AuditLogEntry[], refreshKey)
  const logs = entries.map((e) => ({ ...e, date: formatDate(e.occurredAt), time: formatTime(e.occurredAt) }))

  return (
    <div className="rounded-2xl border border-[#e8e2d8] bg-white/80 p-6 shadow-sm">

      {/* Header */}
      <div className="mb-7 flex flex-col items-center gap-3 text-center">

        <div>
          <p className="text-xs tracking-wide text-[#8b8792]">
            ORGANIZATION MONITORING
          </p>

          <h2 className="mt-2 text-xl font-semibold text-[#292633]">
            Audit Logs
          </h2>

          <p className="mt-2 text-sm text-[#85818d]">
            Track important actions and changes across your organization.
          </p>
        </div>

        <span className="rounded-full bg-[#f0edff] px-4 py-1.5 text-xs font-medium text-[#7560d9]">
          Recent Records
        </span>

      </div>

      {/* Audit Table */}
      <div className="overflow-x-auto">

        <table className="w-full text-left">

          <thead>
            <tr className="border-b border-[#eee9e1] bg-[#faf8f4] text-xs uppercase tracking-wide text-[#85818d]">

              <th className="px-4 py-4 font-medium">User</th>
              <th className="px-4 py-4 font-medium">Action</th>
              <th className="px-4 py-4 font-medium">Details</th>
              <th className="px-4 py-4 font-medium">Date & Time</th>
              <th className="px-4 py-4 font-medium">Status</th>

            </tr>
          </thead>

          <tbody>
            {logs.map((item) => (

              <tr
                key={item.id}
                className="border-b border-[#f1ede6] last:border-0 hover:bg-[#faf8f4] transition-colors"
              >

                <td className="px-4 py-4 text-sm font-medium text-[#292633]">
                  {item.user}
                </td>

                <td className="px-4 py-4 text-sm font-medium text-[#7560d9]">
                  {item.action}
                </td>

                <td className="px-4 py-4 text-sm text-[#777381]">
                  {item.details}
                </td>

                <td className="px-4 py-4">
                  <div className="text-sm text-[#292633]">
                    {item.date}
                  </div>
                  <div className="mt-1 text-xs text-[#85818d]">
                    {item.time}
                  </div>
                </td>

                <td className="px-4 py-4">
                  <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-600">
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
          {error ? 'Couldn’t load audit logs' : `Showing ${logs.length} recent records`}
        </p>

        <span className="text-xs font-medium text-[#7560d9]">
          Audit History
        </span>

      </div>

    </div>
  )
}

export default AuditLogs