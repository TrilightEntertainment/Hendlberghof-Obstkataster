/* start.js — Hendlberghof Obstdatenbank
   Anmeldung, Bearbeitungsmodus und Start: laedt die Grunddaten und ruft startApp()

   Aus einer einzelnen Datei herausgeloest (F6). Die Ladereihenfolge in
   index.html entspricht exakt der frueheren Reihenfolge im Script-Block und
   darf nicht veraendert werden: Ueber Dateigrenzen hinweg gibt es kein
   Hoisting mehr, und start.js setzt window.__dataReadyPromise, das berater.js
   beim Laden bereits liest. */

/* ---------- Tiefe Verweise (A2) ----------
   Ein QR-Code am Baum soll dessen Karte öffnen, nicht die Gesamtliste. Der
   Besucher steht vor genau diesem Baum — ihn erst suchen zu lassen, verschenkt
   den Moment, in dem das Interesse entsteht.

     ?baum=W20        öffnet die Baumkarte
     ?sorte=Rubinette öffnet die Sortenkarte

   Gross- und Kleinschreibung sind gleichgültig: QR-Codes werden im
   alphanumerischen Modus dichter und damit auf kleinen Etiketten besser
   lesbar, wenn sie durchgehend gross geschrieben sind.

   Unbekannte Werte führen nicht ins Leere, sondern melden sich — ein Etikett
   an einem umgesetzten oder umbenannten Baum darf keine stumme Seite zeigen. */
function tiefenVerweisOeffnen(){
  let p;
  try { p = new URLSearchParams(window.location.search); } catch(e){ return; }
  const baum = (p.get('baum') || p.get('BAUM') || '').trim();
  const sorte = (p.get('sorte') || p.get('SORTE') || '').trim();
  if(!baum && !sorte) return;

  if(baum){
    /* Auch die Etikettnummer eines Astes am Mehrsortenbaum (v150). */
    const t = baumNachNummer(baum);
    if(t){ activateTab('baumkataster'); openBaumModal(t.id, baum); return; }
    showToast(`Baum „${baum}“ ist im Kataster nicht (mehr) verzeichnet.`, 'error', 5000);
    return;
  }
  const treffer = SORTEN_DATA.find(s => s.sorte.toLowerCase() === sorte.toLowerCase())
    || (typeof AN_SORTEN !== 'undefined'
        && AN_SORTEN.find(a => a.name.toLowerCase() === sorte.toLowerCase()));
  if(treffer){ openSortenModal(treffer.sorte || treffer.name); return; }
  showToast(`Sorte „${sorte}“ ist nicht hinterlegt.`, 'error', 5000);
}

/* ---------- Login & Edit-Modus ---------- */
function applyEditModeUI(){
  const on = isEditMode();
  const admin = isAdmin();
  /* Anmelden ist ein Symbol (v127); angemeldet zeigt ein goldener Punkt das an –
     der grüne Balken darüber ist weggefallen. */
  document.querySelectorAll('.btn-login-toggle').forEach(b=>{
    const text = on ? `Angemeldet als ${admin ? 'Admin' : 'Helfer'} – Hilfe und Abmelden` : 'Hilfe und Anmelden';
    b.title = text; b.setAttribute('aria-label', text);
    b.classList.toggle('angemeldet', on);
  });
  /* Texte je Rolle (Klassen nur-admin, nur-helfer, nur-angemeldet, nur-gast) */
  document.body.dataset.rolle = admin ? 'admin' : on ? 'helfer' : 'gast';
  kontoMenueZu();
  document.getElementById('btn-add-baum').style.display = admin ? '' : 'none';
  document.getElementById('tab-btn-pruefung').style.display = on ? '' : 'none';
  if(typeof renderPruefung === 'function') renderPruefung();   /* leert den Reiter beim Abmelden */
  /* Arche-Noah-Sorten und der Quellen-Filter nur für den Admin (v132). */
  if(typeof _sortenCache !== 'undefined') _sortenCache = null;
  const qSel = document.getElementById('sb-filter-quelle');
  if(qSel){ qSel.hidden = !admin; if(!admin) qSel.value = ''; }
  if(typeof renderBaumfinder === 'function') renderBaumfinder();
  const cardPl = document.getElementById('card-preislisten');
  if(cardPl) cardPl.style.display = admin ? '' : 'none';
  const cardBh = document.getElementById('card-bestellhistorie');
  if(cardBh) cardBh.style.display = admin ? '' : 'none';
  /* Frühstart: Firebase meldet die Anmeldung oft, bevor die Grunddaten geladen
     sind und initState() gelaufen ist. Ohne state brach renderBaumTable() hier
     mit „reading 'customTrees'“ ab — und alles danach blieb ungetan. Knöpfe und
     Banner oben sind gesetzt; den Rest holt startApp() mit seinem eigenen
     Aufruf von applyEditModeUI() nach, sobald die Daten da sind. */
  if(!state) return;
  if(!on && (document.getElementById('tab-daten').style.display!=='none'
             || document.getElementById('tab-pruefung').style.display!=='none')){
    activateTab('baumkataster');
  }
  renderBaumTable();
  renderPins();
  if(typeof renderPhaenoBox === 'function') renderPhaenoBox();
  const zeigeEdit = on;
  const placeBtn = document.getElementById('btn-place-mode');
  const unplacedSel = document.getElementById('unplaced-select');
  if(placeBtn) placeBtn.style.display = zeigeEdit ? '' : 'none';
  if(unplacedSel) unplacedSel.parentElement.style.display = zeigeEdit ? '' : 'none';   /* Suchfeld samt „Nächster“ (v137) */
  const gpsPlaceBtn = document.getElementById('btn-gps-place');
  /* GPS nur auf Geräten mit Finger-Bedienung (Handy, Tablet) – am Rechner setzt man per Klick */
  const mitFinger = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if(gpsPlaceBtn) gpsPlaceBtn.style.display = zeigeEdit && mapLayer==='sat' && mitFinger ? '' : 'none';
  const karteBtn = document.getElementById('btn-karte-bearbeiten');
  if(karteBtn) karteBtn.style.display = isAdmin() && mapLayer==='sat' ? '' : 'none';
  if(typeof _kb !== 'undefined' && _kb && !isAdmin()) kbEnde();
  const hint = document.getElementById('lageplan-hint');
  if(hint) hint.style.display = on ? '' : 'none';
  if(!on){
    placeMode = false;
    if(satMap) satMap.dragging.enable();
    const placeLabel = document.getElementById('place-mode-label');
    if(placeLabel) placeLabel.textContent = 'Position setzen';
    const st = document.getElementById('place-status');
    if(st) st.textContent = '';
    /* Nur Bearbeitungsmasken schliessen. Baum- und Sortenkarten sind reine
       Ansicht — sie wegzunehmen, weil die Anmeldung sich meldet, wuerde
       ausgerechnet den QR-Besucher treffen: Seine Karte oeffnet beim Start und
       das Firebase-Ereignis kaeme Sekundenbruchteile spaeter. */
    const mt = (document.getElementById('modal-content') || {}).dataset || {};
    if(mt.modalType !== 'baum' && mt.modalType !== 'sorte') closeModal();
  }
  /* Beim An- und Abmelden wechselt die Merkliste den Topf (A3) — die Ansicht
     muss dem folgen, sonst zeigt sie die Liste des anderen Zustands. */
  if(typeof merklistenNeuLaden === 'function') merklistenNeuLaden();
  if(typeof eingangZahlZeigen === 'function') eingangZahlZeigen();
}

/* Anmeldung (seit v149 über den eigenen Server, hofsync.js): ein Passwort, die Rolle ergibt sich daraus.
   Admin = Hofbuch-Passwort, Helfer = Helfer-Passwort (setzt der Admin unter Daten & Sicherung). */
function isAdmin(){ return !!window.__anmeldung && window.__anmeldung.rolle === 'admin'; }
function isMitarbeiter(){ return isEditMode() && !isAdmin(); }

/* ---------- Kontomenü (v151) ----------
   Ein Symbol statt „?“, „Daten“ und Anmelden einzeln: Am Handy passte die
   Leiste nicht in die Breite, Abmelden und Daten lagen außerhalb. Abmelden
   geschieht nicht mehr mit einem einzigen Tipp aus Versehen. */
function kontoMenue(ev){
  if(ev) ev.stopPropagation();
  const m = document.getElementById('konto-menue');
  if(!m) return;
  if(!m.hidden){ kontoMenueZu(); return; }
  const on = isEditMode();
  const admin = isAdmin();
  const wer = typeof hofWer === 'function' ? hofWer() : '';
  /* Merkliste (v154): vorher nur über Berater → „Selbst stöbern“ erreichbar */
  const merkZahl = (Array.isArray(typeof bestellListe !== 'undefined' ? bestellListe : null) ? bestellListe.length : 0)
    + (((merklistenTopf()[MERKLISTE_EIGEN] || {}).konfigurationen) || []).length;
  /* Eingang bzw. Aufgaben (v156): die Zahl am Symbol führt hierher. */
  const eingangN = !on ? 0 : admin ? eingangZahl() : meineAufgaben().length;
  m.innerHTML = `
    ${on ? `<div class="konto-kopf"><b>${escHtml(wer)}</b>angemeldet als ${admin ? 'Admin' : 'Helfer'}</div>` : ''}
    ${on ? `<button type="button" onclick="kontoMenueZu();kontoZu('${admin ? '__eingang' : '__aufgaben'}')">${admin ? 'Eingang' : 'Deine Aufgaben'}${eingangN ? ` (${eingangN})` : ''}</button>` : ''}
    ${admin ? `<button type="button" onclick="kontoMenueZu();activateTab('daten')">Daten &amp; Sicherung</button>` : ''}
    ${on && !admin ? `<button type="button" onclick="kontoMenueZu();hofHelferNameFragen()">Namen ändern</button>` : ''}
    <button type="button" onclick="kontoMenueZu();openBestelllisteModal()">${on ? 'Merklisten' : 'Meine Merkliste'}${merkZahl ? ` (${merkZahl})` : ''}</button>
    <button type="button" onclick="kontoMenueZu();activateTab('hilfe')">Hilfe</button>
    ${_versionNeu ? `<button type="button" class="konto-neu" onclick="kontoMenueZu();neueVersionLaden()">Neue Version ${_versionNeu} laden</button>` : ''}
    ${on ? `<button type="button" class="konto-ab" onclick="kontoMenueZu();handleLoginToggle()">Abmelden</button>`
         : `<button type="button" onclick="kontoMenueZu();showLoginDialog()">Anmelden</button>`}
    <div class="konto-version">Version ${APP_VERSION || '?'}</div>`;
  /* Unter dem Symbol, das gerade sichtbar ist (die Leiste kann am Handy scrollen). */
  const knopf = (ev && ev.currentTarget) || document.querySelector('.btn-login-toggle');
  const r = knopf.getBoundingClientRect();
  m.style.top = `${Math.round(r.bottom + 4)}px`;
  m.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
  m.hidden = false;
  document.querySelectorAll('.btn-login-toggle').forEach(b => b.setAttribute('aria-expanded', 'true'));
}
/* ---------- Neue Version (v162, Volkmar 20.11.2026) ----------
   Am iPhone bleibt die Home-Bildschirm-App oft tagelang im Speicher und zeigt
   beim Öffnen den alten Stand. Deshalb beim Zurückkehren in die App still beim
   Server nachfragen (sw.js trägt die Versionsnummer) und eine Zeile zeigen.
   Kein automatisches Neuladen: Ein halb ausgefülltes Formular ginge verloren. */
const VERSION_PRUEFEN_MS = 10 * 60 * 1000;
let _versionGeprueft = 0;
let _versionNeu = 0;
async function versionPruefen(sofort){
  if(!APP_VERSION || navigator.onLine === false) return false;
  if(!sofort && Date.now() - _versionGeprueft < VERSION_PRUEFEN_MS) return false;
  _versionGeprueft = Date.now();
  try {
    /* Ohne Anhang an der Adresse: Der Service Worker legt jede Antwort ab,
       ein ?zeit=… ergäbe bei jeder Prüfung einen neuen Eintrag. */
    const r = await fetch('./sw.js', { cache:'no-store' });
    if(!r.ok) return false;
    const m = (await r.text()).match(/hendlberghof-v(\d+)/);
    const neu = m ? parseInt(m[1], 10) : 0;
    if(neu > APP_VERSION){
      _versionNeu = neu;
      neueVersionZeigen();
      return true;
    }
  } catch(e) { /* ohne Netz: beim nächsten Mal */ }
  return false;
}
function neueVersionZeigen(){
  const el = document.getElementById('neue-version');
  if(!el || !_versionNeu) return;
  el.innerHTML = `
    <span>Neue Version ${_versionNeu} ist da.</span>
    <button type="button" class="btn" onclick="neueVersionLaden()">Neu laden</button>
    <button type="button" class="neue-version-zu" aria-label="Später" title="Später" onclick="document.getElementById('neue-version').hidden = true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>`;
  el.hidden = false;
}
async function neueVersionLaden(){
  try {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if(reg) await reg.update();
  } catch(e) { /* Neuladen holt sie trotzdem vom Server */ }
  location.reload();
}
async function versionPruefenKnopf(){
  const neu = await versionPruefen(true);
  if(!neu) showToast(navigator.onLine === false ? 'Ohne Internet lässt sich das nicht prüfen.' : `Du hast die neueste Version (${APP_VERSION}).`, 'info', 3500);
}
function versionAnzeigen(){
  document.querySelectorAll('.app-version').forEach(el => { el.textContent = APP_VERSION || '?'; });
}
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') versionPruefen(); });
window.addEventListener('pageshow', ev => { if(ev.persisted) versionPruefen(true); });
window.addEventListener('online', () => versionPruefen());
document.addEventListener('DOMContentLoaded', () => {
  versionAnzeigen();
  setTimeout(() => versionPruefen(true), 8000);
});
setInterval(() => { if(document.visibilityState === 'visible') versionPruefen(); }, VERSION_PRUEFEN_MS);

function kontoZu(art){
  activateTab('baumkataster');
  const s = document.getElementById('baum-search');
  if(s && s.value){ s.value = ''; }
  katArtWaehlen(art);
}
function kontoMenueZu(){
  const m = document.getElementById('konto-menue');
  if(m) m.hidden = true;
  document.querySelectorAll('.btn-login-toggle').forEach(b => b.setAttribute('aria-expanded', 'false'));
}
document.addEventListener('click', ev => {
  const m = document.getElementById('konto-menue');
  if(m && !m.hidden && !m.contains(ev.target)) kontoMenueZu();
});
window.addEventListener('scroll', () => kontoMenueZu(), {passive:true});

function handleLoginToggle(){
  if(isEditMode()){
    if(typeof hofAbmelden === 'function') hofAbmelden();
    return;
  }
  showLoginDialog();
}

/* Echtes <form> mit Benutzername- und Passwortfeld: Nur so bietet Safari an,
   das Passwort im Schlüsselbund zu sichern, und füllt es beim nächsten Mal per
   Face ID / Touch ID ein. Ein verstecktes Feld (type=hidden) erkennt Safari
   nicht als Benutzernamen — deshalb steht der Name sichtbar, aber gesperrt. */
function showLoginDialog(){
  const html = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <h2>Anmeldung</h2>
    <form id="login-form" class="login-form" autocomplete="on" onsubmit="event.preventDefault();submitLogin();">
      <label for="login-email">Zugang</label>
      <input type="text" id="login-email" name="username" autocomplete="username" value="Hendlberghof" readonly>
      <label for="login-pw">Passwort</label>
      <div class="login-pw-wrap">
        <input type="password" id="login-pw" name="password" autocomplete="current-password" placeholder="Passwort eingeben" required>
        <button type="button" class="login-pw-zeigen" onclick="loginPasswortZeigen(this)" aria-label="Passwort zeigen">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
      </div>
      <button type="submit" class="login-senden">Anmelden</button>
      <div id="login-error" class="login-meldung fehler" style="display:none;"></div>
      <button type="button" class="login-vergessen" onclick="passwortVergessen()">Passwort vergessen?</button>
      <div id="login-info" class="login-meldung" style="display:none;"></div>
    </form>`;
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('overlay').classList.add('open');
  setTimeout(()=>{ const pw=document.getElementById('login-pw'); if(pw) pw.focus(); }, 100);
}
function loginPasswortZeigen(btn){
  const pw = document.getElementById('login-pw');
  const zeigen = pw.type === 'password';
  pw.type = zeigen ? 'text' : 'password';
  btn.setAttribute('aria-label', zeigen ? 'Passwort verbergen' : 'Passwort zeigen');
  btn.classList.toggle('aktiv', zeigen);
}
/* Antworten des Servers in Sätze, mit denen man etwas anfangen kann. */
function loginFehlertext(antwort){
  const st = antwort && antwort.status;
  if(st === 403) return 'Passwort stimmt nicht.';
  if(st === 429) return 'Zu viele Versuche — bitte eine Viertelstunde warten.';
  if(!st) return 'Keine Verbindung. Anmelden geht nur mit Internet.';
  return `Anmeldung fehlgeschlagen: ${(antwort && antwort.fehler) || st}`;
}
function submitLogin(){
  const pw = document.getElementById('login-pw').value;
  const errEl = document.getElementById('login-error');
  const zeige = text => { if(errEl){ errEl.textContent = text; errEl.style.display = 'block'; } };
  if(!pw){ zeige('Bitte das Passwort eingeben.'); return; }
  if(typeof hofAnmelden !== 'function'){ zeige('Anmeldung ist noch nicht bereit, bitte kurz warten und erneut versuchen.'); return; }
  hofAnmelden(pw).catch(err=> zeige(loginFehlertext(err)));
}
/* Kein Rücksetzen per Mail mehr (Firebase ist weg): Das Admin-Passwort ist das des Hofbuchs
   und wird am Mac neu gesetzt; das Helfer-Passwort setzt der Admin in der App. */
function passwortVergessen(){
  const info = document.getElementById('login-info');
  info.textContent = 'Helfer: bei Volkmar nach dem aktuellen Helfer-Passwort fragen. Admin: Das Passwort ist das des Hofbuchs und wird am Mac neu gesetzt (vorbereiten.command).';
  info.style.display = 'block';
}

/* Umzug zu World4You (Stufe B): die Datei aus „Für den Umzug sichern“ (v148, noch Firebase) einspielen. */
function umzugDateiGewaehlt(input){
  const datei = input.files && input.files[0];
  input.value = '';
  if(datei && typeof hofUmzugEinspielen === 'function') hofUmzugEinspielen(datei);
}

/* Baum- und Sortenangaben ändert nur der Admin (v149); Helfer korrigieren im Prüfmodus. */
function editBaumWithLogin(id){
  if(isAdmin()){ openBaumEditForm(id); return; }
  if(isEditMode()){ showToast('Angaben ändert der Admin. Korrekturen bitte im Prüfmodus eintragen.', 'info', 5000); return; }
  showLoginDialog();
}
function editSorteWithLogin(sorteName){
  if(isAdmin()){ openSortenEditForm(sorteName); return; }
  if(isEditMode()){ showToast('Sortenangaben ändert der Admin.', 'info', 5000); return; }
  showLoginDialog();
}

const FELDER = [
  {key:'id',         label:'ID-Nummer',          full:false},
  {key:'sorte',      label:'Sorte',               full:false},
  {key:'frucht',     label:'Obstart',             full:false, type:'vorschlag', vorschlaege:()=>obstartVorschlaege()},
  {key:'verwendung', label:'Verwendung',          full:true,  type:'checkboxgroup', opts:VERWENDUNG_OPTIONEN},
  {key:'unterlage',  label:'Wurzelunterlage',     full:false},
  /* v154: wie Besucher den Baum sehen; leer = aus der Unterlage geschätzt */
  {key:'baumform',   label:'Baumform',            full:false, type:'vorschlag', placeholder:'aus der Unterlage', vorschlaege:()=>BAUMFORMEN},
  {key:'veredelt',   label:'Veredelungsjahr',     full:false},
  {key:'ausgepflanzt',label:'Pflanzjahr',         full:false},
  {key:'standort_zeile',label:'Standortzeile',    full:false},
  {key:'pflueckzeitpunkt',label:'Pflückzeitpunkt',full:false},
  {key:'genussreife',label:'Genussreife',         full:false},
  {key:'lagerfaehig',label:'Lagerfähigkeit',      full:false},
  {key:'ertrag',     label:'Ertrag',              full:false},
  {key:'befruchtungspartner',label:'Befruchtungspartner', full:true},
  {key:'geschmack',  label:'Geschmack',           full:true,  type:'textarea'},
  /* nurSorte: gehört zur Sorte, nicht zum einzelnen Baum (v136) */
  {key:'eignung',    label:'Eignung',             full:true,  type:'textarea', nurSorte:true},
  {key:'eigenschaften',label:'Eigenschaften / Standortansprüche', full:true, type:'textarea'},
  {key:'herkunft_jahr',label:'Herkunft & Jahr',   full:true},
  {key:'synonyme',   label:'Synonyme',            full:true},
];

/* Obstart als Eingabe mit Vorschlägen statt fester Liste (v129): Die Liste
   kannte nur acht Arten, Che, Zwetschke, Mispel usw. ließen sich nicht wählen.
   Vorschläge = Arten der vorhandenen Bäume (häufigste zuerst), dann die aus
   OBSTART_GRUPPE; gleiche Art in anderer Schreibweise nur einmal. */
function obstartVorschlaege(){
  const zahl = {};
  getAllTrees().forEach(b=>{ const f = String(b.frucht || '').trim(); if(f) zahl[f] = (zahl[f] || 0) + 1; });
  const liste = Object.keys(zahl).sort((a, b)=> zahl[b] - zahl[a] || a.localeCompare(b, 'de'));
  const gross = k => k.split(' ').map(w=> w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  Object.keys(OBSTART_GRUPPE).filter(k=> !k.includes('-')).sort((a, b)=> a.localeCompare(b, 'de')).forEach(k=> liste.push(gross(k)));
  const gesehen = new Set();
  return liste.filter(f=>{ const k = obstartSchluessel(f); if(gesehen.has(k)) return false; gesehen.add(k); return true; });
}

/* Vorschläge für die Felder im Formular (v140, Volkmar 30.10.2026): was bei
   Bäumen und Sorten schon steht, Häufigstes zuerst, gleiche Schreibweise nur einmal. */
function feldZaehlen(werte){
  const zahl = new Map();
  werte.forEach(wert=>{
    const w = String(wert == null ? '' : wert).trim();
    if(!w) return;
    const k = w.toLowerCase();
    const z = zahl.get(k) || {w, n:0};
    z.n++;
    zahl.set(k, z);
  });
  return Array.from(zahl.values()).sort((a, b)=> b.n - a.n || a.w.localeCompare(b.w, 'de')).map(z=> z.w);
}
function feldWerte(key){
  return getAllTrees().map(t=> t[key])
    .concat(SORTEN_DATA.map(s=> s[key]))
    .concat(Object.values(state.sortenEdits || {}).map(s=> s && s[key]));
}
function feldVorschlaege(key){
  if(key === 'standort_zeile') return katStdVorschlaege();
  const werte = feldWerte(key);
  return feldZaehlen(key === 'unterlage' ? werte.concat(PRUEF_UNTERLAGEN) : werte).slice(0, 300);
}
/* Lange Textfelder: eine <datalist> gibt es dort nicht, und ganze Beschreibungen
   helfen nicht weiter. Vorgeschlagen werden die einzelnen Begriffe, passend zum
   gerade getippten Wortanfang; tolerant gegenüber Umlauten und Mehrzahl. */
const _feldSuchform = s => String(s).toLowerCase().replace(/ä|ae/g, 'a').replace(/ö|oe/g, 'o').replace(/ü|ue/g, 'u').replace(/ß/g, 'ss');
function feldBegriffe(key){
  const teile = [];
  feldWerte(key).forEach(w=> String(w == null ? '' : w).split(/[,;]|\.\s/).forEach(t=>{
    const b = t.trim().replace(/\.$/, '');
    if(b.length >= 3 && b.length <= 40 && !/\s{2}/.test(b)) teile.push(b);
  }));
  return feldZaehlen(teile);
}
function initFeldBegriffe(){
  const form = document.getElementById('baum-edit-form');
  if(!form) return;
  form.querySelectorAll('textarea').forEach(feld=>{
    const begriffe = feldBegriffe(feld.name);
    const wrap = document.createElement('div');
    wrap.className = 'sorte-ac-wrap';
    feld.parentNode.insertBefore(wrap, feld);
    wrap.appendChild(feld);
    const list = document.createElement('div');
    list.className = 'sorte-ac-list';
    wrap.appendChild(list);
    const zu = () => { list.classList.remove('open'); list.innerHTML = ''; };
    const anfang = () => feld.value.slice(0, feld.selectionStart).match(/[^,;]*$/)[0];
    feld.addEventListener('input', ()=>{
      const roh = anfang().trim();
      if(roh.length < 2){ zu(); return; }
      const q = _feldSuchform(roh).replace(/(en|e|n|s)$/, '');
      const passend = begriffe.filter(b=> _feldSuchform(b).includes(q) && b.toLowerCase() !== roh.toLowerCase());
      /* Was so anfängt wie das Getippte, kommt zuerst. */
      const treffer = passend.filter(b=> _feldSuchform(b).startsWith(q)).concat(passend.filter(b=> !_feldSuchform(b).startsWith(q))).slice(0, 8);
      if(!treffer.length){ zu(); return; }
      list.innerHTML = treffer.map(b=> `<div class="sorte-ac-item">${escHtml(b)}</div>`).join('');
      list.classList.add('open');
    });
    /* mousedown statt click: Der Fokus bleibt im Feld, die Tastatur bleibt offen. */
    list.addEventListener('mousedown', ev=>{
      const item = ev.target.closest('.sorte-ac-item');
      if(!item) return;
      ev.preventDefault();
      const pos = feld.selectionStart;
      const vorn = feld.value.slice(0, pos - anfang().length);
      const luecke = vorn && !/\s$/.test(vorn) ? ' ' : '';
      const neu = `${vorn}${luecke}${item.textContent}, `;
      feld.value = neu + feld.value.slice(pos);
      feld.setSelectionRange(neu.length, neu.length);
      zu();
    });
    feld.addEventListener('blur', ()=> setTimeout(zu, 150));
  });
}

/* Baum-Formular (v154): oben nur, was zum einzelnen Baum gehört. Die Angaben
   zur Sorte (Reife, Geschmack, Verwendung …) gelten für alle Bäume der Sorte und
   stehen zugeklappt darunter – am Baum eingetragen gehen sie der Sorte vor. */
const BAUM_FORM_KEYS = ['id','sorte','frucht','unterlage','baumform','veredelt','ausgepflanzt','standort_zeile'];
function buildEditForm(t, isNew, isSort){
  if(isSort){
    return `
    <div class="edit-form">
      ${FELDER.filter(f => SORTEN_EDIT_KEYS.includes(f.key)).map(f => editFeldHtml(f, t, isNew)).join('')}
    </div>`;
  }
  const felder = FELDER.filter(f => !f.nurSorte);
  const baum = felder.filter(f => BAUM_FORM_KEYS.includes(f.key));
  const sorte = felder.filter(f => !BAUM_FORM_KEYS.includes(f.key));
  const bekannt = t && t.sorte && getSorte(t.sorte);
  return `
    <div class="edit-form">
      ${baum.map(f => editFeldHtml(f, t, isNew) + (f.key === 'frucht' ? msBlockHtml(t) : '')).join('')}
      <details class="full edit-sorte">
        <summary>Angaben zur Sorte <span>Reife, Geschmack, Verwendung …</span></summary>
        <p class="ms-hinweis">${bekannt
          ? `Diese Angaben gelten für alle Bäume der Sorte ${escHtml(t.sorte)}. Hier nur eintragen, was bei diesem Baum anders ist. <button type="button" class="ka-link inline" onclick="openSortenEditForm('${escAttr(t.sorte)}')">Sorte bearbeiten</button>`
          : 'Für diese Sorte gibt es keine eigene Sortenkarte – die Angaben gelten nur für diesen Baum.'}</p>
        <div class="edit-form">${sorte.map(f => editFeldHtml(f, t, isNew)).join('')}</div>
      </details>
    </div>`;
}

/* Wie jedes Feld ausgewählt wird (v160, Volkmar 20.11.2026), siehe js/auswahl.js:
   knoepfe = häufigste Werte zum Antippen, jahre = die letzten drei Jahre,
   blatt = lange Liste mit Suche. Fehlt ein Feld hier, bleibt es ein Textfeld. */
const FELD_AUSWAHL = {
  frucht:'knoepfe', unterlage:'knoepfe', baumform:'knoepfe', standort_zeile:'knoepfe',
  veredelt:'jahre', ausgepflanzt:'jahre',
  sorte:'blatt', pflueckzeitpunkt:'blatt', genussreife:'blatt', lagerfaehig:'blatt', ertrag:'blatt'
};
function feldAuswahlAttr(f){
  const art = FELD_AUSWAHL[f.key];
  if(!art) return '';
  const leer = f.key === 'baumform' ? ' data-aw-leer="leer: aus der Unterlage geschätzt"' : '';
  return ` data-aw="${art}"${f.key === 'sorte' ? ' data-aw-feld="sorte"' : ''}${leer}`;
}

function editFeldHtml(f, t, isNew){
        const val = (t && t[f.key]) ? t[f.key] : '';
        const aw = feldAuswahlAttr(f);
        const cls = f.full ? ' full' : '';
        if(f.type==='textarea'){
          return `<div class="${cls}"><label>${f.label}</label><textarea name="${f.key}">${escHtml(String(val))}</textarea></div>`;
        } else if(f.type==='select'){
          /* Ein Wert außerhalb der Liste (Zwetschke, Mispel …) bleibt wählbar —
             sonst stünde die erste Option da, und Speichern machte Apfel daraus. */
          const optListe = val && !f.opts.includes(val) ? [val].concat(f.opts) : f.opts;
          const opts = optListe.map(o=>`<option${o===val?' selected':''}>${escHtml(o)}</option>`).join('');
          return `<div class="${cls}"><label>${f.label}</label><select name="${f.key}"><option value="">– wählen –</option>${opts}</select></div>`;
        } else if(f.type==='vorschlag'){
          const dl = `dl-edit-${f.key}`;
          return `<div class="${cls}"><label>${f.label}</label><input type="text" name="${f.key}" list="${dl}" autocomplete="off" value="${escAttr(String(val))}" placeholder="${escAttr(f.placeholder || 'z. B. Apfel')}"${aw}><datalist id="${dl}">${f.vorschlaege().map(o=>`<option value="${escAttr(o)}">`).join('')}</datalist></div>`;
        } else if(f.type==='checkboxgroup'){
          const current = (t && t[f.key]) || [];
          const boxes = f.opts.map(o=>`<label style="margin-right:12px;font-weight:400;display:inline-block;">
            <input type="checkbox" name="${f.key}" value="${o}" ${current.includes(o)?'checked':''}> ${o}
          </label>`).join('');
          return `<div class="${cls}"><label>${f.label}</label><div>${boxes}</div></div>`;
        } else {
          /* Nicht bei der ID (sie muss neu sein). Die Sorte wählt man seit v160
             im Auswahlblatt; im Neu-Formular füllt sie danach die übrigen Felder. */
          const ohneListe = f.key === 'id';
          const dl = `dl-edit-${f.key}`;
          return `<div class="${cls}"><label>${f.label}</label><input type="text" name="${f.key}"${ohneListe ? '' : ` list="${dl}" autocomplete="off"`} value="${escAttr(String(val))}"${aw}>${ohneListe ? '' : `<datalist id="${dl}">${feldVorschlaege(f.key).map(o=>`<option value="${escAttr(o)}">`).join('')}</datalist>`}</div>`;
        }
}

/* ---------- Mehrsortenbaum im Formular (v150) ----------
   Die erste Sorte sind die normalen Felder oben (ID, Sorte, Obstart,
   Veredelungsjahr). Hier stehen die weiteren, je mit eigener Etikettnummer. */
function msZeileHtml(w, dlSorten, dlArten){
  w = w || {};
  return `<div class="ms-zeile">
      <input type="text" name="ms_nr" class="ms-e-nr" value="${escAttr(String(w.nr || ''))}" placeholder="Nr." aria-label="Etikettnummer" autocomplete="off" autocapitalize="characters">
      <input type="text" name="ms_sorte" class="ms-e-sorte" value="${escAttr(w.sorte || '')}" placeholder="Sorte" aria-label="Sorte" list="${dlSorten || 'dl-ms-sorten'}" autocomplete="off" onchange="msSorteGewaehlt(this)" data-aw="blatt" data-aw-feld="sorte">
      <input type="text" name="ms_frucht" class="ms-e-frucht" value="${escAttr(w.frucht || '')}" placeholder="Obstart" aria-label="Obstart" list="${dlArten || 'dl-ms-arten'}" autocomplete="off" data-aw="blatt">
      <input type="text" name="ms_veredelt" class="ms-e-jahr" value="${escAttr(String(w.veredelt || ''))}" placeholder="veredelt" aria-label="Veredelungsjahr" inputmode="numeric" autocomplete="off">
      <select name="ms_zustand" class="ms-e-zustand" aria-label="Zustand">
        <option value="">Zustand</option>
        ${MEHRSORTEN_ZUSTAENDE.map(z => `<option value="${z}"${w.zustand === z ? ' selected' : ''}>${z}</option>`).join('')}
      </select>
      <button type="button" class="ms-weg" aria-label="Diese Sorte entfernen" title="Entfernen" onclick="msZeileWeg(this)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    </div>`;
}
/* Zeilen und Knopf „+ weitere Sorte“ – im Baum-Formular und in der Prüfung (Neu erfassen). */
function msListeHtml(weitere, dlSorten, dlArten){
  return `<div class="ms-liste-edit" data-dl-sorten="${dlSorten || ''}" data-dl-arten="${dlArten || ''}">
      <div class="ms-zeilen">${weitere.map(w => msZeileHtml(w, dlSorten, dlArten)).join('')}</div>
      <button type="button" class="ka-link ms-neu" onclick="msZeileNeu(this)"${weitere.length >= MEHRSORTEN_MAX - 1 ? ' hidden' : ''}>+ weitere Sorte am selben Baum</button>
    </div>`;
}
function msBlockHtml(t){
  const sorten = feldZaehlen(feldWerte('sorte').concat(getAllTrees().flatMap(b => weitereSorten(b).map(w => w.sorte))));
  return `<div class="full ms-block">
      <label>Weitere Sorten am selben Baum</label>
      <div class="ms-hinweis">Für Mehrsortenbäume: jede weitere Sorte mit der Nummer ihres Etiketts. Die Sorte oben ist die erste. Bis zu ${MEHRSORTEN_MAX} Sorten.</div>
      ${msListeHtml(weitereSorten(t))}
      <datalist id="dl-ms-sorten">${sorten.map(s => `<option value="${escAttr(s)}">`).join('')}</datalist>
      <datalist id="dl-ms-arten">${obstartVorschlaege().map(o => `<option value="${escAttr(o)}">`).join('')}</datalist>
    </div>`;
}
function msKnopfAnpassen(liste){
  if(!liste) return;
  const k = liste.querySelector('.ms-neu');
  if(k) k.hidden = liste.querySelectorAll('.ms-zeile').length >= MEHRSORTEN_MAX - 1;
}
function msZeileNeu(btn){
  const liste = btn.closest('.ms-liste-edit');
  const box = liste && liste.querySelector('.ms-zeilen');
  if(!box) return;
  box.insertAdjacentHTML('beforeend', msZeileHtml({}, liste.dataset.dlSorten, liste.dataset.dlArten));
  msKnopfAnpassen(liste);
  const neu = box.lastElementChild.querySelector('.ms-e-nr');
  if(neu) neu.focus();
}
function msZeileWeg(btn){
  const liste = btn.closest('.ms-liste-edit');
  const z = btn.closest('.ms-zeile');
  if(z) z.remove();
  msKnopfAnpassen(liste);
}
/* Bekannte Sorte: Obstart gleich mit eintragen, wenn sie noch fehlt. */
function msSorteGewaehlt(feld){
  const z = feld.closest('.ms-zeile');
  const art = z && z.querySelector('.ms-e-frucht');
  const s = getSorte(feld.value.trim());
  if(art && !art.value && s && s.frucht) art.value = s.frucht;
}
function msWerte(formEl){
  return Array.from(formEl.querySelectorAll('.ms-zeile')).map(z => {
    const w = name => ((z.querySelector(`[name="${name}"]`) || {}).value || '').trim();
    return { nr:w('ms_nr').toUpperCase(), sorte:w('ms_sorte'), frucht:w('ms_frucht'), veredelt:w('ms_veredelt'), zustand:w('ms_zustand') };
  }).filter(w => w.nr || w.sorte);
}
/* Fehlertext oder ''. eigeneId: die bisherige ID des Baums (beim Bearbeiten). */
function msPruefen(vals, eigeneId){
  const weitere = vals.weitere_sorten || [];
  if(weitere.length > MEHRSORTEN_MAX - 1) return `Höchstens ${MEHRSORTEN_MAX} Sorten an einem Baum.`;
  if(weitere.some(w => !w.sorte)) return 'Bei jeder weiteren Sorte bitte den Sortennamen eintragen.';
  const vergeben = vergebeneNummern(eigeneId);
  const hier = new Set([String(vals.id || eigeneId || '').toUpperCase()]);
  for(const w of weitere){
    if(!w.nr) continue;
    if(hier.has(w.nr)) return `Die Nummer ${w.nr} steht an diesem Baum doppelt.`;
    if(vergeben.has(w.nr)){
      const t = baumNachNummer(w.nr);
      return `Die Nummer ${w.nr} ist schon vergeben${t ? ` (Baum ${t.id}, ${t.sorte || 'ohne Sorte'})` : ''}.`;
    }
    hier.add(w.nr);
  }
  return '';
}

function formValues(formEl, isSort){
  const felder = isSort
    ? FELDER.filter(f => SORTEN_EDIT_KEYS.includes(f.key))
    : FELDER.filter(f => !f.nurSorte);
  const out = {};
  felder.forEach(f=>{
    if(f.type==='checkboxgroup'){
      const boxes = formEl.querySelectorAll(`[name="${f.key}"]:checked`);
      out[f.key] = Array.from(boxes).map(b=>b.value);
      return;
    }
    const el = formEl.querySelector(`[name="${f.key}"]`);
    if(el) out[f.key] = el.value.trim();
  });
  if(!isSort && formEl.querySelector('.ms-block')) out.weitere_sorten = msWerte(formEl);
  return out;
}

function openBaumEditForm(id){
  const t = getTree(id);
  if(!t) return;
  const tForForm = Object.assign({}, t, { verwendung: getVerwendung(t) });
  const html = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <h2>Baum bearbeiten <span class="idbadge">${t.id_placeholder? 'ID noch offen' : 'ID '+t.id}</span></h2>
    <p style="font-size:.82rem;color:var(--muted);">Änderungen werden lokal gespeichert — Original-Importdaten bleiben erhalten.</p>
    <form id="baum-edit-form">${buildEditForm(tForForm, false)}</form>
    <div class="edit-actions">
      <button class="btn" onclick="saveBaumEdit('${id}')">Speichern</button>
      <button class="btn secondary" onclick="closeModal()">Abbrechen</button>
      ${state.positions[id] || (state.satPositions || {})[id] ? `<button class="btn secondary" onclick="nadelEntfernenAusFormular('${escAttr(id)}')">Stecknadel entfernen</button>` : ''}
      ${t.id_placeholder ? '' : `<button class="btn secondary" onclick="baumAbsterbenForm('${id}')">Baum ist abgestorben</button>`}
      ${t.id_placeholder ? '' : `<button class="btn danger" onclick="confirmDeleteBaum('${id}')">Baum löschen</button>`}
    </div>`;
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('overlay').classList.add('open');
  initFeldBegriffe();
}

/* platzId: Nachpflanzen auf einem freien Platz. Nummer und Standort stehen schon fest,
   die Stecknadel bleibt, deshalb entfällt dort das Setzen. */
/* Aus dem Formular (v154; vorher roter Link gleich unter dem Standort in der Baumkarte). */
function nadelEntfernenAusFormular(id){
  removePosition(id);
  if(!state.positions[id] && !(state.satPositions || {})[id]) openBaumModal(id);
}

function openBaumAddForm(platzId){
  const frueher = platzId ? ((state.fruehereBaeume[platzId] || [])[0] || {}).baum || {} : null;
  const vorgabe = platzId ? { id:platzId, standort_zeile:frueher.standort_zeile || '' } : null;
  const hatLage = platzId && kartenPos(platzId);
  const html = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <h2>${platzId ? `Platz ${escHtml(platzId)} neu bepflanzen` : 'Neuen Baum hinzufügen'}</h2>
    <p style="font-size:.82rem;color:var(--muted);">Der neue Baum wird lokal gespeichert und erscheint sofort im Kataster. Bei Eingabe einer bekannten Sorte werden die Felder automatisch ausgefüllt.</p>
    <form id="baum-edit-form">${buildEditForm(vorgabe, true)}</form>
    <div class="edit-actions">
      ${hatLage ? `<button class="btn" onclick="saveNewBaum()">Baum anlegen</button>` : `<button class="btn btn-breit" onclick="saveNewBaum(true)">Anlegen und <span class="nur-finger">per GPS</span><span class="nur-maus">auf der Karte</span> setzen</button>
      <button class="btn secondary" onclick="saveNewBaum()">Nur anlegen</button>`}
      <button class="btn secondary" onclick="closeModal()">Abbrechen</button>
    </div>`;
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('overlay').classList.add('open');
  initSorteAutocomplete();
  initFeldBegriffe();
}

const SORTEN_EDIT_KEYS = ['frucht','verwendung','pflueckzeitpunkt','genussreife','lagerfaehig','ertrag','befruchtungspartner','geschmack','eignung','eigenschaften','herkunft_jahr','synonyme','frucht_beschreibung','standort_anspruch','unterlage','veredelt','ausgepflanzt'];
function openSortenEditForm(sorteName){
  const s = getSorte(sorteName);
  if(!s) return;
  const editData = Object.assign({}, s, state.sortenEdits[sorteName]||{});
  const html = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <h2>Sorte bearbeiten <span style="font-size:.82rem;color:var(--muted);font-weight:400;">${escHtml(sorteName)}</span></h2>
    <p style="font-size:.82rem;color:var(--muted);">Änderungen werden lokal gespeichert — Original-Importdaten bleiben erhalten.</p>
    <form id="sorten-edit-form">${buildEditForm(editData, false, true)}</form>
    <div class="edit-actions">
      <button class="btn" onclick="saveSortenEdit('${escAttr(sorteName)}')">Speichern</button>
      <button class="btn secondary" onclick="closeModal()">Abbrechen</button>
    </div>`;
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('overlay').classList.add('open');
  initFeldBegriffe();
}
function saveSortenEdit(sorteName){
  const form = document.getElementById('sorten-edit-form');
  if(!form) return;
  const vals = formValues(form, true);
  if(!state.sortenEdits) state.sortenEdits = {};
  state.sortenEdits[sorteName] = Object.assign({}, state.sortenEdits[sorteName]||{}, vals);
  saveState();
  closeModal();
  openSortenModal(sorteName);
}

const BAUM_INDIVIDUAL_KEYS = ['id','sorte','unterlage','veredelt','ausgepflanzt','standort_zeile'];

function initSorteAutocomplete(){
  const form = document.getElementById('baum-edit-form');
  if(!form) return;
  const sorteEl = form.querySelector('[name="sorte"]');
  if(!sorteEl) return;
  /* Seit v160 Auswahlblatt: nach der Wahl einer bekannten Sorte die Felder füllen. */
  if(sorteEl.dataset.aw === 'blatt'){
    sorteEl.addEventListener('change', ()=>{
      const match = SORTEN_DATA.find(s => s.sorte === sorteEl.value.trim());
      if(match) applySortToForm(form, match);
    });
    return;
  }
  const wrap = document.createElement('div');
  wrap.className = 'sorte-ac-wrap';
  sorteEl.parentNode.insertBefore(wrap, sorteEl);
  wrap.appendChild(sorteEl);
  const list = document.createElement('div');
  list.className = 'sorte-ac-list';
  wrap.appendChild(list);
  sorteEl.addEventListener('input', function(){
    const q = this.value.trim().toLowerCase();
    if(q.length < 2){ list.classList.remove('open'); list.innerHTML=''; return; }
    const matches = SORTEN_DATA.filter(s => s.sorte && s.sorte.toLowerCase().includes(q)).slice(0,8);
    if(!matches.length){ list.classList.remove('open'); list.innerHTML=''; return; }
    list.innerHTML = matches.map((s,i) =>
      '<div class="sorte-ac-item" data-idx="'+i+'">'+s.sorte+(s.frucht?' <small>'+s.frucht+'</small>':'')+'</div>'
    ).join('');
    list.classList.add('open');
    list._matches = matches;
  });
  list.addEventListener('click', function(e){
    const item = e.target.closest('.sorte-ac-item');
    if(!item) return;
    const match = list._matches[parseInt(item.dataset.idx)];
    if(!match) return;
    sorteEl.value = match.sorte;
    list.classList.remove('open');
    list.innerHTML='';
    applySortToForm(form, match);
  });
  sorteEl.addEventListener('blur', function(){
    setTimeout(()=>{ list.classList.remove('open'); }, 150);
  });
}

function applySortToForm(form, match){
  FELDER.forEach(f => {
    if(BAUM_INDIVIDUAL_KEYS.includes(f.key)) return;
    if(f.type === 'checkboxgroup'){
      const boxes = form.querySelectorAll('[name="'+f.key+'"]');
      const val = match[f.key];
      boxes.forEach(cb => { cb.checked = Array.isArray(val) && val.includes(cb.value); });
    } else {
      const el = form.querySelector('[name="'+f.key+'"]');
      if(el && match[f.key]) el.value = match[f.key];
    }
  });
}

function saveBaumEdit(id){
  const form = document.getElementById('baum-edit-form');
  if(!form) return;
  const vals = formValues(form);
  const fehler = msPruefen(vals, id);
  if(fehler){ alert(fehler); return; }
  /* Kein leeres Feld für gewöhnliche Bäume – sonst entstünden neue Overlays ohne Inhalt. */
  if(vals.weitere_sorten && !vals.weitere_sorten.length && !istMehrsortenbaum(getTree(id))) delete vals.weitere_sorten;
  if(!state.baumEdits) state.baumEdits = {};
  state.baumEdits[id] = Object.assign({}, state.baumEdits[id] || {}, vals);
  /* Kein leerer Eintrag für Sorten ohne Verwendung: Daher kamen die „verwaisten“ Overlays. */
  if(vals.sorte && vals.verwendung && (vals.verwendung.length || (state.sortenEdits || {})[vals.sorte])){
    if(!state.sortenEdits) state.sortenEdits = {};
    if(!state.sortenEdits[vals.sorte]) state.sortenEdits[vals.sorte] = {};
    state.sortenEdits[vals.sorte].verwendung = vals.verwendung;
  }
  saveState();
  closeModal();
  refreshFilterOptions();
  renderBaumTable();
}

/* mitSetzen: gleich danach in den Lageplan — am Handy mit GPS-Messung, die bei
   mehr als ±15 m nachfragt, am Rechner zum Klicken auf die Karte (v140). */
function saveNewBaum(mitSetzen){
  const form = document.getElementById('baum-edit-form');
  if(!form) return;
  const vals = formValues(form);
  if(!vals.sorte){ alert('Bitte zumindest eine Sortenbezeichnung eingeben.'); return; }
  // Eigene ID verwenden, oder NEU-n generieren
  if(!vals.id || vals.id.trim()===''){
    const existing = getAllTrees().map(t=>t.id);
    let n = 1;
    while(existing.includes('NEU-'+n)) n++;
    vals.id = 'NEU-'+n;
  }
  const schon = baumNachNummer(vals.id);
  if(schon){ alert(`Die Nummer ${vals.id} ist schon vergeben (Baum ${schon.id}, ${schon.sorte || 'ohne Sorte'}).`); return; }
  const msFehler = msPruefen(vals);
  if(msFehler){ alert(msFehler); return; }
  if(vals.weitere_sorten && !vals.weitere_sorten.length) delete vals.weitere_sorten;
  vals.id_placeholder = false;
  vals.quelle = 'app';
  if(!state.customTrees) state.customTrees = [];
  state.customTrees.push(vals);
  /* Kein leerer Eintrag für Sorten ohne Verwendung: Daher kamen die „verwaisten“ Overlays. */
  if(vals.sorte && vals.verwendung && (vals.verwendung.length || (state.sortenEdits || {})[vals.sorte])){
    if(!state.sortenEdits) state.sortenEdits = {};
    if(!state.sortenEdits[vals.sorte]) state.sortenEdits[vals.sorte] = {};
    state.sortenEdits[vals.sorte].verwendung = vals.verwendung;
  }
  saveState();
  closeModal();
  refreshFilterOptions();
  renderBaumTable();
  if(!mitSetzen) return;
  positionSetzen(vals.id, false);
  if(_mitFinger()) document.getElementById('btn-gps-place').click();
}

/* ---------- Baum ist abgestorben (v142) ---------- */
function baumAbsterbenForm(id){
  const t = getTree(id);
  if(!t) return;
  const gruende = feldZaehlen(Object.values(state.fruehereBaeume || {}).flat().map(f=> f.grund)
    .concat(['Wühlmäuse', 'Frost', 'Trockenheit', 'Wildverbiss', 'Krankheit', 'Sturm']));
  document.getElementById('modal-content').innerHTML = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <h2>${escHtml(t.sorte || 'Baum')} · ${escHtml(id)} ist abgestorben</h2>
    <p style="font-size:.82rem;color:var(--muted);">Die Nummer und die Stecknadel bleiben am Ort, der Platz wird frei. Der Baum wandert mit Ernten und Beobachtungen in „Früher an diesem Platz“.</p>
    <div class="edit-form">
      <div><label>Jahr</label><input type="text" id="tot-jahr" inputmode="numeric" value="${new Date().getFullYear()}"></div>
      <div><label>Grund (optional)</label><input type="text" id="tot-grund" list="tot-gruende" autocomplete="off"><datalist id="tot-gruende">${gruende.map(g=>`<option value="${escAttr(g)}">`).join('')}</datalist></div>
    </div>
    <div class="edit-actions">
      <button class="btn" onclick="baumAbsterben('${escAttr(id)}')">Platz freigeben</button>
      <button class="btn secondary" onclick="openBaumEditForm('${escAttr(id)}')">Abbrechen</button>
    </div>`;
}
function baumAbsterben(id){
  const t = getTree(id);
  if(!t) return;
  const schluessel = katBaumEditSchluessel(id);
  const custom = (state.customTrees || []).find(c=> c.id === schluessel) || null;
  const edit = (state.baumEdits || {})[schluessel] || null;
  const ernten = state.ernten[id] || [], sukzession = state.sukzession[id] || [];
  if(!state.fruehereBaeume) state.fruehereBaeume = {};
  state.fruehereBaeume[id] = [{
    baum:JSON.parse(JSON.stringify(t)), schluessel,
    jahr:document.getElementById('tot-jahr').value.trim(), grund:document.getElementById('tot-grund').value.trim(),
    ernten, sukzession, zeit:new Date().toISOString()
  }].concat(state.fruehereBaeume[id] || []);
  state.customTrees = (state.customTrees || []).filter(c=> c.id !== schluessel);
  if(edit) delete state.baumEdits[schluessel];
  /* leere Liste statt löschen: Sonst brächte der Abgleich die alten Einträge zurück */
  state.ernten[id] = [];
  state.sukzession[id] = [];
  _mittelCache = null;
  saveState();
  refreshFilterOptions();
  renderBaumTable();
  renderSatMarkers();
  openPlatzModal(id);
  setUndo('baumTot', { id, schluessel, custom, edit, ernten, sukzession }, `Platz ${id} ist frei — `);
}

function confirmDeleteBaum(id){
  const t = getTree(id);
  const inBaumData = BAUM_DATA.some(b=>b.id===id);
  const isCustom = (state.customTrees||[]).find(c=>c.id===id);
  const fullRemove = isCustom || !inBaumData;
  if(!confirm(`Baum "${t? t.sorte : id}" wirklich löschen?${fullRemove? '' : '\n\nBei importierten Bäumen werden nur die lokalen Bearbeitungen zurückgesetzt.'}`)) return;
  const savedTree = isCustom ? JSON.parse(JSON.stringify(isCustom)) : null;
  const savedPos = state.positions?.[id] ? Object.assign({}, state.positions[id]) : null;
  const savedSatPos = state.satPositions?.[id] ? Object.assign({}, state.satPositions[id]) : null;
  const savedEdit = state.baumEdits?.[id] ? Object.assign({}, state.baumEdits[id]) : null;
  if(isCustom){
    state.customTrees = state.customTrees.filter(c=>c.id!==id);
  }
  if(state.baumEdits && state.baumEdits[id]) delete state.baumEdits[id];
  if(state.positions && state.positions[id]) delete state.positions[id];
  if(state.satPositions && state.satPositions[id]) delete state.satPositions[id];
  saveState();
  closeModal();
  refreshFilterOptions();
  renderBaumTable();
  if(savedTree){
    setUndo('baum', {id, tree: savedTree, pos: savedPos, satPos: savedSatPos, edit: savedEdit});
  }
}

/* ---------- Init (nach Laden der externen Grunddaten) ---------- */
function startApp(){
  initState();
  /* State aufräumen: nicht mehr existierende Baum-IDs entfernen */
  const baumIds = new Set(BAUM_DATA.map(b=>b.id));
  let changed = false;
  /* customTrees die nicht mehr in BAUM_DATA stehen oder blacklisted sind —
     in der App angelegte Bäume und Übernahmen ausgenommen (siehe istEigenerBaum). */
  if(state.customTrees && state.customTrees.length){
    const before = state.customTrees.length;
    state.customTrees = state.customTrees.filter(c=>!BLACKLIST.has(c.id) && (baumIds.has(c.id) || c.id.startsWith('NEU-') || istEigenerBaum(c)));
    if(state.customTrees.length !== before) changed = true;
  }
  (state.customTrees || []).filter(istEigenerBaum).forEach(c=> baumIds.add(c.id));
  Object.keys(state.fruehereBaeume || {}).forEach(id=> baumIds.add(id));   /* freie Plätze behalten ihre Stecknadel */
  /* baumEdits für nicht mehr existierende IDs */
  if(state.baumEdits){
    for(const k of Object.keys(state.baumEdits)){
      if(BLACKLIST.has(k) || (!baumIds.has(k) && !k.startsWith('NEU-'))){ delete state.baumEdits[k]; changed = true; }
    }
  }
  /* Positionen für nicht mehr existierende IDs */
  if(state.positions){
    for(const k of Object.keys(state.positions)){
      if(BLACKLIST.has(k) || (!baumIds.has(k) && !k.startsWith('NEU-'))){ delete state.positions[k]; changed = true; }
    }
  }
  if(state.satPositions){
    for(const k of Object.keys(state.satPositions)){
      if(BLACKLIST.has(k) || (!baumIds.has(k) && !k.startsWith('NEU-'))){ delete state.satPositions[k]; changed = true; }
    }
  }
  if(changed) saveState();
  /* Alten, gerätelokalen Warenkorb übernehmen — läuft nur beim ersten Mal je Gerät
     etwas, danach ist der Schlüssel weg. Vor dem Aufbau der Arbeitskopie. */
  migriereAltenWarenkorb();
  ladeMerklisten();
  refreshFilterOptions();
  applyEditModeUI();
  renderBaumTable();
  renderResults();
  renderUnplacedSelect();
  renderImportTemplates();
  renderSortenlistenSichtbar();
  if(window.__pendingRemoteState){ const r = window.__pendingRemoteState; window.__pendingRemoteState = null; applyRemoteState(r); }
  tiefenVerweisOeffnen();   /* nach applyEditModeUI — das schliesst sonst das Modal */
  showWelcomeBannerIfNeeded();
  const lo=document.getElementById('loading-overlay');
  if(lo){ lo.style.opacity='0'; setTimeout(()=>lo.remove(), 400); }
}

function showWelcomeBannerIfNeeded(){
  const trees=getAllTrees();
  if(trees.length>0) return;
  
  const banner=document.createElement('div');
  banner.className='welcome-banner';
  banner.innerHTML=`
    <h2>Willkommen am Hendlberghof</h2>
    <p>Hier findest du alle Obstbäume des Hofes mit Sorte, Beschreibung und Standort – und den passenden Baum für deinen eigenen Garten.</p>
    <div class="welcome-actions">
      <button class="btn" onclick="activateTab('sortenberater')">Baum für meinen Garten finden</button>
      <button class="btn secondary" onclick="activateTab('hilfe')">So funktioniert's</button>
    </div>
  `;
  
  const main=document.querySelector('main');
  if(main) main.prepend(banner);
}
/* Warten, bis alle Skriptdateien geladen und ausgewertet sind.

   Solange alles in einem einzigen Script-Block lag, war beim Eintreffen der
   Grunddaten zwangsläufig jede Funktion vorhanden. Seit der Trennung in Dateien
   (F6) ist das ein Wettlauf: berater.js und shop.js werden noch geholt, während
   die Grunddaten schon da sein können. startApp() ruft ladeMerklisten() aus
   shop.js — ohne dieses Warten scheitert der Start mit „ladeMerklisten is not
   defined", je nach Netzgeschwindigkeit mal so, mal so.

   DOMContentLoaded tritt erst ein, wenn alle klassischen <script src> ausgewertet
   sind; danach ist alles definiert. */
function _alleSkripteGeladen(){
  return document.readyState === 'loading'
    ? new Promise(fertig => document.addEventListener('DOMContentLoaded', fertig, {once:true}))
    : Promise.resolve();
}

window.__dataReady = false;
window.__dataReadyPromise = Promise.all([
  fetch('data/baum_data.json').then(r=>{ if(!r.ok) throw new Error('baum_data.json '+r.status); return r.json(); }),
  fetch('data/sorten_data.json').then(r=>{ if(!r.ok) throw new Error('sorten_data.json '+r.status); return r.json(); }),
  fetch('data/seed_positions.json').then(r=>{ if(!r.ok) throw new Error('seed_positions.json '+r.status); return r.json(); })
]).then(([baum, sorten, seed])=>{
  BAUM_DATA = baum; SORTEN_DATA = sorten; SEED_POSITIONS = seed;
  invalidateTreeCache();   /* Katalog ist erst jetzt da */
  window.__dataReady = true;
  return _alleSkripteGeladen();
}).then(()=>{
  startApp();
}).catch(err=>{
  console.error('Grunddaten konnten nicht geladen werden:', err);
  alert('Die Grunddaten (data/baum_data.json, sorten_data.json, seed_positions.json) konnten nicht geladen werden. Bitte Internetverbindung prüfen und die Seite neu laden.\n\nDetails: '+err.message);
});
