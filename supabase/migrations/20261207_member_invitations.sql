-- Non-destructive migration: Member Email Invitations, Account Linking & Safe Join Fix
-- Run this in the Supabase SQL Editor on your existing project.
-- Does NOT drop, truncate, or modify any existing trips, expenses, routes, or member timestamps.

-- 1. Allow a previously left member to safely start a new active stint if they rejoin,
--    while keeping only ONE active membership per (trip_id, user_id) and preserving
--    their original (joined_at, left_at) row untouched.
DROP INDEX IF EXISTS public.idx_trip_members_unique_user;
CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_members_unique_active_user
  ON public.trip_members(trip_id, user_id)
  WHERE user_id IS NOT NULL AND left_at IS NULL;

-- 2. Create trip_invitations table for email-based invitations & guest account linking
CREATE TABLE IF NOT EXISTS public.trip_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL CHECK (char_length(trim(invited_email)) > 3),
  invited_name TEXT DEFAULT '',
  role trip_role NOT NULL DEFAULT 'member',
  target_member_id UUID REFERENCES public.trip_members(id) ON DELETE SET NULL,
  invite_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_invitations_trip_id
  ON public.trip_invitations(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_invitations_token
  ON public.trip_invitations(invite_token);
CREATE INDEX IF NOT EXISTS idx_trip_invitations_email_lower
  ON public.trip_invitations(lower(invited_email));

CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_invitations_unique_pending_email
  ON public.trip_invitations(trip_id, lower(invited_email))
  WHERE status = 'pending';

CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_invitations_unique_pending_member
  ON public.trip_invitations(target_member_id)
  WHERE status = 'pending' AND target_member_id IS NOT NULL;

DROP TRIGGER IF EXISTS set_trip_invitations_updated_at ON public.trip_invitations;
CREATE TRIGGER set_trip_invitations_updated_at
  BEFORE UPDATE ON public.trip_invitations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 3. Enable RLS on trip_invitations
ALTER TABLE public.trip_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members or invitee can view trip invitations" ON public.trip_invitations;
CREATE POLICY "Members or invitee can view trip invitations" ON public.trip_invitations
  FOR SELECT USING (
    public.is_trip_member(trip_id)
    OR lower(invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Admins can create trip invitations" ON public.trip_invitations;
CREATE POLICY "Admins can create trip invitations" ON public.trip_invitations
  FOR INSERT WITH CHECK (
    public.is_trip_admin(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

DROP POLICY IF EXISTS "Admins can update trip invitations" ON public.trip_invitations;
CREATE POLICY "Admins can update trip invitations" ON public.trip_invitations
  FOR UPDATE USING (
    public.is_trip_admin(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  )
  WITH CHECK (
    public.is_trip_admin(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

DROP POLICY IF EXISTS "Admins can delete trip invitations" ON public.trip_invitations;
CREATE POLICY "Admins can delete trip invitations" ON public.trip_invitations
  FOR DELETE USING (
    public.is_trip_admin(trip_id)
    AND NOT public.is_trip_closed(trip_id)
  );

-- 4. Update enforce_trip_member_update_rules:
--    Still blocks ALL client-side attempts to alter role, joined_at, trip_id, or user_id.
--    ONLY permits linking an unclaimed placeholder (OLD.user_id IS NULL -> NEW.user_id = auth.uid())
--    when called from the trusted SECURITY DEFINER accept_trip_invitation RPC, while still
--    forbidding any change to joined_at, left_at, or trip_id.
CREATE OR REPLACE FUNCTION public.enforce_trip_member_update_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trusted_link BOOLEAN := current_setting('app.trusted_invite_accept', true) = 'on';
BEGIN
  IF public.is_trip_closed(OLD.trip_id) THEN
    RAISE EXCEPTION 'Cannot modify members of a closed trip';
  END IF;

  IF v_trusted_link THEN
    IF NEW.trip_id IS DISTINCT FROM OLD.trip_id
       OR NEW.joined_at IS DISTINCT FROM OLD.joined_at
       OR NEW.left_at IS DISTINCT FROM OLD.left_at THEN
      RAISE EXCEPTION 'Cannot alter membership identity or join timestamp';
    END IF;
    IF OLD.user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot reassign an already linked membership';
    END IF;
    RETURN NEW;
  END IF;

  IF NOT public.is_trip_admin(OLD.trip_id) THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only trip admins can change member roles';
    END IF;
    IF NEW.trip_id IS DISTINCT FROM OLD.trip_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.joined_at IS DISTINCT FROM OLD.joined_at THEN
      RAISE EXCEPTION 'Cannot alter membership identity or join timestamp';
    END IF;
    IF OLD.left_at IS NOT NULL THEN
      RAISE EXCEPTION 'Previously left memberships cannot be modified directly';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5. Fix join_trip_by_invite_code:
--    - Never overwrites an existing member's joined_at, display_name, or left_at.
--    - If already active, returns v_trip_id idempotently (no duplicate).
--    - If previously left, preserves the old left record untouched (protecting historical
--      expenses and post-leave protection) and inserts a new active stint from NOW().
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
  v_is_closed BOOLEAN;
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_active_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to join a trip';
  END IF;

  SELECT id, is_closed INTO v_trip_id, v_is_closed
  FROM public.trips
  WHERE upper(invite_code) = upper(trim(p_invite_code));

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Invalid invitation code';
  END IF;

  IF v_is_closed THEN
    RAISE EXCEPTION 'This trip is closed and no longer accepting new members';
  END IF;

  -- Check if user already has an active membership (idempotent, no overwrite)
  SELECT id INTO v_active_id
  FROM public.trip_members
  WHERE trip_id = v_trip_id
    AND user_id = v_uid
    AND left_at IS NULL;

  IF v_active_id IS NOT NULL THEN
    RETURN v_trip_id;
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  -- Insert a new active membership (existing left rows remain intact and untouched)
  INSERT INTO public.trip_members (trip_id, user_id, display_name, email, role, joined_at)
  VALUES (
    v_trip_id,
    v_uid,
    coalesce(nullif(trim(p_display_name), ''), split_part(coalesce(v_email, 'Traveler'), '@', 1)),
    v_email,
    'member',
    NOW()
  );

  RETURN v_trip_id;
END;
$$;

-- 6. Server-side RPC: Create email invitation (Admin only, validates target placeholder)
CREATE OR REPLACE FUNCTION public.create_trip_invitation(
  p_trip_id UUID,
  p_invited_email TEXT,
  p_invited_name TEXT DEFAULT NULL,
  p_role trip_role DEFAULT 'member',
  p_target_member_id UUID DEFAULT NULL,
  p_invite_token TEXT DEFAULT NULL
)
RETURNS public.trip_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_email TEXT := lower(trim(coalesce(p_invited_email, '')));
  v_token TEXT;
  v_target public.trip_members%ROWTYPE;
  v_existing_active UUID;
  v_inv public.trip_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_trip_admin(p_trip_id) THEN
    RAISE EXCEPTION 'Only trip admins can send invitations';
  END IF;

  IF public.is_trip_closed(p_trip_id) THEN
    RAISE EXCEPTION 'Cannot invite members to a closed trip';
  END IF;

  IF v_clean_email = '' OR position('@' in v_clean_email) < 2 THEN
    RAISE EXCEPTION 'Please enter a valid email address';
  END IF;

  -- Prevent inviting an email that is already an active member
  SELECT id INTO v_existing_active
  FROM public.trip_members
  WHERE trip_id = p_trip_id
    AND left_at IS NULL
    AND lower(coalesce(email, '')) = v_clean_email;

  IF v_existing_active IS NOT NULL THEN
    RAISE EXCEPTION 'This email is already an active member of the trip';
  END IF;

  IF p_target_member_id IS NOT NULL THEN
    SELECT * INTO v_target
    FROM public.trip_members
    WHERE id = p_target_member_id AND trip_id = p_trip_id;

    IF v_target.id IS NULL THEN
      RAISE EXCEPTION 'Target placeholder member not found in this trip';
    END IF;
    IF v_target.user_id IS NOT NULL THEN
      RAISE EXCEPTION 'This member already has a linked authenticated account';
    END IF;
    IF v_target.left_at IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot link an account to a member who already left';
    END IF;
  END IF;

  v_token := coalesce(
    nullif(upper(trim(p_invite_token)), ''),
    'INV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
  );

  INSERT INTO public.trip_invitations (
    trip_id,
    invited_email,
    invited_name,
    role,
    target_member_id,
    invite_token,
    status,
    invited_by
  )
  VALUES (
    p_trip_id,
    v_clean_email,
    coalesce(nullif(trim(p_invited_name), ''), v_target.display_name, ''),
    coalesce(v_target.role, p_role, 'member'),
    p_target_member_id,
    v_token,
    'pending',
    v_uid
  )
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$$;

-- 7. Server-side RPC: Accept email invitation & link placeholder member if targeted
CREATE OR REPLACE FUNCTION public.accept_trip_invitation(
  p_invite_token TEXT,
  p_display_name TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user_email TEXT;
  v_inv public.trip_invitations%ROWTYPE;
  v_target public.trip_members%ROWTYPE;
  v_active_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in or create an account to accept this invitation';
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_uid;
  IF v_user_email IS NULL OR trim(v_user_email) = '' THEN
    RAISE EXCEPTION 'Authenticated account must have an email address';
  END IF;

  SELECT * INTO v_inv
  FROM public.trip_invitations
  WHERE upper(invite_token) = upper(trim(coalesce(p_invite_token, '')))
  FOR UPDATE;

  IF v_inv.id IS NULL THEN
    RAISE EXCEPTION 'Invitation token not found';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'This invitation is % and can no longer be accepted', v_inv.status;
  END IF;

  IF v_inv.expires_at <= NOW() THEN
    UPDATE public.trip_invitations SET status = 'expired' WHERE id = v_inv.id;
    RAISE EXCEPTION 'This invitation has expired';
  END IF;

  IF public.is_trip_closed(v_inv.trip_id) THEN
    RAISE EXCEPTION 'This trip is closed and no longer accepting invitations';
  END IF;

  -- Server-side email match validation: users cannot claim another person's invite
  IF lower(trim(v_inv.invited_email)) <> lower(trim(v_user_email)) THEN
    RAISE EXCEPTION 'This invitation was sent to %, but you are signed in as %', v_inv.invited_email, v_user_email;
  END IF;

  -- If user is already an active member of this trip, mark invite accepted idempotently
  SELECT id INTO v_active_id
  FROM public.trip_members
  WHERE trip_id = v_inv.trip_id
    AND user_id = v_uid
    AND left_at IS NULL;

  IF v_active_id IS NOT NULL THEN
    UPDATE public.trip_invitations
    SET status = 'accepted',
        accepted_by = v_uid,
        accepted_at = NOW()
    WHERE id = v_inv.id;
    RETURN v_inv.trip_id;
  END IF;

  -- If invitation targets a manually added placeholder member, link without overwriting timestamps
  IF v_inv.target_member_id IS NOT NULL THEN
    SELECT * INTO v_target
    FROM public.trip_members
    WHERE id = v_inv.target_member_id
      AND trip_id = v_inv.trip_id
    FOR UPDATE;

    IF v_target.id IS NULL THEN
      RAISE EXCEPTION 'Linked placeholder member no longer exists on this trip';
    END IF;

    IF v_target.user_id IS NOT NULL THEN
      RAISE EXCEPTION 'This placeholder member is already linked to an account';
    END IF;

    IF v_target.left_at IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot link to a member who has already left the trip';
    END IF;

    PERFORM set_config('app.trusted_invite_accept', 'on', true);

    UPDATE public.trip_members
    SET user_id = v_uid,
        email = v_user_email
    WHERE id = v_target.id;
  ELSE
    INSERT INTO public.trip_members (
      trip_id,
      user_id,
      display_name,
      email,
      role,
      joined_at
    )
    VALUES (
      v_inv.trip_id,
      v_uid,
      coalesce(
        nullif(trim(p_display_name), ''),
        nullif(trim(v_inv.invited_name), ''),
        split_part(v_user_email, '@', 1)
      ),
      v_user_email,
      v_inv.role,
      NOW()
    );
  END IF;

  UPDATE public.trip_invitations
  SET status = 'accepted',
      accepted_by = v_uid,
      accepted_at = NOW()
  WHERE id = v_inv.id;

  RETURN v_inv.trip_id;
END;
$$;

-- 8. Server-side RPC: List pending invitations for the signed-in user's email
CREATE OR REPLACE FUNCTION public.get_my_pending_invitations()
RETURNS TABLE (
  id UUID,
  trip_id UUID,
  trip_name TEXT,
  trip_origin TEXT,
  trip_destination TEXT,
  invited_email TEXT,
  invited_name TEXT,
  role trip_role,
  target_member_id UUID,
  invite_token TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    i.id,
    i.trip_id,
    t.name AS trip_name,
    t.origin AS trip_origin,
    t.destination AS trip_destination,
    i.invited_email,
    i.invited_name,
    i.role,
    i.target_member_id,
    i.invite_token,
    i.expires_at,
    i.created_at
  FROM public.trip_invitations i
  JOIN public.trips t ON t.id = i.trip_id
  WHERE i.status = 'pending'
    AND i.expires_at > NOW()
    AND NOT t.is_closed
    AND lower(i.invited_email) = lower(coalesce((SELECT email FROM auth.users WHERE id = auth.uid()), ''))
  ORDER BY i.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.create_trip_invitation(UUID, TEXT, TEXT, trip_role, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_trip_invitation(UUID, TEXT, TEXT, trip_role, UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.accept_trip_invitation(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_trip_invitation(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_pending_invitations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_pending_invitations() TO authenticated;
