import {receiptLines} from './receipt-lines.js';
import crypto from 'node:crypto';
export const EINVOICE_VERSION='XRechnung-3.0.2-UBL-2.1';
const fail=message=>{throw Object.assign(Error(message),{status:422});};
const xml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function text(value,label,max=200){if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\uD800-\uDFFF]/u.test(value))fail(label+' fehlt oder ist ungültig.');return value.trim();}
function email(value,label){const v=text(value,label,254);if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v))fail(label+' ist ungültig.');return v;}
const amount=c=>{if(!Number.isSafeInteger(c)||Math.abs(c)>100000000000)fail('Rechnungsbetrag ist ungültig.');return (c<0?'-':'')+Math.floor(Math.abs(c)/100)+'.'+String(Math.abs(c)%100).padStart(2,'0');};
const tag=(name,value)=>'<cbc:'+name+'>'+xml(value)+'</cbc:'+name+'>';
const money=(name,c)=>'<cbc:'+name+' currencyID="EUR">'+amount(c)+'</cbc:'+name+'>';
const country=v=>{if(!['DE','DEU','Deutschland','Germany'].includes(String(v)))fail('Dieser E-Rechnungsweg unterstützt zunächst nur deutsche Unternehmen.');return 'DE';};
export function buildEInvoice(source,extra){
 if(!source?.receipt||!Array.isArray(source.items)||!Array.isArray(source.payments))fail('Gespeicherte Rechnungsdaten fehlen.');
 const r=source.receipt,s=r.merchant_snapshot,b=source.recipient;
 if(!s||!b||r.reversal||s.reversal||r.total_cents<=0)fail('Nur positive, bereits bezahlte Firmenrechnungen werden hier unterstützt.');
 if(!extra||typeof extra!=='object'||Array.isArray(extra)||Object.keys(extra).some(k=>!['buyerReference','buyerEmail','sellerContact','sellerPhone','sellerEmail','sellerCountry'].includes(k)))fail('Ungültige ergänzende E-Rechnungsangaben.');
 const details=s.documentDetails||{};
 const seller={name:text(s.businessName,'Name des Rechnungsstellers'),street:text(s.street,'Straße des Rechnungsstellers'),zip:text(s.postalCode,'PLZ des Rechnungsstellers',20),city:text(s.city,'Ort des Rechnungsstellers'),country:country(extra.sellerCountry),contact:text(s.contactName||extra.sellerContact,'Kontaktname des Rechnungsstellers'),phone:text(details.phone||extra.sellerPhone,'Telefon des Rechnungsstellers',60),email:email(details.email||extra.sellerEmail,'E-Mail des Rechnungsstellers'),vatId:String(s.vatId||'').replace(/\s/g,''),taxNumber:details.taxNumber||''};
 if(!seller.vatId&&!seller.taxNumber)fail('USt-IdNr. oder Steuernummer des Rechnungsstellers fehlt.');
 if(seller.vatId&&!/^DE\d{9}$/.test(seller.vatId))fail('Deutsche USt-IdNr. des Rechnungsstellers prüfen.');
 if(seller.taxNumber)text(seller.taxNumber,'Steuernummer',80);
 if(!seller.vatId)seller.id=text(source.companyId,'Feste Kennung des Rechnungsstellers',80);
 const buyer={name:text(b.name,'Name des Rechnungsempfängers'),street:text(b.street,'Straße des Rechnungsempfängers'),zip:text(b.postalCode,'PLZ des Rechnungsempfängers',20),city:text(b.city,'Ort des Rechnungsempfängers'),country:country(b.country),email:email(b.email||extra.buyerEmail,'E-Mail des Rechnungsempfängers'),vatId:String(b.vatId||'').replace(/\s/g,'')};
 if(buyer.vatId&&!/^DE\d{9}$/.test(buyer.vatId))fail('Deutsche USt-IdNr. des Rechnungsempfängers prüfen.');
 const reference=text(extra.buyerReference,'Käuferreferenz',100);
 const date=new Date(r.issued_at);if(!Number.isFinite(date.getTime()))fail('Rechnungsdatum fehlt.');
 const issueDate=date.toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}),number=text(r.receipt_number,'Rechnungsnummer',80);
 if(source.items.length<1||source.items.length>1000)fail('Die Rechnung muss 1 bis 1000 Positionen enthalten.');
 for(const i of source.items)if(!Number.isFinite(Number(i.quantity))||Number(i.quantity)<=0||!Number.isSafeInteger(Number(i.unit_price_cents))||Number(i.unit_price_cents)<0||![7,19].includes(Number(i.tax_rate_snapshot)))fail('Positionen mit negativen Mengen, unbekannter Steuerbehandlung oder besonderen Steuersätzen werden noch nicht unterstützt.');
 const lines=source.items.map(i=>receiptLines([i],r.sale_adjustment)[0]).map((i,n)=>{
  const quantity=String(Number(i.quantity));if(!/^\d+(?:\.\d{1,3})?$/.test(quantity))fail('Positionsmenge ist ungültig.');
  if(![i.grossCents,i.netCents,i.taxCents].every(Number.isSafeInteger)||i.netCents<0||i.taxCents<0||i.grossCents!==i.netCents+i.taxCents)fail('Steuerbeträge der gespeicherten Rechnung sind ungültig.');
  return {id:String(n+1),name:text(i.product_name_snapshot,'Artikelbezeichnung',500),quantity,net:i.netCents,tax:i.taxCents,gross:i.grossCents,rate:Number(i.tax_rate_snapshot)};
 });
 const net=lines.reduce((n,i)=>n+i.net,0),gross=lines.reduce((n,i)=>n+i.gross,0),tax=gross-net;
 if(gross!==Number(r.total_cents))fail('Positionssumme stimmt nicht mit der gespeicherten Rechnung überein.');
 const paid=source.payments.reduce((n,p)=>{if(!Number.isSafeInteger(Number(p.amount_cents))||Number(p.amount_cents)<0)fail('Zahlungsbetrag prüfen.');return n+Number(p.amount_cents);},0);
 if(paid!==gross)fail('Die Rechnung ist nicht vollständig bezahlt oder die Zahlungszuordnung ist unklar.');
 const groups=new Map();for(const i of lines){const g=groups.get(i.rate)||{rate:i.rate,net:0,tax:0};g.net+=i.net;g.tax+=i.tax;groups.set(i.rate,g);}
 for(const g of groups.values())if(Math.round(g.net*g.rate/100)!==g.tax)fail('Die Steuer-Rundung der bestehenden Rechnung entspricht nicht EN 16931. Die Rechnung muss vor einer E-Rechnung fachlich geprüft werden.');
 const address=p=>'<cac:PostalAddress>'+tag('StreetName',p.street)+tag('CityName',p.city)+tag('PostalZone',p.zip)+'<cac:Country>'+tag('IdentificationCode',p.country)+'</cac:Country></cac:PostalAddress>';
 const endpoint=p=>'<cbc:EndpointID schemeID="EM">'+xml(p.email)+'</cbc:EndpointID>';
 const taxCategory=rate=>'<cac:TaxCategory>'+tag('ID','S')+tag('Percent',rate)+'<cac:TaxScheme>'+tag('ID','VAT')+'</cac:TaxScheme></cac:TaxCategory>';
 const taxTotals=[...groups.values()].sort((a,b)=>a.rate-b.rate).map(g=>'<cac:TaxSubtotal>'+money('TaxableAmount',g.net)+money('TaxAmount',g.tax)+taxCategory(g.rate)+'</cac:TaxSubtotal>').join('');
 const supplierTax=(seller.vatId?'<cac:PartyTaxScheme>'+tag('CompanyID',seller.vatId)+'<cac:TaxScheme>'+tag('ID','VAT')+'</cac:TaxScheme></cac:PartyTaxScheme>':'')+(seller.taxNumber?'<cac:PartyTaxScheme>'+tag('CompanyID',seller.taxNumber)+'<cac:TaxScheme>'+tag('ID','FC')+'</cac:TaxScheme></cac:PartyTaxScheme>':'');
 const paymentCode=source.payments.every(p=>p.method==='cash')?'10':'1';
 const document='<?xml version="1.0" encoding="UTF-8"?>\n<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">'+
 tag('CustomizationID','urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0')+tag('ProfileID','urn:fdc:peppol.eu:2017:poacc:billing:01:1.0')+tag('ID',number)+tag('IssueDate',issueDate)+tag('InvoiceTypeCode','380')+tag('Note','Bereits vollständig bezahlt. Keine erneute Zahlung erforderlich.')+tag('DocumentCurrencyCode','EUR')+tag('BuyerReference',reference)+
 '<cac:AccountingSupplierParty><cac:Party>'+endpoint(seller)+(seller.id?'<cac:PartyIdentification>'+tag('ID',seller.id)+'</cac:PartyIdentification>':'')+'<cac:PartyName>'+tag('Name',seller.name)+'</cac:PartyName>'+address(seller)+supplierTax+'<cac:PartyLegalEntity>'+tag('RegistrationName',seller.name)+'</cac:PartyLegalEntity><cac:Contact>'+tag('Name',seller.contact)+tag('Telephone',seller.phone)+tag('ElectronicMail',seller.email)+'</cac:Contact></cac:Party></cac:AccountingSupplierParty>'+
 '<cac:AccountingCustomerParty><cac:Party>'+endpoint(buyer)+address(buyer)+(buyer.vatId?'<cac:PartyTaxScheme>'+tag('CompanyID',buyer.vatId)+'<cac:TaxScheme>'+tag('ID','VAT')+'</cac:TaxScheme></cac:PartyTaxScheme>':'')+'<cac:PartyLegalEntity>'+tag('RegistrationName',buyer.name)+'</cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>'+
 '<cac:Delivery>'+tag('ActualDeliveryDate',issueDate)+'</cac:Delivery><cac:PaymentMeans>'+tag('PaymentMeansCode',paymentCode)+'</cac:PaymentMeans>'+
 '<cac:TaxTotal>'+money('TaxAmount',tax)+taxTotals+'</cac:TaxTotal><cac:LegalMonetaryTotal>'+money('LineExtensionAmount',net)+money('TaxExclusiveAmount',net)+money('TaxInclusiveAmount',gross)+money('PrepaidAmount',paid)+money('PayableAmount',0)+'</cac:LegalMonetaryTotal>'+
 lines.map(i=>'<cac:InvoiceLine>'+tag('ID',i.id)+'<cbc:InvoicedQuantity unitCode="C62">'+i.quantity+'</cbc:InvoicedQuantity>'+money('LineExtensionAmount',i.net)+'<cac:Item>'+tag('Name',i.name)+'<cac:ClassifiedTaxCategory>'+tag('ID','S')+tag('Percent',i.rate)+'<cac:TaxScheme>'+tag('ID','VAT')+'</cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item><cac:Price>'+money('PriceAmount',i.net)+'<cbc:BaseQuantity unitCode="C62">'+i.quantity+'</cbc:BaseQuantity></cac:Price></cac:InvoiceLine>').join('')+'</Invoice>\n';
 const bytes=Buffer.from(document);return {xml:bytes,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),version:EINVOICE_VERSION,snapshot:{seller,buyer,reference,number,issueDate,lines,net,tax,gross,paid}};
}
