// APP: un solo DOMContentLoaded
document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);
  let articoli = [], ordini = [], vendite = [], ordForn = [], utenti = [], registro = [];
  let fornAperto = null;
  let quanteReg = 200, fineReg = null;
  let editArt = null, modificaArt = false, editOrd = null, fotoCorrente = null, editUte = null;
  let magazzino = "monoporzioni"; // quello aperto nella scheda Magazzino
  let bozza = {}; // scatole da riordinare digitate: { artId: "3" }
  let unsubs = [];

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const prenotati = () => calcolaPrenotati(ordini);
  const inArrivo = () => calcolaInArrivo(ordForn);
  const nomeArt = (id) => articoli.find((a) => a.id === id)?.nome || "(prodotto eliminato)";
  nomeProdotto = nomeArt;
  const esistenti = () => new Set(articoli.map((a) => a.id));
  // Prodotti di un ordine, divisi per magazzino
  const merce = (righe) => dividiRighe(righe, articoli).map(([t, r]) => TIPI[t].icona + " " + elencoRighe(r)).join(" · ");
  const mercePdf = (righe) => dividiRighe(righe, articoli).map(([t, r]) => nomeTipo(t) + ":\n" + Object.entries(r).map(([id, q]) => q + " x " + nomeArt(id)).join("\n")).join("\n");
  const badgeTipo = (t) => `<span class="badge ${t}">${TIPI[t].icona} ${TIPI[t].nome}</span>`;
  // L'altra metà di un ordine diviso in due spedizioni
  const gemello = (o) => (o?.gruppo ? ordini.find((x) => x.gruppo === o.gruppo && x.id !== o.id) : null);
  const thumb = (a) => (a && a.foto ? `<img class="thumb" src="${esc(a.foto)}" alt="" />` : '<div class="thumb vuoto">📦</div>');
  const intPos = (v) => Math.max(0, Math.floor(Number(v) || 0));

  // Giro consegne e archivio clienti (js/consegne.js)
  const giro = creaConsegne({
    $, esc, merce, mercePdf, esistenti, ordini: () => ordini,
    apriOrdine: (id) => apriOrdine(id), renderOrdini: () => renderOrdini(),
    preparaPdf: () => preparaPdf(), esportaPdf: (d, n) => esportaPdf(d, n),
    prezziCliente: (id) => ddt.prezziCliente(id), prezziAttivi: () => ddt.attivo(), avvisoRegole: () => ddt.avvisoRegole,
    clienteScelto: () => ddt.mostraTotale(righeScritte(), editOrd)
  });
  // Prezzi, DDT e riepilogo del mese (js/ddt.js)
  const ddt = creaSchedaDdt({
    $, esc, articoli: () => articoli, cliente: (id) => giro.cliente(id), clienteOrdine: () => giro.clienteOrdine(), indirizzoOrdine: (o) => giro.indirizzoOrdine(o),
    ordineAperto: () => ($("modale-ordine").classList.contains("nascosto") ? null : editOrd),
    ordineModificato: () => !stesseRighe(righeScritte(), editOrd?.righe),
    cambiaMittente: (m) => cambiaMittente(m), preparaPdf: () => preparaPdf(), esportaPdf: (d, n) => esportaPdf(d, n),
    cambiato: () => { renderOrdini(); if (!$("modale-ordine").classList.contains("nascosto")) { ddt.mostraTotale(righeScritte(), editOrd); ddt.apriOrdine(editOrd); } }
  });

  // ---------- Login / password ----------
  $("form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-errore").textContent = "";
    $("btn-login").disabled = true;
    try { await login($("login-email").value, $("login-password").value); }
    catch (err) { $("login-errore").textContent = err; }
    $("btn-login").disabled = false;
  });
  $("btn-password-dimenticata").addEventListener("click", async () => {
    const m = $("reset-messaggio");
    const email = $("login-email").value.trim();
    if (!email) { m.style.color = "#c0392b"; m.textContent = "Scrivi prima la tua email."; return; }
    try { await inviaResetPassword(email); m.style.color = "#2e7d32"; m.textContent = "Email di reset inviata."; }
    catch (err) { m.style.color = "#c0392b"; m.textContent = err; }
  });
  $("btn-logout").addEventListener("click", logout);
  $("btn-cambia-password").addEventListener("click", async () => {
    const n = await chiediPassword("Nuova password (minimo 6 caratteri)");
    if (!n) return;
    try { await cambiaPassword(n); avvisa("Password cambiata."); } catch (err) { avvisa(err); }
  });

  // ---------- Tab ----------
  function apriTab(nome) {
    document.querySelectorAll(".tab-btn").forEach((x) => x.classList.toggle("attivo", x.dataset.tab === nome));
    document.querySelectorAll(".tab-content").forEach((t) => t.classList.toggle("attivo", t.id === "tab-" + nome));
  }
  document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => apriTab(b.dataset.tab)));

  // ---------- Magazzino ----------
  function renderMagazzino() {
    const p = prenotati(), ia = inArrivo();
    const t = $("input-ricerca-art").value.trim().toLowerCase();
    const st = $("select-stato-art").value;
    const miei = articoli.filter((a) => tipoDi(a) === magazzino);
    const altro = magazzino === "lievitati" ? "monoporzioni" : "lievitati";
    document.querySelectorAll("#scelta-magazzino [data-tipo]").forEach((b) => {
      const t = b.dataset.tipo, suoi = articoli.filter((a) => tipoDi(a) === t);
      const sotto = suoi.filter((a) => { const s = statoArticolo(a, p[a.id], ia[a.id]); return s.sotto || s.esaurito; }).length;
      b.setAttribute("aria-pressed", t === magazzino);
      b.querySelector("small").textContent = TIPI[t].temp + " · " + suoi.length + (suoi.length === 1 ? " prodotto" : " prodotti") + (sotto ? " · " + sotto + " sotto scorta" : "");
    });
    const pezzi = miei.reduce((n, a) => n + (Number(a.quantita) || 0), 0);
    const trova = (a) => {
      if (t && !((a.nome || "").toLowerCase().includes(t) || (a.codice || "").toLowerCase().includes(t))) return false;
      const s = statoArticolo(a, p[a.id], ia[a.id]);
      if (st === "sotto" && !(s.sotto || s.esaurito)) return false;
      if (st === "esaurito" && !s.esaurito) return false;
      return true;
    };
    const l = miei.filter(trova), altrove = t ? articoli.filter((a) => tipoDi(a) === altro && trova(a)).length : 0;
    $("lista-articoli").innerHTML = l.length ? l.map((a) => {
      const s = statoArticolo(a, p[a.id], ia[a.id]);
      const cls = s.esaurito ? "esaurito" : s.sotto ? "sotto" : "";
      let b = "";
      if (s.esaurito) b += '<span class="badge">Esaurito</span>';
      else if (s.sotto) b += '<span class="badge warn">Sotto scorta</span>';
      if (s.daRiordinare) b += `<span class="badge blu">Da riordinare: ${scatoleTesto(scatoleSuggerite(a, p[a.id], ia[a.id]))}</span>`;
      else if (ia[a.id]) b += `<span class="badge blu">In arrivo: ${ia[a.id]} pz</span>`;
      const min = a.scortaMinima == null || a.scortaMinima === "" ? "" : " · min " + inScatole(a, a.scortaMinima);
      return `<div class="card ${cls}" data-id="${esc(a.id)}">${thumb(a)}
        <div class="info"><div class="titolo">${esc(a.nome)}</div>
        <div class="dettagli">${a.codice ? esc(a.codice) + " · " : ""}${perScatola(a)} pz/scatola${min}</div>
        <div class="dettagli">Reale ${Number(a.quantita) || 0} · Prenotati ${p[a.id] || 0}</div>
        <div class="dettagli">${b}</div></div>
        <div class="qta">${s.disponibili}<small>disponibili</small></div></div>`;
    }).join("") : `<div class="stato-vuoto">${miei.length ? "Nessun prodotto trovato." : "Nessun prodotto in " + TIPI[magazzino].nome + ".<br />Aggiungili con <b>+ Prodotto</b>, oppure spostali dall'altro magazzino con <b>Sposta prodotti</b>."}</div>`;
    $("btn-sposta").classList.toggle("nascosto", !isAdmin() || !articoli.length);
    $("riepilogo-articoli").textContent = `${pezzi} pezzi in magazzino` + (altrove ? ` · ${altrove} ${altrove === 1 ? "trovato" : "trovati"} in ${TIPI[altro].nome}` : "");
  }
  ["input-ricerca-art", "select-stato-art"].forEach((id) => $(id).addEventListener("input", renderMagazzino));
  $("lista-articoli").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriArticolo(c.dataset.id); });

  $("scelta-magazzino").addEventListener("click", (e) => { const b = e.target.closest("[data-tipo]"); if (b) { magazzino = b.dataset.tipo; renderMagazzino(); } });

  // Sposta prodotti da un magazzino all'altro
  $("btn-sposta").addEventListener("click", () => {
    const da = articoli.some((a) => tipoDi(a) === magazzino) ? magazzino : magazzino === "lievitati" ? "monoporzioni" : "lievitati";
    $("spo-da").value = da;
    riempiSposta();
    $("modale-sposta").classList.remove("nascosto");
  });
  const versoSposta = () => ($("spo-da").value === "lievitati" ? "monoporzioni" : "lievitati");
  const sceltiSposta = () => [...document.querySelectorAll("#spo-lista input:checked")].map((x) => articoli.find((a) => a.id === x.value)).filter(Boolean);
  function contaSposta() {
    const n = sceltiSposta().length;
    $("btn-salva-sposta").disabled = !n;
    $("btn-salva-sposta").textContent = "Sposta " + (n ? n + " " : "") + "in " + TIPI[versoSposta()].nome;
  }
  function riempiSposta() {
    const l = articoli.filter((a) => tipoDi(a) === $("spo-da").value);
    $("spo-lista").innerHTML = l.map((a) => `<label class="spunta"><input type="checkbox" value="${esc(a.id)}" />${thumb(a)}<span>${esc(a.nome)}</span></label>`).join("") || '<p class="testo-secondario">Nessun prodotto in questo magazzino.</p>';
    contaSposta();
  }
  $("spo-da").addEventListener("change", riempiSposta);
  $("spo-lista").addEventListener("change", contaSposta);
  const chiudiSposta = () => $("modale-sposta").classList.add("nascosto");
  $("btn-annulla-sposta").addEventListener("click", chiudiSposta);
  $("form-sposta").addEventListener("submit", async (e) => {
    e.preventDefault();
    const l = sceltiSposta(), verso = versoSposta();
    if (!isAdmin() || !l.length) return;
    $("btn-salva-sposta").disabled = true;
    try { await spostaArticoli(l, verso); chiudiSposta(); magazzino = verso; renderMagazzino(); }
    catch (err) { avvisa("Errore: " + err.message); contaSposta(); }
  });

  // ---------- Ordini clienti ----------
  function renderOrdini() {
    const st = $("select-stato-ordini").value;
    const t = $("input-ricerca-ordini").value.trim().toLowerCase();
    let l = ordini.filter((o) => (!st || (st === "spedire" ? o.stato === "prenotato" && o.modalita === "spedizione" : o.stato === st)) && (!t || (o.cliente || "").toLowerCase().includes(t)));
    l.sort((a, b) => (a.dataRitiro || "").localeCompare(b.dataRitiro || ""));
    if (st === "ritirato") l.reverse();
    $("lista-ordini").innerHTML = l.length ? l.map((o) => {
      const righe = Object.entries(o.righe || {}).filter(([, q]) => q > 0);
      const pezzi = righe.reduce((s, [, q]) => s + Number(q), 0), importo = ddt.totaleOrdine(o), suoDdt = ddt.diOrdine(o.id);
      const g = giorniA(o.dataRitiro);
      let b = "";
      if (o.stato === "ritirato") b = `<span class="badge ok">${modalitaDi(o).fatto}</span>`;
      else if (g < 0) b = '<span class="badge">In ritardo</span>';
      else if (g === 0) b = '<span class="badge warn">Oggi</span>';
      else if (g === 1) b = '<span class="badge warn">Domani</span>';
      const cls = o.stato === "ritirato" ? "" : g < 0 ? "esaurito" : g <= 1 ? "sotto" : "";
      return `<div class="card ${cls}" data-id="${esc(o.id)}">
        <div class="info"><div class="titolo">${esc(o.cliente)}</div>
        <div class="dettagli">${esc(merce(o.righe))}</div>
        <div class="dettagli">${giro.isPuntoVendita(o) ? "🏪 Punto vendita · " : ""}${modalitaDi(o).icona} ${modalitaDi(o).nome} ${formattaData(o.dataRitiro)} ${b}</div>${o.modalita === "ritiro" ? "" : `<div class="dettagli">${esc(giro.indirizzoOrdine(o))}</div>`}${o.modalita === "spedizione" ? `<div class="dettagli">${esc(testoPallet(palletOrdine(o)))}</div>` : ""}${o.modalita === "spedizione" ? `<div class="dettagli">${dividiRighe(o.righe, articoli).map(([t]) => badgeTipo(t)).join("")}${gemello(o) ? "Una delle 2 spedizioni dell'ordine" : ""}</div>` : ""}${testoSpedizione(o) ? `<div class="dettagli">${esc(testoSpedizione(o))}</div>` : ""}${suoDdt ? `<div class="dettagli">📄 DDT n. ${suoDdt.numero}</div>` : ""}</div>
        <div class="qta">${pezzi}<small>pezzi</small>${importo === null ? "" : `<small>${euro(importo)}</small>`}</div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessun ordine.</div>';
    const da = ordini.filter((o) => o.stato === "prenotato");
    const pz = Object.values(prenotati()).reduce((s, q) => s + q, 0), sped = da.filter((o) => o.modalita === "spedizione").length;
    $("riepilogo-ordini").textContent = `${da.length} ordini da evadere · ${pz} pezzi prenotati${sped ? " · " + sped + " da spedire" : ""}`;
  }
  ["input-ricerca-ordini", "select-stato-ordini"].forEach((id) => $(id).addEventListener("input", renderOrdini));
  $("lista-ordini").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriOrdine(c.dataset.id); });

  // Righe con quantità (ordini clienti)
  function riga(a, disp, val) {
    const pz = perScatola(a);
    return `<div class="riga-ordine" data-id="${esc(a.id)}" data-tipo="${tipoDi(a)}" data-pz="${pz}" data-disp="${disp}" data-reale="${Number(a.quantita) || 0}" data-nome="${esc((a.nome || "").toLowerCase())}">
      ${thumb(a)}<div class="nome">${esc(a.nome)}<small>disponibili: ${disp} pz · ${pz} pz/scatola</small></div>
      <div class="qta-col"><div class="qta-riga"><input type="number" class="qty-input" min="0" step="1" inputmode="numeric" value="${val || ""}" placeholder="0" />
      <select class="unita-sel"><option value="pz">pz</option><option value="sc">scatole</option></select></div>
      <span class="piccolo-pz conv"></span></div></div>`;
  }
  // quantità della riga in pezzi (le scatole vengono moltiplicate per i pezzi per scatola)
  function qtaPezzi(r) {
    const q = intPos(r.querySelector("input").value);
    return r.querySelector(".unita-sel").value === "sc" ? q * Number(r.dataset.pz) : q;
  }
  // Mostra solo i prodotti cercati e del magazzino scelto. Le quantità delle righe nascoste restano nell'ordine
  function filtraRighe(contId, testo, tipo) {
    const t = testo.trim().toLowerCase();
    const righe = [...document.querySelectorAll("#" + contId + " .riga-ordine[data-id]")];
    righe.forEach((r) => r.classList.toggle("nascosto", (!!t && !r.dataset.nome.includes(t)) || (!!tipo && r.dataset.tipo !== tipo)));
    // Nasconde il titolo di un magazzino senza risultati
    document.querySelectorAll("#" + contId + " .titolo-tipo").forEach((h) => {
      let x = h.nextElementSibling;
      while (x?.matches(".riga-ordine.nascosto")) x = x.nextElementSibling;
      h.classList.toggle("nascosto", !x || x.classList.contains("titolo-tipo"));
    });
    return !righe.length || righe.some((r) => !r.classList.contains("nascosto"));
  }
  function filtraOrdine() {
    $("ord-nessuno").classList.toggle("nascosto", filtraRighe("ord-righe", $("ord-cerca").value, $("ord-tipo").value));
    notaNascosti();
  }
  // Ricorda le quantità già scritte che il filtro sta nascondendo
  function notaNascosti() {
    const n = {};
    document.querySelectorAll("#ord-righe .riga-ordine.nascosto[data-id]").forEach((r) => { const q = qtaPezzi(r); if (q) n[r.dataset.tipo] = (n[r.dataset.tipo] || 0) + q; });
    const l = Object.entries(n).map(([t, q]) => TIPI[t].icona + " " + q + " pz di " + TIPI[t].nome.toLowerCase());
    $("ord-nascosti").classList.toggle("nascosto", !l.length);
    $("ord-nascosti").textContent = "Nell'ordine ci sono anche, non mostrati qui: " + l.join(", ") + ".";
  }
  function totaleRighe(contId, outId) {
    let tot = 0;
    document.querySelectorAll("#" + contId + " .riga-ordine[data-id]").forEach((r) => {
      const q = qtaPezzi(r);
      tot += q;
      r.classList.toggle("eccesso", q > Number(r.dataset.disp));
      r.querySelector(".conv").textContent = r.querySelector(".unita-sel").value === "sc" && q ? "= " + q + " pz" : "";
    });
    $(outId).textContent = "Totale: " + tot + " pezzi";
    notaNascosti();
    aggiornaPallet();
  }

  // Righe di prodotti con il titolo del loro magazzino
  const titoloTipo = (t) => `<h3 class="sezione titolo-tipo ${t}">${TIPI[t].icona} ${nomeTipo(t)}</h3>`;
  const perMagazzino = (l, disegna) => Object.keys(TIPI).map((t) => {
    const suoi = l.filter((a) => tipoDi(a) === t);
    return suoi.length ? titoloTipo(t) + suoi.map(disegna).join("") : "";
  }).join("");
  const palletOrdine = (o) => palletPerTipo(o.righe, articoli, pedanaDi(o));
  const pedanaScritta = () => { const v = Number($("ord-pedana").value); return $("ord-pedana").value !== "" && v >= 0 && v <= 60 ? v : PALLET.pedana; };
  function righeScritte() {
    let righe = editOrd?.righe;
    const campi = [...document.querySelectorAll("#ord-righe .riga-ordine[data-id]")];
    if (campi.length) righe = Object.fromEntries(campi.map((r) => [r.dataset.id, qtaPezzi(r)]));
    return righe;
  }
  function aggiornaPallet() {
    ddt.mostraTotale(righeScritte(), editOrd);
    const parti = dividiRighe(righeScritte(), articoli), tipi = parti.map(([t]) => t), spedizione = $("ord-modalita").value === "spedizione";
    const misto = tipi.length > 1;
    $("etichetta-corriere").textContent = tipi.length ? TIPI[tipi[0]].corriere : "Corriere";
    $("ord-misto").classList.toggle("nascosto", !misto || !spedizione);
    $("ord-misto").textContent = !editOrd ? "Le monoporzioni viaggiano a -18 °C, i lievitati con un corriere normale. Quando salvi, l'ordine diventa due spedizioni separate, ognuna con il suo corriere. Quello scritto qui sotto vale per le monoporzioni."
      : editOrd.stato !== "ritirato" ? "Qui ci sono monoporzioni e lievitati, che viaggiano separati. Quando l'admin salva l'ordine, diventa due spedizioni." : "Questo ordine conteneva monoporzioni e lievitati.";
    const l = palletPerTipo(righeScritte(), articoli, pedanaScritta());
    $("ord-pallet").innerHTML = !l.length ? '<p class="testo-secondario">Scrivi le quantità dei prodotti: qui compare l\'altezza del collo.</p>'
      : parti.map(([t]) => {
        const suoi = l.filter((p) => p.tipo === t);
        return `<p class="testo-secondario">${badgeTipo(t)} ${scatoleTesto(suoi.reduce((n, p) => n + p.scatole, 0))} · ${suoi.length} pallet ${PALLET.base} cm</p>` + suoi.map((p) => {
        const ultimo = p.scatole % SCATOLE[t].perStrato;
        return `<div class="pallet"><div>${p.di > 1 ? "<b>Pallet " + p.num + "</b> · " : ""}${scatoleTesto(p.scatole)}, ${p.strati} ${SCATOLE[t].strato[p.strati === 1 ? 0 : 1]}${ultimo ? " (l'ultimo con " + ultimo + ")" : ""}</div><strong>${cm(p.altezza)}<small>altezza totale</small></strong></div>`;
      }).join("");
    }).join("");
  }
  $("ord-pedana").addEventListener("input", aggiornaPallet);

  // Cartello da stampare: usa quello che si vede nell'ordine in questo momento
  async function cambiaMittente(m) {
    // La prima volta propone il punto di partenza del giro, se c'è
    const nuovo = await chiediMittente(m || { nome: "Faniart", ...(await leggiImpostazione("giro"))?.partenza });
    if (nuovo) await salvaMittente(nuovo, m);
    return nuovo;
  }
  const erroreCartello = (e) => avvisa(e.code === "permission-denied" ? "Non riesco a leggere il mittente: l'admin deve aggiornare le regole in Firebase." : "Errore: " + e.message);
  $("btn-cartello").addEventListener("click", async () => {
    const v = (id) => $(id).value.trim(), b = $("btn-cartello");
    const dati = { cliente: v("ord-cliente"), telefono: v("ord-telefono"), indirizzo: v("ord-indirizzo"), pallet: palletPerTipo(righeScritte(), articoli, pedanaScritta()) };
    // In un ordine misto il corriere scritto è quello delle monoporzioni
    dati.pallet.forEach((p) => { if (p.tipo === dati.pallet[0].tipo) Object.assign(p, { corriere: v("ord-corriere"), tracking: v("ord-tracking") }); });
    const manca = [[dati.cliente, "il cliente"], [dati.indirizzo, "l'indirizzo di spedizione"], [dati.pallet.length, "le quantità dei prodotti"]].filter(([x]) => !x).map(([, t]) => t);
    if (manca.length) { avvisa("Per il cartello manca: " + manca.join(", ") + "."); return; }
    const giorno = $("ord-data").value || oggiISO();
    b.disabled = true;
    try {
      let m = await leggiImpostazione("mittente");
      if (!m && !isAdmin()) { avvisa("Manca il mittente: l'admin deve scriverlo una volta, con \"Cambia mittente\" sotto il tasto del cartello."); return; }
      if (!m) m = await cambiaMittente(null);
      if (m) await esportaPdf(creaCartelli(await preparaPdf(), dati, m), "cartello-" + (testoPdf(dati.cliente).replace(/[^\wÀ-ÿ]+/g, "-").replace(/^-|-$/g, "") || "pallet") + "-" + giorno + ".pdf");
    } catch (e) { erroreCartello(e); } finally { b.disabled = false; }
  });
  $("btn-mittente").addEventListener("click", async () => {
    try { await cambiaMittente(await leggiImpostazione("mittente")); } catch (e) { erroreCartello(e); }
  });
  function aggiornaModalita() {
    const m = $("ord-modalita").value;
    $("campo-indirizzo").classList.toggle("nascosto", m === "ritiro");
    ["campo-spedizione", "campo-pallet"].forEach((id) => $(id).classList.toggle("nascosto", m !== "spedizione"));
    $("etichetta-indirizzo").textContent = m === "spedizione" ? "Indirizzo di spedizione" : "Indirizzo di consegna";
    $("etichetta-data").textContent = m === "spedizione" ? "Giorno in cui parte" : "Data";
  }
  $("ord-modalita").addEventListener("change", () => { aggiornaModalita(); aggiornaPallet(); });
  $("ord-righe").addEventListener("input", () => totaleRighe("ord-righe", "ord-totale"));
  $("ord-righe").addEventListener("change", () => totaleRighe("ord-righe", "ord-totale"));
  ["ord-cerca", "ord-tipo"].forEach((id) => $(id).addEventListener("input", filtraOrdine));

  function apriOrdine(id) {
    editOrd = id ? ordini.find((x) => x.id === id) : null;
    const o = editOrd;
    const w = isAdmin(); // la segreteria carica gli ordini nuovi, solo l'admin li modifica
    const ritirato = o?.stato === "ritirato";
    const bloccato = ritirato || (o ? !w : !puoCaricareOrdini());
    const p = prenotati();
    // Una spedizione già divisa contiene solo i prodotti del suo magazzino: gli altri si cambiano nell'altra
    const altra = gemello(o), suoi = dividiRighe(o?.righe, articoli).map(([t]) => t);
    const ordinabili = altra ? articoli.filter((a) => suoi.includes(tipoDi(a))) : articoli;
    $("ord-gemello").classList.toggle("nascosto", !altra);
    $("ord-gemello").innerHTML = altra ? `<p>Questo ordine parte in 2 spedizioni. Qui vedi ${suoi.map((t) => TIPI[t].nome.toLowerCase()).join(" e ")}; l'altra ${altra.stato === "ritirato" ? "è già partita" : "è ancora da spedire"}.</p><button type="button" class="link-btn">Apri l'altra spedizione</button>` : "";
    if (altra) $("ord-gemello").querySelector("button").addEventListener("click", () => apriOrdine(altra.id));
    $("modale-titolo-ordine").textContent = o ? "Ordine di " + o.cliente : "Nuovo ordine cliente";
    $("ord-cliente").value = o?.cliente || "";
    $("ord-telefono").value = o?.telefono || "";
    $("ord-data").value = o?.dataRitiro || "";
    $("ord-modalita").value = o?.modalita || "consegna";
    $("ord-indirizzo").value = o?.indirizzo || "";
    $("ord-corriere").value = o?.corriere || "";
    $("ord-pedana").value = pedanaDi(o);
    $("ord-tracking").value = o?.tracking || "";
    $("ord-cerca").value = $("ord-tipo").value = "";
    $("ord-tipo").classList.toggle("nascosto", !!altra); // una spedizione già divisa ha un magazzino solo
    aggiornaModalita();
    $("ord-note").value = o?.note || "";
    $("campo-cerca").classList.toggle("nascosto", bloccato);
    $("ord-righe").innerHTML = bloccato
      ? '<h3 class="sezione">Prodotti</h3>' + dividiRighe(o?.righe, articoli).map(([t, r]) => titoloTipo(t) + Object.entries(r).map(([id, q]) => `<div class="riga-ordine letta">${thumb(articoli.find((a) => a.id === id))}<div class="nome">${esc(nomeArt(id))}</div><b>${Number(q)} pz</b></div>`).join("")).join("")
      : articoli.length ? perMagazzino(ordinabili, (a) => {
        const mio = o ? Number(o.righe?.[a.id]) || 0 : 0;
        return riga(a, (Number(a.quantita) || 0) - (p[a.id] || 0) + mio, mio);
      }) : '<div class="stato-vuoto">Non ci sono ancora prodotti nel Magazzino.</div>';
    document.querySelectorAll("#form-ordine input, #form-ordine textarea, #form-ordine select").forEach((x) => { if (!["ord-cerca", "ord-tipo"].includes(x.id)) x.disabled = bloccato; });
    filtraOrdine();
    $("btn-salva-ordine").classList.toggle("nascosto", bloccato);
    $("btn-mittente").classList.toggle("nascosto", !w);
    const ex = $("ord-azioni-extra");
    ex.innerHTML = "";
    const add = (txt, cls, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-blocco " + cls; b.style.marginTop = "10px"; b.textContent = txt;
      b.addEventListener("click", async () => { b.disabled = true; await fn(); b.disabled = false; }); ex.appendChild(b);
    };
    // Il pacco lo può segnare come spedito anche la segreteria
    if (o?.modalita === "spedizione" && puoCaricareOrdini()) {
      add(ritirato ? "✏️ Cambia corriere o numero di spedizione" : MODALITA.spedizione.tasto, ritirato ? "btn-secondario" : "btn-primario", async () => {
        const sp = await chiediSpedizione($("ord-corriere").value, $("ord-tracking").value, ritirato ? "Salva" : "Segna spedito", TIPI[dividiRighe(o.righe, articoli)[0]?.[0] || "monoporzioni"].corriere);
        if (!sp) return;
        try {
          if (ritirato) await salvaSpedizione(o, sp); else await cambiaStatoOrdine(o, "ritirato", esistenti(), sp);
          chiudiOrdine();
        } catch (e) { avvisa("Errore: " + (e.code === "permission-denied" ? "operazione non permessa. L'ordine è già stato spedito, oppure l'admin deve aggiornare le regole in Firebase." : e.message)); }
      });
    }
    if (o && w) {
      if (!ritirato && o.modalita !== "spedizione") add(modalitaDi(o).tasto, "btn-primario", async () => {
        try { await cambiaStatoOrdine(o, "ritirato", esistenti()); chiudiOrdine(); } catch (e) { avvisa("Errore: " + e.message); }
      });
      if (ritirato) add("↩️ Riporta a prenotato (rimette in magazzino)", "btn-secondario", async () => {
        try { await cambiaStatoOrdine(o, "prenotato", esistenti()); chiudiOrdine(); } catch (e) { avvisa("Errore: " + e.message); }
      });
      add("Elimina ordine", "btn-pericolo", async () => {
        const suo = ddt.diOrdine(o.id);
        const avv = (suo ? "\nIl " + nomeDdt(suo) + " resta valido: se non serve più, annullalo dalla scheda DDT." : "") + (altra ? "\nElimini solo questa spedizione, l'altra resta." : "") + (ritirato ? "\nAttenzione: è già evaso, il magazzino NON viene ripristinato." : "");
        if (!await chiedi("Eliminare l'ordine di " + o.cliente + "?" + avv)) return;
        try { await eliminaOrdine(o); chiudiOrdine(); } catch (e) { avvisa("Errore: " + e.message); }
      });
    }
    giro.apriOrdine(o);
    $("ord-storia").innerHTML = "";
    if (o && isAdmin()) storiaDi(o.id).then((l) => {
      if (editOrd === o && l.length) $("ord-storia").innerHTML = '<h3 class="sezione">Chi ha fatto cosa</h3>' + l.map(rigaRegistro).join("");
    }).catch(() => {});
    if (bloccato) {
      $("ord-totale").textContent = "Totale: " + Object.values(o?.righe || {}).reduce((t, q) => t + (Number(q) || 0), 0) + " pezzi";
      aggiornaPallet();
    }
    else totaleRighe("ord-righe", "ord-totale");
    $("modale-ordine").classList.remove("nascosto");
    ddt.apriOrdine(o);
  }
  function chiudiOrdine() { $("modale-ordine").classList.add("nascosto"); }
  $("fab-ordine").addEventListener("click", () => apriOrdine(null));
  $("btn-annulla-ordine").addEventListener("click", chiudiOrdine);
  $("modale-ordine").addEventListener("click", (e) => { if (e.target === $("modale-ordine")) chiudiOrdine(); });

  $("form-ordine").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (editOrd ? !isAdmin() : !puoCaricareOrdini()) return;
    const righe = {};
    const eccesso = [];
    document.querySelectorAll("#ord-righe .riga-ordine").forEach((r) => {
      const q = qtaPezzi(r);
      if (q > 0) { righe[r.dataset.id] = q; if (q > Number(r.dataset.disp)) eccesso.push(nomeArt(r.dataset.id)); }
    });
    if (!Object.keys(righe).length) { avvisa("Inserisci almeno un prodotto."); return; }
    if (eccesso.length && !await chiedi("In magazzino non bastano: " + eccesso.join(", ") + ".\nSalvando l'ordine, i pezzi mancanti vanno tra i prodotti da riordinare da Monoart.", "Salva l'ordine", "Torna indietro")) return;
    const extra = giro.datiOrdine();
    if (!extra) return;
    // Con il corriere, monoporzioni e lievitati partono separati
    const parti = $("ord-modalita").value === "spedizione" ? dividiRighe(righe, articoli) : [];
    if (parti.length > 1 && !await chiedi("Monoporzioni e lievitati viaggiano con corrieri diversi.\nSalvo l'ordine come due spedizioni separate, collegate tra loro:\n" + parti.map(([t, r]) => TIPI[t].icona + " " + TIPI[t].nome + ": " + elencoRighe(r)).join("\n"), "Salva 2 spedizioni", "Torna indietro")) return;
    const b = $("btn-salva-ordine");
    b.disabled = true;
    try {
      await salvaOrdine(editOrd?.id || null, {
        cliente: $("ord-cliente").value.trim(),
        telefono: $("ord-telefono").value.trim(),
        dataRitiro: $("ord-data").value,
        modalita: $("ord-modalita").value,
        indirizzo: $("ord-modalita").value === "ritiro" ? "" : $("ord-indirizzo").value.trim(),
        corriere: $("ord-modalita").value === "spedizione" ? $("ord-corriere").value.trim() : "",
        pedanaCm: $("ord-modalita").value === "spedizione" && pedanaScritta() !== PALLET.pedana ? pedanaScritta() : null,
        tracking: $("ord-modalita").value === "spedizione" ? $("ord-tracking").value.trim() : "",
        note: $("ord-note").value.trim(),
        ...extra,
        righe
      }, parti.length > 1 ? parti : null);
      chiudiOrdine();
    } catch (err) { avvisa("Errore nel salvataggio: " + err.message); }
    b.disabled = false;
  });

  // ---------- Prodotto (con foto) ----------
  function comprimiFoto(file, max = 360, qualita = 0.65) {
    return new Promise((res, rej) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const r = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * r));
        c.height = Math.max(1, Math.round(img.height * r));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL("image/jpeg", qualita));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Immagine non leggibile")); };
      img.src = url;
    });
  }
  function mostraFoto() {
    const prev = $("art-foto-prev");
    if (fotoCorrente) { prev.src = fotoCorrente; prev.classList.remove("nascosto"); }
    else { prev.removeAttribute("src"); prev.classList.add("nascosto"); }
    $("btn-rimuovi-foto").classList.toggle("nascosto", !fotoCorrente || !modificaArt);
    $("btn-scegli-foto").textContent = fotoCorrente ? "📷 Cambia foto" : "📷 Scegli foto";
    $("btn-scegli-foto").classList.toggle("nascosto", !modificaArt);
  }
  // il campo file viene ricreato ad ogni scelta, così resta sempre utilizzabile
  function collegaFoto(inp) {
    inp.addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { fotoCorrente = await comprimiFoto(f); mostraFoto(); } catch (err) { avvisa(err.message); }
      const nuovo = inp.cloneNode();
      nuovo.value = "";
      inp.replaceWith(nuovo);
      collegaFoto(nuovo);
    });
  }
  collegaFoto($("art-foto"));
  $("btn-scegli-foto").addEventListener("click", () => $("art-foto").click());
  $("btn-rimuovi-foto").addEventListener("click", () => { fotoCorrente = null; mostraFoto(); });

  // scorte memorizzate in pezzi, mostrate in scatole (+ totale pezzi)
  function inScatole(a, pezzi) {
    const pz = perScatola(a), sc = Math.round(Number(pezzi) / pz);
    return scatoleTesto(sc) + " (" + (sc * pz) + " pz)";
  }
  function aggiornaTotaliArt() {
    const pz = Math.max(1, intPos($("art-perscatola").value));
    [["art-scorta", "art-scorta-pz"], ["art-obiettivo", "art-obiettivo-pz"]].forEach(([i, o]) => {
      const v = $(i).value;
      $(o).textContent = v === "" ? "" : "= " + (intPos(v) * pz) + " pezzi";
    });
    const q = intPos($("art-quantita").value);
    $("art-quantita-sc").textContent = q ? "= " + Math.floor(q / pz) + " scatole e " + (q % pz) + " pz" : "";
  }
  ["art-perscatola", "art-scorta", "art-obiettivo", "art-quantita"].forEach((i) => $(i).addEventListener("input", aggiornaTotaliArt));

  // Un prodotto esistente si apre in sola lettura; "Modifica" sblocca i campi
  function apriArticolo(id, modifica = !id) {
    const a = editArt = id ? articoli.find((x) => x.id === id) : null;
    if (id && !a) { chiudiArticolo(); avvisa("Questo prodotto non c'è più: è stato eliminato."); return; }
    const w = modificaArt = modifica && isAdmin();
    $("modale-titolo-articolo").textContent = a ? a.nome : "Nuovo prodotto";
    $("art-nome").value = a?.nome || "";
    $("art-codice").value = a?.codice || "";
    $("art-tipo").value = a ? tipoDi(a) : magazzino;
    $("art-perscatola").value = a ? perScatola(a) : 0;
    $("art-quantita").value = Number(a?.quantita) || 0;
    const pzA = a ? perScatola(a) : 1;
    $("art-scorta").value = a && a.scortaMinima != null && a.scortaMinima !== "" ? Math.round(a.scortaMinima / pzA) : "";
    $("art-obiettivo").value = a && a.scortaObiettivo != null && a.scortaObiettivo !== "" ? Math.round(a.scortaObiettivo / pzA) : "";
    aggiornaTotaliArt();
    $("art-note").value = a?.note || "";
    fotoCorrente = a?.foto || null;
    document.querySelectorAll("#form-articolo input, #form-articolo textarea, #form-articolo select").forEach((x) => (x.disabled = !w));
    $("btn-salva-articolo").classList.toggle("nascosto", !w);
    $("btn-annulla-articolo").textContent = w ? "Annulla" : "Chiudi";
    mostraFoto();
    const ex = $("art-azioni-extra");
    ex.innerHTML = "";
    if (a && isAdmin() && !w) {
      const m = document.createElement("button");
      m.type = "button"; m.className = "btn btn-blocco btn-secondario"; m.style.marginTop = "10px"; m.textContent = "✏️ Modifica";
      m.addEventListener("click", () => { apriArticolo(a.id, true); $("modale-articolo").querySelector(".modale").scrollTop = 0; });
      ex.appendChild(m);
    }
    if (a && w) {
      const d = document.createElement("button");
      d.type = "button"; d.className = "btn btn-pericolo btn-blocco"; d.style.marginTop = "10px"; d.textContent = "Elimina prodotto";
      d.addEventListener("click", async () => {
        if (!await chiedi("Eliminare «" + a.nome + "»?")) return;
        try { await eliminaArticolo(a); chiudiArticolo(); } catch (e) { avvisa("Errore: " + e.message); }
      });
      ex.appendChild(d);
    }
    $("modale-articolo").classList.remove("nascosto");
  }
  function chiudiArticolo() { $("modale-articolo").classList.add("nascosto"); }
  $("btn-nuovo-articolo").addEventListener("click", () => apriArticolo(null));
  // Annulla scarta le modifiche e torna alla scheda in sola lettura
  $("btn-annulla-articolo").addEventListener("click", () => { if (editArt && modificaArt) apriArticolo(editArt.id); else chiudiArticolo(); });
  $("modale-articolo").addEventListener("click", (e) => { if (e.target === $("modale-articolo")) chiudiArticolo(); });

  // ---- Controllo doppioni: stesso nome o stessa foto ----
  const chiaveNome = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  // impronta della foto: 64 bit che descrivono la luminosità (due foto uguali danno impronte uguali o quasi)
  function impronta(src) {
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas"); c.width = 9; c.height = 8;
        const x = c.getContext("2d"); x.drawImage(img, 0, 0, 9, 8);
        const d = x.getImageData(0, 0, 9, 8).data, g = (i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        let bit = "";
        for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) { const i = (r * 9 + k) * 4; bit += g(i) > g(i + 4) ? "1" : "0"; }
        res(bit);
      };
      img.onerror = () => res(null);
      img.src = src;
    });
  }
  const distanza = (p, q) => { let n = 0; for (let i = 0; i < 64; i++) if (p[i] !== q[i]) n++; return n; };
  async function trovaDoppione(nome, foto, idEscluso) {
    const k = chiaveNome(nome);
    const altri = articoli.filter((x) => x.id !== idEscluso);
    const perNome = altri.find((x) => chiaveNome(x.nome) === k);
    if (perNome) return { art: perNome, motivo: "nome" };
    if (foto) {
      const mia = await impronta(foto);
      if (mia) for (const x of altri) {
        if (!x.foto) continue;
        if (x.foto === foto) return { art: x, motivo: "foto" };
        const h = x.fotoImpronta || (await impronta(x.foto));
        if (h && distanza(mia, h) <= 3) return { art: x, motivo: "foto" };
      }
    }
    return null;
  }

  $("form-articolo").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!isAdmin() || !modificaArt) return;
    const sc = $("art-scorta").value, ob = $("art-obiettivo").value;
    const pzS = intPos($("art-perscatola").value);
    if (ob !== "" && intPos(ob) <= intPos(sc)) { avvisa("\"Riordina fino a\" deve essere più alto della scorta minima."); return; }
    if (pzS < 1) {
      avvisa("Scrivi i pezzi per scatola: è obbligatorio (per esempio 10 per il sigaro, 9 per il pomodoro).");
      $("art-perscatola").focus();
      return;
    }
    const b = $("btn-salva-articolo");
    b.disabled = true;
    try {
      const dop = await trovaDoppione($("art-nome").value, fotoCorrente, editArt?.id || null);
      if (dop) {
        avvisa(dop.motivo === "nome"
          ? "Esiste già un prodotto con questo nome: «" + dop.art.nome + "». Non posso salvarlo due volte."
          : "Questa foto è uguale a quella del prodotto «" + dop.art.nome + "». Sembra lo stesso prodotto: non lo salvo due volte.");
        b.disabled = false;
        return;
      }
      const imp = fotoCorrente ? await impronta(fotoCorrente) : null;
      await salvaArticolo(editArt?.id || null, {
        nome: $("art-nome").value.trim(),
        codice: $("art-codice").value.trim(),
        tipo: $("art-tipo").value,
        perScatola: pzS,
        quantita: Math.floor(Number($("art-quantita").value) || 0),
        scortaMinima: sc === "" ? null : intPos(sc) * pzS,
        scortaObiettivo: ob === "" ? null : intPos(ob) * pzS,
        foto: fotoCorrente || null,
        fotoImpronta: imp,
        note: $("art-note").value.trim()
      }, editArt);
      chiudiArticolo();
    } catch (err) { avvisa("Errore nel salvataggio: " + err.message); }
    b.disabled = false;
  });

  // ---------- Importa elenco ----------
  function parseImport(txt) {
    const out = [];
    out.errori = [];
    txt.split(/\r?\n/).forEach((riga, i) => {
      if (!riga.trim()) return;
      const c = riga.includes("\t") ? riga.split("\t") : riga.split(";");
      const nome = (c[0] || "").trim();
      if (!nome) return;
      const pz = parseInt((c[1] || "").trim(), 10);
      const min = parseInt((c[2] || "").trim(), 10);
      const ob = parseInt((c[5] || "").trim(), 10);
      const giac = parseInt((c[3] || "").trim(), 10);
      if (i === 0 && /^(nome|prodotto)/i.test(nome) && isNaN(pz)) return; // riga di intestazione
      if (!(pz > 0)) { out.errori.push(nome); return; }
      out.push({
        nome, tipo: $("imp-tipo").value, codice: (c[4] || "").trim(),
        perScatola: pz,
        scortaMinima: isNaN(min) || min < 0 ? null : min * pz,
        scortaObiettivo: ob > 0 ? ob * pz : null,
        quantita: isNaN(giac) || giac < 0 ? 0 : giac,
        foto: null, note: ""
      });
    });
    return out;
  }
  $("btn-importa").addEventListener("click", () => { $("imp-testo").value = ""; $("imp-esito").textContent = ""; $("imp-tipo").value = magazzino; $("modale-import").classList.remove("nascosto"); });
  $("btn-annulla-import").addEventListener("click", () => $("modale-import").classList.add("nascosto"));
  $("form-import").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!isAdmin()) return;
    const nomi = new Set(articoli.map((a) => chiaveNome(a.nome)));
    const nuovi = [];
    let saltati = 0;
    const letti = parseImport($("imp-testo").value);
    if (letti.errori.length) {
      $("imp-esito").textContent = "Non importo nulla: mancano i pezzi per scatola per " + letti.errori.length + " prodotti (" + letti.errori.slice(0, 8).join(", ") + (letti.errori.length > 8 ? "..." : "") + "). Correggi e riprova.";
      return;
    }
    letti.forEach((a) => {
      const k = chiaveNome(a.nome);
      if (nomi.has(k)) { saltati++; return; }
      nomi.add(k); nuovi.push(a);
    });
    if (!nuovi.length) { $("imp-esito").textContent = "Nessun prodotto nuovo da importare" + (saltati ? " (" + saltati + " già presenti)." : "."); return; }
    const b = $("btn-salva-import");
    b.disabled = true;
    try {
      await importaArticoli(nuovi);
      $("imp-esito").textContent = "Importati " + nuovi.length + " prodotti in " + TIPI[$("imp-tipo").value].nome + (saltati ? ", saltati " + saltati + " già presenti." : ".");
      $("imp-testo").value = "";
    } catch (err) { avvisa("Errore nell'importazione: " + err.message); }
    b.disabled = false;
  });

  // ---------- Vendite al dettaglio ----------
  function renderVendite() {
    const l = vendite.slice().sort((a, b) => (b.data || "").localeCompare(a.data || "")).slice(0, 50);
    $("lista-vendite").innerHTML = l.length ? l.map((v) => {
      const righe = Object.entries(v.righe || {}).filter(([, q]) => q > 0);
      const pz = righe.reduce((s, [, q]) => s + Number(q), 0);
      return `<div class="card" data-id="${esc(v.id)}"><div class="info">
        <div class="titolo">${esc(merce(v.righe))}</div>
        <div class="dettagli">${formattaData(v.data)}${v.note ? " · " + esc(v.note) : ""}</div></div>
        <div class="qta">${pz}<small>pezzi</small></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessuna vendita registrata.</div>';
    const tot = vendite.reduce((s, v) => s + Object.values(v.righe || {}).reduce((x, q) => x + (Number(q) || 0), 0), 0);
    $("riepilogo-vendite").textContent = `${tot} pezzi venduti al dettaglio in totale · ${vendite.length} vendite`;
  }
  $("lista-vendite").addEventListener("click", async (e) => {
    const c = e.target.closest(".card");
    if (!c || !isAdmin()) return;
    const v = vendite.find((x) => x.id === c.dataset.id);
    if (!v || !await chiedi("Annullare questa vendita?\nI pezzi tornano in magazzino.", "Annulla la vendita", "Lascia com'è")) return;
    try { await annullaVendita(v, esistenti()); } catch (err) { avvisa("Errore: " + err.message); }
  });
  $("vend-righe").addEventListener("input", () => totaleRighe("vend-righe", "vend-totale"));
  $("vend-righe").addEventListener("change", () => totaleRighe("vend-righe", "vend-totale"));
  $("vend-cerca").addEventListener("input", () => filtraRighe("vend-righe", $("vend-cerca").value, ""));
  $("fab-vendita").addEventListener("click", () => {
    const p = prenotati();
    $("vend-data").value = oggiISO();
    $("vend-note").value = "";
    $("vend-cerca").value = "";
    $("vend-righe").innerHTML = articoli.length ? perMagazzino(articoli, (a) => riga(a, (Number(a.quantita) || 0) - (p[a.id] || 0), 0)) : '<div class="stato-vuoto">Aggiungi prima i prodotti.</div>';
    totaleRighe("vend-righe", "vend-totale");
    $("modale-vendita").classList.remove("nascosto");
  });
  const chiudiVend = () => $("modale-vendita").classList.add("nascosto");
  $("btn-annulla-vendita").addEventListener("click", chiudiVend);
  $("modale-vendita").addEventListener("click", (e) => { if (e.target === $("modale-vendita")) chiudiVend(); });
  $("form-vendita").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!puoVendere()) return;
    const righe = {}, oltreDisp = [];
    for (const r of document.querySelectorAll("#vend-righe .riga-ordine")) {
      const q = qtaPezzi(r);
      if (q <= 0) continue;
      if (q > Number(r.dataset.reale)) { avvisa("Non puoi vendere più di quelli in magazzino: " + nomeArt(r.dataset.id) + " (" + r.dataset.reale + ")."); return; }
      if (q > Number(r.dataset.disp)) oltreDisp.push(nomeArt(r.dataset.id));
      righe[r.dataset.id] = q;
    }
    if (!Object.keys(righe).length) { avvisa("Inserisci almeno una quantità."); return; }
    if (oltreDisp.length && !await chiedi("Stai usando pezzi già prenotati per: " + oltreDisp.join(", ") + ".\nVendere comunque?", "Vendi comunque", "Torna indietro")) return;
    const b = $("btn-salva-vendita");
    b.disabled = true;
    try { await registraVendita($("vend-data").value, righe, $("vend-note").value.trim()); chiudiVend(); }
    catch (err) { avvisa("Errore nel salvataggio: " + err.message); }
    b.disabled = false;
  });

  // ---------- Fornitore Monoart: da riordinare e ordini ----------
  function renderForn() {
    $("box-riordino").classList.toggle("nascosto", !isAdmin());
    if (!isAdmin()) return;
    const lista = $("lista-riordino");
    if (lista.contains(document.activeElement)) return; // non interrompere chi sta scrivendo
    const p = prenotati(), ia = inArrivo();
    const tutti = $("chk-tutti-forn").checked;
    const l = articoli.filter((a) => tutti || statoArticolo(a, p[a.id] || 0, ia[a.id] || 0).daRiordinare);
    const nDa = articoli.filter((a) => statoArticolo(a, p[a.id] || 0, ia[a.id] || 0).daRiordinare).length;
    $("riepilogo-forn").textContent = nDa + " prodotti da riordinare (contando quanto è già in arrivo)";
    lista.innerHTML = l.length ? perMagazzino(l, (a) => {
      const s = statoArticolo(a, p[a.id] || 0, ia[a.id] || 0);
      const sugg = s.daRiordinare ? scatoleSuggerite(a, p[a.id] || 0, ia[a.id] || 0) : "";
      const val = bozza[a.id] !== undefined ? bozza[a.id] : sugg;
      const pz = perScatola(a);
      const min = a.scortaMinima == null || a.scortaMinima === "" ? "—" : inScatole(a, a.scortaMinima);
      return `<div class="riga-ordine" data-id="${esc(a.id)}" data-pz="${pz}">${thumb(a)}
        <div class="nome">${esc(a.nome)}<small>Disp. ${s.disponibili} pz · in arrivo ${ia[a.id] || 0} pz · min ${min} · ${pz} pz/scatola</small></div>
        <div style="text-align:right"><input type="number" class="qty-input" min="0" step="1" inputmode="numeric" value="${val === "" ? "" : esc(val)}" placeholder="0" />
        <span class="piccolo-pz">scatole = <b class="pz-tot">${(Number(val) || 0) * pz}</b> pz</span></div></div>`;
    }) : '<div class="stato-vuoto">Niente da riordinare ✅</div>';
    aggiornaLimite();
  }
  $("chk-tutti-forn").addEventListener("change", renderForn);
  // Scatole divise per magazzino: { monoporzioni: 8, lievitati: 3 }. coppie: [[artId, scatole], ...]
  const scatolePerTipo = (coppie) => {
    const n = { monoporzioni: 0, lievitati: 0 };
    coppie.forEach(([id, s]) => { n[tipoDi(articoli.find((a) => a.id === id))] += s; });
    return n;
  };
  // Prodotti di un ordine a Monoart con il titolo del loro magazzino. righe: { artId: ... }
  const righePerMagazzino = (righe, disegna) => Object.keys(TIPI).map((t) => {
    const sue = Object.entries(righe || {}).filter(([id]) => tipoDi(articoli.find((a) => a.id === id)) === t);
    return sue.length ? titoloTipo(t) + sue.map(([id, r]) => disegna(id, r)).join("") : "";
  }).join("");
  const scatoleBozza = () => scatolePerTipo([...document.querySelectorAll("#lista-riordino .riga-ordine")].map((r) => [r.dataset.id, intPos(r.querySelector("input").value)]));
  // scatole già ordinate a Monoart e non ancora arrivate
  const scatoleInOrdine = (escluso) => scatolePerTipo(ordForn.filter((o) => o.stato === "inviato" && o.id !== escluso)
    .flatMap((o) => Object.keys(o.righe || {}).map((id) => [id, scatoleMancanti(o, id)])));
  // Monoporzioni e lievitati viaggiano su pallet diversi: un totale per ognuno, in evidenza se serve più di un pallet
  function mostraPedane(el, gia, ora, e1, e2) {
    el.innerHTML = Object.keys(TIPI).filter((t) => gia[t] + ora[t]).map((t) => {
      const tot = gia[t] + ora[t], l = calcolaPallet(tot, PALLET.pedana, t);
      return `<div class="pedana-tipo${l.length > 1 ? " oltre" : ""}">${TIPI[t].icona} ${TIPI[t].nome}: ${gia[t]} ${e1} + ${ora[t]} ${e2} = ${scatoleTesto(tot)} · ${testoPallet(l)}</div>`;
    }).join("") || "Totale: 0 scatole";
  }
  function aggiornaLimite() {
    const ora = scatoleBozza();
    mostraPedane($("forn-limite"), scatoleInOrdine(), ora, "già in ordine", "di questo ordine");
    aggiornaBottoneOrdine(ora.monoporzioni + ora.lievitati);
  }
  // arancio = ordine da creare, verde = ordine creato (in attesa di arrivo), grigio = niente da ordinare
  function aggiornaBottoneOrdine(t) {
    const b = $("btn-crea-ordine-forn"), apertoOrd = ordForn.some((o) => o.stato === "inviato");
    b.classList.remove("btn-accento", "btn-primario", "btn-secondario");
    if (t > 0) { b.classList.add("btn-accento"); b.textContent = "📄 Crea ordine"; }
    else if (apertoOrd) { b.classList.add("btn-primario"); b.textContent = "✅ Ordine creato"; }
    else { b.classList.add("btn-secondario"); b.textContent = "Crea ordine"; }
  }
  $("lista-riordino").addEventListener("input", (e) => {
    const r = e.target.closest(".riga-ordine");
    if (!r) return;
    bozza[r.dataset.id] = e.target.value;
    r.querySelector(".pz-tot").textContent = (Number(e.target.value) || 0) * Number(r.dataset.pz);
    aggiornaLimite();
  });

  function renderListaForn() {
    // per data (più recente in alto); a parità di giorno, l'ordine creato per ultimo sta sopra
    const ms = (x) => (x.creatoIl && x.creatoIl.toMillis ? x.creatoIl.toMillis() : Number.MAX_SAFE_INTEGER);
    const l = ordForn.slice().sort((a, b) => (b.data || "").localeCompare(a.data || "") || ms(b) - ms(a)).slice(0, 40);
    $("lista-forn").innerHTML = l.length ? l.map((o) => {
      const righe = Object.values(o.righe || {});
      const sc = righe.reduce((s, r) => s + (Number(r.s) || 0), 0);
      const pz = righe.reduce((s, r) => s + (Number(r.s) || 0) * (Number(r.p) || 1), 0);
      const parz = o.stato === "inviato" && totaleRicevute(o) > 0;
      const b = o.stato === "inviato"
        ? (parz ? `<span class="badge warn">Arrivo parziale · mancano ${totaleMancanti(o)} scatole</span>` : '<span class="badge warn">In arrivo</span>')
        : (o.chiusoParziale ? '<span class="badge ok">Arrivato (parziale, chiuso)</span>' : '<span class="badge ok">Arrivato</span>');
      return `<div class="card ${o.stato === "inviato" ? "sotto" : ""}" data-id="${esc(o.id)}"><div class="info">
        <div class="titolo">Ordine del ${formattaData(o.data)}</div>
        <div class="dettagli">${righe.length} prodotti · ${sc} scatole · ${pz} pezzi</div>
        <div class="dettagli">${b}${Object.keys(TIPI).filter((t) => Object.keys(o.righe || {}).some((id) => tipoDi(articoli.find((a) => a.id === id)) === t)).map(badgeTipo).join("")}</div></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessun ordine a fornitore.</div>';
  }
  $("lista-forn").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriForn(c.dataset.id); });

  // ---- Finestra di un ordine a Monoart ----
  function aggiungiAzione(txt, cls, fn) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn btn-blocco " + cls; b.style.marginTop = "10px"; b.textContent = txt;
    b.addEventListener("click", fn); $("forn-azioni").appendChild(b);
  }
  function apriForn(id) {
    const of = fornAperto = ordForn.find((x) => x.id === id);
    if (!of) return;
    const w = puoRicevere(), arrivato = of.stato === "arrivato", haRic = totaleRicevute(of) > 0;
    $("forn-titolo").textContent = "Ordine a fornitore (Monoart) del " + formattaData(of.data);
    $("forn-totale").textContent = "";
    $("forn-righe").innerHTML = (arrivato
      ? '<p class="testo-secondario" style="margin-bottom:8px">' + (of.chiusoParziale ? "Chiuso con arrivo parziale: la merce mancante non è più attesa." : "Ricevuto e caricato in magazzino.") + "</p>"
      : '<p class="testo-secondario" style="margin-bottom:8px">Scrivi le scatole arrivate <b>adesso</b> (di base quelle ancora attese). Se ne arrivano meno, l\'ordine resta aperto con il resto.</p>') +
      righePerMagazzino(of.righe, (artId, r) => {
        const p = Number(r.p) || 1, ord = Number(r.s) || 0, ric = Number(of.ricevute?.[artId]) || 0, man = scatoleMancanti(of, artId);
        const sotto = arrivato ? `ordinate ${ord} · ricevute ${ric} scatole × ${p} pz` : `ordinate ${ord} · già ricevute ${ric} · mancano ${man} (× ${p} pz)`;
        const inp = arrivato
          ? `<input type="number" class="qty-input" value="${ric}" disabled /><span class="piccolo-pz">scatole ricevute</span>`
          : `<input type="number" class="qty-input" min="0" step="1" inputmode="numeric" value="${man}" ${!w ? "disabled" : ""} /><span class="piccolo-pz">scatole arrivate ora</span>`;
        return `<div class="riga-ordine" data-id="${esc(artId)}" data-pz="${p}">
          <div class="nome">${esc(r.n || nomeArt(artId))}<small>${sotto}</small></div>
          <div style="text-align:right">${inp}</div></div>`;
      }) + (of.note ? `<p class="testo-secondario">Note: ${esc(of.note)}</p>` : "");
    $("forn-azioni").innerHTML = "";
    if (w && !arrivato) aggiungiAzione("✅ Conferma arrivo (carica in magazzino)", "btn-primario", async () => {
      const ricevute = {};
      let pezzi = 0, scat = 0;
      document.querySelectorAll("#forn-righe .riga-ordine").forEach((r) => {
        const s = intPos(r.querySelector("input").value);
        ricevute[r.dataset.id] = s; scat += s; pezzi += s * Number(r.dataset.pz);
      });
      if (!scat) { avvisa("Scrivi almeno una scatola arrivata."); return; }
      if (!await chiedi("Carico in magazzino " + scat + " scatole (" + pezzi + " pezzi).", "Carica", "Annulla")) return;
      try {
        const completo = await confermaArrivo(of, ricevute, esistenti());
        chiudiForn();
        if (!completo) avvisa("Arrivo parziale caricato. L'ordine resta aperto con le scatole mancanti.");
      } catch (e) { avvisa("Errore: " + e.message); }
    });
    if (w && !arrivato && haRic && totaleMancanti(of) > 0) aggiungiAzione("🔒 Chiudi ordine: il resto non arriva", "btn-secondario", async () => {
      if (!await chiedi("Chiudo l'ordine? Le " + totaleMancanti(of) + " scatole mancanti non saranno più attese.", "Chiudi l'ordine", "Annulla")) return;
      try { await chiudiOrdineForn(of); chiudiForn(); } catch (e) { avvisa("Errore: " + e.message); }
    });
    if (isAdmin() && !arrivato) aggiungiAzione("✏️ Modifica ordine", "btn-secondario", () => apriModificaForn(of));
    if (isAdmin() && (arrivato || haRic)) aggiungiAzione("↩️ Annulla arrivi (toglie dal magazzino)", "btn-secondario", async () => {
      if (!await chiedi("Annullare gli arrivi? I pezzi caricati vengono tolti dal magazzino e l'ordine torna completamente in arrivo.", "Annulla gli arrivi", "Lascia com'è")) return;
      try { await annullaArrivo(of, esistenti()); chiudiForn(); } catch (e) { avvisa("Errore: " + e.message); }
    });
    aggiungiAzione("📄 Scarica PDF dell'ordine", "btn-secondario", async () => {
      try { await pdfOrdineForn(of); } catch (e) { avvisa("Impossibile creare il PDF: " + e.message); }
    });
    if (isAdmin()) aggiungiAzione("Elimina ordine", "btn-pericolo", async () => {
      const avv = arrivato || haRic ? "\nAttenzione: ha già merce ricevuta, il magazzino NON viene ripristinato." : "";
      if (!await chiedi("Eliminare questo ordine a fornitore?" + avv, "Elimina", "Annulla")) return;
      try { await eliminaOrdineForn(of); chiudiForn(); } catch (e) { avvisa("Errore: " + e.message); }
    });
    $("modale-forn").classList.remove("nascosto");
  }

  // ---- Modifica di un ordine a Monoart non ancora arrivato ----
  let ricevuteMod = {};
  const ricevuteDi = (id) => Number(ricevuteMod[id]) || 0;
  function rigaModForn(artId, r) {
    const p = Number(r.p) || 1, s = Number(r.s) || 0;
    return `<div class="riga-ordine" data-id="${esc(artId)}" data-p="${p}" data-n="${esc(r.n || "")}" data-c="${esc(r.c || "")}">
      <div class="nome">${esc(r.n || nomeArt(artId))}<small>${p} pz/scatola</small></div>
      <div style="text-align:right"><input type="number" class="qty-input" min="${ricevuteDi(artId)}" step="1" inputmode="numeric" value="${s}" />
      <span class="piccolo-pz">scatole = <b class="pz-tot">${s * p}</b> pz${ricevuteDi(artId) ? " · già ricevute " + ricevuteDi(artId) : ""}</span></div></div>`;
  }
  function apriModificaForn(of) {
    const altre = scatoleInOrdine(of.id);
    ricevuteMod = of.ricevute || {};
    $("forn-titolo").textContent = "Modifica ordine a fornitore del " + formattaData(of.data);
    const righeEl = $("forn-righe");
    righeEl.innerHTML = '<p class="testo-secondario" style="margin-bottom:8px">Cambia le scatole ordinate (0 = toglie il prodotto dall\'ordine).</p>' +
      righePerMagazzino(of.righe, rigaModForn) +
      '<div class="campo" style="margin-top:10px"><label for="forn-agg">Aggiungi un prodotto</label><select id="forn-agg"></select></div>' +
      '<div class="campo"><label for="forn-note-mod">Note</label><input type="text" id="forn-note-mod" /></div>';
    $("forn-note-mod").value = of.note || "";
    const sel = $("forn-agg");
    const riempi = () => {
      const presenti = new Set([...righeEl.querySelectorAll(".riga-ordine")].map((r) => r.dataset.id));
      sel.innerHTML = '<option value="">Scegli...</option>' + articoli.filter((x) => !presenti.has(x.id)).map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join("");
    };
    riempi();
    const conta = () => {
      const mancano = [...righeEl.querySelectorAll(".riga-ordine")].map((r) => {
        const s = intPos(r.querySelector("input").value);
        r.querySelector(".pz-tot").textContent = s * Number(r.dataset.p);
        return [r.dataset.id, Math.max(0, s - ricevuteDi(r.dataset.id))];
      });
      mostraPedane($("forn-totale"), altre, scatolePerTipo(mancano), "di altri ordini", "ancora da ricevere di questo");
    };
    righeEl.addEventListener("input", conta);
    sel.addEventListener("change", () => {
      const a = articoli.find((x) => x.id === sel.value);
      if (!a) return;
      const tmp = document.createElement("div"), titolo = righeEl.querySelector(".titolo-tipo." + tipoDi(a));
      tmp.innerHTML = (titolo ? "" : titoloTipo(tipoDi(a))) + rigaModForn(a.id, { s: 1, p: perScatola(a), n: a.nome, c: a.codice || "" });
      // In fondo ai prodotti del suo magazzino
      let dopo = titolo ? titolo.nextElementSibling : sel.closest(".campo");
      while (dopo.matches(".riga-ordine")) dopo = dopo.nextElementSibling;
      dopo.before(...tmp.children);
      riempi(); conta();
    });
    conta();
    $("forn-azioni").innerHTML = "";
    aggiungiAzione("💾 Salva modifiche", "btn-primario", async () => {
      const righe = {};
      righeEl.querySelectorAll(".riga-ordine").forEach((r) => {
        const s = intPos(r.querySelector("input").value);
        if (s > 0) righe[r.dataset.id] = { s, p: Number(r.dataset.p) || 1, n: r.dataset.n, c: r.dataset.c };
      });
      if (!Object.keys(righe).length) { avvisa("L'ordine deve avere almeno un prodotto. Per cancellarlo usa Elimina ordine."); return; }
      try { await modificaOrdineForn(of.id, righe, $("forn-note-mod").value.trim()); chiudiForn(); }
      catch (e) { avvisa(e.message); }
    });
    aggiungiAzione("Annulla", "btn-secondario", () => apriForn(of.id));
  }
  function chiudiForn() { $("modale-forn").classList.add("nascosto"); fornAperto = null; }
  $("btn-chiudi-forn").addEventListener("click", chiudiForn);
  $("modale-forn").addEventListener("click", (e) => { if (e.target === $("modale-forn")) chiudiForn(); });

  $("btn-crea-ordine-forn").addEventListener("click", async () => {
    if (!isAdmin()) return;
    const righe = {};
    document.querySelectorAll("#lista-riordino .riga-ordine").forEach((r) => {
      const s = intPos(r.querySelector("input").value), a = articoli.find((x) => x.id === r.dataset.id);
      if (s > 0 && a) righe[a.id] = { s, p: perScatola(a), n: a.nome, c: a.codice || "" };
    });
    if (!Object.keys(righe).length) { avvisa("Scrivi almeno una scatola da ordinare."); return; }
    const gia = scatoleInOrdine(), ora = scatoleBozza();
    // Avvisa se, con quello che è già in arrivo, un magazzino ha bisogno di più di un pallet
    const oltre = Object.keys(TIPI).map((t) => [t, gia[t] + ora[t]]).filter(([t, n]) => ora[t] && calcolaPallet(n, PALLET.pedana, t).length > 1)
      .map(([t, n]) => "\n" + TIPI[t].icona + " " + TIPI[t].nome + ": con quelle già in arrivo sono " + n + " scatole, servono " + calcolaPallet(n, PALLET.pedana, t).length + " pallet.").join("");
    const pezzi = Object.values(righe).reduce((t, r) => t + r.s * r.p, 0);
    if (!await chiedi("Creo l'ordine a fornitore (Monoart): " + Object.keys(righe).length + " prodotti, " + pezzi + " pezzi?" + oltre, "Crea ordine", "Annulla")) return;
    const b = $("btn-crea-ordine-forn");
    b.disabled = true;
    try {
      await creaOrdineForn(oggiISO(), righe, $("forn-note").value.trim());
      bozza = {};
      $("forn-note").value = "";
    } catch (err) { avvisa("Errore nel salvataggio dell'ordine: " + err.message); b.disabled = false; return; }
    b.disabled = false;
    renderForn();
  });

  // ---------- Utenti (solo admin) ----------
  function renderUtenti() {
    $("lista-utenti").innerHTML = utenti.map((u) => `<div class="card ${u.attivo === false ? "esaurito" : ""}" data-id="${esc(u.id)}"><div class="info">
      <div class="titolo">${esc(u.nome || u.email)}</div><div class="dettagli">${esc(u.email || "")}</div></div>
      <div><span class="badge ${u.attivo === false ? "" : "blu"}">${u.attivo === false ? "Bloccato" : esc(RUOLI[u.ruolo] || u.ruolo)}</span></div></div>`).join("");
  }
  $("lista-utenti").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriUtente(c.dataset.id); });
  $("btn-nuovo-utente").addEventListener("click", () => apriUtente(null));
  const chiudiUtente = () => $("modale-utente").classList.add("nascosto");
  $("btn-annulla-utente").addEventListener("click", chiudiUtente);
  function apriUtente(id) {
    const u = editUte = id ? utenti.find((x) => x.id === id) : null, io = u?.id === currentUser.uid;
    $("titolo-utente").textContent = u ? u.nome || u.email : "Nuovo operatore";
    $("ute-nome").value = u?.nome || "";
    $("ute-email").value = u?.email || "";
    $("ute-email-nota").textContent = u ? "Qui si cambia l'email mostrata in elenco. L'email con cui la persona entra si cambia in Firebase > Authentication." : "";
    $("ute-password").value = "";
    $("ute-password").required = !u;
    $("campo-ute-password").classList.toggle("nascosto", !!u);
    $("ute-ruolo").value = u?.ruolo || "segreteria";
    const imposta = (modifica) => { // un operatore esistente si apre in sola lettura; "Modifica" sblocca i campi
      $("ute-nome").disabled = $("ute-email").disabled = !modifica;
      $("ute-ruolo").disabled = !modifica || io; // un admin non può togliersi l'accesso da solo
      $("btn-salva-utente").classList.toggle("nascosto", !modifica);
      $("ute-email-nota").classList.toggle("nascosto", !modifica);
    };
    imposta(!u);
    const ex = $("ute-extra");
    ex.innerHTML = "";
    if (u) {
      const m = document.createElement("button");
      m.type = "button"; m.className = "btn btn-blocco btn-secondario"; m.style.marginTop = "10px"; m.textContent = "✏️ Modifica";
      m.addEventListener("click", () => { imposta(true); m.classList.add("nascosto"); $("ute-nome").focus(); });
      ex.appendChild(m);
    }
    if (u && !io) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-blocco " + (u.attivo === false ? "btn-primario" : "btn-pericolo"); b.style.marginTop = "10px";
      b.textContent = u.attivo === false ? "Riattiva l'accesso" : "Blocca l'accesso";
      b.addEventListener("click", async () => {
        try { await modificaOperatore(u, { attivo: u.attivo === false }); chiudiUtente(); } catch (e) { avvisa("Errore: " + e.message); }
      });
      ex.appendChild(b);
    }
    $("modale-utente").classList.remove("nascosto");
  }
  $("form-utente").addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = $("btn-salva-utente"), nome = $("ute-nome").value.trim(), ruolo = $("ute-ruolo").value;
    b.disabled = true;
    try {
      if (editUte) await modificaOperatore(editUte, { nome, ruolo, ...($("ute-email").value.trim() ? { email: $("ute-email").value.trim().toLowerCase() } : {}) });
      else await creaOperatore({ nome, ruolo, email: $("ute-email").value.trim().toLowerCase(), password: $("ute-password").value });
      chiudiUtente();
    } catch (err) { avvisa("Errore: " + err.message); }
    b.disabled = false;
  });

  // ---------- Registro attività (solo admin) ----------
  const nomeUtente = (r) => utenti.find((u) => u.id === r.uid)?.nome || r.nome || "(sconosciuto)";
  function rigaRegistro(r) {
    const t = r.quando?.toMillis ? new Date(r.quando.toMillis()) : null; // null finché il server non risponde
    const ora = t ? t.toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "adesso";
    return `<div class="riga-registro"><div><b>${esc(r.azione)}</b><span>${esc(nomeUtente(r))} · ${esc(RUOLI[r.ruolo] || r.ruolo)}</span></div>
      <p>${esc(r.testo)}</p><time>${esc(ora)}</time></div>`;
  }
  function renderRegistro() {
    const sel = $("reg-chi"), scelto = sel.value, tipo = $("reg-tipo").value, giorno = $("reg-giorno").value;
    const chi = new Map(utenti.map((u) => [u.id, u.nome || u.email]));
    registro.forEach((r) => { if (!chi.has(r.uid)) chi.set(r.uid, r.nome); });
    sel.innerHTML = '<option value="">Tutti gli operatori</option>' + [...chi].map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join("");
    sel.value = chi.has(scelto) ? scelto : "";
    const l = registro.filter((r) => (!sel.value || r.uid === sel.value) && (!tipo || r.tipo === tipo));
    const altre = !giorno && registro.length >= quanteReg;
    $("riepilogo-registro").textContent = l.length + (l.length === 1 ? " operazione" : " operazioni") + (altre ? " tra le ultime " + registro.length + ". Per un giorno preciso scegli la data." : "");
    $("lista-registro").innerHTML = l.length ? l.map(rigaRegistro).join("") : '<div class="stato-vuoto">Nessuna operazione.</div>';
    $("btn-reg-altre").classList.toggle("nascosto", !altre);
  }
  function apriRegistro() {
    if (fineReg) fineReg();
    fineReg = ascoltaRegistro($("reg-giorno").value, quanteReg, (l, e) => {
      if (e) { $("lista-registro").innerHTML = '<div class="stato-vuoto">Errore: ' + esc(e.message) + "</div>"; return; }
      registro = l; renderRegistro();
    });
  }
  $("reg-giorno").addEventListener("change", apriRegistro);
  ["reg-chi", "reg-tipo"].forEach((id) => $(id).addEventListener("change", renderRegistro));
  $("btn-reg-altre").addEventListener("click", () => { quanteReg += 200; apriRegistro(); });

  // ---------- Copia di sicurezza (solo admin) ----------
  function mostraUltimaCopia(d) {
    const g = d?.quando?.toMillis ? Math.floor((Date.now() - d.quando.toMillis()) / 86400000) : null, el = $("copia-stato");
    el.textContent = !d ? "Nessuna copia scaricata finora." : g === null ? "" : "Ultima copia: " + new Date(d.quando.toMillis()).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) + (g > 7 ? " (" + g + " giorni fa: è ora di farne un'altra)" : "") + ".";
    el.style.color = !d || g > 7 ? "var(--errore)" : "";
  }
  // Prepara e scarica il file. Restituisce il riepilogo, le righe di registro contenute e il nome del file
  async function scaricaCopia() {
    if (!window.XLSX) await conRetry("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
    if (!window.JSZip) await conRetry("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js");
    const c = await creaCopiaDati(), url = URL.createObjectURL(c.blob), a = document.createElement("a"), file = "copia-faniart-" + oggiISO() + ".zip";
    a.href = url; a.download = file;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    const testo = c.prodotti + " prodotti, " + c.ordini + " ordini, " + c.clienti + " clienti, " + c.operazioni + " righe di registro";
    await segnaCopia(testo).catch(() => {});
    return { testo, registro: c.registro, file };
  }
  function copiaImpossibile() {
    if (!MODALITA_PROVA || window.self === window.top) return false;
    avvisa("In questa anteprima i file non si possono scaricare. Nell'app vera il tasto funziona.");
    return true;
  }
  $("btn-copia-dati").addEventListener("click", async () => {
    if (!isAdmin() || copiaImpossibile()) return;
    const b = $("btn-copia-dati");
    b.disabled = true; b.textContent = "Preparo la copia...";
    try {
      const c = await scaricaCopia();
      avvisa("Copia scaricata: " + c.testo + ".\nLa trovi nella cartella Download. Contiene dati dei clienti: conservala in un posto sicuro, meglio se anche su una chiavetta.");
    } catch (err) { avvisa("Copia non riuscita: " + err.message); }
    b.disabled = false; b.textContent = "💾 Scarica una copia dei dati";
  });

  // ---------- Pulizia del registro (solo admin) ----------
  const MAX_PULIZIA = 15000; // il piano gratuito di Firebase permette 20.000 eliminazioni al giorno
  $("btn-pulisci-registro").addEventListener("click", async () => {
    if (!isAdmin() || copiaImpossibile()) return;
    const b = $("btn-pulisci-registro"), scritta = b.textContent, limite = limiteRegistro(), data = limite.toLocaleDateString("it-IT");
    let copiato = false, eliminate = 0;
    b.disabled = true;
    try {
      if (!await ciSonoRigheVecchie(limite)) { await avvisa("Non c'è niente da eliminare: nel registro non ci sono righe scritte prima del " + data + "."); return; }
      if (!await chiedi("Eliminare le righe del registro scritte prima del " + data + "?\nPrima scarico una copia dei dati, poi ti chiedo un'ultima conferma.", "Scarica la copia")) return;
      b.textContent = "Preparo la copia...";
      const c = await scaricaCopia();
      copiato = true;
      // Si eliminano solo righe che sono dentro la copia appena scaricata, dalle più vecchie
      const vecchie = c.registro.filter((r) => r.quando?.toMillis && r.quando.toMillis() < limite.getTime())
        .sort((x, y) => x.quando.toMillis() - y.quando.toMillis()).map((r) => r.id);
      const ids = vecchie.slice(0, MAX_PULIZIA), restano = vecchie.length - ids.length;
      const righe = (n) => n.toLocaleString("it-IT") + (n === 1 ? " riga" : " righe");
      if (!ids.length) { await avvisa("Non c'è più niente da eliminare."); return; }
      if (!await chiedi("Controlla che nella cartella Download ci sia il file " + c.file + ".\n\nSe c'è, elimino " + righe(ids.length) + ". Non si può annullare, e gli ordini più vecchi perderanno la storia \"Chi ha fatto cosa\"."
        + (restano ? "\n\nAltre " + righe(restano) + " si potranno eliminare da domani." : ""), "Il file c'è, elimina")) return;
      b.textContent = "Elimino...";
      await eliminaRigheRegistro(ids, limite, (n) => { eliminate = n; b.textContent = "Eliminate " + n + " di " + ids.length + "..."; });
      await avvisa("Registro pulito: " + righe(eliminate) + (eliminate === 1 ? " eliminata." : " eliminate.") + (restano ? "\nDa domani puoi ripetere per le altre " + righe(restano) + "." : ""));
    } catch (err) {
      await avvisa(!copiato ? "Pulizia non riuscita: " + err.message + "\nNon ho eliminato niente."
        : (eliminate ? "Pulizia interrotta dopo " + eliminate + " righe eliminate: " : "Non ho eliminato niente: ")
          + (err.code === "permission-denied" ? "Firebase non lo permette. Bisogna prima pubblicare le nuove regole (file firestore.rules) in Firebase > Firestore > Regole." : err.message));
    } finally { b.disabled = false; b.textContent = scritta; }
  });

  // ---------- PDF ----------
  function caricaScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = () => rej(new Error("Caricamento fallito (controlla la connessione)"));
      document.head.appendChild(s);
    });
  }
  async function conRetry(src) {
    for (let i = 0; i < 3; i++) { try { await caricaScript(src); return; } catch (e) { if (i === 2) throw e; } }
  }
  async function preparaPdf() {
    if (!window.jspdf) await conRetry("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    if (!window.jspdf.jsPDF.API.autoTable) await conRetry("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
    return window.jspdf.jsPDF;
  }
  async function esportaPdf(doc, nome) {
    if (MODALITA_PROVA && window.self !== window.top) { avvisa("Il PDF è pronto, ma in questa anteprima i file non si possono scaricare. Nell'app installata si apre normalmente."); return; }
    // Sul computer il PDF si apre in una scheda con la finestra di stampa; su telefono e tablet si condivide
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      doc.setProperties({ title: nome });
      doc.autoPrint();
      const url = URL.createObjectURL(doc.output("blob"));
      if (window.open(url)) return;
      // Chrome ha bloccato la scheda: con un clic diretto la lascia aprire
      if (await chiedi("Il PDF è pronto.", "🖨️ Apri e stampa") && !window.open(url)) doc.save(nome);
      return;
    }
    const blob = doc.output("blob");
    const file = new File([blob], nome, { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: nome }); return; }
      catch (e) { if (e.name === "AbortError") return; }
    }
    doc.save(nome);
  }
  // Riga di titolo di un magazzino dentro una tabella PDF
  const rigaTipo = (t, colonne) => [{ content: nomeTipo(t), colSpan: colonne, styles: { fontStyle: "bold", halign: "left", fillColor: [227, 237, 247], textColor: 20 } }];
  // Righe di tabella divise per magazzino. l: [{ id, ... }]
  const tabellaPerTipo = (l, colonne, disegna) => Object.keys(TIPI).flatMap((t) => {
    const sue = l.filter((x) => tipoDi(articoli.find((a) => a.id === x.id)) === t);
    return sue.length ? [rigaTipo(t, colonne), ...sue.map(disegna)] : [];
  });
  const testaDx = (indici) => (d) => { if (d.section === "head" && indici.includes(d.column.index)) d.cell.styles.halign = "right"; };

  async function pdfOrdineForn(of) {
    const JsPDF = await preparaPdf();
    const doc = new JsPDF();
    doc.setFontSize(18);
    doc.text("Ordine a fornitore - Monoart", 14, 16);
    doc.setFontSize(11);
    doc.text("Data: " + formattaData(of.data), 14, 24);
    const righe = Object.entries(of.righe || {}).map(([id, r]) => ({ id, ...r })).sort((a, b) => (a.n || "").localeCompare(b.n || ""));
    let tS = 0, tP = 0;
    const body = tabellaPerTipo(righe, 5, (r) => {
      const s = Number(r.s) || 0, p = Number(r.p) || 1;
      tS += s; tP += s * p;
      return [r.n || "", r.c || "", s, p, s * p];
    });
    body.push(["TOTALE", "", tS, "", tP]);
    doc.autoTable({
      startY: 30,
      head: [["Prodotto", "Codice", "Scatole", "Pezzi per scatola", "Pezzi totali"]],
      body,
      styles: { fontSize: 10 },
      headStyles: { fillColor: [31, 111, 92] },
      columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
      didParseCell: (d) => {
        testaDx([2, 3, 4])(d);
        if (d.section === "body" && d.row.index === body.length - 1) d.cell.styles.fontStyle = "bold";
      }
    });
    if (of.note) {
      doc.setFontSize(10);
      doc.text("Note: " + of.note, 14, doc.lastAutoTable.finalY + 10, { maxWidth: 180 });
    }
    await esportaPdf(doc, "ordine-monoart-" + of.data + ".pdf");
  }

  $("btn-pdf-riepilogo-forn").addEventListener("click", async () => {
    const aperti = ordForn.filter((o) => o.stato === "inviato").sort((x, y) => (x.data || "").localeCompare(y.data || ""));
    if (!aperti.length) { avvisa("Non c'è nulla in ordine al fornitore."); return; }
    const b = $("btn-pdf-riepilogo-forn");
    b.disabled = true;
    try {
      const JsPDF = await preparaPdf();
      const doc = new JsPDF();
      doc.setFontSize(18);
      doc.text("Riepilogo merce in ordine al fornitore (Monoart)", 14, 16);
      doc.setFontSize(11);
      doc.text("Al " + formattaData(oggiISO()) + " - " + aperti.length + " ordini in attesa di arrivo", 14, 24);
      const inOrdine = Object.entries(scatoleInOrdine()).filter(([, n]) => n);
      inOrdine.forEach(([t, n], i) => doc.text(nomeTipo(t) + ": " + scatoleTesto(n) + " - " + testoPallet(calcolaPallet(n, PALLET.pedana, t)), 14, 30 + i * 6, { maxWidth: 182 }));
      const inizio = 33 + inOrdine.length * 6;
      const tot = {};
      aperti.forEach((o) => Object.entries(o.righe || {}).forEach(([id, r]) => {
        const s = scatoleMancanti(o, id), p = Number(r.p) || 1;
        if (!s) return;
        const t = tot[id] || (tot[id] = { id, n: r.n || "", c: r.c || "", s: 0, p, pz: 0 });
        t.s += s; t.pz += s * p;
      }));
      const prodotti = Object.values(tot).sort((x, y) => x.n.localeCompare(y.n));
      let tS = 0, tP = 0;
      const body = tabellaPerTipo(prodotti, 5, (t) => { tS += t.s; tP += t.pz; return [t.n, t.c, t.s, t.p, t.pz]; });
      body.push(["TOTALE", "", tS, "", tP]);
      doc.setFontSize(13);
      doc.text("Totale per prodotto", 14, inizio);
      doc.autoTable({
        startY: inizio + 3,
        head: [["Prodotto", "Codice", "Scatole", "Pezzi per scatola", "Pezzi totali"]],
        body,
        styles: { fontSize: 10 },
        headStyles: { fillColor: [31, 111, 92] },
        columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
        didParseCell: (d) => {
          testaDx([2, 3, 4])(d);
          if (d.section === "body" && d.row.index === body.length - 1) d.cell.styles.fontStyle = "bold";
        }
      });
      const y = doc.lastAutoTable.finalY + 12;
      doc.setFontSize(13);
      doc.text("Dettaglio ordini", 14, y);
      const det = aperti.map((o) => {
        const righe = Object.entries(o.righe || {}).map(([id, r]) => ({ id, n: r.n, p: Number(r.p) || 1, s: scatoleMancanti(o, id) })).filter((r) => r.s > 0).sort((x, z) => (x.n || "").localeCompare(z.n || ""));
        const sc = righe.reduce((s, r) => s + r.s, 0);
        const pz = righe.reduce((s, r) => s + r.s * r.p, 0);
        const elenco = Object.keys(TIPI).map((t) => [t, righe.filter((r) => tipoDi(articoli.find((a) => a.id === r.id)) === t)]).filter(([, l]) => l.length)
          .map(([t, l]) => TIPI[t].nome + ": " + l.map((r) => (r.n || "") + " x" + r.s).join(", ")).join("\n");
        return [formattaData(o.data), elenco, sc, pz];
      });
      doc.autoTable({
        startY: y + 3,
        head: [["Data", "Prodotti (scatole)", "Scatole", "Pezzi"]],
        body: det,
        styles: { fontSize: 9 },
        headStyles: { fillColor: [31, 111, 92] },
        columnStyles: { 0: { cellWidth: 24 }, 2: { halign: "right", cellWidth: 20 }, 3: { halign: "right", cellWidth: 20 } },
        didParseCell: testaDx([2, 3])
      });
      await esportaPdf(doc, "riepilogo-in-ordine-monoart-" + oggiISO() + ".pdf");
    } catch (err) { avvisa("Impossibile creare il PDF: " + err.message); }
    b.disabled = false;
  });

  $("btn-pdf-ordini").addEventListener("click", async () => {
    const l = ordini.filter((o) => o.stato === "prenotato").sort((a, b) => (a.dataRitiro || "").localeCompare(b.dataRitiro || ""));
    if (!l.length) { avvisa("Nessun ordine da evadere."); return; }
    const b = $("btn-pdf-ordini");
    b.disabled = true;
    try {
      const JsPDF = await preparaPdf();
      const doc = new JsPDF({ orientation: "landscape" });
      doc.setFontSize(16);
      doc.text("Ordini clienti da evadere - " + formattaData(oggiISO()), 14, 15);
      const totProd = {};
      let totPezzi = 0;
      const body = l.map((o) => {
        const righe = Object.entries(o.righe || {}).filter(([, q]) => q > 0);
        let pz = 0;
        righe.forEach(([id, q]) => { pz += Number(q); totProd[id] = (totProd[id] || 0) + Number(q); });
        totPezzi += pz;
        const dettagli = [o.modalita === "ritiro" ? "" : giro.indirizzoOrdine(o), o.modalita === "spedizione" ? testoPallet(palletOrdine(o)) : "", testoSpedizione(o), o.note].filter(Boolean).join("\n");
        return [formattaData(o.dataRitiro), modalitaDi(o).nome, o.cliente, o.telefono || "", dettagli, mercePdf(o.righe), pz, ""];
      });
      doc.autoTable({
        startY: 22,
        head: [["Data", "Tipo", "Cliente", "Telefono", "Indirizzo / note", "Prodotti", "Pezzi", "Fatto"]],
        body,
        styles: { fontSize: 9, valign: "top" },
        headStyles: { fillColor: [31, 111, 92] },
        columnStyles: { 6: { halign: "right" }, 7: { cellWidth: 16 } },
        didParseCell: testaDx([6])
      });
      const rig = dividiRighe(totProd, articoli).flatMap(([t, r]) => [rigaTipo(t, 2), ...Object.entries(r).map(([id, q]) => [nomeArt(id), q])]);
      rig.push(["TOTALE", totPezzi]);
      doc.autoTable({
        startY: doc.lastAutoTable.finalY + 10,
        head: [["Da preparare per prodotto", "Pezzi"]],
        body: rig,
        styles: { fontSize: 10 },
        headStyles: { fillColor: [224, 137, 43] },
        tableWidth: 90,
        columnStyles: { 1: { halign: "right" } },
        didParseCell: testaDx([1])
      });
      await esportaPdf(doc, "ordini-" + oggiISO() + ".pdf");
    } catch (err) { avvisa("Impossibile creare il PDF: " + err.message); }
    b.disabled = false;
  });

  $("btn-pdf-magazzino").addEventListener("click", async () => {
    const miei = articoli.filter((a) => tipoDi(a) === magazzino), tipo = magazzino;
    if (!miei.length) { avvisa("Nessun prodotto in " + TIPI[tipo].nome + "."); return; }
    const b = $("btn-pdf-magazzino");
    b.disabled = true;
    try {
      const JsPDF = await preparaPdf();
      const doc = new JsPDF();
      doc.setFontSize(16);
      doc.text("Magazzino Faniart " + nomeTipo(tipo) + " - " + formattaData(oggiISO()), 14, 15);
      const p = prenotati(), ia = inArrivo();
      let tR = 0, tP = 0, tD = 0, tA = 0;
      const rosse = new Set();
      const body = miei.map((a, i) => {
        const reale = Number(a.quantita) || 0, pren = p[a.id] || 0;
        const s = statoArticolo(a, pren, ia[a.id]), arr = s.daRiordinare ? scatoleSuggerite(a, pren, ia[a.id]) : 0;
        if (s.sotto || s.esaurito) rosse.add(i);
        tR += reale; tP += pren; tD += reale - pren; tA += arr;
        return [i + 1, a.nome, a.codice || "", reale, pren, reale - pren, a.scortaMinima == null || a.scortaMinima === "" ? "" : Math.round(a.scortaMinima / perScatola(a)), arr];
      });
      body.push(["", "TOTALE (" + miei.length + " prodotti)", "", tR, tP, tD, "", tA]);
      doc.autoTable({
        startY: 22,
        head: [["N.", "Prodotto", "Codice", "In magazzino", "Prenotati", "Disponibili", "Scorta min. (scat.)", "Da riordinare (scat.)"]],
        body,
        styles: { fontSize: 9 },
        headStyles: { fillColor: [31, 111, 92] },
        columnStyles: { 0: { halign: "right", cellWidth: 10 }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" } },
        didParseCell: (d) => {
          testaDx([0, 3, 4, 5, 6, 7])(d);
          if (d.section === "body" && d.row.index === body.length - 1) d.cell.styles.fontStyle = "bold";
          if (d.section === "body" && rosse.has(d.row.index)) d.cell.styles.textColor = [192, 57, 43];
        }
      });
      doc.setFontSize(9);
      doc.text("In rosso: prodotti sotto la scorta minima.", 14, doc.lastAutoTable.finalY + 8);
      await esportaPdf(doc, "magazzino-" + tipo + "-" + oggiISO() + ".pdf");
    } catch (err) { avvisa("Impossibile creare il PDF: " + err.message); }
    b.disabled = false;
  });

  // ---------- Render complessivo e autenticazione ----------
  function renderTutto() { giro.aggiornaOrdini(); renderMagazzino(); renderOrdini(); renderVendite(); renderForn(); renderListaForn(); }

  if (MODALITA_PROVA) {
    $("barra-prova").classList.remove("nascosto");
    $("barra-prova").addEventListener("click", (e) => { const b = e.target.closest("[data-ruolo]"); if (b) auth.entra(b.dataset.ruolo); });
  }

  onAuthChange((user, errMsg) => {
    unsubs.forEach((u) => u()); unsubs = [];
    articoli = []; ordini = []; vendite = []; ordForn = []; utenti = []; registro = []; bozza = {};
    document.querySelectorAll(".overlay").forEach((o) => (o.classList.contains("dialogo") ? o.remove() : o.classList.add("nascosto")));
    if (!user) {
      $("vista-app").classList.add("nascosto");
      $("vista-login").classList.remove("nascosto");
      if (errMsg) $("login-errore").textContent = errMsg;
      return;
    }
    const ruolo = currentUserData.ruolo, nome = currentUserData.nome || user.email;
    $("login-errore").textContent = "";
    $("login-password").value = "";
    $("vista-login").classList.add("nascosto");
    $("vista-app").classList.remove("nascosto");
    $("nome-utente").textContent = nome === RUOLI[ruolo] ? nome : nome + " · " + RUOLI[ruolo];
    document.querySelectorAll("#barra-prova [data-ruolo]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.ruolo === ruolo));
    // Ogni ruolo vede solo le sue schede
    const mie = [...document.querySelectorAll(".tab-btn")].filter((b) => {
      const si = b.dataset.ruoli.split(" ").includes(ruolo);
      b.classList.toggle("nascosto", !si);
      return si;
    });
    $("tab-bar").classList.toggle("nascosto", mie.length < 2);
    apriTab(mie[0].dataset.tab);
    const err = (box) => (e) => { $(box).innerHTML = '<div class="stato-vuoto">Errore: ' + esc(e.message) + "</div>"; };
    renderTutto();
    unsubs.push(...giro.avvia(), ...ddt.avvia());
    const boxErr = ruolo === "magazzino" ? "lista-forn" : ruolo === "autista" ? "lista-giro" : "lista-articoli";
    unsubs.push(ascolta("articoli", "nome", (l, e) => { if (e) return err(boxErr)(e); articoli = l; renderTutto(); }));
    unsubs.push(ascoltaOrdini((l, e) => { if (e) return err(ruolo === "autista" ? "lista-giro" : ruolo === "magazzino" ? "lista-forn" : "lista-ordini")(e); ordini = l; renderTutto(); }));
    if (puoVendere()) unsubs.push(ascolta("vendite", "data", (l, e) => { if (e) return err("lista-vendite")(e); vendite = l; renderTutto(); }));
    if (puoRicevere()) unsubs.push(ascolta("ordiniforn", "data", (l, e) => { if (e) return err("lista-forn")(e); ordForn = l; renderTutto(); }));
    if (isAdmin()) unsubs.push(ascolta("utenti", "nome", (l, e) => { if (e) return err("lista-utenti")(e); utenti = l; renderUtenti(); renderRegistro(); }));
    if (isAdmin()) unsubs.push(ascoltaDoc("impostazioni", "copia", (d, e) => { if (!e) mostraUltimaCopia(d); }));
    if (isAdmin()) { $("reg-giorno").value = $("reg-chi").value = $("reg-tipo").value = ""; quanteReg = 200; apriRegistro(); unsubs.push(() => { fineReg?.(); fineReg = null; }); }
  });
});
