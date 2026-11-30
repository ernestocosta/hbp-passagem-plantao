// Utilidades compartilhadas pela navegação em "pastas" (Alas → Postos →
// Pacientes). Mantidas num único lugar para que a Ala e o Posto usem
// exatamente a mesma lógica de extração/rótulo em todas as telas.
//
// O campo `posto` no banco não tem um formato único — hoje existem registros
// como "POSTO 1" (com espaço) e no passado já se usou "POSTO_1" (com
// underscore). Por isso nunca comparamos a string inteira: extraímos só o
// número e comparamos por ele, o que funciona com qualquer variação de
// formatação que já esteja salva.

export function extrairNumeroPosto(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = String(raw).match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

// Identificador de posto usado nas rotas (/postos/:setorId/posto/:posto).
// É só o número — nunca o texto salvo no banco — pra não depender de qual
// variação de formatação foi usada ao cadastrar o plantão.
export function postoParam(numero: number): string {
  return String(numero);
}

export function postoLabel(numero: number): string {
  return `Posto ${numero}`;
}

export function pacienteEhDoPosto(posto: string | null | undefined, numero: number): boolean {
  return extrairNumeroPosto(posto) === numero;
}

// Posto automático pelo número do leito (alas com Setor.postoCorte).
// Pega o último grupo de dígitos do nome do leito no MV:
//   "ENF-612A" → 612, "APT-701" → 701, "UTISF-11" → 11, "SUITE-703" → 703
// e compara com o corte: até o corte = Posto 1, acima = Posto 2.
// Sem corte configurado ou leito sem número → null (posto escolhido na mão).
export function postoPorLeito(leito: string | null | undefined, corte: number | null | undefined): number | null {
  if (corte == null || !leito) return null;
  const grupos = String(leito).match(/\d+/g);
  if (!grupos) return null;
  const numero = Number(grupos[grupos.length - 1]);
  return numero <= corte ? 1 : 2;
}
