import { useEffect, useRef, useState } from 'react';
import { CameraOff } from 'lucide-react';
import { Button } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { Sheet } from '../../ui/Sheet.tsx';

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
  }
}

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

/**
 * Camera barcode scanner (D-019). Uses the native BarcodeDetector where it exists (Chrome on
 * Android); on iPhone Safari it lazy-loads ZXing. Typing the number is always possible.
 */
export function Scanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState('');

  useEffect(() => {
    if (!open) return;
    setError(null);
    setManual('');
    let stopped = false;
    let stream: MediaStream | null = null;
    let zxingControls: { stop: () => void } | null = null;

    const done = (code: string) => {
      if (stopped) return;
      stopped = true;
      navigator.vibrate?.(30);
      onCode(code);
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocamera');
        if (window.BarcodeDetector) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
          if (stopped || !video.current) return;
          video.current.srcObject = stream;
          await video.current.play();
          const detector = new window.BarcodeDetector({ formats: FORMATS });
          const tick = async () => {
            if (stopped || !video.current) return;
            const found = await detector.detect(video.current).catch(() => []);
            if (found[0]?.rawValue) return done(found[0].rawValue);
            setTimeout(tick, 180);
          };
          void tick();
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          if (stopped || !video.current) return;
          const reader = new BrowserMultiFormatReader();
          zxingControls = await reader.decodeFromConstraints({ video: { facingMode: 'environment' }, audio: false }, video.current, (result) => {
            if (result) done(result.getText());
          });
        }
      } catch (err) {
        const name = (err as { name?: string }).name;
        setError(name === 'NotAllowedError' ? 'Camera access was declined. You can allow it in Settings → Safari → Camera, or type the number below.' : 'The camera isn’t available here. Type the barcode number instead.');
      }
    })();

    return () => {
      stopped = true;
      zxingControls?.stop();
      stream?.getTracks().forEach((t) => t.stop());
      const s = video.current?.srcObject as MediaStream | null;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet open={open} onClose={onClose} title="Scan a barcode" description="Point the camera at the barcode — it scans by itself.">
      <div className="flex flex-col gap-4 pt-3 pb-2">
        {error ? (
          <div className="flex items-start gap-3 rounded-control bg-sunken p-4">
            <CameraOff className="mt-0.5 size-5 shrink-0 text-muted" strokeWidth={1.5} aria-hidden="true" />
            <p className="type-body-sm text-muted">{error}</p>
          </div>
        ) : (
          <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-[#0b1a1f]">
            <video ref={video} className="size-full object-cover" playsInline muted aria-label="Camera preview" />
            <div className="pointer-events-none absolute inset-x-10 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-gold/80 shadow-[0_0_0_999px_rgb(0_0_0/0.35)]" aria-hidden="true" />
          </div>
        )}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^\d{6,14}$/.test(manual.trim())) onCode(manual.trim());
          }}
        >
          <Field className="flex-1" label="Or type the number" inputMode="numeric" value={manual} maxLength={14} onChange={(e) => setManual(e.target.value.replace(/\D/g, ''))} />
          <Button type="submit" className="mb-0.5" disabled={!/^\d{6,14}$/.test(manual)}>
            Look up
          </Button>
        </form>
      </div>
    </Sheet>
  );
}
