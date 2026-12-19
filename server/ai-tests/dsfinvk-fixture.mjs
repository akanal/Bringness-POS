import {dsfinvkSchema} from '../dsfinvk-export.js';
export function fixture(){
 const tables=Object.fromEntries(Object.keys(dsfinvkSchema).map(n=>[n,[]]));
 const root={Z_KASSE_ID:'SYNTHETIC-REGISTER',Z_ERSTELLUNG:'2026-12-19T20:00:00Z',Z_NR:'1'};
 const row=(name,values={})=>{const r=Object.fromEntries(dsfinvkSchema[name].map(c=>[c.name,'']));Object.assign(r,root,values);tables[name].push(r);return r;};
 row('cashpointclosing.csv',{Z_START_ID:'receipt-1',Z_ENDE_ID:'receipt-1',NAME:'Synthetic & Test GmbH',STRASSE:'Teststraße 1',PLZ:'10115',ORT:'Berlin',LAND:'DEU',USTID:'DE123456789',Z_SE_ZAHLUNGEN:'11,90',Z_SE_BARZAHLUNGEN:'11,90'});
 row('location.csv',{LOC_NAME:'Test',LOC_STRASSE:'Teststraße 1',LOC_PLZ:'10115',LOC_ORT:'Berlin',LOC_LAND:'DEU'});
 row('cashregister.csv',{KASSE_BRAND:'Bringness',KASSE_MODELL:'POS',KASSE_SERIENNR:'SYNTHETIC-ONLY',KASSE_SW_BRAND:'Bringness',KASSE_SW_VERSION:'test',KASSE_BASISWAEH_CODE:'EUR',KEINE_UST_ZUORDNUNG:'0'});
 row('tse.csv',{TSE_ID:'1',TSE_SERIAL:'a'.repeat(64),TSE_SIG_ALGO:'ecdsa-plain-SHA256',TSE_ZEITFORMAT:'unixTime',TSE_PD_ENCODING:'UTF-8',TSE_PUBLIC_KEY:'synthetic-not-a-real-key'});
 row('vat.csv',{UST_SCHLUESSEL:'1',UST_SATZ:'19,00',UST_BESCHR:'Allgemeiner Steuersatz'});
 row('businesscases.csv',{GV_TYP:'Umsatz',AGENTUR_ID:'0',UST_SCHLUESSEL:'1',Z_UMS_BRUTTO:'11,90',Z_UMS_NETTO:'10,00',Z_UST:'1,90'});
 row('payment.csv',{ZAHLART_TYP:'Bar',ZAHLART_NAME:'Barzahlung',Z_ZAHLART_BETRAG:'11,90'});
 row('cash_per_currency.csv',{ZAHLART_WAEH:'EUR',ZAHLART_BETRAG_WAEH:'11,90'});
 const receipt={BON_ID:'receipt-1'};
 row('transactions.csv',{...receipt,BON_NR:'1',BON_TYP:'Beleg',BON_NAME:'BN-2026-000001',BON_STORNO:'0',BON_START:'2026-12-19T10:00:00Z',BON_ENDE:'2026-12-19T10:01:00Z',BEDIENER_ID:'synthetic',UMS_BRUTTO:'11,90'});
 row('datapayment.csv',{...receipt,ZAHLART_TYP:'Bar',ZAHLART_NAME:'Barzahlung',ZAHLWAEH_CODE:'EUR',ZAHLWAEH_BETRAG:'11,90',BASISWAEH_BETRAG:'11,90'});
 row('lines.csv',{...receipt,POS_ZEILE:'1',ARTIKELTEXT:'Kaffee; "groß"\r\nÄÖÜ',GV_TYP:'Umsatz',INHAUS:'1',P_STORNO:'0',AGENTUR_ID:'0',ART_NR:'item-1',MENGE:'1,000',FAKTOR:'1',EINHEIT:'Stück',STK_BR:'11,90'});
 row('transactions_tse.csv',{...receipt,TSE_ID:'1',TSE_TANR:'1',TSE_TA_START:'1797674400',TSE_TA_ENDE:'1797674460',TSE_TA_VORGANGSART:'Kassenbeleg-V1',TSE_TA_SIGZ:'1',TSE_TA_SIG:'synthetic-signature'});
 row('transactions_vat.csv',{...receipt,UST_SCHLUESSEL:'1',BON_BRUTTO:'11,90',BON_NETTO:'10,00',BON_UST:'1,90'});
 row('lines_vat.csv',{...receipt,POS_ZEILE:'1',UST_SCHLUESSEL:'1',POS_BRUTTO:'11,90',POS_NETTO:'10,00',POS_UST:'1,90'});
 return tables;
}
