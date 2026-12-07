import test from 'node:test'
import assert from 'node:assert/strict'
import {
  toMinorUnits,
  fromMinorUnits,
  calculateEqualSharesMinor,
  evaluateMemberEligibility,
  buildExpenseParticipants,
  minimizeSettlements,
  computeTripLedger,
} from './finance.js'

test('Equal split distributes odd cents deterministically and sums exactly', () => {
  const totalMinor = toMinorUnits(100, 'INR') // 10000 paise
  const shares = calculateEqualSharesMinor(totalMinor, ['m1', 'm2', 'm3'])
  assert.equal(shares.m1, 3334)
  assert.equal(shares.m2, 3333)
  assert.equal(shares.m3, 3333)
  const sum = Object.values(shares).reduce((a, b) => a + b, 0)
  assert.equal(sum, 10000)
})

test('Late joiners excluded by default; admin override can include them', () => {
  const lateMember = {
    id: 'm_late',
    display_name: 'Riya',
    joined_at: '2027-01-14T10:00:00Z',
    left_at: null,
  }

  const defaultCheck = evaluateMemberEligibility(lateMember, '2027-01-12T12:00:00Z', false)
  assert.equal(defaultCheck.eligible, false)
  assert.equal(defaultCheck.reason, 'late_joiner')

  const overrideCheck = evaluateMemberEligibility(lateMember, '2027-01-12T12:00:00Z', true)
  assert.equal(overrideCheck.eligible, true)
  assert.equal(overrideCheck.reason, 'late_joiner')
})

test('Early leavers are never charged for expenses after leaving, even with admin flag', () => {
  const earlyLeaver = {
    id: 'm_early',
    display_name: 'Kabir',
    joined_at: '2027-01-10T10:00:00Z',
    left_at: '2027-01-13T18:00:00Z',
  }

  const afterLeave = evaluateMemberEligibility(earlyLeaver, '2027-01-14T09:00:00Z', true)
  assert.equal(afterLeave.eligible, false)
  assert.equal(afterLeave.reason, 'early_leaver')
})

test('Custom exact split validates exact total sum', () => {
  const members = [
    { id: 'm1', display_name: 'Aarav', joined_at: '2027-01-10T00:00:00Z', left_at: null },
    { id: 'm2', display_name: 'Maya', joined_at: '2027-01-10T00:00:00Z', left_at: null },
  ]

  const bad = buildExpenseParticipants({
    totalAmount: 500,
    currency: 'INR',
    expenseDate: '2027-01-12T12:00:00Z',
    splitType: 'exact',
    members,
    selectedMemberIds: ['m1', 'm2'],
    exactAmountsByMember: { m1: 300, m2: 199 },
  })
  assert.equal(bad.valid, false)

  const good = buildExpenseParticipants({
    totalAmount: 500,
    currency: 'INR',
    expenseDate: '2027-01-12T12:00:00Z',
    splitType: 'exact',
    members,
    selectedMemberIds: ['m1', 'm2'],
    exactAmountsByMember: { m1: 300, m2: 200 },
  })
  assert.equal(good.valid, true)
  assert.equal(good.participants.length, 2)
})

test('Payer never owes themselves and settlement transactions are minimised', () => {
  const members = [
    { id: 'a', display_name: 'Aarav', role: 'admin', joined_at: '2027-01-01T00:00:00Z', left_at: null },
    { id: 'b', display_name: 'Bianca', role: 'member', joined_at: '2027-01-01T00:00:00Z', left_at: null },
    { id: 'c', display_name: 'Chirag', role: 'member', joined_at: '2027-01-01T00:00:00Z', left_at: null },
  ]

  // Expense 1: A pays 300 split equally A, B, C (each consumes 100) -> B owes A 100, C owes A 100
  // Expense 2: B pays 200 split equally B, C (each consumes 100) -> C owes B 100
  // Net: A = +200, B = 0, C = -200 => Minimised settlement = 1 transaction (C -> A: 200)
  const expenses = [
    {
      id: 'e1',
      amount: 300,
      category: 'stay',
      expense_date: '2027-01-02T12:00:00Z',
      payer_member_id: 'a',
      split_type: 'equal',
      is_advance_fixed: true,
      participants: [
        { member_id: 'a', share_amount: 100, is_included: true },
        { member_id: 'b', share_amount: 100, is_included: true },
        { member_id: 'c', share_amount: 100, is_included: true },
      ],
    },
    {
      id: 'e2',
      amount: 200,
      category: 'food',
      expense_date: '2027-01-03T12:00:00Z',
      payer_member_id: 'b',
      split_type: 'equal',
      is_advance_fixed: false,
      participants: [
        { member_id: 'b', share_amount: 100, is_included: true },
        { member_id: 'c', share_amount: 100, is_included: true },
      ],
    },
  ]

  const ledger = computeTripLedger(members, expenses, 'INR')
  assert.equal(ledger.totalTrip, 500)
  assert.equal(ledger.advanceFixed, 300)
  assert.equal(ledger.onTrip, 200)

  const balA = ledger.memberBalances.find((m) => m.memberId === 'a')
  const balB = ledger.memberBalances.find((m) => m.memberId === 'b')
  const balC = ledger.memberBalances.find((m) => m.memberId === 'c')

  assert.equal(balA.net, 200)
  assert.equal(balB.net, 0)
  assert.equal(balC.net, -200)

  // Minimised from 3 raw debts to 1 transfer
  assert.equal(ledger.settlements.length, 1)
  assert.equal(ledger.settlements[0].fromMemberId, 'c')
  assert.equal(ledger.settlements[0].toMemberId, 'a')
  assert.equal(ledger.settlements[0].amount, 200)
  assert.notEqual(ledger.settlements[0].fromMemberId, ledger.settlements[0].toMemberId)
})

test('JPY zero-decimal currency rounding works cleanly', () => {
  const minor = toMinorUnits(1000, 'JPY')
  assert.equal(minor, 1000)
  assert.equal(fromMinorUnits(minor, 'JPY'), 1000)
  const shares = calculateEqualSharesMinor(minor, ['m1', 'm2', 'm3'])
  assert.equal(shares.m1 + shares.m2 + shares.m3, 1000)
})

test('minimizeSettlements cancels exact opposite pairs first', () => {
  const txs = minimizeSettlements([
    { memberId: 'a', name: 'A', netMinor: 5000 },
    { memberId: 'b', name: 'B', netMinor: -5000 },
    { memberId: 'c', name: 'C', netMinor: 3000 },
    { memberId: 'd', name: 'D', netMinor: -3000 },
  ])
  assert.equal(txs.length, 2)
})
