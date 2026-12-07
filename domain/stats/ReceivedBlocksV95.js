/** Observed aggregate: missing is not zero; never infer blocked shots from misses. */
export function receivedBlocksTotalV95(rows){
 if(!Array.isArray(rows)||!rows.length)return null;
 let sum=0;
 for(const row of rows){
  const value=row?.blocks_received??row?.blocksReceived;
  if(value===null||value===undefined||value===""||typeof value==="boolean"||!Number.isSafeInteger(Number(value))||Number(value)<0)return null;
  sum+=Number(value);
  if(!Number.isSafeInteger(sum))return null;
 }
 return sum;
}
