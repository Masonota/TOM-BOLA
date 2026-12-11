# TOM-BOLA Web

Applicazione web separata dall'app desktop TOM-BOLA.

## Stack

- React
- TypeScript
- Vite
- Supabase (database, funzioni server e realtime)

## Avvio locale

1. Installa Node.js LTS.
2. Da questa cartella esegui `npm install`.
3. Copia `.env.example` in `.env.local`.
4. Inserisci URL e chiave anonima del progetto Supabase quando il backend sarà configurato.
5. Esegui `npm run dev`.

## Stato

Questa è la fondazione del client. La lobby e il motore di gioco non sono ancora collegati a un backend: non vengono mostrate partite simulate e non è ancora possibile giocare. Le decisioni funzionali e l'architettura sono in `../docs/WEB-ARCHITECTURE.md`.

## Principi

- Nessun codice partita obbligatorio: i giocatori scelgono una partita dalla lobby pubblica.
- Nessun conduttore umano.
- Le estrazioni e la verifica delle vincite devono essere autoritative lato server.
- Il sito TOM verrà integrato solo dopo i test.
