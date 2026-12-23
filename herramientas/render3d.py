"""Renderiza las ilustraciones como un atleta 3D con luz y sombra (requiere numpy y Pillow).

Las posturas están en DIBUJOS (generar_recursos.py), en un plano de 200 x 150.
Aquí se les da volumen y profundidad y se trazan rayos para obtener cada imagen.
"""
import numpy as np
from PIL import Image

ANCHO, ALTO = 800, 600          # se reduce a 640 x 480 al guardar
SUELO = 138.0
# Posturas vistas de frente; el resto se ve de perfil.
FRONTALES = {"jumping_jacks", "sosten", "paso_lateral", "press_hombro"}
MIRA_IZQUIERDA = {"cadera_9090", "libro_abierto_no"}

COLOR = {
    "piel": (0.78, 0.55, 0.42), "camiseta": (0.62, 0.90, 0.10), "short": (0.07, 0.09, 0.14),
    "media": (0.90, 0.92, 0.95), "zapato": (0.95, 0.33, 0.16), "pelo": (0.10, 0.07, 0.05),
    "metal": (0.42, 0.45, 0.52), "disco": (0.05, 0.05, 0.07), "cajon": (0.60, 0.40, 0.20),
    "balon": (0.95, 0.38, 0.14),
}
MATERIALES = list(COLOR)


def capsula(p, a, b, r1, r2):
    """Distancia a un segmento cuyo radio va de r1 a r2."""
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(float(ab @ ab), 1e-6), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (r1 + (r2 - r1) * t)


def caja(p, centro, medio, r=2.0):
    q = np.abs(p - centro) - (medio - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r


def punto(xy, z):
    return np.array([xy[0] - 100.0, SUELO - xy[1], z], dtype=np.float32)


def escena(nombre, pose):
    """Convierte una postura en primitivas (tipo, material, datos)."""
    frontal = nombre in FRONTALES
    z = 0.0 if frontal else 8.0
    cue, cad, cab = punto(pose["cue"], 0), punto(pose["cad"], 0), punto(pose["cab"], 0)
    frente = -1.0 if nombre in MIRA_IZQUIERDA else 1.0
    prim = []

    def seg(mat, a, b, r1, r2=None):
        k = 1.22 if mat in ("piel", "camiseta", "short", "media", "zapato", "pelo") else 1.0
        prim.append(("c", mat, (a, b, r1 * k, (r1 if r2 is None else r2) * k)))

    eje = cue - cad
    largo = np.linalg.norm(eje) or 1.0
    eje = eje / largo
    lado = np.array([eje[1], -eje[0], 0.0], dtype=np.float32) if frontal else np.array([0, 0, 1.0], dtype=np.float32)

    def hombro(s):
        return cue - eje * 4 + lado * s * (10 if frontal else 7.5)

    def pelvis(s):
        return cad + lado * s * (5.5 if frontal else 4.5)

    # tronco: dos mitades unidas para que tenga ancho de pecho y cintura
    for s in (-1, 1):
        cintura = cad + eje * largo * 0.30 + lado * s * 2.5
        seg("camiseta", cintura, hombro(s * 0.8), 6.4, 7.2)
        seg("camiseta", cintura, pelvis(s * 0.7), 6.2, 5.8)
        seg("short", pelvis(s * 0.8), cad + eje * 7, 7.0, 6.0)
    seg("camiseta", cad + eje * largo * 0.34, cue - eje * 8, 6.8, 8.0)
    seg("camiseta", hombro(-0.8), hombro(0.8), 5.6, 5.6)
    seg("piel", cue - eje * 2, cue + (cab - cue) * 0.6, 3.6, 3.4)
    seg("piel", cab - eje * 1.0, cab + eje * 1.2, 6.4, 6.6)
    nariz = np.array([frente * 7.6, -0.5, 0], dtype=np.float32) if not frontal else np.array([0, -0.5, 7.6], dtype=np.float32)
    seg("piel", cab + nariz * 0.7, cab + nariz, 2.0, 1.2)
    atras = np.array([-frente * 1.9, 3.3, 0], dtype=np.float32) if not frontal else np.array([0, 3.8, -1.4], dtype=np.float32)
    seg("pelo", cab + atras, cab + atras * 1.15, 6.4, 5.9)

    for s, brazo, pierna in ((1, "b1", "p1"), (-1, "b2", "p2")):
        codo, mano = (punto(q, s * z * 1.15) for q in pose[brazo])
        h = hombro(s)
        medio = h + (codo - h) * 0.6
        seg("camiseta", h, medio, 4.7, 3.9)
        seg("piel", medio, codo, 3.7, 3.0)
        seg("piel", codo, mano, 3.2, 2.1)
        seg("piel", mano, mano + (mano - codo) * 0.14, 2.7, 2.2)

        rodilla, pie = (punto(q, s * z * 0.8) for q in pose[pierna])
        c = pelvis(s)
        corte = c + (rodilla - c) * 0.62
        seg("short", c, corte, 6.5, 5.3)
        seg("piel", corte, rodilla, 4.9, 3.8)
        tobillo = pie + np.array([0, 3.2, 0], dtype=np.float32)
        media = rodilla + (tobillo - rodilla) * 0.55
        seg("piel", rodilla, media, 3.9, 3.7)
        seg("media", media, tobillo, 3.5, 2.6)
        punta = np.array([0, 0, 6.0], dtype=np.float32) if frontal else np.array([frente * 6.5, 0, 0], dtype=np.float32)
        suela = np.array([pie[0], max(pie[1] + 2.4, 2.8), pie[2]], dtype=np.float32)
        seg("zapato", suela - punta * 0.25, suela + punta, 3.1, 2.5)

    for e in pose["extra"]:
        if e[0] == "caja":
            _, x, y, w, h = e
            centro = np.array([x + w / 2 - 100, SUELO - y - h / 2, 0], dtype=np.float32)
            prim.append(("b", "cajon", (centro, np.array([w / 2, h / 2, 17], dtype=np.float32))))
        elif e[0] == "linea":
            _, x1, y1, x2, y2 = e
            a, b = punto((x1, y1), 0), punto((x2, y2), 0)
            if x1 == x2 and abs(y2 - y1) > 60:            # pared o poste
                if nombre in ("deslizamiento_pared", "lanz_rotacional"):
                    alto = abs(y2 - y1) / 2
                    prim.append(("b", "metal", (np.array([a[0] - 3, alto, -4], dtype=np.float32), np.array([3, alto, 26], dtype=np.float32))))
                else:
                    a[2] = b[2] = -14
                    seg("metal", a, b, 2.2)
            else:
                seg("metal", a, b, 1.0)
        elif e[0] == "peso":
            _, x, y, r = e
            if nombre == "lanz_rotacional":
                seg("balon", punto((x, y), 0), punto((x, y), 0) + 0.01, r)
            else:
                zs = [0.0] if nombre == "zancada_lateral" else [None]
                c = punto((x, y), 0)
                if not frontal and zs == [None]:
                    c[2] = 10
                largo_m = np.array([6.0, 0, 0], dtype=np.float32) if frontal else np.array([0, 0, 6.0], dtype=np.float32)
                seg("metal", c - largo_m, c + largo_m, 1.3)
                for s in (-1, 1):
                    seg("disco", c + largo_m * s * 0.8, c + largo_m * s * 1.2, r * 0.75)
    return prim


def distancias(p, prim):
    d = np.full(len(p), 1e9, dtype=np.float32)
    m = np.zeros(len(p), dtype=np.int16)
    for tipo, mat, datos in prim:
        di = capsula(p, *datos) if tipo == "c" else caja(p, *datos)
        mejor = di < d
        d[mejor] = di[mejor]
        m[mejor] = MATERIALES.index(mat)
    return d, m


def marchar(origen, rumbo, prim, pasos=90, lejos=900.0):
    t = np.zeros(len(origen), dtype=np.float32)
    toco = np.zeros(len(origen), dtype=bool)
    activos = np.arange(len(origen))
    for _ in range(pasos):
        d, _m = distancias(origen[activos] + rumbo[activos] * t[activos, None], prim)
        t[activos] += d
        cerca = d < 0.08
        toco[activos[cerca]] = True
        activos = activos[~cerca & (t[activos] < lejos)]
        if not len(activos):
            break
    return t, toco


def limites(prim):
    """Esfera que envuelve la escena, para no trazar rayos que no tocan nada."""
    pts, radios = [], []
    for tipo, _, d in prim:
        if tipo == "c":
            pts += [d[0], d[1]]
            radios += [d[2], d[3]]
        else:
            pts += [d[0] - d[1], d[0] + d[1]]
            radios += [0, 0]
    pts = np.array(pts)
    c = (pts.max(0) + pts.min(0)) / 2
    return c.astype(np.float32), float((np.linalg.norm(pts - c, axis=1) + radios).max()) + 1


def cruza(origen, rumbo, c, r):
    oc = origen - c
    b = (oc * rumbo).sum(1)
    return b * b - ((oc * oc).sum(1) - r * r) > 0


def normalizar(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def render(nombre, pose, centro_y, ancho_vista):
    prim = escena(nombre, pose)
    yaw = np.radians(14 if nombre in FRONTALES else 28 if nombre == "deslizamiento_pared" else -24)
    objetivo = np.array([0, centro_y, 0], dtype=np.float32)
    ojo = objetivo + np.array([np.sin(yaw) * 520, 85, np.cos(yaw) * 520], dtype=np.float32)
    ade = normalizar(objetivo - ojo)
    der = normalizar(np.cross(ade, [0, 1, 0]))
    arr = np.cross(der, ade)
    medio = ancho_vista / 2 / 520
    xs = (np.arange(ANCHO) + 0.5) / ANCHO * 2 - 1
    ys = 1 - (np.arange(ALTO) + 0.5) / ALTO * 2
    gx, gy = np.meshgrid(xs * medio, ys * medio * ALTO / ANCHO)
    rumbo = normalizar(ade + gx[..., None] * der + gy[..., None] * arr).reshape(-1, 3).astype(np.float32)
    origen = np.broadcast_to(ojo, rumbo.shape).astype(np.float32)
    luz = normalizar(np.array([-0.45, 0.85, 0.55])).astype(np.float32)

    # fondo de estudio
    v = (gy / (medio * ALTO / ANCHO)).reshape(-1)
    u = (gx / medio).reshape(-1)
    foco = np.exp(-((u * 1.1) ** 2 + (v - 0.15) ** 2) * 1.6)
    img = np.array([0.055, 0.075, 0.12]) + foco[:, None] * np.array([0.10, 0.13, 0.20])

    centro, radio = limites(prim)
    # suelo con sombra
    baja = rumbo[:, 1] < -1e-4
    ts = np.full(len(rumbo), 1e9, dtype=np.float32)
    ts[baja] = -origen[baja, 1] / rumbo[baja, 1]
    ps = origen + rumbo * ts[:, None]
    piso = baja & (np.hypot(ps[:, 0], ps[:, 2]) < 620)
    dist = np.hypot(ps[piso, 0], ps[piso, 2])
    base = np.array([0.135, 0.165, 0.235]) * (1 + 0.55 * np.exp(-(dist / 90) ** 2))[:, None]
    mezcla = np.clip((dist - 140) / 420, 0, 1)[:, None]
    idx = np.where(piso)[0]
    o = ps[idx] + np.array([0, 0.3, 0], dtype=np.float32)
    l = np.broadcast_to(luz, o.shape)
    cand = cruza(o, l, centro, radio)
    sombra = np.ones(len(idx))
    if cand.any():
        _, t = marchar(o[cand], l[cand], prim, pasos=50, lejos=300)
        sombra[np.where(cand)[0][t]] = 0.45
    img[idx] = base * sombra[:, None] * (1 - mezcla) + img[idx] * mezcla

    # atleta y equipo
    cand = np.where(cruza(origen, rumbo, centro, radio))[0]
    t, toco = marchar(origen[cand], rumbo[cand], prim)
    hit = cand[toco]
    hit_t = t[toco]
    delante = hit_t < ts[hit]
    hit, hit_t = hit[delante], hit_t[delante]
    p = origen[hit] + rumbo[hit] * hit_t[:, None]
    _, mat = distancias(p, prim)
    e = 0.15
    n = np.stack([distancias(p + d, prim)[0] - distancias(p - d, prim)[0]
                  for d in np.eye(3, dtype=np.float32) * e], axis=1)
    n = normalizar(n + 1e-9)
    albedo = np.array([COLOR[k] for k in MATERIALES])[mat]
    l = np.broadcast_to(luz, p.shape)
    _, tapado = marchar(p + n * 0.5, l, prim, pasos=40, lejos=200)
    difusa = np.clip(n @ luz, 0, 1) * np.where(tapado, 0.35, 1.0)
    cielo = 0.5 + 0.5 * n[:, 1]
    oclusion = np.clip(distancias(p + n * 4, prim)[0] / 4, 0.35, 1)
    vista = -rumbo[hit]
    borde = np.clip(1 - (n * vista).sum(1), 0, 1) ** 3 * np.clip(0.4 - n[:, 0] * 0.6 + n[:, 1] * 0.3, 0, 1)
    brillo = np.clip((n * normalizar(vista + luz)).sum(1), 0, 1) ** 40 * np.where(tapado, 0, 0.22)
    color = albedo * ((0.22 + 0.30 * cielo) * oclusion + 0.85 * difusa)[:, None]
    color += borde[:, None] * np.array([0.35, 0.55, 1.0]) * 0.8 + brillo[:, None]
    img[hit] = color

    img = np.clip(img, 0, 1).reshape(ALTO, ANCHO, 3) ** 0.95
    return Image.fromarray((img * 255).astype(np.uint8)).resize((640, 480), Image.LANCZOS)


def encuadre(nombre, poses):
    """Mismo encuadre para las dos posturas, para que la animación no salte."""
    xs, ys = [], [SUELO]
    for pose in poses:
        for tipo, _, d in escena(nombre, pose):
            if tipo == "c":
                for q, r in ((d[0], d[2]), (d[1], d[3])):
                    xs += [q[0] - r, q[0] + r]
                    ys.append(SUELO - q[1] - r)
            else:
                xs += [d[0][0] - d[1][0], d[0][0] + d[1][0]]
                ys.append(SUELO - d[0][1] - d[1][1])
    alto = SUELO - min(ys)
    ancho = max(2 * max(abs(min(xs)), abs(max(xs))) * 1.04, alto * 1.14 * 4 / 3, 120)
    return alto * 0.47, ancho


def generar(dibujos, nombres, destino):
    destino.mkdir(parents=True, exist_ok=True)
    for nombre in nombres:
        centro_y, ancho = encuadre(nombre, dibujos[nombre])
        for n, pose in enumerate(dibujos[nombre]):
            render(nombre, pose, centro_y, ancho).save(destino / f"{nombre}_{n}.jpg", quality=84, optimize=True)
        print(" ", nombre, flush=True)
