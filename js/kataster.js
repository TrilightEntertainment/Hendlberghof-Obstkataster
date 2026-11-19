/* kataster.js — Hendlberghof Obstdatenbank
   Baumkataster: Tabelle, Ex- und Import, Baum- und Sorten-Modal, Merklisten, Bestellbarkeit

   Aus einer einzelnen Datei herausgeloest (F6). Die Ladereihenfolge in
   index.html entspricht exakt der frueheren Reihenfolge im Script-Block und
   darf nicht veraendert werden: Ueber Dateigrenzen hinweg gibt es kein
   Hoisting mehr, und start.js setzt window.__dataReadyPromise, das berater.js
   beim Laden bereits liest. */

/* ---------- Baumkataster Tabelle ---------- */
let baumSort = { key:'sorte', type:'text', dir:1 };

function sortRows(rows, sort){
  const {key, type, dir} = sort;
  return rows.slice().sort((a,b)=>{
    let va = a[key], vb = b[key];
    if(type==='num'){
      va = parseFloat(String(va).replace(',','.')) ; vb = parseFloat(String(vb).replace(',','.'));
      const va_ok = !isNaN(va), vb_ok = !isNaN(vb);
      if(!va_ok && !vb_ok) return 0;
      if(!va_ok) return 1;   // leere Werte ans Ende, egal welche Richtung
      if(!vb_ok) return -1;
      return (va-vb)*dir;
    }
    va = (va||'').toString(); vb = (vb||'').toString();
    if(!va && vb) return 1;
    if(va && !vb) return -1;
    return va.localeCompare(vb,'de')*dir;
  });
}

function updateSortHeaders(){
  document.querySelectorAll('#baum-thead-row th[data-key]').forEach(th=>{
    th.classList.toggle('sorted', th.dataset.key===baumSort.key);
    let arrow = th.querySelector('.arrow');
    if(!arrow){ arrow = document.createElement('span'); arrow.className='arrow'; th.appendChild(arrow); }
    if(th.dataset.key===baumSort.key){
      arrow.textContent = baumSort.dir===1 ? '▲' : '▼';
    } else {
      arrow.textContent = '↕';
    }
  });
}

document.querySelectorAll('#baum-thead-row th[data-key]').forEach(th=>{
  th.addEventListener('click', ()=>{
    const key = th.dataset.key, type = th.dataset.type;
    if(baumSort.key===key){ baumSort.dir *= -1; }
    else { baumSort = {key, type, dir:1}; }
    renderBaumTable();
  });
});

function getVerwendung(t){
  if(t.verwendung && t.verwendung.length) return t.verwendung;
  const s = getSorte(t.sorte);
  return s? (s.verwendung||[]) : [];
}

/* Auswahl im Reiter Kataster (v127): Suche, gewählte Obstart (oder die
   Sonderliste „ohne Standort“) und Wuchsform. Exporte nehmen dieselbe
   Auswahl – ohne Auswahl alle Bäume. */
let _katArt = '';          /* '' = Übersicht, sonst frucht oder '__ohne' */
let _katWuchs = '';
function katOhneStandort(t){ return !(state.satPositions || {})[t.id] && !(state.positions || {})[t.id] && !(typeof istWaldgarten === 'function' && istWaldgarten(t) && wgPlatzGespeichert(t.id)); }
function getFilteredBaumRows(){
  const feld = document.getElementById('baum-search');
  const q = feld ? feld.value.trim().toLowerCase() : '';
  let rows = getAllTrees().filter(t=>{
    if(_katWuchs && obstartGruppe(t.frucht).wuchs !== _katWuchs) return false;
    if(_katArt === '__ohne'){ if(!katOhneStandort(t)) return false; }
    else if(_katArt && !q && t.frucht !== _katArt && !baumObstarten(t).includes(_katArt)) return false;
    /* Mehrsortenbaum: auch über die Sorten und Etikettnummern seiner Äste (v150). */
    const ms = weitereSorten(t).map(w => `${w.nr || ''} ${w.sorte || ''} ${w.frucht || ''}`).join(' ');
    const hay = `${t.id} ${t.sorte || ''} ${t.frucht || ''} ${t.standort_zeile || ''} ${ms}`.toLowerCase();
    return !q || hay.includes(q);
  });
  return sortRows(rows, baumSort);
}

/* Baum vor Sorte – aber nur, wo der Baum wirklich etwas eingetragen hat.
   Die Baumdatensätze tragen viele Felder leer (""); früher überdeckten diese
   die Sortenangaben, und Genussreife, Geschmack usw. fehlten auf der
   Baumkarte, obwohl die Sorte sie kannte (217 Felder, gefunden 26.10.2026). */
function mitSorte(sorteInfo, t){
  const m = Object.assign({}, sorteInfo||{});
  Object.keys(t||{}).forEach(k => {
    const v = t[k];
    if(v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length)) return;
    m[k] = v;
  });
  return m;
}
function baumMerged(t){ return mitSorte(getSorte(t.sorte), t); }

function getFilteredSortenExportRows(){
  let pool = getAllSorten();
  const qVal=document.getElementById('sb-filter-quelle')?.value||'';
  const verwVal=document.getElementById('sb-filter-verwendung')?.value||'';
  const fruchtVal=(document.getElementById('sb-filter-frucht')?.value||'').toLowerCase();
  if(qVal) pool = pool.filter(s=>s.quelle===qVal);
  if(fruchtVal) pool = pool.filter(s=>(s.frucht||'').toLowerCase()===fruchtVal);
  if(verwVal){const vk={tafel:['tafel','tafelobst'],most:['most','wirtschaft','saft'],lager:['lager'],frueh:['früh','frueh'],robust:['robust'],wild:['wild']};const kw=vk[verwVal]||[verwVal];pool=pool.filter(s=>(s.verwendung||[]).some(v=>{const vl=v.toLowerCase();return kw.some(k=>vl.includes(k));}));}
  const q = (document.getElementById('sl-search')?.value||'').toLowerCase();
  if(q) pool = pool.filter(s=>s.name.toLowerCase().includes(q)||(s.beschreibung||'').toLowerCase().includes(q)||(s.tags||[]).some(t=>t.toLowerCase().includes(q)));
  pool.sort((a,b)=>a.name.localeCompare(b.name,'de'));
  return pool.map(s=>{
    const full = getSorte(s.name) || {};
    return Object.assign({}, full, {sorte:s.name, frucht:s.frucht, verwendung:s.verwendung, baum_ids:full.baum_ids||[]});
  });
}

const EXPORT_SPALTEN = {
  baum: [
    {key:'ID', get:t=> t.id_placeholder? '(offen)' : t.id},
    {key:'Sorte', get:t=> t.sorte||''},
    {key:'Obstart', get:t=> t.frucht||''},
    {key:'Verwendung', get:t=> getVerwendung(t).join(', ')},
    {key:'Pflückzeit', get:t=> t.pflueckzeitpunkt||t.pflueck_reifezeit||''},
    {key:'Standort', get:t=> t.standort_zeile||''},
    {key:'Gepflanzt', get:t=> t.ausgepflanzt||''},
    {key:'Veredelt', get:t=> t.veredelt||''},
    {key:'Unterlage', get:t=> t.unterlage||''},
    {key:'Erstmals tragend', def:false, get:t=> t.erstmals_tragend||''},
    {key:'Genussreife', def:false, get:t=>{const m=baumMerged(t); return formatGenuss(m.genuss_von,m.genuss_bis,m.genussreife,m.genuss);}},
    {key:'Lagerfähigkeit', def:false, get:t=> baumMerged(t).lagerfaehig||''},
    {key:'Befruchtungspartner', def:false, get:t=> baumMerged(t).befruchtungspartner||''},
    {key:'Geschmack', def:false, get:t=> baumMerged(t).geschmack||''},
    {key:'Eignung', def:false, get:t=> baumMerged(t).eignung||''},
    {key:'Eigenschaften', def:false, get:t=> baumMerged(t).eigenschaften||''},
    {key:'Herkunft', def:false, get:t=>{const m=baumMerged(t); return m.herkunft_jahr||m.herkunft||'';}}
  ],
  sorten: [
    {key:'Sorte', get:s=> s.sorte},
    {key:'Obstart', get:s=> s.frucht},
    {key:'Verwendung', get:s=> ((getSorte(s.sorte)||s).verwendung||[]).join(', ')},
    {key:'Anzahl Bäume', get:s=> (s.baum_ids||[]).length},
    {key:'Pflückzeit', get:s=> s.pflueckzeitpunkt||s.pflueck_reifezeit||''},
    {key:'Genussreife', get:s=> formatGenuss(s.genuss_von,s.genuss_bis,s.genussreife,s.genuss)},
    {key:'Lagerfähigkeit', get:s=> s.lagerfaehig||''},
    {key:'Ertrag', get:s=> s.ertrag||''},
    {key:'Herkunft', get:s=> s.herkunft_jahr||s.herkunft||''},
    {key:'Synonyme', get:s=> s.synonyme||''},
    {key:'Geschmack', def:false, get:s=> s.geschmack||''},
    {key:'Eignung', def:false, get:s=> s.eignung||''},
    {key:'Eigenschaften', def:false, get:s=> s.eigenschaften||''},
    {key:'Frucht-Beschreibung', def:false, get:s=> s.frucht_beschreibung||''},
    {key:'Befruchtungspartner', def:false, get:s=> s.befruchtungspartner||''}
  ]
};

let exportContext = null;

function exportBaumCSV(){
  const rows = getFilteredBaumRows();
  if(!rows.length){ showToast('Keine Daten zum Exportieren.','error'); return; }
  const headers = ['ID','Sorte','Art','Pflückzeit','Standort','Weitere Sorten'];
  const csvRows = [headers.join(';')];
  rows.forEach(t=>{
    const weitere = weitereSorten(t).map(w => `${w.nr ? `${w.nr} ` : ''}${w.sorte || ''}${w.frucht ? ` (${w.frucht})` : ''}`).join(', ');
    csvRows.push([t.id, t.sorte||'', t.frucht||'', t.pflueckzeitpunkt||t.pflueck_reifezeit||'', t.standort_zeile||'', weitere].map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';'));
  });
  const blob = new Blob(['\uFEFF'+csvRows.join('\n')], {type:'text/csv;charset=utf-8;'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'hendlberghof_baumkataster_'+new Date().toISOString().slice(0,10)+'.csv';
  a.click();
  showToast(rows.length+' Bäume als CSV exportiert.','success');
}

function openExportDialog(typ, format){
  exportContext = {typ, format};
  let gespeichert = null;
  try{ gespeichert = JSON.parse(localStorage.getItem('hendlberghof_export_cols_'+typ)||'null'); }catch(e){}
  const boxes = EXPORT_SPALTEN[typ].map(c=>{
    const checked = gespeichert? gespeichert.includes(c.key) : c.def!==false;
    return `<label style="display:block;font-weight:400;margin:4px 0;font-size:.87rem;">
      <input type="checkbox" name="export-col" value="${c.key.replace(/"/g,'&quot;')}" ${checked?'checked':''}> ${c.key}
    </label>`;
  }).join('');
  const html = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <h2>Spalten für ${format==='excel'?'Excel':'PDF'}-Export</h2>
    <p style="font-size:.82rem;color:var(--muted);">Exportiert wird die aktuell gefilterte Auswahl. Die Spaltenauswahl wird für das nächste Mal gemerkt.</p>
    <div style="columns:2;column-gap:24px;margin:14px 0;">${boxes}</div>
    <div class="edit-actions">
      <button class="btn" onclick="runExport()">Exportieren</button>
      <button class="btn secondary" onclick="closeModal()">Abbrechen</button>
    </div>`;
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('modal-content').dataset.modalType = 'export';
  document.getElementById('overlay').classList.add('open');
}

function runExport(){
  if(!exportContext) return;
  const selected = Array.from(document.querySelectorAll('input[name="export-col"]:checked')).map(b=>b.value);
  if(selected.length===0){ alert('Bitte mindestens eine Spalte auswählen.'); return; }
  localStorage.setItem('hendlberghof_export_cols_'+exportContext.typ, JSON.stringify(selected));
  const spalten = EXPORT_SPALTEN[exportContext.typ].filter(c=>selected.includes(c.key));
  const rows = exportContext.typ==='baum'? getFilteredBaumRows() : getFilteredSortenExportRows();
  const data = rows.map(r=>{ const o={}; spalten.forEach(c=>o[c.key]=c.get(r)); return o; });
  const stem = exportContext.typ==='baum'? 'Baumkataster' : 'Sortenuebersicht';
  const titel = exportContext.typ==='baum'? 'Hendlberghof – Baumkataster' : 'Hendlberghof – Sortenübersicht';
  const datum = new Date().toISOString().slice(0,10);
  if(exportContext.format==='excel'){
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, exportContext.typ==='baum'? 'Baumkataster' : 'Sorten');
    XLSX.writeFile(wb, `${stem}_${datum}.xlsx`);
  } else {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({orientation:'landscape'});
    doc.setFontSize(14);
    doc.text(titel, 14, 15);
    doc.autoTable({
      startY: 22,
      head: [spalten.map(c=>c.key)],
      body: data.map(r=>spalten.map(c=>r[c.key])),
      styles:{fontSize:8}
    });
    doc.save(`${stem}_${datum}.pdf`);
  }
  closeModal();
  exportContext = null;
}

/* ---------- Reiter Kataster (v127) ----------
   Einstieg über die Obstarten, nach Gruppen (Kernobst, Steinobst …). Große
   Arten bekommen eine eigene Zeile, kleine teilen sich eine. In einer Obstart
   stehen die Bäume nach Sorte; am Rechner zusätzlich die breite Tabelle.
   Angemeldet oben „Ohne Standort“ („Zuletzt geöffnet“ seit v137 entfernt,
   Volkmar 27.10.2026 – wurde nicht genutzt). */
const KAT_GROSS = 5;
try { localStorage.removeItem('hendlberghof_zuletzt_baeume'); } catch(e){}

/* Stecknadel im goldenen Rahmen: führt in den Lageplan zum Setzen (v137).
   Gleich in der Liste „Ohne Standort“, in der Tabelle und in der Baumkarte. */
function katNadelKnopf(id, ausListe){
  const nadel = SVG_NADEL.replace(/width="15" height="15"/, 'width="20" height="20"');
  return `<button type="button" class="kat-nadel" title="Position setzen" aria-label="Position setzen"
      onclick="event.stopPropagation();positionSetzen('${escAttr(id)}', ${ausListe ? 'true' : 'false'})">${nadel}</button>`;
}
/* ---------- Freie Plätze (v142) ---------- */
function renderKatFreiePlaetze(){
  const ids = freiePlaetze();
  return `<div class="kat-kopf">
      <button type="button" class="kat-zurueck" onclick="katArtWaehlen('')">${SVG_ZURUECK}<span>Alle Obstarten</span></button>
      <h2 class="kat-titel">Freie Plätze</h2>
      <div class="kat-untertitel">Nummer und Stecknadel bleiben, bis dort ein neuer Baum steht</div>
    </div>
    <div class="kat-std-liste">${ids.map(id=>{
      const f = state.fruehereBaeume[id][0];
      const text = [(f.baum || {}).sorte, f.jahr ? `abgestorben ${f.jahr}` : ''].filter(Boolean).map(escHtml).join(' · ');
      return `<button type="button" class="kat-baum kat-karte" onclick="openPlatzModal('${escAttr(id)}')"><span class="kat-id">${escHtml(id)}</span><span class="kat-baum-text">${text}</span>${SVG_WEITER}</button>`;
    }).join('') || '<div class="empty">Kein Platz frei.</div>'}</div>`;
}
function renderFruehereBaeume(id){
  return ((state.fruehereBaeume || {})[id] || []).map(f=>{
    const b = f.baum || {};
    const n = (f.ernten || []).length;
    const angaben = [b.frucht, b.unterlage, b.ausgepflanzt ? `gepflanzt ${b.ausgepflanzt}` : '',
      f.jahr ? `abgestorben ${f.jahr}` : '', f.grund, n ? `${n} ${n === 1 ? 'Ernte' : 'Ernten'}` : ''].filter(Boolean).map(escHtml).join(' · ');
    return `<div class="kat-frueher"><div class="kat-frueher-sorte">${escHtml(b.sorte || 'Sorte offen')}</div><div class="kat-frueher-text">${angaben}</div></div>`;
  }).join('');
}
function openPlatzModal(id){
  const std = (((state.fruehereBaeume || {})[id] || [])[0] || {}).baum || {};
  const html = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <h2>Platz ${escHtml(id)} – frei</h2>
    ${std.standort_zeile ? `<p style="font-size:.82rem;color:var(--muted);">Standort: ${escHtml(std.standort_zeile)}</p>` : ''}
    <div class="kat-frueher-titel">Früher an diesem Platz</div>
    ${renderFruehereBaeume(id)}
    ${isAdmin() ? `<div class="edit-actions">
      <button class="btn" onclick="openBaumAddForm('${escAttr(id)}')">Neu bepflanzen</button>
      <button class="btn secondary" onclick="closeModal()">Schließen</button>
    </div>` : ''}`;
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('overlay').classList.add('open');
}

function katArtWaehlen(art){
  _katArt = art || '';
  _katStdEdit = null;
  renderBaumTable();
  const sec = document.getElementById('tab-baumkataster');
  if(sec && sec.getBoundingClientRect().top < 0) sec.scrollIntoView({block:'start'});
}
function katWuchsWaehlen(w){ _katWuchs = w || ''; renderBaumTable(); }
const SVG_WEITER = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="9 6 15 12 9 18"/></svg>`;
const SVG_ZURUECK = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="15 6 9 12 15 18"/></svg>`;

/* ---------- Baumform für Besucher (v154) ----------
   Besucher sehen statt „MM106“ die Baumform (Volkmar 18.11.2026). Eingetragen
   im Feld „Baumform“, sonst aus der Wuchsstärke der Unterlage geschätzt:
   schwach → Spindel, mittel → Halbstamm, stark → Hochstamm. */
const BAUMFORMEN = ['Hochstamm', 'Halbstamm', 'Spindel', 'Busch', 'Säule'];
const BAUMFORM_NACH_WUCHS = { schwach:'Spindel', mittel:'Halbstamm', stark:'Hochstamm' };
const UNTERLAGE_WUCHS_ZUSATZ = { qba:'schwach', colt:'mittel' };
function baumformVon(t){
  if(!t) return '';
  if(t.baumform) return t.baumform;
  const n = String(t.unterlage || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
  if(!n) return '';
  const u = typeof UNTERLAGEN_KATALOG !== 'undefined'
    ? UNTERLAGEN_KATALOG.find(x => x.id === n || String(x.name).toLowerCase().replace(/[^a-z0-9äöüß]/g, '') === n) : null;
  return BAUMFORM_NACH_WUCHS[u ? u.wuchs : UNTERLAGE_WUCHS_ZUSATZ[n]] || '';
}
/* Baumform und Unterlage für alle (v155, Volkmar): „Halbstamm auf MM106“ –
   Laien lesen die Form, Fachleute die Unterlage. */
function baumformUnterlageText(t){
  const form = baumformVon(t), u = t && t.unterlage ? String(t.unterlage) : '';
  return form && u ? `${form} auf ${u}` : (form || u);
}

/* Baumkarte im Stil der Prüfung (v143): goldene Nummer, Sorte in Serifen, Angaben darunter.
   Der Farbstreifen der Obstart nur in der Suche: Sonst ist die Liste schon nach Art sortiert. */
function katBaumZeile(t, mitSorte, setzen){
  const pflueck = t.pflueckzeitpunkt || t.pflueck_reifezeit;
  const angaben = [mitSorte ? t.frucht : '', baumformUnterlageText(t), t.ausgepflanzt ? `gepflanzt ${t.ausgepflanzt}` : '', t.standort_zeile,
    pflueck ? `Pflücken ${kartePflueckText(pflueck)}` : ''].filter(Boolean).map(escHtml).join(' · ');
  const suche = !!(document.getElementById('baum-search') || {}).value;
  const farbe = suche && KARTEN_FARBEN[(t.frucht || '').toLowerCase()];
  const zeile = `<button type="button" class="kat-baum kat-karte${farbe ? ' mit-art' : ''}"${farbe ? ` style="border-left-color:${farbe}"` : ''} onclick="openBaumModal('${escAttr(t.id)}')">
      <span class="kat-id">${t.id_placeholder ? '–' : escHtml(t.id)}</span><span class="kat-baum-text">${istMehrsortenbaum(t) ? `<span class="kat-baum-sorte">${escHtml(baumSortenText(t))}</span>` : mitSorte && t.sorte ? `<span class="kat-baum-sorte">${escHtml(t.sorte)}</span>` : ''}${angaben || '<i>keine Angaben</i>'}</span>${setzen ? '' : SVG_WEITER}
    </button>`;
  return setzen ? `<div class="kat-zeile">${zeile}${katNadelKnopf(t.id, true)}</div>` : zeile;
}

function renderKatUebersicht(alle){
  const angemeldet = isEditMode();
  const nachArt = {};
  /* Ein gemischter Mehrsortenbaum zählt bei jeder seiner Obstarten (v150). */
  alle.forEach(t => {
    const arten = istMehrsortenbaum(t) ? baumObstarten(t) : [];
    (arten.length ? arten : [t.frucht || 'Obstart unbekannt']).forEach(a => (nachArt[a] = nachArt[a] || []).push(t));
  });
  const sortenVon = (a, liste) => new Set(liste.flatMap(t => baumSorten(t).filter(s => !istMehrsortenbaum(t) || s.frucht === a).map(s => s.sorte)).filter(Boolean)).size;
  const gruppen = OBST_GRUPPEN.map(g => {
    const arten = Object.keys(nachArt).filter(a => obstartGruppe(a).gruppe === g.id)
      .sort((a, b) => nachArt[b].length - nachArt[a].length || a.localeCompare(b, 'de'));
    if(!arten.length) return '';
    const gross = arten.filter(a => nachArt[a].length >= KAT_GROSS);
    const klein = arten.filter(a => nachArt[a].length < KAT_GROSS);
    const summe = new Set(arten.flatMap(a => nachArt[a])).size;
    return `<div class="kat-gruppe">
        <div class="kat-gruppe-kopf"><span>${escHtml(g.titel)}</span><span>${summe}</span></div>
        ${gross.map(a => {
          const sorten = sortenVon(a, nachArt[a]);
          return `<button type="button" class="kat-art" onclick="katArtWaehlen('${escAttr(a)}')">
              <span class="kat-art-name">${escHtml(a)}</span>
              <span class="kat-art-zahl">${nachArt[a].length} ${nachArt[a].length === 1 ? 'Baum' : 'Bäume'} · ${sorten} ${sorten === 1 ? 'Sorte' : 'Sorten'}</span>${SVG_WEITER}
            </button>`;
        }).join('')}
        ${klein.length ? `<div class="kat-klein">${klein.map(a => `<button type="button" class="kat-chip" onclick="katArtWaehlen('${escAttr(a)}')">${escHtml(a)} <span>${nachArt[a].length}</span></button>`).join('')}</div>` : ''}
      </div>`;
  }).join('');
  let oben = '';
  if(angemeldet){
    const ohne = alle.filter(katOhneStandort).length;
    const namen = new Set(alle.map(t => katStdName(t.standort_zeile)).filter(Boolean)).size;
    const ohneName = alle.filter(t => !katStdName(t.standort_zeile)).length;
    oben = `<div class="kat-schnell">
        ${isAdmin() ? eingangKarteHtml() : aufgabenKarteHtml()}
        ${ohne ? `<button type="button" class="kat-art kat-ohne" onclick="katArtWaehlen('__ohne')">
            <span class="kat-art-name">Ohne Standort</span><span class="kat-art-zahl">${ohne} ${ohne === 1 ? 'Baum' : 'Bäume'} noch nicht im Lageplan</span>${SVG_WEITER}</button>` : ''}
        ${freiePlaetze().length ? `<button type="button" class="kat-art" onclick="katArtWaehlen('__frei')">
            <span class="kat-art-name">Freie Plätze</span><span class="kat-art-zahl">${freiePlaetze().length} ${freiePlaetze().length === 1 ? 'Platz' : 'Plätze'} zum Nachpflanzen</span>${SVG_WEITER}</button>` : ''}
        ${isAdmin() ? `<button type="button" class="kat-art" onclick="katArtWaehlen('__standorte')">
            <span class="kat-art-name">Standorte prüfen</span><span class="kat-art-zahl">${namen} Standorte${ohneName ? ` · ${ohneName} ohne Namen` : ''}</span>${SVG_WEITER}</button>` : ''}
      </div>`;
  }
  /* Besucher (v154): ein Satz, worum es geht, und die zwei häufigsten Wege. */
  if(!angemeldet){
    oben = `<div class="kat-intro">
        <p>Rund ${Math.round(alle.length / 10) * 10} Obstbäume am Hendlberghof. Tippe eine Obstart an oder such oben nach Nummer, Sorte oder Standort.</p>
        <div class="kat-intro-knoepfe">
          <button type="button" class="btn" onclick="activateTab('sortenberater')">Baum für meinen Garten finden</button>
          <button type="button" class="btn secondary" onclick="activateTab('lageplan')">Auf der Karte</button>
        </div>
      </div>`;
  }
  return oben + (gruppen || '<div class="empty">Keine Bäume.</div>');
}

function renderKatListe(rows, titel, untertitel){
  const nachSorte = {};
  const MS = 'Mehrsortenbäume';
  rows.forEach(t => { const s = istMehrsortenbaum(t) ? MS : t.sorte || 'Sorte offen'; (nachSorte[s] = nachSorte[s] || []).push(t); });
  const sorten = Object.keys(nachSorte).sort((a, b) => (a === 'Sorte offen') - (b === 'Sorte offen') || (a === MS) - (b === MS) || a.localeCompare(b, 'de'));
  const flach = !!(document.getElementById('baum-search') || {}).value || _katArt === '__ohne';
  return `<div class="kat-kopf">
      <button type="button" class="kat-zurueck" onclick="katArtWaehlen('')">${SVG_ZURUECK}<span>Alle Obstarten</span></button>
      <h2 class="kat-titel">${escHtml(titel)}</h2>
      <div class="kat-untertitel">${untertitel}</div>
    </div>
    <div class="kat-liste">
      ${!rows.length ? '<div class="empty">Keine Treffer.</div>' : flach
        ? rows.map(t => katBaumZeile(t, true, _katArt === '__ohne' && isEditMode())).join('')
        : sorten.map(s => `<div class="kat-sorte">
            <div class="kat-sorte-kopf"><span>${escHtml(s)}</span><span>${nachSorte[s].length}</span></div>
            ${nachSorte[s].map(t => katBaumZeile(t, false)).join('')}
          </div>`).join('')}
    </div>`;
}

/* ---------- Standorte prüfen (v139) ----------
   Alle Bäume nach Standortname gruppiert, damit Tippfehler und doppelte
   Schreibweisen auffallen („Swale“ neben „Swale Oben“). Der Stift ändert
   einen Baum, „Alle umbenennen“ die ganze Gruppe – beides als baumEdit, mit
   Rückgängig. „Ohne Standortname“ steht oben, dort ist am meisten zu tun. */
let _katStdEdit = null;   /* null | {art:'baum'|'gruppe', key} */
const _katStdAlle = new Set();   /* Gruppen, die ganz aufgeklappt sind */
const SVG_STIFT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 20l4-1 11-11-3-3L5 16z"/><line x1="14" y1="7" x2="17" y2="10"/></svg>`;
function katStdName(s){ return String(s || '').replace(/\s+/g, ' ').trim(); }
const _katStdSchl = s => katStdName(s).toLowerCase().replace(/\s+/g, '');

/* Vorschläge: vorhandene Standorte (häufigste zuerst), dann eigene Kartenflächen */
function katStdVorschlaege(){
  const n = {};
  getAllTrees().forEach(t => { const s = katStdName(t.standort_zeile); if(s) n[s] = (n[s] || 0) + 1; });
  const liste = Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b, 'de'));
  if(typeof kartenStandortNamen === 'function')
    kartenStandortNamen().forEach(n => { if(!liste.some(x => _katStdSchl(x) === _katStdSchl(n))) liste.push(n); });
  return liste;
}

/* baumEdits hängen an der ursprünglichen ID (NEU-1 kann per Edit W20 heißen) */
function katBaumEditSchluessel(id){
  const edits = state.baumEdits || {};
  const quelle = BAUM_DATA.concat(state.customTrees || []).find(t => edits[t.id] && edits[t.id].id === id);
  return quelle ? quelle.id : id;
}

function katStdFormular(wert){
  return `<form class="kat-std-form" onsubmit="event.preventDefault();katStdSpeichern()">
      <input type="text" id="kat-std-eingabe" list="kat-std-dl" value="${escAttr(wert)}" placeholder="Standort, z. B. Böschung 3" autocomplete="off" aria-label="Standort">
      <datalist id="kat-std-dl">${katStdVorschlaege().map(s => `<option value="${escAttr(s)}">`).join('')}</datalist>
      <button type="submit" class="btn">Speichern</button>
      <button type="button" class="btn secondary" onclick="katStdBearbeiten(null)">Abbrechen</button>
    </form>`;
}

function renderKatStandorte(){
  const gruppen = {};
  getAllTrees().forEach(t => { const s = katStdName(t.standort_zeile); (gruppen[s] = gruppen[s] || []).push(t); });
  const namen = Object.keys(gruppen).sort((a, b) => (a !== '') - (b !== '') || a.localeCompare(b, 'de', {numeric: true}));
  const benannt = namen.filter(Boolean);
  const aehnlich = s => benannt.filter(x => x !== s
    && (_katStdSchl(x) === _katStdSchl(s) || _katStdSchl(x).startsWith(_katStdSchl(s)) || _katStdSchl(s).startsWith(_katStdSchl(x))));
  const mitFlaeche = (typeof FLAECHEN !== 'undefined' && FLAECHEN && typeof kartenObjekte === 'function')
    ? new Set(kartenObjekte().filter(o => o.geo).map(o => _katStdSchl(o.name))) : null;
  if(!mitFlaeche && typeof ladeLageDaten === 'function') ladeLageDaten().then(() => { if(_katArt === '__standorte') renderBaumTable(); });
  const e = _katStdEdit || {};
  const gruppeHtml = s => {
    const baeume = gruppen[s].slice().sort((a, b) => String(a.id).localeCompare(String(b.id), 'de', {numeric: true}));
    const hinweise = [
      s && baeume.length === 1 ? 'nur 1 Baum – Tippfehler?' : '',
      s && aehnlich(s).length ? `ähnlich: ${aehnlich(s).join(', ')}` : ''
    ].filter(Boolean).map(h => `<span class="kat-std-warn">${escHtml(h)}</span>`);
    if(s && mitFlaeche && mitFlaeche.has(_katStdSchl(s))) hinweise.push('<span>Fläche auf der Karte</span>');
    /* lange Gruppen erst 10 Bäume */
    const alle = _katStdAlle.has(s) || baeume.length <= 10;
    const zeigen = alle ? baeume : baeume.slice(0, 10);
    const kopf = e.art === 'gruppe' && e.key === s ? katStdFormular(s)
      : `<div class="kat-sorte-kopf"><span>${s ? escHtml(s) : '<i>Ohne Standortname</i>'}</span><span>${baeume.length}</span></div>`;
    return `<div class="kat-sorte">
        ${kopf}
        ${hinweise.length ? `<div class="kat-std-hinweis">${hinweise.join(' · ')}</div>` : ''}
        ${zeigen.map(t => e.art === 'baum' && e.key === t.id
          ? `<div class="kat-std-baum"><span class="kat-id">${escHtml(t.id)}</span> ${escHtml(t.sorte || '')}${katStdFormular(s)}</div>`
          : `<div class="kat-zeile">
              <button type="button" class="kat-baum" onclick="openBaumModal('${escAttr(t.id)}')">
                <span class="kat-id">${escHtml(t.id)}</span><span class="kat-baum-text">${[t.sorte, t.frucht].filter(Boolean).map(escHtml).join(' · ') || '<i>keine Angaben</i>'}</span>
              </button>
              <button type="button" class="kat-nadel" title="Standort ändern" aria-label="Standort von ${escAttr(t.id)} ändern" onclick="katStdBearbeiten('baum', '${escAttr(t.id)}')">${SVG_STIFT}</button>
            </div>`).join('')}
        ${alle ? '' : `<button type="button" class="ka-link" onclick="_katStdAlle.add('${escAttr(s)}');renderBaumTable()">Alle ${baeume.length} zeigen</button>`}
        ${e.art ? '' : `<button type="button" class="ka-link" onclick="katStdBearbeiten('gruppe', '${escAttr(s)}')">${s ? 'Alle umbenennen' : 'Allen einen Standort geben'}</button>`}
      </div>`;
  };
  return `<div class="kat-kopf">
      <button type="button" class="kat-zurueck" onclick="katArtWaehlen('')">${SVG_ZURUECK}<span>Alle Obstarten</span></button>
      <h2 class="kat-titel">Standorte prüfen</h2>
      <div class="kat-untertitel">${benannt.length} Standorte · ${getAllTrees().length} Bäume – Stift ändert einen Baum, „Alle umbenennen“ die ganze Gruppe</div>
    </div>
    <div class="kat-std-liste">${namen.map(gruppeHtml).join('')}</div>`;
}

function katStdBearbeiten(art, key){
  _katStdEdit = art ? {art, key} : null;
  renderBaumTable();
  const f = document.getElementById('kat-std-eingabe');
  if(f){ f.scrollIntoView({block: 'center'}); f.focus(); }
}
function katStdSpeichern(){
  const e = _katStdEdit;
  const f = document.getElementById('kat-std-eingabe');
  if(!e || !f || !isEditMode()) return;
  const neu = katStdName(f.value);
  const ids = e.art === 'baum' ? [e.key] : getAllTrees().filter(t => katStdName(t.standort_zeile) === e.key).map(t => t.id);
  if(!state.baumEdits) state.baumEdits = {};
  const vorher = {};
  let n = 0;
  ids.forEach(id => {
    const t = getTree(id);
    if(!t || katStdName(t.standort_zeile) === neu) return;
    const k = katBaumEditSchluessel(id);
    vorher[k] = state.baumEdits[k] ? Object.assign({}, state.baumEdits[k]) : null;
    state.baumEdits[k] = Object.assign({}, state.baumEdits[k] || {}, {standort_zeile: neu});
    n++;
  });
  _katStdEdit = null;
  if(n){
    saveState();
    setUndo('baumEdits', {vorher}, `${n} ${n === 1 ? 'Baum' : 'Bäume'} geändert — `);
  }
  renderBaumTable();
}

function renderBaumTable(){
  const tbody = document.getElementById('baum-tbody');
  const inhalt = document.getElementById('kat-inhalt');
  const tabelle = document.getElementById('kat-tabelle');
  if(!tbody || !inhalt) return;
  const feld = document.getElementById('baum-search');
  const q = feld ? feld.value.trim() : '';
  const alle = getAllTrees();
  /* Wuchs-Auswahl nur, wenn es mehr als eine Wuchsform gibt */
  const formen = [...new Set(alle.map(t => obstartGruppe(t.frucht).wuchs))];
  const wuchsBox = document.getElementById('kat-wuchs');
  if(wuchsBox){
    if(formen.length < 2){ wuchsBox.hidden = true; _katWuchs = ''; }
    else {
      wuchsBox.hidden = false;
      wuchsBox.innerHTML = [['', 'Alle']].concat(Object.keys(OBST_WUCHS).filter(w => formen.includes(w)).map(w => [w, OBST_WUCHS[w]]))
        .map(([w, l]) => `<button type="button" class="${_katWuchs === w ? 'aktiv' : ''}" onclick="katWuchsWaehlen('${w}')">${l}</button>`).join('');
    }
  }
  const reset = document.getElementById('kat-suche-leeren');
  if(reset) reset.hidden = !q;
  if(_katArt === '__frei' && !q){
    inhalt.innerHTML = renderKatFreiePlaetze();
    if(tabelle) tabelle.hidden = true;
    tbody.innerHTML = '';
    return;
  }
  if(_katArt === '__aufgaben' && !q){
    inhalt.innerHTML = renderAufgabenHelfer();
    if(tabelle) tabelle.hidden = true;
    tbody.innerHTML = '';
    return;
  }
  if(_katArt === '__eingang' && !q){
    inhalt.innerHTML = renderEingang();
    if(tabelle) tabelle.hidden = true;
    tbody.innerHTML = '';
    return;
  }
  if(_katArt === '__standorte' && !q){
    inhalt.innerHTML = renderKatStandorte();
    if(tabelle) tabelle.hidden = true;
    tbody.innerHTML = '';
    return;
  }
  const rows = getFilteredBaumRows();
  const uebersicht = !q && !_katArt;
  if(uebersicht){
    const sicht = _katWuchs ? alle.filter(t => obstartGruppe(t.frucht).wuchs === _katWuchs) : alle;
    inhalt.innerHTML = renderKatUebersicht(sicht);
  } else {
    const titel = q ? `Suche „${q}“` : _katArt === '__ohne' ? 'Ohne Standort' : _katArt;
    const sorten = new Set(rows.map(t => t.sorte).filter(Boolean)).size;
    const unter = `${rows.length} ${rows.length === 1 ? 'Baum' : 'Bäume'}${q ? '' : ` · ${sorten} ${sorten === 1 ? 'Sorte' : 'Sorten'}`}${_katArt === '__ohne' ? ' – mit der Stecknadel im Lageplan eintragen' : ''}`;
    inhalt.innerHTML = renderKatListe(rows, titel, unter);
  }
  if(tabelle) tabelle.hidden = uebersicht;
  /* Breite Tabelle (am Rechner sichtbar, siehe CSS) */
  tbody.innerHTML = '';
  updateSortHeaders();
  if(uebersicht) return;
  if(rows.length===0){
    tbody.innerHTML = `<tr><td colspan="5" class="empty">Keine Treffer.</td></tr>`;
    return;
  }
  const setzen = _katArt === '__ohne' && isEditMode();
  rows.forEach(t=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><b>${t.id_placeholder? '<span style="color:var(--muted);font-weight:400;font-style:italic;">noch offen</span>' : escHtml(t.id)}</b></td><td>${escHtml(t.sorte)||'–'}</td>
      <td><span class="pill ${(t.frucht||'sonstige').toLowerCase()}">${escHtml(t.frucht)||'–'}</span></td>
      <td>${escHtml(t.pflueckzeitpunkt||t.pflueck_reifezeit||'–')}</td>
      <td>${setzen ? `<span class="kat-td-setzen">${escHtml(t.standort_zeile||'–')}${katNadelKnopf(t.id, true)}</span>` : escHtml(t.standort_zeile||'–')}</td>`;
    tr.addEventListener('click', ()=>openBaumModal(t.id));
    tbody.appendChild(tr);
  });
}
(function(){
  const feld = document.getElementById('baum-search');
  if(feld) feld.addEventListener('input', debounce(renderBaumTable, 200));
  const leeren = document.getElementById('kat-suche-leeren');
  if(leeren) leeren.addEventListener('click', ()=>{ feld.value = ''; renderBaumTable(); feld.focus(); });
})();

/* ---------- Export / Import / Reset ---------- */
function neuePdfKarte(){
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 18;
  const colW = (W - 2*M - 10) / 2;
  const k = { doc, W, H, M, colW, y: 22 };

  k.ensure = function(h){ if(k.y + h > H - 15){ doc.addPage(); k.y = 20; } };

  k.kopf = function(titel, rechts, hinweis, hinweisFarbe){
    doc.setFont('times','bold'); doc.setFontSize(19); doc.setTextColor(62,43,34);
    doc.text(titel, M, k.y);
    if(rechts){
      doc.setFont('helvetica','normal'); doc.setFontSize(10); doc.setTextColor(122,113,104);
      doc.text(rechts, W - M, k.y, {align:'right'});
    }
    k.y += 3;
    if(hinweis){
      doc.setFont('helvetica','normal'); doc.setFontSize(8);
      doc.setTextColor(hinweisFarbe[0], hinweisFarbe[1], hinweisFarbe[2]);
      doc.text(hinweis, M, k.y+3); k.y += 5;
    }
    doc.setDrawColor(217,180,88); doc.setLineWidth(0.4);
    doc.line(M, k.y+1, W - M, k.y+1);
    k.y += 9;
  };

  k.feldPaar = function(l1, v1, l2, v2){
    v1 = v1? String(v1) : ''; v2 = v2? String(v2) : '';
    if(!v1 && !v2) return;
    doc.setFontSize(9.5);
    const lines1 = v1? doc.splitTextToSize(v1, colW) : [];
    const lines2 = v2? doc.splitTextToSize(v2, colW) : [];
    const h = 4 + Math.max(lines1.length, lines2.length)*4.3 + 3;
    k.ensure(h);
    const x2 = M + colW + 10;
    doc.setFontSize(7.5); doc.setFont('helvetica','bold'); doc.setTextColor(122,113,104);
    if(v1) doc.text(l1.toUpperCase(), M, k.y);
    if(v2) doc.text(l2.toUpperCase(), x2, k.y);
    doc.setFontSize(9.5); doc.setFont('helvetica','normal'); doc.setTextColor(42,35,29);
    if(v1) doc.text(lines1, M, k.y+4);
    if(v2) doc.text(lines2, x2, k.y+4);
    k.y += h;
  };

  k.feldDrei = function(l1, v1, l2, v2, l3, v3){
    v1 = v1? String(v1) : ''; v2 = v2? String(v2) : ''; v3 = v3? String(v3) : '';
    if(!v1 && !v2 && !v3) return;
    const cw3 = (W - 2*M - 20) / 3;
    doc.setFontSize(9.5);
    const lines1 = v1? doc.splitTextToSize(v1, cw3) : [];
    const lines2 = v2? doc.splitTextToSize(v2, cw3) : [];
    const lines3 = v3? doc.splitTextToSize(v3, cw3) : [];
    const h = 4 + Math.max(lines1.length, lines2.length, lines3.length)*4.3 + 3;
    k.ensure(h);
    const x2 = M + cw3 + 10;
    const x3 = M + 2*(cw3 + 10);
    doc.setFontSize(7.5); doc.setFont('helvetica','bold'); doc.setTextColor(122,113,104);
    if(v1) doc.text(l1.toUpperCase(), M, k.y);
    if(v2) doc.text(l2.toUpperCase(), x2, k.y);
    if(v3) doc.text(l3.toUpperCase(), x3, k.y);
    doc.setFontSize(9.5); doc.setFont('helvetica','normal'); doc.setTextColor(42,35,29);
    if(v1) doc.text(lines1, M, k.y+4);
    if(v2) doc.text(lines2, x2, k.y+4);
    if(v3) doc.text(lines3, x3, k.y+4);
    k.y += h;
  };

  k.abschnitt = function(titel){
    k.ensure(16);
    k.y += 4;
    doc.setFont('helvetica','bold'); doc.setFontSize(9); doc.setTextColor(46,63,42);
    doc.text(titel.toUpperCase(), M, k.y);
    doc.setDrawColor(217,180,88); doc.setLineWidth(0.3);
    doc.line(M, k.y+1.5, W - M, k.y+1.5);
    k.y += 7;
  };

  k.absatz = function(txt, punkt){
    if(!txt) return;
    doc.setFont('helvetica','normal'); doc.setFontSize(9.5); doc.setTextColor(42,35,29);
    const lines = doc.splitTextToSize((punkt? '• ' : '')+String(txt), W - 2*M);
    lines.forEach(ln=>{ k.ensure(5); doc.text(ln, M, k.y); k.y += 4.5; });
    if(!punkt) k.y += 2;
  };

  return k;
}

function exportBaumKartePDF(id){
  if(!window.jspdf){ alert('PDF-Bibliothek konnte nicht geladen werden – Internetverbindung nötig.'); return; }
  const t = getTree(id);
  if(!t) return;
  const sorteInfo = getSorte(t.sorte);
  const merged = mitSorte(sorteInfo, t);
  const k = neuePdfKarte();
  const {doc} = k;
  const feldPaar = k.feldPaar, feldDrei = k.feldDrei, abschnitt = k.abschnitt, absatz = k.absatz;

  let hinweis = null, hinweisFarbe = null;
  if(state.verifiziert[t.sorte]){ hinweis = 'Verifiziert am '+state.verifiziert[t.sorte]; hinweisFarbe = [46,63,42]; }
  else if(sorteInfo && sorteInfo.recherchiert){ hinweis = 'Sortenangaben web-recherchiert – bitte prüfen'; hinweisFarbe = [138,90,0]; }
  k.kopf(t.sorte || 'Unbekannte Sorte', t.id_placeholder? 'ID noch offen' : 'ID '+t.id, hinweis, hinweisFarbe);

  const mittel = t.sorte ? calcPfluckMittel(t.sorte) : null;
  const mittelText = mittel ? ' → '+mittel.wert+' ('+mittel.anzahl+' Ernten, '+mittel.jahre.join(', ')+')' : '';
  const pflBeschreibung = merged.pflueckzeitpunkt||merged.pflueck_reifezeit||'';

  feldDrei('Obstart', t.frucht, 'Pflückreife lt. Beschreibung', pflBeschreibung, 'Pflückreife ermittelt', mittelText||'–');
  feldPaar('Verwendung', (merged.verwendung||[]).join(', ')||'–', 'Genussreife', formatGenuss(merged.genuss_von,merged.genuss_bis,merged.genussreife,merged.genuss));
  feldDrei('Gepflanzt', t.ausgepflanzt, 'Veredelt', t.veredelt, 'Unterlage', t.unterlage);
  feldPaar('Ertrag', merged.ertrag, 'Befruchtungspartner', merged.befruchtungspartner);
  feldPaar('Erstmals tragend', t.erstmals_tragend, 'Lagerfähigkeit', merged.lagerfaehig);
  feldPaar('Herkunft', merged.herkunft_jahr||merged.herkunft, '', '');

  if(merged.geschmack){ abschnitt('Geschmack'); absatz(merged.geschmack); }
  if(merged.eignung){ abschnitt('Eignung'); absatz(merged.eignung); }
  if(merged.frucht_beschreibung){ abschnitt('Frucht'); absatz(merged.frucht_beschreibung); }
  if(merged.eigenschaften || merged.standort_anspruch){
    abschnitt('Eigenschaften / Standortansprüche');
    absatz(((merged.eigenschaften||'')+' '+(merged.standort_anspruch||'')).trim());
  }
  if(merged.frucht){
    abschnitt('Begleitpflanzungen & Gilden');
    const g=getGuildRecommendations(merged.frucht);
    const cats=[{key:'naehrstoff',label:'Naehrstoff-Akkumulatoren'},{key:'boden',label:'Bodenverbesserer'},{key:'schaedling',label:'Schaedlingsabwehr'},{key:'bestaeuber',label:'Bestaeuber-Anziehung'}];
    cats.forEach(c=>{ const items=g[c.key]; if(items&&items.length) absatz(c.label+': '+items.join(', ')); });
    if(g.warnung&&g.warnung.length) absatz(g.warnung.join(' '));
  }

  abschnitt('Lageplan');
  absatz(state.positions[id] ? 'Position im Lageplan gesetzt.' : (state.satPositions||{})[id] ? 'Position im Satellit gesetzt.' : 'Noch keine Position gesetzt.');

  const sukz = (state.sukzession[id]||[]).slice().sort((a,b)=>b.jahr-a.jahr);
  if(sukz.length){
    abschnitt('Beobachtungen');
    sukz.forEach(it=> absatz(`${it.jahr} — ${it.text}`, true));
    k.y += 2;
  }
  const ernten = (state.ernten[id]||[]).slice().sort((a,b)=> (b.datum||'').localeCompare(a.datum||''));
  if(ernten.length){
    abschnitt('Ernte-Dokumentation');
    ernten.forEach(it=> absatz(`${it.datum||'–'} — ${it.menge||''}${it.bemerkung? ' ('+it.bemerkung+')':''}`, true));
  }

  const safeSorte = (t.sorte||'Baum').replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g,'_').replace(/^_+|_+$/g,'');
  doc.save(`Baumkarte_${t.id_placeholder? 'neu' : t.id}_${safeSorte}.pdf`);
}

function exportSortenKartePDF(sorteName){
  if(!window.jspdf){ alert('PDF-Bibliothek konnte nicht geladen werden – Internetverbindung nötig.'); return; }
  const s = getSorte(sorteName);
  if(!s) return;
  const k = neuePdfKarte();
  const {doc} = k;
  const feldPaar = k.feldPaar, abschnitt = k.abschnitt, absatz = k.absatz;

  let hinweis = null, hinweisFarbe = null;
  if(state.verifiziert[s.sorte]){ hinweis = 'Verifiziert am '+state.verifiziert[s.sorte]; hinweisFarbe = [46,63,42]; }
  else if(s.recherchiert){ hinweis = 'Web-recherchiert – bitte prüfen'; hinweisFarbe = [138,90,0]; }
  k.kopf(s.sorte, null, hinweis, hinweisFarbe);

  const mittel = calcPfluckMittel(s.sorte);
  const mittelText = mittel ? ' → '+mittel.wert+' ('+mittel.anzahl+' Ernten, '+mittel.jahre.join(', ')+')' : '';

  feldPaar('Obstart', s.frucht, 'Pflückreife', s.pflueckzeitpunkt||s.pflueck_reifezeit);
  if(mittelText){ feldPaar('Pflückreife ermittelt', mittel.wert+' ('+mittel.anzahl+' Ernten, '+mittel.jahre.join(', ')+')', '', ''); }
  feldPaar('Verwendung', (s.verwendung||[]).join(', '), 'Genussreife', formatGenuss(s.genuss_von,s.genuss_bis,s.genussreife,s.genuss));
  feldPaar('Pflanzjahr', s.ausgepflanzt, 'Ertrag', s.ertrag);
  feldPaar('Veredelungsjahr', s.veredelt, 'Unterlage', s.unterlage);
  feldPaar('Erstmals tragend', s.erstmals_tragend, 'Lagerfähigkeit', s.lagerfaehig);
  feldPaar('Befruchtungspartner', s.befruchtungspartner, 'Herkunft', s.herkunft_jahr||s.herkunft);
  feldPaar('Anzahl Bäume', (s.baum_ids||[]).length + ' (' + (s.baum_ids||[]).join(', ') + ')', 'Synonyme', s.synonyme);

  if(s.frucht_beschreibung){ abschnitt('Frucht'); absatz(s.frucht_beschreibung); }
  if(s.geschmack){ abschnitt('Geschmack'); absatz(s.geschmack); }
  if(s.eignung){ abschnitt('Eignung'); absatz(s.eignung); }
  if(s.eigenschaften || s.standort_anspruch){
    abschnitt('Eigenschaften / Standortansprüche');
    absatz(((s.eigenschaften||'')+' '+(s.standort_anspruch||'')).trim());
  }
  if(s.recherchiert && s.quelle){ abschnitt('Quelle(n)'); absatz(s.quelle); }

  const safeSorte = (s.sorte||'Sorte').replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g,'_').replace(/^_+|_+$/g,'');
  doc.save(`Sortenkarte_${safeSorte}.pdf`);
}

function exportSortenbeschreibungenPDF(){
  if(!window.jspdf){ alert('PDF-Bibliothek konnte nicht geladen werden – Internetverbindung nötig.'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const maxWidth = pageWidth - margin*2;
  let y = 20;
  const suche=(document.getElementById('sl-search').value||'').toLowerCase();
  const qVal=document.getElementById('sb-filter-quelle')?.value||'';
  const verwVal=document.getElementById('sb-filter-verwendung')?.value||'';
  const fruchtVal=(document.getElementById('sb-filter-frucht')?.value||'').toLowerCase();
  let pool=getAllSorten();
  if(qVal) pool=pool.filter(s=>s.quelle===qVal);
  if(fruchtVal) pool=pool.filter(s=>(s.frucht||'').toLowerCase()===fruchtVal);
  if(verwVal) pool=pool.filter(s=>(s.verwendung||[]).includes(verwVal));
  if(suche) pool=pool.filter(s=>s.name.toLowerCase().includes(suche)||(s.beschreibung||'').toLowerCase().includes(suche)||(s.tags||[]).some(t=>t.toLowerCase().includes(suche)));
  pool.sort((a,b)=>a.name.localeCompare(b.name,'de'));
  if(!pool.length){ alert('Keine Sorten zum Exportieren gefunden.'); return; }
  doc.setFontSize(16);
  doc.text('Hendlberghof – Sortenbeschreibungen', margin, y); y+=10;
  doc.setFontSize(9);
  doc.text(pool.length+' Sorten · '+new Date().toLocaleDateString('de-AT'), margin, y); y+=8;
  const ensureSpace = (needed)=>{
    if(y + needed > pageHeight - margin){ doc.addPage(); y = 20; }
  };
  const addParagraph = (label, text)=>{
    if(!text) return;
    ensureSpace(10);
    doc.setFont(undefined,'bold');
    doc.setFontSize(9);
    doc.text(label+':', margin, y); y+=5;
    doc.setFont(undefined,'normal');
    const lines = doc.splitTextToSize(text, maxWidth);
    lines.forEach(line=>{ ensureSpace(5); doc.text(line, margin, y); y+=5; });
    y+=2;
  };
  pool.forEach(s=>{
    ensureSpace(16);
    doc.setFont(undefined,'bold');
    doc.setFontSize(13);
    doc.text(s.name, margin, y); y+=6;
    doc.setFont(undefined,'normal');
    doc.setFontSize(9);
    const metaLine = s.frucht + ((s.verwendung&&s.verwendung.length)? ' · '+s.verwendung.join(', ') : '');
    doc.text(metaLine, margin, y); y+=6;
    addParagraph('Geschmack', s.geschmack);
    addParagraph('Eignung', s.eignung);
    addParagraph('Eigenschaften', s.eigenschaften);
    addParagraph('Frucht', s.beschreibung||s.frucht_beschreibung);
    y += 6;
  });
  doc.save(`Sortenbeschreibungen_${new Date().toISOString().slice(0,10)}.pdf`);
}

function exportLageplanPDF(){
  if(!window.jspdf){ alert('PDF-Bibliothek konnte nicht geladen werden – Internetverbindung nötig.'); return; }
  const img = document.getElementById('map-img');
  if(!img || !img.naturalWidth){ alert('Die Lagekarte ist noch nicht geladen.'); return; }
  const cw = 1600;
  const ch = Math.round(cw * img.naturalHeight / img.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, cw, ch);
  const farben = {apfel:'#dc2626', birne:'#22c55e', walnuss:'#b98e1a', zwetschke:'#6b21a8', kirsch:'#be185d', marille:'#f59e0b', quitte:'#84cc16', pflaume:'#7c3aed', sonne:'#f97316'};
  const r = cw * 0.008;
  Object.entries(state.positions).forEach(([id,pos])=>{
    const t = getTree(id);
    const farbe = t? (farben[(t.frucht||'').toLowerCase()]||'#B2543A') : '#B2543A';
    const px = pos.x/100*cw, py = pos.y/100*ch;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI*2);
    ctx.fillStyle = farbe; ctx.fill();
    ctx.lineWidth = r*0.3; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  });
  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 12;
  doc.setFont('times','bold'); doc.setFontSize(16); doc.setTextColor(62,43,34);
  doc.text('Hendlberghof – Lageplan', M, 16);
  doc.setDrawColor(217,180,88); doc.setLineWidth(0.4);
  doc.line(M, 19, W - M, 19);
  const availW = W - 2*M, availH = H - 23 - 16;
  let iw = availW, ih = iw * ch/cw;
  if(ih > availH){ ih = availH; iw = ih * cw/ch; }
  doc.addImage(dataUrl, 'JPEG', (W - iw)/2, 23, iw, ih);
  let ly = 23 + ih + 6;
  if(ly < H - 6){
    doc.setFont('helvetica','normal'); doc.setFontSize(8.5);
    const legende = [['Apfel',220,38,38],['Birne',34,197,94],['Walnuss',185,142,26]];
    let lx = M;
    legende.forEach(([name,rr,gg,bb])=>{
      doc.setFillColor(rr,gg,bb);
      doc.circle(lx+1.5, ly-1.2, 1.5, 'F');
      doc.setTextColor(42,35,29);
      doc.text(String(name), lx+5, ly);
      lx += 26;
    });
  }
  doc.save(`Lageplan_${new Date().toISOString().slice(0,10)}.pdf`);
}

/* Legacy removed - renderResults() is the canonical function */

/* ---------- Modal: Baum-Detail ---------- */
function fieldRow(label, val){
  if(val === undefined || val === null || val === '') return `<div class="field"><b>${label}</b>–</div>`;
  return `<div class="field"><b>${label}</b>${escHtml(String(val))}</div>`;
}
function fieldGrid(fields){
  const present = fields.filter(([_,v])=>v !== undefined && v !== null && v !== '');
  if(!present.length) return '';
  const cols = present.length >= 3 ? 3 : present.length >= 2 ? 2 : 1;
  const cells = present.map(([l,v])=>`<div class="field"><b>${l}</b>${escHtml(String(v))}</div>`).join('');
  return `<div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:0;border:1px solid var(--rand);border-radius:10px;overflow:hidden;margin-bottom:8px;">${cells}</div>`;
}

function archeNoahLink(obj){
  const pdf = obj && (obj.arche_pdf || obj.pdf);
  if(!pdf) return '';
  const sorte = escAttr(obj.sorte||obj.name||'');
  return `<button type="button" class="arche-link" onclick="openArcheViewer('${escAttr(pdf)}','${sorte}')" title="Arche-Noah-Sortenblatt (PDF) anzeigen">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="margin-right:6px;">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
    Sortenblatt: Arche Noah</button>`;
}

function openArcheViewer(url, sorte){
  document.getElementById('pdf-title').textContent = (sorte? sorte+' · ' : '') + 'Sortenblatt Arche Noah';
  const dl = document.getElementById('pdf-download');
  dl.href = url;
  const stem = (sorte||'Sortenblatt').replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g,'_').replace(/^_+|_+$/g,'');
  dl.setAttribute('download', 'Arche-Noah_'+stem+'.pdf');
  document.getElementById('pdf-overlay').classList.add('open');
  const container = document.getElementById('pdf-frame');
  container.innerHTML = '<p style="text-align:center;padding:2rem;color:#7a7a7a;">Lade Vorschau …</p>';
  if(typeof pdfjsLib!=='undefined'){
    pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    pdfjsLib.getDocument(url).promise.then(function(pdf){
      container.innerHTML='';
      var renderPage=function(pageNum){
        pdf.getPage(pageNum).then(function(page){
          var scale=(container.clientWidth-20)/page.getViewport({scale:1}).width;
          var viewport=page.getViewport({scale:scale});
          var canvas=document.createElement('canvas');
          canvas.width=viewport.width;canvas.height=viewport.height;
          canvas.style.display='block';canvas.style.margin='10px auto';
          container.appendChild(canvas);
          page.render({canvasContext:canvas.getContext('2d'),viewport:viewport});
        });
      };
      for(var i=1;i<=pdf.numPages;i++) renderPage(i);
    }).catch(function(){
      container.innerHTML='<p style="text-align:center;padding:2rem;">Vorschau nicht verfügbar. <a href="'+url+'" target="_blank" rel="noopener">PDF öffnen</a></p>';
    });
  } else {
    container.innerHTML='<iframe src="'+url+'" style="width:100%;height:100%;border:none;"></iframe>';
  }
}
function closeArcheViewer(){
  document.getElementById('pdf-overlay').classList.remove('open');
  document.getElementById('pdf-frame').innerHTML='';
}

const VERWENDUNG_OPTIONEN = ['Tafelobst','Wirtschaftsobst','Saft/Most','Sonstiges'];

function getSorte(sorteName){
  const s = SORTEN_DATA.find(x=>x.sorte===sorteName);
  if(!s) return null;
  const edit = (state.sortenEdits && state.sortenEdits[sorteName]) || {};
  return Object.assign({}, s, edit);
}

/* ---------- Merklisten ----------
   Ersetzt den früheren Warenkorb, der als flache Liste im localStorage lag
   ('hendlberghof_cart') und deshalb nur auf einem Gerät existierte.

   Zwei Formen unter einem Dach:
     merklisten.eigen     { konfigurationen: [Baumkonfiguration], geaendert }
     merklisten[<qid>]    { positionen: [{sorte, unterlage, alter, preis, …}], geaendert }

   Getrennt nach Lieferant, weil jede Bestellung an einen anderen Empfänger geht —
   eine gemeinsame Liste müsste vor dem Absenden ohnehin wieder aufgeteilt werden.
   Die Eigenproduktion führt konfigurierte Bäume statt Positionen; der Konfigurator
   füllt `konfigurationen` später (S3), das Fach steht schon bereit.

   Liegt in `state` und wandert damit über Firestore auf alle Geräte: am Handy im
   Garten merken, am Rechner bestellen. Genau das konnte der alte Warenkorb nicht. */

const MERKLISTE_EIGEN = 'eigen';

/* ---------- Zwei getrennte Merklisten (A3) ----------
   Ein Besucher am Hof soll sich etwas merken können, ohne sich anzumelden.
   Läge seine Liste im geteilten `state`, hätte das zwei Folgen: Seine Einträge
   kämen nie an (Firestore nimmt ohne Anmeldung nichts entgegen) — und schlimmer,
   die Synchronisierung hätte ihm die Merkliste des Hofes ins Gerät gespielt.
   `applyRemoteState` führte `merklisten` bis dahin bedingungslos zusammen.

   Deshalb: Angemeldet schreibt in `state.merklisten` (geht auf alle Geräte und
   ins Backup), nicht angemeldet in einen eigenen localStorage-Schlüssel, der
   dieses Gerät nie verlässt. Die Listen bleiben getrennt; beim Anmelden wird
   nichts übernommen, sonst vermischte sich die Planung des Hofes mit dem, was
   ein Besucher an diesem Gerät angesehen hat. */
const MERK_GAST_KEY = 'hendlberghof_merkliste_gast';
let _gastMerklisten = null;

/* Die Merklisten des Hofes führt nur der Admin; Helfer haben wie Besucher ihren eigenen Topf am Gerät (v149). */
function merklistenTopf(){
  if(typeof isAdmin === 'function' && isAdmin()){
    if(!state.merklisten) state.merklisten = {};
    return state.merklisten;
  }
  if(_gastMerklisten === null){
    try { _gastMerklisten = JSON.parse(localStorage.getItem(MERK_GAST_KEY) || '{}'); }
    catch(e){ _gastMerklisten = {}; }
  }
  return _gastMerklisten;
}

function merkSpeichern(){
  if(typeof isAdmin === 'function' && isAdmin()){ saveState(); return; }
  try { localStorage.setItem(MERK_GAST_KEY, JSON.stringify(_gastMerklisten || {})); }
  catch(e){ /* Speicher voll oder gesperrt — die Liste bleibt für diese Sitzung */ }
}

/* Nach dem An- oder Abmelden zeigt die App den jeweils anderen Topf. */
function merklistenNeuLaden(){
  _gastMerklisten = null;
  if(typeof ladeMerklisten === 'function') ladeMerklisten();
}

function getMerkliste(qid){
  const topf = merklistenTopf();
  if(!topf[qid]){
    topf[qid] = (qid === MERKLISTE_EIGEN)
      ? { konfigurationen: [], geaendert: '' }
      : { positionen: [], geaendert: '' };
  }
  return topf[qid];
}

/* Flache Sicht über alle Lieferantenlisten — die Form, in der die vorhandene
   Bestelloberfläche arbeitet. `qid` wird je Eintrag mitgeführt. */
function merkPositionenFlach(){
  const raus = [];
  const m = merklistenTopf();
  Object.keys(m).forEach(qid=>{
    if(qid === MERKLISTE_EIGEN) return;
    ((m[qid] || {}).positionen || []).forEach(p => raus.push(Object.assign({}, p, {qid})));
  });
  return raus;
}

/* Gegenstück: schreibt die flache Liste zurück in die Fächer je Lieferant.
   Lieferantenlisten werden dabei neu aufgebaut, `eigen` bleibt unberührt. */
function schreibeMerklistenZurueck(positionen){
  const topf = merklistenTopf();
  Object.keys(topf).forEach(qid=>{
    if(qid !== MERKLISTE_EIGEN) delete topf[qid];
  });
  const jetzt = new Date().toISOString();
  (positionen || []).forEach(p=>{
    const qid = p.qid || 'unbekannt';
    const liste = getMerkliste(qid);
    const kopie = Object.assign({}, p);
    delete kopie.qid;                    /* steckt schon im Schlüssel */
    liste.positionen.push(kopie);
    liste.geaendert = jetzt;
  });
}

function merkAnzahl(){
  const eigen = (merklistenTopf()[MERKLISTE_EIGEN] || {}).konfigurationen || [];
  return merkPositionenFlach().length + eigen.length;
}

/* Einmalige Übernahme des alten Warenkorbs. Mehrfach aufrufbar: Positionen mit
   gleicher Sorte, Unterlage und Alter werden nicht doppelt angelegt — nötig, weil
   jedes Gerät seinen eigenen alten Warenkorb mitbringt.
   Der alte Schlüssel wird NICHT gelöscht, sondern umbenannt: Die neue Ablage geht
   in die Cloud, und wenn dabei etwas schiefginge, wäre der alte Stand sonst
   unwiederbringlich. Aufräumen kann man ihn später von Hand. */
function migriereAltenWarenkorb(){
  const ALT = 'hendlberghof_cart';
  let roh = null;
  try { roh = localStorage.getItem(ALT); } catch(e){ return 0; }
  if(!roh) return 0;

  let alt = null;
  try { alt = JSON.parse(roh); } catch(e){ alt = null; }

  let uebernommen = 0;
  if(Array.isArray(alt)){
    alt.forEach(e=>{
      if(!e || !e.sorte) return;
      const liste = getMerkliste(e.qid || 'unbekannt');
      const schonDa = liste.positionen.some(p =>
        p.sorte === e.sorte
        && (p.unterlage || '') === (e.unterlage || '')
        && (p.alter || '') === (e.alter || ''));
      if(schonDa) return;
      liste.positionen.push({
        sorte: e.sorte, quelle: e.quelle || '', email: e.email || '',
        unterlage: e.unterlage || '', alter: e.alter || '',
        preis: e.preis, mwst_satz: e.mwst_satz || 13, menge: e.menge || 1
      });
      liste.geaendert = new Date().toISOString();
      uebernommen++;
    });
  }
  try {
    localStorage.setItem(`${ALT}_migriert_${new Date().toISOString().slice(0,10)}`, roh);
    localStorage.removeItem(ALT);
  }catch(e){ /* Speicher voll oder gesperrt — die Übernahme selbst steht schon */ }
  if(uebernommen) merkSpeichern();
  return uebernommen;
}

/* ---------- Bestellbarkeit einer Sorte ----------
   Liefert genau einen Zustand, damit die Arche-Noah-Regel und die Sortenschutz-
   Sperre an einer Stelle stehen statt verstreut in den Karten-Renderern.

   Zustände (Abschnitt 4 des Plans):
     nur_beratung      Arche-Noah-Sorte — grundsätzlich nicht käuflich
     eigenproduktion   selbst veredelbar, Vorbestellung möglich
     fremdlieferant    bei einer aktiven Preisquelle gelistet
     gesperrt          Sortenschutz, und kein anderer Weg vorhanden
     nicht_verfuegbar  sonst — mit Angabe des Grundes

   Zwei Feinheiten, die man leicht falsch macht:

   1. Der Sortenschutz sperrt NUR die Eigenveredelung. Eine Baumschule hat ihre
      Lizenzen; ist die Sorte dort gelistet, gilt fremdlieferant, nicht gesperrt.
      So steht es in Abschnitt 8, Maßnahme 3.
   2. Beide Kaufwege können gleichzeitig gelten. Deshalb liefert die Funktion
      neben `zustand` auch `eigenproduktion` und `lieferanten` — die Oberfläche
      kann daraus eine Auswahl bauen. `zustand` nennt nur den vorrangigen Weg.

   `vermehrung` gilt als 'unklar', solange nichts Belastbares hinterlegt ist, und
   sperrt dann die Eigenveredelung. Bewusst so: lieber eine Sorte zu wenig
   anbieten als eine zu viel. Geklärt wird das ausschließlich über CPVO Variety
   Finder und AGES — die Triage in Abschnitt 8 ist Vorarbeit, keine Rechtsauskunft.

   `als_reiser_verfuegbar` ist dagegen betrieblich, nicht rechtlich gemeint: Ist
   der Musterbaum zu jung oder krank, wird das Feld auf false gesetzt. Fehlt es,
   gilt es als erfüllt — die vorsichtige Sperre leistet bereits `vermehrung`, und
   zwei Sperren mit demselben Standard würden nur verschleiern, welche greift. */

const VERMEHRUNG_FREI = 'frei';
const VERMEHRUNG_GESCHUETZT = 'geschuetzt';
const VERMEHRUNG_UNKLAR = 'unklar';

function getVermehrung(sorteName){
  const s = getSorte(sorteName);
  const wert = String((s && s.vermehrung) || '').trim().toLowerCase();
  return (wert === VERMEHRUNG_FREI || wert === VERMEHRUNG_GESCHUETZT)
    ? wert : VERMEHRUNG_UNKLAR;
}

/* Aktive Preisquellen, die diese Sorte führen. Fehlendes `aktiv` gilt als aktiv,
   damit bestehende Quellen ohne das Feld weiter funktionieren.

   Der Abgleich ist bewusst unscharf. Preislisten kommen von Baumschulen und
   führen Kurzformen: „Peasgood" gegen „Peasgoods Sondergleichen" im Katalog.
   Ein exakter Vergleich fände solche Einträge nicht — genau das war beim ersten
   Bau dieser Funktion der Fall und blieb unbemerkt, weil derselbe Eintrag über
   den älteren, unscharfen Weg sehr wohl angezeigt wurde. */
function _sortenSchluessel(s){
  return String(s || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
}

function getFremdlieferanten(sorteName){
  const gesucht = _sortenSchluessel(sorteName);
  if(!gesucht) return [];
  const listen = (typeof state !== 'undefined' && state && state.preislisten) || {};
  const treffer = [];
  Object.keys(listen).forEach(qid=>{
    const q = listen[qid] || {};
    if(q.aktiv === false) return;
    (q.preise || []).forEach(p=>{
      if(!p.sorte) return;
      const ps = _sortenSchluessel(p.sorte);
      const passt = ps === gesucht || ps.includes(gesucht) || gesucht.includes(ps)
                    || (typeof levenshtein === 'function' && levenshtein(ps, gesucht) <= 2);
      if(passt){
        treffer.push({
          qid, name: q.name || qid, email: q.email || '', eintrag: p,
          preis: p.preis, unterlage: p.unterlage || '', alter: p.alter || '',
          vorbestellbar: !!p.vorbestellbar, mwst_satz: p.mwst_satz || 13,
          quelle: q.name || qid
        });
      }
    });
  });
  return treffer;
}

function getBestellbarkeit(sorteName, info){
  const name = String(sorteName || '').trim();
  const katalog = getSorte(name);
  /* Ohne Angabe abgeleitet: Was im Katalog steht, wächst am Hof; sonst zählt, ob
     die Sorte im Arche-Noah-Bestand geführt wird. Ein unbekannter Name darf NICHT
     als Arche-Noah-Sorte durchgehen — „nicht gefunden" ist etwas anderes als
     „nur zur Beratung", und die falsche Auskunft wäre die beruhigendere. */
  const quelle = (info && info.quelle)
    || (katalog ? 'hof'
        : (typeof AN_SORTEN !== 'undefined' && AN_SORTEN.some(a=>a.name===name)) ? 'arche'
        : 'unbekannt');
  const frucht = (info && info.frucht) || (katalog && katalog.frucht) || '';
  const vermehrung = getVermehrung(name);

  const erg = {
    sorte: name, quelle, frucht, vermehrung,
    hinweis: (katalog && katalog.vermehrung_hinweis) || '',
    sortenschutz: vermehrung === VERMEHRUNG_GESCHUETZT,
    eigenproduktion: false,
    lieferanten: [],
    zustand: 'nicht_verfuegbar',
    grund: ''
  };

  /* 0. Name führt nirgendwohin — eigener Zustand, damit ein Tippfehler in einer
        Preisliste sichtbar wird, statt als harmlose Beratungssorte zu erscheinen. */
  if(quelle === 'unbekannt'){
    erg.zustand = 'nicht_verfuegbar';
    erg.grund = name ? `Sorte „${name}“ ist weder im Katalog noch bei Arche Noah hinterlegt.`
                     : 'Keine Sorte angegeben.';
    return erg;
  }

  /* 1. Arche Noah steht vor allem anderen — nie käuflich, reine Beratung. */
  if(quelle === 'arche'){
    erg.zustand = 'nur_beratung';
    erg.grund = 'Arche-Noah-Sorte — nur zur Beratung, nicht im Verkauf.';
    return erg;
  }

  /* Betriebsmodus und Saisonpause wirken hier, an der einen Stelle — nicht in
     jedem Renderer. Merken bleibt in allen Fällen möglich; gesperrt wird nur
     der Kaufweg. */
  const betrieb = getBetrieb();

  erg.betriebsmodus = betrieb.modus;
  erg.shop_aktiv = betrieb.shop_aktiv;
  erg.lieferanten = betrieb.fremdliste ? getFremdlieferanten(name) : [];

  const regel = getObstartRegel(frucht);
  const reiserDa = katalog ? katalog.als_reiser_verfuegbar !== false : false;
  erg.eigenproduktion = betrieb.eigenproduktion
    && regel.veredelung && vermehrung === VERMEHRUNG_FREI && reiserDa;

  if(!betrieb.shop_aktiv){
    erg.eigenproduktion = false;
    erg.lieferanten = [];
    erg.zustand = 'pausiert';
    erg.grund = 'Derzeit nur Beratung — Bestellungen sind gerade nicht möglich.';
    return erg;
  }

  /* 2. Eigenveredelung hat Vorrang — das ist das Kernprodukt. */
  if(erg.eigenproduktion){
    erg.zustand = 'eigenproduktion';
    erg.grund = 'Vorbestellung — wird auf Wunsch veredelt.';
    return erg;
  }

  /* 3. Sonst über eine Preisquelle. Gilt auch bei Sortenschutz: Die Baumschule
        hat ihre Lizenzen, gesperrt ist nur die eigene Vermehrung. */
  if(erg.lieferanten.length){
    erg.zustand = 'fremdlieferant';
    erg.grund = erg.lieferanten.length === 1
      ? `Lieferbar über ${erg.lieferanten[0].name}.`
      : `Lieferbar über ${erg.lieferanten.length} Quellen.`;
    return erg;
  }

  /* 4. Sortenschutz ohne anderen Weg. */
  if(erg.sortenschutz){
    erg.zustand = 'gesperrt';
    erg.grund = 'Sortenschutz — eigene Vermehrung nicht zulässig.';
    return erg;
  }

  /* 5. Sonst: Grund benennen, statt nur „nicht verfügbar" zu zeigen. */
  if(!frucht) erg.grund = 'Obstart nicht hinterlegt.';
  else if(!betrieb.eigenproduktion)
    erg.grund = 'Eigene Veredelung wird in diesem Betrieb nicht angeboten.';
  else if(!regel.veredelung)
    erg.grund = regel.bekannt
      ? `Für ${frucht} wird derzeit keine Veredelung angeboten.`
      : `Obstart ${frucht} ist nicht hinterlegt — bitte in den Obstart-Regeln ergänzen.`;
  else if(vermehrung === VERMEHRUNG_UNKLAR)
    erg.grund = 'Vermehrungsrecht noch nicht geklärt — bis dahin gesperrt.';
  else if(!reiserDa) erg.grund = 'Derzeit kein Reiserholz verfügbar.';
  else erg.grund = 'Derzeit nicht verfügbar.';
  return erg;
}

/* ---------- Kaufblock — eine Stelle für alle Karten ----------
   Bisher lag der Preisblock zweimal wortgleich im Sortenberater, in Sorten- und
   Baum-Modal fehlte er ganz. Jede Regeländerung hätte an mehreren Stellen
   nachgezogen werden müssen — genau so entstehen Abweichungen wie die eben
   behobene doppelte Preiszuordnung.

   Verwendet in vier Karten: Sortenübersicht, Berater-Empfehlung, Sorten-Modal,
   Baum-Modal. Der Einstieg in den Konfigurator (S3) wird später hier eingehängt,
   dann an einer Stelle statt an vier.

   kontext: { quelle, frucht, kompakt } — kompakt kürzt für die schmalen
   Berater-Karten. */
function renderShopBlock(sorteName, kontext){
  const k = kontext || {};
  const b = getBestellbarkeit(sorteName, k);
  const eng = !!k.kompakt;
  const sn = escAttr(sorteName);
  const rahmen = inhalt => `<div class="shop-block${eng ? ' eng' : ''}">${inhalt}</div>`;

  if(b.zustand === 'nur_beratung')
    return rahmen(`<span class="shop-hinweis">Nur zur Beratung — Arche-Noah-Sorten sind nicht käuflich.</span>`);

  /* Verkauf aus (v132, Volkmar 27.10.2026): nur Beratung – kein Preis, keine
     Merkliste. Wer bestellen möchte, findet im Baumfinder „Beratung anfragen“. */
  if(b.zustand === 'pausiert') return '';

  const teile = [];

  /* Eigenveredelung. Bis der Konfigurator steht (S3), wandert die Sorte als
     einfacher Wunsch in die Merkliste; S3 ersetzt das durch die Konfiguration. */
  if(b.eigenproduktion){
    /* Zwei Wege mit Absicht: „Zur Liste hinzufügen" ist der schnelle Griff für
       den Besucher, der am Baum steht und sich etwas merken will. Wer den Baum
       gleich zusammenstellen möchte, kommt über den zweiten Knopf in den
       Konfigurator. Ein erzwungener Konfigurator am Wegesrand wäre Reibung an
       genau der Stelle, an der das Interesse entsteht. */
    const kannKonfigurieren = typeof konfiguratorOeffnen === 'function'
      && istMehrsortenfaehig(b.frucht);
    teile.push(
      `<div class="shop-zeile">
         <span class="shop-preis">Vorbestellung</span>
         <span class="shop-quelle">wird auf Wunsch veredelt</span>
         ${k.ohneMerken ? '' : `<button class="btn secondary shop-btn"
                 onclick="event.stopPropagation();merkEigenHinzu('${sn}')">Zur Liste hinzufügen</button>`}
         ${kannKonfigurieren
           ? `<button class="btn secondary shop-btn"
                      onclick="event.stopPropagation();konfiguratorOeffnen('${sn}')">Baum zusammenstellen</button>`
           : ''}
       </div>`);
  }

  /* Fremdlieferanten — je Preiseintrag eine Zeile. */
  b.lieferanten.forEach(l=>{
    const zusatz = [l.unterlage, l.alter].filter(Boolean).join(' ');
    const preis = (typeof l.preis === 'number') ? eur(l.preis) : 'Preis auf Anfrage';
    const daten = escAttr(JSON.stringify({
      qid: l.qid, quelle: l.quelle, email: l.email, preis: l.preis,
      unterlage: l.unterlage, alter: l.alter, mwst_satz: l.mwst_satz
    }));
    teile.push(
      `<div class="shop-zeile">
         <span class="shop-preis">${preis}</span>
         <span class="shop-quelle">(${escHtml(l.name)}${zusatz ? ' ' + escHtml(zusatz) : ''})</span>
         <button class="btn secondary shop-btn"
                 onclick="event.stopPropagation();addToBestellliste('${sn}', JSON.parse(this.dataset.p))"
                 data-p="${daten}">Zur Liste hinzufügen</button>
         ${l.vorbestellbar ? '<span class="shop-hinweis">vorbestellbar</span>' : ''}
       </div>`);
  });

  if(teile.length) return rahmen(teile.join(''));

  /* Kein Kaufweg — Grund nennen statt nur auszugrauen. */
  const klasse = b.zustand === 'gesperrt' ? 'shop-gesperrt' : 'shop-hinweis';
  return rahmen(`<span class="${klasse}">${escHtml(b.grund)}</span>`);
}

/* Einfacher Merkeintrag für die Eigenproduktion. S3 ersetzt das durch eine
   vollständige Baumkonfiguration; das Feld `konfiguriert` unterscheidet beide. */
function merkEigenHinzu(sorteName){
  const liste = getMerkliste(MERKLISTE_EIGEN);
  if(liste.konfigurationen.some(k => k.sorte === sorteName && !k.konfiguriert)){
    showToast(`„${sorteName}" steht bereits auf der Liste.`, 'info');
    return;
  }
  const s = getSorte(sorteName);
  liste.konfigurationen.push({
    id: 'W' + Date.now().toString(36),
    sorte: sorteName,
    frucht: (s && s.frucht) || '',
    menge: 1,
    konfiguriert: false,          /* noch kein Baum zusammengestellt */
    angelegt: new Date().toISOString()
  });
  liste.geaendert = new Date().toISOString();
  merkSpeichern();
  updateCartBadge();
  showToast(`„${sorteName}" gemerkt – deine Merkliste findest du oben beim Personen-Symbol.`, 'success', 5000);
}

/* Menge und Entfernen für die Eigenproduktions-Merkliste. Adressiert wird über
   die stabile `id`, nicht über den Listenindex: Die Ansicht wird nach jeder
   Änderung neu aufgebaut, und ein Index hätte auf einen anderen Eintrag gezeigt,
   sobald zwischenzeitlich etwas wegfiel. */
function _merkEigenFinden(id){
  const liste = getMerkliste(MERKLISTE_EIGEN);
  const idx = liste.konfigurationen.findIndex(k => k.id === id);
  return { liste, idx };
}

function merkEigenMenge(id, menge){
  const { liste, idx } = _merkEigenFinden(id);
  if(idx < 0) return;
  const n = parseInt(menge, 10) || 0;
  if(n <= 0) liste.konfigurationen.splice(idx, 1);
  else liste.konfigurationen[idx].menge = n;
  liste.geaendert = new Date().toISOString();
  merkSpeichern();
  if(typeof renderBestellModalContent === 'function') renderBestellModalContent();
  updateCartBadge();
}

function merkEigenEntfernen(id){
  const { liste, idx } = _merkEigenFinden(id);
  if(idx < 0) return;
  liste.konfigurationen.splice(idx, 1);
  liste.geaendert = new Date().toISOString();
  merkSpeichern();
  if(typeof renderBestellModalContent === 'function') renderBestellModalContent();
  updateCartBadge();
}

/* ---------- Gelieferte Bäume ins Kataster übernehmen (S5) ----------
   Am Ende der Kette steht ein Baum, der real auf der Wiese steht. Die App kennt
   Sorte, Menge und Unterlage bereits — sie noch einmal abzutippen wäre die
   Sorte von Arbeit, die zu Tippfehlern und veralteten Katastern führt.

   Angelegt wird als Overlay (customTrees) mit NEU-Nummern. Standort und
   Position bleiben leer: Wo der Baum steht, weiß nur, wer ihn gepflanzt hat.
   Die IDs sollten anschließend auf die Hofsystematik umbenannt werden — siehe
   den Fall W20 in AGENTS.md. */
function katasterUebernahme(orderId){
  const o = (state.bestellungen || []).find(x => x.id === orderId);
  if(!o) return;

  /* Was ist zu pflanzen? Positionen und Konfigurationen zusammen. */
  const zuPflanzen = [];
  (o.items || []).forEach(p=>{
    for(let i = 0; i < (p.menge || 1); i++)
      zuPflanzen.push({ sorte:p.sorte, unterlage:p.unterlage || '' });
  });
  (o.konfigurationen || []).forEach(k=>{
    const sorten = k.konfiguriert ? (k.sorten || []).map(x => x.sorte) : [k.sorte];
    for(let i = 0; i < (k.menge || 1); i++)
      zuPflanzen.push({ sorte: sorten[0], unterlage: k.unterlage || '',
                        weitere: sorten.slice(1) });
  });
  if(!zuPflanzen.length){ showToast('Nichts zu übernehmen.','error'); return; }

  const beschreibung = zuPflanzen.map(x =>
    x.weitere && x.weitere.length ? `${x.sorte} (+${x.weitere.length})` : x.sorte).join(', ');
  if(!confirm(`${zuPflanzen.length} Baum/Bäume ins Kataster übernehmen?\n\n${beschreibung}\n\n`
    + 'Sie bekommen vorläufige IDs (NEU-…) ohne Standort. '
    + 'ID und Position bitte anschließend im Baumkataster vergeben.')) return;

  if(!state.customTrees) state.customTrees = [];
  const vergeben = new Set(getAllTrees().map(t => t.id)
    .concat(state.customTrees.map(c => c.id)));
  let n = 1;
  const naechsteId = () => {
    while(vergeben.has(`NEU-${n}`)) n++;
    vergeben.add(`NEU-${n}`);
    return `NEU-${n}`;
  };

  const heute = new Date().toISOString().slice(0, 10);
  zuPflanzen.forEach(x=>{
    const s = getSorte(x.sorte) || {};
    state.customTrees.push({
      id: naechsteId(),
      sorte: x.sorte,
      frucht: s.frucht || '',
      unterlage: x.unterlage,
      ausgepflanzt: heute,
      standort_zeile: '',
      position: null,
      /* Mehrsortenbaum: die weiteren Sorten stehen in der Bemerkung, bis das
         Kataster ein eigenes Feld dafür hat. Verschweigen wäre schlimmer. */
      eigenschaften: (x.weitere && x.weitere.length)
        ? `Mehrsortenbaum, zusätzlich veredelt: ${x.weitere.join(', ')}`
        : ''
    });
  });

  o.ins_kataster = new Date().toISOString();
  invalidateTreeCache();
  saveState();
  refreshFilterOptions();
  renderBaumTable();
  renderBestellhistorie();
  showToast(`${zuPflanzen.length} Baum/Bäume übernommen — bitte IDs und Standorte vergeben.`,
            'success', 5000);
}

/* ---------- Sortenrechte (A1) ----------
   Seit F4 entscheidet `vermehrung`, ob eine Sorte selbst veredelt werden darf.
   Bisher liess sich das Feld nur ausserhalb der App setzen.

   Wichtig: Aenderungen hier landen als Overlay, nicht im Katalog — die App kann
   data/sorten_data.json nicht schreiben. Der Weg zurueck ist
   tools/katalog_rueckweg.py; darauf weist die Karte hin, sonst driften Katalog
   und Cloud wieder auseinander. */
function setVermehrung(sorteName, wert){
  if(!state.sortenEdits) state.sortenEdits = {};
  if(!state.sortenEdits[sorteName]) state.sortenEdits[sorteName] = {};
  state.sortenEdits[sorteName].vermehrung = wert;
  saveState();
  renderSortenrechte();
  renderResults();
}

function renderSortenrechte(){
  const karte = document.getElementById('card-sortenrechte');
  const el = document.getElementById('sortenrechte-liste');
  if(!karte || !el) return;
  if(!isAdmin()){ karte.style.display = 'none'; return; }
  karte.style.display = '';

  const filter = (document.getElementById('sr-filter') || {}).value || '';
  const sorten = SORTEN_DATA.slice().sort((a, b) => a.sorte.localeCompare(b.sorte, 'de'));
  const zaehl = { frei:0, geschuetzt:0, unklar:0 };
  sorten.forEach(s => zaehl[getVermehrung(s.sorte)]++);

  const sichtbar = sorten.filter(s => !filter || getVermehrung(s.sorte) === filter);
  const offen = Object.keys(state.sortenEdits || {})
    .filter(n => (state.sortenEdits[n] || {}).vermehrung !== undefined).length;

  el.innerHTML = `
    <div class="pa-zeile">
      <label>Anzeigen</label>
      <select id="sr-filter" onchange="renderSortenrechte()">
        <option value=""${!filter ? ' selected' : ''}>alle (${sorten.length})</option>
        <option value="frei"${filter === 'frei' ? ' selected' : ''}>frei (${zaehl.frei})</option>
        <option value="geschuetzt"${filter === 'geschuetzt' ? ' selected' : ''}>geschützt (${zaehl.geschuetzt})</option>
        <option value="unklar"${filter === 'unklar' ? ' selected' : ''}>ungeklärt (${zaehl.unklar})</option>
      </select>
    </div>
    ${offen ? `<div class="pa-erklaerung" style="color:#7A5700;">
      ${offen} Änderung(en) liegen als Overlay über dem Katalog. Damit sie dauerhaft
      werden: <code>python3 tools/katalog_rueckweg.py --anwenden</code>, committen, dann
      in dieser Ansicht unten „Overlays aufräumen“.</div>` : ''}
    <div style="max-height:340px;overflow-y:auto;margin-top:4px;">
      <table class="pa-tabelle">
        <thead><tr><th>Sorte</th><th>Obstart</th><th>Vermehrung</th></tr></thead>
        <tbody>
          ${sichtbar.map(s=>{
            const v = getVermehrung(s.sorte);
            return `<tr>
              <td>${escHtml(s.sorte)}</td>
              <td style="color:var(--muted);">${escHtml(s.frucht || '')}</td>
              <td><select onchange="setVermehrung('${escAttr(s.sorte)}', this.value)">
                <option value="unklar"${v === 'unklar' ? ' selected' : ''}>ungeklärt — gesperrt</option>
                <option value="frei"${v === 'frei' ? ' selected' : ''}>frei</option>
                <option value="geschuetzt"${v === 'geschuetzt' ? ' selected' : ''}>geschützt</option>
              </select></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div class="pa-erklaerung">
      „Ungeklärt“ sperrt die Eigenveredelung — bewusst vorsichtig: lieber eine Sorte zu
      wenig anbieten als eine zu viel. Geklärt wird über CPVO Variety Finder und AGES;
      die Triage im Plan ist Vorarbeit, keine Rechtsauskunft.
    </div>`;
}

/* ---------- QR-Etiketten (A2) ----------
   Der Besucher steht vor dem Baum; der QR-Code bringt ihn auf dessen Karte.

   Die Adresse im Code ist auf Jahre in Metall oder Kunststoff gestanzt — ein
   Hosting-Wechsel danach macht jedes Etikett wertlos. Deshalb ist sie
   einstellbar und sollte auf die eigene Domain zeigen, nicht auf github.io.

   Grossschreibung ist Absicht: QR-Codes fassen im alphanumerischen Modus
   deutlich mehr Zeichen je Fläche als im Byte-Modus. Auf einem 25-mm-Etikett
   entscheidet das darüber, ob ein Handy bei schlechtem Licht noch liest.
   tiefenVerweisOeffnen() liest deshalb ohne Rücksicht auf Gross-/Kleinschreibung. */
function etikettBasisUrl(){
  const eigen = ((typeof state !== 'undefined' && state && state.betrieb) || {}).basis_url;
  if(eigen) return String(eigen).replace(/\/+$/, '');
  return (location.origin + location.pathname).replace(/\/index\.html$/i, '').replace(/\/+$/, '');
}

function _qrDatenUrl(text, px){
  if(typeof QRCode === 'undefined') return null;
  const halter = document.createElement('div');
  halter.style.cssText = 'position:absolute;left:-9999px;top:0;';
  document.body.appendChild(halter);
  try {
    /* Fehlerkorrektur Q (25 %): Etiketten im Freien bekommen Kratzer, Staub und
       Regenränder ab. Die Stufe kostet Fläche, aber M wäre draußen zu knapp. */
    new QRCode(halter, { text, width:px, height:px,
      correctLevel: QRCode.CorrectLevel.Q });
    const c = halter.querySelector('canvas');
    return c ? c.toDataURL('image/png') : null;
  } catch(e){ return null; }
  finally { halter.remove(); }
}

function renderEtikettenAdmin(){
  const karte = document.getElementById('card-etiketten');
  const el = document.getElementById('etiketten-admin');
  if(!karte || !el) return;
  if(!isAdmin()){ karte.style.display = 'none'; return; }
  karte.style.display = '';

  const arten = [...new Set(getAllTrees().flatMap(t => [t.frucht].concat(baumObstarten(t))).filter(Boolean))].sort();
  el.innerHTML = `
    <div class="pa-zeile">
      <label>Adresse im QR-Code</label>
      <input type="text" style="flex:1;min-width:240px;" value="${escAttr(etikettBasisUrl())}"
             onchange="_betriebSetzen('basis_url', this.value)">
    </div>
    <div class="pa-erklaerung">
      Steht Jahre lang auf dem Etikett — auf die eigene Domain zeigen lassen, nicht auf
      github.io. Ein Hosting-Wechsel danach macht jedes gedruckte Etikett wertlos.
    </div>
    <div class="pa-zeile">
      <label>Auswahl</label>
      <select id="etik-auswahl">
        <option value="">alle Bäume (${getAllTrees().length})</option>
        <option value="__platziert">nur im Lageplan verortete</option>
        ${arten.map(a => `<option value="${escAttr(a)}">nur ${escHtml(a)}</option>`).join('')}
      </select>
      <button class="btn secondary" onclick="etikettenPdf()">PDF erzeugen</button>
    </div>
    <div class="pa-erklaerung">
      24 Etiketten je A4-Seite. Zum Aufhängen bitte eine lose Schlaufe verwenden —
      ein fest gezogener Draht schnürt den Stamm im Lauf der Jahre ein.
    </div>`;
}

function etikettenPdf(){
  if(!window.jspdf){ showToast('PDF-Bibliothek nicht geladen — Internet nötig.','error'); return; }
  if(typeof QRCode === 'undefined'){ showToast('QR-Bibliothek nicht geladen — Internet nötig.','error'); return; }

  const wahl = (document.getElementById('etik-auswahl') || {}).value || '';
  let baeume = getAllTrees();
  if(wahl === '__platziert') baeume = baeume.filter(t => (state.positions || {})[t.id]);
  else if(wahl) baeume = baeume.filter(t => t.frucht === wahl || baumObstarten(t).includes(wahl));
  /* Mehrsortenbaum (v150): jeder Ast mit eigener Nummer bekommt sein Etikett;
     dessen QR-Code öffnet denselben Baum mit dieser Sorte. */
  const etiketten = [];
  baeume.forEach(t => baumSorten(t).forEach(x => {
    if(!x.haupt && !x.nr) return;
    if(wahl && wahl !== '__platziert' && x.frucht !== wahl && !(x.haupt && t.frucht === wahl)) return;
    etiketten.push({ id:x.haupt ? t.id : x.nr, sorte:x.sorte, frucht:x.frucht,
      zusatz:istMehrsortenbaum(t) ? `Mehrsortenbaum ${t.id}` : '' });
  }));
  baeume = etiketten.sort((a, b) => String(a.id).localeCompare(String(b.id), 'de', {numeric:true}));
  if(!baeume.length){ showToast('Keine Bäume in dieser Auswahl.','error'); return; }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'mm', format:'a4' });
  const basis = etikettBasisUrl();
  const spalten = 3, zeilen = 8;
  const breite = 63, hoehe = 33, randX = 10, randY = 12;

  baeume.forEach((t, i)=>{
    const auf = i % (spalten * zeilen);
    if(i && auf === 0) doc.addPage();
    const x = randX + (auf % spalten) * breite;
    const y = randY + Math.floor(auf / spalten) * hoehe;

    doc.setDrawColor(210, 205, 190);
    doc.roundedRect(x, y, breite - 3, hoehe - 3, 2, 2);

    /* Endet die Basis auf einen Dateinamen, darf kein Schrägstrich dazwischen —
       sonst entsteht „…/index.html/?BAUM=W20“, was nirgends hinführt. */
    const url = `${basis}${/\.html?$/i.test(basis) ? '' : '/'}?BAUM=${String(t.id).toUpperCase()}`;
    /* 132 Pixel auf 22 mm sind rund 150 dpi — fuer einen QR-Code reichlich, denn
       gelesen werden Module, nicht Feinheiten. jsPDF legt Bilder sonst roh ab:
       Mit 240 Pixeln wog das PDF fuer 20 Etiketten 6 MB, bei 81 Baeumen waeren
       es rund 24 MB gewesen. Mit kleinerer Aufloesung und 'FAST' bleibt es
       handlich genug zum Mailen und Drucken. */
    const bild = _qrDatenUrl(url, 132);
    if(bild) doc.addImage(bild, 'PNG', x + 3, y + 4, 22, 22, undefined, 'FAST');

    doc.setTextColor(40, 54, 42);
    doc.setFontSize(13); doc.setFont(undefined, 'bold');
    doc.text(String(t.id), x + 28, y + 10);
    doc.setFontSize(9); doc.setFont(undefined, 'normal');
    doc.text(doc.splitTextToSize(t.sorte || '', breite - 32).slice(0, 2), x + 28, y + 16);
    doc.setTextColor(120, 118, 110);
    doc.setFontSize(7.5);
    doc.text([t.frucht, t.zusatz].filter(Boolean).join(' · '), x + 28, y + 26);
  });

  doc.save(`Etiketten_${new Date().toISOString().slice(0,10)}.pdf`);
  showToast(`${baeume.length} Etiketten auf ${Math.ceil(baeume.length / 24)} Seite(n).`, 'success', 4000);
}

function toggleVerwendung(sorteName, cat){
  const s = getSorte(sorteName);
  const current = ((s && s.verwendung) || []).slice();
  const idx = current.indexOf(cat);
  if(idx>=0) current.splice(idx,1); else current.push(cat);
  if(!state.sortenEdits) state.sortenEdits = {};
  if(!state.sortenEdits[sorteName]) state.sortenEdits[sorteName] = {};
  state.sortenEdits[sorteName].verwendung = current;
  saveState();
  renderBaumTable();
}

function verwendungField(sorteName, arr){
  if(!isAdmin()){
    return fieldRow('Verwendung', (arr||[]).join(', '));
  }
  const safeName = escAttr(sorteName);
  return `<div class="field" style="grid-column:1 / -1;"><b>Verwendung</b><div class="verwendung-edit">
    ${VERWENDUNG_OPTIONEN.map(c=>`<label style="margin-right:12px;font-weight:400;">
      <input type="checkbox" ${(arr||[]).includes(c)?'checked':''} onchange="toggleVerwendung('${safeName}','${c}'); reopenModalFor('${safeName}')"> ${c}
    </label>`).join('')}
  </div></div>`;
}

function reopenModalFor(sorteName){
  const overlay = document.getElementById('modal-content');
  if(overlay.dataset.modalType==='baum') openBaumModal(overlay.dataset.modalId);
  else openSortenModal(sorteName);
}

/* ---------- Baumkarte (v116) ----------
   Zwei Ansichten, beschlossen mit Volkmar am 26.10.2026:
   - angemeldet (Hof, Helfer): Lage → Sorte (zu) → Ernte (zu) → Beobachtungen (zu)
     → Begleitpflanzungen. Wer am Baum steht, sucht ihn oder trägt ein.
   - Besucher (QR-Code oder Suche): Kurzbeschreibung mit Pflücken, Genuss,
     Verwendung → Sortenbeschreibung → Wo steht er? → Bestellen →
     Begleitpflanzungen. Keine Erntemengen: das sind Betriebsdaten.
   Welche Abschnitte offen sind, merkt sich das Gerät (für alle Bäume gleich).
   Die Phänologie gilt für den ganzen Hof und steht im Sortenberater. */
const KARTE_OFFEN_KEY = 'hendlberghof_karte_offen';
let _karteGezeichnet = 0;
function karteOffen(name){
  try { return !!JSON.parse(localStorage.getItem(KARTE_OFFEN_KEY) || '{}')[name]; }
  catch(e){ return false; }
}
/* toggle steigt nicht auf — deshalb in der Einfangphase am document. Nur
   Abschnitte mit data-merk zählen; programmatisches Öffnen anderer
   <details> (z. B. „Frühere Jahre“) bleibt unberührt. */
document.addEventListener('toggle', e => {
  const d = e.target;
  if(!d || !d.dataset || !d.dataset.merk) return;
  /* In der Baumkarte ist immer nur ein Abschnitt offen (Volkmar 26.10.2026). */
  const karte = d.closest('#modal-content');
  /* Beim Zeichnen der Karte feuern offene Abschnitte ebenfalls „toggle“ —
     das zählt nicht. Schließt sich ein Abschnitt darüber, rückt der
     angetippte nicht nach oben: Die Karte scrollt um genau so viel mit, dass
     seine Überschrift stehen bleibt und er nur nach unten wächst
     (Volkmar 27.10.2026). */
  if(karte && d.open && Date.now() - _karteGezeichnet > 500){
    const kopf = d.querySelector('summary');
    const rollt = d.closest('.modal') || karte;
    const vorher = kopf.getBoundingClientRect().top;
    karte.querySelectorAll('details.karte-abschnitt[open]').forEach(x => { if(x !== d) x.open = false; });
    rollt.scrollTop += kopf.getBoundingClientRect().top - vorher;
  }
  try {
    const m = JSON.parse(localStorage.getItem(KARTE_OFFEN_KEY) || '{}');
    m[d.dataset.merk] = d.open;
    localStorage.setItem(KARTE_OFFEN_KEY, JSON.stringify(m));
  } catch(err){ /* privater Modus: dann eben nicht merken */ }
}, true);

const SVG_PFEIL = `<span class="ka-pfeil"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="6 9 12 15 18 9"/></svg></span>`;
const SVG_NADEL = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 21s-7-6.5-7-11a7 7 0 0 1 14 0c0 4.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>`;

function karteAbschnitt(merk, titel, info, inhalt, vorschau, attr){
  return `<details class="karte-abschnitt" data-merk="${merk}"${attr || ''}${karteOffen(merk) ? ' open' : ''}>
    <summary><span class="ka-kopf"><span class="ka-titel">${titel}</span><span class="ka-info">${info||''}${SVG_PFEIL}</span></span>${vorschau ? `<span class="ka-vorschau">${vorschau}</span>` : ''}</summary>
    <div class="ka-inhalt">${inhalt}</div>
  </details>`;
}
/* Beschriftete Zeilen mit feiner Linie statt der engen Raster von früher. */
function kartenZeilen(paare){
  const da = paare.filter(([,v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length));
  if(!da.length) return '';
  return `<dl class="kz">${da.map(([l,v]) => `<div><dt>${l}</dt><dd>${Array.isArray(v) ? escHtml(v.join(', ')) : escHtml(String(v))}</dd></div>`).join('')}</dl>`;
}
function kartePflueckText(wert){
  if(!wert) return '';
  /* Manche Sorten tragen nur den Monat („10“) statt „10,5“ – dann den
     Monatsnamen zeigen, nicht die nackte Zahl. */
  if(/^\d{1,2}$/.test(String(wert).trim()) && typeof _MONAT_NAMEN !== 'undefined') return _MONAT_NAMEN[parseInt(wert)] || String(wert);
  return pfluckWertToText(wert) || String(wert);
}
function karteGenussKurz(m){
  /* Gleiche Schreibweise wie in der Sortenbeschreibung (ausgeschrieben). */
  return formatGenuss(m.genuss_von, m.genuss_bis, m.genussreife, m.genuss);
}
/* Katalogtexte beginnen oft klein („mürbe, saftig …“). */
function karteSatz(text){
  const s = String(text||'').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}
/* Hinweise oben in der Besucherkarte bleiben kurz: Klammerzusätze und alles
   nach dem ersten Komma fallen weg, der volle Text steht in der
   Sortenbeschreibung. */
function karteKurzHinweis(t){
  let k = String(t||'').replace(/\s*\x28[^\x29]*\x29/g, '').trim();   /* \x28/\x29 = runde Klammern; so stört der Ausdruck die Klammerprüfung nicht */
  if(k.length > 32 && k.includes(',')) k = k.slice(0, k.indexOf(',')).trim();
  return k;
}
function karteKmenge(kg){
  return kg >= 1 ? `${kg.toLocaleString('de-AT',{maximumFractionDigits:1})} kg` : `${Math.round(kg*1000)} g`;
}
/* Sortenangaben: gemeinsam für beide Ansichten. */
function karteSorteInhalt(t, merged, sorteInfo){
  const ausSorte = sorteInfo && sorteInfo.recherchiert;
  const sn = escAttr(t.sorte||'');
  const ti = escAttr(t.id);
  const pruefen = !isAdmin() ? ''
    : ausSorte ? `<div class="badge-recherche">Sortenangaben web-recherchiert – bitte prüfen</div>
        <button class="btn-verify" onclick="toggleVerifiziert('${sn}', {baumId:'${ti}'})">Als verifiziert markieren</button>`
    : state.verifiziert[t.sorte] ? `<div class="badge-verifiziert">Verifiziert am ${escHtml(state.verifiziert[t.sorte])}</div>
        <button class="btn-verify done" onclick="toggleVerifiziert('${sn}', {baumId:'${ti}'})">Verifizierung zurücknehmen</button>` : '';
  return `${pruefen}
    ${archeNoahLink(merged)}
    ${kartenZeilen([
      ['Geschmack', merged.geschmack],
      ['Eignung', merged.eignung],
      ['Frucht', merged.frucht_beschreibung],
      ['Verwendung', merged.verwendung],
      ['Pflückreife', kartePflueckText(merged.pflueckzeitpunkt||merged.pflueck_reifezeit)],
      ['Genussreife', formatGenuss(merged.genuss_von,merged.genuss_bis,merged.genussreife,merged.genuss)],
      ['Lagerfähigkeit', merged.lagerfaehig],
      ['Ertrag', merged.ertrag],
      ['Befruchtung', merged.befruchtungspartner],
      ['Erstmals tragend', t.erstmals_tragend],
      ['Herkunft', merged.herkunft_jahr||merged.herkunft],
      ['Eigenschaften', [merged.eigenschaften, merged.standort_anspruch].filter(Boolean).join(' ')]
    ])}
    ${ausSorte ? `<div class="quelle-hinweis"><b>Quelle(n):</b> ${sorteInfo.quelle}${isAdmin() ? '<br>Sortenangaben aus Web-Recherche, nicht aus deiner eigenen Tabelle – bitte am Baum prüfen.' : ''}</div>` : ''}`;
}
function karteGilden(merged){
  if(!merged.frucht) return '';
  return karteAbschnitt('gilden', 'Begleitpflanzungen', '',
    `${renderGuildSection(merged.frucht)}<button class="ka-link" onclick="showGuildQuellen()">Quellen</button>`);
}
function karteStandort(t, merged){
  return t.standort_zeile || merged.standort_zeile || (typeof merged.standort === 'string' ? merged.standort : '') || '';
}
function karteGemerkt(sorte){
  if(!sorte || typeof getMerkliste !== 'function') return null;
  return getMerkliste(MERKLISTE_EIGEN).konfigurationen.find(k => k.sorte === sorte && !k.konfiguriert) || null;
}
function karteMerken(id){
  const t = getTree(id);
  if(!t || !t.sorte) return;
  const da = karteGemerkt(t.sorte);
  /* Nicht über merkEigenEntfernen(): Das zeichnet „Meine Listen“ ins selbe
     Fenster und verdrängt die Baumkarte. */
  if(da){
    const liste = getMerkliste(MERKLISTE_EIGEN);
    liste.konfigurationen.splice(liste.konfigurationen.indexOf(da), 1);
    liste.geaendert = new Date().toISOString();
    merkSpeichern();
    updateCartBadge();
    showToast(`„${t.sorte}" von deiner Liste genommen.`, 'info');
  }
  else merkEigenHinzu(t.sorte);
  const knopf = document.getElementById('karte-merken');
  if(knopf){
    const jetzt = !!karteGemerkt(t.sorte);
    knopf.classList.toggle('gemerkt', jetzt);
    knopf.setAttribute('aria-pressed', jetzt ? 'true' : 'false');
  }
}
/* Teilt einen Link, der genau diese Baumkarte öffnet (?baum=…, siehe start.js). */
function karteTeilen(id){
  const t = getTree(id);
  if(!t) return;
  const url = `${location.origin}${location.pathname}?baum=${encodeURIComponent(t.id)}`;
  const titel = `${t.sorte||'Baum'} – Hendlberghof`;
  if(navigator.share){
    navigator.share({title: titel, text: `${t.sorte||'Baum'} am Hendlberghof`, url}).catch(()=>{});
  } else if(navigator.clipboard){
    navigator.clipboard.writeText(url).then(()=>showToast('Link kopiert.', 'success'), ()=>showToast(url, 'info', 8000));
  } else {
    showToast(url, 'info', 8000);
  }
}

/* Kopfzeile des Ernte-Abschnitts: Reife (eigene Ernten → Vorhersage →
   Beschreibung) und die Menge des laufenden Jahres. */
function karteErnteInfo(id){
  const t = getTree(id);
  if(!t) return '';
  const m = mitSorte(getSorte(t.sorte), t);
  const mittel = t.sorte ? calcPfluckMittel(t.sorte) : null;
  const prediction = t.sorte ? predictErnte(t.sorte) : null;
  const reif = mittel ? pfluckWertToText(mittel.wert) : prediction ? pfluckWertToText(prediction.wert) : kartePflueckText(m.pflueckzeitpunkt||m.pflueck_reifezeit);
  const jahr = String(new Date().getFullYear());
  const kg = (state.ernten[id]||[]).filter(e => String(e.datum||'').startsWith(jahr))
    .reduce((s,e) => s + (parseFloat(e.menge) || 0), 0);
  return [reif ? `reif ${reif}` : '', kg > 0 ? `${jahr}: ${karteKmenge(kg)}` : ''].filter(Boolean).join(' · ');
}

/* nr: Etikettnummer, mit der man gekommen ist (QR-Code eines Astes am
   Mehrsortenbaum) – deren Sorte steht dann aufgeklappt. */
function openBaumModal(id, nr){
  const t = getTree(id);
  if(!t) return;
  const ms = istMehrsortenbaum(t);
  const sorteInfo = getSorte(t.sorte);
  const merged = mitSorte(sorteInfo, t); // Baum-eigene Werte haben Vorrang, sonst Sorten-Fallback
  const angemeldet = isEditMode();
  const ti = escAttr(id);
  const standort = karteStandort(t, merged);
  const hatNadel = !!(state.positions[id] || (state.satPositions||{})[id]);
  const pflueck = ms ? '' : kartePflueckText(merged.pflueckzeitpunkt||merged.pflueck_reifezeit);
  const bestellbar = !ms && t.sorte && getBestellbarkeit(t.sorte, {frucht: t.frucht}).zustand !== 'nur_beratung';
  const gemerkt = !angemeldet && !!karteGemerkt(t.sorte);

  const symbol = (titel, onclick, svg, extra) =>
    `<button type="button" class="karte-symbol${extra||''}" title="${titel}" aria-label="${titel}" onclick="${onclick}">${svg}</button>`;
  const kopfzeile = `<div class="karte-kopfzeile">
    ${!angemeldet && bestellbar ? `<button type="button" id="karte-merken" class="karte-symbol${gemerkt ? ' gemerkt' : ''}" title="Merken" aria-label="Merken" aria-pressed="${gemerkt}" onclick="karteMerken('${ti}')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 3h12v18l-6-4-6 4z"/></svg></button>` : ''}
    ${!angemeldet ? symbol('Teilen', `karteTeilen('${ti}')`, `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V3"/><polyline points="7 8 12 3 17 8"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>`) : ''}
    ${symbol('Als PDF speichern', `exportBaumKartePDF('${ti}')`, `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7"/></svg>`, ' nur-rechner')}
    ${isAdmin() ? symbol('Bearbeiten', `editBaumWithLogin('${ti}')`, SVG_STIFT.replace(/18/g, '20')) : ''}
    ${symbol('Schließen', 'closeModal()', `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`)}
  </div>`;

  /* Waldgarten (v159): Platz im Topfplan statt Stecknadel */
  const wg = typeof istWaldgarten === 'function' && istWaldgarten(t);
  const lageZeile = `<div class="karte-lage">
      <span class="kl-ort">${SVG_NADEL}${standort ? `${escHtml(standort)}${wg && wgPlatzText(id) ? `<span class="kl-platz"> · ${escHtml(wgPlatzText(id))}</span>` : ''}` : '<span class="empty">Standort nicht eingetragen</span>'}</span>
      ${wg ? `<button class="ka-link" onclick="showOnLageplan('${ti}', true)">Im Topfplan</button>` : hatNadel ? `<button class="ka-link" onclick="showOnLageplan('${ti}', true)">Im Lageplan</button>` : `<span class="ka-info">keine Stecknadel${angemeldet ? katNadelKnopf(id, false) : ''}</span>`}
    </div>
`;

  /* Mehrsortenbaum (v150): je Sorte ein Abschnitt – Etikettnummer, Sorte,
     darunter Obstart, Veredelung und Zustand, aufgeklappt die Sortenangaben. */
  /* Ausgefallene Veredelungen sieht nur, wer angemeldet ist. */
  const msListe = !ms ? [] : baumSorten(t).filter(s => angemeldet || s.zustand !== 'ausgefallen');
  const msAbschnitte = !ms ? '' : `<div class="ms-karte">${msListe.map(s => {
      const info = getSorte(s.sorte);
      const sm = mitSorte(info, {frucht:s.frucht});
      const angaben = [s.frucht, s.veredelt ? `veredelt ${s.veredelt}` : '', angemeldet ? s.zustand : ''].filter(Boolean).map(escHtml).join(' · ');
      const titel = `<span class="ms-nr">${escHtml(String(s.nr || '–'))}</span>${escHtml(s.sorte || 'Sorte offen')}`;
      const tSorte = Object.assign({}, t, {sorte:s.sorte, frucht:s.frucht, erstmals_tragend: s.haupt ? t.erstmals_tragend : ''});
      const inhalt = info ? karteSorteInhalt(tSorte, sm, info) : '<p class="empty">Für diese Sorte liegt noch keine Beschreibung vor.</p>';
      return karteAbschnitt('sorte', titel, '', inhalt, angaben,
        ` data-ms-nr="${escAttr(String(s.nr || ''))}"${s.zustand === 'ausgefallen' ? ' data-ms-aus="1"' : ''}`);
    }).join('')}</div>`;

  /* Baumform und Unterlage in der Unterzeile, für Besucher wie für Angemeldete gleich (v155). */
  const baumform = baumformVon(t);
  const unterlage = `${baumform ? ` · ${escHtml(baumform)}` : ''}${t.unterlage ? ` · Unterlage <button class="ka-link inline" onclick="showUnterlageInfo('${escAttr(t.sorte||'')}')">${escHtml(t.unterlage)}</button>` : ''}`;

  let html;
  if(angemeldet){
    /* Ernte: Kopfzeile zeigt das Wichtigste, ohne aufzuklappen. */
    const mittel = !ms && t.sorte ? calcPfluckMittel(t.sorte) : null;
    const prediction = !ms && t.sorte ? predictErnte(t.sorte) : null;
    const jahr = String(new Date().getFullYear());
    const reifZeilen = kartenZeilen([
      ['Laut Beschreibung', pflueck],
      ['Aus den Ernten', mittel ? `${pfluckWertToText(mittel.wert)} (${mittel.anzahl} Ernten, ${mittel.jahre.join(', ')})` : ''],
      [`Vorhersage ${jahr}`, prediction ? `${pfluckWertToText(prediction.wert)} (${prediction.abweichungTage>0?'+':''}${prediction.abweichungTage} Tage, Holunderblüte)` : '']
    ]);
    html = `${kopfzeile}
      <h2>${ms ? 'Mehrsortenbaum' : escHtml(t.sorte||'Unbekannte Sorte')} <span class="idbadge">${t.id_placeholder ? 'ID noch offen' : `ID ${escHtml(t.id)}`}</span></h2>
      <div class="karte-unterzeile">${escHtml(ms ? baumObstarten(t).join(', ') : (t.frucht||''))}${t.ausgepflanzt ? ` · gepflanzt ${escHtml(String(t.ausgepflanzt))}` : ''}${!ms && t.veredelt ? ` · veredelt ${escHtml(String(t.veredelt))}` : ''}${unterlage}</div>
      ${lageZeile}
      ${renderHinweisBlock(id)}
      ${ms ? msAbschnitte : karteAbschnitt('sorte', 'Sorte', '', karteSorteInhalt(t, merged, sorteInfo), merged.geschmack ? escHtml(karteSatz(merged.geschmack)) : '')}
      ${karteAbschnitt('ernte', 'Ernte', `<span id="ernte-info">${escHtml(karteErnteInfo(id))}</span>`,
        `${reifZeilen}
         <button class="btn log-neu" id="ernte-neu" onclick="logNeu('ernte','${ti}')">Ernte eintragen</button>
         <div class="addlog" id="ernte-form" hidden>
           <input type="date" id="ernte-datum" value="${heuteISO()}">
           <input type="number" step="0.001" min="0" class="txt" id="ernte-menge" placeholder="Menge in kg">
           <input type="text" class="txt" id="ernte-bem" placeholder="Bemerkung" list="ernte-vorschlaege">
           <datalist id="ernte-vorschlaege"></datalist>
           <div class="addlog-knoepfe" id="ernte-knoepfe"></div>
         </div>
         <ul class="log-list" id="ernte-list"></ul>
         <div id="ernte-chart-wrap" style="margin-bottom:10px;"></div>`)}
      ${((state.fruehereBaeume || {})[id] || []).length ? karteAbschnitt('frueher', 'Früher an diesem Platz', String(state.fruehereBaeume[id].length), renderFruehereBaeume(id)) : ''}
      ${karteAbschnitt('beob', 'Beobachtungen', `<span id="beob-anzahl">${(state.sukzession[id]||[]).length || ''}</span>`,
        `<button class="btn log-neu" id="sukz-neu" onclick="logNeu('sukz','${ti}')">Beobachtung eintragen</button>
         <div class="addlog" id="sukz-form" hidden>
           <input type="date" id="sukz-datum" value="${heuteISO()}">
           <input type="text" class="txt" id="sukz-text" placeholder="Beobachtung" list="sukz-vorschlaege">
           <datalist id="sukz-vorschlaege"></datalist>
           <div class="addlog-knoepfe" id="sukz-knoepfe"></div>
         </div>
         <ul class="log-list" id="sukz-list"></ul>`)}
      ${karteGilden(merged)}`;
  } else {
    const genuss = karteGenussKurz(merged);
    const chips = [
      pflueck ? `Pflücken ${pflueck}` : '',
      genuss ? `Genuss ${genuss}` : '',
      (merged.verwendung||[]).join(', ')
    ].filter(Boolean).map(c => `<span class="chip">${escHtml(karteKurzHinweis(c))}</span>`).join('');
    html = ms ? `${kopfzeile}
      <h2>Mehrsortenbaum</h2>
      <div class="karte-unterzeile">${escHtml(Array.from(new Set(msListe.map(s => s.frucht).filter(Boolean))).join(', '))} · ${msListe.length} Sorten auf einem Baum${unterlage}</div>
      ${msAbschnitte}
      ${karteAbschnitt('lage', 'Wo steht er?', '', lageZeile)}
      ${karteGilden(merged)}` : `${kopfzeile}
      <h2>${escHtml(t.sorte||'Unbekannte Sorte')}</h2>
      <div class="karte-unterzeile">${escHtml(t.frucht||'')}${unterlage}${merged.herkunft_jahr && String(merged.herkunft_jahr).length <= 20 ? ` · ${escHtml(String(merged.herkunft_jahr))}` : ''}</div>
      ${merged.geschmack ? `<p class="karte-kurz">${escHtml(karteSatz(merged.geschmack))}</p>` : ''}
      ${chips ? `<div class="karte-chips">${chips}</div>` : ''}
      ${karteAbschnitt('sorte', 'Sortenbeschreibung', '', karteSorteInhalt(t, merged, sorteInfo))}
      ${karteAbschnitt('lage', 'Wo steht er?', '', lageZeile)}
      ${t.sorte ? karteAbschnitt('bestellen', 'Diesen Baum bestellen', '', renderShopBlock(t.sorte, {frucht: t.frucht, ohneMerken: true}) + (bestellbar ? '<p class="shop-hinweis karte-merk-hinweis">Merken mit dem Lesezeichen oben – die Merkliste findest du beim Personen-Symbol.</p>' : '')) : ''}
      ${karteGilden(merged)}`;
  }
  const mc = document.getElementById('modal-content');
  _karteGezeichnet = Date.now();
  mc.innerHTML = html;
  mc.querySelectorAll('details.karte-abschnitt[open]').forEach((d, i) => { if(i > 0) d.removeAttribute('open'); });
  /* Über die Nummer eines Astes gekommen: genau diese Sorte aufklappen. */
  const ziel = ms && nr ? Array.from(mc.querySelectorAll('details[data-ms-nr]'))
    .find(d => d.dataset.msNr.toUpperCase() === String(nr).trim().toUpperCase()) : null;
  if(ziel){
    mc.querySelectorAll('details.karte-abschnitt[open]').forEach(d => d.removeAttribute('open'));
    ziel.open = true;
  }
  mc.dataset.modalType = 'baum';
  mc.dataset.modalId = id;
  document.getElementById('overlay').classList.add('open');
  _logBearb = null;
  if(angemeldet){ renderSukzList(id); renderErnteList(id); }
}

function renderSukzList(id){
  const list = document.getElementById('sukz-list');
  if(!list) return;
  const src = state.sukzession[id]||[];
  const indices = src.map((_,i)=>i).sort((a,b)=>String(src[b].jahr||'').localeCompare(String(src[a].jahr||'')));
  list.innerHTML = indices.length? '' : '<li class="empty" style="background:none;">Noch keine Einträge.</li>';
  const editing = isEditMode();
  const bearbIdx = logBearbIndex('sukz', id);
  indices.forEach(si=>{
    const it = src[si];
    const datumAnzeige = it.jahr? new Date(it.jahr).toLocaleDateString('de-AT',{day:'2-digit',month:'2-digit',year:'numeric'}) : '–';
    list.appendChild(logEintragLi(`<b>${datumAnzeige}</b> — ${escHtml(it.text)}`, editing, si===bearbIdx, () => logBearbeiten('sukz', id, si)));
  });
  renderLogKnoepfe('sukz', id);
  logVorschlaege('sukz');
  const anz = document.getElementById('beob-anzahl');
  if(anz) anz.textContent = src.length || '';
}
function renderErnteList(id){
  const list = document.getElementById('ernte-list');
  if(!list) return;
  const src = state.ernten[id]||[];
  const indices = src.map((_,i)=>i).sort((a,b)=>(src[b].datum||'').localeCompare(src[a].datum||''));
  list.innerHTML = indices.length? '' : '<li class="empty" style="background:none;">Noch keine Einträge.</li>';
  const editing = isEditMode();
  const bearbIdx = logBearbIndex('ernte', id);
  indices.forEach(si=>{
    const it = src[si];
    let mengeText = '';
    if(it.menge !== null && it.menge !== undefined && it.menge !== ''){
      const m = typeof it.menge === 'string' ? parseFloat(it.menge) : it.menge;
      if(!isNaN(m)){
        mengeText = m >= 1 ? m.toFixed(2)+' kg' : Math.round(m*1000)+' g';
      } else {
        mengeText = String(it.menge);
      }
    }
    list.appendChild(logEintragLi(`<b>${it.datum||'–'}</b> — ${mengeText} ${it.bemerkung? `(${escHtml(it.bemerkung)})`:''}`, editing, si===bearbIdx, () => logBearbeiten('ernte', id, si)));
  });
  renderLogKnoepfe('ernte', id);
  logVorschlaege('ernte', id);
  const info = document.getElementById('ernte-info');
  if(info) info.textContent = karteErnteInfo(id);
  renderErnteChart(id);
}
function renderErnteChart(id){
  const wrap = document.getElementById('ernte-chart-wrap');
  if(!wrap) return;
  const items = (state.ernten[id]||[]);
  const valid = items.filter(it => it.datum && it.menge !== null && it.menge !== undefined && it.menge !== '' && !isNaN(parseFloat(it.menge)));
  if(valid.length < 1){ wrap.innerHTML = ''; return; }
  const byYear = {};
  valid.forEach(it => {
    const y = it.datum.slice(0,4);
    const m = parseFloat(it.menge);
    byYear[y] = (byYear[y]||0) + m;
  });
  const years = Object.keys(byYear).sort();
  const vals = years.map(y => byYear[y]);
  const maxVal = Math.max(...vals) || 1;
  const W = 300, H = 130, pad = 40, padR = 10, padT = 15, padB = 30;
  const chartW = W - pad - padR, chartH = H - padT - padB;
  const xStep = years.length > 1 ? chartW / (years.length - 1) : chartW / 2;
  const pts = years.map((y, i) => {
    const x = years.length > 1 ? pad + i * xStep : pad + chartW / 2;
    const yy = padT + chartH - (vals[i] / maxVal) * chartH;
    return { x, y: yy, year: y, val: vals[i] };
  });
  const pathD = pts.map((p, i) => (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
  const areaD = pathD + ' L' + pts[pts.length-1].x.toFixed(1) + ',' + (padT + chartH) + ' L' + pts[0].x.toFixed(1) + ',' + (padT + chartH) + ' Z';
  let svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:320px;height:auto;">`;
  svg += `<rect x="${pad}" y="${padT}" width="${chartW}" height="${chartH}" fill="none" stroke="var(--rand,#ddd)" stroke-width="0.5"/>`;
  svg += `<path d="${areaD}" fill="var(--gruen,#28362A)" fill-opacity="0.08"/>`;
  svg += `<path d="${pathD}" fill="none" stroke="var(--gruen,#28362A)" stroke-width="2" stroke-linejoin="round"/>`;
  // Trend line
  if(pts.length >= 2){
    const n = pts.length;
    const sumX = pts.reduce((s,p)=>s+p.x,0);
    const sumY = pts.reduce((s,p)=>s+p.y,0);
    const sumXY = pts.reduce((s,p,i)=>s+p.x*p.y,0);
    const sumXX = pts.reduce((s,p)=>s+p.x*p.x,0);
    const denom = n*sumXX - sumX*sumX;
    if(denom !== 0){
      const slope = (n*sumXY - sumX*sumY) / denom;
      const intercept = (sumY - slope*sumX) / n;
      const tx1 = pts[0].x, tx2 = pts[n-1].x;
      const ty1 = slope*tx1+intercept, ty2 = slope*tx2+intercept;
      svg += `<line x1="${tx1.toFixed(1)}" y1="${ty1.toFixed(1)}" x2="${tx2.toFixed(1)}" y2="${ty2.toFixed(1)}" stroke="var(--dachziegel,#B2543A)" stroke-width="1" stroke-dasharray="4,3" opacity="0.6"/>`;
    }
  }
  pts.forEach(p => {
    if(pts.length === 1){
      const bw = 30;
      svg += `<rect x="${(p.x - bw/2).toFixed(1)}" y="${p.y.toFixed(1)}" width="${bw}" height="${(padT + chartH - p.y).toFixed(1)}" rx="3" fill="var(--gruen,#28362A)" fill-opacity="0.2" stroke="var(--gruen,#28362A)" stroke-width="1.5"/>`;
      svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="var(--gruen,#28362A)" stroke="#fff" stroke-width="1.5"/>`;
    } else {
      svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="var(--gruen,#28362A)" stroke="#fff" stroke-width="1.5"/>`;
    }
    svg += `<text x="${p.x.toFixed(1)}" y="${(padT + chartH + 16).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--text-mid,#6B7280)" font-family="DM Sans,sans-serif">${p.year}</text>`;
    const label = p.val >= 1 ? p.val.toFixed(2) : (p.val * 1000).toFixed(0) + 'g';
    svg += `<text x="${p.x.toFixed(1)}" y="${(p.y - 7).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="600" fill="var(--gruen,#28362A)" font-family="DM Sans,sans-serif">${label}</text>`;
  });
  svg += '</svg>';
  wrap.innerHTML = svg;
}

/* ---------- Sukzession und Ernte: anlegen, ändern, löschen ----------
   Angemeldet ist jeder Eintrag antippbar: Er wandert ins Formular, der Knopf
   heißt dann „Änderung speichern", daneben Abbrechen und Löschen. Ein eigenes
   ✕ je Zeile gibt es nicht mehr — es war am Handy zu klein und löschte ohne
   Rückfrage.
   Die Einträge haben keine eigene Kennung, nur ihre Stelle in der Liste. Die
   kann sich verschieben, wenn ein anderes Gerät zwischen Antippen und
   Speichern dieselbe Liste ändert. Deshalb merkt sich die Bearbeitung den
   Inhalt und sucht den Eintrag beim Speichern danach; ist er weg, wird nichts
   überschrieben. */
const LOG_ARTEN = {
  sukz:  { felder:['jahr','text'],               quelle:()=>state.sukzession, feld:'text',      neu:'Beobachtung speichern', gespeichert:'Beobachtung gespeichert' },
  ernte: { felder:['datum','menge','bemerkung'], quelle:()=>state.ernten,     feld:'bemerkung', neu:'Ernte speichern',       gespeichert:'Ernte gespeichert' }
};
let _logBearb = null;   /* null oder { art, id, alt } — alt ist eine Kopie des angetippten Eintrags */

/* Heute als JJJJ-MM-TT in Ortszeit — toISOString() wäre UTC und zeigte
   nach Mitternacht bis 2 Uhr noch den Vortag. */
function heuteISO(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function logGleich(art, a, b){
  return LOG_ARTEN[art].felder.every(f => String(a[f] ?? '') === String(b[f] ?? ''));
}
function logBearbIndex(art, id){
  if(!_logBearb || _logBearb.art!==art || _logBearb.id!==id) return -1;
  return (LOG_ARTEN[art].quelle()[id]||[]).findIndex(it => logGleich(art, it, _logBearb.alt));
}
/* Eine Listenzeile; angemeldet antippbar (Stift), onTipp öffnet sie im Formular.
   Gilt für Sukzession, Ernte und Phänologie. */
function logEintragLi(inhaltHtml, editing, inBearb, onTipp){
  const li = document.createElement('li');
  li.innerHTML = `<span>${inhaltHtml}</span>`;
  if(!editing) return li;
  li.className = inBearb ? 'tippbar in-bearb' : 'tippbar';
  li.setAttribute('role', 'button');
  li.tabIndex = 0;
  li.insertAdjacentHTML('beforeend', `<svg class="stift" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>`);
  li.addEventListener('click', onTipp);
  li.addEventListener('keydown', e => { if(e.key==='Enter' || e.key===' '){ e.preventDefault(); onTipp(); } });
  return li;
}
function renderLogKnoepfe(art, id){
  const el = document.getElementById(`${art}-knoepfe`);
  if(!el) return;
  const a = escAttr(id);
  el.innerHTML = (_logBearb && _logBearb.art===art && _logBearb.id===id)
    ? `<button class="btn" onclick="logSpeichern('${art}','${a}')">Änderung speichern</button>
       <button class="btn secondary" onclick="logZuruecksetzen('${art}','${a}')">Abbrechen</button>
       <button class="btn loeschen" onclick="logLoeschen('${art}','${a}')">Löschen</button>`
    : `<button class="btn" onclick="logSpeichern('${art}','${a}')">${LOG_ARTEN[art].neu}</button>
       <button class="btn secondary" onclick="logZuruecksetzen('${art}','${a}')">Abbrechen</button>`;
}
/* Vorschläge beim Tippen: alle bisherigen Bemerkungen bzw. Beobachtungen,
   über alle Bäume. */
function logVorschlaege(art, id){
  const dl = document.getElementById(`${art}-vorschlaege`);
  if(!dl) return;
  const feld = LOG_ARTEN[art].feld;
  /* Mehrsortenbaum: Ernte je Baum, die Sorte als freiwillige Angabe in der
     Bemerkung – deshalb stehen seine Sorten vorne (v150). */
  const t = art === 'ernte' && id ? getTree(id) : null;
  const vorne = istMehrsortenbaum(t) ? baumSorten(t).map(s => s.sorte).filter(Boolean) : [];
  const werte = new Set();
  Object.values(LOG_ARTEN[art].quelle()||{}).forEach(arr => (arr||[]).forEach(it => {
    const w = String(it[feld]||'').trim();
    if(w && !vorne.includes(w)) werte.add(w);
  }));
  dl.innerHTML = vorne.concat([...werte].sort((a,b)=>a.localeCompare(b,'de'))).map(w=>`<option value="${escAttr(w)}">`).join('');
}
function logFormular(art, werte){
  if(art==='sukz'){
    document.getElementById('sukz-datum').value = werte.jahr||'';
    document.getElementById('sukz-text').value = werte.text||'';
  } else {
    document.getElementById('ernte-datum').value = werte.datum||'';
    document.getElementById('ernte-menge').value = (werte.menge===null || werte.menge===undefined) ? '' : String(werte.menge);
    document.getElementById('ernte-bem').value = werte.bemerkung||'';
  }
}
function logNeuZeichnen(art, id){
  if(art==='sukz') renderSukzList(id); else renderErnteList(id);
}
/* Seit v116 ist das Formular zu, bis „Ernte eintragen“ bzw. „Beobachtung
   eintragen“ oder ein Eintrag angetippt wird. */
function logFormZeigen(art, an){
  const form = document.getElementById(`${art}-form`);
  const neu = document.getElementById(`${art}-neu`);
  if(form) form.hidden = !an;
  if(neu) neu.hidden = an;
}
function logNeu(art, id){
  if(_logBearb && _logBearb.art!==art) logZuruecksetzen(_logBearb.art, _logBearb.id);
  _logBearb = null;
  logFormular(art, {jahr:heuteISO(), datum:heuteISO()});
  logFormZeigen(art, true);
  logNeuZeichnen(art, id);
  const erstes = document.getElementById(art==='sukz' ? 'sukz-text' : 'ernte-menge');
  if(erstes) erstes.focus();
}
function logZuruecksetzen(art, id){
  if(_logBearb && _logBearb.art===art) _logBearb = null;
  if(document.getElementById(`${art}-form`)) logFormular(art, {jahr:heuteISO(), datum:heuteISO()});
  logFormZeigen(art, false);
  logNeuZeichnen(art, id);
}
function logBearbeiten(art, id, si){
  const it = (LOG_ARTEN[art].quelle()[id]||[])[si];
  if(!it || !document.getElementById(`${art}-form`)) return;
  /* Nur eine Bearbeitung zugleich: das andere Formular wieder leeren. */
  if(_logBearb && _logBearb.art!==art) logZuruecksetzen(_logBearb.art, _logBearb.id);
  _logBearb = {art, id, alt: Object.assign({}, it)};
  logFormular(art, it);
  logFormZeigen(art, true);
  logNeuZeichnen(art, id);
  document.getElementById(`${art}-form`).scrollIntoView({block:'nearest', behavior:'smooth'});
}
function logNichtGefunden(art, id){
  showToast('Dieser Eintrag wurde inzwischen auf einem anderen Gerät geändert oder gelöscht. Bitte neu antippen.', 'error', 5000);
  logZuruecksetzen(art, id);
}
function logSpeichern(art, id){
  const bearb = (_logBearb && _logBearb.art===art && _logBearb.id===id) ? _logBearb : null;
  let eintrag;
  if(art==='sukz'){
    /* Ältere Einträge tragen teils nur ein Jahr; das Datumsfeld kann das nicht
       zeigen und bleibt leer. Leer heißt dann: alten Wert behalten. */
    const jahr = document.getElementById('sukz-datum').value || (bearb ? bearb.alt.jahr : '');
    const text = document.getElementById('sukz-text').value.trim();
    if(!jahr){ showToast('Bitte ein Datum wählen.', 'error'); return; }
    if(!text){ showToast('Bitte eine Beobachtung eintragen.', 'error'); return; }
    eintrag = {jahr, text};
  } else {
    const mengeEl = document.getElementById('ernte-menge');
    const mengeRaw = mengeEl.value.trim();
    const datum = document.getElementById('ernte-datum').value || (bearb ? (bearb.alt.datum||'') : '');
    const bemerkung = document.getElementById('ernte-bem').value.trim();
    const menge = mengeRaw ? parseFloat(mengeRaw) : null;
    if((mengeEl.validity && mengeEl.validity.badInput) || (mengeRaw && (isNaN(menge) || menge<0))){
      showToast('Menge bitte als Zahl in kg eintragen.', 'error'); return;
    }
    if(!datum){ showToast('Bitte ein Datum wählen.', 'error'); return; }
    if(menge===null && !bemerkung){ showToast('Bitte Menge oder Bemerkung eintragen.', 'error'); return; }
    eintrag = {datum, menge, bemerkung};
  }
  const quelle = LOG_ARTEN[art].quelle();
  if(!quelle[id]) quelle[id] = [];
  if(bearb){
    const idx = logBearbIndex(art, id);
    if(idx<0){ logNichtGefunden(art, id); return; }
    /* Unbekannte Felder des alten Eintrags mitnehmen. */
    quelle[id][idx] = Object.assign({}, quelle[id][idx], eintrag);
  } else {
    quelle[id].push(eintrag);
  }
  const protText = art === 'sukz' ? eintrag.text
    : [eintrag.menge !== null ? `${String(eintrag.menge).replace('.', ',')} kg` : '', eintrag.bemerkung].filter(Boolean).join(' · ');
  protokollEintrag(art === 'sukz' ? 'beob' : 'ernte', id, `${bearb ? 'geändert: ' : ''}${protText}`);
  saveState();
  showToast(bearb ? 'Änderung gespeichert' : LOG_ARTEN[art].gespeichert, 'success');
  logZuruecksetzen(art, id);
}
function logLoeschen(art, id){
  const idx = logBearbIndex(art, id);
  if(idx<0){ logNichtGefunden(art, id); return; }
  _logBearb = null;
  if(art==='sukz') delSukz(id, idx); else delErnte(id, idx);
  logZuruecksetzen(art, id);
}

function delSukz(id, idx){
  const items = state.sukzession[id]||[];
  const item = items[idx];
  state.sukzession[id] = items.filter((it,i)=>i!==idx);
  saveState(); renderSukzList(id);
  setUndo('sukz', {id, idx, item});
}
function delErnte(id, idx){
  const items = state.ernten[id]||[];
  const item = items[idx];
  state.ernten[id] = items.filter((it,i)=>i!==idx);
  _mittelCache=null;
  saveState(); renderErnteList(id);
  setUndo('ernte', {id, idx, item});
}

const _PHAENO_LABELS={holunder_bluete:'Holunder-Blühbeginn',holunder_vollbluete:'Holunder-Vollblüte',knaeulgras_rispenschieben:'Knäuelgras-Rispenschieben'};
/* ---------- Phänologie: anlegen, ändern, löschen ----------
   Je Jahr und Ereignis gibt es genau ein Datum: state.phaenologie[jahr][key].
   Das Jahr kommt aus dem gewählten Datum — bis v114 war es immer das laufende
   Jahr, auch wenn das Datum in einem anderen lag. Gelöscht wird durch null,
   nicht durch Entfernen des Schlüssels; so kommt die Löschung sicher auf allen
   Geräten an. Frühere Jahre stehen zugeklappt unter den aktuellen. */
let _phaenoBearb = null;   /* null oder { jahr, key, datum } des angetippten Eintrags */

function phaenoAlle(){
  const alle = [];
  Object.keys(state.phaenologie||{}).forEach(jahr => {
    Object.entries(state.phaenologie[jahr]||{}).forEach(([key, datum]) => { if(datum) alle.push({jahr, key, datum}); });
  });
  return alle.sort((a,b) => String(b.datum).localeCompare(String(a.datum)));
}
function phaenoDatum(v){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(v||'–');
}
function phaenoZeile(e, editing){
  const tag = tagDesJahres(e.datum);
  const std = PHAENO_STANDARDS[e.key];
  const diff = (std!=null && !isNaN(std)) ? tag-std : null;
  const diffText = (diff!=null && !isNaN(diff)) ? ` <span style="font-size:.78rem;color:${diff<0?'var(--gruen)':'var(--dachziegel)'};">(${diff>0?'+':''}${diff} Tage vs. Standard)</span>` : '';
  const inBearb = !!_phaenoBearb && _phaenoBearb.jahr===e.jahr && _phaenoBearb.key===e.key;
  return logEintragLi(`<b>${_PHAENO_LABELS[e.key]||escHtml(e.key)}:</b> ${phaenoDatum(e.datum)}${diffText}`, editing, inBearb, () => phaenoBearbeiten(e));
}
function renderPhaenoDisplay(){
  const el=document.getElementById('phaeno-display');
  if(!el) return;
  const jahrJetzt = String(new Date().getFullYear());
  const alle = phaenoAlle();
  const aktuell = alle.filter(e => e.jahr===jahrJetzt);
  const frueher = alle.filter(e => e.jahr!==jahrJetzt);
  const editing = isEditMode();
  const ul = document.createElement('ul');
  ul.className = 'log-list';
  if(!aktuell.length) ul.innerHTML = `<li class="empty" style="background:none;">Noch keine Phänologie-Ereignisse für ${jahrJetzt} eingetragen.</li>`;
  aktuell.forEach(e => ul.appendChild(phaenoZeile(e, editing)));
  el.innerHTML = '';
  el.appendChild(ul);
  if(frueher.length){
    const det = document.createElement('details');
    det.className = 'phaeno-frueher';
    det.innerHTML = `<summary>Frühere Jahre (${frueher.length})</summary>`;
    const ul2 = document.createElement('ul');
    ul2.className = 'log-list';
    frueher.forEach(e => ul2.appendChild(phaenoZeile(e, editing)));
    det.appendChild(ul2);
    if(_phaenoBearb && _phaenoBearb.jahr!==jahrJetzt) det.open = true;
    el.appendChild(det);
  }
  const kn = document.getElementById('phaeno-knoepfe');
  if(kn) kn.innerHTML = _phaenoBearb
    ? `<button class="btn" onclick="addPhaenoEreignis()">Änderung speichern</button>
       <button class="btn secondary" onclick="phaenoZuruecksetzen()">Abbrechen</button>
       <button class="btn loeschen" onclick="phaenoLoeschen()">Löschen</button>`
    : `<button class="btn" onclick="addPhaenoEreignis()">Speichern</button>`;
}
/* Seit v116 im Sortenberater statt in jeder Baumkarte: Die Ereignisse gelten
   für den ganzen Hof. Nur angemeldet sichtbar; Besucher brauchen sie nicht. */
function renderPhaenoBox(){
  const box = document.getElementById('phaeno-box');
  if(!box) return;
  const an = isEditMode();
  box.hidden = !an;
  if(!an){ box.querySelector('.ka-inhalt').innerHTML = ''; return; }
  if(karteOffen('phaeno')) box.open = true;
  const inhalt = box.querySelector('.ka-inhalt');
  if(!document.getElementById('phaeno-form')){
    inhalt.innerHTML = `<div id="phaeno-display"></div>
      <div class="addlog" id="phaeno-form">
        <select id="phaeno-key" class="txt">
          <option value="holunder_bluete">Schwarzer Holunder – Blühbeginn</option>
          <option value="holunder_vollbluete">Schwarzer Holunder – Vollblüte</option>
          <option value="knaeulgras_rispenschieben">Wiesen-Knäuelgras – Rispenschieben</option>
        </select>
        <input type="date" id="phaeno-datum" value="${heuteISO()}">
        <div class="addlog-knoepfe" id="phaeno-knoepfe"></div>
      </div>`;
  }
  renderPhaenoDisplay();
}
function phaenoZuruecksetzen(){
  _phaenoBearb = null;
  const d = document.getElementById('phaeno-datum');
  if(d) d.value = heuteISO();
  renderPhaenoDisplay();
}
function phaenoBearbeiten(e){
  const form = document.getElementById('phaeno-form');
  if(!form) return;
  _phaenoBearb = {jahr:e.jahr, key:e.key, datum:e.datum};
  document.getElementById('phaeno-key').value = e.key;
  document.getElementById('phaeno-datum').value = e.datum;
  renderPhaenoDisplay();
  form.scrollIntoView({block:'nearest', behavior:'smooth'});
}
/* Noch derselbe Wert wie beim Antippen? Sonst hat ein anderes Gerät ihn
   inzwischen geändert — dann nichts überschreiben. */
function phaenoUnveraendert(){
  const b = _phaenoBearb;
  if(b && (state.phaenologie[b.jahr]||{})[b.key]===b.datum) return true;
  showToast('Dieser Eintrag wurde inzwischen auf einem anderen Gerät geändert oder gelöscht. Bitte neu antippen.', 'error', 5000);
  phaenoZuruecksetzen();
  return false;
}
function addPhaenoEreignis(){
  const key=document.getElementById('phaeno-key').value;
  const datum=document.getElementById('phaeno-datum').value;
  if(!key) return;
  if(!datum){ showToast('Bitte ein Datum wählen.', 'error'); return; }
  const jahr = datum.slice(0,4);
  const b = _phaenoBearb;
  if(b && !phaenoUnveraendert()) return;
  const selbe = b && b.jahr===jahr && b.key===key;
  const vorher = (state.phaenologie[jahr]||{})[key];
  if(b && !selbe) getPhaeno(b.jahr)[b.key] = null;   /* Ereignis oder Jahr gewechselt: alten Platz leeren */
  setPhaenoEreignis(jahr, key, datum);
  showToast(b ? 'Änderung gespeichert'
    : (vorher && vorher!==datum ? `Gespeichert – vorheriges Datum ${phaenoDatum(vorher)} ersetzt` : 'Gespeichert'), 'success', vorher && !b ? 5000 : 3000);
  phaenoZuruecksetzen();
}
function phaenoLoeschen(){
  if(!phaenoUnveraendert()) return;
  const {jahr, key, datum} = _phaenoBearb;
  setPhaenoEreignis(jahr, key, null);
  setUndo('phaeno', {jahr, key, datum});
  phaenoZuruecksetzen();
}

/* ---------- Modal: Sorten-Detail ---------- */
function openSortenModal(sorteName){
  let s = getSorte(sorteName);
  if(!s){
    const all=getAllSorten();
    s=all.find(x=>x.name===sorteName);
  }
  if(!s) return;
  s = Object.assign({}, s, {sorte: s.sorte || s.name});
  const safeName = escAttr(sorteName);
  const originalPW = s.pflueckzeitpunkt||s.pflueck_reifezeit||'';
  const mittel = calcPfluckMittel(sorteName);
  const prediction = predictErnte(sorteName);
  const mittelText = mittel ? `<b style="color:var(--gruen);">→ ${mittel.wert}</b> <span style="font-size:.75rem;color:var(--text-mid,#6B7280);">(${mittel.anzahl} Ernten, ${mittel.jahre.join(', ')})</span>` : '';
  let predictionHtml = '';
  if(prediction){
    const sign = prediction.abweichungTage>0 ? '+' : '';
    predictionHtml = `<div style="margin-top:4px;font-size:.82rem;"><b>Vorhersage ${new Date().getFullYear()}:</b> <b style="color:var(--waldrand);">${prediction.wert}</b> ${pfluckWertToText(prediction.wert)} <span style="color:var(--text-mid,#6B7280);font-size:.75rem;">(${sign}${prediction.abweichungTage} Tage vs. Standard)</span></div>`;
  }
  /* Auf welchen Mehrsortenbäumen die Sorte wächst (v150) – mit der Nummer des Astes. */
  const msStellen = getAllTrees().filter(istMehrsortenbaum).map(t => {
    const x = baumSorten(t).find(y => y.sorte === s.sorte);
    return x ? `Baum ${t.id}${x.nr && String(x.nr) !== String(t.id) ? ` (Ast ${x.nr})` : ''}` : '';
  }).filter(Boolean);
  const msHtml = msStellen.length ? `<div class="section-title">Auf Mehrsortenbäumen</div><div class="field">${escHtml(msStellen.join(', '))}</div>` : '';
  const html = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    ${isAdmin() ? `<button class="close" style="right:44px;" title="Bearbeiten" aria-label="Bearbeiten" onclick="editSorteWithLogin('${safeName}')">${SVG_STIFT.replace(/18/g, '20')}</button>` : ''}
    <button class="close" style="right:${isAdmin() ? 76 : 44}px;" title="Als PDF speichern" onclick="exportSortenKartePDF('${safeName}')">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="vertical-align:middle;">
        <path d="M6 9V3h12v6"/>
        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>
        <rect x="6" y="14" width="12" height="7"/>
      </svg>
    </button>
    <button class="close" style="right:${isAdmin() ? 108 : 76}px;" title="Teilen" onclick="shareSorte('${safeName}')">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="vertical-align:middle;">
        <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
      </svg>
    </button>
    ${!isAdmin() ? '' : s.recherchiert? `<div class="badge-recherche">Web-recherchiert – bitte prüfen</div>
      <button class="btn-verify" onclick="toggleVerifiziert('${escAttr(s.sorte)}')">✓ Als verifiziert markieren</button>`
      : (state.verifiziert[s.sorte]? `<div class="badge-verifiziert">✓ Verifiziert am ${state.verifiziert[s.sorte]}</div>
      <button class="btn-verify done" onclick="toggleVerifiziert('${escAttr(s.sorte)}')">Verifizierung zurücknehmen</button>` : '')}
    <h2>${s.sorte}${s.baum_ids&&s.baum_ids.length?' <span class="idbadge" style="font-size:.78rem;">'+s.baum_ids.map(id=>'ID '+id).join(', ')+'</span>':''}</h2>
    ${archeNoahLink(s)}
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0;border:1px solid var(--rand);border-radius:10px;overflow:hidden;margin-bottom:8px;">
      <div class="field"><b>Obstart</b>${escHtml(s.frucht||'')}</div>
      <div class="field"><b>Pflückreife lt. Beschreibung</b>${escHtml(originalPW||'')}</div>
      <div class="field"><b>Pflückreife ermittelt</b>${mittelText||predictionHtml||'–'}</div>
    </div>
    ${fieldGrid([
      ['Verwendung', (s.verwendung||[]).join(', ')],
      ['Genussreife', formatGenuss(s.genuss_von,s.genuss_bis,s.genussreife,s.genuss)]
    ])}
    ${fieldGrid([
      ['Pflanzjahr', s.ausgepflanzt],
      ['Veredelungsjahr', s.veredelt]
    ])}
    ${s.unterlage ? '<div style="display:flex;align-items:center;gap:6px;padding:8px 12px;border:1px solid var(--rand);border-radius:10px;margin-bottom:8px;font-size:.88rem;"><b>Unterlage</b> '+escHtml(s.unterlage)+' <a href="#" onclick="event.preventDefault();event.stopPropagation();showUnterlageInfo(\''+escAttr(sorteName)+'\')" style="font-size:.78rem;color:var(--waldrand);text-decoration:underline;cursor:pointer;white-space:nowrap;">Info</a></div>' : ''}
    ${fieldGrid([
      ['Ertrag', s.ertrag],
      ['Befruchtungspartner', s.befruchtungspartner]
    ])}
    ${fieldGrid([
      ['Erstmals tragend', s.erstmals_tragend],
      ['Lagerfähigkeit', s.lagerfaehig],
      ['Herkunft', s.herkunft_jahr||s.herkunft],
      ['Anzahl Bäume', (s.baum_ids||[]).length + ' (' + (s.baum_ids||[]).join(', ') + ')'],
      ['Synonyme', s.synonyme]
    ])}
    ${msHtml}
    ${s.geschmack? `<div class="section-title">Geschmack</div><div class="field">${escHtml(s.geschmack)}</div>`:''}
    ${s.eignung? `<div class="section-title">Eignung</div><div class="field">${escHtml(s.eignung)}</div>`:''}
    ${s.frucht_beschreibung? `<div class="section-title">Frucht</div><div class="field">${escHtml(s.frucht_beschreibung)}</div>`:''}
    ${s.eigenschaften||s.standort_anspruch? `<div class="section-title">Eigenschaften / Standortansprüche</div><div class="field">${escHtml((s.eigenschaften||'')+(s.eigenschaften&&s.standort_anspruch?' ':'')+(s.standort_anspruch||''))}</div>`:''}
    ${s.frucht ? `<div class="section-title" style="cursor:pointer;color:var(--gruen);text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px;" onclick="showGuildPopup('${escAttr(s.sorte||s.name||'')}')">Begleitpflanzungen & Gilden</div><div class="field">${renderGuildSection(s.frucht)}</div>`:''}
    ${!s.geschmack && !s.eignung && !s.eigenschaften && !s.frucht_beschreibung ?'<p class="empty">Für diese Sorte liegt noch keine ausführliche Beschreibung vor.</p>':''}
    ${s.recherchiert? `<div class="quelle-hinweis"><b>Quelle(n):</b> ${s.quelle}${isAdmin() ? '<br>Diese Angaben stammen aus einer Web-Recherche (nicht aus deiner eigenen Tabelle) und sollten anhand der Bäume vor Ort geprüft werden.' : ''}</div>`:''}
  `;
  /* Kaufblock — dieselbe Funktion wie auf den Karten (S1). Im Modal ohne
     `kompakt`, hier ist Platz. */
  const shopHtml = `<div class="section-title">Bestellen</div>`
    + renderShopBlock(s.sorte || sorteName, {quelle: s.quelle, frucht: s.frucht});
  document.getElementById('modal-content').innerHTML = html + shopHtml;
  document.getElementById('modal-content').dataset.modalType = 'sorte';
  document.getElementById('modal-content').dataset.modalId = sorteName;
  document.getElementById('overlay').classList.add('open');
}

function closeModal(){ 
  const o=document.getElementById('overlay');
  o.classList.remove('open');
  o.style.display='';
}
document.getElementById('overlay').addEventListener('click', (e)=>{ if(e.target.id==='overlay') closeModal(); });


/* =========================================================================
   Hinweise an Volkmar und Eingang (v152)
   =========================================================================
   Helfer schreiben am Baum einen Hinweis („Etikett fehlt“, „Sorte stimmt
   nicht“). Volkmar sieht offene Hinweise in der Baumkarte und gesammelt im
   Eingang – der Karte ganz oben im Kataster. Dort stehen auch Funde, die zur
   Übernahme bereit sind, und was Helfer seit dem letzten „Gesehen“
   eingetragen haben (state.protokoll). „Gesehen“ merkt sich jedes Gerät. */
const EINGANG_GESEHEN_KEY = 'hendlberghof_eingang_gesehen';

function hwDatum(iso){
  const d = new Date(iso);
  if(isNaN(d)) return '';
  const heute = new Date();
  const tag = d.toLocaleDateString('de-AT', {day:'numeric', month:'numeric'});
  const zeit = d.toLocaleTimeString('de-AT', {hour:'2-digit', minute:'2-digit'});
  return d.toDateString() === heute.toDateString() ? `heute ${zeit}` : `${tag} ${zeit}`;
}
function offeneHinweise(baumId){
  return Object.entries(state.hinweise || {})
    .filter(([, h]) => h && !h.erledigt && (baumId === undefined || h.baum === baumId))
    .map(([key, h]) => Object.assign({ key }, h))
    .sort((a, b) => String(b.zeit).localeCompare(String(a.zeit)));
}
function renderHinweisBlock(id){
  const offen = offeneHinweise(id);
  const ti = escAttr(id);
  const helfer = typeof isMitarbeiter === 'function' && isMitarbeiter();
  const aufgaben = meineAufgaben(String(id));
  if(!offen.length && !helfer && !aufgaben.length) return '';
  return `<div class="hw-block" id="hw-block">
      ${aufgaben.map(a => aufgabeHtml(a, isAdmin(), String(id))).join('')}
      ${offen.map(h => `<div class="hw-eintrag">
          <div class="hw-text">${escHtml(h.text)}</div>
          <div class="hw-meta">Hinweis von ${escHtml(h.von || 'Helfer')} · ${escHtml(hwDatum(h.zeit))}${isAdmin() ? ` · <button type="button" class="ka-link inline" onclick="hinweisErledigt('${escAttr(h.key)}','${ti}')">erledigt</button>` : ''}</div>
        </div>`).join('')}
      ${helfer ? `<button type="button" class="btn secondary hw-neu" id="hw-neu" onclick="hinweisFormular(true)">Hinweis an Volkmar</button>
        <div class="hw-form" id="hw-form" hidden>
          <textarea id="hw-text" rows="3" placeholder="Was ist dir aufgefallen? Etikett fehlt, Sorte stimmt nicht, Wühlmaus …"></textarea>
          <div class="addlog-knoepfe">
            <button type="button" class="btn" onclick="hinweisSenden('${ti}')">Senden</button>
            <button type="button" class="btn secondary" onclick="hinweisFormular(false)">Abbrechen</button>
          </div>
        </div>` : ''}
    </div>`;
}
function hinweisFormular(auf){
  const f = document.getElementById('hw-form'), k = document.getElementById('hw-neu');
  if(!f || !k) return;
  f.hidden = !auf; k.hidden = !!auf;
  if(auf){ const t = document.getElementById('hw-text'); if(t){ t.value = ''; t.focus(); } }
}
function hinweisNeuZeichnen(id){
  const alt = document.getElementById('hw-block');
  const neu = renderHinweisBlock(id);
  if(alt) alt.outerHTML = neu || '';
}
function hinweisSenden(id){
  const text = ((document.getElementById('hw-text') || {}).value || '').trim();
  if(!text){ showToast('Bitte kurz schreiben, was dir aufgefallen ist.', 'error'); return; }
  if(!state.hinweise) state.hinweise = {};
  const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  state.hinweise[key] = { baum:String(id), text:text.slice(0, 1000), von:(typeof hofWer === 'function' ? hofWer() : 'Helfer'),
    zeit:new Date().toISOString(), erledigt:null };
  saveState();
  hinweisNeuZeichnen(id);
  showToast('Hinweis an Volkmar geschickt', 'success');
}
function hinweisErledigt(key, id){
  const h = (state.hinweise || {})[key];
  if(!h) return;
  state.hinweise[key] = Object.assign({}, h, { erledigt:{ zeit:new Date().toISOString(), von:(typeof hofWer === 'function' ? hofWer() : '') } });
  saveState();
  setUndo('hinweis', { key, vorher:h }, 'Hinweis erledigt');
  if(id !== undefined && document.getElementById('hw-block')) hinweisNeuZeichnen(id);
  if(_katArt === '__eingang') renderBaumTable();
  eingangZahlZeigen();
}

function eingangGesehen(){
  try { return localStorage.getItem(EINGANG_GESEHEN_KEY) || ''; } catch(e){ return ''; }
}
function eingangNeu(){
  const seit = eingangGesehen();
  return Object.values(state.protokoll || {})
    .filter(p => p && p.zeit && p.von !== 'Volkmar' && (!seit || p.zeit > seit))
    .sort((a, b) => String(b.zeit).localeCompare(String(a.zeit)));
}
function eingangBereit(){
  return typeof pruefUebernahmeBereit === 'function' && typeof pruefung !== 'undefined' && pruefung ? pruefUebernahmeBereit().length : 0;
}
function offeneAnfragen(){
  return Object.entries(state.anfragen || {})
    .filter(([, a]) => a && !a.erledigt)
    .map(([key, a]) => Object.assign({ key }, a))
    .sort((a, b) => String(b.zeit).localeCompare(String(a.zeit)));
}
function anfrageErledigt(key){
  const a = (state.anfragen || {})[key];
  if(!a) return;
  state.anfragen[key] = Object.assign({}, a, { erledigt:{ zeit:new Date().toISOString(), von:(typeof hofWer === 'function' ? hofWer() : '') } });
  saveState();
  setUndo('anfrage', { key, vorher:a }, 'Anfrage erledigt');
  if(_katArt === '__eingang') renderBaumTable();
  eingangZahlZeigen();
}
function eingangZahl(){
  if(!isAdmin() || !state) return 0;
  return offeneAnfragen().length + offeneHinweise().length + eingangNeu().length + eingangBereit() + erledigteAufgaben().length;
}
/* Zahl am Personen-Symbol – sichtbar in jedem Reiter. */
function eingangZahlZeigen(){
  const n = isAdmin() ? eingangZahl() : (state && isMitarbeiter() ? meineAufgaben().length : 0);
  if(isAdmin()) erntekalenderBald();
  document.querySelectorAll('.btn-login-toggle').forEach(b => {
    let z = b.querySelector('.nav-zahl');
    if(!n){ if(z) z.remove(); return; }
    if(!z){ z = document.createElement('span'); z.className = 'nav-zahl'; z.setAttribute('aria-hidden', 'true'); b.appendChild(z); }
    z.textContent = n > 99 ? `99+` : String(n);
  });
}
function eingangKarteHtml(){
  const anf = offeneAnfragen().length, hw = offeneHinweise().length, neu = eingangNeu().length, bereit = eingangBereit(), af = erledigteAufgaben().length;
  const teile = [anf ? `${anf} ${anf === 1 ? 'Anfrage' : 'Anfragen'}` : '', hw ? `${hw} ${hw === 1 ? 'Hinweis' : 'Hinweise'}` : '', af ? `${af} ${af === 1 ? 'Aufgabe' : 'Aufgaben'} erledigt` : '', bereit ? `${bereit} zur Übernahme` : '',
    neu ? `${neu} neue ${neu === 1 ? 'Eintragung' : 'Eintragungen'}` : ''].filter(Boolean);
  return `<button type="button" class="kat-art kat-eingang${teile.length ? ' hat-neues' : ''}" onclick="katArtWaehlen('__eingang')">
      <span class="kat-art-name">Eingang${teile.length ? ` <span class="eingang-zahl">${anf + hw + af + neu + bereit}</span>` : ''}</span>
      <span class="kat-art-zahl">${teile.length ? teile.join(' · ') : 'nichts Neues'}</span>${SVG_WEITER}</button>`;
}
const EINGANG_ART = { ernte:'Ernte', beob:'Beobachtung', lage:'Lage' };
function renderEingang(){
  const anfragen = offeneAnfragen();
  const hinweise = offeneHinweise();
  const neu = eingangNeu();
  const bereit = eingangBereit();
  const seit = eingangGesehen();
  const baumText = id => { const t = getTree(id); return t ? `${id} ${baumSortenText(t) || ''}`.trim() : id; };
  const zeile = (id, inhalt) => `<button type="button" class="kat-baum kat-karte" onclick="openBaumModal('${escAttr(id)}')">
      <span class="kat-id">${escHtml(id)}</span><span class="kat-baum-text">${inhalt}</span>${SVG_WEITER}</button>`;
  return `<div class="kat-kopf">
      <button type="button" class="kat-zurueck" onclick="katArtWaehlen('')">${SVG_ZURUECK}<span>Alle Obstarten</span></button>
      <h2 class="kat-titel">Eingang</h2>
      <div class="kat-untertitel">Anfragen von Kunden, Hinweise, Aufgaben, diese Woche im Obstgarten und was Helfer eingetragen haben</div>
    </div>
    <div class="kat-liste eingang">
      <div class="kat-sorte">
        <div class="kat-sorte-kopf"><span>Anfragen von Kunden</span><span>${anfragen.length}</span></div>
        ${anfragen.length ? anfragen.map(a => `<div class="hw-eintrag anf-eintrag">
            <div class="anf-kopf"><b>${escHtml(a.name || '–')}</b> · ${a.art === 'bestellung' ? 'Bestellung' : 'Beratung'} · ${escHtml(hwDatum(a.zeit))}</div>
            <div class="hw-text">${escHtml(a.text || '')}</div>
            <div class="hw-meta">${a.telefon ? `<a href="tel:${escAttr(String(a.telefon).replace(/[^0-9+]/g, ''))}">${escHtml(a.telefon)}</a> · ` : ''}${a.email ? `<a href="mailto:${escAttr(a.email)}?subject=${encodeURIComponent('Deine Anfrage beim Hendlberghof')}">${escHtml(a.email)}</a> · ` : ''}<button type="button" class="ka-link inline" onclick="anfrageErledigt('${escAttr(a.key)}')">erledigt</button></div>
          </div>`).join('') : '<div class="empty">Keine offenen Anfragen.</div>'}
      </div>
      <div class="kat-sorte">
        <div class="kat-sorte-kopf"><span>Hinweise</span><span>${hinweise.length}</span></div>
        ${hinweise.length ? hinweise.map(h => `<div class="hw-eintrag eingang-hw">
            <button type="button" class="ka-link" onclick="openBaumModal('${escAttr(h.baum)}')">${escHtml(baumText(h.baum))}</button>
            <div class="hw-text">${escHtml(h.text)}</div>
            <div class="hw-meta">${escHtml(h.von || 'Helfer')} · ${escHtml(hwDatum(h.zeit))} · <button type="button" class="ka-link inline" onclick="hinweisErledigt('${escAttr(h.key)}')">erledigt</button></div>
          </div>`).join('') : '<div class="empty">Keine offenen Hinweise.</div>'}
      </div>
      ${aufgabenEingangHtml()}
      ${kalWocheHtml()}
      <div class="kat-sorte">
        <div class="kat-sorte-kopf"><span>Aus der Prüfung</span><span>${bereit}</span></div>
        ${bereit ? `<button type="button" class="kat-art" onclick="activateTab('pruefung')">
            <span class="kat-art-name">${bereit} ${bereit === 1 ? 'Baum' : 'Bäume'} zur Übernahme</span>
            <span class="kat-art-zahl">bestätigt oder neu erfasst</span>${SVG_WEITER}</button>` : '<div class="empty">Nichts zu übernehmen.</div>'}
      </div>
      <div class="kat-sorte">
        <div class="kat-sorte-kopf"><span>Neu eingetragen${seit ? ` seit ${escHtml(hwDatum(seit))}` : ''}</span><span>${neu.length}</span></div>
        ${neu.length ? neu.slice(0, 50).map(p => zeile(p.baum,
            `<span class="kat-baum-sorte">${escHtml(EINGANG_ART[p.art] || p.art)}${p.text ? `: ${escHtml(p.text)}` : ''}</span>${escHtml(p.von || 'Helfer')} · ${escHtml(hwDatum(p.zeit))}${getTree(p.baum) ? ` · ${escHtml(baumSortenText(getTree(p.baum)))}` : ''}`)).join('')
          : '<div class="empty">Nichts Neues von Helfern.</div>'}
        ${neu.length ? `<button type="button" class="btn secondary eingang-gesehen" onclick="eingangAllesGesehen()">Alles gesehen</button>` : ''}
      </div>
    </div>`;
}
/* =========================================================================
   Aufgaben an Helfer (v156)
   =========================================================================
   Volkmar legt im Eingang eine Aufgabe an: Text, dazu wahlweise Bäume
   („940–945, 712“), ein Ort und für wen (leer = alle Helfer). Helfer sehen
   „Deine Aufgaben“ oben im Kataster und in der Baumkarte und haken ab.
   Erledigte stehen in Volkmars Eingang, bis er sie ablegt. */
function aufgabeBaeume(text){
  const roh = String(text || '').replace(/\s*[–—-]\s*/g, '-').split(/[,;\s]+/).filter(Boolean);
  const ids = [];
  roh.forEach(teil => {
    const m = teil.match(/^(\d+)-(\d+)$/);
    if(m){
      let a = +m[1], b = +m[2];
      if(a > b) [a, b] = [b, a];
      if(b - a <= 200){ for(let i = a; i <= b; i++) ids.push(String(i)); return; }
    }
    ids.push(teil);
  });
  return [...new Set(ids.map(nr => { const t = baumNachNummer(nr); return t ? String(t.id) : nr; }))];
}
function alleAufgaben(){
  return Object.entries(state.aufgaben || {})
    .filter(([, a]) => a && a.text && !a.abgelegt)
    .map(([key, a]) => Object.assign({ key }, a));
}
function offeneAufgaben(){
  return alleAufgaben().filter(a => !a.erledigt).sort((a, b) => String(a.angelegt).localeCompare(String(b.angelegt)));
}
function erledigteAufgaben(){
  return alleAufgaben().filter(a => a.erledigt).sort((a, b) => String(b.erledigt.zeit).localeCompare(String(a.erledigt.zeit)));
}
/* Für mich: Volkmar sieht alle, Helfer die für alle und die mit ihrem Namen. */
function aufgabeFuerMich(a){
  if(isAdmin()) return true;
  const ich = (typeof hofHelferName === 'function' ? hofHelferName() : '').trim().toLowerCase();
  return !a.fuer || a.fuer.trim().toLowerCase() === ich;
}
function meineAufgaben(baumId){
  return offeneAufgaben().filter(a => aufgabeFuerMich(a) && (baumId === undefined || (a.baeume || []).includes(String(baumId))));
}
function aufgabeHtml(a, admin, baumId){
  const bid = baumId === undefined ? '' : `,'${escAttr(baumId)}'`;
  const baeume = (a.baeume || []).map(id => getTree(id)
    ? `<button type="button" class="ka-link inline" onclick="openBaumModal('${escAttr(id)}')">${escHtml(id)}</button>` : escHtml(id)).join(', ');
  const zusatz = [baeume ? `${(a.baeume || []).length === 1 ? 'Baum' : 'Bäume'} ${baeume}` : '', a.ort ? `Ort: ${escHtml(a.ort)}` : ''].filter(Boolean).join(' · ');
  const meta = a.erledigt
    ? `erledigt von ${escHtml(a.erledigt.von || 'Helfer')} · ${escHtml(hwDatum(a.erledigt.zeit))}`
    : `${a.fuer ? `für ${escHtml(a.fuer)}` : 'für alle'} · ${escHtml(hwDatum(a.angelegt))}`;
  const adminKnopf = !admin ? '' : a.erledigt
    ? ` · <button type="button" class="ka-link inline" onclick="aufgabeAblegen('${escAttr(a.key)}'${bid})">ablegen</button>`
    : ` · <button type="button" class="ka-link inline" onclick="aufgabeAblegen('${escAttr(a.key)}'${bid})">zurückziehen</button>`;
  return `<div class="hw-eintrag af-eintrag${a.erledigt ? ' af-fertig' : ''}">
      <div class="hw-text">${escHtml(a.text)}</div>
      ${zusatz ? `<div class="af-zusatz">${zusatz}</div>` : ''}
      <div class="hw-meta">${meta}${adminKnopf}</div>
      ${!admin && !a.erledigt ? `<button type="button" class="btn secondary af-erledigt" onclick="aufgabeErledigt('${escAttr(a.key)}'${bid})">Erledigt</button>` : ''}
    </div>`;
}
function aufgabeFormularHtml(){
  const orte = [...new Set(getAllTrees().map(t => katStdName(t.standort_zeile)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
  const namen = typeof hofHelferNamen === 'function' ? hofHelferNamen() : [];
  return `<button type="button" class="btn secondary hw-neu" id="af-neu" onclick="aufgabeFormular(true)">Neue Aufgabe</button>
    <div class="hw-form af-form" id="af-form" hidden>
      <textarea id="af-text" rows="2" placeholder="Was ist zu tun? z. B. Etiketten aufhängen"></textarea>
      <input type="text" class="txt" id="af-baeume" placeholder="Bäume, wenn nötig: z. B. 940–945, 712" autocomplete="off">
      <input type="text" class="txt" id="af-ort" list="af-orte" placeholder="Ort, wenn nötig: z. B. Weg 2" autocomplete="off">
      <datalist id="af-orte">${orte.map(o => `<option value="${escAttr(o)}">`).join('')}</datalist>
      <input type="text" class="txt" id="af-fuer" list="af-namen" placeholder="Für wen? Leer = alle Helfer" autocomplete="off">
      <datalist id="af-namen">${namen.map(n => `<option value="${escAttr(n)}">`).join('')}</datalist>
      <div class="addlog-knoepfe">
        <button type="button" class="btn" onclick="aufgabeAnlegen()">Anlegen</button>
        <button type="button" class="btn secondary" onclick="aufgabeFormular(false)">Abbrechen</button>
      </div>
    </div>`;
}
function aufgabeFormular(auf){
  const f = document.getElementById('af-form'), k = document.getElementById('af-neu');
  if(!f || !k) return;
  f.hidden = !auf; k.hidden = !!auf;
  if(auf){ ['af-text', 'af-baeume', 'af-ort', 'af-fuer'].forEach(i => { const e = document.getElementById(i); if(e) e.value = ''; });
    const t = document.getElementById('af-text'); if(t) t.focus(); }
}
function aufgabeAnlegen(){
  const wert = i => ((document.getElementById(i) || {}).value || '').trim();
  const text = wert('af-text');
  if(!text){ showToast('Bitte kurz schreiben, was zu tun ist.', 'error'); return; }
  const baeume = aufgabeBaeume(wert('af-baeume'));
  const fremd = baeume.filter(id => !getTree(id));
  if(!state.aufgaben) state.aufgaben = {};
  const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  state.aufgaben[key] = { text:text.slice(0, 1000), baeume, ort:wert('af-ort').slice(0, 120), fuer:wert('af-fuer').slice(0, 60),
    angelegt:new Date().toISOString(), von:(typeof hofWer === 'function' ? hofWer() : 'Volkmar'), erledigt:null };
  saveState();
  renderBaumTable();
  showToast(fremd.length ? `Aufgabe angelegt. Unbekannte Nummer: ${fremd.join(', ')}` : 'Aufgabe angelegt – Helfer sehen sie beim nächsten Abgleich', fremd.length ? 'error' : 'success', fremd.length ? 6000 : 3000);
}
function aufgabeNachAenderung(baumId){
  if(baumId !== undefined && document.getElementById('hw-block')) hinweisNeuZeichnen(baumId);
  renderBaumTable();
  eingangZahlZeigen();
}
function aufgabeErledigt(key, baumId){
  const a = (state.aufgaben || {})[key];
  if(!a) return;
  state.aufgaben[key] = Object.assign({}, a, { erledigt:{ zeit:new Date().toISOString(), von:(typeof hofWer === 'function' ? hofWer() : 'Helfer') } });
  saveState();
  setUndo('aufgabe', { key, vorher:a }, 'Aufgabe erledigt');
  aufgabeNachAenderung(baumId);
}
function aufgabeAblegen(key, baumId){
  const a = (state.aufgaben || {})[key];
  if(!a) return;
  state.aufgaben[key] = Object.assign({}, a, { abgelegt:new Date().toISOString() });
  saveState();
  setUndo('aufgabe', { key, vorher:a }, a.erledigt ? 'Aufgabe abgelegt' : 'Aufgabe zurückgezogen');
  aufgabeNachAenderung(baumId);
}
function aufgabenErledigteAblegen(){
  const fertig = erledigteAufgaben();
  if(!fertig.length) return;
  const jetzt = new Date().toISOString();
  fertig.forEach(a => { state.aufgaben[a.key] = Object.assign({}, state.aufgaben[a.key], { abgelegt:jetzt }); });
  saveState();
  aufgabeNachAenderung();
  showToast(`${fertig.length} erledigte Aufgaben abgelegt`, 'success');
}
/* =========================================================================
   Erntekalender und „Diese Woche im Obstgarten“ (v157)
   =========================================================================
   Beschlossen 26.10.2026: nur für Volkmar, als Wochenübersicht (Montag 7 Uhr
   per Mail, dazu im Eingang), nur ausgepflanzte Bäume, je Sorte:
   - Pflücken: Holunder-Vorhersage aus den eigenen Ernten, sonst Mittel der
     eigenen Ernten, sonst laut Beschreibung (Pflückwert „10,5“).
   - Genussreife ab/bis (Monate aus genuss_von/genuss_bis), nur für Sorten,
     die in dem Jahr geerntet wurden – und ab der eigenen Ernte gerechnet:
     War die Ernte früher oder später als erwartet, verschiebt sich das Fenster.
   Der Kalender liegt als kataster_erinnerung „kalender“ am Server; daraus
   schreibt der Server montags die Mail. */
const _KAL_TAG = 864e5;
function kalIso(d){ return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function kalAusIso(iso){ const [j, m, t] = String(iso).split('-').map(Number); return new Date(j, (m || 1) - 1, t || 1); }
function kalPflueckDatum(wert, jahr){
  let w = String(wert || '').trim();
  if(/^\d{1,2}$/.test(w)) w = `${w},5`;
  if(!/^\d{1,2},\d$/.test(w)) return null;
  const tag = pfluckWertToTag(w, jahr);
  return tag ? new Date(jahr, 0, tag) : null;
}
function erntekalender(){
  const jetzt = new Date(), jahr = jetzt.getFullYear();
  const sorten = {};
  getAllTrees().forEach(t => {
    /* Waldgarten zählt mit: durchgewurzelt, trägt schon (Volkmar 19.11.2026) */
    if((!t.ausgepflanzt && !(typeof istWaldgarten === 'function' && istWaldgarten(t))) || t.id_placeholder) return;
    baumSorten(t).forEach(s => {
      if(!s.sorte || s.zustand === 'ausgefallen') return;
      const e = sorten[s.sorte] || (sorten[s.sorte] = { sorte:s.sorte, baeume:[], bspBaum:null, ernten:{} });
      e.baeume.push(String(s.nr || t.id));
      if(s.haupt){
        if(!e.bspBaum) e.bspBaum = t;
        (state.ernten[t.id] || []).forEach(x => { const j = String(x.datum || '').slice(0, 4);
          if(/^\d{4}$/.test(j) && (!e.ernten[j] || x.datum < e.ernten[j])) e.ernten[j] = String(x.datum).slice(0, 10); });
      }
    });
  });
  const ereignisse = [];
  Object.values(sorten).forEach(e => {
    const b = e.bspBaum || {};
    const info = mitSorte(getSorte(e.sorte), { pflueckzeitpunkt:b.pflueckzeitpunkt, pflueck_reifezeit:b.pflueck_reifezeit, genuss_von:b.genuss_von, genuss_bis:b.genuss_bis });
    const baeume = e.baeume.sort((a, c) => a.localeCompare(c, 'de', {numeric:true}));
    const erwartet = j => {
      const vh = j === jahr ? predictErnte(e.sorte) : null;
      if(vh) return { datum:kalPflueckDatum(vh.wert, j), quelle:'holunder' };
      const mi = calcPfluckMittel(e.sorte);
      if(mi) return { datum:kalPflueckDatum(mi.wert, j), quelle:'ernten' };
      return { datum:kalPflueckDatum(info.pflueckzeitpunkt || info.pflueck_reifezeit, j), quelle:'beschreibung' };
    };
    const p = erwartet(jahr);
    if(p.datum) ereignisse.push({ art:'pflueck', datum:kalIso(p.datum), sorte:e.sorte, baeume, quelle:p.quelle });
    const von = parseInt(info.genuss_von, 10), bis = parseInt(info.genuss_bis, 10);
    if(!(von >= 1 && von <= 12 && bis >= 1 && bis <= 12)) return;
    [jahr - 1, jahr].forEach(j => {
      const geerntet = e.ernten[String(j)];
      if(!geerntet) return;
      const ew = erwartet(j).datum;
      const pm = ew ? ew.getMonth() + 1 : von;
      let ab = new Date(von < pm - 1 ? j + 1 : j, von - 1, 1);
      let ende = new Date(ab.getFullYear() + (bis < von ? 1 : 0), bis, 0);
      if(ew){ const verschub = Math.round((kalAusIso(geerntet) - ew) / _KAL_TAG);
        ab = new Date(ab.getTime() + verschub * _KAL_TAG); ende = new Date(ende.getTime() + verschub * _KAL_TAG); }
      ereignisse.push({ art:'genuss_ab', datum:kalIso(ab), sorte:e.sorte, baeume, quelle:'ernten' });
      ereignisse.push({ art:'genuss_bis', datum:kalIso(ende), sorte:e.sorte, baeume, quelle:'ernten' });
    });
  });
  return ereignisse.sort((a, c) => a.datum.localeCompare(c.datum) || a.sorte.localeCompare(c.sorte, 'de'));
}
/* Beim Admin ablegen, nur wenn sich etwas geändert hat (sonst Abgleich ohne Ende). */
let _kalTimer = null;
function erntekalenderBald(){
  clearTimeout(_kalTimer);
  _kalTimer = setTimeout(() => {
    if(!isAdmin() || !state || !window.__dataReady) return;
    let ereignisse;
    try { ereignisse = erntekalender(); } catch(e){ console.warn('Erntekalender', e); return; }
    if(!state.erinnerung) state.erinnerung = {};
    const alt = state.erinnerung.kalender;
    if(alt && JSON.stringify(alt.ereignisse) === JSON.stringify(ereignisse)) return;
    state.erinnerung.kalender = { stand:new Date().toISOString(), ereignisse };
    saveState();
  }, 3000);
}
const KAL_QUELLE = { ernten:'aus deinen Ernten', holunder:'Holunder-Vorhersage', beschreibung:'laut Beschreibung' };
function kalWocheTeile(){
  const heute = new Date();
  const mo = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - ((heute.getDay() + 6) % 7));
  const plus = n => kalIso(new Date(mo.getFullYear(), mo.getMonth(), mo.getDate() + n));
  const a = kalIso(mo), w1 = plus(7), w2 = plus(14);
  const teile = { pflueck:[], pflueck_bald:[], genuss_ab:[], genuss_bis:[] };
  erntekalender().forEach(e => {
    if(e.art === 'pflueck' && e.datum >= a && e.datum < w1) teile.pflueck.push(e);
    else if(e.art === 'pflueck' && e.datum >= w1 && e.datum < w2) teile.pflueck_bald.push(e);
    else if(e.art === 'genuss_ab' && e.datum >= a && e.datum < w1) teile.genuss_ab.push(e);
    else if(e.art === 'genuss_bis' && e.datum >= a && e.datum < w2) teile.genuss_bis.push(e);
  });
  return teile;
}
function kalWocheHtml(){
  let teile;
  try { teile = kalWocheTeile(); } catch(e){ return ''; }
  const TITEL = { pflueck:'Pflücken diese Woche', pflueck_bald:'Pflücken nächste Woche', genuss_ab:'Jetzt genussreif (aus dem Lager)', genuss_bis:'Genussreife endet bald' };
  const wtag = iso => { const d = kalAusIso(iso); return `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };
  const gruppen = Object.keys(TITEL).filter(k => teile[k].length).map(k => `<div class="kal-gruppe">${TITEL[k]}</div>
      ${teile[k].map(e => `<div class="hw-eintrag kal-eintrag">
          <div class="hw-text"><button type="button" class="ka-link inline" onclick="openSortenModal('${escAttr(e.sorte)}')">${escHtml(e.sorte)}</button> · ${escHtml(wtag(e.datum))}</div>
          <div class="hw-meta">${e.baeume.slice(0, 12).map(id => getTree(id) ? `<button type="button" class="ka-link inline" onclick="openBaumModal('${escAttr(id)}')">${escHtml(id)}</button>` : escHtml(id)).join(', ')}${e.baeume.length > 12 ? ' …' : ''} · ${escHtml(KAL_QUELLE[e.quelle] || '')}</div>
        </div>`).join('')}`).join('');
  return `<div class="kat-sorte">
      <div class="kat-sorte-kopf"><span>Diese Woche im Obstgarten</span><span></span></div>
      ${gruppen || '<div class="empty">Diese und nächste Woche steht nichts an.</div>'}
      <div class="hw-meta kal-hinweis">Jeden Montag ab 7 Uhr auch als Mail an den Hof.</div>
    </div>`;
}

function aufgabenEingangHtml(){
  const offen = offeneAufgaben(), fertig = erledigteAufgaben();
  return `<div class="kat-sorte">
      <div class="kat-sorte-kopf"><span>Aufgaben an Helfer</span><span>${fertig.length ? `${fertig.length} erledigt · ` : ''}${offen.length} offen</span></div>
      ${fertig.map(a => aufgabeHtml(a, true)).join('')}
      ${fertig.length > 1 ? `<button type="button" class="btn secondary eingang-gesehen" onclick="aufgabenErledigteAblegen()">Alle erledigten ablegen</button>` : ''}
      ${offen.map(a => aufgabeHtml(a, true)).join('')}
      ${aufgabeFormularHtml()}
    </div>`;
}
function aufgabenKarteHtml(){
  const n = meineAufgaben().length;
  return `<button type="button" class="kat-art kat-eingang${n ? ' hat-neues' : ''}" onclick="katArtWaehlen('__aufgaben')">
      <span class="kat-art-name">Deine Aufgaben${n ? ` <span class="eingang-zahl">${n}</span>` : ''}</span>
      <span class="kat-art-zahl">${n ? `${n} offen` : 'nichts offen'}</span>${SVG_WEITER}</button>`;
}
function renderAufgabenHelfer(){
  const meine = meineAufgaben();
  return `<div class="kat-kopf">
      <button type="button" class="kat-zurueck" onclick="katArtWaehlen('')">${SVG_ZURUECK}<span>Alle Obstarten</span></button>
      <h2 class="kat-titel">Deine Aufgaben</h2>
      <div class="kat-untertitel">von Volkmar · tippe „Erledigt“, wenn du fertig bist</div>
    </div>
    <div class="kat-liste eingang">
      <div class="kat-sorte">
        ${meine.length ? meine.map(a => aufgabeHtml(a, false)).join('') : '<div class="empty">Gerade ist nichts offen. Danke!</div>'}
      </div>
    </div>`;
}

function eingangAllesGesehen(){
  try { localStorage.setItem(EINGANG_GESEHEN_KEY, new Date().toISOString()); } catch(e){}
  renderBaumTable();
  eingangZahlZeigen();
}
