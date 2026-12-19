// The pharmacy's mark (the same as the Android app icon): a white dove with the pharmacy cross in its body, on the brand colour.
// Drawn from the same curves as dovePath() in shop3d/signs.ts (0…100 box).
export const DOVE_PATH = 'M8 47C15 38 24 33 34 35C46 37 54 50 70 54C80 56 90 53 97 46C94 62 84 74 68 80C50 87 30 80 22 64C19 57 16 51 8 47ZM40 41C40 22 54 8 78 5C80 22 74 38 60 48C53 46 46 44 40 41Z';
export function DoveMark({ size = 32, bg = 'var(--green, #0f6b4f)', round, plain }: { size?: number; bg?: string; round?: boolean; plain?: boolean }) {
  const fg = plain ? 'currentColor' : '#fff';
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" className="dove-mark">
      {!plain && (round ? <circle cx="50" cy="50" r="50" fill={bg} /> : <rect width="100" height="100" rx="24" fill={bg} />)}
      <g transform={plain ? undefined : 'translate(15 17) scale(.7)'}>
        <path d={DOVE_PATH} fill={fg} />
        <path d="M48.5 56H55.5V62.5H62V69.5H55.5V76H48.5V69.5H42V62.5H48.5Z" fill={plain ? 'var(--bg, #fff)' : bg} />
        <circle cx="24" cy="45" r="2.6" fill={plain ? 'var(--bg, #fff)' : bg} />
      </g>
    </svg>
  );
}
