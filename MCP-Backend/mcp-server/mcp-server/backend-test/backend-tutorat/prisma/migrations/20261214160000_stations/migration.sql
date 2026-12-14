-- Stations Raspberry Pi liées à un étudiant (liaison par code à 6 chiffres).

-- CreateTable
CREATE TABLE "station" (
    "id" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "etudiant_id" INTEGER,
    "cle_api" TEXT,
    "nom_etudiant" TEXT,
    "code" TEXT,
    "code_expire_le" TIMESTAMP(3),
    "liee_le" TIMESTAMP(3),
    "cree_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "station_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "station_code_key" ON "station"("code");

-- CreateIndex
CREATE INDEX "station_etudiant_id_idx" ON "station"("etudiant_id");

-- AddForeignKey
ALTER TABLE "station" ADD CONSTRAINT "station_etudiant_id_fkey" FOREIGN KEY ("etudiant_id") REFERENCES "etudiant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
