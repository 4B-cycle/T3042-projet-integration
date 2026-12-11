"""
Test des LED de la station (mêmes broches que demo2.py) : la LED RGB puis la LED blanche.

Branchement LED RGB (cathode commune = la patte la plus longue au GND) :
  - patte ROUGE -> résistance 220 ohms -> GPIO 22 (broche 15)
  - patte VERTE -> résistance 220 ohms -> GPIO 23 (broche 16)
  - patte BLEUE -> résistance 220 ohms -> GPIO 24 (broche 18)
  - patte commune (la plus longue) -> GND
  Si ta LED est à ANODE commune : patte longue au 3,3 V (broche 1) et mets ANODE_COMMUNE = True.

Branchement LED blanche (le flash) :
  - patte longue (+, anode) -> résistance 220 ohms -> GPIO 9 (broche 21)   (GPIO 25 HS)
  - patte courte (-, cathode) -> GND (broche 25)

Lancement (depuis le dossier station) :  python3 test_leds.py
"""
import time
from gpiozero import LED, PWMLED

ANODE_COMMUNE = False                         # True si la patte longue de la RGB va au 3,3 V
RGB = {22: "ROUGE", 23: "VERT", 24: "BLEU"}   # GPIO : couleur attendue (comme demo2.py)
GPIO_BLANCHE = 9               # avant 25 : HS

print("=== LED RGB : une couleur à la fois ===")
for gpio, couleur in RGB.items():
    led = LED(gpio, active_high=not ANODE_COMMUNE)
    print("GPIO", gpio, ": le code attend du", couleur, "-> quelle couleur vois-tu ?")
    led.on(); time.sleep(3); led.off(); led.close(); time.sleep(0.5)

print("\n=== LED RGB : les 3 ensemble (doit faire BLANC) ===")
leds = [LED(g, active_high=not ANODE_COMMUNE) for g in RGB]
for l in leds: l.on()
time.sleep(3)
for l in leds: l.off(); l.close()

print("\n=== LED blanche (GPIO 9) : allumée, puis elle respire, puis 3 flashs ===")
blanche = PWMLED(GPIO_BLANCHE)
blanche.on(); time.sleep(2)
blanche.pulse(fade_in_time=1, fade_out_time=1); time.sleep(4)
blanche.off()
for _ in range(3):
    blanche.on(); time.sleep(0.15); blanche.off(); time.sleep(0.3)
blanche.close()

print("\nFini. Rien ne s'allume ? -> sens de la LED (patte longue), résistance, fil au GND.")
