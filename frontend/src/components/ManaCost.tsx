const colours: Record<string, string> = {
  W: 'bg-[#f8f1d8] text-[#16171d]',
  U: 'bg-sky-600 text-white',
  B: 'bg-[#2b2a33] text-white ring-1 ring-inset ring-white/20',
  R: 'bg-red-600 text-white',
  G: 'bg-green-700 text-white',
};

const symbolsOf = (face: string) => face.match(/\{[^}]+\}/g)?.map((s) => s.slice(1, -1)) ?? [];

/**
 * Renders a Scryfall mana cost such as "{2}{R}{W}" as small coloured symbols.
 * Double-faced cards ("{1}{R} // {R}") show each face, separated by //.
 */
export function ManaCost({ cost }: { cost: string | null | undefined }) {
  const faces = (cost ?? '').split('//').map(symbolsOf);
  if (!faces.some((face) => face.length)) return null;
  const label = faces.map((face) => face.join(' ') || 'none').join(', other face ');
  return (
    <span
      role="img"
      aria-label={'Mana cost ' + label}
      className="inline-flex shrink-0 items-center gap-0.5"
    >
      {faces.map((face, f) => (
        <span key={f} aria-hidden="true" className="inline-flex items-center gap-0.5">
          {f > 0 && <span className="px-0.5 text-xs text-subtle">//</span>}
          {face.map((symbol, i) => (
            <span
              key={i}
              className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[0.7rem] font-bold leading-none ${colours[symbol] ?? 'bg-[#cfd0d6] text-[#16171d]'}`}
            >
              {symbol}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
