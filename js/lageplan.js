/* lageplan.js — Hendlberghof Obstdatenbank
   Lageplan: Bild- und Satellitenebene, GPS-Umrechnung, Stecknadeln, Zoom

   Aus einer einzelnen Datei herausgeloest (F6). Die Ladereihenfolge in
   index.html entspricht exakt der frueheren Reihenfolge im Script-Block und
   darf nicht veraendert werden: Ueber Dateigrenzen hinweg gibt es kein
   Hoisting mehr, und start.js setzt window.__dataReadyPromise, das berater.js
   beim Laden bereits liest. */

/* ---------- Lageplan ---------- */
let placeMode = false;
let selectedForPlacement = '';
let currentImage = 'lageplan';

const SECTION_PHOTOS = [
  // { id: 'swale', label: 'Swale', src: 'assets/images/swale.jpg', row: 'Swale' },
  // { id: 'weg1', label: 'Weg 1', src: 'assets/images/weg1.jpg', row: 'Weg1 Oben' },
];

/* ---------- Naive GPS → % Conversion ---------- */
const NAIVE_GPS_REF = { lat: 48.0696, lng: 15.844, xPct: 50, yPct: 50, scaleM: 120 };

function gpsToPercent(lat, lng) {
  const R = 6371000;
  const dLat = (lat - NAIVE_GPS_REF.lat) * Math.PI / 180;
  const dLng = (lng - NAIVE_GPS_REF.lng) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(NAIVE_GPS_REF.lat*Math.PI/180) * Math.cos(lat*Math.PI/180) * Math.sin(dLng/2)**2;
  const dist = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  const bearing = Math.atan2(
    Math.sin(dLng) * Math.cos(lat*Math.PI/180),
    Math.cos(NAIVE_GPS_REF.lat*Math.PI/180) * Math.sin(lat*Math.PI/180) -
    Math.sin(NAIVE_GPS_REF.lat*Math.PI/180) * Math.cos(lat*Math.PI/180) * Math.cos(dLng)
  );
  const dx = dist * Math.sin(bearing);
  const dy = -dist * Math.cos(bearing);
  return { x: NAIVE_GPS_REF.xPct + (dx / NAIVE_GPS_REF.scaleM) * 100, y: NAIVE_GPS_REF.yPct + (dy / NAIVE_GPS_REF.scaleM) * 100 };
}

function percentToGps(xPct, yPct) {
  const dx = (xPct - NAIVE_GPS_REF.xPct) / 100 * NAIVE_GPS_REF.scaleM;
  const dy = (yPct - NAIVE_GPS_REF.yPct) / 100 * NAIVE_GPS_REF.scaleM;
  const lat = NAIVE_GPS_REF.lat - dy / 110540;
  const lng = NAIVE_GPS_REF.lng + dx / (111320 * Math.cos(NAIVE_GPS_REF.lat * Math.PI / 180));
  return { lat, lng };
}

/* ---------- Ansicht: Karte oder altes Foto (v122) ----------
   Seit v122 ist die Karte (Luftbild 2023 über basemap.at) die Hauptansicht.
   Das alte Drohnenfoto mit den Pflanzreihen bleibt eine Saison lang
   umschaltbar und fällt nach dem nächsten eigenen Flug weg (Volkmar 26.10.2026). */
function initFotoSelect() {
  mapLayer = (typeof L === 'undefined') ? 'foto' : 'sat';
  document.getElementById('map-wrap').style.display = mapLayer==='foto' ? '' : 'none';
  document.getElementById('sat-map').style.display = mapLayer==='sat' ? 'block' : 'none';
  lageAnsichtKnoepfe();
}

function lageAnsichtKnoepfe(){
  document.querySelectorAll('#lp-ansicht button').forEach(b => {
    const aktiv = b.dataset.ansicht === mapLayer;
    b.classList.toggle('aktiv', aktiv);
    b.setAttribute('aria-pressed', aktiv);
  });
  const kartenFilter = document.getElementById('lp-filter');
  if(kartenFilter) kartenFilter.style.display = mapLayer === 'sat' ? '' : 'none';
  const legende = document.getElementById('lp-legende');
  if(legende) legende.style.display = mapLayer === 'sat' ? '' : 'none';
  const pdf = document.getElementById('lp-pdf');
  if(pdf) pdf.style.display = mapLayer === 'foto' ? '' : 'none';
}

function switchToImage(imgId) {
  if (!imgId) return;
  if (imgId === 'sat') { setMapLayer('sat'); return; }
  currentImage = imgId;
  if (mapLayer === 'sat') setMapLayer('foto');
  const img = document.getElementById('map-img');
  const src = imgId === 'lageplan' ? 'assets/images/lageplan.jpg' : (SECTION_PHOTOS.find(s => s.id === imgId)?.src || 'assets/images/lageplan.jpg');
  if(img.getAttribute('src') === src){ renderPins(); return; }
  img.style.transition = 'opacity 0.15s';
  img.style.opacity = '0.3';
  setTimeout(() => { img.src = src; img.onload = () => { img.style.opacity = '1'; renderPins(); }; }, 150);
}
/* Baumwahl als Suchfeld (v124): Nummer oder Sorte tippen, der Baum wird
   vorgeschlagen. Zuerst Bäume ohne Lage, dann die mit „Lage ungefähr“ – auch
   sie lassen sich so per GPS oder Antippen genau setzen. */
function _wahlText(t, ungefaehr){ return `${t.id} — ${baumSortenText(t)}${ungefaehr ? ' (ungefähr)' : ''}`; }
function renderUnplacedSelect(){
  const liste = document.getElementById('unplaced-liste');
  if(!liste) return;
  if(_setzListe){
    liste.innerHTML = _setzOffen().map(id => `<option value="${escAttr(_wahlText(getTree(id), false))}"></option>`).join('');
    return;
  }
  const isSat = mapLayer === 'sat';
  const nachId = (a, b) => a.id.localeCompare(b.id, 'de', {numeric: true});
  const offen = getAllTrees().filter(t => isSat ? !(state.satPositions||{})[t.id] : !state.positions[t.id]);
  const ungefaehr = t => isSat && typeof kartenPos === 'function' && !!kartenPos(t.id);
  const sortiert = offen.filter(t => !ungefaehr(t)).sort(nachId).concat(offen.filter(ungefaehr).sort(nachId));
  liste.innerHTML = sortiert.map(t => `<option value="${escAttr(_wahlText(t, ungefaehr(t)))}"></option>`).join('');
}
function _baumAusWahl(text){
  const id = String(text || '').split(' — ')[0].trim();
  return id && getTree(id) ? id : '';
}
var sel2 = document.getElementById('unplaced-select');
if(sel2) ['input', 'change'].forEach(ereignis => sel2.addEventListener(ereignis, e=>{
  const id = _baumAusWahl(e.target.value);
  if(id === selectedForPlacement && ereignis === 'change') return;
  selectedForPlacement = id;
  if(selectedForPlacement){
    placeMode = true;
    setzZoom(id);
    if(satMap) satMap.dragging.disable();
    document.getElementById('place-mode-label').textContent = 'Baum setzen';
    document.getElementById('place-status').textContent = 'Auf Karte klicken, um den Baum zu positionieren.';
  } else {
    placeMode = false;
    if(satMap) satMap.dragging.enable();
    document.getElementById('place-mode-label').textContent = 'Position setzen';
    document.getElementById('place-status').textContent = '';
  }
}));

/* ---------- Setzen aus der Liste „Ohne Standort“ (v137) ----------
   Die Stecknadel in der Liste (oder in der Baumkarte) öffnet den Lageplan mit
   dem Baum im Suchfeld. Aus der Liste zeigt das Suchfeld nur deren Bäume, und
   nach jedem Setzen steht schon der nächste drin. Ist der letzte gesetzt,
   geht es zurück zum Kataster (Volkmar 27.10.2026). */
const _mitFinger = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
function _setzOffen(){
  return (_setzListe || []).filter(id => { const t = getTree(id); return t && katOhneStandort(t); });
}
function setzKnopfZeigen(){
  const k = document.getElementById('btn-naechster');
  if(k) k.style.display = _setzListe && _setzOffen().length > 1 ? '' : 'none';
}
function setzListeBeenden(){ setzKnopfZeigen(); }

/* Zoom auf den Standort beim Setzen (v138, statt Zuordnungstabelle):
   gleichnamige Kartenfläche → schon gesetzte Bäume mit demselben Standort
   → ganzer Hof. Eine Fläche „Böschung 3“ einzeichnen genügt also. */
const _stdName = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
function setzZoom(id){
  if(typeof L === 'undefined' || mapLayer !== 'sat') return;
  ladeLageDaten().then(() => {
    initSatMap();
    if(!satMap) return;
    _satErstmals = false;
    const t = getTree(id);
    const name = _stdName(t && t.standort_zeile);
    const flaeche = name && kartenObjekte().find(o => o.geo && _stdName(o.name) === name);
    if(flaeche){ satMap.fitBounds(flaeche.geo, {padding: [24, 24], maxZoom: 20}); return; }
    const nachbarn = !name ? [] : getAllTrees()
      .filter(b => b.id !== id && _stdName(b.standort_zeile) === name)
      .map(b => kartenPos(b.id)).filter(Boolean);
    if(nachbarn.length){ satMap.fitBounds(nachbarn.map(p => [p.lat, p.lng]), {padding: [40, 40], maxZoom: 20}); return; }
    lageGanzerHof();
  });
}

function baumZumSetzen(id, vorweg, ohneZoom){
  const t = getTree(id);
  if(!t) return;
  if(!ohneZoom) setzZoom(id);
  selectedForPlacement = id;
  placeMode = true;
  if(satMap) satMap.dragging.disable();
  document.getElementById('unplaced-select').value = _wahlText(t, false);
  document.getElementById('place-mode-label').textContent = 'Baum setzen';
  const wie = _mitFinger() && mapLayer === 'sat' ? 'auf die Karte tippen oder „Per GPS setzen“.' : 'auf die Karte klicken.';
  document.getElementById('place-status').textContent = [vorweg, `${t.id} ${baumSortenText(t)}: ${wie}`].filter(Boolean).join(' ');
  setzKnopfZeigen();
}
function positionSetzen(id, ausListe){
  const aktiv = document.querySelector('.tab-btn.active');
  const vorher = aktiv && aktiv.dataset.tab !== 'lageplan' ? aktiv.dataset.tab : 'baumkataster';
  const liste = ausListe ? getFilteredBaumRows().filter(katOhneStandort).map(t => t.id) : null;
  closeModal();
  activateTab('lageplan');
  _setzListe = liste;
  _lageplanZurueck = ausListe ? {liste: true, tab: vorher} : {id, tab: vorher};
  renderLageplanZurueck();
  if(mapLayer !== 'sat' && typeof L !== 'undefined') setMapLayer('sat');
  renderUnplacedSelect();
  baumZumSetzen(id);
}
function setzNaechster(){
  const offen = _setzOffen();
  if(!offen.length) return;
  baumZumSetzen(offen[(offen.indexOf(selectedForPlacement) + 1) % offen.length]);
}
/* Gemeinsamer Abschluss für Antippen (Karte, Foto) und GPS. */
function nachDemSetzen(gesetzt, meldung){
  placeMode = false;
  selectedForPlacement = '';
  if(satMap) satMap.dragging.enable();
  document.getElementById('unplaced-select').value = '';
  document.getElementById('place-mode-label').textContent = 'Position setzen';
  document.getElementById('place-status').textContent = meldung;
  renderUnplacedSelect();
  if(!_setzListe){ setzKnopfZeigen(); return; }
  const offen = _setzOffen();
  if(offen.length){
    /* der nächste nach dem gesetzten, in der Reihenfolge der Liste */
    const ab = _setzListe.indexOf(gesetzt);
    const reihe = _setzListe.slice(ab + 1).concat(_setzListe.slice(0, ab + 1));
    const naechster = reihe.find(x => offen.includes(x));
    /* gleicher Standort: Ausschnitt lassen, man hat vielleicht näher herangezoomt */
    const gleich = _stdName((getTree(gesetzt) || {}).standort_zeile) === _stdName((getTree(naechster) || {}).standort_zeile);
    baumZumSetzen(naechster, meldung, gleich);
    return;
  }
  const alleGesetzt = !getAllTrees().some(katOhneStandort);
  _setzListe = null;
  setzKnopfZeigen();
  _lageplanZurueck = null;
  renderLageplanZurueck();
  showToast(alleGesetzt ? 'Alle Bäume haben jetzt einen Standort.' : 'Alle Bäume dieser Liste haben jetzt einen Standort.', 'success', 4000);
  activateTab('baumkataster');
  katArtWaehlen(alleGesetzt ? '' : '__ohne');
}

document.getElementById('btn-place-mode').addEventListener('click', ()=>{
  placeMode = !placeMode;
  if(satMap) satMap.dragging.enable();
  document.getElementById('place-mode-label').textContent = placeMode? 'Modus aktiv – Klick auf Karte' : 'Position setzen';
  document.getElementById('place-status').textContent = placeMode? 'Baum auswählen, dann auf die Karte klicken.' : '';
  if(placeMode) renderUnplacedSelect();
  renderSatMarkers();
});

function mapAspect(){
  const img = document.getElementById('map-img');
  return (img && img.naturalWidth>0 && img.naturalHeight>0)? img.naturalWidth/img.naturalHeight : 1;
}

/* ---------- Karte: Luftbild 2023, Flächen, Bäume (v122) ----------
   Grundkarte basemap.at, darüber das eigene Luftbild der Vermessung 2023 als
   Kacheln (assets/ortho2023, Zoom 15–21, erzeugt mit tools/ortho_kacheln.py).
   Bäume stehen mit ihren Koordinaten in state.satPositions. Bäume, die bisher
   nur auf dem alten Foto standen, sind aus dem Foto umgerechnet
   (data/lage_ungefaehr.json) und tragen den Vermerk „Lage ungefähr“, bis jemand
   sie auf der Karte zurechtzieht. Die Linien in data/flaechen.json sind Bestand
   (Wege, Swale, Grenze); die Flächen zeichnet Volkmar selbst („Mein Konzept“). */
let satMap = null;
let satMarkers = [];
let satMarkerById = {};
let mapLayer = 'foto';
let LAGE_UNGEFAEHR = {};
let FLAECHEN = null;        /* data/flaechen.json: {quelle, objekte} */
let _lageDatenPromise = null;
let _flaechenEbene = null;
let _flaecheAktiv = null;   /* ID des markierten Kartenobjekts */

/* Farbe je Obstart (v144, Volkmar): gedämpft, damit die weiße Nummer darauf lesbar bleibt.
   Gilt für Stecknadeln, Legende und Suchtreffer im Kataster. */
const KARTEN_FARBE_SONST = '#6E6257';
const KARTEN_FARBEN = {apfel:'#A8322D', birne:'#3F7D3F', walnuss:'#8A6A1E', hasel:'#8A6A1E', nuss:'#8A6A1E', maroni:'#8A6A1E',
  zwetschke:'#5E3A86', pflaume:'#5E3A86', ringlotte:'#5E3A86', kirsch:'#A8406A', kirsche:'#A8406A', weichsel:'#A8406A',
  quitte:'#B8991F', marille:'#C47A1E', pfirsich:'#C47A1E', che:KARTEN_FARBE_SONST, mispel:KARTEN_FARBE_SONST, maulbeere:KARTEN_FARBE_SONST, sonstige:KARTEN_FARBE_SONST};
const FLAECHEN_FARBEN = {
  'Agroforst':'#E8A33D', 'Extensive Obstfläche / Grünland':'#E6D35A', 'Grünland':'#8FD16A',
  'Acker / Wechselwiese':'#D98A5F', 'Acker, Garten, terrassiert':'#C7835E', 'Bewirtschaftungsstreifen':'#D49AE6',
  'Hecke':'#6FCF7F', 'Böschung':'#7FE0D2', 'Swale':'#6FB7E8', 'Verdunstungsmulde':'#6FB7E8',
  'Feuchtwiese':'#7FB3C8', 'Bruchwald, Ökofläche':'#8CC2A4', 'Hausteich':'#7C93E8'
};

function ladeLageDaten(){
  if(!_lageDatenPromise){
    const json = url => fetch(url).then(r => { if(!r.ok) throw new Error(url + ' ' + r.status); return r.json(); });
    _lageDatenPromise = Promise.all([
      json('data/lage_ungefaehr.json').then(d => { LAGE_UNGEFAEHR = d.baeume || {}; }).catch(() => {}),
      json('data/flaechen.json').then(d => { FLAECHEN = d; }).catch(() => {})
    ]);
  }
  return _lageDatenPromise;
}

/* Lage eines Baums auf der Karte: gesetzt (satPositions) vor umgerechnet.
   Die Umrechnung gilt nur, solange der Baum auf dem alten Foto steht – wer dort
   die Stecknadel entfernt, nimmt ihn auch von der Karte. */
function kartenPos(id){
  const p = (state.satPositions || {})[id];
  if(p && p.lat && p.lng) return {lat: p.lat, lng: p.lng, ungefaehr: false};
  const u = LAGE_UNGEFAEHR[id];
  if(u && (state.positions || {})[id]) return {lat: u[0], lng: u[1], ungefaehr: true};
  return null;
}

function setMapLayer(layer){
  if(layer==='sat' && typeof L === 'undefined'){
    showToast('Die Karte braucht Internet – das Foto bleibt offen.', 'error');
    layer = 'foto';
  }
  mapLayer = layer;
  document.getElementById('map-wrap').style.display = layer==='foto'? '' : 'none';
  document.getElementById('sat-map').style.display = layer==='sat'? 'block' : 'none';
  lageAnsichtKnoepfe();
  if(layer==='sat'){
    initSatMap();
  } else {
    if(_kb) kbEnde();
    placeMode = false;
    if(satMap) satMap.dragging.enable();
    lageScale = 1; lageTx = 0; lageTy = 0; _lageApplyTransform();
    renderPins();
  }
  applyEditModeUI();
  renderUnplacedSelect();
}

/* ---------- Ebenen (v124) ----------
   Ein Knopf oben rechts in der Karte: Grundbild (eigenes Luftbild 2023 oder
   basemap.at) und Ebenen darüber (Foto mit Reihen samt Deckkraft, Wege &
   Swale, Mein Konzept, Höhenlinien, Bäume). Die Wahl merkt sich jedes Gerät selbst. */
const EBENEN_KEY = 'hendlberghof_kartenebenen';
const FOTO_GRENZEN = [[48.06945, 15.84287], [48.07116, 15.84452]];
let _ebenen = null;
let _ebenenOffen = false;
const _ebenenWahl = {grund: 'hof', foto: true, fotoDeckkraft: 85, bestand: true, konzept: true, hoehen: false, baeume: true, namen: true};
let _hoehenEbene = null;
let _hoehenPromise = null;
try { Object.assign(_ebenenWahl, JSON.parse(localStorage.getItem(EBENEN_KEY) || '{}')); } catch(e){}

function ebenenMerken(){ try { localStorage.setItem(EBENEN_KEY, JSON.stringify(_ebenenWahl)); } catch(e){} }

function ebenenAnwenden(){
  if(!_ebenen) return;
  const an = (l, ja) => { if(ja && !satMap.hasLayer(l)) l.addTo(satMap); if(!ja && satMap.hasLayer(l)) l.remove(); };
  an(_ebenen.hof, _ebenenWahl.grund === 'hof');
  an(_ebenen.foto, _ebenenWahl.foto);
  _ebenen.foto.setOpacity(_ebenenWahl.fotoDeckkraft / 100);
  if(_ebenen.foto._container) _ebenen.foto.bringToFront();
  satMap.getContainer().classList.toggle('lp-ohne-namen', !_ebenenWahl.namen);
  if(_ebenenWahl.hoehen) hoehenZeigen();
  else if(_hoehenEbene) _hoehenEbene.remove();
  if(_ebenenWahl.hoehen !== _hoehenQuelleAn && satMap.attributionControl){
    _hoehenQuelleAn = _ebenenWahl.hoehen;
    satMap.attributionControl[_hoehenQuelleAn ? 'addAttribution' : 'removeAttribution'](HOEHEN_QUELLE);
  }
}

/* Höhenlinien aus dem Geländemodell des BEV (data/hoehenlinien.json, tools/hoehenlinien_bev.py,
   seit v146): Boden ohne Bäume und Häuser, 5-m-Abstand, jede 10-m-Linie kräftiger und einmal
   beschriftet. Geladen wird erst, wenn jemand die Ebene einschaltet. CC BY 4.0 verlangt die
   Quellenangabe, sie steht unten in der Karte, solange die Ebene an ist. */
const HOEHEN_QUELLE = 'Höhenlinien © BEV (CC BY 4.0)';
let _hoehenQuelleAn = false;
function hoehenZeigen(){
  if(_hoehenEbene){ if(!satMap.hasLayer(_hoehenEbene)) _hoehenEbene.addTo(satMap); return; }
  if(!_hoehenPromise){
    _hoehenPromise = fetch('data/hoehenlinien.json').then(r => { if(!r.ok) throw new Error(r.status); return r.json(); });
  }
  _hoehenPromise.then(d => {
    if(_hoehenEbene || !_ebenenWahl.hoehen) return;
    const renderer = L.canvas({padding: .5});
    _hoehenEbene = L.layerGroup();
    (d.linien || []).forEach(({h, geo}) => {
      const zehner = h % 10 === 0;
      let laengste = null, laenge = 0;
      geo.forEach(pts => {
        L.polyline(pts, {renderer, color: '#F1EDE2', weight: zehner ? 1.4 : .7, opacity: zehner ? .85 : .6, interactive: false}).addTo(_hoehenEbene);
        if(zehner && pts.length > laenge){ laenge = pts.length; laengste = pts; }
      });
      if(laengste){
        const mitte = laengste[Math.floor(laengste.length / 2)];
        L.tooltip({permanent: true, direction: 'center', className: 'lp-hoehe', interactive: false}).setLatLng(mitte).setContent(`${h} m`).addTo(_hoehenEbene);
      }
    });
    if(_ebenenWahl.hoehen) _hoehenEbene.addTo(satMap);
  }).catch(() => showToast('Höhenlinien nicht ladbar – Internet nötig.', 'error'));
}

function renderEbenenKnopf(){
  const box = document.getElementById('lp-ebenen');
  if(!box) return;
  const w = _ebenenWahl;
  const symbol = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 4 3 9l9 5 9-5z"/><path d="m3 14 9 5 9-5"/></svg>`;
  const kreuz = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`;
  if(!_ebenenOffen){
    box.innerHTML = `<button type="button" class="lp-ebenen-knopf" title="Ebenen" aria-label="Ebenen" aria-expanded="false" onclick="ebenenOeffnen(true)">${symbol}</button>`;
    return;
  }
  const radio = (wert, text) => `<label><input type="radio" name="lp-grund" value="${wert}"${w.grund === wert ? ' checked' : ''} onchange="ebeneSetzen('grund', '${wert}')"> ${text}</label>`;
  const haken = (key, text) => `<label><input type="checkbox"${w[key] ? ' checked' : ''} onchange="ebeneSetzen('${key}', this.checked)"> ${text}</label>`;
  box.innerHTML = `<div class="lp-ebenen-feld">
      <div class="lp-ebenen-kopf"><span>Ebenen</span><button type="button" class="lp-ebenen-zu" title="Schließen" aria-label="Schließen" onclick="ebenenOeffnen(false)">${kreuz}</button></div>
      <div class="lp-ebenen-titel">Grundbild</div>
      ${radio('hof', 'Luftbild Hof 2023')}
      ${radio('basis', 'Luftbild Österreich 2023')}
      <div class="lp-ebenen-titel">Darüber</div>
      ${haken('foto', 'Foto mit Reihen (ca. 2024)')}
      <label class="lp-ebenen-regler">Deckkraft<input type="range" min="0" max="100" step="5" value="${w.fotoDeckkraft}" oninput="ebeneSetzen('fotoDeckkraft', +this.value)"${w.foto ? '' : ' disabled'}></label>
      ${haken('bestand', 'Wege &amp; Swale')}
      ${haken('konzept', 'Mein Konzept')}
      ${haken('hoehen', 'Höhenlinien (5 m)')}
      ${haken('baeume', 'Bäume')}
      ${haken('namen', 'Namen der Flächen &amp; Wege')}
    </div>`;
}

function ebenenOeffnen(offen){
  _ebenenOffen = !!offen;
  renderEbenenKnopf();
}

function ebeneSetzen(key, wert){
  _ebenenWahl[key] = wert;
  ebenenMerken();
  if(key === 'grund' || key === 'foto' || key === 'fotoDeckkraft' || key === 'hoehen' || key === 'namen') ebenenAnwenden();
  if(key === 'foto'){ const r = document.querySelector('.lp-ebenen-regler input'); if(r) r.disabled = !wert; }
  if(key === 'bestand' || key === 'konzept'){
    if(_flaecheAktiv){ const o = kartenObjekt(_flaecheAktiv); if(o && !_ebenenWahl[o.ebene]) objektMarkieren(null); }
    zeichneKarte();
    renderLageFilter();
  }
  if(key === 'baeume') renderSatMarkers();
  if(key === 'namen') namenEntzerren();
}

function initSatMap(){
  if(typeof L === 'undefined') return;
  if(!satMap){
    satMap = L.map('sat-map', {maxZoom: 22, zoomSnap: 0.5}).setView([48.0702, 15.8442], 18);
    satMap.createPane('lpNamen').style.zIndex = 590;   /* unter den Bäumen, deren Nummern bleiben lesbar */
    _ebenen = {
      basis: L.tileLayer('https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg', {
        maxZoom: 22, maxNativeZoom: 19, attribution: 'basemap.at'
      }).addTo(satMap),
      hof: L.tileLayer('assets/ortho2023/{z}/{x}/{y}.webp', {
        maxZoom: 22, minNativeZoom: 15, maxNativeZoom: 21,
        bounds: [[48.06842, 15.84214], [48.07240, 15.84644]],
        attribution: 'Luftbild Hendlberghof 2023'
      }),
      foto: L.tileLayer('assets/foto2024/{z}/{x}/{y}.webp', {
        maxZoom: 22, minNativeZoom: 16, maxNativeZoom: 21,
        bounds: FOTO_GRENZEN, attribution: 'Foto mit Reihen ca. 2024'
      })
    };
    ebenenAnwenden();
    new (L.Control.extend({
      options: {position: 'topright'},
      onAdd(){
        const box = L.DomUtil.create('div', 'lp-ebenen');
        box.id = 'lp-ebenen';
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.disableScrollPropagation(box);
        return box;
      }
    }))().addTo(satMap);
    renderEbenenKnopf();
    /* Aus der Ferne kleinere Punkte, sonst decken sich die Reihen zu. */
    /* Überall goldener Ring, gefüllt in der Farbe der Obstart (v144). Er wächst mit dem
       Zoom, die Nummer kommt dazu, sobald sie Platz hat: Bäume stehen rund 5 m auseinander. */
    const fernKlasse = () => {
      const c = satMap.getContainer(), z = satMap.getZoom();
      c.classList.toggle('lp-weit', z < 18);
      c.classList.toggle('lp-fern', z < 19);
      c.classList.toggle('lp-mittel', z >= 19 && z < 19.5);
      c.classList.toggle('lp-nah', z >= 19.5);
      namenEntzerren();
    };
    satMap.on('zoomend', fernKlasse);
    fernKlasse();
    satMap.on('click', function(e){
      if(placeMode && selectedForPlacement){
        const {lat, lng} = e.latlng;
        if(!state.satPositions) state.satPositions = {};
        state.satPositions[selectedForPlacement] = {lat, lng};
        delete state.deletedSatPositions[selectedForPlacement];
        protokollEintrag('lage', selectedForPlacement, 'auf der Karte gesetzt');
        saveState();
        renderSatMarkers();
        nachDemSetzen(selectedForPlacement, 'Position auf der Karte gesetzt.');
        return;
      }
      if(_kb) return;
      flaecheMarkieren(null);
    });
    ladeLageDaten().then(() => {
      zeichneKarte();
      renderSatMarkers();
      renderLageFilter();
      renderUnplacedSelect();
    });
  }
  renderSatMarkers();
  setTimeout(()=>{ satMap.invalidateSize(); }, 100);
  setTimeout(()=>{ satMap.invalidateSize(); namenEntzerren(); }, 500);
}

/* ---------- Kartenobjekte: Bestand und Mein Konzept (v123, v143) ----------
   data/flaechen.json enthält die Linien der Ebene „bestand“ (Wege aus dem
   Luftbild, Swale, Grundstücksgrenze). Der Konzeptplan 2020 als Vorlage ist
   seit v146 entfernt (Volkmar 11.11.2026). Änderungen aus der App liegen in state.karte, je Objekt-ID:
   {name, art, ebene, typ, geo} – geo als JSON-Text, weil Firestore keine
   Listen in Listen speichert. null heißt gelöscht. Der Stand in der App hat
   Vorrang vor der Datei. */
const KARTEN_ART_FARBEN = Object.assign({
  'Weg':'#F1EDE2', 'Grundstücksgrenze':'#D9B458', 'Waldgarten':'#7FBF6A', 'Baumschule':'#C9B26B',
  'Wiese':'#B8D97A', 'Teich':'#7C93E8', 'Beerenreihe':'#C77DA8', 'Sonstiges':'#FFFFFF',
  'Weg Bestand':'#C9C3D6', 'Weg, begrünt':'#B9C2AE', 'Weg, begrünt (optional)':'#8C8A82', 'Gebäude':'#E36A6C', 'Vorplatz':'#C77DB8'
}, FLAECHEN_FARBEN);

function kartenObjektAusState(id, u){
  if(!u || typeof u !== 'object') return null;
  if(u.ebene === 'planung') return null;   /* Reste des Plans 2020 */
  try { return {id, name: u.name || 'Ohne Namen', art: u.art || 'Sonstiges', ebene: u.ebene === 'konzept' ? 'konzept' : 'bestand', typ: u.typ === 'linie' ? 'linie' : 'flaeche', geo: JSON.parse(u.geo)}; }
  catch(e){ return null; }
}

function kartenObjekte(){
  const ueber = state.karte || {};
  const liste = [];
  const gesehen = new Set();
  (FLAECHEN && FLAECHEN.objekte || []).forEach(o => {
    gesehen.add(o.id);
    if(Object.prototype.hasOwnProperty.call(ueber, o.id)){
      const u = kartenObjektAusState(o.id, ueber[o.id]);
      if(u) liste.push(u);
      return;
    }
    liste.push(o);
  });
  Object.keys(ueber).forEach(id => {
    if(gesehen.has(id)) return;
    const u = kartenObjektAusState(id, ueber[id]);
    if(u) liste.push(u);
  });
  return liste;
}
function kartenObjekt(id){ return kartenObjekte().find(o => o.id === id) || null; }

/* Namen der Kartenflächen als Standort-Vorschläge (v147): Bestandsflächen und alles aus
   „Mein Konzept“. Gleiche Schreibweise wie auf der Karte, dann findet der Zoom beim Setzen
   die Fläche. „Mein Konzept“ liegt in state.karte und ist auch ohne geöffneten Lageplan da. */
function kartenStandortNamen(){
  return kartenObjekte().filter(o => o.art !== 'Grundstücksgrenze' && (o.ebene === 'konzept' || o.typ === 'flaeche')).map(o => o.name);
}

/* Fläche in m² und Länge in m, eben gerechnet – auf 4,5 ha genau genug. */
function _kMeter(p, lat0){ return [p[1] * 111320 * Math.cos(lat0 * Math.PI / 180), p[0] * 110540]; }
function objektGroesse(o){
  if(o.typ === 'linie'){
    const pts = o.geo; if(!pts || pts.length < 2) return '';
    let m = 0;
    for(let i = 1; i < pts.length; i++){ const a = _kMeter(pts[i-1], pts[0][0]), b = _kMeter(pts[i], pts[0][0]); m += Math.hypot(a[0]-b[0], a[1]-b[1]); }
    return `${Math.round(m).toLocaleString('de-AT')} m lang`;
  }
  const ringe = o.geo || [];
  let summe = 0;
  ringe.forEach((r, i) => {
    let f = 0;
    for(let k = 0; k < r.length; k++){ const a = _kMeter(r[k], r[0][0]), b = _kMeter(r[(k+1) % r.length], r[0][0]); f += a[0]*b[1] - b[0]*a[1]; }
    summe += (i === 0 ? 1 : -1) * Math.abs(f) / 2;
  });
  return `${Math.round(summe).toLocaleString('de-AT')} m²`;
}

/* Eigene Arten im Konzept: Jede Art bekommt von selbst eine feste, ruhige Farbe. */
const KARTEN_EIGENE_FARBEN = ['#D9B458', '#8FBF7A', '#7FB3C8', '#C99A7A', '#B59AC8', '#A8B86A', '#D08A8A', '#7FC4A8'];
function kartenArtFarbe(art){
  if(KARTEN_ART_FARBEN[art]) return KARTEN_ART_FARBEN[art];
  let h = 0;
  for(const z of String(art || '')) h = (h * 31 + z.charCodeAt(0)) >>> 0;
  return KARTEN_EIGENE_FARBEN[h % KARTEN_EIGENE_FARBEN.length];
}
function objektStil(o, aktiv){
  const farbe = o.ebene === 'konzept' ? kartenArtFarbe(o.art) : (KARTEN_ART_FARBEN[o.art] || '#FFFFFF');
  if(o.typ === 'linie'){
    if(o.art === 'Grundstücksgrenze') return {color: farbe, weight: aktiv ? 3 : 1.5, opacity: 1, dashArray: '6 5', fill: false};
    return {color: farbe, weight: aktiv ? 6 : 3.5, opacity: .95, lineCap: 'round', lineJoin: 'round', fill: false};
  }
  return {color: farbe, weight: aktiv ? 2.5 : 1.6, opacity: .95, fillColor: farbe, fillOpacity: aktiv ? .22 : .1};
}

let _kartenRenderer = null;
function zeichneKarte(){
  if(!satMap || !FLAECHEN) return;
  if(_flaechenEbene) _flaechenEbene.remove();
  if(!_kartenRenderer) _kartenRenderer = L.svg({padding: .5});
  _flaechenEbene = L.layerGroup().addTo(satMap);
  const objekte = kartenObjekte().filter(o => _ebenenWahl[o.ebene] || (_kb && _kb.id === o.id));
  /* Konzept unter Bestand, Flächen vor Linien, damit Wege antippbar bleiben */
  const rang = o => (o.ebene === 'konzept' ? 0 : 1) * 2 + (o.typ === 'linie' ? 1 : 0);
  objekte.sort((a, b) => rang(a) - rang(b)).forEach(o => {
    const stil = Object.assign({renderer: _kartenRenderer}, objektStil(o, o.id === _flaecheAktiv));
    const l = o.typ === 'linie' ? L.polyline(o.geo, stil) : L.polygon(o.geo, stil);
    l._objekt = o;
    /* Namen sitzen immer am Objekt und werden nur per CSS aus- und eingeblendet (lp-ohne-namen).
       Die Grundstücksgrenze bleibt ohne Namen. */
    if(o.art !== 'Grundstücksgrenze')
      l.bindTooltip(escHtml(o.name), {permanent: true, direction: 'center', className: o.typ === 'linie' ? 'lp-label lp-label-weg' : 'lp-label', interactive: false, pane: 'lpNamen'});
    l.on('click', e => {
      if(placeMode) return;   /* Tipp geht durch zur Karte, sonst lässt sich in einer Fläche kein Baum setzen */
      L.DomEvent.stopPropagation(e);
      if(_kb){ kbObjektGetippt(o.id); return; }
      objektMarkieren(o.id, e.latlng);
    });
    l.addTo(_flaechenEbene);
  });
  namenEntzerren();
}

/* Namen, die sich auf dem Bildschirm überdecken würden: Die größere Fläche behält ihren Namen,
   der kleinere kommt beim Hineinzoomen wieder. Antippen zeigt ihn weiterhin. */
function namenEntzerren(){
  if(!_flaechenEbene) return;
  const groesse = l => { const b = l.getBounds(); return (b.getNorth() - b.getSouth()) * (b.getEast() - b.getWest()); };
  const mitNamen = [];
  _flaechenEbene.eachLayer(l => { const t = l.getTooltip && l.getTooltip(); if(t && t.getElement()) mitNamen.push({l, el: t.getElement()}); });
  mitNamen.forEach(n => n.el.classList.remove('lp-label-verdeckt'));
  const belegt = [];
  mitNamen.sort((a, b) => groesse(b.l) - groesse(a.l)).forEach(({el}) => {
    const r = el.getBoundingClientRect();
    if(!r.width) return;
    if(belegt.some(b => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)) el.classList.add('lp-label-verdeckt');
    else belegt.push(r);
  });
}

function objektLayer(id){
  let treffer = null;
  if(_flaechenEbene) _flaechenEbene.eachLayer(l => { if(l._objekt && l._objekt.id === id) treffer = l; });
  return treffer;
}

function objektMarkieren(id, wo, zoomen){
  if(!_flaechenEbene) return;
  _flaecheAktiv = id || null;
  _flaechenEbene.eachLayer(l => { if(l._objekt) l.setStyle(objektStil(l._objekt, l._objekt.id === _flaecheAktiv)); });
  satMap.closePopup();
  const sel = document.getElementById('lp-bereich');
  if(sel) sel.value = _flaecheAktiv || '';
  const l = _flaecheAktiv && objektLayer(_flaecheAktiv);
  if(!l) return;
  if(l._objekt.typ !== 'linie') l.bringToFront();
  const o = l._objekt;
  if(zoomen) satMap.fitBounds(l.getBounds(), {padding: [24, 24], maxZoom: 21});
  const herkunft = o.ebene === 'konzept' ? 'Mein Konzept' : 'Bestand';
  L.popup({closeButton: false, className: 'lp-popup', autoPanPadding: [16, 16]})
    .setLatLng(wo || l.getBounds().getCenter())
    .setContent(`<div class="lp-fl-name">${escHtml(o.name)}</div><div class="lp-fl-info">${escHtml(o.art)} · ${objektGroesse(o)}</div><div class="lp-fl-info">${herkunft}</div>`)
    .openOn(satMap);
}
function flaecheMarkieren(id, wo, zoomen){ objektMarkieren(id, wo, zoomen); }

function lageBereichWaehlen(id){
  if(!satMap) return;
  if(!id){ objektMarkieren(null); lageGanzerHof(); return; }
  objektMarkieren(id, null, true);
}

function lageGanzerHof(){
  if(!satMap) return;
  const grenze = kartenObjekt('grenze');
  if(grenze) satMap.fitBounds(grenze.geo, {padding: [12, 12]});
}

function renderLageFilter(){
  const bereich = document.getElementById('lp-bereich');
  if(bereich && FLAECHEN){
    const sortiert = l => l.slice().sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric: true}));
    const opt = o => `<option value="${escAttr(o.id)}">${escHtml(o.name)}</option>`;
    const alle = kartenObjekte().filter(o => o.art !== 'Grundstücksgrenze');
    const bestand = _ebenenWahl.bestand ? sortiert(alle.filter(o => o.ebene === 'bestand')) : [];
    const konzept = _ebenenWahl.konzept ? sortiert(alle.filter(o => o.ebene === 'konzept')) : [];
    bereich.innerHTML = `<option value="">Ganzer Hof</option>
      ${bestand.length ? `<optgroup label="Bestand">${bestand.map(opt).join('')}</optgroup>` : ''}
      ${konzept.length ? `<optgroup label="Mein Konzept">${konzept.map(opt).join('')}</optgroup>` : ''}`;
    bereich.value = _flaecheAktiv || '';
  }
  const art = document.getElementById('lp-obstart');
  if(art){
    const wert = art.value;
    const arten = [...new Set(getAllTrees().filter(t => kartenPos(t.id)).map(t => t.frucht).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
    art.innerHTML = `<option value="">Alle Obstarten</option>${arten.map(a => `<option value="${escAttr(a)}">${escHtml(a)}</option>`).join('')}`;
    art.value = arten.includes(wert) ? wert : '';
  }
}

/* Swale-Reihen nachziehen (v143, Volkmar 30.10.2026): Der Swale liegt auf einer
   Höhenlinie, die Reihen waren mit dem alten Foto schräg eingezeichnet. Je Baum
   [alt Breite, alt Länge, neu Breite, neu Länge], berechnet aus Abstand und Lage zur
   Swale-Linie. Die Stecknadeln liegen in der Cloud, deshalb tippt der Admin einmal.
   Wer schon anders steht, bleibt: Es zählt nur, was noch am alten Platz ist. */
const SWALE_NACHZIEHEN = {
  '615':[48.0704139,15.8439025,48.070417,15.8439064],
  '620':[48.0704045,15.8434673,48.0703222,15.8435069],
  '683':[48.0703906,15.8434144,48.0703006,15.8434688],
  '688':[48.0703117,15.8433929,48.0702232,15.843457],
  '695':[48.0703834,15.8437577,48.070367,15.8437856],
  '702':[48.0703816,15.8433607,48.0702907,15.8434169],
  '706':[48.0703493,15.8431837,48.070223,15.8432525],
  '710':[48.0704550,15.8437809,48.0704402,15.8437803],
  '713':[48.0704712,15.8438811,48.0704731,15.8438777],
  '714':[48.0703422,15.8435351,48.0702792,15.8436009],
  '716':[48.0703691,15.8433017,48.0702711,15.8433504],
  '723':[48.0703583,15.8436155,48.0703145,15.8436683],
  '725':[48.0703009,15.8433393,48.0702134,15.8434165],
  '728':[48.0703691,15.8436880,48.0703413,15.843728],
  '729':[48.0703941,15.8438113,48.0703857,15.8438308],
  '734':[48.0702902,15.8432668,48.0701881,15.8433609],
  '738':[48.0704313,15.8436316,48.0703865,15.8436433],
  '760':[48.0703242,15.8434626,48.0702445,15.8435389],
  '766':[48.0704403,15.8437067,48.0704125,15.8437124],
  '767':[48.0704282,15.8439803,48.0704311,15.843978],
  '809':[48.0704188,15.8435518,48.0703546,15.8435755],
  '842':[48.0702830,15.8432159,48.0701671,15.8433146],
  '849':[48.0704891,15.8439508,48.0704925,15.8439506],
  '865':[48.0703583,15.8432293,48.0702405,15.8432866]
};
/* Legende: was auf der Karte steht, Häufigstes zuerst. Antippen filtert, nochmal hebt auf. */
function renderObstartLegende(filter){
  const box = document.getElementById('lp-leg-arten');
  if(!box) return;
  const zahl = {};
  getAllTrees().forEach(t => { if(t.frucht && kartenPos(t.id)) zahl[t.frucht] = (zahl[t.frucht] || 0) + 1; });
  box.innerHTML = Object.keys(zahl).sort((a, b) => zahl[b] - zahl[a] || a.localeCompare(b, 'de')).map(a =>
    `<button type="button" class="lp-leg-art${a === filter ? ' aktiv' : ''}" aria-pressed="${a === filter}" onclick="lageArtFilter('${escAttr(a)}')"><span class="kp" style="--kp:${KARTEN_FARBEN[a.toLowerCase()] || KARTEN_FARBE_SONST}"></span>${escHtml(a)} ${zahl[a]}</button>`).join('');
}
function lageArtFilter(art){
  const sel = document.getElementById('lp-obstart');
  if(!sel) return;
  sel.value = sel.value === art ? '' : art;
  renderSatMarkers();
}

function swaleOffen(){
  const pos = state.satPositions || {};
  return Object.keys(SWALE_NACHZIEHEN).filter(id => {
    const p = pos[id], z = SWALE_NACHZIEHEN[id];
    /* Rechts ist der Weg kürzer als die Toleranz, deshalb zählt das Ziel extra. */
    return p && getTree(id) && !(p.lat === z[2] && p.lng === z[3]) && Math.abs(p.lat - z[0]) < 0.000005 && Math.abs(p.lng - z[1]) < 0.000007;
  });
}
function swaleKnopfZeigen(){
  const k = document.getElementById('btn-swale');
  if(!k) return;
  const offen = isAdmin() ? swaleOffen() : [];
  k.style.display = offen.length ? '' : 'none';
  k.textContent = `${offen.length} Swale-Bäume nachziehen`;
}
function swaleNachziehen(){
  const offen = swaleOffen();
  if(!offen.length) return;
  if(!confirm(`${offen.length} Stecknadeln der Reihen Swale Oben und Unten auf die neue Swale-Linie verschieben?\n\nAm linken Ende sind das bis zu 15 m, am rechten fast nichts.`)) return;
  const vorher = {};
  offen.forEach(id => {
    vorher[id] = state.satPositions[id];
    const z = SWALE_NACHZIEHEN[id];
    state.satPositions[id] = {lat: z[2], lng: z[3]};
  });
  saveState();
  renderSatMarkers();
  setUndo('swale', {vorher}, `${offen.length} Bäume nachgezogen — `);
}

let _satErstmals = true;
function renderSatMarkers(){
  if(!satMap) return;
  satMap.invalidateSize();
  satMarkers.forEach(m=>{ m.remove() });
  satMarkers = [];
  satMarkerById = {};
  const filter = (document.getElementById('lp-obstart') || {}).value || '';
  const darfZiehen = isAdmin();
  let _dragMoved = false;
  const zeigen = _ebenenWahl.baeume || placeMode;
  getAllTrees().forEach(t => {
    if(!zeigen) return;
    if(istWaldgarten(t) && !placeMode) return;   /* v159: Waldgarten als ein Zeichen, Topfplan darunter */
    const pos = kartenPos(t.id);
    if(!pos) return;
    if(filter && t.frucht !== filter) return;
    const id = t.id;
    const farbe = KARTEN_FARBEN[(t.frucht||'').toLowerCase()] || KARTEN_FARBE_SONST;
    const icon = L.divIcon({className: 'kp-huelle', html: `<span class="kp${pos.ungefaehr ? ' ungefaehr' : ''}" style="--kp:${farbe}"><span class="kp-nr">${escHtml(id)}</span></span>`, iconSize: [22, 22], iconAnchor: [11, 11]});
    const m = L.marker([pos.lat, pos.lng], {icon, draggable: darfZiehen, keyboard: false});
    m.bindTooltip(`${escHtml(id)} — ${escHtml(baumSortenText(t))}${pos.ungefaehr ? ' · Lage ungefähr' : ''}`, {direction: 'top', offset: [0, -8]});
    m.on('dragstart', ()=>{ _dragMoved = true; });
    m.on('dragend', function(e){
      const {lat, lng} = e.target.getLatLng();
      if(!state.satPositions) state.satPositions = {};
      state.satPositions[id] = {lat, lng};
      delete state.deletedSatPositions[id];
      protokollEintrag('lage', id, 'verschoben');
      saveState();
      showToast(`${t.sorte || id} verschoben${pos.ungefaehr ? ' – Lage jetzt genau' : ''}`, 'success');
      renderSatMarkers();
    });
    m.on('click', function(){
      if(_dragMoved){ _dragMoved = false; return; }
      if(placeMode || _kb) return;
      lageMarkerWaehlen(id);
      openBaumModal(id);
    });
    m.addTo(satMap);
    satMarkers.push(m);
    satMarkerById[id] = m;
  });
  if(zeigen && !placeMode) wgKartenZeichen(filter);
  /* Freie Plätze nur für Angemeldete: Besucher suchen Bäume, keine Lücken. */
  const frei = isEditMode() && zeigen && !filter ? freiePlaetze().filter(id => kartenPos(id)) : [];
  frei.forEach(id => {
    const pos = kartenPos(id);
    const icon = L.divIcon({className: 'kp-huelle', html: `<span class="kp frei"><span class="kp-nr">${escHtml(id)}</span></span>`, iconSize: [22, 22], iconAnchor: [11, 11]});
    const m = L.marker([pos.lat, pos.lng], {icon, keyboard: false});
    m.bindTooltip(`${escHtml(id)} — Platz frei`, {direction: 'top', offset: [0, -8]});
    m.on('click', () => { if(!placeMode && !_kb) openPlatzModal(id); });
    m.addTo(satMap);
    satMarkers.push(m);
  });
  swaleKnopfZeigen();
  renderObstartLegende(filter);
  const legendeFrei = document.getElementById('lp-leg-frei');
  if(legendeFrei) legendeFrei.hidden = !frei.length;
  if(_satErstmals && FLAECHEN){
    _satErstmals = false;
    lageGanzerHof();
  }
}

function lageMarkerWaehlen(id, blinken){
  document.querySelectorAll('.kp.selected, .kp.blink').forEach(p => p.classList.remove('selected', 'blink'));
  const m = satMarkerById[id];
  const el = m && m.getElement() && m.getElement().querySelector('.kp');
  if(!el) return;
  m.setZIndexOffset(1000);
  if(!blinken){ el.classList.add('selected'); return; }
  el.classList.add('blink');
  el.addEventListener('animationend', () => { el.classList.remove('blink'); el.classList.add('selected'); }, {once: true});
}

/* Prüfung: eine Stelle aus dem Foto zeigen, an der noch kein Baum im Kataster steht. */
let _lagePunkt = null;
function lagePunktWeg(){ if(_lagePunkt){ _lagePunkt.remove(); _lagePunkt = null; } }
function lagePunktZeigen(lat, lng, text){
  if(typeof L === 'undefined'){ showToast('Die Karte braucht Internet.', 'error'); return; }
  ladeLageDaten().then(() => {
    if(mapLayer !== 'sat') setMapLayer('sat'); else initSatMap();
    _satErstmals = false;
    if(!_ebenenWahl.foto) ebeneSetzen('foto', true);
    lagePunktWeg();
    _lagePunkt = L.marker([lat, lng], {interactive: false, zIndexOffset: 2000, icon: L.divIcon({
      className: '', html: `<div class="lp-punkt">${escHtml(text)}</div>`, iconSize: [40, 40], iconAnchor: [20, 20]
    })}).addTo(satMap);
    satMap.setView([lat, lng], 20);
  });
}

/* Aus der Baumkarte: auf der Karte zeigen, sonst auf dem alten Foto. */
function lageZeigen(id){
  if(typeof L !== 'undefined' && istWaldgarten(getTree(id))){
    /* v159: Waldgarten-Bäume stehen im Topfplan unter der Karte */
    ladeLageDaten().then(() => {
      if(mapLayer !== 'sat') setMapLayer('sat'); else initSatMap();
      _satErstmals = false;
      renderSatMarkers();
      const mitte = wgMitte();
      if(mitte) satMap.setView(mitte, 19);
      wgZeigen(id);
    });
    return;
  }
  if(typeof L !== 'undefined'){
    ladeLageDaten().then(() => {
      const pos = kartenPos(id);
      if(pos){
        if(!_ebenenWahl.baeume) ebeneSetzen('baeume', true);
        const filter = document.getElementById('lp-obstart');
        const t = getTree(id);
        if(filter && filter.value && t && t.frucht !== filter.value) filter.value = '';
        if(mapLayer !== 'sat') setMapLayer('sat'); else initSatMap();
        _satErstmals = false;
        flaecheMarkieren(null);
        renderSatMarkers();
        satMap.setView([pos.lat, pos.lng], 20);
        setTimeout(() => lageMarkerWaehlen(id, true), 350);
        return;
      }
      lageFotoZeigen(id);
    });
    return;
  }
  lageFotoZeigen(id);
}

function lageFotoZeigen(id){
  if(mapLayer === 'sat') setMapLayer('foto');
  document.querySelectorAll('.pin.selected').forEach(p=>p.classList.remove('selected'));
  const pin = document.querySelector(`.pin[data-id="${id}"]`);
  if(pin){
    pin.scrollIntoView({behavior:'smooth', block:'center', inline:'center'});
    pin.classList.add('blink');
    pin.addEventListener('animationend', ()=>{
      pin.classList.remove('blink');
      pin.classList.add('selected');
    }, {once:true});
  }
}
/* ---------- Karte bearbeiten (v123, nur Volkmar) ----------
   Zeichnen und Ecken verschieben mit Leaflet-Geoman (kostenlos, wird erst beim
   ersten „Karte bearbeiten“ nachgeladen). „Per GPS gehen“ sammelt Punkte am
   Standort des Handys, für Grenzen unter Bäumen, wo das Luftbild nichts zeigt. */
const GEOMAN_VERSION = '2.17.0';
let _kb = null;            /* null oder {modus, id, gps:[], watch, ...} */
let _geomanPromise = null;

function geomanLaden(){
  if(!_geomanPromise){
    _geomanPromise = new Promise((ok, fehler) => {
      const basis = `https://cdn.jsdelivr.net/npm/@geoman-io/leaflet-geoman-free@${GEOMAN_VERSION}/dist/`;
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = `${basis}leaflet-geoman.css`;
      document.head.appendChild(css);
      const js = document.createElement('script');
      js.src = `${basis}leaflet-geoman.min.js`;
      js.onload = ok;
      js.onerror = () => { _geomanPromise = null; fehler(new Error('Geoman nicht ladbar')); };
      document.head.appendChild(js);
    });
  }
  return _geomanPromise;
}

function kbStart(){
  if(!isAdmin() || !satMap) return;
  if(_kb){ kbEnde(); return; }
  geomanLaden().then(() => {
    if(!satMap.pm) satMap.pm = new L.PM.Map(satMap);
    satMap.pm.setLang('de');
    satMap.pm.setGlobalOptions({snappable: true, snapDistance: 14, allowSelfIntersection: false});
    satMap.off('pm:create', kbErstellt);
    satMap.on('pm:create', kbErstellt);
    _kb = {modus: 'start', id: null, gps: []};
    satMap.getContainer().classList.add('lp-bearbeiten');   /* Bäume treten zurück, damit Ecken greifbar sind */
    satMap.closePopup();
    zeichneKarte();   /* neue Ebenen bekommen erst nach dem Laden ein .pm */
    kbLeiste();
  }).catch(() => showToast('Die Zeichenwerkzeuge brauchen Internet.', 'error'));
}

function kbEnde(){
  if(!_kb) return;
  if(_kb.modus === 'objekt') kbObjektAbbrechen(true);
  if(_kb.modus === 'zeichnen' && satMap.pm) satMap.pm.disableDraw();
  kbGpsStopp();
  _kb = null;
  satMap.getContainer().classList.remove('lp-bearbeiten');
  kbLeiste();
  zeichneKarte();
  renderLageFilter();
}

function kbLeiste(){
  const box = document.getElementById('lp-bearb');
  const knopf = document.getElementById('btn-karte-bearbeiten');
  if(knopf) knopf.textContent = _kb ? 'Bearbeiten beenden' : 'Karte bearbeiten';
  if(!box) return;
  if(!_kb){ box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = '';
  const k = _kb;
  if(k.modus === 'start'){
    box.innerHTML = `<div class="lp-bearb-zeile">
        <button type="button" class="btn secondary" onclick="kbNeu('flaeche')">Neue Fläche</button>
        <button type="button" class="btn secondary" onclick="kbNeu('linie')">Neue Linie</button>
        <button type="button" class="btn secondary" onclick="kbGpsStart()">Per GPS gehen</button>
        <button type="button" class="btn" onclick="kbEnde()">Fertig</button>
      </div>
      <div class="lp-bearb-hinweis">Fläche oder Linie antippen, um sie zu ändern.</div>`;
  } else if(k.modus === 'zeichnen'){
    box.innerHTML = `<div class="lp-bearb-hinweis">${k.typ === 'linie'
        ? 'Punkt für Punkt auf die Karte tippen. Zum Abschließen den letzten Punkt noch einmal antippen.'
        : 'Ecke für Ecke auf die Karte tippen. Zum Abschließen den ersten Punkt antippen.'}</div>
      <div class="lp-bearb-zeile"><button type="button" class="btn secondary" onclick="kbZeichnenAbbrechen()">Abbrechen</button></div>`;
  } else if(k.modus === 'gps'){
    const n = k.gps.length;
    const genau = k.genau ? `GPS ±${Math.round(k.genau)} m` : 'GPS wird gesucht …';
    box.innerHTML = `<div class="lp-bearb-hinweis">Zur nächsten Ecke gehen und „Punkt hier“ tippen. ${genau} · ${n} ${n === 1 ? 'Punkt' : 'Punkte'}</div>
      <div class="lp-bearb-zeile">
        <button type="button" class="btn" onclick="kbGpsPunkt()">Punkt hier</button>
        <button type="button" class="btn secondary" onclick="kbGpsFertig('flaeche')" ${n < 3 ? 'disabled' : ''}>Als Fläche</button>
        <button type="button" class="btn secondary" onclick="kbGpsFertig('linie')" ${n < 2 ? 'disabled' : ''}>Als Linie</button>
        <button type="button" class="btn secondary" onclick="kbGpsAbbrechen()">Abbrechen</button>
      </div>`;
  } else if(k.modus === 'objekt'){
    const o = kartenObjekt(k.id) || k.neu;
    const namen = [...new Set(kartenObjekte().map(x => x.name))].sort((a, b) => a.localeCompare(b, 'de'));
    const arten = [...new Set(kartenObjekte().map(x => x.art))].sort((a, b) => a.localeCompare(b, 'de'));
    box.innerHTML = `<div class="lp-bearb-form">
        <label>Name<input type="text" id="kb-name" list="kb-namen" value="${escAttr(o.name)}" autocomplete="off"></label>
        <label>Art<input type="text" id="kb-art" list="kb-arten" value="${escAttr(o.art)}" autocomplete="off"></label>
        <label>Ebene<select id="kb-ebene"><option value="konzept"${o.ebene === 'konzept' ? ' selected' : ''}>Mein Konzept</option><option value="bestand"${o.ebene === 'bestand' ? ' selected' : ''}>Bestand</option></select></label>
        <datalist id="kb-namen">${namen.map(n => `<option value="${escAttr(n)}">`).join('')}</datalist>
        <datalist id="kb-arten">${arten.map(n => `<option value="${escAttr(n)}">`).join('')}</datalist>
      </div>
      <div class="lp-bearb-hinweis">Ecke ziehen = verschieben · Zwischenpunkt ziehen = neue Ecke · Ecke antippen = Ecke weg</div>
      <div class="lp-bearb-zeile">
        <button type="button" class="btn" onclick="kbObjektSpeichern()">Speichern</button>
        <button type="button" class="btn secondary" onclick="kbObjektAbbrechen()">Abbrechen</button>
        ${k.neu ? '' : `<button type="button" class="btn secondary loeschen" onclick="kbObjektLoeschen()">Löschen</button>`}
      </div>`;
  }
}

function kbNeu(typ){
  if(!_kb) return;
  _kb.modus = 'zeichnen'; _kb.typ = typ;
  const stil = objektStil({typ, art: typ === 'linie' ? 'Weg' : 'Sonstiges', ebene: 'bestand'}, true);
  satMap.pm.enableDraw(typ === 'linie' ? 'Line' : 'Polygon', {pathOptions: stil, templineStyle: {color: '#D9B458'}, hintlineStyle: {color: '#D9B458', dashArray: '4 4'}, finishOn: typ === 'linie' ? 'snap' : null});
  kbLeiste();
}
function kbZeichnenAbbrechen(){
  if(satMap.pm) satMap.pm.disableDraw();
  _kb.modus = 'start';
  kbLeiste();
}

function _kbGeoAusLayer(l, typ){
  const r = p => [Math.round(p.lat * 1e7) / 1e7, Math.round(p.lng * 1e7) / 1e7];
  const ll = l.getLatLngs();
  if(typ === 'linie') return (Array.isArray(ll[0]) ? ll[0] : ll).map(r);
  const ringe = Array.isArray(ll[0]) && Array.isArray(ll[0][0]) ? ll[0] : ll;   /* Mehrfachfläche: erste nehmen */
  return (Array.isArray(ringe[0]) ? ringe : [ringe]).map(ring => ring.map(r));
}

function kbErstellt(e){
  if(!_kb) return;
  const typ = e.shape === 'Line' ? 'linie' : 'flaeche';
  const geo = _kbGeoAusLayer(e.layer, typ);
  e.layer.remove();
  kbNeuesObjekt(typ, geo);
}

/* Beim Zeichnen bleiben Ebene und Art vom letzten Objekt: Meist kommen mehrere gleiche. */
let _kbLetzteEbene = 'konzept', _kbLetzteArt = '';
function kbNeuesObjekt(typ, geo){
  const id = `k${Date.now().toString(36)}`;
  _kb.modus = 'objekt'; _kb.id = id;
  _kb.neu = {id, name: typ === 'linie' ? 'Neue Linie' : 'Neue Fläche', art: _kbLetzteArt || '', ebene: _kbLetzteEbene, typ, geo};
  /* Erst beim Speichern in den Zustand; bis dahin nur auf der Karte */
  const stil = Object.assign({renderer: _kartenRenderer}, objektStil(_kb.neu, true));
  const l = typ === 'linie' ? L.polyline(geo, stil) : L.polygon(geo, stil);
  l._objekt = _kb.neu;
  l.addTo(_flaechenEbene);
  kbBearbeitbar(l);
  kbLeiste();
  const feld = document.getElementById('kb-name');
  if(feld){ feld.focus(); feld.select(); }
}

function kbBearbeitbar(l){
  if(l && l.pm) l.pm.enable({allowSelfIntersection: true, removeVertexOn: 'click', snappable: true, draggable: false});
}

function kbObjektGetippt(id){
  if(!_kb || _kb.modus === 'zeichnen' || _kb.modus === 'gps') return;
  if(_kb.modus === 'objekt'){
    if(_kb.id === id) return;
    kbObjektAbbrechen(true);
  }
  _kb.modus = 'objekt'; _kb.id = id; _kb.neu = null;
  _flaecheAktiv = id;
  zeichneKarte();
  kbBearbeitbar(objektLayer(id));
  kbLeiste();
}

function kbObjektSpeichern(){
  const k = _kb; if(!k || k.modus !== 'objekt') return;
  const l = objektLayer(k.id) || (_flaechenEbene && (() => { let t = null; _flaechenEbene.eachLayer(x => { if(x._objekt === k.neu) t = x; }); return t; })());
  const alt = k.neu || kartenObjekt(k.id);
  if(!l || !alt) return;
  const name = (document.getElementById('kb-name').value || '').trim();
  const art = (document.getElementById('kb-art').value || '').trim();
  if(!name){ showToast('Bitte einen Namen eingeben.', 'error'); return; }
  const geo = _kbGeoAusLayer(l, alt.typ);
  if(alt.typ === 'linie' ? geo.length < 2 : (!geo[0] || geo[0].length < 3)){ showToast(alt.typ === 'linie' ? 'Eine Linie braucht mindestens 2 Punkte.' : 'Eine Fläche braucht mindestens 3 Ecken.', 'error'); return; }
  if(!state.karte) state.karte = {};
  _kbLetzteEbene = document.getElementById('kb-ebene').value;
  _kbLetzteArt = art;
  state.karte[k.id] = {name, art: art || 'Sonstiges', ebene: _kbLetzteEbene, typ: alt.typ, geo: JSON.stringify(geo), stand: new Date().toISOString().slice(0, 10)};
  saveState();
  if(l.pm) l.pm.disable();
  showToast(`${name} gespeichert`, 'success');
  _kb.modus = 'start'; _kb.id = null; _kb.neu = null;
  _flaecheAktiv = null;
  zeichneKarte(); renderLageFilter(); kbLeiste();
}

function kbObjektAbbrechen(still){
  const k = _kb; if(!k || k.modus !== 'objekt') return;
  const l = objektLayer(k.id);
  if(l && l.pm) l.pm.disable();
  k.modus = 'start'; k.id = null; k.neu = null;
  _flaecheAktiv = null;
  if(!still){ zeichneKarte(); kbLeiste(); }
}

function kbObjektLoeschen(){
  const k = _kb; if(!k || k.modus !== 'objekt' || k.neu) return;
  const o = kartenObjekt(k.id); if(!o) return;
  if(!state.karte) state.karte = {};
  const vorher = Object.prototype.hasOwnProperty.call(state.karte, k.id) ? state.karte[k.id] : undefined;
  state.karte[k.id] = null;
  saveState();
  setUndo('karte', {id: k.id, vorher});
  k.modus = 'start'; k.id = null;
  _flaecheAktiv = null;
  zeichneKarte(); renderLageFilter(); kbLeiste();
}

/* GPS: Punkte sammeln, während man die Grenze abgeht */
function kbGpsStart(){
  if(!navigator.geolocation){ showToast('Dieses Gerät kann keinen Standort liefern.', 'error'); return; }
  _kb.modus = 'gps'; _kb.gps = []; _kb.genau = null; _kb.letzte = null;
  _kb.spur = L.polyline([], {color: '#D9B458', weight: 3, dashArray: '4 4', renderer: _kartenRenderer}).addTo(satMap);
  _kb.watch = navigator.geolocation.watchPosition(p => {
    if(!_kb) return;
    _kb.letzte = [p.coords.latitude, p.coords.longitude];
    _kb.genau = p.coords.accuracy;
    if(!_kb.ich) _kb.ich = L.circleMarker(_kb.letzte, {radius: 7, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1}).addTo(satMap);
    else _kb.ich.setLatLng(_kb.letzte);
    if(!_kb.kreis) _kb.kreis = L.circle(_kb.letzte, {radius: _kb.genau, color: '#2563eb', weight: 1, fillOpacity: .08, interactive: false}).addTo(satMap);
    else { _kb.kreis.setLatLng(_kb.letzte); _kb.kreis.setRadius(_kb.genau); }
    kbLeiste();
  }, err => showToast(`GPS: ${err.message}`, 'error'), {enableHighAccuracy: true, maximumAge: 0, timeout: 30000});
  kbLeiste();
}
function kbGpsPunkt(){
  const k = _kb; if(!k || !k.letzte){ showToast('Noch kein GPS-Standort – kurz warten.', 'error'); return; }
  if(k.genau > 15) showToast(`GPS ungenau (±${Math.round(k.genau)} m) – Punkt trotzdem gesetzt.`, 'info');
  k.gps.push(k.letzte.slice());
  k.spur.setLatLngs(k.gps);
  satMap.panTo(k.letzte);
  kbLeiste();
}
function kbGpsStopp(){
  const k = _kb; if(!k) return;
  if(k.watch != null) navigator.geolocation.clearWatch(k.watch);
  ['spur', 'ich', 'kreis'].forEach(n => { if(k[n]){ k[n].remove(); k[n] = null; } });
  k.watch = null;
}
function kbGpsFertig(typ){
  const pts = (_kb && _kb.gps || []).map(p => [Math.round(p[0] * 1e7) / 1e7, Math.round(p[1] * 1e7) / 1e7]);
  kbGpsStopp();
  kbNeuesObjekt(typ, typ === 'linie' ? pts : [pts]);
}
function kbGpsAbbrechen(){
  kbGpsStopp();
  _kb.modus = 'start'; _kb.gps = [];
  kbLeiste();
}

/* ---------- GPS Place Button ---------- */
document.getElementById('btn-gps-place').addEventListener('click', ()=>{
  if(!navigator.geolocation){ alert('Dieses Gerät/Dieser Browser unterstützt keine GPS-Standortermittlung.'); return; }
  if(!selectedForPlacement){ alert('Bitte zuerst einen Baum aus der Liste auswählen.'); return; }
  const id = selectedForPlacement;   /* fest, auch wenn inzwischen „Nächster“ getippt wird */
  document.getElementById('place-status').textContent = 'GPS-Position wird ermittelt …';
  navigator.geolocation.getCurrentPosition(pos=>{
    const {latitude, longitude, accuracy} = pos.coords;
    const genau = Math.round(accuracy);
    /* Unter Bäumen und am Hang liegt GPS oft 10–30 m daneben (v137) */
    if(genau > 15 && !confirm(`GPS ist nur auf ±${genau} m genau. Trotzdem setzen?\n\nAbbrechen = warten: ein paar Schritte ins Freie gehen und noch einmal „Per GPS setzen“ tippen.`)){
      document.getElementById('place-status').textContent = `GPS ±${genau} m – noch nicht gesetzt. Kurz warten und noch einmal versuchen.`;
      return;
    }
    if(!state.satPositions) state.satPositions = {};
    state.satPositions[id] = {lat:latitude, lng:longitude, gpsAccuracy:genau};
    delete state.deletedSatPositions[id];
    protokollEintrag('lage', id, `per GPS gesetzt (±${genau} m)`);
    saveState();
    renderSatMarkers();
    nachDemSetzen(id, `GPS-Position gesetzt (±${genau} m).`);
  }, err=>{
    alert('GPS-Standort konnte nicht ermittelt werden: '+err.message);
    document.getElementById('place-status').textContent = '';
  }, {enableHighAccuracy:true, timeout:25000, maximumAge:0});
});

/* ---------- Map Click (Platzieren) ---------- */
document.getElementById('map-wrap').addEventListener('click', (e)=>{
  if(!placeMode) return;
  if(e.target.closest('.pin') || e.target.closest('#zoom-controls')) return;
  if(!selectedForPlacement){ alert('Bitte zuerst einen Baum aus der Liste auswählen.'); return; }
  const rect = e.currentTarget.getBoundingClientRect();
  let x = (e.clientX-rect.left)/rect.width*100;
  let y = (e.clientY-rect.top)/rect.height*100;
  if(lageScale > 1){
    x = (x - 50) / lageScale + 50 - (lageTx / rect.width * 100);
    y = (y - 50) / lageScale + 50 - (lageTy / rect.height * 100);
  }
  const imgPct = _toImg(x, y);
  x = Math.max(0, Math.min(100, parseFloat(imgPct.x.toFixed(2))));
  y = Math.max(0, Math.min(100, parseFloat(imgPct.y.toFixed(2))));
  state.positions[selectedForPlacement] = {x, y};
  protokollEintrag('lage', selectedForPlacement, 'im Lageplan-Foto gesetzt');
  saveState();
  renderPins();
  nachDemSetzen(selectedForPlacement, 'Position gespeichert.');
});

/* ---------- Lageplan Zoom & Pan ---------- */
let lageScale = 1, lageTx = 0, lageTy = 0;
function _lageApplyTransform(){
  const el = document.getElementById('lage-inner');
  if(el) el.style.transform = 'scale('+lageScale+') translate('+lageTx+'px,'+lageTy+'px)';
}
function lageZoom(dir){
  lageScale = Math.max(1, Math.min(4, lageScale + dir * 0.5));
  if(lageScale===1){ lageTx=0; lageTy=0; }
  _lageApplyTransform();
}
function lageZoomReset(){ lageScale=1; lageTx=0; lageTy=0; _lageApplyTransform(); }

(function(){
  const wrap = document.getElementById('map-wrap');
  if(!wrap) return;
  wrap.addEventListener('wheel', function(e){
    if(e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    lageZoom(e.deltaY<0 ? 1 : -1);
  }, {passive:false});

  let panning = false, panStart = null;
  wrap.addEventListener('mousedown', function(e){
    if(lageScale<=1) return;
    if(e.target.closest('.pin') || e.target.closest('#zoom-controls')) return;
    panning = true;
    panStart = {x: e.clientX - lageTx, y: e.clientY - lageTy};
    wrap.style.cursor = 'grabbing';
    e.preventDefault();
  });
  window.addEventListener('mousemove', function(e){
    if(!panning) return;
    lageTx = e.clientX - panStart.x;
    lageTy = e.clientY - panStart.y;
    _lageApplyTransform();
  });
  window.addEventListener('mouseup', function(){
    if(panning){ panning = false; wrap.style.cursor = ''; }
  });

  let lastDist = 0, touchPan = null;
  wrap.addEventListener('touchstart', function(e){
    if(e.touches.length===1 && lageScale>1 && !e.target.closest('.pin')){
      const t=e.touches[0];
      touchPan={id:t.identifier, sx:t.clientX-lageTx, sy:t.clientY-lageTy};
    }
    if(e.touches.length===2){
      const dx=e.touches[0].clientX-e.touches[1].clientX, dy=e.touches[0].clientY-e.touches[1].clientY;
      lastDist=Math.sqrt(dx*dx+dy*dy);
      touchPan=null;
    }
  }, {passive:true});
  wrap.addEventListener('touchmove', function(e){
    if(e.touches.length===1 && touchPan){
      e.preventDefault();
      const t=e.touches[0];
      if(t.identifier===touchPan.id){
        lageTx=t.clientX-touchPan.sx; lageTy=t.clientY-touchPan.sy;
        _lageApplyTransform();
      }
      return;
    }
    if(e.touches.length===2){
      e.preventDefault();
      const dx=e.touches[0].clientX-e.touches[1].clientX, dy=e.touches[0].clientY-e.touches[1].clientY;
      const dist=Math.sqrt(dx*dx+dy*dy);
      if(lastDist>0){
        const ratio=dist/lastDist;
        lageScale = Math.max(1, Math.min(4, lageScale * ratio));
        if(lageScale===1){ lageTx=0; lageTy=0; }
        _lageApplyTransform();
      }
      lastDist=dist;
    }
  }, {passive:false});
  wrap.addEventListener('touchend', function(){ lastDist=0; touchPan=null; });
  wrap.addEventListener('touchcancel', function(){ touchPan=null; });
})();

/* ---------- Pins ---------- */
function _getMetrics(){
  const wrap = document.getElementById('map-wrap');
  const img = document.getElementById('map-img');
  const r = wrap.getBoundingClientRect();
  const cw = r.width, ch = r.height;
  const iw = img && img.naturalWidth ? img.naturalWidth : cw;
  const ih = img && img.naturalHeight ? img.naturalHeight : ch;
  const s = Math.min(cw/iw, ch/ih);
  return { cw, ch, dw: iw*s, dh: ih*s, ox: (cw-iw*s)/2, oy: (ch-ih*s)/2 };
}
function _toImg(cx, cy, m){
  if(!m) m = _getMetrics();
  return { x: (cx/100*m.cw - m.ox) / m.dw * 100, y: (cy/100*m.ch - m.oy) / m.dh * 100 };
}
function _toCtr(ix, iy, m){
  if(!m) m = _getMetrics();
  return { x: (m.ox + m.dw*ix/100) / m.cw * 100, y: (m.oy + m.dh*iy/100) / m.ch * 100 };
}
function _migratePins(){
  if(state._pinFmt === 'img') return;
  const img = document.getElementById('map-img');
  if(!img || !img.complete || !img.naturalWidth) return;
  const wrap = document.getElementById('map-wrap');
  const r = wrap.getBoundingClientRect();
  const cw = r.width, ch = r.height;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const imageH = cw * ih / iw;
  if(imageH <= 0 || !state.positions) return;
  let changed = false;
  Object.entries(state.positions).forEach(([id,pos])=>{
    const ny = Math.max(0, Math.min(100, Math.round(pos.y * ch / imageH * 100) / 100));
    if(ny !== pos.y){ state.positions[id] = {x: pos.x, y: ny}; changed = true; }
  });
  state._pinFmt = 'img';
  if(changed) saveState();
}
function renderPins(){
  document.querySelectorAll('.pin').forEach(p=>p.remove());
  const wrap = document.getElementById('lage-inner') || document.getElementById('map-wrap');
  _migratePins();
  const m = _getMetrics();
  const editing = isAdmin();
  Object.entries(state.positions).forEach(([id,pos])=>{
    const t = getTree(id);
    if(!t) return;
    if(currentImage !== 'lageplan') {
      const photo = SECTION_PHOTOS.find(s => s.id === currentImage);
      if(photo && t.standort_zeile && t.standort_zeile !== photo.row) return;
    }
    const c = _toCtr(pos.x, pos.y, m);
    const pin = document.createElement('div');
    pin.className = 'pin ' + (t? (t.frucht||'').toLowerCase():'') + (editing? '' : ' locked');
    pin.style.left = c.x+'%';
    pin.style.top = c.y+'%';
    pin.dataset.id = id;
    pin.title = t
      ? (editing ? `${id} — ${baumSortenText(t)} (ziehen zum Verschieben)` : `${id} — ${baumSortenText(t)} (zum Verschieben bitte einloggen)`)
      : id;
    makePinDraggable(pin, id, editing);
    wrap.appendChild(pin);
  });
}

function makePinDraggable(pin, id, editing){
  if(!editing){
    pin.addEventListener('pointerup', (e)=>{
      e.stopPropagation();
      if(!placeMode) selectPinAndOpen(pin, id);
    });
    return;
  }
  let dragging = false, moved = false;
  pin.addEventListener('pointerdown', (e)=>{
    e.stopPropagation();
    dragging = true; moved = false;
    pin.setPointerCapture(e.pointerId);
    pin.classList.add('dragging');
  });
  pin.addEventListener('dblclick', (e)=>{
    e.stopPropagation();
    removePosition(id);
  });
  pin.addEventListener('pointermove', (e)=>{
    if(!dragging) return;
    moved = true;
    const rect = document.getElementById('map-wrap').getBoundingClientRect();
    let x = (e.clientX-rect.left)/rect.width*100;
    let y = (e.clientY-rect.top)/rect.height*100;
    if(lageScale > 1){
      x = (x - 50) / lageScale + 50 - (lageTx / rect.width * 100);
      y = (y - 50) / lageScale + 50 - (lageTy / rect.height * 100);
    }
    x = Math.max(0, Math.min(100, x));
    y = Math.max(0, Math.min(100, y));
    pin.style.left = x+'%';
    pin.style.top = y+'%';
    pin.dataset.x = x; pin.dataset.y = y;
  });
  pin.addEventListener('pointerup', (e)=>{
    e.stopPropagation();
    if(!dragging) return;
    dragging = false;
    pin.classList.remove('dragging');
    if(moved){
      const cx = parseFloat(pin.dataset.x), cy = parseFloat(pin.dataset.y);
      const ip = _toImg(cx, cy);
      const existing = state.positions[id] || {};
      state.positions[id] = Object.assign({}, existing, {x: Math.round(ip.x*100)/100, y: Math.round(ip.y*100)/100});
      protokollEintrag('lage', id, 'im Lageplan-Foto verschoben');
      saveState();
      document.getElementById('place-status').textContent = 'Position verschoben';
    } else if(!placeMode){
      selectPinAndOpen(pin, id);
    }
  });
}

function selectPinAndOpen(pin, id){
  document.querySelectorAll('.pin.selected').forEach(p=>p.classList.remove('selected'));
  pin.classList.add('selected');
  openBaumModal(id);
}

function removePosition(id){
  const hasLage = !!state.positions[id];
  const hasSat = !!(state.satPositions||{})[id];
  if(!hasLage && !hasSat) return;
  const t = getTree(id);
  const label = t? `${id} — ${baumSortenText(t)}` : id;
  const wo = hasLage && hasSat ? 'Lageplan UND Satellit' : hasLage ? 'Lageplan' : 'Satellit';
  if(!confirm(`Stecknadel für ${label} von ${wo} entfernen? Der Baum bleibt im Baumkataster erhalten.`)) return;
  if(hasLage) delete state.positions[id];
  if(hasSat){ delete state.satPositions[id]; state.deletedSatPositions[id] = true; }
  saveState();
  renderPins(); renderSatMarkers(); renderUnplacedSelect();
  document.getElementById('place-status').textContent = 'Position entfernt.';
  closeModal();
}



/* ---------- Export / Import / Reset ---------- */
document.getElementById('btn-export').addEventListener('click', ()=>{
  const blob = new Blob([JSON.stringify(state, null, 1)], {type:'application/json'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const d = new Date().toISOString().slice(0,10);
  a.download = `hendlberghof_obstdb_ergaenzungen_${d}.json`;
  a.click();
});
document.getElementById('file-import').addEventListener('change', (e)=>{
  const file = e.target.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = (ev)=>{
    try{
      const imported = JSON.parse(ev.target.result);
      if(imported.positions && imported.sukzession && imported.ernten){
        if(imported.positions) Object.assign(state.positions, imported.positions);
        if(imported.sukzession) Object.assign(state.sukzession, imported.sukzession);
        if(imported.ernten) Object.assign(state.ernten, imported.ernten);
        if(imported.customTrees) state.customTrees = (state.customTrees||[]).concat(imported.customTrees.filter(c=>!state.customTrees.some(e=>e.id===c.id)));
        if(imported.baumEdits) Object.assign(state.baumEdits, imported.baumEdits);
        if(imported.sortenEdits) Object.assign(state.sortenEdits, imported.sortenEdits);
        if(imported.phaenologie) Object.assign(state.phaenologie, imported.phaenologie);
        saveState();
        alert('Import erfolgreich.');
        renderPins(); renderUnplacedSelect(); renderBaumTable();
      } else {
        alert('Diese Datei hat nicht das erwartete Format.');
      }
    }catch(err){ alert('Fehler beim Lesen der Datei: '+err.message); }
  };
  reader.readAsText(file);
});

/* =========================================================================
   Waldgarten: Topfplan (v159)
   =========================================================================
   Im Waldgarten stehen die Bäume Topf an Topf, durchgewurzelt, in
   Zweierreihen, die zu Gruppen mit Zwischenräumen zusammenstehen (Volkmar
   19.11.2026). Handy-GPS streut 3–5 m, die Töpfe stehen 30–50 cm auseinander –
   auf dem Luftbild wäre die Lage dort Zufall. Deshalb:
   - Karte: ein Zeichen „Waldgarten · Anzahl“ statt einzelner Punkte.
   - Darunter der Topfplan: Gruppen aus je zwei Reihen, jeder Topf ein Kreis.
   - Ohne gespeicherten Plan ordnet ihn die App vorläufig aus den GPS-Punkten
     (Hauptachse, je Gruppe 2 × 5). Angemeldete ordnen per „Plätze ordnen“:
     Topf antippen, dann Ziel antippen (leer = hinstellen, besetzt = tauschen).
   Ablage state.waldgarten (Art kataster_waldgarten, öffentlich lesbar, Helfer
   schreiben): 'aufbau' → {gruppen:[{plaetze}]}, 'b<Baum>' → {g, r, p} (ab 0). */
const WG_JE_GRUPPE = 5;
let _wgEdit = false, _wgWahl = null, _wgMarkiert = null;
function istWaldgarten(t){ return !!t && typeof katStdName === 'function' && katStdName(t.standort_zeile).toLowerCase() === 'waldgarten'; }
function wgBaeume(){ return getAllTrees().filter(istWaldgarten); }
function wgGespeichert(){ const w = state.waldgarten || {}; return w.aufbau && Array.isArray(w.aufbau.gruppen) ? w : null; }
function wgPlatzGespeichert(id){ const w = wgGespeichert(); return w ? (w[`b${id}`] || null) : null; }
/* Vorläufig aus GPS: Punkte auf die Hauptachse (Hauptkomponente) legen, der Reihe nach füllen. */
function wgVorschlag(baeume){
  const mit = baeume.map(t => ({ id:String(t.id), p:kartenPos(t.id) }));
  const pts = mit.filter(x => x.p);
  let ax = 1, ay = 0;
  if(pts.length > 1){
    const mx = pts.reduce((s, x) => s + x.p.lng, 0) / pts.length, my = pts.reduce((s, x) => s + x.p.lat, 0) / pts.length;
    const k = Math.cos(my * Math.PI / 180);
    let sxx = 0, syy = 0, sxy = 0;
    pts.forEach(x => { const dx = (x.p.lng - mx) * k, dy = x.p.lat - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; });
    const w = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    ax = Math.cos(w) * k; ay = Math.sin(w);
  }
  const wert = x => x.p ? x.p.lng * ax + x.p.lat * ay : Infinity;
  mit.sort((a, b) => wert(a) - wert(b) || a.id.localeCompare(b.id, 'de', {numeric:true}));
  const je = 2 * WG_JE_GRUPPE, belegung = {};
  mit.forEach((x, i) => { const k = i % je; belegung[x.id] = { g:Math.floor(i / je), r:k % 2, p:Math.floor(k / 2) }; });
  const gruppen = Array.from({ length:Math.max(1, Math.ceil(mit.length / je)) }, () => ({ plaetze:WG_JE_GRUPPE }));
  return { gruppen, belegung };
}
/* Der Plan, wie er gilt: gespeichert, sonst vorläufig. */
function wgPlan(){
  const baeume = wgBaeume();
  const w = wgGespeichert();
  if(!w) return Object.assign(wgVorschlag(baeume), { vorlaeufig:true, ohne:[] });
  const gruppen = w.aufbau.gruppen.map(g => ({ plaetze:Math.max(1, parseInt(g.plaetze, 10) || 1) }));
  const belegung = {}, ohne = [], besetzt = new Set();
  baeume.forEach(t => {
    const b = w[`b${t.id}`];
    const k = b && gruppen[b.g] && b.p < gruppen[b.g].plaetze && (b.r === 0 || b.r === 1) ? `${b.g}-${b.r}-${b.p}` : '';
    if(k && !besetzt.has(k)){ besetzt.add(k); belegung[String(t.id)] = { g:b.g, r:b.r, p:b.p }; } else ohne.push(String(t.id));
  });
  return { gruppen, belegung, vorlaeufig:false, ohne };
}
function wgPlatzText(id){
  const b = wgPlan().belegung[String(id)];
  return b ? `Gruppe ${b.g + 1}, Reihe ${b.r + 1}, Platz ${b.p + 1}` : '';
}
function wgMitte(){
  const f = kartenObjekte().find(o => o.geo && katStdName(o.name).toLowerCase() === 'waldgarten');
  const punkte = f ? [].concat(...(Array.isArray(f.geo[0][0]) ? f.geo : [f.geo])) : wgBaeume().map(t => kartenPos(t.id)).filter(Boolean).map(p => [p.lat, p.lng]);
  if(!punkte.length) return null;
  return [punkte.reduce((s, p) => s + p[0], 0) / punkte.length, punkte.reduce((s, p) => s + p[1], 0) / punkte.length];
}
/* Kartenzeichen – aus renderSatMarkers. */
function wgKartenZeichen(filter){
  const n = wgBaeume().filter(t => !filter || t.frucht === filter).length;
  const mitte = n && wgMitte();
  if(!mitte) return;
  const icon = L.divIcon({ className:'kp-huelle', html:`<span class="kp-wg"><b>${n}</b><span>Waldgarten</span></span>`, iconSize:[44, 44], iconAnchor:[22, 22] });
  const m = L.marker(mitte, { icon, keyboard:false, zIndexOffset:500 });
  m.bindTooltip(`Waldgarten – ${n} Bäume in Töpfen, Topfplan unter der Karte`, { direction:'top', offset:[0, -20] });
  m.on('click', () => { if(!placeMode && !(typeof _kb !== 'undefined' && _kb)) wgZeigen(); });
  m.addTo(satMap);
  satMarkers.push(m);
}
function wgZeigen(id){
  const el = document.getElementById('wg-plan');
  if(!el) return;
  _wgMarkiert = id === undefined ? null : String(id);
  el.hidden = false;
  wgZeichnen();
  setTimeout(() => {
    const ziel = (_wgMarkiert && el.querySelector(`[data-wg="${CSS.escape(_wgMarkiert)}"]`)) || el;
    ziel.scrollIntoView({ block:_wgMarkiert ? 'center' : 'start', behavior:'smooth' });
  }, 60);
}
function wgSchliessen(){
  const el = document.getElementById('wg-plan');
  if(el) el.hidden = true;
  _wgEdit = false; _wgWahl = null; _wgMarkiert = null;
}
function wgZeichnen(){
  const el = document.getElementById('wg-plan');
  if(!el || el.hidden) return;
  const plan = wgPlan();
  const darf = isEditMode();
  const anPlatz = {};
  Object.entries(plan.belegung).forEach(([id, b]) => { anPlatz[`${b.g}-${b.r}-${b.p}`] = id; });
  const farbe = t => KARTEN_FARBEN[((t && t.frucht) || '').toLowerCase()] || KARTEN_FARBE_SONST;
  const topf = (id, g, r, p) => {
    const t = id ? getTree(id) : null;
    const kl = ['wg-topf', id ? '' : 'leer', id && id === _wgWahl ? 'gewaehlt' : '', id && id === _wgMarkiert ? 'markiert' : ''].filter(Boolean).join(' ');
    const titel = id ? `${id} — ${t ? baumSortenText(t) : ''}` : 'freier Platz';
    return `<button type="button" class="${kl}"${id ? ` data-wg="${escAttr(id)}" style="--kp:${farbe(t)}"` : ''} title="${escAttr(titel)}" aria-label="${escAttr(titel)}" onclick="wgTippen('${escAttr(id || '')}',${g},${r},${p})">${id ? escHtml(id) : ''}</button>`;
  };
  const gruppen = plan.gruppen.map((gr, g) => {
    const reihe = r => Array.from({ length:gr.plaetze }, (_, p) => topf(anPlatz[`${g}-${r}-${p}`], g, r, p)).join('');
    const leer = !Object.values(plan.belegung).some(b => b.g === g);
    return `<div class="wg-gruppe">
        <div class="wg-gkopf"><span>Gruppe ${g + 1}</span>${_wgEdit ? `<span class="wg-gknoepfe">
          <button type="button" class="ka-link inline" onclick="wgPlaetze(${g},1)">+ Platz</button>
          <button type="button" class="ka-link inline" onclick="wgPlaetze(${g},-1)">− Platz</button>
          ${leer ? `<button type="button" class="ka-link inline" onclick="wgGruppeWeg(${g})">Gruppe entfernen</button>` : ''}</span>` : ''}</div>
        <div class="wg-reihen" style="grid-template-columns:repeat(${gr.plaetze}, var(--wg-topf))">${reihe(0)}${reihe(1)}</div>
      </div>`;
  }).join('');
  const ohne = plan.ohne.map(id => { const t = getTree(id);
    return `<button type="button" class="wg-chip${id === _wgWahl ? ' gewaehlt' : ''}" data-wg="${escAttr(id)}" style="--kp:${farbe(t)}" onclick="wgTippen('${escAttr(id)}',-1,-1,-1)">${escHtml(id)} ${escHtml(t ? (t.sorte || '') : '')}</button>`; }).join('');
  el.innerHTML = `<div class="wg-kopf">
      <h3>Waldgarten</h3><span class="wg-zahl">${wgBaeume().length} Bäume in Töpfen</span>
      <button type="button" class="wg-zu" onclick="wgSchliessen()" aria-label="Topfplan schließen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    </div>
    <p class="wg-hinweis">${_wgEdit ? (_wgWahl ? `<b>${escHtml(_wgWahl)}</b> gewählt – jetzt den Zielplatz antippen (frei: hinstellen, besetzt: tauschen).` : 'Topf antippen, dann den Zielplatz.')
      : `Die Töpfe stehen dicht in Doppelreihen – dafür ist GPS zu ungenau, deshalb dieser Plan. Tippe einen Topf an.${plan.vorlaeufig ? ' <i>Anordnung vorläufig aus GPS.</i>' : ''}`}</p>
    ${gruppen}
    ${_wgEdit ? `<button type="button" class="btn secondary wg-neu" onclick="wgGruppeNeu()">+ Gruppe</button>` : ''}
    ${plan.ohne.length ? `<div class="wg-ohne"><div class="wg-gkopf"><span>Noch ohne Platz</span></div>${ohne}</div>` : ''}
    ${darf ? `<div class="wg-knoepfe">${_wgEdit ? `<button type="button" class="btn" onclick="wgBearbeiten(false)">Fertig</button>`
      : `<button type="button" class="btn secondary" onclick="wgBearbeiten(true)">Plätze ordnen</button>`}</div>` : ''}`;
}
function wgSpeichern(){
  saveState();
  wgZeichnen();
}
function wgBearbeiten(an){
  if(an && !isEditMode()) return;
  _wgEdit = !!an; _wgWahl = null;
  /* Beim ersten Ordnen wird der vorläufige Plan zum gespeicherten. */
  if(_wgEdit && !wgGespeichert()){
    const v = wgVorschlag(wgBaeume());
    if(!state.waldgarten) state.waldgarten = {};
    state.waldgarten.aufbau = { gruppen:v.gruppen };
    Object.entries(v.belegung).forEach(([id, b]) => { state.waldgarten[`b${id}`] = b; });
    showToast('Vorläufiger Plan übernommen – jetzt Töpfe zurechtrücken', 'success');
    wgSpeichern();
    return;
  }
  wgZeichnen();
}
function wgTippen(id, g, r, p){
  if(!_wgEdit){ if(id){ _wgMarkiert = id; openBaumModal(id); } return; }
  if(!_wgWahl){ if(id){ _wgWahl = id; wgZeichnen(); } return; }
  if(id === _wgWahl){ _wgWahl = null; wgZeichnen(); return; }
  if(g < 0){ _wgWahl = id; wgZeichnen(); return; }   /* anderen „ohne Platz“ wählen */
  const w = state.waldgarten;
  const von = w[`b${_wgWahl}`];
  if(id){ if(von) w[`b${id}`] = Object.assign({}, von); else delete w[`b${id}`]; }
  w[`b${_wgWahl}`] = { g, r, p };
  if(typeof protokollEintrag === 'function') protokollEintrag('lage', _wgWahl, `Topfplan Gruppe ${g + 1}, Reihe ${r + 1}, Platz ${p + 1}`);
  _wgWahl = null;
  wgSpeichern();
}
function wgPlaetze(g, plus){
  const w = state.waldgarten, gr = w.aufbau.gruppen[g];
  if(!gr) return;
  if(plus < 0){
    const letzte = gr.plaetze - 1;
    if(gr.plaetze <= 1 || Object.values(wgPlan().belegung).some(b => b.g === g && b.p === letzte)){ showToast('Der letzte Platz ist besetzt – erst den Topf umstellen.', 'error'); return; }
  }
  w.aufbau = { gruppen:w.aufbau.gruppen.map((x, i) => i === g ? { plaetze:x.plaetze + plus } : x) };
  wgSpeichern();
}
function wgGruppeNeu(){
  const w = state.waldgarten;
  w.aufbau = { gruppen:w.aufbau.gruppen.concat([{ plaetze:WG_JE_GRUPPE }]) };
  wgSpeichern();
}
function wgGruppeWeg(g){
  const w = state.waldgarten;
  if(Object.values(wgPlan().belegung).some(b => b.g === g)) return;
  w.aufbau = { gruppen:w.aufbau.gruppen.filter((_, i) => i !== g) };
  Object.keys(w).forEach(k => { if(k !== 'aufbau' && w[k] && w[k].g > g) w[k] = Object.assign({}, w[k], { g:w[k].g - 1 }); });
  wgSpeichern();
}
