-- AlterTable
ALTER TABLE "exercice" ADD COLUMN     "cours_id" INTEGER;

-- CreateTable
CREATE TABLE "resultat" (
    "id" SERIAL NOT NULL,
    "etudiant_id" INTEGER NOT NULL,
    "exercice_id" INTEGER NOT NULL,
    "reussi" BOOLEAN NOT NULL,
    "score" INTEGER,
    "cree_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resultat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "resultat_etudiant_id_cree_le_idx" ON "resultat"("etudiant_id", "cree_le");

-- CreateIndex
CREATE INDEX "exercice_cours_id_idx" ON "exercice"("cours_id");

-- AddForeignKey
ALTER TABLE "exercice" ADD CONSTRAINT "exercice_cours_id_fkey" FOREIGN KEY ("cours_id") REFERENCES "cours"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resultat" ADD CONSTRAINT "resultat_etudiant_id_fkey" FOREIGN KEY ("etudiant_id") REFERENCES "etudiant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resultat" ADD CONSTRAINT "resultat_exercice_id_fkey" FOREIGN KEY ("exercice_id") REFERENCES "exercice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
