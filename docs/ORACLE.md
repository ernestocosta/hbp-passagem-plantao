# Integração Oracle / MV

## Autenticação DBASGU

O login do sistema usa `DBASGU.USUARIOS` no Oracle do MV.

### Como funciona

```
rawparam = (CD_USUARIO + SENHA).toUpperCase()  →  truncado/padeado em 30 chars com "K"

SELECT DBASGU.CRIPTO_DESCRIPTO(:rawparam, 'SMVCRIPTOS') = U.CD_SENHA
FROM DBASGU.USUARIOS U WHERE U.CD_USUARIO = :cdusuario
```

Se `SENHA_VALIDA = 1`, autenticação bem-sucedida.

### Roles / grupos

O sistema tenta buscar em `DBASGU.USUARIOS_GRUPOS`:
- Grupos com `admin` ou `supervisor_ti` → role `ADMIN`
- Grupos com `supervisor` ou `enf_chefe` → role `SUPERVISOR`
- Demais → role `OPERADOR`

Se a tabela não existir no ambiente, todos os usuários MV recebem role `OPERADOR`.

## Variáveis de ambiente

```env
ORACLE_ENABLED=true
ORACLE_USER=usuario_leitura
ORACLE_PASSWORD=troque-aqui
ORACLE_CONNECT_STRING=SEU_SERVIDOR:1521/SEU_SERVICE
ORACLE_POOL_MIN=2
ORACLE_POOL_MAX=10
ORACLE_POOL_TIMEOUT=60
```

## Pool de conexão

- Pool criado no boot do backend
- `poolMin` conexões sempre abertas
- `poolMax` máximo simultâneo
- `poolTimeout` segundos sem uso antes de fechar

## Oracle Instant Client no Docker

O `Dockerfile.backend` instala o Instant Client 23.8 automaticamente.
Se o download público falhar, baixe manualmente e monte como volume:

```yaml
backend:
  volumes:
    - /opt/oracle/instantclient:/opt/oracle/instantclient:ro
```

## Segurança

- Nenhuma senha Oracle hardcoded — sempre via variável de ambiente
- Queries com bind variables (`:param`) — sem concatenação de string
- Pool fechado no shutdown do processo (SIGTERM/SIGINT)
- Logs nunca expõem senha ou token
- Timeout de conexão configurável
