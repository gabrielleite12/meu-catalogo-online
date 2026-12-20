/**
 * Caramelo, o cachorro vira-lata do assistente de busca. Desenho em SVG (sem imagem) e movimento só com CSS
 * (classes `.cr-*` em globals.css): pisca, mexe as orelhas, bota a língua e balança o rabo. `hop` faz um pulinho.
 * Respeita "reduzir movimento" do sistema.
 */
export default function Caramelo({ className = "", hop = false, title }: { className?: string; hop?: boolean; title?: string }) {
  return (
    <svg className={`caramelo${hop ? " cr-hop" : ""} ${className}`.trim()} viewBox="0 0 120 120" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      {/* rabo (atrás do corpo) */}
      <g className="cr-tail">
        <path d="M84 100 C102 98 110 80 103 66" fill="none" stroke="#d98a35" strokeWidth="10" strokeLinecap="round" />
        <circle cx="103" cy="66" r="5.5" fill="#f6d9a8" />
      </g>
      {/* corpo e patinhas */}
      <ellipse cx="60" cy="110" rx="30" ry="22" fill="#d98a35" />
      <ellipse cx="60" cy="112" rx="16" ry="17" fill="#f6d9a8" />
      <ellipse cx="46" cy="119" rx="9" ry="5.5" fill="#f6d9a8" />
      <ellipse cx="74" cy="119" rx="9" ry="5.5" fill="#f6d9a8" />
      <path d="M44 117 v4 M48 117.5 v3.5 M72 117.5 v3.5 M76 117 v4" stroke="#c9a06a" strokeWidth="1.2" strokeLinecap="round" />
      {/* coleira */}
      <path d="M40 84 Q60 94 80 84" fill="none" stroke="#ea580c" strokeWidth="5" strokeLinecap="round" />
      <circle cx="60" cy="91" r="4" fill="#fbbf24" stroke="#b45309" strokeWidth="1" />
      {/* orelhas caídas */}
      <g className="cr-ear cr-ear-l"><path d="M33 33 C13 28 6 52 13 68 C22 73 33 64 37 50 Z" fill="#a85a1a" /></g>
      <g className="cr-ear cr-ear-r"><path d="M87 33 C107 28 114 52 107 68 C98 73 87 64 83 50 Z" fill="#a85a1a" /></g>
      {/* cabeça */}
      <ellipse cx="60" cy="58" rx="33" ry="30" fill="#d98a35" />
      <path d="M60 29 C53 38 53 47 60 54 C67 47 67 38 60 29Z" fill="#e9a352" />
      {/* sobrancelhas de manchinha */}
      <ellipse cx="44" cy="43" rx="5" ry="3" fill="#b8681f" transform="rotate(-12 44 43)" />
      <ellipse cx="76" cy="43" rx="5" ry="3" fill="#b8681f" transform="rotate(12 76 43)" />
      {/* focinho */}
      <ellipse cx="60" cy="70" rx="18" ry="13.5" fill="#f6d9a8" />
      {/* bochechas */}
      <ellipse cx="36" cy="66" rx="5" ry="3.2" fill="#ff8a7a" opacity=".38" />
      <ellipse cx="84" cy="66" rx="5" ry="3.2" fill="#ff8a7a" opacity=".38" />
      {/* olhos */}
      <g className="cr-eye">
        <ellipse cx="45" cy="53" rx="6.2" ry="7.2" fill="#2b1a10" />
        <circle cx="47.2" cy="50.2" r="2.5" fill="#fff" />
        <circle cx="43.4" cy="55.6" r="1.1" fill="#fff" />
      </g>
      <g className="cr-eye">
        <ellipse cx="75" cy="53" rx="6.2" ry="7.2" fill="#2b1a10" />
        <circle cx="77.2" cy="50.2" r="2.5" fill="#fff" />
        <circle cx="73.4" cy="55.6" r="1.1" fill="#fff" />
      </g>
      {/* língua */}
      <g className="cr-tongue"><path d="M54.5 77 Q60 93 65.5 77 Z" fill="#f2708a" /><path d="M60 78 V85" stroke="#d9506c" strokeWidth="1.4" strokeLinecap="round" /></g>
      {/* boca e nariz */}
      <path d="M60 71.5 V75.5 M60 75.5 Q54 80.5 48.5 76 M60 75.5 Q66 80.5 71.5 76" fill="none" stroke="#3b2314" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M51.5 63 Q60 56.5 68.5 63 Q66.5 71 60 72 Q53.5 71 51.5 63Z" fill="#3b2314" />
      <ellipse cx="56.5" cy="62.5" rx="3.2" ry="1.5" fill="#fff" opacity=".4" />
    </svg>
  );
}
