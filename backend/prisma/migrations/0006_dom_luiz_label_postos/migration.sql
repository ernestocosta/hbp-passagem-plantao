-- O nome certo do hospital é "Dom Luiz I" (estava gravado "Don Luiz I").
-- A coluna "hospital" guarda o próprio texto exibido, então corrige o dado.
UPDATE "Setor" SET "hospital" = 'Dom Luiz I' WHERE "hospital" = 'Don Luiz I';

-- No Dom Luiz I nenhum setor é dividido em postos. Camões e UTI Clínico 1
-- tinham ficado com "Usa postos" ligado.
UPDATE "Setor" SET "usaPostos" = false, "postoCorte" = NULL WHERE "codigo" IN ('CAMOES', 'UTI1');
