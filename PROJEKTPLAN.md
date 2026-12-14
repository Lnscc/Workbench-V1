# Workbench V1 · Projektplan

Stand 14.12.2026 · Planung für Web und Desktop

**Erstes nutzbares Ergebnis:** Ein vorhandenes Ideenboard in ein Projekt übernehmen, auf zwei Boards weiterarbeiten, einen Stand wiederherstellen und die Datei auf einem anderen Gerät inklusive Medien öffnen.

**Ziel für V1:** Auf derselben Arbeitsfläche lassen sich Ideen frei sammeln oder als Eingaben für wiederholbare KI-Workflows verbinden. Ein Beispiel für die Abnahme ist ein Kurzfilmprojekt. Eine Figur entsteht im Designboard, dient als Referenz im Storyboard und bleibt beim Weitergeben des Projekts erhalten.

## Prioritäten und Reihenfolge

Die Funktionen folgen den bisherigen Produktentscheidungen. Reihenfolge, erste Auslieferungsgrenze und technische Lösungswege sind Planungsvorschläge. Die Priorität bestimmt die Reihenfolge innerhalb von V1. Alle drei Stufen gehören zum Zielumfang.

| Phase | Priorität | Ergebnis | Voraussetzung |
| --- | --- | --- | --- |
| 0 | P0 | Bestehende Daten gesichert, KI-Zugang eingegrenzt | Bestehender Prototyp |
| 1 | P0 | Gemeinsamer Editor in Browser und Desktop-App | Testdaten aus 0 |
| 2 | P0 | Austauschbares Projekt mit Versionsverlauf | 1 |
| 3 | P1 | Vernetzte Boards und erste ausführbare KI-Aktion | 2 und geprüfter Zugang aus 0 für echte KI |
| 4 | P1 | Medienbibliothek, Gestaltung und Ausgabe | 2, parallel zu 3 möglich |
| 5 | P2 | Weitere KI-Werkzeuge und komplexe Workflows | 3 und 4 |
| 6 | P0 | Freigabeprüfung für die vollständige V1 | 3 bis 5 |

**P0** schützt Daten und sichert die Auslieferung. **P1** deckt den kreativen Arbeitsablauf ab. **P2** erweitert ihn um Spezialfunktionen. Bei Zeitdruck zuerst den Stand nach Phase 2 als Vorschau ausliefern. Für die vollständige V1 bleiben die späteren Phasen eingeplant. Ein Kalendertermin folgt nach dem ersten Durchlauf auf beiden Plattformen, sobald Aufwand und verfügbare Kapazität belastbarer sind.

## 0 · Bestand und Machbarkeit prüfen

Der lokale Prototyp in [dist/index.html](dist/index.html) vereint Oberfläche, Logik und Speicherung. Er enthält bereits mehrere Boards, Bilder, Notizen, Text, Farben, Kommentare, Favoriten, Zoom, Rückgängig/Wiederholen, PNG-Ausgabe und JSON-Austausch. Das KI-Briefing erstellt Text zum Kopieren. Der Zugriff auf ein Modell ist noch zu entwickeln.

- Ein Referenzboard mit allen bisherigen Elementtypen, Kommentaren, Favoriten und eigenen Bildern anlegen. JSON und PNG als Vergleich sichern. Vor Änderungen einen unveränderten Datenbestand für Rückfalltests behalten.
- Für bestehende Nutzer den Export am ursprünglichen Speicherort vorsehen. Jedes Board einzeln als JSON exportieren. Der Browserbestand in IndexedDB (`lino-v1`) wird nicht mit dem Repository übertragen.
- Parallel für Web und Desktop getrennt prüfen, ob eine Anmeldung mit bestehendem Abo eine konkrete Text- oder Bildaktion erlaubt. Modell, Kontingent, Zusatzkosten und Abbruch bei erschöpftem Kontingent dokumentieren. MCP nur bei einem konkreten Bedarf für externe Werkzeuge untersuchen.

**Abnahme:** Ein dokumentierter Testfall zeigt, welche Inhalte der Altbestand liefert. Pro Plattform steht fest, welche Aktion ohne zusätzliche API-Gebühren möglich ist oder welcher Nachweis fehlt. Bei offenem Zugang laufen die Editorarbeiten weiter. Testdaten und das kopierbare Briefing überbrücken die Lücke. Eine simulierte Antwort zählt nicht als funktionierende KI.

## 1 · Gemeinsamen Editor aufbauen

- Canvas, Projektdaten und Speicherzugriff schrittweise aus der HTML-Datei trennen. Beide Oberflächen verwenden dieselbe Bearbeitungslogik. Der Desktop greift auf lokale Projektordner zu, die Webversion auf Browserspeicher und Dateiimport.
- Stabile IDs für Projekte, Boards, Elemente, Medien und Verbindungen sowie eine Formatversion einführen. Darauf bauen spätere Verweise, Versionsstände und mögliche gemeinsame Bearbeitung auf.
- Obere Werkzeugleiste, Ebenen und Assets links, Canvas mittig, Eigenschaften rechts. Vorhandene Bedienung bewahren und Mehrfachauswahl ergänzen.

**Abnahme:** In beiden Anwendungen dasselbe Beispielboard öffnen, Bild verschieben, Notiz ändern, kommentieren, rückgängig machen, wiederholen und neu öffnen. Positionen und Inhalte stimmen überein.

## 2 · Projekte sichern und weitergeben

- Bibliothek mit Vorschauen, Ordnern und Favoriten erstellen. Mehrere Boards je Projekt über Seitenleiste und Tabs verwalten.
- Alte JSON-Boards einzeln importieren, auch mehrere in dasselbe Projekt. Die Historie beginnt mit dem ersten erfolgreichen Import. Aus einem lokalen Projektordner eine transportable `.workbench`-Datei mit Boards, Verweisen und allen benötigten Medien erstellen. Import legt eine unabhängige Kopie an.
- Automatisch speichern, regelmäßige Zwischenstände und benannte Speicherpunkte anlegen. Vor der Wiederherstellung den aktuellen Stand sichern. Vorschlag für den Austausch ist der aktuelle Stand ohne private Versionshistorie oder Zugangsdaten.

**Abnahme · erste Vorschau:** Referenzboard importieren, ein zweites Board hinzufügen, speichern, ändern und zurücksetzen. Das Projekt von Desktop zu einem frischen Browserprofil und zurück übertragen. Medien bleiben sichtbar, das Original bleibt unverändert. Zusatztest mit zwei gleichnamigen Boards, eingebetteten Bildern und den lokal referenzierten art0.jpg bis art3.jpg ohne Zugriff auf den alten Ordner. Speicherfehler müssen sichtbar sein. Beschädigte Dateien dürfen kein bestehendes Projekt überschreiben.

## 3 · Vom freien Board zum ersten KI-Workflow

- Verschachtelte Boards, Boardreferenzen und Projektübersicht ergänzen. Verbindungen zwischen Boards ermöglichen und auf dem Canvas ein- und ausblenden.
- Eine Auswahl per Kontextmenü verarbeiten und die Schnellaktion nachträglich als bearbeitbaren Node anzeigen. Derselbe Vorgang muss direkt über einen Node möglich sein. Mit einer nachgewiesenen Aktion beginnen, vorzugsweise aus Notizen einen verbesserten Prompt erstellen.
- Manuelle, automatische, bestätigungspflichtige und gesperrte Ausführung je Node umsetzen. Vorschlag für neue Nodes ist eine Rückfrage bei geänderten Eingaben. Zusätzliche Kosten standardmäßig sperren. Direkte Zyklen erkennen.

**Abnahme:** Eine Notiz aus Board A fließt in einen Prompt auf Board B. Nach einer Änderung reagiert jeder Modus wie eingestellt. Gesperrte Ergebnisse bleiben erhalten. Bei erschöpftem Kontingent endet der Lauf nachvollziehbar und ohne kostenpflichtigen Wechsel. Für die KI-Abnahme ist mindestens ein echter, autorisierter Durchlauf erforderlich.

## 4 · Kreative Arbeit und Medien ausbauen

| Reihenfolge | Arbeitspaket | Prüffall |
| --- | --- | --- |
| 4.1 | Projektbezogene und globale Medienbibliothek mit Ordnern, Unterordnern, Suche, Filtern, Favoriten und Tags | Dasselbe Bild in zwei Projekten verwenden. Eine exportierte Kopie funktioniert ohne globale Bibliothek. |
| 4.2 | GIF, Video, Audio, SVG, PDF, 3D-Modelle, Webseiten und Links ergänzen | Pro Typ eine Beispieldatei oder URL speichern und erneut öffnen. Fehlende Vorschauen kenntlich machen. |
| 4.3 | Formen, Pfeile, Freihandzeichnung, Rahmen, Gruppen, Tabellen, Checklisten, Lesezeichen und Vorher-Nachher-Regler | Eine Szene gruppieren, verschieben und nach dem Neustart zwei Varianten vergleichen. |
| 4.4 | Technical, Minimal, Blueprint und Studio anbieten. PNG-Ausgabe prüfen, JPEG und PDF ergänzen. | Themewechsel bewahrt das Layout. Statische Exporte zeigen korrekte Bildausschnitte und Texte. Für zeitbasierte Medien eine Standbildregel festlegen und prüfen. |

**Abnahme · kreative Beta:** Ein Moodboard aus eigenen und globalen Medien erstellen, per Workflow aus Phase 3 bearbeiten und als PNG, JPEG, PDF sowie bearbeitbares Projekt weitergeben.

## 5 · KI und wiederverwendbare Abläufe erweitern

1. **Bildarbeit** – Bildanalyse, positive und negative Prompts, Bildgenerierung, Bearbeitung, Hintergrundentfernung und Upscaling schrittweise anbinden. Nur passende Modelle anbieten. Ein Referenzbild durch die unterstützten Schritte führen und das Ergebnis vergleichen.
2. **Bewegtbild und Ton** – Video- und Audiogenerierung ergänzen. Jeweils einen Auftrag erfolgreich abschließen, einen abbrechen und das Ergebnis nach erneutem Öffnen abspielen.
3. **Workflow-Logik** – Variablen, Zusammenführen von Eingaben, Schalter, Bedingungen, Zufall, begrenzte Schleifen und Unterworkflows ergänzen. Mit einem Testlauf prüfen, dass nur der gewählte Zweig ausgeführt und ein Schleifenlimit eingehalten wird.
4. **Eigene Skripte** – Ausführung isolieren und Berechtigungen begrenzen. Importierte Projekte dürfen beim Öffnen keinen Code starten. Vor Freigabe mit einem fremden Testprojekt überprüfen.

**Abnahme:** Ein Charakterbild aus dem Designboard als Referenz für eine Storyboard-Variante nutzen, eine Sequenz erzeugen und das Projekt weitergeben. Fehlende Anbieterfunktionen pro Plattform ausweisen. Nicht verfügbare Funktionen bleiben offen, bis eine geeignete Integration geprüft ist.

## 6 · Freigabe für Web und Desktop

- Den vollständigen Ablauf vom alten JSON-Board bis zum Austausch des Kurzfilmprojekts auf beiden Plattformen wiederholen. Einen frischen Installationsstand sowie ein Update mit vorhandenen Projekten prüfen.
- Große Medien, fehlenden Speicherplatz, unterbrochene Speicherung, Netzwerkabbruch und ungültige Archive testen. Vor der Freigabe Ladezeiten und Speicherverbrauch an einem festen Referenzprojekt vergleichen.
- Kurzanleitung für Migration, Projektordner, Sicherung und Modellzugriff beilegen. Unterstützte Funktionen pro Plattform benennen.

**Freigabe:** Alle vereinbarten Abnahmeszenarien sind dokumentiert. Datenverlust, ungewollte Ausführung und unerwartete Gebühren blockieren die Freigabe. Bei offenen V1-Funktionen den Stand als Vorschau kennzeichnen oder den Umfang ausdrücklich neu vereinbaren.

## Bewusst zurückgestellt

Cloud-Synchronisation, gemeinsame Live-Bearbeitung, individuelle Themes, Plugins, Vorlagensystem und permanenter Board-Assistent. Die Projektdatei bleibt zunächst der Weg zum Austausch. Wiederverwendbare Unterworkflows sind Teil der Workflow-Logik.

## Erster Arbeitsblock

1. Zwei gleichnamige Testboards mit eigenen Bildern und Beispielbildern im Prototyp anlegen, einzeln exportieren und erwartete Inhalte festhalten.
2. Einen Importtest mit stabilen IDs und vollständigen Medien schreiben. Parallel den Abo-Zugang mit einer einzelnen Anfrage prüfen.
3. Das erste Board im gemeinsamen Editor auf beiden Plattformen öffnen, verändern und erneut laden. Erst nach erfolgreichem Vergleich die übrigen Funktionen übertragen.
