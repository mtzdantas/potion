<p align="center">
  <img src="build/icons/256x256.png" width="160" alt="Frasco de poção com líquido roxo brilhante" />
</p>

# Potion

App para Linux que organiza terminais do [Claude Code](https://code.claude.com) por projeto em uma
barra lateral e permite conduzi-los por voz. Você fala, lê o que o Claude está fazendo e muda o
rumo falando. Aprovar ações continua sendo só pelo teclado.

![Tela inicial do Potion, com a barra lateral e o botão de voz](docs/potion.png)

## Baixar

Na [página de versões](https://github.com/mtzdantas/potion/releases/latest):

- **Ubuntu, Debian, Mint e Pop!\_OS:** baixe o `.deb` e rode `sudo apt install ./potion-*.deb`.
- **Outras distribuições:** baixe o `.AppImage`, rode `chmod +x potion-*.AppImage` e abra.

Requisitos: Linux x64, `curl`, microfone, o [Claude Code](https://code.claude.com/docs/en/setup)
instalado e uma conta do Claude com acesso a ele. Se faltar a instalação ou o login, o app orienta.

## Usar

1. Clique em **Adicionar projeto** e escolha uma pasta. Um terminal do Claude abre nela.
2. Clique em **Ativar voz** (ou `Ctrl+Shift+Espaço`). Na primeira vez, o app baixa o modelo de
   voz, cerca de 240 MB.
3. Fale. O texto é enviado ao terminal aberto.

| Diga                                      | O que acontece                                |
| ----------------------------------------- | --------------------------------------------- |
| "Crie um teste para o login"              | Vai para o Claude do terminal aberto          |
| "Próximo terminal", "Terminal anterior"   | Navega na barra lateral                       |
| "Terminal 3", "Abrir o terminal Servidor" | Abre pelo número ou pelo nome                 |
| "Ir para o projeto Loja"                  | Abre o primeiro terminal do projeto           |
| "Novo terminal"                           | Cria um terminal do Claude no projeto atual   |
| "Pare"                                    | Interrompe o Claude                           |
| "Pare, use outra biblioteca"              | Interrompe e envia a nova instrução           |
| "Cancelar"                                | Descarta mensagens em espera                  |
| "Desligar voz"                            | Fecha o microfone                             |
| "Mensagem: próximo terminal"              | Envia ao Claude algo que pareceria um comando |

Duplo clique renomeia projetos e terminais. `Ctrl+PageUp` e `Ctrl+PageDown` trocam de terminal.
As conversas do Claude são retomadas quando o app reabre.

## Segurança e privacidade

- **A voz não aprova nada.** Ela fica retida desde antes de cada ação do Claude até o fim dela, e
  chega só ao prompt. Veja [docs/arquitetura.md](docs/arquitetura.md#por-que-a-voz-não-aprova-ações).
- **Ações arriscadas sempre perguntam**, mesmo que você as tenha liberado no Claude Code: apagar
  arquivos, `git push`, `sudo`, publicar pacotes, entre outras. A lista reconhece padrões comuns e
  não é infalível; leia antes de confirmar.
- **A voz nunca escreve em um terminal comum**, onde viraria comando.
- **O áudio não sai da sua máquina.** A transcrição é local, com o Whisper. O texto vai para o
  Claude, como se você tivesse digitado.
- **O app não vê sua senha nem seu token.** O login é feito pelo próprio Claude Code.

## Desenvolver

Requer Node 22 ou mais novo, Python 3, `make` e `g++`.

```bash
npm install
npm run dev        # app com recarga automática
npm run check      # tipos, lint, formatação e testes unitários
npm run build && npm run test:e2e
npm run dist       # gera .deb e AppImage em dist/
```

O teste com microfone simulado e modelo real roda com `POTION_E2E_VOICE=1 npm run test:e2e`.

### Desenvolver o Potion dentro do Potion

1. Instale a versão estável pelo `.deb` e adicione a pasta deste repositório como projeto.
2. Em um terminal do Claude, peça as mudanças por voz. O [CLAUDE.md](CLAUDE.md) já explica o
   projeto a ele.
3. Abra um shell no mesmo projeto e rode `npm run dev`. Abre uma segunda janela, "Potion
   (desenvolvimento)", com dados próprios. Ela recarrega e pode quebrar sem afetar a estável.
4. Quando gostar do resultado, rode `npm run dist` e instale o novo `.deb`.

Para trocar o modelo de voz, defina `POTION_WHISPER_MODEL`, por exemplo
`onnx-community/whisper-base` (mais rápido, erra mais).

Este projeto não é afiliado à Anthropic.
