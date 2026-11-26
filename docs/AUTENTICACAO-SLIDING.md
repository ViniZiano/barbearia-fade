# Login e cadastro com painel deslizante

`src/components/auth-switch.tsx` integra os formulários reais de login e cadastro numa composição com painel animado. O anexo recebido descrevia o comportamento de `auth-switch.tsx`, mas não continha o arquivo de referência; a implementação segue a especificação de movimento, com identidade própria da PH Barbearia.

O desktop utiliza um círculo preto recortado pelo contêiner, painel de marca e formulários que deslizam em sentidos opostos. A transição principal dura 600 ms e utiliza transform e opacity. O formulário anterior desaparece antes da entrada do seguinte. No mobile, o círculo e o painel lateral ficam ocultos; a alternância usa deslocamento curto e botões próprios. Os dois formulários compartilham a mesma área de grid para manter a altura estável durante a troca.

O formulário inativo usa `aria-hidden`, `inert` e `pointer-events: none`. Durante o movimento, ambos ficam inertes; após a transição, o título ativo recebe foco e pode voltar à área visível se o usuário estava no final da página. Cliques repetidos são bloqueados imediatamente por referências, sem depender do próximo render do React. Um envio pendente também impede alternância. Navegação voltar/avançar restaura o estado correspondente à URL. `prefers-reduced-motion` elimina as transições; ativá-lo durante o movimento também conclui a troca sem esperar o timer.

As rotas permanecem `/admin/login`, `/cliente` e `/cliente/cadastro`. No acesso administrativo, o login continua utilizando `/api/login` e OAuth com audiência administrativa. Escolher **Criar conta** inicia exclusivamente um cadastro de cliente; voltar dele leva ao login do cliente, sem tentar autenticar o cliente no painel do PH. O rodapé permite voltar ao acesso administrativo separado. O login de cliente utiliza `/api/client/login`, começa com e-mail e mantém a alternativa de WhatsApp para usuários existentes.

O cadastro reaproveita os quatro campos e a confirmação real por e-mail já implementados. Google reaproveita a integração real existente, com WhatsApp solicitado após o acesso apenas quando ausente. Recuperação, sessões, permissões, mensagens de erro e de confirmação e retomada de reservas continuam nos serviços existentes. Não há migração nova, alteração dos usuários existentes, rota fictícia de login ou bibliotecas adicionais.

Os estilos ficam isolados em `auth-switch.module.css`, junto dos estilos compartilhados de autenticação. As páginas fornecem somente os indicadores públicos de configuração ao navegador, evitando alteração de altura quando a disponibilidade de Google ou e-mail é conhecida. Segredos permanecem no backend. O nome público também foi ajustado nos metadados e manifesto para **PH Barbearia**.

## Verificação

TypeScript e build de produção aprovados. Os 23 testes de autenticação/cliente passaram; os cinco cenários específicos da animação passaram duas vezes seguidas (10 execuções), incluindo a transferência de foco após o commit que retira `inert`. Na verificação geral, os outros 62 cenários também passaram. OAuth externo e SMTP real não foram executados, pois as credenciais continuam ausentes.

Os testes específicos cobrem ida e volta com animação, ausência de recarga, preenchimento preservado, cliques repetidos, histórico do navegador, formulário inativo inacessível, foco, teclado, envio pendente, erro de servidor, movimento reduzido e telas de 320 a 1440 pixels. Há checagens adicionais de contraste e transbordamento em 901, 1024 e 1920 pixels. Uma viewport de 390 × 500 representa o espaço reduzido pelo teclado; não substitui uma verificação em dispositivo físico.

Os testes existentes de autenticação continuam cobrindo login real com fixtures isoladas, confirmação de e-mail com token real preparado no banco de teste, recuperação, separação de permissões, Google com identidade preparada como fixture e reservas reais associadas à conta. Google externo e entrega de e-mail real continuam pendentes das credenciais do ambiente, conforme [Cadastro de clientes](CADASTRO-CLIENTES.md). Nenhum teste transforma os serviços indisponíveis em autenticação simulada no aplicativo.

Capturas: `docs/screenshots/auth/sliding-login-desktop.png`, `sliding-signup-desktop.png`, `sliding-mid-transition.png` e `sliding-signup-390-844.png`.
