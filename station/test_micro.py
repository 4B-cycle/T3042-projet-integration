"""
Diagnostic du MICRO INMP441 (I2S) : dit où ça bloque, étape par étape.

Branchement (comme demo2.py) :
  SCK -> GPIO 18 (broche 12) · WS -> GPIO 19 (broche 35) · SD -> GPIO 20 (broche 38)
  VDD -> 3,3 V (broche 1 ou 17) · GND -> GND · L/R -> GND
config.txt : dtoverlay=googlevoicehat-soundcard

Lancement :  python3 test_micro.py      (parle pendant les enregistrements de 3 s)
"""
import array
import os
import subprocess
import wave

CARTE = "sndrpigooglevoi"
FICHIER = "/tmp/test_micro.wav"


def etape(n, titre):
    print(f"\n=== {n}. {titre} ===")


def niveau(fichier):
    try:
        with wave.open(fichier) as w:
            data = w.readframes(w.getnframes())
            duree = len(data) / (w.getsampwidth() * w.getnchannels() * w.getframerate())
            largeur = w.getsampwidth()
            ech = array.array("i" if largeur == 4 else "h", data)
    except Exception as e:
        return None, None, str(e)
    pic = max((abs(x) for x in ech), default=0)
    maxi = 2147483647 if largeur == 4 else 32767
    return duree, 100 * pic / maxi, None


def enregistrer(commande, nom):
    if os.path.exists(FICHIER):
        os.remove(FICHIER)
    print("   commande :", " ".join(commande))
    print("   >>> PARLE pendant 3 secondes...")
    r = subprocess.run(commande, capture_output=True, text=True)
    if r.returncode not in (0, 124):          # 124 = arrêté par « timeout » : normal
        print("   ÉCHEC :", (r.stderr or r.stdout).strip().splitlines()[-1:] or "(pas de message)")
        return False
    duree, pic, err = niveau(FICHIER)
    if err:
        print("   fichier illisible :", err)
        return False
    print(f"   {nom} : {duree:.1f} s enregistrées, niveau max {pic:.1f} %")
    if duree < 0.5:
        print("   -> presque rien d'enregistré : le micro n'envoie pas de données (horloge SCK/WS ?)")
    elif pic < 0.5:
        print("   -> que des zéros : le micro est vu mais MUET (fil SD broche 38, VDD, GND, L/R)")
    elif pic < 5:
        print("   -> son très faible mais présent : le micro marche (demo2 amplifie avec sox)")
    else:
        print("   -> LE MICRO MARCHE !")
    return pic is not None and pic >= 0.5


# 1. La ligne dans config.txt
etape(1, "config.txt")
try:
    conf = open("/boot/firmware/config.txt").read()
    lignes = [l.strip() for l in conf.splitlines() if "googlevoicehat" in l]
    print("  ", lignes or "AUCUNE ligne googlevoicehat !")
    if not any(l.startswith("dtoverlay=googlevoicehat") for l in lignes):
        print("   -> ajoute  dtoverlay=googlevoicehat-soundcard  puis sudo reboot")
except OSError as e:
    print("   impossible de lire config.txt :", e)

# 2. La carte son existe ?
etape(2, "Carte son du micro (arecord -l)")
cartes = subprocess.run(["arecord", "-l"], capture_output=True, text=True).stdout
print(cartes.strip() or "   (aucune carte d'enregistrement)")
print("   ->", "carte I2S TROUVÉE" if CARTE in cartes else "carte I2S INTROUVABLE (overlay pas chargé ?)")

# 3. Les pins I2S sont-elles en mode son ?
etape(3, "Pins du micro (pinctrl)")
for gpio, role in ((18, "SCK"), (19, "WS"), (20, "SD")):
    r = subprocess.run(["pinctrl", "get", str(gpio)], capture_output=True, text=True)
    print(f"   {role:3} GPIO {gpio} :", r.stdout.strip())
print("   -> elles doivent être en mode PCM / I2S (pas « input » ni « output »)")

# 4. Quelqu'un utilise déjà le micro ?
etape(4, "Micro occupé par un autre programme ?")
occ = subprocess.run("fuser -v /dev/snd/pcmC*c 2>&1", shell=True, capture_output=True, text=True).stdout.strip()
print("  ", occ or "personne (OK)")

# 5. Enregistrement direct (comme micro.py)
etape(5, "Enregistrement direct ALSA (comme demo2 / micro.py)")
ok = enregistrer(["arecord", "-D", f"plughw:CARD={CARTE},DEV=0", "-f", "S16_LE", "-r", "16000",
                  "-c", "1", "-d", "3", FICHIER], "ALSA")

# 6. Si ça rate : stéréo (le micro peut être sur l'autre canal)
if not ok:
    etape(6, "Essai en STÉRÉO (si L/R n'est pas au GND, le son est sur l'autre canal)")
    ok = enregistrer(["arecord", "-D", f"plughw:CARD={CARTE},DEV=0", "-f", "S32_LE", "-r", "48000",
                      "-c", "2", "-d", "3", FICHIER], "ALSA stéréo 32 bits")

# 7. Si ça rate encore : par PipeWire
if not ok:
    etape(7, "Essai par PipeWire (si ALSA est bloqué)")
    enregistrer(["timeout", "3", "pw-record", "--rate", "16000", "--channels", "1", "--format", "s16", FICHIER], "PipeWire")

print("\nFini. Envoie-moi tout ce qui est affiché.")
