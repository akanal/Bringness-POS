// Pure policy for restaurant gift cards. No provider calls, persistence or public endpoints.
const RATE=500;
const cents=(n,{positive=false}={})=>{
 if(!Number.isSafeInteger(n)||n<(positive?1:0))throw new Error('INVALID_CENTS');
 return n;
};
export function restaurantGiftQuote(faceValueCents){
 cents(faceValueCents,{positive:true});
 const commissionCents=Number((BigInt(faceValueCents)*BigInt(RATE)+5000n)/10000n);
 return Object.freeze({currency:'EUR',faceValueCents,rateBasisPoints:RATE,
 commissionCents,restaurantShareCents:faceValueCents-commissionCents});
}
// Dates are Berlin calendar dates, not UTC timestamps. Default limitation date
// is calculated from the purchase year, subject to applicable exceptions.
function dateParts(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('INVALID_DATE');
 const d=new Date(s+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw Error('INVALID_DATE');
 return d;
}
export function standardGiftExpiry(purchaseDate){
 const year=dateParts(purchaseDate).getUTCFullYear();
 if(year<1900||year>9996)throw Error('INVALID_DATE');
 return (year+3)+'-12-31';
}
// Caller must establish actor company, verified payment, and usable legal status
// from persisted data and lock the voucher row before any actual write.
export function giftRedemption({issuerId,actorCompanyId,faceValueCents,remainingCents,amountCents,paymentVerified,usable}){
 if(typeof issuerId!=='string'||!issuerId||issuerId!==actorCompanyId)throw Error('ISSUER_MISMATCH');
 if(paymentVerified!==true||usable!==true)throw Error('NOT_REDEEMABLE');
 cents(faceValueCents,{positive:true});cents(remainingCents);cents(amountCents,{positive:true});
 if(remainingCents>faceValueCents||amountCents>remainingCents)throw Error('INSUFFICIENT_BALANCE');
 return Object.freeze({redeemedCents:amountCents,remainingCents:remainingCents-amountCents});
}
// Scheduler must deduplicate these per voucher and milestone in persistent storage;
// missed reminders are not sent in a burst, only the closest due milestone.
export function dueGiftReminder({today,expiry,remainingCents,paymentVerified,usable,sentDays=[]}){
 const days=(dateParts(expiry)-dateParts(today))/86400000;
 cents(remainingCents);
 if(!Array.isArray(sentDays)||sentDays.some(n=>![90,30,7].includes(n)))throw Error('INVALID_REMINDER_HISTORY');
 if(paymentVerified!==true||usable!==true||remainingCents===0||days<=0||days>90)return null;
 const milestone=days<=7?7:days<=30?30:90;
 return sentDays.includes(milestone)?null:milestone;
}
