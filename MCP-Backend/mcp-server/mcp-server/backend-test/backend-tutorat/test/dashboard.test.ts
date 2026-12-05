import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { creerJetonDashboard, verifierJetonDashboard } from "../src/lib/lien-dashboard.js";
import { signerJwt } from "../src/lib/jwt.js";
import { prismaMock, resetPrismaMock } from "./mocks/db.js";
import { AUTH, AUTH_SERVICE, SECRET_JWT, TOKEN_ETUDIANT, authEtudiant, creerApp, type App } from "./helpers.js";

vi.mock("../src/db.js", async () => ({ prisma: (await import("./mocks/db.js")).prismaMock }));

const COURS = [
  { id: 1, titre: "Le modèle OSI", matiere: { nom: "réseau" } },
  { id: 2, titre: "Adressage IPv4", matiere: { nom: "réseau" } },
];
const EXERCICES = [
  { id: 10, niveau: 1, matiere: { nom: "réseau" }, coursId: 1 },
  { id: 11, niveau: 1, matiere: { nom: "réseau" }, coursId: 1 },
  { id: 20, niveau: 2, matiere: { nom: "réseau" }, coursId: 2 },
];

function preparerBase() {
  // alice = étudiant n° 1, bob = étudiant n° 2 ; tout autre identifiant est inconnu.
  prismaMock.etudiant.findUnique.mockImplementation(async ({ where }: { where: { openwebuiId: string } }) =>
    where.openwebuiId === "alice" ? { id: 1, openwebuiId: "alice" } : where.openwebuiId === "bob" ? { id: 2, openwebuiId: "bob" } : null,
  );
  prismaMock.cours.findMany.mockResolvedValue(COURS);
  prismaMock.exercice.findMany.mockResolvedValue(EXERCICES);
  prismaMock.resultat.findMany.mockResolvedValue([
    { exerciceId: 10, reussi: true, score: null, creeLe: new Date("2026-11-20T10:00:00Z") },
    { exerciceId: 11, reussi: true, score: null, creeLe: new Date("2026-11-20T10:05:00Z") },
  ]);
}

describe("dashboard de progression", () => {
  let app: App;
  beforeAll(async () => { app = await creerApp(); });
  afterAll(async () => { await app.close(); });
  beforeEach(() => { resetPrismaMock(); preparerBase(); });

  describe("GET /etudiants/{id}/chapitres (JSON)", () => {
    it("renvoie la progression de l'étudiant, chapitre par chapitre", async () => {
      const r = await app.inject({ method: "GET", url: "/etudiants/alice/chapitres", headers: AUTH });
      expect(r.statusCode).toBe(200);
      const t = r.json();
      const osi = t.matieres[0].chapitres.find((c: { titre: string }) => c.titre === "Le modèle OSI");
      const ipv4 = t.matieres[0].chapitres.find((c: { titre: string }) => c.titre === "Adressage IPv4");
      expect(osi.maitrise).toBe(100);
      expect(osi.statut).toBe("acquis");
      expect(ipv4.maitrise).toBe(0);
      expect(ipv4.statut).toBe("pas_commence");
      expect(t.maitrise_globale).toBe(50); // poids 2 réussis sur 2 + 2 non faits = 2/4
    });

    it("ne lit que les résultats de l'étudiant concerné", async () => {
      await app.inject({ method: "GET", url: "/etudiants/bob/chapitres", headers: authEtudiant("bob") });
      const appel = prismaMock.resultat.findMany.mock.calls[0]![0] as { where: { etudiantId: number } };
      expect(appel.where.etudiantId).toBe(2);
    });

    it("un étudiant inconnu obtient 0 % sans rien créer ni lire de résultat", async () => {
      const r = await app.inject({ method: "GET", url: "/etudiants/zoe/chapitres", headers: authEtudiant("zoe") });
      expect(r.statusCode).toBe(200);
      expect(r.json().maitrise_globale).toBe(0);
      expect(prismaMock.resultat.findMany).not.toHaveBeenCalled();
      expect(prismaMock.etudiant.upsert).not.toHaveBeenCalled();
    });

    it("refuse (403) l'accès à la progression d'un autre étudiant", async () => {
      const r = await app.inject({ method: "GET", url: "/etudiants/bob/chapitres", headers: AUTH });
      expect(r.statusCode).toBe(403);
      expect(prismaMock.resultat.findMany).not.toHaveBeenCalled();
    });

    it("refuse sans identité (401) et refuse le jeton service (403)", async () => {
      const sans = await app.inject({ method: "GET", url: "/etudiants/alice/chapitres" });
      expect(sans.statusCode).toBe(401);
      const service = await app.inject({ method: "GET", url: "/etudiants/alice/chapitres", headers: AUTH_SERVICE });
      expect(service.statusCode).toBe(403);
    });
  });

  describe("POST /etudiants/{id}/dashboard/lien", () => {
    it("fabrique un lien signé de 15 minutes pour l'étudiant identifié", async () => {
      const r = await app.inject({ method: "POST", url: "/etudiants/alice/dashboard/lien", headers: AUTH });
      expect(r.statusCode).toBe(201);
      const corps = r.json();
      expect(corps.url).toContain("/dashboard?t=");
      expect(corps.valable_secondes).toBe(900);
      const jeton = new URL(corps.url).searchParams.get("t")!;
      expect(verifierJetonDashboard(jeton, SECRET_JWT)?.sub).toBe("alice");
      const delai = new Date(corps.expire_a).getTime() - Date.now();
      expect(delai > 14 * 60 * 1000 && delai <= 15 * 60 * 1000).toBe(true);
    });

    it("refuse (403) de fabriquer un lien pour un autre étudiant", async () => {
      const r = await app.inject({ method: "POST", url: "/etudiants/bob/dashboard/lien", headers: AUTH });
      expect(r.statusCode).toBe(403);
    });

    it("refuse sans identité (401) et avec le jeton service (403)", async () => {
      const sans = await app.inject({ method: "POST", url: "/etudiants/alice/dashboard/lien", headers: { authorization: `Bearer ${TOKEN_ETUDIANT}` } });
      expect(sans.statusCode).toBe(401);
      const service = await app.inject({ method: "POST", url: "/etudiants/alice/dashboard/lien", headers: AUTH_SERVICE });
      expect(service.statusCode).toBe(403);
    });
  });

  describe("GET /dashboard?t=... (page HTML publique, accès par lien signé)", () => {
    const lien = (sub: string, duree?: number) => `/dashboard?t=${creerJetonDashboard(sub, SECRET_JWT, duree)}`;

    it("affiche la page de l'étudiant du lien, sans en-têtes d'authentification", async () => {
      const r = await app.inject({ method: "GET", url: lien("alice") });
      expect(r.statusCode).toBe(200);
      expect(r.headers["content-type"]).toContain("text/html");
      expect(r.body).toContain("Le modèle OSI");
      expect(r.body).toContain("Adressage IPv4");
      expect(r.body).toContain("100");
      expect(r.body).toContain("Acquis");
      expect(r.body).toContain("Pas commencé");
    });

    it("applique une politique de sécurité stricte : aucun script, pas de cache, pas de referrer", async () => {
      const r = await app.inject({ method: "GET", url: lien("alice") });
      expect(r.headers["content-security-policy"]).toContain("default-src 'none'");
      expect(r.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.headers["referrer-policy"]).toBe("no-referrer");
      expect(r.headers["x-content-type-options"]).toBe("nosniff");
      expect(r.body).not.toContain("<script");
    });

    it("échappe les textes venant de la base (pas d'injection HTML)", async () => {
      prismaMock.cours.findMany.mockResolvedValue([{ id: 1, titre: "<script>alert(1)</script> & \"co\"", matiere: { nom: "<b>réseau</b>" } }]);
      const r = await app.inject({ method: "GET", url: lien("alice") });
      expect(r.body).not.toContain("<script");
      expect(r.body).not.toContain("<b>réseau</b>");
      expect(r.body).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;co&quot;");
    });

    it("ne montre que les données de l'étudiant du lien (bob ne voit pas celles d'alice)", async () => {
      await app.inject({ method: "GET", url: lien("bob") });
      const appel = prismaMock.resultat.findMany.mock.calls[0]![0] as { where: { etudiantId: number } };
      expect(appel.where.etudiantId).toBe(2);
    });

    it("invite à commencer quand rien n'est fait", async () => {
      prismaMock.resultat.findMany.mockResolvedValue([]);
      const r = await app.inject({ method: "GET", url: lien("alice") });
      expect(r.statusCode).toBe(200);
      expect(r.body).toContain("Tu n’as pas encore commencé");
      expect(r.body).toContain("Demande à ton assistant");
    });

    it("indique quand aucun exercice n'est rattaché à un chapitre", async () => {
      prismaMock.exercice.findMany.mockResolvedValue([]);
      const r = await app.inject({ method: "GET", url: lien("alice") });
      expect(r.body).toContain("Aucun exercice n’est encore rattaché");
    });

    it("refuse (401) sans lien, avec un lien illisible ou expiré", async () => {
      for (const url of ["/dashboard", "/dashboard?t=", "/dashboard?t=pas-un-jeton", lien("alice", -10)]) {
        const r = await app.inject({ method: "GET", url });
        expect(r.statusCode).toBe(401);
        expect(r.body).toContain("Ce lien n’est plus valable");
        expect(r.headers["content-security-policy"]).toContain("default-src 'none'");
      }
      expect(prismaMock.resultat.findMany).not.toHaveBeenCalled();
    });

    it("refuse un lien trafiqué : changer le sub casse la signature", async () => {
      const [entete, , signature] = creerJetonDashboard("alice", SECRET_JWT).split(".");
      const contenu = Buffer.from(JSON.stringify({ sub: "bob", exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url");
      const r = await app.inject({ method: "GET", url: `/dashboard?t=${entete}.${contenu}.${signature}` });
      expect(r.statusCode).toBe(401);
    });

    it("refuse un lien signé avec un autre secret", async () => {
      const faux = creerJetonDashboard("alice", "un-autre-secret-0123456789abcd");
      const r = await app.inject({ method: "GET", url: `/dashboard?t=${faux}` });
      expect(r.statusCode).toBe(401);
    });

    it("un JWT d'identité Open WebUI ne peut pas servir de lien de dashboard", async () => {
      const jwtIdentite = signerJwt({ sub: "alice" }, SECRET_JWT);
      const r = await app.inject({ method: "GET", url: `/dashboard?t=${jwtIdentite}` });
      expect(r.statusCode).toBe(401);
    });

    it("un lien de dashboard ne peut pas servir de JWT d'identité sur l'API", async () => {
      const jeton = creerJetonDashboard("alice", SECRET_JWT);
      const r = await app.inject({
        method: "GET",
        url: "/etudiants/alice/chapitres",
        headers: { authorization: `Bearer ${TOKEN_ETUDIANT}`, "x-openwebui-user-jwt": jeton },
      });
      expect(r.statusCode).toBe(401);
    });
  });
});
