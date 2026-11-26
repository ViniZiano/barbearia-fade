# PH BARBER OS — revisão de produto

## Entrega e auditoria

O projeto existente foi inspecionado antes das alterações: rotas, componentes, cinco camadas de estilos anteriores, autenticação, APIs, schema, ocupação de horários, pagamentos, estornos, caixa e testes. A base operacional foi preservada. A revisão anterior já havia resolvido quatro áreas e financeiro diário; esta entrega se concentrou nos problemas que permaneciam.

Problemas confirmados e corrigidos:

- O Início não oferecia iniciar/finalizar diretamente e podia apresentar uma reserva já iniciada no passado como próxima.
- O próximo atendimento não tinha uma pequena sequência contextual de clientes seguintes.
- Horários livres eram apresentados como muitas opções alternativas de início, sem explicar o intervalo de tempo disponível.
- No desktop, consultar outra ficha exigia fechar o painel modal.
- A ficha misturava visitas concluídas, cancelamentos e reservas futuras no mesmo histórico.
- Pagamento em duas formas exigia dois lançamentos separados na interface.
- O financeiro diário não mostrava o horário do registro na lista.
- O texto “Registrar estorno” não acompanhava a linguagem solicitada para devoluções.
- Formulários podiam ser fechados com alterações ainda não salvas.
- Login e agendamento público ainda tinham composição editorial e superfícies do tema claro.
- Havia baixo contraste em etapas específicas do agendamento público e no detalhe do atendimento.
- Configurações não listavam Recife como opção de fuso, embora já fosse o padrão financeiro.

## Experiência resultante

**Início.** Saudação segundo o horário configurado, data, recebido hoje, atendimentos concluídos e reservas ainda futuras/atendimento em andamento. Valores começam ocultos, respeitando a preferência do usuário no navegador. O atendimento atual é prioritário. Reservas iniciadas no passado sem atendimento aberto continuam na Agenda para revisão, mas não são anunciadas como próximas. A ação muda entre confirmar reserva, iniciar e finalizar conforme o estado permitido. Até três clientes seguintes ficam abaixo; não há gráficos nem filtros mensais.

**Agenda.** A lista diária permanece padrão. Horário, duração, cliente, serviço e status têm hierarquia consistente; o próximo é indicado discretamente. O atendimento em andamento pode ser finalizado na própria linha. Intervalos livres são calculados a partir de expediente, pausa, antecedência, reservas com preparo e bloqueios existentes. O bloqueio de um intervalo já abre com início e duração preenchidos. Isso não substitui a validação de conflito do servidor. Semana, mês, calendário, encaixe, remarcação e cancelamento continuam disponíveis.

**Clientes.** Lista compacta com pesquisa, iniciais, última visita e visitas concluídas; telefone completo permanece na ficha. Os filtros comuns são Todos, Frequentes e Inativos; outros ficam em Mais filtros. A ficha mostra próximo agendamento, serviços, pendências e histórico separado entre concluídos, cancelados/faltas e todos. Não há criação manual repetida nas linhas.

**Desktop e mobile.** A partir de 1200 px, detalhes de atendimento, cliente e movimentação ficam em painel lateral não modal. A lista continua operável e permite trocar de registro sem fechar a ficha. Edição e operações financeiras continuam modais. No celular, os detalhes permanecem em painel inferior com foco contido, rolagem própria e cabeçalho acessível. A navegação inferior contém os mesmos quatro destinos. O rodapé desktop reúne perfil/saída e acesso a configurações.

**Gestão.** Continua exclusivamente diária, com recebido líquido, despesas e saldo do dia. A explicação “Recebido líquido − despesas” mantém o significado do saldo; ele não é saldo bancário nem lucro contábil. A lista exibe horário real, entrada/saída e detalhes. Períodos, histórico, caixa e demais recursos continuam secundários. O olho controla todos os valores de exibição relevantes.

**Pagamento.** Finalizar persiste a conclusão e abre “Como o cliente pagou?”. Pix, dinheiro e cartão ficam visíveis; crédito/débito aparecem no contexto de cartão. Ainda não pagou preserva a conclusão e o saldo pendente. Pagamento parcial, desconto e divisão entre duas formas são opções secundárias. Aplicar desconto pelo pagamento retorna ao fluxo atualizado após salvar.

**Devolução.** “Registrar devolução” fica nos detalhes do recebimento, em Outras ações. Mostra pagamento original, data, método e disponível. Valor, motivo e revisão precedem a confirmação. A interface informa que o dinheiro é devolvido por outro meio; o sistema registra o ajuste interno. O pagamento original permanece intacto. Movimentações devolvidas permitem voltar ao pagamento original. O nome do responsável pelo lançamento vem do banco autenticado.

**Relatórios.** Além dos relatórios existentes, há comparação de dois meses com recebido líquido, despesas, saldo operacional, atendimentos e ticket médio, exportação e clientes frequentes no período. Todos os valores são calculados a partir dos registros existentes, incluindo meses vazios. Não foram adicionados gráficos decorativos ao Início ou à Gestão diária.

**Agendamento público.** Quatro etapas permanecem sem login: serviço, horário, identificação e confirmação. O tema acompanha o produto; descrições de serviços aparecem quando ajudam na seleção. A confirmação e o comprovante só aparecem depois da persistência. Data inicial, limites e comprovante usam o fuso da barbearia. A reserva chega automaticamente ao painel pela atualização periódica existente, sem recarregar a página.

## Engenharia e integridade

- Nenhuma tabela, relacionamento ou migration de produção foi removida ou reescrita.
- Autenticação, verificação de administrador, validação, rate limits, origem das mutações, tokens pessoais e exclusão GiST de horários permanecem ativos.
- `payment.split` usa a mesma transação serializada das ações administrativas. Duas a cinco partes são aceitas pelo domínio; a interface oferece duas. Cada parte usa centavos inteiros, método validado e auditoria. A soma é revalidada contra o saldo. A transação inteira é revertida se qualquer inserção falhar.
- A chave de reenvio abrange o grupo e detecta mudanças em valores, métodos ou quantidade de partes. Repetição simultânea não duplica recebimentos.
- O snapshot administrativo acrescenta somente o nome do responsável por recebimento, despesa e devolução. Continua inacessível ao visitante.
- O fuso financeiro respeita a configuração existente. Bases novas começam em `America/Recife`; configurações de bases existentes não são sobrescritas. Pagamentos e devoluções verificam o dia financeiro no mesmo fuso configurado.
- A máscara financeira não substitui autorização. A preferência é por usuário neste navegador, sem sincronização entre dispositivos. Campos editáveis deliberadamente abertos e exportações contêm os valores necessários à operação.
- A interface não mostra sucesso antes de receber confirmação do servidor.
- Fechamento de painéis alterados pede confirmação. Configurações e upload protegem a navegação interna e a saída/recarga do documento quando há alterações não salvas. Os campos de configurações ficam indisponíveis durante o salvamento.

## Arquivos e componentes

### Novos

| Arquivo | Responsabilidade |
| --- | --- |
| `src/components/product-ui.tsx` | Botão de ação, título de seção, badge e seleção de pagamento compartilhados |
| `src/components/product-reports.tsx` | Comparação mensal e clientes frequentes |
| `src/components/use-unsaved-changes.tsx` | Confirmação de saída de formulários de página |
| `src/lib/operational-model.ts` | Seleção do atendimento atual/próximo, saudação e intervalos livres |
| `src/app/product.css` | Tokens, composição, estados e acabamento do produto |
| `tests/operational-model.test.ts` | Regras de seleção, tempo e intervalos |
| `tests/split-payment.test.ts` | Atomicidade, auditoria, concorrência e reenvios do pagamento dividido |
| `e2e/product.spec.ts` | Jornadas de produto e capturas verificadas |

### Alterados

- `src/components/daily-workspace.tsx`: Início, clientes e ficha.
- `src/components/daily-agenda.tsx`: linhas, ações e intervalos.
- `src/components/workspace.tsx`: navegação, painéis laterais e coordenação dos fluxos.
- `src/components/shared.tsx`: painel modal/não modal, proteção de descarte e resposta de erro inválida.
- `src/components/attendance.tsx`: finalização, duração, histórico e linguagem.
- `src/components/quick-actions.tsx`: bloqueio contextual, pagamento dividido e desconto.
- `src/components/ledger.tsx`: horários, devolução e detalhes financeiros.
- `src/components/admin-views.tsx`: cabeçalhos e relatórios.
- `src/components/forms.tsx` e `gallery.tsx`: linguagem, fuso e alterações não salvas.
- `src/components/login.tsx` e `booking.tsx`: entrada e jornada pública.
- `src/components/use-financial-day.ts`, `src/lib/financial-ledger.ts`, `src/lib/db.ts`: fuso configurado e padrão para novas bases.
- `src/lib/service.ts`: grupo transacional de pagamentos e responsável no snapshot.
- `src/app/layout.tsx`: carregamento dos estilos de produto.
- Testes E2E existentes e `tests/financial-ledger.test.ts`: adaptados às interações e textos atuais, mantendo as verificações de persistência e proteção.
- README e guia de operação: fluxo atual e referências de validação.

**Remoções:** nenhum arquivo operacional ou recurso de backend foi excluído. Foram removidos da composição o painel editorial de login, filtro mensal do Início, cabeçalhos decorativos, a lista de horários alternativos individuais na Agenda e o histórico de cliente sem separação de estados. Os estilos anteriores continuam como base compatível para telas existentes; o tema de produto é aplicado de forma delimitada.

## Validação executada

| Verificação | Resultado |
| --- | --- |
| TypeScript | Aprovado |
| Build de produção | Aprovado |
| Domínio/integração | 50 testes aprovados, 6 arquivos |
| Navegador, suíte completa final | 33 testes aprovados, aproximadamente 1,6 minuto |
| Auditoria visual adicional | Início, Agenda, Clientes, ficha, Gestão, detalhes financeiros, atendimento, recebimento, login e jornada pública revisados |
| Axe | Sem violações nas telas/estados cobertos e nas quatro etapas públicas + comprovante |

Casos incluem: reserva pública real, disponibilidade, conflito e simultaneidade, encaixe, remarcação, cancelamento, início, finalização, Pix, dinheiro, débito/crédito, parcial, dívida preservada, pagamento dividido, despesa, devolução, auditoria, excesso de devolução, privacidade, dia local, mudança de fuso, meia-noite, falha de conexão, autenticação, navegação, persistência e responsividade.

O grupo de pagamento tem testes específicos para duas formas, repetição simultânea da mesma chave, alteração indevida de uma parte, concorrência por saldo e falha de banco na segunda inserção — comprovando rollback também da primeira. A restrição de teste usada para provocar falha existe somente no banco em memória da suíte.

O navegador verificou o reenvio duplo do formulário sem dois grupos e a chegada de uma reserva pública à Agenda após a consulta periódica, com o mesmo documento aberto. Também verificou a troca de fichas no desktop, a preservação do texto após tentar fechar um painel, a confirmação ao sair de configurações e a ausência de gravação ao descartar.

### Produtividade

Contagens partem da área indicada e excluem digitação, foco e rolagem. Não são medições de tempo com usuários.

| Tarefa | Interação |
| --- | --- |
| Ver próximo cliente | Informação já visível no Início, quando há reserva futura válida |
| Finalizar atendimento em andamento | Um toque no Início ou na linha da Agenda abre pagamento |
| Finalizar + receber Pix | Dois comandos com Pix pré-selecionado; outro método acrescenta a escolha |
| Ver recebido hoje | Zero se já visível; um toque no olho se oculto |
| Ocultar valores | Um toque no olho |
| Consultar amanhã | Um toque no dia seguinte a partir da Agenda |
| Ver telefone do cliente | Um toque na linha após localizar o cliente |
| Bloquear intervalo livre | Abrir horários livres, escolher o bloqueio do intervalo, confirmar — início/duração preenchidos |
| Registrar encaixe com cliente existente | Abrir encaixe, selecionar cadastro, horário e salvar; alterações de serviço/data acrescentam suas escolhas |

## Capturas

As comparações de base são do aplicativo local antes e depois. Capturas de atendimento, pagamento e reserva pública usam os bancos isolados da suíte. Todas as imagens demonstrativas são identificadas como demonstração; não foram inseridos exemplos em produção.

| Tela | Antes desktop | Depois desktop | Antes mobile | Depois mobile |
| --- | --- | --- | --- | --- |
| Início | [Antes](screenshots/produto-before-inicio-desktop.png) | [Depois](screenshots/produto-after-inicio-desktop.png) | [Antes](screenshots/produto-before-inicio-mobile.png) | [Depois](screenshots/produto-after-inicio-mobile.png) |
| Agenda | [Antes](screenshots/produto-before-agenda-desktop.png) | [Depois](screenshots/produto-after-agenda-desktop.png) | [Antes](screenshots/produto-before-agenda-mobile.png) | [Depois](screenshots/produto-after-agenda-mobile.png) |
| Clientes | [Antes](screenshots/produto-before-clientes-desktop.png) | [Depois](screenshots/produto-after-clientes-desktop.png) | [Antes](screenshots/produto-before-clientes-mobile.png) | [Depois](screenshots/produto-after-clientes-mobile.png) |
| Gestão | [Antes](screenshots/produto-before-gestao-desktop.png) | [Depois](screenshots/produto-after-gestao-desktop.png) | [Antes](screenshots/produto-before-gestao-mobile.png) | [Depois](screenshots/produto-after-gestao-mobile.png) |

Outros estados revisados:

- [Início durante expediente](screenshots/produto-home-manhã-mobile.png), [atendimento atual mobile](screenshots/produto-atual-mobile.png), [atendimento atual desktop](screenshots/produto-atual-desktop.png).
- [Ficha desktop](screenshots/produto-ficha-desktop.png), [ficha mobile](screenshots/produto-ficha-mobile.png), [descarte de alterações](screenshots/produto-formulario-mobile.png).
- [Detalhe do atendimento desktop](screenshots/produto-atendimento-detalhes-desktop.png), [mobile](screenshots/produto-atendimento-detalhes-mobile.png).
- [Movimentação desktop](screenshots/produto-financeiro-detalhes-desktop.png), [mobile](screenshots/produto-financeiro-detalhes-mobile.png).
- [Recebimento desktop](screenshots/produto-recebimento-desktop.png), [mobile](screenshots/produto-recebimento-mobile.png), [pagamento em duas formas](screenshots/produto-pagamento-mobile.png).
- [Relatórios no mobile](screenshots/produto-relatorios-mobile.png).
- Agendamento público: [serviço](screenshots/produto-publico-servico.png), [horário](screenshots/produto-publico-horario.png), [dados](screenshots/produto-publico-dados.png), [revisão](screenshots/produto-publico-revisao.png), [comprovante](screenshots/produto-publico-comprovante.png).

## Limites e integrações

- Pagamentos e devoluções são lançamentos manuais, confirmados pelo operador. Não há cobrança, conciliação ou devolução automática pelo banco.
- WhatsApp abre contato/mensagem no ambiente real. Mensagens automáticas, lembretes e e-mail dependem de provedores e não foram simulados como enviados.
- Não há OTP para identificar visitantes. O link público de gerenciamento continua restrito à reserva específica.
- Dados de outro dispositivo chegam pela consulta existente a cada 30 segundos e ao retornar à aba. Não foi implementado WebSocket nem prometida atualização instantânea entre dispositivos.
- A preferência de privacidade é local por usuário; não sincroniza entre dispositivos.
- A revisão automática cobre Chromium e viewports entre 320 e 1440 px. Teclado virtual, Safari/iOS, leitores de tela e instalação da PWA precisam de homologação em aparelhos reais. Foram verificados foco, Tab/Escape, entradas e descarte no navegador, sem afirmar teste físico de teclado móvel.
- O banco de teste é PostgreSQL embarcado PGlite, com transações e exclusão GiST reais. O adaptador PostgreSQL externo permanece implementado; não foi homologado em um serviço externo nesta entrega.
- Listas carregam lotes na interface, mas o snapshot administrativo ainda consulta o histórico completo. Paginação no servidor continua indicada antes de volumes elevados.
- Há estilos anteriores mantidos por compatibilidade; a consolidação completa do CSS pode ser feita separadamente, sem condicionar os fluxos desta entrega.

## Executar localmente

Node.js 24 LTS e npm:

```powershell
npm ci
npm run dev
```

Abra `http://127.0.0.1:3000/admin`. Sem `DATABASE_URL`, o ambiente local usa o modo de demonstração separado. Para operação real, siga o README: PostgreSQL, `APP_URL`, criação do administrador e credenciais próprias. Nenhum seed é aplicado no modo real.

Para repetir a validação:

```powershell
npm run typecheck
npm test
npm run test:e2e
npm run build
```

A suíte E2E prepara seu próprio servidor/banco demo na porta 3110. Não a aponte para a operação real. Não foi realizado deploy.
