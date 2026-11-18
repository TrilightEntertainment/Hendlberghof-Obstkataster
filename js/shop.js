/* shop.js — Hendlberghof Obstdatenbank
   Bestellliste, Bestellhistorie, PDF-Ausgabe, Offline-Hinweis

   Aus einer einzelnen Datei herausgeloest (F6). Die Ladereihenfolge in
   index.html entspricht exakt der frueheren Reihenfolge im Script-Block und
   darf nicht veraendert werden: Ueber Dateigrenzen hinweg gibt es kein
   Hoisting mehr, und start.js setzt window.__dataReadyPromise, das berater.js
   beim Laden bereits liest. */

/* ─── BESTELLLISTE ──────────────────────────────────────────────────────────── */

/* Arbeitskopie der Lieferanten-Merklisten in der flachen Form, mit der die
   Bestelloberfläche seit jeher arbeitet. Die Wahrheit steht in state.merklisten;
   diese Liste wird daraus aufgebaut und von saveCart() zurückgeschrieben.

   Damit hat der Warenkorb dieselbe Reichweite wie alles andere: Er liegt in state,
   geht über Firestore auf alle Geräte und steckt im Monatsbackup. Vorher lag er
   allein im localStorage dieses einen Browsers.

   REGEL: Jede Änderung an bestellListe MUSS von saveCart() gefolgt werden — sonst
   bleibt sie in der Arbeitskopie hängen und ist beim nächsten Laden weg. */
let bestellListe = [];

function ladeMerklisten(){
  bestellListe = merkPositionenFlach();
  updateCartBadge();
}

function saveCart(){
  schreibeMerklistenZurueck(bestellListe);
  saveState();
}

function updateCartBadge(){
  const badge=document.getElementById('cart-badge');
  if(!badge) return;
  /* Zaehlt beide Merklisten-Arten: Lieferantenpositionen und die Wuensche zur
     Eigenproduktion. Vorher nur bestellListe.length — seit S1 koennen Eintraege
     auch im Fach `eigen` landen und blieben sonst ungezaehlt.

     Bewusst NICHT ueber merkAnzahl(): Das liest state.merklisten, und drei
     Aufrufer aktualisieren das Abzeichen vor saveCart(). Dann zeigte es einen
     Eintrag zu wenig. Hier zaehlt die Arbeitskopie, die immer aktuell ist —
     damit ist die Reihenfolge der Aufrufe gleichgueltig. */
  const eigen = (merklistenTopf()[MERKLISTE_EIGEN] || {}).konfigurationen || [];
  const n = (Array.isArray(bestellListe) ? bestellListe.length : 0) + eigen.length;
  badge.textContent=n;
  badge.style.display=n>0?'inline':'none';
}

function addToBestellliste(sorteName, preisInfo) {
  const existing = bestellListe.find(e => e.sorte === sorteName && e.qid === preisInfo.qid);
  if(existing) { existing.menge += 1; }
  else {
    bestellListe.push({
      sorte: sorteName,
      qid: preisInfo.qid,
      quelle: preisInfo.quelle,
      email: preisInfo.email,
      unterlage: preisInfo.unterlage||'',
      alter: preisInfo.alter||'',
      preis: preisInfo.preis,
      mwst_satz: 13,
      menge: 1
    });
  }
  openBestelllisteModal();
  updateCartBadge();
  saveCart();
}

function removeFromBestellliste(idx) {
  const kf = _bestellFeldWerte();
  bestellListe.splice(idx, 1);
  renderBestellModalContent();
  _restoreBestellFelder(kf);
  updateCartBadge();
  saveCart();
}

function updateBestellMenge(idx, menge) {
  menge = parseInt(menge) || 0;
  const kf = _bestellFeldWerte();
  if(menge <= 0) { bestellListe.splice(idx, 1); }
  else { bestellListe[idx].menge = menge; }
  renderBestellModalContent();
  _restoreBestellFelder(kf);
  updateCartBadge();
  saveCart();
}

function openBestelllisteModal() {
  renderBestellModalContent();
  document.getElementById('overlay').classList.add('open');
}

function renderBestellModalContent() {
  const grouped = {};
  bestellListe.forEach((e,i)=>{
    if(!grouped[e.qid]) grouped[e.qid] = { quelle: e.quelle, email: e.email, items:[] };
    grouped[e.qid].items.push({...e, idx:i});
  });
  const today = new Date().toLocaleDateString('de-AT',{day:'2-digit',month:'2-digit',year:'numeric'});
  let html = '<div style="max-width:560px;">';
  html += '<button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>';
  html += '<h2 style="font-family:var(--font-heading);color:var(--dark);margin:0 0 12px;">Meine Listen &mdash; '+today+'</h2>';

  html += '<div class="section-title">Kontakt</div>';
  html += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:12px;">';
  html += '<input id="bk-vname" placeholder="Vorname*" style="font-size:.82rem;padding:5px 8px;border:1px solid var(--border);border-radius:4px;">';
  html += '<input id="bk-nname" placeholder="Nachname*" style="font-size:.82rem;padding:5px 8px;border:1px solid var(--border);border-radius:4px;">';
  html += '<input id="bk-strasse" placeholder="Strasse + Nr.*" style="font-size:.82rem;padding:5px 8px;border:1px solid var(--border);border-radius:4px;">';
  html += '<div style="display:flex;gap:4px;"><input id="bk-plz" placeholder="PLZ*" style="font-size:.82rem;padding:5px 8px;border:1px solid var(--border);border-radius:4px;width:80px;"><input id="bk-ort" placeholder="Ort*" style="font-size:.82rem;padding:5px 8px;border:1px solid var(--border);border-radius:4px;flex:1;"></div>';
  html += '<input id="bk-email" type="email" placeholder="Email*" style="font-size:.82rem;padding:5px 8px;border:1px solid var(--border);border-radius:4px;">';
  html += '<input id="bk-telefon" placeholder="Telefon*" style="font-size:.82rem;padding:5px 8px;border:1px solid var(--border);border-radius:4px;">';
  html += '</div>';

  /* ---- Eigenproduktion (S2) --------------------------------------------
     Das Fach `eigen` fuehrt keine Positionen mit Preis, sondern Baeume, die
     erst hergestellt werden. Bis der Konfigurator steht (S3), stehen dort
     einfache Wuensche (konfiguriert:false).

     Bewusst NICHT in der Geldsumme: Der Preis ergibt sich aus Unterlage,
     Stammform und Zahl der Veredelungen und steht erst nach der Konfiguration
     fest. Eine Summe, die stillschweigend nur die zugekaufte Ware enthaelt,
     waere irrefuehrend - deshalb steht der Grund sichtbar dabei. */
  const eigen = (merklistenTopf()[MERKLISTE_EIGEN] || {}).konfigurationen || [];
  if(eigen.length){
    html += `<div style="margin-bottom:10px;padding:8px;border:1px solid var(--gruen);border-radius:6px;background:var(--gruen-hell);">
      <div style="font-weight:600;font-size:.85rem;margin-bottom:4px;">Eigenproduktion Hendlberghof</div>`;
    eigen.forEach(k=>{
      const beschriftung = k.konfiguriert
        ? `<b>${escHtml((k.sorten || []).map(x => x.sorte).join(' · '))}</b>`
          + `<br><span style="color:var(--muted);font-size:.76rem;">`
          + `${escHtml(k.stammform || '')}${k.stammform && k.unterlage ? ' auf ' : ''}${escHtml(k.unterlage || '')}`
          + `${k.lieferjahr ? ` · Lieferung Herbst ${k.lieferjahr}` : ''}`
          + `${k.notiz ? ` · ${escHtml(k.notiz)}` : ''}</span>`
        : `${escHtml(k.sorte || '')}${k.frucht ? ` · ${escHtml(k.frucht)}` : ''}`;
      /* Unfertige Wuensche bekommen den Weg in den Konfigurator angeboten,
         fertige einen zum Aendern — beides fuehrt in dieselbe Maske, die den
         Eintrag ersetzt statt ihn zu verdoppeln. */
      const konfigKnopf = typeof konfiguratorOeffnen === 'function' && k.sorte
        ? `<button class="btn secondary" style="font-size:.7rem;padding:1px 6px;"
                   onclick="konfiguratorOeffnen('${escAttr(k.sorte)}', '${escAttr(k.id)}')"
           >${k.konfiguriert ? 'Ändern' : 'Zusammenstellen'}</button>`
        : '';
      html += `<div style="display:flex;align-items:center;gap:6px;font-size:.82rem;margin:3px 0;">
        <span style="flex:1;">${beschriftung}${k.konfiguriert ? '' : ' <span style="color:var(--muted);">— noch nicht zusammengestellt</span>'}</span>
        ${konfigKnopf}
        <input type="number" min="1" value="${k.menge || 1}"
               style="width:45px;font-size:.8rem;text-align:center;padding:2px;border:1px solid var(--border);border-radius:3px;"
               onchange="merkEigenMenge('${escAttr(k.id)}', this.value)">
        <button style="background:none;border:none;color:var(--dachziegel);cursor:pointer;font-size:.8rem;"
                onclick="merkEigenEntfernen('${escAttr(k.id)}')" title="Entfernen">&times;</button>
      </div>`;
    });
    /* Ausfallregelung: Veredelungen wachsen nicht immer an. Wird das erst
       bemerkt, wenn es passiert ist, steht der Hof vor einer Absage und der
       Kunde vor einer Lücke im Frühjahr. Einmal vorher gefragt, ist es eine
       Formalie statt eines Ärgernisses. */
    const regel = _bestellAusfallWert();
    html += `<div style="font-size:.76rem;color:var(--muted);margin-top:4px;border-top:1px solid var(--border);padding-top:4px;">
      Preis steht erst nach der Zusammenstellung fest — nicht in der Summe unten enthalten.
    </div>
    <div style="margin-top:6px;font-size:.78rem;">
      <label for="bk-ausfall" style="color:var(--muted);">Falls eine Veredelung nicht anwächst:</label>
      <select id="bk-ausfall" style="font-size:.8rem;padding:3px 6px;border:1px solid var(--border);border-radius:4px;margin-top:3px;width:100%;">
        <option value="ruecksprache"${regel==='ruecksprache'?' selected':''}>Rücksprache — gemeinsam entscheiden</option>
        <option value="ersatzsorte"${regel==='ersatzsorte'?' selected':''}>Ersatzsorte nach deiner Wahl</option>
        <option value="folgejahr"${regel==='folgejahr'?' selected':''}>Nachlieferung im Folgejahr</option>
        <option value="storno"${regel==='storno'?' selected':''}>Storno dieser Position</option>
      </select>
    </div>
    <button class="btn secondary" style="font-size:.76rem;padding:3px 10px;margin-top:6px;"
            onclick="anfrageSenden('${MERKLISTE_EIGEN}')">Anfrage an den Hof senden</button>
    </div>`;
  }


  if(!bestellListe.length && !eigen.length) {
    html += '<p style="font-size:.85rem;color:var(--muted);text-align:center;padding:16px 0;">Noch keine Sorten ausgewaehlt. Fuege Sorten im Sortenberater hinzu.</p>';
  } else {
    let gesamt = 0;
    Object.entries(grouped).forEach(([qid, g])=>{
      let qSumme = 0;
      html += '<div style="margin-bottom:10px;padding:8px;border:1px solid var(--border);border-radius:6px;">';
      html += '<div style="font-weight:600;font-size:.85rem;margin-bottom:4px;">'+g.quelle+(g.email?' ('+g.email+')':'')+'</div>';
      g.items.forEach(item=>{
        const zeilenPreis = item.preis * item.menge;
        qSumme += zeilenPreis;
        html += '<div style="display:flex;align-items:center;gap:6px;font-size:.82rem;margin:3px 0;">';
        html += '<span style="flex:1;">'+item.sorte+(item.unterlage?' '+item.unterlage:'')+(item.alter?' '+item.alter:'')+' &mdash; '+eur(item.preis)+' <span style="font-size:.72rem;color:var(--muted);">(inkl. 13% MwSt)</span></span>';
        html += '<input type="number" min="1" value="'+item.menge+'" style="width:45px;font-size:.8rem;text-align:center;padding:2px;border:1px solid var(--border);border-radius:3px;" onchange="updateBestellMenge('+item.idx+',this.value)">';
        html += '<span style="width:55px;text-align:right;">'+eur(zeilenPreis)+'</span>';
        html += '<button style="background:none;border:none;color:var(--dachziegel);cursor:pointer;font-size:.8rem;" onclick="removeFromBestellliste('+item.idx+')">x</button>';
        html += '</div>';
      });
      html += '<div style="text-align:right;font-size:.82rem;font-weight:600;margin-top:4px;border-top:1px solid var(--border);padding-top:4px;">Gesamt '+g.quelle+': '+eur(qSumme)+'</div>';
      /* Je Lieferant ein eigener Sendeknopf — die Anfrage enthaelt nur dessen
         Positionen. Ein gemeinsamer Knopf war der Grund fuer die Sammelmail. */
      html += `<button class="btn secondary" style="font-size:.76rem;padding:3px 10px;margin-top:6px;"
                       onclick="anfrageSenden('${qid}')">Anfrage an ${escHtml(g.quelle || qid)} senden</button>`;
      html += '</div>';
      gesamt += qSumme;
    });
    /* Nur zeigen, wenn zugekaufte Ware dabei ist. Bei reiner Eigenproduktion
       stuende hier sonst „Gesamt: 0,00 EUR" - der Preis ist nicht null,
       er steht nur noch nicht fest. */
    if(bestellListe.length)
  html += '<div style="text-align:right;font-size:.95rem;font-weight:700;padding:8px 0;border-top:2px solid var(--dark);">Gesamtsumme: '+eur(gesamt)+'</div>';
  }

  html += '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">';
  html += '<button class="btn secondary" onclick="bestellungDrucken()">Drucken</button>';
  html += '<button class="btn secondary" onclick="bestellungPdf()">PDF erstellen</button>';
  /* Speichern ist Buchhaltung des Hofes, nicht Sache des Besuchers: Ohne
     Anmeldung erreicht der Eintrag die Cloud nie, waere also ein Knopf, der
     Sicherheit vortaeuscht. Fuer Gaeste fuehrt der Weg ueber "Anfrage senden". */
  if(typeof isAdmin === 'function' && isAdmin())
    html += '<button class="btn secondary" onclick="bestellungSpeichern()">Anfragen speichern</button>';
  html += '</div>';
  html += '</div>';
  document.getElementById('modal-content').innerHTML = html;
}

function _validateBestellfelder(){
  const required = ['bk-vname','bk-nname','bk-strasse','bk-plz','bk-ort','bk-email','bk-telefon'];
  let ok = true;
  for(const id of required){
    const el = document.getElementById(id);
    if(!el) continue;
    if(!el.value.trim()){
      el.style.borderColor = 'var(--dachziegel)';
      ok = false;
    } else {
      el.style.borderColor = '';
    }
  }
  return ok;
}
function _bestellFeldWerte(){
  return {
    vname: (document.getElementById('bk-vname')||{}).value || '',
    nname: (document.getElementById('bk-nname')||{}).value || '',
    strasse: (document.getElementById('bk-strasse')||{}).value || '',
    plz: (document.getElementById('bk-plz')||{}).value || '',
    ort: (document.getElementById('bk-ort')||{}).value || '',
    email: (document.getElementById('bk-email')||{}).value || '',
    telefon: (document.getElementById('bk-telefon')||{}).value || ''
  };
}
function _restoreBestellFelder(kf){
  if(!kf) return;
  const ids=['bk-vname','bk-nname','bk-strasse','bk-plz','bk-ort','bk-email','bk-telefon'];
  const keys=Object.keys(kf);
  ids.forEach((id,i)=>{ const el=document.getElementById(id); if(el&&keys[i]) el.value=kf[keys[i]]; });
}
function bestellungDrucken() {
  if(!_validateBestellfelder()){ showToast('Bitte alle Pflichtfelder ausfüllen.','error'); return; }
  window.print();
}

/* ---------- Anfragen je Empfänger (S4) ----------
   Vorher ging EINE Sammelmail an alle Lieferanten gleichzeitig: `to` sammelte
   sämtliche Adressen, der Text enthielt sämtliche Positionen. Jede Baumschule
   hätte gesehen, was die Mitbewerber anbieten und zu welchem Preis — und wer
   sonst noch angefragt wurde. Das ist nicht bloß unhöflich, es gibt
   Geschäftsdaten Dritter preis.

   Jetzt wird nach Empfänger zerlegt: je Anfrage eine Mail, ein PDF, ein
   Eintrag in der Historie. Die Eigenproduktion ist dabei ein Empfänger wie
   jeder andere — sie geht an den Hof selbst. */

const HOF_EMAIL_STANDARD = 'mail@hendlberghof.at';

/* Die Ansicht wird bei jeder Aenderung neu gebaut; die Auswahl im Formular
   ueberlebt das nicht. Deshalb im Zustand gehalten. */
const AUSFALL_TEXT = {
  ruecksprache: 'Rücksprache — gemeinsam entscheiden',
  ersatzsorte:  'Ersatzsorte nach Wahl des Kunden',
  folgejahr:    'Nachlieferung im Folgejahr',
  storno:       'Storno dieser Position'
};
function _bestellAusfallWert(){
  const el = document.getElementById('bk-ausfall');
  if(el && el.value) state._ausfallregelung = el.value;
  return state._ausfallregelung || 'ruecksprache';
}

function anfragenAufteilen(){
  const raus = [];

  const eigen = (merklistenTopf()[MERKLISTE_EIGEN] || {}).konfigurationen || [];
  if(eigen.length){
    raus.push({
      typ: 'eigen', qid: MERKLISTE_EIGEN,
      name: 'Eigenproduktion Hendlberghof',
      email: (getProduktion().email || HOF_EMAIL_STANDARD),
      konfigurationen: eigen, positionen: [], summe: null
    });
  }

  const nachQuelle = {};
  bestellListe.forEach(e=>{
    if(!nachQuelle[e.qid]){
      nachQuelle[e.qid] = { typ:'lieferant', qid:e.qid, name:e.quelle || e.qid,
                            email:e.email || '', positionen:[], konfigurationen:[] };
    }
    nachQuelle[e.qid].positionen.push(e);
  });
  Object.keys(nachQuelle).forEach(qid=>{
    const a = nachQuelle[qid];
    a.summe = a.positionen.reduce((s, p) => s + (p.preis || 0) * (p.menge || 1), 0);
    raus.push(a);
  });
  return raus;
}

/* Text einer einzelnen Anfrage. Enthaelt ausschliesslich, was diesen Empfaenger
   angeht - keine Zeile ueber andere Lieferanten. */
function anfrageText(a, kf){
  const zeilen = [
    a.typ === 'eigen' ? 'Anfrage Eigenproduktion Hendlberghof' : `Anfrage an ${a.name}`,
    '',
    `Kontakt: ${kf.vname} ${kf.nname}`,
    `Adresse: ${kf.strasse}, ${kf.plz} ${kf.ort}`,
    `E-Mail: ${kf.email}`,
    `Telefon: ${kf.telefon}`,
    ''
  ];

  if(a.konfigurationen.length){
    zeilen.push('Gewünschte Bäume:');
    a.konfigurationen.forEach(k=>{
      const sorten = k.konfiguriert
        ? (k.sorten || []).map(x => x.sorte).join(', ')
        : `${k.sorte} (noch nicht zusammengestellt)`;
      const teile = [`  ${k.menge || 1} x ${sorten}`];
      if(k.stammform || k.unterlage)
        teile.push(`      ${k.stammform || ''}${k.stammform && k.unterlage ? ' auf ' : ''}${k.unterlage || ''}`);
      if(k.lieferjahr) teile.push(`      Lieferung Herbst ${k.lieferjahr}`);
      if(k.notiz) teile.push(`      Anmerkung: ${k.notiz}`);
      zeilen.push(...teile);
    });
    const regel = _bestellAusfallWert();
    zeilen.push('', 'Preis nach Angebot.',
      `Falls eine Veredelung nicht anwächst: ${AUSFALL_TEXT[regel] || regel}`);
  }

  if(a.positionen.length){
    zeilen.push('Sorten:');
    a.positionen.forEach(p=>{
      const zusatz = [p.unterlage, p.alter].filter(Boolean).join(' ');
      zeilen.push(`  ${p.sorte}${zusatz ? ` (${zusatz})` : ''} x${p.menge}`
        + ` = ${eur((p.preis || 0) * (p.menge || 1))} (inkl. ${p.mwst_satz || 13}% MwSt)`);
    });
    zeilen.push('', `Summe: ${eur(a.summe)}`);
  }
  return zeilen.join('\r\n');
}

function anfrageSenden(qid){
  /* Anfragen an den Hof gehen seit v153 direkt an den eigenen Server (Eingang + Mail),
     nicht mehr über die Mail-App. Anfragen an fremde Lieferanten bleiben Mail. */
  const hof = anfragenAufteilen().find(x => x.qid === qid);
  if(hof && hof.typ === 'eigen'){
    const kf = _bestellFeldWerte();
    const text = anfrageText(hof, kf).split('\r\n').filter(z => !/^(Kontakt|Adresse|E-Mail|Telefon):/.test(z)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    anfrageFormular('bestellung', text, { name:`${kf.vname} ${kf.nname}`.trim(), email:kf.email, telefon:kf.telefon });
    return;
  }
  if(!_validateBestellfelder()){ showToast('Bitte alle Pflichtfelder ausfüllen.','error'); return; }
  const a = anfragenAufteilen().find(x => x.qid === qid);
  if(!a){ showToast('Diese Liste ist leer.','error'); return; }
  if(!a.email){
    showToast(`Für „${a.name}" ist keine E-Mail-Adresse hinterlegt.`, 'error', 4500);
    return;
  }
  const kf = _bestellFeldWerte();
  const betreff = a.typ === 'eigen'
    ? `Anfrage Baumbestellung — ${kf.vname} ${kf.nname}`
    : `Anfrage Hendlberghof — ${kf.vname} ${kf.nname}`;
  window.location.href = `mailto:${encodeURIComponent(a.email)}`
    + `?subject=${encodeURIComponent(betreff)}`
    + `&body=${encodeURIComponent(anfrageText(a, kf))}`;
}

function bestellungPdf(){
  if(!window.jspdf){ showToast('PDF-Bibliothek nicht geladen – Internet nötig.','error'); return; }
  if(!_validateBestellfelder()){ showToast('Bitte alle Pflichtfelder ausfüllen.','error'); return; }
  if(!bestellListe.length){ showToast('Keine Sorten in der Bestellliste.','error'); return; }
  const kf = _bestellFeldWerte();
  const {jsPDF} = window.jspdf;
  const doc = new jsPDF();
  const today = new Date().toLocaleDateString('de-AT',{day:'2-digit',month:'2-digit',year:'numeric'});
  doc.setFontSize(16);
  doc.text('Bestellung Hendlberghof', 20, 22);
  doc.setFontSize(10);
  doc.text('Datum: '+today, 20, 30);
  doc.setFontSize(11);
  doc.text('Kontakt', 20, 42);
  doc.setFontSize(10);
  doc.text(kf.vname+' '+kf.nname, 20, 49);
  doc.text(kf.strasse, 20, 55);
  doc.text(kf.plz+' '+kf.ort, 20, 61);
  doc.text('Email: '+kf.email, 20, 67);
  doc.text('Tel: '+kf.telefon, 20, 73);
  doc.setDrawColor(40,54,42);
  doc.line(20, 77, 190, 77);
  doc.setFontSize(11);
  doc.text('Sorten', 20, 85);
  let y = 92;
  const grouped = {};
  bestellListe.forEach((e,i)=>{
    if(!grouped[e.qid]) grouped[e.qid] = { quelle: e.quelle, items:[] };
    grouped[e.qid].items.push(e);
  });
  let gesamt = 0;
  Object.values(grouped).forEach(g=>{
    doc.setFontSize(10);
    doc.setFont(undefined,'bold');
    doc.text(g.quelle, 20, y); y += 6;
    doc.setFont(undefined,'normal');
    g.items.forEach(item=>{
      const lp = eur(item.preis*item.menge);
      doc.text(item.sorte+(item.unterlage?' '+item.unterlage:'')+(item.alter?' '+item.alter:'')+'  x'+item.menge+'  '+lp, 24, y);
      gesamt += item.preis*item.menge;
      y += 5;
    });
    y += 2;
  });
  doc.line(20, y, 190, y); y += 6;
  doc.setFont(undefined,'bold');
  doc.text('Gesamt: '+eur(gesamt)+' (inkl. 13% MwSt)', 20, y);
  doc.save('Bestellung_Hendlberghof_'+today.replace(/\./g,'-')+'.pdf');
}

/* Kapazitaet: Reisermenge je Sorte ist endlich, und ein Winter hat nur so viele
   Veredelungstage. Ohne diese Pruefung entstehen Auftraege, die niemand
   erfuellen kann — und die man erst bemerkt, wenn abgesagt werden muss.

   Bewusst Rueckfrage statt Sperre: Ob eine Sorte noch reicht, weiss der Hof
   besser als eine Zahl in der Konfiguration. Ohne hinterlegte Grenzen (Standard)
   passiert gar nichts. */
function kapazitaetPruefen(anfragen){
  const kap = (getProduktion().kapazitaet) || {};
  if(kap.je_sorte_max == null && kap.baeume_gesamt == null) return true;

  const jeSorte = {};
  let gesamt = 0;
  const zaehle = (sorte, menge)=>{
    jeSorte[sorte] = (jeSorte[sorte] || 0) + menge;
    gesamt += menge;
  };

  /* Bereits zugesagte, noch nicht gelieferte Eigenproduktion mitzaehlen. */
  (state.bestellungen || []).forEach(o=>{
    if(o.typ !== 'eigen' || orderStatus(o) === 'geliefert') return;
    (o.konfigurationen || []).forEach(k=>{
      ((k.sorten || []).map(x => x.sorte).filter(Boolean).length
        ? k.sorten.map(x => x.sorte) : [k.sorte]).forEach(s => zaehle(s, k.menge || 1));
    });
  });
  /* Dazu das, was jetzt gespeichert werden soll. */
  anfragen.filter(a => a.typ === 'eigen').forEach(a=>{
    a.konfigurationen.forEach(k=>{
      ((k.sorten || []).map(x => x.sorte).filter(Boolean).length
        ? k.sorten.map(x => x.sorte) : [k.sorte]).forEach(s => zaehle(s, k.menge || 1));
    });
  });

  const ueber = [];
  if(kap.je_sorte_max != null){
    Object.keys(jeSorte).forEach(s=>{
      if(jeSorte[s] > kap.je_sorte_max)
        ueber.push(`${s}: ${jeSorte[s]} von höchstens ${kap.je_sorte_max}`);
    });
  }
  if(kap.baeume_gesamt != null && gesamt > kap.baeume_gesamt)
    ueber.push(`insgesamt ${gesamt} von höchstens ${kap.baeume_gesamt} Bäumen`);
  if(!ueber.length) return true;

  return confirm('Die Kapazität für diese Saison wäre überschritten:\n\n  '
    + ueber.join('\n  ')
    + '\n\nMitgezählt sind bereits zugesagte, noch nicht gelieferte Bäume.'
    + '\nTrotzdem speichern?');
}

function bestellungSpeichern() {
  const anfragen = anfragenAufteilen();
  if(!anfragen.length) { showToast('Beide Listen sind leer.','error'); return; }
  if(!_validateBestellfelder()){ showToast('Bitte alle Pflichtfelder ausfüllen.','error'); return; }
  if(!kapazitaetPruefen(anfragen)) return;
  const kf = _bestellFeldWerte();
  const kontakt = {
    vorname: kf.vname, nachname: kf.nname, strasse: kf.strasse,
    plz: kf.plz, ort: kf.ort, email: kf.email, telefon: kf.telefon
  };

  /* Je Empfaenger ein eigener Eintrag in der Historie. Vorher lag alles in
     einer Sammelbestellung - der Hof konnte den eigenen Auftrag nicht getrennt
     verfolgen von dem, was bei einer Baumschule bestellt wurde, und ein
     Storno haette immer beides betroffen. */
  const stempel = Date.now();
  anfragen.forEach((a, i)=>{
    state.bestellungen.push({
      id: `best_${stempel}_${i}`,
      datum: new Date().toISOString(),
      status: 'offen',
      typ: a.typ,                       /* eigen | lieferant */
      empfaenger: a.name,
      empfaenger_email: a.email,
      qid: a.qid,
      kontakt,
      items: JSON.parse(JSON.stringify(a.positionen)),
      konfigurationen: JSON.parse(JSON.stringify(a.konfigurationen)),
      ausfallregelung: a.typ === 'eigen' ? _bestellAusfallWert() : null,
      gesamt: a.summe
    });
  });

  /* Beide Merklisten leeren - was gespeichert ist, steht in der Historie. */
  bestellListe = [];
  const eigenFach = getMerkliste(MERKLISTE_EIGEN);
  eigenFach.konfigurationen = [];
  eigenFach.geaendert = new Date().toISOString();
  saveCart();
  updateCartBadge();

  showToast(anfragen.length === 1
    ? 'Anfrage gespeichert.'
    : `${anfragen.length} Anfragen gespeichert — je Empfänger eine.`, 'success');
  closeModal();
  renderBestellhistorie();
}

/* ─── BESTELLHISTORIE ───────────────────────────────────────────────────────── */

/* ---------- Produktionsstatus (S5) ----------
   Zwischen Vorbestellung und Lieferung liegen ein bis zwei Jahre. In dieser Zeit
   ist sichtbarer Fortschritt das Einzige, was den Auftrag zusammenhaelt — "wir
   melden uns" traegt keine zwei Winter.

   Zwei Ketten, weil zwei verschiedene Vorgaenge: Ein selbst veredelter Baum
   durchlaeuft die Herstellung, ein zugekaufter wird bestellt und geliefert.
   Eine gemeinsame Kette haette bei Fremdlieferungen vier Schritte gezeigt, die
   dort nie eintreten. */
const STATUS_KETTE = {
  eigen:     ['vorgemerkt','bestaetigt','reiser','veredelt','angewachsen','lieferbereit','geliefert'],
  lieferant: ['vorgemerkt','bestaetigt','bestellt','geliefert']
};

const STATUS_TEXT = {
  vorgemerkt:   { label:'Vorgemerkt',        farbe:'#7A5700', bg:'#FFF4E0' },
  bestaetigt:   { label:'Bestätigt',         farbe:'#3B6D11', bg:'#EAF3DE' },
  reiser:       { label:'Reiser geschnitten', farbe:'#185FA5', bg:'#E6F1FB' },
  veredelt:     { label:'Veredelt',          farbe:'#185FA5', bg:'#E6F1FB' },
  angewachsen:  { label:'Angewachsen',       farbe:'#185FA5', bg:'#E6F1FB' },
  lieferbereit: { label:'Lieferbereit',      farbe:'#3B6D11', bg:'#EAF3DE' },
  bestellt:     { label:'Bestellt',          farbe:'#185FA5', bg:'#E6F1FB' },
  geliefert:    { label:'Geliefert',         farbe:'#5F5E5A', bg:'#F0EDE5' }
};

/* Aeltere Auftraege tragen noch offen/bestaetigt/versendet. Uebersetzt statt
   umgeschrieben: Die Daten liegen in der Cloud und im Backup, und eine
   Wanderung waere ein Schreibvorgang auf allen Geraeten fuer nichts. */
const STATUS_ALT = { offen:'vorgemerkt', versendet:'bestellt' };

function orderKette(o){
  return STATUS_KETTE[o && o.typ === 'eigen' ? 'eigen' : 'lieferant'];
}

function orderStatus(o){
  const roh = STATUS_ALT[o.status] || o.status || 'vorgemerkt';
  const kette = orderKette(o);
  return kette.indexOf(roh) >= 0 ? roh : kette[0];
}

function orderStatusWeiter(orderId, richtung){
  const o = (state.bestellungen || []).find(x => x.id === orderId);
  if(!o) return;
  const kette = orderKette(o);
  const i = kette.indexOf(orderStatus(o));
  const neu = kette[Math.min(kette.length - 1, Math.max(0, i + richtung))];
  if(neu === orderStatus(o)) return;
  o.status = neu;
  if(!o.statusverlauf) o.statusverlauf = {};
  o.statusverlauf[neu] = new Date().toISOString();
  saveState();
  renderBestellhistorie();
}

/* Fortschrittsleiste: zeigt die ganze Kette, damit erkennbar ist, was noch
   kommt — nicht nur, wo es gerade steht. */
function renderStatusleiste(o){
  const kette = orderKette(o);
  const jetzt = kette.indexOf(orderStatus(o));
  return `<div class="pstat">` + kette.map((s, i) => {
    const t = STATUS_TEXT[s] || { label:s };
    const zustand = i < jetzt ? 'fertig' : (i === jetzt ? 'aktuell' : 'offen');
    const wann = (o.statusverlauf || {})[s];
    const titel = wann ? ` title="${escAttr(new Date(wann).toLocaleDateString('de-AT'))}"` : '';
    return `<span class="pstat-schritt ${zustand}"${titel}>${escHtml(t.label)}</span>`;
  }).join('<span class="pstat-pfeil">›</span>') + `</div>`;
}

function renderBestellhistorie() {
  if(!isAdmin()) { document.getElementById('bestellhistorie-list').innerHTML=''; return; }
  const orders = state.bestellungen || [];
  if(!orders.length) {
    document.getElementById('bestellhistorie-list').innerHTML =
      '<p style="font-size:.85rem;color:var(--muted);">Noch keine Anfragen.</p>';
    return;
  }
  const html = orders.slice().reverse().map(o=>{
    /* Ohne Datum stand hier „Invalid Date“ (v154). */
    const d = o.datum && !isNaN(new Date(o.datum)) ? new Date(o.datum).toLocaleDateString('de-AT',{day:'2-digit',month:'2-digit',year:'numeric'}) : 'ohne Datum';
    const name = `${(o.kontakt||{}).vorname||''} ${(o.kontakt||{}).nachname||''}`.trim();
    const st = orderStatus(o);
    const t = STATUS_TEXT[st] || {label:st, farbe:'#5F5E5A', bg:'#F0EDE5'};
    const kette = orderKette(o);
    const i = kette.indexOf(st);
    const anzahl = (o.items||[]).length + (o.konfigurationen||[]).length;
    const summe = (o.gesamt == null)
      ? '<span style="color:var(--muted);font-weight:400;">nach Angebot</span>'
      : eur(o.gesamt);
    return `<div class="best-zeile">
      <div class="best-kopf">
        <span style="color:var(--muted);white-space:nowrap;">${d}</span>
        <span style="flex:1;min-width:110px;">${escHtml(name)}
          <span style="color:var(--muted);">· ${escHtml(o.empfaenger || '—')}</span></span>
        <span style="font-weight:600;white-space:nowrap;">${summe}</span>
        <span class="best-badge" style="background:${t.bg};color:${t.farbe};">${escHtml(t.label)}</span>
      </div>
      ${renderStatusleiste(o)}
      <div class="best-knoepfe">
        ${i > 0 ? `<button class="btn secondary" onclick="orderStatusWeiter('${escAttr(o.id)}', -1)">‹ zurück</button>` : ''}
        ${i < kette.length - 1
          ? `<button class="btn secondary" onclick="orderStatusWeiter('${escAttr(o.id)}', 1)">${escHtml((STATUS_TEXT[kette[i+1]]||{}).label || 'weiter')} ›</button>`
          : (typeof katasterUebernahme === 'function'
              ? `<button class="btn secondary" onclick="katasterUebernahme('${escAttr(o.id)}')">Ins Kataster übernehmen</button>`
              : '')}
        <span style="flex:1;"></span>
        <span style="color:var(--muted);">${anzahl} Position(en)</span>
        <button class="btn secondary" onclick="showBestellDetails('${escAttr(o.id)}')">Details</button>
        <button class="btn secondary" style="color:var(--dachziegel);" onclick="storniereBestellung('${escAttr(o.id)}')">Stornieren</button>
      </div>
    </div>`;
  }).join('');
  document.getElementById('bestellhistorie-list').innerHTML = html;
}

function setOrderStatus(orderId, status) {
  const o = (state.bestellungen||[]).find(x => x.id === orderId);
  if(!o) return;
  o.status = status;
  saveState();
  renderBestellhistorie();
}

function showBestellDetails(orderId) {
  const o = (state.bestellungen||[]).find(x => x.id === orderId);
  if(!o) return;
  const d = new Date(o.datum).toLocaleDateString('de-AT',{day:'2-digit',month:'2-digit',year:'numeric'});
  let html = '<div style="max-width:480px;">';
  html += '<button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>';
  html += '<h2 style="font-family:var(--font-heading);margin:0 0 10px;">Bestellung '+d+'</h2>';
  html += '<div class="section-title">Kontakt</div>';
  html += '<div style="font-size:.85rem;margin-bottom:10px;">';
  ['vorname','nachname','strasse','plz','ort','email','telefon'].forEach(k=>{
    if(o.kontakt && o.kontakt[k]) html += '<div>'+k.charAt(0).toUpperCase()+k.slice(1)+': '+o.kontakt[k]+'</div>';
  });
  html += '</div>';
  html += '<div class="section-title">Sorten</div>';
  (o.items||[]).forEach(e=>{
    html += '<div style="font-size:.82rem;margin:3px 0;">'+e.sorte+(e.unterlage?' '+e.unterlage:'')+(e.alter?' '+e.alter:'')+' &mdash; '+eur(e.preis)+' x '+e.menge+' = '+eur(e.preis*e.menge)+'</div>';
  });
  html += '<div style="text-align:right;font-weight:700;margin-top:8px;">Gesamt: '+eur(o.gesamt||0)+'</div>';
  html += '</div>';
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('overlay').classList.add('open');
}

function storniereBestellung(orderId) {
  if(!confirm('Bestellung wirklich stornieren?')) return;
  state.bestellungen = (state.bestellungen||[]).filter(x => x.id !== orderId);
  saveState();
  renderBestellhistorie();
}

// Dropzone Event Listener
document.addEventListener('DOMContentLoaded',function(){
  initFotoSelect();
  renderPreislistenAdmin();
  renderBestellhistorie();
  const dropzones=['import-dropzone','import-dropzone-modal'];
  dropzones.forEach(id=>{
    const dz=document.getElementById(id);
    if(!dz) return;
    
    dz.addEventListener('dragover',e=>{e.preventDefault();dz.classList.add('dragover');});
    dz.addEventListener('dragleave',()=>dz.classList.remove('dragover'));
    dz.addEventListener('drop',e=>{
      e.preventDefault();
      dz.classList.remove('dragover');
      const file=e.dataTransfer.files[0];
      if(file) handleImportFile(file);
    });
    dz.addEventListener('click',()=>{
      const input=dz.querySelector('input[type=file]')||document.getElementById('file-excel-import');
      if(input) input.click();
    });
  });
  
  const fileInputs=['file-excel-import','file-import-excel'];
  fileInputs.forEach(id=>{
    const input=document.getElementById(id);
    if(!input) return;
    input.addEventListener('change',e=>{
      if(e.target.files[0]) handleImportFile(e.target.files[0]);
    });
  });
});

document.addEventListener('keydown', function(e){
  if(e.key==='Escape' || e.key==='Esc'){
    const pdfOv=document.getElementById('pdf-overlay');
    if(pdfOv && pdfOv.classList.contains('open')){ closeArcheViewer(); return; }
    const impOv=document.getElementById('import-overlay');
    if(impOv && impOv.style.display!=='none'){ closeImportModal(); return; }
    const ov=document.getElementById('overlay');
    if(ov && ov.classList.contains('open')){ closeModal(); }
  }
});

function handleImportFile(file){
  const ext=file.name.split('.').pop().toLowerCase();
  if(!['xlsx','xls','csv','tsv'].includes(ext)){
    alert('Nicht unterstütztes Dateiformat. Bitte Excel (.xlsx, .xls) oder CSV (.csv, .tsv) verwenden.');
    return;
  }
  importState.file=file;
  
  const info=document.getElementById('import-file-info');
  if(info){
    info.style.display='block';
    info.innerHTML='<strong>'+file.name+'</strong> ('+Math.round(file.size/1024)+' KB)';
  }
  
  if(document.getElementById('import-overlay').style.display==='none'){
    openImportModal();
  } else {
    document.getElementById('import-next-btn').disabled=false;
  }
}

(function(){
  const b=document.getElementById('offline-banner');
  if(!b) return;
  function show(){ b.style.display='block'; }
  function hide(){ b.style.display='none'; }
  if(!navigator.onLine) show();
  window.addEventListener('offline', show);
  window.addEventListener('online', ()=>{ hide(); showToast('Internetverbindung wiederhergestellt.','success'); });
})();


/* ---------- Anfrage an den Hof (v153) ----------
   Besucher schicken Beratungs- und Bestellanfragen direkt an den eigenen Server
   (aktion=kataster_anfrage): Sie landen im Eingang des Kataster und als Mail bei
   mail@hendlberghof.at. Vorher öffnete „Anfrage senden“ die Mail-App – ohne
   eingerichtetes Mailkonto passierte am Handy nichts, und im Kataster kam nichts an.
   Geht das Senden nicht (offline), bietet die Meldung den Weg per Mail an. */
let _anfrageOffen = 0;
function anfrageFormular(art, text, kontakt){
  kontakt = kontakt || {};
  _anfrageOffen = Date.now();
  const mc = document.getElementById('modal-content');
  mc.innerHTML = `
    <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <h2>${art === 'bestellung' ? 'Anfrage an den Hof' : 'Beratung anfragen'}</h2>
    <p class="anf-hinweis">Wir melden uns bei dir, meist innerhalb weniger Tage.</p>
    <form class="login-form anf-form" onsubmit="event.preventDefault();anfrageAbschicken('${art === 'bestellung' ? 'bestellung' : 'beratung'}')">
      <label for="anf-name">Name</label>
      <input type="text" id="anf-name" autocomplete="name" value="${escAttr(kontakt.name || '')}" required>
      <label for="anf-email">E-Mail</label>
      <input type="email" id="anf-email" autocomplete="email" inputmode="email" value="${escAttr(kontakt.email || '')}">
      <label for="anf-tel">Telefon</label>
      <input type="tel" id="anf-tel" autocomplete="tel" value="${escAttr(kontakt.telefon || '')}">
      <p class="anf-klein">E-Mail oder Telefon genügt.</p>
      <label for="anf-text">Nachricht</label>
      <textarea id="anf-text" rows="8">${escHtml(text || '')}</textarea>
      <div class="anf-falle" aria-hidden="true"><label>Website<input type="text" id="anf-website" tabindex="-1" autocomplete="off"></label></div>
      <p class="anf-klein">Deine Angaben verwenden wir nur, um deine Anfrage zu beantworten.</p>
      <div id="anf-fehler" class="login-meldung fehler" style="display:none;"></div>
      <button type="submit" class="login-senden" id="anf-senden">Senden</button>
    </form>`;
  mc.dataset.modalType = 'anfrage';
  delete mc.dataset.modalId;
  document.getElementById('overlay').classList.add('open');
  setTimeout(() => { const f = document.getElementById(kontakt.name ? 'anf-text' : 'anf-name'); if(f) f.focus(); }, 100);
}
async function anfrageAbschicken(art){
  const w = id => ((document.getElementById(id) || {}).value || '');
  const fehlerEl = document.getElementById('anf-fehler');
  const knopf = document.getElementById('anf-senden');
  const zeige = html => { fehlerEl.innerHTML = html; fehlerEl.style.display = 'block'; };
  const name = w('anf-name').trim(), email = w('anf-email').trim(), telefon = w('anf-tel').trim(), text = w('anf-text').trim();
  if(!name || (!email && !telefon)){ zeige('Bitte Name und E-Mail oder Telefon angeben.'); return; }
  fehlerEl.style.display = 'none';
  knopf.disabled = true; knopf.textContent = 'Wird gesendet …';
  let status = 0, j = {};
  try {
    const r = await fetch(`${HOF_API}?aktion=kataster_anfrage`, { method:'POST', cache:'no-store',
      headers:{ 'X-Ansatzbuch':'1', 'Content-Type':'application/json' },
      body:JSON.stringify({ art, name, email, telefon, text, website:w('anf-website'), dauer:Date.now() - _anfrageOffen }) });
    status = r.status;
    j = await r.json().catch(() => ({}));
  } catch(e){ /* offline */ }
  if(status === 200){
    document.getElementById('modal-content').innerHTML = `
      <button class="close" onclick="closeModal()" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
      <h2>Danke!</h2>
      <p class="anf-hinweis">Deine Anfrage ist beim Hendlberghof angekommen. Wir melden uns bei dir${email ? ` unter ${escHtml(email)}` : telefon ? ` unter ${escHtml(telefon)}` : ''}.</p>
      <button type="button" class="btn" onclick="closeModal()">Schließen</button>`;
    return;
  }
  knopf.disabled = false; knopf.textContent = 'Senden';
  const adresse = (typeof getProduktion === 'function' && getProduktion().email) || HOF_EMAIL_STANDARD;
  const mailto = `mailto:${encodeURIComponent(adresse)}?subject=${encodeURIComponent(art === 'bestellung' ? 'Anfrage Baumbestellung' : 'Beratung Obstbaum')}&body=${encodeURIComponent(`${text}\r\n\r\n${name}\r\n${email}\r\n${telefon}`)}`;
  zeige(`${escHtml(j.fehler || 'Das hat nicht geklappt – vielleicht keine Verbindung.')} <a href="${escAttr(mailto)}">Stattdessen per Mail schicken</a>`);
}
