# Faniart

Gestionale di Faniart: ordini clienti, vendite al dettaglio, magazzino, ordini al fornitore Monoart, consegne, clienti, operatori e registro.
Struttura identica a MonoArt; la differenza è che Faniart non produce: compra da Monoart.

## Schede e ruoli
| Scheda | Chi la vede |
|---|---|
| Ordini clienti | admin, segreteria |
| Vendite al dettaglio | admin, segreteria |
| Magazzino | admin |
| Fornitore (ordini a Monoart) | admin (crea, modifica, elimina), magazzino (conferma gli arrivi) |
| Consegne | admin, autista |
| Clienti, Operatori, Registro | admin |

## I due magazzini
Ogni prodotto sta in **Monoporzioni** (-18 °C, catena del freddo) o in **Lievitati** (temperatura ambiente, corriere normale). Giacenze, scorte e stampe sono separate; Ordini, Vendite e Fornitore mostrano i prodotti divisi allo stesso modo.
Il magazzino si sceglie nella scheda del prodotto, o per più prodotti insieme con **Sposta prodotti nell'altro magazzino**. Un prodotto senza il campo `tipo` conta come monoporzione.

Un ordine **con corriere** che contiene entrambi viene salvato come due spedizioni collegate (stesso campo `gruppo`): ognuna ha il suo corriere, i suoi pallet, i suoi cartelli e si segna spedita da sola. Con l'autista o con il ritiro l'ordine resta uno.

## Schede prodotto, cliente e operatore
Si aprono in sola lettura, per non cambiare niente per sbaglio. Il tasto **Modifica** (solo admin) sblocca i campi e mostra anche il tasto per eliminare; **Annulla** scarta le modifiche.

## Firebase
Progetto "Gestionale Faniart" (`gestionale-faniart`). Le regole sono in `firestore.rules`: vanno incollate in Firebase > Firestore > Regole > Pubblica.

## Consegne
Serve una chiave API di Google Maps: si scrive dentro l'app (Consegne > Impostazioni del giro), mai nei file su GitHub.

## Pallet
Massimo 180 cm con la pedana (15 cm), poi un altro pallet. Le misure sono in `PALLET` e `SCATOLE`, in `js/dati.js`.
- Monoporzioni: scatole 40×30×11 cm, 8 per strato, 120 per pallet.
- Lievitati: scatole 24×24×17 cm in scatoloni 120×80 alti 80 cm, 48 per scatolone, al massimo 2 scatoloni per pedana.

L'ordine a Monoart resta uno solo, con prodotti e pallet divisi per magazzino, contando anche le scatole ancora in arrivo. Se serve più di un pallet l'app avvisa, ma non blocca.

## Copia di sicurezza
Registro > Scarica una copia dei dati (solo admin).

## Pulizia del registro
Registro > Elimina le righe più vecchie di 12 mesi (solo admin). L'app scarica prima la copia dei dati, poi chiede conferma.
Funziona solo dopo aver pubblicato le regole aggiornate di `firestore.rules`, che proteggono comunque le righe degli ultimi 12 mesi.
