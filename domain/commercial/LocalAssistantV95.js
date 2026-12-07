/** Local conversational intent resolver. No external service, inference about
 * talent, or access outside the already-authorized period projection. */
const normalize=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const intents=Object.freeze({
 metrics:/\b(minut\w*|point\w*|punt\w*|partid\w*|partit\w*|match\w*|game\w*|seanc\w*|sesion\w*|sessions?|assistanc\w*|asistenc\w*|attendance|victo\w*|wins?|losses|derrot\w*|estadistic\w*|statistic\w*|rebound\w*|rebote\w*)\b/,
 trend:/\b(evoluc\w*|evolution|progress\w*|trend\w*|tendenc\w*|millor\w*|mejor\w*|improv\w*|amelior\w*|compare\w*|compar\w*)\b/,
 review:/\b(revis\w*|falt\w*|pendien\w*|pendent\w*|missing|pending|review|verifi\w*|manqu\w*|proble\w*)\b/,
 action:/\b(accion\w*|action\w*|objecti\w*|objetiv\w*|goal\w*|hacer|fer|faire|next|proxim\w*|consej\w*|advice|consell\w*)\b/
});
const unsafeOrOutside=/\b(best|worst|mejor jugador|peor jugador|millor jugador|pitjor jugador|meilleur joueur|pire joueur|diagnos\w*|depres\w*|anxiet\w*|ansied\w*|predict\w*|pronostic\w*|lesion\w*|injur\w*)\b/;
export function localQuestionIntentV95(question){
 const q=normalize(question);
 if(!q||q.length>300||unsafeOrOutside.test(q))return "unsupported";
 const found=Object.entries(intents).filter(([,re])=>re.test(q)).map(([k])=>k);
 // Ambiguous requests need the user to select a topic, not a fabricated answer.
 return found.length===1?found[0]:found.length>1&&found.includes("trend")?"trend":found.length>1&&found.includes("review")?"review":"unsupported";
}
export function localAnswerV95(intent,{cards=[],facts=[],review=[],action}={}){
 if(intent==="metrics")return {cards:cards.filter(c=>c.value!==null),facts:[],action:null};
 if(intent==="trend")return {cards:[],facts:facts.filter(f=>["resultsFact","scoreFact","attendanceFact","playingFact","minutesComparison","teamTrend","trainingTrend"].includes(f.key)),action:null};
 if(intent==="review")return {cards:[],facts:review,action:null};
 if(intent==="action")return {cards:[],facts:[],action:action||null};
 return null;
}
