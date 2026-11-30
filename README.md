# BP Passagem de Plantão

Sistema web para registro e consulta da passagem de plantão da enfermagem, integrado ao prontuário eletrônico (Soul MV) do hospital.

> Sistema em produção no Hospital Beneficente Portuguesa do Pará (HBP). Código publicado como portfólio, com autorização da instituição. Dados de pacientes, credenciais e endereços internos foram removidos; os valores de configuração são exemplos.

## O problema

A passagem de plantão era feita em papel, no formulário institucional FOR_GEF.02. Isso trazia três problemas: informação ilegível ou incompleta entre um turno e outro, nenhuma rastreabilidade de quem registrou o quê, e retrabalho, porque boa parte dos dados (paciente, leito, dieta, dispositivos) já existia no prontuário eletrônico e era copiada à mão.

## O que o sistema faz

- **Lista de internados por ala/UTI direto do Soul MV.** Ao abrir o setor, a enfermagem já vê todos os pacientes internados naquela unidade, no mesmo formato da tela de internação do prontuário. Clicou no paciente, abre a ficha.
- **Ficha da passagem alinhada ao formulário oficial.** Os campos seguem o FOR_GEF.02 e estão organizados em 4 abas: Avaliação clínica, Pele/dieta/dispositivos, Segurança e protocolos, Cuidados e pendências.
- **Pré-preenchimento a partir do prontuário.** Dieta, condições de pele, eliminações, dispositivos, riscos e NEWS chegam como sugestão a partir do documento SBAR e da prescrição ativa; a enfermagem confirma ou corrige. Medicação de alta vigilância vem de fonte estruturada do MV.
- **Uma passagem por paciente por dia.** Se o paciente já tem registro no dia, o sistema abre a ficha existente para edição em vez de duplicar.
- **Consulta e histórico** com filtro por status (ativos, com alta, todos).
- **Dashboard** com total de internados, distribuição por grau de dependência e óbitos.
- **Suporte a alas divididas em postos** (Posto 01 / Posto 02 por faixa de leito), usado em um dos hospitais.
- **Auditoria completa**: toda criação e alteração fica registrada com usuário, data e valores.

## Perfis de acesso

O perfil é definido **automaticamente no login**, a partir do cadastro do prestador no Soul MV (enfermeiro ou técnico de enfermagem), sem cadastro manual. O administrador ainda pode liberar ou restringir abas do menu por perfil e abrir exceções por usuário.

## Arquitetura

```mermaid
flowchart LR
    U[Navegador] --> N[Nginx<br/>frontend React]
    N -- /api --> B[API Node/Express]
    B --> P[(PostgreSQL<br/>passagens, auditoria)]
    B -- somente leitura --> O[(Oracle Soul MV<br/>internados, SBAR, prescrição)]
    B -- login --> A[DBASGU<br/>credenciais MV]
```

O PostgreSQL guarda tudo o que é do sistema (passagens, setores, usuários, auditoria). O Oracle do Soul MV é usado **apenas para leitura**, por um pool de conexões dedicado.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router |
| Backend | Node.js 20, Express, TypeScript, Prisma, Zod, Helmet, JWT |
| Banco | PostgreSQL 16 |
| Integração | Oracle (Soul MV) via `oracledb`, pool somente leitura |
| Autenticação | Credenciais do MV (DBASGU) com admin local de contingência |
| Infra | Docker Compose, healthchecks, volumes persistentes, CI/CD no GitLab |

## Decisões técnicas

- **O prontuário é a fonte, o sistema só sugere.** Os campos clínicos que vêm do SBAR são texto livre no MV; o backend extrai por palavra-chave e entrega como sugestão editável. A decisão final é sempre da enfermagem.
- **Sem senha local para a equipe.** O login valida a credencial no próprio MV, e o perfil vem do tipo de prestador. Menos cadastro, menos senha esquecida, desligamento automático quando o usuário é inativado no MV.
- **Consultas agregadas em vez de N+1.** A tela de setores trocou duas consultas por setor por duas consultas agrupadas indexadas em `Map`, e as listagens usam índice em memória em vez de `find()` dentro de `map()`.
- **Migrations automáticas.** O backend roda `prisma migrate deploy` ao subir, então atualizar o ambiente é só subir a nova imagem.

## Como rodar

Pré-requisitos: Docker e Docker Compose.

```bash
cp .env.example .env          # preencha senhas, JWT_SECRET e a conexão Oracle
docker compose up -d --build  # sobe postgres, backend e frontend
docker compose exec backend npm run seed   # cria o admin local e os setores (primeira vez)
```

- Frontend: http://localhost:8080
- Health da API: http://localhost:3000/api/health

Sem acesso a um Oracle do Soul MV, use `ORACLE_ENABLED=false`: o sistema sobe com o admin local e os setores de exemplo.

## Variáveis de ambiente principais

| Variável | Descrição |
| --- | --- |
| `POSTGRES_*`, `DATABASE_URL` | Banco do sistema |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Assinatura e validade da sessão |
| `ADMIN_*` | Admin local de contingência |
| `ORACLE_ENABLED` | Liga/desliga a integração com o MV |
| `ORACLE_USER`, `ORACLE_PASSWORD`, `ORACLE_CONNECT_STRING` | Usuário de leitura do MV |
| `ORACLE_POOL_MIN`, `ORACLE_POOL_MAX` | Tamanho do pool Oracle |

## Estrutura

```
backend/
  src/
    mv/           autenticação no MV (DBASGU)
    oracle/       pool de conexão e consultas ao Soul MV
    routes/       auth, plantões, setores, dashboard, auditoria, admin
    middleware/   autenticação e tratamento de erros
    services/     auditoria
  prisma/         schema, migrations e seed
frontend/         SPA React (páginas, componentes, contexto de sessão)
docker/           Dockerfiles e nginx.conf
docs/             banco, Docker, Oracle e instalação em Linux
```

## Autor

**Ernesto Brito Costa** — Desenvolvedor Full Stack no HBP
[LinkedIn](https://www.linkedin.com/in/ernestobritocosta) · [Portfólio](https://ernestocosta.com)
