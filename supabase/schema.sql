-- TripSplit PostgreSQL Schema for Supabase
-- Run this script in the Supabase SQL Editor (Dashboard -> SQL Editor -> New Query).
-- Safe, relational schema with Row Level Security (RLS), indexes, and invite-code RPC.

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Enumerated Types (idempotent creation)
DO $$ BEGIN
  CREATE TYPE trip_role AS ENUM ('admin', 'member');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE stop_type AS ENUM ('origin', 'stop', 'destination');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE travel_mode AS ENUM ('car', 'bus', 'train', 'flight', 'bike', 'walk');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE expense_category AS ENUM ('stay', 'food', 'transport', 'activities', 'shopping', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE split_mode AS ENUM ('equal', 'exact');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Profiles Table (synced optionally with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'Traveler',
  email TEXT,
  avatar_color TEXT NOT NULL DEFAULT '#234c3b',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Trips Table
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  origin TEXT NOT NULL CHECK (char_length(trim(origin)) > 0),
  destination TEXT NOT NULL CHECK (char_length(trim(destination)) > 0),
  start_date DATE,
  end_date DATE,
  base_currency TEXT NOT NULL DEFAULT 'INR' CHECK (char_length(base_currency) = 3),
  status TEXT NOT NULL DEFAULT 'Planning',
  invite_code TEXT NOT NULL UNIQUE,
  image_url TEXT,
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  closed_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_trip_dates CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

-- 5. Trip Members Table
-- Records join and leave timestamps explicitly so late-joiner and early-leaver rules are deterministic.
CREATE TABLE IF NOT EXISTS public.trip_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) > 0),
  email TEXT,
  role trip_role NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_member_dates CHECK (left_at IS NULL OR left_at >= joined_at)
);

-- Prevent the same authenticated user from joining the same trip twice concurrently
CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_members_unique_user
  ON public.trip_members(trip_id, user_id)
  WHERE user_id IS NOT NULL;

-- 6. Route Stops Table
CREATE TABLE IF NOT EXISTS public.route_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  stop_type stop_type NOT NULL DEFAULT 'stop',
  location_name TEXT NOT NULL CHECK (char_length(trim(location_name)) > 0),
  travel_mode travel_mode NOT NULL DEFAULT 'car',
  arrival_at TIMESTAMPTZ,
  departure_at TIMESTAMPTZ,
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Expenses Table
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  category expense_category NOT NULL DEFAULT 'other',
  expense_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payer_member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE RESTRICT,
  split_type split_mode NOT NULL DEFAULT 'equal',
  is_advance_fixed BOOLEAN NOT NULL DEFAULT FALSE,
  include_late_joiners BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT DEFAULT '',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Expense Participants Table
CREATE TABLE IF NOT EXISTS public.expense_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE CASCADE,
  share_amount NUMERIC(12, 2) NOT NULL CHECK (share_amount >= 0),
  is_included BOOLEAN NOT NULL DEFAULT TRUE,
  is_admin_override BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (expense_id, member_id)
);

-- 9. Settlement Records Table (marks minimised transfers as settled)
CREATE TABLE IF NOT EXISTS public.settlement_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  from_member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE CASCADE,
  to_member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  settled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  marked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT no_self_settlement CHECK (from_member_id <> to_member_id)
);

-- 10. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_trips_invite_code ON public.trips(invite_code);
CREATE INDEX IF NOT EXISTS idx_trip_members_trip_id ON public.trip_members(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_user_id ON public.trip_members(user_id);
CREATE INDEX IF NOT EXISTS idx_route_stops_trip_pos ON public.route_stops(trip_id, position);
CREATE INDEX IF NOT EXISTS idx_expenses_trip_date ON public.expenses(trip_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_payer ON public.expenses(payer_member_id);
CREATE INDEX IF NOT EXISTS idx_expense_participants_expense ON public.expense_participants(expense_id);
CREATE INDEX IF NOT EXISTS idx_expense_participants_member ON public.expense_participants(member_id);
CREATE INDEX IF NOT EXISTS idx_settlement_records_trip ON public.settlement_records(trip_id);

-- 11. Updated-at Trigger
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_profiles_updated_at ON public.profiles;
CREATE TRIGGER set_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_trips_updated_at ON public.trips;
CREATE TRIGGER set_trips_updated_at
  BEFORE UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_route_stops_updated_at ON public.route_stops;
CREATE TRIGGER set_route_stops_updated_at
  BEFORE UPDATE ON public.route_stops
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_expenses_updated_at ON public.expenses;
CREATE TRIGGER set_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Auto-create profile when a user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(NEW.email, '@', 1), 'Traveler'),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 12. Security Helper Functions (SECURITY DEFINER avoids infinite RLS recursion)
CREATE OR REPLACE FUNCTION public.is_trip_member(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = p_trip_id
      AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_trip_member(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = p_trip_id
      AND user_id = auth.uid()
      AND left_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_trip_admin(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = p_trip_id
      AND user_id = auth.uid()
      AND role = 'admin'
      AND left_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_trip_closed(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_closed FROM public.trips WHERE id = p_trip_id),
    FALSE
  );
$$;

-- Prevent non-admins from escalating roles, altering join timestamps, or mutating closed trips
CREATE OR REPLACE FUNCTION public.enforce_trip_member_update_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_trip_closed(OLD.trip_id) THEN
    RAISE EXCEPTION 'Cannot modify members of a closed trip';
  END IF;

  IF NOT public.is_trip_admin(OLD.trip_id) THEN
    -- Self-updates are restricted to leaving the trip or updating display_name while active
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only trip admins can change member roles';
    END IF;
    IF NEW.trip_id IS DISTINCT FROM OLD.trip_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.joined_at IS DISTINCT FROM OLD.joined_at THEN
      RAISE EXCEPTION 'Cannot alter membership identity or join timestamp';
    END IF;
    IF OLD.left_at IS NOT NULL THEN
      RAISE EXCEPTION 'Use an invitation code to rejoin a trip you previously left';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_trip_member_update ON public.trip_members;
CREATE TRIGGER trg_enforce_trip_member_update
  BEFORE UPDATE ON public.trip_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_trip_member_update_rules();

-- 13. Secure RPCs for Trip Creation and Joining by Invite Code
CREATE OR REPLACE FUNCTION public.create_trip_with_admin(
  p_name TEXT,
  p_origin TEXT,
  p_destination TEXT,
  p_start_date DATE,
  p_end_date DATE,
  p_base_currency TEXT,
  p_invite_code TEXT,
  p_image_url TEXT,
  p_creator_name TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trip_id UUID;
  v_uid UUID := auth.uid();
  v_email TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  INSERT INTO public.trips (
    name, origin, destination, start_date, end_date,
    base_currency, invite_code, image_url, created_by
  )
  VALUES (
    trim(p_name), trim(p_origin), trim(p_destination), p_start_date, p_end_date,
    upper(coalesce(p_base_currency, 'INR')), upper(trim(p_invite_code)), p_image_url, v_uid
  )
  RETURNING id INTO v_trip_id;

  -- Add creator as admin with explicit joined_at
  INSERT INTO public.trip_members (trip_id, user_id, display_name, email, role, joined_at)
  VALUES (v_trip_id, v_uid, coalesce(nullif(trim(p_creator_name), ''), 'Trip Admin'), v_email, 'admin', NOW());

  -- Seed initial Origin and Destination route stops
  INSERT INTO public.route_stops (trip_id, position, stop_type, location_name, travel_mode, departure_at, notes)
  VALUES
    (v_trip_id, 0, 'origin', trim(p_origin), 'car', CASE WHEN p_start_date IS NOT NULL THEN p_start_date::timestamptz ELSE NULL END, 'Starting point'),
    (v_trip_id, 1, 'destination', trim(p_destination), 'car', CASE WHEN p_end_date IS NOT NULL THEN p_end_date::timestamptz ELSE NULL END, 'Final destination');

  RETURN v_trip_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_trip_by_invite_code(
  p_invite_code TEXT,
  p_display_name TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trip_id UUID;
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_existing_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to join a trip';
  END IF;

  SELECT id INTO v_trip_id
  FROM public.trips
  WHERE upper(invite_code) = upper(trim(p_invite_code));

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Invalid invitation code';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  SELECT id INTO v_existing_id
  FROM public.trip_members
  WHERE trip_id = v_trip_id AND user_id = v_uid;

  IF v_existing_id IS NOT NULL THEN
    -- Re-join if previously left
    UPDATE public.trip_members
    SET left_at = NULL,
        joined_at = CASE WHEN left_at IS NOT NULL THEN NOW() ELSE joined_at END,
        display_name = coalesce(nullif(trim(p_display_name), ''), display_name)
    WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.trip_members (trip_id, user_id, display_name, email, role, joined_at)
    VALUES (
      v_trip_id,
      v_uid,
      coalesce(nullif(trim(p_display_name), ''), split_part(coalesce(v_email, 'Traveler'), '@', 1)),
      v_email,
      'member',
      NOW()
    );
  END IF;

  RETURN v_trip_id;
END;
$$;

-- Restrict RPC execution strictly to authenticated users
REVOKE ALL ON FUNCTION public.create_trip_with_admin(TEXT, TEXT, TEXT, DATE, DATE, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_trip_with_admin(TEXT, TEXT, TEXT, DATE, DATE, TEXT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.join_trip_by_invite_code(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_trip_by_invite_code(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.is_trip_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_member(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_active_trip_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_trip_member(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_trip_admin(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_admin(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_trip_closed(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_closed(UUID) TO authenticated;

-- 14. Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_records ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Trips Policies
DROP POLICY IF EXISTS "Members can view their trips" ON public.trips;
CREATE POLICY "Members can view their trips" ON public.trips
  FOR SELECT USING (public.is_trip_member(id));

DROP POLICY IF EXISTS "Authenticated users can create trips" ON public.trips;
CREATE POLICY "Authenticated users can create trips" ON public.trips
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());

DROP POLICY IF EXISTS "Trip admins can update trips" ON public.trips;
CREATE POLICY "Trip admins can update trips" ON public.trips
  FOR UPDATE USING (public.is_trip_admin(id))
  WITH CHECK (public.is_trip_admin(id));

DROP POLICY IF EXISTS "Trip admins can delete trips" ON public.trips;
CREATE POLICY "Trip admins can delete trips" ON public.trips
  FOR DELETE USING (public.is_trip_admin(id));

-- Trip Members Policies
DROP POLICY IF EXISTS "Members can view trip roster" ON public.trip_members;
CREATE POLICY "Members can view trip roster" ON public.trip_members
  FOR SELECT USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS "Admins can add guest or named members" ON public.trip_members;
CREATE POLICY "Admins can add guest or named members" ON public.trip_members
  FOR INSERT WITH CHECK (
    public.is_trip_admin(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

DROP POLICY IF EXISTS "Admins or self can update member record" ON public.trip_members;
CREATE POLICY "Admins or self can update member record" ON public.trip_members
  FOR UPDATE USING (
    NOT public.is_trip_closed(trip_id)
    AND (public.is_trip_admin(trip_id) OR (user_id = auth.uid() AND left_at IS NULL))
  )
  WITH CHECK (
    NOT public.is_trip_closed(trip_id)
    AND (public.is_trip_admin(trip_id) OR user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Admins can remove members" ON public.trip_members;
CREATE POLICY "Admins can remove members" ON public.trip_members
  FOR DELETE USING (
    public.is_trip_admin(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

-- Route Stops Policies
DROP POLICY IF EXISTS "Members can view route stops" ON public.route_stops;
CREATE POLICY "Members can view route stops" ON public.route_stops
  FOR SELECT USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS "Active members can insert route stops" ON public.route_stops;
CREATE POLICY "Active members can insert route stops" ON public.route_stops
  FOR INSERT WITH CHECK (
    public.is_active_trip_member(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

DROP POLICY IF EXISTS "Active members can update route stops" ON public.route_stops;
CREATE POLICY "Active members can update route stops" ON public.route_stops
  FOR UPDATE USING (
    public.is_active_trip_member(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  )
  WITH CHECK (
    public.is_active_trip_member(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

DROP POLICY IF EXISTS "Active members can delete route stops" ON public.route_stops;
CREATE POLICY "Active members can delete route stops" ON public.route_stops
  FOR DELETE USING (
    public.is_active_trip_member(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

-- Expenses Policies
DROP POLICY IF EXISTS "Members can view trip expenses" ON public.expenses;
CREATE POLICY "Members can view trip expenses" ON public.expenses
  FOR SELECT USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS "Active members can insert expenses" ON public.expenses;
CREATE POLICY "Active members can insert expenses" ON public.expenses
  FOR INSERT WITH CHECK (
    public.is_active_trip_member(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

DROP POLICY IF EXISTS "Admins or expense creators can update expenses" ON public.expenses;
CREATE POLICY "Admins or expense creators can update expenses" ON public.expenses
  FOR UPDATE USING (
    NOT public.is_trip_closed(trip_id)
    AND (
      public.is_trip_admin(trip_id)
      OR (public.is_active_trip_member(trip_id) AND created_by = auth.uid())
    )
  )
  WITH CHECK (
    NOT public.is_trip_closed(trip_id)
    AND (
      public.is_trip_admin(trip_id)
      OR (public.is_active_trip_member(trip_id) AND created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Admins or expense creators can delete expenses" ON public.expenses;
CREATE POLICY "Admins or expense creators can delete expenses" ON public.expenses
  FOR DELETE USING (
    NOT public.is_trip_closed(trip_id)
    AND (
      public.is_trip_admin(trip_id)
      OR (public.is_active_trip_member(trip_id) AND created_by = auth.uid())
    )
  );

-- Expense Participants Policies
DROP POLICY IF EXISTS "Members can view expense participants" ON public.expense_participants;
CREATE POLICY "Members can view expense participants" ON public.expense_participants
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND public.is_trip_member(e.trip_id)
    )
  );

DROP POLICY IF EXISTS "Active members can manage expense participants" ON public.expense_participants;
CREATE POLICY "Active members can manage expense participants" ON public.expense_participants
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id
        AND public.is_active_trip_member(e.trip_id)
        AND NOT public.is_trip_closed(e.trip_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.expenses e
      JOIN public.trip_members tm ON tm.id = member_id AND tm.trip_id = e.trip_id
      WHERE e.id = expense_id
        AND public.is_active_trip_member(e.trip_id)
        AND NOT public.is_trip_closed(e.trip_id)
    )
  );

-- Settlement Records Policies
DROP POLICY IF EXISTS "Members can view settlement records" ON public.settlement_records;
CREATE POLICY "Members can view settlement records" ON public.settlement_records
  FOR SELECT USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS "Active members can insert settlement records" ON public.settlement_records;
CREATE POLICY "Active members can insert settlement records" ON public.settlement_records
  FOR INSERT WITH CHECK (
    public.is_active_trip_member(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

DROP POLICY IF EXISTS "Admins or marker can delete settlement records" ON public.settlement_records;
CREATE POLICY "Admins or marker can delete settlement records" ON public.settlement_records
  FOR DELETE USING (
    NOT public.is_trip_closed(trip_id)
    AND (
      public.is_trip_admin(trip_id)
      OR (public.is_active_trip_member(trip_id) AND marked_by = auth.uid())
    )
  );
