# PH BARBER — Preto, branco e azul

A identidade foi aplicada ao projeto existente. O tema inicial é escuro; em **Configurações → Aparência**, os botões Escuro e Claro alteram a preferência deste navegador imediatamente. A escolha também acompanha o agendamento e Minha Conta. Não depende de salvar as configurações operacionais e não marca esse formulário como alterado.

## Identidade e implementação

- A paleta está em [`src/app/theme.css`](../src/app/theme.css): fundo, sidebar, superfícies, bordas, texto, ação, hover, foco, sucesso, atenção, erro e estados desabilitados. Os dez estilos existentes consomem variáveis, incluindo os módulos de agendamento, conta e notificações.
- Preto profundo e branco equilibram as superfícies. O azul é reservado a ações, foco, progresso e seleção. Os textos de destaque usam uma variante de azul com contraste apropriado ao tema.
- Texto secundário: `#A6ADB8` no escuro e `#667085` no claro. Texto pequeno sobre superfícies cinza ou selecionadas usa um token mais forte (`#556174` no claro) para manter contraste.
- A marca usa monograma PH vetorial e wordmark monocromático, com ícones SVG/PNG atualizados. A área pública não exibe “Operating System”.
- Agenda e clientes mantêm registros neutros; status preservam rótulos e pequenos indicadores. Sucesso, atenção e erro têm tokens próprios.
- Preferência aplicada antes da hidratação, persistência com `localStorage`, sincronização entre abas e atualização da cor da barra do navegador. Se o armazenamento estiver indisponível, a troca na página atual continua disponível.
- Foco visível, estados selecionados identificáveis, controles com bordas legíveis, suporte a movimento reduzido e cores claras para impressão.

Não houve mudança em banco, autenticação, APIs, disponibilidade ou cálculos financeiros. Gestão continua mostrando o dia atual, e os controles de privacidade financeira permanecem funcionando.

## Capturas

As nove telas foram verificadas em **1440 px e 390 px**, nos dois temas: Início, Agenda, Clientes, Gestão, Notificações, Agendamento, Minha Conta, Login e Configurações. São 36 capturas, além de 16 capturas de seleção, horários, contato e revisão do agendamento.

| Visão geral | Desktop | Celular |
|---|---|---|
| Escuro | [Nove telas](screenshots/black-white-blue/overview-dark-1440.png) | [Nove telas](screenshots/black-white-blue/overview-dark-390.png) |
| Claro | [Nove telas](screenshots/black-white-blue/overview-light-1440.png) | [Nove telas](screenshots/black-white-blue/overview-light-390.png) |

Capturas individuais e etapas internas estão em [`screenshots/black-white-blue/`](screenshots/black-white-blue/).

## Como reproduzir a revisão

Resultados em 16/11/2026:

| Verificação | Resultado |
|---|---|
| TypeScript | Aprovado |
| Testes de domínio | 77/77, em nove arquivos |
| Interface | 53 cenários exercitados: 39 cenários não afetados aprovados na execução completa e 14/14 aprovados na reexecução final de `app`, `product` e `theme` após os ajustes de contraste |
| Temas | Nove telas em desktop/celular e as quatro etapas do agendamento, nos dois temas, sem violações Axe nos estados inspecionados |
| Build de produção | Aprovado, usando `.next-build` |
| Formatação | Prettier aprovado nos arquivos de interface verificados |
| Tokens | Dez estilos auditados; nenhuma cor literal fora de `theme.css` |
| Preferência de aparência | Tema escuro inicial, persistência, sincronização entre abas e cor da barra do navegador verificados |

Contrastes medidos a partir dos tokens carregados no navegador: texto branco no botão azul **5,17:1**; borda dos controles sobre a superfície secundária **3,44:1** no escuro e **3,31:1** no claro. As animações de entrada mantêm a opacidade do texto constante, evitando perda transitória de contraste.

```powershell
npm run typecheck
npm test
npm run test:e2e
$env:PLAYWRIGHT_THEME = 'light'
npm run test:e2e
Remove-Item Env:PLAYWRIGHT_THEME
$env:PH_BUILD_DIR = '.next-build'
npm run build
```

`e2e/theme.spec.ts` cobre alternância, persistência, tokens da paleta, ausência de rolagem horizontal, verificações Axe, etapas do agendamento e fundo de impressão. A preferência inicial dos demais testes pode ser definida por `PLAYWRIGHT_THEME=light`.

Os testes usam dados fictícios em bancos isolados. O teste de notificações passou a buscar “Confirmar reserva” dentro do modal Atendimento, pois o Início também pode exibir uma ação com o mesmo nome.

Não existe script `lint` ou configuração de ESLint no projeto. A verificação disponível de TypeScript e o build são executados separadamente. Axe verifica os estados exercitados; não equivale a uma auditoria manual completa com leitores de tela.
