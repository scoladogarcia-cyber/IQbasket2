/** Explicit bulk action: never infer attendance from a roster or overwrite
 * historical/previously entered minutes. The trainer must confirm participation.
 */
export function fillMissingTrainingMinutes(draft){
 const duration=draft?.duration;
 if(typeof duration!=="number"||!Number.isInteger(duration)||duration<1||duration>600||draft.id)return 0;
 let count=0;
 for(const p of draft.people||[]){
  if(!p.participantId&&(p.minutes===null||p.minutes===undefined)){p.minutes=duration;count++;}
 }
 return count;
}
export function canFillTrainingMinutes(draft){
 return !draft?.id&&Number.isInteger(draft?.duration)&&draft.duration>=1&&draft.duration<=600&&Array.isArray(draft.people)&&draft.people.some(p=>!p.participantId&&p.minutes==null);
}
