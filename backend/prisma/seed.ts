import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const username = process.env.ADMIN_USERNAME ?? "admin";
  const password = process.env.ADMIN_PASSWORD ?? "troque-aqui";
  const fullName = process.env.ADMIN_NAME ?? "Administrador";
  const email = process.env.ADMIN_EMAIL ?? "admin@exemplo.local";

  const hash = await bcrypt.hash(password, 12);

  const admin = await prisma.user.upsert({
    where: { username },
    update: {},
    create: {
      username,
      email,
      fullName,
      passwordHash: hash,
      source: "LOCAL",
      role: Role.ADMIN,
      active: true,
    },
  });

  // Alas e UTIs dos dois hospitais. cdUnidInt = CD_UNID_INT do Oracle/MV
  // (LEITO.CD_UNID_INT), usado pra listar os internados da ala direto do MV.
  //
  // usaPostos + postoCorte: a ala é UMA unidade no MV, mas a enfermagem
  // divide em Posto 1 / Posto 2 pelo número do leito. postoCorte = último
  // leito do Posto 1 (ex.: 6º andar 601–614 = Posto 1, 615–623 = Posto 2).
  // No Dom Luiz I nenhum setor usa postos (a API também bloqueia).
  //
  // Na criação o seed grava tudo. Nas próximas subidas ele só atualiza o que
  // é estrutural (hospital, tipo, ordem, cdUnidInt) — nome, usaPostos,
  // postoCorte e ativo/inativo ficam com o que o admin ajustar na tela Setores.
  // Exceção: no Dom Luiz I o seed sempre desliga os postos.
  type SetorSeed = {
    codigo: string;
    nome: string;
    hospital: string;
    tipo: "ALA" | "UTI";
    cdUnidInt: number;
    usaPostos?: boolean;
    postoCorte?: number;
  };
  const DL = "Dom Luiz I";
  const SJD = "São João de Deus";
  const setores: SetorSeed[] = [
    // ── Dom Luiz I — Alas ──
    { codigo: "CAMOES", nome: "Ala Camões", hospital: DL, tipo: "ALA", cdUnidInt: 3 },
    { codigo: "FIDALGO", nome: "Antônio Maria Fidalgo", hospital: DL, tipo: "ALA", cdUnidInt: 2 },
    { codigo: "GMOREIRA", nome: "Gilberto Moreira", hospital: DL, tipo: "ALA", cdUnidInt: 7 },
    { codigo: "ADRIANO", nome: "Adriano Guimarães", hospital: DL, tipo: "ALA", cdUnidInt: 1 },
    { codigo: "PTEIXEIRA", nome: "Pedro Teixeira", hospital: DL, tipo: "ALA", cdUnidInt: 4 },
    { codigo: "JBARBOSA", nome: "Júlio Barbosa", hospital: DL, tipo: "ALA", cdUnidInt: 25 },
    { codigo: "JDPAES", nome: "José Dias Paes", hospital: DL, tipo: "ALA", cdUnidInt: 8 },
    { codigo: "BOCAGE", nome: "Manoel Maria Bocage", hospital: DL, tipo: "ALA", cdUnidInt: 5 },
    { codigo: "EAMARAL", nome: "Emílio Amaral", hospital: DL, tipo: "ALA", cdUnidInt: 9 },
    { codigo: "VILHENA", nome: "Felipa de Vilhena", hospital: DL, tipo: "ALA", cdUnidInt: 12 },
    { codigo: "LAURO", nome: "Lauro Magalhães", hospital: DL, tipo: "ALA", cdUnidInt: 11 },
    { codigo: "JCORREA", nome: "Jorge Corrêa", hospital: DL, tipo: "ALA", cdUnidInt: 10 },
    // ── Dom Luiz I — UTIs ──
    { codigo: "UTIFAT", nome: "UTI Fátima", hospital: DL, tipo: "UTI", cdUnidInt: 32 },
    { codigo: "UTI1", nome: "UTI Clínico 1", hospital: DL, tipo: "UTI", cdUnidInt: 16 },
    { codigo: "UTI2", nome: "UTI Clínico 2", hospital: DL, tipo: "UTI", cdUnidInt: 29 },
    { codigo: "UTINEO", nome: "UTI Neonatal", hospital: DL, tipo: "UTI", cdUnidInt: 15 },
    // ── São João de Deus — Alas ──
    { codigo: "6AND", nome: "6º Andar", hospital: SJD, tipo: "ALA", cdUnidInt: 41, usaPostos: true, postoCorte: 614 },
    { codigo: "7AND", nome: "7º Andar", hospital: SJD, tipo: "ALA", cdUnidInt: 40, usaPostos: true, postoCorte: 711 },
    { codigo: "PED", nome: "Pediátrica", hospital: SJD, tipo: "ALA", cdUnidInt: 44, usaPostos: true, postoCorte: 811 },
    { codigo: "9AND", nome: "9º Andar", hospital: SJD, tipo: "ALA", cdUnidInt: 46, usaPostos: true, postoCorte: 911 },
    { codigo: "DAY", nome: "Day Clinic", hospital: SJD, tipo: "ALA", cdUnidInt: 37 },
    // ── São João de Deus — UTIs ──
    { codigo: "UTIPED", nome: "UTI Pediátrica", hospital: SJD, tipo: "UTI", cdUnidInt: 45 },
    { codigo: "UTISF", nome: "UTI São Francisco", hospital: SJD, tipo: "UTI", cdUnidInt: 30, usaPostos: true, postoCorte: 10 },
    { codigo: "UCA", nome: "UCA", hospital: SJD, tipo: "UTI", cdUnidInt: 39, usaPostos: true, postoCorte: 10 },
  ];

  for (const [i, s] of setores.entries()) {
    const ordem = (i + 1) * 10;
    await prisma.setor.upsert({
      where: { codigo: s.codigo },
      update: {
        hospital: s.hospital,
        tipo: s.tipo,
        ordem,
        cdUnidInt: s.cdUnidInt,
        ...(s.hospital === DL ? { usaPostos: false, postoCorte: null } : {}),
      },
      create: {
        codigo: s.codigo,
        nome: s.nome,
        hospital: s.hospital,
        tipo: s.tipo,
        ordem,
        cdUnidInt: s.cdUnidInt,
        usaPostos: s.usaPostos ?? false,
        postoCorte: s.postoCorte ?? null,
      },
    });
  }

  // A antiga "autocorreção" que apagava/desativava qualquer setor fora da
  // lista acima foi removida: ela desfazia o que o admin cadastrava pela
  // tela Setores a cada subida do container.

  // Setores que saíram da lista de propósito. Exclui; se já tiver passagem
  // registrada (histórico), só desativa pra não perder dado.
  //   UCINEO: no MV não existe UCI Neonatal separada, só a UTI - NEO-NATAL.
  const removidos = ["UCINEO"];
  for (const codigo of removidos) {
    const s = await prisma.setor.findUnique({ where: { codigo } });
    if (!s) continue;
    try {
      await prisma.setor.delete({ where: { id: s.id } });
      console.log(`Setor "${codigo}" removido.`);
    } catch {
      await prisma.setor.update({ where: { id: s.id }, data: { active: false } });
      console.log(`Setor "${codigo}" tem histórico — desativado em vez de excluído.`);
    }
  }

  // Vincula admin a todos os setores
  const all = await prisma.setor.findMany();
  for (const s of all) {
    await prisma.setorOnUser.upsert({
      where: { userId_setorId: { userId: admin.id, setorId: s.id } },
      update: {},
      create: { userId: admin.id, setorId: s.id },
    });
  }

  // Usuários de teste locais (login LOCAL, fora do fluxo MV) — só pra ter
  // logins de exemplo prontos; como não há vínculo usuário↔ala aplicado
  // como controle de acesso, ambos enxergam todas as alas normalmente.
  const setorCamoes = all.find((s) => s.codigo === "CAMOES")!;
  const setorUti1 = all.find((s) => s.codigo === "UTI1")!;

  const testUsers = [
    { username: "teste.camoes", fullName: "Teste Ala Camões", setor: setorCamoes },
    { username: "teste.uti1", fullName: "Teste UTI Clínico 1", setor: setorUti1 },
  ];

  for (const t of testUsers) {
    const senhaHash = await bcrypt.hash("teste@123", 12);
    const user = await prisma.user.upsert({
      where: { username: t.username },
      update: {},
      create: {
        username: t.username,
        fullName: t.fullName,
        passwordHash: senhaHash,
        source: "LOCAL",
        role: Role.OPERADOR,
        active: true,
      },
    });

    await prisma.setorOnUser.upsert({
      where: { userId_setorId: { userId: user.id, setorId: t.setor.id } },
      update: {},
      create: { userId: user.id, setorId: t.setor.id },
    });
  }

  // Perfis de acesso (abas). O container sobe com `prisma db push`, que não
  // roda o SQL da migration 0004 — então os perfis iniciais nascem aqui.
  // Só na primeira vez (tabela vazia): depois disso quem manda é o admin
  // em Admin → Acessos, e o seed não sobrescreve nada.
  if ((await prisma.perfil.count()) === 0) {
    await prisma.perfil.create({
      data: { nome: "Técnico de Enfermagem", abas: ["passagem"], padrao: true },
    });
    const enfermeiro = await prisma.perfil.create({
      data: { nome: "Enfermeiro", abas: ["dashboard", "passagem"] },
    });
    const supervisor = await prisma.perfil.create({
      data: { nome: "Supervisor", abas: ["dashboard", "passagem", "admin_auditoria"] },
    });

    // Preserva o acesso de quem já usava o sistema antes dos perfis.
    await prisma.user.updateMany({
      where: { perfilId: null, role: Role.OPERADOR },
      data: { perfilId: enfermeiro.id },
    });
    await prisma.user.updateMany({
      where: { perfilId: null, role: Role.SUPERVISOR },
      data: { perfilId: supervisor.id },
    });
    console.log("Perfis de acesso criados.");
  }

  // A aba "Consulta" foi removida do sistema: tira a chave dos perfis e das
  // exceções por usuário que ainda tenham ela gravada.
  for (const p of await prisma.perfil.findMany({ where: { abas: { has: "consulta" } } })) {
    await prisma.perfil.update({ where: { id: p.id }, data: { abas: p.abas.filter((a) => a !== "consulta") } });
  }
  for (const u of await prisma.user.findMany({
    where: { OR: [{ abasExtras: { has: "consulta" } }, { abasBloqueadas: { has: "consulta" } }] },
  })) {
    await prisma.user.update({
      where: { id: u.id },
      data: {
        abasExtras: u.abasExtras.filter((a) => a !== "consulta"),
        abasBloqueadas: u.abasBloqueadas.filter((a) => a !== "consulta"),
      },
    });
  }

  // Perfil automático pelo MV (CD_TIP_PRESTA de DBAMV.TIP_PRESTA).
  // Roda uma vez só: enquanto nenhum perfil tiver tipo MV configurado.
  // Depois disso quem manda é o admin em Admin → Acessos.
  //   4  = ENFERMEIRO(A)                → Enfermeiro
  //   14 = TECNICO(A) EM ENFERMAGEM      → Técnico de Enfermagem
  //   31 = AUXILIAR DE ENFERMAGEM        → Técnico de Enfermagem
  //   qualquer outro / sem prestador    → "Sem acesso" (novo perfil padrão)
  const jaConfigurado = await prisma.perfil.count({ where: { NOT: { tiposMv: { isEmpty: true } } } });
  if (jaConfigurado === 0) {
    await prisma.perfil.updateMany({ where: { nome: "Enfermeiro" }, data: { tiposMv: [4] } });
    await prisma.perfil.updateMany({ where: { nome: "Técnico de Enfermagem" }, data: { tiposMv: [14, 31] } });

    const semAcesso = await prisma.perfil.upsert({
      where: { nome: "Sem acesso" },
      update: {},
      create: { nome: "Sem acesso", abas: [] },
    });
    await prisma.perfil.updateMany({ where: { NOT: { id: semAcesso.id } }, data: { padrao: false } });
    await prisma.perfil.update({ where: { id: semAcesso.id }, data: { padrao: true } });

    // Quem já teve o perfil trocado na mão pelo admin (Admin → Acessos)
    // fica com o perfil fixo — o login não recalcula pra essas pessoas.
    const ajustes = await prisma.auditLog.findMany({
      where: { entity: "UserAcesso", entityId: { not: null } },
      select: { entityId: true, diff: true },
    });
    const fixados = [
      ...new Set(
        ajustes
          .filter((a) => a.diff && typeof a.diff === "object" && "perfilId" in (a.diff as object))
          .map((a) => a.entityId!),
      ),
    ];
    if (fixados.length) {
      await prisma.user.updateMany({ where: { id: { in: fixados } }, data: { perfilManual: true } });
    }
    console.log(`Perfil automático pelo MV configurado (${fixados.length} usuário(s) com perfil fixo).`);
  }

  console.log(`Seed concluído. Admin: ${username}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
