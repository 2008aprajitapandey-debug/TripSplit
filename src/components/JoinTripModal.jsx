import { useState } from 'react'
import { X, Ticket, ArrowRight } from 'lucide-react'

export default function JoinTripModal({ isOpen, initialCode = '', onClose, onJoin }) {
  const [inviteCode, setInviteCode] = useState(initialCode)
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!isOpen) return null

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!inviteCode.trim()) {
      setError('Please enter an invitation code.')
      return
    }
    if (!displayName.trim()) {
      setError('Please enter your name so your group knows who joined.')
      return
    }

    setSubmitting(true)
    try {
      await onJoin({ inviteCode: inviteCode.trim(), displayName: displayName.trim() })
      setDisplayName('')
      onClose()
    } catch (err) {
      setError(err.message || 'Could not join trip.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251d]/55 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-[#e4e5d9] bg-[#fbfaf6] p-6 shadow-2xl sm:p-7">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold tracking-widest text-[#7b8c79]">INVITATION</p>
            <h2 className="mt-1 text-2xl font-semibold text-[#202b25]">Join a trip</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#6c756c] transition hover:bg-[#eaece5]"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Invitation code</label>
            <div className="relative">
              <Ticket size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64836e]" />
              <input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="e.g. GOA-2027"
                className="w-full rounded-xl border border-[#e1e3d9] bg-white py-2.5 pl-10 pr-4 font-mono text-sm uppercase tracking-wider outline-none focus:border-[#234c3b]"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[#7c8379]">
              Sample codes in demo mode: <span className="font-semibold text-[#234c3b]">GOA-2027</span> or{' '}
              <span className="font-semibold text-[#234c3b]">MNL-2027</span>
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Your display name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Tara"
              className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
            />
          </div>

          <p className="rounded-xl bg-[#f1f3eb] px-3.5 py-2.5 text-xs leading-5 text-[#516254]">
            Your join timestamp is recorded automatically so you aren&apos;t charged for expenses logged before you arrived (unless an admin explicitly includes you).
          </p>

          {error && (
            <p className="rounded-xl bg-[#fceceb] px-3.5 py-2.5 text-xs font-medium text-[#9c3227]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#234c3b] py-3.5 text-sm font-medium text-white transition hover:bg-[#183b2c] disabled:opacity-60"
          >
            {submitting ? 'Joining...' : 'Join trip'} <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  )
}
