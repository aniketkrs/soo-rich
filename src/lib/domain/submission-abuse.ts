/** The browser wall clock is not a trusted duration. Never reject a person for clock drift. */
export function submissionAbuseSignals(input:{website?:string;formLoadedAt?:number;formElapsedMs?:number},recentCount:number){
  const reasons:string[]=[],blocked:string[]=[];
  if(input.website?.trim()){
    reasons.push("honeypot_nonempty");blocked.push("honeypot_nonempty");
  }
  if(typeof input.formElapsedMs==="number"&&Number.isFinite(input.formElapsedMs)&&input.formElapsedMs>=0&&input.formElapsedMs<900){
    reasons.push("monotonic_elapsed_too_short");blocked.push("monotonic_elapsed_too_short");
  } else if(input.formElapsedMs===undefined&&input.formLoadedAt!==undefined){
    // Old clients supplied a wall-clock epoch; diagnostic only, as local clock/zone
    // changes can make a legitimate multi-step quiz look instantaneous or negative.
    reasons.push("legacy_client_clock_ignored");
  }
  if(recentCount>=8){reasons.push("server_signup_burst");blocked.push("server_signup_burst");}
  return {botBurst:blocked.length>0,reasons};
}
