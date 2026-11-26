# PH Barbearia — Login, Google e recuperação de acesso

## Entrega

O cadastro de clientes foi ampliado com confirmação real de e-mail e retomada de reserva. Consulte [Cadastro de clientes](CADASTRO-CLIENTES.md) para o fluxo atual, a migração 008 e as configurações de ativação. Os números de testes abaixo registram a entrega anterior do login.

O login administrativo foi redesenhado com identidade **PH Barbearia**: painel escuro de marca no desktop, formulário claro, logo em destaque, azul nas ações e composição própria para celular. Os indicadores de criação de senha foram retirados do login. Há exibir/ocultar senha, autofill, validação, foco, carregamento, recuperação de acesso e demonstração secundária.

A autenticação por senha e as tabelas de usuários existentes foram preservadas. Google foi integrado com **openid-client**, sem substituir as sessões atuais ou conceder cargos por e-mail. A recuperação por e-mail usa **Nodemailer** e SMTP com TLS.

**Estado neste ambiente:** não foram fornecidas credenciais Google nem SMTP. Os dois serviços permanecem desativados e identificados como pendentes na interface. O código dos fluxos está implementado; login com uma conta Google real e entrega em uma caixa de e-mail real ainda precisam ser verificados com as credenciais do ambiente escolhido. Nenhuma credencial foi inventada e nenhum usuário existente foi apagado.

## Arquitetura e permissões

- O login administrativo continua em `POST /api/login`, com sessão opaca `ph_session`, hash do token no banco e autorização por cargo no servidor.
- O cliente mantém `ph_client_session`, com senha/WhatsApp e opção de e-mail. E-mails ambíguos entre contas não selecionam uma conta arbitrária. O acesso anterior por WhatsApp e código pessoal de recuperação foi mantido.
- `POST /api/auth/google/start` inicia a autorização. O callback único é `GET /api/auth/google/callback`.
- O código é trocado pela biblioteca com **PKCE S256, state e nonce**. A assinatura do ID token, issuer, audience e expiração são validados pela biblioteca; o e-mail precisa ser verificado pelo Google.
- A identidade externa é identificada por **`sub`**, com vínculo separado para administrador e cliente. O e-mail é informativo e não cria uma autorização administrativa.
- Uma conta Google sem vínculo administrativo é recusada. Nenhum administrador é cadastrado automaticamente por OAuth.
- Para vincular, o usuário já autenticado confirma a senha atual e autentica com Google. A tentativa fica vinculada à sessão e ao navegador de origem. Encerrar/expirar a sessão durante o vínculo invalida a operação.
- Novo cliente Google recebe apenas uma conta de cliente e completa o WhatsApp antes de reservar. Não são criados senha fictícia nem vínculos de reservas antigas por coincidência de telefone/e-mail.
- O cliente que entrar primeiro com Google pode criar uma senha em **Perfil → Contas conectadas**, com autenticação Google recente, e guardar um código pessoal de recuperação.
- Logout encerra a sessão da aplicação correspondente. Não encerra a sessão geral da conta Google no navegador.

## Google Cloud — configuração

Use ambientes separados para desenvolvimento/homologação e produção. Não conecte usuários reais à demonstração pública.

1. Configure um banco PostgreSQL para o ambiente de homologação e defina `DATABASE_URL`. A demonstração PGlite deixa OAuth e e-mails externos desabilitados.
2. No projeto Google Cloud/Google Auth Platform, configure a tela de consentimento com o nome **PH Barbearia**, contato e domínio da aplicação. Cadastre as contas de teste quando o aplicativo estiver em modo de teste.
3. Crie um cliente OAuth do tipo **Aplicativo da Web**.
4. Para desenvolvimento, usando o endereço padrão deste projeto, registre a origem `http://127.0.0.1:3000` e o redirecionamento **`http://127.0.0.1:3000/api/auth/google/callback`**.
5. Para produção, registre a origem HTTPS real e **`https://SEU-DOMINIO/api/auth/google/callback`**, substituindo o domínio. Não use curingas. Se usar outra porta/origem local, o cadastro e `APP_URL` devem corresponder exatamente.
6. Configure os valores privados no ambiente do servidor:

```dotenv
APP_URL=http://127.0.0.1:3000
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```

Os valores ficam em `.env.local` no desenvolvimento ou no mecanismo de segredos da hospedagem. Não use `NEXT_PUBLIC_`, não coloque credenciais no frontend e não envie o arquivo de segredos para o repositório. Em produção, `APP_URL` precisa usar HTTPS.

### Primeiro acesso administrativo com Google

1. Reinicie a aplicação depois de configurar o ambiente.
2. Entre com o e-mail e a senha do administrador existente.
3. Abra **Configurações → Contas conectadas**.
4. Confirme a senha atual, clique em **Vincular conta Google** e selecione sua conta Google.
5. Confira o vínculo apresentado nas configurações. Saia do painel.
6. Na tela de login, use **Continuar com Google**. O retorno deve ser `/admin`.
7. Teste também uma conta Google sem vínculo: ela deve receber a mensagem de acesso não autorizado.

### Primeiro acesso do cliente com Google

Em `/cliente`, escolha **Continuar com Google**. Um cliente novo completa somente o WhatsApp adicional e segue para a própria área de reservas. Uma conta local existente com o mesmo e-mail precisa primeiro entrar pelo acesso original e vincular o Google em **Perfil → Contas conectadas**. A associação não é feita automaticamente pelo e-mail.

## Recuperação de senha

Configure SMTP no servidor:

```dotenv
SMTP_URL=
MAIL_FROM=
```

`SMTP_URL` aceita `smtp://` com STARTTLS, normalmente na porta 587, ou `smtps://`, normalmente na 465. Codifique caracteres especiais do usuário/senha na URL. `MAIL_FROM` deve ser um remetente autorizado pelo serviço escolhido. A implementação exige TLS e não desabilita a validação de certificados.

O administrador usa **Esqueceu sua senha?** em `/admin/login`. O cliente pode escolher a recuperação por e-mail em `/cliente/recuperar-email`; a recuperação por código pessoal em `/cliente/recuperar` continua disponível.

O pedido retorna uma mensagem genérica, independente de a conta existir. O token é aleatório, fica armazenado somente com hash, expira em 15 minutos e só pode ser usado uma vez. O link é construído a partir de `APP_URL`, sem aceitar destinos informados pelo visitante. A redefinição revoga as sessões do titular. Para clientes, também substitui o código pessoal de recuperação, exibindo o novo código para ser guardado.

O envio SMTP ocorre depois da resposta com `after()` do Next.js para que a latência do servidor de e-mail não diferencie a resposta pública. Falhas de entrega invalidam o token e registram apenas `AUTH_RECOVERY_DELIVERY_FAILED`, sem destinatário, senha ou link. Não há fila durável de e-mail: se o processo for interrompido antes da entrega, o usuário deve pedir um novo link. As tentativas são limitadas.

## Sessões e migração

```dotenv
AUTH_SESSION_HOURS=12
AUTH_SESSION_MAX_HOURS=24
CLIENT_SESSION_DAYS=7
CLIENT_SESSION_MAX_DAYS=30
```

A primeira duração é a janela de atividade; a segunda é o limite absoluto daquela sessão. A aplicação tenta renovar sessões em abas visíveis a cada 15 minutos, sem ultrapassar esse limite. Uma sessão expirada não é recriada por renovação. Login emite um token novo. Cookies são HttpOnly, SameSite=Lax, com Secure em produção.

A migration **007_authentication.sql** adiciona vínculos Google, tentativas OAuth e recuperação por token. Preserva usuários, hashes e sessões existentes. As sessões anteriores conservam sua expiração original; as novas usam a política configurada. A coluna de senha de cliente passa a aceitar NULL para contas criadas com Google, sem alterar os hashes das contas existentes.

Faça backup antes de aplicar uma nova versão em produção. Na demonstração, pare o servidor antes de executar migrations por outro processo; a inicialização já aplica migrations idempotentes.

## Validação e limites

Resultados executados em 16/11/2026:

| Verificação | Resultado |
|---|---|
| TypeScript | Aprovado |
| Build de produção | Aprovado |
| Testes de domínio e protocolo | **100/100**, em 11 arquivos |
| Regressão E2E completa | **60/60** aprovados |
| Formatação dos arquivos novos de autenticação | Prettier aprovado |
| Layout e acessibilidade do login | Desktop 1440 px, celular 390 px e 320 px; também viewport 390 × 500 para espaço reduzido |
| Google real / SMTP real | Pendentes de credenciais; não testados com serviços externos reais |

Os testes de persistência e domínio foram executados com PGlite. A conexão desta entrega com PostgreSQL externo não foi homologada neste ambiente.

Capturas finais: [desktop](screenshots/auth/login-desktop.png), [celular](screenshots/auth/login-mobile.png) e [recuperação pendente de configuração](screenshots/auth/recuperacao-pendente-mobile.png).

- Testes de domínio exercitam login por senha/e-mail, recuperação, expiração, revogação, permissões, vínculo explícito e rejeição de vínculo por e-mail.
- Testes de protocolo executam **a biblioteca OIDC real**, com respostas de um provedor de teste e JWTs RSA assinados por chaves de teste. Verificam PKCE, state, nonce, audience, expiração, assinatura adulterada e e-mail não verificado. Não constituem um login real no Google.
- E2E exercita login administrativo por senha real, senha incorreta, e-mail ausente, logout, renovação, sessão expirada, cliente sem permissão administrativa, recuperação por link de uso único, falha de rede, mobile e acessibilidade.
- As fixtures administrativas e Google de E2E são criadas somente por `scripts/e2e-server.ts` em uma base local `.data/e2e-*` isolada, antes de iniciar o servidor. O script recusa `DATABASE_URL`, caminhos fora dessa área e origens não locais. Não existe endpoint de teste ou senha administrativa padrão na aplicação.
- Fotos/capturas em [`screenshots/auth/`](screenshots/auth/). A recuperação de e-mail permanece pendente de teste com SMTP real e OAuth permanece pendente de teste com Google real, porque as credenciais não estão disponíveis.

## Referências oficiais

- [Google — OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
- [Google — Identidade visual do botão](https://developers.google.com/identity/branding-guidelines)
- [openid-client — documentação e exemplos](https://github.com/panva/openid-client)

## Arquivos principais

[Login](../src/components/login.tsx), [layout](../src/components/auth-layout.tsx), [estilos](../src/components/auth.module.css), [rotas de autenticação](../src/app/api/auth/%5B...action%5D/route.ts), [Google](../src/lib/google-auth.ts), [recuperação](../src/lib/password-recovery.ts), [sessões](../src/lib/session-policy.ts), [migration](../migrations/007_authentication.sql), [testes de autenticação](../tests/authentication.test.ts) e [testes OIDC](../tests/google-protocol.test.ts).
