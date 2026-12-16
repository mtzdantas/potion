# Potion

App Electron para Linux: terminais do Claude Code por projeto, controlados por voz. Leia
`docs/arquitetura.md` antes de mexer em `src/main/claude` ou `src/main/speech`.

Você provavelmente está rodando **dentro** do Potion instalado. Nunca encerre processos pelo nome
(`pkill potion`, `killall electron`): isso derrubaria a sua própria sessão.

## Comandos

- `npm run dev`: versão de desenvolvimento, em janela e dados separados. Quem roda é o usuário, em
  um shell; não deixe esse processo preso na sua sessão.
- `npm run check`: tipos, lint, formatação e testes unitários. Rode ao terminar qualquer mudança.
- `npm run build && npm run test:e2e`: ponta a ponta, sem abrir janela e com um Claude simulado.
- `npm run dist`: gera `.deb` e AppImage em `dist/`.

## Regras que não podem quebrar

- A voz nunca aprova ações nem escreve em um shell. Toda fala passa por `TerminalManager.sendVoice`
  e pelo `VoiceGate`; não crie outro caminho até o pty.
- Na dúvida, o `VoiceGate` retém. Mudanças nele exigem teste em `tests/unit/voiceGate.test.ts`.
- O renderer não é confiável: todo canal de IPC novo entra no contrato de `src/shared/ipc.ts` e
  valida os argumentos com zod em `src/main/ipc.ts`.
- As ferramentas MCP do app (`mcpServer.ts`) rodam sem pedir permissão: só podem navegar, nunca
  fechar, apagar ou executar.
- Em espera, nada que não comece com "Ei, assistente" pode sair do processo de transcrição.
- O app não lê credenciais do Claude; login é sempre pelo `claude auth login`.

## Convenções

- TypeScript estrito. Código em inglês; textos da interface, comentários e documentação em
  português. Comentários explicam o porquê, não o quê.
- Estado dos projetos e terminais vive no processo principal; o React só o espelha.
- Interface: cada ação principal em um clique; só o que destrói algo pede o segundo.
- Cores e curvas vêm das variáveis no topo de `styles.css`. Fora da marca, dourado
  significa "precisa da sua confirmação".
- A névoa de fundo (`Mist.tsx`) é a única animação contínua. Navegação não tem animação. Anime só `transform` e `opacity`, abaixo de 300 ms, com alternativa
  em `prefers-reduced-motion`.

## Publicar uma versão

`npm version patch` e `git push --follow-tags`. O GitHub Actions testa, empacota e cria a release.
