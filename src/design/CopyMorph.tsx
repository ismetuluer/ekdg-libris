import { Copy, Check } from 'lucide-react';

interface Props {
  done:   boolean;
  size?:  number;
}

export default function CopyMorph({ done, size = 14 }: Props) {
  return (
    <span
      className={`copy-morph${done ? ' is-done' : ''}`}
      style={{ '--copy-morph-size': `${size}px` } as React.CSSProperties}
      aria-hidden="true"
    >
      <span className="cm-icon cm-copy">
        <Copy size={size} strokeWidth={1.7} />
      </span>
      <span className="cm-icon cm-check">
        <Check size={size} strokeWidth={2.2} />
      </span>
    </span>
  );
}
