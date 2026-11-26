# Crescimento e relacionamento

Implementação local para PH Barbearia. Acesse **Gestão → Crescimento**.

## O que foi adicionado

| Área                | Uso                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Visão geral         | Atalhos para relacionamento, agenda, pacotes e automações, em temas claro/escuro e celular                                            |
| Retorno de clientes | Clientes com atendimento concluído, sem reserva futura e sem voltar há 30/45/60/90 dias; convite manual com consentimento e histórico |
| Agenda inteligente  | Expediente diferente em cada dia da semana por profissional; sequência de 2 a 12 reservas, com intervalo de 7 a 60 dias               |
| Pacotes             | Cadastro, recebimento manual da venda, créditos por serviço, validade, uso após conclusão e revogação/devolução de pacote sem uso     |
| Equipe e comissões  | Cadastro de profissionais, agendas independentes, percentual gravado em cada nova reserva e estimativa mensal                         |
| Automações          | Preferências, situação das conexões, último processamento, fila e histórico de envios                                                 |
| Ficha de corte      | Máquina/pente, acabamento, observações e até oito referências autorizadas do acervo, dentro da ficha do cliente                       |
| Minha Conta         | “Agendar novamente” no histórico, com serviços e profissional selecionados e nova consulta de horários                                |
| Lista de espera     | Convite pessoal válido por 30 minutos, com nova validação da disponibilidade ao aceitar                                               |
| Reserva             | Confirmação de presença pelo link e opção de pagar sinal, quando configurado                                                          |

A migração `009_growth.sql` é aditiva. Nenhum cliente, reserva, pagamento ou imagem existente é apagado. Aplique com o processo web parado no modo PGlite; reinicie o servidor para carregar as mudanças. O modo PostgreSQL aplica migrations com o bloqueio já existente na inicialização.

## Regras operacionais

- Cada profissional recebe os serviços ativos do catálogo comum. O cadastro de profissional cria uma agenda, sem conceder acesso administrativo. A agenda administrativa permite escolher o profissional; encaixes e bloqueios respeitam essa escolha. A remarcação conserva o profissional original.
- O expediente semanal específico prevalece sobre o expediente geral. Um ajuste que passe a conflitar com reservas futuras é recusado e revertido. Para remover a pausa, configure os dois horários da pausa iguais. Alterações no cadastro geral não removem os expedientes específicos.
- A recorrência inteira é uma transação: qualquer conflito ou data fora do horizonte impede todas as criações. Uma repetição da mesma requisição retorna os mesmos IDs. Cada ocorrência pode ser remarcada ou cancelada individualmente; não há edição de toda a série em lote.
- A ficha do corte e o histórico de contatos são privados e administrativos. Fotos devem ter autorização no acervo. A anonimização administrativa remove essas preferências e contatos.
- O valor do pacote entra no financeiro e no caixa **uma vez, na venda**. O uso do crédito quita um serviço elegível pelo seu preço contratado, sem lançar outra entrada de dinheiro. Créditos só são usados em atendimento concluído, do mesmo cliente, com serviço e saldo integral elegíveis. O servidor recusa crédito expirado, utilizado, de outro cliente ou de pacote revogado.
- Cada pacote inclui um tipo de serviço, repetido pelo número de créditos. Não há renovação automática de assinatura. Para devolver um pacote sem uso, devolva pelo meio original e registre a revogação. Pacotes parcialmente utilizados exigem conciliação assistida; não há estorno automático proporcional.
- As comissões são estimativas sobre recebimentos líquidos de atendimentos concluídos no mês da reserva. Créditos utilizados contribuem pelo valor proporcional pago por crédito. A taxa é preservada em cada reserva. Estornos mudam a estimativa; o sistema não paga comissões nem permite acesso financeiro a funcionários.
- O sinal é opcional. Reservas ocupam a agenda antes do pagamento; não há expiração automática de reserva não paga. O pagamento aprovado confirma uma reserva pendente. Recebimentos após cancelamento ou acima do saldo são preservados e identificados na auditoria para revisão/devolução. Cancelar não devolve dinheiro automaticamente.

## E-mail e WhatsApp

E-mail usa `SMTP_URL` e `MAIL_FROM`, com a configuração TLS já utilizada na recuperação de senha.

WhatsApp pode usar a integração HTTP pronta com Twilio. Configure:

```dotenv
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=...
TWILIO_WHATSAPP_FROM=whatsapp:+55...
TWILIO_REMINDER_CONTENT_SID=HX...
TWILIO_WAITLIST_CONTENT_SID=HX...
```

Crie e aprove dois Content Templates no provedor. As variáveis de ambos são: `1` primeiro nome, `2` data local, `3` horário local e `4` link pessoal completo. O template de vaga deve mencionar a validade de 30 minutos e a necessidade de conferir disponibilidade. O template de lembrete deve oferecer confirmação/gerenciamento pelo link. O conteúdo do provedor deve corresponder a essa ordem. Consulte o [guia oficial de envio do Twilio](https://www.twilio.com/docs/whatsapp/quickstart).

Alternativamente, `WHATSAPP_RELAY_URL` e `WHATSAPP_RELAY_TOKEN` permitem um adaptador próprio. Ele recebe POST HTTPS com `{id,to,text}`, Bearer token e `Idempotency-Key`. O adaptador deve garantir deduplicação e encaminhar por um provedor oficial com o template adequado. Quando ambos estão configurados, o relay tem preferência.

Na interface, selecione o canal e a antecedência do lembrete. Avisos de vagas exigem WhatsApp porque a lista de espera tem telefone e consentimento, sem e-mail. Lembretes são mensagens transacionais relativas a reservas; convites de retorno exigem a preferência de comunicação do cadastro. O campo Enviado representa aceitação pelo serviço SMTP/provedor, não comprovação de leitura ou entrega no celular. Não existe webhook de status de entrega nesta versão.

Nenhum segredo vai para o navegador. A demonstração pode guardar preferências e montar a fila, mas não envia mensagens nem abre checkout externo. Os testes usam remetentes injetados, sem contato com clientes.

## Processamento automático

Escolha **um** modo de execução:

1. No servidor, agende `npm run automations:run` a cada cinco minutos. Esse comando carrega `.env.local`, processa a fila e encerra a conexão.
2. Configure `CRON_SECRET` aleatório com pelo menos 32 caracteres e agende POST HTTPS para `/api/cron` com `Authorization: Bearer <CRON_SECRET>`.

O agendamento depende do ambiente de hospedagem e não foi ativado nesta máquina. Não armazene o segredo no repositório ou em uma URL. A interface exibe o último processamento, para identificar ausência do job.

Os lembretes são criados quando a reserva entra na janela da antecedência. Reservas feitas dentro dessa janela são lembradas no próximo ciclo. Alteração de horário gera nova chave de deduplicação; mensagens antigas são descartadas antes do envio. Cancelamentos, horários passados e convites expirados são verificados novamente. Cada execução envia no máximo 25 itens. A fila precisa de acompanhamento se o volume exceder essa capacidade.

Falhas e envios interrompidos ficam para revisão, sem reenvio automático: uma falha de rede pode ocorrer após o provedor ter aceitado a mensagem. Confira o provedor antes de usar Tentar novamente. O bloqueio de banco impede dois workers de retirar a mesma mensagem simultaneamente.

## Sinal pelo Mercado Pago

Configure `APP_URL` com a origem HTTPS pública, `MERCADOPAGO_ACCESS_TOKEN` e `MERCADOPAGO_WEBHOOK_SECRET`. Cadastre no provedor o evento de pagamentos para `/api/payments/webhook`. No painel, ative o percentual do sinal.

O checkout usa `/checkout/preferences`; o webhook verifica HMAC e consulta `/v1/payments/{id}` no provedor. O servidor confere moeda, valor, pedido e aprovação antes de registrar o recebimento e confirmar a reserva. Repetições do webhook não duplicam o pagamento. O retorno do navegador nunca confirma dinheiro sozinho. Consulte as referências oficiais de [Checkout Pro](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/overview) e [notificações](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications).

Credenciais, configuração no painel do provedor e homologação real não foram disponibilizadas. A integração precisa passar por uma transação de teste no ambiente escolhido antes de ativação comercial. Reembolsos/chargebacks externos não são reconciliados automaticamente: efetue a devolução no provedor e registre-a no financeiro. Um webhook que encontre o dia financeiro fechado retorna erro para nova tentativa; acompanhe as falhas no provedor.

## Desempenho e operação

O painel consulta uma revisão leve a cada 30 segundos e só recarrega o snapshot quando há mudança ou virada do dia. Pausa em abas ocultas e evita recargas simultâneas. As consultas de itens de serviço usam apenas IDs dos atendimentos selecionados. As novas listas de relacionamento/compras/envios têm limites no servidor. O snapshot legado ainda contém histórico completo: a paginação completa por tela continua sendo uma evolução necessária para alto volume.

O novo estilo usa as cores semânticas do projeto e fica em `src/components/growth.css`, sem modificar as regras históricas de outras telas. A consolidação integral dos estilos antigos não faz parte desta implementação.

O workflow `.github/workflows/quality.yml` prepara tipos, testes, build, PostgreSQL 17 e testes de navegador. `tests/postgres.test.ts` só executa com `TEST_POSTGRES_URL`: cria um schema novo e isolado e o remove ao terminar. Nunca configure a URL de produção para testes. A execução com PostgreSQL externo depende da disponibilidade desse serviço; o CI foi preparado, mas não é ativado sem publicar o repositório no GitHub.

O script `scripts/backup.ps1` cria um dump, copia as imagens e grava checksum/manifesto. Requer ferramentas PostgreSQL, `BACKUP_DIR` e configuração protegida de PG/PGPASSFILE. Não exclui backups nem agenda cópias. A restauração precisa ser testada numa base isolada. Consulte [Infraestrutura](INFRAESTRUTURA.md).

Não houve deploy, criação de conta externa, ativação de envio ou pagamento real. O ambiente real ainda exige PostgreSQL, HTTPS, armazenamento persistente, configuração de provedores e agendamento de backup/worker.

## Verificação

```text
npm run typecheck
npm test
npm run build
npx playwright test e2e/growth.spec.ts
```

`tests/growth.test.ts` cobre concorrência entre profissionais, preservação de comissão, expediente e rollback, recorrência atômica/idempotente, preferências/consentimento, venda/uso/devolução de pacotes, fila de lembretes, falha de envio, convite de vaga e assinatura/reconciliação de sinal. `e2e/growth.spec.ts` cobre temas, 320/390/1440 px, acessibilidade nas novas áreas e criação persistida de profissional/pacote/ficha.

Validação local desta entrega: **119 testes internos passaram**, com **um teste de PostgreSQL externo ignorado** por ausência de `TEST_POSTGRES_URL`. Os **26 testes de navegador selecionados passaram**, cobrindo crescimento, conta do cliente, gestão diária, notificações, operações e agendamento público. A revisão final de capacidade por equipe e anonimização repetiu os **61 testes internos afetados**, todos aprovados. TypeScript e build de produção aprovados. Capturas da área nova estão em [screenshots/crescimento](screenshots/crescimento/).
