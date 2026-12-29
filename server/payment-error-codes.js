const MAP=new Map([
["DELIVERY_ADDRESS_NOT_FOUND",["BRG-ADRESSE-01","Lieferadresse nicht eindeutig gefunden"]],
["DELIVERY_ADDRESS_UNAVAILABLE",["BRG-ADRESSE-02","Lieferadresse kann derzeit nicht geprüft werden; keine Zahlung gestartet"]],
["ONLINE_CHECKOUT_NOT_RELEASED",["BRG-PAY-01","Online-Zahlung für diesen Betrieb noch nicht eingerichtet"]],
["LIVE_MERCHANT_CONNECTION_REQUIRED",["BRG-PAY-01","Online-Zahlung für diesen Betrieb noch nicht eingerichtet"]],
["LIVE_PROFILE_REQUIRED",["BRG-PAY-01","Online-Zahlung für diesen Betrieb noch nicht eingerichtet"]],
["LIVE_PROFILE_NOT_VERIFIED",["BRG-PAY-02","Mollie-Profil des Betriebs ist noch nicht verifiziert"]],
["LIVE_PROFILE_CANNOT_RECEIVE_PAYMENTS",["BRG-PAY-02","Mollie-Profil des Betriebs kann noch keine Zahlungen empfangen"]],
["LIVE_PROVIDER_UNCERTAIN",["BRG-PAY-03","Mollie-Zahlungsstatus unklar; denselben Vorgang erneut abgleichen"]],
["LIVE_MERCHANT_MODE_MISMATCH",["BRG-PAY-03","Mollie-Modus (Test/Live) passt nicht zur Freigabe"]],
["LIVE_API_KEY_NOT_ALLOWED",["BRG-PAY-03","API-Keys sind nicht erlaubt; bitte Mollie-Konto per OAuth verbinden"]],
["LIVE_PAYMENT_AMOUNT_INVALID",["BRG-PAY-04","Zahlungsbetrag ungültig"]],
["EXPECTED_TOTAL_MISMATCH",["BRG-PAY-04","Betrag hat sich geändert; bitte Warenkorb erneut prüfen"]],
["LIVE_PAYMENT_NOT_FOUND",["BRG-PAY-05","Zahlung bei Mollie nicht gefunden"]],
["LIVE_PAYMENT_STATUS_MISMATCH",["BRG-PAY-06","Zahlungsstatus stimmt nicht mit der Bestellung überein"]],
["PAYMENT_FAILED",["BRG-PAY-07","Zahlung fehlgeschlagen; bitte erneut zahlen oder vor Ort zahlen"]],
["PAYMENT_EXPIRED",["BRG-PAY-08","Zahlung abgelaufen; bitte erneut zahlen oder vor Ort zahlen"]],
["PAYMENT_CANCELED",["BRG-PAY-09","Zahlung abgebrochen; bitte erneut zahlen oder vor Ort zahlen"]]]);
export function paymentErrorInfo(code){const h=MAP.get(String(code||""));return h?{errorCode:h[0],errorMessage:h[1]}:{errorCode:"BRG-PAY-99",errorMessage:"Online-Zahlung derzeit nicht möglich"};}
export const ONLINE_PAYMENT_NOT_SETUP=Object.freeze(paymentErrorInfo("ONLINE_CHECKOUT_NOT_RELEASED"));
