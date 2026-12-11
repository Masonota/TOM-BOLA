# TOM-BOLA Web

Applicazione web separata dall'app desktop TOM-BOLA.

## Stack

- React
- TypeScript
- Vite
- Supabase: PostgreSQL, autenticazione anonima e Realtime

## Configurazione backend

1. Crea un progetto Supabase dedicato a TOM-BOLA Web.
2. Nel pannello Supabase abilita **Anonymous Sign-Ins** in Authentication > Providers.
3. Applica la migrazione `supabase/migrations/0001_game_lobby.sql` con Supabase CLI (`supabase link` e `supabase db push`).
4. Verifica che la tabella `games` sia inclusa nella publication `supabase_realtime`.
5. Copia `.env.example` in `.env.local` e inserisci Project URL e publishable/anon key. Non inserire mai la `service_role` key nel frontend.

## Avvio locale

Dalla cartella `web/`:

```bash
npm install
npm run dev
```

## Cosa è implementato in questa fondazione

- Accesso senza registrazione tramite account Supabase anonimo.
- Lobby pubblica che legge le partite in attesa e nel conto alla rovescia.
- Aggiornamento lobby tramite Supabase Realtime e refresh di sicurezza.
- Ingresso atomico in una partita multipla: il server riutilizza la prima partita disponibile o ne crea una nuova.
- Limite di tre partite contemporanee, applicato lato database.
- Avvio del conto alla rovescia di 180 secondi al quarto partecipante.
- Transizione a partita attiva basata sull'orologio del database.
- Creazione della partita singola.
- Generazione lato database di una cartella standard 3x9 con 15 numeri.

## Da completare

- Schermata di gioco, tabellone ed estrazioni automatiche.
- Scheduler server persistente per avviare le partite anche se nessun browser resta collegato alla lobby.
- Gestione disconnessioni, abbandoni e liberazione degli slot.
- Verifica della generazione delle cartelle rispetto all'algoritmo dell'app desktop.
- Definizione del numero di cartelle per giocatore.
- Test multi-dispositivo e test di carico.

Il sito TOM non è ancora collegato: questa versione resta un ambiente di sviluppo separato.
