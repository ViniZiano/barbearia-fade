# Gestão diária

A Gestão principal mostra exclusivamente o dia atual em `America/Recife`, com data automática, três totais (recebido líquido, despesas, saldo operacional) e movimentações em ordem decrescente de registro. Não há filtros de período, meta mensal ou pendências de reservas nessa tela. Pendências permanecem acessíveis na Agenda e na ficha do cliente.

Recebido hoje = pagamentos recebidos hoje − estornos registrados hoje, inclusive de pagamentos antigos. Saldo operacional do dia = recebido líquido − despesas cuja data financeira é hoje. A ordenação das despesas usa `created_at`; a seleção do dia e o cálculo continuam respeitando a data da despesa, preservando a definição contábil anterior.

O relógio local usa Recife explicitamente, sem depender do fuso do navegador. A tela aberta muda de dia na meia-noite local e solicita novo snapshot. Ao voltar a uma aba ou janela, sincroniza novamente a data. Operações financeiras confirmadas continuam atualizando o snapshot imediatamente; a consulta periódica a cada 30 segundos foi preservada.

O olho controla os indicadores e os valores das linhas, com a mesma preferência por usuário no navegador. Sem registros do dia, aparece “Nenhuma movimentação hoje.”. Nenhuma linha histórica foi excluída ou migrada.

Consultas por mês ou intervalo estão em **Gestão → Mais opções → Relatórios → Histórico de movimentações**, com detalhes e exportação. Relatórios e gráficos anteriores permanecem disponíveis nessa área secundária.

## Validação executada

- TypeScript e build de produção aprovados.
- 38 testes de domínio/integração aprovados.
- 27 testes de navegador aprovados em suíte completa.
- Pagamento, despesa e estorno realizados pelas APIs reais no banco de teste isolado: indicadores e lista atualizados após confirmação, sem recarregar a página; histórico preservado.
- Ocultação e revelação dos totais e movimentações verificadas.
- Virada de 23:59:59 para 00:00 em Recife verificada com navegador em `Asia/Tokyo`, incluindo nova consulta ao servidor, substituição das movimentações do dia e estado vazio no dia seguinte. Relógio e snapshot controlados somente nesse teste de fronteira temporal.
- Casos de domínio verificam a fronteira UTC/Recife, virada de ano, estorno de pagamento anterior, data financeira das despesas e ordenação pelo horário de registro.
- Inspeção visual da [Gestão diária mobile](screenshots/gestao-diaria-mobile.png). O tema existente foi mantido.

Nenhuma operação de teste foi executada em produção. Sem mudanças nas tabelas, autenticação ou regras de persistência financeira.
