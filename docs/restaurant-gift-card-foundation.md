# Restaurant-Gutscheine – gesperrte Grundlage

Restaurant ist Aussteller und erhält später die Zahlung direkt über seinen eigenen Zahlungsanbieter. Bringness verwahrt keinen Guthabenbetrag. Keine Zahlung, Gutscheinausgabe oder Einlösung ist in diesem ersten Baustein implementiert. Kein echter Gutschein darf ausgegeben werden. Bestehende POS- und Marktplatzzahlungen unverändert.

Die neue API meldet ausschließlich den gesperrten Zustand; sämtliche anderen Anfragen an ihren Namensraum werden abgelehnt. Der reine Freigabeprüfer verlangt künftig explizite globale und Händlerfreigabe, Verifizierung und ein konfiguriertes Limit offener Guthaben. Ein Geldbetrag wird ausschließlich in ganzen Cent verarbeitet. Keine feste Limitvorgabe entschieden.

Noch offen: transaktionale Speicherung und Prüfung der Freigaben und offenen Beträge inklusive reservierter Zahlungen, separate Superadmin-Berechtigung mit Audit, Händlerentwürfe und Standardmotiv, authentisierte Anbieterzahlung und idempotente Ausgabe erst nach bestätigter Zahlung, sichere Codes, Einlösung/Restguthaben, E-Mail-Erinnerung, Schließungsprozess, erst danach rechtlich geprüfte Vertragsbedingungen und Verkaufsfreigabe. Verkaufssperre darf bestehende Einlösemöglichkeiten nicht ohne besonderen Grund verändern. Das reine Prüfmodul darf nicht als alleinige Transaktionssicherung eingesetzt werden.
