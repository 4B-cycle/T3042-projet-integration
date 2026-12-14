import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

// Outils de la liaison station <-> étudiant (voir routes/stations.ts).

/** Durée de validité d'un code de liaison affiché par la station. */
export const DUREE_CODE_SECONDES = 600;

/** Un étudiant qui se trompe de code trop souvent est bloqué un moment (sinon on peut deviner un code). */
export const MAX_ESSAIS_RATES = 5;
export const FENETRE_ESSAIS_MS = 10 * 60 * 1000;

/** Empreinte SHA-256 (hex) d'un secret de station : on ne garde jamais le secret lui-même. */
export const hacherSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Compare un secret reçu à l'empreinte enregistrée, en temps constant. */
export function secretCorrect(secret: string, empreinteHex: string): boolean {
  const recu = Buffer.from(hacherSecret(secret), "hex");
  const attendu = Buffer.from(empreinteHex, "hex");
  return recu.length === attendu.length && timingSafeEqual(recu, attendu);
}

/** Secret d'une nouvelle station (affiché une seule fois par scripts/creer-station.ts). */
export const genererSecret = () => randomBytes(24).toString("base64url");

/** Code de liaison à 6 chiffres, tiré au hasard de façon cryptographique. */
export const genererCode = () => randomInt(0, 1_000_000).toString().padStart(6, "0");

/**
 * Chiffre la clé API de l'étudiant (AES-256-GCM). Résultat en base64 : iv (12 o) | tag (16 o) | texte chiffré.
 * GCM vérifie aussi l'intégrité : une valeur modifiée en base ne se déchiffre plus.
 */
export function chiffrer(texte: string, cleHex: string): string {
  const iv = randomBytes(12);
  const chiffreur = createCipheriv("aes-256-gcm", Buffer.from(cleHex, "hex"), iv);
  const chiffre = Buffer.concat([chiffreur.update(texte, "utf8"), chiffreur.final()]);
  return Buffer.concat([iv, chiffreur.getAuthTag(), chiffre]).toString("base64");
}

/** Déchiffre une valeur produite par chiffrer(). Lève une erreur si la clé est fausse ou la valeur abîmée. */
export function dechiffrer(valeur: string, cleHex: string): string {
  const brut = Buffer.from(valeur, "base64");
  const dechiffreur = createDecipheriv("aes-256-gcm", Buffer.from(cleHex, "hex"), brut.subarray(0, 12));
  dechiffreur.setAuthTag(brut.subarray(12, 28));
  return Buffer.concat([dechiffreur.update(brut.subarray(28)), dechiffreur.final()]).toString("utf8");
}

/** Compte les codes faux par étudiant (en mémoire : remis à zéro au redémarrage, suffisant ici). */
export class LimiteurEssais {
  private essais = new Map<string, { nombre: number; jusqua: number }>();

  constructor(
    private readonly max = MAX_ESSAIS_RATES,
    private readonly fenetreMs = FENETRE_ESSAIS_MS,
  ) {}

  bloque(cle: string, maintenant = Date.now()): boolean {
    const e = this.essais.get(cle);
    if (!e || e.jusqua < maintenant) return false;
    return e.nombre >= this.max;
  }

  echec(cle: string, maintenant = Date.now()) {
    const e = this.essais.get(cle);
    if (!e || e.jusqua < maintenant) this.essais.set(cle, { nombre: 1, jusqua: maintenant + this.fenetreMs });
    else e.nombre++;
  }

  reussite(cle: string) {
    this.essais.delete(cle);
  }

  vider() {
    this.essais.clear();
  }
}
