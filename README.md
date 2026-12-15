# Workbench

Lokale Zeichenfläche für die gemeinsame Arbeit mit KI-Agenten. Die Grundlage ist [Obeya 0.4.0](https://github.com/asbaker/obeya/tree/4a4926de241dbe7315a539ef2c573fe726676967) von den Obeya-Mitwirkenden. Es gilt die [MIT-Lizenz](LICENSE).

## Start

Ab Node.js 22.20 im Projektordner ausführen. Für den Start ist keine Paketinstallation nötig.

```powershell
npm.cmd start
```

Der Browser öffnet die Zeichenfläche. Seiten liegen im lokalen Ordner `obeya/` außerhalb der Versionsverwaltung. Der Browser lädt Editor und Schriften über das Internet.

Mit `--dir` oder `OBEYA_DIR` lässt sich ein anderer Seitenordner wählen. Workbench verwaltet darin den Verlauf und Papierkorb unter `.obeya/`. Für einen festen Port dient `OBEYA_PORT`. Ältere Browser-Einstellungen und interne Verlaufsdaten werden nicht automatisch übernommen.

- `node bin/obeya.mjs status` zeigt den Serverstatus.
- `node bin/obeya.mjs stop` speichert ausstehende Änderungen und beendet den Server.
- `node bin/obeya.mjs --skill` zeigt die Anleitung für Agenten.

## Tests

`npm.cmd test` startet die Tests. Für den optionalen Browsertest mit Chrome oder Chromium zuerst `npm.cmd ci --ignore-scripts` und dann `npm.cmd run test:smoke` ausführen.
