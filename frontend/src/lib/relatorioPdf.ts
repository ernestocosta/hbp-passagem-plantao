import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const LABEL_PRIORIDADE: Record<string, string> = {
  BAIXA: "Baixa", MEDIA: "Média", ALTA: "Alta", CRITICA: "Crítica", INDEFINIDA: "Indefinida",
};
const LABEL_STATUS: Record<string, string> = {
  ESTAVEL: "Estável", INSTAVEL: "Instável", AGUARDANDO: "Aguardando", ALTA: "Alta", INDEFINIDO: "Indefinido",
};
const LABEL_TURNO: Record<string, string> = {
  MANHA: "Manhã", TARDE: "Tarde", NOITE: "Noite",
};

function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

export interface RelatorioData {
  periodo: { from: string; to: string };
  total: number;
  criticos: number;
  altas: number;
  porSetor: { setor: string; total: number }[];
  porPrioridade: { prioridade: string; total: number }[];
  porStatus: { status: string; total: number }[];
  porTurno: { turno: string; total: number }[];
  registros: {
    dataPlantao: string;
    turno: string;
    paciente: string;
    atendimento: string;
    leito: string | null;
    posto: string | null;
    prioridade: string | null;
    status: string | null;
    setor: { codigo: string; nome: string };
  }[];
}

const VERDE = "#3E8E41";
const CINZA_TEXTO = "#374151";
const CINZA_CLARO = "#98a2ae";

export function gerarRelatorioPdf(dados: RelatorioData, geradoPor: string) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const largura = doc.internal.pageSize.getWidth();
  const margem = 14;

  // ── Cabeçalho ────────────────────────────────────────────────
  doc.setFillColor(VERDE);
  doc.rect(0, 0, largura, 22, "F");
  doc.setTextColor("#ffffff");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Hospital Beneficente Portuguesa do Pará", margem, 10);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("Relatório de Passagem de Plantão de Enfermagem", margem, 16.5);

  let y = 30;
  doc.setTextColor(CINZA_TEXTO);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`Período: ${formatarData(dados.periodo.from)} a ${formatarData(dados.periodo.to)}`, margem, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(CINZA_CLARO);
  const geradoEm = new Date().toLocaleString("pt-BR");
  doc.text(`Gerado em ${geradoEm} por ${geradoPor}`, margem, y + 5);

  y += 14;

  // ── Resumo ──────────────────────────────────────────────────
  autoTable(doc, {
    startY: y,
    margin: { left: margem, right: margem },
    head: [["Total de registros", "Pacientes críticos", "Altas registradas", "Setores no período"]],
    body: [[
      String(dados.total),
      String(dados.criticos),
      String(dados.altas),
      String(dados.porSetor.length),
    ]],
    theme: "grid",
    headStyles: { fillColor: VERDE, textColor: "#ffffff", fontStyle: "bold", halign: "center" },
    bodyStyles: { halign: "center", fontStyle: "bold", fontSize: 12, textColor: CINZA_TEXTO },
  });

  y = (doc as any).lastAutoTable.finalY + 10;

  // ── Por setor / prioridade lado a lado ─────────────────────
  const metadeLargura = (largura - margem * 2 - 6) / 2;

  autoTable(doc, {
    startY: y,
    margin: { left: margem },
    tableWidth: metadeLargura,
    head: [["Setor", "Registros"]],
    body: dados.porSetor.map((s) => [s.setor, String(s.total)]),
    theme: "striped",
    headStyles: { fillColor: "#232b36", fontSize: 9 },
    bodyStyles: { fontSize: 9 },
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margem + metadeLargura + 6 },
    tableWidth: metadeLargura,
    head: [["Prioridade", "Registros"]],
    body: dados.porPrioridade.map((p) => [LABEL_PRIORIDADE[p.prioridade] ?? p.prioridade, String(p.total)]),
    theme: "striped",
    headStyles: { fillColor: "#232b36", fontSize: 9 },
    bodyStyles: { fontSize: 9 },
  });

  const y1 = (doc as any).lastAutoTable.finalY;

  // ── Por status / turno lado a lado ─────────────────────────
  const y2start = Math.max(y1, y) + 8;

  autoTable(doc, {
    startY: y2start,
    margin: { left: margem },
    tableWidth: metadeLargura,
    head: [["Status", "Registros"]],
    body: dados.porStatus.map((s) => [LABEL_STATUS[s.status] ?? s.status, String(s.total)]),
    theme: "striped",
    headStyles: { fillColor: "#232b36", fontSize: 9 },
    bodyStyles: { fontSize: 9 },
  });

  autoTable(doc, {
    startY: y2start,
    margin: { left: margem + metadeLargura + 6 },
    tableWidth: metadeLargura,
    head: [["Turno", "Registros"]],
    body: dados.porTurno.map((t) => [LABEL_TURNO[t.turno] ?? t.turno, String(t.total)]),
    theme: "striped",
    headStyles: { fillColor: "#232b36", fontSize: 9 },
    bodyStyles: { fontSize: 9 },
  });

  // ── Lista de registros do período ──────────────────────────
  const yLista = (doc as any).lastAutoTable.finalY + 10;

  autoTable(doc, {
    startY: yLista,
    margin: { left: margem, right: margem },
    head: [["Data", "Turno", "Paciente", "Atend.", "Setor", "Leito", "Prioridade", "Status"]],
    body: dados.registros.map((r) => [
      new Date(r.dataPlantao).toLocaleDateString("pt-BR"),
      LABEL_TURNO[r.turno] ?? r.turno,
      r.paciente,
      r.atendimento,
      `${r.setor?.codigo ?? "—"}${r.posto ? ` / ${r.posto}` : ""}`,
      r.leito ?? "—",
      r.prioridade ? (LABEL_PRIORIDADE[r.prioridade] ?? r.prioridade) : "—",
      r.status ? (LABEL_STATUS[r.status] ?? r.status) : "—",
    ]),
    theme: "striped",
    headStyles: { fillColor: VERDE, fontSize: 9 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: { 2: { cellWidth: 40 } },
    didDrawPage: () => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(CINZA_CLARO);
      doc.text(
        `Página ${doc.getCurrentPageInfo().pageNumber} de ${pageCount}`,
        largura - margem,
        doc.internal.pageSize.getHeight() - 8,
        { align: "right" }
      );
      doc.text(
        "Sistema de Passagem de Plantão — HBP",
        margem,
        doc.internal.pageSize.getHeight() - 8
      );
    },
  });

  const nomeArquivo = `relatorio-passagem-plantao_${dados.periodo.from}_a_${dados.periodo.to}.pdf`;
  doc.save(nomeArquivo);
}
