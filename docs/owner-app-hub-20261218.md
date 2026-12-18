# Betreiber-App und zentrale App-Übersicht

Auftrag: Einstellungen → Apps bündelt Betreiber, Kellner und Fahrer. Bestehende persönliche Anmeldungen und serverseitige Rollenprüfung bleiben maßgeblich.

Die bisherige Liefer-App heißt Betreiber-App. Ihr normaler und installierter Start prüft zuerst die aktuelle Inhaberberechtigung und öffnet anschließend direkt die vorhandene Kasse für einen aktuell erlaubten Betrieb. Der gesonderte Einstieg ?install=1 bietet Installation und Push-Einstellungen; Benachrichtigungen öffnen mit ?view=lieferungen die Liefer-/Abholübersicht und bestehenden Bereit-/Abschlussaktionen. Die Kasse sowie Tische, Küche, Belege, Artikel und geschützte Einstellungen sind über direkte Links erreichbar. Es werden dieselben POS-Seiten verwendet, keine zweite Kassenimplementierung. Die bestehenden Modul-, Lizenz- und PIN-Prüfungen gelten weiterhin. Die PWA behält ihre Installationskennung und Startadresse; ihr Scope umfasst nun /pos/.

Der letzte Betrieb wird lokal als ID gespeichert und beim Öffnen ausschließlich aus der aktuell vom Server erlaubten Betriebsliste gewählt. Eine ausdrücklich erlaubte restaurantId im Link hat Vorrang. Tokens werden nicht in Navigationslinks oder Präferenzschlüsseln gespeichert. Bei Sitzungswechsel wird die vorhandene App gesperrt.

Die App-Übersicht verweist auf /service/ und /fahrer/ mit Installationshinweisen. Das Öffnen ersetzt keine persönliche Einladung oder Anmeldung und gewährt keine Inhaberrechte. Bestehende Mitarbeiter-/Fahrerverwaltung und Push-Zustimmungen bleiben bestehen.

Prüfungen: node --test tests/owner-app-hub.test.mjs (7 Fälle bestanden); Syntax der drei geänderten JavaScript-Dateien geprüft. Vollständige Projekt-CI separat am Pull Request prüfen. Keine echten Bestellungen, Konten, Zahlungen oder Push-Abonnements für die Abnahme erzeugt. Eine physische Handy-/PWA-Abnahme ist damit nicht nachgewiesen. Dieser Entwicklungsstand ist noch keine bestätigte Livebereitstellung.

Korrektur 18.12.2026: Die Betreiber-Kachel bietet „Kasse öffnen“ und einen separaten Installationseinstieg. Start verweigert ohne aktuelle Inhaberberechtigung, ohne Betrieb oder bei geänderter Sitzung; fremde Betriebspräferenzen werden verworfen. Manifest-ID und bestehende Installation bleiben erhalten. Sieben gezielte Prüfungen einschließlich Kassenstart, Installations-/Push-Ausnahmen und verweigertem Zugang bestanden. Erforderliche CI und Netcup-Bereitstellung folgen nach dem Commit.
