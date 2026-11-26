# Barbearia API (Java / Spring Boot)

Back-end em Java 25 (LTS) + Spring Boot 3 para o site **Fade / PH Barber**. Ele segue o modelo do site: mesmos caminhos
`/api/...`, mesmos formatos JSON (campos em `snake_case`, valores em centavos, datas ISO UTC), mesmas regras de negócio e
mesmas mensagens de erro em português (`{"error": "..."}`). **Nenhum arquivo do front-end foi alterado**; tudo está nesta pasta.

## Como rodar

```bash
# Teste rápido, sem MySQL (H2 em memória, admin admin@barbearia.local / trocar-esta-senha, catálogo de exemplo)
SPRING_PROFILES_ACTIVE=dev mvn spring-boot:run

# Produção: configure as variáveis de .env.example e rode
mvn -DskipTests package && java -jar target/barbearia-api-*.jar
```

O banco (MySQL) é criado/ajustado na primeira execução (`DDL_AUTO=update`). Na inicialização são criados, se faltarem:
configurações da barbearia, automações (desligadas), profissional `ph` e o primeiro administrador (`ADMIN_EMAIL`/`ADMIN_PASSWORD`).

## O que cada funcionalidade usa

| Funcionalidade | Endpoint / ação |
|---|---|
| 📅 Agendamentos | `POST /api/book`, `POST /api/action` → `appointment.confirm / start / complete / cancel / no_show / reschedule / notes / profile` |
| 👥 Clientes | `GET /api/customers`, `/customers/{id}` (ficha: histórico, preferências, frequência), `/customers/{id}/export.csv`; ações `customer`, `customer.update`, `customer.anonymize`, `growth.preferences` |
| 💰 Financeiro | ações `payment`, `payment.split`, `refund`, `expense`, `cash` (fechar caixa), `cash.adjust`; `GET /api/finance/summary` |
| 📊 Relatórios | `GET /api/reports/summary?from=&to=` (faturamento, serviços mais realizados, ticket médio, desempenho) e `/reports/export.csv` |
| ✂️ Serviços | `GET /api/catalog/services`; ações `service` (preço, duração, disponibilidade), `settings` |
| 💈 Barbeiros | `GET /api/catalog/professionals`, `/professionals/{id}/commissions`; ações `growth.professional`, `growth.hours` |
| 🎁 Fidelidade | `loyalty.redeem`, pacotes `growth.package / purchase / redeem / revoke-package` |
| 📲 Recuperar clientes | `GET /api/retention?days=` (com mensagem e link `wa.me`), `growth.contact`, `growth.recurrence` |
| 🔔 Lembretes e lista de espera | `POST /api/waitlist`, `GET/POST /api/offer`, rotina interna (1 min) ou `POST /api/cron`; ação `growth.automations`, `growth.retry-message` |
| 💳 Sinal online | `POST /api/deposit`, `POST /api/payments/webhook` (Mercado Pago) |
| 🔗 Link público + QR Code | `GET /api/share/link` (admin), `GET /api/share/qr.png` e `/qr.svg` (públicos) |
| ⚙️ Personalizar a barbearia | `GET /api/public` e `GET /api/catalog/settings`; ação `settings` (expediente, pausa, dias fechados, regras, informações) |

Também: `GET /api/slots`, `GET/POST /api/reservation` (gerenciar reserva por link), `GET /api/snapshot` (+ `/revision`),
`GET /api/growth`, `GET/POST /api/notifications`, `POST /api/login|logout`, `GET /api/me`.

## Segurança (igual ao site)
Sessão em cookie HttpOnly com JWT; checagem de `Origin` em requisições que alteram dados; limites de tentativas; agenda e
financeiro serializados por trava única; pagamentos/estornos/reservas com chave de idempotência; caixa fechado é imutável
(ajustes ficam em lançamento separado); anonimização de cliente (LGPD); tokens de link guardados só como hash.

## Estado dos testes e limites (leia)
- `mvn clean verify` compilou o código com `--release 25` e executou os **45 testes** com sucesso no ambiente de desenvolvimento.
  A CI também executa o build no JDK 25. Integrações reais com serviços externos ainda não foram testadas.
- **Mercado Pago, WhatsApp (relay/Twilio) e e-mail (SMTP) nunca foram testados contra os serviços reais.**
  O sinal online precisa de teste no ambiente sandbox do Mercado Pago antes de ir para produção.
- Fora do escopo: contas de cliente (`/api/client/*`), galeria de imagens e recuperação de senha.
