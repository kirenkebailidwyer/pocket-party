import { useMemo } from "react";
import qrcode from "qrcode-generator";

// Join QR, generated entirely on this device (no external QR service) so
// it works on the old TV browser too. The code encodes the room link —
// scanning it with a phone camera opens the game with the room code
// already filled in on the Join panel.
export function JoinQr({ url, code }: { url: string; code: string }) {
  const qr = useMemo(() => {
    for (let type = 0; type <= 10; type++) {
      try {
        const made = qrcode(type as never, "M");
        made.addData(url);
        made.make();
        return made;
      } catch {
        /* too small for this URL — try the next size up */
      }
    }
    return null;
  }, [url]);
  if (!qr) return null;
  const count = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return (
    <figure className="join-qr" data-testid="join-qr" data-url={url}>
      <svg viewBox={`-4 -4 ${count + 8} ${count + 8}`} role="img" aria-label={`QR code to join room ${code}`} shapeRendering="crispEdges">
        <rect x="-4" y="-4" width={count + 8} height={count + 8} fill="#ffffff" />
        <path d={path} fill="#1c1424" />
      </svg>
      <figcaption>Scan to join</figcaption>
    </figure>
  );
}
