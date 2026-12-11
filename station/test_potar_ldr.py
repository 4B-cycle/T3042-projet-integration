"""
Test du POTENTIOMÈTRE et de la LDR EN MÊME TEMPS (les deux passent par l'ADS1115).
Mêmes branchements que demo2.py :

ADS1115 (convertisseur analogique -> numérique, bus I2C, adresse 0x4B, vue par i2cdetect -y 1) :
  VDD -> 3,3 V (broche 1) · GND -> GND (broche 6)
  SCL -> GPIO 3 (broche 5) · SDA -> GPIO 2 (broche 3) · ADDR -> GND
Potentiomètre : gauche -> GND · MILIEU -> A0 · droite -> 3,3 V
LDR : patte 1 -> 3,3 V · patte 2 -> A1 + résistance fixe (10 kohms) -> GND

Lancement (depuis le dossier station) :  python3 test_potar_ldr.py
Tourne le potentiomètre, puis cache / éclaire la LDR. Ctrl+C pour le bilan.
"""
import time
import smbus

ADS_ADRESSE = 0x4B        # ADS1115 : répond en 0x4B (testé avec i2cdetect -y 1) — avant 0x48
CANAL_POTAR = 1           # potentiomètre sur A1 (branché ainsi dans la boîte)
CANAL_LDR = 0             # LDR sur A0 (branchée ainsi dans la boîte)


def ads_lire(bus, canal):
    """Tension sur A0..A3, en volts. Fait EXACTEMENT comme les commandes qui marchent :
       i2cset -y 1 0x4b 0x01 0xc3 0x83 i   puis   i2cget -y 1 0x4b 0x00 w"""
    config = 0x8000 | ((0x4 + canal) << 12) | 0x0200 | 0x0100 | 0x0080 | 0x0003
    time.sleep(0.01)                                   # petite pause : l'ADS n'aime pas les échanges collés
    try:
        bus.write_i2c_block_data(ADS_ADRESSE, 0x01, [config >> 8, config & 0xFF])
    except OSError:
        raise OSError("écriture (demande de mesure " + "A" + str(canal) + ")")
    time.sleep(0.03)                                   # on laisse largement le temps de mesurer
    try:
        mot = bus.read_word_data(ADS_ADRESSE, 0x00)    # comme i2cget ... w
    except OSError:
        raise OSError("lecture (résultat " + "A" + str(canal) + ")")
    valeur = ((mot & 0xFF) << 8) | (mot >> 8)          # l'ADS envoie l'octet fort en premier
    if valeur > 0x7FFF:
        valeur = 0
    return valeur * 4.096 / 32768


def ads_retrouver(bus):
    """L'ADS1115 change parfois d'adresse (0x48 à 0x4B) : on le recherche."""
    global ADS_ADRESSE
    for adresse in (0x48, 0x49, 0x4A, 0x4B):
        try:
            bus.read_word_data(adresse, 0x01)
            if adresse != ADS_ADRESSE:
                print(f"\n   -> ADS1115 retrouvé à l'adresse {hex(adresse)} (il a changé d'adresse !)")
            ADS_ADRESSE = adresse
            return True
        except OSError:
            pass
    print("\n   -> ADS1115 introuvable sur 0x48..0x4B pour l'instant")
    return False


def barre(v, n=15):
    return "#" * int(min(v / 3.3, 1) * n)


bus = smbus.SMBus(1)
if ads_retrouver(bus):
    print(f"ADS1115 trouvé ({hex(ADS_ADRESSE)}). Tourne le potar, cache puis éclaire la LDR.\n")
else:
    print("ADS1115 INTROUVABLE à 0x4B.")
    print("  -> vérifie VDD, GND, SDA (broche 3), SCL (broche 5), ADDR au GND")
    print("  -> tape  i2cdetect -y 1  : tu dois voir 4b (et 27 pour l'écran)")
    raise SystemExit

erreurs = 0
dernier_potar = None
mini = {"potar": 9, "ldr": 9}
maxi = {"potar": 0, "ldr": 0}
try:
    while True:
        try:
            p = ads_lire(bus, CANAL_POTAR)
            l = ads_lire(bus, CANAL_LDR)
        except OSError as e:
            # Errno 121 : l'ADS1115 ne répond plus un instant (contact I2C ou alimentation qui chute)
            erreurs += 1
            print(f"\n!! Erreur I2C n°{erreurs} pendant : {e} (dernier potar lu : {dernier_potar} V)")
            ads_retrouver(bus)
            time.sleep(0.3)
            continue
        dernier_potar = round(p, 2)
        mini["potar"], maxi["potar"] = min(mini["potar"], p), max(maxi["potar"], p)
        mini["ldr"], maxi["ldr"] = min(mini["ldr"], l), max(maxi["ldr"], l)
        print(f"POTAR A1 = {p:4.2f} V |{barre(p):<15}|    LDR A0 = {l:4.2f} V |{barre(l):<15}|", end="\r")
        time.sleep(0.2)
except KeyboardInterrupt:
    print("\n\nBilan :")
    print(f"  Erreurs I2C : {erreurs}" + ("  -> si elles arrivent quand le potar est en bout de course,"
          " il court-circuite le 3,3 V (voir le PDF)" if erreurs else ""))
    for nom, entree in (("potar", "A1"), ("ldr", "A0")):
        if maxi[nom] == 0 and mini[nom] == 9:
            print(f"  {nom.upper():5} ({entree}) : aucune mesure réussie")
            continue
        ecart = maxi[nom] - mini[nom]
        if ecart > 0.5:
            verdict = "OK, ça bouge"
        elif maxi[nom] < 0.1:
            verdict = "toujours ~0 V -> pas de 3,3 V, ou fil pas sur " + entree
        elif mini[nom] > 3.1:
            verdict = "toujours ~3,3 V -> GND manquant"
        else:
            verdict = "bouge presque pas -> vérifier le branchement"
        print(f"  {nom.upper():5} ({entree}) : de {mini[nom]:.2f} à {maxi[nom]:.2f} V -> {verdict}")
