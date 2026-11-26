# Validação desta entrega

Após a reformulação da experiência, a validação atual está em [VALIDACAO-UX.md](VALIDACAO-UX.md): 34 testes de domínio/integração e 16 testes de navegador aprovados. Os resultados abaixo registram a primeira entrega e foram ampliados pela suíte de UX.

Validação local em 14/11/2026, sem publicação e sem base externa.

| Verificação | Resultado |
| --- | --- |
| `npm run typecheck` | Aprovada, TypeScript estrito |
| `npm test` | 34 testes aprovados em 3 arquivos |
| `npm run test:e2e` | 8 testes aprovados no Chromium |
| `npm run build` | Build de produção concluído sem avisos de tracing |
| Instalação de dependências | Auditoria npm sem vulnerabilidades reportadas na instalação |

Os testes de domínio exercitam cliente, telefone, reserva, datas inválidas/passadas, folgas, pausa, duração composta, concorrência, sobreposição parcial e exclusão no banco, idempotência, cancelamento, remarcação, bloqueio e rollback, estados do atendimento, falta, preço histórico, links expirados/renovados, isolamento de visitante, lista de espera, desconto, pagamentos parciais, estornos, despesas, indicadores vazios/receitas/ticket, fidelidade, hash de senha, configurações, fechamento e ajuste auditado.

Os testes de imagem validam tipo real, excesso de bytes, rejeição de SVG, reprocessamento e remoção de EXIF. O teste de persistência fecha e reabre um banco de disco e reaplica migrations sem perder o registro. Essas pastas de teste ficam em `.data/test-persistence-*`, fora do controle de versão; podem ser removidas com o servidor parado depois de conferir seus nomes.

Os testes de navegador exercitam proteção de API e de origem, login demo, dashboard, cadastro e busca de cliente, navegação nas áreas administrativas, semana da agenda, reserva pública, link pessoal, histórico restrito, confirmação/início/conclusão, registro de pagamento e saldo atualizado. Também verificam Escape no modal, erro de rede sem falsa confirmação, upload e visualização privada com remoção de acesso.

As verificações responsivas cobrem 320, 375, 390 e 768 pixels sem transbordamento horizontal nas telas exercitadas. A revisão Axe não reportou violações nas telas de dashboard e seleção pública de serviços. Isso é uma verificação básica dessas telas, não uma certificação completa de acessibilidade do produto.

Evidências visuais: `docs/screenshots/dashboard-desktop.png`, `dashboard-mobile.png`, `agenda-semana.png`, `agendamento-mobile.png` e `reserva-confirmacao.png`. Elas contêm somente dados demonstrativos e de teste.

O banco usado foi PGlite com extensão `btree_gist` e a mesma migration de exclusão destinada ao PostgreSQL. O adaptador `pg`, Dockerfile, compose e procedimentos de backup foram preparados, mas não executados em um servidor PostgreSQL externo nem em hospedagem. iPhone/Safari, entrega de e-mail, WhatsApp oficial e pagamentos bancários não foram homologados nesta entrega.
