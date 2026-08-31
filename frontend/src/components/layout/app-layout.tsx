import { LogOut, Menu, PanelsTopLeft, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { navItemsFor } from '@/components/layout/nav-items';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/auth-context';
import { initialsOf } from '@/lib/format';
import { cn } from '@/lib/utils';

function SidebarContent({
  items,
  onNavigate,
}: {
  items: ReturnType<typeof navItemsFor>;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col gap-1 p-3">
      <Link
        to="/"
        onClick={onNavigate}
        className="mb-4 flex items-center gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-sidebar-accent"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <PanelsTopLeft className="h-5 w-5" />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="text-sm font-semibold">RRaj Fabricators</span>
        </span>
      </Link>

      <nav className="flex flex-1 flex-col gap-1">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground',
              )
            }
          >
            <item.icon className="h-[1.15rem] w-[1.15rem] shrink-0" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, isAdmin, logout } = useAuth();
  const location = useLocation();

  // Close the drawer whenever the route changes.
  useEffect(() => setMobileOpen(false), [location.pathname]);

  const items = navItemsFor(isAdmin);
  const current = items.find((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
  );

  return (
    // Fixed to the viewport: the shell never scrolls, only regions inside it do.
    // 100dvh (not 100vh) so mobile browser chrome doesn't cut off the bottom.
    <div className="flex h-[100dvh] overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        <div className="h-full overflow-y-auto scrollbar-thin">
          <SidebarContent items={items} />
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside className="absolute left-0 top-0 h-full w-72 border-r border-sidebar-border bg-sidebar shadow-xl animate-fade-in">
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-2 top-3"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </Button>
            <SidebarContent items={items} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-40 flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </Button>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold sm:text-base">{current?.label ?? 'RRaj Fabricators'}</h1>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">{current?.description}</p>
          </div>

          <ThemeToggle />

          <span className="hidden items-center gap-2 sm:flex">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
              {initialsOf(user?.name ?? 'U')}
            </span>
            <span className="text-sm">{user?.name}</span>
          </span>

          {/* Sign out is a single click — no menu to open first. */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => logout()}
            className="gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </header>

        {/* Pages fill this box; each decides which of its regions scrolls. */}
        <main className="min-h-0 flex-1 overflow-hidden p-3 sm:p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
