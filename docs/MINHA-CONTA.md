# Minha Conta — PH BARBER

`/cliente` passou a abrir a área de contas pessoais. O campo para colar um código deixou de ser a entrada principal. Clientes autenticados encontram automaticamente os agendamentos associados à própria conta.

## Acesso e cadastro

O cadastro pede nome, WhatsApp com DDD, e-mail opcional e senha. Não existe uma integração real de verificação por WhatsApp ou e-mail no projeto; portanto, a implementação utiliza **WhatsApp + senha**. O número identifica o login, mas não é tratado como verificado. O e-mail é somente contato e não autoriza recuperação ou importação de reservas.

A senha aceita frases, tem de 12 a 128 caracteres e é armazenada com scrypt assíncrono, salt aleatório e parâmetros N=32768, r=8, p=3. Essa configuração faz parte das alternativas recomendadas na [orientação de armazenamento de senhas da OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

Um código aleatório de recuperação, com 256 bits de entropia, é entregue no cadastro e exibido uma única vez, com ações de copiar e baixar. O servidor guarda apenas seu hash. Usá-lo exige validação no backend, troca a senha, invalida o código anterior e encerra todas as sessões. Um novo código é exibido, e o cliente precisa entrar novamente. O método não envia SMS, WhatsApp nem e-mail e segue o conceito de recuperação offline descrito na [orientação da OWASP sobre recuperação](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

É possível gerar outro código ou trocar a senha em Perfil, mediante confirmação da senha atual. Sem senha e sem o código guardado, não existe recuperação automática por telefone ou e-mail não verificado. Nenhum envio é simulado.

## Agendamento integrado

Serviços e disponibilidade continuam públicos. Visitantes mantêm o fluxo de quatro etapas e o link pessoal de gerenciamento. Criar uma conta é opcional.

Quando a sessão de cliente está válida, o agendamento preenche nome, WhatsApp, e-mail e preferência de comunicação. Também é possível entrar dentro da etapa de dados, sem navegar para outra página e sem perder as escolhas. Ao concluir como visitante, a ação Salvar na Minha Conta abre o cadastro, aproveita os contatos da reserva e oferece sua associação mediante o link pessoal já recebido.

O backend determina a conta pela sessão protegida. Identificadores enviados no corpo da reserva não são usados como autorização. O identificador da conta integra o escopo da idempotência: uma conta não reutiliza a requisição de outra para obter sua resposta.

Uma sessão expirada não transforma silenciosamente a confirmação autenticada em reserva de visitante. O servidor rejeita o envio, e a interface retorna aos dados para permitir entrar novamente ou continuar conscientemente como visitante. A barra de resumo no mobile mantém uma posição estável durante a edição para evitar que o toque no botão se perca ao sair de um campo.

A criação continua usando a mesma transação, cálculo de disponibilidade, bloqueio e exclusão de sobreposição existentes. A agenda administrativa e as notificações recebem a reserva real. O aviso do PH contém cliente, serviços, data, horário, valor previsto e status; o valor respeita a privacidade financeira do painel. O clique abre o atendimento correspondente.

## Minha Conta

- Saudação e próximo agendamento com serviço, profissional, data, horário, status, duração e valor previsto.
- Novo agendamento, remarcação, cancelamento com confirmação e histórico pessoal.
- Remarcação com horários reais, exclusão do próprio intervalo e agrupamento por período. A lista de horários tem rolagem limitada para manter a confirmação próxima.
- Perfil e preferência de comunicação promocional, com confirmação da senha para salvar.
- Download dos próprios dados e encerramento da conta, protegido por senha e confirmação explícita.
- Atualização periódica a cada 30 segundos com a página visível e ao recuperar o foco. Respostas anteriores a uma mudança de sessão são descartadas.

As regras de antecedência, status e duração continuam sendo validadas pelo motor de agendamento. O cliente não pode confirmar, finalizar ou receber pagamentos pelo endpoint pessoal.

O histórico apresenta exclusivamente as reservas cujo `client_account_id` pertence à sessão. A tabela operacional `customers` pode continuar compartilhando um telefone informado por visitantes; ela não define a titularidade da conta e não é usada para abrir um histórico pessoal.

## Reservas anteriores

Não há importação por telefone ou e-mail. A opção secundária Adicionar reserva anterior exige o link pessoal válido daquela reserva. Esse segredo já concede controle sobre o agendamento individual no fluxo de visitante e é usado como prova de posse desse acesso — não como verificação do número de telefone.

O servidor verifica validade, vencimento e vínculo existente, bloqueia a transferência de uma reserva já associada a outra conta e grava o vínculo em transação. Duas contas concorrentes não conseguem reivindicar o mesmo atendimento. Um vínculo repetido pela própria conta é idempotente. Se a prova falhar durante o cadastro, a transação inteira é desfeita, sem conta ou sessão parcial.

Após a associação, a reserva aparece automaticamente na Minha Conta; não é necessário apresentar novamente o link para consultá-la. Reservas com link expirado não são importadas por coincidência de contatos.

## Segurança e persistência

A migração aditiva `006_client_accounts.sql` cria `client_accounts`, `client_sessions` e a chave opcional `appointments.client_account_id`. Não transfere reservas antigas, não recria tabelas operacionais e não remove lançamentos financeiros.

A sessão do cliente é separada da sessão administrativa. O cookie é HttpOnly, SameSite=Lax, Secure em produção e tem validade de sete dias, também conferida no banco. Tokens de sessão e recuperação são armazenados como hashes; não aparecem em exportações nem no dashboard pessoal. Login retorna somente o perfil público da própria conta.

As rotas pessoais exigem sessão válida. Consulta de vagas para remarcação e operações sobre agendamento verificam o identificador do atendimento **e** a conta proprietária no servidor. Clientes não ganham acesso a snapshot, notificações internas ou ações administrativas.

Cadastro, login, recuperação, alterações de segurança, vínculo e alterações de agenda possuem limitação de tentativas. Os contadores de falhas são persistidos fora da transação que pode ser desfeita. Senha incorreta e conta inexistente recebem a mesma mensagem de login. Mutações exigem JSON e origem permitida, como no restante do sistema.

Editar o perfil não altera os contatos de reservas antigas de outros visitantes. Encerrar exige resolver agendamentos em aberto, revoga sessões e links dos atendimentos associados, remove os dados de acesso e anonimiza os contatos próprios. Registros operacionais e financeiros são preservados. Um cadastro operacional compartilhado com reservas não pertencentes à conta não é alterado silenciosamente; solicitações adicionais devem ser conferidas pela barbearia. O aviso de privacidade foi atualizado.

## Rotas

| Rota | Acesso |
| --- | --- |
| `GET /api/client/me` | Estado da sessão, sem dados de outras contas |
| `POST /api/client/register` | Cadastro e código pessoal de recuperação |
| `POST /api/client/login` | WhatsApp e senha |
| `POST /api/client/recover` | WhatsApp, código de recuperação e nova senha |
| `POST /api/client/logout` | Encerrar a sessão atual do cliente |
| `GET /api/client/dashboard` | Perfil e agendamentos próprios |
| `GET /api/client/slots` | Vagas para um agendamento próprio |
| `POST /api/client/appointment` | Remarcar ou cancelar agendamento próprio |
| `POST /api/client/claim` | Associar uma reserva mediante seu link pessoal |
| `POST /api/client/profile` | Editar perfil com senha atual |
| `POST /api/client/security` | Trocar senha, gerar código ou encerrar conta |
| `GET /api/client/export` | Exportar dados próprios |

## Capturas

As capturas posteriores usam contas e reservas reais contra o backend do ambiente de teste isolado. Não foram criadas contas fictícias no banco da operação para produzir as imagens.

| Tela | Desktop | Mobile |
| --- | --- | --- |
| Antes | [Abrir](screenshots/conta-before-desktop.png) | [Abrir](screenshots/conta-before-mobile.png) |
| Entrar | [Abrir](screenshots/conta-entrar-desktop.png) | [Abrir](screenshots/conta-entrar-mobile.png) |
| Cadastro | [Abrir](screenshots/conta-cadastro-desktop.png) | [Abrir](screenshots/conta-cadastro-mobile.png) |
| Código de recuperação | [Abrir](screenshots/conta-recuperacao-codigo-desktop.png) | [Abrir](screenshots/conta-recuperacao-codigo-mobile.png) |
| Próximo agendamento | [Abrir](screenshots/conta-proximo-desktop.png) | [Abrir](screenshots/conta-proximo-mobile.png) |
| Reserva preenchida | [Abrir](screenshots/conta-agendamento-preenchido-desktop.png) | [Abrir](screenshots/conta-agendamento-preenchido-mobile.png) |
| Remarcação | [Abrir](screenshots/conta-remarcar-desktop.png) | [Abrir](screenshots/conta-remarcar-mobile.png) |
| Histórico | [Abrir](screenshots/conta-historico-desktop.png) | [Abrir](screenshots/conta-historico-mobile.png) |
| Perfil | [Abrir](screenshots/conta-perfil-desktop.png) | [Abrir](screenshots/conta-perfil-mobile.png) |

As larguras verificadas são 320, 375, 390, 768 e 1440 px. A conferência incluiu contraste com axe, labels, foco de erros, leitura, ausência de transbordamento e conclusão das ações.

## Reprodução da validação

```powershell
npm run typecheck
npm test
npm run test:e2e
npm run build
```

`tests/client-accounts.test.ts` inclui 14 testes de conta, credenciais, recuperação, expiração, isolamento, idempotência, vínculo, cancelamento/remarcação, exclusão e rollback. `e2e/client-accounts.spec.ts` inclui sete jornadas de navegador cobrindo os fluxos completos e integração com o PH. A regressão também executa os testes anteriores do agendamento, agenda, financeiro e notificações.

O Playwright usa sua própria base de demonstração e servidor na porta 3110. O ambiente local foi reiniciado somente para aplicar a migração. Não houve deploy nem configuração de canal externo de mensagens.

Validação concluída em 15/11/2026: **77 testes internos e 51 testes de navegador passaram**, além de TypeScript e build de produção. Após os ajustes finais da interface, os **sete testes completos de Minha Conta foram repetidos e passaram**, renovando as capturas. A conferência adicional inclui erro amigável quando a área de transferência não está disponível e limpeza dos contatos temporários ao sair, para não reaparecerem no cadastro de outra pessoa.

Disponível localmente em `http://127.0.0.1:3000/cliente`. Nenhuma conta de exemplo foi inserida no banco da operação para a conferência local.
