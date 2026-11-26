# PH BARBER — Resumo e melhorias

Revisão em 16/11/2026, baseada no código atual, na documentação e na aplicação local.

## O que é o projeto

Uma aplicação para organizar a operação de uma barbearia, com agendamento do cliente e painel de gestão integrados. Os fluxos atuais atendem um profissional, PH. No ambiente utilizado nesta revisão, a aplicação funciona em demonstração local com dados fictícios.

O cliente escolhe serviços, consulta a disponibilidade, informa seus dados e confirma a reserva. Pode agendar como visitante ou usar Minha Conta para acompanhar suas reservas. O painel permite administrar os atendimentos, clientes, pagamentos, despesas e caixa.

## O que já está implementado

| Área | Recursos atuais |
|---|---|
| Início | Recebido hoje, atendimentos concluídos/restantes, próximo atendimento e ações operacionais |
| Agenda | Dia, semana, mês e lista; reserva manual; confirmação, início, conclusão, remarcação, cancelamento e falta; pausas e bloqueios |
| Clientes | Pesquisa, filtros, cadastro, edição, histórico e exportação individual |
| Gestão | Financeiro do dia, pagamentos parciais/divididos, estornos, despesas e fechamento de caixa; relatórios históricos em área secundária |
| Agendamento público | Múltiplos serviços, calendário, horários calculados no servidor, formulário, revisão, confirmação e link pessoal |
| Minha Conta | Cadastro, senha, código de recuperação, perfil e reservas vinculadas à conta |
| Complementos | Notificações internas, lista de espera, fidelidade, QR code e acervo privado de imagens |
| Interface | Preto, branco e azul; temas escuro/claro; preferência por navegador; adaptação para celular |

A base técnica usa Next.js, React e TypeScript. Há PostgreSQL externo para operação real e PGlite para a demonstração. A aplicação já contém validação de dados, sessões protegidas, auditoria, controle de conflitos de horários e testes de regras de negócio e de interface.

## O que ainda não está pronto como operação real

- A documentação registra publicação e homologação com PostgreSQL externo como etapas pendentes. O adaptador existe, mas a validação documentada utiliza PGlite.
- Backups e restauração estão documentados, mas as rotinas automáticas não estão configuradas por esta entrega.
- Notificações são internas. Não há envio automático de lembretes por WhatsApp ou e-mail.
- Pagamentos são registrados manualmente; não há confirmação bancária automática ou gateway de sinal.
- A recuperação administrativa depende de um procedimento operacional, sem fluxo automático no produto.
- A operação atual é para um profissional. Múltiplos profissionais e comissões não estão ativados nos fluxos.

## Melhorias por prioridade

| Prioridade | Melhoria | Evidência e benefício esperado |
|---|---|---|
| 1 — Operação real | Homologar PostgreSQL externo; configurar hospedagem, HTTPS, imagens persistentes, backups automáticos e testar uma restauração | O código possui o adaptador, mas os testes documentados usam PGlite. O procedimento de backup existe como documentação. Isso deve ser resolvido antes de depender do sistema para a rotina real. |
| 2 — Desempenho | Separar consultas por tela, filtrar agenda por período e paginar clientes e movimentações no servidor | `snapshot()` busca históricos completos de várias tabelas. O painel consulta esse snapshot a cada 30 segundos. A paginação visual de algumas listas não reduz o volume recebido. Evita que cada atualização fique mais pesada à medida que os dados crescem. |
| 3 — Atendimento | Lembretes e confirmação por canais reais, com consentimento, registro de entrega e prevenção de envio duplicado | Hoje as notificações são internas e os contatos são manuais. Pode facilitar a confirmação e ajudar a reduzir esquecimentos. Exige escolher e configurar o provedor; não está implementado nesta revisão. |
| 4 — Agenda | Expediente diferente por dia da semana e recorrência para clientes habituais | As configurações atuais têm uma abertura, um fechamento e uma pausa comuns, com dias fechados e bloqueios para exceções. Esses recursos diminuiriam o trabalho manual em rotinas que variam durante a semana. |
| 5 — Manutenção | Consolidar os estilos antigos e dividir os componentes e serviços maiores; substituir tipos genéricos por tipos de cada entidade | O layout importa sete folhas globais, incluindo revisões anteriores. `Row` é `Record<string, any>`. A limpeza gradual reduz conflitos de estilo e facilita mudanças com segurança. Os tokens de cores já centralizados são uma boa base para isso. |
| 6 — Qualidade | Configurar lint, tornar a checagem de tipos/testes/build uma rotina automática e incluir testes com PostgreSQL externo | Há scripts de testes, tipos e build, mas não há script de lint. A suíte com PostgreSQL externo complementaria os testes atuais com PGlite, principalmente em concorrência e transações. |
| 7 — Autonomia | Fluxo administrativo de recuperação de acesso e configuração do primeiro uso dentro do produto | Hoje a criação administrativa e a recuperação exigem procedimentos com acesso ao servidor. Um fluxo próprio facilitaria a operação por quem não desenvolve o sistema. |

Minha ordem de execução seria preparar a operação real, tratar o carregamento de dados e então automatizar os lembretes. Múltiplos profissionais, comissões, sinal online e novas análises devem entrar conforme a necessidade da barbearia. O financeiro diário deve continuar simples; consultas históricas permanecem nos relatórios.

## Alteração de marca desta revisão

O nome “PH BARBER” e o subtítulo foram removidos dos blocos de marca. O painel, login, agendamento e Minha Conta mostram somente o símbolo do SVG original. Os nomes acessíveis foram mantidos para leitores de tela e links.

Validação desta alteração: TypeScript e build aprovados; 13 verificações no navegador, incluindo desktop/celular, temas claro/escuro e login. As verificações Axe executadas para a marca cobriram nomes de links e alternativas de imagens. Capturas em [`screenshots/logo-simbolo/`](screenshots/logo-simbolo/).

## Referências do código

- [Consultas do snapshot](../src/lib/service.ts) e [atualização do painel](../src/components/workspace.tsx).
- [Banco e configuração de expediente](../src/lib/db.ts).
- [Tipos compartilhados](../src/lib/types.ts) e [folhas globais importadas](../src/app/layout.tsx).
- [Scripts disponíveis](../package.json).
- [Recursos e limitações documentados](../README.md) e [infraestrutura e backup](INFRAESTRUTURA.md).

As melhorias acima são uma proposta de evolução; esta solicitação alterou somente a apresentação da marca.
