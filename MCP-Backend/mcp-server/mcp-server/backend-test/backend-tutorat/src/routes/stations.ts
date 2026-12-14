import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { assurerEtudiant, trouverEtudiant } from "../lib/etudiants.js";
import { idParams } from "../lib/schemas.js";
import { DUREE_CODE_SECONDES, LimiteurEssais, chiffrer, dechiffrer, genererCode, secretCorrect } from "../lib/stations.js";

// Liaison d'une station Raspberry Pi au compte d'un étudiant
// ----------------------------------------------------------
//   1. la station demande un code      POST   /stations/{station}/code          (secret de la station)
//   2. elle l'affiche et le dit ; l'étudiant le donne au tuteur dans Open WebUI
//   3. le MCP crée la clé API de l'étudiant et l'envoie avec le code
//                                       POST   /etudiants/{id}/stations/lier     (BACKEND_TOKEN + JWT)
//   4. la station demande toutes les 3 s GET    /stations/{station}/liaison      -> { lie: true, cle_api, ... }
//   5. pour libérer la station          DELETE /stations/{station}/liaison  (la station)
//                                       DELETE /etudiants/{id}/stations     (l'étudiant, via le MCP)

const stationParams = z.object({
  station: z.string().min(1).max(50).regex(/^[A-Za-z0-9_-]+$/),
});

const lierBody = z.object({
  code: z.string().regex(/^\d{6}$/, "Le code fait 6 chiffres"),
  cle_api: z.string().min(10).max(500),
  nom: z.string().trim().min(1).max(60).optional(),
});

/** Champs qui « libèrent » une station (plus d'étudiant, plus de clé, plus de code). */
const STATION_LIBRE = { etudiantId: null, cleApi: null, nomEtudiant: null, lieeLe: null, code: null, codeExpireLe: null };

/** Limiteur partagé par les appels de liaison (exporté pour pouvoir le vider dans les tests). */
export const limiteurLiaison = new LimiteurEssais();

const codeErreurPrisma = (e: unknown) => (e as { code?: unknown } | null)?.code;

/** Clé de chiffrement des clés API ; sans elle, la liaison est désactivée (503) mais le reste du backend marche. */
function cleChiffrement(reply: FastifyReply): string | null {
  if (!config.STATION_CLE_CHIFFREMENT) {
    void reply.code(503).send({ error: "Liaison des stations désactivée : STATION_CLE_CHIFFREMENT n'est pas configuré" });
    return null;
  }
  return config.STATION_CLE_CHIFFREMENT;
}

/** Vérifie la station : identifiant valide + en-tête X-Station-Secret correct. Renvoie la station ou null (401 envoyé). */
async function authentifierStation(req: FastifyRequest, reply: FastifyReply) {
  const params = stationParams.safeParse(req.params);
  const secret = req.headers["x-station-secret"];
  if (params.success && typeof secret === "string" && secret.length > 0) {
    const station = await prisma.station.findUnique({ where: { id: params.data.station } });
    // Même réponse pour « station inconnue » et « mauvais secret » : on ne dit pas lequel des deux.
    if (station && secretCorrect(secret, station.secretHash)) return station;
  }
  void reply.code(401).send({ error: "Station inconnue ou secret incorrect" });
  return null;
}

// Routes PUBLIQUES côté réseau, mais protégées par le secret de CHAQUE station (pas par BACKEND_TOKEN :
// la station ne doit jamais connaître les jetons du MCP).
export async function stationsRoutes(app: FastifyInstance) {
  // 1. Nouveau code de liaison (et la station est libérée : un nouveau code = un nouvel étudiant)
  app.post("/stations/:station/code", async (req, reply) => {
    if (!cleChiffrement(reply)) return reply;
    const station = await authentifierStation(req, reply);
    if (!station) return reply;

    const maintenant = new Date();
    // Les codes expirés des autres stations libèrent leur valeur (la colonne code est unique).
    await prisma.station.updateMany({
      where: { codeExpireLe: { lt: maintenant } },
      data: { code: null, codeExpireLe: null },
    });
    for (let essai = 0; essai < 5; essai++) {
      const code = genererCode();
      try {
        await prisma.station.update({
          where: { id: station.id },
          data: { ...STATION_LIBRE, code, codeExpireLe: new Date(maintenant.getTime() + DUREE_CODE_SECONDES * 1000) },
        });
        return reply.code(201).send({ code, valable_secondes: DUREE_CODE_SECONDES });
      } catch (erreur) {
        if (codeErreurPrisma(erreur) === "P2002") continue; // code déjà pris par une autre station : on en tire un autre
        throw erreur;
      }
    }
    throw new Error("Impossible de générer un code de liaison unique");
  });

  // 2. La station est-elle liée ? (appelée toutes les quelques secondes pendant l'attente)
  app.get("/stations/:station/liaison", async (req, reply) => {
    const cle = cleChiffrement(reply);
    if (!cle) return reply;
    const station = await authentifierStation(req, reply);
    if (!station) return reply;

    if (station.etudiantId === null || !station.cleApi) {
      const enAttente = Boolean(station.code && station.codeExpireLe && station.codeExpireLe > new Date());
      return { lie: false, code_en_attente: enAttente };
    }
    let cleApi: string;
    try {
      cleApi = dechiffrer(station.cleApi, cle);
    } catch {
      // Clé de chiffrement changée ou valeur abîmée : on libère la station, elle redemandera un code.
      req.log.warn({ station: station.id }, "clé API de station illisible : station libérée");
      await prisma.station.update({ where: { id: station.id }, data: STATION_LIBRE });
      return { lie: false, code_en_attente: false };
    }
    return {
      lie: true,
      cle_api: cleApi,
      etudiant: { nom: station.nomEtudiant },
      liee_le: station.lieeLe?.toISOString() ?? null,
    };
  });

  // 3. La station se libère elle-même (appui long sur MARCHE)
  app.delete("/stations/:station/liaison", async (req, reply) => {
    const station = await authentifierStation(req, reply);
    if (!station) return reply;
    await prisma.station.update({ where: { id: station.id }, data: STATION_LIBRE });
    return reply.code(204).send();
  });
}

// Routes PROTÉGÉES (BACKEND_TOKEN + JWT d'identité, et {id} = étudiant identifié : voir plugins/auth.ts).
export async function stationsEtudiantRoutes(app: FastifyInstance) {
  // 4. Le MCP lie la station du code à l'étudiant identifié, avec SA clé API
  app.post("/etudiants/:id/stations/lier", async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const corps = lierBody.parse(req.body);
    const cle = cleChiffrement(reply);
    if (!cle) return reply;

    if (limiteurLiaison.bloque(id)) {
      return reply.code(429).send({ error: "Trop de codes faux : réessaie dans quelques minutes" });
    }
    const station = await prisma.station.findFirst({
      where: { code: corps.code, codeExpireLe: { gt: new Date() } },
    });
    if (!station) {
      limiteurLiaison.echec(id);
      return reply.code(400).send({ error: "Code invalide ou expiré : demande un nouveau code à la station" });
    }
    limiteurLiaison.reussite(id);

    const etudiant = await assurerEtudiant(id);
    await prisma.station.update({
      where: { id: station.id },
      data: {
        etudiantId: etudiant.id,
        cleApi: chiffrer(corps.cle_api, cle), // jamais en clair dans la base
        nomEtudiant: corps.nom ?? null,
        code: null,
        codeExpireLe: null,
        lieeLe: new Date(),
      },
    });
    return { station: station.id, liee: true };
  });

  // 5. L'étudiant libère toutes ses stations (outil delier_station du MCP)
  app.delete("/etudiants/:id/stations", async (req) => {
    const { id } = idParams.parse(req.params);
    const etudiant = await trouverEtudiant(id);
    if (!etudiant) return { deliees: 0 };
    const resultat = await prisma.station.updateMany({ where: { etudiantId: etudiant.id }, data: STATION_LIBRE });
    return { deliees: resultat.count };
  });
}
