import { useState } from 'react';

interface Props {
  name: string;
  onRename: (name: string) => void;
}

/** Texto que vira campo de edição com duplo clique. */
export function EditableName({ name, onRename }: Props) {
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return (
      <span
        className="name"
        title="Duplo clique para renomear"
        onDoubleClick={() => setEditing(true)}
      >
        {name}
      </span>
    );
  }
  return (
    <input
      className="name-input"
      aria-label={`Novo nome para ${name}`}
      defaultValue={name}
      maxLength={60}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onClick={(event) => event.stopPropagation()}
      onBlur={(event) => {
        const value = event.currentTarget.value.trim();
        setEditing(false);
        if (value && value !== name) onRename(value);
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') event.currentTarget.value = name;
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
      }}
    />
  );
}
