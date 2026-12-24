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
from PIL import Image, ImageDraw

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
    "sentadilla_cajon": [
        P((100, 22), (100, 38), (100, 80), ((118, 56), (132, 48)), ((112, 58), (132, 50)), ((106, 108), (108, 138)), ((112, 108), (116, 138)), [caja(52, 108, 34, 30)]),
        P((100, 48), (94, 62), (76, 104), ((116, 68), (138, 62)), ((110, 72), (138, 64)), ((112, 102), (108, 138)), ((118, 104), (116, 138)), [caja(52, 108, 34, 30)]),
    ],
    "talon_una": [
        P((100, 26), (100, 42), (100, 82), ((90, 66), (90, 88)), ((118, 56), (138, 56)), ((102, 108), (102, 134)), ((86, 106), (68, 112)), [caja(106, 134, 22, 6), linea(140, 30, 140, 140), peso(90, 92)]),
        P((100, 16), (100, 32), (100, 72), ((90, 56), (90, 78)), ((118, 48), (138, 52)), ((102, 98), (102, 124)), ((86, 96), (68, 102)), [caja(106, 134, 22, 6), linea(140, 30, 140, 140), peso(90, 82)]),
    ],
    "plancha_toque": [
        P((152, 74), (138, 84), (90, 96), ((138, 112), (140, 138)), ((130, 112), (128, 138)), ((60, 114), (30, 136)), ((66, 118), (38, 138))),
        P((152, 74), (138, 84), (90, 96), ((138, 112), (140, 138)), ((158, 108), (136, 88)), ((60, 114), (30, 136)), ((66, 118), (38, 138))),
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
        P((100, 14), (100, 30), (100, 70), ((110, 16), (118, 2)), ((106, 18), (112, 3)), ((102, 100), (102, 128)), ((108, 100), (110, 128))),
    ],
    "zancada_lateral": [
        de_pie(brazos=(((-8, 62), (-2, 70)), ((8, 62), (2, 70))), extra=[peso(100, 72, 8)]),
        P((124, 40), (122, 56), (114, 98), ((116, 78), (132, 84)), ((138, 76), (134, 86)), ((150, 108), (148, 138)), ((82, 118), (50, 138)), [peso(134, 88, 8)]),
    ],
    "talon_casa": [
        P((100, 26), (100, 42), (100, 82), ((118, 56), (138, 56)), ((90, 66), (90, 88)), ((102, 108), (102, 134)), ((86, 106), (68, 112)), [linea(140, 30, 140, 140)]),
        P((100, 16), (100, 32), (100, 72), ((118, 48), (138, 52)), ((90, 56), (90, 78)), ((102, 98), (102, 124)), ((86, 96), (68, 102)), [linea(140, 30, 140, 140)]),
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


def P3(cab, cue, cad, b1, b2, p1, p2, lado=(1, 0, 0), cara=(0, 0, 1), extra=(), pd1=None, pd2=None):
    """Postura en 3D: x a la derecha, y altura sobre el suelo, z hacia la cámara. b1/p1 son del lado "lado".
    pd1/pd2: hacia dónde apunta el pie cuando está apoyado."""
    return dict(cab=cab, cue=cue, cad=cad, b1=b1, b2=b2, p1=p1, p2=p2, lado=lado, cara=cara, extra=list(extra), pd1=pd1, pd2=pd2)


BANCO = [("banco", 16, 29, 0)]                      # bajo la rodilla; el pie sobresale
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

# plancha: la mano cercana cruza hasta el hombro contrario
_PLANCHA = dict(p1=((-38, 24, 7), (-68, 5, 10)), p2=((-38, 24, -7), (-68, 5, -10)), lado=(0, 0, 1), cara=(0.3, -1, 0))
DIBUJOS["plancha_toque"] = [
    P3((53, 61, 0), (38, 54, 0), (-10, 42, 0), ((38, 28, 11), (40, 3, 12)), ((38, 28, -11), (40, 3, -12)), **_PLANCHA),
    P3((53, 61, 0), (38, 54, 0), (-10, 42, 0), ((48, 39, 16), (37, 50, -7)), ((38, 28, -11), (40, 3, -12)), **_PLANCHA),
]


def _rodilla(brazos, extra):
    """Arrodillado sobre una rodilla, de frente a la cámara."""
    (codo, mano) = brazos
    return P3((0, 90, 0), (0, 73, 0), (0, 33, 0), (codo, mano), tuple((-x, y, z) for x, y, z in (codo, mano)),
              ((6, 34, 27), (7, 4, 28)), ((-6, 5, 1), (-7, 5, -27)), pd1=(0, 0, 1), extra=extra)


_HOMBRO = ((22, 51, 5), (18, 71, 8))
_ARRIBA = ((16, 89, 4), (11, 108, 2))
DIBUJOS["press_hombro"] = [
    _rodilla(_HOMBRO, [peso(118, 65), peso(82, 65)]),
    _rodilla(_ARRIBA, [peso(111, 28), peso(89, 28)]),
]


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
        _rodilla(_HOMBRO, [_bulto("bidon", 119, 64), _bulto("bidon", 81, 64)]),
        _rodilla(_ARRIBA, [_bulto("bidon", 112, 25), _bulto("bidon", 88, 25)]),
    ],
})

DIBUJOS["arranques"] = [
    P((92, 38), (86, 52), (72, 90), ((94, 76), (110, 76)), ((82, 80), (98, 84)), ((94, 110), (86, 138)), ((74, 112), (60, 138))),
    P((142, 38), (130, 50), (104, 82), ((114, 72), (98, 62)), ((148, 68), (156, 48)), ((138, 88), (128, 116)), ((86, 108), (56, 128))),
]

# ---------------------------------------------------------------- ejercicios con material, en 3D
def tubo(mat, a, b, r):
    return ("tubo", mat, a, b, r)


def rueda(centro, eje, r, medio=1.8):
    return ("rueda", centro, eje, r, medio)


def _de_pie3(b1, b2, extra=()):
    """De pie, mirando a la cámara."""
    return P3((0, 114, 0), (0, 98, 0), (0, 58, 0), b1, b2, ((6, 31, 1), (7, 4, 0)), ((-6, 31, 1), (-7, 4, 0)),
              pd1=(0.2, 0, 1), pd2=(-0.2, 0, 1), extra=extra)


def _simetricos(codo, mano):
    return (codo, mano), tuple((-x, y, z) for x, y, z in (codo, mano))


def _banda(mano):
    x, y, z = mano
    return tubo("elastico", (x, y, z), (-x, y, z), 1.1)


DIBUJOS["pasadas_elastico"] = [
    _de_pie3(*_simetricos((19, 75, 8), (27, 57, 14)), extra=[_banda((27, 57, 14))]),
    _de_pie3(*_simetricos((24, 105, -10), (36, 113, -25)), extra=[_banda((36, 113, -25))]),
]
DIBUJOS["separar_elastico"] = [
    _de_pie3(*_simetricos((13, 82, 18), (8, 84, 36)), extra=[_banda((8, 84, 36))]),
    _de_pie3(*_simetricos((29, 89, 4), (46, 88, 8)), extra=[_banda((46, 88, 8))]),
]


def _landmine(codo, mano):
    """Rodilla del lado que empuja en el suelo; la barra sale de una base delante y la mano la rodea."""
    base = np.array((74.0, 3.0, 6.0))
    hombro = np.array((-2.0, 69.0, 9.5))
    hacia = np.array(mano, dtype=float) - base
    hacia /= np.linalg.norm(hacia)
    largo = np.array((hacia[1], -hacia[0], 0.0))                     # los dedos cruzan la barra
    largo /= np.linalg.norm(largo)
    grueso = np.cross(largo, hacia)
    centro = np.array(mano, dtype=float) + largo * 3.6 + grueso * 2.2     # por aquí pasa la barra, dentro del puño
    u = centro - base
    u /= np.linalg.norm(u)
    punta = tuple(centro + u * 2.5)
    disco = tuple(centro - u * 11)
    p = P3((0, 90, 0), (-2, 73, 0), (-6, 33, 0), (codo, mano), ((4, 52, -15), (16, 40, -10)),
           ((-9, 5, 6), (-36, 5, 6)), ((22, 34, -7), (23, 4, -7)), lado=(0, 0, 1), cara=(1, 0, 0), pd2=(1, 0, 0),
           extra=[tubo("metal", tuple(base), punta, 1.7), rueda(disco, tuple(u), 9.5, 2.4),
                  tubo("disco", (74, 1, 2), (74, 1, 10), 3.5)])
    return dict(p, manos={1: (tuple(largo), tuple(u))}, puno=(1,))


DIBUJOS["press_landmine"] = [_landmine((-1, 51, 14), (13, 66, 9)), _landmine((15, 83, 11), (29, 98, 6))]


def _hexagonal(alto):
    """Barra hexagonal alrededor del cuerpo, con las asas a la altura «alto»."""
    y = alto - 12
    esquinas = [(-10, y, -15), (10, y, -15), (23, y, 0), (10, y, 15), (-10, y, 15), (-23, y, 0)]
    piezas = [tubo("metal", a, b, 1.3) for a, b in zip(esquinas, esquinas[1:] + esquinas[:1])]
    for z in (-15, 15):
        piezas += [tubo("disco", (-8, alto, z), (8, alto, z), 1.5),
                   tubo("metal", (-8, alto, z), (-8, y, z), 1.0), tubo("metal", (8, alto, z), (8, y, z), 1.0),
                   tubo("metal", (0, y, z), (0, y, z * 1.95), 1.5), rueda((0, y, z * 1.75), (0, 0, 1), 11.5)]
    return piezas


DIBUJOS["pm_hexagonal"] = [
    P3((25, 74, 0), (12, 62, 0), (-17, 40, 0), ((5, 43, 14), (0, 25, 15)), ((5, 43, -14), (0, 25, -15)),
       ((8, 30, 8), (0, 4, 9)), ((8, 30, -8), (0, 4, -9)), lado=(0, 0, 1), cara=(0.7, -0.7, 0), pd1=(1, 0, 0), pd2=(1, 0, 0),
       extra=_hexagonal(24)),
    P3((0, 114, 0), (0, 98, 0), (0, 58, 0), ((-1, 72, 13), (1, 52, 15)), ((-1, 72, -13), (1, 52, -15)),
       ((1, 31, 8), (0, 4, 9)), ((1, 31, -8), (0, 4, -9)), lado=(0, 0, 1), cara=(1, 0, 0), pd1=(1, 0, 0), pd2=(1, 0, 0),
       extra=_hexagonal(52)),
]


def _apoyo(cab, cue, cad, codo, mano):
    p = P3(cab, cue, cad, (codo, mano), ((-4, 25, -17), (-9, 3, -20)),
           ((-20, 6, 7), (-49, 5, 8)), ((-20, 6, -7), (-49, 5, -8)), lado=(0, 0, 1), cara=(0.8, -0.6, 0),
           extra=[("balon", 122, 129.5, 8.5, 9)])
    p["manos"] = {1: ((1, -0.35, 0.05), (0, 0, -1))}
    return p


DIBUJOS["apoyo_balon"] = [
    _apoyo((20, 56, 0), (5, 49, 0), (-23, 36, 0), (14, 33, 13), (20, 19, 9)),
    _apoyo((35, 55, 0), (20, 48, 0), (-14, 36, 0), (20, 33, 14), (21, 19, 9)),
]


def _botes(lado_balon, mano1, codo1, mano2, codo2):
    """De rodillas; el balón pasa de una mano a la otra con un bote."""
    p = P3((0, 87, 9), (0, 71, 6), (0, 32, 0), (codo1, mano1), (codo2, mano2),
           ((10, 5, 7), (11, 5, -21)), ((-10, 5, 7), (-11, 5, -21)), cara=(0, -0.15, 1),
           extra=[("balon", 100 + 17 * lado_balon, 118, 8, 27)])
    p["manos"] = {s: ((0, -0.35, 1), (-s, 0, 0)) for s in (1, -1)}
    return p


DIBUJOS["botes_balon"] = [
    _botes(1, (18, 31, 24), (21, 49, 12), (-20, 34, 22), (-21, 51, 11)),
    _botes(-1, (20, 34, 22), (21, 51, 11), (-18, 31, 24), (-21, 49, 12)),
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
    return dict(P((100, 68), (100, 82), (100, 112), ((84, 106), (96, 124)), ((116, 106), (104, 124)),
                  ((74, 114), (84, 138)), ((126, 114), (116, 138)), extra), za=(18, 25), zc=(14, 24), zr=14)


# Dedos y pulgar de cada mano; «s» es 1 para la mano de la izquierda del dibujo.
W = {s: ((-0.28 * s, 1, 0.12), (s, 0.1, 0)) for s in (1, -1)}           # W: pulgares casi juntos, índices abiertos
PECHO = {s: ((0, 0.35, 1), (-s, 0, 0)) for s in (1, -1)}                # palmas arriba, meñiques juntos
RASO = {s: ((0, -1, 0.3), (-s, 0, 0)) for s in (1, -1)}                 # dedos abajo, meñiques juntos
ABRAZO = {s: ((0.12 * s, 1, -0.3), (-s, 0, 0)) for s in (1, -1)}         # manos por delante, balón contra el pecho


def con_manos(pose, manos):
    return dict(pose, manos=manos)


DIBUJOS.update({
    "paso_lateral": [
        frente(x=76),
        frente(x=118, piernas=((-28, 112, -38), (20, 108, 20))),
    ],
    "blocaje_w": [
        frente(dy=8, extra=[balon(100, 56, 66)]),
        dict(con_manos(frente(dy=8, codo=(21, 42), mano=(8.6, 28), za=(14, 24), extra=[balon(100, 27, 33)]), W), abrir=True),
    ],
    "blocaje_pecho": [
        con_manos(frente(dy=8, codo=(11, 74), mano=(4.6, 66), za=(13, 29), extra=[balon(100, 60, 66)]), PECHO),
        con_manos(frente(dy=8, codo=(10, 73), mano=(4.6, 58), za=(12, 23), extra=[balon(100, 61, 16)]), ABRAZO),
    ],
    "blocaje_raso": [
        frente(extra=[balon(100, 130, 72)]),
        con_manos(agachado([balon(100, 126, 33)]), RASO),
    ],
    "pasos_blocaje": [
        frente(x=70, extra=[balon(132, 62, 70)]),
        con_manos(frente(x=126, dy=10, codo=(10, 75), mano=(4.6, 60), za=(12, 23), extra=[balon(126, 63, 16)]), ABRAZO),
    ],
    "rot_externa_elastico": [
        frente(dy=0, codo=(15, 68), mano=(5, 70), piernas=((-9, 108, -11), (9, 108, 11)), za=(1, 24), zc=(0, 0), zr=0,
               extra=[elastico(95, 70, 25, 105, 70, 25)]),
        frente(dy=0, codo=(15, 68), mano=(34, 70), piernas=((-9, 108, -11), (9, 108, 11)), za=(1, 15), zc=(0, 0), zr=0,
               extra=[elastico(66, 70, 16, 134, 70, 16)]),
    ],
    "rot_externa_90": [
        frente(dy=0, codo=(30, 45), mano=(30, 46), piernas=((-9, 108, -11), (9, 108, 11)), za=(2, 26), zc=(0, 0), zr=0,
               extra=[("poste", 100, 52, 72), elastico(70, 46, 28, 100, 52, 72), elastico(130, 46, 28, 100, 52, 72)]),
        frente(dy=0, codo=(30, 45), mano=(31, 22), piernas=((-9, 108, -11), (9, 108, 11)), za=(2, 4), zc=(0, 0), zr=0,
               extra=[("poste", 100, 52, 72), elastico(69, 22, 5, 100, 52, 72), elastico(131, 22, 5, 100, 52, 72)]),
    ],
    "tenis_pared": [
        P((76, 40), (74, 54), (70, 94), ((66, 76), (84, 84)), ((70, 74), (86, 72)), ((86, 112), (84, 138)), ((66, 114), (54, 138)),
          [linea(176, 12, 176, 140), balon(112, 76, 12, 4)]),
        P((78, 40), (76, 54), (70, 94), ((88, 72), (108, 66)), ((66, 74), (80, 84)), ((86, 112), (84, 138)), ((66, 114), (54, 138)),
          [linea(176, 12, 176, 140), balon(118, 62, 12, 4)]),
    ],
    "yt_boca_abajo": [
        P3((-45, 11, 0), (-30, 10, 0), (12, 9, 0), ((-45, 11, 19), (-61, 12, 30)), ((-45, 11, -19), (-61, 12, -30)),
           ((36, 7, 6), (60, 6, 8)), ((36, 7, -6), (60, 6, -8)), lado=(0, 0, 1), cara=(0, -1, 0)),
        P3((-45, 11, 0), (-30, 10, 0), (12, 9, 0), ((-29, 11, 25), (-29, 12, 45)), ((-29, 11, -25), (-29, 12, -45)),
           ((36, 7, 6), (60, 6, 8)), ((36, 7, -6), (60, 6, -8)), lado=(0, 0, 1), cara=(0, -1, 0)),
    ],
})

# de frente: el paso es hacia el lado, no hacia delante
def _lateral(cab, cue, cad, b1, b2, p1, p2, extra=(), pd2=(-0.15, 0, 1)):
    return P3(cab, cue, cad, b1, b2, p1, p2, pd1=(0.15, 0, 1), pd2=pd2, extra=extra)


DIBUJOS["zancada_lat_casa"] = [
    _lateral((-20, 114, 0), (-20, 98, 0), (-20, 58, 0), ((-6, 78, 10), (-17, 80, 16)), ((-34, 78, 10), (-23, 80, 16)),
             ((-13, 31, 1), (-13, 4, 0)), ((-27, 31, 1), (-27, 4, 0))),
    _lateral((20, 90, 9), (20, 75, 5), (20, 38, -6), ((35, 58, 13), (23, 60, 23)), ((5, 58, 13), (17, 60, 23)),
             ((42, 32, 14), (36, 4, 2)), ((-6, 21, -3), (-27, 4, 0))),
]

_POSTE = [("tubo", "metal", (0, 0, 24), (0, 86, 24), 1.7)]
DIBUJOS["cosaca"] = [
    _lateral((0, 106, 1), (0, 90, 0), (0, 50, 0), ((14, 70, 10), (2, 74, 23)), ((-14, 70, 10), (-2, 74, 23)),
             ((19, 27, 1), (34, 4, 0)), ((-19, 27, 1), (-34, 4, 0)), extra=_POSTE),
    _lateral((11, 83, 6), (12, 68, 2), (20, 30, -10), ((25, 50, 13), (3, 60, 23)), ((-9, 52, 11), (-3, 66, 23)),
             ((41, 28, 10), (34, 4, 0)), ((-10, 18, -4), (-34, 4, 0)), extra=_POSTE, pd2=(0, 0.8, 0.6)),
]

# en pica: solo las manos tocan el suelo, también abajo
_PICA = dict(p1=((-25, 37, 5.5), (-44, 3, 6)), p2=((-25, 37, -5.5), (-44, 3, -6)), lado=(0, 0, 1), pd1=(1, 0, 0), pd2=(1, 0, 0))
DIBUJOS["flexion_pica"] = [
    P3((29, 25, 0), (21, 36, 0), (-6, 70, 0), ((31, 21, 12), (44, 2, 12)), ((31, 21, -12), (44, 2, -12)),
       cara=(-0.78, -0.62, 0), **_PICA),
    P3((61, 23, 0), (48, 31, 0), (12, 57, 0), ((36, 18, 20), (44, 2, 12)), ((36, 18, -20), (44, 2, -12)),
       cara=(-0.6, -0.8, 0), **_PICA),
]

# saque por encima del hombro con el brazo estirado; el pie contrario va delante
_SAQUE = dict(lado=(0, 0, 1), cara=(1, 0, 0), pd1=(1, 0, 0), pd2=(1, 0, 0))
DIBUJOS["saque_mano"] = [
    dict(P3((-12, 104, 0), (-16, 90, 0), (-20, 48, 0), ((-37, 86, 12), (-58, 89, 13)), ((5, 86, -12), (26, 87, -12)),
            ((-29, 25, 7), (-41, 4, 8)), ((3, 28, -6), (12, 4, -7)), extra=[balon(36, 41, 13, 8)], **_SAQUE),
         manos={1: ((-1, 0.15, 0), (0, 0, 1))}),
    P3((9, 103, 0), (3, 90, 0), (-9, 48, 0), ((13, 106, 12), (24, 124, 11)), ((-6, 67, -13), (-3, 46, -12)),
       ((-23, 25, 7), (-40, 7, 8)), ((15, 28, -6), (17, 4, -7)), extra=[balon(178, 8, 11, 8)], **_SAQUE),
]


def _deslizar(codo, mano):
    """Espalda, codos y dorso de las manos contra la pared."""
    p = _de_pie3(*_simetricos(codo, mano), extra=[("bloque", "pared", (0, 68, -11.5), (44, 68, 3))])
    return dict(p, manos={s: ((0, 1, 0), (-s, 0, 0)) for s in (1, -1)})


DIBUJOS["deslizamiento_pared"] = [_deslizar((27, 83, -5), (28, 104, -5)), _deslizar((21, 108, -5), (27, 128, -5))]

# de lado a la pared (a la derecha): carga en la cadera de atrás, gira y suelta
DIBUJOS["lanz_rotacional"] = [
    P3((-3, 110, 0), (-3, 94, 0), (-4, 54, 0), ((-5, 70, 17), (-22, 55, 16)), ((-23, 72, -9), (-30, 56, -1)),
       ((15, 29, 3), (21, 4, 1)), ((-16, 28, 4), (-21, 4, 1)), lado=(0.8, 0, 0.6), cara=(-0.6, 0, 0.8),
       pd1=(0.1, 0, 1), pd2=(-0.2, 0, 1), extra=[peso(74, 83, 9) + (8,), linea(172, 8, 172, 140)]),
    P3((5, 110, 2), (3, 95, 0), (0, 56, 0), ((22, 78, -7), (40, 75, 0)), ((13, 77, 15), (33, 73, 15)),
       ((13, 30, -1), (20, 4, 0)), ((-11, 29, 7), (-20, 7, 2)), lado=(0.66, 0, -0.75), cara=(0.75, 0, 0.66),
       pd1=(0.7, 0, 0.7), pd2=(1, 0, 0.2), extra=[peso(150, 63, 9) + (7,), linea(172, 8, 172, 140)]),
]

# de puntillas: dónde apoya la punta de cada pie
DIBUJOS["talon_una"][1]["punta"] = {1: (111, 134)}
DIBUJOS["talon_casa"][1]["punta"] = {1: (111, 137.5)}
DIBUJOS["puntas"][1]["punta"] = {1: (111, 137.5), -1: (119, 137.5)}


def _paso(adelante):
    """Camina con un bidón en cada mano: «adelante» es 1 o -1 según la pierna que va al frente."""
    pies = {s: (((s * 7, 31, 9), (s * 8, 4, 16)) if s == adelante else ((s * 7, 30, -4), (s * 8, 7, -15))) for s in (1, -1)}
    return P3((0, 112, 0), (0, 96, 0), (0, 56, 0), ((15, 72, 0), (18, 50, 1)), ((-15, 72, 0), (-18, 50, 1)),
              pies[1], pies[-1], pd1=(0, 0, 1), pd2=(0, 0, 1), extra=[_bulto("bidon", 119, 98), _bulto("bidon", 81, 98)])


DIBUJOS["paseo_bidones"] = [_paso(1), _paso(-1)]

DIBUJOS["marcha"] = [
    P((100, 24), (100, 40), (100, 80), ((86, 60), (80, 78)), ((116, 58), (128, 48)), ((122, 86), (114, 114)), ((100, 108), (100, 138))),
    P((100, 24), (100, 40), (100, 80), ((116, 58), (128, 48)), ((86, 60), (80, 78)), ((100, 108), (100, 138)), ((122, 86), (114, 114))),
]


def dibujos(ejercicios):
    usados = list(dict.fromkeys(e["dibujo"] for e in ejercicios.values() if "dibujo" in e))
    conocidos = [n for n in usados if n in DIBUJOS or n in render3d.PRIMEROS_PLANOS]
    for nombre in [n for n in usados if n not in conocidos]:
        print(f"  AVISO: no hay dibujo definido para '{nombre}'")
    render3d.generar(DIBUJOS, conocidos, RAIZ / "img" / "dibujos")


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
