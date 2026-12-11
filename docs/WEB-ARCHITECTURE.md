# TOM-BOLA Web — Architettura iniziale

## Obiettivo

Realizzare una versione web multiplayer di TOM-BOLA, separata dall'applicazione desktop e dal materiale per la tombola fisica. Il gioco è gestito automaticamente dal sistema: non esiste un conduttore umano.

## Decisioni funzionali confermate

- Due modalità distinte: **partita singola** e **partita multipla**.
- La partita singola viene creata per il giocatore che sceglie questa modalità e può iniziare subito.
- Le partite multiple sono create automaticamente dal sistema e compaiono nella lobby pubblica quando sono disponibili.
- Una partita multipla diventa pronta al raggiungimento di 4 giocatori.
- Al quarto giocatore parte un conto alla rovescia di 180 secondi.
- Durante il conto alla rovescia possono entrare altri giocatori.
- Allo scadere dei 180 secondi la partita inizia automaticamente; da quel momento non accetta nuovi ingressi.
- Il sistema gestisce estrazioni, tabellone, sincronizzazione e verifica delle vincite.
- Ogni partecipante riceve una o più cartelle digitali personali.
- Sono ammesse al massimo 3 partite collettive contemporanee. Le partite individuali non consumano slot e non hanno un limite applicativo.

## Capacità della lobby

Il limite di 3 riguarda esclusivamente le partite collettive negli stati di attesa, conto alla rovescia o in corso. Le partite individuali sono escluse dal conteggio e non hanno un limite applicativo. Non viene fissato un limite massimo teorico di giocatori per partita; prima del rilascio andranno comunque eseguiti test di carico e definito un limite tecnico prudenziale.

## Registrazione e comunicazioni

- La registrazione è obbligatoria per entrambe le modalità.
- L'accesso avviene tramite email e link di verifica, senza password.
- Il giocatore sceglie un nome visualizzato (1–32 caratteri).
- La presa visione dell'informativa privacy e l'accettazione delle condizioni di partecipazione sono richieste e registrate separatamente con timestamp e versione del testo.
- Il consenso a ricevere la newsletter TOM è facoltativo, distinto dall'accettazione privacy e registrato separatamente con timestamp.
- Testo newsletter approvato: «Promettiamo di non disturbare. Ogni tanto potremmo scriverti per raccontarti cosa succede con TOM, condividere qualche aggiornamento e magari invitarti a darci una mano. Niente bombardamenti, niente spam: solo notizie che speriamo ti faccia piacere ricevere.»
- L'informativa e le condizioni definitive devono essere predisposte e pubblicate prima dell'apertura al pubblico; la versione attuale dell'interfaccia è ancora una bozza tecnica.

## Stack proposto

- **Frontend:** React + TypeScript + Vite.
- **Backend e database:** Supabase (PostgreSQL).
- **Aggiornamenti in tempo reale:** Supabase Realtime.
- **Operazioni atomiche e autoritative:** funzioni SQL/RPC e, dove opportuno, Supabase Edge Functions.
- **Distribuzione:** frontend web separato, integrabile in seguito nel sito TOM tramite una pagina dedicata o un incorporamento. Nessuna integrazione nel sito durante la fase di test.

La scelta di Supabase è una proposta tecnica: per attivare il backend reale servirà creare/configurare il progetto Supabase e inserire le chiavi pubbliche nell'ambiente di sviluppo. Le chiavi segrete resteranno esclusivamente lato server.

## Stati della partita

- `waiting`: partita multipla disponibile; da 0 a 3 partecipanti.
- `countdown`: raggiunti almeno 4 partecipanti; avvio pianificato a `starts_at`.
- `active`: estrazioni in corso; nuovi ingressi disabilitati.
- `finished`: estratti tutti i 90 numeri o partita conclusa secondo le regole.
- `cancelled`: partita annullata dal sistema per errore o assenza di partecipanti secondo una policy da definire.

La transizione da `waiting` a `countdown` deve essere atomica: due ingressi simultanei non devono avviare due timer. Il server salva un timestamp assoluto `starts_at`; i client mostrano il conto alla rovescia usando quel timestamp, senza affidarsi ai propri timer come fonte di verità.

## Modello dati iniziale

### games
- `id` UUID
- `mode` (`single` | `multi`)
- `status`
- `created_at`
- `starts_at` nullable
- `started_at` nullable
- `finished_at` nullable
- `current_draw_index`
- `drawn_numbers` (sequenza ordinata dei numeri estratti)

### players
- `id` UUID
- `game_id` UUID
- `display_name`
- `joined_at`
- `user_id` collegato all'account verificato in Supabase Auth
- `is_connected` / `last_seen_at` per presenza, se necessario

### cards
- `id` UUID
- `game_id` UUID
- `player_id` UUID
- `card_data` JSONB
- `created_at`

### game_events
- `id` UUID
- `game_id` UUID
- `event_type`
- `payload` JSONB
- `created_at`

Le cartelle devono essere generate e assegnate dal server, con vincoli per evitare duplicazioni non volute nella stessa partita. La struttura esatta delle cartelle deve essere allineata al formato già usato nella versione TOM-BOLA offline.

## Flusso di gioco

1. Il client carica la lobby e riceve in tempo reale gli aggiornamenti delle partite disponibili.
2. Il giocatore sceglie singola o multipla.
3. Per la modalità singola il server crea la partita e assegna le cartelle.
4. Per la modalità multipla il client entra in una partita `waiting`; se non esiste una partita disponibile e c'è uno slot libero, il server ne crea una.
5. Il server assegna le cartelle e registra il partecipante.
6. Al quarto partecipante, una transazione imposta `status=countdown` e `starts_at=now()+180 seconds`.
7. Durante il conto alla rovescia sono ammessi altri ingressi.
8. Una funzione server-side avvia la partita quando `starts_at` è trascorso.
9. Il server estrae i numeri, registra la sequenza e pubblica gli eventi; i client aggiornano tabellone e cartelle.
10. Il server verifica le combinazioni vincenti e chiude la partita secondo le regole.

## Regole di sicurezza e correttezza

- Il browser non decide né invia il numero estratto.
- Il browser non può modificare lo stato della partita, la sequenza delle estrazioni o le cartelle assegnate.
- Le operazioni di ingresso, creazione, estrazione e verifica vincite sono validate lato server.
- Le policy RLS impediscono a un partecipante di modificare dati appartenenti ad altri.
- Gli eventi Realtime notificano i cambiamenti, ma il database resta la fonte autorevole.
- Non si inseriscono chiavi Supabase `service_role` nel frontend.

## Fasi di lavoro

1. **Fondazione:** repository separato in `/web`, struttura frontend e documentazione.
2. **Lobby:** elenco partite, creazione automatica e limite di 3 slot.
3. **Registrazione, ingresso e cartelle:** verifica email, accettazione informativa/condizioni, scelta nome, consenso newsletter facoltativo e assegnazione cartelle personali.
4. **Motore server:** timer, estrazioni automatiche e stato autoritativo.
5. **Realtime:** sincronizzazione tabellone/cartelle e gestione disconnessioni.
6. **Vincite e test:** verifica combinazioni, test multi-dispositivo e test di carico.
7. **Pubblicazione:** solo dopo i test, integrazione nel sito TOM.

## Questioni da chiudere prima del rilascio

- Quante cartelle può avere ogni partecipante e come vengono selezionate.
- Testo definitivo dell'informativa privacy e delle condizioni di partecipazione, da pubblicare prima del rilascio.
- Flusso di revoca del consenso newsletter, esportazione e cancellazione dei dati/account.
- Durata e intervallo delle estrazioni automatiche.
- Cosa accade se un giocatore si disconnette.
- Quando liberare uno slot dopo una partita terminata o abbandonata.
- Regole esatte di assegnazione delle vincite in caso di più cartelle vincenti nello stesso turno.
- Limite tecnico di partecipanti per partita dopo i test di carico.


## Stato implementazione backend (fondazione)

La migrazione `web/supabase/migrations/0001_game_lobby.sql` introduce le tabelle `games`, `players`, `cards` e `game_events`, con RLS attiva e scritture client disabilitate. Le operazioni di ingresso e creazione sono funzioni RPC `SECURITY DEFINER` e usano un lock transazionale per applicare il limite degli slot senza race condition.

La migrazione `0002_email_registration.sql` aggiunge `player_profiles`, con accettazione privacy/condizioni e consenso newsletter separato. Le RPC verificano che il profilo sia stato creato prima di consentire l'ingresso. Il limite di tre slot è applicato soltanto alle partite collettive; la creazione delle partite individuali non verifica né consuma questi slot.

Sono presenti:
- `join_multi_game(display_name)`: riutilizza una partita multipla in attesa/conto alla rovescia oppure ne crea una se uno slot è libero; registra il giocatore e assegna una cartella.
- `create_single_game(display_name)`: crea una partita individuale e assegna una cartella.
- `start_due_games()`: usa l'orologio PostgreSQL per avviare le partite il cui conto alla rovescia è scaduto.
- `generate_tombola_card()`: genera una cartella 3x9 con 15 numeri.

Il client usa Supabase Auth via email OTP/link magico. Dopo la verifica dell'indirizzo, salva il profilo e le preferenze di consenso. La lobby si aggiorna con Realtime e richiama periodicamente `start_due_games()`; per un funzionamento indipendente dai browser va aggiunto un cron server-side. Il numero di cartelle è provvisoriamente una per giocatore e resta da confermare. La generazione va confrontata con quella dell'app desktop prima di considerarla definitiva.

Questa migrazione e il client non sono ancora stati eseguiti contro un progetto Supabase reale: la configurazione del progetto e le verifiche runtime restano da fare.
