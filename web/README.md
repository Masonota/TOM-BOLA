# TOM-BOLA Web

Applicazione web separata dall'app desktop TOM-BOLA.

## Stack

- React
- TypeScript
- Vite
- Supabase: PostgreSQL, autenticazione email con link magico e Realtime

## Configurazione backend

1. Crea un progetto Supabase dedicato a TOM-BOLA Web.
2. In Authentication > Providers abilita l'accesso **Email** e configura l'invio dei link di accesso. L'accesso anonimo non è più usato.
3. In Authentication > URL Configuration aggiungi gli URL locali e quelli del futuro ambiente di test tra i redirect consentiti.
4. Applica in ordine le migrazioni `0001_game_lobby.sql`, `0002_email_registration.sql` e `0003_multiplayer_draws.sql`, `0004_persistent_scheduler.sql` e `0005_voluntary_game_exit.sql`, `0006_presence_and_conductor.sql` e `0007_printed_card_bank.sql` con Supabase CLI (`supabase link` e `supabase db push`), oppure esegui i file SQL nell'editor Supabase nello stesso ordine.
5. Verifica che le tabelle `games` e `game_events` siano incluse nella publication `supabase_realtime`.
6. Copia `.env.example` in `.env.local` e inserisci Project URL e publishable/anon key. Non inserire mai la `service_role` key nel frontend.

## Avvio locale

Dalla cartella `web/`:

```bash
npm install
npm run dev
```

## Cosa è implementato in questa fondazione

- Registrazione obbligatoria tramite email e link di verifica, senza password.
- Presa visione dell'informativa privacy e accettazione delle condizioni registrate separatamente con timestamp; il testo legale definitivo deve essere pubblicato prima del rilascio.
- Consenso newsletter separato e facoltativo, con timestamp distinto.
- Gestione della preferenza newsletter dall’area account: iscrizione e revoca aggiornano il profilo e il timestamp del consenso.
- Lobby pubblica che mostra i giocatori presenti su quattro e quanti ne mancano per avviare la partita.
- Stato del conto alla rovescia leggibile con tempo residuo, aggiornato automaticamente.
- Aggiornamento lobby tramite Supabase Realtime e refresh di sicurezza.
- Ingresso atomico in una partita multipla: il server riutilizza la prima partita disponibile o ne crea una nuova.
- Limite di tre partite collettive contemporanee, applicato lato database; le partite individuali non consumano slot della lobby.
- Avvio del conto alla rovescia di 180 secondi al quarto partecipante.
- Transizione a partita attiva basata sull'orologio del database.
- Creazione della partita singola.
- Generazione lato database di una cartella standard 3x9 con 15 numeri.
- Schermata di gioco con cartella personale e tabellone da 90 numeri.
- Estrazione collettiva atomica lato database: ogni numero viene estratto una sola volta e la sequenza è condivisa.
- Sincronizzazione in tempo reale di estrazioni e stato della partita.
- Rilevamento lato database di ambo, terno, quaterna, cinquina e tombola per tutte le cartelle.
- Annuncio in tempo reale delle combinazioni vincenti e chiusura della partita alla tombola.
- Archivio delle estrazioni e degli eventi di partita in `game_events`.
- Presenza multiplayer: heartbeat ogni 25 secondi, timeout per sessioni inattive e rimozione dei giocatori non più collegati nelle lobby in attesa; le partite già avviate conservano cartella e partecipante per consentire il rientro.
- Ruolo del conduttore: assegnato al primo partecipante, trasferito se si disconnette; solo il conduttore può estrarre e avviare o fermare l’estrazione automatica.
- Una cartella per giocatore nella versione attuale.
- Uscita volontaria dalla lobby: elimina il partecipante e la sua cartella dalle partite non ancora iniziate, aggiorna il conteggio e annulla il conto alla rovescia se i giocatori scendono sotto quattro. Nelle partite già avviate conserva la partecipazione e la cartella per consentire il rientro.
- Invito alla donazione TOM a comparsa casuale, con frequenza limitata e indipendente per ogni giocatore.

## Verifica manuale multiplayer

Per verificare una partita completa servono quattro account email distinti (la lobby avvia il conto alla rovescia al quarto partecipante) e quattro sessioni browser separate.

1. Accedi con i quattro account e scegli **Gioca in compagnia**.
2. Verifica che tutti ricevano una cartella e vedano il medesimo stato della partita.
3. Al quarto ingresso deve partire il conto alla rovescia di 180 secondi.
4. All'avvio, solo il conduttore deve poter estrarre. Gli altri partecipanti vedono i numeri condivisi in tempo reale.
5. Continua le estrazioni e verifica l'aggiornamento delle cartelle e degli annunci delle combinazioni.
6. Avvia e ferma l'estrazione automatica dal browser del conduttore; gli altri non devono poter modificare il controllo.
7. Chiudi il browser del conduttore: dopo circa 90–150 secondi il ruolo deve passare a un partecipante ancora collegato. Il nuovo conduttore può riavviare l'estrazione automatica.
8. Chiudi un partecipante durante il countdown: dopo circa 120–180 secondi deve essere rimosso e, se restano meno di quattro giocatori, il countdown deve annullarsi.
9. Riapri la partita da un account già presente: deve ritrovare la stessa cartella e la sequenza estratta.
10. Alla tombola, tutte le sessioni devono mostrare la partita terminata.

La build automatica verifica TypeScript e compilazione Vite; non sostituisce questa prova con account e connessioni reali a Supabase.

## Da completare

- Test runtime con quattro account email distinti e almeno due tipi di dispositivo.
- Verifica pratica di disconnessione, timeout, rientro e trasferimento del conduttore.
- Verifica pratica dell'estrazione automatica e della sincronizzazione su tutte le sessioni.
- Test di carico e verifica che le cartelle non si ripetano all'interno della stessa partita.
- Flusso di cancellazione account e cancellazione dei dati personali associati.
- Pubblicazione dell'informativa privacy e delle condizioni definitive, con URL e versione registrati.
- Configurazione dell'ambiente di produzione, collegamento al sito TOM e verifica finale prima dell'apertura al pubblico.

## Test di integrità delle cartelle

Dopo aver applicato le migrazioni, eseguire in Supabase SQL Editor il file `supabase/tests/card_generation.sql`. Il test genera 500 cartelle e verifica struttura 3×9, 15 numeri, cinque numeri per riga, ordinamento, intervalli per colonna e assenza di duplicati nella stessa cartella.

## Presenza e conduzione

Le migrazioni 0006 e 0007 aggiungono heartbeat, pulizia schedulata e il mazzo delle 100 cartelle stampate. I giocatori inattivi da oltre 120 secondi vengono rimossi dalle lobby in attesa; nelle partite avviate restano associati alla cartella ma risultano disconnessi. Il conduttore è il primo partecipante collegato. L’estrazione automatica viene eseguita dalla sessione browser del conduttore a intervalli di 8 secondi; se il conduttore si disconnette, il sistema trasferisce il ruolo e interrompe l’automatismo fino a un nuovo avvio.


## Cartelle stampate

La migrazione `0007_printed_card_bank.sql` importa nel database le 100 cartelle del PDF `TOM-bola_100_nuove_cartelle_FRONTE_CMYK(1).pdf`. La verifica del mazzo è documentata in `docs/card-bank-validation.md`. La numerazione e i 15 numeri di ogni cartella sono stati ricavati dalle 100 pagine del PDF. Ogni partecipante riceve una cartella del mazzo; la stessa cartella non viene assegnata due volte nella stessa partita, ma può essere riutilizzata in partite successive. Il mazzo è condiviso tra modalità individuale e collettiva.


## Documenti legali

L'inventario dei dati tecnici e delle informazioni ancora da determinare prima di scrivere l'informativa e le condizioni è in `docs/legal-data-inventory.md`. È un documento preparatorio, non pubblicabile come informativa.

## Pubblicazione statica

La build Vite usa percorsi relativi (`base: "./"`) e può essere caricata anche in una sottocartella del sito. I link magici di accesso tornano allo stesso percorso da cui è stata richiesta la registrazione. Prima della pubblicazione va aggiunto l'URL definitivo alla allowlist dei redirect di Supabase. Non caricare mai la chiave `service_role` nel sito: usare solo la chiave pubblica.
