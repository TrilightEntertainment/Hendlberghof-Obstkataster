/* demo.js — Übungsversion des Obstkatasters (Volkmar 17.12.2026)
   Läuft als LETZTES Skript, nach auswahl.js. Übungsleiste (Rolle, Aufgaben, Neu starten),
   Rollenwahl statt Anmeldung, Aufgaben je Rolle, und alles abfangen, was nach außen ginge
   (Mail, Telefon, Anfragen an Lieferanten, Helfer-Passwort, Umzugsdatei).
   Texte von Volkmar freigegeben („Ja, so bauen“, 17.12.2026). */
(function(){
  'use strict';
  const ROLLE = window.__demoRolle || 'gast';
  const NAMEN = { gast:'Besucher', helfer:'Helfer', admin:'Hof (Admin)' };
  /* Wer ist das im echten Betrieb? (Aufgabenfenster) und was kann man dort (Rollenwahl, wie in der Einführung) */
  const WER = {
    gast:'Besucher kommen über den QR-Code am Baum oder die Website und sehen sich ohne Anmeldung um.',
    helfer:'Helfer gehen mit dem Handy durch den Obstgarten, prüfen Bäume und tragen ein, was ihnen auffällt.',
    admin:'Der Hof führt das Kataster: legt Bäume an, vergibt Aufgaben und übernimmt, was Helfer geprüft haben.'
  };
  const KANN = {
    gast:'Bäume suchen, Lageplan ansehen, Sortenberater, Merkliste – ohne Anmeldung, so wie mit dem QR-Code am Baum.',
    helfer:'Bäume prüfen, neue Funde erfassen, Ernten und Hinweise eintragen, Aufgaben erledigen.',
    admin:'Eingang mit Hinweisen und Erntevorschau, Aufgaben an Helfer vergeben, Prüfungen übernehmen, Bäume und Sorten bearbeiten, Karte zeichnen, QR-Etiketten.'
  };
  const AUFGABEN = {
    gast:[
      'Suchen Sie einen Baum über seine Nummer oder Sorte und öffnen Sie die Karte: Beschreibung, Pflück- und Genusszeit, Standort.',
      'Öffnen Sie den Lageplan und blenden Sie Ebenen wie Höhenlinien und Flächennamen ein.',
      'Beantworten Sie im Berater sechs Fragen: Welcher Baum passt in Ihren Garten?',
      'Legen Sie Bäume auf die Merkliste und stellen Sie eine Anfrage – in der Übung wird sie nicht verschickt.'
    ],
    helfer:[
      'Erledigen Sie oben im Kataster eine Aufgabe vom Hof.',
      'Prüfen Sie im Reiter „Prüfung“ einen Baum: Nummer eintippen (z. B. __NR__), Zustand antippen.',
      'Erfassen Sie einen Baum, der nicht in der Liste steht („Neu erfassen“) – auch als Mehrsortenbaum.',
      'Tragen Sie an einem Baum eine Ernte ein.',
      'Schicken Sie einen Hinweis an den Hof, z. B. „Etikett fehlt“.',
      'Setzen Sie im Lageplan die Position eines Baums oder ordnen Sie im Waldgarten Töpfe um.'
    ],
    admin:[
      'Sehen Sie sich den Eingang an: Hinweise, erledigte Aufgaben und „Diese Woche im Obstgarten“.',
      'Vergeben Sie eine Aufgabe an Helfer, z. B. für die Bäume 940–945.',
      'Übernehmen Sie bestätigte Prüfungen und neue Funde ins Kataster.',
      'Legen Sie einen neuen Baum an oder ändern Sie eine Sortenkarte.',
      'Zeichnen Sie im Lageplan einen Weg ein.',
      'Erstellen Sie QR-Etiketten als PDF.'
    ]
  };
  const ZU = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
  const PFEIL = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="6 9 12 15 18 9"/></svg>';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const toast = (t, art) => { if(typeof showToast === 'function') showToast(t, art || 'info', 4500); };

  function fenster(html){
    const m = document.getElementById('modal-content'), o = document.getElementById('overlay');
    if(!m || !o) return;
    m.innerHTML = `<button class="close" onclick="closeModal()" aria-label="Schließen">${ZU}</button>${html}`;
    o.classList.add('open');
  }

  /* ---------- Übungsleiste ---------- */
  function leiste(){
    if(document.getElementById('demo-leiste')) return;
    const d = document.createElement('div');
    d.id = 'demo-leiste';
    d.className = 'demo-leiste';
    d.setAttribute('role', 'region');
    d.setAttribute('aria-label', 'Übungsversion');
    d.innerHTML = `
      <span class="demo-marke">Übung</span>
      <button type="button" class="demo-knopf demo-rolle" onclick="demoRolleWaehlen()" aria-label="Rolle wechseln, jetzt ${esc(NAMEN[ROLLE])}">${esc(NAMEN[ROLLE])} ${PFEIL}</button>
      <button type="button" class="demo-knopf" onclick="demoAufgaben()">Aufgaben</button>
      <button type="button" class="demo-knopf" onclick="demoNeuStarten()">Neu starten</button>`;
    const nav = document.querySelector('nav');
    if(nav && nav.parentNode) nav.parentNode.insertBefore(d, nav.nextSibling); else document.body.prepend(d);
  }

  /* Eine Etikettnummer der Übungsliste, die noch niemand geprüft hat (die Nummern hängen vom echten Bestand ab). */
  function beispielNummer(){
    const p = typeof pruefung !== 'undefined' && pruefung ? pruefung : null;
    if(!p) return 'aus der Liste';
    const e = Object.values(p.liste || {}).sort((a, b) => (a.folge || 0) - (b.folge || 0)).find(x => x.alt_id && !(p.ergebnisse || {})[x.pnr]);
    return e ? e.alt_id : 'aus der Liste';
  }

  window.demoAufgaben = function(neu){
    fenster(`
      <div class="demo-fenster">
        <div class="demo-rollenname">${esc(NAMEN[ROLLE])}</div>
        <p class="demo-wer">${esc(WER[ROLLE])}</p>
        <h3>Probieren Sie aus</h3>
        <ol class="demo-liste">${AUFGABEN[ROLLE].map(a => `<li>${esc(a.replace('__NR__', beispielNummer()))}</li>`).join('')}</ol>
        <p class="demo-klein">Diese Liste finden Sie jederzeit oben in der Übungsleiste unter „Aufgaben“.</p>
        <div class="demo-aktionen">
          <button type="button" class="btn" onclick="demoLos()">${neu ? 'Los geht’s' : 'Weiter'}</button>
          <button type="button" class="btn secondary" onclick="demoRolleWaehlen()">Andere Rolle</button>
        </div>
      </div>`);
  };

  /* Helfer tragen mit Namen ein: beim ersten Mal wie nach der echten Anmeldung fragen. */
  window.demoLos = function(){
    if(typeof closeModal === 'function') closeModal();
    if(ROLLE === 'helfer' && typeof hofHelferName === 'function' && !hofHelferName() && typeof hofHelferNameFragen === 'function'){
      setTimeout(hofHelferNameFragen, 250);
    }
  };

  window.demoRolleWaehlen = function(){
    fenster(`
      <div class="demo-fenster">
        <h2>Aus wessen Sicht?</h2>
        <div class="demo-rollen">
          ${['gast', 'helfer', 'admin'].map(r => `
            <button type="button" class="demo-rollenkarte${r === ROLLE ? ' aktiv' : ''}" onclick="demoRolleWechseln('${r}')"${r === ROLLE ? ' aria-current="true"' : ''}>
              <b>${esc(NAMEN[r])}</b><span>${esc(KANN[r])}</span>
            </button>`).join('')}
        </div>
        <p class="demo-klein"><a href="./">Zur Einführung</a></p>
      </div>`);
  };

  window.demoRolleWechseln = async function(r){
    if(r === ROLLE){ if(typeof closeModal === 'function') closeModal(); return; }
    /* Noch nicht Geschicktes zuerst an den Ersatz-Server, sonst geht es beim Wechsel verloren. */
    try { if(typeof hofAbgleich === 'function') await hofAbgleich(); } catch(e){}
    location.href = `app.html?rolle=${encodeURIComponent(r)}`;
  };

  window.demoNeuStarten = function(){
    if(!confirm('Übung neu starten? Alles, was Sie hier eingetragen haben, wird gelöscht. Das betrifft nur diesen Browser.')) return;
    if(window.__demoAllesLoeschen) window.__demoAllesLoeschen();
    location.href = `app.html?rolle=${encodeURIComponent(ROLLE)}`;
  };

  /* ---------- Anmeldung → Rollenwahl ---------- */
  window.showLoginDialog = function(){ window.demoRolleWaehlen(); };
  window.hofAbmelden = async function(){ return window.demoRolleWechseln('gast'); };
  window.passwortVergessen = function(){};
  window.hofUmzugEinspielen = async function(){ toast('In der Übung abgeschaltet.'); };
  const helferPwAlt = window.hofHelferPasswortSetzen;
  window.hofHelferPasswortSetzen = function(){
    const aus = document.getElementById('helfer-pw-ergebnis');
    if(aus) aus.textContent = 'In der Übung abgeschaltet: Hier gibt es keine Passwörter.';
    else if(helferPwAlt) return helferPwAlt();
  };

  /* ---------- Versionen: in der Übung ohne Service Worker nicht nötig ---------- */
  window.versionPruefen = async function(){};
  window.versionPruefenKnopf = function(){ toast('Die Übung lädt immer den neuesten Stand.'); };

  /* ---------- Nichts verlässt die Übung ---------- */
  const anfrageSendenAlt = window.anfrageSenden;
  if(typeof anfrageSendenAlt === 'function'){
    window.anfrageSenden = function(qid){
      const a = typeof anfragenAufteilen === 'function' ? anfragenAufteilen().find(x => x.qid === qid) : null;
      if(a && a.typ !== 'eigen'){ toast('In der Übung wird keine Mail an Lieferanten geöffnet.'); return; }
      return anfrageSendenAlt(qid);
    };
  }
  const abschickenAlt = window.anfrageAbschicken;
  if(typeof abschickenAlt === 'function'){
    window.anfrageAbschicken = async function(art){
      await abschickenAlt(art);
      const h = document.querySelector('#modal-content .anf-hinweis');
      if(h && /angekommen/.test(h.textContent)){
        h.textContent = 'Übung: Die Anfrage wurde nicht verschickt. Als „Hof (Admin)“ sehen Sie sie jetzt im Eingang.';
      }
    };
  }
  document.addEventListener('click', ev => {
    const a = ev.target && ev.target.closest ? ev.target.closest('a[href^="mailto:"], a[href^="tel:"], a[href^="sms:"]') : null;
    if(!a) return;
    ev.preventDefault();
    toast('In der Übung wird nichts verschickt und niemand angerufen.');
  }, true);

  /* ---------- Start ---------- */
  function los(){
    leiste();
    document.documentElement.classList.add('ist-uebung');
    if(!window.__demoNeu) return;
    /* Erst zeigen, wenn die Übungsdaten da sind (die Beispielnummer kommt aus der Prüfliste), höchstens 4 s warten. */
    const start = Date.now();
    const warte = () => {
      const da = ROLLE !== 'helfer' || (typeof pruefung !== 'undefined' && pruefung && Object.keys(pruefung.liste || {}).length);
      if(da || Date.now() - start > 4000) window.demoAufgaben(true); else setTimeout(warte, 150);
    };
    setTimeout(warte, 400);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', los); else los();
})();
