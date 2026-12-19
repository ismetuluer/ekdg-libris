import { Check } from 'lucide-react';

interface Props {
  metin?: string;
}

export default function SavedPill({ metin = 'Kaydedildi' }: Props) {
  return (
    <span className="saved-pill">
      <Check size={12} strokeWidth={2.4} />
      <span>{metin}</span>
    </span>
  );
}
