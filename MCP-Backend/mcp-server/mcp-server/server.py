"""Serveur MCP de l'AI Student Assistant.

Rôle de ce fichier
------------------
Open WebUI (l'orchestrateur) se connecte à ce serveur et propose ses outils
au LLM (Mistral). Quand le LLM décide d'utiliser un outil, Open WebUI appelle
la fonction Python correspondante ci-dessous.

Ce serveur ne touche JAMAIS directement la base de données : il appelle le
Backend API, qui lui seul parle à PostgreSQL.

    Open WebUI  ──MCP──▶  ce serveur  ──HTTP──▶  Backend API  ──▶  BD

Rappels automatiques (en plus des rappels créés à la main)
----------------------------------------------------------
Une boucle tourne en fond, même quand personne ne parle à l'assistant :

    toutes les AGENDA_SYNC_MINUTES minutes, pour chaque étudiant :
      1. lit son calendrier Moodle (URL du calendrier) -> crée / met à jour / supprime ses rappels
      2. pour chaque rappel, à chaque palier (ex. 72 h, 24 h, 2 h avant) -> un message sur son téléphone (ntfy)

L'étudiant obtient son URL sur https://moodle.ephec.be/calendar/export.php :
« Tous les événements » + « Les 60 prochains jours » -> bouton « URL du calendrier ».

Routes du Backend API utilisées (PROPOSITION à valider avec le backend)
------------------------------------------------------------------------
    GET    /etudiants/{id}/rappels                    -> liste de rappels
    POST   /etudiants/{id}/rappels                    <- {"titre", "date_heure", "uid_externe"?}
    PATCH  /etudiants/{id}/rappels/{id_rappel}        <- champs à modifier, ex. {"palier_notifie": 24}
    DELETE /etudiants/{id}/rappels/{id_rappel}
    GET    /etudiants/{id}/agenda                     -> agenda (404 si pas encore connecté)
    PUT    /etudiants/{id}/agenda                     <- {"url_ical", "sujet_ntfy"}
    GET    /agendas                                   -> agendas de TOUS les étudiants (pour la boucle)
    GET    /etudiants/{id}/exercices?matiere=&niveau= -> liste d'exercices
    GET    /etudiants/{id}/difficultes                -> liste de difficultés
    POST   /etudiants/{id}/difficultes                <- {"matiere", "notion"}
    POST   /etudiants/{id}/resultats                  <- {"exercice_id", "reussi", "score"?}
    GET    /etudiants/{id}/progression                -> bilan par matière
    GET    /cours?recherche=&matiere=                 -> liste de cours

Qui est l'étudiant ? (authentification)
---------------------------------------
Open WebUI signe l'identité de l'utilisateur connecté dans un JWT (en-tête X-OpenWebUI-User-Jwt).
Ce serveur ne vérifie PAS la signature : il lit seulement l'identifiant (champ "sub") pour construire
les URL, puis renvoie le JWT tel quel au backend, qui vérifie la signature et refuse (401 / 403)
tout accès aux données d'un autre étudiant. Deux jetons existent :
    - BACKEND_TOKEN + JWT de l'étudiant : appels faits au nom d'un étudiant (les outils du chat)
    - BACKEND_SERVICE_TOKEN             : boucle automatique seulement (Moodle + notifications)

Format JSON attendu en retour :
    rappel     : {"id": 1, "titre": "...", "date_heure": "2026-10-30 14:00",
                  "uid_externe": null, "palier_notifie": null}
                  (uid_externe = identifiant de l'événement Moodle, null si créé à la main)
                  (palier_notifie = dernier palier envoyé, en heures, null si aucun)
    agenda     : {"etudiant_id": "1", "url_ical": "https://moodle.ephec.be/calendar/export_execute.php?...", "sujet_ntfy": "aisa-..."}
    exercice   : {"id": 1, "matiere": "...", "niveau": 2, "enonce": "..."}
    difficulte : {"matiere": "...", "notion": "..."}
    cours      : {"id": 1, "titre": "...", "matiere": "...", "resume": "..."}
    resultat   : {"id": 7, "exercice_id": 3, "reussi": true, "score": 80}
    progression: {"total_tentatives": 8, "par_matiere": [{"matiere": "réseau", "tentatives": 8,
                  "reussies": 6, "taux_reussite": 75, "derniere_tentative": "2026-11-05T10:00:00.000Z"}]}

Configuration (variables d'environnement)
-----------------------------------------
    BACKEND_URL          adresse du Backend API   (défaut : http://localhost:8001)
    BACKEND_TOKEN        jeton "étudiant" : même valeur que BACKEND_TOKEN du backend (obligatoire)
    BACKEND_SERVICE_TOKEN  jeton "service" de la boucle automatique : même valeur que
                         BACKEND_SERVICE_TOKEN du backend (obligatoire)
    OPENWEBUI_JWT_HEADER nom de l'en-tête du JWT d'identité (défaut : X-OpenWebUI-User-Jwt)
    MCP_HOST             adresse d'écoute de ce serveur (défaut : 0.0.0.0)
    MCP_PORT             port d'écoute de ce serveur (défaut : 8200)
    AGENDA_SYNC_MINUTES  intervalle de la boucle automatique (défaut : 15)
    RAPPEL_PALIERS_HEURES combien d'heures avant l'échéance on prévient (défaut : "72,24,2")
    NTFY_URL             serveur de notifications (défaut : https://ntfy.sh)
"""

# --- Imports -----------------------------------------------------------------

import asyncio  # lancer la boucle automatique en tâche de fond
import base64  # décoder le contenu du JWT d'identité
import json  # lire le contenu du JWT (c'est du JSON)
import logging  # journaliser les erreurs techniques sans exposer les secrets
import os  # lire les variables d'environnement (os.getenv)
import re  # vérifier qu'un identifiant d'étudiant ne contient que des caractères sûrs
import secrets  # générer un nom de sujet ntfy impossible à deviner
from contextlib import asynccontextmanager  # pour écrire le "lifespan" (démarrage / arrêt du serveur)
from datetime import date, datetime, timedelta  # vérifier et comparer les dates
from typing import NamedTuple  # petite structure "id + jeton" pour l'étudiant identifié
from urllib.parse import urljoin, urlparse  # résoudre et vérifier les URL de redirection

import httpx  # client HTTPX standard pour Moodle, le backend et ntfy
from icalendar import Calendar  # lire le format iCal (.ics) du calendrier Moodle
from mcp.server.mcpserver import Context, MCPServer  # MCPServer = le serveur, Context = infos sur la requête en cours

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("ai-student-assistant")

# --- Configuration -----------------------------------------------------------

# Adresse du Backend API. On la lit dans l'environnement pour pouvoir changer
# de machine (PC local, serveur de l'école…) sans modifier le code.
BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8001")

# Jeton "étudiant" : prouve au backend que l'appel vient bien de nous. Il est TOUJOURS envoyé avec
# le JWT de l'étudiant (voir appeler_backend) : seul, il ne donne accès à rien.
BACKEND_TOKEN = os.getenv("BACKEND_TOKEN", "")

# Jeton "service" : réservé à la boucle automatique, qui travaille pour tous les étudiants sans
# qu'aucun ne soit connecté. Le backend ne lui ouvre que /agendas et les rappels.
BACKEND_SERVICE_TOKEN = os.getenv("BACKEND_SERVICE_TOKEN", "")

# Adresse d'écoute (0.0.0.0 = toutes les interfaces, nécessaire si Open WebUI tourne dans Docker).
MCP_HOST = os.getenv("MCP_HOST", "0.0.0.0")

# Port d'écoute. Configurable car Windows réserve parfois des plages de ports
# (Hyper-V, WSL, Docker) : voir "netsh interface ipv4 show excludedportrange protocol=tcp".
# int(...) : os.getenv renvoie toujours du texte, or le port doit être un nombre.
MCP_PORT = int(os.getenv("MCP_PORT", "8200"))  # 8000 est dans une plage réservée par Windows sur ce PC

# En-tête HTTP qui porte l'identité de l'utilisateur connecté, signée par Open WebUI (JWT).
# Côté Open WebUI il faut : ENABLE_FORWARD_USER_INFO_HEADERS=true  ET  FORWARD_USER_INFO_HEADER_JWT_SECRET=<secret>
# (le même secret que OPENWEBUI_JWT_SECRET dans le backend). Sans ça, aucun outil du chat ne fonctionne.
ENTETE_JWT = os.getenv("OPENWEBUI_JWT_HEADER", "X-OpenWebUI-User-Jwt").lower()

# Identifiants acceptés : mêmes caractères que le backend (évite de glisser un "/" dans une URL).
ID_VALIDE = re.compile(r"[A-Za-z0-9_-]{1,100}")

# Rappels automatiques (voir l'explication en haut du fichier).
AGENDA_SYNC_MINUTES = int(os.getenv("AGENDA_SYNC_MINUTES", "15"))
# Paliers de notification, du plus grand au plus petit : [72, 24, 2].
# split(",") découpe le texte "72,24,2" en morceaux, int() les transforme en nombres.
RAPPEL_PALIERS_HEURES = sorted((int(h) for h in os.getenv("RAPPEL_PALIERS_HEURES", "72,24,2").split(",")), reverse=True)
NTFY_URL = os.getenv("NTFY_URL", "https://ntfy.sh")

# On n'importe que les événements des N prochains jours : inutile de remplir
# la base avec des rendez-vous de l'année prochaine.
AGENDA_JOURS = 60

# Seule adresse d'agenda acceptée. Sans cette vérification, n'importe qui
# pourrait faire télécharger à NOTRE serveur une adresse interne du réseau
# (ex. http://192.168.1.1/admin) : c'est une faille appelée SSRF.
AGENDA_HOTE_AUTORISE = "moodle.ephec.be"

# Heure donnée aux événements « toute la journée » (ils n'ont pas d'heure).
HEURE_JOURNEE_ENTIERE = 8

# Copie des événements Moodle dans le calendrier d'Open WebUI (voir copier_moodle_dans_calendrier).
# Adresse d'Open WebUI VUE DEPUIS CE SERVEUR (ici : même PC, port publié par Docker).
OPENWEBUI_URL = os.getenv("OPENWEBUI_URL", "http://localhost:3000").rstrip("/")
# Calendrier dédié créé chez l'étudiant : on n'écrit JAMAIS dans ses autres calendriers.
CALENDRIER_MOODLE_NOM = "Moodle EPHEC"
CALENDRIER_MOODLE_COULEUR = "#f98012"  # orange Moodle
DUREE_EVENEMENT_MINUTES = 30  # une échéance Moodle n'a pas de durée : on affiche un petit bloc

# --- Fonctions utilitaires (ce ne sont PAS des outils : pas de @mcp.tool) -----


class Identite(NamedTuple):
    """L'étudiant qui parle à l'assistant, tel qu'Open WebUI l'a authentifié."""

    id: str  # identifiant Open WebUI (champ "sub" du JWT) : sert dans les URL du backend
    jeton: str  # le JWT complet, renvoyé tel quel au backend qui en vérifie la signature


# Message renvoyé au LLM (et donc à l'étudiant) quand l'identité manque.
SANS_IDENTITE = (
    "Impossible d'identifier l'étudiant : Open WebUI n'a pas envoyé son identité signée. "
    "Il faut activer ENABLE_FORWARD_USER_INFO_HEADERS et FORWARD_USER_INFO_HEADER_JWT_SECRET côté Open WebUI."
)


def identite_courante(ctx: Context) -> Identite | None:
    """Renvoie l'étudiant qui parle à l'assistant, ou None si on ne peut pas le savoir.

    On ne demande JAMAIS l'id au LLM : un étudiant pourrait lui dire « je suis l'étudiant n°2 » et lire
    les données d'un autre. L'identité vient d'Open WebUI, dans un JWT signé.

    Ici on lit seulement le contenu du JWT, sans vérifier la signature : c'est le backend qui la
    vérifie à chaque appel. Un JWT falsifié est donc refusé (401) avant d'avoir pu servir à quoi que ce soit.
    """
    requete_http = ctx.request_context.request  # la requête HTTP reçue (None si le transport n'est pas HTTP)
    if requete_http is None:
        return None
    jeton = requete_http.headers.get(ENTETE_JWT)  # None si Open WebUI ne l'envoie pas
    if not jeton:
        return None
    try:
        contenu = jeton.split(".")[1]  # un JWT = en-tête.contenu.signature
        contenu += "=" * (-len(contenu) % 4)  # le JWT retire le "remplissage" base64 : on le remet
        id_etudiant = json.loads(base64.urlsafe_b64decode(contenu))["sub"]
    except (IndexError, ValueError, KeyError, TypeError):  # pas un JWT, JSON illisible, "sub" absent...
        return None
    if not isinstance(id_etudiant, str) or not ID_VALIDE.fullmatch(id_etudiant):
        return None
    return Identite(id_etudiant, jeton)


async def appeler_backend(methode: str, chemin: str, *, identite: Identite | None, **options) -> dict | list | str:
    """Envoie une requête au Backend API et renvoie sa réponse JSON.

    En cas de problème, renvoie un message d'erreur (str) au lieu de planter :
    le LLM pourra le lire et l'expliquer à l'étudiant.

    Args:
        methode: "GET", "POST", "PUT", "PATCH" ou "DELETE".
        chemin: la route, ex. "/etudiants/1/rappels".
        identite: l'étudiant au nom duquel on agit (outils du chat), ou None pour la boucle automatique.
            Le paramètre est obligatoire et nommé exprès : on ne peut pas l'oublier sans erreur.
        **options: passées telles quelles à httpx (json=..., params=...).
    """
    if identite is not None:
        # Appel fait au nom d'un étudiant : jeton "étudiant" + JWT signé par Open WebUI.
        # Le backend vérifie la signature et n'ouvre que les données de CET étudiant.
        entetes = {"Authorization": f"Bearer {BACKEND_TOKEN}", ENTETE_JWT: identite.jeton}
    else:
        # Boucle automatique : jeton "service", limité par le backend à /agendas et aux rappels.
        entetes = {"Authorization": f"Bearer {BACKEND_SERVICE_TOKEN}"}
    try:
        # "async with" ouvre le client puis le ferme proprement à la fin du bloc.
        # timeout=10 : on n'attend pas plus de 10 s un backend qui ne répond pas.
        async with httpx.AsyncClient(base_url=BACKEND_URL, headers=entetes, timeout=10) as client:
            reponse = await client.request(methode, chemin, **options)  # envoie la requête et attend la réponse
    except httpx.HTTPError as erreur:  # backend éteint, mauvaise adresse, délai dépassé…
        logger.warning("Backend inaccessible (%s %s) : %s", methode, chemin, type(erreur).__name__)
        return f"Le serveur de données est injoignable ({type(erreur).__name__})."
    if reponse.status_code == 404:  # la ressource demandée n'existe pas
        return "Élément introuvable."
    if reponse.status_code == 401:  # jeton incorrect, ou JWT d'identité manquant / expiré (valable 5 minutes)
        return "Le serveur de données n'a pas pu confirmer l'identité de l'étudiant (session expirée ?). Réessaie."
    if reponse.status_code == 403:  # l'étudiant essaie d'atteindre des données qui ne sont pas les siennes
        return "Accès refusé : ces données ne sont pas accessibles à cet étudiant."
    if reponse.status_code >= 400:  # toute autre erreur (400 données invalides, 500 bug backend…)
        logger.warning("Backend HTTP %s sur %s %s", reponse.status_code, methode, chemin)
        return f"Le serveur de données a refusé la demande (code HTTP {reponse.status_code})."
    if not reponse.content:  # ex. un DELETE qui répond 204 sans contenu
        return {}
    try:
        return reponse.json()  # transforme le texte JSON en dict / list Python
    except ValueError:
        logger.error("Réponse JSON invalide du backend (%s %s, HTTP %s)", methode, chemin, reponse.status_code)
        return "Le serveur de données a renvoyé une réponse illisible."


# --- Rappels automatiques : calendrier Moodle + notifications ------------------


def lire_agenda_ical(contenu: bytes) -> list[dict]:
    """Parse un flux iCalendar et renvoie les événements futurs dans les 60 jours.

    Les dates envoyées au backend sont des dates locales sans fuseau, conformément
    au format historique des rappels. Les événements récurrents (RRULE) restent
    volontairement ignorés : leur expansion nécessite de traiter aussi RDATE/EXDATE.
    """
    if not contenu or not contenu.strip():
        raise ValueError("Le flux iCal est vide.")

    calendrier = Calendar.from_ical(contenu)
    maintenant = datetime.now()
    limite = maintenant + timedelta(days=AGENDA_JOURS)
    evenements = []

    for index, ev in enumerate(calendrier.walk("VEVENT"), start=1):
        try:
            if ev.get("RRULE"):
                continue
            if str(ev.get("STATUS", "")).upper() == "CANCELLED":
                continue
            if ev.get("DTSTART") is None:
                logger.warning("Événement iCal #%s ignoré : DTSTART absent", index)
                continue

            debut = ev.decoded("DTSTART")
            if isinstance(debut, datetime):
                if debut.tzinfo is not None:
                    debut = debut.astimezone().replace(tzinfo=None)
            elif isinstance(debut, date):
                debut = datetime.combine(
                    debut, datetime.min.time()
                ).replace(hour=HEURE_JOURNEE_ENTIERE)
            else:
                logger.warning("Événement iCal #%s ignoré : type DTSTART inattendu (%s)", index, type(debut).__name__)
                continue

            if not maintenant <= debut <= limite:
                continue

            uid = str(ev.get("UID") or "").strip()
            if not uid:
                logger.warning("Événement iCal #%s ignoré : UID absent", index)
                continue

            evenements.append({
                "uid": uid,
                "titre": str(ev.get("SUMMARY", "Sans titre")),
                "date_heure": debut.isoformat(" ", "minutes"),
            })
        except (ValueError, TypeError, KeyError, AttributeError) as erreur:
            logger.warning("Événement iCal #%s ignoré (%s)", index, type(erreur).__name__)

    return evenements


def message_erreur_sans_secret(erreur: Exception) -> str:
    """Retourne un message technique en masquant le jeton Moodle s'il apparaît dans l'URL."""
    return re.sub(r"(?i)(authtoken=)[^&\\s]+", r"\\1[MASQUÉ]", str(erreur))


async def synchroniser_agenda(etudiant_id: str, url_ical: str, identite: Identite | None) -> str:
    """Télécharge, parse et synchronise le calendrier Moodle dans les rappels.

    Les erreurs sont distinguées dans les logs et dans le résultat utilisateur.
    Ne jamais journaliser l'URL complète : elle contient le paramètre authtoken.
    """
    try:
        adresse = urlparse(url_ical)
        port = adresse.port
    except (TypeError, ValueError):
        return "URL Moodle invalide : vérifie l'URL complète copiée depuis Moodle."
    if adresse.scheme != "https" or adresse.hostname != AGENDA_HOTE_AUTORISE:
        return "URL Moodle refusée : seule une URL HTTPS de moodle.ephec.be est acceptée."
    if adresse.username or adresse.password or port not in (None, 443):
        return "URL Moodle refusée : identifiants intégrés ou port non autorisé."

    try:
        timeout = httpx.Timeout(20.0, connect=10.0)
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,  # redirections suivies manuellement pour empêcher un changement d'hôte
            headers={
                "User-Agent": "AI-Student-Assistant/1.0 (Moodle iCalendar sync)",
                "Accept": "text/calendar, text/plain;q=0.9, */*;q=0.1",
            },
        ) as client:
            url_courante = url_ical
            reponse = None
            for _ in range(6):  # URL initiale + maximum cinq redirections
                reponse = await client.get(url_courante)
                if reponse.status_code not in (301, 302, 303, 307, 308):
                    break
                destination = reponse.headers.get("location")
                if not destination:
                    return "Moodle a renvoyé une redirection sans destination."
                url_suivante = urljoin(url_courante, destination)
                cible = urlparse(url_suivante)
                try:
                    port_cible = cible.port
                except ValueError:
                    return "Moodle a renvoyé une URL de redirection invalide."
                if (
                    cible.scheme != "https"
                    or cible.hostname != AGENDA_HOTE_AUTORISE
                    or cible.username
                    or cible.password
                    or port_cible not in (None, 443)
                ):
                    logger.warning("Redirection Moodle refusée : destination hors hôte autorisé")
                    return "Moodle a redirigé vers une adresse non autorisée ; téléchargement interrompu."
                url_courante = url_suivante
            else:
                return "Moodle a effectué trop de redirections ; téléchargement interrompu."

        if reponse is None:
            return "Aucune réponse reçue de Moodle."

        if reponse.status_code >= 400:
            logger.warning("Moodle a répondu HTTP %s lors du téléchargement iCal", reponse.status_code)
            if reponse.status_code in (401, 403):
                return f"Moodle refuse l'accès au calendrier (HTTP {reponse.status_code}). Vérifie que l'URL iCal est complète et que son jeton n'a pas expiré."
            if reponse.status_code == 404:
                return "Moodle ne trouve pas ce calendrier (HTTP 404). Vérifie l'URL iCal."
            return f"Moodle n'a pas fourni le calendrier (HTTP {reponse.status_code})."

        contenu = reponse.content
        debut_contenu = contenu.lstrip()[:200].lower()
        if debut_contenu.startswith((b"<!doctype html", b"<html", b"<head", b"<body")):
            logger.warning("Moodle a renvoyé une page HTML au lieu d'un flux iCal (HTTP %s)", reponse.status_code)
            return "Moodle a renvoyé une page HTML au lieu du calendrier. L'URL peut être incomplète, expirée ou rediriger vers la connexion Moodle."

        evenements = lire_agenda_ical(contenu)
        logger.info("Calendrier Moodle téléchargé et parsé : %s événement(s) retenu(s)", len(evenements))

    except httpx.TimeoutException:
        logger.error("Timeout Moodle pendant le téléchargement iCal")
        return "Le téléchargement du calendrier Moodle a expiré (timeout). Réessaie dans quelques instants."
    except httpx.SSLError as erreur:
        logger.error("Erreur SSL Moodle : %s", message_erreur_sans_secret(erreur))
        return "La connexion sécurisée à Moodle a échoué (erreur SSL/certificat)."
    except httpx.RequestError as erreur:
        logger.error("Erreur réseau Moodle (%s) : %s", type(erreur).__name__, message_erreur_sans_secret(erreur))
        return f"Moodle est inaccessible pour le moment (erreur réseau : {type(erreur).__name__})."
    except (ValueError, TypeError, KeyError) as erreur:
        logger.error("Flux iCal Moodle invalide (%s) : %s", type(erreur).__name__, message_erreur_sans_secret(erreur))
        return f"Le téléchargement a réussi, mais le calendrier iCal est invalide ou illisible ({type(erreur).__name__})."
    except Exception as erreur:
        logger.error("Erreur inattendue pendant la lecture du calendrier Moodle (%s) : %s", type(erreur).__name__, message_erreur_sans_secret(erreur))
        return "Une erreur inattendue est survenue pendant la lecture du calendrier Moodle. Consulte les logs du serveur MCP."

    chemin = f"/etudiants/{etudiant_id}/rappels"
    rappels = await appeler_backend("GET", chemin, identite=identite)
    if isinstance(rappels, str):
        return rappels

    deja_importes = {r["uid_externe"]: r for r in rappels if r.get("uid_externe")}
    crees = modifies = supprimes = echecs = 0

    for ev in evenements:
        rappel = deja_importes.pop(ev["uid"], None)
        if rappel is None:
            resultat = await appeler_backend("POST", chemin, identite=identite, json={
                "titre": ev["titre"], "date_heure": ev["date_heure"], "uid_externe": ev["uid"],
            })
            if isinstance(resultat, str):
                echecs += 1
                logger.warning("Échec création rappel Moodle uid=%s : %s", ev["uid"], resultat)
            else:
                crees += 1
        elif (rappel["titre"], str(rappel["date_heure"])[:16]) != (ev["titre"], ev["date_heure"]):
            resultat = await appeler_backend("PATCH", f"{chemin}/{rappel['id']}", identite=identite, json={
                "titre": ev["titre"], "date_heure": ev["date_heure"], "palier_notifie": None,
            })
            if isinstance(resultat, str):
                echecs += 1
                logger.warning("Échec modification rappel Moodle id=%s : %s", rappel["id"], resultat)
            else:
                modifies += 1

    for rappel in deja_importes.values():
        try:
            date_rappel = datetime.fromisoformat(str(rappel["date_heure"]))
        except (ValueError, TypeError):
            logger.warning("Date de rappel illisible pour id=%s ; suppression ignorée", rappel.get("id"))
            continue
        if date_rappel > datetime.now():
            resultat = await appeler_backend("DELETE", f"{chemin}/{rappel['id']}", identite=identite)
            if isinstance(resultat, str):
                echecs += 1
                logger.warning("Échec suppression rappel Moodle id=%s : %s", rappel["id"], resultat)
            else:
                supprimes += 1

    bilan = f"Agenda synchronisé : {crees} ajouté(s), {modifies} modifié(s), {supprimes} supprimé(s)."
    if echecs:
        bilan = f"Synchronisation partielle : {crees} ajouté(s), {modifies} modifié(s), {supprimes} supprimé(s)."
        bilan += f" {echecs} opération(s) n'ont pas abouti dans le backend."
    return bilan


def jeton_session_openwebui(ctx: Context) -> str | None:
    """Jeton de session de l'étudiant, envoyé par Open WebUI dans l'en-tête Authorization.

    Il n'arrive que si la connexion MCP est réglée sur « session » dans Open WebUI.
    C'est un SECRET (il donne accès au compte de l'étudiant) : il sert uniquement à écrire
    dans SON calendrier, le temps de la requête. On ne le stocke pas et on ne le journalise jamais.
    """
    requete_http = ctx.request_context.request
    if requete_http is None:
        return None
    entete = requete_http.headers.get("authorization", "")
    if not entete.lower().startswith("bearer "):
        return None
    return entete[7:].strip() or None


def en_nanosecondes(date_heure: str) -> int:
    """'2026-12-13 12:00' (heure locale, sans fuseau) -> nanosecondes depuis 1970 en UTC (format Open WebUI)."""
    moment = datetime.fromisoformat(str(date_heure)).astimezone()  # astimezone() = fuseau de ce PC (Bruxelles)
    return int(moment.timestamp()) * 1_000_000_000


async def copier_moodle_dans_calendrier(identite: Identite, jeton_session: str | None) -> str:
    """Recopie les événements Moodle de l'étudiant dans son calendrier Open WebUI « Moodle EPHEC ».

    Source : les rappels Moodle déjà synchronisés dans le backend (pas besoin de retélécharger Moodle).
    Chaque événement garde l'identifiant Moodle dans meta.moodle_uid : on ajoute ce qui manque,
    on met à jour ce qui a changé, on retire ce qui a disparu de Moodle (seulement dans le futur).
    Renvoie un petit bilan, ou un message d'erreur (str) sans planter.
    """
    if not jeton_session:
        return "Calendrier Open WebUI non mis à jour : Open WebUI n'a pas transmis la session (connexion MCP à régler sur « session »)."

    rappels = await appeler_backend("GET", f"/etudiants/{identite.id}/rappels", identite=identite)
    if isinstance(rappels, str):
        return f"Calendrier Open WebUI non mis à jour : {rappels}"
    voulus = {r["uid_externe"]: r for r in rappels if r.get("uid_externe")}

    api = f"{OPENWEBUI_URL}/api/v1/calendars"
    try:
        async with httpx.AsyncClient(timeout=15.0, headers={"Authorization": f"Bearer {jeton_session}"}) as client:
            # 1. Trouver (ou créer) le calendrier dédié de l'étudiant.
            reponse = await client.get(f"{api}/")
            reponse.raise_for_status()
            calendrier = next(
                (c for c in reponse.json() if c.get("name") == CALENDRIER_MOODLE_NOM and not c.get("is_system")), None
            )
            if calendrier is None:
                reponse = await client.post(f"{api}/create", json={
                    "name": CALENDRIER_MOODLE_NOM, "color": CALENDRIER_MOODLE_COULEUR, "meta": {"source": "moodle"},
                })
                reponse.raise_for_status()
                calendrier = reponse.json()

            # 2. Les événements déjà copiés (large fenêtre : 1 an en arrière, 2 ans en avant).
            maintenant = datetime.now()
            reponse = await client.get(f"{api}/events", params={
                "start": (maintenant - timedelta(days=365)).isoformat(timespec="seconds"),
                "end": (maintenant + timedelta(days=730)).isoformat(timespec="seconds"),
                "calendar_ids": calendrier["id"],
            })
            reponse.raise_for_status()
            existants = {
                (e.get("meta") or {}).get("moodle_uid"): e
                for e in reponse.json()
                if e.get("calendar_id") == calendrier["id"] and (e.get("meta") or {}).get("moodle_uid")
            }

            # 3. Ajouter / mettre à jour / retirer.
            ajoutes = modifies = retires = 0
            duree = DUREE_EVENEMENT_MINUTES * 60 * 1_000_000_000
            for uid, rappel in voulus.items():
                debut = en_nanosecondes(rappel["date_heure"])
                evenement = existants.pop(uid, None)
                if evenement is None:
                    reponse = await client.post(f"{api}/events/create", json={
                        "calendar_id": calendrier["id"], "title": rappel["titre"],
                        "description": "Échéance importée de Moodle", "start_at": debut, "end_at": debut + duree,
                        "meta": {"moodle_uid": uid, "alert_minutes": 0},
                    })
                    reponse.raise_for_status()
                    ajoutes += 1
                elif (evenement.get("title"), evenement.get("start_at")) != (rappel["titre"], debut):
                    reponse = await client.post(f"{api}/events/{evenement['id']}/update", json={
                        "title": rappel["titre"], "start_at": debut, "end_at": debut + duree,
                    })
                    reponse.raise_for_status()
                    modifies += 1
            fin_passe = int(maintenant.timestamp()) * 1_000_000_000
            for evenement in existants.values():  # n'existe plus dans Moodle
                if evenement.get("start_at", 0) > fin_passe:  # on garde l'historique passé
                    reponse = await client.delete(f"{api}/events/{evenement['id']}/delete")
                    reponse.raise_for_status()
                    retires += 1
    except httpx.HTTPStatusError as erreur:
        logger.warning("Calendrier Open WebUI : HTTP %s sur %s", erreur.response.status_code, erreur.request.url.path)
        return f"Calendrier Open WebUI non mis à jour (Open WebUI a répondu HTTP {erreur.response.status_code})."
    except httpx.RequestError as erreur:
        logger.warning("Calendrier Open WebUI injoignable (%s)", type(erreur).__name__)
        return "Calendrier Open WebUI non mis à jour : Open WebUI est injoignable depuis le serveur MCP."
    except (ValueError, KeyError, TypeError) as erreur:
        logger.warning("Calendrier Open WebUI : réponse inattendue (%s)", type(erreur).__name__)
        return "Calendrier Open WebUI non mis à jour : réponse inattendue d'Open WebUI."

    return (
        f"Calendrier Open WebUI « {CALENDRIER_MOODLE_NOM} » : {ajoutes} ajouté(s), "
        f"{modifies} modifié(s), {retires} retiré(s)."
    )


async def envoyer_notification(sujet_ntfy: str, titre: str, message: str) -> bool:
    """Envoie un message sur le téléphone de l'étudiant via ntfy.

    ntfy = service de notifications gratuit : l'étudiant installe l'app « ntfy »
    et s'abonne à son sujet. Envoyer un message = un simple POST HTTP.
    Le nom du sujet est secret (généré au hasard) : qui le connaît peut lire les messages.
    """
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            # Envoi en JSON (et pas en en-têtes HTTP) pour que les accents du titre passent correctement.
            reponse = await client.post(NTFY_URL, json={"topic": sujet_ntfy, "title": titre, "message": message})
        return reponse.status_code < 400
    except httpx.HTTPError:
        return False


async def notifier_rappels_proches(etudiant_id: str, sujet_ntfy: str) -> None:
    """Prévient l'étudiant tâche par tâche, à chaque palier (ex. 72 h, 24 h, 2 h avant).

    Concerne TOUS ses rappels : ceux de Moodle et ceux créés à la main.
    Chaque palier n'est envoyé qu'une fois grâce au champ palier_notifie.
    Appelée seulement par la boucle automatique : elle agit avec le jeton "service" (identite=None).
    """
    chemin = f"/etudiants/{etudiant_id}/rappels"
    rappels = await appeler_backend("GET", chemin, identite=None)
    if isinstance(rappels, str):  # erreur backend : on réessaiera au prochain tour
        return
    maintenant = datetime.now()
    for rappel in rappels:
        echeance = datetime.fromisoformat(rappel["date_heure"])
        heures_restantes = (echeance - maintenant).total_seconds() / 3600
        if heures_restantes < 0:  # échéance passée
            continue
        atteints = [p for p in RAPPEL_PALIERS_HEURES if heures_restantes <= p]  # ex. reste 20 h -> [72, 24]
        if not atteints:  # encore trop loin
            continue
        palier = min(atteints)  # le plus proche de l'échéance : 24. Si on a raté 72 (serveur éteint), on n'envoie que 24.
        deja = rappel.get("palier_notifie")
        if deja is not None and palier >= deja:  # ce palier (ou un plus proche) est déjà envoyé : pas de spam
            continue
        if heures_restantes >= 48:  # texte lisible : "dans 3 jours", "dans 5 h"…
            delai = f"dans {round(heures_restantes / 24)} jours"
        elif heures_restantes >= 1:
            delai = f"dans {round(heures_restantes)} h"
        else:
            delai = "dans moins d'une heure"
        envoye = await envoyer_notification(
            sujet_ntfy, f"⏰ {rappel['titre']}", f"{delai.capitalize()} : le {echeance:%d/%m à %H:%M}."
        )
        if envoye:  # on ne retient le palier que si le message est vraiment parti
            await appeler_backend("PATCH", f"{chemin}/{rappel['id']}", identite=None, json={"palier_notifie": palier})


async def boucle_automatique() -> None:
    """Tourne en fond tant que le serveur est allumé : synchro puis notifications."""
    while True:
        agendas = await appeler_backend("GET", "/agendas", identite=None)  # jeton service : seul à pouvoir lister tous les agendas
        if isinstance(agendas, list):  # sinon : backend injoignable, on réessaiera au prochain tour
            for agenda in agendas:
                try:  # un agenda en erreur ne doit pas bloquer les autres étudiants
                    await synchroniser_agenda(agenda["etudiant_id"], agenda["url_ical"], None)
                    await notifier_rappels_proches(agenda["etudiant_id"], agenda["sujet_ntfy"])
                except Exception as erreur:
                    print(f"[boucle] étudiant {agenda.get('etudiant_id')} : {erreur!r}")  # visible dans le terminal
        await asyncio.sleep(AGENDA_SYNC_MINUTES * 60)  # attend sans bloquer les outils pendant ce temps


@asynccontextmanager
async def demarrage_et_arret(serveur: MCPServer):
    """« Lifespan » : ce qui est avant yield s'exécute au démarrage, ce qui est après à l'arrêt.

    Le serveur HTTP l'exécute une seule fois : la boucle n'est donc pas lancée en double.
    """
    tache = asyncio.create_task(boucle_automatique())  # lance la boucle en parallèle des outils
    try:
        yield {}  # le serveur tourne ici
    finally:
        tache.cancel()  # arrêt propre (Ctrl+C)


# --- Création du serveur -----------------------------------------------------

mcp = MCPServer(
    name="ai-student-assistant",  # nom affiché dans Open WebUI
    # Consignes générales envoyées au LLM en plus des descriptions d'outils.
    instructions=(
        "Tu es l'assistant étudiant EPHEC et tu dois utiliser les outils MCP disponibles. "
        "RÈGLE PRIORITAIRE CALENDRIER MOODLE : dès que l'étudiant fournit, colle ou mentionne "
        "une URL de calendrier Moodle/iCal EPHEC (notamment une URL contenant "
        "moodle.ephec.be/calendar/export_execute.php), appelle immédiatement connecter_moodle "
        "avec l'URL complète exacte comme paramètre url_ical. Ne réponds pas par des étapes "
        "manuelles, ne prétends pas que la connexion est faite sans résultat de l'outil et "
        "ne demande pas à l'étudiant de configurer Open WebUI. Si l'URL est tronquée ou absente, "
        "demande uniquement l'URL complète. N'affiche jamais le paramètre authtoken dans ta réponse. "
        "Si l'étudiant demande de resynchroniser un calendrier déjà connecté, appelle "
        "synchroniser_agenda_maintenant. Pour voir l'agenda, les événements, les échéances ou les rappels "
        "(Moodle compris), appelle lister_rappels. Pour les autres demandes, utilise les outils de rappels, "
        "exercices, résultats, progression, difficultés et cours selon leur description. "
        "STATION : si l'étudiant donne le code à 6 chiffres affiché sur sa station Raspberry Pi, ou demande de lier "
        "/ connecter sa station, appelle lier_station avec ce code ; pour la libérer, appelle delier_station. "
        "Les dates s'écrivent au format AAAA-MM-JJ HH:MM."
    ),
    lifespan=demarrage_et_arret,  # démarre la boucle des rappels automatiques
)


# --- Outils : rappels --------------------------------------------------------
# @mcp.tool() enregistre la fonction comme outil. Le LLM voit :
#   - le NOM de la fonction,
#   - la DOCSTRING (quand et comment utiliser l'outil),
#   - les TYPES des paramètres (str, int…).
# Le paramètre "ctx: Context" est rempli automatiquement et caché au LLM.


@mcp.tool()
async def creer_rappel(titre: str, date_heure: str, ctx: Context) -> str:
    """Crée un rappel pour l'étudiant (examen, devoir, révision…).

    Args:
        titre: ce dont il faut se souvenir, ex. "Examen de réseau".
        date_heure: date et heure au format AAAA-MM-JJ HH:MM, ex. "2026-10-25 14:00".
    """
    identite = identite_courante(ctx)  # qui parle ? (None = Open WebUI n'a pas envoyé d'identité signée)
    if identite is None:
        return SANS_IDENTITE
    try:
        moment = datetime.fromisoformat(date_heure)  # vérifie que la date est lisible
    except ValueError:  # ex. le LLM a écrit "vendredi 14h"
        return "Date invalide : utilise le format AAAA-MM-JJ HH:MM."  # le LLM pourra réessayer
    maintenant = datetime.now()  # la vraie date, celle de la machine (le LLM, lui, ne la connaît pas)
    if moment < maintenant:  # date passée : le LLM a sans doute deviné une mauvaise année
        # On lui donne la date du jour dans le message pour qu'il recalcule et réessaie tout seul.
        return f"Cette date est déjà passée : nous sommes le {maintenant:%Y-%m-%d %H:%M}. Recalcule la date et réessaie."
    resultat = await appeler_backend(
        "POST",  # POST = créer une nouvelle ressource
        f"/etudiants/{identite.id}/rappels",  # les rappels de CET étudiant
        identite=identite,  # le backend vérifie que l'id de l'URL est bien celui de l'étudiant identifié
        json={"titre": titre, "date_heure": moment.isoformat(" ", "minutes")},  # corps envoyé, date normalisée
    )
    if isinstance(resultat, str):  # appeler_backend renvoie une str seulement en cas d'erreur
        return resultat
    return f"Rappel n°{resultat['id']} créé : « {titre} » le {moment:%d/%m/%Y à %H:%M}."


@mcp.tool()
async def lister_rappels(ctx: Context) -> str:
    """Liste l'agenda de l'étudiant : ses rappels ET les événements de son calendrier Moodle
    (devoirs, TP à rendre, échéances, examens), du plus proche au plus lointain.

    À utiliser dès que l'étudiant demande son agenda, ses événements, ses échéances, ses deadlines,
    ce qu'il a à rendre ou ses rappels, Moodle compris : les événements Moodle sont importés
    automatiquement ici et marqués « (Moodle) ».
    """
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    rappels = await appeler_backend("GET", f"/etudiants/{identite.id}/rappels", identite=identite)  # GET = lire
    if isinstance(rappels, str):  # erreur
        return rappels
    # Au passage, on tient à jour le calendrier Open WebUI « Moodle EPHEC » (s'il y a des événements Moodle).
    if any(r.get("uid_externe") for r in rappels):
        bilan_calendrier = await copier_moodle_dans_calendrier(identite, jeton_session_openwebui(ctx))
        if bilan_calendrier.startswith("Calendrier Open WebUI non"):
            logger.warning(bilan_calendrier)  # on n'encombre pas la réponse : la liste reste l'essentiel
    if not rappels:  # liste vide
        return "Aucun rappel enregistré."
    rappels.sort(key=lambda r: r["date_heure"])  # format AAAA-MM-JJ : l'ordre alphabétique = l'ordre chronologique
    # Une ligne par rappel : court et facile à relire pour le LLM.
    # On indique l'origine : un rappel venu de Moodle reviendra s'il est supprimé ici mais pas dans Moodle.
    return "\n".join(
        f"n°{r['id']} – {r['date_heure']} – {r['titre']}" + (" (Moodle)" if r.get("uid_externe") else "")
        for r in rappels
    )


@mcp.tool()
async def supprimer_rappel(id_rappel: int, ctx: Context) -> str:
    """Supprime un rappel à partir de son numéro (visible avec lister_rappels)."""
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    resultat = await appeler_backend("DELETE", f"/etudiants/{identite.id}/rappels/{id_rappel}", identite=identite)
    if isinstance(resultat, str):  # erreur (dont "Élément introuvable." si le numéro n'existe pas)
        return resultat
    return f"Rappel n°{id_rappel} supprimé."


# --- Outils : calendrier Moodle ----------------------------------------------


@mcp.tool()
async def connecter_moodle(url_ical: str, ctx: Context) -> str:
    """Connecte immédiatement un calendrier Moodle EPHEC fourni par l'étudiant.

    DÉCLENCHEUR OBLIGATOIRE : appeler cet outil dès que l'étudiant colle ou fournit une URL
    Moodle iCal, en particulier une URL commençant par
    https://moodle.ephec.be/calendar/export_execute.php. Ne pas répondre avec des instructions
    génériques Open WebUI et ne pas demander de manipulations supplémentaires si l'URL est fournie.

    L'outil enregistre l'URL dans le backend puis télécharge et synchronise les événements
    avec les rappels de l'étudiant. Il conserve le sujet ntfy existant lors d'une reconnexion.
    Le paramètre authtoken est un secret : ne jamais le recopier dans la réponse.

    Si l'étudiant demande comment obtenir l'URL sans l'avoir fournie, indique le chemin Moodle :
    Calendrier > Exporter le calendrier > Tous les événements > période souhaitée > URL du calendrier.

    Args:
        url_ical: URL complète copiée depuis Moodle, sans la modifier ni supprimer ses paramètres.
    """
    try:
        adresse = urlparse(url_ical)
        port = adresse.port  # peut lever ValueError si le port est mal formé
    except (TypeError, ValueError):
        return "URL Moodle invalide. Colle l'URL complète fournie par Moodle."
    if (
        adresse.scheme != "https"
        or adresse.hostname != AGENDA_HOTE_AUTORISE
        or adresse.username
        or adresse.password
        or port not in (None, 443)
    ):
        return "Adresse refusée : il faut l'URL HTTPS du calendrier Moodle EPHEC (moodle.ephec.be)."
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    chemin = f"/etudiants/{identite.id}/agenda"

    # Si l'étudiant avait déjà connecté un agenda, on garde son sujet ntfy :
    # il n'a pas à se réabonner dans l'application.
    ancien = await appeler_backend("GET", chemin, identite=identite)
    if isinstance(ancien, str) and ancien != "Élément introuvable.":
        return f"Impossible de vérifier l'agenda déjà enregistré : {ancien}"
    sujet_ntfy = ancien["sujet_ntfy"] if isinstance(ancien, dict) and ancien.get("sujet_ntfy") else (
        "aisa-" + secrets.token_urlsafe(12)
    )

    resultat = await appeler_backend("PUT", chemin, identite=identite, json={"url_ical": url_ical, "sujet_ntfy": sujet_ntfy})
    if isinstance(resultat, str):  # erreur
        return resultat
    bilan = await synchroniser_agenda(identite.id, url_ical, identite)  # première synchro tout de suite
    if bilan.startswith((
        "Impossible", "Moodle ", "Le téléchargement", "La connexion",
        "Une erreur", "URL Moodle", "Le serveur de données",
        "Accès refusé", "Élément introuvable.", "Synchronisation partielle",
    )):
        return (
            f"L'URL Moodle a été enregistrée, mais la première synchronisation a échoué : {bilan} "
            "Vérifie l'URL iCal et réessaie avec synchroniser_agenda_maintenant."
        )
    bilan_calendrier = await copier_moodle_dans_calendrier(identite, jeton_session_openwebui(ctx))
    return (
        f"Agenda connecté. {bilan}\n{bilan_calendrier}\n"
        f"Pour recevoir les rappels sur ton téléphone : installe l'application « ntfy » "
        f"et abonne-toi au sujet « {sujet_ntfy} » (garde-le secret). "
        f"Tu seras prévenu(e) {', '.join(f'{h} h' for h in RAPPEL_PALIERS_HEURES)} avant chaque échéance."
    )


@mcp.tool()
async def synchroniser_agenda_maintenant(ctx: Context) -> str:
    """Relit tout de suite le calendrier Moodle de l'étudiant (sinon c'est fait
    automatiquement toutes les quelques minutes) et le recopie dans son calendrier Open WebUI
    « Moodle EPHEC ». À utiliser s'il vient d'ajouter un événement."""
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    agenda = await appeler_backend("GET", f"/etudiants/{identite.id}/agenda", identite=identite)
    if not isinstance(agenda, dict) or not agenda.get("url_ical"):  # 404 ou erreur
        return "Aucun calendrier Moodle connecté. Utilise d'abord connecter_moodle."
    bilan = await synchroniser_agenda(identite.id, agenda["url_ical"], identite)
    bilan_calendrier = await copier_moodle_dans_calendrier(identite, jeton_session_openwebui(ctx))
    return f"{bilan}\n{bilan_calendrier}"


# --- Outils : tutorat --------------------------------------------------------


@mcp.tool()
async def proposer_exercice(matiere: str, ctx: Context, niveau: int | None = None) -> str:
    """Propose un exercice à l'étudiant dans une matière.

    À utiliser quand l'étudiant veut s'entraîner. En mode tutorat, ne donne
    pas la solution tout de suite : laisse-le d'abord essayer.

    Args:
        matiere: ex. "réseau", "base de données", "Python".
        niveau: difficulté de 1 (facile) à 3 (difficile). Si absent, le backend
            choisit selon les difficultés déjà enregistrées de l'étudiant.
    """
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    parametres = {"matiere": matiere}  # paramètres ajoutés à l'URL : ?matiere=...
    if niveau is not None:  # on n'envoie le niveau que s'il a été donné
        parametres["niveau"] = niveau
    exercices = await appeler_backend(
        "GET", f"/etudiants/{identite.id}/exercices", identite=identite, params=parametres
    )
    if isinstance(exercices, str):  # erreur
        return exercices
    if not exercices:  # aucun exercice dans cette matière
        return f"Aucun exercice disponible en {matiere}."
    exercice = exercices[0]  # on en propose un seul à la fois, c'est plus pédagogique
    return f"Exercice n°{exercice['id']} ({exercice['matiere']}, niveau {exercice['niveau']}) :\n{exercice['enonce']}"


@mcp.tool()
async def enregistrer_difficulte(matiere: str, notion: str, ctx: Context) -> str:
    """Mémorise une notion que l'étudiant a du mal à comprendre.

    À utiliser quand l'étudiant dit ne pas comprendre quelque chose ou se
    trompe plusieurs fois sur le même sujet.

    Args:
        matiere: ex. "réseau".
        notion: la notion précise, ex. "masques de sous-réseau".
    """
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    resultat = await appeler_backend(
        "POST", f"/etudiants/{identite.id}/difficultes", identite=identite, json={"matiere": matiere, "notion": notion}
    )
    if isinstance(resultat, str):  # erreur
        return resultat
    return f"Difficulté enregistrée : {notion} ({matiere})."


@mcp.tool()
async def lister_difficultes(ctx: Context) -> str:
    """Liste les notions où l'étudiant a des difficultés, pour orienter les révisions."""
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    difficultes = await appeler_backend("GET", f"/etudiants/{identite.id}/difficultes", identite=identite)
    if isinstance(difficultes, str):  # erreur
        return difficultes
    if not difficultes:  # liste vide
        return "Aucune difficulté enregistrée."
    return "\n".join(f"- {d['matiere']} : {d['notion']}" for d in difficultes)  # une ligne par difficulté


@mcp.tool()
async def enregistrer_resultat(id_exercice: int, reussi: bool, ctx: Context, score: int | None = None) -> str:
    """Enregistre le résultat de l'étudiant à un exercice, pour suivre sa progression.

    À utiliser après avoir corrigé la réponse de l'étudiant à un exercice proposé
    avec proposer_exercice. Ne l'appelle qu'une fois par tentative.

    Args:
        id_exercice: le numéro de l'exercice, ex. 3 (affiché par proposer_exercice).
        reussi: True si l'étudiant a bien répondu, False sinon.
        score: note sur 100 (facultatif), ex. 80.
    """
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    corps = {"exercice_id": id_exercice, "reussi": reussi}
    if score is not None:  # on n'envoie le score que s'il a été donné
        corps["score"] = score
    resultat = await appeler_backend("POST", f"/etudiants/{identite.id}/resultats", identite=identite, json=corps)
    if isinstance(resultat, str):  # erreur (dont "Élément introuvable." si l'exercice n'existe pas)
        return resultat
    return f"Résultat enregistré pour l'exercice n°{id_exercice} : {'réussi' if reussi else 'raté'}."


@mcp.tool()
async def voir_progression(ctx: Context) -> str:
    """Donne le bilan de progression de l'étudiant, matière par matière.

    À utiliser quand l'étudiant veut savoir où il en est, ou pour choisir quoi réviser.
    """
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    bilan = await appeler_backend("GET", f"/etudiants/{identite.id}/progression", identite=identite)
    if isinstance(bilan, str):  # erreur
        return bilan
    if not bilan["par_matiere"]:  # aucun résultat enregistré
        return "Aucun résultat enregistré pour l'instant."
    lignes = [
        f"- {m['matiere']} : {m['reussies']} réussi(s) sur {m['tentatives']} ({m['taux_reussite']} %)"
        for m in bilan["par_matiere"]
    ]
    return f"{bilan['total_tentatives']} tentative(s) au total.\n" + "\n".join(lignes)


@mcp.tool()
async def voir_dashboard(ctx: Context) -> str:
    """Donne le lien vers la page du dashboard de progression de l'étudiant (chapitre par chapitre, en %).

    À utiliser quand l'étudiant demande son dashboard, où il en est, sa progression
    ou ce qu'il doit réviser en priorité.

    IMPORTANT : réponds UNIQUEMENT avec le lien renvoyé, tel quel. N'ajoute PAS de résumé ni de
    commentaire sur la progression : tout est affiché sur la page. Le lien est valable 15 minutes ;
    s'il a expiré, rappelle cet outil pour en obtenir un nouveau.
    """
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    # Seulement le lien : la progression détaillée est affichée sur la page du dashboard.
    lien = await appeler_backend("POST", f"/etudiants/{identite.id}/dashboard/lien", identite=identite)
    if isinstance(lien, str):  # erreur : on la transmet telle quelle
        return f"Le dashboard n'est pas disponible pour le moment : {lien}"
    minutes = lien["valable_secondes"] // 60
    return f"[Ouvrir mon dashboard de progression]({lien['url']}) (lien valable {minutes} minutes)"


# --- Outils : cours ----------------------------------------------------------


@mcp.tool()
async def chercher_cours(recherche: str, ctx: Context, matiere: str | None = None) -> str:
    """Cherche dans les cours de l'étudiant (PDF importés) par mot-clé.

    Args:
        recherche: mots-clés, ex. "modèle OSI".
        matiere: pour limiter la recherche à une matière (facultatif).
    """
    # Les cours sont communs à tous les étudiants, mais il faut quand même être identifié pour les consulter.
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    parametres = {"recherche": recherche}  # ?recherche=...
    if matiere:  # on ajoute le filtre seulement s'il est donné
        parametres["matiere"] = matiere
    cours = await appeler_backend("GET", "/cours", identite=identite, params=parametres)
    if isinstance(cours, str):  # erreur
        return cours
    if not cours:  # rien trouvé
        return f"Aucun cours trouvé pour « {recherche} »."
    return "\n".join(f"- [{c['matiere']}] {c['titre']} : {c['resume']}" for c in cours[:5])  # 5 max pour rester court


# --- Outils : station Raspberry Pi -----------------------------------------------
#
# La station (interface vocale de l'étudiant) affiche et dit un code à 6 chiffres. L'étudiant le donne
# au tuteur : lier_station crée une clé API Open WebUI POUR CET ÉTUDIANT (avec son jeton de session)
# et la confie au backend avec le code. La station la récupère et travaille ensuite au nom de l'étudiant.
# La clé n'est JAMAIS renvoyée au LLM ni écrite dans les journaux.


def prenom_depuis_jwt(jeton: str) -> str | None:
    """Prénom de l'étudiant (champ « name » du JWT d'Open WebUI), pour que la station dise « Bonjour Paul »."""
    try:
        contenu = jeton.split(".")[1]
        contenu += "=" * (-len(contenu) % 4)
        nom = json.loads(base64.urlsafe_b64decode(contenu)).get("name")
    except (IndexError, ValueError, TypeError, AttributeError):
        return None
    if not isinstance(nom, str) or not nom.strip():
        return None
    return nom.strip().split()[0][:60]


@mcp.tool()
async def lier_station(code: str, ctx: Context) -> str:
    """Lie la station Raspberry Pi de l'étudiant à son compte.

    À appeler quand l'étudiant donne le code à 6 chiffres affiché sur sa station
    (ex. « lie ma station 482913 », « le code de la station est 482 913 »).

    Args:
        code: le code à 6 chiffres affiché par la station (les espaces sont acceptés).
    """
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    chiffres = re.sub(r"\D", "", code or "")
    if len(chiffres) != 6:
        return "Le code de la station fait 6 chiffres. Lis-le sur l'écran de la station et redonne-le-moi."
    jeton_session = jeton_session_openwebui(ctx)
    if not jeton_session:
        return (
            "Impossible de lier la station : Open WebUI n'a pas transmis la session de l'étudiant "
            "(la connexion au serveur MCP doit être réglée sur l'authentification « session »)."
        )

    # 1. Créer une clé API pour CET étudiant (Open WebUI n'en garde qu'une par compte : elle remplace l'ancienne).
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            reponse = await client.post(
                f"{OPENWEBUI_URL}/api/v1/auths/api_key", headers={"Authorization": f"Bearer {jeton_session}"}
            )
    except httpx.HTTPError as erreur:
        logger.warning("Open WebUI injoignable pour créer la clé de station : %s", type(erreur).__name__)
        return "Impossible de joindre Open WebUI pour préparer la station. Réessaie dans un instant."
    if reponse.status_code in (401, 403):
        return (
            "Open WebUI refuse de créer une clé pour la station : l'administrateur doit activer les clés API "
            "(Admin → Réglages → Général → « Activer les clés API »)."
        )
    try:
        reponse.raise_for_status()
        cle_api = reponse.json()["api_key"]
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        logger.warning("Réponse inattendue d'Open WebUI à la création de clé (HTTP %s)", reponse.status_code)
        return "Open WebUI n'a pas pu créer la clé de la station. Réessaie plus tard."

    # 2. La confier au backend avec le code (il la chiffre et la remet à la station).
    corps = {"code": chiffres, "cle_api": cle_api}
    prenom = prenom_depuis_jwt(identite.jeton)
    if prenom:
        corps["nom"] = prenom
    resultat = await appeler_backend("POST", f"/etudiants/{identite.id}/stations/lier", identite=identite, json=corps)
    if isinstance(resultat, str):
        if "429" in resultat:
            return "Trop de codes faux d'affilée : attends quelques minutes avant de réessayer."
        if "400" in resultat:
            return (
                "Ce code n'est pas valable ou a expiré (il dure 10 minutes). Regarde le code affiché "
                "maintenant sur la station et redonne-le-moi."
            )
        if "503" in resultat:
            return "La liaison des stations n'est pas encore activée sur le serveur (STATION_CLE_CHIFFREMENT)."
        return f"Impossible de lier la station : {resultat}"
    return "C'est fait : ta station est liée à ton compte. Elle va te saluer dans quelques secondes."


@mcp.tool()
async def delier_station(ctx: Context) -> str:
    """Libère la ou les stations Raspberry Pi liées au compte de l'étudiant.

    À appeler quand l'étudiant veut déconnecter / délier / libérer sa station
    (par exemple avant de la prêter à quelqu'un d'autre).
    """
    identite = identite_courante(ctx)
    if identite is None:
        return SANS_IDENTITE
    resultat = await appeler_backend("DELETE", f"/etudiants/{identite.id}/stations", identite=identite)
    if isinstance(resultat, str):
        return f"Impossible de libérer la station : {resultat}"
    # On supprime aussi la clé API côté Open WebUI : même si une station l'avait gardée, elle ne marche plus.
    jeton_session = jeton_session_openwebui(ctx)
    if jeton_session:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                await client.delete(
                    f"{OPENWEBUI_URL}/api/v1/auths/api_key", headers={"Authorization": f"Bearer {jeton_session}"}
                )
        except httpx.HTTPError as erreur:
            logger.warning("Clé API non supprimée dans Open WebUI : %s", type(erreur).__name__)
    nombre = resultat.get("deliees", 0) if isinstance(resultat, dict) else 0
    if nombre == 0:
        return "Aucune station n'était liée à ton compte."
    return f"C'est fait : {nombre} station(s) libérée(s). Elle(s) afficheront un nouveau code."


# --- Outil de diagnostic (à retirer une fois l'authentification validée) -----------


@mcp.tool()
async def diagnostic_identite(ctx: Context) -> str:
    """Diagnostic : indique si Open WebUI transmet bien l'identité signée de l'étudiant.

    À utiliser seulement quand l'étudiant demande « diagnostic identité » (mise en service).
    Ne renvoie jamais le jeton lui-même, seulement des constats.
    """
    requete_http = ctx.request_context.request
    if requete_http is None:
        return "Pas de requête HTTP : le transport n'est pas du HTTP, aucune identité possible."
    noms = sorted(nom for nom in requete_http.headers.keys() if nom.lower().startswith("x-openwebui"))
    identite = identite_courante(ctx)
    lignes = [f"En-têtes X-OpenWebUI-* reçus : {', '.join(noms) if noms else 'aucun'}."]
    if identite is not None:
        lignes.append(f"JWT d'identité : présent et lisible. Identifiant de l'étudiant (sub) : {identite.id}.")
        lignes.append("Le backend vérifie ensuite la signature : si un outil répond « session expirée », le secret n'est pas identique des deux côtés.")
    elif ENTETE_JWT in {nom.lower() for nom in requete_http.headers.keys()}:
        lignes.append("JWT d'identité : l'en-tête est là mais illisible (pas un JWT valide).")
    else:
        lignes.append(f"JWT d'identité : ABSENT (en-tête « {ENTETE_JWT} » non reçu).")
        lignes.append("Vérifier côté Open WebUI : ENABLE_FORWARD_USER_INFO_HEADERS=true et FORWARD_USER_INFO_HEADER_JWT_SECRET défini, puis redémarrer.")
        if any(nom.lower() == "x-openwebui-user-id" for nom in noms):
            lignes.append("L'en-tête en clair x-openwebui-user-id est reçu mais volontairement ignoré (non signé, falsifiable).")
    return "\n".join(lignes)


# --- Lancement ---------------------------------------------------------------

if __name__ == "__main__":  # vrai seulement si on lance "python server.py" (pas si on importe le fichier)
    # "streamable-http" : le serveur est accessible par HTTP sur /mcp,
    # pour pouvoir tourner sur une autre machine que l'orchestrateur.
    # host="0.0.0.0" : écoute sur toutes les interfaces (Docker, Tailscale…).
    # Sans ces deux jetons le backend répondrait 401 à chaque appel : mieux vaut le dire tout de suite.
    if not BACKEND_TOKEN or not BACKEND_SERVICE_TOKEN:
        print("ATTENTION : BACKEND_TOKEN et BACKEND_SERVICE_TOKEN doivent être définis (mêmes valeurs que dans le .env du backend).")
    mcp.run(transport="streamable-http", host=MCP_HOST, port=MCP_PORT)
