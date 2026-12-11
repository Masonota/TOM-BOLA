import { useState } from "react";

type Mode = "single" | "multi";

export default function App() {
  const [mode, setMode] = useState<Mode | null>(null);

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
        <p className="lead">
          Scegli come giocare. Le estrazioni le gestisce TOM-BOLA.
        </p>
      </section>

      <section className="mode-grid" aria-label="Scegli la modalità di gioco">
        <button
          className={`mode-card ${mode === "single" ? "selected" : ""}`}
          onClick={() => setMode("single")}
          type="button"
        >
          <span className="mode-index">01</span>
          <span className="mode-title">Gioca da solo</span>
          <span className="mode-copy">Una partita individuale, con avvio immediato.</span>
          <span className="mode-action">Scegli questa modalità <b>→</b></span>
        </button>

        <button
          className={`mode-card ${mode === "multi" ? "selected" : ""}`}
          onClick={() => setMode("multi")}
          type="button"
        >
          <span className="mode-index">02</span>
          <span className="mode-title">Gioca in compagnia</span>
          <span className="mode-copy">
            Entra in una partita pubblica. Si parte da 4 giocatori.
          </span>
          <span className="mode-action">Vedi le partite <b>→</b></span>
        </button>
      </section>

      {mode && (
        <section className="selection-panel" aria-live="polite">
          <div>
            <p className="eyebrow">MODALITÀ SELEZIONATA</p>
            <h2>{mode === "single" ? "Partita singola" : "Partite disponibili"}</h2>
            <p>
              {mode === "single"
                ? "La creazione della partita sarà gestita dal server."
                : "La lobby pubblica mostrerà qui le partite in attesa e quelle nel conto alla rovescia."}
            </p>
          </div>
          <span className="status-pill">Backend da collegare</span>
        </section>
      )}

      <footer className="footer">
        <span>TOM-BOLA WEB</span>
        <span>Un progetto di TOM · Tutti gli Occhi sul Mediterraneo</span>
      </footer>
    </main>
  );
}
