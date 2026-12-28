
import { useState } from 'react'

type Props = {
  onClose: () => void
  onCreate: (name: string, unit: string, owner: string) => void | Promise<void>
}

export default function CreateProjectModal({ onClose, onCreate }: Props) {
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('')
  const [owner, setOwner] = useState('')

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || !unit.trim()) return
          onCreate(name.trim(), unit.trim(), owner.trim())
        }}
        className="w-full max-w-md space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-lift"
      >
        <h2 className="font-display text-xl font-bold">Create New Project</h2>

        <label className="block text-sm">
          Project Name *
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter project name"
            className="mt-2 w-full rounded-xl border border-line bg-raised p-3"
          />
        </label>

        <label className="block text-sm">
          Business Unit *
          <input
            required
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Enter business unit"
            className="mt-2 w-full rounded-xl border border-line bg-raised p-3"
          />
        </label>

        <label className="block text-sm">
          Project Owner
          <input
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            placeholder="Enter owner name (optional)"
            className="mt-2 w-full rounded-xl border border-line bg-raised p-3"
          />
        </label>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-primary">
            Create Project
          </button>
        </div>
      </form>
    </div>
  )
}
