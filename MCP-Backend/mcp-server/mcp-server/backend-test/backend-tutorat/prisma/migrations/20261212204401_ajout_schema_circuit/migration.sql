-- CreateTable
CREATE TABLE "schema_circuit" (
    "id" SERIAL NOT NULL,
    "exercice_id" INTEGER NOT NULL,
    "type_circuit" TEXT NOT NULL,
    "schema_initial" JSONB NOT NULL,
    "schema_solution" JSONB NOT NULL,
    "composants_autorises" JSONB NOT NULL,
    "cree_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "schema_circuit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "schema_circuit_exercice_id_key" ON "schema_circuit"("exercice_id");

-- AddForeignKey
ALTER TABLE "schema_circuit" ADD CONSTRAINT "schema_circuit_exercice_id_fkey" FOREIGN KEY ("exercice_id") REFERENCES "exercice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
