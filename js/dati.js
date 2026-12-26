// DATI: prodotti (articoli), ordini clienti, vendite al dettaglio, ordini al fornitore Monoart
function oggiISO() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function spostaGiorni(iso, n) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function giorniA(iso) {
  if (!iso) return null;
  return Math.round((new Date(iso + "T00:00:00") - new Date(oggiISO() + "T00:00:00")) / 86400000);
}
function formattaData(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return d + "/" + m + "/" + y;
}

// Pezzi per scatola (minimo 1)
function perScatola(a) { return Math.max(1, Math.floor(Number(a.perScatola)) || 1); }
const numOppureNull = (v) => (v == null || v === "" ? null : Number(v));

// Pezzi prenotati dai clienti (ordini non ancora evasi)
function calcolaPrenotati(ordini) {
  const p = {};
  ordini.filter((o) => o.stato === "prenotato").forEach((o) => {
    Object.entries(o.righe || {}).forEach(([id, q]) => { p[id] = (p[id] || 0) + (Number(q) || 0); });
  });
  return p;
}

// Pezzi ordinati a Monoart e non ancora arrivati
function scatoleMancanti(o, id) {
  const r = o.righe && o.righe[id];
  if (!r) return 0;
  return Math.max(0, (Number(r.s) || 0) - (Number(o.ricevute && o.ricevute[id]) || 0));
}
const totaleMancanti = (o) => Object.keys(o.righe || {}).reduce((t, id) => t + scatoleMancanti(o, id), 0);
const totaleRicevute = (o) => Object.values(o.ricevute || {}).reduce((t, s) => t + (Number(s) || 0), 0);
function calcolaInArrivo(ordForn) {
  const m = {};
  ordForn.filter((o) => o.stato === "inviato").forEach((o) => {
    Object.entries(o.righe || {}).forEach(([id, r]) => { m[id] = (m[id] || 0) + scatoleMancanti(o, id) * (Number(r.p) || 1); });
  });
  return m;
}

// Limite della pedana per l'ordine a Monoart: altezza totale max 180 cm, scatole alte 11 cm, pedana 15 cm, 8 scatole per strato
// 15 strati x 11 cm + 15 cm = 180 cm -> 15 x 8 = 120 scatole al massimo, sul totale di tutti gli ordini ancora in arrivo; oltre si passa al pallet successivo.

// Un prodotto è da riordinare quando i disponibili (giacenza - prenotati), contando anche quanto è già in arrivo
// da Monoart, scendono alla scorta minima.
function statoArticolo(a, prenotati, inArrivo) {
  const disp = (Number(a.quantita) || 0) - (prenotati || 0);
  const min = numOppureNull(a.scortaMinima);
  return {
    disponibili: disp, esaurito: disp <= 0,
    sotto: min !== null && disp <= min,
    daRiordinare: (min !== null && disp + (inArrivo || 0) <= min) || disp + (inArrivo || 0) < 0
  };
}
// Scatole consigliate: abbastanza per superare la scorta minima (o per arrivare a "riordina fino a")
function scatoleSuggerite(a, prenotati, inArrivo) {
  const min = Number(a.scortaMinima) || 0;
  const disp = (Number(a.quantita) || 0) - (prenotati || 0) + (inArrivo || 0);
  let target = numOppureNull(a.scortaObiettivo) ?? min + 1;
  if (target < min + 1) target = min + 1;
  return Math.max(1, Math.ceil((target - disp) / perScatola(a)));
}

// Primo giorno in cui la giacenza non basta per gli ordini (null = basta per tutti)
function dataMancanza(a, ordini) {
  let q = Number(a.quantita) || 0;
  const l = ordini.filter((o) => o.stato === "prenotato" && Number(o.righe?.[a.id]) > 0)
    .sort((x, y) => (x.dataRitiro || "").localeCompare(y.dataRitiro || ""));
  for (const o of l) { q -= Number(o.righe[a.id]); if (q < 0) return o.dataRitiro; }
  return null;
}

function ascoltaQuery(query, cb) {
  return query.onSnapshot((s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() })), null), (err) => cb([], err));
}
function ascolta(coll, campo, cb) { return ascoltaQuery(db.collection(coll).orderBy(campo), cb); }

// Ogni ruolo legge solo gli ordini che gli servono
function ascoltaOrdini(cb) {
  let q = db.collection("ordini");
  if (haRuolo("magazzino")) q = q.where("stato", "==", "prenotato");
  else if (haRuolo("autista")) q = q.where("dataRitiro", ">=", spostaGiorni(oggiISO(), -30));
  return ascoltaQuery(q, cb);
}

// ---- Registro attività ----
// Ogni operazione scrive la sua riga nello stesso salvataggio: o riescono entrambe, o nessuna.
// Le regole di Firebase vietano a tutti di modificare le righe; l'admin può eliminare solo quelle più vecchie di 12 mesi.
let nomeProdotto = () => "(prodotto)"; // collegata da app.js
function registra(w, tipo, azione, testo, rif) {
  w.set(db.collection("registro").doc(), {
    quando: FV.serverTimestamp(), uid: currentUser.uid, nome: currentUserData.nome || currentUser.email || "", ruolo: currentUserData.ruolo,
    tipo, azione, testo: String(testo || "").slice(0, 2000), rif: rif || ""
  });
}
const elencoRighe = (righe) => Object.entries(righe || {}).filter(([, q]) => Number(q) > 0).map(([id, q]) => q + "× " + nomeProdotto(id)).join(", ");
const descriviOrdine = (o) => [o.cliente, formattaData(o.dataRitiro), elencoRighe(o.righe)].filter(Boolean).join(" · ");
// "Data: 23/12/2026 → 24/12/2026" per ogni campo cambiato. campi: { chiave: "Etichetta" }
function differenze(prima, dopo, campi) {
  const testo = (k, v) => (v === true ? "sì" : v === false ? "no" : v == null || v === "" ? "vuoto" : k === "dataRitiro" ? formattaData(v) : String(v));
  return Object.entries(campi).map(([k, n]) => [n, testo(k, prima[k]), testo(k, dopo[k])]).filter(([, a, b]) => a !== b).map(([n, a, b]) => n + ": " + a + " → " + b);
}
function differenzeRighe(prima, dopo) {
  return [...new Set([...Object.keys(prima || {}), ...Object.keys(dopo || {})])]
    .map((id) => [id, Number(prima?.[id]) || 0, Number(dopo?.[id]) || 0]).filter(([, a, b]) => a !== b)
    .map(([id, a, b]) => nomeProdotto(id) + ": " + a + " → " + b + " pz");
}
const CAMPI_ORDINE = { cliente: "Cliente", telefono: "Telefono", dataRitiro: "Data", modalita: "Tipo", indirizzo: "Indirizzo", corriere: "Corriere", tracking: "Numero di spedizione", pedanaCm: "Pedana vuota (cm)", da: "Non prima delle", a: "Entro le", priorita: "Urgente", note: "Note" };
const CAMPI_ARTICOLO = { nome: "Nome", codice: "Codice", perScatola: "Pezzi per scatola", quantita: "Giacenza", scortaMinima: "Scorta minima (pz)", scortaObiettivo: "Riordina fino a (pz)", note: "Note" };

// Le tre strade di un ordine. "stato" resta prenotato/ritirato per tutte
const MODALITA = {
  consegna: { nome: "Consegna", icona: "🚚", fatto: "Consegnato", tasto: "✅ Segna come consegnato (scala il magazzino)" },
  spedizione: { nome: "Spedizione", icona: "📦", fatto: "Spedito", tasto: "📦 Segna come spedito (scala il magazzino)" },
  ritiro: { nome: "Ritiro", icona: "🛍️", fatto: "Ritirato", tasto: "✅ Segna come ritirato (scala il magazzino)" }
};
const modalitaDi = (o) => MODALITA[o.modalita] || MODALITA.ritiro;
const testoSpedizione = (o) => (o.modalita === "spedizione" ? [o.corriere, o.tracking ? "n. " + o.tracking : ""].filter(Boolean).join(" · ") : "");

// ---- Pallet per il corriere ----
// Scatole 40x30 cm alte 11: su un pallet 120x80 ce ne stanno 8 per strato. Il corriere ritira fino a 180 cm, pedana compresa
const PALLET = { base: "120×80", perStrato: 8, altezzaScatola: 11, altezzaMax: 180, pedana: 15 };
const MAX_STRATI = Math.floor((PALLET.altezzaMax - PALLET.pedana) / PALLET.altezzaScatola);
const MAX_SCATOLE_ORDINE = MAX_STRATI * PALLET.perStrato;
const altezzaPedana = (scatole) => (scatole > 0 ? PALLET.pedana + Math.ceil(scatole / PALLET.perStrato) * PALLET.altezzaScatola : 0);
const cm = (n) => String(Math.round(n * 10) / 10).replace(".", ",") + " cm";
const pedanaDi = (o) => (o?.pedanaCm == null ? PALLET.pedana : Number(o.pedanaCm));

// Scatole di un ordine: ogni prodotto si arrotonda a scatole intere
function scatoleOrdine(righe, articoli) {
  return Object.entries(righe || {}).reduce((t, [id, q]) => {
    const a = articoli.find((x) => x.id === id);
    return t + (Number(q) > 0 ? Math.ceil(Number(q) / perScatola(a || {})) : 0);
  }, 0);
}
// Riempie un pallet fino all'altezza massima, poi passa al successivo. altezza = strati + pedana
function calcolaPallet(scatole, pedana) {
  const maxStrati = Math.max(1, Math.floor((PALLET.altezzaMax - pedana) / PALLET.altezzaScatola)), out = [];
  for (let resto = scatole; resto > 0;) {
    const n = Math.min(resto, maxStrati * PALLET.perStrato), strati = Math.ceil(n / PALLET.perStrato);
    out.push({ scatole: n, strati, altezza: strati * PALLET.altezzaScatola + pedana });
    resto -= n;
  }
  return out;
}
const testoPallet = (l) => (l.length ? l.length + " pallet " + PALLET.base + ", " + (l.length > 1 ? "altezze " : "altezza ") + l.map((p) => cm(p.altezza)).join(" + ") : "");

// ---- Prodotti ----
// prima: il prodotto com'era all'apertura della scheda. Si salva solo la differenza, così un carico
// o una consegna registrati nel frattempo non vanno persi.
async function salvaArticolo(id, dati, prima) {
  const ts = FV.serverTimestamp(), batch = db.batch();
  const base = { ...dati, aggiornatoIl: ts, aggiornatoDa: currentUser.uid };
  const ref = id ? db.collection("articoli").doc(id) : db.collection("articoli").doc();
  if (id) {
    delete base.quantita;
    const diff = dati.quantita - (Number(prima.quantita) || 0);
    if (diff) base.quantita = FV.increment(diff);
    const cambi = differenze(prima, dati, CAMPI_ARTICOLO);
    if ((prima.foto || null) !== dati.foto) cambi.push("Foto cambiata");
    batch.update(ref, base);
    registra(batch, "magazzino", "Prodotto modificato", dati.nome + " · " + (cambi.join("; ") || "nessun cambiamento"), id);
  } else {
    batch.set(ref, { ...base, creatoIl: ts });
    registra(batch, "magazzino", "Prodotto creato", dati.nome + " · giacenza " + dati.quantita + " pz", ref.id);
  }
  await batch.commit();
}
async function eliminaArticolo(a) {
  const batch = db.batch();
  batch.delete(db.collection("articoli").doc(a.id));
  registra(batch, "magazzino", "Prodotto eliminato", a.nome + " · giacenza " + (Number(a.quantita) || 0) + " pz", a.id);
  await batch.commit();
}

// Importa a blocchi. Ogni blocco lascia la sua riga nel registro
async function importa(coll, lista, tipo, azione) {
  const ts = FV.serverTimestamp();
  for (let i = 0; i < lista.length; i += 400) {
    const batch = db.batch(), blocco = lista.slice(i, i + 400);
    blocco.forEach((x) => batch.set(db.collection(coll).doc(), { ...x, creatoIl: ts, aggiornatoIl: ts, aggiornatoDa: currentUser.uid }));
    registra(batch, tipo, azione, blocco.length + ": " + blocco.map((x) => x.nome).join(", "));
    await batch.commit();
  }
}
const importaArticoli = (lista) => importa("articoli", lista, "magazzino", "Prodotti importati");

// ---- Ordini clienti ----
async function salvaOrdine(id, dati) {
  const ts = FV.serverTimestamp();
  const base = { ...dati, aggiornatoIl: ts, aggiornatoDa: currentUser.uid };
  if (!id) {
    const batch = db.batch(), nuovo = db.collection("ordini").doc();
    batch.set(nuovo, { ...base, creatoIl: ts, creatoDa: currentUser.uid, stato: "prenotato" });
    registra(batch, "ordini", "Ordine caricato", descriviOrdine(dati), nuovo.id);
    await batch.commit();
    return;
  }
  const ref = db.collection("ordini").doc(id);
  await db.runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists || d.data().stato !== "prenotato") throw new Error("l'ordine è stato evaso o eliminato nel frattempo, non è più modificabile.");
    t.update(ref, base);
    const cambi = [...differenze(d.data(), dati, CAMPI_ORDINE), ...differenzeRighe(d.data().righe, dati.righe)];
    registra(t, "ordini", "Ordine modificato", dati.cliente + " · " + (cambi.join("; ") || "nessun cambiamento"), id);
  });
}
async function eliminaOrdine(o) {
  const batch = db.batch();
  batch.delete(db.collection("ordini").doc(o.id));
  registra(batch, "ordini", "Ordine eliminato", descriviOrdine(o) + (o.stato === "ritirato" ? " · era già evaso" : ""), o.id);
  await batch.commit();
}

// Evasione: scala la giacenza. Riporta a prenotato: la rimette. I prodotti eliminati vengono saltati.
// spedizione: { corriere, tracking } quando il pacco parte
async function cambiaStatoOrdine(ordine, nuovoStato, esistenti, spedizione) {
  const segno = nuovoStato === "ritirato" ? -1 : 1;
  const batch = db.batch();
  batch.update(db.collection("ordini").doc(ordine.id), {
    stato: nuovoStato,
    ritiratoIl: nuovoStato === "ritirato" ? FV.serverTimestamp() : null,
    aggiornatoDa: currentUser.uid,
    ...(spedizione || {})
  });
  Object.entries(ordine.righe || {}).forEach(([artId, q]) => {
    if (Number(q) > 0 && esistenti.has(artId)) batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(segno * Number(q)) });
  });
  registra(batch, ordine.modalita === "consegna" ? "consegne" : "ordini", nuovoStato === "ritirato" ? modalitaDi(ordine).fatto : "Riportato a prenotato",
    [descriviOrdine(ordine), testoSpedizione({ ...ordine, ...spedizione })].filter(Boolean).join(" · "), ordine.id);
  await batch.commit();
}

// Corregge corriere e numero di un pacco già spedito
async function salvaSpedizione(ordine, spedizione) {
  const batch = db.batch();
  batch.update(db.collection("ordini").doc(ordine.id), { ...spedizione, aggiornatoDa: currentUser.uid });
  registra(batch, "ordini", "Spedizione aggiornata", ordine.cliente + " · " + (differenze(ordine, spedizione, { corriere: "Corriere", tracking: "Numero di spedizione" }).join("; ") || "nessun cambiamento"), ordine.id);
  await batch.commit();
}

// ---- Vendite al dettaglio ----
// righe: { artId: pezzi }
async function registraVendita(data, righe, note) {
  const batch = db.batch(), ref = db.collection("vendite").doc();
  batch.set(ref, { data, righe, note: note || "", creatoIl: FV.serverTimestamp(), creatoDa: currentUser.uid });
  Object.entries(righe).forEach(([artId, q]) => batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(-Number(q)) }));
  registra(batch, "vendite", "Vendita al dettaglio", [formattaData(data), elencoRighe(righe), note].filter(Boolean).join(" · "), ref.id);
  await batch.commit();
}
async function annullaVendita(v, esistenti) {
  const batch = db.batch();
  batch.delete(db.collection("vendite").doc(v.id));
  Object.entries(v.righe || {}).forEach(([artId, q]) => {
    if (esistenti.has(artId)) batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(Number(q)) });
  });
  registra(batch, "vendite", "Vendita annullata", [formattaData(v.data), elencoRighe(v.righe)].filter(Boolean).join(" · "), v.id);
  await batch.commit();
}

// ---- Ordini al fornitore Monoart ----
// righe: { artId: { s: scatole, p: pezzi per scatola, n: nome, c: codice } }
const elencoForn = (righe) => Object.values(righe || {}).map((r) => (Number(r.s) || 0) + "× " + r.n).join(", ");
// Oltre 120 scatole sul totale degli ordini in arrivo servono più pallet: non è un blocco.
async function creaOrdineForn(data, righe, note, giaInOrdine) {
    const batch = db.batch(), ref = db.collection("ordiniforn").doc();
  batch.set(ref, { data, righe, note: note || "", stato: "inviato", creatoIl: FV.serverTimestamp(), creatoDa: currentUser.uid });
  registra(batch, "fornitore", "Ordine a Monoart creato", elencoForn(righe) + (note ? " · " + note : ""), ref.id);
  await batch.commit();
  return ref.id;
}
// ricevuteOra: { artId: scatole arrivate adesso }. Carica in magazzino scatole x pezzi per scatola.
// Se manca ancora merce l'ordine resta aperto; si chiude da solo quando è arrivato tutto.
async function confermaArrivo(of, ricevuteOra, esistenti) {
  const nuove = Object.assign({}, of.ricevute || {});
  Object.entries(ricevuteOra).forEach(([id, s]) => { nuove[id] = (Number(nuove[id]) || 0) + (Number(s) || 0); });
  const completo = Object.keys(of.righe || {}).every((id) => (Number(nuove[id]) || 0) >= (Number(of.righe[id].s) || 0));
  const batch = db.batch();
  batch.update(db.collection("ordiniforn").doc(of.id), { ricevute: nuove, stato: completo ? "arrivato" : "inviato", arrivatoIl: completo ? FV.serverTimestamp() : null });
  Object.entries(ricevuteOra).forEach(([artId, s]) => {
    const r = of.righe[artId], pezzi = (Number(s) || 0) * (r ? Number(r.p) || 1 : 1);
    if (pezzi > 0 && esistenti.has(artId)) batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(pezzi) });
  });
  const arrivo = Object.entries(ricevuteOra).filter(([, s]) => Number(s) > 0).map(([id, s]) => s + "× " + (of.righe[id]?.n || nomeProdotto(id))).join(", ");
  registra(batch, "fornitore", completo ? "Merce arrivata da Monoart" : "Arrivo parziale da Monoart", "ordine del " + formattaData(of.data) + " · scatole: " + arrivo, of.id);
  await batch.commit();
  return completo;
}
// Chiude un ordine con arrivo parziale: la merce mancante non arriverà più
async function chiudiOrdineForn(of) {
  const batch = db.batch();
  batch.update(db.collection("ordiniforn").doc(of.id), { stato: "arrivato", chiusoParziale: true, arrivatoIl: FV.serverTimestamp() });
  registra(batch, "fornitore", "Ordine a Monoart chiuso", "ordine del " + formattaData(of.data) + " · restano " + totaleMancanti(of) + " scatole mai arrivate", of.id);
  await batch.commit();
}
async function annullaArrivo(of, esistenti) {
  const batch = db.batch();
  batch.update(db.collection("ordiniforn").doc(of.id), { stato: "inviato", ricevute: null, arrivatoIl: null, chiusoParziale: null });
  Object.entries(of.ricevute || {}).forEach(([artId, s]) => {
    const r = of.righe[artId], pezzi = (Number(s) || 0) * (r ? Number(r.p) || 1 : 1);
    if (pezzi > 0 && esistenti.has(artId)) batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(-pezzi) });
  });
  registra(batch, "fornitore", "Arrivi annullati", "ordine del " + formattaData(of.data) + " · la merce ricevuta è tolta dal magazzino", of.id);
  await batch.commit();
}
// Modifica di un ordine non ancora arrivato. altreScatole: scatole degli altri ordini in attesa.
async function modificaOrdineForn(id, righe, note, altreScatole) {
  const ref = db.collection("ordiniforn").doc(id), d = await ref.get();
  if (!d.exists || d.data().stato !== "inviato") throw new Error("L'ordine non è più modificabile (già arrivato o eliminato).");
  const ric = d.data().ricevute || {};
  Object.entries(ric).forEach(([aid, s]) => {
    if ((Number(s) || 0) > 0 && (!righe[aid] || Number(righe[aid].s) < Number(s))) throw new Error("Hai già ricevuto " + s + " scatole di «" + ((d.data().righe[aid] || {}).n || "un prodotto") + "»: non puoi ordinarne meno.");
  });
  const batch = db.batch();
  batch.update(ref, { righe, note: note || "" });
  registra(batch, "fornitore", "Ordine a Monoart modificato", "ordine del " + formattaData(d.data().data) + " · " + elencoForn(righe), id);
  await batch.commit();
}
async function eliminaOrdineForn(of) {
  const batch = db.batch();
  batch.delete(db.collection("ordiniforn").doc(of.id));
  registra(batch, "fornitore", "Ordine a Monoart eliminato", "ordine del " + formattaData(of.data) + " · " + elencoForn(of.righe) + (of.stato === "arrivato" || totaleRicevute(of) > 0 ? " · aveva merce già ricevuta" : ""), of.id);
  await batch.commit();
}

// ---- Lettura del registro ----
// giorno: solo quel giorno, tutte le righe. Senza giorno: le ultime "quante"
function ascoltaRegistro(giorno, quante, cb) {
  const q = db.collection("registro");
  return ascoltaQuery(giorno
    ? q.where("quando", ">=", new Date(giorno + "T00:00:00")).where("quando", "<", new Date(spostaGiorni(giorno, 1) + "T00:00:00")).orderBy("quando", "desc")
    : q.orderBy("quando", "desc").limit(quante), cb);
}
// Le righe scritte prima di questo giorno si possono eliminare (vedi firestore.rules)
function limiteRegistro() {
  const d = new Date();
  return new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
}
async function ciSonoRigheVecchie(limite) {
  return (await db.collection("registro").where("quando", "<", limite).limit(1).get()).docs.length > 0;
}
// Elimina a blocchi le righe con questi id. Ogni blocco lascia la sua riga nel registro.
// fatte(n) riceve il totale eliminato dopo ogni blocco
async function eliminaRigheRegistro(ids, limite, fatte) {
  for (let i = 0; i < ids.length; i += 400) {
    const batch = db.batch(), blocco = ids.slice(i, i + 400);
    blocco.forEach((id) => batch.delete(db.collection("registro").doc(id)));
    registra(batch, "dati", "Registro pulito", blocco.length + (blocco.length === 1 ? " riga eliminata, scritta" : " righe eliminate, scritte") + " prima del " + limite.toLocaleDateString("it-IT"), "pulizia");
    await batch.commit();
    fatte(i + blocco.length);
  }
}
async function storiaDi(id) {
  const s = await db.collection("registro").where("rif", "==", id).get();
  return s.docs.map((x) => x.data()).sort((a, b) => a.quando.toMillis() - b.quando.toMillis());
}
