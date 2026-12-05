-- La table "resultat" est créée par 20261128120000_resultats_et_chapitres.
-- Ici, on ajoute seulement une règle que Prisma ne sait pas écrire lui-même :
-- le score est une note sur 100 (déjà validé par Zod ; la base le garantit aussi).
ALTER TABLE "resultat" ADD CONSTRAINT "resultat_score_check" CHECK ("score" IS NULL OR "score" BETWEEN 0 AND 100);
