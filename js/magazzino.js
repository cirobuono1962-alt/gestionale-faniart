// DATI: prodotti (articoli), ordini clienti, vendite, ordini a Monoart
function oggiISO() {
  const d = new Date();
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

// Pezzi prenotati dai clienti (ordini non ancora ritirati)
function calcolaPrenotati(ordini) {
  const p = {};
  ordini.filter((o) => o.stato === "prenotato").forEach((o) => {
    Object.entries(o.righe || {}).forEach(([id, q]) => { p[id] = (p[id] || 0) + (Number(q) || 0); });
  });
  return p;
}

// Pezzi ordinati a Monoart e non ancora arrivati
// scatole ancora attese di un prodotto di un ordine (ordinate meno già ricevute)
function scatoleMancanti(o, id) {
  const r = o.righe && o.righe[id];
  if (!r) return 0;
  return Math.max(0, (Number(r.s) || 0) - (Number(o.ricevute && o.ricevute[id]) || 0));
}
function totaleMancanti(o) {
  return Object.keys(o.righe || {}).reduce((t, id) => t + scatoleMancanti(o, id), 0);
}
function totaleRicevute(o) {
  return Object.values(o.ricevute || {}).reduce((t, s) => t + (Number(s) || 0), 0);
}

function calcolaInArrivo(ordForn) {
  const m = {};
  ordForn.filter((o) => o.stato === "inviato").forEach((o) => {
    Object.entries(o.righe || {}).forEach(([id, r]) => { m[id] = (m[id] || 0) + scatoleMancanti(o, id) * (Number(r.p) || 1); });
  });
  return m;
}

// Limite della pedana: altezza totale max 180 cm. Scatole alte 11 cm, pedana (bancale) alta fino a 15 cm, 8 scatole per strato.
// 15 strati x 11 cm + 15 cm = 180 cm -> 15 x 8 = 120 scatole al massimo.
const ALTEZZA_MAX_CM = 180, ALTEZZA_SCATOLA_CM = 11, ALTEZZA_PEDANA_CM = 15, SCATOLE_PER_STRATO = 8;
const MAX_STRATI = Math.floor((ALTEZZA_MAX_CM - ALTEZZA_PEDANA_CM) / ALTEZZA_SCATOLA_CM);
const MAX_SCATOLE_ORDINE = MAX_STRATI * SCATOLE_PER_STRATO;
function altezzaPedana(scatole) {
  return scatole > 0 ? ALTEZZA_PEDANA_CM + Math.ceil(scatole / SCATOLE_PER_STRATO) * ALTEZZA_SCATOLA_CM : 0;
}

function statoArticolo(a, prenotati, inArrivo) {
  const q = Number(a.quantita) || 0;
  const disp = q - (prenotati || 0);
  const min = a.scortaMinima == null || a.scortaMinima === "" ? null : Number(a.scortaMinima);
  return {
    disponibili: disp,
    esaurito: disp <= 0,
    sotto: min !== null && disp <= min,
    // da riordinare: anche contando quanto è già in arrivo resta sotto la scorta minima
    daRiordinare: min !== null && disp + (inArrivo || 0) <= min
  };
}

// Scatole consigliate: abbastanza per superare la scorta minima (o per arrivare a "riordina fino a")
function scatoleSuggerite(a, prenotati, inArrivo) {
  const min = Number(a.scortaMinima) || 0;
  const disp = (Number(a.quantita) || 0) - (prenotati || 0) + (inArrivo || 0);
  let target = a.scortaObiettivo == null || a.scortaObiettivo === "" ? min + 1 : Number(a.scortaObiettivo);
  if (target < min + 1) target = min + 1;
  return Math.max(1, Math.ceil((target - disp) / perScatola(a)));
}

function ascolta(coll, orderField, cb) {
  return db.collection(coll).orderBy(orderField).onSnapshot(
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })), null),
    (err) => cb([], err)
  );
}

// ---- Prodotti ----
async function salvaArticolo(id, dati) {
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  const base = { ...dati, aggiornatoIl: ts, aggiornatoDa: currentUser.uid };
  if (id) await db.collection("articoli").doc(id).update(base);
  else { base.creatoIl = ts; await db.collection("articoli").add(base); }
}
async function eliminaArticolo(id) { await db.collection("articoli").doc(id).delete(); }

async function importaArticoli(lista) {
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  for (let i = 0; i < lista.length; i += 400) {
    const batch = db.batch();
    lista.slice(i, i + 400).forEach((a) => {
      batch.set(db.collection("articoli").doc(), { ...a, creatoIl: ts, aggiornatoIl: ts, aggiornatoDa: currentUser.uid });
    });
    await batch.commit();
  }
}

// ---- Ordini clienti ----
async function salvaOrdine(id, dati) {
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  const base = { ...dati, aggiornatoIl: ts, aggiornatoDa: currentUser.uid };
  if (id) await db.collection("ordini").doc(id).update(base);
  else { base.creatoIl = ts; base.stato = "prenotato"; await db.collection("ordini").add(base); }
}
async function eliminaOrdine(id) { await db.collection("ordini").doc(id).delete(); }

// Ritiro: scala la giacenza. Annulla ritiro: la rimette. I prodotti eliminati vengono saltati.
async function cambiaStatoOrdine(ordine, nuovoStato, esistenti) {
  const inc = firebase.firestore.FieldValue.increment;
  const segno = nuovoStato === "ritirato" ? -1 : 1;
  const batch = db.batch();
  batch.update(db.collection("ordini").doc(ordine.id), {
    stato: nuovoStato,
    ritiratoIl: nuovoStato === "ritirato" ? firebase.firestore.FieldValue.serverTimestamp() : null,
    aggiornatoDa: currentUser.uid
  });
  Object.entries(ordine.righe || {}).forEach(([artId, q]) => {
    if (Number(q) > 0 && esistenti.has(artId)) batch.update(db.collection("articoli").doc(artId), { quantita: inc(segno * Number(q)) });
  });
  await batch.commit();
}

// ---- Vendite al dettaglio ----
async function registraVendita(data, righe, note) {
  const FV = firebase.firestore.FieldValue;
  const batch = db.batch();
  batch.set(db.collection("vendite").doc(), { data, righe, note: note || "", creatoIl: FV.serverTimestamp(), creatoDa: currentUser.uid });
  Object.entries(righe).forEach(([artId, q]) => {
    batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(-Number(q)) });
  });
  await batch.commit();
}
async function annullaVendita(v, esistenti) {
  const FV = firebase.firestore.FieldValue;
  const batch = db.batch();
  batch.delete(db.collection("vendite").doc(v.id));
  Object.entries(v.righe || {}).forEach(([artId, q]) => {
    if (esistenti.has(artId)) batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(Number(q)) });
  });
  await batch.commit();
}

// ---- Ordini a Monoart ----
// righe: { artId: { s: scatole, p: pezzi per scatola, n: nome, c: codice } }
// giaInOrdine: scatole già ordinate e non ancora arrivate. Il limite vale sul totale (una pedana).
async function creaOrdineForn(data, righe, note, giaInOrdine) {
  const tot = Object.values(righe).reduce((t, r) => t + (Number(r.s) || 0), 0) + (Number(giaInOrdine) || 0);
  if (tot > MAX_SCATOLE_ORDINE) throw new Error("Il limite è " + MAX_SCATOLE_ORDINE + " scatole (pedana alta max " + ALTEZZA_MAX_CM + " cm): con questo ordine arrivi a " + tot + ".");
  const FV = firebase.firestore.FieldValue;
  const ref = await db.collection("ordiniforn").add({
    data, righe, note: note || "", stato: "inviato", creatoIl: FV.serverTimestamp(), creatoDa: currentUser.uid
  });
  return ref.id;
}

// ricevuteOra: { artId: scatole arrivate adesso }. Carica in magazzino scatole x pezzi per scatola.
// Se manca ancora merce l'ordine resta aperto con le scatole mancanti; si chiude da solo quando è arrivato tutto.
async function confermaArrivo(of, ricevuteOra, esistenti) {
  const FV = firebase.firestore.FieldValue;
  const nuove = Object.assign({}, of.ricevute || {});
  Object.entries(ricevuteOra).forEach(([id, s]) => { nuove[id] = (Number(nuove[id]) || 0) + (Number(s) || 0); });
  const completo = Object.keys(of.righe || {}).every((id) => (Number(nuove[id]) || 0) >= (Number(of.righe[id].s) || 0));
  const batch = db.batch();
  batch.update(db.collection("ordiniforn").doc(of.id), { ricevute: nuove, stato: completo ? "arrivato" : "inviato", arrivatoIl: completo ? FV.serverTimestamp() : null });
  Object.entries(ricevuteOra).forEach(([artId, s]) => {
    const r = of.righe[artId];
    const pezzi = (Number(s) || 0) * (r ? Number(r.p) || 1 : 1);
    if (pezzi > 0 && esistenti.has(artId)) batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(pezzi) });
  });
  await batch.commit();
  return completo;
}
// Chiude un ordine con arrivo parziale: la merce mancante non arriverà più
async function chiudiOrdineForn(of) {
  const FV = firebase.firestore.FieldValue;
  await db.collection("ordiniforn").doc(of.id).update({ stato: "arrivato", chiusoParziale: true, arrivatoIl: FV.serverTimestamp() });
}
async function annullaArrivo(of, esistenti) {
  const FV = firebase.firestore.FieldValue;
  const batch = db.batch();
  batch.update(db.collection("ordiniforn").doc(of.id), { stato: "inviato", ricevute: null, arrivatoIl: null, chiusoParziale: null });
  Object.entries(of.ricevute || {}).forEach(([artId, s]) => {
    const r = of.righe[artId];
    const pezzi = (Number(s) || 0) * (r ? Number(r.p) || 1 : 1);
    if (pezzi > 0 && esistenti.has(artId)) batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(-pezzi) });
  });
  await batch.commit();
}
// Modifica di un ordine non ancora arrivato. altreScatole: scatole degli altri ordini in attesa.
async function modificaOrdineForn(id, righe, note, altreScatole) {
  const ref = db.collection("ordiniforn").doc(id);
  const d = await ref.get();
  if (!d.exists || d.data().stato !== "inviato") throw new Error("L'ordine non è più modificabile (già arrivato o eliminato).");
  const ric = d.data().ricevute || {};
  let tot = Number(altreScatole) || 0;
  Object.entries(ric).forEach(([aid, s]) => {
    if ((Number(s) || 0) > 0 && (!righe[aid] || Number(righe[aid].s) < Number(s))) throw new Error("Hai già ricevuto " + s + " scatole di «" + ((d.data().righe[aid] || {}).n || "un prodotto") + "»: non puoi ordinarne meno.");
  });
  Object.entries(righe).forEach(([aid, r]) => { tot += Math.max(0, (Number(r.s) || 0) - (Number(ric[aid]) || 0)); });
  if (tot > MAX_SCATOLE_ORDINE) throw new Error("Il limite è " + MAX_SCATOLE_ORDINE + " scatole (pedana alta max " + ALTEZZA_MAX_CM + " cm): con questa modifica arrivi a " + tot + ".");
  await ref.update({ righe, note: note || "" });
}
async function eliminaOrdineForn(id) { await db.collection("ordiniforn").doc(id).delete(); }
