import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  MapPin,
  CalendarDays,
  Users,
  Route,
  ReceiptText,
  Scale,
  BarChart3,
  Copy,
  Check,
  Lock,
} from 'lucide-react'
import { computeTripLedger, formatMoney } from '../lib/finance.js'
import RoutePlanner from './RoutePlanner.jsx'
import ExpensesPanel from './ExpensesPanel.jsx'
import SettlementPanel from './SettlementPanel.jsx'
import AnalyticsPanel from './AnalyticsPanel.jsx'
import MembersPanel from './MembersPanel.jsx'

function formatTripDates(start, end) {
  if (!start && !end) return 'Dates flexible'
  const fmt = (s) => {
    const d = new Date(`${s}T00:00:00`)
    if (Number.isNaN(d.getTime())) return s
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }
  if (start && end) return `${fmt(start)} – ${fmt(end)}`
  return fmt(start || end)
}

export default function TripDetailView({
  trip,
  user,
  isLocalMode,
  activeDemoMemberId,
  onSelectActiveDemoMember,
  onBack,
  onSaveStops,
  onSaveExpense,
  onDeleteExpense,
  onAddMember,
  onUpdateRole,
  onLeaveTrip,
  onToggleSettlementPaid,
  onToggleCloseTrip,
}) {
  const [subTab, setSubTab] = useState('route')
  const [copiedCode, setCopiedCode] = useState(false)

  const members = useMemo(() => trip.members || [], [trip.members])
  const currency = trip.base_currency || 'INR'

  const currentMember = useMemo(() => {
    if (!isLocalMode && user) {
      return members.find((m) => m.user_id === user.id) || members[0]
    }
    return (
      members.find((m) => m.id === activeDemoMemberId) ||
      members.find((m) => m.role === 'admin') ||
      members[0]
    )
  }, [isLocalMode, user, members, activeDemoMemberId])

  const isAdmin = currentMember?.role === 'admin' && !currentMember?.left_at
  const canEdit = Boolean(currentMember && !currentMember.left_at && !trip.is_closed)

  const ledger = useMemo(
    () =>
      computeTripLedger(
        trip.members || [],
        trip.expenses || [],
        currency,
        trip.settlement_records || []
      ),
    [trip.members, trip.expenses, currency, trip.settlement_records]
  )

  const tabs = [
    { id: 'route', label: 'Route Planner', icon: Route, count: (trip.stops || []).length },
    { id: 'expenses', label: 'Expenses', icon: ReceiptText, count: (trip.expenses || []).length },
    { id: 'settlement', label: 'Balances & Settle', icon: Scale, count: ledger.settlements.length },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'members', label: 'Members', icon: Users, count: members.filter((m) => !m.left_at).length },
  ]

  function handleCopyCode() {
    navigator.clipboard?.writeText(trip.invite_code)
    setCopiedCode(true)
    setTimeout(() => setCopiedCode(false), 1800)
  }

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb + Hero Card */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#42634b] transition hover:text-[#234c3b]"
      >
        <ArrowLeft size={15} /> Back to all trips
      </button>

      <div className="overflow-hidden rounded-[2rem] border border-[#e6e5dc] bg-white shadow-sm">
        <div className="grid lg:grid-cols-[1.35fr_0.65fr]">
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#e9f1ea] px-3 py-1 text-xs font-semibold text-[#234c3b]">
                {trip.status}
              </span>
              {trip.is_closed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#ecebe4] px-3 py-1 text-xs font-semibold text-[#545c54]">
                  <Lock size={12} /> Closed
                </span>
              )}
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#dce2d6] bg-[#fafaf6] px-3 py-1 font-mono text-xs font-semibold text-[#3f5946] hover:border-[#234c3b]"
                title="Copy invitation code"
              >
                {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                {trip.invite_code}
              </button>
            </div>

            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#202b25] sm:text-4xl">
              {trip.name}
            </h1>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#677067]">
              <span className="flex items-center gap-1.5">
                <MapPin size={14} className="text-[#64836e]" />
                {trip.origin} → {trip.destination}
              </span>
              <span className="flex items-center gap-1.5">
                <CalendarDays size={14} className="text-[#64836e]" />
                {formatTripDates(trip.start_date, trip.end_date)}
              </span>
              <span className="flex items-center gap-1.5">
                <Users size={14} className="text-[#64836e]" />
                {members.filter((m) => !m.left_at).length} active travelers
              </span>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-3 border-t border-[#eeede5] pt-5">
              <div>
                <p className="text-[11px] text-[#838a80]">Total Spend</p>
                <p className="mt-0.5 font-mono text-lg font-bold text-[#202b25]">
                  {formatMoney(ledger.totalTrip, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#838a80]">Your Net</p>
                <p
                  className={`mt-0.5 font-mono text-lg font-bold ${
                    (ledger.memberBalances.find((b) => b.memberId === currentMember?.id)?.netMinor || 0) >= 0
                      ? 'text-[#234c3b]'
                      : 'text-[#a14334]'
                  }`}
                >
                  {formatMoney(
                    ledger.memberBalances.find((b) => b.memberId === currentMember?.id)?.netMinor || 0,
                    currency,
                    { isMinor: true, showSign: true }
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#838a80]">Transfers Left</p>
                <p className="mt-0.5 font-mono text-lg font-bold text-[#234c3b]">
                  {ledger.settlements.filter((s) => !s.isSettled).length}
                </p>
              </div>
            </div>
          </div>

          <div className="relative hidden min-h-56 lg:block">
            <img
              src={trip.image_url}
              alt={trip.destination}
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* Current viewer status notice if left or closed */}
      {currentMember?.left_at && (
        <div className="rounded-2xl border border-[#ebd7d2] bg-[#fdf4f2] px-4 py-3 text-xs text-[#8e3d30]">
          Viewing as <strong>{currentMember.display_name}</strong> (left on{' '}
          {new Date(currentMember.left_at).toLocaleDateString()}). You are protected from new expenses after leaving and cannot edit the active trip.
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const active = subTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition ${
                active
                  ? 'bg-[#234c3b] text-white shadow-sm'
                  : 'border border-[#e5e4db] bg-white text-[#57645a] hover:border-[#234c3b] hover:text-[#234c3b]'
              }`}
            >
              <Icon size={14} />
              {tab.label}
              {typeof tab.count === 'number' && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-[#f1f2ec] text-[#556357]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Active Sub-Tab Panel */}
      {subTab === 'route' && (
        <RoutePlanner
          trip={trip}
          canEdit={canEdit}
          onSaveStops={(stops) => onSaveStops(trip.id, stops)}
        />
      )}

      {subTab === 'expenses' && (
        <ExpensesPanel
          trip={trip}
          isAdmin={isAdmin}
          canEdit={canEdit}
          onSaveExpense={(payload, existingId) => onSaveExpense(trip.id, payload, existingId)}
          onDeleteExpense={(expId) => onDeleteExpense(trip.id, expId)}
        />
      )}

      {subTab === 'settlement' && (
        <SettlementPanel
          trip={trip}
          ledger={ledger}
          isAdmin={isAdmin}
          canEdit={canEdit || isAdmin}
          onToggleSettlementPaid={(tx, curr) => onToggleSettlementPaid(trip.id, tx, curr)}
          onToggleCloseTrip={(nextClosed) => onToggleCloseTrip(trip.id, nextClosed)}
        />
      )}

      {subTab === 'analytics' && <AnalyticsPanel trip={trip} ledger={ledger} />}

      {subTab === 'members' && (
        <MembersPanel
          trip={trip}
          currentMember={currentMember}
          isAdmin={isAdmin}
          isLocalMode={isLocalMode}
          onSelectActiveDemoMember={onSelectActiveDemoMember}
          onAddMember={(payload) => onAddMember(trip.id, payload)}
          onUpdateRole={(memberId, role) => onUpdateRole(trip.id, memberId, role)}
          onLeaveTrip={(memberId) => onLeaveTrip(trip.id, memberId)}
        />
      )}
    </div>
  )
}
