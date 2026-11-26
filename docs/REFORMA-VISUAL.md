# Reforma visual — PH BARBER OS

## Revisão da tela anterior

As capturas anteriores foram feitas diretamente no aplicativo local antes das alterações, em 1440 × 1000 e 390 × 844. A tela tinha uma coluna limitada a 840 px, cabeçalho editorial, próximo cliente em um bloco alto e atalhos abaixo. Havia espaço horizontal disponível sem uso operacional. A nova composição distribui o trabalho entre atendimento/ações e fila do dia, mantendo os mesmos indicadores financeiros.

## Direção implementada

- Preto e grafite com verde ácido como destaque de navegação, ações principais e atendimento. Cores de status têm uso semântico e discreto.
- Tipografia DM Sans, pesos mais fortes, números tabulares, bordas de 5–6 px e superfícies sem gradientes decorativos.
- Cabeçalho curto com saudação e acesso à agenda. Três indicadores compactos: recebido líquido hoje, realizados e pendentes.
- Atendimento atual/próximo com cliente, serviço, horário, saldo e ação principal. Atendimento em andamento recebe contorno e identificação “Na cadeira agora”.
- Fila real do dia com horários, serviços, status e acesso ao painel de cada atendimento. Pendências antigas do mesmo dia continuam visíveis; não são canceladas nem ocultadas automaticamente. No desktop, a lista tem rolagem própria acessível pelo teclado para manter ações à vista.
- Atalhos para agendar e bloquear, com novo cliente e compartilhamento em segundo plano.
- Navegação lateral no desktop e quatro destinos inferiores no celular. No mobile, a sequência é indicadores, cadeira, ações e fila, sem rolagem horizontal.
- Hover de 140 ms, feedback de pressão, confirmação de salvamento, animação de valores somente quando mudam, carregamento estruturado e respeito a movimento reduzido.
- Agenda, Clientes, Gestão e painéis contextuais seguem a mesma paleta. Login e agendamento público mantêm seus fluxos existentes.

## Comparação visual

| Formato | Antes | Depois |
| --- | --- | --- |
| Desktop 1440 × 1000 | [Antes](screenshots/visual-before-desktop.png) | [Depois](screenshots/visual-after-desktop.png) |
| Mobile 390 × 844 | [Antes](screenshots/visual-before-mobile.png) | [Depois](screenshots/visual-after-mobile.png) |

[Atendimento em andamento — desktop](screenshots/visual-live-desktop.png) · [Atendimento em andamento — mobile](screenshots/visual-live-mobile.png) · [Pagamento contextual](screenshots/visual-payment-mobile.png) · [Agendamento contextual](screenshots/visual-after-panel.png)

As capturas usam a demonstração já identificada como tal. Os estados de atendimento e pagamento foram exercitados em banco de testes separado, pelas APIs reais. Não foram inseridos exemplos em produção nem alterados dados financeiros existentes.

## Validação

- TypeScript e build de produção aprovados.
- 34 testes de domínio/integração aprovados.
- 18 testes E2E existentes aprovados em execução completa, incluindo autenticação, proteção de origem, reserva pública, persistência, remarcação, cancelamento, bloqueio, pagamento e falha de rede.
- Dois testes visuais/operacionais novos aprovados em execução própria. Verificam ações visíveis na primeira tela, quatro destinos, ausência de transbordamento em 320, 390, 768 e 1440 px, contraste nas áreas administrativas e passagem do atendimento ao pagamento sem recarregar o documento.
- Axe sem violações nas telas verificadas: Início, Agenda, Clientes, Financeiro, Caixa, Despesas, Relatórios, Serviços, Fidelidade/Espera, Acervo e Configurações; painéis de agendamento, atendimento e pagamento também conferidos.
- Fluxos frequentes preservados: agendamento manual com cliente existente em quatro comandos; bloqueio de 30 minutos em dois; concluir atendimento iniciado e registrar Pix em dois. Contagem exclui digitação, foco e rolagem. Evidência automatizada, sem estudo de tempo com usuários.
- No desktop, o conteúdo passa de uma coluna limitada a 840 px para uma área de trabalho com duas colunas que ocupa a largura disponível. No mobile, os dois atalhos principais permanecem na primeira tela nas larguras verificadas.

Backend, migrações, autenticação, cálculos, transações e exclusão de horários simultâneos não foram alterados. Não há atualização otimista de valores financeiros: o novo estado é apresentado depois da confirmação do servidor. O snapshot continua sendo atualizado após operações e a cada 30 segundos; esta entrega não introduz WebSockets.

Os testes usam Chromium e PostgreSQL embarcado PGlite em diretório isolado. A revisão automática e a inspeção visual não substituem teste em aparelho físico ou com leitores de tela. Não houve publicação ou migração de produção.
