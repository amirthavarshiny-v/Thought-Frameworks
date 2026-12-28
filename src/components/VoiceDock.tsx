import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Pause, Play, Square, Trash2, Upload, X, CircleCheck, Clock3 } from 'lucide-react'
import { uploadVoiceNote } from '../lib/api'

interface Note {
  id: string
  url: string
  blob: Blob
  seconds: number
  status: 'ready' | 'sending' | 'sent' | 'queued'
}

type Phase = 'idle' | 'recording' | 'denied' | 'unsupported'

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export default function VoiceDock({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [notes, setNotes] = useState<Note[]>([])
  const [playing, setPlaying] = useState<string | null>(null)

  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const timer = useRef<number | null>(null)
  const startedAt = useRef(0)
  const audio = useRef<HTMLAudioElement | null>(null)
  const notesRef = useRef<Note[]>([])
  notesRef.current = notes

  const cleanupStream = () => {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    if (timer.current) window.clearInterval(timer.current)
    timer.current = null
  }

  useEffect(
    () => () => {
      cleanupStream()
      audio.current?.pause()
      notesRef.current.forEach((n) => URL.revokeObjectURL(n.url))
    },
    [],
  )

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setPhase('unsupported')
      return
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.current = s
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : ''
      const rec = new MediaRecorder(s, mime ? { mimeType: mime } : undefined)
      chunks.current = []
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data)
      rec.onstop = () => {
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' })
        const seconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000))
        setNotes((prev) => [
          { id: crypto.randomUUID(), url: URL.createObjectURL(blob), blob, seconds, status: 'ready' },
          ...prev,
        ])
        cleanupStream()
        setPhase('idle')
        setElapsed(0)
      }
      recorder.current = rec
      startedAt.current = Date.now()
      rec.start()
      setPhase('recording')
      timer.current = window.setInterval(() => setElapsed(Math.round((Date.now() - startedAt.current) / 1000)), 250)
    } catch {
      cleanupStream()
      setPhase('denied')
    }
  }, [])

  const stop = () => recorder.current?.state === 'recording' && recorder.current.stop()

  const togglePlay = (n: Note) => {
    if (playing === n.id) {
      audio.current?.pause()
      setPlaying(null)
      return
    }
    audio.current?.pause()
    const a = new Audio(n.url)
    a.onended = () => setPlaying(null)
    audio.current = a
    void a.play()
    setPlaying(n.id)
  }

  const remove = (n: Note) => {
    if (playing === n.id) {
      audio.current?.pause()
      setPlaying(null)
    }
    URL.revokeObjectURL(n.url)
    setNotes((prev) => prev.filter((x) => x.id !== n.id))
  }

  const upload = async (n: Note) => {
    setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, status: 'sending' } : x)))
    const res = await uploadVoiceNote(n.blob)
    setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, status: res } : x)))
  }

  if (!open) return null
  const recording = phase === 'recording'

  return (
    <div
      role="dialog"
      aria-label="Voice notes"
      className="fixed bottom-5 right-5 z-50 w-[min(380px,calc(100vw-2.5rem))] animate-fade-up overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_30px_80px_-20px_rgb(var(--ink)/0.45)]"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div>
          <div className="eyebrow">Voice</div>
          <div className="font-display text-base font-semibold">Dictate an instruction</div>
        </div>
        <button onClick={onClose} className="icon-btn !h-8 !w-8" aria-label="Close voice panel">
          <X size={16} />
        </button>
      </div>

      <div className="flex flex-col items-center gap-4 px-5 py-6">
        <div className="flex h-12 items-center gap-1" aria-hidden>
          {Array.from({ length: 28 }).map((_, i) => (
            <span
              key={i}
              className={`w-1 origin-center rounded-full ${recording ? 'animate-bar-dance bg-danger' : 'bg-line'}`}
              style={{
                height: `${14 + ((i * 37) % 30)}px`,
                animationDelay: `${(i % 7) * 90}ms`,
                transform: recording ? undefined : 'scaleY(0.5)',
              }}
            />
          ))}
        </div>
        <div className="tabular font-mono text-2xl font-medium">{fmt(elapsed)}</div>

        <button
          onClick={recording ? stop : start}
          className={`flex h-16 w-16 items-center justify-center rounded-full text-white transition active:scale-95 ${
            recording ? 'animate-pulse-ring bg-danger' : 'bg-brand shadow-lift hover:brightness-110 dark:text-[#0b0a12]'
          }`}
          aria-label={recording ? 'Stop recording' : 'Start recording'}
        >
          {recording ? <Square size={22} fill="currentColor" /> : <Mic size={24} />}
        </button>

        <p className="min-h-[32px] text-center text-xs leading-relaxed text-muted">
          {phase === 'denied' && 'Microphone access was blocked. Allow it in your browser’s site settings and try again.'}
          {phase === 'unsupported' && 'This browser does not support in-page recording.'}
          {phase === 'idle' && 'Tap to record through your microphone. Notes stay on this device until you upload them.'}
          {recording && 'Recording… tap the square to finish.'}
        </p>
      </div>

      {notes.length > 0 && (
        <ul className="max-h-60 divide-y divide-line overflow-y-auto border-t border-line">
          {notes.map((n) => (
            <li key={n.id} className="flex items-center gap-2 px-4 py-3">
              <button onClick={() => togglePlay(n)} className="icon-btn !h-9 !w-9" aria-label={playing === n.id ? 'Pause' : 'Play'}>
                {playing === n.id ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold">Voice note</div>
                <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-muted">
                  {fmt(n.seconds)}
                  {n.status === 'sent' && (
                    <span className="flex items-center gap-1 text-ok">
                      <CircleCheck size={11} /> sent
                    </span>
                  )}
                  {n.status === 'queued' && (
                    <span className="flex items-center gap-1 text-warn">
                      <Clock3 size={11} /> backend offline
                    </span>
                  )}
                  {n.status === 'sending' && <span>sending…</span>}
                </div>
              </div>
              <button
                onClick={() => upload(n)}
                disabled={n.status === 'sending' || n.status === 'sent'}
                className="icon-btn !h-9 !w-9 disabled:opacity-40"
                aria-label="Upload voice note"
              >
                <Upload size={15} />
              </button>
              <button onClick={() => remove(n)} className="icon-btn !h-9 !w-9 hover:!text-danger" aria-label="Delete voice note">
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
