# Cadastro de clientes

A tela `/cliente/cadastro` tem nome, e-mail obrigatório, WhatsApp com DDD e senha com opção de mostrar. O link **Criar conta** aparece no acesso do cliente e no login administrativo, sem abrir cadastro de administradores. O cliente pode continuar usando Google quando configurado.

O cadastro por senha exige confirmação real de e-mail. `POST /api/client/register` valida os quatro campos e registra apenas um pedido temporário em `client_signups`. A senha usa scrypt com salt aleatório; o token fica somente como hash SHA-256. A resposta não revela token, senha, sessão ou existência de conta.

Um e-mail com link de uso único, válido por 30 minutos, abre `/cliente/verificar`. Abrir o link não consome o token: o cliente confirma pelo botão, evitando que scanners de e-mail criem a conta. `POST /api/client/verify` consome o pedido e cria conta e sessão HttpOnly na mesma transação. O navegador segue para `/cliente`. Duas confirmações concorrentes não geram duas contas. O cadastro não cria atendimento, pagamento ou reserva.

Os usuários existentes permanecem intactos e continuam com seus acessos. `email_verified_at` fica vazio para contatos antigos sem prova de titularidade. A identificação autenticada pelo Google pode preencher esse campo para contas novas. Alterar o e-mail do perfil remove a marca de verificação; não é permitido escolher o e-mail de outro cliente ativo. Um WhatsApp digitado continua sem verificação de posse.

Proteções: validação no backend, conferência de origem, limite de corpo, honeypot, limites globais e por e-mail/telefone antes do hash de senha, expiração e hash dos tokens, respostas genéricas e revalidação de contatos sob transação. O pedido não reserva um e-mail ou telefone em definitivo antes da confirmação. Repetir o pedido não invalida um link anterior válido. A confirmação respeita contas criadas por Google ou por outra confirmação enquanto o pedido aguardava.

O OAuth existente valida assinatura, issuer, audience, state, nonce e PKCE, exige e-mail verificado e vincula pelo identificador do Google. Se já existir uma conta local com o mesmo e-mail, é necessário entrar nela e vincular Google no perfil; não há união automática por contato. Um cliente Google sem WhatsApp informa apenas esse campo, sem precisar criar senha. Nenhum fluxo público concede acesso administrativo.

Se o cliente começar o cadastro durante a reserva, a ação **Criar conta e manter este horário** guarda somente serviços, data, horário e chave de idempotência no navegador por uma hora. O painel oferece **Retomar meu agendamento**. A retomada consulta serviços ativos, prazo e disponibilidade atual; um horário ocupado exige nova escolha. A confirmação continua explícita e o backend verifica a disponibilidade dentro da transação. A mesma chave evita repetir uma reserva após uma tentativa de confirmação. O rascunho vale no mesmo navegador/origem; o link de e-mail pode abrir outra aba. Se o link for aberto em outro dispositivo, a seleção permanece no navegador original.

Reservas antigas nunca são vinculadas pelo telefone ou e-mail. Uma reserva já concluída pode ser adicionada com autorização explícita e o link pessoal válido daquela reserva, apresentado no cadastro ou posteriormente no painel. A associação não cria outra reserva. Reservas novas feitas com sessão de cliente ficam associadas à conta, entram na agenda e geram a notificação administrativa pelo fluxo existente.

Para recuperação, o acesso oferece **Esqueci minha senha**, usando e-mail. Os códigos pessoais dos usuários anteriores continuam disponíveis em **Tenho um código de recuperação**.

## Ativação

Configure no ambiente privado:

- `DATABASE_URL`: banco PostgreSQL real, fora da demonstração pública.
- `APP_URL`: origem correta; HTTPS em produção.
- `SMTP_URL` e `MAIL_FROM`: envio real de confirmação e recuperação. Use SMTPS ou STARTTLS com certificado válido.
- `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`: OAuth real. Callback: `/api/auth/google/callback` na origem configurada.

O ambiente local atual não possui essas credenciais. Google e cadastro por e-mail exibem a indisponibilidade e não simulam autenticação nem confirmação. O envio usa o transportador SMTP já empregado na recuperação; `after` executa a entrega após a resposta. Falha de envio invalida o token daquele pedido e registra um código de erro sem dados pessoais. Para tolerar reinícios durante o envio em operação de maior volume, substitua o despacho por uma fila durável.

A migração `008_client_signup.sql` é aditiva e executada na inicialização do banco, sem apagar ou recriar usuários. Reinicie o processo após atualizar o projeto para aplicá-la à conexão persistente.

## Verificação

Resultado local: **109 testes de domínio/protocolo e 62 testes de navegador aprovados**, além de TypeScript e build de produção. A tela local `/cliente/cadastro` e os endpoints de configuração/sessão responderam HTTP 200 após reiniciar o servidor e aplicar a migração.

Testes de domínio cobrem campos inválidos, honeypot, ausência de SMTP, armazenamento de hashes, confirmação, expiração, uso único, concorrência, duplicidade, rate limiting, falha de entrega, recuperação, preservação de reservas e associação autorizada pelo link pessoal. O emissor de e-mail é injetado somente nos testes de domínio para examinar o link, sem acrescentar rota de testes ao aplicativo.

Os testes de navegador usam um banco isolado. Exercitam a configuração indisponível, um pedido de confirmação preparado no banco de teste, a sessão real, Google com identidade preparada como fixture, permissões, mobile, acessibilidade, reserva real, idempotência, agenda, notificação e horário ocupado durante o cadastro. Fixtures de usuários antigos são preparadas antes de iniciar Next; não há rota de autenticação especial. OAuth externo e entrega em uma caixa de e-mail real precisam ser validados no ambiente com credenciais.
