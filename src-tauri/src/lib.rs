#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::{AboutMetadata, Menu, PredefinedMenuItem, MenuItemKind};

                let menu = Menu::default(&app.handle())?;
                let app_menu_item = menu
                    .items()?
                    .into_iter()
                    .next()
                    .ok_or_else(|| std::io::Error::other("Missing default macOS app menu"))?;
                let app_menu = app_menu_item
                    .as_submenu()
                    .ok_or_else(|| std::io::Error::other("Default macOS app menu is not a submenu"))?
                    .clone();

                let metadata = AboutMetadata {
                    name: Some("TOM-BOLA".into()),
                    version: Some(app.package_info().version.to_string()),
                    // Avoid repeating the same value as AppKit's build version.
                    short_version: Some(String::new()),
                    credits: Some(concat!(
                        "TOM – Tutti gli Occhi sul Mediterraneo\n\n",
                        "Una tombola per tenere gli occhi aperti sul Mediterraneo.\n\n",
                        "TOM-BOLA nasce per sostenere e far conoscere TOM – Tutti gli Occhi sul Mediterraneo, un progetto di monitoraggio civile nel Mediterraneo centrale.\n\n",
                        "TOM è una presenza civile in mare: osserva e documenta ciò che accade lungo le rotte della migrazione. Quando rileva una situazione di pericolo, la segnala a chi può intervenire.\n\n",
                        "Il Mediterraneo non deve essere un mare invisibile. Per questo servono occhi, testimonianze e persone disposte a non voltarsi dall'altra parte.\n\n",
                        "Anche una partita a tombola può diventare un'occasione per parlarne, coinvolgere altre persone e contribuire a mantenere attiva questa presenza.\n\n",
                        "Buon gioco. E occhi aperti sul Mediterraneo."
                    ).into()),
                    icon: app.default_window_icon().cloned(),
                    ..Default::default()
                };

                let _ = app_menu
                    .remove_at(0)?
                    .ok_or_else(|| std::io::Error::other("Default About menu item is missing"))?;
                let about = PredefinedMenuItem::about(app, None, Some(metadata))?;
                app_menu.insert(&MenuItemKind::Predefined(about), 0)?;
                app.set_menu(menu)?;
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running TOM-BOLA");
}
