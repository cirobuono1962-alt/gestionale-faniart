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

## Firebase
Progetto "Gestionale Faniart" (`gestionale-faniart`). Le regole sono in `firestore.rules`: vanno incollate in Firebase > Firestore > Regole > Pubblica.

## Consegne
Serve una chiave API di Google Maps: si scrive dentro l'app (Consegne > Impostazioni del giro), mai nei file su GitHub.

## Limite ordine a Monoart
120 scatole sul totale di tutti gli ordini ancora in arrivo (pedana alta max 180 cm, scatole da 11 cm, 8 per strato, pedana 15 cm).

## Copia di sicurezza
Registro > Scarica una copia dei dati (solo admin).

## Pulizia del registro
Registro > Elimina le righe più vecchie di 12 mesi (solo admin). L'app scarica prima la copia dei dati, poi chiede conferma.
Funziona solo dopo aver pubblicato le regole aggiornate di `firestore.rules`, che proteggono comunque le righe degli ultimi 12 mesi.
