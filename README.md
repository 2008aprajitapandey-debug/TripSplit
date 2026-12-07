# TripSplit — Collaborative Group Trip Planner & Smart Expense Settlement

TripSplit is a modern travel-planning and group expense settlement application designed with a warm cream and forest-green editorial aesthetic. Groups can plan multi-stop itineraries together, join via shareable invitation codes, log shared or advance-fixed expenses with timestamp-aware member eligibility, view real-time analytics, and settle up using the minimum number of transfers.

---

## Features

### 1. Trip Management & Collaboration
- Create trips with name, origin, destination, start/end dates, base currency (`INR`, `USD`, `EUR`, `GBP`, `JPY`, `AUD`, `CAD`, `SGD`, `AED`, `THB`), and cover image.
- Shareable invitation codes and one-click invite links (`/?invite=CODE`).
- Role-based access (`admin` and `member`) with explicit `joined_at` and `left_at` timestamps.
- Members can leave a trip at any time; leaving records their exact departure timestamp.

### 2. Multi-Stop Route Planner
- Origin, unlimited intermediate stops, and final destination.
- Add, edit, delete, and reorder stops with immediate persistence.
- Travel mode support per leg: **Car/Cab**, **Bus**, **Train**, **Flight**, **Bike**, and **Walking**.
- Stores planned arrival/departure timestamps, leg durations, and route notes.

### 3. Deterministic Expense Management
- Six expense categories: `stay`, `food`, `transport`, `activities`, `shopping`, and `other`.
- **Equal splits** and **custom exact-amount splits** computed in integer minor units (cents/paise) so shares always sum to the exact expense total with zero floating-point drift.
- Mark expenses as **fixed in advance** (pre-booked stays, flights, buses).
- **Timestamp-aware fairness**:
  - **Late joiners** (`expense_date < joined_at`) are automatically excluded from earlier expenses by default, with an explicit **Admin Override** toggle to include them when appropriate.
  - **Early leavers** (`expense_date > left_at`) are strictly protected and never charged for expenses logged after they left.
- Payers never owe themselves; self-consumption is netted cleanly against total paid.

### 4. Live Balances & Minimised Settlement
- Real-time net balance calculation (`Paid - Consumed`) per traveler.
- **Minimum-transaction settlement algorithm**:
  1. Cancels exact equal-and-opposite balances first.
  2. Applies greedy max-debtor to max-creditor matching (`≤ N - 1` transfers).
- Mark individual settlement transfers as paid/settled.
- **Close-Trip Summary**: Admins can close/archive or reopen a trip and copy a formatted settlement report.

### 5. Analytics Dashboard
- Total trip cost, per-person average, and advance-fixed vs. on-trip spending breakdown.
- Category-wise spending donut chart & progress breakdown.
- Day-wise spending trend area chart.
- Per-member **Paid vs. Consumed** grouped bar chart.

---

## Tech Stack
- **Frontend**: React 19, Vite, Tailwind CSS v4, Lucide React, Recharts
- **Database & Auth**: Supabase (PostgreSQL + Row Level Security + RPC functions)
- **Fallback / Offline Mode**: Seamless `localStorage` persistent workspace when Supabase credentials are not configured

---

## Project Architecture

```text
TripSplit/
├── .env.example                 # Public Supabase environment variable template
├── supabase/
│   └── schema.sql               # Relational tables, indexes, triggers, RPCs, and RLS policies
├── src/
│   ├── lib/
│   │   ├── finance.js           # Deterministic minor-unit split, eligibility & settlement engine
│   │   ├── finance.test.js      # Node unit tests for splits, overrides, rounding & settlements
│   │   ├── supabase.js          # Conditional Supabase client initialization
│   │   ├── seedData.js          # Initial Goa & Manali trips + cover presets
│   │   └── tripStore.js         # Unified Supabase + localStorage persistence adapter
│   ├── components/
│   │   ├── Header.jsx           # Top navigation, Join modal trigger & sync status pill
│   │   ├── AuthAndSetupModal.jsx# Supabase sign-in/up & local setup instructions
│   │   ├── CreateTripModal.jsx  # New trip creation form
│   │   ├── JoinTripModal.jsx    # Join via invitation code or URL param
│   │   ├── TripDetailView.jsx   # Trip workspace header & sub-tab router
│   │   ├── RoutePlanner.jsx     # Multi-stop itinerary editor & reorder controls
│   │   ├── ExpensesPanel.jsx    # Expense CRUD, filters, eligibility & split UI
│   │   ├── SettlementPanel.jsx  # Live balances, minimised transfers & close-trip summary
│   │   ├── AnalyticsPanel.jsx   # Recharts visualizations & KPIs
│   │   └── MembersPanel.jsx     # Invite sharing, roles, leave-trip & persona switcher
│   ├── App.jsx                  # Dashboard, cross-trip feed & workspace orchestration
│   └── index.css                # Tailwind v4 & editorial typography tokens
└── index.html
```

---

## Local Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Locally (Zero-Config Local Workspace)
TripSplit works immediately without external credentials using a persistent browser workspace pre-loaded with sample trips (`GOA-2027` and `MNL-2027`):
```bash
npm run dev
```

### 3. Run Unit Tests & Production Build
```bash
node --test src/lib/finance.test.js
npm run lint
npm run build
```

---

## Supabase Database Setup

1. Create a free project in [Supabase](https://supabase.com/).
2. Open the **SQL Editor** in your Supabase Dashboard, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and run it. This creates:
   - Tables: `profiles`, `trips`, `trip_members`, `route_stops`, `expenses`, `expense_participants`, `settlement_records`
   - Indexes on invite codes, trip foreign keys, stop positions, and expense timestamps
   - `SECURITY DEFINER` helper functions (`is_trip_member`, `is_active_trip_member`, `is_trip_admin`)
   - RPCs (`create_trip_with_admin`, `join_trip_by_invite_code`)
   - Strict **Row Level Security (RLS)** policies on every table
3. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
4. Add your **Project URL** and **public `anon` key** from **Supabase Project Settings → API**:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
   > **Security note:** Never place `service_role` keys or database passwords in `.env` or frontend code.
5. Restart `npm run dev` and click **Sign in** in the header to use authenticated multi-user cloud persistence.

---

## Deployment (Vercel / Netlify)

1. Push this repository to GitHub.
2. Import the project into **Vercel** or **Netlify**:
   - **Build command**: `npm run build`
   - **Output directory**: `dist`
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in your hosting provider's Environment Variables settings.
4. In Supabase **Authentication → URL Configuration**, add your deployed domain to **Site URL** and **Redirect URLs**.
