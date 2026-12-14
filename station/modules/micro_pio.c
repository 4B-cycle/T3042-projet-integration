/*
 * micro_pio : lit le micro INMP441 (I2S) avec le PIO du Raspberry Pi 5,
 *             sur les pins qu'on veut (la GPIO 20 d'origine est HS).
 *
 * Branchement (par défaut) :
 *   SCK -> GPIO 18 (broche 12)      WS -> GPIO 19 (broche 35)   (doivent se suivre)
 *   SD  -> GPIO 7  (broche 26)      L/R -> GND   (GPIO 20 et 8 HS)   VDD -> 3,3 V   GND -> GND
 *
 * Usage :  ./micro_pio fichier.wav [secondes]
 *          sans durée : enregistre jusqu'à Ctrl+C (ou SIGINT envoyé par micro.py)
 * Résultat : WAV mono 16 bits 16 kHz (comme arecord dans demo2.py)
 *
 * Il faut avoir mis en commentaire  dtoverlay=googlevoicehat-soundcard  (sinon GPIO 18/19 sont prises).
 */
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "pico/stdlib.h"
#include "hardware/pio.h"

#define PIN_SCK   18          /* WS = PIN_SCK + 1 (side-set sur 2 pins qui se suivent) */
#define PIN_SD    7
#define FREQ      16000       /* échantillons par seconde */
#define MOTS      1024        /* mots de 32 bits par bloc (= 512 échantillons = 32 ms) */

/* Programme PIO (assemblé) :
 *   .side_set 2   (bit 0 = SCK, bit 1 = WS)
 *   set x,30 side 0 / in pins,1 side 1 / jmp x-- side 0 / in pins,1 side 3
 *   set x,30 side 2 / in pins,1 side 3 / jmp x-- side 2 / in pins,1 side 1
 * 2 instructions par bit, 64 bits par trame (32 gauche + 32 droite), I2S standard.   */
static const uint16_t i2s_in_instr[] = {
    0xe03e, 0x4801, 0x0041, 0x5801, 0xf03e, 0x5801, 0x1045, 0x4801,
};
static const struct pio_program i2s_in_program = {
    .instructions = i2s_in_instr, .length = 8, .origin = -1, .pio_version = 0,
};

static volatile sig_atomic_t stop = 0;
static void arret(int s) { (void)s; stop = 1; }

static void ecrire_entete(FILE *f, uint32_t octets) {
    uint32_t u32; uint16_t u16;
    fseek(f, 0, SEEK_SET);
    fwrite("RIFF", 1, 4, f); u32 = 36 + octets; fwrite(&u32, 4, 1, f);
    fwrite("WAVEfmt ", 1, 8, f); u32 = 16; fwrite(&u32, 4, 1, f);
    u16 = 1; fwrite(&u16, 2, 1, f);            /* PCM */
    u16 = 1; fwrite(&u16, 2, 1, f);            /* mono */
    u32 = FREQ; fwrite(&u32, 4, 1, f);
    u32 = FREQ * 2; fwrite(&u32, 4, 1, f);
    u16 = 2; fwrite(&u16, 2, 1, f); u16 = 16; fwrite(&u16, 2, 1, f);
    fwrite("data", 1, 4, f); u32 = octets; fwrite(&u32, 4, 1, f);
}

int main(int argc, char **argv) {
    if (argc < 2) { fprintf(stderr, "usage : %s fichier.wav [secondes]\n", argv[0]); return 1; }
    double secondes = argc > 2 ? atof(argv[2]) : 0;
    int sd = getenv("MICRO_SD") ? atoi(getenv("MICRO_SD")) : PIN_SD;

    FILE *f = fopen(argv[1], "wb");
    if (!f) { perror(argv[1]); return 1; }
    ecrire_entete(f, 0);

    struct sigaction sa; memset(&sa, 0, sizeof sa); sa.sa_handler = arret;
    sigaction(SIGINT, &sa, NULL); sigaction(SIGTERM, &sa, NULL);

    PIO pio = pio0;
    if (PIO_IS_ERR(pio)) { fprintf(stderr, "PIO introuvable (/dev/pio0 ?)\n"); return 1; }
    int sm = pio_claim_unused_sm(pio, true);
    uint offset = pio_add_program(pio, &i2s_in_program);

    pio_sm_config_xfer(pio, sm, PIO_DIR_FROM_SM, MOTS * 4, 4);

    pio_gpio_init(pio, PIN_SCK);
    pio_gpio_init(pio, PIN_SCK + 1);
    pio_gpio_init(pio, sd);
    gpio_set_pulls(sd, false, true);                         /* SD au repos = 0 */
    pio_sm_set_consecutive_pindirs(pio, sm, PIN_SCK, 2, true);
    pio_sm_set_consecutive_pindirs(pio, sm, sd, 1, false);

    pio_sm_config c = pio_get_default_sm_config();
    sm_config_set_wrap(&c, offset + 0, offset + 7);
    sm_config_set_sideset(&c, 2, false, false);
    sm_config_set_sideset_pins(&c, PIN_SCK);
    sm_config_set_in_pins(&c, sd);
    sm_config_set_in_shift(&c, false, true, 32);              /* décalage à gauche, push auto à 32 bits */
    sm_config_set_fifo_join(&c, PIO_FIFO_JOIN_RX);
    float div = (float)clock_get_hz(clk_sys) / (FREQ * 64 * 2);
    sm_config_set_clkdiv(&c, div);
    pio_sm_init(pio, sm, offset, &c);
    pio_sm_set_enabled(pio, sm, true);
    fprintf(stderr, "[micro_pio] SCK=GPIO%d WS=GPIO%d SD=GPIO%d, horloge %u Hz, diviseur %.2f\n",
            PIN_SCK, PIN_SCK + 1, sd, clock_get_hz(clk_sys), div);

    static uint32_t mots[MOTS];
    static int16_t ech[MOTS / 2];
    uint32_t octets = 0, total = 0, maxi = secondes > 0 ? (uint32_t)(secondes * FREQ) : 0;
    int jeter = 4;                                           /* le micro démarre : on jette ~130 ms */
    int32_t pic = 0;
    long nb_gauche = 0, nb_droite = 0;

    while (!stop) {
        if (pio_sm_xfer_data(pio, sm, PIO_DIR_FROM_SM, sizeof mots, mots)) {
            fprintf(stderr, "[micro_pio] erreur de lecture PIO\n"); break;
        }
        if (jeter > 0) { jeter--; continue; }
        /* le micro parle à GAUCHE si L/R est au GND, à DROITE si L/R est au 3,3 V (ou mal branché) :
           on garde le canal qui a le plus d'énergie dans ce bloc (l'autre reste à 0) */
        int64_t e0 = 0, e1 = 0;
        for (int i = 0; i < MOTS / 2; i++) {
            e0 += llabs((int64_t)((int32_t)mots[2 * i] >> 16));
            e1 += llabs((int64_t)((int32_t)mots[2 * i + 1] >> 16));
        }
        int canal = e1 > e0 ? 1 : 0;
        if (canal) nb_droite++; else nb_gauche++;
        for (int i = 0; i < MOTS / 2; i++) {
            int32_t v = (int32_t)mots[2 * i + canal] >> 16;
            ech[i] = (int16_t)v;
            if (abs(v) > pic) pic = abs(v);
        }
        fwrite(ech, 2, MOTS / 2, f);
        octets += MOTS;                                      /* (MOTS/2) échantillons x 2 octets */
        total += MOTS / 2;
        if (maxi && total >= maxi) break;
    }

    pio_sm_set_enabled(pio, sm, false);
    ecrire_entete(f, octets);
    fclose(f);
    fprintf(stderr, "[micro_pio] %.1f s enregistrées, niveau max %.1f %% (canal gauche %ld blocs, droit %ld)\n",
            (double)total / FREQ, 100.0 * pic / 32767, nb_gauche, nb_droite);
    if (pic == 0)
        fprintf(stderr, "[micro_pio] RIEN sur les 2 canaux : le micro n'envoie rien (fil SD, VDD, GND, SCK, WS ?)\n");
    return 0;
}
