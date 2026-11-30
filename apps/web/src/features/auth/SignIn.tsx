import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { ApiError, NetworkError } from '../../data/api.ts';
import { signIn } from '../../data/auth.ts';
import { Button } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { Monogram, Wordmark } from '../../ui/Monogram.tsx';

/** Shown once per device (D-022). */
export function SignIn() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!username || !password) {
      setError('Enter your username and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(username.trim(), password);
    } catch (err) {
      if (err instanceof NetworkError) setError('Can’t reach AURELLE right now. Check your connection and try again.');
      else if (err instanceof ApiError) setError(err.message);
      else setError('Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-6 py-[calc(var(--safe-top)+2rem)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[12%] left-1/2 size-[34rem] -translate-x-1/2 rounded-full opacity-50"
        style={{ background: 'radial-gradient(closest-side, var(--gold-soft), transparent)' }}
      />
      <main className="rise relative w-full max-w-sm">
        <div className="mb-10 flex flex-col items-center text-center">
          <Monogram framed className="size-[4.5rem] rounded-[1rem] shadow-lg" />
          <Wordmark className="mt-6 text-lg" />
          <p className="mt-2 font-display text-[1.0625rem] text-muted italic">A private ledger, beautifully kept.</p>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <Field
            label="Username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <Field
            label="Password"
            name="password"
            type={reveal ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={error ?? undefined}
            trailing={
              <button
                type="button"
                onClick={() => setReveal((r) => !r)}
                aria-label={reveal ? 'Hide password' : 'Show password'}
                aria-pressed={reveal}
                className="-mr-2 flex size-10 items-center justify-center rounded-full text-muted hover:text-ink"
              >
                {reveal ? <EyeOff className="size-4.5" strokeWidth={1.5} /> : <Eye className="size-4.5" strokeWidth={1.5} />}
              </button>
            }
          />
          <Button type="submit" variant="primary" size="lg" full loading={busy} className="mt-2">
            Sign in
          </Button>
        </form>
        <p className="mt-6 text-center type-caption font-normal text-faint">You’ll only need to do this once on this device.</p>
      </main>
    </div>
  );
}

export function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="Opening AURELLE">
      <Monogram framed className="size-14 animate-pulse rounded-[0.8rem]" />
    </div>
  );
}
