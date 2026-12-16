# Arquitetura

```
microfone → renderer (AudioWorklet, quadros de 32 ms)
          → processo principal → processo de transcrição (Silero VAD + Whisper)
          → texto → renderer (interpreta: comando do app ou mensagem?)
                    ├─ comando  → muda de terminal, cria, interrompe
                    └─ mensagem → processo principal → VoiceGate → Claude Code (pty)
```

| Pasta                | Responsabilidade                                                     |
| -------------------- | -------------------------------------------------------------------- |
| `src/shared`         | Tipos, contrato de IPC e interpretação da fala (`voiceIntent.ts`)    |
| `src/preload`        | Ponte entre interface e processo principal, com lista fixa de canais |
| `src/main/claude`    | Login, hooks do Claude Code, avaliação de risco e bloqueio da voz    |
| `src/main/speech`    | Detecção de fala e transcrição local                                 |
| `src/main/terminal`  | Processos dos terminais (node-pty)                                   |
| `src/main/workspace` | Projetos e terminais gravados em `workspace.json`                    |
| `src/renderer`       | Interface em React                                                   |

## Por que a voz não aprova ações

A caixa de permissão do Claude Code abre com "Yes" selecionado. Um Enter enviado por voz na hora
errada aprovaria a ação, então não basta detectar a caixa depois que ela aparece.

O app inicia cada sessão com `--settings`, registrando hooks que avisam um servidor local. O
`PreToolUse` é emitido **antes** da caixa, e o Claude espera a resposta. Com isso:

1. ao receber o `PreToolUse`, o `VoiceGate` retém novas mensagens;
2. se um Enter da voz já estava a caminho, a resposta só sai depois que ele foi consumido;
3. a retenção termina com `PostToolUse`, `Stop` ou `Interrupt`, quando a caixa já não existe.

Na dúvida, o sistema fecha: sem `SessionStart` a voz não é liberada, e se o servidor não responder
o `PreToolUse` bloqueia a ferramenta. Rascunhos e menus abertos pelo teclado também retêm a voz.

O servidor escuta só em `127.0.0.1`, com token aleatório por execução, gravado em arquivo legível
apenas pelo usuário.

## Espera e conversa

O processo de transcrição tem dois modos. Em **espera**, ele verifica se a fala começa com "Ei,
assistente" e descarta o resto ali mesmo. A verificação roda duas vezes, com e sem dica de
vocabulário, porque a dica sozinha poderia transformar um ruído na própria frase. Em **conversa**,
toda fala segue adiante até um "câmbio" (`src/shared/wakeWord.ts`).

## Ferramentas do app para o Claude

O mesmo servidor local dos hooks expõe um servidor MCP mínimo (`mcpServer.ts`), passado por
`--mcp-config`. Ele só navega: lista, abre e troca terminais e pastas. Como não pede permissão, não
deve ganhar nenhuma ferramenta que feche, apague ou execute algo.

## Limites conhecidos

- `risk.ts` reconhece comandos por padrão de texto. Um script pode esconder uma ação arriscada; a
  barreira principal é o modo manual de permissões, com que toda sessão começa.
- Se o usuário trocar o modo de permissão com Shift+Tab, vale o modo escolhido, exceto para as
  ações que `risk.ts` reconhece.
- Se os hooks estiverem desativados nas configurações do Claude Code, a voz não é liberada.
