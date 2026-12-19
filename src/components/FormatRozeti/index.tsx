interface Props {
  tur:    'epub' | 'pdf' | 'basili';
  boyut?: number;
}

/**
 * PDF, EPUB ve Matbu (ciltli kitap) için resmi tarzda vektör biçim rozetleri.
 */
export default function FormatRozeti({ tur, boyut = 22 }: Props) {
  if (tur === 'epub') {
    return (
      <svg
        width={boyut}
        height={boyut}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="EPUB"
        style={{ display: 'block', flexShrink: 0, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.32))' }}
      >
        <title>EPUB</title>
        <rect x="2" y="2" width="28" height="28" rx="6" fill="#1B2A14" fillOpacity="0.88" />
        {/* IDPF EPUB elmas amblemi */}
        <path
          d="M16 23.4L8.6 16L16 8.6L18.45 11.05L13.5 16L16 18.5L23.4 11.1L17.6 5.3C16.72 4.42 15.28 4.42 14.4 5.3L5.3 14.4C4.42 15.28 4.42 16.72 5.3 17.6L14.4 26.7C15.28 27.58 16.72 27.58 17.6 26.7L26.7 17.6C27.58 16.72 27.58 15.28 26.7 14.4L25.05 12.75L16 21.8V23.4Z"
          fill="#85B916"
        />
      </svg>
    );
  }

  if (tur === 'pdf') {
    return (
      <svg
        width={boyut}
        height={boyut}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="PDF"
        style={{ display: 'block', flexShrink: 0, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.32))' }}
      >
        <title>PDF</title>
        <rect x="2" y="2" width="28" height="28" rx="6" fill="#C92A2A" />
        {/* PDF yonca şerit amblemi */}
        <path
          d="M15.4 7.5C14.2 7.5 13.7 9 14.1 10.9C14.5 12.8 15.4 15.1 16.3 16.9C14.8 19.8 12.9 22.4 11.2 23.8C9.8 24.9 8.1 24.7 7.8 23.7C7.5 22.7 8.9 21.3 11.7 20.3C14.6 19.3 18.3 18.7 21.1 18.8C23.5 18.9 24.6 19.8 24.2 20.8C23.8 21.8 22.1 21.8 20.1 20.5C18.1 19.2 16.3 16.4 15.6 13.2C15 10.4 15.5 8.2 16.4 8.2C17.2 8.2 17.4 9.7 16.7 12.2"
          stroke="#FFF5F5"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Matbu (ciltli basılı kitap)
  return (
    <svg
      width={boyut}
      height={boyut}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Matbu"
      style={{ display: 'block', flexShrink: 0, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.32))' }}
    >
      <title>Matbu (Basılı)</title>
      <rect x="2" y="2" width="28" height="28" rx="6" fill="#6E472B" />
      <path
        d="M9.5 7.5H21.5C22.3 7.5 23 8.2 23 9V22.5H10.5C9.4 22.5 8.5 23.2 8.5 24.2V9.5C8.5 8.4 8.9 7.5 9.5 7.5Z"
        stroke="#F6EFE4"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M8.5 24.2C8.5 25 9.2 25.5 10.2 25.5H23" stroke="#F6EFE4" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12.5 7.5V22.5" stroke="#F6EFE4" strokeWidth="1.4" opacity="0.7" />
      <path d="M17.5 7.5V14.5L19.2 13L20.9 14.5V7.5" fill="#E6C280" />
    </svg>
  );
}
