// Only deliberately public seller identity/contact data; no billing-account or login data.
export const imprintSupplementFields={operatorName:160,legalForm:100,representative:160,registerCourt:160,registerNumber:80,supervisoryAuthority:240,economicId:80};
const clean=(value,max=254)=>typeof value==='string'&&!/[\p{Cc}\p{Cf}]/u.test(value)&&value.trim().length<=max?value.trim():'';
export function validateImprintSupplement(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!Object.hasOwn(imprintSupplementFields,key)))return null;
 const cleaned={};
 for(const [key,max] of Object.entries(imprintSupplementFields)){
  const input=value[key]??'';if(typeof input!=='string'||input.trim().length>max||/[\p{Cc}\p{Cf}]/u.test(input))return null;
  cleaned[key]=input.trim();
 }
 return cleaned;
}
export function deliveryImprint(billing,supplement){
 const b=billing||{},d=b.documentDetails||{},s=validateImprintSupplement(supplement??{})||{};
 const email=clean(d.email),phone=clean(d.phone,60);
 const details={
  businessName:clean(b.businessName,150),operatorName:s.operatorName||'',legalForm:s.legalForm||'',representative:s.representative||'',
  street:clean(b.street,200),postalCode:clean(b.postalCode,20),city:clean(b.city,100),country:clean(b.country,100),
  email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:'',phone:/^\+?[0-9 ()/.-]{6,60}$/.test(phone)?phone:'',
  vatId:clean(b.vatId,50),registerCourt:s.registerCourt||'',registerNumber:s.registerNumber||'',supervisoryAuthority:s.supervisoryAuthority||'',economicId:s.economicId||''
 };
 // Core data presence is not a legal review: register/representative/etc. depend on the merchant.
 const required=['businessName','operatorName','legalForm','street','postalCode','city','country','email','phone'];
 const missing=required.filter(key=>!details[key]);if(Boolean(details.registerCourt)!==Boolean(details.registerNumber))missing.push(details.registerCourt?'registerNumber':'registerCourt');
 return {details,missing,coreComplete:missing.length===0};
}
