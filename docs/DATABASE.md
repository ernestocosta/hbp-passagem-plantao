# Estrutura do banco (PostgreSQL)

Gerenciado por Prisma — veja `backend/prisma/schema.prisma`.

## Diagrama lógico

```text
User ─┬─< SetorOnUser >─┬─ Setor
      │                  │
      ├─< Session        ├─< Plantao >─┬─< Anexo
      │                                 │
      └─< AuditLog ──────────────────────┘
```

## Tabelas

| Tabela | Função |
|---|---|
| `User` | Usuários locais + sincronizados do MV (`source=LOCAL|MV`) |
| `Session` | Tokens JWT ativos (hash). Revogação no logout. |
| `Setor` | Postos/setores hospitalares (UTI, Emergência, 9A...) |
| `SetorOnUser` | N:N — quais setores cada usuário pode acessar |
| `Plantao` | Registro principal de passagem de plantão |
| `Anexo` | Arquivos vinculados a um plantão |
| `AuditLog` | Trilha completa (CREATE/UPDATE/DELETE/LOGIN/LOGOUT) |

## Enums

- `Role`: `ADMIN`, `SUPERVISOR`, `OPERADOR`
- `Turno`: `MANHA`, `TARDE`, `NOITE`
- `Prioridade`: `BAIXA`, `MEDIA`, `ALTA`, `CRITICA`
- `StatusPaciente`: `ESTAVEL`, `INSTAVEL`, `AGUARDANDO`
- `AuditAction`: `CREATE`, `UPDATE`, `DELETE`, `LOGIN`, `LOGOUT`, `LOGIN_FAIL`

## Soft delete

`Plantao.deletedAt` — exclusão lógica. As listagens filtram `deletedAt IS NULL`.
Apenas `ADMIN` pode excluir e a ação fica registrada na auditoria.

## Auditoria

Cada `UPDATE` grava um `diff` JSON no formato:

```json
{ "paciente": { "from": "João", "to": "João Silva" } }
```

## Migrations

```bash
docker compose exec backend npx prisma migrate dev --name init   # desenvolvimento
docker compose exec backend npx prisma migrate deploy            # produção
```
