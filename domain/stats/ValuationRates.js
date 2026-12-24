/** Shared time normalization. Missing observations or zero minutes have no rate. */
export function ratePer40(total,minutes){
 return Number.isFinite(total)&&Number.isFinite(minutes)&&minutes>0?40*total/minutes:null;
}
