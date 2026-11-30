import { lazy, Suspense, useEffect } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { checkAuth, useAuthState } from '../data/auth.ts';
import { useSettings } from '../data/hooks.ts';
import { startSyncTriggers } from '../data/sync.ts';
import { useApplyTheme } from '../lib/theme.ts';
import { SignIn, Splash } from '../features/auth/SignIn.tsx';
import { TodayPage } from '../features/today/TodayPage.tsx';
import { Skeleton } from '../ui/Skeleton.tsx';
import { NotFound, RouteError } from './errors.tsx';
import { Shell } from './Shell.tsx';

// Today is in the main bundle; every other screen is its own chunk, fetched on first visit (and
// precached by the service worker, so it still works offline).
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) => async () => ({ Component: (await load())[name] });

const DesignPage = lazy(() => import('../features/design/DesignPage.tsx').then((m) => ({ default: m.DesignPage })));

const router = createBrowserRouter([
  { path: '/setup', lazy: page(() => import('../features/onboarding/OnboardingFlow.tsx'), 'OnboardingFlow'), errorElement: <RouteError />, HydrateFallback: Splash },
  {
    element: <Shell />,
    errorElement: <RouteError />,
    HydrateFallback: Splash,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <TodayPage /> },
          { path: 'money', lazy: page(() => import('../features/money/MoneyPage.tsx'), 'MoneyPage') },
          { path: 'money/documents', lazy: page(() => import('../features/documents/DocumentsPage.tsx'), 'DocumentsPage') },
          { path: 'lists', lazy: page(() => import('../features/lists/ListsPage.tsx'), 'ListsPage') },
          { path: 'lists/:id', lazy: page(() => import('../features/lists/ListPage.tsx'), 'ListPage') },
          { path: 'pantry', lazy: page(() => import('../features/pantry/PantryPage.tsx'), 'PantryPage') },
          { path: 'settings', lazy: page(() => import('../features/settings/SettingsPage.tsx'), 'SettingsPage') },
          {
            path: 'settings/design',
            element: (
              <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                <DesignPage />
              </Suspense>
            ),
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);

export function App() {
  const auth = useAuthState();
  const settings = useSettings();
  useApplyTheme(settings.theme);

  useEffect(() => {
    void checkAuth();
    return startSyncTriggers();
  }, []);

  if (auth === 'checking') return <Splash />;
  if (auth === 'signed-out') return <SignIn />;
  return <RouterProvider router={router} />;
}
