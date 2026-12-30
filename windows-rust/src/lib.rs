//! FinTrack (Slint). Inti tanpa UI di [`model`], [`storage`], [`finance`], [`demo`];
//! glue tampilan di [`app_state`]. Komponen `.slint` dikompilasi dari `ui/app.slint`
//! dan diekspor ke crate ini (`MainWindow`, `Theme`, tipe struct, ...).

pub mod account_settings;
pub mod app_state;
pub mod auth;
pub mod controller;
pub mod demo;
pub mod exports;
pub mod finance;
pub mod gold_history;
pub mod model;
pub mod picker;
pub mod storage;
pub mod web_data;

slint::include_modules!();
