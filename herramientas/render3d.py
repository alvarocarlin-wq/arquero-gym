"""Renderiza las ilustraciones como un atleta 3D con luz y sombra (requiere numpy y Pillow).

Las posturas están en DIBUJOS (generar_recursos.py), en un plano de 200 x 150.
Aquí se les da volumen y profundidad y se trazan rayos para obtener cada imagen.

El cuerpo se arma por grupos (tronco, cabeza, cada brazo, mano y pierna). Dentro de un grupo
las piezas se funden entre sí, así no se ven uniones; entre grupos quedan separadas.
"""
import os
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ANCHO, ALTO = 1000, 750          # se reduce a 800 x 600 al guardar
SUELO = 138.0
# Posturas vistas de frente; el resto se ve de perfil.
FRONTALES = {"jumping_jacks", "sosten", "paso_lateral",
             "blocaje_w", "blocaje_pecho", "blocaje_raso", "pasos_blocaje", "rot_externa_elastico", "rot_externa_90"}
# Trabajo de arquero: guantes y camiseta de manga larga.
GUANTES = {"blocaje_w", "blocaje_pecho", "blocaje_raso", "pasos_blocaje", "saque_mano", "paso_lateral", "arranques",
           "botes_balon", "apoyo_balon"}
MIRA_IZQUIERDA = set()
# Cámara (giro en grados, altura): desde arriba en los ejercicios de suelo que de lado no se entienden.
CAMARAS = {
    "deslizamiento_pared": (30, 100), "lanz_rotacional": (-20, 110), "saque_mano": (-12, 90), "cadera_9090": (8, 390), "zancada_lat_casa": (16, 130), "cosaca": (16, 150), "marcha": (-58, 90), "libro_abierto": (0, 430), "aduccion": (10, 140),
    "copenhague": (22, 150), "balanceo_aductor": (74, 170), "rot_toracica": (28, 150), "bird_dog": (-30, 170),
    "plancha_toque": (50, 175), "paso_lateral": (30, 120), "blocaje_w": (38, 110), "blocaje_pecho": (42, 120),
    "blocaje_raso": (42, 150), "pasos_blocaje": (30, 120), "rot_externa_elastico": (24, 210), "rot_externa_90": (40, 110),
    "yt_boca_abajo": (0, 430), "press_hombro": (38, 100), "press_bidones": (38, 100),
    "press_landmine": (20, 110), "pm_hexagonal": (26, 140), "apoyo_balon": (66, 190), "botes_balon": (20, 170),
    "pasadas_elastico": (48, 120), "separar_elastico": (34, 170),
    "paseo_bidones": (40, 120),
}
# Flechas propias cuando el movimiento no es el de una articulación: inicio, control y fin.
FLECHAS = {"botes_balon": [((17, 20, 27), (0, -17, 30), (-17, 20, 27))],
           "saque_mano": [((-56, 101, 14), (-22, 158, 14), (16, 132, 12))],
           "apoyo_balon": []}              # se aguanta: sin flecha
# Ejercicios con un recuadro del agarre visto desde atrás.
# altura de la cámara y ancho de lo que se encuadra
AGARRE = {"blocaje_w": (20, 33), "blocaje_raso": (150, 31)}
# Colchoneta bajo los ejercicios de suelo: centro (x, z) y medio tamaño.
COLCHONETA = {
    "cadera_9090": (0, 2, 48, 40), "libro_abierto": (-4, 0, 60, 50), "aduccion": (8, 6, 74, 26),
    "copenhague": (6, 4, 68, 22), "balanceo_aductor": (10, 10, 62, 50), "rot_toracica": (-8, 0, 58, 22),
    "bird_dog": (8, 0, 86, 22), "plancha_toque": (-4, 0, 82, 22), "yt_boca_abajo": (2, 0, 72, 48),
    "apoyo_balon": (-14, 0, 52, 22), "botes_balon": (0, -2, 34, 34),
}

COLOR = {
    "piel": (0.80, 0.56, 0.42), "labios": (0.60, 0.30, 0.27), "ojo": (0.07, 0.05, 0.05), "pelo": (0.12, 0.08, 0.055),
    "camiseta": (0.60, 0.88, 0.09), "ribete": (0.05, 0.09, 0.15), "short": (0.07, 0.09, 0.15), "short2": (0.09, 0.30, 0.66),
    "media": (0.92, 0.93, 0.96), "banda": (0.60, 0.88, 0.09), "zapato": (0.95, 0.32, 0.15), "suela": (0.93, 0.93, 0.95),
    "guante": (0.93, 0.95, 0.98), "guante2": (0.96, 0.36, 0.13),
    "colchoneta": (0.20, 0.22, 0.32), "metal": (0.46, 0.49, 0.56), "disco": (0.06, 0.06, 0.08), "cajon": (0.60, 0.40, 0.20),
    "balon": (0.94, 0.95, 0.97), "tenis": (0.80, 0.93, 0.13), "medicinal": (0.72, 0.15, 0.13),
    "pared": (0.34, 0.38, 0.50), "mochila": (0.80, 0.15, 0.31), "bidon": (0.24, 0.73, 0.94), "elastico": (0.95, 0.20, 0.38), "cono": (0.98, 0.55, 0.05),
}
MATERIALES = list(COLOR)
INDICE = {k: i for i, k in enumerate(MATERIALES)}
BRILLO = {"metal": 0.6, "disco": 0.35, "balon": 0.35, "zapato": 0.3, "bidon": 0.45, "guante": 0.25}
# Cuánto se funden las piezas de cada grupo.
FUSION = {"tronco": 3.2, "cabeza": 1.3, "pelo": 0.6, "brazo": 1.8, "mano": 0.7, "pierna": 2.2, "suelto": 0.0}


def v3(*q):
    return np.array(q, dtype=np.float32)


def normalizar(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


# ---------------------------------------------------------------- distancias
def capsula(p, a, b, r1, r2):
    """Distancia a un segmento cuyo radio va de r1 a r2."""
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(float(ab @ ab), 1e-6), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (r1 + (r2 - r1) * t)


def elipsoide(p, centro, ejes, radios):
    """«ejes» tiene en cada fila un eje propio; «radios», el medio tamaño en cada uno."""
    q = (p - centro) @ ejes.T
    k0 = np.linalg.norm(q / radios, axis=1)
    k1 = np.linalg.norm(q / (radios * radios), axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def cilindro(p, centro, eje, radio, medio, r):
    d = p - centro
    largo = d @ eje
    radial = np.linalg.norm(d - largo[:, None] * eje, axis=1)
    q = np.stack([radial - radio + r, np.abs(largo) - medio + r], axis=1)
    return np.minimum(q.max(axis=1), 0) + np.linalg.norm(np.maximum(q, 0), axis=1) - r


def caja(p, centro, medio, r=2.0):
    q = np.abs(p - centro) - (medio - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r


SDF = {"c": capsula, "e": elipsoide, "y": cilindro, "b": caja}


def extremos(tipo, d):
    """Puntos que encierran una pieza, para encuadrar y para descartar rayos."""
    if tipo == "c":
        return [q + np.eye(3, dtype=np.float32)[k] * r * s for q, r in ((d[0], d[2]), (d[1], d[3])) for k in range(3) for s in (-1, 1)]
    if tipo == "e":
        centro, ejes, radios = d
        medio = np.sqrt(((ejes * radios[:, None]) ** 2).sum(axis=0))
    elif tipo == "y":
        centro, medio = d[0], np.full(3, max(d[2], d[3]), dtype=np.float32)
    else:
        centro, medio = d[0], d[1]
    return [centro + medio * v3(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]


class Escena:
    """Piezas agrupadas, cada grupo con su esfera envolvente."""

    def __init__(self):
        self.grupos = {}
        self.balones = []

    def pon(self, grupo, tipo, mat, *datos):
        self.grupos.setdefault(grupo, []).append((tipo, INDICE[mat], datos))

    def cerrar(self):
        self.lista = []
        for nombre, piezas in self.grupos.items():
            clase = nombre.split(":")[0]
            pts = np.array([q for tipo, _, d in piezas for q in extremos(tipo, d)], dtype=np.float32)
            centro = (pts.max(0) + pts.min(0)) / 2
            radio = float(np.linalg.norm(pts - centro, axis=1).max())
            self.lista.append((FUSION.get(clase, 0.0), centro.astype(np.float32), radio, piezas))
        self.lista.sort(key=lambda g: -g[2])
        return self

    def puntos(self):
        return np.array([q for piezas in self.grupos.values() for tipo, _, d in piezas for q in extremos(tipo, d)], dtype=np.float32)


def distancias(p, escena):
    d = np.full(len(p), 1e9, dtype=np.float32)
    m = np.zeros(len(p), dtype=np.int16)
    for k, centro, radio, piezas in escena.lista:
        idx = np.nonzero(np.linalg.norm(p - centro, axis=1) - radio < d + 0.05)[0]
        if not len(idx):
            continue
        q = p[idx]
        junto = crudo = mat = None
        for tipo, mi, datos in piezas:
            di = SDF[tipo](q, *datos).astype(np.float32)
            if junto is None:
                junto, crudo, mat = di, di.copy(), np.full(len(q), mi, dtype=np.int16)
                continue
            mejor = di < crudo
            crudo = np.where(mejor, di, crudo)
            mat[mejor] = mi
            if k:
                h = np.clip(0.5 + 0.5 * (di - junto) / k, 0, 1)
                junto = di + (junto - di) * h - k * h * (1 - h)
            else:
                junto = np.minimum(junto, di)
        mejor = junto < d[idx]
        d[idx[mejor]] = junto[mejor]
        m[idx[mejor]] = mat[mejor]
    return d, m


# ---------------------------------------------------------------- postura
def punto(xy, z):
    return v3(xy[0] - 100.0, SUELO - xy[1], z)


def articulaciones(nombre, pose):
    """Devuelve las articulaciones en 3D. Las posturas planas reciben aquí su profundidad."""
    if "lado" in pose:                                  # postura definida directamente en 3D
        cue, cad = v3(*pose["cue"]), v3(*pose["cad"])
        lado, cara = normalizar(v3(*pose["lado"])), normalizar(v3(*pose["cara"]))
        pies = {s: (normalizar(v3(*pose[k])) if pose.get(k) else None) for s, k in ((1, "pd1"), (-1, "pd2"))}
        return dict(cue=cue, cad=cad, cab=v3(*pose["cab"]), eje=normalizar(cue - cad), lado=lado, cara=cara, ancho=(9.5, 5.0),
                    b={1: [v3(*q) for q in pose["b1"]], -1: [v3(*q) for q in pose["b2"]]},
                    p={1: [v3(*q) for q in pose["p1"]], -1: [v3(*q) for q in pose["p2"]]},
                    pie=pies, manos=pose.get("manos", {}), punta={}, abrir=pose.get("abrir", False), puno=pose.get("puno", ()))
    frontal = nombre in FRONTALES
    z = 0.0 if frontal else 8.0
    cue, cad, cab = punto(pose["cue"], 0), punto(pose["cad"], 0), punto(pose["cab"], 0)
    frente = -1.0 if nombre in MIRA_IZQUIERDA else 1.0
    eje = normalizar(cue - cad)
    # De frente, b1 y p1 se dibujan a la izquierda de la imagen: su hombro y su cadera van de ese mismo lado.
    lado = v3(-eje[1], eje[0], 0.0) if frontal else v3(0, 0, 1.0)
    # La cara queda perpendicular al tronco: boca abajo mira al suelo y tumbado mira arriba.
    cara = v3(0, 0, 1.0) if frontal else normalizar(np.cross(eje, lado).astype(np.float32)) * frente
    # Profundidad opcional de las posturas de frente, para que las manos queden delante del cuerpo.
    za = pose.get("za", (0.0, 0.0))             # codos y manos
    zc = pose.get("zc", (0.0, 0.0))             # cuello y cabeza
    zr = (pose.get("zr", 0.0), 0.0)             # rodillas
    cue[2], cab[2] = zc
    return dict(cue=cue, cad=cad, cab=cab, eje=eje, lado=lado, cara=cara,
                ancho=(10.5, 5.5) if frontal else (8.5, 4.5),
                b={s: [punto(q, s * z * 1.2 + za[i]) for i, q in enumerate(pose[k])] for s, k in ((1, "b1"), (-1, "b2"))},
                p={s: [punto(q, s * z * 0.8 + zr[i]) for i, q in enumerate(pose[k])] for s, k in ((1, "p1"), (-1, "p2"))},
                pie={s: (v3(0, 0, 1.0) if frontal else v3(frente, 0, 0)) for s in (1, -1)}, manos=pose.get("manos", {}),
                punta={s: punto(q, s * z * 0.8) for s, q in pose.get("punta", {}).items()},
                abrir=pose.get("abrir", False), puno=pose.get("puno", ()))


def marco(eje, frente_aprox, lado_aprox):
    """Tres ejes perpendiculares: ancho, largo y frente."""
    eje = normalizar(eje)
    cara = frente_aprox - eje * float(frente_aprox @ eje)
    if np.linalg.norm(cara) < 0.2:
        cara = np.cross(eje, lado_aprox).astype(np.float32)
    cara = normalizar(cara)
    lado = normalizar(np.cross(eje, cara).astype(np.float32))
    if float(lado @ lado_aprox) < 0:
        lado = -lado
    return np.stack([lado, eje, cara]).astype(np.float32)


def cabeza(esc, j):
    cue = j["cue"]
    cab = (cue + (j["cab"] - cue) * 0.86).astype(np.float32)         # cuello algo más corto
    M = marco(cab - cue if np.linalg.norm(cab - cue) > 1 else j["eje"], j["cara"], j["lado"])
    lado, eje, cara = M

    def q(x, y, z):
        return (cab + lado * x + eje * y + cara * z).astype(np.float32)

    esc.pon("cabeza", "c", "piel", (cue - j["eje"] * 1.0).astype(np.float32), q(0, -4.5, -0.3), 4.7, 4.2)
    esc.pon("cabeza", "e", "piel", q(0, 0.3, 0), M, v3(6.4, 7.8, 7.0))
    esc.pon("cabeza", "e", "piel", q(0, -3.4, 1.4), M, v3(4.9, 3.7, 4.8))
    esc.pon("cabeza", "c", "piel", q(0, 0.7, 6.5), q(0, -1.2, 7.8), 0.8, 1.15)
    for s in (-1, 1):
        esc.pon("cabeza", "e", "piel", q(s * 6.4, -0.2, -0.3), M, v3(1.0, 2.1, 1.5))
        esc.pon("suelto:ojo%d" % s, "c", "ojo", q(s * 2.4, 0.9, 6.3), q(s * 2.4, 0.9, 6.35), 0.78, 0.78)
        esc.pon("suelto:ceja%d" % s, "c", "pelo", q(s * 1.4, 2.6, 6.45), q(s * 3.5, 2.5, 5.8), 0.4, 0.35)
    esc.pon("suelto:boca", "c", "labios", q(-1.5, -3.6, 6.0), q(1.5, -3.6, 6.0), 0.55, 0.55)
    esc.pon("pelo", "e", "pelo", q(0, 1.7, -1.1), M, v3(6.95, 7.35, 7.45))


def mano(esc, j, s, codo, m, guantes):
    largo = normalizar(m - codo) if np.linalg.norm(m - codo) > 0.5 else -j["eje"]
    if m[1] < 5 and codo[1] - m[1] > 4:                  # apoyada en el suelo: la palma queda plana
        h = v3(j["eje"][0], 0, j["eje"][2])
        if np.linalg.norm(h) < 0.45:
            h = v3(m[0] - j["cad"][0], 0, m[2] - j["cad"][2])
        largo = normalizar(h)
        m = v3(m[0], 3.2, m[2])
    ancho = np.cross(largo, j["cara"]).astype(np.float32)
    if np.linalg.norm(ancho) < 0.2:
        ancho = np.cross(largo, j["lado"]).astype(np.float32)
    ancho = normalizar(ancho)
    if float(ancho @ (j["cad"] - m)) < 0:      # el pulgar queda hacia el cuerpo
        ancho = -ancho
    if s in j["manos"]:
        largo, ancho = (normalizar(v3(*q)) for q in j["manos"][s])
        ancho = normalizar(ancho - largo * float(ancho @ largo))
    grueso = normalizar(np.cross(largo, ancho).astype(np.float32))
    M = np.stack([ancho, largo, grueso]).astype(np.float32)
    g = f"mano:{s}"
    k = 1.32 if guantes else 1.0
    mat = "guante" if guantes else "piel"

    def q(x, y, z=0.0):
        return (m + ancho * x + largo * y + grueso * z).astype(np.float32)

    esc.pon(g, "e", mat, q(0, 2.6 * k), M, v3(2.6 * k, 3.2 * k, 1.45 * k))
    cerrada = s in j["puno"]
    abre = 2.1 if j["abrir"] else 1.12
    for i, x in enumerate((-1.75, -0.6, 0.6, 1.75)):
        punta = (6.7, 7.4, 7.3, 6.5)[i] * (1.08 if guantes else 1.0)
        if cerrada:                                      # dedos enrollados alrededor del agarre
            esc.pon(g, "c", mat, q(x * k, 4.0 * k), q(x * k, 5.6 * k, 2.8 * k), 0.85 * k, 0.8 * k)
            esc.pon(g, "c", mat, q(x * k, 5.6 * k, 2.8 * k), q(x * k, 3.0 * k, 4.2 * k), 0.8 * k, 0.7 * k)
        else:
            esc.pon(g, "c", mat, q(x * k, 4.0 * k), q(x * k * abre, punta * k, 0.5), 0.82 * k, 0.68 * k)
    pulgar = (3.0, 3.4, 3.0) if cerrada else (5.6, 2.1, 0.4) if j["abrir"] else (3.7, 4.2, 0.4)
    esc.pon(g, "c", mat, q(1.9 * k, 1.4 * k), q(*(c * k for c in pulgar)), 1.1 * k, 0.8 * k)
    if guantes:
        esc.pon("suelto:correa%d" % s, "c", "guante2", q(0, -1.0), q(0, 0.7), 2.95, 2.95)


def cuerpo(esc, nombre, pose):
    j = articulaciones(nombre, pose)
    cue, cad, eje, lado, cara = (j[k] for k in ("cue", "cad", "eje", "lado", "cara"))
    largo = float(np.linalg.norm(cue - cad)) or 1.0
    a_h, a_c = j["ancho"]
    T = marco(eje, cara, lado)
    guantes = nombre in GUANTES

    def hombro(s):
        return (cue - eje * 4.2 + lado * s * a_h).astype(np.float32)

    def pelvis(s):
        return (cad + lado * s * a_c).astype(np.float32)

    def t(alto, frente=0.0):
        return (cad + eje * alto + cara * frente).astype(np.float32)

    # tronco: pecho ancho, cintura más estrecha y cadera
    esc.pon("tronco", "e", "camiseta", t(largo * 0.69, 0.5), T, v3(a_h * 1.08, largo * 0.33, 7.2))
    esc.pon("tronco", "e", "camiseta", t(largo * 0.38), T, v3(a_h * 0.80, largo * 0.31, 5.9))
    esc.pon("tronco", "e", "short", t(2.0, -0.3), T, v3(a_c + 4.4, 7.4, 6.7))
    esc.pon("tronco", "c", "camiseta", hombro(-0.72), hombro(0.72), 4.4, 4.4)
    for s in (-1, 1):
        esc.pon("tronco", "c", "camiseta", t(largo - 0.5, -0.8), (hombro(s * 0.62) + eje * 0.8).astype(np.float32), 3.9, 3.3)
    esc.pon("suelto:cuello", "c", "ribete", t(largo - 0.4, 0.2), t(largo + 0.7, 0.2), 4.45, 4.35)
    cabeza(esc, j)

    def entre(a, b, f):
        return (a + (b - a) * f).astype(np.float32)

    for s in (1, -1):
        codo, m = j["b"][s]
        h = hombro(s)
        g = f"brazo:{s}"
        esc.pon(g, "e", "camiseta", entre(h, codo, 0.07), T, v3(4.6, 5.0, 4.6))
        esc.pon(g, "c", "piel", h, codo, 4.25, 3.25)
        esc.pon(g, "c", "piel", codo, entre(codo, m, 0.35), 3.25, 3.3)
        esc.pon(g, "c", "piel", entre(codo, m, 0.35), m, 3.3, 2.0)
        if guantes:
            esc.pon(g, "c", "camiseta", h, codo, 4.7, 3.75)
            esc.pon(g, "c", "camiseta", codo, entre(codo, m, 0.35), 3.75, 3.75)
            esc.pon(g, "c", "camiseta", entre(codo, m, 0.35), entre(codo, m, 0.86), 3.75, 2.75)
            esc.pon("suelto:puno%d" % s, "c", "ribete", entre(codo, m, 0.83), entre(codo, m, 0.9), 2.95, 2.9)
        else:
            esc.pon(g, "c", "camiseta", h, entre(h, codo, 0.55), 4.75, 4.25)
            esc.pon("suelto:manga%d" % s, "c", "ribete", entre(h, codo, 0.53), entre(h, codo, 0.59), 4.35, 4.3)
        mano(esc, j, s, codo, m, guantes)

        rodilla, pie = j["p"][s]
        c = pelvis(s)
        g = f"pierna:{s}"
        plano = j["pie"][s] is not None
        tobillo = (pie + v3(0, 3.4, 0)).astype(np.float32) if plano else pie
        esc.pon(g, "e", "short", t(1.5, -0.3), T, v3(a_c + 3.6, 6.6, 6.2))     # funde el muslo con la cadera
        esc.pon(g, "c", "piel", c, rodilla, 5.6, 3.7)
        esc.pon(g, "c", "piel", entre(c, rodilla, 0.2), entre(c, rodilla, 0.68), 5.6, 4.7)
        esc.pon(g, "c", "short" if s == 1 else "short2", c, entre(c, rodilla, 0.60), 6.0, 5.4)
        esc.pon(g, "c", "piel", rodilla, entre(rodilla, tobillo, 0.30), 3.6, 4.2)
        esc.pon(g, "c", "piel", entre(rodilla, tobillo, 0.30), tobillo, 4.2, 2.1)
        esc.pon(g, "c", "media", entre(rodilla, tobillo, 0.30), entre(rodilla, tobillo, 0.45), 4.45, 4.25)
        esc.pon(g, "c", "media", entre(rodilla, tobillo, 0.45), tobillo, 4.25, 2.55)
        esc.pon("suelto:banda%d" % s, "c", "banda", entre(rodilla, tobillo, 0.34), entre(rodilla, tobillo, 0.39), 4.55, 4.52)
        z = f"suelto:zapato{s}"
        if s in j["punta"]:
            dedos = j["punta"][s]
            esc.pon(z, "c", "zapato", tobillo.astype(np.float32), (dedos + v3(0, 2.6, 0)).astype(np.float32), 3.0, 2.3)
            esc.pon("suelto:suela%d" % s, "c", "suela", (tobillo + v3(-1.6, -1.4, 0)).astype(np.float32), (dedos + v3(-0.6, 1.2, 0)).astype(np.float32), 1.3, 1.2)
        elif plano:
            punta = (j["pie"][s] * 7.0).astype(np.float32)
            base = v3(pie[0], max(pie[1] + 2.4, 2.9), pie[2])
            esc.pon(z, "c", "zapato", (base - punta * 0.22 + v3(0, 0.7, 0)).astype(np.float32), (base + punta * 0.86).astype(np.float32), 3.15, 2.55)
            esc.pon("suelto:suela%d" % s, "c", "suela", (base - punta * 0.30 - v3(0, 1.55, 0)).astype(np.float32),
                    (base + punta * 0.98 - v3(0, 1.35, 0)).astype(np.float32), 1.55, 1.4)
        else:
            punta = (normalizar(tobillo - rodilla + 1e-6) * 5.8).astype(np.float32)
            esc.pon(z, "c", "zapato", (tobillo - punta * 0.2).astype(np.float32), (tobillo + punta).astype(np.float32), 3.05, 2.45)


def en_manos(j, pose):
    """Profundidad de cada peso o bidón según la mano que lo sostiene."""
    cargas = [(i, e) for i, e in enumerate(pose["extra"]) if e[0] in ("peso", "bidon")]
    manos = [j["b"][s][1] for s in (1, -1)]
    libres, z = [0, 1], {}
    for i, e in cargas:
        xy = v3(e[1] - 100.0, SUELO - e[2], 0)[:2]
        cerca = [k for k in libres if np.linalg.norm(manos[k][:2] - xy) < 12]
        if len(cargas) == 1 and len(cerca) == 2:            # agarrado con las dos manos
            z[i] = float(manos[0][2] + manos[1][2]) / 2
        elif cerca:
            k = min(cerca, key=lambda k: np.linalg.norm(manos[k][:2] - xy))
            libres.remove(k)
            z[i] = float(manos[k][2])
    return z


def equipo(esc, nombre, pose):
    frontal = nombre in FRONTALES
    j = articulaciones(nombre, pose)
    hondo = en_manos(j, pose)
    lateral = v3(j["lado"][0], 0, j["lado"][2])
    lateral = normalizar(lateral) if np.linalg.norm(lateral) > 0.3 else v3(0, 0, 1)
    n = 0
    for e in pose["extra"]:
        n += 1
        g = f"suelto:x{n}"
        clase = e[0]
        if clase == "caja":
            _, x, y, w, h = e
            esc.pon(g, "b", "cajon", v3(x + w / 2 - 100, SUELO - y - h / 2, 0), v3(w / 2, h / 2, 17))
        elif clase == "banco":
            _, x, alto, _z = e
            esc.pon(g, "b", "cajon", v3(x + 14, alto - 2, 0), v3(15, 2.5, 13))
            for i, dx in enumerate((2, 26)):
                esc.pon(f"{g}:{i}", "b", "metal", v3(x + dx, (alto - 4) / 2, -11), v3(1.6, (alto - 4) / 2, 1.6))
        elif clase in ("mochila", "bidon"):
            _, x, y = e[:3]
            medio = v3(11, 13, 9) if clase == "mochila" else v3(5.8, 9.5, 5.8)
            z_bulto = e[3] if len(e) > 3 else hondo.get(n - 1, 0 if frontal else 3)
            esc.pon(g, "b", clase, v3(x - 100, SUELO - y, z_bulto), medio)
            if clase == "bidon":
                esc.pon(g + ":tapa", "c", "ribete", v3(x - 100, SUELO - y + 10, z_bulto), v3(x - 100, SUELO - y + 12.5, z_bulto), 2.2, 2.2)
        elif clase == "balon":
            _, x, y, r, z_balon = e
            centro = punto((x, y), z_balon)
            mat = "tenis" if r <= 5 else "balon"
            esc.pon(g, "c", mat, centro, centro + 0.01, r, r)
            esc.balones.append((centro, float(r), mat))
        elif clase == "tubo":
            _, mat, a, b, r = e
            esc.pon(g, "c", mat, v3(*a), v3(*b), r, r)
        elif clase == "bloque":
            _, mat, centro, medio = e
            esc.pon(g, "b", mat, v3(*centro), v3(*medio))
        elif clase == "rueda":
            _, centro, eje, r, medio = e
            esc.pon(g, "y", "disco", v3(*centro), normalizar(v3(*eje)), r, medio, 0.9)
        elif clase == "elastico":
            _, x1, y1, z1, x2, y2, z2 = e
            esc.pon(g, "c", "elastico", punto((x1, y1), z1), punto((x2, y2), z2), 1.1, 1.1)
        elif clase == "poste":
            _, x, y, z_poste = e
            esc.pon(g, "c", "metal", punto((x, SUELO), z_poste), punto((x, y), z_poste), 2.0, 2.0)
        elif clase == "linea":
            _, x1, y1, x2, y2 = e
            a, b = punto((x1, y1), 0), punto((x2, y2), 0)
            if x1 == x2 and abs(y2 - y1) > 60:            # pared o poste
                if nombre in ("deslizamiento_pared", "lanz_rotacional", "tenis_pared"):
                    alto = abs(y2 - y1) / 2
                    esc.pon(g, "b", "pared", v3(a[0] - 3, alto, -4), v3(3, alto, 46))
                else:
                    a[2] = b[2] = -14
                    esc.pon(g, "c", "metal", a, b, 2.2, 2.2)
            else:
                esc.pon(g, "c", "metal", a, b, 1.0, 1.0)
        elif clase == "peso":
            _, x, y, r = e[:4]
            if nombre == "lanz_rotacional":
                centro = punto((x, y), e[4] if len(e) > 4 else 0)
                esc.pon(g, "c", "medicinal", centro, centro + 0.01, r, r)
                esc.balones.append((centro, float(r), "medicinal"))
                continue
            c = punto((x, y), 0)
            c[2] = e[4] if len(e) > 4 else hondo.get(n - 1, 0 if frontal else 10)
            eje = lateral
            esc.pon(g, "c", "metal", (c - eje * 6.5).astype(np.float32), (c + eje * 6.5).astype(np.float32), 1.3, 1.3)
            for i, s in enumerate((-1, 1)):
                esc.pon(f"{g}:{i}", "y", "disco", (c + eje * s * 6.0).astype(np.float32), eje, r * 0.82, 2.3, 0.9)


def colchoneta(esc, nombre):
    if nombre in COLCHONETA:
        cx, cz, mx, mz = COLCHONETA[nombre]
        esc.pon("suelto:colchoneta", "b", "colchoneta", v3(cx, 0.8, cz), v3(mx, 0.8, mz))


def armar(nombre, pose, con_colchoneta=True):
    esc = Escena()
    cuerpo(esc, nombre, pose)
    equipo(esc, nombre, pose)
    if con_colchoneta:
        colchoneta(esc, nombre)
    return esc.cerrar()


# ---------------------------------------------------------------- imagen
def marchar(origen, rumbo, escena, pasos=110, lejos=900.0):
    t = np.zeros(len(origen), dtype=np.float32)
    toco = np.zeros(len(origen), dtype=bool)
    activos = np.arange(len(origen))
    for _ in range(pasos):
        d, _m = distancias(origen[activos] + rumbo[activos] * t[activos, None], escena)
        t[activos] += d * 0.92
        cerca = d < 0.07
        toco[activos[cerca]] = True
        activos = activos[~cerca & (t[activos] < lejos)]
        if not len(activos):
            break
    return t, toco


def sombra_suave(origen, luz, escena, pasos=44, lejos=240.0, dureza=7.0):
    """1 es a plena luz, 0 es tapado; los bordes quedan difusos."""
    n = len(origen)
    res = np.ones(n, dtype=np.float32)
    t = np.full(n, 0.7, dtype=np.float32)
    activos = np.arange(n)
    for _ in range(pasos):
        if not len(activos):
            break
        d, _m = distancias(origen[activos] + luz * t[activos, None], escena)
        res[activos] = np.minimum(res[activos], np.clip(dureza * d / t[activos], 0, 1))
        t[activos] += np.clip(d, 0.6, 14)
        activos = activos[(res[activos] > 0.02) & (t[activos] < lejos)]
    return res * res * (3 - 2 * res)


def limites(escena):
    """Esfera que envuelve la escena, para no trazar rayos que no tocan nada."""
    pts = escena.puntos()
    c = (pts.max(0) + pts.min(0)) / 2
    return c.astype(np.float32), float(np.linalg.norm(pts - c, axis=1).max()) + 1


def cruza(origen, rumbo, c, r):
    oc = origen - c
    b = (oc * rumbo).sum(1)
    return b * b - ((oc * oc).sum(1) - r * r) > 0


ICOSAEDRO = normalizar(np.array([v for a in (-1, 1) for b in (-1.618, 1.618) for v in ((0, a, b), (a, b, 0), (b, 0, a))], dtype=np.float32))
# Girado para que se vea un gajo negro de frente.
_GIRO = np.array([[0.87, -0.25, 0.43], [0.0, 0.87, 0.50], [-0.50, -0.43, 0.75]], dtype=np.float32)


def pintar_balones(p, mat, albedo, escena):
    for centro, r, tipo in escena.balones:
        idx = np.nonzero((mat == INDICE[tipo]) & (np.linalg.norm(p - centro, axis=1) < r + 0.6))[0]
        if not len(idx):
            continue
        u = normalizar(p[idx] - centro) @ _GIRO
        if tipo == "balon":
            d = np.sort(u @ ICOSAEDRO.T, axis=1)
            costura = (d[:, -1] - d[:, -2]) < 0.022
            albedo[idx[costura]] = (0.55, 0.58, 0.64)
            albedo[idx[d[:, -1] > 0.925]] = (0.07, 0.08, 0.12)
        elif tipo == "medicinal":
            albedo[idx[np.abs(u[:, 1]) < 0.16]] = (0.09, 0.09, 0.12)
        else:                                            # pelota de tenis
            albedo[idx[np.abs(u[:, 1] - 0.45 * np.sin(2 * np.arctan2(u[:, 2], u[:, 0]))) < 0.10]] = (0.96, 0.97, 0.92)


def camara(nombre, objetivo):
    yaw, altura = CAMARAS.get(nombre, (14 if nombre in FRONTALES else -24, 85))
    yaw = np.radians(yaw)
    ojo = (objetivo + v3(np.sin(yaw) * 520, altura, np.cos(yaw) * 520)).astype(np.float32)
    ade = normalizar(objetivo - ojo)
    der = normalizar(np.cross(ade, [0, 1, 0]).astype(np.float32))
    return ojo, ade, der, np.cross(der, ade).astype(np.float32)


def proyectar(q, ojo, ade, der, arr, medio):
    """Posición en la imagen, de -1 a 1."""
    v = q - ojo
    z = v @ ade
    return np.array([(v @ der) / z / medio, (v @ arr) / z / (medio * ALTO / ANCHO)])


def render(nombre, pose, objetivo, ancho_vista):
    return trazar(armar(nombre, pose), camara(nombre, objetivo)[0], objetivo, ancho_vista)


def ladrillos(p, mat, albedo):
    idx = np.nonzero(mat == INDICE["pared"])[0]
    if not len(idx):
        return
    y, z = p[idx, 1], p[idx, 0] + p[idx, 2]
    fila = np.floor(y / 11.0)
    junta = (np.mod(y, 11.0) < 0.9) | (np.mod(z + 11.0 * np.mod(fila, 2), 22.0) < 0.9)
    albedo[idx[junta]] = (0.56, 0.60, 0.70)


def trazar(escena, ojo, objetivo, ancho_vista, suelo=True, luz=(-0.45, 0.85, 0.55)):
    ade = normalizar(objetivo - ojo)
    der = normalizar(np.cross(ade, [0, 1, 0]).astype(np.float32))
    arr = np.cross(der, ade).astype(np.float32)
    medio = ancho_vista / 2 / np.linalg.norm(objetivo - ojo)
    xs = (np.arange(ANCHO) + 0.5) / ANCHO * 2 - 1
    ys = 1 - (np.arange(ALTO) + 0.5) / ALTO * 2
    gx, gy = np.meshgrid(xs * medio, ys * medio * ALTO / ANCHO)
    rumbo = normalizar(ade + gx[..., None] * der + gy[..., None] * arr).reshape(-1, 3).astype(np.float32)
    origen = np.broadcast_to(ojo, rumbo.shape).astype(np.float32)
    luz = normalizar(v3(*luz))
    relleno = normalizar(v3(0.75, 0.30, 0.55 if luz[2] > 0 else -0.55))

    # fondo de estudio
    v = (gy / (medio * ALTO / ANCHO)).reshape(-1)
    u = (gx / medio).reshape(-1)
    foco = np.exp(-((u * 1.0) ** 2 + (v - 0.12) ** 2) * 1.4)
    img = (np.array([0.052, 0.072, 0.118]) + foco[:, None] * np.array([0.115, 0.15, 0.23])).astype(np.float32)

    centro, radio = limites(escena)
    # suelo con sombra suave y un oscurecido donde apoya el cuerpo
    baja = (rumbo[:, 1] < -1e-4) & suelo
    ts = np.full(len(rumbo), 1e9, dtype=np.float32)
    ts[baja] = -origen[baja, 1] / rumbo[baja, 1]
    ps = origen + rumbo * ts[:, None]
    piso = baja & (np.hypot(ps[:, 0], ps[:, 2]) < 620)
    dist = np.hypot(ps[piso, 0], ps[piso, 2])
    base = np.array([0.14, 0.175, 0.25]) * (1 + 0.6 * np.exp(-(dist / 90) ** 2))[:, None]
    mezcla = np.clip((dist - 130) / 420, 0, 1)[:, None]
    idx = np.where(piso)[0]
    o = (ps[idx] + v3(0, 0.3, 0)).astype(np.float32)
    l = np.broadcast_to(luz, o.shape)
    cand = cruza(o, l, centro, radio)
    sombra = np.ones(len(idx), dtype=np.float32)
    if cand.any():
        sombra[cand] = sombra_suave(o[cand], luz, escena)
    contacto = np.ones(len(idx), dtype=np.float32)
    cerca = np.linalg.norm(o - centro, axis=1) < radio + 8
    if cerca.any():
        d5, _ = distancias((o[cerca] + v3(0, 5, 0)).astype(np.float32), escena)
        contacto[cerca] = 0.55 + 0.45 * np.clip(d5 / 7, 0, 1)
    img[idx] = base * ((0.42 + 0.58 * sombra) * contacto)[:, None] * (1 - mezcla) + img[idx] * mezcla

    # atleta y equipo
    cand = np.where(cruza(origen, rumbo, centro, radio))[0]
    t, toco = marchar(origen[cand], rumbo[cand], escena)
    hit = cand[toco]
    hit_t = t[toco]
    delante = hit_t < ts[hit]
    hit, hit_t = hit[delante], hit_t[delante]
    p = (origen[hit] + rumbo[hit] * hit_t[:, None]).astype(np.float32)
    _, mat = distancias(p, escena)
    e = 0.12
    # normal con cuatro muestras en tetraedro
    n = sum(k * distancias((p + k * e).astype(np.float32), escena)[0][:, None]
            for k in (v3(1, -1, -1), v3(-1, -1, 1), v3(-1, 1, -1), v3(1, 1, 1)))
    n = normalizar(n).astype(np.float32)
    albedo = np.array([COLOR[k] for k in MATERIALES], dtype=np.float32)[mat]
    pintar_balones(p, mat, albedo, escena)
    ladrillos(p, mat, albedo)
    sombra = sombra_suave((p + n * 0.6).astype(np.float32), luz, escena, pasos=36, lejos=170.0, dureza=9.0)
    difusa = np.clip((n @ luz + 0.12) / 1.12, 0, 1) * (0.28 + 0.72 * sombra)
    lateral = np.clip(n @ relleno, 0, 1)
    cielo = 0.5 + 0.5 * n[:, 1]
    tapa = sum(peso * np.clip((h - distancias((p + n * h).astype(np.float32), escena)[0]) / h, 0, 1)
               for h, peso in ((1.2, 0.35), (3.0, 0.35), (6.0, 0.30)))
    oclusion = np.clip(1 - 0.75 * tapa, 0.3, 1)
    vista = -rumbo[hit]
    borde = np.clip(1 - (n * vista).sum(1), 0, 1) ** 3 * np.clip(0.45 - n[:, 0] * 0.6 + n[:, 1] * 0.3, 0, 1)
    fuerza = np.array([BRILLO.get(k, 0.13) for k in MATERIALES], dtype=np.float32)[mat]
    brillo = np.clip((n * normalizar(vista + luz)).sum(1), 0, 1) ** 36 * fuerza * sombra
    color = albedo * ((0.20 + 0.30 * cielo) * oclusion + 0.80 * difusa)[:, None]
    color += albedo * np.array([0.55, 0.68, 1.0], dtype=np.float32) * (0.22 * lateral * oclusion)[:, None]
    piel = mat == INDICE["piel"]
    color[piel] += np.array([0.10, 0.02, 0.0], dtype=np.float32) * ((1 - difusa[piel]) * oclusion[piel])[:, None]
    color += borde[:, None] * np.array([0.35, 0.55, 1.0]) * 0.75 + brillo[:, None]
    img[hit] = color

    img = np.clip(img, 0, 1).reshape(ALTO, ANCHO, 3) ** 0.93
    return Image.fromarray((img * 255).astype(np.uint8)).resize((800, 600), Image.LANCZOS)


def puntos_escena(nombre, poses):
    return np.concatenate([armar(nombre, pose).puntos() for pose in poses])


def encuadre(nombre, poses):
    """Mismo encuadre para las dos posturas, para que la animación no salte."""
    pts = puntos_escena(nombre, poses)
    objetivo = ((pts.min(0) + pts.max(0)) / 2).astype(np.float32)
    ancho = 200.0
    for _ in range(4):
        ojo, ade, der, arr = camara(nombre, objetivo)
        medio = ancho / 2 / np.linalg.norm(objetivo - ojo)
        xy = np.array([proyectar(q, ojo, ade, der, arr, medio) for q in pts])
        centro = (xy.min(0) + xy.max(0)) / 2
        objetivo = (objetivo + der * centro[0] * ancho / 2 + arr * centro[1] * ancho * ALTO / ANCHO / 2).astype(np.float32)
        ancho = max(ancho * float((xy.max(0) - xy.min(0)).max()) / 2 / 0.89, 105.0)
    if nombre in AGARRE:                                 # el arquero a la derecha; a la izquierda va el recuadro
        for _ in range(3):
            ojo, ade, der, arr = camara(nombre, objetivo)
            medio = ancho / 2 / np.linalg.norm(objetivo - ojo)
            x = np.array([proyectar(q, ojo, ade, der, arr, medio)[0] for q in pts])
            ancho *= max(float(x.max() - x.min()) / 1.06, 1.0)
            objetivo = (objetivo - der * (0.43 - (x.max() + x.min()) / 2) * ancho / 2).astype(np.float32)
    return objetivo, ancho


def marcar(img, nombre, poses, n, objetivo, ancho):
    """Número del paso y, en el primero, flechas hacia donde se mueve el cuerpo."""
    grande = img.resize((1600, 1200), Image.LANCZOS)
    d = ImageDraw.Draw(grande)
    if n == 0:
        ojo, ade, der, arr = camara(nombre, objetivo)
        medio = ancho / 2 / np.linalg.norm(objetivo - ojo)

        def pixel(q):
            x, y = proyectar(q, ojo, ade, der, arr, medio)
            return ((x + 1) * 800, (1 - y) * 600)

        a, b = (articulaciones(nombre, p) for p in poses)
        cand = [(a["b"][s][1], b["b"][s][1]) for s in (1, -1)] + [(a["p"][s][1], b["p"][s][1]) for s in (1, -1)]
        cand += [(a["p"][s][0], b["p"][s][0]) for s in (1, -1)] + [(a["cad"], b["cad"])]
        curvas = [tuple(v3(*q) for q in c) for c in FLECHAS.get(nombre, [])]
        fijas = {"cadera_9090": [("p", 1, 0), ("p", -1, 0)], "rot_toracica": [("b", 1, 0)],
                 "copenhague": ["cad"], "balanceo_aductor": ["cad"],
                 "marcha": [("p", -1, 0)], "cosaca": ["cad"], "zancada_lat_casa": [("p", 1, 1)]}.get(nombre)
        if fijas:
            cand = [(a[f], b[f]) if isinstance(f, str) else (a[f[0]][f[1]][f[2]], b[f[0]][f[1]][f[2]]) for f in fijas]
        elegidas = []
        for ini, fin in [] if nombre in FLECHAS else sorted(cand, key=lambda c: -np.linalg.norm(c[1] - c[0])):
            if np.linalg.norm(fin - ini) < 13 or len(elegidas) == 2:
                break
            if not fijas and any(np.linalg.norm(ini - o) < 26 for o, _ in elegidas):
                continue
            elegidas.append((ini, fin))
        curvas += [(ini, (ini + fin) / 2 + v3(0, np.linalg.norm(fin - ini) * 0.35, 0), fin) for ini, fin in elegidas]
        for ini, ctl, fin in curvas:
            pts = [pixel((1 - t) ** 2 * ini + 2 * (1 - t) * t * ctl + t ** 2 * fin) for t in np.linspace(0.08, 0.94, 40)]
            (x1, y1), (x0, y0) = pts[-1], pts[-5]
            u = np.array([x1 - x0, y1 - y0]); u = u / (np.linalg.norm(u) or 1); w = np.array([-u[1], u[0]])
            punta = [tuple(np.array([x1, y1]) + u * 36), tuple(np.array([x1, y1]) + w * 26), tuple(np.array([x1, y1]) - w * 26)]
            d.line(pts, fill=(10, 12, 20), width=24, joint="curve")
            d.polygon(punta, fill=(255, 205, 0), outline=(10, 12, 20), width=5)
            d.line(pts, fill=(255, 205, 0), width=13, joint="curve")
    numero(d, n)
    return grande.resize((800, 600), Image.LANCZOS)


def letra(t):
    for nombre in ("arialbd.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(nombre, t)
        except OSError:
            pass
    return ImageFont.load_default(t)


def numero(d, n):
    d.ellipse((35, 35, 155, 155), fill=(198, 255, 61))
    d.text((95, 95), str(n + 1), fill=(10, 14, 23), font=letra(82), anchor="mm")


def agarre(nombre, pose):
    """Solo las manos y el balón, vistos desde atrás."""
    j = articulaciones(nombre, pose)
    esc = Escena()
    for s in (1, -1):
        codo, m = j["b"][s]
        mano(esc, j, s, codo, m, nombre in GUANTES)
    equipo(esc, nombre, pose)
    esc.cerrar()
    altura, ancho = AGARRE[nombre]
    centro = (esc.balones[0][0] + (j["b"][1][1] + j["b"][-1][1]) / 2) / 2
    ojo = (centro + v3(0, altura, -520)).astype(np.float32)
    img = trazar(esc, ojo, centro.astype(np.float32), float(ancho), suelo=False, luz=(0.35, 0.75, -0.55))
    return img.resize((320, 240), Image.LANCZOS)


def con_recuadro(img, nombre, pose):
    d = ImageDraw.Draw(img)
    x, y = 16, 96
    img.paste(agarre(nombre, pose), (x, y))
    d.rectangle((x, y, x + 319, y + 239), outline=(198, 255, 61), width=4)
    d.rectangle((x, y + 240, x + 319, y + 274), fill=(198, 255, 61))
    d.text((x + 160, y + 257), "AGARRE DESDE ATRÁS", fill=(10, 14, 23), font=letra(21), anchor="mm")
    return img


# ---------------------------------------------------------------- muñeca y dedos, de cerca
def _dedo(esc, grupo, puntos, radios):
    for (a, b), (r1, r2) in zip(zip(puntos, puntos[1:]), zip(radios, radios[1:])):
        esc.pon(grupo, "c", "piel", v3(*a), v3(*b), r1, r2)


def _muneca(n, palma_arriba):
    """Antebrazo apoyado en una mesa, con la mano fuera del borde. n=0 abajo, n=1 arriba."""
    esc = Escena()
    ang = np.radians(-38 if n == 0 else 34)
    u = np.array((np.cos(ang), np.sin(ang), 0.0))                 # a lo largo de la mano
    p = np.array((-np.sin(ang), np.cos(ang), 0.0))                # hacia la palma
    if not palma_arriba:
        p = -p
    z = np.array((0.0, 0.0, 1.0))
    m = np.array((0.0, 36.0, 0.0))                                # muñeca

    def q(largo, palma=0.0, ancho=0.0):
        return tuple(m + u * largo + p * palma + z * ancho)

    esc.pon("suelto:mesa", "b", "cajon", v3(-26, 28, 0), v3(24, 3.2, 15))
    for i, x in enumerate((-46, -8)):
        esc.pon("suelto:pata%d" % i, "b", "metal", v3(x, 12, -10), v3(2, 13, 2))
    esc.pon("brazo", "c", "piel", v3(-46, 37, 0), v3(-24, 37, 0), 6.6, 6.0)
    esc.pon("brazo", "c", "piel", v3(-24, 37, 0), tuple(m), 6.0, 4.0)
    esc.pon("suelto:manga", "c", "camiseta", v3(-54, 38, 0), v3(-38, 37.5, 0), 7.6, 7.2)
    eje = v3(u[0], u[1], 0)
    ejes = np.stack([v3(0, 0, 1), eje, v3(p[0], p[1], 0)]).astype(np.float32)
    esc.pon("mano", "c", "piel", tuple(m), v3(*q(3)), 4.0, 3.6)
    esc.pon("mano", "e", "piel", v3(*q(7)), ejes, v3(6.0, 7.6, 2.6))
    for i, a in enumerate((-4.2, -1.4, 1.4, 4.2)):
        r = 1.45 if i else 1.3
        _dedo(esc, "suelto:dedo%d" % i, [q(11.5, 0.3, a), q(15.2, 2.6, a), q(13.8, 6.6, a), q(10.6, 7.4, a)], [1.7, r, r * 0.92, r * 0.8])
    _dedo(esc, "suelto:pulgar", [q(3.5, 0.8, 5.0), q(7.5, 3.6, 7.0), q(10.5, 6.4, 5.4)], [2.3, 1.8, 1.35])
    # mancuerna en la palma
    c = m + u * 9.5 + p * 4.6
    esc.pon("suelto:barra", "c", "metal", v3(*(c - z * 11)), v3(*(c + z * 11)), 1.6, 1.6)
    for i, s in enumerate((-1, 1)):
        esc.pon("suelto:disco%d" % i, "y", "disco", v3(*(c + z * s * 9.5)), v3(0, 0, 1), 4.2, 1.6, 0.7)
    return esc.cerrar()


def _dedos(n):
    """Mano de frente que abre los dedos contra un elástico. n=0 juntos, n=1 abiertos."""
    esc = Escena()
    frente = np.stack([v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)]).astype(np.float32)
    esc.pon("brazo", "c", "piel", v3(0, -6, 0), v3(0, 20, 0), 8.4, 6.4)
    esc.pon("suelto:manga", "c", "camiseta", v3(0, -20, 0), v3(0, -2, 0), 10.4, 9.6)
    esc.pon("mano", "c", "piel", v3(0, 18, 0), v3(0, 26, 0), 6.4, 6.0)
    esc.pon("mano", "e", "piel", v3(0, 31, 0), frente, v3(9.6, 11.0, 3.8))
    giros = (-1.5, -0.3, 0.5, 2.0) if n == 0 else (-20, -6, 8, 25)
    puntas = []
    for i, (x, y, largo, giro) in enumerate(zip((-6.6, -2.2, 2.2, 6.6), (38.5, 40.0, 39.5, 37.0), (17, 19.5, 18.5, 14), giros)):
        d = np.array((np.sin(np.radians(giro)), np.cos(np.radians(giro)), 0.0))
        base = np.array((x, y, 0.0))
        _dedo(esc, "suelto:dedo%d" % i, [tuple(base), tuple(base + d * largo * 0.42), tuple(base + d * largo * 0.74), tuple(base + d * largo)],
              [2.35, 2.05, 1.85, 1.6])
        esc.pon("mano", "c", "piel", v3(x * 0.7, 30, 0), v3(*base), 3.0, 2.3)
        puntas.append(base + d * largo * 0.70)
    giro = np.radians(-24 if n == 0 else -66)
    d = np.array((np.sin(giro), np.cos(giro), 0.0))
    base = np.array((-6.4, 26.0, 0.6))
    _dedo(esc, "mano", [(-3.0, 21.0, 1.0), tuple(base)], [5.0, 4.0])
    _dedo(esc, "mano", [tuple(base), tuple(base + d * 8), tuple(base + d * 15)], [4.0, 2.7, 1.9])
    puntas.insert(0, base + d * 11.5)
    # la liga rodea los dedos: una curva suave por delante y de vuelta por detrás
    centro = sum(puntas) / len(puntas)
    fuera = [q + (q - centro) / np.linalg.norm(q - centro) * 2.0 for q in puntas]
    atras = np.array((0.0, 0.0, 3.0))
    via = [q + atras for q in fuera] + [q - atras for q in reversed(fuera)]
    n_via = len(via)
    curva = []
    for i in range(n_via):
        a, b, c, e = (via[(i + k - 1) % n_via] for k in range(4))
        for t in np.linspace(0, 1, 7)[:-1]:
            curva.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3))
    for i, (a, b) in enumerate(zip(curva, curva[1:] + curva[:1])):
        esc.pon("suelto:liga%d" % i, "c", "elastico", v3(*a), v3(*b), 0.85, 0.85)
    return esc.cerrar()


def _flecha(d, pts):
    (x1, y1), (x0, y0) = pts[-1], pts[-4]
    u = np.array([x1 - x0, y1 - y0]); u = u / (np.linalg.norm(u) or 1); w = np.array([-u[1], u[0]])
    punta = [tuple(np.array([x1, y1]) + u * 36), tuple(np.array([x1, y1]) + w * 26), tuple(np.array([x1, y1]) - w * 26)]
    d.line(pts, fill=(10, 12, 20), width=24, joint="curve")
    d.polygon(punta, fill=(255, 205, 0), outline=(10, 12, 20), width=5)
    d.line(pts, fill=(255, 205, 0), width=13, joint="curve")


def primer_plano(nombre, n):
    """Muñeca y dedos: el cuerpo entero no deja ver el movimiento."""
    dedos = nombre == "dedos_elastico"
    esc = _dedos(n) if dedos else _muneca(n, nombre == "muneca_flexion")
    objetivo = v3(0, 30, 0) if dedos else v3(-6, 33, 0)
    yaw, altura, ancho = (np.radians(12), 40, 86.0) if dedos else (np.radians(38), 120, 80.0)
    ojo = (objetivo + v3(np.sin(yaw) * 520, altura, np.cos(yaw) * 520)).astype(np.float32)
    img = trazar(esc, ojo, objetivo, ancho, suelo=False).resize((1600, 1200), Image.LANCZOS)
    d = ImageDraw.Draw(img)
    ade = normalizar(objetivo - ojo)
    der = normalizar(np.cross(ade, [0, 1, 0]).astype(np.float32))
    arr = np.cross(der, ade).astype(np.float32)
    medio = ancho / 2 / np.linalg.norm(objetivo - ojo)

    def pixel(q):
        x, y = proyectar(v3(*q), ojo, ade, der, arr, medio)
        return ((x + 1) * 800, (1 - y) * 600)

    if n == 0 and dedos:
        for s in (-1, 1):
            _flecha(d, [pixel((s * (13 + 9 * t), 54 - 3 * t * t, 4)) for t in np.linspace(0, 1, 20)])
    elif n == 0:
        _flecha(d, [pixel((24 * np.cos(a), 36 + 24 * np.sin(a), 8)) for a in np.radians(np.linspace(-30, 26, 24))])
    if not dedos:
        texto = "PALMA ARRIBA" if nombre == "muneca_flexion" else "PALMA ABAJO"
        d.text((1555, 95), texto, fill=(255, 255, 255), font=letra(62), anchor="rm")
    numero(d, n)
    return img.resize((800, 600), Image.LANCZOS)


PRIMEROS_PLANOS = ("muneca_flexion", "muneca_extension", "dedos_elastico")


def uno(args):
    nombre, poses, destino = args
    if nombre in PRIMEROS_PLANOS:
        for n in (0, 1):
            primer_plano(nombre, n).save(destino / f"{nombre}_{n}.jpg", quality=84, optimize=True, progressive=True)
        return nombre
    objetivo, ancho = encuadre(nombre, poses)
    for n, pose in enumerate(poses):
        img = marcar(render(nombre, pose, objetivo, ancho), nombre, poses, n, objetivo, ancho)
        if nombre in AGARRE:                             # el mismo recuadro en los dos: así no parpadea
            img = con_recuadro(img, nombre, poses[1])
        img.save(destino / f"{nombre}_{n}.jpg", quality=84, optimize=True, progressive=True)
    return nombre


def generar(dibujos, nombres, destino, procesos=None):
    """Cada ejercicio se traza en un proceso aparte."""
    destino.mkdir(parents=True, exist_ok=True)
    tareas = [(n, dibujos.get(n), destino) for n in nombres]
    procesos = procesos or min(len(tareas), max(1, (os.cpu_count() or 2) - 2))
    if procesos <= 1:
        for tarea in tareas:
            print(" ", uno(tarea), flush=True)
        return
    with ProcessPoolExecutor(procesos) as pool:
        for nombre in pool.map(uno, tareas):
            print(" ", nombre, flush=True)
