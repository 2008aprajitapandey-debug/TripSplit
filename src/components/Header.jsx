import { Compass, Menu, X, Ticket, Database, CloudOff, UserCheck } from 'lucide-react'

export default function Header({
  activeTab,
  onSelectTab,
  mobileMenu,
  setMobileMenu,
  onOpenJoinModal,
  onOpenAuthModal,
  isSupabaseReady,
  user,
  onGoHome,
}) {
  const navItems = ['Overview', 'My trips', 'Expenses']

  const userInitial = user?.email
    ? user.email.slice(0, 1).toUpperCase()
    : 'A'

  return (
    <header className="sticky top-0 z-40 border-b border-[#e9e8df] bg-[#f8f7f2]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-10">
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-2.5 text-left transition hover:opacity-90"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#234c3b] text-white shadow-sm">
            <Compass size={20} />
          </div>
          <span className="text-xl font-semibold tracking-tight text-[#202b25]">
            trip<span className="text-[#64836e]">split.</span>
          </span>
        </button>

        <nav className="hidden items-center gap-8 md:flex">
          {navItems.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => onSelectTab(item)}
              className={`text-sm transition ${
                activeTab === item
                  ? 'font-semibold text-[#234c3b]'
                  : 'text-[#85877e] hover:text-[#234c3b]'
              }`}
            >
              {item}
            </button>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <button
            type="button"
            onClick={onOpenJoinModal}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d9ded3] bg-white px-3.5 py-2 text-xs font-medium text-[#234c3b] transition hover:border-[#234c3b] hover:bg-[#f2f5ef]"
          >
            <Ticket size={14} /> Join with code
          </button>

          <button
            type="button"
            onClick={onOpenAuthModal}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition ${
              isSupabaseReady && user
                ? 'border border-[#cbe0d0] bg-[#e9f2ec] text-[#234c3b]'
                : 'border border-[#e4e5d9] bg-[#f2f1ea] text-[#5c655d] hover:bg-[#e8e7de]'
            }`}
            title="Database & account settings"
          >
            {isSupabaseReady && user ? (
              <>
                <Database size={13} /> Cloud Synced
              </>
            ) : isSupabaseReady ? (
              <>
                <UserCheck size={13} /> Sign in
              </>
            ) : (
              <>
                <CloudOff size={13} /> Local Mode
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenAuthModal}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e4e9df] text-sm font-semibold text-[#31553f] transition hover:bg-[#d6dfd0]"
            title={user?.email || 'Local Workspace Profile'}
          >
            {userInitial}
          </button>
        </div>

        <button
          type="button"
          className="rounded-lg p-2 text-[#234c3b] md:hidden"
          onClick={() => setMobileMenu(!mobileMenu)}
          aria-label="Toggle navigation menu"
        >
          {mobileMenu ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {mobileMenu && (
        <div className="flex flex-col gap-3 border-t border-[#e9e8df] bg-[#f8f7f2] px-6 py-4 md:hidden">
          {navItems.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                onSelectTab(item)
                setMobileMenu(false)
              }}
              className={`text-left text-sm ${
                activeTab === item ? 'font-semibold text-[#234c3b]' : 'text-[#5c655d]'
              }`}
            >
              {item}
            </button>
          ))}
          <div className="mt-2 flex flex-wrap gap-2 border-t border-[#e9e8df] pt-3">
            <button
              type="button"
              onClick={() => {
                onOpenJoinModal()
                setMobileMenu(false)
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d9ded3] bg-white px-3.5 py-2 text-xs font-medium text-[#234c3b]"
            >
              <Ticket size={14} /> Join with code
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenAuthModal()
                setMobileMenu(false)
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e4e5d9] bg-[#f2f1ea] px-3.5 py-2 text-xs font-medium text-[#5c655d]"
            >
              {isSupabaseReady && user ? 'Cloud Synced' : isSupabaseReady ? 'Sign in' : 'Supabase Setup / Local'}
            </button>
          </div>
        </div>
      )}
    </header>
  )
}
