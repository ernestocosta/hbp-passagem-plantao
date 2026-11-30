import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { api } from "../lib/api";
import { useAuth } from "../hooks/useAuth";
import { gerarRelatorioPdf } from "../lib/relatorioPdf";
import { HOSPITAIS as LISTA_HOSPITAIS, DOM_LUIZ, SAO_JOAO } from "../lib/hospitais";
import {
  FileDown, X, CalendarRange, Activity, BedDouble, AlertTriangle, ClipboardList, Users,
  ShieldAlert, Syringe, Pill, HeartCrack, Siren, FlaskConical, ChevronRight, ChevronLeft, Sun, Sunset, Moon, CalendarDays,
} from "lucide-react";

// ───────────────────────── Tipos ─────────────────────────

type Turno = "MANHA" | "TARDE" | "NOITE";

interface AlaResumo {
  setorId: string; codigo: string; nome: string; hospital: string | null; tipo: string | null;
  internados: number; comPassagemTurno: number; comPassagemHoje: number;
  criticos: number; altaDependencia: number; pendencias: number;
  obitosPeriodo: number | null; obitosTurno: number | null;
}
interface PainelEnfermagem {
  turno: Turno;
  fonteInternados: "MV" | "PASSAGENS";
  internados: number; comPassagemTurno: number; comPassagemHoje: number;
  criticos: number; instaveis: number;
  obitos: { periodo: number; turno: number } | null; // null = MV indisponível
  porAla: AlaResumo[];
  fugulin: Record<"MINIMOS" | "INTERMEDIARIOS" | "ALTA_DEPENDENCIA" | "SEMI_INTENSIVO" | "INTENSIVO" | "SEM_REGISTRO", number>;
  riscos: { queda: number; lpp: number; bronco: number; flebite: number };
  seguranca: { pulseira: number; grades: number; total: number };
  dispositivos: { avp: number; cvc: number; sng: number; sne: number; dreno: number; svd: number };
  protocolos: { sepse: number; news: number; tev: number; avc: number; dorToracica: number; dor: number };
  alertas: { alergia: number; altaVigilancia: number; atb: number };
  pendencias: {
    total: number; prescricao: number; exame: number; avaliacao: number; transferencia: number;
    lista: { id: string; paciente: string; leito: string | null; ala: string; itens: string[]; critico: boolean }[];
  };
  serie: { label: string; MANHA: number; TARDE: number; NOITE: number }[];
  ultimos: {
    id: string; paciente: string; atendimento: string; leito: string | null; turno: Turno; prioridade: string | null; updatedAt: string;
    setor: { codigo: string; nome: string } | null; criadoPor: { fullName: string; username: string } | null;
  }[];
}

const HOSPITAIS = ["Todos", ...LISTA_HOSPITAIS];

const TURNOS: Record<Turno, { label: string; icon: typeof Sun; cor: string }> = {
  // Paleta categórica validada (3 slots, all-pairs OK). Aqua fica abaixo de
  // 3:1 no fundo claro → o gráfico sempre mostra legenda com os totais.
  MANHA: { label: "Manhã", icon: Sun, cor: "#2a78d6" },
  TARDE: { label: "Tarde", icon: Sunset, cor: "#eb6834" },
  NOITE: { label: "Noite", icon: Moon, cor: "#1baf7a" },
};

// Fugulin é ordinal (do menos pro mais dependente) → rampa sequencial de um
// matiz só, do claro pro escuro.
const FUGULIN: { chave: keyof PainelEnfermagem["fugulin"]; label: string; sigla: string; cor: string }[] = [
  { chave: "MINIMOS", label: "Cuidados mínimos", sigla: "CM", cor: "#c7e8c8" },
  { chave: "INTERMEDIARIOS", label: "Intermediários", sigla: "INT", cor: "#8ecf90" },
  { chave: "ALTA_DEPENDENCIA", label: "Alta dependência", sigla: "AD", cor: "#4fa552" },
  { chave: "SEMI_INTENSIVO", label: "Semi-intensivo", sigla: "SI", cor: "#2c6b2f" },
  { chave: "INTENSIVO", label: "Intensivo", sigla: "IN", cor: "#163a18" },
];

function turnoAgora(d = new Date()): Turno {
  const h = d.getHours();
  if (h >= 7 && h < 13) return "MANHA";
  if (h >= 13 && h < 19) return "TARDE";
  return "NOITE";
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

// Data no fuso LOCAL (YYYY-MM-DD). toISOString() é UTC e, em Belém, depois
// das 21h já viraria o dia seguinte.
function dataLocalISO(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function hojeISO(): string {
  return dataLocalISO();
}
function primeiroDiaDoMesISO(): string {
  const d = new Date();
  d.setDate(1);
  return dataLocalISO(d);
}
function somarDias(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  return dataLocalISO(new Date(a, m - 1, d + n));
}
function dataExtenso(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const t = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const dataCurta = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const dataBr = (iso: string) => iso.split("-").reverse().join("/");
// Quantidade de dias do período, contando os dois extremos.
const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000) + 1;

// ───────────────────────── Página ─────────────────────────

export default function DashboardPage() {
  const { user } = useAuth();
  // Sempre abre em hoje; o calendário deixa escolher outro dia ou um período.
  const [periodo, setPeriodo] = useState(() => ({ de: hojeISO(), ate: hojeISO() }));
  const { de, ate } = periodo;
  const [hospital, setHospital] = useState("Todos");
  const [relatorioAberto, setRelatorioAberto] = useState(false);

  const [relogio, setRelogio] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setRelogio(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const hoje = dataLocalISO(relogio);
  const umDia = de === ate;
  const ehHoje = umDia && ate === hoje;
  // Textos que mudam com o período: "hoje" / "09/10" / "01/10 a 09/10".
  const periodoTxt = ehHoje ? "hoje" : umDia ? dataCurta(de) : `${dataCurta(de)} a ${dataCurta(ate)}`;
  const noPeriodo = ehHoje ? "hoje" : umDia ? "no dia" : "no período";
  // Turno: segue o relógio enquanto o usuário não escolher outro.
  const [turnoEscolhido, setTurnoEscolhido] = useState<Turno | null>(null);
  const turno: Turno = turnoEscolhido ?? turnoAgora(relogio);

  const { data: d, isLoading: carregando } = useQuery({
    queryKey: ["dashboard-enfermagem", de, ate, hospital, turno, ehHoje, ehHoje && relogio.getHours() < 7],
    queryFn: async () =>
      (await api.get("/dashboard/enfermagem", {
        params: {
          de, ate, turno, agora: ehHoje ? "1" : "0",
          // Hora local: de madrugada o turno da noite é o que começou ontem.
          ...(ehHoje ? { hora: relogio.getHours() } : {}),
          ...(hospital !== "Todos" ? { hospital } : {}) },
      })).data as PainelEnfermagem,
    refetchInterval: ehHoje ? 60_000 : false,
  });

  const cobertura = d ? pct(d.comPassagemTurno, d.internados) : 0;
  const alasOrdenadas = useMemo(
    () => (d?.porAla ?? []).slice().sort((a, b) => pct(a.comPassagemTurno, a.internados) - pct(b.comPassagemTurno, b.internados)),
    [d],
  );
  const altaDependencia = d ? d.fugulin.ALTA_DEPENDENCIA + d.fugulin.SEMI_INTENSIVO + d.fugulin.INTENSIVO : 0;
  const TurnoIcon = TURNOS[turno].icon;

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Painel da enfermagem</h1>
          <p className="page-subtitle">Como está o plantão agora: cobertura da passagem, gravidade, riscos e pendências.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-xl bg-white border border-ink-100 px-3 py-2 text-[13px] font-semibold text-ink-700 shadow-card">
            <TurnoIcon size={15} style={{ color: TURNOS[turno].cor }} />
            {ehHoje ? "Hoje" : periodoTxt} · turno da {TURNOS[turno].label.toLowerCase()}
            {ehHoje && (
              <span className="text-ink-400 font-normal">· {relogio.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
            )}
          </span>
          <button
            type="button"
            onClick={() => setRelatorioAberto(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-ink-900 text-white text-[13px] font-semibold hover:bg-ink-800 transition shadow-card"
          >
            <FileDown size={15} />
            Gerar relatório
          </button>
        </div>
      </header>

      {/* Filtros — uma linha só, acima de tudo */}
      <div className="flex flex-wrap items-center gap-3">
        <Segmentado opcoes={HOSPITAIS.map((h) => ({ valor: h, label: h }))} valor={hospital} onChange={setHospital} />
        <SeletorPeriodo de={de} ate={ate} hoje={hoje} onChange={(de, ate) => setPeriodo({ de, ate })} />
        <Segmentado
          opcoes={(["MANHA", "TARDE", "NOITE"] as Turno[]).map((t) => ({ valor: t, label: TURNOS[t].label }))}
          valor={turno}
          onChange={(v) => setTurnoEscolhido(v as Turno)}
        />
      </div>

      {carregando || !d ? (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-32" />)}
        </div>
      ) : (
        <>
          {/* Linha 1 — cobertura + números do plantão */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <section className="lg:col-span-2 relative overflow-hidden rounded-2xl bg-brand-gradient text-white p-6 shadow-card">
              <div className="absolute -right-8 -top-8 h-36 w-36 rounded-full bg-white/5" />
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                Cobertura da passagem · {periodoTxt} · turno da {TURNOS[turno].label.toLowerCase()}
              </div>
              <div className="mt-2 flex items-end gap-3">
                <span className="text-[56px] leading-none font-bold tabular-nums">{cobertura}%</span>
                <span className="pb-2 text-sm text-white/75">
                  {d.comPassagemTurno} de {d.internados} pacientes
                </span>
              </div>
              <div className="mt-4 h-2.5 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full rounded-full bg-white" style={{ width: `${cobertura}%` }} />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-white/75">
                <span>
                  <b className="text-white">{d.internados - d.comPassagemTurno}</b> {ehHoje ? "ainda sem passagem neste turno" : "ficaram sem passagem neste turno"}
                </span>
                <span><b className="text-white">{d.comPassagemHoje}</b> com ficha {noPeriodo}</span>
              </div>
              <div className="mt-2 text-[11px] text-white/50">
                {d.fonteInternados === "MV"
                  ? "Internados direto do MV"
                  : ehHoje
                    ? "Internados estimados pelas fichas (MV indisponível)"
                    : umDia
                      ? "Dia anterior: base = pacientes com ficha naquele dia (o MV só mostra os internados de agora)"
                      : "Período: base = pacientes com ficha no período (o MV só mostra os internados de agora)"}
              </div>
            </section>

            <div className="lg:col-span-3 grid grid-cols-2 lg:grid-cols-6 gap-4">
              <Kpi
                className="lg:col-span-3"
                icon={BedDouble}
                rotulo={ehHoje ? "Internados agora" : umDia ? "Pacientes no dia" : "Pacientes no período"}
                valor={d.internados}
                nota={`em ${d.porAla.length} alas/UTIs`}
              />
              <KpiObitos
                className="lg:col-span-3"
                obitos={d.obitos}
                rotuloTotal={`Total ${noPeriodo}`}
                rotuloTurno={`Turno da ${TURNOS[turno].label.toLowerCase()}`}
              />
              <Kpi
                className="lg:col-span-2"
                icon={AlertTriangle}
                rotulo="Pacientes críticos"
                valor={d.criticos}
                nota={`${d.instaveis} instáve${d.instaveis === 1 ? "l" : "is"}`}
                alerta={d.criticos > 0}
              />
              <Kpi className="lg:col-span-2" icon={Activity} rotulo="Alta dependência" valor={altaDependencia} nota={`${pct(altaDependencia, d.comPassagemHoje)}% dos avaliados (AD + SI + IN)`} />
              <Kpi className="col-span-2 lg:col-span-2" icon={ClipboardList} rotulo="Pacientes com pendência" valor={d.pendencias.total} nota={`${d.pendencias.exame} exame · ${d.pendencias.prescricao} prescrição`} />
            </div>
          </div>

          {/* Linha 2 — cobertura por ala + Fugulin */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <section className="card !p-0 xl:col-span-2 overflow-hidden">
              <div className="px-5 pt-5 pb-3">
                <Titulo>Passagem por ala</Titulo>
                <p className="text-[12px] text-ink-500 mt-0.5">Ordenado pelas alas com menor cobertura no turno — é por onde começar.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="text-[10.5px] uppercase tracking-wider text-ink-400 border-y border-ink-100 bg-ink-50/50">
                      <th className="text-left font-bold px-5 py-2">Ala</th>
                      <th className="text-right font-bold px-3 py-2">Internados</th>
                      <th className="text-left font-bold px-3 py-2 w-[32%]">Passagem no turno</th>
                      <th className="text-right font-bold px-3 py-2">Críticos</th>
                      <th className="text-right font-bold px-3 py-2">Alta dep.</th>
                      <th className="text-right font-bold px-3 py-2" title={`Óbitos ${noPeriodo} (todos os turnos)`}>Óbitos</th>
                      <th className="text-right font-bold px-5 py-2">Pend.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-50">
                    {alasOrdenadas.map((a) => {
                      const c = pct(a.comPassagemTurno, a.internados);
                      const corBarra = c >= 80 ? "bg-brand" : c >= 50 ? "bg-amber-500" : "bg-red-500";
                      return (
                        <tr key={a.setorId} className="hover:bg-brand-soft/30">
                          <td className="px-5 py-2.5">
                            <Link to={`/postos/${a.setorId}`} className="group flex items-center gap-2">
                              <span className="font-bold text-brand-dark text-[12px] w-[72px] truncate">{a.codigo}</span>
                              <span className="text-ink-700 truncate group-hover:underline">{a.nome}</span>
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-ink-700">{a.internados}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2" title={`${a.comPassagemTurno} de ${a.internados} com passagem no turno`}>
                              <div className="h-2 flex-1 rounded-full bg-ink-100 overflow-hidden">
                                <div className={`h-full rounded-full ${corBarra}`} style={{ width: `${c}%` }} />
                              </div>
                              <span className="w-[74px] text-right tabular-nums text-ink-600">
                                <b className="text-ink-800">{c}%</b> <span className="text-ink-400">{a.comPassagemTurno}/{a.internados}</span>
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {a.criticos > 0 ? <span className="badge-critica">{a.criticos}</span> : <span className="text-ink-300">0</span>}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-ink-700">{a.altaDependencia}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {a.obitosPeriodo == null
                              ? <span className="text-ink-300">—</span>
                              : a.obitosPeriodo > 0
                                ? <b className="text-ink-900" title={`${a.obitosTurno ?? 0} no turno`}>{a.obitosPeriodo}</b>
                                : <span className="text-ink-300">0</span>}
                          </td>
                          <td className="px-5 py-2.5 text-right tabular-nums">
                            {a.pendencias > 0 ? <b className="text-amber-700">{a.pendencias}</b> : <span className="text-ink-300">0</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-4 px-5 py-3 border-t border-ink-100 text-[11.5px] text-ink-500">
                <Legenda cor="bg-brand" texto="80% ou mais" />
                <Legenda cor="bg-amber-500" texto="50% a 79%" />
                <Legenda cor="bg-red-500" texto="abaixo de 50%" />
              </div>
            </section>

            <section className="card !p-5">
              <Titulo>Grau de dependência (Fugulin)</Titulo>
              <p className="text-[12px] text-ink-500 mt-0.5">Pacientes avaliados hoje. Base pro dimensionamento da equipe.</p>
              <FugulinBarra fugulin={d.fugulin} />
              <ul className="mt-4 space-y-2">
                {FUGULIN.map((f) => {
                  const v = d.fugulin[f.chave];
                  return (
                    <li key={f.chave} className="flex items-center gap-2.5 text-[13px]">
                      <span className="h-3 w-3 rounded-sm shrink-0" style={{ background: f.cor }} />
                      <span className="text-ink-700 flex-1">{f.label} <span className="text-ink-400">({f.sigla})</span></span>
                      <b className="tabular-nums text-ink-800">{v}</b>
                      <span className="w-10 text-right tabular-nums text-ink-400">{pct(v, d.comPassagemHoje)}%</span>
                    </li>
                  );
                })}
                {d.fugulin.SEM_REGISTRO > 0 && (
                  <li className="flex items-center gap-2.5 text-[13px] pt-1 border-t border-ink-100">
                    <span className="h-3 w-3 rounded-sm shrink-0 border border-dashed border-ink-300" />
                    <span className="text-ink-500 flex-1">Sem grau registrado</span>
                    <b className="tabular-nums text-ink-600">{d.fugulin.SEM_REGISTRO}</b>
                    <span className="w-10" />
                  </li>
                )}
              </ul>
            </section>
          </div>

          {/* Linha 3 — riscos, dispositivos, protocolos */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="card !p-5">
              <Titulo icon={ShieldAlert}>Riscos assistenciais</Titulo>
              <ListaBarras
                total={d.comPassagemHoje}
                itens={[
                  { label: "Risco de queda", valor: d.riscos.queda },
                  { label: "Risco de LPP", valor: d.riscos.lpp },
                  { label: "Risco de flebite", valor: d.riscos.flebite },
                  { label: "Risco de broncoaspiração", valor: d.riscos.bronco },
                ]}
              />
              <div className="mt-4 pt-4 border-t border-ink-100 grid grid-cols-2 gap-3">
                <Adesao label="Pulseira / identificação" valor={d.seguranca.pulseira} total={d.seguranca.total} />
                <Adesao label="Grades elevadas" valor={d.seguranca.grades} total={d.seguranca.total} />
              </div>
            </section>

            <section className="card !p-5">
              <Titulo icon={Syringe}>Dispositivos em uso</Titulo>
              <ListaBarras
                total={d.comPassagemHoje}
                itens={[
                  { label: "AVP (acesso periférico)", valor: d.dispositivos.avp },
                  { label: "CVC (cateter central)", valor: d.dispositivos.cvc },
                  { label: "SVD (sonda vesical)", valor: d.dispositivos.svd },
                  { label: "SNE (sonda enteral)", valor: d.dispositivos.sne },
                  { label: "SNG (sonda gástrica)", valor: d.dispositivos.sng },
                  { label: "Dreno", valor: d.dispositivos.dreno },
                ]}
              />
            </section>

            <section className="card !p-5">
              <Titulo icon={Siren}>Protocolos e alertas</Titulo>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { label: "Sepse", v: d.protocolos.sepse, forte: true },
                  { label: "AVC", v: d.protocolos.avc, forte: true },
                  { label: "Dor torácica", v: d.protocolos.dorToracica, forte: true },
                  { label: "NEWS", v: d.protocolos.news },
                  { label: "TEV", v: d.protocolos.tev },
                  { label: "Dor", v: d.protocolos.dor },
                ].map((p) => (
                  <div
                    key={p.label}
                    className={`rounded-xl border px-3 py-2.5 ${p.forte && p.v > 0 ? "border-red-200 bg-red-50" : "border-ink-100 bg-ink-50/50"}`}
                  >
                    <div className={`text-[11px] font-semibold ${p.forte && p.v > 0 ? "text-red-700" : "text-ink-500"}`}>{p.label}</div>
                    <div className="text-xl font-bold tabular-nums text-ink-900">{p.v}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-4 border-t border-ink-100 space-y-2.5">
                <Alerta icon={AlertTriangle} label="Pacientes com alergia" valor={d.alertas.alergia} />
                <Alerta icon={Pill} label="Medicação de alta vigilância" valor={d.alertas.altaVigilancia} />
                <Alerta icon={FlaskConical} label="Antibiótico em uso" valor={d.alertas.atb} />
              </div>
            </section>
          </div>

          {/* Linha 4 — pendências + passagens por turno */}
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
            <section className="card !p-5 xl:col-span-2">
              <div className="flex items-center justify-between">
                <Titulo icon={ClipboardList}>Pendências abertas</Titulo>
                <span className="text-[12px] text-ink-400 tabular-nums">{d.pendencias.total} paciente{d.pendencias.total === 1 ? "" : "s"}</span>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                {[
                  { l: "Prescrição", v: d.pendencias.prescricao },
                  { l: "Exame", v: d.pendencias.exame },
                  { l: "Avaliação", v: d.pendencias.avaliacao },
                  { l: "Transf.", v: d.pendencias.transferencia },
                ].map((x) => (
                  <div key={x.l} className="rounded-lg bg-ink-50 py-2">
                    <div className="text-lg font-bold tabular-nums text-ink-900">{x.v}</div>
                    <div className="text-[11px] text-ink-500">{x.l}</div>
                  </div>
                ))}
              </div>
              {d.pendencias.lista.length === 0 ? (
                <div className="py-8 text-center text-sm text-ink-400">Nenhuma pendência registrada {ehHoje ? "hoje" : umDia ? "neste dia" : "no período"}.</div>
              ) : (
                <ul className="mt-3 divide-y divide-ink-50 max-h-[260px] overflow-y-auto">
                  {d.pendencias.lista.map((p) => (
                    <li key={p.id} className="py-2.5 flex items-start gap-3">
                      <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${p.critico ? "bg-red-500" : "bg-amber-400"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-ink-800 truncate">
                          {p.paciente}
                          {p.critico && <span className="ml-2 badge-critica !text-[10px]">crítico</span>}
                        </div>
                        <div className="text-[11.5px] text-ink-500">{p.ala} · leito {p.leito ?? "—"}</div>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1 max-w-[50%]">
                        {p.itens.map((i) => (
                          <span key={i} className="text-[11px] rounded-md bg-amber-50 text-amber-800 px-1.5 py-0.5">{i}</span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card !p-5 xl:col-span-3">
              <Titulo icon={Users}>Passagens registradas por turno</Titulo>
              <p className="text-[12px] text-ink-500 mt-0.5">
                {umDia ? `7 dias até ${dataCurta(ate)}` : `${dataCurta(de)} a ${dataCurta(ate)}`} — mostra se algum turno está deixando de registrar.
              </p>
              <div className="h-[250px] mt-3 -ml-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.serie} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%">
                    <CartesianGrid vertical={false} stroke="#eef0f2" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#98a2ae" }} axisLine={{ stroke: "#eef0f2" }} tickLine={false} interval={d.serie.length > 14 ? 3 : 0} />
                    <YAxis tick={{ fontSize: 11, fill: "#98a2ae" }} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: "#f7f8f9" }}
                      contentStyle={{ borderRadius: 12, border: "1px solid #eef0f2", fontSize: 12 }}
                      labelFormatter={(v) => `Dia ${v}`}
                      formatter={(v: any, k: any) => [String(v), TURNOS[k as Turno]?.label ?? k]}
                    />
                    {(["MANHA", "TARDE", "NOITE"] as Turno[]).map((t) => (
                      <Bar key={t} dataKey={t} stackId="t" fill={TURNOS[t].cor} stroke="#ffffff" strokeWidth={2} radius={t === "NOITE" ? [4, 4, 0, 0] : 0} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {/* Legenda própria, na ordem dos turnos e com o total de cada um */}
              <div className="mt-2 flex flex-wrap justify-center gap-4 text-[12px] text-ink-600">
                {(["MANHA", "TARDE", "NOITE"] as Turno[]).map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm" style={{ background: TURNOS[t].cor }} />
                    {TURNOS[t].label}
                    <b className="tabular-nums text-ink-800">{d.serie.reduce((a, s) => a + s[t], 0)}</b>
                  </span>
                ))}
              </div>
            </section>
          </div>

          {/* Linha 5 — últimas passagens */}
          <section className="card !p-5">
            <Titulo>Últimas passagens {ehHoje ? "de hoje" : `de ${periodoTxt}`}</Titulo>
            {d.ultimos.length === 0 ? (
              <div className="text-center py-8 text-ink-400 text-sm">Nenhum registro encontrado.</div>
            ) : (
              <div className="overflow-x-auto mt-2">
                <table className="table-modern">
                  <thead>
                    <tr><th>Paciente</th><th>Ala</th><th>Leito</th><th>Turno</th><th>Prioridade</th><th>Por</th><th>Quando</th><th></th></tr>
                  </thead>
                  <tbody>
                    {d.ultimos.map((p) => (
                      <tr key={p.id}>
                        <td className="font-semibold text-ink-800">{p.paciente}</td>
                        <td>{p.setor?.codigo}</td>
                        <td>{p.leito ?? "—"}</td>
                        <td>{TURNOS[p.turno]?.label ?? p.turno}</td>
                        <td><PrioridadeBadge p={p.prioridade} /></td>
                        <td className="text-ink-500">{p.criadoPor?.fullName ?? "—"}</td>
                        <td className="text-ink-500 tabular-nums">
                          {new Date(p.updatedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="text-right">
                          <Link to={`/plantoes/${p.id}`} className="text-brand font-semibold text-[12.5px] inline-flex items-center hover:underline">
                            Abrir <ChevronRight size={14} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {relatorioAberto && (
        <RelatorioModal
          nomeUsuario={user?.fullName || user?.username || "Usuário"}
          onClose={() => setRelatorioAberto(false)}
        />
      )}
    </div>
  );
}

// ───────────────────────── Componentes ─────────────────────────

function Segmentado({ opcoes, valor, onChange }: { opcoes: { valor: string; label: string }[]; valor: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1 bg-ink-100/70 p-1 rounded-xl">
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          onClick={() => onChange(o.valor)}
          className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition ${
            valor === o.valor ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Período De/Até: abre sempre em hoje (De = Até = hoje = um dia só). As
// setas andam o período inteiro pra trás/frente; "Hoje" volta pro dia de
// hoje. Não deixa escolher dia futuro nem De depois de Até.
function SeletorPeriodo({ de, ate, hoje, onChange }: { de: string; ate: string; hoje: string; onChange: (de: string, ate: string) => void }) {
  const n = diasEntre(de, ate);
  const ehHoje = de === hoje && ate === hoje;
  function mover(sentido: -1 | 1) {
    let novoDe = somarDias(de, sentido * n);
    let novoAte = somarDias(ate, sentido * n);
    if (novoAte > hoje) {
      novoAte = hoje;
      novoDe = somarDias(hoje, -(n - 1));
    }
    onChange(novoDe, novoAte);
  }
  return (
    <div className="flex items-center gap-1 bg-ink-100/70 p-1 rounded-xl">
      <button
        type="button"
        onClick={() => mover(-1)}
        className="grid h-8 w-8 place-items-center rounded-lg text-ink-500 hover:bg-white hover:text-ink-800"
        aria-label="Período anterior"
      >
        <ChevronLeft size={16} />
      </button>
      <div className="flex items-center gap-1 rounded-lg bg-white px-2 py-1 shadow-sm" title={de === ate ? dataExtenso(de) : undefined}>
        <CalendarDays size={15} className="text-brand shrink-0" />
        <CampoData rotulo="De" valor={de} max={hoje} onChange={(v) => onChange(v, v > ate ? v : ate)} />
        <span className="text-ink-300">–</span>
        <CampoData rotulo="Até" valor={ate} max={hoje} onChange={(v) => onChange(v < de ? v : de, v)} />
      </div>
      <button
        type="button"
        onClick={() => mover(1)}
        disabled={ate >= hoje}
        className="grid h-8 w-8 place-items-center rounded-lg text-ink-500 hover:bg-white hover:text-ink-800 disabled:opacity-30 disabled:hover:bg-transparent"
        aria-label="Próximo período"
      >
        <ChevronRight size={16} />
      </button>
      <button
        type="button"
        onClick={() => onChange(hoje, hoje)}
        disabled={ehHoje}
        className="px-3 py-1.5 rounded-lg text-[13px] font-semibold text-ink-500 hover:bg-white hover:text-ink-800 disabled:opacity-40 disabled:hover:bg-transparent"
      >
        Hoje
      </button>
    </div>
  );
}

function CampoData({ rotulo, valor, max, onChange }: { rotulo: string; valor: string; max: string; onChange: (v: string) => void }) {
  return (
    <label className="relative flex items-center gap-1.5 rounded-md px-1.5 py-0.5 cursor-pointer hover:bg-ink-50">
      <span className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400">{rotulo}</span>
      <span className="text-[13px] font-semibold text-ink-900 whitespace-nowrap tabular-nums">{dataBr(valor)}</span>
      <input
        type="date"
        value={valor}
        max={max}
        onChange={(e) => e.target.value && onChange(e.target.value > max ? max : e.target.value)}
        onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch { /* navegador sem showPicker */ } }}
        className="absolute inset-0 opacity-0 cursor-pointer"
        aria-label={`Data ${rotulo.toLowerCase()}`}
      />
    </label>
  );
}

function Titulo({ children, icon: Icon }: { children: React.ReactNode; icon?: typeof Sun }) {
  return (
    <h2 className="flex items-center gap-2 text-[13px] font-bold text-ink-700 uppercase tracking-wider">
      {Icon && <Icon size={15} className="text-ink-400" />}
      {children}
    </h2>
  );
}

function Kpi({ icon: Icon, rotulo, valor, nota, alerta, className = "" }: {
  icon: typeof Sun; rotulo: string; valor: number | string; nota: string; alerta?: boolean; className?: string;
}) {
  return (
    <div className={`rounded-2xl border bg-white shadow-card px-5 py-4 ${alerta ? "border-red-200" : "border-ink-100/80"} ${className}`}>
      <div className="flex items-center justify-between">
        <span className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400">{rotulo}</span>
        <span className={`grid h-8 w-8 place-items-center rounded-lg ${alerta ? "bg-red-50 text-red-600" : "bg-brand-soft text-brand-dark"}`}>
          <Icon size={16} />
        </span>
      </div>
      <div className={`text-[30px] leading-none font-bold tabular-nums mt-1 ${alerta ? "text-red-700" : "text-ink-900"}`}>{valor}</div>
      <div className="text-[12px] text-ink-500 mt-2">{nota}</div>
    </div>
  );
}

// Óbitos: total do período (todos os turnos) e, ao lado, só o turno escolhido.
function KpiObitos({ obitos, rotuloTotal, rotuloTurno, className = "" }: {
  obitos: PainelEnfermagem["obitos"]; rotuloTotal: string; rotuloTurno: string; className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-ink-100/80 bg-white shadow-card px-5 py-4 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400">Óbitos</span>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-soft text-brand-dark">
          <HeartCrack size={16} />
        </span>
      </div>
      {obitos ? (
        <div className="mt-1 grid grid-cols-2 divide-x divide-ink-100">
          <div className="pr-4">
            <div className="text-[30px] leading-none font-bold tabular-nums text-ink-900">{obitos.periodo}</div>
            <div className="text-[12px] text-ink-500 mt-2">{rotuloTotal}</div>
          </div>
          <div className="pl-4">
            <div className="text-[30px] leading-none font-bold tabular-nums text-ink-900">{obitos.turno}</div>
            <div className="text-[12px] text-ink-500 mt-2">{rotuloTurno}</div>
          </div>
        </div>
      ) : (
        <>
          <div className="text-[30px] leading-none font-bold tabular-nums mt-1 text-ink-300">—</div>
          <div className="text-[12px] text-ink-500 mt-2">MV indisponível</div>
        </>
      )}
    </div>
  );
}

function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-4 rounded-full ${cor}`} /> {texto}
    </span>
  );
}

// Barra única 100% empilhada, segmentos com 2px de respiro.
function FugulinBarra({ fugulin }: { fugulin: PainelEnfermagem["fugulin"] }) {
  const total = FUGULIN.reduce((a, f) => a + fugulin[f.chave], 0);
  if (!total) return <div className="mt-4 h-8 rounded-lg bg-ink-100" />;
  return (
    <div className="mt-4 flex h-8 gap-[2px] rounded-lg overflow-hidden">
      {FUGULIN.filter((f) => fugulin[f.chave] > 0).map((f) => (
        <div
          key={f.chave}
          className="h-full grid place-items-center text-[10.5px] font-bold"
          style={{ width: `${(fugulin[f.chave] / total) * 100}%`, background: f.cor, color: f.chave === "MINIMOS" || f.chave === "INTERMEDIARIOS" ? "#1F4F21" : "#ffffff" }}
          title={`${f.label}: ${fugulin[f.chave]} (${pct(fugulin[f.chave], total)}%)`}
        >
          {pct(fugulin[f.chave], total) >= 9 ? f.sigla : ""}
        </div>
      ))}
    </div>
  );
}

function ListaBarras({ itens, total }: { itens: { label: string; valor: number }[]; total: number }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <ul className="mt-3 space-y-3">
      {itens.map((i) => (
        <li key={i.label} title={`${i.label}: ${i.valor} paciente(s) — ${pct(i.valor, total)}% dos avaliados`}>
          <div className="flex items-baseline justify-between text-[13px] mb-1">
            <span className="text-ink-700">{i.label}</span>
            <span className="tabular-nums">
              <b className="text-ink-900">{i.valor}</b> <span className="text-ink-400 text-[11.5px]">{pct(i.valor, total)}%</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-ink-100 overflow-hidden">
            <div className="h-full rounded-full bg-brand" style={{ width: `${(i.valor / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Adesao({ label, valor, total }: { label: string; valor: number; total: number }) {
  const p = pct(valor, total);
  return (
    <div className="rounded-xl bg-ink-50 px-3 py-2.5">
      <div className="text-[11px] text-ink-500">{label}</div>
      <div className="flex items-baseline gap-1.5">
        <span className={`text-lg font-bold tabular-nums ${p >= 90 ? "text-brand-dark" : p >= 70 ? "text-amber-700" : "text-red-700"}`}>{p}%</span>
        <span className="text-[11px] text-ink-400 tabular-nums">{valor}/{total}</span>
      </div>
    </div>
  );
}

function Alerta({ icon: Icon, label, valor }: { icon: typeof Sun; label: string; valor: number }) {
  return (
    <div className="flex items-center gap-2.5 text-[13px]">
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-50 text-amber-600"><Icon size={14} /></span>
      <span className="flex-1 text-ink-700">{label}</span>
      <b className="tabular-nums text-ink-900">{valor}</b>
    </div>
  );
}

function RelatorioModal({ nomeUsuario, onClose }: { nomeUsuario: string; onClose: () => void }) {
  const [de, setDe] = useState(primeiroDiaDoMesISO());
  const [ate, setAte] = useState(hojeISO());
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function gerar() {
    setErro(null);
    if (de > ate) {
      setErro("A data inicial não pode ser depois da data final.");
      return;
    }
    setGerando(true);
    try {
      const resp = await api.get("/dashboard/relatorio", { params: { from: de, to: ate } });
      gerarRelatorioPdf(resp.data, nomeUsuario);
      onClose();
    } catch (e: any) {
      setErro(e?.response?.data?.message || "Erro ao gerar o relatório.");
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-ink-900/50 backdrop-blur-sm flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-4 mb-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-ink-900 text-white flex items-center justify-center">
              <CalendarRange size={18} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-ink-800">Relatório por período</h2>
              <p className="text-xs text-ink-500">Gera um PDF com o resumo e a lista de registros do intervalo.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={gerando} className="text-ink-400 hover:text-ink-700 disabled:opacity-50">
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-5">
          <div>
            <label className="label">DE</label>
            <input type="date" className="input" value={de} max={ate} onChange={(e) => setDe(e.target.value)} />
          </div>
          <div>
            <label className="label">ATÉ</label>
            <input type="date" className="input" value={ate} min={de} max={hojeISO()} onChange={(e) => setAte(e.target.value)} />
          </div>
        </div>

        {erro && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 mt-4">{erro}</div>
        )}

        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={onClose} disabled={gerando} className="btn-ghost">Cancelar</button>
          <button type="button" onClick={gerar} disabled={gerando} className="btn-success">
            <FileDown size={16} />
            {gerando ? "Gerando..." : "Gerar PDF"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PrioridadeBadge({ p }: { p?: string | null }) {
  if (!p) return <span className="text-ink-300">—</span>;
  const cls =
    p === "CRITICA" ? "badge-critica" :
    p === "ALTA"    ? "badge-alta" :
    p === "MEDIA"   ? "badge-media" :
                      "badge-baixa";
  return <span className={cls}>{p}</span>;
}
