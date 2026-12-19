import { useState, useRef, useEffect } from 'react';

interface Props {
  onConfirm:   () => void;
  durationMs?: number;
  disabled?:   boolean;
  style?:      React.CSSProperties;
  children:    React.ReactNode;
  title?:      string;
}

/**
 * Yıkıcı işlemler için yanlış tıklamayı önleyen basılı tutarak onay düğmesi.
 */
export default function HoldButton({
  onConfirm,
  durationMs = 850,
  disabled = false,
  style,
  children,
  title = 'Onaylamak için basılı tut',
}: Props) {
  const [oran, setOran] = useState(0);
  const [tutuyor, setTutuyor] = useState(false);
  const rafRef = useRef<number | null>(null);
  const basRef = useRef<number>(0);

  const iptal = () => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setTutuyor(false);
    setOran(0);
  };

  useEffect(() => () => iptal(), []);

  const basla = () => {
    if (disabled) return;
    setTutuyor(true);
    basRef.current = performance.now();
    const adim = (now: number) => {
      const p = Math.min(1, (now - basRef.current) / durationMs);
      setOran(p);
      if (p >= 1) {
        iptal();
        onConfirm();
      } else {
        rafRef.current = requestAnimationFrame(adim);
      }
    };
    rafRef.current = requestAnimationFrame(adim);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      className="hold-button"
      data-holding={tutuyor ? 'on' : 'off'}
      onPointerDown={basla}
      onPointerUp={iptal}
      onPointerLeave={iptal}
      onPointerCancel={iptal}
      style={{
        ...style,
        '--hold': oran,
      } as React.CSSProperties}
    >
      <span className="hold-fill" />
      <span className="hold-label">{children}</span>
    </button>
  );
}
