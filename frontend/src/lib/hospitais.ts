// Hospitais da HBP. O texto é o mesmo gravado em Setor.hospital.
export const DOM_LUIZ = "Dom Luiz I";
export const SAO_JOAO = "São João de Deus";
export const HOSPITAIS = [DOM_LUIZ, SAO_JOAO];

// No Dom Luiz I nenhum setor é dividido em postos (a API também barra).
export const hospitalUsaPostos = (hospital: string | null | undefined) => hospital !== DOM_LUIZ;
