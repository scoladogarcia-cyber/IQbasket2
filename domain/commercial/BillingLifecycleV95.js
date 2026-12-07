/** Future server worker contract. Provider adapter must verify the signature,
 * retrieve canonical subscription state, validate account/subject authority and
 * reconcile the exact configured price before passing a snapshot here.
 * This module performs no API calls, grants, or payment state writes.
 */
const products=new Set(["TEAMS","COACHES","PLAYERS","FAMILIES"]);
const states=new Set(["TRIAL","ACTIVE","PAST_DUE","GRACE","SUSPENDED","CANCELLED"]);
const timestamp=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))?Date.parse(x):null;
export function billingSnapshotDecisionV95({verified=false,event,price,binding,previous=null,now=Date.now()}={}){
 if(verified!==true||!event?.eventId||!event.subscriptionId||!binding||!price||!products.has(price.productId))return {action:"DENY",reason:"UNVERIFIED_OR_UNMAPPED"};
 if(!["TEST","LIVE"].includes(event.environment)||event.environment!==price.environment||event.environment!==binding.environment||event.provider!==price.provider||event.provider!==binding.provider||event.subscriptionId!==binding.subscriptionId||event.priceId!==price.priceId||price.productId!==binding.productId||price.status!=="ACTIVE"||!Number.isSafeInteger(price.amountMinor)||price.amountMinor<=0||event.amountMinor!==price.amountMinor||event.currency!==price.currency||event.interval!==price.interval)return {action:"DENY",reason:"PRICE_OR_BINDING_MISMATCH"};
 const observedAt=timestamp(event.observedAt),periodEnd=timestamp(event.periodEnd),periodStart=timestamp(event.periodStart);
 if(!states.has(event.status)||observedAt===null||observedAt>now+300000)return {action:"RECONCILE",reason:"INVALID_SNAPSHOT"};
 if(previous?.eventId===event.eventId)return {action:"IGNORE",reason:"DUPLICATE"};
 if(previous&&timestamp(previous.observedAt)===null)return {action:"RECONCILE",reason:"INVALID_PREVIOUS"};
 if(previous&&observedAt<=timestamp(previous.observedAt))return {action:"RECONCILE",reason:"OUT_OF_ORDER"};
 if(["ACTIVE","TRIAL","GRACE"].includes(event.status)){
  if(periodEnd===null||periodStart===null||periodEnd<=periodStart||periodEnd<=now)return {action:"RECONCILE",reason:"INVALID_PERIOD"};
  if(event.status==="ACTIVE"&&event.paymentConfirmed!==true)return {action:"RECONCILE",reason:"PAYMENT_NOT_CONFIRMED"};
  if(event.status==="TRIAL"&&!(timestamp(event.trialEndsAt)>now))return {action:"RECONCILE",reason:"TRIAL_NOT_VERIFIED"};
  if(event.status==="GRACE"&&!(timestamp(event.graceEndsAt)>now))return {action:"RECONCILE",reason:"GRACE_NOT_VERIFIED"};
 }
 return {action:"APPLY_SERVER_TRANSACTION",status:event.status,productId:price.productId,periodStart:event.periodStart??null,periodEnd:event.periodEnd??null,trialEndsAt:event.trialEndsAt??null,graceEndsAt:event.graceEndsAt??null};
}
