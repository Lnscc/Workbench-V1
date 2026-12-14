# Workbench V1

Lokale Vorschau für Windows und Browser. Ein gemeinsames Canvas verbindet frei platzierbare Medien und Notizen mit ausführbaren Nodes. [Projektplan](PROJEKTPLAN.md) · [Prüfbericht](ABNAHME.md) · [Bisheriger Editor](dist/legacy.html)

## Start unter Windows

Voraussetzungen sind Node.js 24 und Chrome oder Edge. Für die automatisierten Tests wird Chrome verwendet. Bei einer frischen Kopie im Projektverzeichnis einmal `npm.cmd ci --ignore-scripts` ausführen. Lokale KI-Modelle sind optional und liegen außerhalb des Repositories.

| Variante | Start | Daten |
| --- | --- | --- |
| Windows | Doppelklick auf `Workbench.cmd` | App-Fenster von Chrome oder Edge mit eigenem Profil unter `%LOCALAPPDATA%\Workbench V1\Profile`, lokaler Dienst auf Port 48322 |
| Browser | `npm.cmd start` und [Workbench öffnen](http://127.0.0.1:48321/) | Profil des Browsers auf Port 48321. Mit Strg+C im Terminal beenden. |

Die Web- und Desktop-Profile speichern getrennt. Der lokale Server bindet nur an 127.0.0.1. Die statische Webseite allein bietet keinen Zugriff auf die Server-Modelle oder die ChatGPT-Anmeldung. Der Browser muss ES-Module über HTTP laden. Die Windows-Variante ist ein App-Fenster mit Node-Dienst und benötigt keinen Installer.

## In fünf Minuten zum ersten Board

1. **Projekte** öffnet die Bibliothek. Ein neues Projekt anlegen oder das Japan-Beispiel verwenden. Über das Plus neben „Boards“ weitere Boards anlegen. Ohne Auswahl rechts ein Unterboard oder eine Boardreferenz erstellen.
2. **Element** fügt beispielsweise eine Notiz, Checkliste oder Farbpalette ein. Bilder und andere Medien lassen sich hineinziehen oder importieren. Auch Einfügen aus der Zwischenablage ist für Dateien möglich.
3. Links eine Ebene oder direkt eine Karte wählen. Rechts Eigenschaften ändern. Mit Umschalt mehrere Karten auswählen und gruppieren. Auf leerer Fläche ziehen, mit dem Mausrad zoomen und mit F alle Elemente einpassen. Strg+Z und Strg+Y machen Änderungen rückgängig oder wiederholen sie.
4. Rechtsklick auf eine Notiz und „Bildprompt erstellen“ erzeugt einen bearbeitbaren lokalen Text-Node. Ohne KI unter **Node → Textskript** eine Quelle auswählen und z. B. die zwei Befehle `trim` und `upper` in getrennten Zeilen ausführen.
5. Als Eingang kann eine Karte eines anderen Boards dienen. Die Übersicht zeigt Boardbeziehungen. Innerhalb eines Boards lassen sich Verbindungslinien ein- und ausblenden. Vier Themes stehen ohne aktive Auswahl rechts bereit.

## Speichern, migrieren und teilen

- Jede Änderung speichert im Browserprofil. **Verlauf** legt benannte Stände an. Bei Änderungen entstehen zusätzlich im Abstand von fünf Minuten bis zu zehn automatische Stände. Das Wiederherstellen sichert vorher den aktuellen Stand. Die Wiederherstellung gilt für das gesamte Projekt.
- Unter **Projekte → Projektordner verbinden** einen Ordner wählen. Unterstützte Browser schreiben dort die aktuelle Kopie als `<Projekt-ID>.workbench`. Bei fehlender Berechtigung erneut verbinden. Externe Änderungen werden nicht automatisch eingelesen. Den gleichen Stand nur an einer Stelle bearbeiten.
- **Exportieren → Projekt (.workbench)** sichert eine unabhängige Datei mit Boards, Verbindungen und Medien. Import vergibt eine neue Projekt-ID. Verlauf, Anmeldedaten, lokale ComfyUI-Konfiguration und globale Bibliothek reisen nicht mit. Vor dem Löschen von Browserdaten sichern und die Datei in einem zweiten Profil testen.
- Alte Boards am ursprünglichen Speicherort im bisherigen Editor einzeln als JSON exportieren. Über **Importieren** ein neues Projekt erstellen oder das Board hinzufügen. Die vier alten Bildverweise werden eingebettet. [Hintergrund zur Migration](PHASE-0.md).
- **Medien** durchsucht das Projekt oder die globale Bibliothek des Profils. Mit „Global ablegen“ wird eine Kopie erstellt. Ordnerpfade wie `Film/Szene 1` bilden Unterordner. Die Suche berücksichtigt Tags und Favoriten.
- PNG, JPEG und PDF geben das aktive Board statisch aus. PDF enthält eine Rasterseite. Videos erscheinen als Standbild, Tondateien als Beschriftung. OBJ bietet eine Drahtgitteransicht für kleine Dateien. Weitere Modelle und PDFs sind Anhänge. Webseiten öffnen als externe Links.

## Modelle und Kosten

| Funktion | Einrichtung |
| --- | --- |
| Lokaler Bildprompt | [Qwen2.5 0.5B Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) über `.\setup-model.ps1`, rund 491 MB. CPU, kurzer Kontext. |
| Bilder und Bildsequenz | [BK-SDM-Tiny](ai/README.md) mit NVIDIA-GPU. Eine Sequenz verarbeitet ein Eingabebild mit acht verschiedenen Änderungsstärken und zeichnet drei Sekunden WebM auf. |
| Lokale Bildanalyse | [ResNet-18](ai/VISION.md) für Motivklassen und Farbpalette. |
| Deutsche Sprache | [Piper](ai/SPEECH.md) für WAV-Ausgabe. |
| Optionales ChatGPT-Abo | Unter KI-Verbindungen anmelden. Vorher zusätzliche Credit-Nutzung im Konto deaktivieren. Ausschließlich selbst bestätigte Textanfragen. |
| Weitere lokale Dienste | Ollama auf Port 11434, Stable Diffusion WebUI auf 7860 oder ComfyUI auf 8188 selbst starten. Nur die tatsächlich verwendete Workbench-Adresse freigeben. |

Der ChatGPT-Zugang benötigt eine berechtigte lokale Registrierung. [Anmeldung](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) und [Tarifkontingent](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) sind separate Freigaben. Workbench kann die Credit-Einstellung nicht selbst prüfen. Der Server hält Zugriffstokens nur im Arbeitsspeicher. Lokale Registrierung und Hostkennung bleiben unter `~/.config/workbench-v1/plan`. Nach Ablauf erneut anmelden. Die App wechselt nie automatisch zu einer bezahlten API.

ComfyUI akzeptiert selbst ausgewählte lokale API-Workflows mit den Platzhaltern `{{prompt}}`, `{{negative}}` und `{{image}}`. Nur vertrauenswürdige Workflows ohne externe Anbieter verwenden. Externe Dienste können nach Abbruch eines Auftrags weiterarbeiten. Importe aktivieren keine Automatik. Eigene Textskripte bieten begrenzte Befehle, keine beliebige Codeausführung. Unterworkflows verwenden die Einstellungen eines wiederverwendeten Logikbausteins.

## Entwicklung

Auf diesem Projekt direkt auf `main` arbeiten. Tests mit `npm.cmd test`. Details zu lokalen Modelltests und Grenzen stehen im [Prüfbericht](ABNAHME.md).
