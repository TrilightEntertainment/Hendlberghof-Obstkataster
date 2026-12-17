/* demo-vor.js — Übungsversion des Obstkatasters (Volkmar 17.12.2026)
   =========================================================================
   Läuft als ERSTES Skript, vor kern.js. Nur in der Übung (www.hendlberghof.at/kataster-demo/),
   nie im echten Kataster: tools/demo_bauen.py baut die Übung aus der Anwendung und setzt
   dieses Skript davor, demo.js dahinter. Die Anwendung selbst bleibt unverändert.

   1. Getrennter Gerätespeicher. Kataster und Übung liegen auf derselben Adresse und
      teilten sich sonst den Browserspeicher, also auch die echte Anmeldung
      („ansatzbuch.schluessel“). Jeder Name bekommt hier den Vorsatz „kataster-demo:“ –
      die Übung kann echte Einträge weder lesen noch überschreiben.

   2. Kein Server. Jede Anfrage an ../hofbuch/ beantwortet ein Ersatz-Server im Browser
      (gleiches Format, gleiche Rechte wie hofbuch/api.php). Sein Bestand liegt im
      Gerätespeicher unter „demo_server“: der öffentlich lesbare Stand des Katasters
      (data/demo_oeffentlich.json, beim Bauen geholt) und erfundene private Einträge
      (Ernten, Prüfliste, Aufgaben, Hinweise, Anfragen). Was jemand einträgt, bleibt in
      seinem Browser. „Neu starten“ löscht alles mit dem Vorsatz.

   3. Rolle ohne Passwort: app.html?rolle=gast|helfer|admin (von der Einführung). */
(function(){
  'use strict';

  /* ---------- 1. Gerätespeicher trennen ---------- */
  const PRAEFIX = 'kataster-demo:';
  const S = Storage.prototype;
  const roh = { get:S.getItem, set:S.setItem, weg:S.removeItem, key:S.key };
  const pk = k => PRAEFIX + String(k);
  S.getItem = function(k){ return roh.get.call(this, pk(k)); };
  S.setItem = function(k, v){ return roh.set.call(this, pk(k), v); };
  S.removeItem = function(k){ return roh.weg.call(this, pk(k)); };
  function eigeneSchluessel(st){
    const a = [];
    for(let i = 0; i < st.length; i++){ const k = roh.key.call(st, i); if(k && k.startsWith(PRAEFIX)) a.push(k); }
    return a;
  }
  S.clear = function(){ eigeneSchluessel(this).forEach(k => roh.weg.call(this, k)); };
  window.__demoAllesLoeschen = function(){
    [localStorage, sessionStorage].forEach(st => { try { eigeneSchluessel(st).forEach(k => roh.weg.call(st, k)); } catch(e){} });
  };

  /* ---------- 3. Rolle ---------- */
  const ROLLEN = ['gast', 'helfer', 'admin'];
  const GERAET = ['hendlberghof_obstdb_v1', 'hendlberghof_pruefung_v1', 'hendlberghof_hofsync_v1', 'hendlberghof_eingang_gesehen'];
  const lies = k => { try { return localStorage.getItem(k); } catch(e){ return null; } };
  const schreib = (k, v) => { try { localStorage.setItem(k, v); } catch(e){} };
  let rolle = ROLLEN.includes(lies('demo_rolle')) ? lies('demo_rolle') : 'gast';
  const q = new URLSearchParams(location.search);
  const gewuenscht = q.get('rolle');
  if(ROLLEN.includes(gewuenscht)){
    /* Neue Rolle: Gerätestand verwerfen und vom (Ersatz-)Server neu holen, wie nach Ab- und
       Anmelden – sonst blieben Kundendaten des Admins im Gerät eines „Helfers“ liegen. */
    if(gewuenscht !== rolle) GERAET.forEach(k => { try { localStorage.removeItem(k); } catch(e){} });
    rolle = gewuenscht;
    schreib('demo_rolle', rolle);
    window.__demoNeu = rolle;   /* demo.js zeigt die Aufgaben */
    q.delete('rolle');
    history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
  }
  window.__demoRolle = rolle;

  /* ---------- 2. Ersatz-Server ---------- */
  const SERVER_KEY = 'demo_server';
  let server = null;
  try { server = JSON.parse(lies(SERVER_KEY) || 'null'); } catch(e){}
  const merken = () => { try { localStorage.setItem(SERVER_KEY, JSON.stringify(server)); } catch(e){ console.warn('[Übung] Speicher voll?', e); } };
  const stempel = () => String(++server.n).padStart(9, '0');
  const echtFetch = window.fetch.bind(window);

  let bereit = null;
  function serverBereit(){
    if(server && server.e) return Promise.resolve();
    if(bereit) return bereit;
    bereit = Promise.all([
      echtFetch('data/demo_oeffentlich.json', { cache:'no-store' }).then(r => r.json()),
      echtFetch('data/baum_data.json').then(r => r.json()),
      echtFetch('data/sorten_data.json').then(r => r.json())
    ]).then(([oeff, baeume, sorten]) => {
      server = { n:0, e:{}, start:new Date().toISOString() };
      (oeff.eintraege || []).forEach(e => {
        if(e.geloescht) return;
        server.e[`${e.art}|${e.id}`] = { art:e.art, id:e.id, rev:1, geaendert:stempel(), daten:e.daten };
      });
      const eigene = (oeff.eintraege || []).filter(e => e.art === 'kataster_eigenbaum' && e.daten && e.daten.v).map(e => e.daten.v);
      demoBeispiele(baeume.concat(eigene), sorten, new Set((oeff.eintraege || []).filter(e => e.art === 'kataster_frueher').map(e => String(e.daten && e.daten.k)))).forEach(([art, k, v]) => {
        server.e[`${art}|${k}`] = { art, id:k, rev:1, geaendert:stempel(), daten:{ k, v } };
      });
      merken();
    });
    return bereit;
  }

  /* Rechte wie hofbuch/api.php; die Listen stehen in hofsync.js (bei der ersten Anfrage geladen). */
  const privatArten = () => new Set((typeof HOF_FAECHER !== 'undefined' ? HOF_FAECHER : []).filter(f => f.privat).map(f => f.art));
  function darfLesen(art){
    if(!privatArten().has(art)) return true;
    if(rolle === 'admin') return true;
    return rolle === 'helfer' && typeof HOF_HELFER_LESEN_PRIVAT !== 'undefined' && HOF_HELFER_LESEN_PRIVAT.includes(art);
  }
  function darfSchreiben(art){
    if(rolle === 'admin') return true;
    return rolle === 'helfer' && typeof HOF_HELFER_SCHREIBEN !== 'undefined' && HOF_HELFER_SCHREIBEN.includes(art);
  }
  const eingeloggt = () => rolle !== 'gast';

  async function antwort(aktion, url, body){
    await serverBereit();
    const p = new URL(url, location.href).searchParams;
    if(aktion === 'info') return [200, { rolle: eingeloggt() ? rolle : '' }];
    if(aktion === 'anmelden') return [403, { fehler:'In der Übung gibt es kein Passwort – die Rolle wählen Sie oben in der Übungsleiste.' }];
    if(aktion === 'abmelden') return [200, {}];
    if(aktion === 'helfer_passwort') return [403, { fehler:'In der Übung abgeschaltet: Hier gibt es keine Passwörter.' }];
    if(aktion === 'kataster_lesen'){
      const privat = p.get('privat') === '1', seit = p.get('seit') || '';
      if(privat && !eingeloggt()) return [401, { fehler:'Nicht angemeldet' }];
      const eintraege = Object.values(server.e).filter(e => {
        if(seit ? e.geaendert <= seit : e.geloescht) return false;
        return privat ? darfLesen(e.art) : !privatArten().has(e.art);
      }).map(e => e.geloescht ? { art:e.art, id:e.id, rev:e.rev, geaendert:e.geaendert, geloescht:true }
                              : { art:e.art, id:e.id, rev:e.rev, geaendert:e.geaendert, daten:e.daten });
      return [200, { jetzt:String(server.n).padStart(9, '0'), rolle: eingeloggt() ? rolle : '', eintraege }];
    }
    if(aktion === 'kataster_speichern'){
      if(!eingeloggt()) return [401, { fehler:'Nicht angemeldet' }];
      const liste = (body && body.eintraege) || [];
      if(liste.some(e => !darfSchreiben(e.art))) return [403, { fehler:'Das darf nur der Admin ändern.' }];
      const ergebnisse = liste.map(e => {
        const sk = `${e.art}|${e.id}`, alt = server.e[sk], altRev = alt ? alt.rev : 0;
        if((e.rev || 0) !== altRev){
          return alt && !alt.geloescht ? { konflikt:true, rev:altRev, daten:alt.daten } : { konflikt:true, rev:altRev, geloescht:true };
        }
        server.e[sk] = e.loeschen ? { art:e.art, id:e.id, rev:altRev + 1, geaendert:stempel(), geloescht:true }
                                  : { art:e.art, id:e.id, rev:altRev + 1, geaendert:stempel(), daten:e.daten };
        return { rev:altRev + 1 };
      });
      merken();
      return [200, { ergebnisse }];
    }
    if(aktion === 'kataster_anfrage'){
      /* Kommt nicht beim Hof an, sondern in den Eingang des Admins dieser Übung. */
      const b = body || {};
      const k = `a${Date.now().toString(36)}`;
      server.e[`kataster_anfrage|${k}`] = { art:'kataster_anfrage', id:k, rev:1, geaendert:stempel(),
        daten:{ k, v:{ zeit:new Date().toISOString(), art:String(b.art || 'beratung'), name:String(b.name || '').slice(0, 120),
          email:String(b.email || '').slice(0, 120), telefon:String(b.telefon || '').slice(0, 60), adresse:'',
          text:String(b.text || '').slice(0, 3000), erledigt:null } } };
      merken();
      return [200, { ok:true }];
    }
    return [404, { fehler:'In der Übung nicht verfügbar.' }];
  }

  window.fetch = function(input, init){
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    if(/(^|\/)hofbuch\//.test(url)){
      const aktion = new URL(url, location.href).searchParams.get('aktion') || '';
      let body = null;
      try { body = init && init.body ? JSON.parse(init.body) : null; } catch(e){}
      return new Promise(r => setTimeout(r, 120))
        .then(() => antwort(aktion, url, body))
        .then(([status, j]) => new Response(JSON.stringify(j), { status, headers:{ 'Content-Type':'application/json' } }));
    }
    /* Kein Service Worker in der Übung, also auch keine Versionsprüfung. */
    if(/(^|\/)sw\.js(\?|$)/.test(url)) return Promise.resolve(new Response('', { status:404 }));
    return echtFetch(input, init);
  };

  /* ---------- Erfundene Beispieldaten ----------
     Bäume und Sorten sind echt (ohnehin öffentlich); Ernten, Prüfliste, Ergebnisse, Funde,
     Aufgaben, Hinweise, Protokoll und Anfragen sind erfunden, Namen ebenso. Zeiten relativ zu
     heute, damit der Eingang immer „frisch“ aussieht. */
  function demoBeispiele(baeume, sorten, frueher){
    const jetzt = Date.now(), TAG = 864e5;
    const vor = (tage, std) => new Date(jetzt - tage * TAG - (std || 0) * 36e5).toISOString();
    const heute = new Date();
    const ernteJahr = heute.getMonth() >= 8 ? heute.getFullYear() : heute.getFullYear() - 1;
    const sicher = id => /^[A-Za-z0-9_-]{1,64}$/.test(String(id));
    const ids = new Set(baeume.map(b => String(b.id)));
    /* Nur lebende Bäume: abgegangene stehen unter „frühere Bäume“, manche tragen „tot“ im Sortennamen */
    const mitSorte = baeume.filter(b => b && b.id && b.sorte && sicher(b.id) && !frueher.has(String(b.id)) && !/\btot\b/i.test(b.sorte));
    const art = f => mitSorte.filter(b => b.frucht === f).sort((a, b) => String(a.id).localeCompare(String(b.id), 'de', { numeric:true }));
    const aepfel = art('Apfel'), birnen = art('Birne');
    const nimm = (liste, i) => liste.length ? liste[i % liste.length] : mitSorte[i % Math.max(1, mitSorte.length)];
    const aus = [];

    /* Ernten an echten Bäumen */
    const menge = [14, 22, 8, 31, 12, 18, 6, 25];
    const bem = ['für Most', 'Tafelobst', '', 'Hälfte Fallobst', 'Lager', '', 'für Saft', 'Tafelobst'];
    for(let i = 0; i < 8; i++){
      const b = i < 6 ? nimm(aepfel, i * 3) : nimm(birnen, i);
      if(!b) continue;
      const tag = 5 + i * 3;
      const liste = [{ datum:`${ernteJahr}-${i < 3 ? '09' : '10'}-${String(Math.min(28, tag)).padStart(2, '0')}`, menge:menge[i], bemerkung:bem[i] }];
      if(i % 3 === 0) liste.push({ datum:`${ernteJahr - 1}-10-${String(Math.min(28, tag + 2)).padStart(2, '0')}`, menge:Math.round(menge[i] * 0.7), bemerkung:'' });
      aus.push(['kataster_ernte', String(b.id), liste]);
    }

    /* Prüfliste: erfundene Topf- und Beetbäume mit Etiketten, die es im Kataster nicht gibt */
    const sortenNamen = s => [...new Set(sorten.filter(x => x && x.sorte && x.frucht === s).map(x => x.sorte))];
    const sApfel = sortenNamen('Apfel'), sBirne = sortenNamen('Birne');
    const unterlagen = ['MM106', 'M26', 'Pyrodwarf', 'Sämling', 'MM106', 'Bittenfelder'];
    /* Durchgehender freier Bereich (1001, 1002 …), damit die Aufgabe ein Beispiel nennen kann */
    let nr = 1001;
    while(Array.from({ length:40 }, (_, i) => String(nr + i)).some(x => ids.has(x))) nr += 100;
    const freieNummer = () => String(nr++);
    const gebiete = ['Waldgarten', 'Waldgarten', 'Waldgarten', 'Segment A', 'Segment B'];
    for(let i = 0; i < 24; i++){
      const birne = i % 5 === 3;
      const namen = birne && sBirne.length ? sBirne : sApfel;
      const pnr = `P${String(i + 1).padStart(3, '0')}`;
      aus.push(['kataster_pruefliste', pnr, { pnr, alt_id:freieNummer(), sorte:namen.length ? namen[(i * 7) % namen.length] : 'unbekannt',
        frucht:birne ? 'Birne' : 'Apfel', gebiet:gebiete[i % gebiete.length], vermehrung:'Veredelung',
        unterlage:birne ? 'Quitte A' : unterlagen[i % unterlagen.length], veredelt:String(2022 + (i % 3)), anzahl:1, folge:i + 1 }]);
    }
    aus.push(['kataster_pruefinfo', 'listeStand', vor(40)]);
    aus.push(['kataster_pruefinfo', 'listeQuelle', 'Übungsliste (erfunden)']);
    const erg = [
      ['P001', 'stimmt', '', 'Anna', 3], ['P002', 'stimmt', '', 'Anna', 3, 'eingewurzelt'], ['P003', 'ohneEtikett', 'Etikett unleserlich', 'Martin', 2],
      ['P004', 'tot', 'Wühlmausschaden', 'Martin', 2], ['P006', 'abweichend', 'Etikett zeigt andere Sorte', 'Anna', 1],
      ['P007', 'stimmt', 'Zum Auspflanzen bereit', 'Anna', 1], ['P011', 'stimmt', '', 'Martin', 1, 'ausgepflanzt'], ['P012', 'fehlt', '', 'Martin', 1]
    ];
    /* Zwei stehen schon im Boden: die kann der Admin unter „Übernehmen“ ins Kataster holen. */
    erg.forEach(([pnr, status, notiz, von, tage, ort]) => aus.push(['kataster_pruefergebnis', pnr,
      Object.assign({ status, notiz, zeit:vor(tage, 2), von }, ort ? { ort } : {})]));
    const fundSorte = sApfel.length ? sApfel[3 % sApfel.length] : 'unbekannt';
    aus.push(['kataster_prueffund', 'F-uebung1', { id:'F-uebung1', etikett:freieNummer(), standort:'', sorte:fundSorte, frucht:'Apfel',
      gebiet:'Waldgarten', unterlage:'MM106', veredelt:String(heute.getFullYear() - 1), ausgepflanzt:'', vermehrung:'Veredelung',
      herkunft:'', anzahl:1, status:'stimmt', ort:'beet', notiz:'Stand nicht auf der Liste', zeit:vor(1, 3), von:'Martin' }]);

    /* Aufgaben, Hinweise, Protokoll */
    const a1 = nimm(aepfel, 1), a2 = nimm(aepfel, 2), a3 = nimm(aepfel, 4), b1 = nimm(birnen, 0);
    const id = b => b ? String(b.id) : '';
    aus.push(['kataster_aufgabe', 'u1', { text:'Etiketten erneuern, sie sind kaum noch lesbar.', baeume:[id(a1), id(a2)].filter(Boolean), ort:'', fuer:'',
      angelegt:vor(4), von:'Volkmar', erledigt:null }]);
    aus.push(['kataster_aufgabe', 'u2', { text:'Baumscheiben ausmähen und mit Holzhäcksel mulchen.', baeume:[id(b1)].filter(Boolean), ort:'', fuer:'Martin',
      angelegt:vor(6), von:'Volkmar', erledigt:null }]);
    aus.push(['kataster_aufgabe', 'u3', { text:'Leimringe an den jungen Apfelbäumen kontrollieren.', baeume:[], ort:'Waldgarten', fuer:'',
      angelegt:vor(9), von:'Volkmar', erledigt:{ zeit:vor(1, 5), von:'Anna' } }]);
    aus.push(['kataster_hinweis', 'h1', { baum:id(a3), text:'Etikett fehlt, die Sorte stimmt aber wohl.', von:'Anna', zeit:vor(1, 4), erledigt:null }]);
    aus.push(['kataster_hinweis', 'h2', { baum:id(a2), text:'Starker Wühlmausbefall an der Baumscheibe.', von:'Martin', zeit:vor(3), erledigt:null }]);
    aus.push(['kataster_hinweis', 'h3', { baum:id(b1), text:'Ast nach dem Sturm abgebrochen.', von:'Anna', zeit:vor(20), erledigt:{ zeit:vor(18), von:'Volkmar' } }]);
    const e0 = aus.find(x => x[0] === 'kataster_ernte');
    if(e0) aus.push(['kataster_protokoll', 'p1', { zeit:vor(2, 1), von:'Anna', art:'ernte', baum:e0[1], text:`${e0[2][0].menge} kg ${e0[2][0].bemerkung}`.trim() }]);
    aus.push(['kataster_protokoll', 'p2', { zeit:vor(2, 3), von:'Martin', art:'lage', baum:id(a1), text:'auf der Karte gesetzt' }]);
    aus.push(['kataster_protokoll', 'p3', { zeit:vor(5), von:'Anna', art:'beob', baum:id(a3), text:'Blattläuse an den Triebspitzen' }]);

    /* Anfragen von Kundschaft (erfunden, Adressen unter example.org) */
    aus.push(['kataster_anfrage', 'a-uebung1', { zeit:vor(1, 6), art:'beratung', name:'Maria Beispiel', email:'maria@example.org', telefon:'', adresse:'',
      text:'Wir haben einen Garten auf 450 m Seehöhe mit schwerem Lehmboden. Welcher Apfel eignet sich zum Essen und für Most?', erledigt:null }]);
    aus.push(['kataster_anfrage', 'a-uebung2', { zeit:vor(5), art:'bestellung', name:'Karl Muster', email:'karl@example.org', telefon:'', adresse:'',
      text:`Ich hätte gerne zwei Halbstämme${a1 ? ` der Sorte ${a1.sorte}` : ''} für den Herbst.`, erledigt:null }]);
    return aus;
  }
})();
