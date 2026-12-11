# Verifica delle 100 cartelle TOM-BOLA

## Fonte utilizzata

`TOM-bola_100_nuove_cartelle_FRONTE_CMYK(1).pdf`, archivio caricato il 4 dicembre 2026. Il PDF contiene 100 pagine, numerate da CARTELLA 001 a CARTELLA 100.

L'app desktop HTML contiene il tabellone e la logica di estrazione, ma non contiene il mazzo delle cartelle. Le cartelle sono quindi state confrontate con il PDF di stampa, non con una funzione generatrice presente nell'HTML desktop.

## Esito dell'analisi

Verifica automatica del testo estratto da tutte le 100 pagine:

- 100 pagine e 100 numeri identificativi consecutivi (001–100).
- 15 numeri per cartella.
- 3 righe, ciascuna con 5 numeri.
- Nessun numero ripetuto nella stessa cartella.
- Nessuna cartella duplicata nel mazzo.
- Numeri ordinati da sinistra a destra in ogni riga.
- Tutte le 9 colonne sono rappresentate in ogni cartella.
- Ogni numero è collocato nella colonna corrispondente al proprio intervallo (1–9, 10–19, …, 80–90).

## Integrazione web

La migrazione `0007_printed_card_bank.sql` importa i numeri del PDF in `public.card_templates` e ricostruisce la griglia 3×9 con celle vuote. La numerazione della cartella stampata viene restituita dalle RPC e mostrata nella schermata di gioco.

Il sistema assegna una cartella per partecipante. Una cartella non può essere assegnata due volte nella stessa partita; può essere riutilizzata in una partita successiva.

Il test SQL `supabase/tests/card_generation.sql` verifica il mazzo importato dopo l'applicazione della migrazione 0007.

## Limiti della verifica

La verifica del PDF e della corrispondenza dei dati importati è stata eseguita sul file di stampa. Il test SQL deve ancora essere eseguito sul progetto Supabase reale; il test multiplayer con quattro account deve verificare l'assegnazione simultanea e la visualizzazione sui dispositivi.
