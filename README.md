# Fade

Marca atual: **Fade**, com o logo e o ícone fornecidos em `public/fade-logo.svg` e `public/fade-icone.svg`. A identidade foi aplicada ao painel, agendamento, conta do cliente, autenticação, e-mails, calendário e aplicativo instalado. A migration `010_fade_brand.sql` atualiza o nome comercial em bases existentes, preservando o nome dos profissionais e os dados operacionais.

A área **Gestão → Crescimento** reúne retorno de clientes, expediente semanal por profissional, agendamentos recorrentes, pacotes e créditos, equipe e comissões, lembretes e sinal online. A ficha do cliente inclui preferências de corte e referências; o histórico da Minha Conta permite agendar novamente. Veja [Crescimento e relacionamento](docs/EVOLUCAO.md) para funcionamento, limites e configuração dos provedores. Interface responsiva em preto, branco e azul, com temas claro/escuro.

A identidade atual em preto, branco e azul, os temas claro/escuro e as capturas de revisão estão em [Redesign Black & White + Blue](docs/REDESIGN-BLACK-WHITE-BLUE.md).

O novo login **PH Barbearia**, a integração Google com vínculo explícito e a recuperação de senha por e-mail estão em [Login e Google](docs/LOGIN-E-GOOGLE.md). Google e SMTP exigem credenciais privadas e ficam desabilitados na demonstração.

Login e cadastro agora compartilham um [painel deslizante](docs/AUTENTICACAO-SLIDING.md), com movimento horizontal no desktop, alternância compacta no celular e suporte a movimento reduzido. Os formulários usam os serviços reais de autenticação existentes.

Aplicação local de operação de barbearia: agendamento público, painel protegido, agenda, clientes e financeiro integrados. Não foi publicada.

A revisão atual está documentada em [Revisão de produto](docs/REVISAO-PRODUTO.md), com arquivos, capturas, resultados e limites.

O novo agendamento público está documentado em [Agendamento do cliente](docs/AGENDAMENTO-CLIENTE.md), com comparações antes/depois em desktop e mobile.

A [Central de notificações](docs/NOTIFICACOES.md) reúne eventos reais da agenda, leitura e arquivo pessoais, histórico de remarcações e atualização periódica, com capturas de desktop e mobile.

A [Minha Conta dos clientes](docs/MINHA-CONTA.md) oferece acesso por senha, recuperação pessoal, agendamentos associados à sessão e vínculo seguro de reservas anteriores, preservando o agendamento como visitante.

A experiência foi reorganizada em **Início, Agenda, Clientes e Gestão**. O Início concentra a operação diária; financeiro, caixa, despesas, serviços e relatórios ficam em Gestão. Reservas manuais usam um painel único, e concluir um atendimento abre imediatamente o recebimento, com a opção de receber depois. Veja a [revisão da experiência](docs/REFORMA-UX.md) e a [medição dos fluxos](docs/VALIDACAO-UX.md).

## Executar agora

Requisito: Node.js 24 LTS e npm. Nenhuma assinatura é necessária.

```powershell
npm ci
npm run dev
```

Abra **http://127.0.0.1:3000**. Em `/admin/login`, escolha **Explorar demonstração**. O agendamento público fica em `/agendar`.

Sem `DATABASE_URL`, o aplicativo cria PostgreSQL embarcado com PGlite em `.data/demo`. O seed contém **somente dados fictícios**, há identificação visual de demonstração e contatos externos ficam desativados. As alterações são persistidas e sobrevivem ao reinício. Use apenas **um processo** para o banco embarcado. Não execute `db:migrate` em paralelo com o servidor demo aberto.

Para reiniciar a demonstração do zero, pare o servidor e renomeie a pasta `.data/demo`; o próximo início cria uma nova. Não use registros reais no modo demo.

## O que está implementado

- Seleção de múltiplos serviços, horários calculados no servidor, dados de contato, revisão, gravação e confirmação com link pessoal e arquivo de calendário.
- Agenda diária proporcional à duração, semana, mês e lista; reserva manual por origem, confirmação, início, conclusão, cancelamento, falta, observações e remarcação.
- Pausa diária, dias fechados recorrentes, bloqueios por período e férias por intervalo de datas. Conflitos com reservas existentes são rejeitados.
- Transações, serialização de operações por profissional único, exclusão GiST de intervalos no PostgreSQL e idempotência de reservas, pagamentos e estornos.
- Dashboard calculado a partir do banco, próximo atendimento, receitas, ticket, serviços mais realizados, capacidade disponível e encaixes não sobrepostos.
- Cadastro, pesquisa, filtros e histórico administrativo dos clientes; edição, exportação CSV individual e preferências de contato.
- Serviços editáveis, valores em centavos, snapshot do contrato, preços históricos preservados e descontos auditados.
- Pagamentos manuais totais ou parciais, estornos totais ou parciais, despesas por data e método, relatórios por período, CSV e impressão para PDF.
- Fechamento de caixa imutável com abertura, sangria, esperado, contado, diferença e justificativa. Ajustes posteriores são registros separados e auditados, sem sobrescrever o fechamento.
- Metas de receita configuráveis; fidelidade por cortes concluídos elegíveis, pontuação única e resgate auditado.
- Lista de espera com consentimento, consulta de horários compatíveis e registro de contato manual; central de eventos internos.
- QR code gerado localmente para a URL real da aplicação.
- Acervo de imagens privado: upload autenticado, limite de bytes/pixels, decodificação e reprocessamento para WebP, remoção de metadados e controle de acesso para visualização.
- Senhas com scrypt, sessões opacas com hash no banco, cookie HttpOnly/SameSite, validade de 12 h, autorização no servidor, validação Zod, SQL parametrizado, limite de tentativas e verificação de origem.
- Links de reserva imprevisíveis, expiráveis e renováveis pelo PH, com revogação imediata do link anterior.
- Manifest, ícones PNG/SVG, service worker com página offline e navegação responsiva. Nenhuma operação financeira ou de reserva é confirmada offline.

## Operação real com PostgreSQL

Copie `.env.example` para `.env.local`, configure `DATABASE_URL` e mantenha `APP_URL` exatamente igual à origem usada no navegador. O modo real **não recebe seed, não tem login demo e começa com zero clientes e zero serviços**.

Exemplo de URL (substitua a senha por um segredo próprio, com caracteres codificados na URL):

```dotenv
DATABASE_URL=postgresql://phbarber:SENHA_FORTE@127.0.0.1:5432/phbarber
APP_URL=http://127.0.0.1:3000
DATABASE_SSL=false
```

Se tiver Docker, `compose.yaml` oferece PostgreSQL 17 local. Defina `POSTGRES_PASSWORD` em `.env` antes de `docker compose up -d`. O banco só expõe a porta para loopback. Em produção, configure TLS conforme o provedor (`DATABASE_SSL=true` valida o certificado).

```powershell
npm run db:migrate
npm run admin:create
npm run dev
```

`admin:create` solicita nome, e-mail e senha com pelo menos 12 caracteres, com entrada oculta. Não há credencial administrativa padrão. Usuários adicionais exigem execução autorizada do mesmo procedimento. A recuperação por e-mail pode ser ativada com SMTP; sem essa configuração, permanece o procedimento assistido em [Operação](docs/OPERACAO.md). Consulte também [Login e Google](docs/LOGIN-E-GOOGLE.md).

As migrations são aplicadas de modo idempotente na inicialização. No PostgreSQL externo, um advisory lock serializa a aplicação de cada migration. Para ambientes maiores, execute a migração em uma etapa de release com credencial própria e remova privilégios de DDL da aplicação após adaptar a inicialização.

## Verificação

```powershell
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Os testes de domínio usam PostgreSQL embarcado real, incluindo a extensão `btree_gist`. A suíte E2E inicia automaticamente um servidor próprio na porta 3110 e um banco demonstrativo novo por execução. Ela recusa executar em banco de produção. `PLAYWRIGHT_BASE_URL` permite usar explicitamente outro servidor demo preparado. Os testes criam apenas registros fictícios. Evidências visuais ficam em `docs/screenshots/`.

O adaptador `pg` para PostgreSQL externo foi implementado, mas o teste desta entrega foi realizado com PGlite, pois este computador não dispõe de PostgreSQL ou Docker. Teste o ambiente PostgreSQL escolhido antes de receber dados reais.

## Produção e limites explícitos

Veja [Deploy e backup](docs/INFRAESTRUTURA.md), [Operação](docs/OPERACAO.md) e [Arquitetura e cálculos](docs/ARQUITETURA.md).

- Lembretes e vagas usam fila persistida e processamento agendado, com SMTP/Twilio ou adaptador de WhatsApp. Sinal usa Mercado Pago com webhook assinado. Ativação exige credenciais, templates e configuração do servidor; nenhum envio ou pagamento externo ocorre na demonstração. Pagamentos manuais continuam disponíveis. Veja [Crescimento](docs/EVOLUCAO.md).
- A área de visitante gerencia **somente a reserva do link**. Novos clientes usam `/cliente/cadastro` com quatro campos e confirmação real de e-mail antes de criar conta/sessão, ou Google quando configurado. Usuários existentes mantêm WhatsApp/e-mail + senha e seus códigos pessoais de recuperação. O telefone informado não comprova titularidade. Não há associação automática de contas ou de reservas anteriores por coincidência de contato. Veja [Cadastro de clientes](docs/CADASTRO-CLIENTES.md).
- Fidelidade vale a partir da ativação; não concede pontos retroativos. Pacotes pré-pagos têm créditos, validade e recebimento na venda; são separados do programa de fidelidade.
- O programa de metas implementa receita mensal. Metas de aquisição/ocupação não estão ativadas. Profissionais têm agendas independentes e comissão percentual preservada na reserva, com estimativa mensal. Não há pagamento automático de comissões nem acesso próprio de funcionário ao painel.
- Recorrências de clientes e expediente semanal por profissional estão disponíveis em Agenda inteligente. Não há arrastar e soltar, recorrência automática de despesas, anexos de comprovantes ou feriados importados. Use bloqueios para exceções e cadastre despesas manualmente.
- O acervo é privado, não uma galeria pública. Logo e tema são definidos no código; dados operacionais, serviços, preços e expediente são editáveis no painel.
- Relatórios fornecem recebimentos diários, serviços realizados, cancelamentos, faltas, descontos e resultado operacional por período. A área Equipe oferece estimativa mensal de comissões. Relatórios contábeis, aquisição por coorte e análises históricas avançadas não são oferecidos como prontos.
- O snapshot administrativo consulta o histórico completo, mas só é recarregado automaticamente quando a consulta leve de revisão detecta mudança. Abas ocultas suspendem essa consulta. Paginação por tela e agregações incrementais ainda devem preceder uso de alto volume. A auditoria administrativa exibe os 200 eventos mais recentes. A central de notificações pagina os registros de 20 em 20, preservando os demais no banco.
- PGlite é destinado à demonstração local, com processo único. Produção requer PostgreSQL, HTTPS, armazenamento persistente para uploads, backup externo e verificação no ambiente de hospedagem.
- A PWA fornece instalação e estado offline; não sincroniza alterações offline. Compatibilidade de instalação depende do navegador. A revisão de acessibilidade automatizada cobre as telas principais e não substitui auditoria completa com tecnologias assistivas.
- O aviso de privacidade descreve o comportamento da aplicação; o responsável pela barbearia deve preencher seus canais, avaliar a política de retenção e executar solicitações conforme sua operação. Não existe automação de exclusão por prazo.

Esta entrega não deve ser apresentada como homologação de todas as funcionalidades futuras do documento mestre. Os recursos acima descritos como implementados podem ser executados e verificados localmente.

A reformulação visual urbana e suas capturas comparativas estão em [Reforma visual](docs/REFORMA-VISUAL.md).

A organização atual e os comparativos por tela estão em [Reforma definitiva de UX/UI](docs/REFORMA-DEFINITIVA.md).
