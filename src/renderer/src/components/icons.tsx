import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const PlusIcon = () => (
  <Icon>
    <path d="M8 3v10M3 8h10" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
);

export const ShellIcon = () => (
  <Icon>
    <path d="m3 4 4 4-4 4M8.5 12H13" />
  </Icon>
);

/** Frasco com o líquido na cor do projeto. */
export const VialIcon = () => (
  <svg className="vial" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3.6 10h8.8a4.4 4.4 0 0 1-8.8 0z" fill="var(--elixir-color)" />
    <path
      d="M6.3 1.800v3.900a4.6 4.6 0 1 0 3.4 0V1.800M5.3 1.800h5.4"
      stroke="var(--elixir-color)"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);
