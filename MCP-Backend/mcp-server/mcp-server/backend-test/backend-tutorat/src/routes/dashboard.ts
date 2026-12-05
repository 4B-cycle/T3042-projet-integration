import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { calculerTableau, type TableauEtudiant } from "../lib/chapitres.js";
import { rendreDashboard, rendrePageLienInvalide } from "../lib/dashboard-html.js";
import { trouverEtudiant } from "../lib/etudiants.js";
import { DUREE_LIEN_SECONDES, creerJetonDashboard, verifierJetonDashboard } from "../lib/lien-dashboard.js";
import { idParams } from "../lib/schemas.js";

/** Lit en base ce qu'il faut et calcule la progression d'UN étudiant (jamais celle d'un autre). */
export async function chargerTableau(openwebuiId: string): Promise<TableauEtudiant> {
  const etudiant = await trouverEtudiant(openwebuiId);
  // Base v2 : la matière est une table. On ne lit que son nom, car calculerTableau() travaille sur du texte.
  const nomMatiere = { matiere: { select: { nom: true } } } as const;
  const [cours, exercices, resultats] = await Promise.all([
    prisma.cours
      .findMany({ select: { id: true, titre: true, ...nomMatiere }, orderBy: [{ matiereId: "asc" }, { ordre: "asc" }, { id: "asc" }] })
      .then((lignes) => lignes.map((c) => ({ ...c, matiere: c.matiere.nom }))),
    prisma.exercice
      .findMany({ select: { id: true, niveau: true, coursId: true, ...nomMatiere } })
      .then((lignes) => lignes.map((e) => ({ ...e, matiere: e.matiere.nom }))),
    etudiant
      ? prisma.resultat.findMany({
          where: { etudiantId: etudiant.id },
          select: { exerciceId: true, reussi: true, score: true, creeLe: true },
        })
      : Promise.resolve([]),
  ]);
  return calculerTableau(cours, exercices, resultats);
}

// Routes PROTÉGÉES (BACKEND_TOKEN + JWT d'identité, et {id} = étudiant identifié : voir plugins/auth.ts).
export async function dashboardRoutes(app: FastifyInstance) {
  // GET /etudiants/{id}/chapitres : progression chapitre par chapitre (JSON)
  app.get("/etudiants/:id/chapitres", async (req) => {
    const { id } = idParams.parse(req.params);
    return chargerTableau(id);
  });

  // POST /etudiants/{id}/dashboard/lien : fabrique le lien (signé, 15 minutes) vers la page du dashboard
  app.post("/etudiants/:id/dashboard/lien", async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const maintenant = Date.now();
    const jeton = creerJetonDashboard(id, config.OPENWEBUI_JWT_SECRET, DUREE_LIEN_SECONDES, maintenant);
    const base = (config.DASHBOARD_URL_PUBLIQUE ?? `http://localhost:${config.PORT}`).replace(/\/+$/, "");
    return reply.code(201).send({
      url: `${base}/dashboard?t=${jeton}`,
      expire_a: new Date(maintenant + DUREE_LIEN_SECONDES * 1000).toISOString(),
      valable_secondes: DUREE_LIEN_SECONDES,
    });
  });
}

// Politique de sécurité de la page : aucun script, aucune ressource externe, impossible à intégrer
// dans un autre site, jamais mise en cache, et l'adresse (qui contient le lien) n'est pas transmise.
function entetesSecurite(reply: FastifyReply) {
  return reply
    .header(
      "content-security-policy",
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    )
    .header("referrer-policy", "no-referrer")
    .header("cache-control", "no-store")
    .header("x-content-type-options", "nosniff")
    .header("x-robots-tag", "noindex, nofollow");
}

const dashboardQuery = z.object({ t: z.string().min(1).max(2000) });

// Route PUBLIQUE (hors bloc protégé) : un navigateur ne sait pas envoyer les en-têtes d'identité.
// L'accès se fait avec le lien signé de la route ci-dessus : sans lien valide, rien ne s'affiche.
export async function dashboardPageRoute(app: FastifyInstance) {
  app.get("/dashboard", async (req, reply) => {
    entetesSecurite(reply).type("text/html; charset=utf-8");
    const requete = dashboardQuery.safeParse(req.query);
    const claims = requete.success ? verifierJetonDashboard(requete.data.t, config.OPENWEBUI_JWT_SECRET) : null;
    if (!claims) return reply.code(401).send(rendrePageLienInvalide());

    const tableau = await chargerTableau(claims.sub);
    return reply.send(rendreDashboard(tableau, { expireA: new Date(claims.exp * 1000) }));
  });
}
