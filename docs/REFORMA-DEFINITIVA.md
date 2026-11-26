# Reforma definitiva de UX/UI

## Auditoria e escopo

Foram inspecionados o shell, rotas administrativas e públicas, Agenda, Clientes, atendimento, formulários, snapshot, autorização da API, pagamentos, estornos, métricas e modelo de ocupação. As capturas anteriores foram obtidas diretamente do aplicativo local antes das mudanças.

Redundâncias encontradas: registro manual destacado no Início e na Agenda; botão de agendamento em todas as linhas de Clientes; lista financeira com estorno em cada recebimento; totais, metas, pendências e cinco destinos de gestão competindo no primeiro nível. A agenda diária usava altura proporcional ao tempo, com grandes áreas vazias.

A nova interface mantém os quatro destinos. Operações avançadas continuam disponíveis em segundo nível. Não houve migração, exclusão de dados, mudança nas regras de disponibilidade, métodos financeiros ou autenticação. A única informação adicional transmitida à interface é o identificador do usuário autenticado já disponível na página do servidor, para separar sua preferência visual.

## Organização resultante

- **Início:** recebido oculto por padrão, Hoje/Este mês, clientes únicos atendidos hoje, atendimentos restantes hoje, próximo cliente/atendimento atual e acesso à Agenda. Sem gráficos, fila duplicada ou criação manual.
- **Agenda:** lista diária com linhas independentes da duração, faixa de sete dias com contagens, data e calendário. Semana, mês, lista, bloqueios e horários livres preservados. Adicionar encaixe é secundário e reutiliza as APIs reais de disponibilidade e reserva.
- **Clientes:** pesquisa por nome/telefone, filtros, última visita, visitas concluídas e carregamento em lotes de 12. Telefone completo somente na ficha; contato, serviços, último atendimento, pendências, histórico, exportação e edição mantidos. Cadastro manual secundário.
- **Gestão:** três totais e movimentos em lotes de dez, com recebimentos positivos e despesas/estornos negativos. Detalhes por toque. Caixa, Despesas, Relatórios, Serviços e demais recursos em Mais opções. Meta e exportação sob Outras ações; pendências em seção recolhida.
- **Estorno:** exclusivamente nos detalhes do recebimento. Valor e motivo, revisão e confirmação explícita. Backend continua verificando autorização, idempotência, saldo e dia financeiro, com auditoria. O registro não efetua devolução bancária.
- **Finalização:** abrir atendimento → Finalizar → escolher Pix/Dinheiro/Cartão → confirmar. Pix começa selecionado. Crédito/débito aparecem quando se escolhe Cartão; Outro e pagamento parcial permanecem secundários. Ainda não pagou mantém a conclusão e a dívida.

## Privacidade financeira

A preferência começa oculta e é guardada em `localStorage` por identificador de usuário. Persiste durante navegação, recarga e novas sessões no mesmo navegador. Não é sincronizada entre dispositivos; um navegador novo começa oculto. Se o armazenamento não estiver disponível, o controle funciona durante a sessão da página.

Os componentes não colocam o valor formatado em texto, título ou nome acessível enquanto oculto. A máscara é compartilhada pelo dashboard, financeiro e valores de exibição em áreas/painéis administrativos. O preço público continua visível, como necessário para reservar. Campos financeiros editáveis em formulários deliberadamente abertos e arquivos exportados contêm os valores necessários à operação. A preferência visual não substitui autenticação ou autorização; a API continua restrita a administradores.

**Definições mantidas:** recebido = pagamentos recebidos no período − estornos registrados no período. Saldo operacional estimado = recebido − despesas do período. Pendências = valores contratados ainda não quitados, sem cancelamentos/faltas. As contagens do Início continuam diárias mesmo ao selecionar recebimentos do mês.

## Capturas comparativas

As imagens usam o modo de demonstração identificado. Os fluxos com lançamentos financeiros foram executados em banco de teste isolado, não na base de operação.

| Tela | Desktop antes | Desktop depois | Mobile antes | Mobile depois |
| --- | --- | --- | --- | --- |
| Início | [Antes](screenshots/definitiva-before-inicio-desktop.png) | [Depois](screenshots/definitiva-after-inicio-desktop.png) | [Antes](screenshots/definitiva-before-inicio-mobile.png) | [Depois](screenshots/definitiva-after-inicio-mobile.png) |
| Agenda | [Antes](screenshots/definitiva-before-agenda-desktop.png) | [Depois](screenshots/definitiva-after-agenda-desktop.png) | [Antes](screenshots/definitiva-before-agenda-mobile.png) | [Depois](screenshots/definitiva-after-agenda-mobile.png) |
| Clientes | [Antes](screenshots/definitiva-before-clientes-desktop.png) | [Depois](screenshots/definitiva-after-clientes-desktop.png) | [Antes](screenshots/definitiva-before-clientes-mobile.png) | [Depois](screenshots/definitiva-after-clientes-mobile.png) |
| Financeiro | [Antes](screenshots/definitiva-before-financeiro-desktop.png) | [Depois](screenshots/definitiva-after-financeiro-desktop.png) | [Antes](screenshots/definitiva-before-financeiro-mobile.png) | [Depois](screenshots/definitiva-after-financeiro-mobile.png) |

## Verificação dos fluxos

Os testes de navegador existentes foram adaptados aos novos pontos de entrada, preservando as verificações de persistência, falha de rede e proteção. Casos novos verificam privacidade, período, movimentações, estorno e cartão/pagamento parcial. A execução usa Chromium e PostgreSQL embarcado PGlite em pasta isolada, recusando o modo de produção.

Contagem de ações, sem digitação, foco e rolagem: encaixe com cadastro existente em quatro comandos a partir da Agenda; bloqueio de 30 minutos em três, incluindo abrir a seção; abrir um atendimento em andamento, finalizar e receber Pix em três. O passo extra do detalhe no Início é deliberado: a página principal agora se limita às informações e ao acesso solicitados. Selecionar outro método ou registrar parcial adiciona as escolhas correspondentes. Não foi feito estudo de tempo com usuários.

Acessibilidade automática cobre contraste, nomes e foco nas áreas principais e nos painéis testados. Layout verificado em 320, 375, 390, 768 e 1440 px. Movimento reduzido é respeitado. Isso não equivale a homologação em todos os aparelhos ou leitores de tela.

## Resultado da validação executada

- `npm run typecheck`: aprovado.
- `npm test`: 34 testes de domínio/integração aprovados.
- `npm run test:e2e`: 25 testes aprovados em execução completa final (1,2 minuto).
- `npm run build`: aprovado após os ajustes finais de interface.
- Capturas de Início, Agenda, Clientes e Financeiro em desktop e mobile: inspeção visual e Axe sem violações nessas capturas.

A suíte completa inclui reserva pública persistida, encaixe manual, visualização diária/semanal/mensal, ficha do cliente, remarcação/cancelamento, bloqueio/desbloqueio, conclusão, Pix, cartão de débito, recebimento parcial, dívida preservada quando não há pagamento, falha de rede, preferência de privacidade, período financeiro, histórico de movimentações, estorno com revisão, auditoria e recusa de estorno sem autenticação ou acima do disponível. Não houve validação em banco de produção, transferência bancária ou publicação.
