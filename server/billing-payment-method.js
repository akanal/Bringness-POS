import {mollieFetch} from './mollie-request.js';

// Only explicitly supported choices may influence the provider payload.
export function billingPaymentMethod(value){
 if(value===undefined||value==='mollie')return null;
 if(value==='paypal')return 'paypal';
 throw Object.assign(new Error('Ungültige Zahlungsart'),{status:400});
}
export async function assertBillingPaymentMethod(method,plan,quote,{apiKey,request=mollieFetch}={}){
 if(!method)return;
 const query=new URLSearchParams({sequenceType:plan.billing_type==='monthly'?'first':'oneoff','amount[currency]':plan.currency,'amount[value]':(quote.grossCents/100).toFixed(2)});
 const response=await request('https://api.mollie.com/v2/methods?'+query,{headers:{Authorization:'Bearer '+apiKey}});
 if(!response.ok)throw Object.assign(new Error('Verfügbarkeit von PayPal konnte nicht geprüft werden. Bitte erneut versuchen.'),{status:502});
 const data=await response.json();
 if(!Array.isArray(data?._embedded?.methods)||!data._embedded.methods.some(item=>item.id===method))throw Object.assign(new Error('PayPal ist für diese Zahlung noch nicht freigeschaltet. Bitte PayPal im Mollie-Konto verbinden und für Abos aktivieren oder Mollie auswählen.'),{status:409});
}
