#!/usr/bin/env python3
"""Baut die Übungsversion des Obstkatasters (Volkmar 17.12.2026).

Aus der Anwendung (index.html, js/, data/, assets/ …) und den Übungsdateien in demo/
entsteht ein eigener Ordner für www.hendlberghof.at/kataster-demo/:

  index.html   Einführung mit Rollenwahl (demo/einfuehrung.html)
  app.html     die Anwendung, mit demo/demo-vor.js VOR allem anderen (getrennter
               Gerätespeicher, Ersatz-Server im Browser) und demo/demo.js am Ende
               (Übungsleiste, Rollen, Aufgaben); ohne Service Worker und Manifest
  data/demo_oeffentlich.json   der öffentlich lesbare Kataster-Stand vom Server,
               frisch geholt – private Arten führen zum Abbruch

Die Anwendung selbst wird nicht verändert. Die Übung schickt nie etwas an den Server.

Aufruf:
  python3 tools/demo_bauen.py ZIEL                 aus github-pages (was live ist)
  python3 tools/demo_bauen.py ZIEL --arbeitskopie  aus ~/Hendlberghof/files (zum Testen)
Hochladen: zsh ~/Hendlberghof/umzug-w4y/demo_hochladen.sh
"""
import hashlib
import json
import re
import shutil
import sys
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent          # github-pages
ARBEIT = Path.home() / 'Hendlberghof' / 'files'
API = 'https://www.hendlberghof.at/hofbuch/api.php?aktion=kataster_lesen'
ORDNER = ['js', 'data', 'assets', 'icons', 'arche_pdfs', 'arche_pdfs_birnen']
DEMO_DATEIEN = ['demo-vor.js', 'demo.js', 'demo.css', 'einfuehrung.html']


def abbruch(text):
    print(f'Abbruch: {text}')
    sys.exit(1)


def private_arten(hofsync):
    """Arten, die nur angemeldet lesbar sind – aus hofsync.js, damit die Liste nie veraltet."""
    arten = set(re.findall(r"_hofState\('\w+', '(kataster_\w+)'[^)]*privat: true", hofsync))
    arten |= set(re.findall(r"_hofPruef\('\w+', '(kataster_\w+)'", hofsync))
    if len(arten) < 10:
        abbruch(f'private Arten in hofsync.js nicht gefunden ({sorted(arten)})')
    return arten


def oeffentlich_holen(privat):
    req = urllib.request.Request(API, headers={'X-Ansatzbuch': '1', 'User-Agent': 'kataster-demo-bau'})
    with urllib.request.urlopen(req, timeout=30) as r:
        j = json.load(r)
    if j.get('rolle'):
        abbruch('der Server meldet eine Anmeldung – die Übung darf nur den öffentlichen Stand bekommen')
    eintraege = j.get('eintraege')
    if not isinstance(eintraege, list) or len(eintraege) < 50:
        abbruch(f'unerwartete Antwort vom Server ({len(eintraege or [])} Einträge)')
    falsch = sorted({e.get('art') for e in eintraege} & privat)
    if falsch:
        abbruch(f'private Arten im öffentlichen Stand: {falsch}')
    return {'quelle': 'öffentlicher Stand von www.hendlberghof.at/kataster', 'jetzt': j.get('jetzt'),
            'eintraege': [e for e in eintraege if not e.get('geloescht')]}


def app_umbauen(html, v):
    def ersetze(muster, neu, text, n=1):
        text2, anzahl = re.subn(muster, neu, text)
        if anzahl != n:
            abbruch(f'„{muster}“ {anzahl}× statt {n}× gefunden – index.html hat sich geändert, demo_bauen.py anpassen')
        return text2
    html = ersetze(r'<link rel="manifest" href="manifest.json">\n?', '', html)
    html = ersetze(r'<meta name="apple-mobile-web-app-capable" content="yes">\n?', '', html)
    html = ersetze(r'<title>[^<]*</title>', '<title>Übung – Hendlberghof Obstdatenbank</title>', html)
    html = ersetze(r'</head>', f'<link rel="stylesheet" href="demo/demo.css?v={v}">\n</head>', html)
    html = ersetze(r'<body>', f'<body>\n<script src="demo/demo-vor.js?v={v}"></script>', html)
    html = ersetze(r"if\('serviceWorker' in navigator\)", "if(false && 'serviceWorker' in navigator)", html)
    html = ersetze(r'(<script src="js/auswahl\.js\?v=\d+"></script>)', rf'\1\n<script src="demo/demo.js?v={v}"></script>', html)
    # Gegenprobe: demo-vor.js steht vor jedem anderen Skript
    erstes = re.search(r'<script\b[^>]*>', html[html.index('<body>'):])
    if not erstes or 'demo-vor.js' not in erstes.group(0):
        abbruch('demo-vor.js ist nicht das erste Skript im <body>')
    if re.search(r'<script\b', html[:html.index('<body>')]):
        abbruch('im <head> steht ein Skript – es liefe vor demo-vor.js')
    return html


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if len(args) != 1:
        print(__doc__)
        sys.exit(2)
    ziel = Path(args[0]).expanduser().resolve()
    quelle = ARBEIT if '--arbeitskopie' in sys.argv else REPO
    index = quelle / ('Hendlberghof_Obstdatenbank.html' if quelle == ARBEIT else 'index.html')
    demo = quelle / 'demo'
    for d in DEMO_DATEIEN:
        if not (demo / d).is_file():
            abbruch(f'{demo / d} fehlt')
    if ziel in (REPO, ARBEIT) or REPO in ziel.parents or ARBEIT in ziel.parents:
        abbruch(f'{ziel} ist kein Ziel für die Übung')

    privat = private_arten((quelle / 'js' / 'hofsync.js').read_text(encoding='utf-8'))
    oeff = oeffentlich_holen(privat)

    v_app = re.search(r'js/kern\.js\?v=(\d+)', index.read_text(encoding='utf-8')).group(1)
    h = hashlib.sha256(b''.join((demo / d).read_bytes() for d in DEMO_DATEIEN)).hexdigest()[:8]
    v = f'{v_app}-{h}'

    ziel.mkdir(parents=True, exist_ok=True)
    for d in ORDNER:
        q = quelle / d
        if not q.exists():
            q = REPO / d          # Arbeitskopie: große Ordner liegen nur in github-pages
        shutil.copytree(q, ziel / d, dirs_exist_ok=True, symlinks=False,
                        ignore=shutil.ignore_patterns('.DS_Store', '._*'))
    (ziel / 'demo').mkdir(exist_ok=True)
    for d in ['demo-vor.js', 'demo.js', 'demo.css']:
        shutil.copy2(demo / d, ziel / 'demo' / d)
    (ziel / 'app.html').write_text(app_umbauen(index.read_text(encoding='utf-8'), v), encoding='utf-8')
    (ziel / 'index.html').write_text((demo / 'einfuehrung.html').read_text(encoding='utf-8').replace('__V__', v), encoding='utf-8')
    (ziel / 'data' / 'demo_oeffentlich.json').write_text(json.dumps(oeff, ensure_ascii=False), encoding='utf-8')
    for alt in ['sw.js', 'manifest.json']:
        if (ziel / alt).exists():
            abbruch(f'{ziel / alt} liegt im Ziel – die Übung darf keinen Service Worker haben')
    print(f'Übung gebaut: {ziel} (Version {v}, {len(oeff["eintraege"])} öffentliche Einträge, Quelle {quelle.name})')


if __name__ == '__main__':
    main()
