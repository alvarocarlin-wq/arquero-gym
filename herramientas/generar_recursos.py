"""Genera los recursos de la app a partir de data/programa.json.

- Descarga de free-exercise-db las fotos de cada ejercicio con "foto".
- Renderiza en 3D las ilustraciones de cada ejercicio con "dibujo".
- Crea los íconos de la app.

Uso (desde la carpeta del proyecto):
    python herramientas/generar_recursos.py
Requiere Pillow y numpy (pip install pillow numpy).
"""
import io
import json
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render3d  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"


def fotos(ejercicios):
    destino = RAIZ / "img" / "ejercicios"
    destino.mkdir(parents=True, exist_ok=True)
    for ej in ejercicios.values():
        nombre = ej.get("foto")
        if not nombre:
            continue
        for n in (0, 1):
            archivo = destino / f"{nombre}_{n}.jpg"
            if archivo.exists():
                continue
            with urllib.request.urlopen(f"{BASE}{nombre}/{n}.jpg", timeout=60) as r:
                im = Image.open(io.BytesIO(r.read())).convert("RGB")
            im.thumbnail((640, 640))
            im.save(archivo, quality=82, optimize=True)


# ---------------------------------------------------------------- dibujos
# Cada postura: cabeza, cuello, cadera, dos brazos (codo, mano) y
# dos piernas (rodilla, pie) en un lienzo de 200 x 150 (suelo en y=138).

def P(cab, cue, cad, b1, b2, p1, p2, extra=()):
    return dict(cab=cab, cue=cue, cad=cad, b1=b1, b2=b2, p1=p1, p2=p2, extra=list(extra))


def caja(x, y, w, h):
    return ("caja", x, y, w, h)


def linea(x1, y1, x2, y2):
    return ("linea", x1, y1, x2, y2)


def peso(x, y, r=7):
    return ("peso", x, y, r)


def de_pie(x=100, brazos=(((-12, 68), (-14, 88)), ((12, 68), (14, 88))), piernas=((-9, 108, -11), (9, 108, 11)), dy=0, extra=()):
    (a, b), (c, d) = brazos
    (k1, ky1, f1), (k2, ky2, f2) = piernas
    return P((x, 24 + dy), (x, 40 + dy), (x, 80 + dy),
             ((x + a[0], a[1] + dy), (x + b[0], b[1] + dy)),
             ((x + c[0], c[1] + dy), (x + d[0], d[1] + dy)),
             ((x + k1, ky1 + dy / 2), (x + f1, 138)),
             ((x + k2, ky2 + dy / 2), (x + f2, 138)), extra)


PARED = linea(72, 8, 72, 140)

DIBUJOS = {
    "jumping_jacks": [
        de_pie(),
        de_pie(brazos=(((-24, 30), (-10, 6)), ((24, 30), (10, 6))), piernas=((-20, 108, -34), (20, 108, 34))),
    ],
    "cadera_9090": [
        P((88, 42), (90, 58), (96, 112), ((70, 90), (62, 130)), ((114, 90), (130, 130)), ((140, 112), (138, 136)), ((66, 132), (30, 130))),
        P((104, 42), (102, 58), (96, 112), ((80, 90), (68, 130)), ((126, 90), (134, 130)), ((126, 134), (166, 130)), ((52, 112), (56, 136))),
    ],
    "zancada_apoyo": [
        P((96, 28), (96, 44), (98, 84), ((120, 62), (142, 68)), ((112, 68), (142, 68)), ((122, 106), (120, 138)), ((74, 110), (52, 136)), [linea(144, 40, 144, 140)]),
        P((106, 46), (104, 62), (102, 102), ((124, 76), (142, 72)), ((116, 80), (142, 72)), ((134, 104), (132, 138)), ((78, 132), (46, 136)), [linea(144, 40, 144, 140)]),
    ],
    "deslizamiento_pared": [
        de_pie(x=84, brazos=(((24, 56), (22, 30)), ((24, 58), (24, 32))), piernas=((2, 108, 6), (6, 108, 12)), extra=[PARED]),
        de_pie(x=84, brazos=(((14, 24), (12, 2)), ((16, 26), (16, 3))), piernas=((2, 108, 6), (6, 108, 12)), extra=[PARED]),
    ],
    "sentadilla_cajon": [
        P((100, 22), (100, 38), (100, 80), ((118, 56), (132, 48)), ((112, 58), (132, 50)), ((106, 108), (108, 138)), ((112, 108), (116, 138)), [caja(52, 108, 34, 30)]),
        P((100, 48), (94, 62), (76, 104), ((116, 68), (138, 62)), ((110, 72), (138, 64)), ((112, 102), (108, 138)), ((118, 104), (116, 138)), [caja(52, 108, 34, 30)]),
    ],
    "talon_una": [
        P((100, 26), (100, 42), (100, 82), ((118, 56), (138, 56)), ((90, 66), (90, 88)), ((102, 108), (102, 134)), ((86, 106), (68, 112)), [caja(92, 134, 30, 6), linea(140, 30, 140, 140), peso(90, 92)]),
        P((100, 16), (100, 32), (100, 72), ((118, 48), (138, 52)), ((90, 56), (90, 78)), ((102, 98), (102, 124)), ((86, 96), (68, 102)), [caja(92, 134, 30, 6), linea(102, 124, 110, 134), linea(140, 30, 140, 140), peso(90, 82)]),
    ],
    "plancha_toque": [
        P((152, 74), (138, 84), (90, 96), ((138, 112), (140, 138)), ((130, 112), (128, 138)), ((60, 114), (30, 136)), ((66, 118), (38, 138))),
        P((152, 74), (138, 84), (90, 96), ((138, 112), (140, 138)), ((158, 108), (136, 88)), ((60, 114), (30, 136)), ((66, 118), (38, 138))),
    ],
    "lanz_rotacional": [
        de_pie(x=80, brazos=(((-20, 66), (-34, 74)), ((-6, 70), (-30, 80))), piernas=((-14, 110, -18), (14, 108, 22)), dy=8, extra=[peso(44, 86, 10), linea(182, 10, 182, 140)]),
        de_pie(x=86, brazos=(((22, 52), (44, 54)), ((24, 58), (46, 60))), piernas=((-6, 110, -18), (18, 108, 22)), extra=[peso(150, 56, 10), linea(182, 10, 182, 140)]),
    ],
    "rotacion_polea": [
        de_pie(x=100, brazos=(((-20, 56), (-40, 60)), ((-6, 62), (-38, 62))), piernas=((-12, 108, -18), (12, 108, 18)), extra=[linea(22, 30, 22, 140), linea(22, 60, 61, 61)]),
        de_pie(x=100, brazos=(((6, 62), (38, 62)), ((20, 56), (40, 60))), piernas=((-12, 108, -18), (12, 108, 18)), extra=[linea(22, 30, 22, 140), linea(22, 60, 139, 61)]),
    ],
    "press_hombro": [
        P((100, 40), (100, 56), (100, 96), ((84, 74), (86, 54)), ((116, 74), (114, 54)), ((128, 100), (128, 138)), ((96, 136), (60, 136)), [peso(86, 52), peso(114, 52)]),
        P((100, 40), (100, 56), (100, 96), ((88, 34), (90, 10)), ((112, 34), (110, 10)), ((128, 100), (128, 138)), ((96, 136), (60, 136)), [peso(90, 9), peso(110, 9)]),
    ],
    "sosten": [
        de_pie(brazos=(((-16, 64), (-18, 86)), ((16, 64), (18, 86))), extra=[peso(82, 92, 9), peso(118, 92, 9)]),
        de_pie(dy=-2, brazos=(((-18, 64), (-20, 86)), ((18, 64), (20, 86))), extra=[peso(80, 90, 9), peso(120, 90, 9)]),
    ],
    "bird_dog": [
        P((150, 72), (134, 84), (84, 88), ((134, 110), (136, 138)), ((128, 110), (128, 138)), ((86, 136), (52, 136)), ((80, 136), (46, 138))),
        P((150, 72), (134, 84), (84, 88), ((160, 76), (186, 70)), ((128, 110), (128, 138)), ((86, 136), (52, 136)), ((52, 84), (18, 80))),
    ],
    "rot_toracica": [
        P((150, 80), (134, 86), (84, 90), ((134, 112), (136, 138)), ((142, 112), (150, 84)), ((86, 136), (52, 136)), ((80, 136), (46, 138))),
        P((146, 62), (134, 80), (84, 90), ((134, 110), (136, 138)), ((124, 52), (146, 58)), ((86, 136), (52, 136)), ((80, 136), (46, 138))),
    ],
    "libro_abierto": [
        P((160, 112), (144, 122), (96, 124), ((160, 134), (184, 132)), ((158, 130), (182, 128)), ((124, 108), (102, 134)), ((128, 114), (108, 138))),
        P((160, 112), (144, 122), (96, 124), ((160, 134), (184, 132)), ((124, 100), (98, 92)), ((124, 108), (102, 134)), ((128, 114), (108, 138))),
    ],
    "puntas": [
        P((110, 46), (104, 60), (82, 98), ((84, 80), (62, 96)), ((90, 82), (68, 100)), ((114, 106), (102, 138)), ((120, 108), (110, 138))),
        P((100, 14), (100, 30), (100, 70), ((110, 16), (118, 2)), ((106, 18), (112, 3)), ((102, 100), (102, 128)), ((108, 100), (110, 128)), [linea(102, 128, 110, 138), linea(110, 128, 118, 138)]),
    ],
    "zancada_lateral": [
        de_pie(brazos=(((-8, 62), (-2, 70)), ((8, 62), (2, 70))), extra=[peso(100, 72, 8)]),
        P((124, 40), (122, 56), (114, 98), ((116, 78), (132, 84)), ((138, 76), (134, 86)), ((150, 108), (148, 138)), ((82, 118), (50, 138)), [peso(134, 88, 8)]),
    ],
    "zancada_lat_casa": [
        de_pie(brazos=(((-8, 62), (-2, 70)), ((8, 62), (2, 70)))),
        P((124, 40), (122, 56), (114, 98), ((116, 78), (136, 74)), ((138, 76), (138, 76)), ((150, 108), (148, 138)), ((82, 118), (50, 138))),
    ],
    "talon_casa": [
        P((100, 26), (100, 42), (100, 82), ((118, 56), (138, 56)), ((90, 66), (90, 88)), ((102, 108), (102, 134)), ((86, 106), (68, 112)), [linea(140, 30, 140, 140)]),
        P((100, 16), (100, 32), (100, 72), ((118, 48), (138, 52)), ((90, 56), (90, 78)), ((102, 98), (102, 124)), ((86, 96), (68, 102)), [linea(102, 124, 110, 134), linea(140, 30, 140, 140)]),
    ],
    "flexion_pica": [
        P((136, 96), (124, 92), (92, 64), ((132, 114), (146, 138)), ((128, 114), (140, 138)), ((72, 100), (56, 138)), ((76, 100), (62, 138))),
        P((146, 124), (132, 116), (94, 72), ((126, 134), (146, 138)), ((120, 134), (140, 138)), ((74, 104), (56, 138)), ((78, 104), (62, 138))),
    ],
    "cosaca": [
        de_pie(brazos=(((14, 58), (34, 60)), ((20, 62), (36, 62))), piernas=((-22, 108, -36), (22, 108, 36)), extra=[linea(138, 40, 138, 140)]),
        P((114, 56), (114, 72), (112, 114), ((126, 82), (137, 68)), ((130, 88), (138, 72)), ((142, 108), (134, 138)), ((80, 126), (46, 136)), [linea(138, 40, 138, 140)]),
    ],
    "curl_deslizante": [
        P((34, 128), (48, 130), (94, 112), ((66, 136), (86, 137)), ((62, 136), (80, 137)), ((136, 118), (174, 136)), ((132, 120), (168, 137))),
        P((34, 128), (48, 130), (90, 96), ((66, 136), (86, 137)), ((62, 136), (80, 137)), ((124, 86), (122, 136)), ((120, 90), (114, 137))),
    ],
    "copenhague": [
        P((42, 92), (56, 100), (100, 128), ((52, 136), (80, 137)), ((76, 110), (94, 118)), ((134, 102), (168, 104)), ((126, 138), (160, 138)), [caja(128, 106, 46, 32)]),
        P((42, 92), (56, 98), (100, 102), ((52, 136), (80, 137)), ((76, 92), (96, 98)), ((134, 102), (168, 104)), ((132, 122), (164, 126)), [caja(128, 106, 46, 32)]),
    ],
    "aduccion": [
        P((38, 108), (52, 118), (102, 126), ((44, 136), (68, 136)), ((68, 134), (86, 134)), ((124, 102), (112, 138)), ((136, 134), (172, 136))),
        P((38, 108), (52, 118), (102, 126), ((44, 136), (68, 136)), ((68, 134), (86, 134)), ((124, 102), (112, 138)), ((136, 120), (170, 108))),
    ],
    "balanceo_aductor": [
        P((124, 60), (114, 72), (88, 100), ((116, 104), (124, 136)), ((106, 106), (112, 136)), ((86, 136), (54, 136)), ((126, 118), (162, 138))),
        P((100, 80), (90, 90), (60, 112), ((100, 114), (118, 136)), ((90, 116), (106, 136)), ((86, 136), (54, 136)), ((110, 124), (162, 138))),
    ],
    "mariposa": [
        P((100, 46), (100, 62), (100, 116), ((74, 92), (94, 130)), ((126, 92), (106, 130)), ((52, 118), (96, 134)), ((148, 118), (104, 134))),
        P((100, 72), (100, 86), (100, 118), ((70, 108), (92, 132)), ((130, 108), (108, 132)), ((52, 126), (96, 134)), ((148, 126), (104, 134))),
    ],
}


def P3(cab, cue, cad, b1, b2, p1, p2, lado=(1, 0, 0), cara=(0, 0, 1), extra=()):
    """Postura en 3D: x a la derecha, y altura sobre el suelo, z hacia la cámara. b1/p1 son del lado "lado"."""
    return dict(cab=cab, cue=cue, cad=cad, b1=b1, b2=b2, p1=p1, p2=p2, lado=lado, cara=cara, extra=list(extra))


BANCO = [("banco", 34, 29, 0)]
# sentado: brazos apoyados atrás
_ATRAS = (((17, 26, -10), (22, 4, -19)), ((-17, 26, -10), (-22, 4, -19)))
# de lado, cabeza a la izquierda
_LADO = dict(lado=(0, 1, 0), cara=(0, 0, 1))
_GATO = dict(lado=(0, 0, 1), cara=(1, -0.4, 0))

DIBUJOS.update({
    "cadera_9090": [
        P3((0, 65, 1), (0, 49, -1), (0, 10, 0), *_ATRAS, ((13, 7, 29), (-18, 5, 31)), ((-35, 6, 3), (-35, 5, -27))),
        P3((0, 65, 1), (0, 49, -1), (0, 10, 0), *_ATRAS, ((35, 6, 3), (35, 5, -27)), ((-13, 7, 29), (18, 5, 31))),
    ],
    "libro_abierto": [
        P3((-47, 13, 1), (-31, 13, 0), (9, 12, 0), ((-27, 17, 22), (-27, 10, 43)), ((-29, 4, 21), (-29, 4, 43)),
           ((14, 15, 29), (44, 10, 29)), ((12, 6, 30), (42, 4, 31)), **_LADO),
        P3((-47, 13, 1), (-31, 13, 0), (9, 12, 0), ((-27, 16, -22), (-27, 5, -43)), ((-29, 4, 21), (-29, 4, 43)),
           ((14, 15, 29), (44, 10, 29)), ((12, 6, 30), (42, 4, 31)), lado=(0, 0.3, -1), cara=(0, 1, -0.2)),
    ],
    "aduccion": [
        P3((-47, 29, 0), (-32, 23, 0), (8, 14, 0), ((-30, 27, 14), (-8, 24, 14)), ((-36, 4, 4), (-14, 4, 16)),
           ((24, 36, 17), (40, 5, 20)), ((37, 7, 0), (68, 5, 0)), **_LADO),
        P3((-47, 29, 0), (-32, 23, 0), (8, 14, 0), ((-30, 27, 14), (-8, 24, 14)), ((-36, 4, 4), (-14, 4, 16)),
           ((24, 36, 17), (40, 5, 20)), ((37, 17, 0), (66, 27, 0)), **_LADO),
    ],
    "copenhague": [
        P3((-46, 30, 0), (-31, 24, 0), (7, 11, 0), ((-22, 34, 10), (-4, 24, 8)), ((-35, 4, 3), (-30, 4, 23)),
           ((35, 33, 0), (63, 35, 0)), ((34, 8, 4), (62, 5, 4)), extra=BANCO, **_LADO),
        P3((-47, 44, 0), (-32, 37, 0), (8, 34, 0), ((-22, 48, 10), (-4, 40, 8)), ((-36, 4, 3), (-30, 4, 23)),
           ((37, 36, 0), (66, 36, 0)), ((35, 21, 4), (63, 17, 4)), extra=BANCO, **_LADO),
    ],
    "balanceo_aductor": [
        P3((0, 50, 52), (0, 43, 37), (0, 33, 0), ((12, 23, 39), (11, 4, 41)), ((-12, 23, 39), (-11, 4, 41)),
           ((34, 19, 2), (63, 5, 4)), ((-12, 6, 2), (-12, 5, -28)), cara=(0, -0.3, 1)),
        P3((0, 43, 30), (0, 36, 15), (0, 22, -22), ((10, 20, 29), (11, 4, 41)), ((-10, 20, 29), (-11, 4, 41)),
           ((35, 13, -7), (63, 5, 4)), ((-12, 6, 2), (-12, 5, -28)), cara=(0, -0.3, 1)),
    ],
    "rot_toracica": [
        P3((36, 40, 0), (20, 37, 0), (-20, 34, 0), ((20, 18, 14), (32, 39, 10)), ((21, 19, -11), (22, 3, -11)),
           ((-20, 6, 8), (-50, 5, 8)), ((-20, 6, -8), (-50, 5, -8)), lado=(0, -0.1, 1), cara=(0.8, -0.6, 0)),
        P3((35, 45, 3), (20, 38, 0), (-20, 34, 0), ((15, 67, 17), (31, 50, 7)), ((21, 19, -11), (22, 3, -11)),
           ((-20, 6, 8), (-50, 5, 8)), ((-20, 6, -8), (-50, 5, -8)), lado=(0, 0.8, 0.6), cara=(0.6, 0, 0.8)),
    ],
})

def _bulto(tipo, x, y):
    return (tipo, x, y)


DIBUJOS.update({
    "sentadilla_mochila": [
        P((100, 24), (100, 40), (100, 80), ((110, 62), (128, 56)), ((106, 64), (126, 60)), ((102, 108), (104, 138)), ((108, 108), (112, 138)), [_bulto("mochila", 118, 56)]),
        P((106, 52), (100, 66), (80, 106), ((110, 88), (128, 82)), ((106, 90), (126, 86)), ((114, 112), (108, 138)), ((120, 112), (116, 138)), [_bulto("mochila", 118, 82)]),
    ],
    "rdl_mochila": [
        P((100, 24), (100, 40), (100, 80), ((104, 62), (108, 84)), ((100, 62), (104, 84)), ((104, 108), (104, 138)), ((110, 108), (112, 138)), [_bulto("mochila", 114, 94)]),
        P((144, 62), (130, 66), (86, 86), ((128, 90), (128, 112)), ((124, 90), (124, 112)), ((100, 110), (104, 138)), ((106, 110), (112, 138)), [_bulto("mochila", 130, 122)]),
    ],
    "remo_mochila": [
        P((140, 56), (126, 62), (84, 86), ((126, 88), (128, 112)), ((122, 88), (124, 112)), ((100, 108), (102, 138)), ((106, 108), (110, 138)), [_bulto("mochila", 130, 122)]),
        P((140, 56), (126, 62), (84, 86), ((100, 68), (114, 86)), ((96, 70), (110, 88)), ((100, 108), (102, 138)), ((106, 108), (110, 138)), [_bulto("mochila", 118, 96)]),
    ],
    "press_bidones": [
        P((100, 40), (100, 56), (100, 96), ((84, 74), (82, 54)), ((116, 74), (118, 54)), ((128, 100), (128, 138)), ((96, 136), (60, 136)), [_bulto("bidon", 80, 50), _bulto("bidon", 120, 50)]),
        P((100, 40), (100, 56), (100, 96), ((86, 34), (84, 12)), ((114, 34), (116, 12)), ((128, 100), (128, 138)), ((96, 136), (60, 136)), [_bulto("bidon", 83, 9), _bulto("bidon", 117, 9)]),
    ],
    "paseo_bidones": [
        de_pie(brazos=(((-17, 64), (-20, 86)), ((17, 64), (20, 86))), piernas=((-9, 108, -12), (9, 108, 9)), extra=[_bulto("bidon", 79, 97), _bulto("bidon", 121, 97)]),
        de_pie(dy=-2, brazos=(((-17, 64), (-20, 86)), ((17, 64), (20, 86))), piernas=((-9, 108, -9), (9, 108, 12)), extra=[_bulto("bidon", 79, 95), _bulto("bidon", 121, 95)]),
    ],
})

DIBUJOS["arranques"] = [
    P((92, 38), (86, 52), (72, 90), ((94, 76), (110, 76)), ((82, 80), (98, 84)), ((94, 110), (86, 138)), ((74, 112), (60, 138))),
    P((142, 38), (130, 50), (104, 82), ((114, 72), (98, 62)), ((148, 68), (156, 48)), ((138, 88), (128, 116)), ((86, 108), (56, 128))),
]

def frente(x=100, dy=14, codo=(21, 62), mano=(12, 72), piernas=((-18, 108, -16), (18, 108, 16)), za=(9, 25), zc=(5, 9), zr=8, extra=()):
    """Postura de arquero vista de frente, con las manos delante. «codo» y «mano»: separación del centro y altura."""
    brazos = (((-codo[0], codo[1]), (-mano[0], mano[1])), ((codo[0], codo[1]), (mano[0], mano[1])))
    return dict(de_pie(x=x, dy=dy, brazos=brazos, piernas=piernas, extra=extra), za=za, zc=zc, zr=zr)


def balon(x, y, z, r=7.5):
    return ("balon", x, y, r, z)


def elastico(x1, y1, z1, x2, y2, z2):
    return ("elastico", x1, y1, z1, x2, y2, z2)


def agachado(extra):
    """Postura baja para el balón raso, sin apoyar las rodillas."""
    return dict(P((100, 68), (100, 82), (100, 112), ((84, 106), (93, 124)), ((116, 106), (107, 124)),
                  ((74, 114), (84, 138)), ((126, 114), (116, 138)), extra), za=(18, 30), zc=(14, 24), zr=14)


DIBUJOS.update({
    "paso_lateral": [
        frente(x=76),
        frente(x=118, piernas=((-28, 112, -38), (20, 108, 20))),
    ],
    "blocaje_w": [
        frente(dy=8, extra=[balon(100, 56, 66)]),
        frente(dy=8, codo=(20, 40), mano=(9, 24), za=(14, 24), extra=[balon(100, 29, 33)]),
    ],
    "blocaje_pecho": [
        frente(dy=8, extra=[balon(100, 60, 70)]),
        frente(dy=8, codo=(13, 70), mano=(8, 60), za=(10, 25), extra=[balon(100, 58, 21)]),
    ],
    "blocaje_raso": [
        frente(extra=[balon(100, 130, 72)]),
        agachado([balon(100, 126, 33)]),
    ],
    "pasos_blocaje": [
        frente(x=70, extra=[balon(132, 62, 70)]),
        frente(x=126, piernas=((-28, 112, -38), (20, 108, 20)), codo=(13, 70), mano=(8, 62), za=(10, 25), extra=[balon(126, 62, 21)]),
    ],
    "rot_externa_elastico": [
        frente(dy=0, codo=(15, 68), mano=(5, 70), piernas=((-9, 108, -11), (9, 108, 11)), za=(1, 24), zc=(0, 0), zr=0,
               extra=[elastico(95, 70, 25, 105, 70, 25)]),
        frente(dy=0, codo=(15, 68), mano=(34, 70), piernas=((-9, 108, -11), (9, 108, 11)), za=(1, 15), zc=(0, 0), zr=0,
               extra=[elastico(66, 70, 16, 134, 70, 16)]),
    ],
    "rot_externa_90": [
        frente(dy=0, codo=(30, 45), mano=(30, 46), piernas=((-9, 108, -11), (9, 108, 11)), za=(2, 26), zc=(0, 0), zr=0,
               extra=[("poste", 100, 62, 72), elastico(70, 46, 28, 100, 62, 72), elastico(130, 46, 28, 100, 62, 72)]),
        frente(dy=0, codo=(30, 45), mano=(31, 22), piernas=((-9, 108, -11), (9, 108, 11)), za=(2, 4), zc=(0, 0), zr=0,
               extra=[("poste", 100, 62, 72), elastico(69, 22, 5, 100, 62, 72), elastico(131, 22, 5, 100, 62, 72)]),
    ],
    "tenis_pared": [
        P((76, 40), (74, 54), (70, 94), ((66, 76), (84, 84)), ((70, 74), (86, 72)), ((86, 112), (84, 138)), ((66, 114), (54, 138)),
          [linea(176, 12, 176, 140), balon(112, 76, 12, 4)]),
        P((78, 40), (76, 54), (70, 94), ((88, 72), (108, 66)), ((66, 74), (80, 84)), ((86, 112), (84, 138)), ((66, 114), (54, 138)),
          [linea(176, 12, 176, 140), balon(118, 62, 12, 4)]),
    ],
    "saque_mano": [
        P((88, 34), (84, 48), (80, 90), ((62, 50), (50, 30)), ((104, 56), (124, 56)), ((72, 114), (60, 138)), ((102, 110), (112, 138)),
          [balon(46, 24, 12)]),
        P((108, 34), (102, 48), (90, 90), ((118, 30), (140, 34)), ((86, 66), (74, 80)), ((76, 114), (60, 138)), ((114, 108), (118, 138)),
          [balon(172, 26, 12)]),
    ],
    "yt_boca_abajo": [
        P3((-45, 11, 0), (-30, 10, 0), (12, 9, 0), ((-45, 11, 19), (-61, 12, 30)), ((-45, 11, -19), (-61, 12, -30)),
           ((36, 7, 6), (60, 6, 8)), ((36, 7, -6), (60, 6, -8)), lado=(0, 0, 1), cara=(0, -1, 0)),
        P3((-45, 11, 0), (-30, 10, 0), (12, 9, 0), ((-29, 11, 25), (-29, 12, 45)), ((-29, 11, -25), (-29, 12, -45)),
           ((36, 7, 6), (60, 6, 8)), ((36, 7, -6), (60, 6, -8)), lado=(0, 0, 1), cara=(0, -1, 0)),
    ],
})

DIBUJOS["marcha"] = [
    P((100, 24), (100, 40), (100, 80), ((86, 60), (80, 78)), ((116, 58), (128, 48)), ((122, 86), (114, 114)), ((100, 108), (100, 138))),
    P((100, 24), (100, 40), (100, 80), ((116, 58), (128, 48)), ((86, 60), (80, 78)), ((100, 108), (100, 138)), ((122, 86), (114, 114))),
]


# ---------------------------------------------------------------- manos
# Muñeca y dedos no se entienden con el atleta 3D: se dibujan en plano, de cerca.
PIEL, PIEL_SOMBRA, AMARILLO, OSCURO = (206, 148, 112), (170, 112, 82), (255, 205, 0), (10, 12, 20)


def _lienzo():
    w, h = 1280, 960
    x, y = np.meshgrid(np.linspace(-1, 1, w), np.linspace(1, -1, h))
    foco = np.exp(-((x * 1.1) ** 2 + (y - 0.15) ** 2) * 1.6)
    img = np.array([0.055, 0.075, 0.12]) + foco[..., None] * np.array([0.10, 0.13, 0.20])
    return Image.fromarray((img * 255).astype(np.uint8))


def _palo(d, a, b, ancho, color):
    d.line([a, b], fill=color, width=ancho)
    for x, y in (a, b):
        d.ellipse((x - ancho / 2, y - ancho / 2, x + ancho / 2, y + ancho / 2), fill=color)


def _flecha(d, puntos):
    (x1, y1), (x0, y0) = puntos[-1], puntos[-2]
    u = np.array([x1 - x0, y1 - y0], dtype=float)
    u /= np.linalg.norm(u) or 1
    v = np.array([-u[1], u[0]])
    punta = [tuple(np.array([x1, y1]) + u * 34), tuple(np.array([x1, y1]) + v * 24), tuple(np.array([x1, y1]) - v * 24)]
    d.line(puntos, fill=OSCURO, width=24, joint="curve")
    d.polygon(punta, fill=AMARILLO, outline=OSCURO, width=4)
    d.line(puntos, fill=AMARILLO, width=13, joint="curve")


def _letra(t):
    try:
        return ImageFont.truetype("arialbd.ttf", t)
    except OSError:
        return ImageFont.load_default(t)


def _muneca(n, palma_arriba):
    img = _lienzo()
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((-40, 585, 735, 665), 24, fill=(153, 102, 52))          # mesa o muslo
    d.rectangle((60, 665, 130, 960), fill=(108, 115, 133))
    _palo(d, (130, 525), (700, 525), 116, PIEL)                                 # antebrazo
    _palo(d, (30, 500), (190, 520), 150, (158, 230, 26))                        # manga
    ang = np.radians(34 if n == 0 else -40)
    u = np.array([np.cos(ang), np.sin(ang)])
    abajo = np.array([-u[1], u[0]])                                             # perpendicular hacia abajo
    muneca = np.array([700, 525.0])
    fin = muneca + u * 190
    lado = -1 if palma_arriba else 1
    centro = fin + abajo * 62 * lado                                            # el peso va del lado de la palma
    _palo(d, tuple(muneca), tuple(fin), 100, PIEL)
    d.ellipse((*(centro - 72), *(centro + 72)), fill=(64, 191, 242), outline=OSCURO, width=5)
    for k in (-48, 0, 48):                                                      # dedos que rodean el peso
        a = fin + u * k
        b = centro + abajo * 62 * lado + u * k * 0.55
        _palo(d, tuple(a), tuple(b), 38, PIEL_SOMBRA)
        _palo(d, tuple(a), tuple(a + (b - a) * 0.55), 38, PIEL)
    _palo(d, tuple(muneca + u * 55), tuple(muneca + u * 165 + abajo * 46 * lado), 46, PIEL)  # pulgar
    if n == 0:
        arco = [tuple(muneca + 360 * np.array([np.cos(a), np.sin(a)])) for a in np.radians(np.linspace(30, -36, 30))]
        _flecha(d, arco)
    d.text((1240, 80), "PALMA ARRIBA" if palma_arriba else "PALMA ABAJO", fill=(255, 255, 255), font=_letra(54), anchor="rm")
    return img


def _dedos(n):
    img = _lienzo()
    d = ImageDraw.Draw(img)
    _palo(d, (640, 1010), (640, 760), 190, PIEL)
    d.rounded_rectangle((505, 560, 775, 830), 90, fill=PIEL)
    giros = (0, 0, 0, 0) if n == 0 else (-21, -7, 8, 24)
    puntos = []
    for x, largo, giro in zip((543, 608, 674, 737), (270, 315, 300, 235), giros):
        base = np.array([x, 610.0])
        u = np.array([np.sin(np.radians(giro)), -np.cos(np.radians(giro))])
        _palo(d, tuple(base), tuple(base + u * largo), 58, PIEL)
        puntos.append(tuple(base + u * largo * 0.66))
    base = np.array([535, 735.0])
    giro = -34 if n == 0 else -74
    u = np.array([np.sin(np.radians(giro)), -np.cos(np.radians(giro))])
    _palo(d, tuple(base), tuple(base + u * 230), 68, PIEL)
    puntos.insert(0, tuple(base + u * 160))
    _palo(d, puntos[0], puntos[1], 22, (242, 51, 97))                           # elástico
    for a, b in zip(puntos[1:], puntos[2:]):
        _palo(d, a, b, 22, (242, 51, 97))
    if n == 0:
        _flecha(d, [(850, 420), (905, 395), (965, 385)])
        _flecha(d, [(330, 500), (275, 525), (235, 575)])
    return img


MANOS = {
    "muneca_flexion": lambda n: _muneca(n, True),
    "muneca_extension": lambda n: _muneca(n, False),
    "dedos_elastico": _dedos,
}


def manos(nombres, destino):
    destino.mkdir(parents=True, exist_ok=True)
    for nombre in nombres:
        for n in (0, 1):
            img = MANOS[nombre](n)
            d = ImageDraw.Draw(img)
            d.ellipse((28, 28, 124, 124), fill=(198, 255, 61))
            d.text((76, 76), str(n + 1), fill=(10, 14, 23), font=_letra(66), anchor="mm")
            img.resize((640, 480), Image.LANCZOS).save(destino / f"{nombre}_{n}.jpg", quality=84, optimize=True)
        print(" ", nombre, flush=True)


def dibujos(ejercicios):
    usados = list(dict.fromkeys(e["dibujo"] for e in ejercicios.values() if "dibujo" in e))
    for nombre in [n for n in usados if n not in DIBUJOS and n not in MANOS]:
        print(f"  AVISO: no hay dibujo definido para '{nombre}'")
    manos([n for n in usados if n in MANOS], RAIZ / "img" / "dibujos")
    render3d.generar(DIBUJOS, [n for n in usados if n in DIBUJOS], RAIZ / "img" / "dibujos")


def iconos():
    destino = RAIZ / "icons"
    destino.mkdir(exist_ok=True)

    def icono(t, margen):
        k = t * 4
        im = Image.new("RGB", (k, k), "#0a0e17")
        d = ImageDraw.Draw(im)
        u = k * (1 - 2 * margen) / 100
        o = k * margen

        def pt(x, y):
            return (o + x * u, o + y * u)

        def trazo(puntos, color, ancho):
            d.line([pt(*p) for p in puntos], fill=color, width=int(ancho * u), joint="curve")
            r = ancho * u / 2
            for p in (puntos[0], puntos[-1]):
                x, y = pt(*p)
                d.ellipse((x - r, y - r, x + r, y + r), fill=color)

        trazo([(10, 88), (10, 14), (90, 14), (90, 88)], "#ffffff", 4)      # arco
        trazo([(36, 80), (44, 66), (52, 56), (62, 40), (72, 30)], "#c6ff3d", 8)  # arquero volando
        trazo([(52, 56), (60, 64), (56, 80)], "#c6ff3d", 7)
        x, y = pt(55, 36)
        d.ellipse((x - 7 * u, y - 7 * u, x + 7 * u, y + 7 * u), fill="#c6ff3d")
        x, y = pt(78, 25)
        d.ellipse((x - 7 * u, y - 7 * u, x + 7 * u, y + 7 * u), fill="#ffffff")  # balón
        return im.resize((t, t), Image.LANCZOS)

    icono(192, 0.04).save(destino / "icon-192.png")
    icono(512, 0.04).save(destino / "icon-512.png")
    icono(512, 0.14).save(destino / "icon-maskable-512.png")
    icono(180, 0.06).save(destino / "apple-touch-icon.png")


if __name__ == "__main__":
    ej = json.loads((RAIZ / "data" / "programa.json").read_text(encoding="utf-8"))["ejercicios"]
    fotos(ej)
    dibujos(ej)
    iconos()
    print("Recursos generados.")
