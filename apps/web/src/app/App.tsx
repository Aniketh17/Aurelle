import { lazy, Suspense, useEffect } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { checkAuth, useAuthState } from '../data/auth.ts';
import { useSettings } from '../data/hooks.ts';
import { startSyncTriggers } from '../data/sync.ts';
import { useApplyTheme } from '../lib/theme.ts';
import { SignIn, Splash } from '../features/auth/SignIn.tsx';
import { TodayPage } from '../features/today/TodayPage.tsx';
import { PantryPage } from '../features/pantry/PantryPage.tsx';
import { ListsPage } from '../features/lists/ListsPage.tsx';
import { ListPage } from '../features/lists/ListPage.tsx';
import { MoneyPage } from '../features/money/MoneyPage.tsx';
import { DocumentsPage } from '../features/documents/DocumentsPage.tsx';
import { SettingsPage } from '../features/settings/SettingsPage.tsx';
import { OnboardingFlow } from '../features/onboarding/OnboardingFlow.tsx';
import { Skeleton } from '../ui/Skeleton.tsx';
import { NotFound, RouteError } from './errors.tsx';
import { Shell } from './Shell.tsx';

const DesignPage = lazy(() => import('../features/design/DesignPage.tsx').then((m) => ({ default: m.DesignPage })));

const router = createBrowserRouter([
  { path: '/setup', element: <OnboardingFlow />, errorElement: <RouteError /> },
  {
    element: <Shell />,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <TodayPage /> },
          { path: 'money', element: <MoneyPage /> },
          { path: 'money/documents', element: <DocumentsPage /> },
          { path: 'lists', element: <ListsPage /> },
          { path: 'lists/:id', element: <ListPage /> },
          { path: 'pantry', element: <PantryPage /> },
          { path: 'settings', element: <SettingsPage /> },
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
