import { useState } from 'react'
import {
  Copy,
  Check,
  UserPlus,
  Shield,
  User,
  LogOut,
  Clock,
  Share2,
} from 'lucide-react'

function formatTs(ts) {
  if (!ts) return '—'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ts
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function MembersPanel({
  trip,
  currentMember,
  isAdmin,
  isLocalMode,
  onSelectActiveDemoMember,
  onAddMember,
  onUpdateRole,
  onLeaveTrip,
}) {
  const [copiedCode, setCopiedCode] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState('member')
  const [newJoinDate, setNewJoinDate] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const members = trip.members || []
  const activeCount = members.filter((m) => !m.left_at).length

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${encodeURIComponent(trip.invite_code)}`
      : `?invite=${trip.invite_code}`

  function copyText(text, setter) {
    navigator.clipboard?.writeText(text)
    setter(true)
    setTimeout(() => setter(false), 2000)
  }

  async function handleAddMember(e) {
    e.preventDefault()
    setError('')
    if (!newName.trim()) {
      setError('Enter the traveler’s name.')
      return
    }
    setBusy(true)
    try {
      await onAddMember({
        display_name: newName.trim(),
        role: newRole,
        joined_at: newJoinDate || new Date().toISOString(),
      })
      setNewName('')
      setNewJoinDate('')
      setShowAddForm(false)
    } catch (err) {
      setError(err.message || 'Could not add member.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Shareable Invite Banner */}
      <div className="rounded-3xl border border-[#d6e2d4] bg-[#eef4ed] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#4e6d56]">INVITE TRAVELERS</p>
            <h3 className="mt-1 text-xl font-semibold text-[#1e3d2f]">
              Shareable code: <span className="font-mono tracking-wider">{trip.invite_code}</span>
            </h3>
            <p className="mt-1 text-xs text-[#4f6856]">
              Anyone joining with this code gets an automatic join timestamp so past expenses stay fair.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copyText(trip.invite_code, setCopiedCode)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#c3d5c5] bg-white px-4 py-2 text-xs font-medium text-[#234c3b] transition hover:bg-[#f7faf7]"
            >
              {copiedCode ? <Check size={14} /> : <Copy size={14} />}
              {copiedCode ? 'Code copied' : 'Copy code'}
            </button>
            <button
              type="button"
              onClick={() => copyText(inviteUrl, setCopiedLink)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#234c3b] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#183b2c]"
            >
              {copiedLink ? <Check size={14} /> : <Share2 size={14} />}
              {copiedLink ? 'Invite link copied' : 'Copy invite link'}
            </button>
          </div>
        </div>
      </div>

      {/* Header + Add Member */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-[#202b25]">
            Trip Crew ({activeCount} active / {members.length} total)
          </h3>
          <p className="text-xs text-[#777c72]">
            Join and leave timestamps govern automatic expense eligibility.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && !trip.is_closed && (
            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#234c3b] px-4 py-2 text-xs font-medium text-white hover:bg-[#183b2c]"
            >
              <UserPlus size={14} /> Add traveler
            </button>
          )}
          {currentMember && !currentMember.left_at && !trip.is_closed && (
            <button
              type="button"
              onClick={() => onLeaveTrip(currentMember.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e6cfc9] bg-white px-4 py-2 text-xs font-medium text-[#9f3f30] hover:bg-[#fdf2f0]"
            >
              <LogOut size={14} /> Leave trip
            </button>
          )}
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddMember}
          className="rounded-3xl border border-[#dce2d6] bg-[#f4f6f0] p-5"
        >
          <h4 className="mb-3 text-sm font-semibold text-[#234c3b]">Add traveler to roster</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#47534a]">Name *</label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Siddharth"
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#47534a]">Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#234c3b]"
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#47534a]">Join date & time (optional)</label>
              <input
                type="datetime-local"
                value={newJoinDate}
                onChange={(e) => setNewJoinDate(e.target.value)}
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3 py-2 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>
          </div>
          {error && <p className="mt-2 text-xs text-[#9c3227]">{error}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-full border border-[#d4d8cd] bg-white px-4 py-1.5 text-xs font-medium text-[#5c655d]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-[#234c3b] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#183b2c]"
            >
              {busy ? 'Adding...' : 'Add member'}
            </button>
          </div>
        </form>
      )}

      {/* Member Cards */}
      <div className="grid gap-3 sm:grid-cols-2">
        {members.map((m) => {
          const isLeft = Boolean(m.left_at)
          const isMe = currentMember?.id === m.id

          return (
            <div
              key={m.id}
              className={`rounded-2xl border p-4 transition ${
                isLeft
                  ? 'border-[#e7e5dc] bg-[#f4f3ed] opacity-85'
                  : 'border-[#e9e8df] bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold ${
                      isLeft
                        ? 'bg-[#e4e3da] text-[#6d7269]'
                        : 'bg-[#e3ece4] text-[#234c3b]'
                    }`}
                  >
                    {m.display_name.slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[#202b25]">{m.display_name}</span>
                      {isMe && (
                        <span className="rounded-full bg-[#234c3b] px-2 py-0.5 text-[10px] font-semibold text-white">
                          Active viewer
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          m.role === 'admin'
                            ? 'bg-[#e9f0ea] text-[#234c3b]'
                            : 'bg-[#f1f2ec] text-[#667067]'
                        }`}
                      >
                        {m.role === 'admin' ? <Shield size={10} /> : <User size={10} />}
                        {m.role}
                      </span>
                      {isLeft && (
                        <span className="rounded-full bg-[#f8e7e4] px-2 py-0.5 text-[10px] font-semibold text-[#9d4335]">
                          Left trip
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 space-y-0.5 text-[11px] text-[#777c72]">
                      <p className="flex items-center gap-1">
                        <Clock size={11} /> Joined: {formatTs(m.joined_at)}
                      </p>
                      {m.left_at && (
                        <p className="flex items-center gap-1 text-[#9d4335]">
                          <Clock size={11} /> Left: {formatTs(m.left_at)}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  {isAdmin && !isLeft && !trip.is_closed && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateRole(m.id, m.role === 'admin' ? 'member' : 'admin')
                      }
                      className="rounded-full border border-[#dfe4da] px-2.5 py-1 text-[11px] font-medium text-[#475f4c] hover:bg-[#f2f5ef]"
                    >
                      {m.role === 'admin' ? 'Make member' : 'Make admin'}
                    </button>
                  )}

                  {isLocalMode && !isMe && (
                    <button
                      type="button"
                      onClick={() => onSelectActiveDemoMember(m.id)}
                      className="rounded-full border border-[#e3e5db] bg-[#fafaf6] px-2.5 py-1 text-[11px] font-medium text-[#647367] hover:border-[#234c3b] hover:text-[#234c3b]"
                    >
                      View as {m.display_name.split(' ')[0]}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
