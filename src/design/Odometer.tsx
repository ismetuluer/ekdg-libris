const RAKAMLAR = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

interface Props {
  value:     number;
  className?: string;
}

export default function Odometer({ value, className }: Props) {
  const metin = Math.max(0, Math.round(value)).toLocaleString('tr-TR');

  return (
    <span className={`odometer${className ? ` ${className}` : ''}`} aria-label={metin}>
      <span className="odometer-digits" aria-hidden="true">
        {metin.split('').map((ch, idx) => {
          const digit = ch >= '0' && ch <= '9' ? Number(ch) : -1;
          if (digit < 0) {
            return <span key={`sep-${idx}`}>{ch}</span>;
          }
          return (
            <span key={`col-${metin.length - idx}`} className="odometer-col">
              <span
                className="odometer-strip"
                style={{ '--digit': digit } as React.CSSProperties}
              >
                {RAKAMLAR.map((r) => (
                  <span key={r}>{r}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
