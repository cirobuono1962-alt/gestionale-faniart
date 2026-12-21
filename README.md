# 🍰 Monoporzioni

Ordini clienti, vendite al banco, magazzino e riordino a Monoart (con PDF).

## Installazione
Stessi passi di Faniart, con un progetto Firebase NUOVO:
1. Firebase: nuovo progetto, Authentication (Email/Password), Firestore (modalità produzione).
2. Regole: incolla `firestore.rules` nella scheda Regole e Pubblica.
3. Registra l'app web e compila `js/firebase-config.js`.
4. Crea l'utente in Authentication e il documento in `utenti/<UID>` con `nome` e `ruolo` = `admin`.
5. Nuovo repository GitHub, carica i file, attiva Pages, autorizza il dominio `.github.io` in Authentication.

## Creare i 50 prodotti
Magazzino → **Importa elenco**. Una riga per prodotto:
`nome; pezzi per scatola; scorta minima; giacenza; codice`
(da Excel basta copiare le colonne e incollare). Le foto si aggiungono dopo, aprendo ogni prodotto.

## Riordino a Monoart
- Un prodotto va riordinato quando disponibili + in arrivo <= scorta minima.
- Le scatole suggerite bastano per superare la scorta minima (o per arrivare a "Riordina fino a", se lo imposti).
- **Crea ordine e PDF** salva l'ordine (stato "In arrivo") e crea il PDF da inviare.
- Quando arriva la merce: apri l'ordine, correggi le scatole ricevute se serve e tocca **Conferma arrivo**. La giacenza sale di scatole x pezzi per scatola.
