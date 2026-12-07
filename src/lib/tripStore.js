import { supabase, isSupabaseConfigured } from './supabase.js'
import { createInitialSeedTrips, generateInviteCode, COVER_PRESETS } from './seedData.js'

const LOCAL_STORAGE_KEY = 'tripsplit_workspace_v2'

function readLocalTrips() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
  } catch {
    // Ignore corrupt localStorage and re-seed
  }
  const seeded = createInitialSeedTrips()
  writeLocalTrips(seeded)
  return seeded
}

function writeLocalTrips(trips) {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(trips))
}

function makeId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function shouldUseSupabase(user) {
  return Boolean(isSupabaseConfigured && supabase && user)
}

/**
 * Fetches all trips visible to the active user (Supabase when authenticated, else localStorage).
 */
export async function loadAllTrips(user) {
  if (!shouldUseSupabase(user)) {
    return readLocalTrips()
  }

  const { data: trips, error: tripsErr } = await supabase
    .from('trips')
    .select('*')
    .order('created_at', { ascending: false })

  if (tripsErr) throw tripsErr
  if (!trips || trips.length === 0) return []

  const tripIds = trips.map((t) => t.id)

  const [membersRes, stopsRes, expensesRes, settlementsRes] = await Promise.all([
    supabase.from('trip_members').select('*').in('trip_id', tripIds).order('joined_at', { ascending: true }),
    supabase.from('route_stops').select('*').in('trip_id', tripIds).order('position', { ascending: true }),
    supabase.from('expenses').select('*').in('trip_id', tripIds).order('expense_date', { ascending: false }),
    supabase.from('settlement_records').select('*').in('trip_id', tripIds),
  ])

  if (membersRes.error) throw membersRes.error
  if (stopsRes.error) throw stopsRes.error
  if (expensesRes.error) throw expensesRes.error
  if (settlementsRes.error) throw settlementsRes.error

  const expenseIds = (expensesRes.data || []).map((e) => e.id)
  let participantsData = []
  if (expenseIds.length > 0) {
    const partRes = await supabase
      .from('expense_participants')
      .select('*')
      .in('expense_id', expenseIds)
    if (partRes.error) throw partRes.error
    participantsData = partRes.data || []
  }

  const participantsByExpense = new Map()
  for (const p of participantsData) {
    if (!participantsByExpense.has(p.expense_id)) participantsByExpense.set(p.expense_id, [])
    participantsByExpense.get(p.expense_id).push(p)
  }

  return trips.map((trip) => ({
    ...trip,
    members: (membersRes.data || []).filter((m) => m.trip_id === trip.id),
    stops: (stopsRes.data || [])
      .filter((s) => s.trip_id === trip.id)
      .sort((a, b) => a.position - b.position),
    expenses: (expensesRes.data || [])
      .filter((e) => e.trip_id === trip.id)
      .map((e) => ({
        ...e,
        amount: Number(e.amount),
        participants: (participantsByExpense.get(e.id) || []).map((p) => ({
          ...p,
          share_amount: Number(p.share_amount),
        })),
      })),
    settlement_records: (settlementsRes.data || []).filter((r) => r.trip_id === trip.id),
  }))
}

export async function createTripRecord(payload, user) {
  const inviteCode = generateInviteCode(payload.destination || payload.name)
  const imageUrl = payload.image_url || COVER_PRESETS[2].url

  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const tripId = makeId('trip')
    const memberId = makeId('mem')
    const nowIso = new Date().toISOString()

    const newTrip = {
      id: tripId,
      name: payload.name.trim(),
      origin: payload.origin.trim(),
      destination: payload.destination.trim(),
      start_date: payload.start_date || null,
      end_date: payload.end_date || null,
      base_currency: payload.base_currency || 'INR',
      status: payload.start_date ? 'Upcoming' : 'Planning',
      invite_code: inviteCode,
      image_url: imageUrl,
      is_closed: false,
      closed_at: null,
      created_at: nowIso,
      members: [
        {
          id: memberId,
          trip_id: tripId,
          user_id: 'local-you',
          display_name: payload.creator_name?.trim() || 'You (Admin)',
          email: 'you@tripsplit.app',
          role: 'admin',
          joined_at: nowIso,
          left_at: null,
        },
      ],
      stops: [
        {
          id: makeId('stop'),
          trip_id: tripId,
          position: 0,
          stop_type: 'origin',
          location_name: payload.origin.trim(),
          travel_mode: 'car',
          departure_at: payload.start_date ? `${payload.start_date}T08:00` : '',
          arrival_at: payload.start_date ? `${payload.start_date}T08:00` : '',
          duration_minutes: 0,
          notes: 'Trip origin',
        },
        {
          id: makeId('stop'),
          trip_id: tripId,
          position: 1,
          stop_type: 'destination',
          location_name: payload.destination.trim(),
          travel_mode: 'car',
          arrival_at: payload.end_date ? `${payload.end_date}T18:00` : '',
          departure_at: payload.end_date ? `${payload.end_date}T18:00` : '',
          duration_minutes: 0,
          notes: 'Final destination',
        },
      ],
      expenses: [],
      settlement_records: [],
    }

    const updated = [newTrip, ...trips]
    writeLocalTrips(updated)
    return { trip: newTrip, trips: updated }
  }

  const { data: tripId, error } = await supabase.rpc('create_trip_with_admin', {
    p_name: payload.name,
    p_origin: payload.origin,
    p_destination: payload.destination,
    p_start_date: payload.start_date || null,
    p_end_date: payload.end_date || null,
    p_base_currency: payload.base_currency || 'INR',
    p_invite_code: inviteCode,
    p_image_url: imageUrl,
    p_creator_name: payload.creator_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Trip Admin',
  })

  if (error) throw error
  const trips = await loadAllTrips(user)
  return { trip: trips.find((t) => t.id === tripId) || trips[0], trips }
}

export async function joinTripWithCode({ inviteCode, displayName }, user) {
  const normalizedCode = String(inviteCode || '').trim().toUpperCase()
  if (!normalizedCode) throw new Error('Please enter an invitation code.')

  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const targetIdx = trips.findIndex((t) => t.invite_code.toUpperCase() === normalizedCode)
    if (targetIdx === -1) {
      throw new Error(`No trip found with invitation code "${normalizedCode}". Try GOA-2027 or MNL-2027.`)
    }

    const trip = { ...trips[targetIdx] }
    const nowIso = new Date().toISOString()
    const cleanName = displayName?.trim() || 'New Traveler'
    const existingMember = trip.members.find(
      (m) => m.display_name.toLowerCase() === cleanName.toLowerCase()
    )

    let joinedMember
    if (existingMember) {
      joinedMember = {
        ...existingMember,
        left_at: null,
        joined_at: existingMember.left_at ? nowIso : existingMember.joined_at,
      }
      trip.members = trip.members.map((m) => (m.id === existingMember.id ? joinedMember : m))
    } else {
      joinedMember = {
        id: makeId('mem'),
        trip_id: trip.id,
        user_id: null,
        display_name: cleanName,
        email: '',
        role: 'member',
        joined_at: nowIso,
        left_at: null,
      }
      trip.members = [...trip.members, joinedMember]
    }

    trips[targetIdx] = trip
    writeLocalTrips(trips)
    return { trip, joinedMember, trips }
  }

  const { data: tripId, error } = await supabase.rpc('join_trip_by_invite_code', {
    p_invite_code: normalizedCode,
    p_display_name: displayName?.trim() || user.email?.split('@')[0] || 'Traveler',
  })
  if (error) throw error
  const trips = await loadAllTrips(user)
  const trip = trips.find((t) => t.id === tripId)
  return { trip, joinedMember: null, trips }
}

export async function addTripMember(tripId, { display_name, role = 'member', joined_at }, user) {
  const joinTs = joined_at ? new Date(joined_at).toISOString() : new Date().toISOString()
  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const updated = trips.map((t) => {
      if (t.id !== tripId) return t
      const newMember = {
        id: makeId('mem'),
        trip_id: tripId,
        user_id: null,
        display_name: display_name.trim(),
        email: '',
        role,
        joined_at: joinTs,
        left_at: null,
      }
      return { ...t, members: [...t.members, newMember] }
    })
    writeLocalTrips(updated)
    return updated
  }

  const { error } = await supabase.from('trip_members').insert({
    trip_id: tripId,
    display_name: display_name.trim(),
    role,
    joined_at: joinTs,
  })
  if (error) throw error
  return loadAllTrips(user)
}

export async function updateMemberRole(tripId, memberId, role, user) {
  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const updated = trips.map((t) =>
      t.id !== tripId
        ? t
        : {
            ...t,
            members: t.members.map((m) => (m.id === memberId ? { ...m, role } : m)),
          }
    )
    writeLocalTrips(updated)
    return updated
  }

  const { error } = await supabase.from('trip_members').update({ role }).eq('id', memberId)
  if (error) throw error
  return loadAllTrips(user)
}

export async function leaveTripMember(tripId, memberId, user) {
  const nowIso = new Date().toISOString()
  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const updated = trips.map((t) =>
      t.id !== tripId
        ? t
        : {
            ...t,
            members: t.members.map((m) => (m.id === memberId ? { ...m, left_at: nowIso } : m)),
          }
    )
    writeLocalTrips(updated)
    return updated
  }

  const { error } = await supabase
    .from('trip_members')
    .update({ left_at: nowIso })
    .eq('id', memberId)
  if (error) throw error
  return loadAllTrips(user)
}

export async function toggleTripClosed(tripId, isClosed, user) {
  const closedAt = isClosed ? new Date().toISOString() : null
  const status = isClosed ? 'Settled & Closed' : 'Active'

  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const updated = trips.map((t) =>
      t.id !== tripId ? t : { ...t, is_closed: isClosed, closed_at: closedAt, status }
    )
    writeLocalTrips(updated)
    return updated
  }

  const { error } = await supabase
    .from('trips')
    .update({ is_closed: isClosed, closed_at: closedAt, status })
    .eq('id', tripId)
  if (error) throw error
  return loadAllTrips(user)
}

export async function saveRouteStops(tripId, orderedStops, user) {
  const normalized = orderedStops.map((s, idx) => ({
    ...s,
    id: s.id || makeId('stop'),
    trip_id: tripId,
    position: idx,
    stop_type: idx === 0 ? 'origin' : idx === orderedStops.length - 1 ? 'destination' : 'stop',
  }))

  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const updated = trips.map((t) => (t.id !== tripId ? t : { ...t, stops: normalized }))
    writeLocalTrips(updated)
    return updated
  }

  // Replace stops cleanly to ensure contiguous position ordering
  const { error: delErr } = await supabase.from('route_stops').delete().eq('trip_id', tripId)
  if (delErr) throw delErr

  if (normalized.length > 0) {
    const rows = normalized.map((s) => ({
      trip_id: tripId,
      position: s.position,
      stop_type: s.stop_type,
      location_name: s.location_name,
      travel_mode: s.travel_mode || 'car',
      arrival_at: s.arrival_at || null,
      departure_at: s.departure_at || null,
      duration_minutes: s.duration_minutes !== '' && s.duration_minutes != null ? Number(s.duration_minutes) : null,
      notes: s.notes || '',
    }))
    const { error: insErr } = await supabase.from('route_stops').insert(rows)
    if (insErr) throw insErr
  }

  return loadAllTrips(user)
}

export async function saveExpense(tripId, expensePayload, existingExpenseId, user) {
  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const updated = trips.map((t) => {
      if (t.id !== tripId) return t
      const expenseObj = {
        id: existingExpenseId || makeId('exp'),
        trip_id: tripId,
        title: expensePayload.title.trim(),
        amount: Number(expensePayload.amount),
        category: expensePayload.category,
        expense_date: expensePayload.expense_date,
        payer_member_id: expensePayload.payer_member_id,
        split_type: expensePayload.split_type,
        is_advance_fixed: Boolean(expensePayload.is_advance_fixed),
        include_late_joiners: Boolean(expensePayload.include_late_joiners),
        notes: expensePayload.notes || '',
        participants: expensePayload.participants,
      }
      const exists = t.expenses.some((e) => e.id === expenseObj.id)
      const nextExpenses = exists
        ? t.expenses.map((e) => (e.id === expenseObj.id ? expenseObj : e))
        : [expenseObj, ...t.expenses]
      return { ...t, expenses: nextExpenses }
    })
    writeLocalTrips(updated)
    return updated
  }

  let expenseId = existingExpenseId
  const baseRow = {
    trip_id: tripId,
    title: expensePayload.title.trim(),
    amount: Number(expensePayload.amount),
    category: expensePayload.category,
    expense_date: expensePayload.expense_date,
    payer_member_id: expensePayload.payer_member_id,
    split_type: expensePayload.split_type,
    is_advance_fixed: Boolean(expensePayload.is_advance_fixed),
    include_late_joiners: Boolean(expensePayload.include_late_joiners),
    notes: expensePayload.notes || '',
    created_by: user.id,
  }

  if (expenseId) {
    const { error } = await supabase.from('expenses').update(baseRow).eq('id', expenseId)
    if (error) throw error
    const { error: delPartErr } = await supabase
      .from('expense_participants')
      .delete()
      .eq('expense_id', expenseId)
    if (delPartErr) throw delPartErr
  } else {
    const { data, error } = await supabase.from('expenses').insert(baseRow).select('id').single()
    if (error) throw error
    expenseId = data.id
  }

  const participantRows = expensePayload.participants.map((p) => ({
    expense_id: expenseId,
    member_id: p.member_id,
    share_amount: Number(p.share_amount),
    is_included: Boolean(p.is_included),
    is_admin_override: Boolean(p.is_admin_override),
  }))

  if (participantRows.length > 0) {
    const { error: partErr } = await supabase.from('expense_participants').insert(participantRows)
    if (partErr) throw partErr
  }

  return loadAllTrips(user)
}

export async function deleteExpenseRecord(tripId, expenseId, user) {
  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const updated = trips.map((t) =>
      t.id !== tripId
        ? t
        : { ...t, expenses: t.expenses.filter((e) => e.id !== expenseId) }
    )
    writeLocalTrips(updated)
    return updated
  }

  const { error } = await supabase.from('expenses').delete().eq('id', expenseId)
  if (error) throw error
  return loadAllTrips(user)
}

export async function toggleSettlementRecord(tripId, tx, isCurrentlySettled, user) {
  if (!shouldUseSupabase(user)) {
    const trips = readLocalTrips()
    const updated = trips.map((t) => {
      if (t.id !== tripId) return t
      const records = t.settlement_records || []
      if (isCurrentlySettled) {
        return {
          ...t,
          settlement_records: records.filter(
            (r) =>
              !(
                r.from_member_id === tx.fromMemberId &&
                r.to_member_id === tx.toMemberId &&
                Number(r.amount) === Number(tx.amount)
              )
          ),
        }
      }
      return {
        ...t,
        settlement_records: [
          ...records,
          {
            id: makeId('settle'),
            trip_id: tripId,
            from_member_id: tx.fromMemberId,
            to_member_id: tx.toMemberId,
            amount: Number(tx.amount),
            settled_at: new Date().toISOString(),
          },
        ],
      }
    })
    writeLocalTrips(updated)
    return updated
  }

  if (isCurrentlySettled) {
    const { error } = await supabase
      .from('settlement_records')
      .delete()
      .eq('trip_id', tripId)
      .eq('from_member_id', tx.fromMemberId)
      .eq('to_member_id', tx.toMemberId)
    if (error) throw error
  } else {
    const { error } = await supabase.from('settlement_records').insert({
      trip_id: tripId,
      from_member_id: tx.fromMemberId,
      to_member_id: tx.toMemberId,
      amount: Number(tx.amount),
      marked_by: user.id,
    })
    if (error) throw error
  }

  return loadAllTrips(user)
}

export function resetLocalDemoWorkspace() {
  const seeded = createInitialSeedTrips()
  writeLocalTrips(seeded)
  return seeded
}
