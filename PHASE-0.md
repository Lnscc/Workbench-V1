# Workbench V1 · Ausgangsstand

[Projektplan](PROJEKTPLAN.md) · Phase 0 · 14.12.2026

## Boarddaten übernehmen

Der Prototyp in [dist/index.html](dist/index.html) speichert mehrere Boards und den aktiven Index in IndexedDB (`lino-v1`, Store `boards`, Schlüssel `data`). Der Browserbestand gehört zum jeweiligen Profil und Ursprung. Die Historie für Rückgängig und Wiederholen besteht nur während der Sitzung.

1. Im ursprünglichen Browser jedes Board einzeln öffnen und unter **Exportieren → JSON** sichern. Bei gleichen Namen unterschiedliche Dateinamen wählen. Zusätzlich ein PNG zum visuellen Vergleich speichern.
2. Die JSON-Dateien separat aufbewahren. Am Ziel über den Boardnamen **Importieren** wählen. Nach einem Neustart Anzahl, Bilder, Notizen und Kommentare prüfen. Erst nach dieser Kontrolle ist die Übernahme bestätigt.
3. Eigene Bilder stehen als Daten-URLs im JSON. Die vier Beispielbilder stehen nur als Dateinamen darin. Beim Kopieren der App den gesamten Ordner `dist` mitnehmen. Der spätere .workbench-Export muss diese Bilder selbst enthalten.

## Wiederholbarer Referenztest

Getestet mit Node.js 24, Playwright 1.62.1 und installiertem Google Chrome. Im Repository einmalig bei fehlendem Playwright `npm install --no-save --no-package-lock playwright@1.62.1` ausführen. Anschließend:

```sh
node --test tests/legacy.cjs
```

Der Test nutzt zwei getrennte Browserkontexte und liefert die lokalen Dateien über abgefangene Anfragen aus. Er liest keine persönlichen Boards. Bei jedem Lauf werden die synthetischen Referenzen unter `test-results/legacy/` neu erzeugt. JSON enthält die bearbeitbaren Daten, PNG die visuelle Referenz. Die Ausgaben bleiben außerhalb von Git.

| Prüfung | Beobachtung |
| --- | --- |
| Zwei Boards mit gleichem Namen und abweichendem Text | Beide JSON-Exporte entsprechen einzeln den Eingaben. |
| Neustart der Seite | Original und beide Importe bleiben in der erwarteten Reihenfolge erhalten. |
| Übertragung in frischen Kontext mit derselben App | Alle vier Bildreferenzen und die eingebettete Grafik laden. Positionen, Texte, Farben, Kommentare und Favoriten bleiben erhalten. |
| Ungültiger Elementtyp | Fehlermeldung und unveränderter Bestand. |
| PNG | Signatur und 2144 × 1564 Pixel für beide Testboards geprüft. Keine automatische Pixelgleichheitsprüfung. |

Die Prüfung betrifft den bisherigen JSON-Austausch. Eine eigenständige .workbench-Datei, stabile IDs für die Migration und ein Test auf einem zweiten physischen Gerät stehen noch aus.

## KI-Zugang und Kostengrenze

Dokumentationsstand vom 14.12.2026. Es wurde kein Konto verbunden und keine Modellanfrage ausgeführt.

| Plattform | Erste Aktion | Offener Nachweis |
| --- | --- | --- |
| Lokaler Desktop | Eine Notiz in einen kurzen Bildprompt umformulieren | Lokale Anmeldung, ausdrückliche Kontingentfreigabe und erfolgreicher Textlauf mit berechtigtem Konto. |
| Lokal im Browser | Gleiche Textaktion über einen lokalen Anmelde- und Ausführungsdienst prüfen | Der statische Prototyp enthält diesen Dienst noch nicht. |
| Gehostete Webseite | Kopierbares Briefing weiterverwenden | Für entfernte Bereitstellung ist der Zugang gesondert mit OpenAI zu klären. |

[OpenAI für lokale Anwendungen](https://developers.openai.com/siwc/token-sharing-open-source) beschreibt die Voraussetzungen. Die [Vorschaugrenzen](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) schließen Bildgenerierung aus. Bildanalyse hängt vom Modell ab. Bild-, Video- und Audiogenerierung bleiben getrennte Integrationsaufgaben.

### Abnahme des ersten echten Textlaufs

1. Vor dem Test die [Kontingent- und Credit-Einstellungen](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) prüfen. Nur mit deaktivierter zusätzlicher Credit-Nutzung und geklärter Berechtigung starten. Keine automatische Umschaltung auf einen bezahlten API-Zugang.
2. Ausschließlich die synthetische Notiz „Rotes Boot im Morgennebel“ senden. Erwartet wird ein deutscher Bildprompt. Nach [Inferenz-Dokumentation](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) nur eine vollständig abgeschlossene Antwort übernehmen.
3. Limit und Abbruch mit simulierten Antworten testen, ohne Kontingent absichtlich aufzubrauchen. Bei Fehler bleibt das vorherige Ergebnis erhalten. Modell, Plattform und beobachteten Verbrauch dokumentieren, keine Zugangsdaten protokollieren.

**Entscheidung für den nächsten Schritt:** Die Editorarbeit kann mit den Referenzdaten beginnen. Der Live-Zugang bleibt bis zum Nachweis offen.