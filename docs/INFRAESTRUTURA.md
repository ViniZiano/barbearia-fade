# Deploy, backup e recuperação

## Publicação

Nenhum recurso externo foi criado e a aplicação não foi publicada. O Dockerfile está preparado para um servidor Node.js com conexão a PostgreSQL; não há configuração de hospedagem específica contratada.

1. Provisione PostgreSQL 17 ou compatível com `btree_gist`. Separe bases e credenciais de desenvolvimento, homologação e produção.
2. Configure `DATABASE_URL`, `APP_URL=https://seu-dominio-configurado`, `DATABASE_SSL` e `UPLOAD_DIR` pelo mecanismo de segredos da hospedagem. Não copie `.env.local` para a imagem.
3. Instale dependências, execute migrations e crie o primeiro administrador por um terminal autorizado. O banco real começa vazio. Cadastre os serviços, preços e expediente.
4. Execute `npm run build` e `npm start`. O script padrão escuta em loopback; em contêiner ou hospedagem use `node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3000` (o Dockerfile já usa 0.0.0.0).
5. Coloque HTTPS no proxy, proteja cabeçalhos de host, limite uploads a 6 MB, aplique limites de tráfego e remova credenciais de URLs e logs. Restrinja acesso ao banco por rede.
6. Monte `UPLOAD_DIR` em disco/volume persistente privado com backup. Várias instâncias exigem armazenamento compartilhado ou adaptação para object storage. O sistema não usa disco efêmero de hospedagem como garantia de retenção.
7. Teste no ambiente escolhido: duas reservas simultâneas, sobreposição parcial, sessão, cookie HTTPS, upload, pagamento, caixa e restauração. O adaptador externo ainda precisa dessa homologação.

Em `NODE_ENV=production`, ausência de `DATABASE_URL` é erro. `ALLOW_DEMO=true` permite explicitamente apresentação local de uma build de produção, sem autorizar uso real do banco embarcado.

## Backup PostgreSQL

Use `pg_dump`/`pg_restore` compatíveis com a versão do servidor, executados fora do processo web. Configure `PGHOST`, `PGPORT`, `PGUSER` e `PGDATABASE` pelo ambiente; forneça a senha por um mecanismo protegido como `PGPASSFILE`, com acesso restrito. Não escreva senhas em argumentos, scripts ou repositório.

```text
pg_dump --format=custom --no-owner --no-acl --file=phbarber-AAAA-MM-DD.dump
pg_restore --list phbarber-AAAA-MM-DD.dump
```

Política operacional inicial sugerida: backup diário, 14 cópias diárias, 8 semanais e 12 mensais, ajustada à retenção definida pela operação. Copie os arquivos cifrados para um destino separado e restrito. Inclua o volume de imagens; ele não integra o dump SQL. Registre data, tamanho, checksum e resultado do job sem dados de clientes.

As rotinas não estão agendadas por esta entrega: use o agendador da hospedagem ou um host de backup, com alertas reais para falhas. Não há botão de backup no painel porque exportar CSV não substitui um backup completo.

## Restauração e teste

Restaure primeiro em uma base nova e isolada, nunca sobre a produção ativa. Configure as variáveis PG para o destino correto e confirme host/base antes de executar:

```text
createdb phbarber_restore
pg_restore --no-owner --no-acl --dbname=phbarber_restore phbarber-AAAA-MM-DD.dump
```

A conta de restauração precisa conseguir criar as extensões e constraints. Não use `--clean` na base ativa. Valide contagens, relações, pagamentos menos estornos, snapshots históricos e constraint de sobreposição. Execute os fluxos essenciais com uma instância apontada para a base restaurada. Faça isso mensalmente e guarde evidência de recuperação; listar o arquivo com `pg_restore --list` sozinho não prova restauração completa.

Defina responsáveis, RPO/RTO e janela de manutenção de acordo com a infraestrutura contratada. Para mudança definitiva de base, pare escritas, faça backup final, restaure/valide e altere o segredo de conexão. Preserve rollback até a validação. Não misture o seed da demonstração nesse procedimento.

## Backup da demonstração

Pare o servidor antes de copiar `.data/demo` integralmente. Preserve a versão do aplicativo e dependências. Não abra essa pasta simultaneamente por dois processos. Ela não é um dump restaurável via `pg_restore` e não substitui a estratégia PostgreSQL de produção.
