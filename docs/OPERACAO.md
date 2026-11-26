# Guia do PH

## Preparar a operação

Em ambiente real, crie o administrador pelo terminal. Em **Gestão → Mais opções**, cadastre serviços, preços, duração e preparo. Em Configurações, defina expediente, intervalo, dias fechados, antecedência, prazo de remarcação, endereço e contato. Meta e fidelidade começam desativadas.

O cliente agenda pelo link público: serviço, data/horário, identificação e confirmação. Não precisa escolher um profissional quando só PH atende. Para compartilhar o endereço ou baixar o QR code, use **Agenda → Compartilhar link de reservas**. O endereço corresponde ao domínio onde o sistema está aberto; compartilhe comercialmente o domínio HTTPS configurado.

## Rotina do dia

A navegação tem quatro áreas: **Início**, **Agenda**, **Clientes** e **Gestão**.

1. No Início, confira atendimentos concluídos, reservas futuras/atendimento atual e próximo cliente. Recebimentos começam ocultos. Toque no olho para revelar. O Início mostra somente o dia atual e permite iniciar/finalizar diretamente. Até três horários seguintes aparecem abaixo.
2. Na Agenda, escolha o dia pela faixa de dias ou pelo calendário. A lista mostra hora, duração, cliente, serviço e status. Semana e Mês são visões alternativas; Lista apresenta os mesmos registros diários.
3. Para cliente presencial ou do WhatsApp, use a ação secundária **Adicionar encaixe**. Busque o cadastro ou informe nome e telefone, escolha serviço/data/horário e use **Salvar encaixe**. E-mail, origem e serviços adicionais ficam em Mais opções.
4. Abra um atendimento, confirme a reserva e use **Iniciar atendimento**. Ao terminar, **Finalizar atendimento** salva a conclusão e abre o pagamento no mesmo painel.
5. Confira o recebimento no banco, na maquininha ou em dinheiro. Escolha **Pix**, **Dinheiro** ou **Cartão**; no cartão, selecione crédito ou débito. Use **Confirmar recebimento**. Outras formas, Pagamento parcial, desconto e Dividir entre duas formas são opções secundárias. Na divisão, informe a primeira parte e a segunda forma; o restante é calculado e ambas são salvas na mesma transação.
6. **Ainda não pagou** fecha o painel mantendo a conclusão e a dívida. Consulte depois na ficha do cliente ou no atendimento pela Agenda. Finalizar sozinho não registra recebimento.
7. Para remarcar, abra o atendimento e escolha um horário válido. Cancelar ou marcar falta fica em Mais ações e ajustes. Para pausa ou férias, abra **Agenda → Bloqueios → Bloquear horário**. Um conflito não cancela clientes automaticamente.

## Clientes

Pesquise por nome ou telefone. A lista mostra última visita e visitas concluídas, sem expor o telefone completo. A ficha separa concluídos de cancelados/faltas e exibe a próxima reserva. No desktop, pode trocar de cliente na lista sem fechar a ficha. Toque para ver contato, histórico, serviços realizados, pendências e, no ambiente real, abrir WhatsApp. **Remarcar próximo** aparece quando existe uma reserva futura. O cadastro manual fica em **Cadastrar cliente**, abaixo da lista. Histórico e lista permitem carregar mais registros, sem descartá-los.

## Gestão e privacidade

A Gestão mostra exclusivamente as **movimentações de hoje**, da mais recente para a mais antiga. A data é determinada pelo **fuso configurado da barbearia** (America/Recife em uma base nova), inclusive na virada da meia-noite, independentemente do fuso do celular. Os três totais são **Recebido hoje** (recebimentos menos estornos do dia), **Despesas de hoje** e **Saldo operacional do dia** (recebimentos líquidos menos despesas). Este saldo não equivale a saldo bancário nem lucro contábil. Pagamentos pendentes são reservas ainda não quitadas, não dinheiro recebido.

Toque numa movimentação para ver os detalhes. Em Outras ações ficam registrar despesa e exportar as movimentações do dia. Para consultas mensais e históricas, abra **Mais opções → Relatórios → Histórico de movimentações**; ali estão Hoje, Este mês, Outro período e a meta, quando configurada. Nenhum registro anterior é apagado ao mudar o dia. Caixa, Despesas, Relatórios, Serviços, Configurações, Fidelidade/Espera e Acervo estão em **Mais opções**.

O olho controla a visibilidade de valores em toda a navegação administrativa. A preferência é salva **por usuário neste navegador**, incluindo recargas. A data usa o fuso configurado da barbearia; novas bases começam em America/Recife, sem substituir configurações de bases existentes. Um novo navegador/dispositivo começa com valores ocultos. A máscara não impede acesso de um administrador autorizado ao banco/API. Formulários de lançamento exibem os campos editáveis necessários; exportações contêm valores completos, conforme aviso na interface.

## Cancelamento, desconto e estorno

Cancelar ou marcar falta libera o horário, preservando histórico e pagamentos. Devolver o pagamento é uma operação separada. Depois de efetuar a devolução pelo meio apropriado, abra o recebimento em Gestão, **Outras ações → Registrar devolução**. Informe valor e motivo, revise e confirme o registro. O servidor verifica autorização, saldo disponível, dia financeiro e idempotência; mantém a auditoria. O sistema não faz transferência bancária.

**Desconto**, dentro do atendimento, modifica o desconto total com justificativa. Não reduz o valor final abaixo do recebido: estorne o excedente primeiro. O preço contratado fica preservado.

## Fechar caixa

Em **Gestão → Mais opções → Caixa**, use Fechar caixa. Confira entradas por método, informe saldo inicial, sangrias e dinheiro contado. Justifique diferenças. O fechamento preservado impede lançamentos financeiros retroativos nesse dia.

Uma conferência incorreta pode receber uma correção auditável vinculada, com valor assinado e justificativa. Isso não reescreve o fechamento nem movimenta bancos. Correções financeiras reais devem ser novos registros em dia aberto. Não altere tabelas para esconder diferenças.

## Contatos e privacidade do cliente

O telefone informado na reserva pública não é validado por SMS. Confira a identidade antes de exportar dados ou consolidar cadastros. A alteração feita pelo visitante modifica o contato daquela reserva e deve ser conciliada pelo PH com o CRM quando necessário.

O link do visitante permite gerenciar somente aquela reserva. Não compartilhe entre clientes. Renovar link pessoal revoga o anterior. A validade padrão termina 30 dias depois do horário reservado; a renovação administrativa concede nova validade.

A exportação por cliente inclui contato e histórico. A operação de domínio `customer.anonymize`, disponível pela API administrativa autenticada, exige confirmação `ANONIMIZAR`, recusa reservas abertas, preserva autoria/financeiro, remove dados pessoais e revoga links. Confira identidade e retenção antes de usá-la. Backups seguem a política de acesso e retenção.

## Fidelidade, espera e mensagens

Fidelidade pontua cortes elegíveis concluídos após ativação, sem duplicação por repetição de requisição. O benefício é aplicado manualmente e não substitui desconto ou pagamento.

A espera indica opções compatíveis, sem reservar automaticamente. Contate o cliente e registre Contatado. WhatsApp abre com mensagem preenchida no ambiente real; nada é enviado automaticamente. Não há lembretes sem provedor configurado.

## Problemas e acesso

- Sem conexão, consulte o estado antes de repetir uma operação. Reservas e recebimentos usam idempotência para o mesmo envio.
- A disponibilidade é validada pelo servidor na confirmação. Se alguém ocupou o horário, escolha outro.
- As sessões têm duração e limite de renovação configuráveis. Saia em dispositivos compartilhados. Veja [Login e Google](LOGIN-E-GOOGLE.md).
- A recuperação por e-mail fica disponível quando SMTP estiver configurado. Sem esse serviço, a recuperação administrativa exige operador autorizado no servidor: use `npm run admin:create` com outro e-mail controlado e, depois de conferir o acesso, revogue as sessões antigas e desative/rotacione a conta anterior em manutenção autorizada, preservando autoria. Não existe envio de e-mail simulado.
- Não execute scripts demonstrativos na base real. Faça backups e teste a restauração.
