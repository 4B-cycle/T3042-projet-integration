import { createHmac } from "node:crypto";
import { signerJwt, verifierJwt, type ClaimsEtudiant } from "./jwt.js";

// Lien d'accès au dashboard : un navigateur ne peut pas envoyer BACKEND_TOKEN + JWT Open WebUI, donc
// le backend fabrique un lien SIGNÉ, valable peu de temps et lié à UN étudiant (champ "sub").
//
// On réutilise le format JWT, mais avec une clé DÉRIVÉE de OPENWEBUI_JWT_SECRET (et pas le secret
// lui-même) : un lien de dashboard ne peut donc jamais servir de JWT d'identité, et inversement.
// Le MCP ne connaît pas OPENWEBUI_JWT_SECRET : il ne peut pas fabriquer de lien lui-même.

export const DUREE_LIEN_SECONDES = 15 * 60;

const cleDuLien = (secret: string) => createHmac("sha256", secret).update("dashboard-lien-v1").digest("hex");

export function creerJetonDashboard(
  sub: string,
  secret: string,
  dureeSecondes = DUREE_LIEN_SECONDES,
  maintenantMs = Date.now(),
): string {
  return signerJwt({ sub }, cleDuLien(secret), dureeSecondes, maintenantMs);
}

/** Renvoie les claims si le lien est authentique et non expiré, sinon null. */
export function verifierJetonDashboard(jeton: string, secret: string, maintenantMs = Date.now()): ClaimsEtudiant | null {
  return verifierJwt(jeton, cleDuLien(secret), maintenantMs);
}
