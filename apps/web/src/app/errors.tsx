import { Component, type ErrorInfo, type ReactNode } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Compass, TriangleAlert } from 'lucide-react';
import { Button } from '../ui/Button.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';

function Fallback({ detail }: { detail?: string }) {
  return (
    <div className="flex min-h-[70dvh] items-center justify-center">
      <EmptyState
        icon={<TriangleAlert className="size-6" strokeWidth={1.5} />}
        title="Something went off script"
        action={
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reload AURELLE
          </Button>
        }
      >
        <p>Your data is safe on this device. Reloading usually fixes this.</p>
        {detail && <p className="mt-3 font-mono text-[0.75rem] text-faint">{detail}</p>}
      </EmptyState>
    </div>
  );
}

/** errorElement for routes. */
export function RouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFound />;
  console.error(error);
  return <Fallback detail={error instanceof Error ? error.message : undefined} />;
}

export function NotFound() {
  return (
    <EmptyState
      icon={<Compass className="size-6" strokeWidth={1.5} />}
      title="This page isn’t in the ledger"
      action={
        <Link to="/" className="inline-flex h-12 items-center rounded-control border border-line bg-surface px-5 font-medium shadow-sm">
          Back to Today
        </Link>
      }
    >
      The address may be mistyped, or the page has moved.
    </EmptyState>
  );
}

/** Last line of defence for errors outside the router (e.g. during start-up). */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AURELLE crashed', error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="px-5">
          <Fallback detail={this.state.error.message} />
        </div>
      );
    }
    return this.props.children;
  }
}
