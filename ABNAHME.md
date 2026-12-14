# Workbench V1 · Prüfung der lokalen Vorschau

14. Dezember 2026 · Windows, Chrome, Node.js 24.12.0, Python 3.12, RTX 5080

**Entscheidung:** Die lokale Vorschau ist für Erprobung mit gesicherten Projektkopien vorgesehen. Die Freigabe als vollständige V1 bleibt offen. Kein Installer, GitHub Release oder Deployment der bisherigen Site.

## Nachweise zu den Phasen

| Phase | Ergebnis und Prüfumfang |
| --- | --- |
| 0 | Der alte Editor bleibt unter legacy.html erreichbar. Zwei gleichnamige Boards behalten getrennte JSON-Inhalte. Eingebettete Grafiken und die vier alten JPG-Referenzen wurden geprüft. |
| 1 | Gemeinsames Canvas in Chrome und im Windows-App-Modus mit getrenntem Profil. Geprüft sind Ergänzen, Verschieben, Kommentieren, Rückgängig/Wiederholen, Speichern und Neuladen. |
| 2 | Der Projektexport erreicht das zweite Profil und kehrt mit identischen Boards und neuer Projekt-ID zurück. Ein Altboard kann anschließend importiert werden. Wiederherstellung, Ordnerspiegel, globale Medien und Ablehnung fehlerhafter Dateien sind separat geprüft. |
| 3 | Boardübergreifende Eingaben, zyklische Abhängigkeiten, vier Ausführungsmodi und eine reale lokale Textaktion geprüft. Importierte Automatik bleibt gesperrt. Abgebrochene und abgewiesene Aufträge behalten frühere Ergebnisse. |
| 4 | Vier Themes, Medienvorschauen, OBJ, Dateien und Zeichenwerkzeuge getestet. PNG, JPEG und PDF wurden erzeugt und die Dateistruktur geprüft. Der Test ersetzt keine manuelle Prüfung jedes Exports. |
| 5 | Reale lokale Läufe mit Qwen, Piper, ResNet-18 und BK-SDM-Tiny. In einem zweiten Board entstand aus einem Bild des ersten Boards eine kurze WebM-Sequenz. Die Datei blieb nach dem Transfer abspielbar. Tests für begrenzte Textskripte, Verzweigungen und Schleifen sowie Abbrüche bei WAV und WebM. |
| 6 | Frischer Klon von GitHub auf main bei b578cd4, saubere Installation der Node-Abhängigkeiten und neun erfolgreiche Tests einschließlich Modelllauf. Vorinstallierte Modelle und Python-Umgebungen wurden wiederverwendet. Der abschließende Start über die Bibliothek wurde zusätzlich im Hauptrepository geprüft. |

## Reproduzieren

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
# Nach der Einrichtung gemäß README für den echten lokalen Durchlauf
$env:WORKBENCH_LIVE='1'
$env:WORKBENCH_GPU='1'
npm.cmd test
```

Der zweite Lauf benötigt die vier lokalen Modellumgebungen. Er verwendet ausschließlich Testprojekte. ChatGPT-Anmeldung und Tarifgrenzen werden mit isoliertem Testdienst geprüft, auch wenn beide Variablen gesetzt sind. Testprofile und Ordnerauswahl sind von persönlichen Boards getrennt.

### Fehlerfälle und Größenvergleich

- [Speichertest](tests/storage.cjs) bricht eine IndexedDB-Transaktion ab. Der letzte gültige Zustand bleibt nach Reload erhalten. Eine erneute Speicherung funktioniert. Die Ordnerauswahl wurde durch einen echten Handle auf das private Chrome-Testdateisystem ersetzt.
- [Belastungstest](tests/resilience.cjs) importiert ein 14.438.093 Byte großes Board mit einem 2048 × 1536 Pixel großen Bild. Ein blockierter Modellaufruf und ein simulierter Quotenfehler führen zu einer Fehlermeldung. Nach Neuladen bleibt der zuletzt gespeicherte Stand verfügbar.
- Im frischen Klon meldete Chrome beim erneuten Laden des Workflow-Projekts 13,2 ms Navigation und rund 52 MB JS-Heap. Beim großen Einzelbild waren es 26,9 ms und rund 31 MB. Das sind einzelne Stichproben. Navigation misst nicht die komplette Zeit bis zur Bedienbarkeit, der JS-Heap erfasst weder GPU-Speicher noch alle Mediendaten.
- [Kontotest](tests/plan-access.cjs) prüft explizite Zustimmung, Sitzungsbindung, signierte Testantworten, Kontingentfehler, unvollständige Antworten und Abmeldung. Es gibt keinen automatischen Wechsel zu kostenpflichtigen Diensten.

## Offene Nachweise und Grenzen

1. ChatGPT wurde nicht mit einem persönlichen Konto verbunden. Vor einem echten Lauf Freigabe und deaktivierte Zusatz-Credits im Konto prüfen. Die gehostete Site wurde nicht verbunden. Ollama, Stable Diffusion WebUI und ComfyUI wurden ohne laufende Dienste nur auf Schnittstellenebene oder mit Testdaten geprüft.
2. Die Windows-Version nutzt den App-Modus des installierten Browsers und ein separates Profil. Der Test verwendet dieselben Startargumente mit einem temporären Profil. Ein manuell bedienter Ordnerdialog, Edge und der Transfer auf einen zweiten physischen PC stehen aus.
3. Die lokale Bildanalyse klassifiziert Motive. Der lokale Videoweg erzeugt acht Bildvarianten und fasst sie zu einem Clip zusammen. Für ein eigenständiges Videomodell ist ein passender ComfyUI-Workflow erforderlich. Dessen Abbruch kann serverseitig laufende Arbeit nicht garantiert stoppen.
4. Projektordner enthalten eine portable Projektdatei mit eingebetteten Medien. Es gibt keine automatische Synchronisation externer Änderungen. Sehr große Projekte können den Browser-Speicher ausschöpfen. Regelmäßige externe Kopien bleiben wichtig.
5. Tests der Migration betreffen den bestehenden Prototyp und neue Projektdateien. Ein vollständiges Installationsupdate auf einem zweiten System sowie die visuelle Abnahme aller Kombinationen von Formaten, Themes und Geräten stehen aus.
