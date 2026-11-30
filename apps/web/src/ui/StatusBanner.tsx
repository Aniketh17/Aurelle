import { CloudOff, RefreshCw } from 'lucide-react';
import { useSyncStatus, syncNow } from '../data/sync.ts';
import { usePendingCount } from '../data/hooks.ts';
import { useOnline } from '../lib/useOnline.ts';

/** A slim, calm notice when the device is offline or sync needs attention. Silent otherwise. */
export function StatusBanner() {
  const online = useOnline();
  const sync = useSyncStatus();
  const pending = usePendingCount();

  if (!online || sync.state === 'offline') {
    return (
      <div role="status" className="flex items-center justify-center gap-2 bg-sunken px-4 py-2 type-caption text-muted">
        <CloudOff className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        Offline — everything still works.
        {pending > 0 && ` ${pending} ${pending === 1 ? 'change' : 'changes'} will sync later.`}
      </div>
    );
  }
  if (sync.state === 'error') {
    return (
      <div role="status" className="flex items-center justify-center gap-2 bg-attention-soft px-4 py-2 type-caption text-ink">
        Couldn’t sync just now.
        <button type="button" onClick={() => void syncNow()} className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
          <RefreshCw className="size-3" strokeWidth={2} aria-hidden="true" />
          Try again
        </button>
      </div>
    );
  }
  return null;
}
