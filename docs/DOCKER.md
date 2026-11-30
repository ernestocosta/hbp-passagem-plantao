# Operação Docker

## Comandos básicos

```bash
# Subir tudo em produção
docker compose up -d --build

# Ver logs em tempo real
docker compose logs -f

# Logs apenas do backend
docker compose logs -f backend

# Status dos containers
docker compose ps

# Parar tudo
docker compose down

# Parar e remover volumes (CUIDADO: apaga banco)
docker compose down -v
```

## Migrations e seed

```bash
# Rodar migrations (já executado automaticamente no startup)
docker compose exec backend npx prisma migrate deploy

# Rodar seed (cria admin e setores iniciais — executar uma vez)
docker compose exec backend npm run seed

# Abrir Prisma Studio (desenvolvimento)
docker compose exec backend npx prisma studio
```

## Backup e restauração

```bash
# Backup
docker compose exec postgres pg_dump -U $POSTGRES_USER $POSTGRES_DB > backup_$(date +%Y%m%d_%H%M).sql

# Restauração
docker compose exec -T postgres psql -U $POSTGRES_USER $POSTGRES_DB < backup.sql
```

## Atualização

```bash
git pull
docker compose up -d --build
# migrations são executadas automaticamente no startup
```

## Rede

O PostgreSQL **não** é exposto externamente.
Apenas o frontend (porta 8080) é acessível de fora.
Backend e Postgres se comunicam pela rede interna `internal`.

## Volumes

| Volume | Conteúdo |
|--------|---------|
| `pgdata` | Dados do PostgreSQL — persistente |
