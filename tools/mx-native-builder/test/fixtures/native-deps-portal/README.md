# Fikstura: zależności natywne projektu z akcjami JS (Portal Eksploatacji)

Odtworzone z danych użytkownika (2026-12-10): 52 akcje JS użyte w natywnych nanoflow (18 z plikiem `.json` z
`nativeDependencies`), 7 widgetów z `deployment/native/widgets`, wynik Native Mobile Builder 1.0.147 na
native-template v21.0.1 w `expected/` (`package.json` – plik z projektu; `.native_dependencies` – kolejność kluczy jak
u buildera). Pliki nanoflow i akcji `.js` to atrapy; ścieżka w `require` zanonimizowana.

Pominięty widget `NativePdfViewer` (`react-native-pdf-renderer 2.3.0`) – był w `deployment`, ale nie w wyniku buildera
(najpewniej dodany po ostatnim uruchomieniu buildera).
