import { useState, type CSSProperties } from 'react';
import type {
  AccountStatus,
  Project,
  TerminalConfig,
  TerminalState,
  Workspace,
} from '../../../shared/types';
import logo from '../assets/logo.svg';
import { ConfirmButton } from './ConfirmButton';
import { EditableName } from './EditableName';
import { CloseIcon, PlusIcon, ShellIcon, VialIcon } from './icons';

const STATUS_LABELS: Record<TerminalState['status'], string> = {
  starting: 'Iniciando',
  running: 'Aberto',
  idle: 'Pronto',
  working: 'Trabalhando',
  approval: 'Aguardando sua confirmação',
  exited: 'Encerrado',
};

/** Cada projeto recebe um elixir, para ser reconhecido pela cor antes do nome. */
const ELIXIRS = ['#6ea8ff', '#ff8ac6', '#5fe0b0', '#ffab66', '#c48bff', '#62d9ee'];

interface Props {
  workspace: Workspace;
  states: Record<string, TerminalState>;
  account: AccountStatus | null;
  run: (action: Promise<unknown>) => void;
  onAccount: () => void;
}

export function Sidebar({ workspace, states, account, run, onAccount }: Props) {
  let position = 0;
  return (
    <nav className="sidebar" aria-label="Projetos e terminais">
      <div className="brand">
        <img src={logo} alt="" width="30" height="30" /> Potion
      </div>
      <div className="sidebar-scroll">
        {workspace.projects.map((project, index) => {
          const firstNumber = position + 1;
          position += project.terminals.length;
          return (
            <ProjectGroup
              key={project.id}
              project={project}
              elixir={ELIXIRS[index % ELIXIRS.length]!}
              firstNumber={firstNumber}
              activeId={workspace.activeTerminalId}
              states={states}
              run={run}
            />
          );
        })}
      </div>
      <div className="sidebar-footer">
        <button type="button" onClick={() => run(window.potion.invoke('project:add'))}>
          <PlusIcon /> Adicionar projeto
        </button>
        <AccountRow account={account} onClick={onAccount} />
      </div>
    </nav>
  );
}

interface GroupProps {
  project: Project;
  elixir: string;
  firstNumber: number;
  activeId: string | null;
  states: Record<string, TerminalState>;
  run: Props['run'];
}

function ProjectGroup({ project, elixir, firstNumber, activeId, states, run }: GroupProps) {
  const [open, setOpen] = useState(true);
  const { invoke } = window.potion;
  const visible = project.terminals
    .map((terminal, index) => ({ terminal, number: firstNumber + index }))
    // Recolhido, o grupo ainda mostra o terminal ativo e os que esperam resposta.
    .filter(({ terminal: { id } }) => open || id === activeId || states[id]?.status === 'approval');

  return (
    <section
      className="project"
      aria-label={project.name}
      style={{ '--elixir-color': elixir } as CSSProperties}
    >
      <header className="project-header" title={project.path}>
        <button
          type="button"
          className="chevron"
          aria-expanded={open}
          aria-label={open ? `Recolher ${project.name}` : `Expandir ${project.name}`}
          onClick={() => setOpen(!open)}
        />
        <VialIcon />
        <EditableName
          name={project.name}
          onRename={(name) => run(invoke('project:rename', project.id, name))}
        />
        <div className="actions">
          <button
            type="button"
            className="icon-button"
            aria-label={`Novo shell em ${project.name}`}
            title="Novo shell"
            onClick={() => run(invoke('terminal:create', project.id, 'shell'))}
          >
            <ShellIcon />
          </button>
          <ConfirmButton
            label={`Remover ${project.name} da lista`}
            onConfirm={() => run(invoke('project:remove', project.id))}
          >
            <CloseIcon />
          </ConfirmButton>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label={`Novo terminal do Claude em ${project.name}`}
          title="Novo terminal do Claude"
          onClick={() => run(invoke('terminal:create', project.id, 'claude'))}
        >
          <PlusIcon />
        </button>
      </header>
      <ul>
        {visible.map(({ terminal, number }) => (
          <TerminalRow
            key={terminal.id}
            terminal={terminal}
            number={number}
            active={terminal.id === activeId}
            state={states[terminal.id]}
            run={run}
          />
        ))}
      </ul>
    </section>
  );
}

interface RowProps {
  terminal: TerminalConfig;
  number: number;
  active: boolean;
  state: TerminalState | undefined;
  run: Props['run'];
}

function TerminalRow({ terminal, number, active, state, run }: RowProps) {
  const { invoke } = window.potion;
  const activate = () => run(invoke('terminal:activate', terminal.id));
  const status = state?.status;
  return (
    <li className={active ? 'terminal-row active' : 'terminal-row'}>
      <div
        role="button"
        tabIndex={0}
        className="terminal-link"
        aria-current={active ? 'true' : undefined}
        onClick={activate}
        onKeyDown={(event) => {
          if (event.key === 'Enter') activate();
        }}
      >
        <span className="number">{number}</span>
        <EditableName
          name={terminal.name}
          onRename={(name) => run(invoke('terminal:rename', terminal.id, name))}
        />
        {status === 'approval' ? (
          <span className="badge">confirmar</span>
        ) : (
          <span
            className={`dot ${status ?? 'stopped'}`}
            role="img"
            aria-label={status ? STATUS_LABELS[status] : 'Não iniciado'}
            title={status ? STATUS_LABELS[status] : 'Não iniciado'}
          />
        )}
      </div>
      <ConfirmButton
        label={`Fechar ${terminal.name}`}
        onConfirm={() => run(invoke('terminal:remove', terminal.id))}
      >
        <CloseIcon />
      </ConfirmButton>
    </li>
  );
}

function AccountRow({ account, onClick }: { account: AccountStatus | null; onClick: () => void }) {
  if (!account) return <p className="account">Verificando conta…</p>;
  if (account.state === 'connected') {
    return (
      <p className="account">
        <span className="dot idle" /> Claude conectado{account.plan && `, plano ${account.plan}`}
      </p>
    );
  }
  return (
    <button type="button" className="primary" onClick={onClick}>
      {account.state === 'missing' ? 'Instalar o Claude Code' : 'Conectar conta do Claude'}
    </button>
  );
}
