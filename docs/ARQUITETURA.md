# Arquitetura e regras

Next.js App Router / React / TypeScript estrito. Interface própria em CSS, Lucide, formulários nativos acessíveis e Zod na fronteira do servidor. Formulários utilizam campos nativos acessíveis com validação do servidor como fonte de verdade. As fontes são empacotadas localmente. `package-lock.json` fixa as dependências utilizadas.

`src/lib/service.ts` concentra as operações de domínio. `availability.ts` calcula as opções com fuso IANA, expediente, pausa, folgas, horizonte, antecedência, duração, preparação e ocupação. `capacity.ts` calcula intervalos úteis e encaixes sem somar alternativas sobrepostas. `db.ts` adapta a mesma camada SQL ao PostgreSQL externo ou PGlite. O banco demo fica separado da operação real por configuração explícita e não há fallback silencioso quando a conexão real falha.

## Consistência

Reservas, remarcações, bloqueios, financeiro e ajustes usam transações. A linha de configurações é bloqueada `FOR UPDATE` para serializar as operações da barbearia. A tabela `schedule_occupancy` unifica reservas e bloqueios. A exclusão `professional_id WITH =, tstzrange(start_at,end_at,'[)') WITH &&` impede sobreposição inclusive quando alguém ignora a camada de serviços. O final é exclusivo, permitindo intervalos adjacentes. O preparo integra a faixa ocupada.

Falhas de gravação geram rollback integral; o cliente só vê sucesso após commit. A aplicação revalida a disponibilidade ao confirmar. As chaves de idempotência de reserva guardam o fingerprint e a resposta, incluindo o link de visitante; são dados privados que exigem a mesma proteção do banco. Reutilizar uma chave com conteúdo diferente gera conflito.

O serviço guarda nome, preço, categoria, duração e preparo contratados em `appointment_services`. Alterar um serviço não altera o passado. Na remarcação, duração e preparo históricos são preservados; se a configuração atual tiver outra duração, a ação pede revisão por cancelamento e nova reserva.

Datas de eventos são `timestamptz`; despesas e fechamentos usam `date` da operação. O fuso é configurável e não é inferido do fuso do servidor. A interface usa o fuso padrão da barbearia brasileira nos rótulos de hora; operações de disponibilidade e confirmação usam a configuração. Revise a exibição ao operar fora de America/Sao_Paulo.

## Estados

- Reserva: pendente → confirmada → concluída; pendente/confirmada → cancelada ou falta.
- Atendimento: não iniciado → em andamento → finalizado. Concluir exige iniciar.
- Financeiro: saldo calculado pelos pagamentos menos estornos. Concluir o corte não registra dinheiro.
- Cancelar/falta libera a ocupação. Não apaga pagamentos nem devolve dinheiro automaticamente.
- Concluir pode pontuar fidelidade uma vez por reserva elegível. Resgates são transacionais e não geram desconto financeiro automático: o operador aplica o benefício e registra desconto quando necessário.

## Fórmulas em centavos inteiros

- Recebimentos brutos: soma de `payments.amount` pela data efetiva de recebimento no fuso configurado.
- Estornos do período: soma de `refunds.amount` pela data de estorno, inclusive quando o pagamento original é de outro período.
- Receita líquida recebida: recebimentos brutos − estornos.
- Resultado operacional estimado: receita líquida recebida − despesas registradas por data. Não é lucro contábil.
- Valor contratado: soma dos snapshots de serviços. Valor final: contratado − desconto explícito.
- Pago por reserva: pagamentos acumulados − estornos acumulados. Pendente: máximo(0, valor final − pago), excetuando reservas canceladas/faltas.
- Ticket médio: receita líquida do período / número de reservas distintas que receberam pagamento no período; zero quando não houver pagamentos. Um estorno sem pagamentos no mesmo período pode deixar a receita negativa; nesse caso, ticket é zero se não houver denominador. Este é um indicador de recebimento, não preço médio dos serviços concluídos.
- Cortes: itens contratados da categoria Corte em reservas concluídas com data de atendimento no período. Um combo é um serviço de corte elegível.
- Clientes atendidos: quantidade de reservas concluídas. Não é quantidade de pessoas únicas no mês.
- Horas úteis: expediente menos intervalo. Ocupação: minutos reservados, incluindo preparo, / (minutos úteis − bloqueios). Bloqueios que atravessam vários dias são recortados por dia.
- Disponibilidade restante: lacunas úteis posteriores ao momento atual + antecedência mínima. Encaixes possíveis: seleção gulosa dos horários válidos para o serviço-base de corte mais curto, sem sobreposição. Não é soma de todas as alternativas de início e não representa receita garantida.
- Meta: receita líquida recebida no mês / meta configurada; desativada quando zero. O progresso visual é limitado a 100%, o percentual textual pode superar a meta.
- Caixa em dinheiro esperado: abertura + pagamentos em dinheiro − estornos em dinheiro − despesas em dinheiro − sangrias. Diferença: contado − esperado. Fechamento guarda o resumo original. Ajustes não alteram receitas/despesas nem reescrevem esse resumo.

## Segurança e privacidade

O painel exige papel admin, mesmo que os links sejam conhecidos. Papel staff existe como base de evolução e não concede permissões administrativas nesta versão. Sessões e links são aleatórios; apenas seus hashes são usados na consulta. O primeiro administrador é criado pelo terminal sem senha padrão. Cookies em produção exigem HTTPS.

Um telefone informado em reserva pública não autentica uma pessoa. Por isso, o link acessa somente o contrato e contato informados naquela reserva, sem expor notas internas, hash de token ou histórico de outras reservas. A correção feita pelo visitante altera o contato daquela reserva, não o cadastro mestre do CRM. O PH concilia o cadastro mestre quando necessário. A reserva pública ainda pode ser vinculada no CRM pelo telefone; o operador deve validar contatos antes de tratar esse vínculo como identidade verificada.

Rate limiting é persistido no banco, compartilhado entre instâncias e conservador por ação/identificador. Não depende exclusivamente de um IP enviado pelo cliente. Adicione proteção no proxy/WAF para tráfego público intenso. Defina redaction de URLs `/reserva/*` e não registre corpos de login ou dados de cliente em logs de infraestrutura.

Uploads são autenticados e reprocessados; nomes físicos são aleatórios e o caminho vem apenas do banco. SVG e conteúdo não decodificável são rejeitados. Configure limites também no proxy e criptografia/controle de acesso no armazenamento.
