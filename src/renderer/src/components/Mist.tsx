import { useEffect, useRef } from 'react';

/** Névoa colorida atrás da sidebar e do rodapé. Para quando a janela perde o foco. */
export function Mist() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => ref.current?.classList.toggle('paused', !document.hasFocus());
    update();
    window.addEventListener('focus', update);
    window.addEventListener('blur', update);
    return () => {
      window.removeEventListener('focus', update);
      window.removeEventListener('blur', update);
    };
  }, []);

  return (
    <div ref={ref} className="mist" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
