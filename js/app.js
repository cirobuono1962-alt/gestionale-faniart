// APP: un solo DOMContentLoaded
document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);
  let articoli = [], ordini = [], vendite = [], ordForn = [];
  let editArt = null, editOrd = null, fotoCorrente = null, fornAperto = null;
  let bozza = {}; // scatole digitate nella scheda Monoart: { artId: "3" }
  let unsubs = [];

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const prenotati = () => calcolaPrenotati(ordini);
  const inArrivo = () => calcolaInArrivo(ordForn);
  const venduti = () => {
    const m = {};
    vendite.forEach((v) => Object.entries(v.righe || {}).forEach(([id, q]) => { m[id] = (m[id] || 0) + (Number(q) || 0); }));
    return m;
  };
  const nomeArt = (id) => articoli.find((a) => a.id === id)?.nome || "(prodotto eliminato)";
  const esistenti = () => new Set(articoli.map((a) => a.id));
  const thumb = (a) => (a && a.foto ? `<img class="thumb" src="${a.foto}" alt="" />` : '<div class="thumb vuoto">📦</div>');
  const intPos = (v) => Math.max(0, Math.floor(Number(v) || 0));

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
    const n = prompt("Nuova password (min. 6 caratteri):");
    if (!n) return;
    try { await cambiaPassword(n); alert("Password cambiata."); } catch (err) { alert(err); }
  });

  // ---------- Tab ----------
  document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((x) => x.classList.toggle("attivo", x === b));
    document.querySelectorAll(".tab-content").forEach((t) => t.classList.toggle("attivo", t.id === "tab-" + b.dataset.tab));
  }));

  // ---------- Magazzino ----------
  function renderMagazzino() {
    const p = prenotati(), ia = inArrivo();
    const t = $("input-ricerca-art").value.trim().toLowerCase();
    const st = $("select-stato-art").value;
    let pezzi = 0, nSotto = 0;
    articoli.forEach((a) => {
      const s = statoArticolo(a, p[a.id] || 0, ia[a.id] || 0);
      pezzi += Number(a.quantita) || 0;
      if (s.sotto || s.esaurito) nSotto++;
    });
    const l = articoli.filter((a) => {
      if (t && !((a.nome || "").toLowerCase().includes(t) || (a.codice || "").toLowerCase().includes(t))) return false;
      const s = statoArticolo(a, p[a.id] || 0, ia[a.id] || 0);
      if (st === "sotto" && !(s.sotto || s.esaurito)) return false;
      if (st === "esaurito" && !s.esaurito) return false;
      return true;
    });
    $("lista-articoli").innerHTML = l.length ? l.map((a) => {
      const s = statoArticolo(a, p[a.id] || 0, ia[a.id] || 0);
      const cls = s.esaurito ? "esaurito" : s.sotto ? "sotto" : "";
      let b = "";
      if (s.esaurito) b += '<span class="badge">Esaurito</span>';
      else if (s.sotto) b += '<span class="badge warn">Sotto scorta</span>';
      if (ia[a.id]) b += `<span class="badge ok">In arrivo ${ia[a.id]} pz</span>`;
      const min = a.scortaMinima == null || a.scortaMinima === "" ? "" : " · min " + inScatole(a, a.scortaMinima);
      return `<div class="card ${cls}" data-id="${esc(a.id)}">${thumb(a)}
        <div class="info"><div class="titolo">${esc(a.nome)}</div>
        <div class="dettagli">${a.codice ? esc(a.codice) + " · " : ""}${perScatola(a)} pz/scatola${min}</div>
        <div class="dettagli">Reale ${Number(a.quantita) || 0} · Prenotati ${p[a.id] || 0}</div>
        <div class="dettagli">${b}</div></div>
        <div class="qta">${s.disponibili}<small>disponibili</small></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessun prodotto.</div>';
    $("riepilogo-articoli").textContent = `${articoli.length} prodotti · ${pezzi} pezzi in magazzino · ${nSotto} sotto scorta`;
  }
  ["input-ricerca-art", "select-stato-art"].forEach((id) => $(id).addEventListener("input", renderMagazzino));
  $("lista-articoli").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriArticolo(c.dataset.id); });

  // ---------- Ordini clienti ----------
  function renderOrdini() {
    const st = $("select-stato-ordini").value;
    const t = $("input-ricerca-ordini").value.trim().toLowerCase();
    let l = ordini.filter((o) => (!st || o.stato === st) && (!t || (o.cliente || "").toLowerCase().includes(t)));
    l.sort((a, b) => (a.dataRitiro || "").localeCompare(b.dataRitiro || ""));
    if (st === "ritirato") l.reverse();
    $("lista-ordini").innerHTML = l.length ? l.map((o) => {
      const righe = Object.entries(o.righe || {}).filter(([, q]) => q > 0);
      const pezzi = righe.reduce((s, [, q]) => s + Number(q), 0);
      const g = giorniA(o.dataRitiro);
      let b = "";
      if (o.stato === "ritirato") b = `<span class="badge ok">${o.modalita === "consegna" ? "Consegnato" : "Ritirato"}</span>`;
      else if (g < 0) b = '<span class="badge">In ritardo</span>';
      else if (g === 0) b = '<span class="badge warn">Oggi</span>';
      else if (g === 1) b = '<span class="badge warn">Domani</span>';
      const cls = o.stato === "ritirato" ? "" : g < 0 ? "esaurito" : g <= 1 ? "sotto" : "";
      return `<div class="card ${cls}" data-id="${esc(o.id)}">
        <div class="info"><div class="titolo">${esc(o.cliente)}</div>
        <div class="dettagli">${righe.map(([id, q]) => q + "× " + esc(nomeArt(id))).join(", ")}</div>
        <div class="dettagli">${o.modalita === "consegna" ? "🚚 Consegna" : "🛍️ Ritiro"} ${formattaData(o.dataRitiro)} ${b}</div>${o.modalita === "consegna" && o.indirizzo ? `<div class="dettagli">${esc(o.indirizzo)}</div>` : ""}</div>
        <div class="qta">${pezzi}<small>pezzi</small></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessun ordine.</div>';
    const da = ordini.filter((o) => o.stato === "prenotato");
    const pz = Object.values(prenotati()).reduce((s, q) => s + q, 0);
    $("riepilogo-ordini").textContent = `${da.length} ordini da evadere · ${pz} pezzi prenotati`;
  }
  ["input-ricerca-ordini", "select-stato-ordini"].forEach((id) => $(id).addEventListener("input", renderOrdini));
  $("lista-ordini").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriOrdine(c.dataset.id); });

  // Righe con quantità (ordini clienti e vendite)
  function riga(a, disp, val) {
    const pz = perScatola(a);
    return `<div class="riga-ordine" data-id="${esc(a.id)}" data-pz="${pz}" data-disp="${disp}" data-reale="${Number(a.quantita) || 0}" data-nome="${esc((a.nome || "").toLowerCase())}">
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
  function filtraRighe(contId, testo) {
    const t = testo.trim().toLowerCase();
    document.querySelectorAll("#" + contId + " .riga-ordine").forEach((r) => r.classList.toggle("nascosto", !!t && !r.dataset.nome.includes(t)));
  }
  function totaleRighe(contId, outId) {
    let tot = 0;
    document.querySelectorAll("#" + contId + " .riga-ordine").forEach((r) => {
      const q = qtaPezzi(r);
      tot += q;
      r.classList.toggle("eccesso", q > Number(r.dataset.disp));
      r.querySelector(".conv").textContent = r.querySelector(".unita-sel").value === "sc" && q ? "= " + q + " pz" : "";
    });
    $(outId).textContent = "Totale: " + tot + " pezzi";
  }

  function aggiornaModalita() { $("campo-indirizzo").classList.toggle("nascosto", $("ord-modalita").value !== "consegna"); }
  $("ord-modalita").addEventListener("change", aggiornaModalita);
  $("ord-righe").addEventListener("input", () => totaleRighe("ord-righe", "ord-totale"));
  $("ord-righe").addEventListener("change", () => totaleRighe("ord-righe", "ord-totale"));
  $("ord-cerca").addEventListener("input", () => filtraRighe("ord-righe", $("ord-cerca").value));

  function apriOrdine(id) {
    editOrd = id ? ordini.find((x) => x.id === id) : null;
    const o = editOrd;
    const w = puoScrivere();
    const ritirato = o?.stato === "ritirato";
    const p = prenotati();
    $("modale-titolo-ordine").textContent = o ? "Ordine di " + o.cliente : "Nuovo ordine cliente";
    $("ord-cliente").value = o?.cliente || "";
    $("ord-telefono").value = o?.telefono || "";
    $("ord-data").value = o?.dataRitiro || "";
    $("ord-modalita").value = o?.modalita || "ritiro";
    $("ord-indirizzo").value = o?.indirizzo || "";
    $("ord-cerca").value = "";
    aggiornaModalita();
    $("ord-note").value = o?.note || "";
    $("ord-righe").innerHTML = articoli.length ? articoli.map((a) => {
      const mio = o && o.stato === "prenotato" ? Number(o.righe?.[a.id]) || 0 : 0;
      return riga(a, (Number(a.quantita) || 0) - (p[a.id] || 0) + mio, Number(o?.righe?.[a.id]) || 0);
    }).join("") : '<div class="stato-vuoto">Aggiungi prima i prodotti nel Magazzino.</div>';
    const bloccato = !w || ritirato;
    document.querySelectorAll("#form-ordine input, #form-ordine textarea, #form-ordine select").forEach((x) => { if (x.id !== "ord-cerca") x.disabled = bloccato; });
    $("btn-salva-ordine").classList.toggle("nascosto", bloccato);
    const ex = $("ord-azioni-extra");
    ex.innerHTML = "";
    if (o && w) {
      const add = (txt, cls, fn) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn btn-blocco " + cls; b.style.marginTop = "10px"; b.textContent = txt;
        b.addEventListener("click", fn); ex.appendChild(b);
      };
      if (!ritirato) add(o.modalita === "consegna" ? "✅ Segna come consegnato (scala il magazzino)" : "✅ Segna come ritirato (scala il magazzino)", "btn-primario", async () => {
        try { await cambiaStatoOrdine(o, "ritirato", esistenti()); chiudiOrdine(); } catch (e) { alert("Errore: " + e.message); }
      });
      else add("↩️ Riporta a prenotato (rimette in magazzino)", "btn-secondario", async () => {
        try { await cambiaStatoOrdine(o, "prenotato", esistenti()); chiudiOrdine(); } catch (e) { alert("Errore: " + e.message); }
      });
      add("Elimina ordine", "btn-pericolo", async () => {
        const avv = ritirato ? "\nAttenzione: è già evaso, il magazzino NON viene ripristinato." : "";
        if (!confirm("Eliminare l'ordine di " + o.cliente + "?" + avv)) return;
        try { await eliminaOrdine(o.id); chiudiOrdine(); } catch (e) { alert("Errore: " + e.message); }
      });
    }
    totaleRighe("ord-righe", "ord-totale");
    $("modale-ordine").classList.remove("nascosto");
  }
  function chiudiOrdine() { $("modale-ordine").classList.add("nascosto"); }
  $("fab-ordine").addEventListener("click", () => apriOrdine(null));
  $("btn-annulla-ordine").addEventListener("click", chiudiOrdine);
  $("modale-ordine").addEventListener("click", (e) => { if (e.target === $("modale-ordine")) chiudiOrdine(); });

  $("form-ordine").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!puoScrivere()) return;
    const righe = {};
    const eccesso = [];
    document.querySelectorAll("#ord-righe .riga-ordine").forEach((r) => {
      const q = qtaPezzi(r);
      if (q > 0) { righe[r.dataset.id] = q; if (q > Number(r.dataset.disp)) eccesso.push(nomeArt(r.dataset.id)); }
    });
    if (!Object.keys(righe).length) { alert("Inserisci almeno un prodotto."); return; }
    if (eccesso.length && !confirm("Disponibilità insufficiente per: " + eccesso.join(", ") + ".\nSalvare comunque?")) return;
    const b = $("btn-salva-ordine");
    b.disabled = true;
    try {
      await salvaOrdine(editOrd?.id || null, {
        cliente: $("ord-cliente").value.trim(),
        telefono: $("ord-telefono").value.trim(),
        dataRitiro: $("ord-data").value,
        modalita: $("ord-modalita").value,
        indirizzo: $("ord-modalita").value === "consegna" ? $("ord-indirizzo").value.trim() : "",
        note: $("ord-note").value.trim(),
        righe
      });
      chiudiOrdine();
    } catch (err) { alert("Errore nel salvataggio: " + err.message); }
    b.disabled = false;
  });

  // ---------- Vendite al dettaglio ----------
  function renderVendite() {
    const l = vendite.slice().sort((a, b) => (b.data || "").localeCompare(a.data || "")).slice(0, 50);
    $("lista-vendite").innerHTML = l.length ? l.map((v) => {
      const righe = Object.entries(v.righe || {}).filter(([, q]) => q > 0);
      const pz = righe.reduce((s, [, q]) => s + Number(q), 0);
      return `<div class="card" data-id="${esc(v.id)}"><div class="info">
        <div class="titolo">${righe.map(([id, q]) => q + "× " + esc(nomeArt(id))).join(", ")}</div>
        <div class="dettagli">${formattaData(v.data)}${v.note ? " · " + esc(v.note) : ""}</div></div>
        <div class="qta">${pz}<small>pezzi</small></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessuna vendita registrata.</div>';
    const tot = Object.values(venduti()).reduce((s, q) => s + q, 0);
    $("riepilogo-vendite").textContent = `${tot} pezzi venduti al dettaglio in totale · ${vendite.length} vendite`;
  }
  $("lista-vendite").addEventListener("click", async (e) => {
    const c = e.target.closest(".card");
    if (!c || !isAdmin()) return;
    const v = vendite.find((x) => x.id === c.dataset.id);
    if (!v || !confirm("Annullare questa vendita?\nI pezzi tornano in magazzino.")) return;
    try { await annullaVendita(v, esistenti()); } catch (err) { alert("Errore: " + err.message); }
  });
  $("vend-righe").addEventListener("input", () => totaleRighe("vend-righe", "vend-totale"));
  $("vend-righe").addEventListener("change", () => totaleRighe("vend-righe", "vend-totale"));
  $("vend-cerca").addEventListener("input", () => filtraRighe("vend-righe", $("vend-cerca").value));
  $("btn-nuova-vendita").addEventListener("click", () => {
    const p = prenotati();
    $("vend-data").value = oggiISO();
    $("vend-note").value = "";
    $("vend-cerca").value = "";
    $("vend-righe").innerHTML = articoli.length ? articoli.map((a) => riga(a, (Number(a.quantita) || 0) - (p[a.id] || 0), 0)).join("") : '<div class="stato-vuoto">Aggiungi prima i prodotti.</div>';
    totaleRighe("vend-righe", "vend-totale");
    $("modale-vendita").classList.remove("nascosto");
  });
  const chiudiVend = () => $("modale-vendita").classList.add("nascosto");
  $("btn-annulla-vendita").addEventListener("click", chiudiVend);
  $("modale-vendita").addEventListener("click", (e) => { if (e.target === $("modale-vendita")) chiudiVend(); });
  $("form-vendita").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!puoScrivere()) return;
    const righe = {};
    const oltreDisp = [];
    for (const r of document.querySelectorAll("#vend-righe .riga-ordine")) {
      const q = qtaPezzi(r);
      if (q <= 0) continue;
      if (q > Number(r.dataset.reale)) { alert("Non puoi vendere più di quelli in magazzino: " + nomeArt(r.dataset.id) + " (" + r.dataset.reale + ")."); return; }
      if (q > Number(r.dataset.disp)) oltreDisp.push(nomeArt(r.dataset.id));
      righe[r.dataset.id] = q;
    }
    if (!Object.keys(righe).length) { alert("Inserisci almeno una quantità."); return; }
    if (oltreDisp.length && !confirm("Stai usando pezzi già prenotati per: " + oltreDisp.join(", ") + ".\nVendere comunque?")) return;
    const b = $("btn-salva-vendita");
    b.disabled = true;
    try { await registraVendita($("vend-data").value, righe, $("vend-note").value.trim()); chiudiVend(); }
    catch (err) { alert("Errore nel salvataggio: " + err.message); }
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
    $("btn-rimuovi-foto").classList.toggle("nascosto", !fotoCorrente || !puoScrivere());
    $("btn-scegli-foto").textContent = fotoCorrente ? "📷 Cambia foto" : "📷 Scegli foto";
    $("btn-scegli-foto").classList.toggle("nascosto", !puoScrivere());
  }
  // il campo file viene ricreato ad ogni scelta, così resta sempre utilizzabile
  function collegaFoto(inp) {
    inp.addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { fotoCorrente = await comprimiFoto(f); mostraFoto(); } catch (err) { alert(err.message); }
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
    return sc + (sc === 1 ? " scatola" : " scatole") + " (" + (sc * pz) + " pz)";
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

  function apriArticolo(id) {
    editArt = id ? articoli.find((x) => x.id === id) : null;
    const a = editArt, w = puoScrivere();
    $("modale-titolo-articolo").textContent = a ? a.nome : "Nuovo prodotto";
    $("art-nome").value = a?.nome || "";
    $("art-codice").value = a?.codice || "";
    $("art-perscatola").value = a ? perScatola(a) : 0;
    $("art-quantita").value = a ? a.quantita : 0;
    const pzA = a ? perScatola(a) : 1;
    $("art-scorta").value = a && a.scortaMinima != null && a.scortaMinima !== "" ? Math.round(a.scortaMinima / pzA) : "";
    $("art-obiettivo").value = a && a.scortaObiettivo != null && a.scortaObiettivo !== "" ? Math.round(a.scortaObiettivo / pzA) : "";
    aggiornaTotaliArt();
    $("art-note").value = a?.note || "";
    fotoCorrente = a?.foto || null;
    document.querySelectorAll("#form-articolo input, #form-articolo textarea").forEach((x) => (x.disabled = !w));
    $("btn-salva-articolo").classList.toggle("nascosto", !w);
    mostraFoto();
    const ex = $("art-azioni-extra");
    ex.innerHTML = "";
    if (a && isAdmin()) {
      const d = document.createElement("button");
      d.type = "button"; d.className = "btn btn-pericolo btn-blocco"; d.style.marginTop = "10px"; d.textContent = "Elimina prodotto";
      d.addEventListener("click", async () => {
        if (!confirm("Eliminare «" + a.nome + "»?")) return;
        try { await eliminaArticolo(a.id); chiudiArticolo(); } catch (e) { alert("Errore: " + e.message); }
      });
      ex.appendChild(d);
    }
    $("modale-articolo").classList.remove("nascosto");
  }
  function chiudiArticolo() { $("modale-articolo").classList.add("nascosto"); }
  $("btn-nuovo-articolo").addEventListener("click", () => apriArticolo(null));
  $("btn-annulla-articolo").addEventListener("click", chiudiArticolo);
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
    if (!puoScrivere()) return;
    const sc = $("art-scorta").value, ob = $("art-obiettivo").value;
    const pzS = intPos($("art-perscatola").value);
    if (pzS < 1) {
      alert("Scrivi i pezzi per scatola: è obbligatorio (per esempio 10 per il sigaro, 9 per il pomodoro).");
      $("art-perscatola").focus();
      return;
    }
    const b = $("btn-salva-articolo");
    b.disabled = true;
    try {
      const dop = await trovaDoppione($("art-nome").value, fotoCorrente, editArt?.id || null);
      if (dop) {
        alert(dop.motivo === "nome"
          ? "Esiste già un prodotto con questo nome: «" + dop.art.nome + "». Non posso salvarlo due volte."
          : "Questa foto è uguale a quella del prodotto «" + dop.art.nome + "». Sembra lo stesso prodotto: non lo salvo due volte.");
        b.disabled = false;
        return;
      }
      const imp = fotoCorrente ? await impronta(fotoCorrente) : null;
      await salvaArticolo(editArt?.id || null, {
        nome: $("art-nome").value.trim(),
        codice: $("art-codice").value.trim(),
        perScatola: pzS,
        quantita: intPos($("art-quantita").value),
        scortaMinima: sc === "" ? null : intPos(sc) * pzS,
        scortaObiettivo: ob === "" ? null : intPos(ob) * pzS,
        foto: fotoCorrente || null,
        fotoImpronta: imp,
        note: $("art-note").value.trim()
      });
      chiudiArticolo();
    } catch (err) { alert("Errore nel salvataggio: " + err.message); }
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
      const giac = parseInt((c[3] || "").trim(), 10);
      if (i === 0 && /^(nome|prodotto)/i.test(nome) && isNaN(pz)) return; // riga di intestazione
      if (!(pz > 0)) { out.errori.push(nome); return; }
      out.push({
        nome, codice: (c[4] || "").trim(),
        perScatola: pz,
        scortaMinima: isNaN(min) || min < 0 ? null : min * pz,
        scortaObiettivo: null,
        quantita: isNaN(giac) || giac < 0 ? 0 : giac,
        foto: null, note: ""
      });
    });
    return out;
  }
  $("btn-importa").addEventListener("click", () => { $("imp-testo").value = ""; $("imp-esito").textContent = ""; $("modale-import").classList.remove("nascosto"); });
  $("btn-annulla-import").addEventListener("click", () => $("modale-import").classList.add("nascosto"));
  $("form-import").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!puoScrivere()) return;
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
      $("imp-esito").textContent = "Importati " + nuovi.length + " prodotti" + (saltati ? ", saltati " + saltati + " già presenti." : ".");
      $("imp-testo").value = "";
    } catch (err) { alert("Errore nell'importazione: " + err.message); }
    b.disabled = false;
  });

  // ---------- Monoart: da riordinare e ordini ----------
  function renderForn() {
    const lista = $("lista-riordino");
    if (lista.contains(document.activeElement)) return; // non interrompere chi sta scrivendo
    const p = prenotati(), ia = inArrivo();
    const tutti = $("chk-tutti-forn").checked;
    const l = articoli.filter((a) => tutti || statoArticolo(a, p[a.id] || 0, ia[a.id] || 0).daRiordinare);
    const nDa = articoli.filter((a) => statoArticolo(a, p[a.id] || 0, ia[a.id] || 0).daRiordinare).length;
    $("riepilogo-forn").textContent = nDa + " prodotti da riordinare (contando quanto è già in arrivo)";
    lista.innerHTML = l.length ? l.map((a) => {
      const s = statoArticolo(a, p[a.id] || 0, ia[a.id] || 0);
      const sugg = s.daRiordinare ? scatoleSuggerite(a, p[a.id] || 0, ia[a.id] || 0) : "";
      const val = bozza[a.id] !== undefined ? bozza[a.id] : sugg;
      const pz = perScatola(a);
      const min = a.scortaMinima == null || a.scortaMinima === "" ? "—" : inScatole(a, a.scortaMinima);
      return `<div class="riga-ordine" data-id="${esc(a.id)}" data-pz="${pz}">${thumb(a)}
        <div class="nome">${esc(a.nome)}<small>Disp. ${s.disponibili} pz · in arrivo ${ia[a.id] || 0} pz · min ${min} · ${pz} pz/scatola</small></div>
        <div style="text-align:right"><input type="number" class="qty-input" min="0" step="1" inputmode="numeric" value="${val === "" ? "" : esc(val)}" placeholder="0" />
        <span class="piccolo-pz">scatole = <b class="pz-tot">${(Number(val) || 0) * pz}</b> pz</span></div></div>`;
    }).join("") : '<div class="stato-vuoto">Niente da riordinare ✅</div>';
    aggiornaLimite();
  }
  $("chk-tutti-forn").addEventListener("change", renderForn);
  function totaleScatoleBozza() {
    let t = 0;
    document.querySelectorAll("#lista-riordino .riga-ordine input").forEach((i) => { t += intPos(i.value); });
    return t;
  }
  // scatole già ordinate a Monoart e non ancora arrivate
  function scatoleInOrdine() {
    return ordForn.filter((o) => o.stato === "inviato").reduce((s, o) => s + totaleMancanti(o), 0);
  }
  function aggiornaLimite() {
    const t = totaleScatoleBozza(), el = $("forn-limite");
    const gia = scatoleInOrdine(), tot = gia + t;
    const over = tot > MAX_SCATOLE_ORDINE;
    el.textContent = "Pedana: " + gia + " già in ordine + " + t + " di questo ordine = " + tot + " / " + MAX_SCATOLE_ORDINE + " scatole · altezza " + altezzaPedana(tot) + " / " + ALTEZZA_MAX_CM + " cm" + (over ? " - TROPPE: togline " + (tot - MAX_SCATOLE_ORDINE) : "");
    el.style.color = over ? "#c0392b" : "";
    el.style.fontWeight = over ? "700" : "";
    aggiornaBottoneOrdine(t);
    return t;
  }
  // arancio = ordine da creare, verde = ordine creato (in attesa di arrivo), grigio = niente da ordinare
  function aggiornaBottoneOrdine(t) {
    const b = $("btn-crea-ordine-forn");
    const apertoOrd = ordForn.some((o) => o.stato === "inviato");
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
        <div class="dettagli">${b}</div></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessun ordine a fornitore.</div>';
  }
  $("lista-forn").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriForn(c.dataset.id); });

  // ---- Modale ordine Monoart ----
  function apriForn(id) {
    fornAperto = ordForn.find((x) => x.id === id);
    const of = fornAperto;
    if (!of) return;
    const w = puoScrivere();
    const arrivato = of.stato === "arrivato";
    const haRic = totaleRicevute(of) > 0;
    $("forn-titolo").textContent = "Ordine a fornitore (Monoart) del " + formattaData(of.data);
    $("forn-totale").textContent = ""; $("forn-totale").style.color = ""; $("forn-totale").style.fontWeight = "";
    $("forn-righe").innerHTML = (arrivato
      ? '<p class="testo-secondario" style="margin-bottom:8px">' + (of.chiusoParziale ? "Chiuso con arrivo parziale: la merce mancante non è più attesa." : "Ricevuto e caricato in magazzino.") + "</p>"
      : '<p class="testo-secondario" style="margin-bottom:8px">Scrivi le scatole arrivate <b>adesso</b> (di base quelle ancora attese). Se ne arrivano meno, l\'ordine resta aperto con il resto.</p>') +
      Object.entries(of.righe || {}).map(([artId, r]) => {
        const p = Number(r.p) || 1, ord = Number(r.s) || 0, ric = Number(of.ricevute?.[artId]) || 0, man = scatoleMancanti(of, artId);
        const sotto = arrivato
          ? `ordinate ${ord} · ricevute ${ric} scatole × ${p} pz`
          : `ordinate ${ord} · già ricevute ${ric} · mancano ${man} (× ${p} pz)`;
        const inp = arrivato
          ? `<input type="number" class="qty-input" value="${ric}" disabled /><span class="piccolo-pz">scatole ricevute</span>`
          : `<input type="number" class="qty-input" min="0" step="1" inputmode="numeric" value="${man}" ${!w ? "disabled" : ""} /><span class="piccolo-pz">scatole arrivate ora</span>`;
        return `<div class="riga-ordine" data-id="${esc(artId)}" data-pz="${p}">
          <div class="nome">${esc(r.n || nomeArt(artId))}<small>${sotto}</small></div>
          <div style="text-align:right">${inp}</div></div>`;
      }).join("") + (of.note ? `<p class="testo-secondario">Note: ${esc(of.note)}</p>` : "");
    const ex = $("forn-azioni");
    ex.innerHTML = "";
    const add = (txt, cls, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-blocco " + cls; b.style.marginTop = "10px"; b.textContent = txt;
      b.addEventListener("click", fn); ex.appendChild(b);
    };
    if (w && !arrivato) add("✅ Conferma arrivo (carica in magazzino)", "btn-primario", async () => {
      const ricevute = {};
      let pezzi = 0, scat = 0;
      document.querySelectorAll("#forn-righe .riga-ordine").forEach((r) => {
        const s = intPos(r.querySelector("input").value);
        ricevute[r.dataset.id] = s; scat += s; pezzi += s * Number(r.dataset.pz);
      });
      if (!scat) { alert("Scrivi almeno una scatola arrivata."); return; }
      if (!confirm("Carico in magazzino " + scat + " scatole (" + pezzi + " pezzi). Confermi?")) return;
      try {
        const completo = await confermaArrivo(of, ricevute, esistenti());
        if (!completo) alert("Arrivo parziale caricato. L'ordine resta aperto con le scatole mancanti.");
        chiudiForn();
      } catch (e) { alert("Errore: " + e.message); }
    });
    if (w && !arrivato && haRic && totaleMancanti(of) > 0) add("🔒 Chiudi ordine: il resto non arriva", "btn-secondario", async () => {
      if (!confirm("Chiudo l'ordine? Le " + totaleMancanti(of) + " scatole mancanti non saranno più attese.")) return;
      try { await chiudiOrdineForn(of); chiudiForn(); } catch (e) { alert("Errore: " + e.message); }
    });
    if (w && !arrivato) add("✏️ Modifica ordine", "btn-secondario", () => apriModificaForn(of));
    if (w && (arrivato || haRic)) add("↩️ Annulla arrivi (toglie dal magazzino)", "btn-secondario", async () => {
      if (!confirm("Annullare gli arrivi? I pezzi caricati vengono tolti dal magazzino e l'ordine torna completamente in arrivo.")) return;
      try { await annullaArrivo(of, esistenti()); chiudiForn(); } catch (e) { alert("Errore: " + e.message); }
    });
    add("📄 Scarica PDF dell'ordine", "btn-secondario", async () => {
      try { await pdfOrdineForn(of); } catch (e) { alert("Impossibile creare il PDF: " + e.message); }
    });
    if (isAdmin()) add("Elimina ordine", "btn-pericolo", async () => {
      const avv = arrivato || haRic ? "\nAttenzione: ha già merce ricevuta, il magazzino NON viene ripristinato." : "";
      if (!confirm("Eliminare questo ordine a fornitore?" + avv)) return;
      try { await eliminaOrdineForn(of.id); chiudiForn(); } catch (e) { alert("Errore: " + e.message); }
    });
    $("modale-forn").classList.remove("nascosto");
  }

  // ---- Modifica di un ordine a fornitore non ancora arrivato ----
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
    const altre = ordForn.filter((o) => o.stato === "inviato" && o.id !== of.id).reduce((s, o) => s + totaleMancanti(o), 0);
    ricevuteMod = of.ricevute || {};
    $("forn-titolo").textContent = "Modifica ordine a fornitore del " + formattaData(of.data);
    const righeEl = $("forn-righe");
    righeEl.innerHTML = '<p class="testo-secondario" style="margin-bottom:8px">Cambia le scatole ordinate (0 = toglie il prodotto dall\'ordine).</p>' +
      Object.entries(of.righe || {}).map(([id, r]) => rigaModForn(id, r)).join("") +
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
      let t = 0;
      righeEl.querySelectorAll(".riga-ordine").forEach((r) => {
        const s = intPos(r.querySelector("input").value);
        t += Math.max(0, s - ricevuteDi(r.dataset.id));
        r.querySelector(".pz-tot").textContent = s * Number(r.dataset.p);
      });
      const tot = t + altre, over = tot > MAX_SCATOLE_ORDINE;
      const el = $("forn-totale");
      el.textContent = "Pedana: " + altre + " altri ordini + " + t + " ancora da ricevere di questo = " + tot + " / " + MAX_SCATOLE_ORDINE + " scatole · altezza " + altezzaPedana(tot) + " / " + ALTEZZA_MAX_CM + " cm" + (over ? " - TROPPE: togline " + (tot - MAX_SCATOLE_ORDINE) : "");
      el.style.color = over ? "#c0392b" : "";
      el.style.fontWeight = over ? "700" : "";
    };
    righeEl.addEventListener("input", conta);
    sel.addEventListener("change", () => {
      const a = articoli.find((x) => x.id === sel.value);
      if (!a) return;
      sel.insertAdjacentHTML("beforebegin", "");
      const tmp = document.createElement("div");
      tmp.innerHTML = rigaModForn(a.id, { s: 1, p: perScatola(a), n: a.nome, c: a.codice || "" });
      righeEl.insertBefore(tmp.firstElementChild, sel.closest(".campo"));
      riempi(); conta();
    });
    conta();
    const ex = $("forn-azioni");
    ex.innerHTML = "";
    const add = (txt, cls, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-blocco " + cls; b.style.marginTop = "10px"; b.textContent = txt;
      b.addEventListener("click", fn); ex.appendChild(b);
    };
    add("💾 Salva modifiche", "btn-primario", async () => {
      const righe = {};
      righeEl.querySelectorAll(".riga-ordine").forEach((r) => {
        const s = intPos(r.querySelector("input").value);
        if (s > 0) righe[r.dataset.id] = { s, p: Number(r.dataset.p) || 1, n: r.dataset.n, c: r.dataset.c };
      });
      if (!Object.keys(righe).length) { alert("L'ordine deve avere almeno un prodotto. Per cancellarlo usa Elimina ordine."); return; }
      try { await modificaOrdineForn(of.id, righe, $("forn-note-mod").value.trim(), altre); chiudiForn(); }
      catch (e) { alert(e.message); }
    });
    add("Annulla", "btn-secondario", () => apriForn(of.id));
  }
  function chiudiForn() { $("modale-forn").classList.add("nascosto"); fornAperto = null; }
  $("btn-chiudi-forn").addEventListener("click", chiudiForn);
  $("modale-forn").addEventListener("click", (e) => { if (e.target === $("modale-forn")) chiudiForn(); });

  $("btn-crea-ordine-forn").addEventListener("click", async () => {
    if (!puoScrivere()) return;
    const righe = {};
    document.querySelectorAll("#lista-riordino .riga-ordine").forEach((r) => {
      const s = intPos(r.querySelector("input").value);
      const a = articoli.find((x) => x.id === r.dataset.id);
      if (s > 0 && a) righe[a.id] = { s, p: perScatola(a), n: a.nome, c: a.codice || "" };
    });
    if (!Object.keys(righe).length) { alert("Scrivi almeno una scatola da ordinare."); return; }
    const totSc = Object.values(righe).reduce((t, r) => t + r.s, 0);
    const gia = scatoleInOrdine();
    if (gia + totSc > MAX_SCATOLE_ORDINE) {
      alert("Ordine non emesso: " + gia + " scatole già in ordine + " + totSc + " di questo ordine = " + (gia + totSc) + ".\nIl massimo è " + MAX_SCATOLE_ORDINE + " scatole (" + MAX_STRATI + " strati da " + SCATOLE_PER_STRATO + ": pedana alta max " + ALTEZZA_MAX_CM + " cm).\nTogline almeno " + (gia + totSc - MAX_SCATOLE_ORDINE) + ".");
      return;
    }
    const pezzi = Object.values(righe).reduce((t, r) => t + r.s * r.p, 0);
    if (!confirm("Creo l'ordine a fornitore (Monoart): " + Object.keys(righe).length + " prodotti, " + pezzi + " pezzi?")) return;
    const b = $("btn-crea-ordine-forn");
    b.disabled = true;
    const ordine = { data: oggiISO(), righe, note: $("forn-note").value.trim() };
    try {
      await creaOrdineForn(ordine.data, righe, ordine.note, gia);
      bozza = {};
      $("forn-note").value = "";
    } catch (err) { alert("Errore nel salvataggio dell'ordine: " + err.message); b.disabled = false; return; }
    b.disabled = false;
    renderForn();
  });

  // ---------- PDF ----------
  function caricaScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = () => rej(new Error("Caricamento libreria PDF fallito (controlla la connessione)"));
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
    const blob = doc.output("blob");
    const file = new File([blob], nome, { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: nome }); return; }
      catch (e) { if (e.name === "AbortError") return; }
    }
    doc.save(nome);
  }
  const testaDx = (indici) => (d) => { if (d.section === "head" && indici.includes(d.column.index)) d.cell.styles.halign = "right"; };

  async function pdfOrdineForn(of) {
    const JsPDF = await preparaPdf();
    const doc = new JsPDF();
    doc.setFontSize(18);
    doc.text("Ordine a fornitore - Monoart", 14, 16);
    doc.setFontSize(11);
    doc.text("Data: " + formattaData(of.data), 14, 24);
    const righe = Object.values(of.righe || {}).sort((a, b) => (a.n || "").localeCompare(b.n || ""));
    let tS = 0, tP = 0;
    const body = righe.map((r) => {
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
    if (!aperti.length) { alert("Non c'è nulla in ordine al fornitore."); return; }
    const b = $("btn-pdf-riepilogo-forn");
    b.disabled = true;
    try {
      const JsPDF = await preparaPdf();
      const doc = new JsPDF();
      doc.setFontSize(18);
      doc.text("Riepilogo merce in ordine al fornitore (Monoart)", 14, 16);
      doc.setFontSize(11);
      doc.text("Al " + formattaData(oggiISO()) + " - " + aperti.length + " ordini in attesa di arrivo", 14, 24);
      const totScat = scatoleInOrdine();
      doc.text("Scatole in ordine: " + totScat + " / " + MAX_SCATOLE_ORDINE + " - altezza pedana " + altezzaPedana(totScat) + " cm (max " + ALTEZZA_MAX_CM + ")", 14, 30);
      if (totScat > MAX_SCATOLE_ORDINE) { doc.setTextColor(192, 57, 43); doc.text("ATTENZIONE: oltre il limite di " + (totScat - MAX_SCATOLE_ORDINE) + " scatole", 130, 30); doc.setTextColor(0); }
      const tot = {};
      aperti.forEach((o) => Object.entries(o.righe || {}).forEach(([id, r]) => {
        const s = scatoleMancanti(o, id), p = Number(r.p) || 1;
        if (!s) return;
        const t = tot[id] || (tot[id] = { n: r.n || "", c: r.c || "", s: 0, p, pz: 0 });
        t.s += s; t.pz += s * p;
      }));
      const prodotti = Object.values(tot).sort((x, y) => x.n.localeCompare(y.n));
      let tS = 0, tP = 0;
      const body = prodotti.map((t) => { tS += t.s; tP += t.pz; return [t.n, t.c, t.s, t.p, t.pz]; });
      body.push(["TOTALE", "", tS, "", tP]);
      doc.setFontSize(13);
      doc.text("Totale per prodotto", 14, 39);
      doc.autoTable({
        startY: 42,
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
        const righe = Object.entries(o.righe || {}).map(([id, r]) => ({ n: r.n, p: Number(r.p) || 1, s: scatoleMancanti(o, id) })).filter((r) => r.s > 0).sort((x, z) => (x.n || "").localeCompare(z.n || ""));
        const sc = righe.reduce((s, r) => s + r.s, 0);
        const pz = righe.reduce((s, r) => s + r.s * r.p, 0);
        const elenco = righe.map((r) => (r.n || "") + " x" + r.s).join(", ");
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
    } catch (err) { alert("Impossibile creare il PDF: " + err.message); }
    b.disabled = false;
  });

  $("btn-pdf-ordini").addEventListener("click", async () => {
    const l = ordini.filter((o) => o.stato === "prenotato").sort((a, b) => (a.dataRitiro || "").localeCompare(b.dataRitiro || ""));
    if (!l.length) { alert("Nessun ordine da evadere."); return; }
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
        const cons = o.modalita === "consegna";
        const dettagli = [cons ? o.indirizzo : "", o.note].filter(Boolean).join("\n");
        return [formattaData(o.dataRitiro), cons ? "Consegna" : "Ritiro", o.cliente, o.telefono || "", dettagli, righe.map(([id, q]) => q + " x " + nomeArt(id)).join("\n"), pz, ""];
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
      const rig = Object.entries(totProd).map(([id, q]) => [nomeArt(id), q]);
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
    } catch (err) { alert("Impossibile creare il PDF: " + err.message); }
    b.disabled = false;
  });

  $("btn-pdf-magazzino").addEventListener("click", async () => {
    if (!articoli.length) { alert("Nessun prodotto in magazzino."); return; }
    const b = $("btn-pdf-magazzino");
    b.disabled = true;
    try {
      const JsPDF = await preparaPdf();
      const doc = new JsPDF();
      doc.setFontSize(16);
      doc.text("Magazzino monoporzioni - " + formattaData(oggiISO()), 14, 15);
      const p = prenotati(), ia = inArrivo();
      let tR = 0, tP = 0, tD = 0, tA = 0;
      const rosse = new Set();
      const body = articoli.map((a, i) => {
        const reale = Number(a.quantita) || 0, pren = p[a.id] || 0, arr = ia[a.id] || 0;
        const s = statoArticolo(a, pren, arr);
        if (s.sotto || s.esaurito) rosse.add(i);
        tR += reale; tP += pren; tD += reale - pren; tA += arr;
        return [i + 1, a.nome, a.codice || "", reale, pren, reale - pren, a.scortaMinima == null || a.scortaMinima === "" ? "" : Math.round(a.scortaMinima / perScatola(a)), arr];
      });
      body.push(["", "TOTALE (" + articoli.length + " prodotti)", "", tR, tP, tD, "", tA]);
      doc.autoTable({
        startY: 22,
        head: [["N.", "Prodotto", "Codice", "In magazzino", "Prenotati", "Disponibili", "Scorta min. (scat.)", "In arrivo"]],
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
      await esportaPdf(doc, "magazzino-" + oggiISO() + ".pdf");
    } catch (err) { alert("Impossibile creare il PDF: " + err.message); }
    b.disabled = false;
  });

  // ---------- Render complessivo e autenticazione ----------
  function renderTutto() { renderMagazzino(); renderOrdini(); renderVendite(); renderForn(); renderListaForn(); }

  onAuthChange((user, errMsg) => {
    unsubs.forEach((u) => u()); unsubs = [];
    if (!user) {
      $("vista-app").classList.add("nascosto");
      $("vista-login").classList.remove("nascosto");
      if (errMsg) $("login-errore").textContent = errMsg;
      return;
    }
    $("vista-login").classList.add("nascosto");
    $("vista-app").classList.remove("nascosto");
    $("nome-utente").textContent = currentUserData.nome || user.email;
    const w = puoScrivere();
    ["fab-ordine", "btn-nuovo-articolo", "btn-importa", "btn-nuova-vendita", "btn-crea-ordine-forn"].forEach((id) => $(id).classList.toggle("nascosto", !w));
    const err = (box) => (e) => { $(box).innerHTML = '<div class="stato-vuoto">Errore: ' + esc(e.message) + "</div>"; };
    unsubs.push(ascolta("articoli", "nome", (l, e) => { if (e) return err("lista-articoli")(e); articoli = l; renderTutto(); }));
    unsubs.push(ascolta("ordini", "dataRitiro", (l, e) => { if (e) return err("lista-ordini")(e); ordini = l; renderTutto(); }));
    unsubs.push(ascolta("vendite", "data", (l, e) => { if (e) return err("lista-vendite")(e); vendite = l; renderTutto(); }));
    unsubs.push(ascolta("ordiniforn", "data", (l, e) => { if (e) return err("lista-forn")(e); ordForn = l; renderTutto(); }));
  });
});
