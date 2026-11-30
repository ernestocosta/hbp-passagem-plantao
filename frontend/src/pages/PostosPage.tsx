import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  Building2,
  ShieldCheck,
  Clock,
  Lock,
  Search,
  Home,
  ChevronRight,
  ChevronLeft,
  Lightbulb,
  Users,
  BedDouble,
  HeartPulse,
} from "lucide-react";
import { api } from "../lib/api";
import { Breadcrumb } from "../components/RecordNav";

interface SetorComStats {
  id: string;
  codigo: string;
  nome: string;
  descricao?: string | null;
  active: boolean;
  hospital?: string | null;
  tipo?: "ALA" | "UTI" | null;
  pacientesAtivos: number;
  criticos: number;
  updatedAt: string;
}

type Filtro = "ativas" | "todas";
type Tipo = "ALA" | "UTI";

const SEM_HOSPITAL = "Outras";
const hospitalDe = (s: SetorComStats) => s.hospital || SEM_HOSPITAL;
const tipoDe = (s: SetorComStats): Tipo => (s.tipo === "UTI" ? "UTI" : "ALA");
const somaPacientes = (lista: SetorComStats[]) => lista.reduce((acc, s) => acc + (s.pacientesAtivos ?? 0), 0);
const somaCriticos = (lista: SetorComStats[]) => lista.reduce((acc, s) => acc + (s.criticos ?? 0), 0);

// Navegação em 3 níveis, guardada na URL (?hospital=...&tipo=ALA|UTI) pra o
// "voltar" do navegador e o breadcrumb da ala devolverem pro mesmo lugar:
//   1) Blocos (Dom Luiz I / São João de Deus)
//   2) Dentro do bloco: abas Alas / UTIs
//   3) Card da ala → /postos/:setorId
// A busca por código/nome procura em todos os blocos de uma vez.
export default function PostosPage() {
  const [params, setParams] = useSearchParams();
  const hospitalSel = params.get("hospital");
  const tipoSel: Tipo = params.get("tipo") === "UTI" ? "UTI" : "ALA";

  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("ativas");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["setores", filtro],
    queryFn: async () =>
      (await api.get(`/setores${filtro === "todas" ? "?all=true" : ""}`)).data,
  });

  const setores: SetorComStats[] = useMemo(() => {
    const raw = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
    return raw as SetorComStats[];
  }, [data]);

  // Blocos na ordem em que aparecem na API (Setor.ordem).
  const blocos = useMemo(() => {
    const mapa = new Map<string, SetorComStats[]>();
    for (const s of setores) {
      const h = hospitalDe(s);
      if (!mapa.has(h)) mapa.set(h, []);
      mapa.get(h)!.push(s);
    }
    return Array.from(mapa.entries()).map(([hospital, itens]) => ({
      hospital,
      itens,
      alas: itens.filter((s) => tipoDe(s) === "ALA"),
      utis: itens.filter((s) => tipoDe(s) === "UTI"),
    }));
  }, [setores]);

  const blocoAtual = hospitalSel ? blocos.find((b) => b.hospital === hospitalSel) ?? null : null;

  const termo = busca.trim().toLowerCase();
  const resultadosBusca = useMemo(() => {
    if (!termo) return [];
    return setores.filter(
      (s) => s.codigo.toLowerCase().includes(termo) || s.nome.toLowerCase().includes(termo)
    );
  }, [setores, termo]);

  const totalPacientes = useMemo(() => somaPacientes(setores), [setores]);

  const ultimaAtualizacao = useMemo(() => {
    if (setores.length === 0) return null;
    const maisRecente = setores.reduce((acc, s) =>
      new Date(s.updatedAt) > new Date(acc.updatedAt) ? s : acc
    );
    return new Date(maisRecente.updatedAt);
  }, [setores]);

  function abrirBloco(hospital: string, tipo: Tipo = "ALA") {
    setBusca("");
    setParams({ hospital, tipo });
  }

  function trocarTipo(tipo: Tipo) {
    if (hospitalSel) setParams({ hospital: hospitalSel, tipo });
  }

  function voltarBlocos() {
    setParams({});
  }

  const crumbs = [
    { label: "Home", to: "/", icon: <Home size={13} /> },
    blocoAtual ? { label: "Passagem de Plantão", to: "/postos" } : { label: "Passagem de Plantão" },
    ...(blocoAtual ? [{ label: blocoAtual.hospital }] : []),
  ];

  const listaDoBloco = blocoAtual ? (tipoSel === "UTI" ? blocoAtual.utis : blocoAtual.alas) : [];

  return (
    <div className="space-y-6">
      <header>
        <Breadcrumb crumbs={crumbs} />
        <h1 className="page-title">{blocoAtual ? blocoAtual.hospital : "Passagem de Plantão"}</h1>
        <p className="page-subtitle">
          {blocoAtual
            ? "Escolha a ala ou UTI para acessar os pacientes e registros."
            : "Escolha o hospital para ver as alas e UTIs."}
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_308px] gap-6 items-start">
        {/* ── Coluna principal ──────────── */}
        <div className="order-2 lg:order-1 space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-300" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar ala em todos os hospitais"
                className="input pl-10"
              />
            </div>

            <select
              value={filtro}
              onChange={(e) => setFiltro(e.target.value as Filtro)}
              className="select sm:w-auto w-full sm:max-w-[170px] shrink-0"
            >
              <option value="ativas">Somente ativas</option>
              <option value="todas">Todas</option>
            </select>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="skeleton h-40" />
              <div className="skeleton h-40" />
            </div>
          ) : isError ? (
            <div className="card border-red-200 bg-red-50 text-red-700">
              Não foi possível carregar as alas.
            </div>
          ) : termo ? (
            // ── Busca: procura em todos os blocos ──
            resultadosBusca.length === 0 ? (
              <div className="panel py-14 text-center text-sm text-ink-400">Nenhuma ala encontrada para essa busca.</div>
            ) : (
              <GradeSetores itens={resultadosBusca} mostrarHospital />
            )
          ) : !blocoAtual ? (
            // ── Nível 1: blocos ──
            blocos.length === 0 ? (
              <div className="panel py-14 text-center text-sm text-ink-400">Nenhuma ala disponível.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {blocos.map((b) => {
                  const criticos = somaCriticos(b.itens);
                  return (
                    <div key={b.hospital} className="panel shadow-card p-6 flex flex-col gap-5 transition-all duration-150 hover:shadow-soft hover:border-brand/30">
                      <button type="button" onClick={() => abrirBloco(b.hospital)} className="flex items-start gap-4 text-left">
                        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl2 bg-brand-soft text-brand-dark">
                          <Building2 size={26} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-400">Hospital</span>
                          <span className="block font-bold text-ink-900 text-xl leading-tight">{b.hospital}</span>
                          <span className="mt-1 flex items-center gap-2 text-[13px] text-ink-500 tabular-nums">
                            {somaPacientes(b.itens)} pacientes internados
                            {criticos > 0 && <span className="badge-critica">{criticos} crítico{criticos > 1 ? "s" : ""}</span>}
                          </span>
                        </span>
                        <ChevronRight size={20} className="text-ink-300 mt-1" />
                      </button>

                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => abrirBloco(b.hospital, "ALA")}
                          disabled={b.alas.length === 0}
                          className="rounded-xl border border-ink-100 bg-ink-50/60 px-4 py-3 text-left hover:border-brand/30 hover:bg-brand-soft/40 transition disabled:opacity-40"
                        >
                          <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-ink-500">
                            <BedDouble size={15} /> Alas
                          </span>
                          <span className="block mt-1 text-lg font-bold text-ink-800 tabular-nums">{b.alas.length}</span>
                          <span className="block text-[12px] text-ink-400 tabular-nums">{somaPacientes(b.alas)} pacientes</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => abrirBloco(b.hospital, "UTI")}
                          disabled={b.utis.length === 0}
                          className="rounded-xl border border-ink-100 bg-ink-50/60 px-4 py-3 text-left hover:border-brand/30 hover:bg-brand-soft/40 transition disabled:opacity-40"
                        >
                          <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-ink-500">
                            <HeartPulse size={15} /> UTIs
                          </span>
                          <span className="block mt-1 text-lg font-bold text-ink-800 tabular-nums">{b.utis.length}</span>
                          <span className="block text-[12px] text-ink-400 tabular-nums">{somaPacientes(b.utis)} pacientes</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            // ── Nível 2: dentro do bloco, abas Alas / UTIs ──
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-xl bg-ink-100 p-1">
                  {(["ALA", "UTI"] as Tipo[]).map((t) => {
                    const qtd = t === "UTI" ? blocoAtual.utis.length : blocoAtual.alas.length;
                    const ativo = tipoSel === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => trocarTipo(t)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition ${
                          ativo ? "bg-white text-brand-dark shadow-sm" : "text-ink-500 hover:text-ink-700"
                        }`}
                      >
                        {t === "UTI" ? <HeartPulse size={15} /> : <BedDouble size={15} />}
                        {t === "UTI" ? "UTIs" : "Alas"}
                        <span className="tabular-nums text-ink-400">({qtd})</span>
                      </button>
                    );
                  })}
                </div>

                <button type="button" onClick={voltarBlocos} className="btn-ghost !py-1.5 !px-3 text-[13px]">
                  <ChevronLeft size={15} />
                  Trocar hospital
                </button>
              </div>

              {listaDoBloco.length === 0 ? (
                <div className="panel py-14 text-center text-sm text-ink-400">
                  Nenhuma {tipoSel === "UTI" ? "UTI" : "ala"} cadastrada neste hospital.
                </div>
              ) : (
                <GradeSetores itens={listaDoBloco} />
              )}
            </div>
          )}
        </div>

        {/* ── Coluna lateral: resumo e avisos ──────────────────── */}
        <aside className="order-1 lg:order-2 space-y-4 lg:sticky lg:top-8">
          <div className="panel shadow-card p-5">
            <h2 className="text-[11px] font-bold text-ink-400 uppercase tracking-wider mb-4">
              Resumo de acesso
            </h2>

            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-dark">
                  <Building2 size={16} />
                </span>
                <div className="min-w-0">
                  <div className="font-bold text-ink-800 text-[13.5px] leading-tight">
                    {setores.length} {setores.length === 1 ? "ala disponível" : "alas disponíveis"}
                  </div>
                  <div className="text-[12px] text-ink-400 truncate">
                    Em {blocos.length} {blocos.length === 1 ? "hospital" : "hospitais"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-dark">
                  <Users size={16} />
                </span>
                <div className="min-w-0">
                  <div className="font-bold text-ink-800 text-[13.5px] leading-tight">
                    {totalPacientes} paciente{totalPacientes === 1 ? "" : "s"} ativo{totalPacientes === 1 ? "" : "s"}
                  </div>
                  <div className="text-[12px] text-ink-400 truncate">Somando todas as alas</div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-dark">
                  <ShieldCheck size={16} />
                </span>
                <div className="min-w-0">
                  <div className="font-bold text-ink-800 text-[13.5px] leading-tight">Acesso por ala</div>
                  <div className="text-[12px] text-ink-400 truncate">Visualização restrita ao setor</div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-dark">
                  <Clock size={16} />
                </span>
                <div className="min-w-0">
                  <div className="font-bold text-ink-800 text-[13.5px] leading-tight">Última atualização</div>
                  <div className="text-[12px] text-ink-400 truncate">
                    {ultimaAtualizacao
                      ? `${ultimaAtualizacao.toLocaleDateString("pt-BR")} às ${ultimaAtualizacao.toLocaleTimeString(
                          "pt-BR",
                          { hour: "2-digit", minute: "2-digit" }
                        )}`
                      : "—"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="info-banner">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-blue-100 text-blue-600">
              <Lock size={14} />
            </span>
            <div>
              <div className="font-bold text-blue-900 text-[13px]">Acesso restrito por ala</div>
              <div className="text-[12px] text-blue-700/80 mt-0.5 leading-relaxed">
                Os dados clínicos são exibidos somente após a entrada na ala selecionada.
              </div>
            </div>
          </div>

          <div className="info-banner bg-amber-50/70 border-amber-100">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-600">
              <Lightbulb size={14} />
            </span>
            <div className="text-[12px] text-amber-800/90 leading-relaxed pt-1">
              Escolha o hospital, depois Alas ou UTIs, e entre na ala para realizar a passagem de plantão.
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

// Grade de cards das alas — usada dentro do bloco e no resultado da busca.
function GradeSetores({ itens, mostrarHospital }: { itens: SetorComStats[]; mostrarHospital?: boolean }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {itens.map((s) => (
        <div
          key={s.id}
          className={`group panel shadow-card p-5 flex flex-col transition-all duration-150 hover:shadow-soft ${
            s.active ? "hover:border-brand/30" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div
              className={`inline-flex h-10 min-w-[2.75rem] shrink-0 items-center justify-center rounded-xl px-3 text-[11px] font-extrabold uppercase tracking-wide leading-none whitespace-nowrap ${s.active ? "bg-brand-soft text-brand-dark" : "bg-ink-100 text-ink-400"}`}
            >
              {s.codigo}
            </div>
            <span className={s.active ? "badge-ativa" : "badge-inativa"}>
              {s.active ? "Ativa" : "Inativa"}
            </span>
          </div>

          <div className="mt-3.5 flex-1">
            <div className="font-bold text-ink-800 text-[15px]">{s.nome}</div>
            {mostrarHospital && (
              <div className="text-[12px] text-ink-400 mt-0.5">
                {hospitalDe(s)} · {tipoDe(s) === "UTI" ? "UTI" : "Ala"}
              </div>
            )}
          </div>

          <div className="mt-4 pt-3.5 border-t border-ink-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 text-[12.5px] font-medium text-ink-500">
              <span className="tabular-nums">
                {s.pacientesAtivos} paciente{s.pacientesAtivos === 1 ? "" : "s"}
              </span>
              {s.criticos > 0 && (
                <span className="badge-critica shrink-0">{s.criticos} crítico{s.criticos > 1 ? "s" : ""}</span>
              )}
            </div>

            <Link to={`/postos/${s.id}`} className="btn-primary !py-2 !px-3.5 text-[13px] shrink-0">
              Abrir
              <ChevronRight size={15} />
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
