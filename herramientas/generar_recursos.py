"""Genera los recursos de la app a partir de data/programa.json.

- Descarga de free-exercise-db las fotos de cada ejercicio con "foto".
- Dibuja las ilustraciones SVG de cada ejercicio con "dibujo".
- Crea los íconos de la app.

Uso (desde la carpeta del proyecto):
    python herramientas/generar_recursos.py
Requiere Pillow (pip install pillow).
"""
import io
import json
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw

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
    "paso_lateral": [
        de_pie(x=76, dy=14, brazos=(((-22, 62), (-20, 74)), ((22, 62), (20, 74))), piernas=((-18, 108, -16), (18, 108, 16))),
        de_pie(x=118, dy=14, brazos=(((-22, 62), (-20, 74)), ((22, 62), (20, 74))), piernas=((-28, 112, -38), (20, 108, 20))),
    ],
    "puntas": [
        P((110, 46), (104, 60), (82, 98), ((84, 80), (62, 96)), ((90, 82), (68, 100)), ((114, 106), (102, 138)), ((120, 108), (110, 138))),
        P((100, 14), (100, 30), (100, 70), ((110, 16), (118, 2)), ((106, 18), (112, 3)), ((102, 100), (102, 128)), ((108, 100), (110, 128)), [linea(102, 128, 110, 138), linea(110, 128, 118, 138)]),
    ],
    "zancada_lateral": [
        de_pie(brazos=(((-8, 62), (-2, 70)), ((8, 62), (2, 70))), extra=[peso(100, 72, 8)]),
        P((124, 40), (122, 56), (114, 98), ((116, 78), (132, 84)), ((138, 76), (134, 86)), ((150, 108), (148, 138)), ((82, 118), (50, 138)), [peso(134, 88, 8)]),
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

FONDO, TINTA, ATRAS, OBJETO = "#eef2f0", "#14332a", "#5f8f7f", "#c2621c"


def partes(p):
    """Lista de primitivas en orden de dibujo."""
    out = [("l", [(8, 141), (192, 141)], "#9aa8a3", 2)]
    for e in p["extra"]:
        if e[0] == "caja":
            out.append(("r", e[1:], OBJETO))
        elif e[0] == "linea":
            out.append(("l", [(e[1], e[2]), (e[3], e[4])], OBJETO, 4))
    out.append(("l", [p["cue"], *p["b2"]], ATRAS, 7))
    out.append(("l", [p["cad"], *p["p2"]], ATRAS, 8))
    out.append(("l", [p["cue"], p["cad"]], TINTA, 11))
    out.append(("l", [p["cad"], *p["p1"]], TINTA, 9))
    out.append(("l", [p["cue"], *p["b1"]], TINTA, 7))
    out.append(("c", p["cab"], 11, TINTA))
    for e in p["extra"]:
        if e[0] == "peso":
            out.append(("c", (e[1], e[2]), e[3], OBJETO))
    return out


def a_svg(p):
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 150" width="600" height="450">',
         f'<rect width="200" height="150" fill="{FONDO}"/>']
    for q in partes(p):
        if q[0] == "l":
            pts = " ".join(f"{x:g},{y:g}" for x, y in q[1])
            s.append(f'<polyline points="{pts}" fill="none" stroke="{q[2]}" stroke-width="{q[3]}" stroke-linecap="round" stroke-linejoin="round"/>')
        elif q[0] == "c":
            s.append(f'<circle cx="{q[1][0]:g}" cy="{q[1][1]:g}" r="{q[2]}" fill="{q[3]}"/>')
        else:
            x, y, w, h = q[1]
            s.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="{q[2]}"/>')
    s.append("</svg>")
    return "".join(s)


def a_png(p, k=2):
    im = Image.new("RGB", (200 * k, 150 * k), FONDO)
    d = ImageDraw.Draw(im)
    for q in partes(p):
        if q[0] == "l":
            pts = [(x * k, y * k) for x, y in q[1]]
            d.line(pts, fill=q[2], width=q[3] * k, joint="curve")
            r = q[3] * k / 2
            for x, y in (pts[0], pts[-1]):
                d.ellipse((x - r, y - r, x + r, y + r), fill=q[2])
        elif q[0] == "c":
            (x, y), r = q[1], q[2]
            d.ellipse(((x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k), fill=q[3])
        else:
            x, y, w, h = q[1]
            d.rectangle((x * k, y * k, (x + w) * k, (y + h) * k), fill=q[2])
    return im


def dibujos(ejercicios, vista=None):
    destino = RAIZ / "img" / "dibujos"
    destino.mkdir(parents=True, exist_ok=True)
    usados = [e["dibujo"] for e in ejercicios.values() if "dibujo" in e]
    for nombre in usados:
        if nombre not in DIBUJOS:
            print(f"  AVISO: no hay dibujo definido para '{nombre}'")
            continue
        for n, p in enumerate(DIBUJOS[nombre]):
            (destino / f"{nombre}_{n}.svg").write_text(a_svg(p), encoding="utf-8")
    if vista:  # hoja de revisión en PNG
        hoja = Image.new("RGB", (4 * 620, ((len(usados) + 3) // 4) * 170), "white")
        d = ImageDraw.Draw(hoja)
        for i, nombre in enumerate(usados):
            x, y = (i % 4) * 620, (i // 4) * 170
            d.text((x + 4, y + 2), nombre, fill="black")
            for n, p in enumerate(DIBUJOS[nombre]):
                hoja.paste(a_png(p, k=1).resize((200, 150)), (x + 4 + n * 204, y + 16))
        hoja.crop((0, 0, hoja.width, hoja.height)).save(vista)


def iconos():
    destino = RAIZ / "icons"
    destino.mkdir(exist_ok=True)

    def icono(t, margen):
        k = t * 4
        im = Image.new("RGB", (k, k), "#0d5c46")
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
        trazo([(36, 80), (44, 66), (52, 56), (62, 40), (72, 30)], "#ffd23f", 8)  # arquero volando
        trazo([(52, 56), (60, 64), (56, 80)], "#ffd23f", 7)
        x, y = pt(55, 36)
        d.ellipse((x - 7 * u, y - 7 * u, x + 7 * u, y + 7 * u), fill="#ffd23f")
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
    dibujos(ej, vista=sys.argv[1] if len(sys.argv) > 1 else None)
    iconos()
    print("Recursos generados.")
