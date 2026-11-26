# Agendamento público — PH BARBER

Escopo: `/agendar`. O dashboard administrativo, suas folhas de estilo, APIs, banco e regras financeiras não foram alterados.

## Organização da experiência

O fluxo mantém quatro etapas: serviços → horário → contato → revisão. A confirmação só aparece depois da resposta da API. Quando a barbearia exige aprovação, o comprovante informa **Reserva recebida! — Aguardando confirmação**. A confirmação automática informa **Horário reservado!**.

A lista substitui os cards repetidos e mantém nome, duração, valor, descrição real e seleção múltipla. O resumo acompanha as escolhas em uma lateral no desktop e em uma barra compacta no celular. A seleção de datas combina semanas navegáveis e calendário mensal secundário, com limites de datas e disponibilidade consultados no backend. Os grupos Manhã/Tarde/Noite contêm exclusivamente os horários retornados pela API no fuso configurado da barbearia.

O contato usa máscara de telefone, validação compartilhada com o servidor, erros associados aos campos e foco no primeiro erro. E-mail e comunicação promocional continuam opcionais; a comunicação promocional começa desmarcada. Voltar preserva serviço, data, horário e contato. Alterar serviços ou data invalida a escolha de horário anterior.

A confirmação mantém o identificador idempotente e uma trava de envio no cliente. Um conflito devolve a pessoa aos horários com uma mensagem e uma nova consulta, preservando o contato. Reabrir o comprovante exige verificar o token no backend; um objeto salvo no navegador não basta para apresentar sucesso.

O cabeçalho e o título da página usam PH BARBER. As cores, os componentes e as transições públicas estão em um CSS Module próprio. A animação de entrada mantém contraste legível e respeita movimento reduzido. A barra entra no fluxo do formulário durante a edição no celular; o viewport permite redimensionamento pelo teclado nos navegadores compatíveis.

## Evidências visuais

Referência anterior: capturas da implementação existente, feitas antes da alteração do agendamento. Capturas de teste usam exclusivamente uma base de demonstração isolada.

| Etapa | Desktop | Mobile |
| --- | --- | --- |
| Serviços antes | [Abrir](screenshots/cliente-before-servicos-desktop.png) | [Abrir](screenshots/cliente-before-servicos-mobile.png) |
| Horários antes | [Abrir](screenshots/cliente-before-horarios-desktop.png) | [Abrir](screenshots/cliente-before-horarios-mobile.png) |
| Serviços depois | [Abrir](screenshots/cliente-after-servicos-desktop.png) | [Abrir](screenshots/cliente-after-servicos-mobile.png) |
| Calendário mensal | [Abrir](screenshots/cliente-after-calendario-desktop.png) | [Abrir](screenshots/cliente-after-calendario-mobile.png) |
| Horários depois | [Abrir](screenshots/cliente-after-horarios-desktop.png) | [Abrir](screenshots/cliente-after-horarios-mobile.png) |
| Dados | [Abrir](screenshots/cliente-after-dados-desktop.png) | [Abrir](screenshots/cliente-after-dados-mobile.png) |
| Revisão | [Abrir](screenshots/cliente-after-revisao-desktop.png) | [Abrir](screenshots/cliente-after-revisao-mobile.png) |
| Comprovante pendente | [Abrir](screenshots/cliente-after-sucesso-desktop.png) | [Abrir](screenshots/cliente-after-sucesso-mobile.png) |

Comparação administrativa: [antes](screenshots/cliente-admin-preservado-before.png) e [depois](screenshots/cliente-admin-preservado-after.png), na mesma base, viewport e configuração de movimento reduzido. Os pixels decodificados das duas capturas de Clientes são idênticos.

A revisão visual conferiu hierarquia, alinhamento, contraste, densidade, seleção e distribuição do resumo em cada etapa. Na nova tela de serviços, o cliente vê a lista sem o contêiner externo, o cabeçalho repetido e a navegação de etapas volumosa anteriores. Horários de dias diferentes são agrupados por período; a faixa de dias identifica semanas que atravessam meses.

## Validação funcional

`tests/public-booking-model.test.ts` cobre telefone brasileiro, DDD inválido, preservação de entrada inválida longa, horários reais no fuso da barbearia, meses bissextos e viradas de semana/ano.

`e2e/public-booking.spec.ts` cobre seleção múltipla e totais, navegação semanal/mensal, erros e foco, marketing desmarcado, retorno com dados preservados, duplo clique sem duplicação, persistência e restauração da confirmação, duas pessoas disputando o mesmo horário, recuperação do conflito, larguras 320/375/390/768/1440, ausência de transbordamento da página, acesso ao botão durante edição, acessibilidade com axe, confirmação automática persistida, exportação de calendário e cópia do comprovante.

A suíte existente também valida falha de conexão, integração da reserva pública com a Agenda sem recarregar, atendimento, pagamento, despesas, estornos e proteção das APIs. Os testes antigos foram adaptados aos novos rótulos e para selecionar atendimentos existentes sem presumir expediente no domingo. Nenhum ajuste de produção foi feito para contornar testes.

Durante a validação foi corrigido um avanço duplo ao retornar aos horários com contato já preenchido: os botões visíveis agora têm tipo estável, separado do envio do formulário por Enter.

Comandos de reprodução:

```powershell
npm run typecheck
npm test
npm run test:e2e
npm run build
```

A suíte E2E abre um servidor na porta 3110 e usa seu próprio diretório de dados. Não aponte testes de escrita para a operação real. As verificações de teclado foram feitas em Chromium com viewports emulados; a abertura do teclado físico de iOS/Android requer conferência no aparelho. Nenhum deploy foi realizado.

Resultado da validação em 15/11/2026: **53 testes de domínio/integração passaram, 38 testes E2E passaram, TypeScript e build de produção passaram**. Depois do ajuste final de espaçamento dos horários e da identificação de hoje, os **5 testes específicos do agendamento foram repetidos e passaram**, atualizando as capturas. O ambiente local continua disponível em `http://127.0.0.1:3000/agendar`.
