import { useState } from 'react'
import { X, ArrowRight, Sparkles } from 'lucide-react'
import { CURRENCIES } from '../lib/finance.js'
import { COVER_PRESETS } from '../lib/seedData.js'

export default function CreateTripModal({ isOpen, onClose, onCreate }) {
  const [name, setName] = useState('')
  const [origin, setOrigin] = useState('')
  const [destination, setDestination] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [creatorName, setCreatorName] = useState('You (Aarav)')
  const [imageUrl, setImageUrl] = useState(COVER_PRESETS[2].url)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!isOpen) return null

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    if (!name.trim() || !origin.trim() || !destination.trim()) {
      setError('Please enter a trip name, origin, and destination.')
      return
    }
    if (startDate && endDate && endDate < startDate) {
      setError('End date cannot be earlier than start date.')
      return
    }

    setSubmitting(true)
    try {
      await onCreate({
        name: name.trim(),
        origin: origin.trim(),
        destination: destination.trim(),
        start_date: startDate || null,
        end_date: endDate || null,
        base_currency: currency,
        creator_name: creatorName.trim() || 'Trip Admin',
        image_url: imageUrl,
      })
      setName('')
      setOrigin('')
      setDestination('')
      setStartDate('')
      setEndDate('')
      onClose()
    } catch (err) {
      setError(err.message || 'Could not create trip.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251d]/55 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#e4e5d9] bg-[#fbfaf6] p-6 shadow-2xl sm:p-7">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold tracking-widest text-[#7b8c79]">SOMETHING TO LOOK FORWARD TO</p>
            <h2 className="mt-1.5 text-2xl font-semibold text-[#202b25]">Create a new trip</h2>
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
            <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Trip name *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Autumn in Spiti Valley"
              className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Origin *</label>
              <input
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="e.g. Chandigarh"
                className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Destination *</label>
              <input
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. Kaza, Himachal"
                className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Start date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">End date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Base currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full rounded-xl border border-[#e1e3d9] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              >
                {Object.values(CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.symbol.trim()} · {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Your display name (Admin)</label>
              <input
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border border-[#e1e3d9] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-[#3f4d43]">Cover inspiration</label>
            <div className="grid grid-cols-5 gap-2">
              {COVER_PRESETS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => setImageUrl(preset.url)}
                  className={`group relative h-14 overflow-hidden rounded-xl border-2 transition ${
                    imageUrl === preset.url ? 'border-[#234c3b] ring-2 ring-[#234c3b]/20' : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                  title={preset.label}
                >
                  <img src={preset.url} alt={preset.label} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-[#fceceb] px-3.5 py-2.5 text-xs font-medium text-[#9c3227]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#234c3b] py-3.5 text-sm font-medium text-white transition hover:bg-[#183b2c] disabled:opacity-60"
          >
            <Sparkles size={15} />
            {submitting ? 'Creating trip...' : 'Create trip & generate invite'}
            <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  )
}
