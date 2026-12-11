import os
import re
import signal
import subprocess

MICRO_I2S = "plughw:CARD=sndrpigooglevoi,DEV=0"   # l'INMP441 par le pilote : ne marche plus (GPIO 20 HS)
MICRO_PIO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "micro_pio")
# micro_pio = l'INMP441 lu par le PIO du Pi 5 : SCK GPIO 18, WS GPIO 19, SD GPIO 7 (broche 26) — GPIO 20 et 8 HS
FAUX_MICROS = ("USB Composite Device",)            # la puce du haut-parleur USB : pas de vrai micro


def trouver_micro():
    """Choisit le micro : micro_pio s'il est compilé, sinon un vrai micro USB, sinon l'INMP441 (I2S)."""
    if os.access(MICRO_PIO, os.X_OK):
        return "pio"
    try:
        cartes = subprocess.run(["arecord", "-l"], capture_output=True, text=True).stdout
    except FileNotFoundError:
        return MICRO_I2S
    for ligne in cartes.splitlines():
        m = re.match(r"card \d+: (\S+) \[(.*?)\]", ligne)
        if m and "usb" in (m.group(1) + m.group(2)).lower() and m.group(2) not in FAUX_MICROS:
            return "plughw:CARD=" + m.group(1) + ",DEV=0"
    return MICRO_I2S


MICRO = trouver_micro()
print("[MICRO] utilisé :", "INMP441 par le PIO (micro_pio)" if MICRO == "pio" else MICRO)


def ouvrir_micro(fichier="/tmp/question.wav"):
    """Démarre l'enregistrement et renvoie le processus (sans attendre)."""
    if MICRO == "pio":
        commande = [MICRO_PIO, fichier]
    else:
        commande = ["arecord", "-D", MICRO, "-f", "S16_LE", "-r", "16000", "-c", "1", "-q", fichier]
    # stderr=DEVNULL : cache le message « Interrupted system call » qu'arecord
    # affiche quand on l'arrête avec SIGINT (c'est normal, ce n'est pas une erreur)
    return subprocess.Popen(commande, stderr=subprocess.DEVNULL)


def fermer_micro(processus):
    """Arrête proprement l'enregistrement."""
    processus.send_signal(signal.SIGINT)   # comme un Ctrl+C : arecord termine bien le fichier
    processus.wait()                        # on attend qu'il ait vraiment fini


def amplifier(fichier="/tmp/question.wav"):
    """Monte le volume de l'enregistrement au maximum sans saturer (l'INMP441 enregistre bas).
    Renvoie le fichier amplifié, ou le fichier d'origine si sox n'est pas installé."""
    sortie = fichier.replace(".wav", "_fort.wav")
    try:
        subprocess.run(["sox", fichier, sortie, "gain", "-n", "-1"],
                       check=True, stderr=subprocess.DEVNULL)
        return sortie
    except (FileNotFoundError, subprocess.CalledProcessError):
        return fichier                      # pas de sox : on envoie le fichier tel quel


if __name__ == "__main__":
    input("Appuie sur Entrée pour PARLER...")
    p = ouvrir_micro()
    input("Parle, puis appuie sur Entrée pour ARRÊTER...")
    fermer_micro(p)
    print("Enregistré dans /tmp/question.wav")









