/* kern.js — Hendlberghof Obstdatenbank
   Grundlagen: Konstanten, Toast, Zustand, Obstart-Regeln, Baum-Zwischenspeicher, Anmeldung, Reiter, Filter

   Aus einer einzelnen Datei herausgeloest (F6). Die Ladereihenfolge in
   index.html entspricht exakt der frueheren Reihenfolge im Script-Block und
   darf nicht veraendert werden: Ueber Dateigrenzen hinweg gibt es kein
   Hoisting mehr, und start.js setzt window.__dataReadyPromise, das berater.js
   beim Laden bereits liest. */

/* Versionsnummer der laufenden App (v162): aus dem eigenen ?v= dieser Datei,
   das bei jedem Veröffentlichen hochgezählt wird. 0 = unbekannt. */
const APP_VERSION = (() => {
  const m = String((document.currentScript && document.currentScript.src) || '').match(/[?&]v=(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
})();

let BAUM_DATA = [];
let SORTEN_DATA = [];
/* Nie existierende Platzhalter-IDs, die aus alten Importen stammen und
   ausgeblendet bleiben. W20 wurde entfernt: Die ID ist seit August 2026 an
   die Walnuss "Fernor" vergeben, die dadurch unsichtbar war. */
const BLACKLIST = new Set(['W21','W22']);
/* Editierabstand nach Levenshtein. Liegt hier, weil sowohl die Preiszuordnung
   in kataster.js als auch der Sortenberater darauf zugreifen — kern.js laedt
   als Erste. */
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({length: m+1}, ()=>Array(n+1).fill(0));
  for(let i=0;i<=m;i++) dp[i][0]=i;
  for(let j=0;j<=n;j++) dp[0][j]=j;
  for(let i=1;i<=m;i++) for(let j=1;j<=n;j++){
    dp[i][j] = Math.min(dp[i-1][j]+1, dp[i][j-1]+1, dp[i-1][j-1]+(a[i-1]!==b[j-1]?1:0));
  }
  return dp[m][n];
}

/* Preis in oesterreichischer Schreibweise: 1.234,50 € statt 1234.50 EUR.
   Vorher stand die Formatierung an fuenfzehn Stellen einzeln im Code und
   lieferte ueberall die englische Form - ausgerechnet dort, wo es ums Geld
   geht. Eine Funktion, damit sie nicht wieder auseinanderlaufen.

   Von Hand statt ueber Intl.NumberFormat: Dessen Ausgabe haengt an den
   Gebietsdaten des Geraets - Zeichen, Stellung des Zeichens und Art des
   Leerzeichens koennen sich unterscheiden. Auf dem Zielgeraet (iPhone 8,
   iOS 16) sind diese Daten von 2022. Hier soll ueberall dasselbe stehen,
   auch im PDF und in der Mail.

   Kein Wert heisst kein Preis: Gibt eur() fuer null einen leeren Text
   zurueck, faellt der Aufrufer auf seinen eigenen Text zurueck ("Preis wird
   mit dem Angebot bekanntgegeben"). Eine erfundene 0,00 € waere eine
   Preisauskunft, die niemand gegeben hat. */
function eur(n){
  const z = Number(n);
  if(n === null || n === undefined || n === '' || !isFinite(z)) return '';
  const teile = Math.abs(z).toFixed(2).split('.');
  const ganz = teile[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${z < 0 ? '-' : ''}${ganz},${teile[1]} €`;
}

function escHtml(s){return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function escAttr(s){return (s||'').replace(/&/g,'&amp;').replace(/'/g,'&#39;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\(/g,'&#40;').replace(/\)/g,'&#41;');}

function showToast(msg, type, duration){
  type = type || 'info';
  duration = duration || 3000;
  const container = document.getElementById('toast-container');
  if(!container) return;
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  t.addEventListener('click', ()=>{ t.classList.remove('show'); setTimeout(()=>t.remove(), 250); });
  container.appendChild(t);
  requestAnimationFrame(()=>{ requestAnimationFrame(()=>{ t.classList.add('show'); }); });
  setTimeout(()=>{ t.classList.remove('show'); setTimeout(()=>t.remove(), 250); }, duration);
}

function debounce(fn, ms){ let t; return function(){ clearTimeout(t); t = setTimeout(()=>fn.apply(this, arguments), ms); }; }

let _undoBuf = null;
let _undoTimer = null;
let _undoEl = null;
function setUndo(type, data, text){
  if(_undoEl && _undoEl.parentElement) _undoEl.remove();
  clearTimeout(_undoTimer);
  _undoBuf = {type, data};
  const c=document.getElementById('toast-container');
  if(!c) return;
  const el=document.createElement('div');
  el.className='toast info';
  el.style.cssText='display:flex;gap:8px;align-items:center;cursor:pointer;min-width:0;';
  const txt=document.createElement('span'); txt.textContent=text || 'Gelöscht — '; el.appendChild(txt);
  const btn=document.createElement('span'); btn.textContent='Rückgängig (30s)'; btn.style.cssText='color:var(--dachziegel,#B2543A);font-weight:600;white-space:nowrap;'; el.appendChild(btn);
  el.onclick=()=>{ doUndo(); if(el.parentElement) el.remove(); };
  c.appendChild(el);
  _undoEl=el;
  _undoTimer=setTimeout(()=>{ _undoBuf=null; _undoEl=null; if(el.parentElement){ el.style.opacity='0'; setTimeout(()=>{ el.remove(); }, 300); } }, 30000);
}
function doUndo(){
  if(!_undoBuf) return;
  const {type, data} = _undoBuf;
  _undoBuf = null;
  clearTimeout(_undoTimer);
  if(type==='sukz'){
    if(!state.sukzession[data.id]) state.sukzession[data.id]=[];
    state.sukzession[data.id].splice(data.idx, 0, data.item);
    saveState(); renderSukzList(data.id);
  } else if(type==='ernte'){
    if(!state.ernten[data.id]) state.ernten[data.id]=[];
    state.ernten[data.id].splice(data.idx, 0, data.item);
    _mittelCache=null;
    saveState(); renderErnteList(data.id);
  } else if(type==='phaeno'){
    setPhaenoEreignis(data.jahr, data.key, data.datum);
    renderPhaenoDisplay();
  } else if(type==='karte'){
    if(data.vorher === undefined) delete state.karte[data.id];
    else state.karte[data.id] = data.vorher;
    saveState();
    if(typeof zeichneKarte === 'function'){ zeichneKarte(); renderLageFilter(); }
  } else if(type==='anfrage'){
    /* Anfrage doch nicht erledigt (v153) */
    if(!state.anfragen) state.anfragen = {};
    state.anfragen[data.key] = data.vorher;
    saveState();
    if(typeof renderBaumTable === 'function') renderBaumTable();
    if(typeof eingangZahlZeigen === 'function') eingangZahlZeigen();
  } else if(type==='aufgabe'){
    /* Aufgabe zurück auf den vorigen Stand (v156) */
    if(!state.aufgaben) state.aufgaben = {};
    state.aufgaben[data.key] = data.vorher;
    saveState();
    if(typeof renderBaumTable === 'function') renderBaumTable();
    if(typeof eingangZahlZeigen === 'function') eingangZahlZeigen();
  } else if(type==='hinweis'){
    /* Hinweis doch nicht erledigt (v152) */
    if(!state.hinweise) state.hinweise = {};
    state.hinweise[data.key] = data.vorher;
    saveState();
    if(document.getElementById('hw-block') && typeof hinweisNeuZeichnen === 'function') hinweisNeuZeichnen(data.vorher.baum);
    if(typeof renderBaumTable === 'function') renderBaumTable();
    if(typeof eingangZahlZeigen === 'function') eingangZahlZeigen();
  } else if(type==='baumEdits'){
    /* Standorte prüfen (v139): vorherige baumEdits je Schlüssel, null = keiner */
    Object.keys(data.vorher).forEach(k => {
      if(data.vorher[k] === null) delete state.baumEdits[k];
      else state.baumEdits[k] = data.vorher[k];
    });
    saveState(); renderBaumTable();
  } else if(type==='swale'){
    Object.assign(state.satPositions, data.vorher);
    saveState(); renderSatMarkers();
  } else if(type==='baumTot'){
    state.fruehereBaeume[data.id] = state.fruehereBaeume[data.id].slice(1);
    if(data.custom) state.customTrees.push(data.custom);
    if(data.edit) state.baumEdits[data.schluessel] = data.edit;
    state.ernten[data.id] = data.ernten;
    state.sukzession[data.id] = data.sukzession;
    _mittelCache = null;
    saveState(); closeModal(); refreshFilterOptions(); renderBaumTable(); renderSatMarkers();
  } else if(type==='baum'){
    state.customTrees.push(data.tree);
    if(data.pos) state.positions[data.id] = data.pos;
    if(data.satPos) state.satPositions[data.id] = data.satPos;
    if(data.edit) state.baumEdits[data.id] = data.edit;
    saveState(); renderBaumTable(); renderPins(); renderSatMarkers();
  }
  showToast('Rückgängig gemacht.','success');
}

function _shareText(title, text){
  if(navigator.share){ navigator.share({title, text}).catch(()=>{}); }
  else if(navigator.clipboard){ navigator.clipboard.writeText(text).then(()=>showToast('In Zwischenablage kopiert.','success')); }
  else { showToast('Teilen nicht verfügbar.','error'); }
}
function shareBaum(id){
  const t = getTree(id); if(!t) return;
  const lines = [(t.sorte||'Unbekannt')+' (ID: '+t.id+')'];
  if(t.frucht) lines.push('Obstart: '+t.frucht);
  if(t.pflueckzeitpunkt||t.pflueck_reifezeit) lines.push('Pflückzeit: '+(t.pflueckzeitpunkt||t.pflueck_reifezeit));
  if(t.standort_zeile) lines.push('Standort: '+t.standort_zeile);
  if(t.genussreife) lines.push('Genussreife: '+t.genussreife);
  _shareText('Baum '+t.id, lines.join('\n'));
}
function shareSorte(name){
  const s = getSorte(name); if(!s) return;
  const lines = [s.sorte];
  if(s.frucht) lines.push('Obstart: '+s.frucht);
  if(s.pflueckzeitpunkt||s.pflueck_reifezeit) lines.push('Pflückzeit: '+(s.pflueckzeitpunkt||s.pflueck_reifezeit||'–'));
  if(s.genussreife) lines.push('Genussreife: '+s.genussreife);
  if(s.geschmack) lines.push('Geschmack: '+s.geschmack);
  if(s.befruchtungspartner) lines.push('Befruchtung: '+s.befruchtungspartner);
  if(s.ertrag) lines.push('Ertrag: '+s.ertrag);
  if(s.herkunft_jahr||s.herkunft) lines.push('Herkunft: '+(s.herkunft_jahr||s.herkunft));
  if(s.frucht_beschreibung) lines.push('Frucht: '+s.frucht_beschreibung);
  if(s.eigenschaften) lines.push('Eigenschaften: '+s.eigenschaften);
  if(s.standort_anspruch) lines.push('Standortansprüche: '+s.standort_anspruch);
  const mittel = calcPfluckMittel(s.sorte);
  if(mittel) lines.push('Pflückreife ermittelt: → '+mittel.wert+' ('+mittel.anzahl+' Ernten)');
  if(s.baum_ids&&s.baum_ids.length) lines.push('Bäume: '+s.baum_ids.join(', '));
  _shareText('Sorte '+s.sorte, lines.join('\n'));
}

const LS_KEY = "hendlberghof_obstdb_v1";

let SEED_POSITIONS = {};
function loadState(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(raw){
      const parsed = JSON.parse(raw);
      // Seed-Positionen nur ergänzen, falls noch keine eigenen Positionen gesetzt wurden
      if(!parsed.positions) parsed.positions = {};
      if(Object.keys(parsed.positions).length === 0){
        parsed.positions = Object.assign({}, SEED_POSITIONS);
      }
      return parsed;
    }
  }catch(e){ console.error('State corrupted, resetting:', e); setTimeout(()=>showToast('Gespeicherte Daten beschädigt — Zurückgesetzt.','error',5000),500); }
  return { positions: Object.assign({}, SEED_POSITIONS), sukzession:{}, ernten:{}, verifiziert:{}, customTrees:[], baumEdits:{}, sortenEdits:{}, importLog:[], importSnapshots:[], phaenologie:{}, sortenSichtbar:{}, preislisten:{}, bestellungen:[], satPositions:{}, deletedSatPositions:{}, obstarten:{}, merklisten:{}, produktion:{}, betrieb:{}, karte:{}, hinweise:{}, protokoll:{}, anfragen:{}, aufgaben:{}, erinnerung:{}, waldgarten:{} };
}
let _saveTimer = null;
function saveState(){
  _sortenCache = null;
  _mittelCache = null;
  invalidateTreeCache();
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(()=>{
    localStorage.setItem(LS_KEY, JSON.stringify(state));
    if(typeof hofSyncBald === 'function') hofSyncBald();
  }, 300);
}
let state;
function initState(){
  state = loadState();
  if(!state.verifiziert) state.verifiziert = {};
  if(!state.customTrees) state.customTrees = [];
  if(!state.baumEdits) state.baumEdits = {};
  if(!state.sortenEdits) state.sortenEdits = {};
  if(!state.importLog) state.importLog = [];
  if(!state.importSnapshots) state.importSnapshots = [];
  if(!state.phaenologie) state.phaenologie = {};
  if(!state.sortenSichtbar) state.sortenSichtbar = {};
  if(!state.preislisten) state.preislisten = {};
  if(!state.bestellungen) state.bestellungen = [];
  if(!state.sukzession) state.sukzession = {};
  if(!state.ernten) state.ernten = {};
  if(!state.satPositions) state.satPositions = {};
  if(!state.deletedSatPositions) state.deletedSatPositions = {};
  if(!state.obstarten) state.obstarten = {};   /* Abwandlungen zu OBSTARTEN_STANDARD */
  if(!state.merklisten) state.merklisten = {};
  if(!state.produktion) state.produktion = {};
  if(!state.betrieb) state.betrieb = {};
  if(!state.karte) state.karte = {};   /* Kartenobjekte aus der App (v123), Vorrang vor data/flaechen.json */
  if(!state.fruehereBaeume) state.fruehereBaeume = {};
  if(!state.hinweise) state.hinweise = {};     /* Hinweise an Volkmar (v152), privat */
  if(!state.protokoll) state.protokoll = {};   /* wer hat was eingetragen (v152), privat */
  if(!state.anfragen) state.anfragen = {};     /* Kundenanfragen (v153), privat, nur Admin */
  if(!state.aufgaben) state.aufgaben = {};     /* Aufgaben an Helfer (v156), privat */
  if(!state.waldgarten) state.waldgarten = {}; /* Topfplan Waldgarten (v159), öffentlich */
  if(!state.erinnerung) state.erinnerung = {}; /* Erntekalender für die Wochenmail (v156), privat, nur Admin */
  invalidateTreeCache();
}

function toggleVerifiziert(sorteName, context){
  if(state.verifiziert[sorteName]){
    delete state.verifiziert[sorteName];
  } else {
    state.verifiziert[sorteName] = new Date().toISOString().slice(0,10);
  }
  saveState();
  renderResults();
  if(context && context.baumId) openBaumModal(context.baumId);
  else openSortenModal(sorteName);
}

/* ---------- Editierbarkeit (Anmeldung über den eigenen Server, hofsync.js; seit v149 statt Firebase) ---------- */
function isEditMode(){ return !!window.__anmeldung; }
function getCurrentState(){ return state; }

/* Bestellungen kommen seit 3.8.2026 aus einem eigenen, nur angemeldet lesbaren
   Dokument — nicht mehr aus dem oeffentlichen state. Zusammengefuehrt wird wie
   bisher ueber die ID, damit zwei Geraete sich nicht gegenseitig ueberschreiben. */
function applyRemoteBestellungen(liste){
  if(!Array.isArray(liste)) return;
  if(!state.bestellungen) state.bestellungen = [];
  const vorhanden = new Set(state.bestellungen.map(o => o.id));
  let neu = 0;
  liste.forEach(o=>{ if(o && o.id && !vorhanden.has(o.id)){ state.bestellungen.push(o); neu++; } });
  if(neu){
    localStorage.setItem(LS_KEY, JSON.stringify(state));
    if(typeof renderBestellhistorie === 'function') renderBestellhistorie();
  }
}
function applyRemoteState(remote){
  if(!remote) return;
  const localKeys = Object.keys(state.satPositions||{});
  const remoteKeys = remote.satPositions ? Object.keys(remote.satPositions) : [];
  console.log('[sync] local satPositions:', localKeys, 'remote:', remoteKeys);
  /* Stale customTrees/Edits/Positions DES REMOTE bereinigen BEVOR merge */
  const baumIds = new Set(BAUM_DATA.map(b=>b.id));
  const uebernahmeIds = new Set((state.customTrees||[]).concat(remote.customTrees||[])
    .filter(istEigenerBaum).map(c=>c.id));
  Object.keys(Object.assign({}, state.fruehereBaeume, remote.fruehereBaeume)).forEach(id=> uebernahmeIds.add(id));
  const isAlive = (id)=> !BLACKLIST.has(id) && (baumIds.has(id) || id.startsWith('NEU-') || uebernahmeIds.has(id));
  if(remote.customTrees && Array.isArray(remote.customTrees)){
    remote.customTrees = remote.customTrees.filter(c=> isAlive(c.id));
  }
  if(remote.baumEdits && typeof remote.baumEdits === 'object'){
    for(const k of Object.keys(remote.baumEdits)){ if(!isAlive(k)) delete remote.baumEdits[k]; }
  }
  if(remote.positions && typeof remote.positions === 'object'){
    for(const k of Object.keys(remote.positions)){ if(!isAlive(k)) delete remote.positions[k]; }
  }
  /* Deep merge: Nested-Objekte Einträge beider Seiten zusammenführen */
  const _mergeObj=(local, remote)=>{
    const out=Object.assign({}, local||{});
    if(remote && typeof remote==='object' && !Array.isArray(remote)){
      Object.keys(remote).forEach(k=>{ out[k]=remote[k]; });
    }
    return out;
  };
  const _mergeArrFern=(local, remote, key='id')=>{
    if(!Array.isArray(remote)) return local||[];
    if(!Array.isArray(local)) return remote;
    const fern=new Set(remote.map(x=>x[key]));
    return remote.concat(local.filter(x=>!fern.has(x[key])));
  };
  const _mergeArr=(local, remote, key='id')=>{
    if(!Array.isArray(remote)) return local||[];
    if(!Array.isArray(local)) return remote;
    const ids=new Set(local.map(x=>x[key]));
    return local.concat(remote.filter(x=>!ids.has(x[key])));
  };
  state.verifiziert = _mergeObj(state.verifiziert, remote.verifiziert);
  state.baumEdits = _mergeObj(state.baumEdits, remote.baumEdits);
  state.sortenEdits = _mergeObj(state.sortenEdits, remote.sortenEdits);
  state.positions = _mergeObj(state.positions, remote.positions);
  state._pinFmt = remote._pinFmt || state._pinFmt;
  state.phaenologie = _mergeObj(state.phaenologie, remote.phaenologie);
  state.sortenSichtbar = _mergeObj(state.sortenSichtbar, remote.sortenSichtbar);
  state.obstarten = _mergeObj(state.obstarten, remote.obstarten);
  /* Einstellungen aus der Verwaltung (A1). Fehlten hier bis 5.8.2026 — mit der
     Folge, dass Preise, Kapazitaet und Betriebsmodus zwar in die Cloud gingen,
     aber auf keinem anderen Geraet je ankamen. Der Konfigurator zeigte
     Besuchern weiter "Preis nach Angebot", obwohl Preise hinterlegt waren, und
     der Schalter "Shop aktiv" haette fuer Besucher nie gewirkt — eine Sperre,
     die stillschweigend nicht sperrt, ist schlimmer als keine. */
  state.produktion = _mergeObj(state.produktion, remote.produktion);
  state.betrieb = _mergeObj(state.betrieb, remote.betrieb);
  state.karte = _mergeObj(state.karte, remote.karte);
  state.fruehereBaeume = _mergeObj(state.fruehereBaeume, remote.fruehereBaeume);
  /* Merklisten NUR im angemeldeten Zustand zusammenfuehren. Ohne diese Bedingung
     bekaeme ein Besucher am Hof die Merkliste des Betriebs ins Geraet gespielt -
     seine eigene liegt seit A3 in einem getrennten, geraetelokalen Topf. */
  if(typeof isEditMode === 'function' && isEditMode())
    state.merklisten = _mergeObj(state.merklisten, remote.merklisten);
  state.preislisten = _mergeObj(state.preislisten, remote.preislisten);
  state.sukzession = _mergeObj(state.sukzession, remote.sukzession);
  state.ernten = _mergeObj(state.ernten, remote.ernten);
  state.deletedSatPositions = _mergeObj(state.deletedSatPositions, remote.deletedSatPositions);
  state.satPositions = _mergeObj(state.satPositions, remote.satPositions);
  if(state.deletedSatPositions){
    const remSat = remote.satPositions||{};
    Object.keys(state.deletedSatPositions).forEach(id=>{
      if(id in remSat){ delete state.deletedSatPositions[id]; }
      else { delete state.satPositions[id]; }
    });
  }
  state.bestellungen = _mergeArr(state.bestellungen, remote.bestellungen);
  state.importLog = _mergeArr(state.importLog, remote.importLog);
  state.importSnapshots = _mergeArr(state.importSnapshots, remote.importSnapshots, 'importId');
  /* Bei gleicher ID gilt die Cloud (v125): Sonst behält ein Gerät mit altem
     Stand seine Fassung eines übernommenen Baums und schreibt sie beim
     nächsten Speichern zurück – so ging am 27.10.2026 die Korrektur von
     931/932 verloren. Nur Bäume, die die Cloud noch nicht kennt, bleiben
     lokal dazu. */
  state.customTrees = _mergeArrFern(state.customTrees, remote.customTrees);
  _mittelCache=null;
  _sortenCache=null;
  invalidateTreeCache();
  if(!state.verifiziert) state.verifiziert = {};
  if(!state.customTrees) state.customTrees = [];
  if(!state.baumEdits) state.baumEdits = {};
  if(!state.sortenEdits) state.sortenEdits = {};
  if(!state.importLog) state.importLog = [];
  if(!state.importSnapshots) state.importSnapshots = [];
  if(!state.phaenologie) state.phaenologie = {};
  if(!state.sortenSichtbar) state.sortenSichtbar = {};
  if(!state.preislisten) state.preislisten = {};
  if(!state.bestellungen) state.bestellungen = [];
  if(!state.sukzession) state.sukzession = {};
  if(!state.ernten) state.ernten = {};
  if(!state.satPositions) state.satPositions = {};
  if(!state.deletedSatPositions) state.deletedSatPositions = {};
  if(!state.obstarten) state.obstarten = {};
  if(!state.merklisten) state.merklisten = {};
  if(!state.produktion) state.produktion = {};
  if(!state.betrieb) state.betrieb = {};
  if(!state.karte) state.karte = {};
  if(!state.fruehereBaeume) state.fruehereBaeume = {};
  zustandNachFernaenderung();
}

/* Nach Änderungen vom Server (hofsync.js, früher applyRemoteState): Zwischenspeicher
   verwerfen, im Gerät sichern, neu zeichnen. Schickt selbst nichts. */
function zustandNachFernaenderung(){
  _mittelCache = null;
  _sortenCache = null;
  invalidateTreeCache();
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch(e){}
  /* Arbeitskopie der Merklisten nachziehen, sonst zeigt dieses Gerät weiter den
     Stand von vor der Synchronisierung. */
  if(typeof ladeMerklisten === 'function') ladeMerklisten();
  refreshFilterOptions();
  renderBaumTable();
  renderResults();
  renderUnplacedSelect();
  if(typeof wgZeichnen === 'function') wgZeichnen();
  if(document.getElementById('tab-lageplan').style.display!=='none') renderPins();
  if(satMap){
    renderSatMarkers();
    if(typeof zeichneKarte === 'function' && !(typeof _kb !== 'undefined' && _kb)) zeichneKarte();
  }
  if(typeof eingangZahlZeigen === 'function') eingangZahlZeigen();
}

/* ---------- Betriebsmodus (A1) ----------
   Die App soll auch für andere Betriebe taugen: eine Baumschule mit
   besichtigbarer Fläche, einen reinen Versandhandel, einen Schaugarten ohne
   Verkauf. Statt solche Annahmen im Code zu verteilen, steht hier ein Schalter.

   Dazu „Shop aktiv" als eigener Hebel für die Saisonpause: Merken bleibt
   möglich, Bestellen nicht. Wer im Juli den Bestellschluss überschritten hat,
   will Interessenten nicht verlieren, sondern vertrösten. */
const BETRIEBSMODI = {
  A: { label:'Schaugarten und Manufaktur', kataster:true,  eigenproduktion:true,  fremdliste:true },
  B: { label:'Baumschule',                 kataster:true,  eigenproduktion:false, fremdliste:true },
  C: { label:'Nur Sortenliste',            kataster:false, eigenproduktion:false, fremdliste:true },
  D: { label:'Nur Kataster',               kataster:true,  eigenproduktion:false, fremdliste:false }
};

function getBetrieb(){
  const b = (typeof state !== 'undefined' && state && state.betrieb) || {};
  const modus = BETRIEBSMODI[b.modus] ? b.modus : 'A';
  /* shop_aktiv fehlt = aktiv. Ein neuer Betrieb soll verkaufen können, ohne
     erst einen Schalter zu finden. */
  const schalter = b.shop_aktiv !== false;
  /* Bestellzeitraum (v132): Mit Bestellbeginn und -schluss ruht der Verkauf
     außerhalb von selbst. Ohne Bestellbeginn zählt nur der Schalter. */
  const imZeitraum = (typeof getProduktion === 'function') ? imBestellzeitraum(getProduktion().saison) : true;
  return Object.assign({ modus, shop_aktiv: schalter && imZeitraum, shop_schalter: schalter,
                         adresse: b.adresse || '' }, BETRIEBSMODI[modus]);
}

function imBestellzeitraum(saison, heute){
  const s = saison || {};
  const tag = v => { const m = String(v || '').match(/^(\d{1,2})-(\d{1,2})$/); return m ? Number(m[1]) * 100 + Number(m[2]) : null; };
  const von = tag(s.bestellbeginn), bis = tag(s.bestellschluss);
  if(von === null || bis === null) return true;
  const d = heute || new Date();
  const jetzt = (d.getMonth() + 1) * 100 + d.getDate();
  return von <= bis ? (jetzt >= von && jetzt <= bis) : (jetzt >= von || jetzt <= bis);   /* über den Jahreswechsel */
}

/* ---------- Obstart-Regeln ----------
   Bestimmt, was je Obstart angeboten wird. Gesteuert über Daten statt über
   Sonderfälle im Code: Eine neue Obstart braucht eine Zeile, keinen Eingriff in
   die Logik. Ohne das würde der Konfigurator auf Apfel und Birne verdrahtet und
   beim ersten Zwetschken-Import wieder geöffnet.

     veredelung   Wird diese Obstart überhaupt veredelt angeboten?
     mehrsorten   Dürfen mehrere Sorten auf einen Baum?
     max_sorten   Obergrenze; nur bei mehrsorten von Belang.

   Walnuss steht bewusst auf veredelung:false — vorerst kein Angebot. Die Sorten
   bleiben in Kataster, Übersicht und Berater voll sichtbar; sie sind lediglich
   nicht bestellbar. Nicht anbieten heißt nicht verstecken.

   Schlüssel sind kleingeschrieben, nachgeschlagen wird ebenso. Die Daten führen
   „Apfel", ZIELE_DEF führt „apfel" — diese Uneinheitlichkeit soll hier nicht
   noch einmal zur Falle werden.

   Unbekannte Obstarten gelten als nicht veredelbar und nicht mehrsortenfähig.
   Bewusst vorsichtig: lieber eine zu wenig anbieten als eine zu viel. */
const OBSTARTEN_STANDARD = {
  'apfel':     { veredelung:true,  mehrsorten:true,  max_sorten:4 },
  'birne':     { veredelung:true,  mehrsorten:true,  max_sorten:4 },
  'walnuss':   { veredelung:false, mehrsorten:false, max_sorten:1 },
  'zwetschke': { veredelung:true,  mehrsorten:false, max_sorten:1 },
  'kirsche':   { veredelung:true,  mehrsorten:false, max_sorten:1 },
  'paw paw':   { veredelung:false, mehrsorten:false, max_sorten:1 }
};
const OBSTART_UNBEKANNT = { veredelung:false, mehrsorten:false, max_sorten:1 };

/* Gruppen und Wuchsform für den Reiter Kataster (v127, Volkmar 27.10.2026).
   Getrennt von OBSTARTEN_STANDARD, damit „bekannt“ dort (Bestellbarkeit)
   nicht für jede hier genannte Art wahr wird. Abwandeln lässt es sich über
   state.obstarten[art].gruppe bzw. .wuchs. */
const OBST_GRUPPEN = [
  { id:'kernobst', titel:'Kernobst' }, { id:'steinobst', titel:'Steinobst' },
  { id:'schalenobst', titel:'Schalenobst' }, { id:'beeren', titel:'Beeren' },
  { id:'wildobst', titel:'Wildobst' }, { id:'waerme', titel:'Wärmeliebend & Ranken' },
  { id:'sonstige', titel:'Sonstige' }
];
const OBST_WUCHS = { baum:'Bäume', strauch:'Sträucher', kletter:'Ranken' };
const OBSTART_GRUPPE = {
  'apfel':['kernobst','baum'], 'birne':['kernobst','baum'], 'quitte':['kernobst','baum'], 'mispel':['kernobst','baum'], 'nashi':['kernobst','baum'],
  'kirsche':['steinobst','baum'], 'weichsel':['steinobst','baum'], 'zwetschke':['steinobst','baum'], 'pflaume':['steinobst','baum'],
  'marille':['steinobst','baum'], 'pfirsich':['steinobst','baum'], 'mirabelle':['steinobst','baum'], 'ringlotte':['steinobst','baum'], 'kriecherl':['steinobst','baum'],
  'walnuss':['schalenobst','baum'], 'haselnuss':['schalenobst','strauch'], 'maroni':['schalenobst','baum'], 'edelkastanie':['schalenobst','baum'], 'mandel':['schalenobst','baum'],
  'johannisbeere':['beeren','strauch'], 'ribisel':['beeren','strauch'], 'stachelbeere':['beeren','strauch'], 'himbeere':['beeren','strauch'],
  'brombeere':['beeren','strauch'], 'aronia':['beeren','strauch'], 'kamtschatka-beere':['beeren','strauch'], 'kamtschatkabeere':['beeren','strauch'],
  'haskap':['beeren','strauch'], 'heidelbeere':['beeren','strauch'], 'jostabeere':['beeren','strauch'],
  'dirndl':['wildobst','strauch'], 'kornelkirsche':['wildobst','strauch'], 'felsenbirne':['wildobst','strauch'], 'elsbeere':['wildobst','baum'],
  'sanddorn':['wildobst','strauch'], 'ölweide':['wildobst','strauch'], 'speierling':['wildobst','baum'], 'holunder':['wildobst','strauch'],
  'weintraube':['waerme','kletter'], 'wein':['waerme','kletter'], 'kiwi':['waerme','kletter'], 'feige':['waerme','strauch'],
  'granatapfel':['waerme','strauch'], 'paw paw':['waerme','baum'], 'maulbeere':['waerme','baum'], 'che':['waerme','baum'], 'kaki':['waerme','baum']
};
function obstartGruppe(frucht){
  const k = obstartSchluessel(frucht);
  const eigen = (typeof state !== 'undefined' && state && state.obstarten && state.obstarten[k]) || {};
  const std = OBSTART_GRUPPE[k] || [];
  return { gruppe:eigen.gruppe || std[0] || 'sonstige', wuchs:eigen.wuchs || std[1] || 'baum' };
}

function obstartSchluessel(frucht){ return String(frucht || '').trim().toLowerCase(); }

/* Liefert immer ein vollständiges Regelobjekt, nie undefined.
   `bekannt` unterscheidet „bewusst gesperrt" von „nie hinterlegt". */
function getObstartRegel(frucht){
  const k = obstartSchluessel(frucht);
  /* state.obstarten erlaubt es, Regeln später über die Verwaltung zu ergänzen
     oder abzuwandeln, ohne den Code anzufassen. */
  const eigen = (typeof state !== 'undefined' && state && state.obstarten
                 && state.obstarten[k]) || null;
  const standard = OBSTARTEN_STANDARD[k] || null;
  if(!k || (!standard && !eigen)) return Object.assign({bekannt:false}, OBSTART_UNBEKANNT);
  return Object.assign({bekannt:true}, OBSTART_UNBEKANNT, standard || {}, eigen || {});
}

function istVeredelbar(frucht){ return getObstartRegel(frucht).veredelung === true; }

function maxSortenProBaum(frucht){
  const r = getObstartRegel(frucht);
  return r.mehrsorten ? Math.max(1, parseInt(r.max_sorten, 10) || 1) : 1;
}

function istMehrsortenfaehig(frucht){ return maxSortenProBaum(frucht) > 1; }

/* Alle hinterlegten Obstarten — Standard plus eigene. Für Auswahlfelder. */
function bekannteObstarten(){
  const menge = new Set(Object.keys(OBSTARTEN_STANDARD));
  Object.keys((typeof state !== 'undefined' && state && state.obstarten) || {})
    .forEach(k => menge.add(k));
  return Array.from(menge).sort();
}

/* ---------- Zusammengeführte Baumliste (zwischengespeichert) ----------
   getTree() war als getAllTrees().find() gebaut, und getAllTrees() setzte die Liste
   bei jedem Aufruf neu zusammen. Gemessen am Standort-Berater: 503 Aufrufe für zwölf
   Karten, davon 502 aus getTree() — rund 93 % der Renderzeit reine Wiederholung, mit
   quadratischem Wachstum bei mehr Bäumen.

   Der Zwischenspeicher wird überall dort verworfen, wo auch _sortenCache und
   _mittelCache verworfen werden — also bei jeder Zustandsänderung.

   ACHTUNG: Aufrufer erhalten jetzt dieselbe Liste und dieselben Baumobjekte.
   Beides darf nicht verändert werden. Alle elf Aufrufstellen wurden geprüft, sie
   lesen ausschließlich (filter/map/forEach/find liefern neue Objekte bzw. lesen nur).
   Wer künftig ein Ergebnis verändern will, arbeitet auf einer Kopie. */
let _treeMap = null, _treeList = null;

/* Aus der Bestandsprüfung übernommene Bäume (quelle:'pruefung') tragen ihre
   Etikettnummer als ID statt einer NEU-Nummer: Am Baum hängt diese Nummer,
   eine zweite würde nur verwirren. Das Aufräumen beim Start und beim Abgleich
   verwirft sonst jedes Overlay, dessen ID weder im Katalog steht noch mit
   NEU- beginnt — samt Stecknadel. Diese Kennung nimmt sie davon aus. */
/* Dasselbe gilt für alles, was in der App angelegt wird (quelle:'app', seit v142).
   Bis dahin verschwand ein neuer Baum mit eigener Nummer beim nächsten Abgleich
   (682 am 29./30.10.2026): nur die Stecknadel blieb übrig. */
function istEigenerBaum(c){ return !!(c && (c.quelle === 'pruefung' || c.quelle === 'app')); }
/* Abgestorbene Bäume (v142): Die Nummer bleibt am Ort, der Baum wandert samt
   Ernten und Beobachtungen nach state.fruehereBaeume[id] (neuester zuerst).
   Steht unter der Nummer kein lebender Baum, ist der Platz frei. */
function freiePlaetze(){
  return Object.keys(state.fruehereBaeume || {})
    .filter(id=> (state.fruehereBaeume[id] || []).length && !getTree(id))
    .sort((a, b)=> a.localeCompare(b, 'de', {numeric:true}));
}
function invalidateTreeCache(){ _treeMap = null; _treeList = null; }

function getTreeMap(){
  if(_treeMap) return _treeMap;
  const custom = state.customTrees || [];
  /* Nach wirksamer ID zusammenführen: Ein in der App angelegter Baum kann per
     baumEdit die ID eines Katalogbaums erhalten (NEU-1 -> W20). Ohne diesen
     Schritt stünde er doppelt in der Liste, sobald er auch im Katalog steht.
     Das Overlay gewinnt, weil es den neueren Stand trägt. */
  const nachId = new Map();
  /* Abgestorbene Katalogbäume stehen weiter in der Datei, zählen aber nicht mehr. */
  const tot = new Set(Object.values(state.fruehereBaeume || {}).flat().map(f=> f.schluessel));
  BAUM_DATA.filter(t=> !tot.has(t.id)).concat(custom).forEach(t=>{
    if(BLACKLIST.has(t.id)) return;
    const edit = (state.baumEdits && state.baumEdits[t.id]) || {};
    const merged = Object.assign({}, t, edit);
    if(BLACKLIST.has(merged.id)) return;
    nachId.set(merged.id, merged);
  });
  _treeMap = nachId;
  return nachId;
}
function getAllTrees(){
  if(!_treeList) _treeList = Array.from(getTreeMap().values());
  return _treeList;
}
function getTree(id){ return getTreeMap().get(id); }

/* ---------- Protokoll (v152) ----------
   Was Helfer eintragen (Ernte, Beobachtung, Lage), mit Name und Zeit – für den
   Eingang des Admins. Liegt als private Art kataster_protokoll am Server und
   nicht in den Einträgen selbst: Ernten und Lagen sind ohne Anmeldung lesbar,
   die Namen der Helfer gehören dort nicht hin. Was Volkmar selbst einträgt,
   kommt nicht ins Protokoll. */
function protokollEintrag(art, baum, text){
  if(typeof isMitarbeiter !== 'function' || !isMitarbeiter() || !state) return;
  if(!state.protokoll) state.protokoll = {};
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  state.protokoll[id] = { zeit:new Date().toISOString(), von:(typeof hofWer === 'function' ? hofWer() : 'Helfer'),
    art, baum:String(baum || ''), text:String(text || '').slice(0, 300) };
}

/* ---------- Mehrsortenbäume (v150) ----------
   Ein Baum, mehrere Sorten – auch verschiedene Obstarten (Volkmar 18.11.2026).
   Der Baum selbst trägt wie immer id, sorte, frucht, veredelt: das ist die
   erste Sorte. Die übrigen stehen in t.weitere_sorten:
     [{ nr, sorte, frucht, veredelt, zustand }]
   nr ist die eigene Etikettnummer des Astes (Volkmar: „Nummern wie bei der
   ID“). Sie öffnet über Suche und QR-Code denselben Baum. Unterlage, Standort,
   Pflanzjahr, Ernten, Beobachtungen und Stecknadel gehören zum ganzen Baum. */
const MEHRSORTEN_MAX = 5;
const MEHRSORTEN_ZUSTAENDE = ['angewachsen', 'ausgefallen', 'nachveredeln'];
function weitereSorten(t){
  return ((t && t.weitere_sorten) || []).filter(w => w && (w.sorte || w.nr));
}
function istMehrsortenbaum(t){ return weitereSorten(t).length > 0; }
/* Alle Sorten des Baums, die erste zuerst. */
function baumSorten(t){
  if(!t) return [];
  return [{ nr:t.id, sorte:t.sorte || '', frucht:t.frucht || '', veredelt:t.veredelt || '', zustand:'', haupt:true }]
    .concat(weitereSorten(t).map(w => Object.assign({}, w)));
}
/* Kurzer Text für Listen, Karte und Lageplan. */
function baumSortenText(t){
  if(!istMehrsortenbaum(t)) return (t && t.sorte) || '';
  /* Ausgefallene Veredelungen nicht mitzählen – der Text sagt, was wächst. */
  return `Mehrsortenbaum: ${baumSorten(t).filter(s => s.zustand !== 'ausgefallen').map(s => s.sorte || 'Sorte offen').join(', ')}`;
}
function baumObstarten(t){
  return Array.from(new Set(baumSorten(t).map(s => s.frucht).filter(Boolean)));
}
/* Baum zu einer Nummer – Baum-ID oder Etikettnummer eines Astes, ohne
   Rücksicht auf Groß- und Kleinschreibung. */
function baumNachNummer(nr){
  const n = String(nr || '').trim().toUpperCase();
  if(!n) return null;
  for(const t of getAllTrees()){
    if(String(t.id).toUpperCase() === n) return t;
  }
  for(const t of getAllTrees()){
    if(weitereSorten(t).some(w => String(w.nr || '').toUpperCase() === n)) return t;
  }
  return null;
}
/* Alle vergebenen Nummern (Bäume und Äste), außer denen eines Baums. */
function vergebeneNummern(ausserBaumId){
  const s = new Set();
  getAllTrees().forEach(t => {
    if(ausserBaumId !== undefined && t.id === ausserBaumId) return;
    s.add(String(t.id).toUpperCase());
    weitereSorten(t).forEach(w => { if(w.nr) s.add(String(w.nr).toUpperCase()); });
  });
  return s;
}

/* ---------- Tabs ---------- */
/* Rückweg vom Lageplan in die Baumkarte (v117): Wer in der Karte „Im
   Lageplan“ tippt, bekommt unter der Karte eine Leiste „Zurück zu …“. Sie
   öffnet die Karte wieder und kehrt in den Reiter zurück, aus dem man kam.
   Wer selbst einen anderen Reiter wählt, braucht sie nicht mehr. */
let _lageplanZurueck = null;   /* null oder { id, tab } oder { liste:true, tab } oder { pruefung:true, nr, pnr, tab } */
/* Setzliste (v137): Wer aus „Ohne Standort“ kommt, setzt der Reihe nach –
   IDs in der Reihenfolge der Liste, sonst null. Gilt nur im Lageplan. */
let _setzListe = null;
function activateTab(tabName){
  if(tabName!=='lageplan' && _lageplanZurueck){ _lageplanZurueck = null; renderLageplanZurueck(); }
  if(tabName!=='lageplan' && _setzListe){ _setzListe = null; if(typeof setzListeBeenden === 'function') setzListeBeenden(); }
  if(tabName==='daten' && !isAdmin()) return;
  if(tabName==='pruefung' && !isEditMode()) return;
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.toggle('active', b.dataset.tab===tabName));
  /* Hilfe und Daten liegen im Kontomenü (v151): dann ist das Personen-Symbol markiert. */
  document.querySelectorAll('.btn-login-toggle').forEach(b=>b.classList.toggle('active', tabName==='hilfe' || tabName==='daten'));
  document.querySelectorAll('main > section').forEach(s=>s.style.display='none');
  document.getElementById('tab-'+tabName).style.display='block';
  if(tabName==='lageplan'){
    if(typeof mapLayer!=='undefined' && mapLayer==='sat') initSatMap();
    else renderPins();
  }
  if(tabName==='pruefung' && typeof renderPruefung==='function') renderPruefung();
  if(tabName==='daten' && typeof renderPhaenoBox==='function') renderPhaenoBox();   /* seit v132 im Reiter Daten */
  if(tabName==='sortenberater' && typeof renderBaumfinder==='function') renderBaumfinder();
  if(tabName==='daten'){
    renderPreislistenAdmin();
    renderBestellhistorie();
    if(typeof renderProduktionAdmin === 'function') renderProduktionAdmin();
    if(typeof renderSortenrechte === 'function') renderSortenrechte();
    if(typeof renderEtikettenAdmin === 'function') renderEtikettenAdmin();
    renderOverlayPruefung();
    renderSortenlistenSichtbar();
    renderImportLog();
  }
}
document.querySelectorAll('.tab-btn[data-tab]').forEach(btn=>{
  btn.addEventListener('click', ()=> activateTab(btn.dataset.tab));
});

function showOnLageplan(id, vonKarte){
  const aktiv = document.querySelector('.tab-btn.active');
  const vorher = aktiv && aktiv.dataset.tab !== 'lageplan' ? aktiv.dataset.tab : null;
  closeModal();
  activateTab('lageplan');
  _lageplanZurueck = vonKarte ? {id, tab: vorher} : null;
  renderLageplanZurueck();
  lageZeigen(id);
}

function renderLageplanZurueck(){
  const sec = document.getElementById('tab-lageplan');
  let leiste = document.getElementById('lageplan-zurueck');
  if(!_lageplanZurueck || !sec){ if(leiste) leiste.remove(); if(typeof lagePunktWeg === 'function') lagePunktWeg(); return; }
  if(!leiste){
    leiste = document.createElement('button');
    leiste.type = 'button';
    leiste.id = 'lageplan-zurueck';
    leiste.className = 'lageplan-zurueck';
    leiste.addEventListener('click', lageplanZurueck);
    sec.prepend(leiste);   /* ganz oben und klebend, damit niemand scrollen muss (Volkmar 30.10.2026) */
  }
  const t = _lageplanZurueck.id ? getTree(_lageplanZurueck.id) : null;
  leiste.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="15 6 9 12 15 18"/></svg>
    ${_lageplanZurueck.liste ? '<span>Zurück zur Liste <span class="lz-sorte">Ohne Standort</span></span>'
      : _lageplanZurueck.pruefung ? `<span>Zurück zur <span class="lz-sorte">Prüfung</span> · ${escHtml(String(_lageplanZurueck.nr))}</span>`
      : `<span>Zurück zu <span class="lz-sorte">${escHtml((t && t.sorte) || 'Baum')}</span> · ${escHtml(String(_lageplanZurueck.id))}</span>`}`;
}
function lageplanZurueck(){
  const z = _lageplanZurueck;
  if(!z) return;
  _lageplanZurueck = null;
  renderLageplanZurueck();
  if(z.liste){ activateTab(z.tab || 'baumkataster'); katArtWaehlen('__ohne'); return; }
  if(z.pruefung){ activateTab(z.tab); pruefFotoZurueck(z.pnr); return; }
  if(z.tab) activateTab(z.tab);
  openBaumModal(z.id);
}

/* ---------- Filter-Optionen füllen ---------- */
function fillSelect(sel, values){
  const current = sel.value;
  const first = sel.querySelector('option[value=""]');
  sel.innerHTML = '';
  if(first) sel.appendChild(first);
  values.forEach(v=>{
    const o=document.createElement('option'); o.value=v; o.textContent=v; sel.appendChild(o);
  });
  if(values.includes(current)) sel.value = current;
}

/* ---------- Overlays aufräumen ----------
   Änderungen aus der App liegen als Overlay (customTrees/baumEdits/sortenEdits)
   über dem Katalog aus data/*.json und gewinnen zur Laufzeit immer. Sind sie
   einmal in den Katalog übernommen, sind sie nicht nur überflüssig, sondern
   schädlich: Sie verdecken jede spätere Korrektur am Katalog, die dann
   wirkungslos bleibt. Die Analyse meldet ausschließlich beweisbar Entbehrliches
   — Felder, die mit dem Katalog übereinstimmen, und Verwaistes ohne Bezug.
   Alles, was noch eigene Daten trägt, bleibt unangetastet. */

function overlayWertGleich(a, b){
  const norm = v => (v === undefined || v === null) ? ''
                  : (typeof v === 'object' ? JSON.stringify(v) : String(v));
  return norm(a) === norm(b);
}

function analysiereOverlays(){
  const katBaum = {};  BAUM_DATA.forEach(b=> katBaum[b.id] = b);
  const katSorte = {}; SORTEN_DATA.forEach(s=> katSorte[s.sorte] = s);
  const funde = [];
  const erledigteBaumEdits = new Set();

  /* 1. In der App angelegte Bäume, die inzwischen im Katalog stehen.
        Die wirksame ID zählt: ein baumEdit kann sie geändert haben (NEU-1 -> W20). */
  (state.customTrees || []).forEach(c=>{
    const edit = (state.baumEdits || {})[c.id] || {};
    const wirkId = edit.id || c.id;
    if(!katBaum[wirkId]) return;
    erledigteBaumEdits.add(c.id);
    funde.push({
      art: 'baum', id: c.id, wirkId,
      titel: (c.sorte || c.id) + (wirkId !== c.id ? ' (' + c.id + ' → ' + wirkId + ')' : ''),
      grund: 'steht jetzt im Katalog'
    });
  });

  /* 2. Feldbearbeitungen an Katalogbäumen, die mit dem Katalog übereinstimmen */
  Object.keys(state.baumEdits || {}).forEach(id=>{
    if(erledigteBaumEdits.has(id)) return;
    const kat = katBaum[id];
    const edit = state.baumEdits[id] || {};
    if(!kat){
      /* weder Katalogbaum noch zugehöriger customTree — verwaist */
      const gehoert = (state.customTrees || []).some(c=> c.id === id);
      if(!gehoert) funde.push({ art:'baumEditWaise', id, titel:id, grund:'kein Baum mit dieser ID' });
      return;
    }
    const gleiche = Object.keys(edit).filter(f=> overlayWertGleich(kat[f], edit[f]));
    if(!gleiche.length) return;
    const rest = Object.keys(edit).length - gleiche.length;
    funde.push({
      art: 'baumFelder', id, felder: gleiche,
      titel: (kat.sorte || id) + ' (' + id + ')',
      grund: gleiche.length + ' Feld' + (gleiche.length===1?'':'er') + ' wie im Katalog'
             + (rest ? ' — ' + rest + ' abweichende bleiben' : '')
    });
  });

  /* 3. Sortenbearbeitungen: verwaist oder deckungsgleich */
  Object.keys(state.sortenEdits || {}).forEach(name=>{
    const kat = katSorte[name];
    const edit = state.sortenEdits[name] || {};
    if(!kat){
      /* Sorte nur in der App (aus der Prüfung oder neu angelegt): Das Overlay ist hier der
         einzige Ort für ihre Angaben. Weg darf es nur, wenn es leer ist. Bis v143 wurden
         solche Sorten auch mit Inhalt angeboten — „Entfernen“ hätte Daten gelöscht. */
      const leer = !Object.values(edit).some(w=> Array.isArray(w) ? w.length : w);
      if(leer) funde.push({ art:'sorteWaise', name, titel:name, grund:'leerer Eintrag ohne Inhalt' });
      return;
    }
    const gleiche = Object.keys(edit).filter(f=> overlayWertGleich(kat[f], edit[f]));
    if(!gleiche.length) return;
    const rest = Object.keys(edit).length - gleiche.length;
    funde.push({
      art: 'sorteFelder', name, felder: gleiche, titel: name,
      grund: gleiche.length + ' Feld' + (gleiche.length===1?'':'er') + ' wie im Katalog'
             + (rest ? ' — ' + rest + ' abweichende bleiben' : '')
    });
  });

  return funde;
}

function renderOverlayPruefung(){
  const karte = document.getElementById('card-overlays');
  const el = document.getElementById('overlay-pruefung');
  if(!karte || !el) return;
  if(!isAdmin()){ karte.style.display = 'none'; return; }
  karte.style.display = '';

  const funde = analysiereOverlays();
  if(!funde.length){
    el.innerHTML = '<p class="snippet" style="margin:0;">Nichts aufzuräumen — jedes Overlay trägt eigene Daten.</p>';
    return;
  }
  const zeilen = funde.map(f=>
    '<li style="margin-bottom:6px;"><b>' + escHtml(f.titel) + '</b>'
    + '<span style="color:var(--muted);"> — ' + escHtml(f.grund) + '</span></li>'
  ).join('');
  el.innerHTML =
    '<p class="snippet" style="margin:0 0 8px;">' + funde.length + ' überflüssige oder verwaiste Overlays:</p>'
    + '<ul style="margin:0 0 12px;padding-left:20px;font-size:.88rem;">' + zeilen + '</ul>'
    + '<button class="btn" onclick="overlaysAufraeumen()">' + funde.length + ' Overlays entfernen</button>';
}

function overlaysAufraeumen(){
  if(!isAdmin()) return;
  const funde = analysiereOverlays();
  if(!funde.length) return;
  if(!confirm(funde.length + ' überflüssige Overlays entfernen?\n\n'
    + 'Die Daten selbst bleiben erhalten. Entfernt werden nur leere Einträge und '
    + 'Überlagerungen, die den Katalog bisher verdeckt haben.')) return;

  funde.forEach(f=>{
    if(f.art === 'baum'){
      state.customTrees = (state.customTrees || []).filter(c=> c.id !== f.id);
      if(state.baumEdits) delete state.baumEdits[f.id];
      /* Positionen an die im Katalog gültige ID übergeben, sonst gingen sie verloren */
      if(f.wirkId !== f.id){
        ['positions','satPositions'].forEach(topf=>{
          const m = state[topf];
          if(m && m[f.id] !== undefined){
            if(m[f.wirkId] === undefined) m[f.wirkId] = m[f.id];
            delete m[f.id];
          }
        });
      }
    } else if(f.art === 'baumEditWaise'){
      if(state.baumEdits) delete state.baumEdits[f.id];
    } else if(f.art === 'baumFelder'){
      const e = state.baumEdits[f.id];
      f.felder.forEach(k=> delete e[k]);
      if(!Object.keys(e).length) delete state.baumEdits[f.id];
    } else if(f.art === 'sorteWaise'){
      if(state.sortenEdits) delete state.sortenEdits[f.name];
    } else if(f.art === 'sorteFelder'){
      const e = state.sortenEdits[f.name];
      f.felder.forEach(k=> delete e[k]);
      if(!Object.keys(e).length) delete state.sortenEdits[f.name];
    }
  });

  saveState();
  refreshFilterOptions();
  renderBaumTable();
  renderResults();
  renderUnplacedSelect();
  renderOverlayPruefung();
  showToast(funde.length + ' Overlays entfernt.', 'success', 4000);
}

function renderSortenlistenSichtbar(){
  const el=document.getElementById('sortenlisten-sichtbar-ctrl');
  if(!el) return;
  if(!isAdmin()){
    document.getElementById('card-sortenlisten-sichtbar').style.display='none';
    return;
  }
  document.getElementById('card-sortenlisten-sichtbar').style.display='';
  const quellen=[
    {key:'arche',label:'Arche Noah'},
    {key:'hof',label:'Hofsorten'}
  ];
  // Zähle Sorten pro Quelle
  const counts={arche:0,hof:0};
  if(window.__dataReady && state){
    const all=getAllSorten();
    all.forEach(s=>{ if(s.quelle==='arche') counts.arche++; else if(s.quelle==='hof') counts.hof++; });
  }
  el.innerHTML=quellen.map(q=>{
    const visible=state.sortenSichtbar[q.key]!==false;
    const count=counts[q.key]||0;
    return '<label style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);cursor:pointer;font-size:.9rem;">'+
      '<input type="checkbox" '+(visible?'checked':'')+' onchange="toggleSortenSichtbar(\''+q.key+'\',this.checked)" style="width:18px;height:18px;">'+
      '<span><b>'+q.label+'</b> — '+count+' Sorten</span>'+
      '<span style="font-size:.78rem;color:var(--muted);margin-left:auto;">Sortenblätter (PDF) bleiben immer verfügbar</span>'+
    '</label>';
  }).join('');
}

function toggleSortenSichtbar(key, visible){
  if(!state.sortenSichtbar) state.sortenSichtbar={};
  state.sortenSichtbar[key]=visible;
  saveState();
  renderSortenlistenSichtbar();
  renderResults();
  renderSbArten();
}

function refreshFilterOptions(){
  const alle = getAllTrees();
  const fruchtArten = [...new Set(alle.map(t=>t.frucht).filter(Boolean))].sort();
  const sel = document.getElementById('baum-filter-frucht');
  if(sel) fillSelect(sel, fruchtArten);
}
