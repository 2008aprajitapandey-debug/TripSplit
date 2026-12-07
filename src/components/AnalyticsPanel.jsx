import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  AreaChart,
  Area,
  Legend,
} from 'recharts'
import { BarChart3, TrendingUp, Wallet, CalendarCheck2 } from 'lucide-react'
import { formatMoney } from '../lib/finance.js'

export default function AnalyticsPanel({ trip, ledger }) {
  const currency = trip.base_currency || 'INR'
  const activeCategories = ledger.categoryBreakdown.filter((c) => c.amountMinor > 0)
  const topCategory = [...activeCategories].sort((a, b) => b.amountMinor - a.amountMinor)[0]

  const paidVsConsumedData = ledger.memberBalances.map((b) => ({
    name: b.name.split(' ')[0],
    Paid: b.paid,
    Consumed: b.consumed,
  }))

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#e9e8df] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#7b847a]">
            <span>Total trip cost</span>
            <Wallet size={16} className="text-[#234c3b]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[#202b25]">
            {formatMoney(ledger.totalTrip, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#777c72]">
            {(trip.expenses || []).length} logged expenses
          </p>
        </div>

        <div className="rounded-3xl border border-[#e9e8df] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#7b847a]">
            <span>Per-person average</span>
            <TrendingUp size={16} className="text-[#64836e]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[#234c3b]">
            {formatMoney(ledger.perPersonAverage, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#777c72]">
            Across active travelers
          </p>
        </div>

        <div className="rounded-3xl border border-[#e9e8df] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#7b847a]">
            <span>Advance fixed vs on-trip</span>
            <CalendarCheck2 size={16} className="text-[#b58938]" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#202b25]">
            {formatMoney(ledger.advanceFixed, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#777c72]">
            On-trip spend: {formatMoney(ledger.onTrip, currency)}
          </p>
        </div>

        <div className="rounded-3xl border border-[#e9e8df] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#7b847a]">
            <span>Top category</span>
            <BarChart3 size={16} className="text-[#b4654a]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#202b25]">
            {topCategory ? topCategory.label : '—'}
          </p>
          <p className="mt-1 text-[11px] text-[#777c72]">
            {topCategory
              ? `${formatMoney(topCategory.amount, currency)} (${topCategory.percentage}%)`
              : 'No expenses yet'}
          </p>
        </div>
      </div>

      {ledger.totalTripMinor === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#cfd6ca] bg-white p-12 text-center">
          <BarChart3 size={30} className="mx-auto text-[#7c947f]" />
          <p className="mt-3 font-semibold text-[#202b25]">Analytics will appear once expenses are added</p>
          <p className="mt-1 text-xs text-[#777c72]">
            Add stay, food, or transport costs to unlock category, daily trend, and paid-vs-consumed charts.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Category Breakdown */}
            <div className="rounded-3xl border border-[#e9e8df] bg-white p-5 sm:p-6">
              <p className="text-xs font-semibold tracking-[0.16em] text-[#7b8c79]">CATEGORY BREAKDOWN</p>
              <h3 className="mt-1 text-lg font-semibold text-[#202b25]">Where the budget went</h3>

              <div className="mt-4 grid items-center gap-4 sm:grid-cols-2">
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={activeCategories}
                        dataKey="amount"
                        nameKey="label"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={3}
                      >
                        {activeCategories.map((entry) => (
                          <Cell key={entry.id} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val) => formatMoney(val, currency)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-2.5">
                  {ledger.categoryBreakdown.map((cat) => (
                    <div key={cat.id}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 font-medium text-[#354238]">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: cat.color }}
                          />
                          {cat.label}
                        </span>
                        <span className="font-mono font-semibold text-[#202b25]">
                          {formatMoney(cat.amount, currency)}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#f0f1ea]">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${cat.percentage}%`, backgroundColor: cat.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Day-wise Spending Trends */}
            <div className="rounded-3xl border border-[#e9e8df] bg-white p-5 sm:p-6">
              <p className="text-xs font-semibold tracking-[0.16em] text-[#7b8c79]">DAILY TRENDS</p>
              <h3 className="mt-1 text-lg font-semibold text-[#202b25]">Day-wise spending curve</h3>

              <div className="mt-4 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={ledger.dailyTrends} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="forestArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#234c3b" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#234c3b" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ecebe3" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6c746b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#6c746b' }} />
                    <Tooltip formatter={(val) => formatMoney(val, currency)} />
                    <Area
                      type="monotone"
                      dataKey="amount"
                      name="Daily Spend"
                      stroke="#234c3b"
                      strokeWidth={2.5}
                      fill="url(#forestArea)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Paid vs Consumed Comparison */}
          <div className="rounded-3xl border border-[#e9e8df] bg-white p-5 sm:p-6">
            <p className="text-xs font-semibold tracking-[0.16em] text-[#7b8c79]">PER-PERSON COMPARISON</p>
            <h3 className="mt-1 text-lg font-semibold text-[#202b25]">Paid vs. Consumed by traveler</h3>

            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paidVsConsumedData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ecebe3" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#4e584f' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6c746b' }} />
                  <Tooltip formatter={(val) => formatMoney(val, currency)} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Paid" fill="#234c3b" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Consumed" fill="#b4654a" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
