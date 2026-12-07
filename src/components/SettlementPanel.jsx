import { useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Copy,
  Check,
  Sparkles,
  Lock,
  Unlock,
  FileText,
} from 'lucide-react'
import { formatMoney } from '../lib/finance.js'

export default function SettlementPanel({
  trip,
  ledger,
  isAdmin,
  canEdit,
  onToggleSettlementPaid,
  onToggleCloseTrip,
}) {
  const [copiedSummary, setCopiedSummary] = useState(false)
  const currency = trip.base_currency || 'INR'

  const settledCount = ledger.settlements.filter((s) => s.isSettled).length
  const totalTxCount = ledger.settlements.length

  function buildCloseSummaryText() {
    const lines = [
      `TRIPSPLIT SUMMARY — ${trip.name}`,
      `Route: ${trip.origin} → ${trip.destination}`,
      `Total Trip Cost: ${formatMoney(ledger.totalTrip, currency)}`,
      `Advance Fixed: ${formatMoney(ledger.advanceFixed, currency)} | On-Trip: ${formatMoney(ledger.onTrip, currency)}`,
      '',
      'MEMBER BALANCES (Paid vs Consumed):',
      ...ledger.memberBalances.map(
        (b) =>
          `- ${b.name}: Paid ${formatMoney(b.paid, currency)}, Consumed ${formatMoney(
            b.consumed,
            currency
          )}, Net ${formatMoney(b.net, currency, { showSign: true })}`
      ),
      '',
      `MINIMISED SETTLEMENTS (${ledger.settlements.length} transfers):`,
      ...(ledger.settlements.length === 0
        ? ['- All balances are already settled!']
        : ledger.settlements.map(
            (tx) =>
              `- ${tx.fromName} pays ${tx.toName}: ${formatMoney(tx.amount, currency)} ${
                tx.isSettled ? '[SETTLED]' : '[PENDING]'
              }`
          )),
    ]
    return lines.join('\n')
  }

  function handleCopySummary() {
    navigator.clipboard?.writeText(buildCloseSummaryText())
    setCopiedSummary(true)
    setTimeout(() => setCopiedSummary(false), 2000)
  }

  return (
    <div className="space-y-6">
      {/* Live Balances */}
      <section className="rounded-3xl border border-[#e9e8df] bg-white p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#7b8c79]">LIVE LEDGER</p>
            <h3 className="mt-1 text-xl font-semibold text-[#202b25]">Net member balances</h3>
          </div>
          <span className="rounded-full bg-[#f1f3ec] px-3.5 py-1.5 text-xs font-medium text-[#465949]">
            Total trip cost: <strong className="text-[#234c3b]">{formatMoney(ledger.totalTrip, currency)}</strong>
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ledger.memberBalances.map((b) => {
            const isOwed = b.netMinor > 0
            const owes = b.netMinor < 0

            return (
              <div
                key={b.memberId}
                className="rounded-2xl border border-[#ebeae1] bg-[#fcfcf9] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-semibold text-[#202b25]">{b.name}</h4>
                    <p className="text-[11px] text-[#7c847a]">
                      {b.leftAt ? 'Left trip' : 'Active traveler'}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isOwed
                        ? 'bg-[#e5f1e8] text-[#234c3b]'
                        : owes
                        ? 'bg-[#fae8e4] text-[#a14334]'
                        : 'bg-[#eff0ea] text-[#5e665e]'
                    }`}
                  >
                    {isOwed ? 'Gets back' : owes ? 'Owes' : 'Settled'}
                  </span>
                </div>

                <div className="mt-4 flex items-baseline justify-between border-t border-[#efeee6] pt-3">
                  <span className="text-xs text-[#777c72]">Net balance</span>
                  <span
                    className={`font-mono text-lg font-bold ${
                      isOwed ? 'text-[#234c3b]' : owes ? 'text-[#a14334]' : 'text-[#48524a]'
                    }`}
                  >
                    {formatMoney(b.netMinor, currency, { isMinor: true, showSign: true })}
                  </span>
                </div>

                <div className="mt-2 flex justify-between text-[11px] text-[#737b71]">
                  <span>Paid: {formatMoney(b.paidMinor, currency, { isMinor: true })}</span>
                  <span>Share: {formatMoney(b.consumedMinor, currency, { isMinor: true })}</span>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Minimised Settlement Plan */}
      <section className="rounded-3xl border border-[#e9e8df] bg-white p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#7b8c79]">SMART SETTLEMENT</p>
            <h3 className="mt-1 text-xl font-semibold text-[#202b25]">
              Minimised payment plan
            </h3>
            <p className="mt-1 text-xs text-[#777c72]">
              {ledger.rawPairwiseCount > totalTxCount
                ? `Simplified from ${ledger.rawPairwiseCount} expense splits down to ${totalTxCount} direct ${
                    totalTxCount === 1 ? 'transfer' : 'transfers'
                  }.`
                : 'Deterministic minimum-cash-flow settlement with exact rounding.'}
            </p>
          </div>

          {totalTxCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf4ee] px-3.5 py-1.5 text-xs font-semibold text-[#234c3b]">
              <Sparkles size={13} /> {settledCount}/{totalTxCount} settled
            </span>
          )}
        </div>

        {ledger.settlements.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#d5ddd1] bg-[#f7f9f5] p-8 text-center">
            <CheckCircle2 size={28} className="mx-auto text-[#234c3b]" />
            <p className="mt-2 font-semibold text-[#234c3b]">Everyone is squared up!</p>
            <p className="mt-1 text-xs text-[#69776a]">
              No pending transfers needed right now.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {ledger.settlements.map((tx) => (
              <div
                key={tx.id}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 transition ${
                  tx.isSettled
                    ? 'border-[#cfe2d3] bg-[#f2f8f3]'
                    : 'border-[#e8e7de] bg-[#fbfbf8]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded-xl bg-white px-3 py-1.5 text-sm font-semibold text-[#202b25] shadow-xs">
                    {tx.fromName}
                  </span>
                  <ArrowRight size={16} className="text-[#64836e]" />
                  <span className="rounded-xl bg-[#e7efe8] px-3 py-1.5 text-sm font-semibold text-[#234c3b]">
                    {tx.toName}
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <span className="font-mono text-lg font-bold text-[#202b25]">
                    {formatMoney(tx.amountMinor, currency, { isMinor: true })}
                  </span>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onToggleSettlementPaid(tx, tx.isSettled)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                        tx.isSettled
                          ? 'bg-[#234c3b] text-white'
                          : 'border border-[#d5dbd0] bg-white text-[#3d5243] hover:bg-[#f2f4ee]'
                      }`}
                    >
                      {tx.isSettled ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                      {tx.isSettled ? 'Settled' : 'Mark paid'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Close Trip Summary */}
      <section className="rounded-3xl border border-[#d6e0d4] bg-[#f2f5ef] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#56735d]">CLOSE-TRIP SUMMARY</p>
            <h3 className="mt-1 text-xl font-semibold text-[#202b25]">
              {trip.is_closed ? 'Trip closed & archived' : 'Ready to wrap up this trip?'}
            </h3>
            <p className="mt-1 max-w-xl text-xs leading-5 text-[#5c6a5e]">
              {trip.is_closed
                ? `Closed on ${new Date(trip.closed_at).toLocaleString()}. Editing is locked so final settlement records stay immutable.`
                : 'Generate a final close-trip summary to share with your group or lock the trip once all bills are recorded.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#c6d4c6] bg-white px-4 py-2 text-xs font-medium text-[#234c3b] hover:bg-[#f8faf7]"
            >
              {copiedSummary ? <Check size={14} /> : <Copy size={14} />}
              {copiedSummary ? 'Summary copied!' : 'Copy summary'}
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onToggleCloseTrip(!trip.is_closed)}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-white transition ${
                  trip.is_closed
                    ? 'bg-[#647568] hover:bg-[#4f5f53]'
                    : 'bg-[#234c3b] hover:bg-[#183b2c]'
                }`}
              >
                {trip.is_closed ? <Unlock size={14} /> : <Lock size={14} />}
                {trip.is_closed ? 'Reopen trip' : 'Close trip'}
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-3 rounded-2xl border border-[#e0e6dc] bg-white p-4 sm:grid-cols-4">
          <div>
            <p className="text-[11px] text-[#7b847a]">Total Spend</p>
            <p className="mt-1 font-mono text-base font-bold text-[#202b25]">
              {formatMoney(ledger.totalTrip, currency)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#7b847a]">Per-Person Avg</p>
            <p className="mt-1 font-mono text-base font-bold text-[#234c3b]">
              {formatMoney(ledger.perPersonAverage, currency)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#7b847a]">Advance Fixed</p>
            <p className="mt-1 font-mono text-base font-semibold text-[#475549]">
              {formatMoney(ledger.advanceFixed, currency)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#7b847a]">Pending Transfers</p>
            <p className="mt-1 flex items-center gap-1 font-mono text-base font-semibold text-[#a14334]">
              <FileText size={14} /> {totalTxCount - settledCount}
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
