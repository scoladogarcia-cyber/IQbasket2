/** No historical classification is inferred from provisional metadata. */
export const TRAINING_MODALITIES=Object.freeze(["TEAM","TECHNIFICATION"]);
export function confirmedTrainingModality(session={}){
 const meta=session?.metadata||{};
 return meta.session_kind_review==="REVIEWED"&&TRAINING_MODALITIES.includes(meta.session_kind)?meta.session_kind:null;
}
export function trainingModalityOptions(session={}){
 const old=confirmedTrainingModality(session);
 return [{value:"",selected:old===null},...TRAINING_MODALITIES.map(value=>({value,selected:value===old}))];
}
