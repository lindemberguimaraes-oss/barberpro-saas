import React from "react";

/**
 * Marca BarberPro: monograma "BP" num selo arredondado (lâmina estilizada em diagonal)
 * + logotipo em Fraunces. Usa `currentColor` para se adaptar ao fundo.
 */
export function BarberProMark({ className = "w-9 h-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} role="img" aria-label="BarberPro">
      <rect x="1" y="1" width="38" height="38" rx="11" fill="rgb(var(--brass))" />
      <path
        d="M12 11.5h7.2c3.3 0 5.3 1.7 5.3 4.3 0 1.8-1 3.1-2.6 3.6 2 .4 3.3 1.9 3.3 4 0 2.9-2.2 4.8-5.8 4.8H12V11.5Zm3.4 7h3.3c1.6 0 2.5-.8 2.5-2.1s-.9-2.1-2.5-2.1h-3.3v4.2Zm0 7.9h3.6c1.8 0 2.8-.8 2.8-2.3s-1-2.3-2.8-2.3h-3.6v4.6Z"
        fill="rgb(var(--ink-950))"
      />
      <path d="M27.5 9.5 31 13l-6.8 15.8-1.6-1.6L27.5 9.5Z" fill="rgb(var(--ink-950))" opacity=".55" />
    </svg>
  );
}

export function BarberProLogo({
  className = "",
  markClassName = "w-9 h-9",
  subtitle
}: {
  className?: string;
  markClassName?: string;
  subtitle?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BarberProMark className={markClassName} />
      <span className="leading-none">
        <span className="block font-display text-[1.15rem] font-semibold tracking-tight text-bone">
          Barber<span className="text-brass">Pro</span>
        </span>
        {subtitle && <span className="block text-[11px] text-gray-400 mt-1">{subtitle}</span>}
      </span>
    </span>
  );
}
