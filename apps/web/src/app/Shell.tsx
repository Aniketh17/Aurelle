import { NavLink, Outlet, useLocation } from 'react-router';
import { Plus, Settings as SettingsIcon } from 'lucide-react';
import { cn } from '../lib/cn.ts';
import { Monogram, Wordmark } from '../ui/Monogram.tsx';
import { StatusBanner } from '../ui/StatusBanner.tsx';
import { Button } from '../ui/Button.tsx';
import { CaptureProvider, useCapture } from '../features/capture/CaptureSheet.tsx';
import { NAV, type NavItem } from './nav.ts';
import { useScrollTopOnNavigate } from './useScrollTop.ts';

export function Shell() {
  return (
    <CaptureProvider>
      <ShellLayout />
    </CaptureProvider>
  );
}

function ShellLayout() {
  const capture = useCapture();
  useScrollTopOnNavigate();
  const openCapture = () => capture({ kind: 'menu' });

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <Rail onCapture={openCapture} />

      <div className="flex min-h-dvh min-w-0 flex-col">
        <StatusBanner />
        <main
          id="main"
          className={cn(
            'relative mx-auto w-full max-w-[46rem] flex-1 px-5 sm:px-8',
            'pt-[calc(var(--safe-top)+1.5rem)] pb-[calc(var(--tabbar-h)+var(--safe-bottom)+2.5rem)]',
            'lg:px-12 lg:pt-14 lg:pb-20',
          )}
        >
          <MobileSettingsLink />
          <Outlet />
        </main>
      </div>

      <TabBar onCapture={openCapture} />
    </div>
  );
}

/** Phones have no sidebar: Settings lives top-right on every page (hidden on Settings itself). */
function MobileSettingsLink() {
  const { pathname } = useLocation();
  if (pathname.startsWith('/settings')) return null;
  return (
    <NavLink
      to="/settings"
      aria-label="Settings"
      className={cn(
        'absolute right-3 top-[calc(var(--safe-top)+1rem)] z-10 flex size-11 items-center justify-center rounded-full lg:hidden',
        'border border-line bg-surface text-muted shadow-sm transition-colors active:bg-sunken',
      )}
    >
      <SettingsIcon className="size-5" strokeWidth={1.5} aria-hidden="true" />
    </NavLink>
  );
}

function TabBar({ onCapture }: { onCapture: () => void }) {
  const [left, right] = [NAV.slice(0, 2), NAV.slice(2)];
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-(--safe-bottom) lg:hidden"
    >
      <div className="mx-auto grid h-(--tabbar-h) max-w-lg grid-cols-5 items-stretch px-2">
        {left.map((item) => (
          <Tab key={item.to} item={item} />
        ))}
        <div className="flex items-start justify-center">
          <button
            type="button"
            onClick={onCapture}
            aria-label="Capture — add an expense, income or scan"
            className={cn(
              '-mt-5 flex size-15 items-center justify-center rounded-full bg-gold text-on-gold',
              'shadow-[0_6px_18px_-4px_color-mix(in_oklab,var(--gold)_65%,transparent)] ring-[5px] ring-paper',
              'transition-transform duration-(--dur-micro) ease-aurelle active:scale-95',
            )}
          >
            <Plus className="size-6.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        {right.map((item) => (
          <Tab key={item.to} item={item} />
        ))}
      </div>
    </nav>
  );
}

function Tab({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) =>
        cn(
          'relative flex flex-col items-center justify-center gap-1 rounded-xl text-[0.6875rem] font-medium tracking-[0.01em]',
          'transition-colors duration-(--dur-standard)',
          isActive ? 'text-ink' : 'text-faint hover:text-muted',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'absolute top-0 h-[2px] w-6 rounded-full bg-gold transition-opacity duration-(--dur-standard)',
              isActive ? 'opacity-100' : 'opacity-0',
            )}
            aria-hidden="true"
          />
          <Icon className="size-[1.375rem]" strokeWidth={isActive ? 1.75 : 1.5} aria-hidden="true" />
          {item.label}
        </>
      )}
    </NavLink>
  );
}

function Rail({ onCapture }: { onCapture: () => void }) {
  const location = useLocation();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line px-5 py-8 lg:flex">
      <NavLink to="/" className="mb-12 flex items-center gap-3 px-2" aria-label="AURELLE — Today">
        <Monogram framed className="size-9 rounded-[0.6rem]" />
        <Wordmark />
      </NavLink>

      <nav aria-label="Primary" className="flex flex-col gap-1">
        {NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'group relative flex h-11 items-center gap-3 rounded-control px-3 text-[0.9375rem]',
                  'transition-colors duration-(--dur-standard)',
                  isActive ? 'bg-surface font-medium text-ink shadow-sm' : 'text-muted hover:bg-sunken/60 hover:text-ink',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute inset-y-3 -left-5 w-[2px] rounded-full bg-gold" aria-hidden="true" />}
                  <Icon className="size-5" strokeWidth={isActive ? 1.75 : 1.5} aria-hidden="true" />
                  {item.label}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <Button variant="primary" className="mt-8" icon={<Plus className="size-4.5" strokeWidth={2} />} onClick={onCapture} full>
        New entry
      </Button>

      <div className="mt-auto border-t border-line pt-4">
        <NavLink
          to="/settings"
          className={cn(
            'flex h-11 items-center gap-3 rounded-control px-3 text-[0.9375rem] transition-colors',
            location.pathname.startsWith('/settings') ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:bg-sunken/60 hover:text-ink',
          )}
        >
          <SettingsIcon className="size-5" strokeWidth={1.5} aria-hidden="true" />
          Settings
        </NavLink>
      </div>
    </aside>
  );
}
