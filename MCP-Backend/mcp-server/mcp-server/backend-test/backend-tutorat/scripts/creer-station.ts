// Enregistre une station Raspberry Pi et affiche SON secret (une seule fois).
//   npm run station:creer -- station-01
// Relancer la commande pour la même station = nouveau secret (l'ancien ne marche plus) et station libérée.
import { prisma } from "../src/db.js";
import { genererSecret, hacherSecret } from "../src/lib/stations.js";

const id = process.argv[2];
if (!id || !/^[A-Za-z0-9_-]{1,50}$/.test(id)) {
  console.error("Usage : npm run station:creer -- station-01   (lettres, chiffres, _ et - uniquement)");
  process.exit(1);
}

const secret = genererSecret();
const libre = { etudiantId: null, cleApi: null, nomEtudiant: null, code: null, codeExpireLe: null, lieeLe: null };
await prisma.station.upsert({
  where: { id },
  update: { secretHash: hacherSecret(secret), ...libre },
  create: { id, secretHash: hacherSecret(secret) },
});
await prisma.$disconnect();

console.log(`Station « ${id} » enregistrée. À copier dans ~/station/station.env sur le Raspberry Pi :\n`);
console.log(`STATION_ID=${id}`);
console.log(`STATION_SECRET=${secret}\n`);
console.log("Ce secret n'est affiché qu'UNE fois (la base ne garde que son empreinte).");
