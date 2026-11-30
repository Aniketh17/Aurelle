import { NavLink, Outlet, useLocation } from 'react-router';
import { Plus, Settings as SettingsIcon } from 'lucide-react';
import { cn } from '../lib/cn.ts';
import { LogoMark, Wordmark } from '../ui/Logo.tsx';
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
        className="sr-only z-50 rounded-control bg-gold px-4 py-2 text-on-gold focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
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
      className="fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.5rem)] z-40 mx-auto max-w-lg rounded-[1.75rem] glass bg-surface-strong shadow-lg lg:hidden"
    >
      <div className="grid h-(--tabbar-h) grid-cols-5 items-stretch px-1.5">
        {left.map((item) => (
          <Tab key={item.to} item={item} />
        ))}
        <div className="flex items-start justify-center">
          <button
            type="button"
            onClick={onCapture}
            aria-label="Capture — add an expense, income or scan"
            className={cn(
              '-mt-4 flex size-15 items-center justify-center rounded-[1.375rem] bg-[linear-gradient(140deg,var(--gold-2),var(--gold))] text-on-gold',
              'shadow-(--glow) ring-4 ring-(--rim)',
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
          isActive ? 'text-gold-ink' : 'text-muted hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'absolute top-1.5 h-8 w-12 rounded-full bg-gold-soft transition-opacity duration-(--dur-standard)',
              isActive ? 'opacity-100' : 'opacity-0',
            )}
            aria-hidden="true"
          />
          <Icon className="relative size-[1.375rem]" strokeWidth={isActive ? 1.75 : 1.5} aria-hidden="true" />
          {item.label}
        </>
      )}
    </NavLink>
  );
}

function Rail({ onCapture }: { onCapture: () => void }) {
  const location = useLocation();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col border-r border-(--rim) bg-surface px-5 py-8 lg:flex">
      <NavLink to="/" className="mb-12 flex items-center gap-3 px-2" aria-label="Fintree — Today">
        <LogoMark framed className="size-9" />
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
                  isActive ? 'bg-gold-soft font-medium text-gold-ink' : 'text-muted hover:bg-sunken/60 hover:text-ink',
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
            location.pathname.startsWith('/settings') ? 'bg-gold-soft text-gold-ink' : 'text-muted hover:bg-sunken/60 hover:text-ink',
          )}
        >
          <SettingsIcon className="size-5" strokeWidth={1.5} aria-hidden="true" />
          Settings
        </NavLink>
      </div>
    </aside>
  );
}
