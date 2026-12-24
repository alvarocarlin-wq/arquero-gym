"""Renderiza las ilustraciones como un atleta 3D con luz y sombra (requiere numpy y Pillow).

Las posturas están en DIBUJOS (generar_recursos.py), en un plano de 200 x 150.
Aquí se les da volumen y profundidad y se trazan rayos para obtener cada imagen.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ANCHO, ALTO = 800, 600          # se reduce a 640 x 480 al guardar
SUELO = 138.0
# Posturas vistas de frente; el resto se ve de perfil.
FRONTALES = {"jumping_jacks", "sosten", "paso_lateral", "press_hombro", "press_bidones", "paseo_bidones",
             "blocaje_w", "blocaje_pecho", "blocaje_raso", "pasos_blocaje", "rot_externa_elastico", "rot_externa_90"}
MIRA_IZQUIERDA = set()
# Cámara (giro en grados, altura): desde arriba en los ejercicios de suelo que de lado no se entienden.
CAMARAS = {
    "deslizamiento_pared": (28, 85), "cadera_9090": (8, 390), "libro_abierto": (0, 430), "aduccion": (10, 140),
    "copenhague": (22, 150), "balanceo_aductor": (38, 230), "rot_toracica": (28, 150), "bird_dog": (-30, 170),
    "plancha_toque": (-38, 170), "paso_lateral": (30, 120), "blocaje_w": (38, 110), "blocaje_pecho": (42, 120),
    "blocaje_raso": (42, 150), "pasos_blocaje": (30, 120), "rot_externa_elastico": (24, 210), "rot_externa_90": (40, 110),
    "yt_boca_abajo": (0, 430),
}
# Colchoneta bajo los ejercicios de suelo: centro (x, z) y medio tamaño.
COLCHONETA = {
    "cadera_9090": (0, 2, 48, 40), "libro_abierto": (-4, 0, 60, 50), "aduccion": (8, 6, 74, 26),
    "copenhague": (6, 4, 68, 22), "balanceo_aductor": (10, 10, 62, 50), "rot_toracica": (-8, 0, 58, 22),
    "bird_dog": (8, 0, 86, 22), "plancha_toque": (-4, 0, 82, 22), "yt_boca_abajo": (2, 0, 72, 48),
}

COLOR = {
    "piel": (0.78, 0.55, 0.42), "camiseta": (0.62, 0.90, 0.10), "short": (0.07, 0.09, 0.14), "short2": (0.10, 0.50, 0.95), "colchoneta": (0.22, 0.24, 0.34),
    "media": (0.90, 0.92, 0.95), "zapato": (0.95, 0.33, 0.16), "pelo": (0.10, 0.07, 0.05),
    "metal": (0.42, 0.45, 0.52), "disco": (0.05, 0.05, 0.07), "cajon": (0.60, 0.40, 0.20),
    "balon": (0.95, 0.38, 0.14), "mochila": (0.82, 0.16, 0.32), "bidon": (0.25, 0.75, 0.95),
    "elastico": (0.95, 0.20, 0.38),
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


def articulaciones(nombre, pose):
    """Devuelve las articulaciones en 3D. Las posturas planas reciben aquí su profundidad."""
    if "lado" in pose:                                  # postura definida directamente en 3D
        v = lambda q: np.array(q, dtype=np.float32)
        cue, cad = v(pose["cue"]), v(pose["cad"])
        lado, cara = normalizar(v(pose["lado"])), normalizar(v(pose["cara"]))
        eje = normalizar(cue - cad)
        return dict(cue=cue, cad=cad, cab=v(pose["cab"]), eje=eje, lado=lado, cara=cara, ancho=(8.0, 5.0),
                    b={1: [v(q) for q in pose["b1"]], -1: [v(q) for q in pose["b2"]]},
                    p={1: [v(q) for q in pose["p1"]], -1: [v(q) for q in pose["p2"]]},
                    pie={s: None for s in (1, -1)})
    frontal = nombre in FRONTALES
    z = 0.0 if frontal else 8.0
    cue, cad, cab = punto(pose["cue"], 0), punto(pose["cad"], 0), punto(pose["cab"], 0)
    frente = -1.0 if nombre in MIRA_IZQUIERDA else 1.0
    eje = normalizar(cue - cad)
    # De frente, b1 y p1 se dibujan a la izquierda de la imagen: su hombro y su cadera van de ese mismo lado.
    lado = np.array([-eje[1], eje[0], 0.0], dtype=np.float32) if frontal else np.array([0, 0, 1.0], dtype=np.float32)
    cara = np.array([0, 0, 1.0], dtype=np.float32) if frontal else np.array([frente, 0, 0], dtype=np.float32)
    # Profundidad opcional de las posturas de frente, para que las manos queden delante del cuerpo.
    za = pose.get("za", (0.0, 0.0))             # codos y manos
    zc = pose.get("zc", (0.0, 0.0))             # cuello y cabeza
    zr = (pose.get("zr", 0.0), 0.0)             # rodillas
    cue[2], cab[2] = zc
    return dict(cue=cue, cad=cad, cab=cab, eje=eje, lado=lado, cara=cara,
                ancho=(10.0, 5.5) if frontal else (7.5, 4.5),
                b={s: [punto(q, s * z * 1.15 + za[i]) for i, q in enumerate(pose[k])] for s, k in ((1, "b1"), (-1, "b2"))},
                p={s: [punto(q, s * z * 0.8 + zr[i]) for i, q in enumerate(pose[k])] for s, k in ((1, "p1"), (-1, "p2"))},
                pie={s: (np.array([0, 0, 1.0]) if frontal else np.array([frente, 0, 0])) for s in (1, -1)})


def escena(nombre, pose):
    """Convierte una postura en primitivas (tipo, material, datos)."""
    frontal = nombre in FRONTALES
    j = articulaciones(nombre, pose)
    cue, cad, cab, eje, lado, cara = (j[k] for k in ("cue", "cad", "cab", "eje", "lado", "cara"))
    largo = np.linalg.norm(cue - cad) or 1.0
    prim = []

    def seg(mat, a, b, r1, r2=None):
        k = 1.22 if mat in ("piel", "camiseta", "short", "short2", "media", "zapato", "pelo") else 1.0
        prim.append(("c", mat, (a, b, r1 * k, (r1 if r2 is None else r2) * k)))

    def hombro(s):
        return cue - eje * 4 + lado * s * j["ancho"][0]

    def pelvis(s):
        return cad + lado * s * j["ancho"][1]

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
    nariz = cara * 7.6 - np.array([0, 0.5, 0], dtype=np.float32)
    seg("piel", cab + nariz * 0.7, cab + nariz, 2.0, 1.2)
    atras = -cara * 1.9 + eje * 3.3
    seg("pelo", cab + atras, cab + atras * 1.15, 6.4, 5.9)

    for s in (1, -1):
        codo, mano = j["b"][s]
        h = hombro(s)
        medio = h + (codo - h) * 0.6
        seg("camiseta", h, medio, 4.7, 3.9)
        seg("piel", medio, codo, 3.7, 3.0)
        seg("piel", codo, mano, 3.2, 2.1)
        seg("piel", mano, mano + (mano - codo) * 0.14, 2.7, 2.2)

        rodilla, pie = j["p"][s]
        c = pelvis(s)
        corte = c + (rodilla - c) * 0.62
        seg("short2" if s == 1 else "short", c, corte, 6.5, 5.3)       # una pierna de cada color
        seg("piel", corte, rodilla, 4.9, 3.8)
        plano = j["pie"][s] is not None
        tobillo = pie + np.array([0, 3.2, 0], dtype=np.float32) if plano else pie
        media = rodilla + (tobillo - rodilla) * 0.55
        seg("piel", rodilla, media, 3.9, 3.7)
        seg("media", media, tobillo, 3.5, 2.6)
        if plano:
            punta = (j["pie"][s] * (6.0 if frontal else 6.5)).astype(np.float32)
            suela = np.array([pie[0], max(pie[1] + 2.4, 2.8), pie[2]], dtype=np.float32)
        else:
            punta = (normalizar(tobillo - rodilla + 1e-6) * 5.5).astype(np.float32)
            suela = tobillo.astype(np.float32)
        seg("zapato", suela - punta * 0.25, suela + punta, 3.1, 2.5)

    for e in pose["extra"]:
        if e[0] == "caja":
            _, x, y, w, h = e
            centro = np.array([x + w / 2 - 100, SUELO - y - h / 2, 0], dtype=np.float32)
            prim.append(("b", "cajon", (centro, np.array([w / 2, h / 2, 17], dtype=np.float32))))
        elif e[0] == "banco":
            _, x, alto, _z = e
            prim.append(("b", "cajon", (np.array([x + 14, alto - 2, 0], dtype=np.float32), np.array([15, 2.5, 13], dtype=np.float32))))
            for dx in (2, 26):
                prim.append(("b", "metal", (np.array([x + dx, (alto - 4) / 2, -11], dtype=np.float32), np.array([1.6, (alto - 4) / 2, 1.6], dtype=np.float32))))
        elif e[0] in ("mochila", "bidon"):
            _, x, y = e
            medio = (11, 13, 9) if e[0] == "mochila" else (6.5, 10, 6.5)
            z_bulto = 0 if frontal else 3
            prim.append(("b", e[0], (np.array([x - 100, SUELO - y, z_bulto], dtype=np.float32), np.array(medio, dtype=np.float32))))
        elif e[0] == "balon":
            _, x, y, r, z_balon = e
            seg("balon", punto((x, y), z_balon), punto((x, y), z_balon) + 0.01, r)
        elif e[0] == "elastico":
            _, x1, y1, z1, x2, y2, z2 = e
            seg("elastico", punto((x1, y1), z1), punto((x2, y2), z2), 1.3)
        elif e[0] == "poste":
            _, x, y, z_poste = e
            seg("metal", punto((x, SUELO), z_poste), punto((x, y), z_poste), 2.0)
        elif e[0] == "linea":
            _, x1, y1, x2, y2 = e
            a, b = punto((x1, y1), 0), punto((x2, y2), 0)
            if x1 == x2 and abs(y2 - y1) > 60:            # pared o poste
                if nombre in ("deslizamiento_pared", "lanz_rotacional", "tenis_pared"):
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


def camara(nombre, objetivo):
    yaw, altura = CAMARAS.get(nombre, (14 if nombre in FRONTALES else -24, 85))
    yaw = np.radians(yaw)
    ojo = objetivo + np.array([np.sin(yaw) * 520, altura, np.cos(yaw) * 520], dtype=np.float32)
    ade = normalizar(objetivo - ojo)
    der = normalizar(np.cross(ade, [0, 1, 0]))
    return ojo, ade, der, np.cross(der, ade)


def proyectar(q, ojo, ade, der, arr, medio):
    """Posición en la imagen, de -1 a 1."""
    v = q - ojo
    z = v @ ade
    return np.array([(v @ der) / z / medio, (v @ arr) / z / (medio * ALTO / ANCHO)])


def render(nombre, pose, objetivo, ancho_vista):
    prim = escena(nombre, pose) + colchoneta(nombre)
    ojo, ade, der, arr = camara(nombre, objetivo)
    medio = ancho_vista / 2 / np.linalg.norm(objetivo - ojo)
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


def puntos_escena(nombre, poses):
    pts = []
    for pose in poses:
        for tipo, _, d in escena(nombre, pose):
            if tipo == "c":
                for q, r in ((d[0], d[2]), (d[1], d[3])):
                    pts += [q + np.eye(3)[k] * r * s for k in range(3) for s in (-1, 1)]
            else:
                pts += [d[0] + d[1] * np.array((x, y, z)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    return np.array(pts, dtype=np.float32)


def colchoneta(nombre):
    if nombre not in COLCHONETA:
        return []
    cx, cz, mx, mz = COLCHONETA[nombre]
    return [("b", "colchoneta", (np.array([cx, 0.8, cz], dtype=np.float32), np.array([mx, 0.8, mz], dtype=np.float32)))]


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
        ancho = max(ancho * float((xy.max(0) - xy.min(0)).max()) / 2 / 0.84, 115.0)
    return objetivo, ancho


def marcar(img, nombre, poses, n, objetivo, ancho):
    """Número del paso y, en el primero, flechas hacia donde se mueve el cuerpo."""
    grande = img.resize((1280, 960), Image.LANCZOS)
    d = ImageDraw.Draw(grande)
    if n == 0:
        ojo, ade, der, arr = camara(nombre, objetivo)
        medio = ancho / 2 / np.linalg.norm(objetivo - ojo)

        def pixel(q):
            x, y = proyectar(q, ojo, ade, der, arr, medio)
            return ((x + 1) * 640, (1 - y) * 480)

        a, b = (articulaciones(nombre, p) for p in poses)
        cand = [(a["b"][s][1], b["b"][s][1]) for s in (1, -1)] + [(a["p"][s][1], b["p"][s][1]) for s in (1, -1)]
        cand += [(a["p"][s][0], b["p"][s][0]) for s in (1, -1)] + [(a["cad"], b["cad"])]
        fijas = {"cadera_9090": [("p", 1, 0), ("p", -1, 0)], "rot_toracica": [("b", 1, 0)],
                 "copenhague": ["cad"], "balanceo_aductor": ["cad"],
                 "marcha": [("p", -1, 0)], "cosaca": ["cad"], "zancada_lat_casa": [("p", 1, 1)]}.get(nombre)
        if fijas:
            cand = [(a[f], b[f]) if isinstance(f, str) else (a[f[0]][f[1]][f[2]], b[f[0]][f[1]][f[2]]) for f in fijas]
        elegidas = []
        for ini, fin in sorted(cand, key=lambda c: -np.linalg.norm(c[1] - c[0])):
            if np.linalg.norm(fin - ini) < 13 or len(elegidas) == 2:
                break
            if not fijas and any(np.linalg.norm(ini - o) < 26 for o, _ in elegidas):
                continue
            elegidas.append((ini, fin))
        for ini, fin in elegidas:
            alza = np.array([0, np.linalg.norm(fin - ini) * 0.35, 0])
            ctl = (ini + fin) / 2 + alza
            pts = [pixel((1 - t) ** 2 * ini + 2 * (1 - t) * t * ctl + t ** 2 * fin) for t in np.linspace(0.08, 0.94, 40)]
            (x1, y1), (x0, y0) = pts[-1], pts[-5]
            u = np.array([x1 - x0, y1 - y0]); u = u / (np.linalg.norm(u) or 1); v = np.array([-u[1], u[0]])
            punta = [tuple(np.array([x1, y1]) + u * 30), tuple(np.array([x1, y1]) + v * 22), tuple(np.array([x1, y1]) - v * 22)]
            d.line(pts, fill=(10, 12, 20), width=20, joint="curve")
            d.polygon(punta, fill=(255, 205, 0), outline=(10, 12, 20), width=4)
            d.line(pts, fill=(255, 205, 0), width=11, joint="curve")
    d.ellipse((28, 28, 124, 124), fill=(198, 255, 61))
    try:
        fuente = ImageFont.truetype("arialbd.ttf", 66)
    except OSError:
        fuente = ImageFont.load_default(66)
    d.text((76, 76), str(n + 1), fill=(10, 14, 23), font=fuente, anchor="mm")
    return grande.resize((640, 480), Image.LANCZOS)


def generar(dibujos, nombres, destino):
    destino.mkdir(parents=True, exist_ok=True)
    for nombre in nombres:
        poses = dibujos[nombre]
        objetivo, ancho = encuadre(nombre, poses)
        for n, pose in enumerate(poses):
            img = marcar(render(nombre, pose, objetivo, ancho), nombre, poses, n, objetivo, ancho)
            img.save(destino / f"{nombre}_{n}.jpg", quality=84, optimize=True)
        print(" ", nombre, flush=True)
