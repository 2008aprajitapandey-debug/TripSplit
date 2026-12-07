import { useState } from 'react'
import { X, Database, CheckCircle2, AlertCircle, RotateCcw, LogOut, KeyRound } from 'lucide-react'
import { supabase, isSupabaseConfigured } from '../lib/supabase.js'

export default function AuthAndSetupModal({
  isOpen,
  onClose,
  user,
  onAuthChange,
  onResetDemo,
}) {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  if (!isOpen) return null

  async function handleAuthSubmit(e) {
    e.preventDefault()
    if (!supabase) return
    setError('')
    setMessage('')
    setLoading(true)

    try {
      if (mode === 'signup') {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() || email.split('@')[0] },
          },
        })
        if (signUpErr) throw signUpErr
        if (data.session) {
          onAuthChange(data.session.user)
          onClose()
        } else {
          setMessage('Account created! Check your email to confirm your address before signing in.')
        }
      } else {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInErr) throw signInErr
        onAuthChange(data.user)
        onClose()
      }
    } catch (err) {
      setError(err.message || 'Authentication failed.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSignOut() {
    if (!supabase) return
    setLoading(true)
    await supabase.auth.signOut()
    onAuthChange(null)
    setLoading(false)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251d]/55 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#e4e5d9] bg-[#fbfaf6] p-6 shadow-2xl sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-[#64836e]">WORKSPACE & SYNC</p>
            <h2 className="mt-1 text-2xl font-semibold text-[#202b25]">
              {isSupabaseConfigured ? 'Supabase Cloud Sync' : 'Local Demo & Supabase Setup'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#6f766c] transition hover:bg-[#eaece5]"
          >
            <X size={20} />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#e3dfc8] bg-[#faf6e8] p-4 text-sm text-[#574f2f]">
              <div className="flex items-start gap-2.5">
                <AlertCircle size={18} className="mt-0.5 shrink-0 text-[#9c7b2c]" />
                <div>
                  <p className="font-semibold">Running in Local Persistent Workspace</p>
                  <p className="mt-1 text-xs leading-5 text-[#6d6544]">
                    Supabase credentials are not configured yet, so TripSplit stores all trips, routes, members, and settlements safely in your browser&apos;s <code className="rounded bg-white/70 px-1">localStorage</code>.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#e6e7dc] bg-white p-4 text-xs leading-5 text-[#49544c]">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[#234c3b]">
                <KeyRound size={15} /> Connect Supabase in 3 steps
              </p>
              <ol className="list-inside list-decimal space-y-1.5">
                <li>
                  Create a project at <span className="font-medium">supabase.com</span> and run <code className="rounded bg-[#f3f4ee] px-1.5 py-0.5">supabase/schema.sql</code> in the SQL Editor.
                </li>
                <li>
                  Copy <code className="rounded bg-[#f3f4ee] px-1.5 py-0.5">.env.example</code> to <code className="rounded bg-[#f3f4ee] px-1.5 py-0.5">.env</code> and fill in:
                  <pre className="mt-1.5 overflow-x-auto rounded-xl bg-[#f6f6f0] p-2.5 text-[11px] text-[#234c3b]">
{`VITE_SUPABASE_URL=https://YOUR_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY`}
                  </pre>
                </li>
                <li>Restart the Vite dev server to enable authenticated multi-user cloud persistence.</li>
              </ol>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e9e8df] pt-4">
              <button
                type="button"
                onClick={() => {
                  onResetDemo()
                  onClose()
                }}
                className="inline-flex items-center gap-2 rounded-full border border-[#d5dbd0] bg-white px-4 py-2.5 text-xs font-medium text-[#3b5946] transition hover:bg-[#f2f4ee]"
              >
                <RotateCcw size={14} /> Reset sample trips
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[#234c3b] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#183b2c]"
              >
                Continue in Local Mode
              </button>
            </div>
          </div>
        ) : user ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-[#cfe2d3] bg-[#edf5ef] p-4">
              <CheckCircle2 className="shrink-0 text-[#234c3b]" size={22} />
              <div>
                <p className="text-sm font-semibold text-[#234c3b]">Connected to Supabase</p>
                <p className="text-xs text-[#4f6c58]">Signed in as {user.email}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handleSignOut}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#dfd2cd] bg-white py-3 text-sm font-medium text-[#8d3d2f] transition hover:bg-[#fdf3f1]"
            >
              <LogOut size={16} /> Sign out (switch to Local Mode)
            </button>
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="flex rounded-full bg-[#ecece3] p-1">
              <button
                type="button"
                onClick={() => setMode('signin')}
                className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                  mode === 'signin' ? 'bg-white text-[#234c3b] shadow-sm' : 'text-[#737a70]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => setMode('signup')}
                className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                  mode === 'signup' ? 'bg-white text-[#234c3b] shadow-sm' : 'text-[#737a70]'
                }`}
              >
                Create account
              </button>
            </div>

            {mode === 'signup' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#47534a]">Your name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Aarav Mehta"
                  className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#47534a]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#47534a]">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            {error && (
              <p className="rounded-xl bg-[#fceceb] px-3.5 py-2.5 text-xs text-[#9c3227]">{error}</p>
            )}
            {message && (
              <p className="rounded-xl bg-[#ebf5ee] px-3.5 py-2.5 text-xs text-[#234c3b]">{message}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#234c3b] py-3 text-sm font-medium text-white transition hover:bg-[#183b2c] disabled:opacity-60"
            >
              <Database size={16} />
              {loading ? 'Please wait...' : mode === 'signin' ? 'Sign in to Cloud Sync' : 'Create Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
