# TOM-BOLA Web — inventario dati per informativa privacy

Documento preparatorio ricavato dal codice frontend e dalle migrazioni Supabase. **Non è un'informativa privacy e non va pubblicato come testo legale.**

## Dati trattati dal software

| Dato | Dove compare | Finalità tecnica |
|---|---|---|
| Indirizzo email | Supabase Auth | Registrazione, conferma indirizzo e accesso tramite link magico |
| ID utente | Supabase Auth e tabelle collegate | Collegare profilo, partecipazione e cartella allo stesso account |
| Nome visualizzato | `player_profiles`, `players`, eventi | Identificare il partecipante durante la partita |
| Presa visione privacy | `player_profiles.privacy_notice_acknowledged_at` | Registrare data e ora della presa visione |
| Accettazione condizioni e versione | `terms_accepted_at`, `terms_version` | Registrare accettazione e versione delle condizioni |
| Consenso newsletter | `newsletter_opt_in`, `newsletter_consent_at` | Registrare iscrizione facoltativa e revoca |
| Presenza alla partita | `players.joined_at`, `last_seen_at`, `is_connected` | Gestire accessi, timeout e rientro |
| Cartella assegnata | `cards.card_data`, `template_number` | Assegnare e mostrare la cartella |
| Dati della partita | `games` | Conservare stato, orari e numeri estratti |
| Eventi e premi | `game_events` | Sincronizzare estrazioni, combinazioni e fine partita |

Il codice applicativo non richiede password: usa l'autenticazione email con link magico di Supabase.

## Informazioni da determinare prima della pubblicazione

1. **Titolare del trattamento:** denominazione legale completa, sede, codice fiscale/partita IVA e contatto privacy. Non dedurre il titolare dal fatto che TOM sia un progetto promosso da più organizzazioni.
2. **Responsabili e fornitori:** confermare il soggetto che gestisce il progetto web, il fornitore hosting della web app, Supabase e ogni eventuale servizio di invio email, newsletter, analytics o protezione anti-abuso.
3. **Luogo del trattamento e trasferimenti:** regione del progetto Supabase, impostazioni di conservazione, sub-responsabili e trasferimenti extra SEE eventualmente applicabili.
4. **Tempi di conservazione:** account inattivi, profili, eventi di gioco, log tecnici e prova dei consensi.
5. **Newsletter:** chi invia le comunicazioni, quale piattaforma usa, come si gestiscono disiscrizione e cancellazione dei dati.
6. **Diritti e contatti:** canale per esercitare i diritti, eventuale DPO e modalità di reclamo.
7. **Minori:** età minima ammessa e regole per eventuale partecipazione di minorenni.
8. **Cookie e tecnologie:** verificare la build pubblicata e il sito che la ospiterà per stabilire se siano presenti cookie, analytics, embed o strumenti di terze parti.
9. **Condizioni di partecipazione:** soggetto organizzatore, regole del gioco, ruolo del conduttore, limiti di responsabilità, condotta e gestione di contestazioni.
10. **Cancellazione account:** il flusso di cancellazione account e dei dati associati non è ancora implementato nel codice.

## Stato

- Il frontend registra presa visione privacy e accettazione delle condizioni con versione.
- Il consenso newsletter è separato e revocabile dall'area account.
- La versione mostrata in registrazione è ancora marcata nel codice come `draft-1`.
- Non sono ancora disponibili nel repository gli estremi del titolare, i testi approvati, i tempi di conservazione e gli URL definitivi.
- La pubblicazione deve attendere la verifica e l'approvazione dei contenuti da parte del titolare/consulente privacy.
