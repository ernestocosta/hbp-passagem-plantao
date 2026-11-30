import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Remove as passagens fictícias criadas pelos antigos seeds de teste
// (seed-demo / seed-massa, já removidos do projeto). Só apaga o que tem os
// dois marcadores ao mesmo tempo — nome de teste E atendimento de teste —
// pra nunca pegar um atendimento real do MV que por acaso comece com "80".
// O histórico (PlantaoVersion etc.) vai junto por cascata.
//
// Uso: docker compose exec backend npx tsx prisma/limpar-demo.ts
async function main() {
  const resultado = await prisma.plantao.deleteMany({
    where: {
      OR: [
        { atendimento: { startsWith: "80" }, paciente: { startsWith: "TESTE -" } },
        { atendimento: "999999", paciente: "PACIENTE FICTÍCIO - TESTE" },
      ],
    },
  });

  console.log(`${resultado.count} plantões fictícios removidos.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
