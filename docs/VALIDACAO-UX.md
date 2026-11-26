# Validação da experiência simplificada

Resultado final: **34 testes de domínio/integração e 16 testes de navegador aprovados**, checagem de TypeScript aprovada e build de produção concluído. A suíte completa de navegador executou em 45,1 segundos no ambiente local isolado.

## Critério de contagem

Comandos acionados por clique, partindo da área indicada. Digitação, foco de campos e rolagem não entram na contagem. A comparação pressupõe um serviço e um horário escolhidos, sem edição de opções avançadas. Não se trata de um teste de tempo com usuários reais.

| Tarefa | Fluxo anterior, levantado no código | Fluxo novo, verificado no navegador |
| --- | --- | --- |
| Agendar cliente cadastrado a partir do Início | Abrir, serviço, continuar, horário, continuar, revisar, confirmar: 7 comandos; contato redigitado | Abrir, escolher cliente na busca, horário, agendar: 4 comandos; contato preenchido |
| Concluir atendimento já iniciado e registrar Pix, partindo do Início | Abrir detalhes, concluir, registrar pagamento, salvar: 4 comandos | Concluir, confirmar recebimento: 2 comandos; sem mudança de página |
| Bloquear 30 minutos a partir da Agenda | Abrir e salvar: 2 comandos, com preenchimento de datas/horários/motivo no formulário geral | Abrir e bloquear: 2 comandos; data selecionada, duração e motivo já preenchidos; horário pode ser ajustado |
| Navegação principal | 6 destinos principais e 3 secundários no desktop; barra mobile misturava destinos e criação | 4 destinos consistentes: Início, Agenda, Clientes e Gestão |

No novo fluxo, mudar Pix para outro método acrescenta um comando. Pagamento parcial exige abrir a opção e informar o valor. A confirmação de recebimento permanece explícita. Receber depois não gera lançamento financeiro.

## Verificações automatizadas

`e2e/ux.spec.ts` verifica os quatro destinos, ausência de gráficos/indicadores mensais no Início, acesso aos serviços/configurações em Gestão, agendamento manual e persistência após recarga, bloqueio de 30 minutos e remoção, remarcação e cancelamento sem sair da Agenda, conclusão com abertura imediata do pagamento, pagamento adiado, falha de recebimento sem falso sucesso, Pix sem lançamento duplicado e contexto do cliente.

O painel contextual é testado com foco de teclado, Escape, apenas um diálogo aberto e ausência de transbordamento em 320, 375, 390 e 768 pixels. Axe verifica as telas principais e o formulário manual; não é uma certificação de acessibilidade completa.

Os testes de domínio existentes continuam exercitando concorrência, exclusão de intervalos no banco, idempotência, transições, valores históricos, pagamentos parciais, estornos, fechamento e auditoria. Não houve alteração no esquema do banco ou nos serviços de domínio nesta reformulação.

## Isolamento

Por padrão, `npm run test:e2e` inicia seu próprio servidor em `http://127.0.0.1:3110`, com build em `.next-e2e` e banco novo em `.data/e2e-<timestamp>`. Ele não reutiliza a aplicação de operação em `:3000`. A URL e a base financeira reais não são usadas. O seed só é permitido no banco demonstrativo.

`PLAYWRIGHT_BASE_URL` permite testar um servidor demo já preparado; essa opção é explícita e os testes recusam um ambiente que não se identifique como demo. A primeira revisão visual desta reformulação utilizou `:3100` e `.data/ux-verification`, também separados dos dados anteriores.

Evidências: `docs/screenshots/ux-inicio-mobile.png`, `ux-inicio-desktop.png`, `ux-agendamento-compacto.png` e as imagens atualizadas dos fluxos público e administrativo. Todos os registros dessas imagens são demonstrativos.
