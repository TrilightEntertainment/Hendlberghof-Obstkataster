/* ---------- Auswahlfelder: Tippknöpfe und Auswahlblatt (v160, Volkmar 20.11.2026) ----------
   Am iPhone öffnete jedes Feld mit Vorschlägen die Tastatur, die Vorschläge
   standen klein darüber. Jetzt:
   - data-aw="knoepfe": das Feld zeigt nur den Wert; ein Tipp klappt die
     häufigsten Werte als Knöpfe auf (seit v163), ein zweiter wählt.
     „andere …“ öffnet das Auswahlblatt mit allen Werten, Suche und „neu“.
   - data-aw="jahre":   wie knoepfe, aber nur die letzten drei Jahre als Knöpfe
     (dazu Werte wie „unbekannt“), ältere über „früher …“.
   - data-aw="blatt":   für lange Listen (Sorte). Das Feld öffnet das Blatt.
   Das eigentliche Feld (input oder select) bleibt im Formular und behält
   seinen Namen. Speichern und alle Handler lesen es wie bisher; ein Tipp setzt
   seinen Wert und löst input und change aus wie eine Eingabe.
   Optional: data-aw-feld="sorte" zeigt im Blatt die Zahl der Bäume,
   data-aw-leer="…" erklärt, was ein leeres Feld bedeutet.
   Eingerichtet wird von selbst, sobald ein solches Feld im Dokument erscheint
   (MutationObserver) – kein Aufruf nach dem Zeichnen nötig.
   Datei steht am Ende der Ladereihenfolge und braucht nur escHtml/escAttr (kern.js)
   und getAllTrees() (erst beim Öffnen des Blatts). */

const AW_KNOEPFE = 8;
const AW_JAHRE = 3;
const AW_BLATT_ERST = 10;

function awSuchform(s){
  return String(s == null ? '' : s).toLowerCase()
    .replace(/ä|ae/g, 'a').replace(/ö|oe/g, 'o').replace(/ü|ue/g, 'u').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ').trim()
    /* Mehrzahl und Endungen: „Birnen“ findet „Birne“, „Äpfel“ findet „Apfel“. */
    .split(' ').map(w => w.length > 4 ? w.replace(/(en|er|e|n|s)$/, '') : w).join(' ');
}
const awIstJahr = w => /^\d{4}$/.test(String(w));

/* Alle Werte des Felds: bei select die Optionen, bei input die Vorschlagsliste. */
function awOptionen(el){
  let roh;
  if(el.tagName === 'SELECT'){
    roh = Array.from(el.options).filter(o => o.value !== '').map(o => ({ wert:o.value, text:o.textContent.trim() }));
  } else {
    const dl = document.getElementById(el.dataset.awListe || el.getAttribute('list') || '');
    roh = dl ? Array.from(dl.options).map(o => o.value).filter(Boolean).map(w => ({ wert:w, text:w })) : [];
    if(el.dataset.aw === 'jahre'){
      const jahre = [];
      for(let j = new Date().getFullYear(); j >= 2000; j--) jahre.push({ wert:String(j), text:String(j) });
      roh = jahre.concat(roh.filter(o => !awIstJahr(o.wert)));
    }
  }
  const gesehen = new Set();
  return roh.filter(o => { const k = o.wert.toLowerCase(); if(gesehen.has(k)) return false; gesehen.add(k); return true; });
}
function awFrei(el){ return el.tagName !== 'SELECT'; }
function awLeerErlaubt(el){ return el.tagName !== 'SELECT' || Array.from(el.options).some(o => o.value === ''); }
function awTitel(el){
  if(el.getAttribute('aria-label')) return el.getAttribute('aria-label');
  const lb = el.closest('label');
  if(lb) return (lb.childNodes[0] && lb.childNodes[0].textContent || '').trim();
  const vor = el.parentNode && el.parentNode.querySelector('label');
  return vor ? vor.textContent.trim() : 'Auswahl';
}
function awTextZu(el, wert){
  if(el.tagName === 'SELECT'){
    const o = Array.from(el.options).find(x => x.value === wert);
    if(o) return o.textContent.trim();
  }
  return wert;
}

/* Wert setzen wie eine Eingabe: dieselben Ereignisse, dieselben Handler. */
function awSetzen(el, wert){
  el.value = wert;
  el.dispatchEvent(new Event('input', { bubbles:true }));
  el.dispatchEvent(new Event('change', { bubbles:true }));
}

/* ---------- Knöpfe ---------- */
function awKnoepfeHtml(el){
  const alle = awOptionen(el);
  const wert = el.value;
  const jahre = el.dataset.aw === 'jahre';
  /* Bei Jahren als Knopf nur feste Werte der Auswahlliste („unbekannt“),
     nicht was irgendwann ins Textfeld getippt wurde – das steht im Blatt. */
  const fest = el.tagName === 'SELECT' ? alle.filter(o => !awIstJahr(o.wert)) : [];
  let knoepfe = jahre
    ? fest.concat(alle.filter(o => awIstJahr(o.wert)).slice(0, AW_JAHRE))
    : alle.slice(0, AW_KNOEPFE);
  if(wert && !knoepfe.some(o => o.wert.toLowerCase() === wert.toLowerCase()))
    knoepfe = [{ wert, text:awTextZu(el, wert), extra:true }].concat(knoepfe);
  /* Jahre absteigend, auch wenn der gesetzte Wert älter ist. */
  if(jahre) knoepfe = knoepfe.filter(o => !awIstJahr(o.wert))
    .concat(knoepfe.filter(o => awIstJahr(o.wert)).sort((a, b) => b.wert - a.wert));
  const mehr = awFrei(el) || alle.length > knoepfe.length;
  const leer = !wert && el.dataset.awLeer ? `<span class="aw-leer">leer = ${escHtml(el.dataset.awLeer)}</span>` : '';
  return knoepfe.map(o => {
    const an = wert && o.wert.toLowerCase() === wert.toLowerCase();
    return `<button type="button" class="aw-k" data-wert="${escAttr(o.wert)}"${o.extra ? ' data-aw-extra="1"' : ''} aria-pressed="${an ? 'true' : 'false'}">${escHtml(o.text)}</button>`;
  }).join('')
    + (mehr ? `<button type="button" class="aw-k aw-mehr" data-aw-mehr="1">${jahre ? 'früher …' : 'andere …'}</button>` : '')
    /* Ohne Blatt (kurze Auswahlliste) braucht es einen eigenen Weg zum Leeren. */
    + (!mehr && wert && awLeerErlaubt(el) ? `<button type="button" class="aw-k aw-mehr" data-aw-leeren="1" data-wert="">leeren</button>` : '')
    + leer;
}
/* Was das zugeklappte Feld zeigt: den Wert, sonst einen blassen Hinweis. */
function awFeldText(el){
  if(el.value) return { text:awTextZu(el, el.value), leer:false };
  const leerOpt = el.tagName === 'SELECT' && Array.from(el.options).find(o => o.value === '');
  const t = el.dataset.awLeer || el.getAttribute('placeholder')
    || (leerOpt && leerOpt.textContent.trim() !== '–' ? leerOpt.textContent.trim() : '') || 'wählen';
  return { text:t, leer:true };
}
function awAbgleichen(el){
  const box = el._awBox;
  if(box) box.innerHTML = awKnoepfeHtml(el);
  const feld = el._awFeld;
  if(feld){
    const f = awFeldText(el);
    feld.textContent = f.text;
    feld.classList.toggle('aw-feld-leer', f.leer);
    feld.setAttribute('aria-label', `${awTitel(el)}: ${f.leer ? 'nichts gewählt' : f.text}`);
  }
}

/* v163 (Volkmar 20.11.2026): Alle Knöpfe offen war unübersichtlich. Das Feld
   ist zu und zeigt nur seinen Wert; ein Tipp klappt die Knöpfe darunter auf –
   über den folgenden Feldern, ohne das Formular zu verschieben –, die Wahl
   klappt sie wieder zu. Immer nur ein Feld offen. */
let _awOffen = null;
function awZuklappen(){
  const el = _awOffen;
  _awOffen = null;
  if(!el) return;
  if(el._awBox) el._awBox.hidden = true;
  if(el._awFeld) el._awFeld.setAttribute('aria-expanded', 'false');
}
function awAufklappen(el){
  if(_awOffen === el){ awZuklappen(); return; }
  awZuklappen();
  const box = el._awBox, feld = el._awFeld;
  if(!box || !feld) return;
  /* Bezug ist das Raster bzw. die Zeile, damit die Knöpfe die volle Breite haben. */
  const anker = el.closest('.edit-form, .pr-angaben-raster, .pr-fund-raster, .pr-zeile') || feld.parentElement;
  anker.classList.add('aw-anker');
  box.hidden = false;
  feld.setAttribute('aria-expanded', 'true');
  _awOffen = el;
  box.style.top = `${Math.round(feld.getBoundingClientRect().bottom - anker.getBoundingClientRect().top + 4)}px`;
  if(box.scrollIntoView) box.scrollIntoView({ block:'nearest' });
}
document.addEventListener('click', ev => {
  if(_awOffen && !ev.target.closest('.aw, .aw-feld')) awZuklappen();
});
document.addEventListener('keydown', ev => {
  if(ev.key === 'Escape' && _awOffen && !_awBlatt){
    const feld = _awOffen._awFeld;
    awZuklappen();
    if(feld) feld.focus();
  }
});

/* Programmatisch gesetzte Werte (Sorte füllt Obstart, Herkunft füllt Sorte …)
   sollen die Knöpfe mitziehen, ohne dass jede dieser Stellen davon weiß:
   Der value-Setter dieses einen Felds meldet sich nach dem Setzen. */
function awWertBeobachten(el){
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const d = Object.getOwnPropertyDescriptor(proto, 'value');
  if(!d || !d.set) return;
  Object.defineProperty(el, 'value', {
    configurable:true,
    get(){ return d.get.call(this); },
    set(v){ d.set.call(this, v); awAbgleichen(this); }
  });
}

function awEinrichten(el){
  el.dataset.awBereit = '1';
  /* Ohne list-Attribut zeigt Safari keine eigene Vorschlagsleiste mehr. */
  if(el.getAttribute('list')){ el.dataset.awListe = el.getAttribute('list'); el.removeAttribute('list'); }
  if(el.dataset.aw === 'blatt'){
    el.readOnly = true;
    el.classList.add('aw-blatt-feld');
    el.addEventListener('click', () => awBlattOeffnen(el, el));
    el.addEventListener('keydown', ev => {
      if(ev.key === 'Enter' || ev.key === ' ' || ev.key === 'ArrowDown'){ ev.preventDefault(); awBlattOeffnen(el, el); }
    });
    return;
  }
  const feld = document.createElement('button');
  feld.type = 'button';
  feld.className = 'aw-feld';
  feld.setAttribute('aria-expanded', 'false');
  const box = document.createElement('div');
  box.className = 'aw';
  box.hidden = true;
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', awTitel(el));
  el.classList.add('aw-versteckt');
  el.insertAdjacentElement('afterend', feld);
  feld.insertAdjacentElement('afterend', box);
  el._awBox = box;
  el._awFeld = feld;
  feld.addEventListener('click', ev => { ev.preventDefault(); awAufklappen(el); });
  awWertBeobachten(el);
  el.addEventListener('change', () => awAbgleichen(el));
  box.addEventListener('click', ev => {
    const k = ev.target.closest('.aw-k');
    if(!k) return;
    ev.preventDefault();
    if(k.dataset.awMehr){ awZuklappen(); awBlattOeffnen(el, el._awFeld); return; }
    awZuklappen();
    /* Der gewählte Knopf noch einmal: nur zuklappen, nichts ändern (v163).
       Leeren geht über „leeren“ bzw. im Blatt über „Feld leeren“. */
    if(k.getAttribute('aria-pressed') === 'true') return;
    awSetzen(el, k.dataset.awLeeren ? '' : k.dataset.wert);
  });
  awAbgleichen(el);
}

function awAufwerten(){
  document.querySelectorAll('[data-aw]:not([data-aw-bereit])').forEach(awEinrichten);
}

/* ---------- Auswahlblatt ---------- */
let _awBlatt = null;   // { el, zurueck, alle, zahl, alleZeigen }

function awBlattOeffnen(el, zurueck){
  awBlattSchliessen();
  const zahl = {};
  if(el.dataset.awFeld && typeof getAllTrees === 'function'){
    const f = el.dataset.awFeld;
    getAllTrees().forEach(t => { const w = String(t[f] || '').trim().toLowerCase(); if(w) zahl[w] = (zahl[w] || 0) + 1; });
  }
  _awBlatt = { el, zurueck, alle:awOptionen(el), zahl, alleZeigen:false };
  const titel = awTitel(el);
  const hg = document.createElement('div');
  hg.id = 'aw-blatt';
  hg.className = 'aw-blatt-hg';
  hg.innerHTML = `
    <div class="aw-blatt" role="dialog" aria-modal="true" aria-label="${escAttr(titel)} wählen">
      <div class="aw-blatt-kopf">
        <span class="aw-blatt-titel">${escHtml(titel)}</span>
        <button type="button" class="aw-zu" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
      </div>
      <div class="aw-suche-zeile">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5"/><line x1="16" y1="16" x2="20.5" y2="20.5"/></svg>
        <input type="search" class="aw-suche" placeholder="${awFrei(el) ? 'Suchen oder neu eintippen' : 'Suchen'}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" aria-label="${escAttr(titel)} suchen">
      </div>
      <div class="aw-liste" role="listbox" aria-label="${escAttr(titel)}"></div>
    </div>`;
  document.body.appendChild(hg);
  const suche = hg.querySelector('.aw-suche');
  hg.addEventListener('click', ev => {
    if(ev.target === hg || ev.target.closest('.aw-zu')){ awBlattSchliessen(); return; }
    const z = ev.target.closest('.aw-zeile');
    if(!z) return;
    if(z.dataset.awAlle){ _awBlatt.alleZeigen = true; awBlattListe(); return; }
    awBlattWaehlen(z.dataset.wert);
  });
  suche.addEventListener('input', awBlattListe);
  suche.addEventListener('keydown', ev => {
    if(ev.key !== 'Enter') return;
    ev.preventDefault();
    /* Eingabetaste = oberste Zeile: ein Treffer, sonst „… übernehmen“. */
    const erste = hg.querySelector('.aw-zeile[data-wert]');
    if(erste && suche.value.trim()) awBlattWaehlen(erste.dataset.wert);
  });
  document.addEventListener('keydown', awBlattTaste, true);
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize', awBlattLage);
    window.visualViewport.addEventListener('scroll', awBlattLage);
  }
  awBlattListe();
  awBlattLage();
  /* Ohne Tastatur öffnen, damit die Liste sichtbar bleibt; am Rechner gleich ins Suchfeld. */
  if(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) suche.focus();
  else { const b = hg.querySelector('.aw-blatt'); b.setAttribute('tabindex', '-1'); b.focus({ preventScroll:true }); }
}

function awBlattListe(){
  const b = _awBlatt;
  const hg = document.getElementById('aw-blatt');
  if(!b || !hg) return;
  const el = b.el;
  const roh = hg.querySelector('.aw-suche').value.trim();
  const q = awSuchform(roh);
  const wert = el.value;
  let treffer = b.alle;
  if(q){
    const passt = b.alle.filter(o => awSuchform(o.text).includes(q));
    treffer = passt.filter(o => awSuchform(o.text).startsWith(q)).concat(passt.filter(o => !awSuchform(o.text).startsWith(q)));
  }
  const gekuerzt = !q && !b.alleZeigen && treffer.length > AW_BLATT_ERST + 2;
  const zeigen = gekuerzt ? treffer.slice(0, AW_BLATT_ERST) : treffer;
  const genau = roh && b.alle.some(o => o.wert.toLowerCase() === roh.toLowerCase() || o.text.toLowerCase() === roh.toLowerCase());
  const zeile = o => {
    const an = wert && o.wert.toLowerCase() === wert.toLowerCase();
    const n = b.zahl[o.wert.toLowerCase()];
    return `<button type="button" class="aw-zeile" role="option" data-wert="${escAttr(o.wert)}" aria-selected="${an ? 'true' : 'false'}">
        <span>${escHtml(o.text)}</span>${n ? `<span class="aw-zahl">${n} ${n === 1 ? 'Baum' : 'Bäume'}</span>` : ''}</button>`;
  };
  /* Treffer zuerst: Wer „boschung“ tippt, meint meist „Böschung 2“, nicht einen neuen Wert. */
  hg.querySelector('.aw-liste').innerHTML =
    zeigen.map(zeile).join('')
    + (roh && awFrei(el) && !genau ? `<button type="button" class="aw-zeile aw-neu" data-wert="${escAttr(roh)}">„${escHtml(roh)}“ als neuen Wert übernehmen</button>` : '')
    + (gekuerzt ? `<button type="button" class="aw-zeile aw-alle" data-aw-alle="1">Alle ${treffer.length} zeigen</button>` : '')
    + (q && !treffer.length && !awFrei(el) ? `<p class="aw-nichts">Nichts gefunden.</p>` : '')
    + (wert && awLeerErlaubt(el) && !roh ? `<button type="button" class="aw-zeile aw-leeren" data-wert="">Feld leeren</button>` : '');
}

function awBlattWaehlen(wert){
  const b = _awBlatt;
  if(!b) return;
  awBlattSchliessen();
  awSetzen(b.el, wert);
}

function awBlattTaste(ev){
  if(ev.key === 'Escape' && _awBlatt){ ev.stopPropagation(); ev.preventDefault(); awBlattSchliessen(); }
}

/* Am iPhone schiebt die Tastatur nur den sichtbaren Ausschnitt; das Blatt
   bleibt sonst dahinter. Deshalb an visualViewport ausrichten. */
function awBlattLage(){
  const blatt = document.querySelector('#aw-blatt .aw-blatt');
  const vv = window.visualViewport;
  if(!blatt || !vv) return;
  const unten = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  blatt.style.bottom = `${Math.round(unten)}px`;
  blatt.style.maxHeight = `${Math.round(vv.height * 0.85)}px`;
}

function awBlattSchliessen(){
  const hg = document.getElementById('aw-blatt');
  if(hg) hg.remove();
  document.removeEventListener('keydown', awBlattTaste, true);
  if(window.visualViewport){
    window.visualViewport.removeEventListener('resize', awBlattLage);
    window.visualViewport.removeEventListener('scroll', awBlattLage);
  }
  const b = _awBlatt;
  _awBlatt = null;
  /* Zurück dorthin, wo das Blatt geöffnet wurde. */
  if(b && b.zurueck && document.contains(b.zurueck)){
    try { b.zurueck.focus({ preventScroll:true }); } catch(e) { /* ältere Browser */ }
  }
}

new MutationObserver(awAufwerten).observe(document.body, { childList:true, subtree:true });
awAufwerten();
