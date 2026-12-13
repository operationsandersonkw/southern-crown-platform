/**
 * Sample horse pictures for the demo (Assignment C). These are drawn illustrations, not photos of real
 * horses, and always carry a "Sample" label so they can never be mistaken for uploaded records.
 * Real photos will come from the approved storage (FileRef / FileStore, docs/02 §13).
 */
export const COATS: Record<string, { body: string; mane: string; label: string }> = {
  bay: { body: '#7A4A2B', mane: '#231A15', label: 'Bay' },
  chestnut: { body: '#A65A2E', mane: '#7E3F1E', label: 'Chestnut' },
  black: { body: '#2A2321', mane: '#151110', label: 'Black' },
  grey: { body: '#BDB7AE', mane: '#857E76', label: 'Grey' },
  palomino: { body: '#D6A65A', mane: '#F4EAD2', label: 'Palomino' },
  buckskin: { body: '#C79A5E', mane: '#2A2321', label: 'Buckskin' },
  dun: { body: '#B89770', mane: '#4A3B2C', label: 'Dun' },
  white: { body: '#ECE6DC', mane: '#CFC6B8', label: 'White' },
  roan: { body: '#8F7A72', mane: '#3A2E2A', label: 'Roan' },
};
const SCENES = [
  { sky: ['#F3E7CF', '#E9D6B0'], ground: '#8FA37A', sun: '#F7D9A0' },   // golden meadow
  { sky: ['#DCE6E8', '#C7D6D8'], ground: '#7E9670', sun: '#FFFFFF' },   // soft morning
  { sky: ['#F2D2B6', '#E3B394'], ground: '#9C8B66', sun: '#FBE3C2' },   // sunset
  { sky: ['#E8E2D6', '#D8CFBF'], ground: '#B9A688', sun: '#F4EEE3' },   // arena sand
];

export function HorsePortrait({ coat = 'bay', scene = 0, blaze = false, sample = true, label, size, rounded = true }: { coat?: string; scene?: number; blaze?: boolean; sample?: boolean; label?: string; size?: number; rounded?: boolean }) {
  const c = COATS[coat] ?? COATS.bay!;
  const s = SCENES[Math.abs(scene) % SCENES.length]!;
  const id = `p${coat}${scene}${blaze ? 'b' : ''}`;
  return (
    <div className={`portrait${rounded ? ' rounded' : ''}`} style={size ? { width: size, height: size } : undefined}>
      <svg viewBox="0 0 200 200" role="img" aria-label={label ?? `${c.label} horse (sample image)`} preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.sky[0]} /><stop offset="1" stopColor={s.sky[1]} /></linearGradient>
          <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c.body} /><stop offset="1" stopColor={shade(c.body, -18)} /></linearGradient>
        </defs>
        <rect width="200" height="200" fill={`url(#${id}s)`} />
        <circle cx="44" cy="46" r="18" fill={s.sun} opacity=".75" />
        <path d="M0 150 C40 140 80 146 120 141 C150 137 175 140 200 136 V200 H0 Z" fill={s.ground} opacity=".55" />
        {scene % 4 === 3 && <g stroke="#FFFFFF" strokeWidth="3" opacity=".8"><path d="M0 158 H200 M0 172 H200" /><path d="M20 150 V180 M70 150 V180 M120 150 V180 M170 150 V180" /></g>}
        {/* neck and head, facing left */}
        <path d="M158 200 C160 165 156 128 140 98 L134 78 L141 46 L127 63 L119 44 L112 66 C98 71 83 82 70 98 C57 114 44 128 33 140 C26 148 29 161 41 164 C52 167 62 162 70 155 C79 148 90 146 101 147 C109 157 111 178 108 200 Z" fill={`url(#${id}h)`} />
        <path d="M119 44 L112 66 C122 62 131 62 141 46 L134 70 C146 92 158 120 162 152 L166 200 H158 C160 165 156 128 140 98 L134 78 Z" fill={c.mane} opacity=".9" />
        {blaze && <path d="M96 84 C88 98 70 118 50 140 C47 146 50 150 55 148 C70 132 88 110 100 92 Z" fill="#F6F1E8" opacity=".92" />}
        <ellipse cx="99" cy="92" rx="4.2" ry="3.4" fill="#120E0C" />
        <circle cx="100.3" cy="91" r="1.1" fill="#FFFFFF" opacity=".8" />
        <ellipse cx="40" cy="150" rx="3.2" ry="2.2" fill="#120E0C" opacity=".6" />
        <path d="M33 156 C40 160 48 160 56 156" stroke="#120E0C" strokeWidth="1.4" fill="none" opacity=".35" />
      </svg>
      {sample && <span className="sample-tag" aria-hidden="true">Sample</span>}
    </div>
  );
}
function shade(hex: string, pct: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (pct / 100) * 255)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Small round picture for lists: the sample image, or the horse's initial. */
export function HorseAvatar({ h, size = 56 }: { h: { name: string; photo?: { sample?: { coat: string; scene: number; blaze?: boolean } } | null }; size?: number }) {
  if (h.photo?.sample) return <HorsePortrait {...h.photo.sample} size={size} label={`${h.name} (sample image)`} sample={size >= 120} />;
  return <div className="avatar-initial" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">{h.name.slice(0, 1).toUpperCase()}</div>;
}
