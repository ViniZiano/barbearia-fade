# Central de notificações — PH BARBER OS

A central substitui o painel “Atualizações da agenda”. O sino exibe a contagem persistida de avisos não lidos do usuário autenticado. A lista apresenta ícone, título, descrição específica, horário e um indicador pequeno de leitura; clicar no aviso marca a leitura e abre o atendimento correspondente com as ações existentes.

## Experiência

- Desktop: painel suspenso de 448 px, altura limitada e rolagem interna. Fecha pelo botão, Escape ou clique fora.
- Mobile: painel em tela cheia, respeitando a área segura. O conteúdo rola dentro do painel, sem mover a tela de fundo.
- Foco inicial no painel, Tab/Shift+Tab contidos, retorno ao sino ao fechar e foco no contexto ao abrir um atendimento.
- Organização por Hoje, Ontem e Anteriores no fuso configurado da barbearia, com os avisos mais recentes primeiro.
- Primeira página de 20 itens e ação Carregar mais. Datas com microssegundos são preservadas no cursor para não perder registros na paginação.
- Leitura em lote, arquivamento individual e visualização/restauração dos arquivados. Não existe exclusão de atendimento, pagamento ou evento ao arquivar.
- Estado vazio apenas quando a consulta confirma que não existem itens. Falhas de conexão não são apresentadas como “Você está em dia”.
- Textos completos permanecem disponíveis; nomes e serviços longos podem ampliar o item. Não há corte do horário para impor uma altura fixa.

Nas capturas da base local preservada, os avisos comuns passaram de aproximadamente **121 px para 93 px no celular** (cerca de 23% menos altura), agora incluindo cliente, serviço e horário. No desktop, os itens comuns ficaram em aproximadamente 93 px. A revisão também conferiu contraste, espaçamento, alinhamento, estados vazios e histórico expandido.

## Eventos e agrupamento

A criação da reserva e o aviso são gravados na mesma transação. A reserva idempotente não cria avisos duplicados. Reservas que exigem confirmação recebem o tipo correspondente, em vez de dois avisos repetidos sobre a mesma criação.

Cancelamentos geram um aviso específico. Quando o cancelamento libera um horário futuro, o próprio aviso informa “Horário liberado”, evitando um segundo item quase idêntico. O tipo independente de horário liberado também permanece disponível para as situações operacionais aplicáveis.

Remarcações consecutivas do mesmo atendimento, separadas por até 30 minutos e sem outro tipo de aviso entre elas, atualizam um único item. Cada alteração permanece em `notification_events`, acessível em Ver histórico. Uma repetição sem mudança de horário não cria evento. Uma nova revisão torna o aviso não lido novamente; o servidor rejeita operações sobre uma revisão antiga para não marcar uma atualização ainda não vista como lida.

Não são criados avisos para cada anotação, início de atendimento ou alteração pequena do painel.

## Atualização e lembretes

O projeto não possui transporte de notificações em tempo real. A implementação consulta o backend **a cada 20 segundos com a página visível**, e ao voltar à janela, recuperar a conexão ou abrir o sino. Requisições de consulta não se sobrepõem; respostas antigas são descartadas e consultas demoradas expiram em 15 segundos. A listagem já carregada continua disponível quando uma atualização falha, acompanhada do aviso de erro.

Lembretes próximos são opcionais por usuário: desativados por padrão, ou 10/15/30 minutos antes do atendimento. São baseados em reservas confirmadas reais e deixam a lista ativa quando deixam de ser relevantes. Dependem de o sistema estar aberto; não representam push, WhatsApp ou notificações com o aplicativo fechado.

Pagamentos pendentes são avisados quando o atendimento foi concluído há pelo menos 30 minutos e ainda há saldo a receber. Consultas repetidas não duplicam o aviso. A quitação arquiva o lembrete; um estorno que reabra o saldo pode gerar um novo aviso. Essa reconciliação consulta os lançamentos e não altera valores financeiros.

## Persistência e segurança

A migração aditiva `005_notifications.sql` mantém os registros antigos, acrescenta tipo e metadados e cria:

- `notification_recipients`: destinatário, leitura e arquivamento por usuário.
- `notification_events`: histórico de eventos do aviso.
- `notification_preferences`: preferência pessoal de lembrete.

O estado legado de leitura é transferido uma única vez para os administradores existentes. Reiniciar o servidor não desfaz leitura nem arquivo. Avisos antigos vinculados a um atendimento exibem seus dados atuais quando não havia metadados históricos; registros sem vínculo não recebem um destino genérico inventado.

`GET /api/notifications`, `POST /api/notifications` e `GET /api/notifications/history` exigem sessão e o papel de administrador, conforme a autorização existente do sistema. O usuário é obtido da sessão, nunca de um identificador enviado pelo navegador. Cada leitura, arquivo e consulta de histórico verifica o destinatário. Administradores autorizados da mesma barbearia compartilham os eventos operacionais; seus estados de leitura e preferências são independentes. Funcionários sem acesso administrativo não recebem esses dados.

O servidor valida as operações e a origem das mutações. Marcar todas usa o instante da consulta, sem consumir avisos que chegaram depois. A anonimização existente de clientes também remove o nome dos metadados dos avisos e de seu histórico.

## Capturas

Antes: implementação local anterior. Depois e histórico: operações reais contra o backend de demonstração isolado dos testes; nenhum registro de teste foi inserido na operação real.

| Estado | Desktop | Mobile |
| --- | --- | --- |
| Antes | [Abrir](screenshots/notificacoes-before-desktop.png) | [Abrir](screenshots/notificacoes-before-mobile.png) |
| Depois, lista extensa | [Abrir](screenshots/notificacoes-after-desktop.png) | [Abrir](screenshots/notificacoes-after-mobile.png) |
| Histórico agrupado | [Abrir](screenshots/notificacoes-historico-desktop.png) | [Abrir](screenshots/notificacoes-historico-mobile.png) |
| Vazio confirmado | [Abrir](screenshots/notificacoes-vazio-desktop.png) | [Abrir](screenshots/notificacoes-vazio-mobile.png) |
| Registros locais preservados | [Abrir](screenshots/notificacoes-local-desktop.png) | [Abrir](screenshots/notificacoes-local-mobile.png) |

## Verificação

`tests/notifications.test.ts` verifica criação idempotente, destinatários, leitura pessoal, arquivo/restauração, corte da leitura em lote, revisões, remarcações e cancelamento, preferência de lembrete, pagamento/estorno, paginação com microssegundos, agrupamento por data e reabertura após migração. São dez testes com banco PostgreSQL embarcado isolado.

`e2e/notifications.spec.ts` valida reserva real atualizando o sino sem recarga, abertura do atendimento e persistência, três remarcações com histórico, cancelamento, leitura em lote, arquivo/restauração, estado vazio, 25 reservas para paginação, contraste com axe, teclado, clique fora, falha inicial de conexão, controle de sessão/origem e preferência persistida. As larguras verificadas são 320, 390, 768 e 1440 px.

```powershell
npm run typecheck
npm test
npm run test:e2e
npm run build
```

A suíte de navegador prepara seu próprio banco de demonstração na porta 3110. O ambiente local foi reiniciado para aplicar a migração e retornou os mesmos sete avisos existentes, sem criar reservas para a conferência local. Não foi feito deploy.

Validação concluída em 15/11/2026: **63 testes internos e 44 testes de navegador passaram**, assim como TypeScript e build de produção. Após o refinamento final de espaçamento e remoção de texto redundante, os **10 testes de domínio das notificações e os 6 testes específicos de navegador foram repetidos e passaram**, renovando as capturas. O painel local está disponível em `http://127.0.0.1:3000/admin`.
