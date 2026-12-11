import { useCallback, useEffect, useRef, useState } from "react";
import { backendConfigured, supabase } from "./lib/supabase";
import { stories } from "./stories";

type Mode = "single" | "multi";
type LobbyGame = {
  id: string;
  status: "waiting" | "countdown";
  player_count: number;
  created_at: string;
  starts_at: string | null;
};
type PendingRegistration = {
  email: string;
  displayName: string;
  newsletterOptIn: boolean;
  newsletterConsentAt: string | null;
  privacyAcknowledgedAt: string;
  termsAcceptedAt: string;
  termsVersion: string;
};
type PlayerProfile = {
  user_id: string;
  display_name: string;
  newsletter_opt_in: boolean;
};
type TombolaCard = (number | null)[][];
const MAX_SINGLE_DRAWS = 30;

function formatCountdown(startsAt: string | null): string {
  if (!startsAt) return "Avvio in preparazione";
  const seconds = Math.max(0, Math.ceil((new Date(startsAt).getTime() - Date.now()) / 1000));
  if (seconds === 0) return "Avvio imminente";
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `Partenza tra ${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

const PENDING_REGISTRATION_KEY = "tom-bola-pending-registration";
const PRIVACY_NOTICE_VERSION = "draft-1";

type GameEvent = {
  id: number;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: string;
};

function GameBoard({ mode, gameId, status, card, cardNumber, userId, conductorUserId, autoDrawEnabled, autoDrawIntervalSeconds, onBack }: {
  mode: Mode;
  gameId: string;
  status: string;
  card: TombolaCard;
  cardNumber: number | null;
  userId: string;
  conductorUserId: string | null;
  autoDrawEnabled: boolean;
  autoDrawIntervalSeconds: number;
  onBack: () => void;
}) {
  const [singleDrawn, setSingleDrawn] = useState<number[]>([]);
  const [drawModalOpen, setDrawModalOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const previousDrawCount = useRef(0);
  const [gameEvents, setGameEvents] = useState<GameEvent[]>([]);
  const [drawLoading, setDrawLoading] = useState(false);
  const [leaveLoading, setLeaveLoading] = useState(false);
  const [gameError, setGameError] = useState("");
  const [liveStatus, setLiveStatus] = useState(status);
  const [liveConductorId, setLiveConductorId] = useState<string | null>(conductorUserId);
  const [liveAutoDraw, setLiveAutoDraw] = useState(autoDrawEnabled);
  const [liveAutoInterval, setLiveAutoInterval] = useState(autoDrawIntervalSeconds);
  const [connectionNotice, setConnectionNotice] = useState("");
  const [autoDrawSaving, setAutoDrawSaving] = useState(false);
  const autoDrawBusy = useRef(false);
  const [donationVisible, setDonationVisible] = useState(false);
  const observedDrawCount = useRef<number | null>(null);
  const lastDonationDraw = useRef(0);
  const donationCount = useRef(0);

  const applyEvent = useCallback((event: GameEvent) => {
    setGameEvents((current) => current.some((item) => item.id === event.id)
      ? current
      : [...current, event].sort((a, b) => a.id - b.id));
    if (event.event_type === "game_started") setLiveStatus("active");
    if (event.event_type === "game_finished") setLiveStatus("finished");
  }, []);

  useEffect(() => {
    if (mode !== "multi" || !supabase) return;
    let active = true;
    const channel = supabase
      .channel(`tom-bola-game-${gameId}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "game_events",
        filter: `game_id=eq.${gameId}`,
      }, (change) => {
        if (active) applyEvent(change.new as GameEvent);
      })
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "games",
        filter: `id=eq.${gameId}`,
      }, (change) => {
        if (active) {
          const updated = change.new as { status: string; conductor_user_id: string | null; auto_draw_enabled: boolean; auto_draw_interval_seconds: number };
          setLiveStatus(updated.status);
          setLiveConductorId(updated.conductor_user_id);
          setLiveAutoDraw(updated.auto_draw_enabled);
          setLiveAutoInterval(updated.auto_draw_interval_seconds);
        }
      })
      .subscribe();

    const loadEvents = async () => {
      const { data, error: eventsError } = await supabase!
        .from("game_events")
        .select("id,event_type,payload,created_at")
        .eq("game_id", gameId)
        .order("id", { ascending: true });
      if (!active) return;
      if (eventsError) setGameError(eventsError.message);
      else (data ?? []).forEach((event) => applyEvent(event as GameEvent));
    };

    const advanceCountdown = async () => {
      const { error: startError } = await supabase!.rpc("start_due_games");
      if (startError && active) setGameError(startError.message);
    };
    void loadEvents();
    void advanceCountdown();
    const refresh = window.setInterval(() => void advanceCountdown(), 4000);

    return () => {
      active = false;
      window.clearInterval(refresh);
      void supabase?.removeChannel(channel);
    };
  }, [mode, gameId, applyEvent]);

  const isConductor = mode === "multi" && liveConductorId === userId;

  useEffect(() => {
    if (mode !== "multi" || !supabase) return;
    let active = true;
    const heartbeat = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const { error: heartbeatError } = await supabase!.rpc("heartbeat_multi_game", { p_game_id: gameId });
        if (!active) return;
        setConnectionNotice(heartbeatError ? "Connessione instabile: tentativo di riconnessione…" : "");
      } catch {
        if (active) setConnectionNotice("Connessione instabile: tentativo di riconnessione…");
      }
    };
    void heartbeat();
    const timer = window.setInterval(() => void heartbeat(), 25000);
    const onVisible = () => { if (document.visibilityState === "visible") void heartbeat(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [mode, gameId]);

  useEffect(() => {
    if (mode !== "multi" || !supabase || !isConductor || !liveAutoDraw || liveStatus !== "active") return;
    const timer = window.setInterval(async () => {
      if (autoDrawBusy.current || document.visibilityState !== "visible") return;
      autoDrawBusy.current = true;
      try {
        const { error: drawError } = await supabase!.rpc("draw_multi_number", { p_game_id: gameId });
        if (drawError) setGameError(drawError.message);
      } catch (caught) {
        setGameError(caught instanceof Error ? caught.message : "Estrazione automatica non riuscita.");
      } finally {
        autoDrawBusy.current = false;
      }
    }, Math.max(5, liveAutoInterval) * 1000);
    return () => window.clearInterval(timer);
  }, [mode, gameId, isConductor, liveAutoDraw, liveAutoInterval, liveStatus]);

  const toggleAutomaticDraw = async () => {
    if (!supabase || !isConductor || autoDrawSaving) return;
    setAutoDrawSaving(true);
    setGameError("");
    try {
      const { data, error: settingError } = await supabase.rpc("set_multi_auto_draw", {
        p_game_id: gameId,
        p_enabled: !liveAutoDraw,
        p_interval_seconds: liveAutoInterval,
      });
      if (settingError) setGameError(settingError.message);
      else setLiveAutoDraw(Boolean((data as { auto_draw_enabled?: boolean })?.auto_draw_enabled));
    } catch (caught) {
      setGameError(caught instanceof Error ? caught.message : "Non è stato possibile aggiornare l'estrazione automatica.");
    } finally {
      setAutoDrawSaving(false);
    }
  };

  const multiDrawEvent = [...gameEvents].reverse().find((event) => event.event_type === "number_drawn");
  const sharedDrawn = Array.isArray(multiDrawEvent?.payload.drawn_numbers)
    ? (multiDrawEvent!.payload.drawn_numbers as number[])
    : [];
  const drawn = mode === "single" ? singleDrawn : sharedDrawn;
  const remaining = Array.from({ length: 90 }, (_, i) => i + 1).filter((n) => !drawn.includes(n));
  const drawLimitReached = mode === "single" && drawn.length >= MAX_SINGLE_DRAWS;
  const last = drawn[drawn.length - 1];
  const lastStory = last ? stories[last] : undefined;

  useEffect(() => {
    if (drawn.length > previousDrawCount.current) setDrawModalOpen(true);
    previousDrawCount.current = drawn.length;
  }, [drawn.length]);

  useEffect(() => {
    const previous = observedDrawCount.current;
    observedDrawCount.current = drawn.length;
    if (previous === null || drawn.length <= previous || donationVisible || donationCount.current >= 2) return;

    for (let drawIndex = Math.max(previous + 1, 8); drawIndex <= drawn.length; drawIndex += 1) {
      if (drawIndex - lastDonationDraw.current < 8) continue;
      if (Math.random() < 0.07) {
        lastDonationDraw.current = drawIndex;
        donationCount.current += 1;
        setDonationVisible(true);
        break;
      }
    }
  }, [drawn.length, donationVisible]);

  const marked = new Set(drawn);
  const cardNumbers = card.flat().filter((n): n is number => typeof n === "number");
  const rowHits = card.map((row) => row.filter((n): n is number => typeof n === "number").filter((n) => marked.has(n)).length);
  const cardHits = cardNumbers.filter((n) => marked.has(n)).length;
  const winLevels = [
    { count: 2, label: "Ambo" },
    { count: 3, label: "Terno" },
    { count: 4, label: "Quaterna" },
    { count: 5, label: "Cinquina" },
  ];
  const achievements = rowHits.flatMap((count, rowIndex) =>
    winLevels.filter((level) => count >= level.count).map((level) => ({
      id: `${rowIndex}-${level.count}`,
      label: level.label,
      row: rowIndex + 1,
    }))
  );
  if (cardNumbers.length === 15 && cardHits === 15) {
    achievements.push({ id: "tombola", label: "Tombola", row: 0 });
  }

  const drawNext = async () => {
    if (mode === "single") {
      if (remaining.length === 0 || drawLimitReached) return;
      const next = remaining[Math.floor(Math.random() * remaining.length)];
      setSingleDrawn((current) => [...current, next]);
      return;
    }
    if (!supabase || liveStatus !== "active" || drawLoading || !isConductor) return;
    setDrawLoading(true);
    setGameError("");
    try {
      const { error: drawError } = await supabase.rpc("draw_multi_number", { p_game_id: gameId });
      if (drawError) throw drawError;
    } catch (caught) {
      setGameError(caught instanceof Error ? caught.message : "Estrazione non riuscita.");
    } finally {
      setDrawLoading(false);
    }
  };

  const handleBack = async () => {
    if (mode === "multi" && supabase) {
      setLeaveLoading(true);
      setGameError("");
      try {
        const { error: leaveError } = await supabase.rpc("leave_multi_game", { p_game_id: gameId });
        if (leaveError) throw leaveError;
      } catch (caught) {
        setGameError(caught instanceof Error ? caught.message : "Non è stato possibile uscire dalla partita.");
        setLeaveLoading(false);
        return;
      }
      setLeaveLoading(false);
    }
    onBack();
  };

  const prizes = gameEvents.filter((event) => event.event_type === "prize_won");
  const isFinished = liveStatus === "finished" || gameEvents.some((event) => event.event_type === "game_finished");

  return (
    <section className="game-screen">
      {donationVisible && (
        <div className="donation-overlay" role="dialog" aria-modal="true" aria-labelledby="donation-title">
          <div className="donation-card">
            <button className="donation-close" type="button" onClick={() => setDonationVisible(false)} aria-label="Chiudi">×</button>
            <p className="eyebrow">TOM · TUTTI GLI OCCHI SUL MEDITERRANEO</p>
            <h3 id="donation-title">Il gioco continua. Anche il lavoro di TOM.</h3>
            <p>Se ti va, puoi aiutare TOM a restare presente nel Mediterraneo. Ogni contributo sostiene il progetto.</p>
            <a className="primary-action donation-action" href="https://tuttigliocchisulmediterraneo.org/dare-una-mano/" target="_blank" rel="noreferrer">Sostieni TOM</a>
            <button className="text-action donation-dismiss" type="button" onClick={() => setDonationVisible(false)}>Continua a giocare</button>
          </div>
        </div>
      )}
      <div className="game-toolbar">
        <div>
          <p className="eyebrow">{mode === "single" ? "PARTITA INDIVIDUALE" : "PARTITA COLLETTIVA"}</p>
          <h2>La tua cartella{cardNumber ? ` · ${String(cardNumber).padStart(3, "0")}` : ""}</h2>
          <p className="muted">Partita {gameId.slice(0, 8)} · {isFinished ? "Terminata" : liveStatus === "active" ? "In corso" : liveStatus === "countdown" ? "In partenza" : "In attesa"}{mode === "multi" ? ` · ${isConductor ? "Sei il conduttore" : "Conduttore: altro partecipante"}` : ""}</p>
        </div>
        <button className="text-action" type="button" onClick={() => void handleBack()} disabled={leaveLoading}>{leaveLoading ? "Uscita…" : "Torna alla lobby"}</button>
      </div>

      <details className="player-card-details">
        <summary>La tua cartella · {cardNumber ? String(cardNumber).padStart(3, "0") : "personale"}</summary>
      <div className="card-board" aria-label="Cartella della tombola">
        {card.map((row, rowIndex) => (
          <div className="card-row" key={rowIndex}>
            {row.map((number, colIndex) => (
              <div className={`card-cell ${number === null ? "empty" : marked.has(number) ? "hit" : ""}`} key={colIndex}>
                {number ?? ""}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="card-progress">
        <span><strong>{cardHits}/15</strong> numeri usciti sulla tua cartella</span>
        <span>{achievements.filter((item) => item.label === "Cinquina").length} cinquine</span>
      </div>
      </details>

      {mode === "single" && achievements.length > 0 && (
        <div className="achievement-panel" aria-live="polite">
          <strong>{achievements.some((item) => item.label === "Tombola") ? "TOMBOLA!" : "Combinazioni realizzate"}</strong>
          <div className="achievement-list">
            {achievements.map((item) => (
              <span className={item.label === "Tombola" ? "achievement tombola" : "achievement"} key={item.id}>
                {item.label}{item.row ? ` · riga ${item.row}` : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {mode === "multi" && prizes.length > 0 && (
        <div className="achievement-panel" aria-live="polite">
          <strong>Combinazioni annunciate</strong>
          <div className="achievement-list">
            {prizes.map((event) => (
              <span className={event.payload.prize === "Tombola" ? "achievement tombola" : "achievement"} key={event.id}>
                {String(event.payload.display_name)} · {String(event.payload.prize)}
                {event.payload.row ? ` · riga ${String(event.payload.row)}` : ""}
              </span>
            ))}
          </div>
        </div>
      )}



      <div className="drawn-board game-number-board">
        <div className="drawn-heading"><h3>Tabellone</h3><span className="muted">{drawn.length} / 90 estratti</span></div>
        <div className="number-grid">
          {Array.from({ length: 90 }, (_, i) => i + 1).map((number) => (
            <span className={`number-chip ${marked.has(number) ? "drawn" : ""} ${number === last ? "latest" : ""}`} key={number}>{number}</span>
          ))}
        </div>
      </div>

      <div className="web-draw-controls">
        <button
          className="primary-action draw-button"
          type="button"
          onClick={() => void drawNext()}
          disabled={drawLoading || isFinished || (mode === "single" ? remaining.length === 0 || drawLimitReached : liveStatus !== "active" || !isConductor)}
        >
          {mode === "single"
            ? drawLimitReached ? "Limite di estrazioni raggiunto" : remaining.length === 0 ? "Tutti i numeri estratti" : "Estrai numero"
            : drawLoading ? "Estrazione…" : isFinished ? "Partita terminata" : liveStatus !== "active" ? "In attesa dell'avvio" : !isConductor ? "In attesa del conduttore" : "Estrai numero"}
        </button>
        <div className="recent-draws">
          <span className="muted">ULTIME ESTRAZIONI</span>
          <div className="recent-draw-list">
            {drawn.slice(-6).reverse().map((number) => <span className="recent-draw-chip" key={number}>{number}</span>)}
            {drawn.length === 0 && <span className="muted">Nessuna estrazione</span>}
          </div>
        </div>
      </div>

      <div className="web-game-options">
        <button className="options-toggle" type="button" aria-expanded={optionsOpen} onClick={() => setOptionsOpen((open) => !open)}>
          Opzioni {optionsOpen ? "−" : "+"}
        </button>
        {optionsOpen && (
          <div className="options-menu">
            <button type="button" className="compact-option" disabled={mode !== "single" || drawn.length === 0} onClick={() => { setSingleDrawn((current) => current.slice(0, -1)); setDrawModalOpen(false); }}>
              Annulla ultima
            </button>
            <button type="button" className="compact-option" disabled={leaveLoading || (mode === "multi" && !isFinished && liveStatus === "active" && !isConductor)} onClick={() => {
              if (mode === "single") { setSingleDrawn([]); setDrawModalOpen(false); }
              else void handleBack();
            }}>
              Nuova partita
            </button>
            {mode === "multi" && isConductor && liveStatus === "active" && !isFinished && (
              <div className="conductor-panel">
                <div><strong>Estrazione automatica</strong><p className="muted">Una estrazione ogni {liveAutoInterval} secondi.</p></div>
                <button className="secondary-action" type="button" onClick={() => void toggleAutomaticDraw()} disabled={autoDrawSaving}>
                  {autoDrawSaving ? "Aggiornamento…" : liveAutoDraw ? "Disattiva" : "Attiva"}
                </button>
              </div>
            )}
            {mode === "multi" && (
              <button type="button" className="compact-option" onClick={() => void handleBack()} disabled={leaveLoading}>
                {leaveLoading ? "Uscita…" : "Torna alla lobby"}
              </button>
            )}
          </div>
        )}
      </div>

      {drawModalOpen && last && (
        <div className="draw-result-overlay" role="dialog" aria-modal="true" aria-labelledby="draw-result-title" onClick={(event) => { if (event.target === event.currentTarget) setDrawModalOpen(false); }}>
          <div className="draw-result-card">
            <button className="draw-result-close" type="button" onClick={() => setDrawModalOpen(false)} aria-label="Chiudi">×</button>
            <p className="draw-result-eyebrow">È USCITO IL NUMERO</p>
            <strong id="draw-result-title" className="draw-result-number">{last}</strong>
            {lastStory ? (
              <div className="draw-result-story">
                <p>{lastStory.text}</p>
                <a href={lastStory.url} target="_blank" rel="noreferrer">{lastStory.source} ↗</a>
              </div>
            ) : <p className="draw-result-empty">Per questo numero non è disponibile una scheda di approfondimento.</p>}
            <button className="draw-result-continue" type="button" onClick={() => setDrawModalOpen(false)}>Continua</button>
          </div>
        </div>
      )}
      {mode === "single" && drawLimitReached && <p className="draw-limit-notice" role="status">Partita terminata: raggiunto il limite di {MAX_SINGLE_DRAWS} estrazioni.</p>}
      {mode === "multi" && connectionNotice && <p className="connection-note" role="status">{connectionNotice}</p>}
      {mode === "multi" && gameError && <p className="error-note">{gameError}</p>}
      <p className="muted game-disclaimer">
        {mode === "single"
          ? "Modalità di prova: le estrazioni sono locali a questa schermata e non vengono condivise né salvate sul server."
          : "Le estrazioni e le combinazioni vincenti sono condivise con tutti i partecipanti alla partita."}
      </p>
    </section>
  );
}

export default function App() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [newsletterOptIn, setNewsletterOptIn] = useState(false);
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [newsletterSaving, setNewsletterSaving] = useState(false);
  const [accountNotice, setAccountNotice] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [sendingLink, setSendingLink] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [games, setGames] = useState<LobbyGame[]>([]);
  const [loadingLobby, setLoadingLobby] = useState(false);
  const [joining, setJoining] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [joinedGame, setJoinedGame] = useState<{ id: string; status: string; conductor_user_id: string | null; auto_draw_enabled: boolean; auto_draw_interval_seconds: number; card_number: number | null } | null>(null);
  const [joinedCard, setJoinedCard] = useState<TombolaCard | null>(null);
  const restoringProfile = useRef(false);

  const restoreProfile = useCallback(async (userId: string, userMetadata?: Record<string, unknown>) => {
    if (!supabase || restoringProfile.current) return;
    restoringProfile.current = true;
    try {
      const pendingRaw = window.localStorage.getItem(PENDING_REGISTRATION_KEY);
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw) as PendingRegistration;
        const { data, error: saveError } = await supabase
          .from("player_profiles")
          .upsert({
            user_id: userId,
            display_name: pending.displayName,
            privacy_notice_acknowledged_at: pending.privacyAcknowledgedAt,
            terms_accepted_at: pending.termsAcceptedAt,
            terms_version: pending.termsVersion,
            newsletter_opt_in: pending.newsletterOptIn,
            newsletter_consent_at: pending.newsletterConsentAt,
            updated_at: new Date().toISOString(),
          })
          .select("user_id,display_name,newsletter_opt_in")
          .single();
        if (saveError) throw saveError;
        window.localStorage.removeItem(PENDING_REGISTRATION_KEY);
        setProfile(data as PlayerProfile);
        setNewsletterOptIn(data.newsletter_opt_in);
        setDisplayName(data.display_name);
      } else {
        const { data: existingProfile, error: profileError } = await supabase
          .from("player_profiles")
          .select("user_id,display_name,newsletter_opt_in")
          .eq("user_id", userId)
          .maybeSingle();
        if (profileError) throw profileError;
        if (existingProfile) {
          setProfile(existingProfile as PlayerProfile);
          setNewsletterOptIn(existingProfile.newsletter_opt_in);
          setDisplayName(existingProfile.display_name);
        } else {
          const registration = userMetadata?.tom_bola_registration as PendingRegistration | undefined;
          if (registration?.displayName && registration.privacyAcknowledgedAt && registration.termsAcceptedAt) {
            const { data, error: saveError } = await supabase
              .from("player_profiles")
              .upsert({
                user_id: userId,
                display_name: registration.displayName,
                privacy_notice_acknowledged_at: registration.privacyAcknowledgedAt,
                terms_accepted_at: registration.termsAcceptedAt,
                terms_version: registration.termsVersion,
                newsletter_opt_in: registration.newsletterOptIn === true,
                newsletter_consent_at: registration.newsletterOptIn === true ? registration.newsletterConsentAt : null,
                updated_at: new Date().toISOString(),
              })
              .select("user_id,display_name,newsletter_opt_in")
              .single();
            if (saveError) throw saveError;
            setProfile(data as PlayerProfile);
            setNewsletterOptIn(data.newsletter_opt_in);
            setDisplayName(data.display_name);
          } else {
            setProfile(null);
          }
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Non è stato possibile completare la registrazione.");
    } finally {
      restoringProfile.current = false;
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) void restoreProfile(data.session.user.id, data.session.user.user_metadata);
      else setAuthLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session?.user) {
        window.setTimeout(() => void restoreProfile(session.user.id, session.user.user_metadata), 0);
      }
      if (event === "SIGNED_OUT") setProfile(null);
    });
    return () => listener.subscription.unsubscribe();
  }, [restoreProfile]);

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
    if (mode !== "multi" || !profile || !supabase) return;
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
  }, [mode, profile, loadLobby]);

  const requestRegistrationLink = async () => {
    if (!supabase) return;
    setError("");
    setMessage("");
    if (!email.trim() || !displayName.trim() || !privacyAcknowledged || !termsAccepted) {
      setError("Inserisci email e nome, e conferma di aver preso visione dell'informativa e accettato le condizioni.");
      return;
    }
    if (displayName.trim().length > 32) {
      setError("Il nome può contenere al massimo 32 caratteri.");
      return;
    }
    setSendingLink(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session) await supabase.auth.signOut();
      const pending: PendingRegistration = {
        email: email.trim().toLowerCase(),
        displayName: displayName.trim(),
        newsletterOptIn,
        newsletterConsentAt: newsletterOptIn ? new Date().toISOString() : null,
        privacyAcknowledgedAt: new Date().toISOString(),
        termsAcceptedAt: new Date().toISOString(),
        termsVersion: PRIVACY_NOTICE_VERSION,
      };
      window.localStorage.setItem(PENDING_REGISTRATION_KEY, JSON.stringify(pending));
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: pending.email,
        options: {
          emailRedirectTo: window.location.href.split(/[?#]/)[0],
          shouldCreateUser: true,
          data: { tom_bola_registration: pending },
        },
      });
      if (otpError) throw otpError;
      setLinkSent(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Non è stato possibile inviare il link.");
    } finally {
      setSendingLink(false);
    }
  };

  const enterGame = async () => {
    if (!supabase || !profile) {
      setError("Completa prima la registrazione tramite il link ricevuto via email.");
      return;
    }
    setJoining(true);
    setError("");
    setMessage("");
    try {
      const rpcName = mode === "single" ? "create_single_game" : "join_multi_game";
      const { data, error: joinError } = await supabase.rpc(rpcName, {
        p_display_name: displayName.trim() || profile.display_name,
      });
      if (joinError) throw joinError;
      const result = data as { game?: { id: string; status: string; conductor_user_id?: string | null; auto_draw_enabled?: boolean; auto_draw_interval_seconds?: number }; card?: TombolaCard; card_number?: number; reused_session?: boolean };
      if (!result?.game) throw new Error("Risposta del server non valida.");
      setJoinedGame({
        ...result.game,
        conductor_user_id: result.game.conductor_user_id ?? null,
        auto_draw_enabled: result.game.auto_draw_enabled ?? false,
        auto_draw_interval_seconds: result.game.auto_draw_interval_seconds ?? 8,
        card_number: result.card_number ?? null,
      });
      if (!result.card) throw new Error("La partita è stata creata, ma il server non ha restituito la cartella.");
      setJoinedCard(result.card);
      setMessage(
        mode === "single"
          ? result.reused_session ? "Hai già una partita individuale in corso." : "Partita individuale creata. La cartella è stata assegnata."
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

  const saveNewsletterPreference = async () => {
    if (!supabase || !profile || newsletterSaving) return;
    setNewsletterSaving(true);
    setAccountNotice("");
    const { error: preferenceError } = await supabase
      .from("player_profiles")
      .update({
        newsletter_opt_in: newsletterOptIn,
        newsletter_consent_at: newsletterOptIn ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", profile.user_id);
    if (preferenceError) {
      setAccountNotice(`Non è stato possibile aggiornare la preferenza: ${preferenceError.message}`);
    } else {
      setProfile({ ...profile, newsletter_opt_in: newsletterOptIn });
      setAccountNotice(newsletterOptIn ? "Iscrizione alla newsletter attivata." : "Iscrizione alla newsletter revocata.");
    }
    setNewsletterSaving(false);
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setProfile(null);
    setMode(null);
    setJoinedGame(null);
    setJoinedCard(null);
    setMessage("");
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

      {!backendConfigured && <section className="selection-panel"><p className="backend-note">Backend non ancora configurato: inserire URL e chiave pubblica Supabase nell'ambiente web.</p></section>}

      {backendConfigured && authLoading && <section className="selection-panel"><p className="muted">Verifica della registrazione…</p></section>}

      {backendConfigured && !authLoading && !profile && (
        <section className="selection-panel lobby-panel" aria-live="polite">
          <div className="lobby-heading">
            <p className="eyebrow">REGISTRAZIONE</p>
            <h2>Prima di giocare</h2>
            <p>Registrati con la tua email. Ti invieremo un link per confermare l'indirizzo e accedere, senza password.</p>
          </div>
          {linkSent ? (
            <div className="registration-confirmation">
              <strong>Controlla la tua posta.</strong>
              <p>Abbiamo inviato il link di accesso a {email}. Aprilo da questo dispositivo per completare la registrazione.</p>
              <button className="text-action" type="button" onClick={() => setLinkSent(false)}>Modifica i dati</button>
            </div>
          ) : (
            <>
              <label className="name-field">
                <span>Nome da mostrare in partita</span>
                <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={32} placeholder="Il tuo nome" autoComplete="nickname" />
              </label>
              <label className="name-field">
                <span>Indirizzo email</span>
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nome@esempio.it" autoComplete="email" />
              </label>
              <label className="consent-option">
                <input type="checkbox" checked={privacyAcknowledged} onChange={(event) => setPrivacyAcknowledged(event.target.checked)} />
                <span>Dichiaro di aver preso visione dell'informativa privacy.</span>
              </label>
              <label className="consent-option">
                <input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} />
                <span>Accetto le condizioni di partecipazione a TOM-BOLA.</span>
              </label>
              <label className="consent-option newsletter-option">
                <input type="checkbox" checked={newsletterOptIn} onChange={(event) => setNewsletterOptIn(event.target.checked)} />
                <span>
                  <strong>Voglio ricevere notizie da TOM.</strong>
                  <small>Promettiamo di non disturbare. Ogni tanto potremmo scriverti per raccontarti cosa succede con TOM, condividere qualche aggiornamento e magari invitarti a darci una mano. Niente bombardamenti, niente spam: solo notizie che speriamo ti faccia piacere ricevere.</small>
                </span>
              </label>
              <button className="primary-action" type="button" onClick={() => void requestRegistrationLink()} disabled={sendingLink || !privacyAcknowledged || !termsAccepted}>
                {sendingLink ? "Invio…" : "Invia il link di accesso"}
              </button>
            </>
          )}
          <p className="muted legal-note">La newsletter è facoltativa. Puoi giocare anche senza iscriverti. L'informativa e le condizioni definitive dovranno essere pubblicate prima dell'apertura al pubblico.</p>
          {error && <p className="error-note">{error}</p>}
        </section>
      )}

      {profile && (
        <>
          <div className="account-strip">
            <span>Registrato come <strong>{profile.display_name}</strong></span>
            <label className="account-newsletter">
              <input type="checkbox" checked={newsletterOptIn} onChange={(event) => setNewsletterOptIn(event.target.checked)} />
              <span>Ricevi notizie da TOM</span>
            </label>
            <button className="text-action" type="button" onClick={() => void saveNewsletterPreference()} disabled={newsletterSaving || newsletterOptIn === profile.newsletter_opt_in}>
              {newsletterSaving ? "Salvataggio…" : "Salva preferenza"}
            </button>
            <button className="text-action" type="button" onClick={() => void signOut()}>Esci</button>
          </div>
          {accountNotice && <p className="account-notice" role="status">{accountNotice}</p>}
          <section className="mode-grid" aria-label="Scegli la modalità di gioco">
            <button className={`mode-card ${mode === "single" ? "selected" : ""}`} onClick={() => { setMode("single"); setJoinedGame(null); setJoinedCard(null); setError(""); setMessage(""); }} type="button">
              <span className="mode-index">01</span>
              <span className="mode-title">Gioca da solo</span>
              <span className="mode-copy">Una partita individuale, con avvio immediato.</span>
              <span className="mode-action">Scegli questa modalità <b>→</b></span>
            </button>
            <button className={`mode-card ${mode === "multi" ? "selected" : ""}`} onClick={() => { setMode("multi"); setJoinedGame(null); setJoinedCard(null); setError(""); setMessage(""); }} type="button">
              <span className="mode-index">02</span>
              <span className="mode-title">Gioca in compagnia</span>
              <span className="mode-copy">Entra in una partita pubblica. Si parte da 4 giocatori.</span>
              <span className="mode-action">Vedi le partite <b>→</b></span>
            </button>
          </section>

          {joinedGame && joinedCard && profile && <GameBoard mode={mode ?? "single"} gameId={joinedGame.id} status={joinedGame.status} card={joinedCard} cardNumber={joinedGame.card_number} userId={profile.user_id} conductorUserId={joinedGame.conductor_user_id} autoDrawEnabled={joinedGame.auto_draw_enabled} autoDrawIntervalSeconds={joinedGame.auto_draw_interval_seconds} onBack={() => { setJoinedGame(null); setJoinedCard(null); setMessage(""); }} />}

          {mode && !joinedGame && (
            <section className="selection-panel lobby-panel" aria-live="polite">
              <div className="lobby-heading">
                <p className="eyebrow">{mode === "single" ? "PARTITA INDIVIDUALE" : "LOBBY PUBBLICA"}</p>
                <h2>{mode === "single" ? "Gioca da solo" : "Partite disponibili"}</h2>
                <p>
                  {mode === "single"
                    ? "Il sistema crea una partita personale e assegna la tua cartella. Non c'è un limite applicativo alle partite individuali."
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
                      <div className="lobby-game-info">
                        <strong>{game.player_count} / 4 giocatori</strong>
                        <span className="muted">{game.status === "countdown" ? formatCountdown(game.starts_at) : `Ne servono ancora ${Math.max(0, 4 - game.player_count)} per partire`}</span>
                      </div>
                    </div>
                  ))}
                  <p className="muted small-note">Massimo 3 partite collettive contemporanee. Una partita parte al quarto giocatore, con 3 minuti di attesa.</p>
                </div>
              )}

              <button className="primary-action" type="button" onClick={() => void enterGame()} disabled={joining}>
                {joining ? "Connessione…" : mode === "single" ? "Crea la partita" : "Entra in una partita"}
              </button>
              {message && <p className="success-note">{message}{joinedGame ? " Partita creata." : ""}</p>}
              {error && <p className="error-note">{error}</p>}
            </section>
          )}
        </>
      )}

      <footer className="footer">
        <span>TOM-BOLA WEB</span>
        <span>Un progetto di TOM · Tutti gli Occhi sul Mediterraneo</span>
      </footer>
    </main>
  );
}
