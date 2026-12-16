import type { Ref } from 'react';

interface Props {
  /** O chamador move este elemento no eixo Y para subir ou baixar o líquido. */
  liquidRef: Ref<SVGGElement>;
  level: number;
}

/** Frasco do botão de voz: o nível do líquido mostra o progresso e o volume da fala. */
export function Flask({ liquidRef, level }: Props) {
  return (
    <svg className="flask" viewBox="5 5 30 40" width="30" height="40" aria-hidden="true">
      <defs>
        <linearGradient id="flask-elixir" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="liquid-top" />
          <stop offset="0.45" className="liquid-middle" />
          <stop offset="1" className="liquid-bottom" />
        </linearGradient>
        <clipPath id="flask-inside">
          <path d="M16 9v7.5a3 3 0 0 1-1.6 2.6 12.5 12.5 0 1 0 11.2 0 3 3 0 0 1-1.6-2.6V9z" />
        </clipPath>
      </defs>
      <g clipPath="url(#flask-inside)">
        <rect width="40" height="44" className="flask-empty" />
        <g ref={liquidRef} className="flask-liquid" style={{ transform: liquidTransform(level) }}>
          <path d="M0 2c7-3 13-3 20 0s13 3 20 0v44H0z" fill="url(#flask-elixir)" />
          <g className="flask-bubbles">
            <circle cx="15" cy="20" r="1.6" />
            <circle cx="23" cy="24" r="2.2" />
            <circle cx="20" cy="16" r="1.2" />
          </g>
        </g>
      </g>
      <path
        className="flask-glass"
        d="M16 9v7.5a3 3 0 0 1-1.6 2.6 12.5 12.5 0 1 0 11.2 0 3 3 0 0 1-1.6-2.6V9"
      />
      <path className="flask-glass" d="M13.5 8h13" />
      <path className="flask-shine" d="M11 29c.6-3 2-5.200 4-6.500" />
    </svg>
  );
}

/** 0 = fundo do frasco, 1 = início do gargalo. */
export function liquidTransform(level: number): string {
  const bounded = Math.min(1, Math.max(0, level));
  return `translateY(${(42 - bounded * 23).toFixed(1)}px)`;
}
