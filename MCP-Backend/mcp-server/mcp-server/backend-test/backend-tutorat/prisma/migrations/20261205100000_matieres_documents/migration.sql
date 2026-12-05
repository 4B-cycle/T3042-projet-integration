-- Migration écrite À LA MAIN (pas générée telle quelle par Prisma).
-- Pourquoi ? Prisma voulait supprimer les colonnes texte "matiere" puis en créer
-- de nouvelles vides : les données existantes auraient été perdues.
-- Ici on DÉPLACE les matières vers la nouvelle table, puis seulement on supprime l'ancienne colonne.

-- 1. Nouvelles tables ----------------------------------------------------------

CREATE TYPE "type_document" AS ENUM ('COURS', 'EXERCICES', 'LABORATOIRE');

CREATE TABLE "matiere" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "code" TEXT,

    CONSTRAINT "matiere_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document" (
    "id" SERIAL NOT NULL,
    "titre" TEXT NOT NULL,
    "fichier" TEXT NOT NULL,
    "type" "type_document" NOT NULL,
    "nb_pages" INTEGER NOT NULL,
    "auteurs" TEXT,
    "matiere_id" INTEGER NOT NULL,
    "importe_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_pkey" PRIMARY KEY ("id")
);

-- 2. Remplir "matiere" avec les matières déjà écrites dans les 4 tables -----------
-- La "cle" = nom en minuscules, sans accents ni espaces en trop.
-- Même règle que normaliserMatiere() dans src/lib/matieres.ts : les deux doivent rester identiques.
CREATE FUNCTION pg_temp.cle_matiere(t TEXT) RETURNS TEXT AS $$
  SELECT regexp_replace(
           translate(lower(trim(t)), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'),
           '\s+', ' ', 'g')
$$ LANGUAGE SQL IMMUTABLE;

INSERT INTO "matiere" ("nom", "cle")
SELECT
  -- première lettre en majuscule : "réseau" -> "Réseau"
  upper(left(min(trim(m)), 1)) || substr(min(trim(m)), 2),
  pg_temp.cle_matiere(m)
FROM (
  SELECT "matiere" AS m FROM "cours"
  UNION ALL SELECT "matiere" FROM "exercice"
  UNION ALL SELECT "matiere" FROM "examen"
  UNION ALL SELECT "matiere" FROM "difficulte"
) AS toutes
GROUP BY pg_temp.cle_matiere(m);

-- 3. Remplacer la colonne texte par une clé étrangère, table par table ------------
-- On ajoute la colonne vide, on la remplit, PUIS on la rend obligatoire.

ALTER TABLE "cours" ADD COLUMN "matiere_id" INTEGER;
UPDATE "cours" c SET "matiere_id" = m."id" FROM "matiere" m WHERE m."cle" = pg_temp.cle_matiere(c."matiere");
ALTER TABLE "cours" ALTER COLUMN "matiere_id" SET NOT NULL;

ALTER TABLE "exercice" ADD COLUMN "matiere_id" INTEGER;
UPDATE "exercice" e SET "matiere_id" = m."id" FROM "matiere" m WHERE m."cle" = pg_temp.cle_matiere(e."matiere");
ALTER TABLE "exercice" ALTER COLUMN "matiere_id" SET NOT NULL;

ALTER TABLE "examen" ADD COLUMN "matiere_id" INTEGER;
UPDATE "examen" x SET "matiere_id" = m."id" FROM "matiere" m WHERE m."cle" = pg_temp.cle_matiere(x."matiere");
ALTER TABLE "examen" ALTER COLUMN "matiere_id" SET NOT NULL;

ALTER TABLE "difficulte" ADD COLUMN "matiere_id" INTEGER;
UPDATE "difficulte" d SET "matiere_id" = m."id" FROM "matiere" m WHERE m."cle" = pg_temp.cle_matiere(d."matiere");
ALTER TABLE "difficulte" ALTER COLUMN "matiere_id" SET NOT NULL;

-- "Réseau" et "réseau" sont maintenant LA MÊME matière : une même difficulté
-- pourrait exister deux fois. On garde la plus ancienne avant de poser l'index unique.
DELETE FROM "difficulte" a USING "difficulte" b
WHERE a."id" > b."id"
  AND a."etudiant_id" = b."etudiant_id"
  AND a."matiere_id" = b."matiere_id"
  AND a."notion" = b."notion";

-- Les anciens index utilisaient la colonne texte : on les supprime avec elle.
DROP INDEX "cours_matiere_idx";
DROP INDEX "difficulte_etudiant_id_matiere_notion_key";
DROP INDEX "exercice_matiere_niveau_idx";

ALTER TABLE "cours" DROP COLUMN "matiere";
ALTER TABLE "exercice" DROP COLUMN "matiere";
ALTER TABLE "examen" DROP COLUMN "matiere";
ALTER TABLE "difficulte" DROP COLUMN "matiere";

-- 4. Nouvelles colonnes (source PDF, pages, ordre...) ---------------------------

ALTER TABLE "cours"
ADD COLUMN "chapitre" TEXT,
ADD COLUMN "contenu" TEXT,
ADD COLUMN "document_id" INTEGER,
ADD COLUMN "ordre" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "page_debut" INTEGER,
ADD COLUMN "page_fin" INTEGER;

-- "cours_id" existe déjà : créé par 20261128120000_resultats_et_chapitres (dashboard).
ALTER TABLE "exercice"
ADD COLUMN "document_id" INTEGER,
ADD COLUMN "page" INTEGER;

-- 5. Règles que Prisma ne sait pas écrire : contraintes CHECK --------------------
ALTER TABLE "exercice" ADD CONSTRAINT "exercice_niveau_check" CHECK ("niveau" BETWEEN 1 AND 3);
ALTER TABLE "document" ADD CONSTRAINT "document_nb_pages_check" CHECK ("nb_pages" > 0);
ALTER TABLE "cours" ADD CONSTRAINT "cours_pages_check"
  CHECK ("page_debut" IS NULL OR "page_fin" IS NULL OR "page_debut" <= "page_fin");

-- 6. Index et clés étrangères (noms identiques à ceux générés par Prisma) ----------

CREATE UNIQUE INDEX "matiere_nom_key" ON "matiere"("nom");
CREATE UNIQUE INDEX "matiere_cle_key" ON "matiere"("cle");
CREATE UNIQUE INDEX "matiere_code_key" ON "matiere"("code");
CREATE UNIQUE INDEX "document_fichier_key" ON "document"("fichier");
CREATE INDEX "cours_matiere_id_ordre_idx" ON "cours"("matiere_id", "ordre");
CREATE INDEX "cours_document_id_idx" ON "cours"("document_id");
CREATE UNIQUE INDEX "difficulte_etudiant_id_matiere_id_notion_key" ON "difficulte"("etudiant_id", "matiere_id", "notion");
CREATE INDEX "exercice_matiere_id_niveau_idx" ON "exercice"("matiere_id", "niveau");

ALTER TABLE "document" ADD CONSTRAINT "document_matiere_id_fkey" FOREIGN KEY ("matiere_id") REFERENCES "matiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cours" ADD CONSTRAINT "cours_matiere_id_fkey" FOREIGN KEY ("matiere_id") REFERENCES "matiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cours" ADD CONSTRAINT "cours_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "exercice" ADD CONSTRAINT "exercice_matiere_id_fkey" FOREIGN KEY ("matiere_id") REFERENCES "matiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exercice" ADD CONSTRAINT "exercice_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- v1 : supprimer un examen supprimait aussi ses exercices (CASCADE). Maintenant ils sont juste détachés.
ALTER TABLE "exercice" DROP CONSTRAINT "exercice_examen_id_fkey";
ALTER TABLE "exercice" ADD CONSTRAINT "exercice_examen_id_fkey" FOREIGN KEY ("examen_id") REFERENCES "examen"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "examen" ADD CONSTRAINT "examen_matiere_id_fkey" FOREIGN KEY ("matiere_id") REFERENCES "matiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "difficulte" ADD CONSTRAINT "difficulte_matiere_id_fkey" FOREIGN KEY ("matiere_id") REFERENCES "matiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
