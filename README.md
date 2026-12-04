# TOM-BOLA desktop

La pagina desktop viene preparata in `dist/index.html` dal file sorgente `TOM-bola_app_estrazioni_def.html`. La preparazione applica solo le modifiche desktop necessarie; i due HTML sorgente e i PDF restano intatti. I PDF non vengono copiati nel pacchetto.

Prerequisiti per build successive: Rust/Cargo, Tauri CLI 2 e Node.js. I comandi per il CLI installato via Cargo sono:

```sh
cargo tauri dev
cargo tauri build --bundles dmg
cargo tauri build --bundles nsis
```

Il DMG va creato su macOS e l'installer NSIS `.exe` su Windows. Su Windows il bundle usa l'installer offline WebView2; la sua dimensione è maggiore perché contiene il runtime necessario ai computer senza WebView2.

Per generare l'installer Windows x64 1.0.0 da un host Windows x64 MSVC, con Rust, Tauri CLI 2 e Node.js già installati, eseguire dalla radice del repository:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-windows.ps1
```

Lo script genera il bundle NSIS con versione 1.0.0 e copia l'installer in `release/TOM-BOLA-1.0.0-windows-x64-setup.exe`. Non sovrascrive un artefatto con lo stesso nome. Il primo build può richiedere una connessione per scaricare dipendenze Rust e il runtime WebView2 offline da incorporare; l'installer risultante può installare WebView2 senza connessione sul PC di destinazione.
