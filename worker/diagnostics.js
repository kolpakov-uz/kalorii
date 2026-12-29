import '../food-diagnostics.js';

// One trace per authenticated food request, ordered by start, never persisted.
export function foodTrace(){
 const rows=[];
 return {
  begin(provider,model){
   const row={provider,model,start:Date.now(),reason:'interrupted'};
   rows.push(row);
   return (reason,http=0)=>{
    row.reason=reason;row.http=http;row.ms=Date.now()-row.start;
   };
  },
  snapshot(){return rows.slice(0,8).map(row=>FoodDiagnostics.clean({...row,ms:row.ms??Date.now()-row.start}))}
 };
}

// Classify provider errors locally. Never return the original error or excerpts.
export function rejection(status,body,otherwise='ai_request'){
 const error=body?.error;
 const message=typeof error?.message==='string'?error.message.slice(0,3000):'';
 if(status===400){
  if(/too many states|schema.{0,120}(?:too complex|too large|too deep|exceeds.{0,40}limit)/i.test(message))return 'schema_complex';
  if(/api key (?:not valid|expired|is invalid)/i.test(message)||
    Array.isArray(error?.details)&&error.details.some(d=>d?.reason==='API_KEY_INVALID'))return 'key_invalid';
  if(/response[_ ]?(?:json[_ ]?)?schema|invalid (?:json )?schema/i.test(message))return 'schema_invalid';
  if(/context length|input token count|token limit/i.test(message))return 'input_limit';
  if(error?.status==='INVALID_ARGUMENT')return 'invalid_argument';
 }
 return ({401:'ai_access',402:'ai_billing',403:'ai_access',404:'ai_model',408:'timeout',413:'input_limit',429:'rate'})[status]||
  (status>=500?'unavailable':otherwise);
}
