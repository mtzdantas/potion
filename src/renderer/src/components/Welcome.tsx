import logo from '../assets/logo.svg';

/** Primeira tela, sem projetos: o único lugar em que a poção tem espaço para brilhar. */
export function Welcome({ onAddProject }: { onAddProject: () => void }) {
  return (
    <section className="welcome">
      <div className="welcome-potion">
        <img src={logo} alt="" width="220" height="220" />
        <i />
        <i />
        <i />
      </div>
      <div>
        <h1>Escolha um projeto para começar</h1>
        <p>
          Ou ative a voz e peça: “abra a pasta da loja”. O Claude também abre e troca terminais para
          você.
        </p>
        <button type="button" className="primary" onClick={onAddProject}>
          Escolher pasta
        </button>
      </div>
    </section>
  );
}
