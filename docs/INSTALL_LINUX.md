# Instalação em Linux (produção on-premise)

Testado em Ubuntu 22.04 / RHEL 9. Requisitos mínimos: 4 vCPU, 8 GB RAM, 40 GB disco.

## 1. Pré-requisitos

```bash
# Docker + Compose plugin
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
newgrp docker
docker compose version
```

## 2. Clonar/copiar o projeto

```bash
sudo mkdir -p /opt/bp-passagem-plantao
sudo chown $USER: /opt/bp-passagem-plantao
cd /opt/bp-passagem-plantao
# copie o conteúdo deste ZIP aqui
```

## 3. Configurar `.env`

```bash
cp .env.example .env
openssl rand -base64 48   # use como JWT_SECRET
nano .env
```

Preencha:
- `POSTGRES_PASSWORD` (forte)
- `JWT_SECRET` (gerado acima)
- `ORACLE_*` (host, usuário e senha do Oracle/MV para login DBASGU)
- `ORACLE_*` (host MV, usuário e senha de leitura)

## 4. Subir os serviços

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f backend
```

## 5. Aplicar migrations e seed

```bash
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npm run seed
```

## 6. Acesso

- Frontend: <http://servidor:8080>
- API health: <http://servidor:3000/api/health>

Login inicial: `admin` / `admin@123` — **troque imediatamente**.

## 7. Reverse proxy + HTTPS (recomendado)

Use Nginx ou Traefik na frente expondo apenas 443. Exemplo Nginx:

```nginx
server {
  listen 443 ssl http2;
  server_name plantao.exemplo.local;
  ssl_certificate     /etc/ssl/certs/plantao.crt;
  ssl_certificate_key /etc/ssl/private/plantao.key;
  location / { proxy_pass http://127.0.0.1:8080; proxy_set_header Host $host; }
}
```

E altere `CORS_ORIGIN=https://plantao.exemplo.local` no `.env`.

## 8. Backup do Postgres

```bash
docker compose exec postgres pg_dump -U $POSTGRES_USER $POSTGRES_DB | gzip > /backups/bp_$(date +%F).sql.gz
```

Agende via cron diário e replique para storage externo.

## 9. Atualizações

```bash
git pull   # ou substitua os arquivos
docker compose build
docker compose up -d
docker compose exec backend npx prisma migrate deploy
```
