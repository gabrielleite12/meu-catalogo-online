import { qrMatrix, qrPath } from "@/lib/qr";

/** QR Code desenhado em SVG (vale no servidor e no navegador). `quiet` é a borda branca obrigatória, em módulos. */
export default function QrSvg({ text, size = 200, label = "QR Code" }: { text: string; size?: number; label?: string }) {
  let m: boolean[][];
  try { m = qrMatrix(text, { ecc: "M" }); } catch { m = qrMatrix(text, { ecc: "L" }); }
  const n = m.length + 8;
  return (
    <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges" style={{ display: "block", maxWidth: "100%", height: "auto" }}>
      <rect width={n} height={n} fill="#fff" />
      <path d={qrPath(m)} fill="#111827" />
    </svg>
  );
}
