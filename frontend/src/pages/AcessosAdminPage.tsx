import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "../lib/api";
import {
  KeyRound,
  Plus,
  Search,
  Trash2,
  X,
  LayoutDashboard,
  ClipboardList,
  Building2,
  ScrollText,
  ShieldCheck,
  Star,
  Users,
  Sparkles,
  Lock,
  UserCog,
  Stethoscope,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";

interface AbaInfo { chave: string; nome: string; somenteAdmin: boolean }
interface Perfil { id: string; nome: string; abas: string[]; padrao: boolean; tiposMv: number[]; usuarios: number }
interface Usuario {
  id: string;
  username: string;
  fullName: string;
  role: "ADMIN" | "SUPERVISOR" | "OPERADOR";
  source: string;
  active: boolean;
  cdTipPresta: number | null;
  nmTipPresta: string | null;
  perfilManual: boolean;
  perfil: { id: string; nome: string; abas: string[] } | null;
  abasExtras: string[];
  abasBloqueadas: string[];
  abas: string[];
}
type Estado = "herdado" | "liberado" | "bloqueado";
type FiltroUsuarios = "todos" | "auto" | "fixo" | "excecoes" | "admin" | "inativos";

const erro = (e: any, padrao = "Erro ao salvar.") => toast.error(e?.response?.data?.message ?? padrao);

// Ícone e explicação de cada aba — mostra pro admin o que a aba libera, não
// só o nome dela.
const INFO_ABA: Record<string, { icon: LucideIcon; descricao: string }> = {
  dashboard: { icon: LayoutDashboard, descricao: "Indicadores e gráficos das alas" },
  passagem: { icon: ClipboardList, descricao: "Criar e editar passagens de plantão" },
  admin_setores: { icon: Building2, descricao: "Cadastrar alas, postos e unidades do MV" },
  admin_auditoria: { icon: ScrollText, descricao: "Ver o log de ações do sistema" },
};
const infoAba = (chave: string) => INFO_ABA[chave] ?? { icon: KeyRound, descricao: "" };

// Nomes dos tipos de prestador do MV (DBAMV.TIP_PRESTA) mais comuns no HBP —
// só pra exibir rótulo e sugerir na hora de vincular ao perfil.
const TIPOS_MV: Record<number, string> = {
  4: "Enfermeiro(a)",
  14: "Técnico(a) em Enfermagem",
  31: "Auxiliar de Enfermagem",
  8: "Médico(a)",
  5: "Fisioterapeuta",
  9: "Nutricionista",
  32: "Farmacêutico(a)",
  57: "Administrativo leitura",
  3: "Odontologista",
  10: "Psicólogo(a)",
  6: "Fonoaudiólogo(a)",
  1: "Assistente social",
};
const nomeTipoMv = (cd: number) => TIPOS_MV[cd] ?? `Tipo ${cd}`;

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

export default function AcessosAdminPage() {
  const { data: abasData } = useQuery({
    queryKey: ["admin", "abas"],
    queryFn: async () => (await api.get("/admin/abas")).data,
  });
  // "Acessos" é só do ADMIN: não aparece como opção configurável.
  const abas: AbaInfo[] = (abasData?.items ?? []).filter((a: AbaInfo) => !a.somenteAdmin);

  const { data: perfisData, isLoading: carregandoPerfis } = useQuery({
    queryKey: ["admin", "perfis"],
    queryFn: async () => (await api.get("/admin/perfis")).data,
  });
  const perfis: Perfil[] = perfisData?.items ?? [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <header className="relative overflow-hidden rounded-xl2 bg-brand-gradient text-white px-6 py-6 shadow-card">
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/5" />
        <div className="absolute right-24 -bottom-16 h-32 w-32 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/20">
            <KeyRound size={22} />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-2xl font-bold tracking-tight">Controle de acessos</h1>
            <p className="text-sm text-white/70 mt-0.5">
              O perfil de cada pessoa vem do <b className="text-white">tipo de prestador no MV</b>. Aqui você define o que
              cada perfil enxerga e abre exceções por usuário.
            </p>
          </div>
        </div>
      </header>

      <ResumoAcessos perfis={perfis} />

      <PerfisSection abas={abas} perfis={perfis} carregando={carregandoPerfis} />
      <UsuariosSection abas={abas} perfis={perfis} />
    </div>
  );
}

// ───────────────────────── Resumo ─────────────────────────

function ResumoAcessos({ perfis }: { perfis: Perfil[] }) {
  const { data } = useQuery({
    queryKey: ["admin", "usuarios", ""],
    queryFn: async () => (await api.get("/admin/usuarios")).data,
  });
  const usuarios: Usuario[] = data?.items ?? [];
  const padrao = perfis.find((p) => p.padrao);

  const itens = [
    { icon: Users, rotulo: "Usuários", valor: usuarios.length, detalhe: `${usuarios.filter((u) => u.active).length} ativos` },
    { icon: Sparkles, rotulo: "Perfil automático (MV)", valor: usuarios.filter((u) => u.source === "MV" && !u.perfilManual && u.role !== "ADMIN").length, detalhe: "recalculado a cada login" },
    { icon: Lock, rotulo: "Perfil fixo", valor: usuarios.filter((u) => u.perfilManual && u.role !== "ADMIN").length, detalhe: "definido pelo admin" },
    { icon: ShieldCheck, rotulo: "Perfis", valor: perfis.length, detalhe: padrao ? `padrão: ${padrao.nome}` : "sem padrão" },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {itens.map(({ icon: Icon, rotulo, valor, detalhe }) => (
        <div key={rotulo} className="panel shadow-card px-4 py-3.5 flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
            <Icon size={18} />
          </span>
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400 truncate">{rotulo}</div>
            <div className="text-xl font-bold text-ink-900 tabular-nums leading-tight">{valor}</div>
            <div className="text-[11.5px] text-ink-400 truncate">{detalhe}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ───────────────────────── Perfis (lista + detalhe) ─────────────────────────

function PerfisSection({ abas, perfis, carregando }: { abas: AbaInfo[]; perfis: Perfil[]; carregando: boolean }) {
  const qc = useQueryClient();
  const [selId, setSelId] = useState<string | null>(null);
  const [novoNome, setNovoNome] = useState("");

  // Mantém sempre um perfil selecionado (o primeiro, se nenhum).
  useEffect(() => {
    if (perfis.length === 0) return;
    if (!selId || !perfis.some((p) => p.id === selId)) setSelId(perfis[0].id);
  }, [perfis, selId]);

  const sel = perfis.find((p) => p.id === selId) ?? null;

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ["admin", "perfis"] });
    qc.invalidateQueries({ queryKey: ["admin", "usuarios"] });
  };

  const criar = useMutation({
    mutationFn: async () => (await api.post("/admin/perfis", { nome: novoNome, abas: [] })).data,
    onSuccess: (r: any) => {
      toast.success("Perfil criado.");
      setNovoNome("");
      if (r?.item?.id) setSelId(r.item.id);
      invalidar();
    },
    onError: (e) => erro(e),
  });

  const atualizar = useMutation({
    mutationFn: async ({ id, ...body }: { id: string; abas?: string[]; padrao?: boolean; tiposMv?: number[] }) =>
      (await api.put(`/admin/perfis/${id}`, body)).data,
    onSuccess: invalidar,
    onError: (e) => erro(e),
  });

  const excluir = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/admin/perfis/${id}`)).data,
    onSuccess: () => { toast.success("Perfil excluído."); setSelId(null); invalidar(); },
    onError: (e) => erro(e, "Erro ao excluir."),
  });

  // Tipos MV já usados por outro perfil (um tipo só pode estar em um perfil).
  const tiposEmUso = useMemo(() => {
    const m = new Map<number, string>();
    perfis.forEach((p) => p.tiposMv?.forEach((t) => m.set(t, p.nome)));
    return m;
  }, [perfis]);

  return (
    <section className="panel shadow-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-ink-100">
        <div>
          <h2 className="text-[15px] font-bold text-ink-900">Perfis de acesso</h2>
          <p className="text-[12.5px] text-ink-500">Escolha um perfil para editar as abas e os tipos do MV vinculados a ele.</p>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => { e.preventDefault(); if (novoNome.trim()) criar.mutate(); }}
        >
          <input
            className="input !py-2 w-56"
            placeholder="Novo perfil (ex.: Fisioterapeuta)"
            value={novoNome}
            onChange={(e) => setNovoNome(e.target.value)}
          />
          <button className="btn-success !py-2" disabled={criar.isPending || !novoNome.trim()}>
            <Plus size={16} />
            Criar
          </button>
        </form>
      </div>

      {carregando ? (
        <div className="p-5"><div className="skeleton h-48" /></div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr]">
          {/* Lista de perfis */}
          <div className="border-b lg:border-b-0 lg:border-r border-ink-100 bg-ink-50/50 p-3 space-y-1.5">
            {perfis.map((p) => {
              const ativo = p.id === selId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelId(p.id)}
                  className={`w-full text-left rounded-xl px-3.5 py-3 transition border ${
                    ativo
                      ? "bg-white border-brand/30 shadow-card"
                      : "border-transparent hover:bg-white hover:border-ink-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-semibold text-[14px] truncate ${ativo ? "text-brand-dark" : "text-ink-800"}`}>{p.nome}</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {p.padrao && (
                        <span className="badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200 !px-1.5" title="Perfil padrão">
                          <Star size={11} className="fill-amber-400 text-amber-500" />
                        </span>
                      )}
                      <span className="text-[11.5px] text-ink-400 tabular-nums">{p.usuarios}</span>
                      <Users size={12} className="text-ink-300" />
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {p.tiposMv?.length ? (
                      p.tiposMv.map((t) => (
                        <span key={t} className="text-[10.5px] font-medium rounded-md bg-brand-soft text-brand-dark px-1.5 py-0.5">
                          {nomeTipoMv(t)}
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] text-ink-400">{p.padrao ? "Quem não bate com nenhum tipo" : "Sem tipo do MV"}</span>
                    )}
                  </div>
                  <div className="mt-1.5 text-[11px] text-ink-400">
                    {p.abas.length === 0 ? "Nenhuma aba" : `${p.abas.length} aba${p.abas.length > 1 ? "s" : ""}`}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detalhe do perfil */}
          {sel ? (
            <PerfilDetalhe
              key={sel.id}
              perfil={sel}
              abas={abas}
              tiposEmUso={tiposEmUso}
              salvando={atualizar.isPending}
              onToggleAba={(chave) => {
                const novas = sel.abas.includes(chave) ? sel.abas.filter((a) => a !== chave) : [...sel.abas, chave];
                atualizar.mutate({ id: sel.id, abas: novas });
              }}
              onTiposMv={(tiposMv) => atualizar.mutate({ id: sel.id, tiposMv })}
              onPadrao={() => atualizar.mutate({ id: sel.id, padrao: true })}
              onExcluir={() => { if (confirm(`Excluir o perfil "${sel.nome}"?`)) excluir.mutate(sel.id); }}
              excluindo={excluir.isPending}
            />
          ) : (
            <div className="p-10 text-center text-sm text-ink-400">Nenhum perfil cadastrado.</div>
          )}
        </div>
      )}
    </section>
  );
}

function Interruptor({ ligado, onClick, disabled }: { ligado: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      disabled={disabled}
      onClick={onClick}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${ligado ? "bg-brand" : "bg-ink-200"} disabled:opacity-50`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ligado ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function PerfilDetalhe({
  perfil, abas, tiposEmUso, salvando, onToggleAba, onTiposMv, onPadrao, onExcluir, excluindo,
}: {
  perfil: Perfil;
  abas: AbaInfo[];
  tiposEmUso: Map<number, string>;
  salvando: boolean;
  onToggleAba: (chave: string) => void;
  onTiposMv: (tipos: number[]) => void;
  onPadrao: () => void;
  onExcluir: () => void;
  excluindo: boolean;
}) {
  const [novoTipo, setNovoTipo] = useState("");

  function adicionarTipo(cd: number) {
    if (!Number.isInteger(cd) || cd <= 0 || perfil.tiposMv.includes(cd)) return;
    onTiposMv([...perfil.tiposMv, cd].sort((a, b) => a - b));
    setNovoTipo("");
  }

  const sugestoes = Object.keys(TIPOS_MV)
    .map(Number)
    .filter((cd) => !perfil.tiposMv.includes(cd) && !tiposEmUso.has(cd));

  return (
    <div className="p-5 lg:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xl font-bold text-ink-900">{perfil.nome}</h3>
            {perfil.padrao && (
              <span className="badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">
                <Star size={11} className="fill-amber-400 text-amber-500 mr-1" /> Padrão
              </span>
            )}
          </div>
          <p className="text-[12.5px] text-ink-500 mt-0.5">
            {perfil.usuarios} usuário{perfil.usuarios === 1 ? "" : "s"} com este perfil
          </p>
        </div>
        <div className="flex gap-2">
          {!perfil.padrao && (
            <button type="button" className="btn-ghost !py-1.5 !px-3 text-[13px]" disabled={salvando} onClick={onPadrao}>
              <Star size={14} /> Tornar padrão
            </button>
          )}
          <button
            type="button"
            className="btn-ghost !py-1.5 !px-3 text-[13px] text-red-600 hover:!bg-red-50"
            disabled={perfil.padrao || excluindo}
            title={perfil.padrao ? "O perfil padrão não pode ser excluído" : "Excluir perfil"}
            onClick={onExcluir}
          >
            <Trash2 size={14} /> Excluir
          </button>
        </div>
      </div>

      {/* Abas */}
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-ink-400 mb-2">O que este perfil enxerga</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {abas.map((a) => {
            const { icon: Icon, descricao } = infoAba(a.chave);
            const ligado = perfil.abas.includes(a.chave);
            return (
              <div
                key={a.chave}
                className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 transition ${
                  ligado ? "border-brand/25 bg-brand-soft/50" : "border-ink-100 bg-white"
                }`}
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${ligado ? "bg-brand text-white" : "bg-ink-100 text-ink-400"}`}>
                  <Icon size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-ink-800">{a.nome}</div>
                  <div className="text-[11.5px] text-ink-500 truncate">{descricao}</div>
                </div>
                <Interruptor ligado={ligado} disabled={salvando} onClick={() => onToggleAba(a.chave)} />
              </div>
            );
          })}
        </div>
      </div>

      {/* Tipos MV */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Stethoscope size={14} className="text-ink-400" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Tipos de prestador do MV</span>
        </div>
        <p className="text-[12px] text-ink-500 mb-3">
          {perfil.padrao
            ? "Como é o perfil padrão, também recebe quem não tem prestador no MV ou tem um tipo não vinculado a nenhum perfil."
            : "No login, quem tiver um destes tipos no MV entra automaticamente com este perfil."}
        </p>

        <div className="flex flex-wrap gap-2">
          {perfil.tiposMv.map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-soft text-brand-dark ring-1 ring-inset ring-brand/15 pl-2.5 pr-1 py-1 text-[12.5px] font-medium">
              <span className="tabular-nums text-brand/70">{t}</span>
              {nomeTipoMv(t)}
              <button
                type="button"
                className="grid h-5 w-5 place-items-center rounded-md hover:bg-brand/10"
                disabled={salvando}
                onClick={() => onTiposMv(perfil.tiposMv.filter((x) => x !== t))}
                aria-label={`Remover tipo ${t}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}
          <form
            className="inline-flex"
            onSubmit={(e) => { e.preventDefault(); adicionarTipo(Number(novoTipo)); }}
          >
            <input
              className="input !py-1 !px-2.5 !text-[12.5px] w-36 rounded-r-none"
              placeholder="Código (CD_TIP_PRESTA)"
              inputMode="numeric"
              value={novoTipo}
              onChange={(e) => setNovoTipo(e.target.value.replace(/\D/g, ""))}
            />
            <button className="btn-ghost !py-1 !px-2.5 rounded-l-none border border-l-0 border-ink-200" disabled={!novoTipo || salvando}>
              <Plus size={14} />
            </button>
          </form>
        </div>

        {sugestoes.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-400 mr-1">Sugestões:</span>
            {sugestoes.slice(0, 8).map((cd) => (
              <button
                key={cd}
                type="button"
                disabled={salvando}
                onClick={() => adicionarTipo(cd)}
                className="rounded-md border border-dashed border-ink-200 px-2 py-0.5 text-[11.5px] text-ink-500 hover:border-brand/40 hover:text-brand-dark"
              >
                + {nomeTipoMv(cd)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── Usuários ─────────────────────────

const FILTROS: { valor: FiltroUsuarios; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "auto", rotulo: "Automático (MV)" },
  { valor: "fixo", rotulo: "Perfil fixo" },
  { valor: "excecoes", rotulo: "Com exceções" },
  { valor: "admin", rotulo: "Administradores" },
  { valor: "inativos", rotulo: "Inativos" },
];

function UsuariosSection({ abas, perfis }: { abas: AbaInfo[]; perfis: Perfil[] }) {
  const [busca, setBusca] = useState("");
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<FiltroUsuarios>("todos");
  const [editando, setEditando] = useState<Usuario | null>(null);

  // Debounce simples da busca.
  useEffect(() => {
    const t = setTimeout(() => setQ(busca.trim()), 300);
    return () => clearTimeout(t);
  }, [busca]);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "usuarios", q],
    queryFn: async () => (await api.get("/admin/usuarios", { params: q ? { q } : {} })).data,
  });
  const usuarios: Usuario[] = data?.items ?? [];

  const temExcecao = (u: Usuario) => u.abasExtras.length > 0 || u.abasBloqueadas.length > 0;
  const filtrados = usuarios.filter((u) => {
    switch (filtro) {
      case "auto": return u.role !== "ADMIN" && u.source === "MV" && !u.perfilManual;
      case "fixo": return u.role !== "ADMIN" && u.perfilManual;
      case "excecoes": return temExcecao(u);
      case "admin": return u.role === "ADMIN";
      case "inativos": return !u.active;
      default: return true;
    }
  });

  return (
    <section className="panel shadow-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-ink-100">
        <div>
          <h2 className="text-[15px] font-bold text-ink-900">Usuários</h2>
          <p className="text-[12.5px] text-ink-500">Quem já entrou no sistema. Mostrando até 100 por busca.</p>
        </div>
        <div className="relative w-full max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <input
            className="input !py-2 !pl-9"
            placeholder="Buscar por nome ou matrícula"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 px-5 py-3 border-b border-ink-100 bg-ink-50/40">
        {FILTROS.map((f) => {
          const ativo = filtro === f.valor;
          return (
            <button
              key={f.valor}
              type="button"
              onClick={() => setFiltro(f.valor)}
              className={`rounded-full px-3 py-1 text-[12.5px] font-semibold transition ${
                ativo ? "bg-brand text-white shadow-sm" : "bg-white text-ink-500 ring-1 ring-inset ring-ink-200 hover:text-ink-700"
              }`}
            >
              {f.rotulo}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="p-5"><div className="skeleton h-40" /></div>
      ) : filtrados.length === 0 ? (
        <div className="py-14 text-center text-sm text-ink-400">Nenhum usuário encontrado.</div>
      ) : (
        <div className="divide-y divide-ink-50">
          {filtrados.map((u) => {
            const isAdmin = u.role === "ADMIN";
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => setEditando(u)}
                className={`w-full text-left grid grid-cols-[auto_1fr_auto] md:grid-cols-[auto_1.4fr_1fr_1.4fr_auto] items-center gap-4 px-5 py-3.5 hover:bg-brand-soft/30 transition ${
                  u.active ? "" : "opacity-60"
                }`}
              >
                <span className={`grid h-10 w-10 place-items-center rounded-full text-[13px] font-bold ${
                  isAdmin ? "bg-brand-gradient-soft text-white" : "bg-ink-100 text-ink-600"
                }`}>
                  {iniciais(u.fullName)}
                </span>

                <span className="min-w-0">
                  <span className="block font-semibold text-ink-800 truncate">{u.fullName}</span>
                  <span className="block text-[12px] text-ink-400 truncate">
                    {u.username}
                    {u.nmTipPresta ? ` · ${u.nmTipPresta}` : u.source === "MV" ? " · sem prestador no MV" : " · usuário local"}
                  </span>
                </span>

                <span className="hidden md:flex flex-col items-start gap-1 min-w-0">
                  {isAdmin ? (
                    <span className="badge bg-brand-soft text-brand-dark ring-1 ring-inset ring-brand/15">
                      <ShieldCheck size={12} className="mr-1" /> Administrador
                    </span>
                  ) : (
                    <>
                      <span className="text-[13px] font-semibold text-ink-700 truncate">{u.perfil?.nome ?? "Sem perfil"}</span>
                      <span className="flex flex-wrap gap-1">
                        {u.source === "MV" && (
                          u.perfilManual ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-700 bg-amber-50 rounded px-1.5 py-0.5"><Lock size={10} /> Fixo</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 rounded px-1.5 py-0.5"><Sparkles size={10} /> Auto MV</span>
                          )
                        )}
                        {temExcecao(u) && (
                          <span className="text-[10.5px] font-semibold text-violet-700 bg-violet-50 rounded px-1.5 py-0.5">+ exceções</span>
                        )}
                      </span>
                    </>
                  )}
                </span>

                <span className="hidden md:flex flex-wrap gap-1">
                  {isAdmin ? (
                    <span className="text-[12px] text-ink-400">Todas as abas</span>
                  ) : u.abas.length === 0 ? (
                    <span className="text-[12px] text-red-500 font-medium">Sem acesso</span>
                  ) : (
                    abas.filter((a) => u.abas.includes(a.chave)).map((a) => {
                      const Icon = infoAba(a.chave).icon;
                      return (
                        <span key={a.chave} className="inline-flex items-center gap-1 rounded-md bg-ink-100 text-ink-600 px-1.5 py-0.5 text-[11px]" title={a.nome}>
                          <Icon size={11} /> {a.nome}
                        </span>
                      );
                    })
                  )}
                </span>

                <span className="flex items-center gap-2">
                  {!u.active && <span className="badge bg-ink-100 text-ink-600">Inativo</span>}
                  <ChevronRight size={18} className="text-ink-300" />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {editando && <UsuarioModal usuario={editando} abas={abas} perfis={perfis} onClose={() => setEditando(null)} />}
    </section>
  );
}

// ───────────────────────── Modal do usuário ─────────────────────────

function UsuarioModal({ usuario, abas, perfis, onClose }: { usuario: Usuario; abas: AbaInfo[]; perfis: Perfil[]; onClose: () => void }) {
  const qc = useQueryClient();

  const isAdmin = usuario.role === "ADMIN";
  const [perfilId, setPerfilId] = useState(usuario.perfil?.id ?? "");
  const veioDoMv = usuario.source === "MV";
  const [automatico, setAutomatico] = useState(veioDoMv && !usuario.perfilManual);
  // Prévia do perfil que o MV daria pra essa pessoa (mesma regra do login).
  const perfilDoMv =
    perfis.find((p) => usuario.cdTipPresta != null && p.tiposMv?.includes(usuario.cdTipPresta)) ??
    perfis.find((p) => p.padrao);
  const perfilEfetivoId = automatico ? perfilDoMv?.id ?? "" : perfilId;
  const [active, setActive] = useState(usuario.active);
  const [alterados, setAlterados] = useState<Record<string, Estado>>({});
  const estado = (chave: string): Estado =>
    alterados[chave] ??
    (usuario.abasBloqueadas.includes(chave) ? "bloqueado" : usuario.abasExtras.includes(chave) ? "liberado" : "herdado");

  const perfil = perfis.find((p) => p.id === perfilEfetivoId);
  const perfilTem = (chave: string) => !!perfil?.abas.includes(chave);
  const efetiva = (chave: string) =>
    estado(chave) === "liberado" || (estado(chave) !== "bloqueado" && perfilTem(chave));

  const salvar = useMutation({
    mutationFn: async () =>
      (
        await api.put(`/admin/usuarios/${usuario.id}`, {
          ...(veioDoMv ? { perfilAutomatico: automatico } : {}),
          ...(automatico ? {} : { perfilId: perfilId || null }),
          active,
          abasExtras: abas.filter((a) => estado(a.chave) === "liberado").map((a) => a.chave),
          abasBloqueadas: abas.filter((a) => estado(a.chave) === "bloqueado").map((a) => a.chave),
        })
      ).data,
    onSuccess: () => {
      toast.success("Acesso atualizado. A API já aplica na hora; o menu da pessoa muda quando ela recarregar a página.");
      qc.invalidateQueries({ queryKey: ["admin", "usuarios"] });
      qc.invalidateQueries({ queryKey: ["admin", "perfis"] });
      onClose();
    },
    onError: (e) => erro(e),
  });

  const opcoes: { valor: Estado; rotulo: string; cor: string }[] = [
    { valor: "herdado", rotulo: "Do perfil", cor: "bg-white text-ink-700 shadow-sm" },
    { valor: "liberado", rotulo: "Liberar", cor: "bg-emerald-600 text-white shadow-sm" },
    { valor: "bloqueado", rotulo: "Bloquear", cor: "bg-red-600 text-white shadow-sm" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-soft w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-4 px-6 py-5 border-b border-ink-100">
          <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-[15px] font-bold ${
            isAdmin ? "bg-brand-gradient-soft text-white" : "bg-ink-100 text-ink-600"
          }`}>
            {iniciais(usuario.fullName)}
          </span>
          <div className="flex-1 min-w-0">
            <h3 className="text-lg font-bold text-ink-900 truncate">{usuario.fullName}</h3>
            <p className="text-[12.5px] text-ink-500">
              Matrícula {usuario.username} · {veioDoMv ? "login pelo MV" : "usuário local"}
            </p>
            {veioDoMv && (
              <p className="text-[12.5px] text-ink-500">
                Tipo de prestador:{" "}
                <b className="text-ink-700">
                  {usuario.cdTipPresta != null ? `${usuario.cdTipPresta} — ${usuario.nmTipPresta ?? ""}` : "sem prestador vinculado"}
                </b>
              </p>
            )}
          </div>
          <button className="btn-ghost !p-1.5" onClick={onClose} aria-label="Fechar"><X size={16} /></button>
        </div>

        <div className="px-6 py-5 space-y-6">
          {isAdmin && (
            <div className="info-banner text-sm">
              <ShieldCheck size={16} className="text-blue-600 shrink-0" />
              <span>Este usuário é <b>Administrador</b> e enxerga todas as abas, independente do perfil.</span>
            </div>
          )}

          {/* Perfil */}
          <div className={isAdmin ? "opacity-50 pointer-events-none" : ""}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-ink-400 mb-2">Perfil</div>
            {veioDoMv && (
              <div className="grid grid-cols-2 gap-2 mb-3">
                <button
                  type="button"
                  onClick={() => setAutomatico(true)}
                  className={`rounded-xl border px-3.5 py-3 text-left transition ${
                    automatico ? "border-brand bg-brand-soft/60 ring-1 ring-brand/30" : "border-ink-200 hover:border-ink-300"
                  }`}
                >
                  <span className="flex items-center gap-2 font-semibold text-[13.5px] text-ink-800">
                    <Sparkles size={15} className="text-brand" /> Automático pelo MV
                  </span>
                  <span className="block text-[11.5px] text-ink-500 mt-0.5">
                    Hoje daria: <b>{perfilDoMv?.nome ?? "—"}</b>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutomatico(false);
                    if (!perfilId) setPerfilId(perfilDoMv?.id ?? "");
                  }}
                  className={`rounded-xl border px-3.5 py-3 text-left transition ${
                    !automatico ? "border-brand bg-brand-soft/60 ring-1 ring-brand/30" : "border-ink-200 hover:border-ink-300"
                  }`}
                >
                  <span className="flex items-center gap-2 font-semibold text-[13.5px] text-ink-800">
                    <UserCog size={15} className="text-amber-600" /> Fixar perfil
                  </span>
                  <span className="block text-[11.5px] text-ink-500 mt-0.5">O login não muda mais o perfil</span>
                </button>
              </div>
            )}
            <select
              className="input"
              value={perfilEfetivoId}
              disabled={automatico}
              onChange={(e) => setPerfilId(e.target.value)}
            >
              <option value="">Sem perfil (recebe o padrão no próximo login)</option>
              {perfis.map((p) => (
                <option key={p.id} value={p.id}>{p.nome}{p.padrao ? " (padrão)" : ""}</option>
              ))}
            </select>
          </div>

          {/* Abas */}
          <div className={isAdmin ? "opacity-50 pointer-events-none" : ""}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-ink-400 mb-2">Abas (exceções por usuário)</div>
            <div className="space-y-2">
              {abas.map((a) => {
                const { icon: Icon } = infoAba(a.chave);
                const ve = efetiva(a.chave);
                return (
                  <div key={a.chave} className="flex flex-wrap items-center gap-3 rounded-xl border border-ink-100 px-3.5 py-2.5">
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${ve ? "bg-brand-soft text-brand-dark" : "bg-ink-100 text-ink-400"}`}>
                      <Icon size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold text-ink-800">{a.nome}</div>
                      <div className="text-[11px] text-ink-400">
                        Perfil {perfilTem(a.chave) ? "libera" : "não libera"} ·{" "}
                        {ve ? <span className="text-emerald-600 font-semibold">vê a aba</span> : <span className="text-red-600 font-semibold">não vê</span>}
                      </div>
                    </div>
                    <div className="inline-flex rounded-lg bg-ink-100 p-0.5">
                      {opcoes.map((o) => (
                        <button
                          key={o.valor}
                          type="button"
                          className={`rounded-md px-2.5 py-1 text-[12px] font-semibold transition ${
                            estado(a.chave) === o.valor ? o.cor : "text-ink-500 hover:text-ink-700"
                          }`}
                          onClick={() => setAlterados((s) => ({ ...s, [a.chave]: o.valor }))}
                        >
                          {o.rotulo}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Status */}
          <div className="flex items-center justify-between rounded-xl border border-ink-100 px-3.5 py-3">
            <div>
              <div className="text-[13.5px] font-semibold text-ink-800">Usuário ativo</div>
              <div className="text-[11.5px] text-ink-500">Inativo não consegue entrar no sistema.</div>
            </div>
            <Interruptor ligado={active} onClick={() => setActive((v) => !v)} />
          </div>
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-ink-100 bg-ink-50/50 rounded-b-2xl">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={salvar.isPending} onClick={() => salvar.mutate()}>
            {salvar.isPending ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
