import { useCallback, useEffect, useState } from "react";
import { backendConfigured, supabase } from "./lib/supabase";

type Mode = "single" | "multi";
type LobbyGame = {
  id: string;
  status: "waiting" | "countdown";
  player_count: number;
  created_at: string;
  starts_at: string | null;
};

export default function App() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [games, setGames] = useState<LobbyGame[]>([]);
  const [loadingLobby, setLoadingLobby] = useState(false);
  const [joining, setJoining] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [joinedGame, setJoinedGame] = useState<{ id: string; status: string } | null>(null);

  const loadLobby = useCallback(async () => {
    if (!supabase) return;
    setLoadingLobby(true);
    const { error: startError } = await supabase.rpc("start_due_games");
    if (startError) setError(startError.message);
    const { data, error: lobbyError } = await supabase
      .from("games")
      .select("id,status,player_count,created_at,starts_at")
      .eq("mode", "multi")
      .in("status", ["waiting", "countdown"])
      .order("created_at", { ascending: true });
    if (lobbyError) setError(lobbyError.message);
    else setGames((data ?? []) as LobbyGame[]);
    setLoadingLobby(false);
  }, []);

  useEffect(() => {
    if (mode !== "multi" || !supabase) return;
    void loadLobby();
    const channel = supabase
      .channel("tom-bola-public-lobby")
      .on("postgres_changes", { event: "*", schema: "public", table: "games" }, () => {
        void loadLobby();
      })
      .subscribe();
    const refresh = window.setInterval(() => void loadLobby(), 4000);
    return () => {
      window.clearInterval(refresh);
      void supabase?.removeChannel(channel);
    };
  }, [mode, loadLobby]);

  const enterGame = async () => {
    if (!supabase) {
      setError("Backend non configurato. Collega prima il progetto Supabase.");
      return;
    }
    setJoining(true);
    setError("");
    setMessage("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        const { error: authError } = await supabase.auth.signInAnonymously();
        if (authError) throw authError;
      }
      const rpcName = mode === "single" ? "create_single_game" : "join_multi_game";
      const { data, error: joinError } = await supabase.rpc(rpcName, {
        p_display_name: displayName.trim() || "Giocatore",
      });
      if (joinError) throw joinError;
      const result = data as { game?: { id: string; status: string }; reused_session?: boolean };
      if (!result?.game) throw new Error("Risposta del server non valida.");
      setJoinedGame(result.game);
      setMessage(
        mode === "single"
          ? "Partita individuale creata. La cartella è stata assegnata."
          : result.reused_session
            ? "Sei già presente in questa partita."
            : "Sei entrato in partita. La cartella è stata assegnata."
      );
      await loadLobby();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Non è stato possibile entrare in partita.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="TOM-BOLA Web">
          <span className="brand-mark">TOM</span>
          <span className="brand-name">BOLA <small>WEB</small></span>
        </a>
        <span className="top-note">La tombola online di TOM</span>
      </header>

      <section className="intro">
        <p className="eyebrow">TUTTI GLI OCCHI SUL MEDITERRANEO</p>
        <h1>La tombola, <span>insieme.</span></h1>
        <p className="lead">Scegli come giocare. Le estrazioni le gestisce TOM-BOLA.</p>
      </section>

      <section className="mode-grid" aria-label="Scegli la modalità di gioco">
        <button className={`mode-card ${mode === "single" ? "selected" : ""}`} onClick={() => { setMode("single"); setJoinedGame(null); setError(""); setMessage(""); }} type="button">
          <span className="mode-index">01</span>
          <span className="mode-title">Gioca da solo</span>
          <span className="mode-copy">Una partita individuale, con avvio immediato.</span>
          <span className="mode-action">Scegli questa modalità <b>→</b></span>
        </button>
        <button className={`mode-card ${mode === "multi" ? "selected" : ""}`} onClick={() => { setMode("multi"); setJoinedGame(null); setError(""); setMessage(""); }} type="button">
          <span className="mode-index">02</span>
          <span className="mode-title">Gioca in compagnia</span>
          <span className="mode-copy">Entra in una partita pubblica. Si parte da 4 giocatori.</span>
          <span className="mode-action">Vedi le partite <b>→</b></span>
        </button>
      </section>

      {mode && (
        <section className="selection-panel lobby-panel" aria-live="polite">
          <div className="lobby-heading">
            <p className="eyebrow">{mode === "single" ? "PARTITA INDIVIDUALE" : "LOBBY PUBBLICA"}</p>
            <h2>{mode === "single" ? "Gioca da solo" : "Partite disponibili"}</h2>
            <p>
              {mode === "single"
                ? "Il sistema crea una partita personale e assegna la tua cartella."
                : "Scegli di entrare: il sistema ti assegna alla prima partita disponibile, oppure ne crea una nuova se c'è uno slot libero."}
            </p>
          </div>

          {mode === "multi" && (
            <div className="lobby-list">
              {loadingLobby && <p className="muted">Aggiornamento lobby…</p>}
              {!loadingLobby && games.length === 0 && <p className="muted">Nessuna partita in attesa. Puoi crearne una entrando.</p>}
              {games.map((game) => (
                <div className="lobby-game" key={game.id}>
                  <span className={`game-state ${game.status}`}>{game.status === "countdown" ? "In partenza" : "In attesa"}</span>
                  <strong>{game.player_count} {game.player_count === 1 ? "giocatore" : "giocatori"}</strong>
                  {game.status === "countdown" && game.starts_at && (
                    <span className="muted">Avvio programmato: {new Date(game.starts_at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</span>
                  )}
                </div>
              ))}
              <p className="muted small-note">Massimo 3 partite contemporanee. Una partita collettiva parte al quarto giocatore, con 3 minuti di attesa.</p>
            </div>
          )}

          <label className="name-field">
            <span>Nome da mostrare in partita</span>
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={32} placeholder="Giocatore" />
          </label>
          <button className="primary-action" type="button" onClick={() => void enterGame()} disabled={joining || !backendConfigured}>
            {joining ? "Connessione…" : mode === "single" ? "Crea la partita" : "Entra in una partita"}
          </button>

          {!backendConfigured && <p className="backend-note">Backend non ancora configurato: inserire URL e chiave pubblica Supabase nell'ambiente web.</p>}
          {message && <p className="success-note">{message}{joinedGame ? ` Codice interno: ${joinedGame.id.slice(0, 8)}.` : ""}</p>}
          {error && <p className="error-note">{error}</p>}
        </section>
      )}

      <footer className="footer">
        <span>TOM-BOLA WEB</span>
        <span>Un progetto di TOM · Tutti gli Occhi sul Mediterraneo</span>
      </footer>
    </main>
  );
}
