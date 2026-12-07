import { useState, useEffect, useMemo } from 'react'
import {
  ArrowUpRight,
  MapPin,
  CalendarDays,
  Users,
  Plus,
  Globe2,
  Ticket,
  Route,
  ReceiptText,
  Sparkles,
  AlertCircle,
} from 'lucide-react'
import { supabase, isSupabaseConfigured } from './lib/supabase.js'
import {
  loadAllTrips,
  createTripRecord,
  joinTripWithCode,
  addTripMember,
  updateMemberRole,
  leaveTripMember,
  toggleTripClosed,
  saveRouteStops,
  saveExpense,
  deleteExpenseRecord,
  toggleSettlementRecord,
  resetLocalDemoWorkspace,
} from './lib/tripStore.js'
import { computeTripLedger, formatMoney } from './lib/finance.js'
import Header from './components/Header.jsx'
import AuthAndSetupModal from './components/AuthAndSetupModal.jsx'
import CreateTripModal from './components/CreateTripModal.jsx'
import JoinTripModal from './components/JoinTripModal.jsx'
import TripDetailView from './components/TripDetailView.jsx'

function formatTripCardDates(start, end) {
  if (!start && !end) return 'Dates to be decided'
  const fmt = (s) => {
    const d = new Date(`${s}T00:00:00`)
    if (Number.isNaN(d.getTime())) return s
    return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
  }
  if (start && end) return `${fmt(start)} – ${fmt(end)}`
  return fmt(start || end)
}

export default function App() {
  const [activeTab, setActiveTab] = useState('Overview')
  const [selectedTripId, setSelectedTripId] = useState(null)
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorBanner, setErrorBanner] = useState('')

  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured)

  const [mobileMenu, setMobileMenu] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showJoinModal, setShowJoinModal] = useState(() =>
    typeof window !== 'undefined' ? Boolean(new URLSearchParams(window.location.search).get('invite')) : false
  )
  const [showAuthModal, setShowAuthModal] = useState(false)
  const [inviteCodeFromUrl] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invite')?.toUpperCase() || ''
      : ''
  )
  const [activeDemoMemberByTrip, setActiveDemoMemberByTrip] = useState({})

  // Subscribe to Supabase Auth state if configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return
    }

    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setUser(data?.session?.user || null)
      setAuthReady(true)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return
      setUser(session?.user || null)
    })

    return () => {
      mounted = false
      listener?.subscription?.unsubscribe()
    }
  }, [])

  // Load trips whenever authReady or user changes
  useEffect(() => {
    if (!authReady) return
    let cancelled = false

    async function fetchTrips() {
      setLoading(true)
      setErrorBanner('')
      try {
        const loaded = await loadAllTrips(user)
        if (!cancelled) setTrips(loaded)
      } catch (err) {
        if (!cancelled) {
          setErrorBanner(err.message || 'Failed to load trips.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchTrips()
    return () => {
      cancelled = true
    }
  }, [authReady, user])

  const isLocalMode = !(isSupabaseConfigured && user)
  const selectedTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) || null,
    [trips, selectedTripId]
  )

  const allExpensesFeed = useMemo(() => {
    const items = []
    for (const trip of trips) {
      const membersMap = new Map((trip.members || []).map((m) => [m.id, m]))
      for (const exp of trip.expenses || []) {
        items.push({
          ...exp,
          tripId: trip.id,
          tripName: trip.name,
          currency: trip.base_currency || 'INR',
          payerName: membersMap.get(exp.payer_member_id)?.display_name || 'Member',
        })
      }
    }
    return items.sort((a, b) => new Date(b.expense_date) - new Date(a.expense_date))
  }, [trips])

  async function handleCreateTrip(payload) {
    const { trip, trips: nextTrips } = await createTripRecord(payload, user)
    setTrips(nextTrips)
    if (trip) {
      setSelectedTripId(trip.id)
      setActiveTab('My trips')
    }
  }

  async function handleJoinTrip(payload) {
    if (isSupabaseConfigured && !user) {
      setShowAuthModal(true)
      throw new Error('Please sign in first to join a cloud-synced trip.')
    }
    const { trip, joinedMember, trips: nextTrips } = await joinTripWithCode(payload, user)
    setTrips(nextTrips)
    if (trip) {
      if (joinedMember) {
        setActiveDemoMemberByTrip((prev) => ({ ...prev, [trip.id]: joinedMember.id }))
      }
      setSelectedTripId(trip.id)
      setActiveTab('My trips')
      // Clean ?invite= from URL after joining
      if (window.location.search.includes('invite=')) {
        window.history.replaceState({}, '', window.location.pathname)
      }
    }
  }

  async function handleSaveStops(tripId, stops) {
    const nextTrips = await saveRouteStops(tripId, stops, user)
    setTrips(nextTrips)
  }

  async function handleSaveExpense(tripId, payload, existingId) {
    const nextTrips = await saveExpense(tripId, payload, existingId, user)
    setTrips(nextTrips)
  }

  async function handleDeleteExpense(tripId, expenseId) {
    const nextTrips = await deleteExpenseRecord(tripId, expenseId, user)
    setTrips(nextTrips)
  }

  async function handleAddMember(tripId, payload) {
    const nextTrips = await addTripMember(tripId, payload, user)
    setTrips(nextTrips)
  }

  async function handleUpdateRole(tripId, memberId, role) {
    const nextTrips = await updateMemberRole(tripId, memberId, role, user)
    setTrips(nextTrips)
  }

  async function handleLeaveTrip(tripId, memberId) {
    const nextTrips = await leaveTripMember(tripId, memberId, user)
    setTrips(nextTrips)
  }

  async function handleToggleSettlementPaid(tripId, tx, isCurrentlySettled) {
    const nextTrips = await toggleSettlementRecord(tripId, tx, isCurrentlySettled, user)
    setTrips(nextTrips)
  }

  async function handleToggleCloseTrip(tripId, isClosed) {
    const nextTrips = await toggleTripClosed(tripId, isClosed, user)
    setTrips(nextTrips)
  }

  function handleResetDemo() {
    const fresh = resetLocalDemoWorkspace()
    setTrips(fresh)
    setSelectedTripId(null)
    setActiveDemoMemberByTrip({})
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f8f7f2] text-[#202b25]">
      <Header
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab)
          setSelectedTripId(null)
        }}
        mobileMenu={mobileMenu}
        setMobileMenu={setMobileMenu}
        onOpenJoinModal={() => setShowJoinModal(true)}
        onOpenAuthModal={() => setShowAuthModal(true)}
        isSupabaseReady={isSupabaseConfigured}
        user={user}
        onGoHome={() => {
          setActiveTab('Overview')
          setSelectedTripId(null)
        }}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
        {errorBanner && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-[#f0c7c2] bg-[#fceceb] px-4 py-3 text-xs text-[#9c3227]">
            <span className="flex items-center gap-2">
              <AlertCircle size={16} /> {errorBanner}
            </span>
            <button
              type="button"
              onClick={() => setErrorBanner('')}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {isSupabaseConfigured && !user && !selectedTrip && (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d6e2d4] bg-[#eef4ed] px-5 py-3.5 text-xs text-[#234c3b]">
            <span>
              Supabase Cloud Sync is ready. Sign in to sync trips across devices, or explore right now in Local Workspace.
            </span>
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="rounded-full bg-[#234c3b] px-4 py-1.5 font-semibold text-white hover:bg-[#183b2c]"
            >
              Sign in / Register
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid gap-6 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-80 animate-pulse rounded-3xl border border-[#e9e8df] bg-white p-6"
              >
                <div className="h-44 rounded-2xl bg-[#efeee6]" />
                <div className="mt-5 h-5 w-1/2 rounded bg-[#efeee6]" />
                <div className="mt-3 h-4 w-1/3 rounded bg-[#efeee6]" />
              </div>
            ))}
          </div>
        ) : selectedTrip ? (
          <TripDetailView
            trip={selectedTrip}
            user={user}
            isLocalMode={isLocalMode}
            activeDemoMemberId={activeDemoMemberByTrip[selectedTrip.id]}
            onSelectActiveDemoMember={(memberId) =>
              setActiveDemoMemberByTrip((prev) => ({ ...prev, [selectedTrip.id]: memberId }))
            }
            onBack={() => setSelectedTripId(null)}
            onSaveStops={handleSaveStops}
            onSaveExpense={handleSaveExpense}
            onDeleteExpense={handleDeleteExpense}
            onAddMember={handleAddMember}
            onUpdateRole={handleUpdateRole}
            onLeaveTrip={handleLeaveTrip}
            onToggleSettlementPaid={handleToggleSettlementPaid}
            onToggleCloseTrip={handleToggleCloseTrip}
          />
        ) : activeTab === 'Expenses' ? (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="mb-1.5 text-xs font-semibold tracking-[0.18em] text-[#899083]">
                  CROSS-TRIP LEDGER
                </p>
                <h1 className="text-3xl font-semibold tracking-tight">Recent shared expenses</h1>
                <p className="mt-1 text-sm text-[#777c72]">
                  Click any entry to jump into its trip ledger, smart splits, and minimised settlements.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 rounded-full bg-[#234c3b] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#183b2c]"
              >
                <Plus size={15} /> Plan a trip
              </button>
            </div>

            {allExpensesFeed.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#cfd6ca] bg-white p-12 text-center">
                <ReceiptText size={30} className="mx-auto text-[#7c947f]" />
                <p className="mt-3 font-medium">No expenses recorded yet</p>
                <p className="mt-1 text-sm text-[#85877e]">
                  Open a trip or create a new one to start logging shared expenses.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {allExpensesFeed.map((exp) => (
                  <button
                    key={exp.id}
                    type="button"
                    onClick={() => {
                      setSelectedTripId(exp.tripId)
                      setActiveTab('My trips')
                    }}
                    className="flex w-full flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e9e8df] bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-[#cdd7ca] hover:shadow-md"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#edf3ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#234c3b]">
                          {exp.tripName}
                        </span>
                        <span className="text-[11px] capitalize text-[#777c72]">
                          {exp.category}
                        </span>
                        {exp.is_advance_fixed && (
                          <span className="rounded-full bg-[#f5eedb] px-2 py-0.5 text-[10px] font-semibold text-[#8c6620]">
                            Advance
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-base font-semibold text-[#202b25]">{exp.title}</h3>
                      <p className="mt-0.5 text-xs text-[#777c72]">
                        Paid by {exp.payerName} ·{' '}
                        {new Date(exp.expense_date).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-lg font-bold text-[#202b25]">
                        {formatMoney(exp.amount, exp.currency)}
                      </span>
                      <p className="text-[11px] font-medium text-[#42634b]">Open trip ledger →</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {activeTab === 'Overview' && (
              <section className="mb-14 grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
                <div>
                  <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#e4e5d9] bg-white px-3.5 py-1.5 text-xs font-medium text-[#56735d]">
                    <Globe2 size={14} /> YOUR NEXT ADVENTURE STARTS HERE
                  </div>
                  <h1 className="max-w-xl text-5xl font-semibold leading-[1.12] tracking-tight sm:text-6xl">
                    Good trips.
                    <br />
                    <span className="font-serif font-normal italic text-[#66816b]">
                      Better together.
                    </span>
                  </h1>
                  <p className="mt-6 max-w-md text-base leading-7 text-[#777c72]">
                    Plan multi-stop routes, invite your crew, track every shared expense fairly across join &amp; leave dates, and settle up in the fewest transfers.
                  </p>
                  <div className="mt-8 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(true)}
                      className="inline-flex items-center gap-3 rounded-full bg-[#234c3b] px-6 py-3.5 text-sm font-medium text-white transition hover:bg-[#183b2c] hover:shadow-lg"
                    >
                      Plan a new trip <ArrowUpRight size={17} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowJoinModal(true)}
                      className="inline-flex items-center gap-2 rounded-full border border-[#d6dcd0] bg-white px-5 py-3.5 text-sm font-medium text-[#234c3b] transition hover:border-[#234c3b] hover:bg-[#f2f5ef]"
                    >
                      <Ticket size={16} /> Join with invite code
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <img
                    src="https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?w=1200"
                    alt="Beautiful mountain lake surrounded by green mountains"
                    className="h-[340px] w-full rounded-[2rem] object-cover shadow-sm sm:h-[410px]"
                  />
                  <div className="absolute bottom-5 left-5 rounded-2xl bg-white/95 px-5 py-4 shadow-lg backdrop-blur">
                    <p className="text-xs text-[#85877e]">THE WORLD IS WAITING</p>
                    <p className="mt-1 font-semibold">Make memories, not spreadsheets.</p>
                  </div>
                </div>
              </section>
            )}

            <section className={activeTab === 'Overview' ? 'border-t border-[#e7e6dd] pt-10' : ''}>
              <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="mb-2 text-xs font-semibold tracking-[0.18em] text-[#899083]">
                    YOUR TRAVEL JOURNAL
                  </p>
                  <h2 className="text-3xl font-semibold tracking-tight">
                    {activeTab === 'My trips' ? 'All collaborative trips' : 'Trips in the making'}
                  </h2>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setShowJoinModal(true)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5c6e5f] hover:text-[#234c3b]"
                  >
                    <Ticket size={16} /> Join code
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="inline-flex items-center gap-2 rounded-full bg-[#234c3b] px-4 py-2 text-xs font-medium text-white hover:bg-[#183b2c]"
                  >
                    Create trip <Plus size={15} />
                  </button>
                </div>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                {trips.map((trip) => {
                  const ledger = computeTripLedger(
                    trip.members || [],
                    trip.expenses || [],
                    trip.base_currency || 'INR'
                  )
                  const activeMembers = (trip.members || []).filter((m) => !m.left_at).length
                  const stopCount = (trip.stops || []).length

                  return (
                    <article
                      key={trip.id}
                      onClick={() => setSelectedTripId(trip.id)}
                      className="group cursor-pointer overflow-hidden rounded-3xl border border-[#e9e8df] bg-white transition duration-300 hover:-translate-y-1 hover:shadow-xl"
                    >
                      <div className="relative h-56 overflow-hidden">
                        <img
                          src={trip.image_url}
                          alt={trip.destination}
                          className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                        />
                        <div className="absolute left-5 top-5 flex items-center gap-2">
                          <span className="rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium text-[#42634b]">
                            {trip.status}
                          </span>
                          <span className="rounded-full bg-[#182c22]/80 px-2.5 py-1 font-mono text-[11px] font-medium text-white backdrop-blur">
                            {trip.invite_code}
                          </span>
                        </div>
                        <div className="absolute bottom-4 right-4 rounded-full bg-white/95 px-3.5 py-1.5 font-mono text-xs font-semibold text-[#234c3b] shadow">
                          {formatMoney(ledger.totalTrip, trip.base_currency || 'INR')}
                        </div>
                      </div>

                      <div className="p-6">
                        <p className="flex items-center gap-1.5 text-sm text-[#85877e]">
                          <MapPin size={14} /> {trip.origin} → {trip.destination}
                        </p>
                        <div className="mt-2 flex items-center justify-between gap-3">
                          <h3 className="text-xl font-semibold text-[#202b25] group-hover:text-[#234c3b]">
                            {trip.name}
                          </h3>
                          <ArrowUpRight
                            size={18}
                            className="shrink-0 text-[#889588] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#234c3b]"
                          />
                        </div>

                        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#eeede7] pt-5 text-xs text-[#777c72]">
                          <span className="flex items-center gap-1.5">
                            <CalendarDays size={14} /> {formatTripCardDates(trip.start_date, trip.end_date)}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Users size={14} /> {activeMembers} people
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Route size={14} /> {stopCount} stops
                          </span>
                          <span className="flex items-center gap-1.5 text-[#234c3b]">
                            <Sparkles size={13} /> {ledger.settlements.length} settles
                          </span>
                        </div>
                      </div>
                    </article>
                  )
                })}

                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="flex min-h-64 flex-col items-center justify-center rounded-3xl border border-dashed border-[#cdd5c9] bg-[#f2f3ec] p-8 text-[#58745e] transition hover:bg-[#e9eee5]"
                >
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-xs">
                    <Plus size={22} />
                  </div>
                  <span className="font-semibold">A new adventure?</span>
                  <span className="mt-1 text-sm text-[#85877e]">
                    Create a multi-stop trip &amp; invite your crew
                  </span>
                </button>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-[#e9e8df] px-6 py-7 text-center text-xs text-[#92958b]">
        Made for the journeys worth sharing.{' '}
        <span className="font-semibold text-[#55745d]">tripsplit.</span> ·{' '}
        <span>
          {isLocalMode ? 'Local Workspace Mode' : 'Supabase Cloud Synced'}
        </span>
      </footer>

      <CreateTripModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreate={handleCreateTrip}
      />

      <JoinTripModal
        key={inviteCodeFromUrl || 'join-modal'}
        isOpen={showJoinModal}
        initialCode={inviteCodeFromUrl}
        onClose={() => setShowJoinModal(false)}
        onJoin={handleJoinTrip}
      />

      <AuthAndSetupModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        user={user}
        onAuthChange={setUser}
        onResetDemo={handleResetDemo}
      />
    </div>
  )
}
