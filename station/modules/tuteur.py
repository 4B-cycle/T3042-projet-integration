from dotenv import load_dotenv
import os
import re
import requests

load_dotenv(os.path.expanduser("~/station/station.env"))

URL = os.environ["OPENWEBUI_URL"]
# Clé API utilisée pour parler au tuteur. Avec la liaison par code (modules/liaison.py), elle est
# remplacée par celle de l'étudiant lié (utiliser_cle) ; sinon c'est celle de station.env.
CLE = os.environ.get("OPENWEBUI_CLE", "")
CLE_STATION = CLE   # la clé de la station elle-même (mode sans compte)


def utiliser_cle(cle):
    """Change la clé API (station liée à un autre étudiant, ou déliée avec une clé vide)."""
    global CLE
    CLE = cle or ""


def utiliser_cle_station():
    """Revient à la clé de la station (mode sans compte)."""
    utiliser_cle(CLE_STATION)
MODELE = os.environ["MODELE"]
# HTTPS : vérifier le certificat du serveur ? (OPENWEBUI_VERIF_SSL=0 pour un certificat auto-signé)
VERIF_SSL = os.environ.get("OPENWEBUI_VERIF_SSL", "1") != "0"

# Consigne pour la station : les réponses sont LUES à voix haute et affichées sur un petit écran.
CONSIGNE = ("Tes réponses sont lues à voix haute par une petite station et affichées sur un écran "
            "de 4 lignes. Réponds en 2 à 4 phrases courtes, sans markdown, sans listes, sans "
            "formules ; écris les unités en toutes lettres (volts, ohms...). "
            "La question vient d'une transcription vocale automatique : elle peut contenir des mots "
            "mal reconnus. Devine le terme d'électronique voulu (par exemple « zénaire » = Zener, "
            "« loi d'homme » = loi d'Ohm) et réponds à la vraie question. "
            "Si l'étudiant demande où il en est, sa progression, son dashboard ou ce qu'il doit réviser, "
            "appelle l'outil voir_progression (et lister_difficultes pour ses lacunes). "
            "S'il demande ses deadlines, échéances, examens, devoirs, son agenda, ses rappels ou Moodle, "
            "appelle l'outil lister_rappels : il contient aussi les événements Moodle, marqués « (Moodle) ». "
            "Donne d'abord les plus proches. N'INVENTE JAMAIS de date ni de deadline : si l'outil ne renvoie "
            "rien, dis que tu ne trouves aucune échéance et que le calendrier Moodle n'est peut-être pas "
            "encore connecté sur le site. Puis RÉSUME le résultat en phrases, avec les vrais chiffres "
            "et les vraies dates. N'utilise JAMAIS l'outil voir_dashboard et ne dis jamais d'aller sur "
            "le dashboard ou le site : la station ne peut pas ouvrir de lien, c'est TOI qui dois lire "
            "les données et les dire.")

# Outils d'Open WebUI à activer pour les questions de la station (progression, lacunes, agenda…).
# Sur le site, l'interface les active toute seule ; par l'API, il faut parfois les demander.
# Dans station.env : OPENWEBUI_TOOL_IDS=id1,id2   (vide = on laisse Open WebUI décider)
# Un serveur MCP s'écrit « server:mcp:<Connection ID> » (admin -> Intégrations -> la connexion).
TOOL_IDS = [i.strip() for i in os.environ.get("OPENWEBUI_TOOL_IDS", "server:mcp:student-assistant").split(",")
            if i.strip()]

# --- Corriger les mots d'électronique que la transcription reconnaît mal ----------------
# À gauche : ce que la transcription écrit (expression régulière, majuscules ignorées).
# À droite : le bon mot. Ajoute une ligne chaque fois que tu vois une nouvelle erreur.
CORRECTIONS = [
    (r"\bz[ée]+ ?n[aeè]+i?re?s?\b|\bz[ée]n[ée]r\b|\bzainer\b|\bz ?n ?r\b", "Zener"),
    (r"\bd'homme\b", "d'Ohm"),
    (r"\bk[iy]r?ch? ?h?off?\b|\bkirsch ?of\b", "Kirchhoff"),
    (r"\bth[ée] ?venin\b|\bt[ée]venin\b", "Thévenin"),
    (r"\bmo[sz]+e? ?f[eèê]te?\b", "MOSFET"),
    (r"\bjonction (pain|p n|péenne|pé enne)\b", "jonction PN"),
]

# Liste des mots du cours, envoyée avec l'audio : certains serveurs de transcription s'en servent
# pour mieux reconnaître ces mots (sinon elle est simplement ignorée).
VOCABULAIRE = ("Électronique : diode Zener, loi d'Ohm, lois de Kirchhoff, Thévenin, Norton, "
               "transistor bipolaire, MOSFET, jonction PN, redresseur, condensateur, résistance.")


def corriger(texte):
    """Remplace les mots mal reconnus par le bon terme d'électronique."""
    for erreur, bon in CORRECTIONS:
        texte = re.sub(erreur, bon, texte, flags=re.IGNORECASE)
    return texte

# Mémoire de la conversation : elle est HORS de la fonction pour survivre entre deux questions.
historique = [{"role": "system", "content": CONSIGNE}]


def nouvelle_conversation():
    """Efface la mémoire (on garde seulement la consigne). Appelée quand on éteint la station."""
    del historique[1:]


def talk_to_tuteur(question):
    """Envoie la question au tuteur et renvoie (texte, code_http)."""
    historique.append({"role": "user", "content": question})
    donnees = {"model": MODELE, "messages": historique}
    if TOOL_IDS:
        donnees["tool_ids"] = TOOL_IDS
        # Mode « legacy » : Open WebUI lance lui-même les outils (progression, Moodle…) puis renvoie
        # la réponse finale. En mode « natif » par l'API, il renverrait juste les appels d'outils, sans texte.
        donnees["params"] = {"function_calling": "legacy"}
    entetes = {"Authorization": "Bearer " + CLE}

    try:
        reponse = requests.post(URL + "/api/chat/completions",
                                json=donnees, headers=entetes, timeout=180,
                                verify=VERIF_SSL)
    except requests.exceptions.RequestException as erreur:
        historique.pop()                     # la question n'a pas eu de réponse : on l'oublie
        return "Serveur injoignable : " + str(erreur), 0

    if reponse.status_code == 200:
        texte = (reponse.json()["choices"][0]["message"].get("content") or "").strip()
        if not texte:                        # réponse vide : on ne la garde pas (sinon la suite plante)
            historique.pop()
            return "Je n'ai pas réussi à répondre. Repose ta question, s'il te plaît.", 200
        historique.append({"role": "assistant", "content": texte})
        return texte, 200
    historique.pop()
    return reponse.text, reponse.status_code


def transcrire(chemin_wav):
    """Envoie un fichier WAV à Open WebUI et renvoie (texte, code_http)."""
    entetes = {"Authorization": "Bearer " + CLE}
    try:
        with open(chemin_wav, "rb") as f:
            fichiers = {"file": ("question.wav", f, "audio/wav")}
            reponse = requests.post(URL + "/api/v1/audio/transcriptions",
                                    headers=entetes, files=fichiers,
                                    data={"language": "fr",     # on parle français
                                          "prompt": VOCABULAIRE},  # les mots du cours
                                    timeout=120, verify=VERIF_SSL)
    except requests.exceptions.RequestException as erreur:
        return "Serveur injoignable : " + str(erreur), 0

    if reponse.status_code == 200:
        return corriger(reponse.json()["text"]), 200
    return reponse.text, reponse.status_code


# --- 4. Tests : seulement si on lance CE fichier directement ----------------
if __name__ == "__main__":
    texte, code = transcrire("/tmp/question.wav")
    print(f"Transcription ({code}) : {texte}")

    reponse, code = talk_to_tuteur("Explique-moi la diode Zener en deux phrases.")
    print(f"Code: {code}\nRéponse: {reponse}")