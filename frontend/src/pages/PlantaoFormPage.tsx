import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../hooks/useAuth";
import { postoPorLeito } from "../lib/folders";
import { Clock3, History, Save, User, ChevronDown, ChevronUp, Search, X, Activity, Droplets, ShieldAlert, ClipboardList } from "lucide-react";

const emptyForm = {
  atendimento: "", paciente: "", prontuario: "", leito: "", convenio: "",
  dtNascimento: "", idade: "", medico: "", dtAdmissao: "",
  dataPlantao: new Date().toISOString().slice(0, 10),
  setorId: "", posto: "", turno: "",
  prioridade: "", status: "", grauDependencia: "",
  alergia: "", alergiaDesc: "",
  nivelConsciencia: "",
  respAa: false, respCateter: false, respMascara: false, respVentilacao: false,
  fisioMotora: false, fisioRespiratoria: false,
  cuidados: "", avaliacoes: "",
  examesConcluidos: "", examesPendentes: "",
  comorbidades: "", hd: "",
  ampHas: false, ampDm: false, ampOutros: false, ampOutrosDesc: "",
  atbAtivo: false, atbQual: "", atbDose: "",
  peleStatus: "",
  peleLpp: false, peleLppGrau: "", peleLppLocal: "",
  tipoDieta: "",
  diureseTipo: "",
  evacuacaoPresente: "",
  dispAvp: false, dispAvpDesc: "",
  dispCvc: false, dispCvcDesc: "",
  dispSng: false, dispSngDesc: "",
  dispSne: false, dispSneDesc: "",
  dispDreno: false, dispDrenoDesc: "",
  dispSvd: false, dispSvdDesc: "",
  segPulseira: false, segRiscoQueda: false,
  segRiscoBronco: false, segGrades: false, segRiscoFlebite: false, segRiscoLpp: false,
  protNews: false, protSepse: false, protAvc: false, protDorToracica: false,
  protTev: false, protDor: false,
  medAltaVigilancia: false, medAltaVigilanciaDesc: "",
  curativo: "", metasDiarias: "",
  enfermeiraResp: "", tecnicosResp: "",
  observacoes: "",
  pendPrescricao: false, pendAvaliacaoEspec: false, pendAvaliacaoEspecDesc: "",
  pendExame: false, pendExameDesc: "", pendTransferencia: false,
};

function CampoHistorico({ titulo, valor }: { titulo: string; valor: any }) {
  if (!valor && valor !== 0 && valor !== false) return null;
  return (
    <div className="bg-white border border-ink-100 rounded-xl p-3">
      <div className="text-[10.5px] uppercase font-bold text-ink-400 tracking-wide mb-1">{titulo}</div>
      <div className="text-sm text-ink-700 whitespace-pre-wrap">{String(valor)}</div>
    </div>
  );
}

function formatarDataHistorico(valor: string | undefined): string {
  if (!valor) return "";
  const d = new Date(valor);
  if (isNaN(d.getTime())) return valor;
  return d.toLocaleDateString("pt-BR");
}

// Igual formatarDataHistorico, mas com hora — usado nas sugestões do SBAR,
// onde a defasagem em horas importa (o SBAR não é preenchido a cada troca
// de plantão, então a enfermagem precisa saber se o dado é de agora ou de
// ontem à noite).
function formatarDataHoraSbar(valor: string | null | undefined): string {
  if (!valor) return "";
  const d = new Date(valor);
  if (isNaN(d.getTime())) return valor;
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// Sugestão pré-preenchida vinda do SBAR de enfermagem no MV. Sempre mostra o
// texto original digitado pela enfermagem + quando foi registrado, e só
// aplica no campo quando a própria enfermagem clica em "Usar" — nunca grava
// nada sozinho, porque a extração é heurística (parsing de texto livre).
function SugestaoBadge({ texto, dataHora, onAplicar }: { texto?: string | null; dataHora?: string | null; onAplicar: () => void }) {
  if (!texto) return null;
  const dataFmt = formatarDataHoraSbar(dataHora);
  return (
    <div className="mt-2 flex items-start gap-2 text-[12px] bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5">
      <span className="flex-1">
        <span className="font-semibold">Sugestão do SBAR{dataFmt ? ` de ${dataFmt}` : ""}:</span> {texto}
      </span>
      <button type="button" onClick={onAplicar} className="shrink-0 text-brand font-semibold hover:underline">
        Usar
      </button>
    </div>
  );
}

function Secao({ titulo, children, span2 }: { titulo: string; children: React.ReactNode; span2?: boolean }) {
  return (
    <div className={`bg-white border border-ink-100 rounded-xl2 p-5 space-y-4 ${span2 ? "lg:col-span-2" : ""}`}>
      <h2 className="section-title">{titulo}</h2>
      {children}
    </div>
  );
}

const FORM_TABS = [
  { key: "clinico", label: "Avaliação clínica", icon: Activity },
  { key: "pele", label: "Pele, dieta e dispositivos", icon: Droplets },
  { key: "seguranca", label: "Segurança e protocolos", icon: ShieldAlert },
  { key: "cuidados", label: "Cuidados e pendências", icon: ClipboardList },
] as const;

type FormTabKey = (typeof FORM_TABS)[number]["key"];

function TabBar({ active, onChange }: { active: FormTabKey; onChange: (k: FormTabKey) => void }) {
  return (
    <div className="flex flex-wrap gap-2 border-b border-ink-100 pb-3">
      {FORM_TABS.map(({ key, label, icon: Icon }) => {
        const isActive = active === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition
              ${isActive ? "bg-brand text-white shadow-glow" : "bg-ink-50 text-ink-500 hover:bg-ink-100 hover:text-ink-700"}`}
          >
            <Icon size={15} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function CheckGroup({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex items-center gap-2.5 cursor-pointer select-none text-sm px-3 py-2 rounded-lg border transition
      ${checked ? "bg-brand-soft border-brand/20 text-brand-dark font-medium" : "bg-white border-ink-200 text-ink-600 hover:border-ink-300"}`}>
      <input type="checkbox" className="w-4 h-4 accent-brand" checked={checked} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function getUsuarioLogado() {
  for (const key of ["bp_user", "bp_user_name", "user"]) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const u = JSON.parse(raw);
      const nome = u?.name || u?.nome || u?.fullName || u?.username || u?.login;
      if (nome && typeof nome === "string") return nome;
    } catch { if (raw.trim()) return raw.trim(); }
  }
  return "Usuário";
}

// Monta o patch de campos vindos da consulta ao MV. HD, alergia e exames são
// apenas SUGESTÃO pra agilizar o preenchimento — os campos continuam livres
// pra edição normal no formulário, a enfermagem confirma/ajusta o que precisar.
function montarPatchMv(d: any, old: any) {
  return {
    paciente: d.paciente ?? "",
    prontuario: d.prontuario ?? "",
    leito: d.leito ?? "",
    convenio: d.convenio ?? "",
    dtNascimento: d.dt_nascimento ? d.dt_nascimento.slice(0, 10) : "",
    idade: d.idade ?? "",
    medico: d.medico ?? "",
    dtAdmissao: d.dt_admissao ? d.dt_admissao.slice(0, 10) : "",
    hd: d.hd ?? old.hd ?? "",
    alergia: d.alergia === true ? "SIM" : d.alergia === false ? "NAO" : old.alergia ?? "",
    alergiaDesc: d.alergiaDesc ?? old.alergiaDesc ?? "",
    examesConcluidos: d.examesConcluidos ?? old.examesConcluidos ?? "",
    examesPendentes: d.examesPendentes ?? old.examesPendentes ?? "",
  };
}

export default function PlantaoFormPage() {
  const { setorId, id, atendimento: atendimentoParam } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();

  const [form, setForm] = useState<any>({ ...emptyForm, setorId: setorId ?? "" });
  const [tab, setTab] = useState<FormTabKey>("clinico");
  const [historicoAberto, setHistoricoAberto] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [modalAltaAberto, setModalAltaAberto] = useState(false);
  const [motivoAlta, setMotivoAlta] = useState("");
  const isEdit = !!id;

  // Paciente veio escolhido da lista de internados da unidade (rota
  // /postos/:setorId/novo/:atendimento) — carrega os dados do MV sozinho,
  // sem exigir que o usuário digite/aperte buscar de novo.
  const vindoDaLista = !isEdit && !!atendimentoParam;
  const [buscandoAuto, setBuscandoAuto] = useState(false);
  const [buscaAutoFalhou, setBuscaAutoFalhou] = useState(false);
  const atendimentoTravado = isEdit || (vindoDaLista && !buscaAutoFalhou);

  // Sugestão vinda do SBAR de enfermagem mais recente do atendimento (pele,
  // dieta, eliminações, dispositivos, riscos, NEWS). Null quando não há SBAR
  // ou a busca ainda não rodou — nesse caso as abas "Pele, dieta e
  // dispositivos" e "Segurança e protocolos" só somem as bandeiras de
  // sugestão, o formulário continua 100% editável.
  const [sbarSug, setSbarSug] = useState<any>(null);

  // Medicamentos de alta vigilância ativos na prescrição do MV pro
  // atendimento (fonte estruturada, não texto livre — ver mvService.ts).
  const [altaVigMeds, setAltaVigMeds] = useState<any[]>([]);

  const { data: setoresResponse } = useQuery({
    queryKey: ["setores"],
    queryFn: async () => (await api.get("/setores")).data,
  });
  const setores = Array.isArray(setoresResponse) ? setoresResponse : setoresResponse?.items ?? [];

  const { data: plantaoResponse } = useQuery({
    queryKey: ["plantao", id],
    queryFn: async () => (await api.get(`/plantoes/${id}`)).data,
    enabled: isEdit,
  });

  const { data: historicoResponse } = useQuery({
    queryKey: ["historico", id],
    queryFn: async () => (await api.get(`/plantoes/${id}/historico`)).data,
    enabled: isEdit,
  });

  const plantao = plantaoResponse?.item ?? plantaoResponse;
  const historico = Array.isArray(historicoResponse) ? historicoResponse : historicoResponse?.items ?? [];

  const setorSelecionado = setores?.find((s: any) => String(s.id) === String(form.setorId || setorId));
  const mostrarPosto = !!setorSelecionado?.usaPostos;

  useEffect(() => {
    if (!isEdit) setForm({ ...emptyForm, setorId: setorId ?? "", atendimento: atendimentoParam ?? "" });
  }, [isEdit, setorId, atendimentoParam]);

  // Ala dividida em postos pelo leito (Setor.postoCorte): na ficha NOVA o
  // posto já vem marcado assim que o leito chega do MV. Continua editável.
  const postoCorteSetor: number | null = mostrarPosto ? setorSelecionado?.postoCorte ?? null : null;
  useEffect(() => {
    if (isEdit || postoCorteSetor == null || !form.leito || form.posto) return;
    const n = postoPorLeito(form.leito, postoCorteSetor);
    if (n) setForm((old: any) => (old.posto ? old : { ...old, posto: `POSTO ${n}` }));
  }, [isEdit, postoCorteSetor, form.leito, form.posto]);

  // Busca automática dos dados do MV quando o atendimento vem pré-escolhido
  // da lista de internados (não é preciso apertar o botão de buscar).
  useEffect(() => {
    if (!vindoDaLista || !atendimentoParam) return;
    let cancelado = false;
    setBuscandoAuto(true);
    setBuscaAutoFalhou(false);
    api
      .get(`/oracle/atendimento/${atendimentoParam}`)
      .then((r) => {
        if (cancelado) return;
        const d = r.data.data;
        setForm((old: any) => ({ ...old, atendimento: atendimentoParam, ...montarPatchMv(d, old) }));
      })
      .catch(() => { if (!cancelado) setBuscaAutoFalhou(true); })
      .finally(() => { if (!cancelado) setBuscandoAuto(false); });
    // Busca do SBAR é independente da busca principal — se não achar
    // (404, sem SBAR pra esse atendimento) não deve travar nem marcar erro
    // na busca automática, só deixa a sugestão vazia.
    api
      .get(`/oracle/atendimento/${atendimentoParam}/sbar`)
      .then((r) => { if (!cancelado) setSbarSug(r.data.data); })
      .catch(() => { if (!cancelado) setSbarSug(null); });
    // Medicação de alta vigilância vem de fonte estruturada do MV, não do
    // SBAR — busca separada, também sem travar a busca principal.
    api
      .get(`/oracle/atendimento/${atendimentoParam}/alta-vigilancia`)
      .then((r) => { if (!cancelado) setAltaVigMeds(r.data.data ?? []); })
      .catch(() => { if (!cancelado) setAltaVigMeds([]); });
    return () => { cancelado = true; };
  }, [vindoDaLista, atendimentoParam]);

  useEffect(() => {
    if (plantao) {
      const resp = plantao.respiracao ?? "";
      const fisio = plantao.fisioterapia ?? "";
      setForm({
        ...emptyForm,
        ...plantao,
        setorId: plantao.setorId ?? setorId ?? "",
        posto: plantao.posto ?? "",
        dtNascimento: plantao.dtNascimento ? plantao.dtNascimento.slice(0, 10) : "",
        dtAdmissao:   plantao.dtAdmissao   ? plantao.dtAdmissao.slice(0, 10)   : "",
        dataPlantao:  plantao.dataPlantao  ? plantao.dataPlantao.slice(0, 10)  : "",
        alergia:      plantao.alergia ? "SIM" : "NAO",
        prioridade:   plantao.prioridade ?? "",
        status:       plantao.status ?? "",
        grauDependencia: plantao.grauDependencia ?? "",
        nivelConsciencia: plantao.nivelConsciencia ?? "",
        peleStatus:     plantao.peleStatus ?? "",
        diureseTipo:    plantao.diureseTipo ?? "",
        evacuacaoPresente: plantao.evacuacaoPresente === true ? "SIM" : plantao.evacuacaoPresente === false ? "NAO" : "",
        ampOutrosDesc:  plantao.ampOutrosDesc ?? "",
        atbQual:        plantao.atbQual ?? "",
        atbDose:        plantao.atbDose ?? "",
        dispAvpDesc:    plantao.dispAvpDesc ?? "",
        dispCvcDesc:    plantao.dispCvcDesc ?? "",
        dispSngDesc:    plantao.dispSngDesc ?? "",
        dispSneDesc:    plantao.dispSneDesc ?? "",
        dispDrenoDesc:  plantao.dispDrenoDesc ?? "",
        dispSvdDesc:    plantao.dispSvdDesc ?? "",
        pendAvaliacaoEspecDesc: plantao.pendAvaliacaoEspecDesc ?? "",
        pendExameDesc:  plantao.pendExameDesc ?? "",
        respAa:         resp.includes("AA"),
        respCateter:    resp.includes("CATETER"),
        respMascara:    resp.includes("MASCARA"),
        respVentilacao: resp.includes("VENTILACAO"),
        fisioMotora:       fisio.includes("MOTORA"),
        fisioRespiratoria: fisio.includes("RESPIRATORIA"),
        observacoes:  plantao.observacoes ?? "",
        peleLpp:      plantao.peleLpp ?? false,
        peleLppGrau:  plantao.peleLppGrau ?? "",
        peleLppLocal: plantao.peleLppLocal ?? "",
        medAltaVigilanciaDesc: plantao.medAltaVigilanciaDesc ?? "",
        medico:       plantao.medico ?? "",
      });
    }
  }, [plantao, setorId]);

  function update(name: string, value: any) {
    setForm((old: any) => ({ ...old, [name]: value }));
  }

  function updateSetor(value: string) {
    const novo = setores?.find((s: any) => String(s.id) === String(value));
    setForm((old: any) => ({ ...old, setorId: value, posto: novo?.usaPostos ? old.posto ?? "" : "" }));
  }

  function updateAlergia(value: string) {
    setForm((old: any) => ({ ...old, alergia: value, alergiaDesc: value === "SIM" ? old.alergiaDesc ?? "" : "" }));
  }

  async function buscarAtendimento() {
    const codigo = form.atendimento?.trim();
    if (!codigo || codigo.length < 3) { alert("Informe um número de atendimento válido."); return; }
    try {
      const r = await api.get(`/oracle/atendimento/${codigo}`);
      const d = r.data.data;
      setForm((old: any) => ({ ...old, ...montarPatchMv(d, old) }));
    } catch { alert("Paciente não encontrado no MV."); return; }
    try {
      const rSbar = await api.get(`/oracle/atendimento/${codigo}/sbar`);
      setSbarSug(rSbar.data.data);
    } catch { setSbarSug(null); }
    try {
      const rAltaVig = await api.get(`/oracle/atendimento/${codigo}/alta-vigilancia`);
      setAltaVigMeds(rAltaVig.data.data ?? []);
    } catch { setAltaVigMeds([]); }
  }

  function montarRespiracao(): string {
    const parts: string[] = [];
    if (form.respAa)         parts.push("AA");
    if (form.respCateter)    parts.push("CATETER");
    if (form.respMascara)    parts.push("MASCARA");
    if (form.respVentilacao) parts.push("VENTILACAO");
    return parts.join("|");
  }

  function montarFisio(): string {
    const parts: string[] = [];
    if (form.fisioMotora)       parts.push("MOTORA");
    if (form.fisioRespiratoria) parts.push("RESPIRATORIA");
    return parts.join("|");
  }

  function validarFormulario() {
    const obrigatorios = [
      { nome: "Atendimento (MV)", valor: form.atendimento },
      { nome: "Paciente", valor: form.paciente },
      { nome: "Prontuário", valor: form.prontuario },
      { nome: "Leito", valor: form.leito },
      { nome: "Convênio", valor: form.convenio },
      { nome: "Data de nascimento", valor: form.dtNascimento },
      { nome: "Idade", valor: form.idade },
      { nome: "Alergia", valor: form.alergia },
      { nome: "Data do plantão", valor: form.dataPlantao },
      { nome: "Setor", valor: form.setorId || setorId },
      { nome: "Turno", valor: form.turno },
      { nome: "Cuidados", valor: form.cuidados },
      { nome: "Avaliações", valor: form.avaliacoes },
      { nome: "Exames concluídos", valor: form.examesConcluidos },
      { nome: "Exames pendentes", valor: form.examesPendentes },
      { nome: "Comorbidades / AMP", valor: form.comorbidades },
      { nome: "HD", valor: form.hd },
      { nome: "Tipo de dieta", valor: form.tipoDieta },
    ];
    if (mostrarPosto) obrigatorios.push({ nome: "Posto", valor: form.posto });
    if (form.alergia === "SIM") obrigatorios.push({ nome: "Descrição da alergia", valor: form.alergiaDesc });
    if (form.peleLpp) obrigatorios.push({ nome: "Grau da LPP", valor: form.peleLppGrau });
    if (form.medAltaVigilancia) obrigatorios.push({ nome: "Qual medicação de alta vigilância", valor: form.medAltaVigilanciaDesc });
    if (form.ampOutros) obrigatorios.push({ nome: "Descreva o AMP em 'Outros'", valor: form.ampOutrosDesc });
    if (form.atbAtivo) obrigatorios.push({ nome: "Qual ATB", valor: form.atbQual });
    if (form.pendAvaliacaoEspec) obrigatorios.push({ nome: "Qual avaliação especializada", valor: form.pendAvaliacaoEspecDesc });
    if (form.pendExame) obrigatorios.push({ nome: "Qual exame (pendência)", valor: form.pendExameDesc });

    const faltando = obrigatorios
      .filter(c => c.valor === null || c.valor === undefined || String(c.valor).trim() === "")
      .map(c => c.nome);

    return faltando.length > 0 ? `Preencha os campos obrigatórios: ${faltando.join(", ")}.` : null;
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const erro = validarFormulario();
      if (erro) throw new Error(erro);

      const payload = {
        dataPlantao:  form.dataPlantao,
        turno:        form.turno,
        setorId:      form.setorId || setorId,
        posto:        mostrarPosto ? form.posto || null : null,
        atendimento:  form.atendimento,
        paciente:     form.paciente,
        prontuario:   form.prontuario,
        leito:        form.leito,
        convenio:     form.convenio,
        dtNascimento: form.dtNascimento || null,
        idade:        form.idade === "" ? null : Number(form.idade),
        medico:       form.medico || null,
        dtAdmissao:   form.dtAdmissao || null,
        prioridade:   form.prioridade || null,
        status:       form.status || null,
        grauDependencia: form.grauDependencia || null,
        alergia:      form.alergia === "SIM",
        alergiaDesc:  form.alergia === "SIM" ? form.alergiaDesc || null : null,
        nivelConsciencia: form.nivelConsciencia || null,
        respiracao:   montarRespiracao() || null,
        fisioterapia: montarFisio() || null,
        cuidados:     form.cuidados,
        avaliacoes:   form.avaliacoes,
        examesConcluidos: form.examesConcluidos,
        examesPendentes:  form.examesPendentes,
        comorbidades: form.comorbidades,
        hd:           form.hd,

        ampHas:       form.ampHas,
        ampDm:        form.ampDm,
        ampOutros:    form.ampOutros,
        ampOutrosDesc: form.ampOutros ? form.ampOutrosDesc || null : null,

        atbAtivo:     form.atbAtivo,
        atbQual:      form.atbAtivo ? form.atbQual || null : null,
        atbDose:      form.atbAtivo ? form.atbDose || null : null,

        peleStatus:   form.peleStatus || null,
        peleLpp:      form.peleLpp,
        peleLppGrau:  form.peleLpp ? form.peleLppGrau || null : null,
        peleLppLocal: form.peleLpp ? form.peleLppLocal || null : null,

        tipoDieta:    form.tipoDieta,
        diureseTipo:  form.diureseTipo || null,
        evacuacaoPresente: form.evacuacaoPresente === "SIM" ? true : form.evacuacaoPresente === "NAO" ? false : null,

        dispAvp:      form.dispAvp,
        dispAvpDesc:  form.dispAvp ? form.dispAvpDesc || null : null,
        dispCvc:      form.dispCvc,
        dispCvcDesc:  form.dispCvc ? form.dispCvcDesc || null : null,
        dispSng:      form.dispSng,
        dispSngDesc:  form.dispSng ? form.dispSngDesc || null : null,
        dispSne:      form.dispSne,
        dispSneDesc:  form.dispSne ? form.dispSneDesc || null : null,
        dispDreno:    form.dispDreno,
        dispDrenoDesc: form.dispDreno ? form.dispDrenoDesc || null : null,
        dispSvd:      form.dispSvd,
        dispSvdDesc:  form.dispSvd ? form.dispSvdDesc || null : null,

        segPulseira:  form.segPulseira,
        segRiscoQueda:   form.segRiscoQueda,
        segRiscoBronco:  form.segRiscoBronco,
        segGrades:       form.segGrades,
        segRiscoFlebite: form.segRiscoFlebite,
        segRiscoLpp:     form.segRiscoLpp,
        protNews:        form.protNews,
        protSepse:       form.protSepse,
        protAvc:         form.protAvc,
        protDorToracica: form.protDorToracica,
        protTev:         form.protTev,
        protDor:         form.protDor,
        medAltaVigilancia:     form.medAltaVigilancia,
        medAltaVigilanciaDesc: form.medAltaVigilancia ? form.medAltaVigilanciaDesc || null : null,
        curativo:     form.curativo || null,
        metasDiarias: form.metasDiarias || null,
        enfermeiraResp: user?.fullName || user?.username || getUsuarioLogado(),
        tecnicosResp:   form.tecnicosResp || null,
        observacoes:  form.observacoes || null,

        pendPrescricao:     form.pendPrescricao,
        pendAvaliacaoEspec: form.pendAvaliacaoEspec,
        pendAvaliacaoEspecDesc: form.pendAvaliacaoEspec ? form.pendAvaliacaoEspecDesc || null : null,
        pendExame:          form.pendExame,
        pendExameDesc:      form.pendExame ? form.pendExameDesc || null : null,
        pendTransferencia:  form.pendTransferencia,
      };

      return isEdit ? api.put(`/plantoes/${id}`, payload) : api.post("/plantoes", payload);
    },
    onSuccess: () => { qc.invalidateQueries(); nav(`/postos/${form.setorId || setorId}`); },
    onError: (err: any) => setSaveError(err?.response?.data?.message || err?.message || "Erro ao salvar."),
  });

  const altaMutation = useMutation({
    mutationFn: async () => api.patch(`/plantoes/${id}/alta`, { motivoAlta }),
    onSuccess: () => { qc.invalidateQueries(); setModalAltaAberto(false); setMotivoAlta(""); nav(`/postos/${form.setorId || setorId}`); },
    onError: (err: any) => alert(err?.response?.data?.message || err?.message || "Erro ao registrar alta."),
  });

  const cLabel = "block text-[9.5px] font-bold text-ink-400 mb-1 uppercase tracking-wide";
  const cInput = "w-full rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-xs text-ink-800 placeholder:text-ink-400 transition focus:outline-none focus:ring-4 focus:ring-brand/10 focus:border-brand";
  const cInputDisabled = `${cInput} bg-ink-100 cursor-not-allowed`;

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div className="bg-white border border-ink-100/80 rounded-xl2 shadow-card px-5 py-4 space-y-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 shrink-0 rounded-xl bg-brand text-white flex items-center justify-center shadow-glow">
            <Save size={20} />
          </div>
          <div>
            <span className="text-[11px] font-bold text-brand uppercase tracking-wider">Registro clínico</span>
            <h1 className="text-[1.5rem] leading-tight font-bold text-ink-900 tracking-tight -mt-0.5">
              {isEdit ? "Editar passagem" : "Nova passagem"}
            </h1>
          </div>
        </div>

        <div className="border-t border-ink-100 pt-4 space-y-4">
          <div>
            <h2 className="text-[11px] font-bold text-ink-400 uppercase tracking-wider mb-2">Identificação do paciente</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div>
                <label className={cLabel}>ATENDIMENTO (MV)</label>
                <div className="flex gap-1.5">
                  <input className={atendimentoTravado ? cInputDisabled : cInput} value={form.atendimento ?? ""} disabled={atendimentoTravado} onChange={e => update("atendimento", e.target.value.replace(/\D/g, ""))} />
                  {!atendimentoTravado && <button type="button" onClick={buscarAtendimento} className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-brand text-white text-xs font-semibold px-2.5 hover:bg-brand-dark transition"><Search size={13} /></button>}
                </div>
                {buscandoAuto && <p className="text-[10.5px] text-ink-400 mt-1">Buscando dados do paciente...</p>}
                {buscaAutoFalhou && <p className="text-[10.5px] text-red-600 mt-1">Não carregou automaticamente — confira o número e busque manualmente.</p>}
              </div>
              <div><label className={cLabel}>PRONTUÁRIO</label><input className={cInputDisabled} value={form.prontuario ?? ""} disabled /></div>
              <div><label className={cLabel}>LEITO</label><input className={cInputDisabled} value={form.leito ?? ""} disabled /></div>
              <div><label className={cLabel}>PACIENTE</label><input className={cInputDisabled} value={form.paciente ?? ""} disabled /></div>
              <div><label className={cLabel}>DATA NASC.</label><input type="date" className={cInputDisabled} value={form.dtNascimento ?? ""} disabled /></div>
              <div><label className={cLabel}>IDADE</label><input className={cInputDisabled} value={form.idade ?? ""} disabled /></div>
              <div><label className={cLabel}>CONVÊNIO</label><input className={cInputDisabled} value={form.convenio ?? ""} disabled /></div>
              <div><label className={cLabel}>MÉDICO RESP.</label><input className={cInputDisabled} value={form.medico ?? ""} disabled placeholder="Auto" /></div>
              <div><label className={cLabel}>DATA ADMISSÃO</label><input type="date" className={cInputDisabled} value={form.dtAdmissao ?? ""} disabled /></div>
            </div>
          </div>

          <div>
            <h2 className="text-[11px] font-bold text-ink-400 uppercase tracking-wider mb-2">Dados do plantão</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className={cLabel}>DATA DO PLANTÃO</label>
                <input type="date" className={cInput} value={form.dataPlantao ?? ""} onChange={e => update("dataPlantao", e.target.value)} />
              </div>
              <div>
                <label className={cLabel}>SETOR</label>
                <select className={cInput} value={form.setorId || setorId || ""} onChange={e => updateSetor(e.target.value)}>
                  <option value="">Selecione</option>
                  {setores?.map((s: any) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                </select>
              </div>
              {mostrarPosto && (
                <div>
                  <label className={cLabel}>POSTO</label>
                  <select className={cInput} value={form.posto ?? ""} onChange={e => update("posto", e.target.value)}>
                    <option value="">Selecione</option>
                    <option value="POSTO 1">POSTO 1</option>
                    <option value="POSTO 2">POSTO 2</option>
                  </select>
                </div>
              )}
              <div>
                <label className={cLabel}>TURNO</label>
                <select className={cInput} value={form.turno ?? ""} onChange={e => update("turno", e.target.value)}>
                  <option value="">Selecione</option>
                  <option value="MANHA">MANHÃ</option>
                  <option value="TARDE">TARDE</option>
                  <option value="NOITE">NOITE</option>
                </select>
              </div>
              <div>
                <label className={cLabel}>GRAU DE DEPENDÊNCIA</label>
                <select className={cInput} value={form.grauDependencia ?? ""} onChange={e => update("grauDependencia", e.target.value)}>
                  <option value="">Selecione</option>
                  <option value="MINIMOS">Mínimos (CM)</option>
                  <option value="INTERMEDIARIOS">Intermediários (INT)</option>
                  <option value="ALTA_DEPENDENCIA">Alta dependência (AD)</option>
                  <option value="SEMI_INTENSIVO">Semi-intensivo (SI)</option>
                  <option value="INTENSIVO">Intensivo (IN)</option>
                </select>
              </div>
              <div>
                <label className={cLabel}>PRIORIDADE</label>
                <select className={cInput} value={form.prioridade ?? ""} onChange={e => update("prioridade", e.target.value)}>
                  <option value="">Selecione</option>
                  <option value="BAIXA">Baixa</option>
                  <option value="MEDIA">Média</option>
                  <option value="ALTA">Alta</option>
                  <option value="CRITICA">Crítica</option>
                </select>
              </div>
              <div>
                <label className={cLabel}>STATUS</label>
                <select className={cInput} value={form.status ?? ""} onChange={e => update("status", e.target.value)}>
                  <option value="">Selecione</option>
                  <option value="ESTAVEL">Estável</option>
                  <option value="INSTAVEL">Instável</option>
                  <option value="AGUARDANDO">Aguardando</option>
                </select>
              </div>
              <div className="col-span-2 sm:col-span-3 lg:col-span-3">
                <label className={cLabel}>ENFERMEIRO(A) RESPONSÁVEL</label>
                <input
                  className={`${cInputDisabled} truncate`}
                  value={user?.fullName || user?.username || getUsuarioLogado()}
                  title={user?.fullName || user?.username || getUsuarioLogado()}
                  disabled
                />
              </div>
              <div className="col-span-2 sm:col-span-3 lg:col-span-3">
                <label className={cLabel}>TÉCNICOS DE ENFERMAGEM</label>
                <input className={cInput} value={form.tecnicosResp ?? ""} onChange={e => update("tecnicosResp", e.target.value)} placeholder="Nomes dos técnicos" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="card space-y-5">

        <TabBar active={tab} onChange={setTab} />

        {tab === "clinico" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Secao titulo="Nível de consciência e respiração" span2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <label className="label">NÍVEL DE CONSCIÊNCIA</label>
                  <select className="input" value={form.nivelConsciencia ?? ""} onChange={e => update("nivelConsciencia", e.target.value)}>
                    <option value="">Selecione</option>
                    <option value="COTE">COTE</option>
                    <option value="INCONSCIENTE">Inconsciente</option>
                    <option value="SEDADO">Sedado</option>
                    <option value="AGITADO">Agitado</option>
                  </select>
                </div>
                <div>
                  <label className="label mb-2">RESPIRAÇÃO</label>
                  <div className="flex flex-wrap gap-3 mt-1">
                    <CheckGroup label="Ar ambiente (AA)" checked={form.respAa} onChange={v => update("respAa", v)} />
                    <CheckGroup label="Cateter nasal" checked={form.respCateter} onChange={v => update("respCateter", v)} />
                    <CheckGroup label="Máscara reinalante" checked={form.respMascara} onChange={v => update("respMascara", v)} />
                    <CheckGroup label="Ventilação mecânica" checked={form.respVentilacao} onChange={v => update("respVentilacao", v)} />
                  </div>
                </div>
                <div>
                  <label className="label mb-2">FISIOTERAPIA</label>
                  <div className="flex flex-wrap gap-3 mt-1">
                    <CheckGroup label="Fisioterapia motora" checked={form.fisioMotora} onChange={v => update("fisioMotora", v)} />
                    <CheckGroup label="Fisioterapia respiratória" checked={form.fisioRespiratoria} onChange={v => update("fisioRespiratoria", v)} />
                  </div>
                </div>
              </div>
            </Secao>

            <Secao titulo="Alergia">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">ALERGIA?</label>
                  <select className="input" value={form.alergia ?? ""} onChange={e => updateAlergia(e.target.value)}>
                    <option value="">Selecione</option>
                    <option value="NAO">Não</option>
                    <option value="SIM">Sim</option>
                  </select>
                </div>
                {form.alergia === "SIM" && (
                  <div>
                    <label className="label">DESCREVA A ALERGIA</label>
                    <input className="input" placeholder="Descreva a alergia" value={form.alergiaDesc ?? ""} onChange={e => update("alergiaDesc", e.target.value)} />
                  </div>
                )}
              </div>
            </Secao>

            <Secao titulo="ATB em uso">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex items-center gap-3 sm:col-span-2">
                  <CheckGroup label="ATB em uso" checked={form.atbAtivo} onChange={v => update("atbAtivo", v)} />
                </div>
                {form.atbAtivo && (
                  <>
                    <div><label className="label">QUAL ATB?</label><input className="input" placeholder="Ex: ROCEFIN" value={form.atbQual ?? ""} onChange={e => update("atbQual", e.target.value)} /></div>
                    <div><label className="label">DOSE</label><input className="input" placeholder="Ex: 1g D4/7" value={form.atbDose ?? ""} onChange={e => update("atbDose", e.target.value)} /></div>
                  </>
                )}
              </div>
            </Secao>

            <Secao titulo="Dados clínicos" span2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="label">CUIDADOS</label>
                  <select className="input" value={form.cuidados ?? ""} onChange={e => update("cuidados", e.target.value)}>
                    <option value="">Selecione</option>
                    <option value="BANHO">Banho</option>
                    <option value="CURATIVO">Curativo</option>
                    <option value="MEDICACAO">Medicação</option>
                    <option value="MUDANCA_DECUBITO">Mudança de decúbito</option>
                    <option value="OUTROS">Outros</option>
                  </select>
                </div>
                <div><label className="label">AVALIAÇÕES</label><input className="input" value={form.avaliacoes ?? ""} onChange={e => update("avaliacoes", e.target.value)} /></div>
                <div><label className="label">HD (HIPÓTESE DIAGNÓSTICA)</label><input className="input" value={form.hd ?? ""} onChange={e => update("hd", e.target.value)} /></div>
                <div><label className="label">EXAMES CONCLUÍDOS</label><input className="input" value={form.examesConcluidos ?? ""} onChange={e => update("examesConcluidos", e.target.value)} /></div>
                <div><label className="label">EXAMES PENDENTES</label><input className="input" value={form.examesPendentes ?? ""} onChange={e => update("examesPendentes", e.target.value)} /></div>
                <div><label className="label">COMORBIDADES / AMP (observações gerais)</label><input className="input" value={form.comorbidades ?? ""} onChange={e => update("comorbidades", e.target.value)} /></div>
              </div>

              <div>
                <label className="label mb-2">AMP (ANTECEDENTES MÓRBIDOS PESSOAIS)</label>
                <div className="flex flex-wrap gap-4 mt-1">
                  <CheckGroup label="HAS" checked={form.ampHas} onChange={v => update("ampHas", v)} />
                  <CheckGroup label="DM" checked={form.ampDm} onChange={v => update("ampDm", v)} />
                  <CheckGroup label="Outros" checked={form.ampOutros} onChange={v => update("ampOutros", v)} />
                </div>
                {form.ampOutros && (
                  <input className="input mt-3" placeholder="Qual(is) outro(s) AMP?" value={form.ampOutrosDesc ?? ""} onChange={e => update("ampOutrosDesc", e.target.value)} />
                )}
              </div>
            </Secao>
          </div>
        )}

        {tab === "pele" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Secao titulo="Integridade da pele">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">PELE</label>
                  <select className="input" value={form.peleStatus ?? ""} onChange={e => update("peleStatus", e.target.value)}>
                    <option value="">Selecione</option>
                    <option value="INTEGRA">Íntegra</option>
                    <option value="NAO_INTEGRA">Não íntegra</option>
                  </select>
                </div>
                <div className="flex items-center gap-3 mt-6">
                  <CheckGroup label="Lesão por pressão (LPP)" checked={form.peleLpp} onChange={v => update("peleLpp", v)} />
                </div>
                <div className="sm:col-span-2">
                  <SugestaoBadge
                    texto={sbarSug?.peleTexto}
                    dataHora={sbarSug?.dhDocumento}
                    onAplicar={() => {
                      if (sbarSug?.peleStatusSugerido) update("peleStatus", sbarSug.peleStatusSugerido);
                      if (sbarSug?.peleLppSugerida) update("peleLpp", true);
                    }}
                  />
                </div>
                {form.peleLpp && (
                  <>
                    <div>
                      <label className="label">GRAU DA LPP</label>
                      <select className="input" value={form.peleLppGrau ?? ""} onChange={e => update("peleLppGrau", e.target.value)}>
                        <option value="">Selecione</option>
                        <option value="GRAU1">Grau 1</option>
                        <option value="GRAU2">Grau 2</option>
                        <option value="GRAU3">Grau 3</option>
                        <option value="GRAU4">Grau 4</option>
                      </select>
                    </div>
                    <div>
                      <label className="label">LOCAL DA LPP</label>
                      <input className="input" placeholder="Ex: Sacral, calcâneo D" value={form.peleLppLocal ?? ""} onChange={e => update("peleLppLocal", e.target.value)} />
                    </div>
                  </>
                )}
              </div>
            </Secao>

            <Secao titulo="Dieta e eliminações">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">TIPO DE DIETA</label>
                  <input className="input" value={form.tipoDieta ?? ""} onChange={e => update("tipoDieta", e.target.value)} />
                  <SugestaoBadge
                    texto={sbarSug?.dietaTexto}
                    dataHora={sbarSug?.dhDocumento}
                    onAplicar={() => update("tipoDieta", sbarSug.dietaTexto)}
                  />
                </div>
                <div>
                  <label className="label">DIURESE</label>
                  <select className="input" value={form.diureseTipo ?? ""} onChange={e => update("diureseTipo", e.target.value)}>
                    <option value="">Selecione</option>
                    <option value="ESPONTANEA">Espontânea</option>
                    <option value="SVD">SVD</option>
                    <option value="DIALISE">Diálise</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="label mb-2">EVACUAÇÃO</label>
                  <div className="flex flex-wrap gap-4 mt-1">
                    <CheckGroup label="Presente" checked={form.evacuacaoPresente === "SIM"} onChange={v => update("evacuacaoPresente", v ? "SIM" : "")} />
                    <CheckGroup label="Ausente" checked={form.evacuacaoPresente === "NAO"} onChange={v => update("evacuacaoPresente", v ? "NAO" : "")} />
                  </div>
                  {/* O SBAR guarda diurese e evacuação juntos no mesmo campo
                      texto ("Eliminações"), por isso uma sugestão só serve
                      pros dois. Só aplica evacuação com segurança (SIM/NAO
                      mapeia direto); diurese aqui é presença/ausência, não a
                      via (Espontânea/SVD/Diálise) que o select pede — então
                      só ajusta pra SVD quando o campo Dispositivos também
                      confirmar sonda vesical, senão deixa a enfermagem
                      escolher a via manualmente. */}
                  <SugestaoBadge
                    texto={sbarSug?.eliminacoesTexto}
                    dataHora={sbarSug?.dhDocumento}
                    onAplicar={() => {
                      if (sbarSug?.evacuacaoSugerida === true) update("evacuacaoPresente", "SIM");
                      if (sbarSug?.evacuacaoSugerida === false) update("evacuacaoPresente", "NAO");
                      if (sbarSug?.diureseSugerida === "PRESENTE" && sbarSug?.dispSvdSugerido) update("diureseTipo", "SVD");
                      else if (sbarSug?.diureseSugerida === "PRESENTE") update("diureseTipo", "ESPONTANEA");
                    }}
                  />
                </div>
              </div>
            </Secao>

            <Secao titulo="Dispositivos" span2>
              <SugestaoBadge
                texto={sbarSug?.dispositivosTexto}
                dataHora={sbarSug?.dhDocumento}
                onAplicar={() => {
                  if (sbarSug?.dispAvpSugerido) update("dispAvp", true);
                  if (sbarSug?.dispCvcSugerido) update("dispCvc", true);
                  if (sbarSug?.dispSngSugerido) update("dispSng", true);
                  if (sbarSug?.dispSneSugerido) update("dispSne", true);
                  if (sbarSug?.dispDrenoSugerido) update("dispDreno", true);
                  if (sbarSug?.dispSvdSugerido) update("dispSvd", true);
                }}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center gap-3"><CheckGroup label="AVP" checked={form.dispAvp} onChange={v => update("dispAvp", v)} /></div>
                  {form.dispAvp && <input className="input mt-2" placeholder="Detalhe do AVP" value={form.dispAvpDesc ?? ""} onChange={e => update("dispAvpDesc", e.target.value)} />}
                </div>
                <div>
                  <div className="flex items-center gap-3"><CheckGroup label="CVC" checked={form.dispCvc} onChange={v => update("dispCvc", v)} /></div>
                  {form.dispCvc && <input className="input mt-2" placeholder="Detalhe do CVC" value={form.dispCvcDesc ?? ""} onChange={e => update("dispCvcDesc", e.target.value)} />}
                </div>
                <div>
                  <div className="flex items-center gap-3"><CheckGroup label="SNG" checked={form.dispSng} onChange={v => update("dispSng", v)} /></div>
                  {form.dispSng && <input className="input mt-2" placeholder="Detalhe da SNG" value={form.dispSngDesc ?? ""} onChange={e => update("dispSngDesc", e.target.value)} />}
                </div>
                <div>
                  <div className="flex items-center gap-3"><CheckGroup label="SNE" checked={form.dispSne} onChange={v => update("dispSne", v)} /></div>
                  {form.dispSne && <input className="input mt-2" placeholder="Detalhe da SNE" value={form.dispSneDesc ?? ""} onChange={e => update("dispSneDesc", e.target.value)} />}
                </div>
                <div>
                  <div className="flex items-center gap-3"><CheckGroup label="DRENO" checked={form.dispDreno} onChange={v => update("dispDreno", v)} /></div>
                  {form.dispDreno && <input className="input mt-2" placeholder="Detalhe do dreno" value={form.dispDrenoDesc ?? ""} onChange={e => update("dispDrenoDesc", e.target.value)} />}
                </div>
                <div>
                  <div className="flex items-center gap-3"><CheckGroup label="SVD" checked={form.dispSvd} onChange={v => update("dispSvd", v)} /></div>
                  {form.dispSvd && <input className="input mt-2" placeholder="Detalhe da SVD" value={form.dispSvdDesc ?? ""} onChange={e => update("dispSvdDesc", e.target.value)} />}
                </div>
              </div>
            </Secao>
          </div>
        )}

        {tab === "seguranca" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Secao titulo="Segurança do paciente" span2>
              <SugestaoBadge
                texto={sbarSug?.riscosTexto}
                dataHora={sbarSug?.dhDocumento}
                onAplicar={() => {
                  if (sbarSug?.riscoQuedaSugerido) update("segRiscoQueda", true);
                  if (sbarSug?.riscoFlebiteSugerido) update("segRiscoFlebite", true);
                  if (sbarSug?.riscoBroncoSugerido) update("segRiscoBronco", true);
                  if (sbarSug?.riscoLppSugerido) update("segRiscoLpp", true);
                }}
              />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <CheckGroup label="Pulseira/Quadro de identificação" checked={form.segPulseira} onChange={v => update("segPulseira", v)} />
                <CheckGroup label="Risco de queda" checked={form.segRiscoQueda} onChange={v => update("segRiscoQueda", v)} />
                <CheckGroup label="Risco de broncoaspiração" checked={form.segRiscoBronco} onChange={v => update("segRiscoBronco", v)} />
                <CheckGroup label="Grades elevadas" checked={form.segGrades} onChange={v => update("segGrades", v)} />
                <CheckGroup label="Risco de flebite" checked={form.segRiscoFlebite} onChange={v => update("segRiscoFlebite", v)} />
                <CheckGroup label="Risco de LPP" checked={form.segRiscoLpp} onChange={v => update("segRiscoLpp", v)} />
              </div>
            </Secao>

            <Secao titulo="Protocolos ativos">
              <SugestaoBadge
                texto={
                  [
                    sbarSug?.newsTexto ? `NEWS = ${sbarSug.newsTexto}` : null,
                    sbarSug?.protTevSugerido ? "Risco de TEV mencionado no SBAR" : null,
                  ].filter(Boolean).join(" • ") || null
                }
                dataHora={sbarSug?.dhDocumento}
                onAplicar={() => {
                  if (sbarSug?.protNewsSugerido) update("protNews", true);
                  if (sbarSug?.protTevSugerido) update("protTev", true);
                }}
              />
              <div className="flex flex-wrap gap-3">
                <CheckGroup label="NEWS" checked={form.protNews} onChange={v => update("protNews", v)} />
                <CheckGroup label="TEV" checked={form.protTev} onChange={v => update("protTev", v)} />
                <CheckGroup label="Sepse" checked={form.protSepse} onChange={v => update("protSepse", v)} />
                <CheckGroup label="Dor" checked={form.protDor} onChange={v => update("protDor", v)} />
                <CheckGroup label="AVC" checked={form.protAvc} onChange={v => update("protAvc", v)} />
                <CheckGroup label="Dor torácica" checked={form.protDorToracica} onChange={v => update("protDorToracica", v)} />
              </div>
            </Secao>

            <Secao titulo="Medicação de alta vigilância">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex items-center gap-3">
                  <CheckGroup label="Possui medicação de alta vigilância" checked={form.medAltaVigilancia} onChange={v => update("medAltaVigilancia", v)} />
                </div>
                {form.medAltaVigilancia && (
                  <div>
                    <label className="label">QUAL MEDICAÇÃO?</label>
                    <input className="input" placeholder="Ex: Glicose 50%, Heparina, KCl" value={form.medAltaVigilanciaDesc ?? ""} onChange={e => update("medAltaVigilanciaDesc", e.target.value)} />
                  </div>
                )}
                {altaVigMeds.length > 0 && (
                  <div className="sm:col-span-2">
                    <div className="flex items-start gap-2 text-[12px] bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5">
                      <span className="flex-1">
                        <span className="font-semibold">Ativos na prescrição do MV agora:</span>{" "}
                        {altaVigMeds.map((m: any) => m.nome).join(", ")}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          update("medAltaVigilancia", true);
                          update("medAltaVigilanciaDesc", altaVigMeds.map((m: any) => m.nome).join(", "));
                        }}
                        className="shrink-0 text-brand font-semibold hover:underline"
                      >
                        Usar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </Secao>
          </div>
        )}

        {tab === "cuidados" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Secao titulo="Curativo e metas diárias" span2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="label">CURATIVO (descrição + local)</label>
                  <input className="input" placeholder="Ex: FO clavícula esq. / Não tem" value={form.curativo ?? ""} onChange={e => update("curativo", e.target.value)} />
                </div>
                <div className="md:col-span-2">
                  <label className="label">METAS DIÁRIAS</label>
                  <textarea className="input min-h-[80px]" placeholder="Ex: Gerenciamento de riscos / Monitorar SSVV..." value={form.metasDiarias ?? ""} onChange={e => update("metasDiarias", e.target.value)} />
                </div>
              </div>
            </Secao>

            <Secao titulo="Pendências" span2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="flex items-center gap-3"><CheckGroup label="Prescrição" checked={form.pendPrescricao} onChange={v => update("pendPrescricao", v)} /></div>
                <div className="flex items-center gap-3"><CheckGroup label="Transferência" checked={form.pendTransferencia} onChange={v => update("pendTransferencia", v)} /></div>
                <div>
                  <div className="flex items-center gap-3"><CheckGroup label="Avaliação especializada" checked={form.pendAvaliacaoEspec} onChange={v => update("pendAvaliacaoEspec", v)} /></div>
                  {form.pendAvaliacaoEspec && <input className="input mt-2" placeholder="Qual avaliação?" value={form.pendAvaliacaoEspecDesc ?? ""} onChange={e => update("pendAvaliacaoEspecDesc", e.target.value)} />}
                </div>
                <div>
                  <div className="flex items-center gap-3"><CheckGroup label="Exame" checked={form.pendExame} onChange={v => update("pendExame", v)} /></div>
                  {form.pendExame && <input className="input mt-2" placeholder="Qual exame?" value={form.pendExameDesc ?? ""} onChange={e => update("pendExameDesc", e.target.value)} />}
                </div>
              </div>
            </Secao>

            <Secao titulo="Observações" span2>
              <div className="grid grid-cols-1 gap-4">
                <div><label className="label">OBSERVAÇÃO</label><textarea className="input min-h-[140px]" value={form.observacoes ?? ""} onChange={e => update("observacoes", e.target.value)} /></div>
              </div>
            </Secao>
          </div>
        )}

        {saveError && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">{saveError}</div>
        )}

        <div className="flex justify-end gap-3 pt-2 border-t border-ink-100">
          {isEdit && (
            <button type="button" onClick={() => setModalAltaAberto(true)} className="btn-danger" disabled={mutation.isPending || altaMutation.isPending}>
              Dar alta
            </button>
          )}
          <button onClick={() => { setSaveError(null); mutation.mutate(); }} className="btn-success" disabled={mutation.isPending || altaMutation.isPending}>
            <Save size={16} />
            {mutation.isPending ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>

      {isEdit && (
        <div className="card">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="w-9 h-9 rounded-xl bg-brand-soft text-brand flex items-center justify-center ring-1 ring-brand/10">
              <History size={18} />
            </div>
            <h2 className="text-xl font-bold text-ink-900">Histórico de alterações</h2>
          </div>
          {!historico.length ? (
            <div className="text-ink-500">Nenhuma alteração registrada.</div>
          ) : (
            <div className="space-y-4">
              {historico.map((h: any, idx: number) => {
                const key = h.id ?? `historico-${idx}`;
                const aberto = historicoAberto === key;
                const v = h.versionData ?? {};
                const usuarioNome = h.changedByName || h.changedBy?.fullName || "Usuário";
                const usuarioLogin = h.changedByUser || h.changedBy?.username || "sem login";
                const setorNome = v.setor?.nome || setores?.find((s: any) => String(s.id) === String(v.setorId))?.nome || v.setorId;
                return (
                  <div key={key} className="border border-ink-100 rounded-2xl overflow-hidden bg-white">
                    <button type="button" onClick={() => setHistoricoAberto(aberto ? null : key)} className="w-full flex items-center justify-between p-5 hover:bg-ink-50 transition">
                      <div className="text-left">
                        <div className="flex items-center gap-2 font-bold text-ink-800">
                          <User size={18} />{usuarioNome}<span className="text-ink-400 font-normal">({usuarioLogin})</span>
                        </div>
                        <div className="text-sm text-ink-500 mt-1">Alteração realizada</div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2 text-sm text-ink-500">
                          <Clock3 size={16} />{new Date(h.createdAt).toLocaleString("pt-BR")}
                        </div>
                        {aberto ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </div>
                    </button>
                    {aberto && (
                      <div className="border-t border-ink-100 bg-ink-50/60 p-5">
                        <h3 className="font-bold text-ink-700 mb-4">Versão anterior</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <CampoHistorico titulo="Atendimento" valor={v.atendimento} />
                          <CampoHistorico titulo="Paciente" valor={v.paciente} />
                          <CampoHistorico titulo="Prontuário" valor={v.prontuario} />
                          <CampoHistorico titulo="Leito" valor={v.leito} />
                          <CampoHistorico titulo="Convênio" valor={v.convenio} />
                          <CampoHistorico titulo="Idade" valor={v.idade} />
                          <CampoHistorico titulo="Médico" valor={v.medico} />
                          <CampoHistorico titulo="Data de admissão" valor={formatarDataHistorico(v.dtAdmissao)} />
                          <CampoHistorico titulo="Alergia" valor={v.alergia} />
                          <CampoHistorico titulo="Descrição da alergia" valor={v.alergiaDesc} />
                          <CampoHistorico titulo="Data do plantão" valor={formatarDataHistorico(v.dataPlantao)} />
                          <CampoHistorico titulo="Setor" valor={setorNome} />
                          <CampoHistorico titulo="Posto" valor={v.posto} />
                          <CampoHistorico titulo="Turno" valor={v.turno} />
                          <CampoHistorico titulo="Grau de dependência" valor={v.grauDependencia} />
                          <CampoHistorico titulo="Prioridade" valor={v.prioridade} />
                          <CampoHistorico titulo="Status" valor={v.status} />
                          <CampoHistorico titulo="Nível de consciência" valor={v.nivelConsciencia} />
                          <CampoHistorico titulo="Respiração" valor={v.respiracao} />
                          <CampoHistorico titulo="Fisioterapia" valor={v.fisioterapia} />
                          <CampoHistorico titulo="Cuidados" valor={v.cuidados} />
                          <CampoHistorico titulo="Avaliações" valor={v.avaliacoes} />
                          <CampoHistorico titulo="Exames concluídos" valor={v.examesConcluidos} />
                          <CampoHistorico titulo="Exames pendentes" valor={v.examesPendentes} />
                          <CampoHistorico titulo="Comorbidades / AMP" valor={v.comorbidades} />
                          <CampoHistorico titulo="AMP" valor={[v.ampHas && "HAS", v.ampDm && "DM", v.ampOutros && `Outros: ${v.ampOutrosDesc ?? "—"}`].filter(Boolean).join(", ")} />
                          <CampoHistorico titulo="HD" valor={v.hd} />
                          <CampoHistorico titulo="ATB" valor={v.atbAtivo ? `${v.atbQual ?? "—"} ${v.atbDose ?? ""}`.trim() : null} />
                          <CampoHistorico titulo="Pele" valor={v.peleStatus === "INTEGRA" ? "Íntegra" : v.peleStatus === "NAO_INTEGRA" ? "Não íntegra" : null} />
                          <CampoHistorico titulo="LPP" valor={v.peleLpp ? `Grau: ${v.peleLppGrau ?? "—"} | Local: ${v.peleLppLocal ?? "—"}` : null} />
                          <CampoHistorico titulo="Tipo de dieta" valor={v.tipoDieta} />
                          <CampoHistorico titulo="Diurese" valor={v.diureseTipo} />
                          <CampoHistorico titulo="Evacuação" valor={v.evacuacaoPresente === true ? "Presente" : v.evacuacaoPresente === false ? "Ausente" : null} />
                          <CampoHistorico titulo="Dispositivos" valor={[
                            v.dispAvp && `AVP: ${v.dispAvpDesc ?? "—"}`,
                            v.dispCvc && `CVC: ${v.dispCvcDesc ?? "—"}`,
                            v.dispSng && `SNG: ${v.dispSngDesc ?? "—"}`,
                            v.dispSne && `SNE: ${v.dispSneDesc ?? "—"}`,
                            v.dispDreno && `DRENO: ${v.dispDrenoDesc ?? "—"}`,
                            v.dispSvd && `SVD: ${v.dispSvdDesc ?? "—"}`,
                          ].filter(Boolean).join(" | ")} />
                          <CampoHistorico titulo="Segurança" valor={[v.segPulseira && "Pulseira/Quadro", v.segRiscoQueda && "Risco queda", v.segRiscoBronco && "Risco bronco", v.segGrades && "Grades", v.segRiscoFlebite && "Risco flebite", v.segRiscoLpp && "Risco LPP"].filter(Boolean).join(", ")} />
                          <CampoHistorico titulo="Protocolos" valor={[v.protNews && "NEWS", v.protTev && "TEV", v.protSepse && "Sepse", v.protDor && "Dor", v.protAvc && "AVC", v.protDorToracica && "Dor torácica"].filter(Boolean).join(", ")} />
                          <CampoHistorico titulo="Med. alta vigilância" valor={v.medAltaVigilancia ? v.medAltaVigilanciaDesc : null} />
                          <CampoHistorico titulo="Curativo" valor={v.curativo} />
                          <CampoHistorico titulo="Metas diárias" valor={v.metasDiarias} />
                          <CampoHistorico titulo="Enfermeira resp." valor={v.enfermeiraResp} />
                          <CampoHistorico titulo="Técnicos" valor={v.tecnicosResp} />
                          <CampoHistorico titulo="Pendências" valor={[
                            v.pendPrescricao && "Prescrição",
                            v.pendAvaliacaoEspec && `Avaliação espec.: ${v.pendAvaliacaoEspecDesc ?? "—"}`,
                            v.pendExame && `Exame: ${v.pendExameDesc ?? "—"}`,
                            v.pendTransferencia && "Transferência",
                          ].filter(Boolean).join(", ")} />
                          <div className="md:col-span-2"><CampoHistorico titulo="Observação" valor={v.observacoes} /></div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {modalAltaAberto && (
        <div className="fixed inset-0 z-50 bg-ink-900/50 backdrop-blur-sm flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-xl font-bold text-ink-800">Dar alta do paciente</h2>
                <p className="text-sm text-ink-500 mt-1">Informe o motivo da alta antes de finalizar.</p>
              </div>
              <button type="button" onClick={() => { if (!altaMutation.isPending) { setModalAltaAberto(false); setMotivoAlta(""); } }} className="text-ink-400 hover:text-ink-700"><X size={22} /></button>
            </div>
            <div className="bg-ink-50 rounded-xl p-4 mb-4 text-sm">
              <p><span className="text-ink-500">Paciente:</span> <strong>{form.paciente}</strong></p>
              <p><span className="text-ink-500">Atendimento:</span> {form.atendimento}</p>
              <p><span className="text-ink-500">Leito:</span> {form.leito || "—"}</p>
            </div>
            <label className="block text-sm font-semibold text-ink-700 mb-2">Motivo da alta</label>
            <textarea value={motivoAlta} onChange={e => setMotivoAlta(e.target.value)} placeholder="Exemplo: Alta médica, transferência, óbito, evasão..." className="w-full min-h-32 border rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand" />
            <div className="flex justify-end gap-3 mt-5">
              <button type="button" onClick={() => { setModalAltaAberto(false); setMotivoAlta(""); }} disabled={altaMutation.isPending} className="px-4 py-2 border rounded-lg text-ink-700 hover:bg-ink-50 disabled:opacity-60">Cancelar</button>
              <button type="button" onClick={() => { if (!motivoAlta.trim()) { alert("Informe o motivo da alta."); return; } altaMutation.mutate(); }} disabled={altaMutation.isPending} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60">
                {altaMutation.isPending ? "Registrando..." : "Confirmar alta"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}