export const CURRENCIES = {
  INR: { code: 'INR', symbol: '₹', decimals: 2, label: 'Indian Rupee (INR)' },
  USD: { code: 'USD', symbol: '$', decimals: 2, label: 'US Dollar (USD)' },
  EUR: { code: 'EUR', symbol: '€', decimals: 2, label: 'Euro (EUR)' },
  GBP: { code: 'GBP', symbol: '£', decimals: 2, label: 'British Pound (GBP)' },
  JPY: { code: 'JPY', symbol: '¥', decimals: 0, label: 'Japanese Yen (JPY)' },
  AUD: { code: 'AUD', symbol: 'A$', decimals: 2, label: 'Australian Dollar (AUD)' },
  CAD: { code: 'CAD', symbol: 'C$', decimals: 2, label: 'Canadian Dollar (CAD)' },
  SGD: { code: 'SGD', symbol: 'S$', decimals: 2, label: 'Singapore Dollar (SGD)' },
  AED: { code: 'AED', symbol: 'AED ', decimals: 2, label: 'UAE Dirham (AED)' },
  THB: { code: 'THB', symbol: '฿', decimals: 2, label: 'Thai Baht (THB)' },
}

export const EXPENSE_CATEGORIES = [
  { id: 'stay', label: 'Stay', color: '#234c3b', bg: '#e4ede7' },
  { id: 'food', label: 'Food & Dining', color: '#b4654a', bg: '#f6e7e1' },
  { id: 'transport', label: 'Transport', color: '#3b6e8c', bg: '#e2edf3' },
  { id: 'activities', label: 'Activities', color: '#7a6399', bg: '#ece7f4' },
  { id: 'shopping', label: 'Shopping', color: '#b58938', bg: '#f5eedb' },
  { id: 'other', label: 'Other', color: '#6b7268', bg: '#eaebe6' },
]

export const TRAVEL_MODES = [
  { id: 'car', label: 'Car / Cab' },
  { id: 'bus', label: 'Bus' },
  { id: 'train', label: 'Train' },
  { id: 'flight', label: 'Flight' },
  { id: 'bike', label: 'Bike' },
  { id: 'walk', label: 'Walking' },
]

export function getCurrencyMeta(currencyCode = 'INR') {
  const code = String(currencyCode || 'INR').toUpperCase()
  return CURRENCIES[code] || { code, symbol: `${code} `, decimals: 2, label: code }
}

export function toMinorUnits(amount, currencyCode = 'INR') {
  const { decimals } = getCurrencyMeta(currencyCode)
  const numeric = Number(amount)
  if (!Number.isFinite(numeric)) return 0
  const factor = 10 ** decimals
  return Math.round((numeric + Number.EPSILON) * factor)
}

export function fromMinorUnits(minorUnits, currencyCode = 'INR') {
  const { decimals } = getCurrencyMeta(currencyCode)
  const factor = 10 ** decimals
  return Number((minorUnits / factor).toFixed(decimals))
}

export function formatMoney(amountOrMinor, currencyCode = 'INR', { isMinor = false, showSign = false } = {}) {
  const meta = getCurrencyMeta(currencyCode)
  const value = isMinor ? fromMinorUnits(amountOrMinor, currencyCode) : Number(amountOrMinor || 0)
  const absFormatted = Math.abs(value).toLocaleString('en-IN', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  })
  if (value < -0.000001) return `-${meta.symbol}${absFormatted}`
  if (showSign && value > 0.000001) return `+${meta.symbol}${absFormatted}`
  return `${meta.symbol}${absFormatted}`
}

/**
 * Evaluates whether a member is eligible for an expense at `expenseDate`.
 * - Early leavers (expenseDate > left_at) are NEVER eligible to be charged.
 * - Late joiners (expenseDate < joined_at) are excluded by default,
 *   unless explicitly overridden by an admin (`adminOverride = true`).
 */
export function evaluateMemberEligibility(member, expenseDate, adminOverride = false) {
  const expMs = new Date(expenseDate).getTime()
  const joinedMs = member?.joined_at ? new Date(member.joined_at).getTime() : 0
  const leftMs = member?.left_at ? new Date(member.left_at).getTime() : null

  const isEarlyLeaver = Number.isFinite(expMs) && leftMs !== null && expMs > leftMs
  const isLateJoiner = Number.isFinite(expMs) && Number.isFinite(joinedMs) && expMs < joinedMs

  if (isEarlyLeaver) {
    return {
      eligible: false,
      defaultIncluded: false,
      reason: 'early_leaver',
      label: 'Left before expense',
    }
  }

  if (isLateJoiner) {
    return {
      eligible: Boolean(adminOverride),
      defaultIncluded: false,
      reason: 'late_joiner',
      label: adminOverride ? 'Late joiner (Admin included)' : 'Joined after expense',
    }
  }

  return {
    eligible: true,
    defaultIncluded: true,
    reason: 'active',
    label: 'Active during expense',
  }
}

/**
 * Splits `totalMinor` equally across `participantIds` with exact integer rounding.
 * Guarantees sum of returned minor shares === totalMinor.
 */
export function calculateEqualSharesMinor(totalMinor, participantIds) {
  const uniqueIds = Array.from(new Set(participantIds)).sort()
  const count = uniqueIds.length
  if (count === 0) return {}

  const base = Math.floor(totalMinor / count)
  const remainder = totalMinor - base * count

  const shares = {}
  uniqueIds.forEach((id, idx) => {
    shares[id] = base + (idx < remainder ? 1 : 0)
  })
  return shares
}

/**
 * Validates and builds normalized participant share records for an expense.
 * Ensures:
 * 1. Early leavers cannot be charged.
 * 2. Late joiners are only charged if explicitly included via admin override.
 * 3. Exact minor-unit sum === expense totalMinor.
 */
export function buildExpenseParticipants({
  totalAmount,
  currency = 'INR',
  expenseDate,
  splitType = 'equal',
  members = [],
  selectedMemberIds = [],
  exactAmountsByMember = {},
  adminOverrideMemberIds = [],
  isAdmin = false,
}) {
  const totalMinor = toMinorUnits(totalAmount, currency)
  if (totalMinor <= 0) {
    return { valid: false, error: 'Expense amount must be greater than zero.', participants: [] }
  }

  const overrideSet = new Set(isAdmin ? adminOverrideMemberIds : [])
  const selectedSet = new Set(selectedMemberIds)

  const eligibleMembers = []
  const excludedRecords = []

  for (const member of members) {
    const wantsIncluded = selectedSet.has(member.id)
    const hasAdminOverride = overrideSet.has(member.id)
    const elig = evaluateMemberEligibility(member, expenseDate, hasAdminOverride)

    if (elig.reason === 'early_leaver') {
      excludedRecords.push({
        member_id: member.id,
        share_amount: 0,
        is_included: false,
        is_admin_override: false,
      })
      continue
    }

    if (elig.reason === 'late_joiner' && !hasAdminOverride) {
      excludedRecords.push({
        member_id: member.id,
        share_amount: 0,
        is_included: false,
        is_admin_override: false,
      })
      continue
    }

    if (wantsIncluded) {
      eligibleMembers.push({ member, hasAdminOverride })
    } else {
      excludedRecords.push({
        member_id: member.id,
        share_amount: 0,
        is_included: false,
        is_admin_override: false,
      })
    }
  }

  if (eligibleMembers.length === 0) {
    return {
      valid: false,
      error: 'Select at least one eligible participant for this expense.',
      participants: [],
    }
  }

  if (splitType === 'equal') {
    const sharesMinor = calculateEqualSharesMinor(
      totalMinor,
      eligibleMembers.map((item) => item.member.id)
    )
    const includedRecords = eligibleMembers.map(({ member, hasAdminOverride }) => ({
      member_id: member.id,
      share_amount: fromMinorUnits(sharesMinor[member.id], currency),
      is_included: true,
      is_admin_override: hasAdminOverride,
    }))
    return {
      valid: true,
      error: null,
      participants: [...includedRecords, ...excludedRecords],
    }
  }

  // Exact custom split
  let sumMinor = 0
  const includedRecords = []
  for (const { member, hasAdminOverride } of eligibleMembers) {
    const raw = exactAmountsByMember[member.id] ?? 0
    const shareMinor = toMinorUnits(raw, currency)
    if (shareMinor < 0) {
      return {
        valid: false,
        error: `Share for ${member.display_name} cannot be negative.`,
        participants: [],
      }
    }
    sumMinor += shareMinor
    includedRecords.push({
      member_id: member.id,
      share_amount: fromMinorUnits(shareMinor, currency),
      is_included: true,
      is_admin_override: hasAdminOverride,
    })
  }

  if (sumMinor !== totalMinor) {
    const diffMinor = totalMinor - sumMinor
    const direction = diffMinor > 0 ? 'remaining to allocate' : 'over the expense total'
    return {
      valid: false,
      error: `Custom shares must equal ${formatMoney(totalMinor, currency, { isMinor: true })}. (${formatMoney(Math.abs(diffMinor), currency, { isMinor: true })} ${direction})`,
      participants: [],
    }
  }

  return {
    valid: true,
    error: null,
    participants: [...includedRecords, ...excludedRecords],
  }
}

/**
 * Resolves effective shares for an already-stored expense, enforcing early-leaver
 * and late-joiner invariants deterministically even if raw data has stale flags.
 */
export function resolveExpenseSharesMinor(expense, membersMap, currency = 'INR') {
  const totalMinor = toMinorUnits(expense.amount, currency)
  const rawParticipants = Array.isArray(expense.participants) ? expense.participants : []

  const validIncluded = []
  for (const p of rawParticipants) {
    if (!p.is_included) continue
    const member = membersMap.get(p.member_id)
    if (!member) continue

    const elig = evaluateMemberEligibility(
      member,
      expense.expense_date,
      Boolean(p.is_admin_override || expense.include_late_joiners)
    )
    if (!elig.eligible) continue
    validIncluded.push(p)
  }

  if (validIncluded.length === 0) {
    return {}
  }

  if (expense.split_type === 'equal') {
    return calculateEqualSharesMinor(
      totalMinor,
      validIncluded.map((p) => p.member_id)
    )
  }

  // Exact split: verify minor sum matches totalMinor; if drift exists, adjust deterministically
  const shares = {}
  let sum = 0
  const sorted = [...validIncluded].sort((a, b) => a.member_id.localeCompare(b.member_id))
  for (const p of sorted) {
    const minor = Math.max(0, toMinorUnits(p.share_amount, currency))
    shares[p.member_id] = minor
    sum += minor
  }

  const diff = totalMinor - sum
  if (diff !== 0 && sorted.length > 0) {
    shares[sorted[0].member_id] = Math.max(0, shares[sorted[0].member_id] + diff)
  }

  return shares
}

/**
 * Computes minimum-transaction settlement plan from net balances (in minor units).
 * Uses exact-match cancelation followed by greedy max-creditor <-> max-debtor matching.
 * Guarantees:
 * - No self-payments (fromMemberId !== toMemberId)
 * - At most N - 1 transactions
 * - Exact sum preservation
 */
export function minimizeSettlements(memberBalances, currency = 'INR') {
  const creditors = []
  const debtors = []

  for (const b of memberBalances) {
    if (b.netMinor > 0) {
      creditors.push({ memberId: b.memberId, name: b.name, amountMinor: b.netMinor })
    } else if (b.netMinor < 0) {
      debtors.push({ memberId: b.memberId, name: b.name, amountMinor: -b.netMinor })
    }
  }

  const transactions = []

  // Pass 1: Exact equal-and-opposite pair cancelation
  for (let i = 0; i < debtors.length; i++) {
    if (debtors[i].amountMinor === 0) continue
    const exactCreditorIdx = creditors.findIndex(
      (c) => c.amountMinor === debtors[i].amountMinor && c.memberId !== debtors[i].memberId
    )
    if (exactCreditorIdx !== -1) {
      const amountMinor = debtors[i].amountMinor
      transactions.push({
        id: `${debtors[i].memberId}->${creditors[exactCreditorIdx].memberId}`,
        fromMemberId: debtors[i].memberId,
        fromName: debtors[i].name,
        toMemberId: creditors[exactCreditorIdx].memberId,
        toName: creditors[exactCreditorIdx].name,
        amountMinor,
        amount: fromMinorUnits(amountMinor, currency),
      })
      debtors[i].amountMinor = 0
      creditors[exactCreditorIdx].amountMinor = 0
    }
  }

  // Pass 2: Greedy matching of largest remaining debtor with largest remaining creditor
  const remDebtors = debtors.filter((d) => d.amountMinor > 0).sort((a, b) => b.amountMinor - a.amountMinor)
  const remCreditors = creditors.filter((c) => c.amountMinor > 0).sort((a, b) => b.amountMinor - a.amountMinor)

  while (remDebtors.length > 0 && remCreditors.length > 0) {
    remDebtors.sort((a, b) => b.amountMinor - a.amountMinor)
    remCreditors.sort((a, b) => b.amountMinor - a.amountMinor)

    const debtor = remDebtors[0]
    const creditor = remCreditors[0]
    const transferMinor = Math.min(debtor.amountMinor, creditor.amountMinor)

    if (transferMinor > 0 && debtor.memberId !== creditor.memberId) {
      transactions.push({
        id: `${debtor.memberId}->${creditor.memberId}`,
        fromMemberId: debtor.memberId,
        fromName: debtor.name,
        toMemberId: creditor.memberId,
        toName: creditor.name,
        amountMinor: transferMinor,
        amount: fromMinorUnits(transferMinor, currency),
      })
    }

    debtor.amountMinor -= transferMinor
    creditor.amountMinor -= transferMinor

    if (debtor.amountMinor <= 0) remDebtors.shift()
    if (creditor.amountMinor <= 0) remCreditors.shift()
  }

  return transactions
}

/**
 * Full deterministic trip financial ledger & analytics computation.
 */
export function computeTripLedger(members = [], expenses = [], currency = 'INR', settlementRecords = []) {
  const membersMap = new Map(members.map((m) => [m.id, m]))
  const ledgerMap = new Map()

  for (const m of members) {
    ledgerMap.set(m.id, {
      memberId: m.id,
      name: m.display_name,
      role: m.role,
      joinedAt: m.joined_at,
      leftAt: m.left_at,
      isActive: !m.left_at,
      paidMinor: 0,
      consumedMinor: 0,
      netMinor: 0,
    })
  }

  let totalTripMinor = 0
  let advanceFixedMinor = 0
  let onTripMinor = 0
  let rawPairwiseCount = 0

  const categoryTotalsMinor = {}
  for (const cat of EXPENSE_CATEGORIES) {
    categoryTotalsMinor[cat.id] = 0
  }

  const dailyTotalsMinor = {}

  for (const exp of expenses) {
    const expMinor = toMinorUnits(exp.amount, currency)
    if (expMinor <= 0) continue

    const sharesMinor = resolveExpenseSharesMinor(exp, membersMap, currency)
    const shareSum = Object.values(sharesMinor).reduce((acc, v) => acc + v, 0)
    if (shareSum === 0) continue

    totalTripMinor += expMinor
    if (exp.is_advance_fixed) {
      advanceFixedMinor += expMinor
    } else {
      onTripMinor += expMinor
    }

    const catKey = categoryTotalsMinor[exp.category] !== undefined ? exp.category : 'other'
    categoryTotalsMinor[catKey] += expMinor

    const dayKey = exp.expense_date ? String(exp.expense_date).slice(0, 10) : 'Undated'
    dailyTotalsMinor[dayKey] = (dailyTotalsMinor[dayKey] || 0) + expMinor

    // Credit payer
    const payerEntry = ledgerMap.get(exp.payer_member_id)
    if (payerEntry) {
      payerEntry.paidMinor += expMinor
    }

    // Debit each included participant (never creates self-debt for payer:
    // payer gets +expMinor paid and +payerShare consumed => net +(expMinor - payerShare))
    for (const [memberId, shareMinor] of Object.entries(sharesMinor)) {
      const entry = ledgerMap.get(memberId)
      if (entry) {
        entry.consumedMinor += shareMinor
      }
      if (memberId !== exp.payer_member_id && shareMinor > 0) {
        rawPairwiseCount += 1
      }
    }
  }

  const memberBalances = Array.from(ledgerMap.values()).map((entry) => {
    const netMinor = entry.paidMinor - entry.consumedMinor
    return {
      ...entry,
      netMinor,
      paid: fromMinorUnits(entry.paidMinor, currency),
      consumed: fromMinorUnits(entry.consumedMinor, currency),
      net: fromMinorUnits(netMinor, currency),
    }
  })

  // Factor already-recorded settlements into remaining net balances for live settlement view
  const settledMap = new Set(
    (settlementRecords || []).map((r) => `${r.from_member_id}->${r.to_member_id}:${toMinorUnits(r.amount, currency)}`)
  )

  const settlements = minimizeSettlements(memberBalances, currency).map((tx) => ({
    ...tx,
    isSettled: settledMap.has(`${tx.fromMemberId}->${tx.toMemberId}:${tx.amountMinor}`),
  }))

  const categoryBreakdown = EXPENSE_CATEGORIES.map((cat) => {
    const minor = categoryTotalsMinor[cat.id] || 0
    return {
      ...cat,
      amountMinor: minor,
      amount: fromMinorUnits(minor, currency),
      percentage: totalTripMinor > 0 ? Number(((minor / totalTripMinor) * 100).toFixed(1)) : 0,
    }
  })

  const dailyTrends = Object.entries(dailyTotalsMinor)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, minor]) => ({
      date,
      label: date === 'Undated' ? 'Undated' : formatShortDate(date),
      amountMinor: minor,
      amount: fromMinorUnits(minor, currency),
    }))

  const activeCount = members.filter((m) => !m.left_at).length || members.length || 1

  return {
    totalTripMinor,
    totalTrip: fromMinorUnits(totalTripMinor, currency),
    advanceFixedMinor,
    advanceFixed: fromMinorUnits(advanceFixedMinor, currency),
    onTripMinor,
    onTrip: fromMinorUnits(onTripMinor, currency),
    perPersonAverage: fromMinorUnits(Math.round(totalTripMinor / activeCount), currency),
    memberBalances,
    settlements,
    rawPairwiseCount,
    categoryBreakdown,
    dailyTrends,
  }
}

function formatShortDate(isoDate) {
  const parts = isoDate.split('-')
  if (parts.length !== 3) return isoDate
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  if (Number.isNaN(d.getTime())) return isoDate
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
