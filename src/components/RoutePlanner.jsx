import { useState } from 'react'
import {
  Car,
  Bus,
  Train,
  Plane,
  Bike,
  Footprints,
  Plus,
  ArrowUp,
  ArrowDown,
  Pencil,
  Trash2,
  Clock,
  MapPin,
  Check,
  X,
} from 'lucide-react'
import { TRAVEL_MODES } from '../lib/finance.js'

const MODE_ICON_MAP = {
  car: Car,
  bus: Bus,
  train: Train,
  flight: Plane,
  bike: Bike,
  walk: Footprints,
}

function formatDuration(minutes) {
  if (!minutes && minutes !== 0) return null
  const num = Number(minutes)
  if (!Number.isFinite(num) || num <= 0) return null
  const h = Math.floor(num / 60)
  const m = num % 60
  if (h > 0 && m > 0) return `${h}h ${m}m`
  if (h > 0) return `${h}h`
  return `${m}m`
}

function formatDateTimeDisplay(dt) {
  if (!dt) return 'Flexible'
  const d = new Date(dt)
  if (Number.isNaN(d.getTime())) return dt
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function RoutePlanner({ trip, onSaveStops, canEdit }) {
  const stops = trip.stops || []
  const [editingId, setEditingId] = useState(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const emptyForm = {
    location_name: '',
    travel_mode: 'car',
    arrival_at: '',
    departure_at: '',
    duration_minutes: '',
    notes: '',
    insertPosition: Math.max(1, stops.length - 1),
  }

  const [form, setForm] = useState(emptyForm)

  function openAdd() {
    setEditingId(null)
    setForm({
      ...emptyForm,
      insertPosition: Math.max(1, stops.length - 1),
    })
    setError('')
    setShowAddForm(true)
  }

  function openEdit(stop) {
    setShowAddForm(false)
    setEditingId(stop.id)
    setForm({
      location_name: stop.location_name || '',
      travel_mode: stop.travel_mode || 'car',
      arrival_at: stop.arrival_at ? String(stop.arrival_at).slice(0, 16) : '',
      departure_at: stop.departure_at ? String(stop.departure_at).slice(0, 16) : '',
      duration_minutes: stop.duration_minutes ?? '',
      notes: stop.notes || '',
      insertPosition: stop.position,
    })
    setError('')
  }

  async function handleSaveForm(e) {
    e.preventDefault()
    setError('')
    if (!form.location_name.trim()) {
      setError('Location name is required.')
      return
    }
    if (form.arrival_at && form.departure_at && form.departure_at < form.arrival_at) {
      // Only warn on intermediate stops; origin might have departure >= arrival
      const targetStop = stops.find((s) => s.id === editingId)
      if (!targetStop || targetStop.stop_type === 'stop') {
        setError('Departure time cannot be earlier than arrival time at a stop.')
        return
      }
    }

    setSaving(true)
    try {
      let nextStops = [...stops]
      if (editingId) {
        nextStops = nextStops.map((s) =>
          s.id === editingId
            ? {
                ...s,
                location_name: form.location_name.trim(),
                travel_mode: form.travel_mode,
                arrival_at: form.arrival_at || null,
                departure_at: form.departure_at || null,
                duration_minutes: form.duration_minutes === '' ? null : Number(form.duration_minutes),
                notes: form.notes.trim(),
              }
            : s
        )
      } else {
        const newStop = {
          id: `stop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          trip_id: trip.id,
          location_name: form.location_name.trim(),
          travel_mode: form.travel_mode,
          arrival_at: form.arrival_at || null,
          departure_at: form.departure_at || null,
          duration_minutes: form.duration_minutes === '' ? null : Number(form.duration_minutes),
          notes: form.notes.trim(),
        }
        const insertAt = Math.min(Math.max(0, Number(form.insertPosition)), nextStops.length)
        nextStops.splice(insertAt, 0, newStop)
      }

      await onSaveStops(nextStops)
      setEditingId(null)
      setShowAddForm(false)
    } catch (err) {
      setError(err.message || 'Failed to save route stop.')
    } finally {
      setSaving(false)
    }
  }

  async function moveStop(index, direction) {
    const target = index + direction
    if (target < 0 || target >= stops.length) return
    const next = [...stops]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    await onSaveStops(next)
  }

  async function deleteStop(stopId) {
    if (stops.length <= 2) {
      setError('A route needs at least an origin and a destination.')
      return
    }
    const next = stops.filter((s) => s.id !== stopId)
    await onSaveStops(next)
  }

  const totalMinutes = stops.reduce((acc, s) => acc + (Number(s.duration_minutes) || 0), 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#e9e8df] bg-white p-5 sm:p-6">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-[#7b8c79]">MULTI-STOP ITINERARY</p>
          <h3 className="mt-1 text-xl font-semibold text-[#202b25]">
            {stops.length} stops · {formatDuration(totalMinutes) || 'Flexible transit'}
          </h3>
          <p className="mt-1 text-xs text-[#777c72]">
            Add unlimited stops, assign travel modes per leg, and reorder your route anytime.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 rounded-full bg-[#234c3b] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#183b2c]"
          >
            <Plus size={15} /> Add stop
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-[#f0c7c2] bg-[#fceceb] px-4 py-3 text-xs font-medium text-[#9c3227]">
          {error}
        </div>
      )}

      {(showAddForm || editingId) && (
        <form
          onSubmit={handleSaveForm}
          className="rounded-3xl border border-[#d4ddd0] bg-[#f4f6f0] p-5 shadow-sm sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between">
            <h4 className="text-base font-semibold text-[#234c3b]">
              {editingId ? 'Edit route stop' : 'Add a new stop'}
            </h4>
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false)
                setEditingId(null)
              }}
              className="rounded-full p-1.5 text-[#5c685d] hover:bg-white"
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Location name *</label>
              <input
                value={form.location_name}
                onChange={(e) => setForm({ ...form, location_name: e.target.value })}
                placeholder="e.g. Udaipur Lake Pichola"
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Travel mode for this leg</label>
              <select
                value={form.travel_mode}
                onChange={(e) => setForm({ ...form, travel_mode: e.target.value })}
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              >
                {TRAVEL_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Leg duration (minutes)</label>
              <input
                type="number"
                min="0"
                value={form.duration_minutes}
                onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
                placeholder="e.g. 90"
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Planned arrival</label>
              <input
                type="datetime-local"
                value={form.arrival_at}
                onChange={(e) => setForm({ ...form, arrival_at: e.target.value })}
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Planned departure</label>
              <input
                type="datetime-local"
                value={form.departure_at}
                onChange={(e) => setForm({ ...form, departure_at: e.target.value })}
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>

            {!editingId && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Insert position</label>
                <select
                  value={form.insertPosition}
                  onChange={(e) => setForm({ ...form, insertPosition: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#dce0d5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#234c3b]"
                >
                  <option value={0}>At start (new Origin)</option>
                  {stops.map((s, idx) => (
                    <option key={s.id} value={idx + 1}>
                      After {s.location_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={editingId ? 'sm:col-span-2' : ''}>
              <label className="mb-1.5 block text-xs font-semibold text-[#3f4d43]">Notes</label>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Booking ref, meeting point, fuel stop..."
                className="w-full rounded-xl border border-[#dce0d5] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#234c3b]"
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false)
                setEditingId(null)
              }}
              className="rounded-full border border-[#d4d8cd] bg-white px-4 py-2 text-xs font-medium text-[#5c655d] hover:bg-[#f2f3ed]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#234c3b] px-5 py-2 text-xs font-medium text-white hover:bg-[#183b2c] disabled:opacity-60"
            >
              <Check size={14} /> {saving ? 'Saving...' : 'Save stop'}
            </button>
          </div>
        </form>
      )}

      {stops.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#cfd6ca] bg-white p-10 text-center">
          <MapPin size={28} className="mx-auto text-[#7c947f]" />
          <p className="mt-3 font-semibold text-[#202b25]">No stops planned yet</p>
          <p className="mt-1 text-xs text-[#777c72]">Start building your itinerary from origin to destination.</p>
        </div>
      ) : (
        <div className="relative space-y-4 pl-6 sm:pl-8">
          <div className="absolute bottom-8 left-2.5 top-8 w-0.5 bg-[#d9dfd2] sm:left-3.5" />

          {stops.map((stop, idx) => {
            const ModeIcon = MODE_ICON_MAP[stop.travel_mode] || Car
            const modeLabel = TRAVEL_MODES.find((m) => m.id === stop.travel_mode)?.label || stop.travel_mode
            const isOrigin = idx === 0
            const isDest = idx === stops.length - 1

            return (
              <div
                key={stop.id}
                className="relative rounded-3xl border border-[#e9e8df] bg-white p-5 transition hover:shadow-md"
              >
                <div
                  className={`absolute -left-6 top-6 flex h-5 w-5 items-center justify-center rounded-full border-2 sm:-left-8 sm:h-6 sm:w-6 ${
                    isOrigin
                      ? 'border-[#234c3b] bg-[#234c3b] text-white'
                      : isDest
                      ? 'border-[#b4654a] bg-[#b4654a] text-white'
                      : 'border-[#64836e] bg-[#f8f7f2] text-[#234c3b]'
                  }`}
                >
                  <span className="text-[10px] font-bold">{idx + 1}</span>
                </div>

                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                          isOrigin
                            ? 'bg-[#e5efe8] text-[#234c3b]'
                            : isDest
                            ? 'bg-[#f8e7e1] text-[#a35136]'
                            : 'bg-[#f1f2eb] text-[#5c6b5e]'
                        }`}
                      >
                        {isOrigin ? 'Origin' : isDest ? 'Destination' : `Stop ${idx}`}
                      </span>

                      <span className="inline-flex items-center gap-1 rounded-full border border-[#e5e7dc] bg-[#fafaf6] px-2.5 py-0.5 text-[11px] font-medium text-[#47594c]">
                        <ModeIcon size={12} /> {modeLabel}
                      </span>

                      {formatDuration(stop.duration_minutes) && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#777c72]">
                          <Clock size={12} /> {formatDuration(stop.duration_minutes)}
                        </span>
                      )}
                    </div>

                    <h4 className="text-lg font-semibold text-[#202b25]">{stop.location_name}</h4>

                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#6f776d]">
                      {stop.arrival_at && (
                        <span>
                          <strong className="font-medium text-[#3b473e]">Arrive:</strong>{' '}
                          {formatDateTimeDisplay(stop.arrival_at)}
                        </span>
                      )}
                      {stop.departure_at && (
                        <span>
                          <strong className="font-medium text-[#3b473e]">Depart:</strong>{' '}
                          {formatDateTimeDisplay(stop.departure_at)}
                        </span>
                      )}
                    </div>

                    {stop.notes && (
                      <p className="pt-1 text-xs leading-5 text-[#667067]">{stop.notes}</p>
                    )}
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveStop(idx, -1)}
                        className="rounded-lg border border-[#e7e8de] p-1.5 text-[#516053] transition hover:bg-[#f2f4ee] disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === stops.length - 1}
                        onClick={() => moveStop(idx, 1)}
                        className="rounded-lg border border-[#e7e8de] p-1.5 text-[#516053] transition hover:bg-[#f2f4ee] disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(stop)}
                        className="rounded-lg border border-[#e7e8de] p-1.5 text-[#234c3b] transition hover:bg-[#edf3ee]"
                        title="Edit stop"
                      >
                        <Pencil size={14} />
                      </button>
                      {stops.length > 2 && (
                        <button
                          type="button"
                          onClick={() => deleteStop(stop.id)}
                          className="rounded-lg border border-[#efd9d5] p-1.5 text-[#a14334] transition hover:bg-[#fdf1ef]"
                          title="Delete stop"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
