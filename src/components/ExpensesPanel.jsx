import { useState, useMemo } from 'react'
import {
  Plus,
  Search,
  Filter,
  CalendarClock,
  Pencil,
  Trash2,
  ShieldAlert,
  Lock,
  Check,
  X,
  ReceiptText,
} from 'lucide-react'
import {
  EXPENSE_CATEGORIES,
  formatMoney,
  evaluateMemberEligibility,
  buildExpenseParticipants,
  toMinorUnits,
  calculateEqualSharesMinor,
  fromMinorUnits,
} from '../lib/finance.js'

function toLocalDateTimeInput(iso) {
  if (!iso) {
    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function ExpensesPanel({
  trip,
  isAdmin,
  canEdit,
  onSaveExpense,
  onDeleteExpense,
}) {
  const members = useMemo(() => trip.members || [], [trip.members])
  const expenses = useMemo(() => trip.expenses || [], [trip.expenses])
  const currency = trip.base_currency || 'INR'
  const membersMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const [categoryFilter, setCategoryFilter] = useState('all')
  const [onlyAdvance, setOnlyAdvance] = useState(false)
  const [search, setSearch] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('food')
  const [expenseDate, setExpenseDate] = useState(toLocalDateTimeInput())
  const [payerId, setPayerId] = useState(members[0]?.id || '')
  const [splitType, setSplitType] = useState('equal')
  const [isAdvanceFixed, setIsAdvanceFixed] = useState(false)
  const [notes, setNotes] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [adminOverrideIds, setAdminOverrideIds] = useState([])
  const [exactAmounts, setExactAmounts] = useState({})

  function initNewExpenseForm() {
    const defaultDate = toLocalDateTimeInput()
    const eligibleDefaultIds = members
      .filter((m) => evaluateMemberEligibility(m, defaultDate, false).eligible)
      .map((m) => m.id)

    setEditingExpenseId(null)
    setTitle('')
    setAmount('')
    setCategory('food')
    setExpenseDate(defaultDate)
    setPayerId(members.find((m) => !m.left_at)?.id || members[0]?.id || '')
    setSplitType('equal')
    setIsAdvanceFixed(false)
    setNotes('')
    setSelectedIds(eligibleDefaultIds)
    setAdminOverrideIds([])
    setExactAmounts({})
    setError('')
    setShowForm(true)
  }

  function openEditExpense(exp) {
    const dt = toLocalDateTimeInput(exp.expense_date)
    const parts = exp.participants || []
    const incIds = parts.filter((p) => p.is_included).map((p) => p.member_id)
    const ovrIds = parts.filter((p) => p.is_admin_override).map((p) => p.member_id)
    const exactMap = {}
    for (const p of parts) {
      if (p.is_included) exactMap[p.member_id] = String(p.share_amount)
    }

    setEditingExpenseId(exp.id)
    setTitle(exp.title)
    setAmount(String(exp.amount))
    setCategory(exp.category)
    setExpenseDate(dt)
    setPayerId(exp.payer_member_id)
    setSplitType(exp.split_type)
    setIsAdvanceFixed(Boolean(exp.is_advance_fixed))
    setNotes(exp.notes || '')
    setSelectedIds(incIds)
    setAdminOverrideIds(ovrIds)
    setExactAmounts(exactMap)
    setError('')
    setShowForm(true)
  }

  function handleDateChange(nextDate) {
    setExpenseDate(nextDate)
    // Auto-update eligibility: drop newly ineligible late joiners/early leavers unless overridden
    setSelectedIds((prev) =>
      prev.filter((id) => {
        const mem = membersMap.get(id)
        if (!mem) return false
        const elig = evaluateMemberEligibility(mem, nextDate, adminOverrideIds.includes(id))
        return elig.eligible
      })
    )
  }

  function toggleMemberSelection(memberId) {
    setSelectedIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    )
  }

  function toggleAdminOverride(memberId) {
    if (!isAdmin) return
    const nextOverride = adminOverrideIds.includes(memberId)
      ? adminOverrideIds.filter((id) => id !== memberId)
      : [...adminOverrideIds, memberId]

    setAdminOverrideIds(nextOverride)
    if (nextOverride.includes(memberId) && !selectedIds.includes(memberId)) {
      setSelectedIds((prev) => [...prev, memberId])
    } else if (!nextOverride.includes(memberId)) {
      setSelectedIds((prev) => prev.filter((id) => id !== memberId))
    }
  }

  // Live preview of equal shares or exact remaining balance
  const livePreview = useMemo(() => {
    const totalMinor = toMinorUnits(amount, currency)
    if (splitType === 'equal') {
      const eligibleSelected = selectedIds.filter((id) => {
        const mem = membersMap.get(id)
        if (!mem) return false
        return evaluateMemberEligibility(mem, expenseDate, isAdmin && adminOverrideIds.includes(id)).eligible
      })
      const mapMinor = calculateEqualSharesMinor(totalMinor, eligibleSelected)
      return { totalMinor, mapMinor, diffMinor: 0 }
    }

    let sumExactMinor = 0
    const mapMinor = {}
    for (const id of selectedIds) {
      const m = toMinorUnits(exactAmounts[id] || 0, currency)
      mapMinor[id] = m
      sumExactMinor += m
    }
    return {
      totalMinor,
      mapMinor,
      diffMinor: totalMinor - sumExactMinor,
    }
  }, [amount, currency, splitType, selectedIds, membersMap, expenseDate, isAdmin, adminOverrideIds, exactAmounts])

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    if (!title.trim()) {
      setError('Please enter an expense title.')
      return
    }
    if (!payerId) {
      setError('Please choose who paid for this expense.')
      return
    }

    const built = buildExpenseParticipants({
      totalAmount: amount,
      currency,
      expenseDate: new Date(expenseDate).toISOString(),
      splitType,
      members,
      selectedMemberIds: selectedIds,
      exactAmountsByMember: exactAmounts,
      adminOverrideMemberIds: adminOverrideIds,
      isAdmin,
    })

    if (!built.valid) {
      setError(built.error)
      return
    }

    setSaving(true)
    try {
      await onSaveExpense(
        {
          title: title.trim(),
          amount: fromMinorUnits(toMinorUnits(amount, currency), currency),
          category,
          expense_date: new Date(expenseDate).toISOString(),
          payer_member_id: payerId,
          split_type: splitType,
          is_advance_fixed: isAdvanceFixed,
          include_late_joiners: adminOverrideIds.length > 0,
          notes: notes.trim(),
          participants: built.participants,
        },
        editingExpenseId
      )
      setShowForm(false)
      setEditingExpenseId(null)
    } catch (err) {
      setError(err.message || 'Could not save expense.')
    } finally {
      setSaving(false)
    }
  }

  const filteredExpenses = useMemo(() => {
    return [...expenses]
      .filter((exp) => {
        if (categoryFilter !== 'all' && exp.category !== categoryFilter) return false
        if (onlyAdvance && !exp.is_advance_fixed) return false
        if (search.trim()) {
          const q = search.toLowerCase()
          const payerName = membersMap.get(exp.payer_member_id)?.display_name?.toLowerCase() || ''
          if (!exp.title.toLowerCase().includes(q) && !payerName.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => new Date(b.expense_date) - new Date(a.expense_date))
  }, [expenses, categoryFilter, onlyAdvance, search, membersMap])

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#e9e8df] bg-white p-5">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#858e82]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expense or payer..."
              className="w-full rounded-full border border-[#e3e5db] bg-[#fafaf6] py-2 pl-9 pr-4 text-xs outline-none focus:border-[#234c3b]"
            />
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e3e5db] bg-[#fafaf6] px-3 py-1.5">
            <Filter size={13} className="text-[#64836e]" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#37453b] outline-none"
            >
              <option value="all">All categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setOnlyAdvance(!onlyAdvance)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
              onlyAdvance
                ? 'border-[#234c3b] bg-[#234c3b] text-white'
                : 'border-[#e3e5db] bg-white text-[#526055] hover:bg-[#f3f5ef]'
            }`}
          >
            <CalendarClock size={13} /> Advance fixed only
          </button>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={initNewExpenseForm}
            className="inline-flex items-center gap-2 rounded-full bg-[#234c3b] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#183b2c]"
          >
            <Plus size={15} /> Add expense
          </button>
        )}
      </div>

      {/* Add / Edit Expense Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-[#d4ddd0] bg-[#f4f6f0] p-5 shadow-sm sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#64836e]">
                {editingExpenseId ? 'Edit expense' : 'Log shared expense'}
              </p>
              <h4 className="text-lg font-semibold text-[#202b25]">
                {editingExpenseId ? 'Update expense & split' : 'New expense entry'}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-full p-1.5 text-[#5c685d] hover:bg-white"
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Title *</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Shack dinner at Baga"
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">
                Amount ({currency}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Date & time</label>
              <input
                type="datetime-local"
                value={expenseDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Paid by</label>
              <select
                value={payerId}
                onChange={(e) => setPayerId(e.target.value)}
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name} {m.left_at ? '(Left)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Split method</label>
              <div className="flex rounded-xl border border-[#dce0d5] bg-white p-1">
                <button
                  type="button"
                  onClick={() => setSplitType('equal')}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                    splitType === 'equal' ? 'bg-[#234c3b] text-white' : 'text-[#5b665d]'
                  }`}
                >
                  Equal split
                </button>
                <button
                  type="button"
                  onClick={() => setSplitType('exact')}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                    splitType === 'exact' ? 'bg-[#234c3b] text-white' : 'text-[#5b665d]'
                  }`}
                >
                  Exact amounts
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e1e6da] bg-white/75 px-4 py-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#2c3a30]">
              <input
                type="checkbox"
                checked={isAdvanceFixed}
                onChange={(e) => setIsAdvanceFixed(e.target.checked)}
                className="h-4 w-4 accent-[#234c3b]"
              />
              Fixed expense booked in advance (e.g., pre-paid villa, flights, tickets)
            </label>
            <span className="text-[11px] text-[#6a756b]">
              Payer never owes themselves; shares adjust net balances automatically.
            </span>
          </div>

          {/* Participant Eligibility Picker */}
          <div className="mt-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#3f4d43]">
                Participants & exact shares
              </label>
              {splitType === 'exact' && livePreview.totalMinor > 0 && (
                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                    livePreview.diffMinor === 0
                      ? 'bg-[#e6f2e9] text-[#234c3b]'
                      : 'bg-[#fceceb] text-[#9c3227]'
                  }`}
                >
                  {livePreview.diffMinor === 0
                    ? 'Exact match'
                    : livePreview.diffMinor > 0
                    ? `${formatMoney(livePreview.diffMinor, currency, { isMinor: true })} remaining`
                    : `${formatMoney(Math.abs(livePreview.diffMinor), currency, { isMinor: true })} over total`}
                </span>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {members.map((m) => {
                const hasOverride = isAdmin && adminOverrideIds.includes(m.id)
                const elig = evaluateMemberEligibility(m, expenseDate, hasOverride)
                const isChecked = selectedIds.includes(m.id) && elig.eligible
                const shareMinor = isChecked ? livePreview.mapMinor[m.id] || 0 : 0

                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
                      elig.reason === 'early_leaver'
                        ? 'border-[#ebe4df] bg-[#f7f3f1] opacity-70'
                        : elig.reason === 'late_joiner' && !hasOverride
                        ? 'border-[#e6e7dd] bg-[#f6f6f1]'
                        : 'border-[#dce2d6] bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        disabled={!elig.eligible}
                        checked={isChecked}
                        onChange={() => toggleMemberSelection(m.id)}
                        className="h-4 w-4 accent-[#234c3b]"
                      />
                      <div>
                        <p className="text-xs font-semibold text-[#202b25]">
                          {m.display_name}
                          {m.id === payerId && (
                            <span className="ml-1.5 rounded bg-[#e8f0ea] px-1.5 py-0.5 text-[10px] text-[#234c3b]">
                              Payer
                            </span>
                          )}
                        </p>
                        {elig.reason === 'early_leaver' && (
                          <p className="flex items-center gap-1 text-[10px] text-[#9f4032]">
                            <Lock size={10} /> Left before expense — protected
                          </p>
                        )}
                        {elig.reason === 'late_joiner' && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] text-[#7a6b35]">
                              {hasOverride ? 'Included by Admin override' : 'Joined after expense'}
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => toggleAdminOverride(m.id)}
                                className="inline-flex items-center gap-0.5 rounded-full bg-[#eae6d3] px-2 py-0.5 text-[10px] font-semibold text-[#5a4e21] hover:bg-[#dfd8ba]"
                              >
                                <ShieldAlert size={10} />
                                {hasOverride ? 'Revoke' : 'Admin include'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {isChecked && (
                      <div className="shrink-0">
                        {splitType === 'equal' ? (
                          <span className="font-mono text-xs font-semibold text-[#234c3b]">
                            {formatMoney(shareMinor, currency, { isMinor: true })}
                          </span>
                        ) : (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={exactAmounts[m.id] ?? ''}
                            onChange={(e) =>
                              setExactAmounts({ ...exactAmounts, [m.id]: e.target.value })
                            }
                            placeholder="0.00"
                            className="w-24 rounded-lg border border-[#d6dcd0] bg-[#fafaf6] px-2.5 py-1 text-right font-mono text-xs outline-none focus:border-[#234c3b]"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Notes (optional)</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Receipt note, table number, booking reference..."
              className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#234c3b]"
            />
          </div>

          {error && (
            <p className="mt-4 rounded-xl bg-[#fceceb] px-3.5 py-2.5 text-xs font-medium text-[#9c3227]">
              {error}
            </p>
          )}

          <div className="mt-5 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-full border border-[#d4d8cd] bg-white px-4 py-2 text-xs font-medium text-[#5c655d]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#234c3b] px-5 py-2 text-xs font-medium text-white hover:bg-[#183b2c] disabled:opacity-60"
            >
              <Check size={14} /> {saving ? 'Saving...' : editingExpenseId ? 'Update expense' : 'Save expense'}
            </button>
          </div>
        </form>
      )}

      {/* Expense List */}
      {filteredExpenses.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#cfd6ca] bg-white p-10 text-center">
          <ReceiptText size={28} className="mx-auto text-[#7c947f]" />
          <p className="mt-3 font-semibold text-[#202b25]">No matching expenses</p>
          <p className="mt-1 text-xs text-[#777c72]">
            Log shared meals, stays, transport, or fixed pre-booked costs to update balances live.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredExpenses.map((exp) => {
            const catMeta = EXPENSE_CATEGORIES.find((c) => c.id === exp.category) || EXPENSE_CATEGORIES[5]
            const payer = membersMap.get(exp.payer_member_id)
            const includedParticipants = (exp.participants || []).filter((p) => p.is_included)

            return (
              <div
                key={exp.id}
                className="rounded-2xl border border-[#e9e8df] bg-white p-4 transition hover:shadow-md sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: catMeta.bg, color: catMeta.color }}
                      >
                        {catMeta.label}
                      </span>
                      {exp.is_advance_fixed && (
                        <span className="rounded-full bg-[#f5eedb] px-2.5 py-0.5 text-[11px] font-semibold text-[#8c6620]">
                          Advance Fixed
                        </span>
                      )}
                      <span className="rounded-full bg-[#f2f3ed] px-2.5 py-0.5 text-[11px] text-[#5e685f]">
                        {exp.split_type === 'equal' ? 'Equal split' : 'Exact split'}
                      </span>
                      <span className="text-[11px] text-[#838a80]">
                        {new Date(exp.expense_date).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    </div>

                    <h4 className="text-base font-semibold text-[#202b25]">{exp.title}</h4>

                    <p className="text-xs text-[#667067]">
                      Paid by <strong className="text-[#234c3b]">{payer?.display_name || 'Unknown'}</strong> · Split across{' '}
                      <strong>{includedParticipants.length}</strong>{' '}
                      {includedParticipants.length === 1 ? 'person' : 'people'}
                    </p>

                    {exp.notes && <p className="text-xs text-[#7c847b]">{exp.notes}</p>}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {includedParticipants.map((p) => {
                        const mem = membersMap.get(p.member_id)
                        return (
                          <span
                            key={p.member_id}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#f6f7f2] px-2 py-0.5 text-[11px] text-[#465448]"
                          >
                            {mem?.display_name?.split(' ')[0] || 'Member'}:{' '}
                            <span className="font-mono font-semibold">
                              {formatMoney(p.share_amount, currency)}
                            </span>
                            {p.is_admin_override && (
                              <span title="Admin override for late joiner" className="text-[#9e7c24]">
                                ★
                              </span>
                            )}
                          </span>
                        )
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span className="font-mono text-lg font-bold text-[#202b25]">
                      {formatMoney(exp.amount, currency)}
                    </span>

                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditExpense(exp)}
                          className="rounded-lg border border-[#e5e7dc] p-1.5 text-[#234c3b] hover:bg-[#edf3ee]"
                          title="Edit expense"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp.id)}
                          className="rounded-lg border border-[#efd9d5] p-1.5 text-[#a14334] hover:bg-[#fdf1ef]"
                          title="Delete expense"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
