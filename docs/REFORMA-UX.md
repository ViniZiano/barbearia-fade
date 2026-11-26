# PH BARBER OS: menos navegação, mais ação

## Revisão antes da mudança

A versão anterior expunha seis entradas principais no desktop, três entradas secundárias, notificações e uma navegação mobile com quatro destinos mais um botão central. Financeiro, caixa e despesas também se repetiam entre rotas, abas e atalhos. O Início acumulava indicadores diários/mensais, capacidade, agenda completa, rankings, gráficos e metas.

Três fluxos tinham atrito evitável:

- O formulário manual reutilizava o wizard público de quatro etapas, mesmo com cliente e serviço já conhecidos.
- Concluir o atendimento mantinha o detalhe aberto e exigia uma nova ação para procurar o pagamento.
- O histórico do cliente abria outro modal, depois substituído por novos formulários, enquanto busca, contato e nova reserva não compartilhavam o mesmo contexto.

## Organização implementada

| Área | Visível primeiro | Divulgado quando necessário |
| --- | --- | --- |
| Início | Recebido hoje, realizados/pendentes, próximo cliente e ações rápidas | Pagamentos pendentes em lista recolhida |
| Agenda | Dia, atendimentos, agendar e bloquear | Semana/mês/lista, horários livres e bloqueios em seções recolhidas, detalhe contextual |
| Clientes | Pesquisa, lista e ação Agendar | Histórico, WhatsApp real, remarcação, edição e exportação no painel do cliente |
| Gestão | Financeiro, Caixa, Despesas, Relatórios, Serviços | Fidelidade/espera, acervo e configurações em Mais opções |

As rotas anteriores continuam acessíveis para preservar links existentes. São apresentadas dentro da nova hierarquia; não são novas áreas da navegação principal. Notificações são um painel de contexto, acessível pela Agenda e pelo sino.

No desktop, a navegação é lateral, discreta e com quatro destinos. No celular, há exatamente quatro destinos inferiores. A ação de criar fica no conteúdo de Início/Agenda/Clientes, evitando transformar a barra de navegação em um conjunto misto de destinos e comandos.

## Fluxos

O agendamento manual agora usa uma tela compacta: cliente, serviço, data e horário. Busca preenche clientes existentes. E-mail, origem e serviços adicionais ficam em Mais opções. O total e as condições ficam visíveis antes de Agendar. O formulário chama o mesmo endpoint de reserva, com validação, transação e idempotência existentes.

A Agenda passa a data selecionada aos novos agendamentos/bloqueios e também o horário quando a ação começa em uma lacuna. O cliente pode ser agendado a partir da lista com contato preenchido. Agendar novamente usa os serviços anteriores ainda ativos; se há uma reserva futura, o painel oferece Remarcar próximo.

Concluir conserva as transições exigidas pelo domínio. Somente após a confirmação do servidor, o mesmo painel mostra o saldo e os meios de pagamento. Pix é a opção inicial explícita; Dinheiro/Débito/Crédito/Outro podem ser selecionados com um toque. Pagamento parcial fica recolhido. Receber depois fecha o painel sem criar pagamento; o saldo permanece pendente.

Não há conclusão/pagamento simultâneo implícito nem confirmação de dinheiro não recebido. Não houve migration, alteração de regra financeira ou remoção de proteção de concorrência nesta reformulação.

## Medição

Os testes de UX contam comandos acionados por clique, excluindo digitação e rolagem. A referência anterior foi levantada do fluxo no código original; o novo fluxo é executado em navegador com confirmação no banco via API. Os resultados finais ficam em `docs/VALIDACAO-UX.md`.

O ambiente de validação usa um diretório demo separado (`.data/ux-verification`). Nenhuma limpeza, seed ou migration foi executada sobre os dados de operação existentes como parte da reformulação.
