import { useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import {
  Search,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  ChevronsDownUp,
  ChevronsUpDown,
  Printer,
  RefreshCw,
  Plus,
  LayoutGrid,
  ChevronLeft,
} from "lucide-react";
import { Breadcrumb } from "../components/RecordNav";
import { extrairNumeroPosto, postoLabel, postoPorLeito } from "../lib/folders";

interface PacienteMV {
  atendimento: string | number;
  paciente: string;
  leito?: string | null;
  idade?: number | null;
  convenio?: string | null;
  dt_admissao?: string | null;
}

interface LinhaPaciente {
  atendimento: string;
  paciente: string;
  leito: string | null;
  idade: number | null;
  convenio: string | null;
  dtAdmissao: string | null;
  plantao: any | null;
  posto: number | null;
  constaNoMv: boolean;
}

type FiltroPosto = "todos" | "sem" | number;

const LABEL_TURNO: Record<string, string> = { MANHA: "Manhã", TARDE: "Tarde", NOITE: "Noite" };
const LABEL_STATUS: Record<string, string> = { ESTAVEL: "Estável", INSTAVEL: "Instável", AGUARDANDO: "Aguardando", ALTA: "Alta" };
const LABEL_PRIORIDADE: Record<string, string> = { BAIXA: "Baixa", MEDIA: "Média", ALTA: "Alta", CRITICA: "Crítica" };
const LABEL_NIVEL_CONSCIENCIA: Record<string, string> = { COTE: "Consciente/Orientado", INCONSCIENTE: "Inconsciente", SEDADO: "Sedado", AGITADO: "Agitado" };
const LABEL_GRAU_DEPENDENCIA: Record<string, string> = { MINIMOS: "Cuidados mínimos", INTERMEDIARIOS: "Intermediário", ALTA_DEPENDENCIA: "Alta dependência", SEMI_INTENSIVO: "Semi-intensivo", INTENSIVO: "Intensivo" };

function badgePrioridade(p: string | null) {
  if (!p) return "badge-inativa";
  return { BAIXA: "badge-baixa", MEDIA: "badge-media", ALTA: "badge-alta", CRITICA: "badge-critica" }[p] ?? "badge-inativa";
}

function badgeStatus(s: string | null) {
  if (!s) return "badge-inativa";
  return { ESTAVEL: "badge-baixa", INSTAVEL: "badge-critica", AGUARDANDO: "badge-media", ALTA: "badge-inativa" }[s] ?? "badge-inativa";
}

function formatarData(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR");
}

function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function pendenciasDoPlantao(p: any): string[] {
  const itens: string[] = [];
  if (p.pendPrescricao) itens.push("Prescrição");
  if (p.pendAvaliacaoEspec) itens.push(`Avaliação especializada${p.pendAvaliacaoEspecDesc ? `: ${p.pendAvaliacaoEspecDesc}` : ""}`);
  if (p.pendExame) itens.push(`Exame${p.pendExameDesc ? `: ${p.pendExameDesc}` : ""}`);
  if (p.pendTransferencia) itens.push("Transferência");
  return itens;
}

function csvEscape(v: string) {
  const s = String(v ?? "");
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Tela da ala: lista TODOS os pacientes internados (direto do MV), igual à
// tela "Internação" do MVPEP. Quem já tem passagem registrada e ativa
// aparece marcado, mostra um resumo clínico expansível e leva pra editar a
// ficha; quem ainda não tem, leva pra criar uma nova já preenchida com os
// dados do MV.
export default function PlantoesListPage() {
  const { setorId } = useParams();
  const nav = useNavigate();

  const [busca, setBusca] = useState("");
  // Posto escolhido fica na URL (?posto=1|2|sem|todos) pra o "voltar" do
  // navegador e o retorno da ficha caírem no mesmo posto. Sem ?posto, a ala
  // que usa postos abre primeiro a escolha do posto (pastas), não a lista.
  const [params, setParams] = useSearchParams();
  const postoParamUrl = params.get("posto");
  const filtroPosto: FiltroPosto =
    postoParamUrl === "sem" ? "sem" : postoParamUrl && /^\d+$/.test(postoParamUrl) ? Number(postoParamUrl) : "todos";
  function setFiltroPosto(f: FiltroPosto) {
    setParams(f === "todos" ? { posto: "todos" } : { posto: String(f) }, { replace: false });
  }
  function voltarParaPostos() {
    setParams({});
  }
  const [atendimentoManual, setAtendimentoManual] = useState("");
  const [buscandoManual, setBuscandoManual] = useState(false);
  const [erroManual, setErroManual] = useState<string | null>(null);
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());

  const manualRef = useRef<HTMLInputElement>(null);

  const { data: setoresData } = useQuery({
    queryKey: ["setores"],
    queryFn: async () => (await api.get("/setores")).data,
  });

  const setor = useMemo(() => {
    const raw = Array.isArray(setoresData)
      ? setoresData
      : Array.isArray(setoresData?.items)
        ? setoresData.items
        : [];
    return raw.find((s: any) => s.id === setorId);
  }, [setoresData, setorId]);

  const setorCarregado = !!setor;
  const usaPostos = !!setor?.usaPostos;
  const cdUnidInt: number | null = setor?.cdUnidInt ?? null;
  // Ala dividida em postos pelo número do leito (ex.: 6º andar 601–614 =
  // Posto 1). Com corte, o leito ATUAL do MV manda — se o paciente mudou de
  // leito, ele aparece no posto novo mesmo com ficha antiga.
  const postoCorte: number | null = usaPostos ? setor?.postoCorte ?? null : null;

  // Fonte da verdade de quem está internado agora, direto do MV.
  const { data: internadosResponse, isLoading: loadingMv, isError: erroMv, refetch: refetchMv } = useQuery({
    queryKey: ["oracle-unidade-internados", cdUnidInt],
    queryFn: async () => (await api.get(`/oracle/unidade/${cdUnidInt}/internados`)).data,
    enabled: !!cdUnidInt,
  });

  // Passagens já registradas no nosso banco pra essa ala — usadas pra marcar
  // quem já tem ficha em andamento, mostrar o resumo clínico e abrir a
  // edição em vez de criar uma nova.
  const { data: pacientesData, isLoading: loadingPacientes, refetch: refetchPlantoes } = useQuery({
    queryKey: ["plantoes", setorId],
    queryFn: async () => (await api.get("/plantoes", { params: { setorId, pageSize: 200 } })).data,
    enabled: !!setorId && setorCarregado,
  });

  const registradosAtivos = useMemo(() => {
    return (pacientesData?.items ?? []).filter((p: any) => {
      const status = String(p.status ?? "").toUpperCase();
      return status !== "ALTA" && status !== "FINALIZADO";
    });
  }, [pacientesData]);

  const linhas: LinhaPaciente[] = useMemo(() => {
    const internadosMv: PacienteMV[] = internadosResponse?.data ?? [];
    const plantaoPorAtendimento = new Map<string, any>();
    for (const p of registradosAtivos) plantaoPorAtendimento.set(String(p.atendimento), p);

    const vistos = new Set<string>();
    const doMv: LinhaPaciente[] = internadosMv.map((p) => {
      const atendStr = String(p.atendimento);
      vistos.add(atendStr);
      const plantao = plantaoPorAtendimento.get(atendStr) ?? null;
      return {
        atendimento: atendStr,
        paciente: p.paciente,
        leito: p.leito ?? null,
        idade: p.idade ?? null,
        convenio: p.convenio ?? null,
        dtAdmissao: p.dt_admissao ?? null,
        plantao,
        posto: postoPorLeito(p.leito, postoCorte) ?? extrairNumeroPosto(plantao?.posto),
        constaNoMv: true,
      };
    });

    // Passagens ativas que o MV não trouxe agora (unidade sem mapeamento,
    // Oracle fora do ar, ou paciente já com alta no MV mas ainda ativo aqui)
    // continuam visíveis, só marcadas — pra não sumir da tela sem explicação.
    const orfaos: LinhaPaciente[] = registradosAtivos
      .filter((p: any) => !vistos.has(String(p.atendimento)))
      .map((p: any) => ({
        atendimento: String(p.atendimento),
        paciente: p.paciente,
        leito: p.leito ?? null,
        idade: null,
        convenio: null,
        dtAdmissao: null,
        plantao: p,
        posto: postoPorLeito(p.leito, postoCorte) ?? extrairNumeroPosto(p.posto),
        constaNoMv: false,
      }));

    return [...doMv, ...orfaos];
  }, [internadosResponse, registradosAtivos, postoCorte]);

  // Resumo do cabeçalho do form oficial FOR_GEF.02 — total de internados e
  // contagem por grau de dependência (Fugulin) da ala inteira. Sai da mesma
  // lista da tela (internados do MV + fichas ativas), então o total bate
  // com os pacientes listados mesmo antes de alguém ter passagem registrada.
  const resumoDependencia = useMemo(() => {
    const grau = (g: string) => linhas.filter((l) => l.plantao?.grauDependencia === g).length;
    return {
      total: linhas.length,
      minimos: grau("MINIMOS"),
      intermediarios: grau("INTERMEDIARIOS"),
      altaDependencia: grau("ALTA_DEPENDENCIA"),
      semiIntensivo: grau("SEMI_INTENSIVO"),
      intensivo: grau("INTENSIVO"),
    };
  }, [linhas]);

  const numerosDePosto = useMemo(() => {
    const nums = new Set<number>();
    linhas.forEach((l) => { if (l.posto) nums.add(l.posto); });
    if (nums.size === 0) { nums.add(1); nums.add(2); }
    return Array.from(nums).sort((a, b) => a - b);
  }, [linhas]);

  // Tela de escolha do posto: ala com postos e nenhum posto escolhido ainda.
  const escolhendoPosto = usaPostos && postoParamUrl == null;
  const resumoPostos = useMemo(() => {
    const itens = numerosDePosto.map((n) => {
      const doPosto = linhas.filter((l) => l.posto === n);
      return {
        chave: String(n),
        numero: n as number | "sem",
        titulo: postoLabel(n),
        total: doPosto.length,
        semPassagem: doPosto.filter((l) => !l.plantao).length,
        criticos: doPosto.filter((l) => l.plantao?.prioridade === "CRITICA").length,
      };
    });
    const semPosto = linhas.filter((l) => l.posto == null);
    if (semPosto.length > 0) {
      itens.push({
        chave: "sem",
        numero: "sem",
        titulo: "Sem posto",
        total: semPosto.length,
        semPassagem: semPosto.filter((l) => !l.plantao).length,
        criticos: semPosto.filter((l) => l.plantao?.prioridade === "CRITICA").length,
      });
    }
    return itens;
  }, [numerosDePosto, linhas]);

  const linhasFiltradas = useMemo(() => {
    let base = linhas;
    if (usaPostos && filtroPosto !== "todos") {
      base = filtroPosto === "sem"
        ? base.filter((l) => l.posto == null)
        : base.filter((l) => l.posto === filtroPosto);
    }
    const termo = busca.trim().toLowerCase();
    if (!termo) return base;
    return base.filter(
      (l) =>
        l.paciente.toLowerCase().includes(termo) ||
        l.atendimento.includes(termo) ||
        String(l.leito ?? "").toLowerCase().includes(termo)
    );
  }, [linhas, usaPostos, filtroPosto, busca]);

  const idsComPlantao = useMemo(
    () => linhasFiltradas.filter((l) => l.plantao).map((l) => l.plantao.id as string),
    [linhasFiltradas]
  );

  function abrirLinha(l: LinhaPaciente) {
    if (l.plantao) nav(`/plantoes/${l.plantao.id}`);
    else nav(`/postos/${setorId}/novo/${l.atendimento}`);
  }

  function toggleExpandido(id: string) {
    setExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function abrirTodos() {
    setExpandidos(new Set(idsComPlantao));
  }

  function recolherTodos() {
    setExpandidos(new Set());
  }

  function focarBuscaManual() {
    manualRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    manualRef.current?.focus();
  }

  function exportarCsv() {
    const cabecalho = ["Paciente", "Atendimento", "Leito", "Posto", "Convênio", "Prioridade", "Status", "Cadastrado por"];
    const linhasCsv = linhasFiltradas.map((l) => [
      l.paciente,
      l.atendimento,
      l.leito ?? "",
      l.posto ? postoLabel(l.posto) : "",
      l.convenio ?? "",
      l.plantao?.prioridade ? (LABEL_PRIORIDADE[l.plantao.prioridade] ?? l.plantao.prioridade) : "",
      l.plantao?.status ? (LABEL_STATUS[l.plantao.status] ?? l.plantao.status) : "Sem passagem",
      l.plantao?.criadoPor?.fullName ?? "",
    ]);
    const csv = [cabecalho, ...linhasCsv].map((linha) => linha.map(csvEscape).join(";")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${setor?.codigo ?? "ala"}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function buscarManual() {
    const codigo = atendimentoManual.trim();
    if (!codigo || codigo.length < 3) { setErroManual("Informe um número de atendimento válido."); return; }
    setBuscandoManual(true);
    setErroManual(null);
    try {
      await api.get(`/oracle/atendimento/${codigo}`);
      nav(`/postos/${setorId}/novo/${codigo}`);
    } catch {
      setErroManual("Atendimento não encontrado no MV.");
    } finally {
      setBuscandoManual(false);
    }
  }

  const carregando = !setorCarregado || (!!cdUnidInt && loadingMv) || loadingPacientes;

  const subtitulo = escolhendoPosto
    ? "Escolha o posto para ver os pacientes e fazer a passagem de plantão."
    : usaPostos && filtroPosto !== "todos"
    ? `Pacientes ativos do ${filtroPosto === "sem" ? "grupo sem posto definido" : postoLabel(filtroPosto as number)}.`
    : "Pacientes internados nesta ala. Selecione um paciente para iniciar ou continuar a passagem de plantão.";

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <Breadcrumb
            crumbs={[
              { label: "Passagem de Plantão", to: "/postos" },
              ...(setor?.hospital
                ? [{ label: setor.hospital, to: `/postos?hospital=${encodeURIComponent(setor.hospital)}&tipo=${setor.tipo === "UTI" ? "UTI" : "ALA"}` }]
                : []),
              { label: setor?.codigo ?? "…" },
              ...(usaPostos && filtroPosto !== "todos"
                ? [{ label: filtroPosto === "sem" ? "Sem posto" : postoLabel(filtroPosto as number) }]
                : []),
            ]}
          />
          <h1 className="page-title">{setor?.nome ?? "Carregando…"}</h1>
          <p className="page-subtitle">{subtitulo}</p>
        </div>

        <button type="button" onClick={focarBuscaManual} className="btn-primary shrink-0">
          <Plus size={16} />
          Nova passagem
        </button>
      </header>

      {setorCarregado && !carregando && (
        <div className="flex flex-wrap gap-3">
          <div className="panel px-4 py-2.5 flex items-baseline gap-2">
            <span className="text-[11px] font-bold text-ink-400 uppercase tracking-wide">Total internados</span>
            <span className="text-lg font-bold text-ink-800">{resumoDependencia.total}</span>
          </div>
          <div className="panel px-4 py-2.5 flex items-baseline gap-2">
            <span className="text-[11px] font-bold text-ink-400 uppercase tracking-wide">Cuidados mínimos</span>
            <span className="text-lg font-bold text-ink-800">{resumoDependencia.minimos}</span>
          </div>
          <div className="panel px-4 py-2.5 flex items-baseline gap-2">
            <span className="text-[11px] font-bold text-ink-400 uppercase tracking-wide">Intermediários</span>
            <span className="text-lg font-bold text-ink-800">{resumoDependencia.intermediarios}</span>
          </div>
          <div className="panel px-4 py-2.5 flex items-baseline gap-2">
            <span className="text-[11px] font-bold text-ink-400 uppercase tracking-wide">Alta dependência</span>
            <span className="text-lg font-bold text-ink-800">{resumoDependencia.altaDependencia}</span>
          </div>
          {resumoDependencia.semiIntensivo > 0 && (
            <div className="panel px-4 py-2.5 flex items-baseline gap-2">
              <span className="text-[11px] font-bold text-ink-400 uppercase tracking-wide">Semi-intensivo</span>
              <span className="text-lg font-bold text-ink-800">{resumoDependencia.semiIntensivo}</span>
            </div>
          )}
          {resumoDependencia.intensivo > 0 && (
            <div className="panel px-4 py-2.5 flex items-baseline gap-2">
              <span className="text-[11px] font-bold text-ink-400 uppercase tracking-wide">Intensivo</span>
              <span className="text-lg font-bold text-ink-800">{resumoDependencia.intensivo}</span>
            </div>
          )}
        </div>
      )}

      {setorCarregado && !cdUnidInt && (
        <div className="card border-amber-200 bg-amber-50 text-amber-800 flex items-start gap-3">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold">Esta ala ainda não está configurada para listagem automática de internados.</p>
            <p className="mt-1">A lista abaixo mostra só as passagens já registradas. Use a busca manual no fim da página pra iniciar uma nova.</p>
          </div>
        </div>
      )}

      {setorCarregado && cdUnidInt && erroMv && (
        <div className="card border-red-200 bg-red-50 text-red-700">
          Não foi possível carregar os pacientes internados do MV agora. A lista abaixo mostra só as passagens já registradas.
        </div>
      )}

      {escolhendoPosto ? (
        // ── Escolha do posto (pastas), igual à escolha de hospital/ala ──
        carregando ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="skeleton h-36" />
            <div className="skeleton h-36" />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {resumoPostos.map((p) => (
                <button
                  key={p.chave}
                  type="button"
                  onClick={() => setFiltroPosto(p.numero)}
                  className="panel shadow-card p-5 text-left flex flex-col gap-3 transition-all duration-150 hover:shadow-soft hover:border-brand/30"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-3">
                      <span className="grid h-11 w-11 place-items-center rounded-xl2 bg-brand-soft text-brand-dark font-extrabold text-[15px]">
                        {p.numero === "sem" ? "—" : p.numero}
                      </span>
                      <span className="font-bold text-ink-900 text-lg">{p.titulo}</span>
                    </span>
                    <ChevronRight size={20} className="text-ink-300" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-500 tabular-nums">
                    <span>{p.total} paciente{p.total === 1 ? "" : "s"}</span>
                    {p.semPassagem > 0 && (
                      <span className="badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">{p.semPassagem} sem passagem</span>
                    )}
                    {p.criticos > 0 && <span className="badge-critica">{p.criticos} crítico{p.criticos > 1 ? "s" : ""}</span>}
                  </div>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setFiltroPosto("todos")} className="btn-ghost !py-1.5 !px-3 text-[13px]">
              <LayoutGrid size={14} />
              Ver todos os pacientes da ala ({linhas.length})
            </button>
          </div>
        )
      ) : (
      <>
      {/* Barra de ações */}
      <div className="panel px-3 py-2.5 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {usaPostos && (
            <>
              <button type="button" onClick={voltarParaPostos} className="btn-ghost !py-1.5 !px-3 text-[13px]">
                <ChevronLeft size={14} />
                Postos
              </button>
              <div className="w-px h-6 bg-ink-100 mx-1" />
            </>
          )}
          <button type="button" onClick={abrirTodos} disabled={idsComPlantao.length === 0} className="btn-ghost !py-1.5 !px-3 text-[13px] disabled:opacity-40">
            <ChevronsUpDown size={14} />
            Abrir todos
          </button>
          <button type="button" onClick={recolherTodos} disabled={expandidos.size === 0} className="btn-ghost !py-1.5 !px-3 text-[13px] disabled:opacity-40">
            <ChevronsDownUp size={14} />
            Recolher todos
          </button>

          <div className="w-px h-6 bg-ink-100 mx-1" />

          <button type="button" onClick={exportarCsv} className="btn-ghost !py-1.5 !px-3 text-[13px]">
            <Printer size={14} />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={() => { refetchMv(); refetchPlantoes(); }}
            className="btn-ghost !py-1.5 !px-3 text-[13px]"
          >
            <RefreshCw size={14} />
            Atualizar
          </button>
        </div>

        <div className="flex-1" />

        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <div className="relative sm:w-72">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-300" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, atendimento ou leito"
              className="input pl-10 !py-2"
            />
          </div>

          {usaPostos && (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setFiltroPosto("todos")} className={`badge ${filtroPosto === "todos" ? "bg-brand-soft text-brand-dark ring-1 ring-inset ring-brand/15" : "bg-ink-100 text-ink-500"}`}>Todos</button>
              {numerosDePosto.map((n) => (
                <button key={n} type="button" onClick={() => setFiltroPosto(n)} className={`badge ${filtroPosto === n ? "bg-brand-soft text-brand-dark ring-1 ring-inset ring-brand/15" : "bg-ink-100 text-ink-500"}`}>{postoLabel(n)}</button>
              ))}
              <button type="button" onClick={() => setFiltroPosto("sem")} className={`badge ${filtroPosto === "sem" ? "bg-brand-soft text-brand-dark ring-1 ring-inset ring-brand/15" : "bg-ink-100 text-ink-500"}`}>Sem posto</button>
            </div>
          )}
        </div>
      </div>

      {carregando ? (
        <div className="skeleton h-40" />
      ) : linhasFiltradas.length === 0 ? (
        <div className="panel py-14 text-center text-sm text-ink-400">
          {busca || filtroPosto !== "todos" ? "Nenhum paciente encontrado para esse filtro." : "Nenhum paciente internado nesta ala no momento."}
        </div>
      ) : (
        <div className="panel shadow-card divide-y divide-ink-50 overflow-hidden">
          <div className="hidden md:grid grid-cols-[24px_1.6fr_0.9fr_0.9fr_0.8fr_0.9fr_0.9fr_1.2fr_1.2fr_100px] gap-3 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-ink-400 bg-ink-50/60">
            <span />
            <span>Paciente</span>
            <span>Atend.</span>
            <span>Leito</span>
            {usaPostos ? <span>Posto</span> : <span>Convênio</span>}
            <span>Prioridade</span>
            <span>Status</span>
            <span>Cadastrado por</span>
            <span>Última alteração</span>
            <span className="text-right">Ações</span>
          </div>

          {linhasFiltradas.map((l) => {
            const p = l.plantao;
            const aberto = p ? expandidos.has(p.id) : false;
            const ultimaVersao = p?.versions?.[0];

            return (
              <div key={l.atendimento}>
                <div
                  className={`grid grid-cols-2 md:grid-cols-[24px_1.6fr_0.9fr_0.9fr_0.8fr_0.9fr_0.9fr_1.2fr_1.2fr_100px] gap-3 px-4 py-3 items-center text-sm ${p ? "cursor-pointer hover:bg-brand-soft/30" : ""}`}
                  onClick={() => p && toggleExpandido(p.id)}
                >
                  <span className="hidden md:flex items-center justify-center text-ink-300">
                    {p ? (aberto ? <ChevronDown size={16} /> : <ChevronRight size={16} />) : null}
                  </span>

                  <span className="col-span-2 md:col-span-1 font-semibold text-ink-800">{l.paciente}</span>
                  <span className="text-ink-500">{l.atendimento}</span>
                  <span className="text-ink-500">{l.leito ?? "—"}</span>

                  {usaPostos ? (
                    <span className="text-ink-500">{l.posto ? postoLabel(l.posto) : "—"}</span>
                  ) : (
                    <span className="text-ink-500 truncate">{l.convenio ?? "—"}</span>
                  )}

                  <span>
                    {p?.prioridade ? (
                      <span className={badgePrioridade(p.prioridade)}>{LABEL_PRIORIDADE[p.prioridade] ?? p.prioridade}</span>
                    ) : (
                      <span className="text-ink-300">—</span>
                    )}
                  </span>

                  <span>
                    {p ? (
                      <span className={badgeStatus(p.status)}>{p.status ? (LABEL_STATUS[p.status] ?? p.status) : "—"}</span>
                    ) : (
                      <span className="badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">Sem passagem</span>
                    )}
                    {!l.constaNoMv && (
                      <span className="badge bg-ink-100 text-ink-500 ml-1.5" title="Não apareceu na lista de internados do MV agora">Confira alta</span>
                    )}
                  </span>

                  <span className="text-ink-500 text-[13px] leading-tight truncate">
                    {p?.criadoPor?.fullName ?? "—"}
                  </span>

                  <span className="text-ink-500 text-[13px] leading-tight truncate">
                    {ultimaVersao ? `${ultimaVersao.changedByName} · ${formatarData(ultimaVersao.createdAt)}` : (p ? formatarData(p.updatedAt) : "—")}
                  </span>

                  <span className="text-right">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); abrirLinha(l); }}
                      className="btn-primary !py-1.5 !px-3 text-[13px] ml-auto"
                    >
                      {p ? "Abrir" : "Iniciar passagem"}
                      <ChevronRight size={14} />
                    </button>
                  </span>
                </div>

                {p && aberto && (
                  <div className="px-4 pb-4 pt-1 bg-ink-50/40 border-t border-ink-100">
                    <div className="grid md:grid-cols-4 gap-4 text-[13px]">
                      <div>
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400 mb-1.5">Informações clínicas</div>
                        <p className="text-ink-700"><span className="text-ink-400">Diagnóstico: </span>{p.hd || "—"}</p>
                        <p className="text-ink-700 mt-1"><span className="text-ink-400">Alergias: </span>{p.alergia ? (p.alergiaDesc || "Sim") : "Não"}</p>
                        <p className="text-ink-700 mt-1"><span className="text-ink-400">Cuidados: </span>{p.cuidados || "—"}</p>
                      </div>

                      <div>
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400 mb-1.5">Avaliação</div>
                        <p className="text-ink-700"><span className="text-ink-400">Nível de consciência: </span>{p.nivelConsciencia ? (LABEL_NIVEL_CONSCIENCIA[p.nivelConsciencia] ?? p.nivelConsciencia) : "—"}</p>
                        <p className="text-ink-700 mt-1"><span className="text-ink-400">Grau de dependência: </span>{p.grauDependencia ? (LABEL_GRAU_DEPENDENCIA[p.grauDependencia] ?? p.grauDependencia) : "—"}</p>
                        <p className="text-ink-700 mt-1"><span className="text-ink-400">Dieta: </span>{p.tipoDieta || "—"}</p>
                      </div>

                      <div>
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400 mb-1.5">Observações</div>
                        <p className="text-ink-700 whitespace-pre-line">{p.observacoes || "Nenhuma observação registrada."}</p>
                      </div>

                      <div>
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400 mb-1.5">Pendências</div>
                        {pendenciasDoPlantao(p).length > 0 ? (
                          <ul className="list-disc list-inside text-ink-700 space-y-0.5">
                            {pendenciasDoPlantao(p).map((item, i) => <li key={i}>{item}</li>)}
                          </ul>
                        ) : (
                          <p className="text-ink-400">Nenhuma pendência registrada.</p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-ink-100 text-[11.5px] text-ink-400">
                      Última atualização {formatarDataHora(ultimaVersao?.createdAt ?? p.updatedAt)}
                      {(ultimaVersao?.changedByName || p.criadoPor?.fullName) && (
                        <> por {ultimaVersao?.changedByName ?? p.criadoPor?.fullName}</>
                      )}
                      {" · "}
                      {LABEL_TURNO[p.turno] ?? p.turno} de {formatarData(p.dataPlantao)}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      </>
      )}

      <div className="card">
        <h2 className="text-[11px] font-bold text-ink-400 uppercase tracking-wider mb-3">
          Não encontrou o paciente na lista?
        </h2>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-start">
          <input
            ref={manualRef}
            className="input sm:max-w-xs"
            placeholder="Número do atendimento (MV)"
            value={atendimentoManual}
            onChange={(e) => { setAtendimentoManual(e.target.value.replace(/\D/g, "")); setErroManual(null); }}
          />
          <button type="button" onClick={buscarManual} disabled={buscandoManual} className="btn-ghost shrink-0">
            {buscandoManual ? "Buscando..." : "Buscar manualmente"}
          </button>
        </div>
        {erroManual && <p className="text-sm text-red-600 mt-2">{erroManual}</p>}
      </div>
    </div>
  );
}