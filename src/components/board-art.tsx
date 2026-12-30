/** The shop glyph on its own (stroke only, currentColor), for the Postcard
 *  icon square: the symbol sits on a square of the shop's own colour. */
export function ShopGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9l1.2-4h13.6L20 9" />
      <path d="M4 9h16" />
      <path d="M5.5 9v10h13V9" />
      <path d="M9.5 19v-5h5v5" />
    </svg>
  );
}

export function SpaceIcon({ kind, name }: { kind: string; name: string }) {
  if (kind === "start") return <Flag />;
  if (kind === "fortune") return <Question />;
  if (kind === "jail") return <JailBars />;
  if (kind === "auction") return <Gavel />;
  if (kind === "chest") return <Chest />;
  if (kind === "tax") return <Tax />;
  if (name === "Aldi") return <ShopMark fill="#f5c400" />;
  if (name === "Tesco") return <ShopMark fill="#1a73e8" />;
  if (name === "Waitrose") return <ShopMark fill="#b6e23a" />;
  if (name === "M&S") return <ShopMark fill="#1b6b3a" />;
  return null;
}

function Flag() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M8 28V6" stroke="#1c1424" strokeWidth="3" />
      <path d="M10 7h14l-3 5 3 5H10z" fill="#20c36a" stroke="#1c1424" strokeWidth="2" />
    </svg>
  );
}

function Question() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="4" y="4" width="24" height="24" rx="6" fill="#ffc247" stroke="#1c1424" strokeWidth="2" />
      <text x="16" y="22" textAnchor="middle" fontSize="16" fontFamily="Lilita One, sans-serif" fill="#1c1424">?</text>
    </svg>
  );
}

/** Jail cell, sticker style (Kiren 2026-12-30, replaces the old dog):
 *  cream cell, thick dark frame, steel bars and a gold lock. */
function JailBars() {
  return (
    <svg className="space-jail" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="4" y="4" width="24" height="24" rx="4" fill="#dfe6ee" stroke="#1c1424" strokeWidth="2.5" />
      <path d="M10 4v24M16 4v24M22 4v24" stroke="#5b6472" strokeWidth="3" />
      <path d="M4 10h24M4 22h24" stroke="#1c1424" strokeWidth="2" />
      <rect x="13" y="13" width="6" height="6" rx="1.5" fill="#ffc247" stroke="#1c1424" strokeWidth="1.8" />
      <circle cx="16" cy="16" r="1.3" fill="#1c1424" />
    </svg>
  );
}

function ShopMark({ fill }: { fill: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M5 14h22l-2 12H7z" fill={fill} stroke="#1c1424" strokeWidth="2" />
      <path d="M4 14l4-7h16l4 7" fill={fill} stroke="#1c1424" strokeWidth="2" />
      <rect x="14" y="18" width="4" height="8" fill="#fff6e8" stroke="#1c1424" strokeWidth="1.5" />
    </svg>
  );
}

function Gavel() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="6" y="22" width="20" height="4" rx="1" fill="#c9844a" stroke="#1c1424" strokeWidth="2" />
      <rect x="8" y="8" width="12" height="7" rx="2" transform="rotate(-30 14 12)" fill="#ff8a3d" stroke="#1c1424" strokeWidth="2" />
      <path d="M14 16l6 8" stroke="#1c1424" strokeWidth="2" />
    </svg>
  );
}

function Chest() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6 14h20v12H6z" fill="#ffc247" stroke="#1c1424" strokeWidth="2" />
      <path d="M6 14c0-6 20-6 20 0" fill="#ff8a3d" stroke="#1c1424" strokeWidth="2" />
      <rect x="14" y="16" width="4" height="5" rx="1" fill="#1c1424" />
    </svg>
  );
}

function Tax() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="8" y="4" width="16" height="22" rx="2" fill="#fff6e8" stroke="#1c1424" strokeWidth="2" />
      <circle cx="16" cy="14" r="5" fill="#ffc247" stroke="#1c1424" strokeWidth="2" />
      <path d="M12 24h8" stroke="#1c1424" strokeWidth="2" />
    </svg>
  );
}

