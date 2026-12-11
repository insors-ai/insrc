/** Browser-safe presentation key only; never ownership or admission authority. */
const fields = ['repoKey', 'sessionId', 'originTurnId', 'requestId', 'requestHash'] as const;
export function qaHistoryKey(input: unknown): string | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const keys = Reflect.ownKeys(input);
  if (keys.some(k => typeof k !== 'string' || !fields.includes(k as typeof fields[number]) && k !== 'viewGeneration')) return undefined;
  const values: string[] = [];
  for (const field of fields) {
    const d = Object.getOwnPropertyDescriptor(input, field);
    if (!d || !('value' in d) || typeof d.value !== 'string' || d.value.length > 2048 || [...d.value].length > 1024 || !/\S/.test(d.value)) return undefined;
    values.push(d.value);
  }
  if (!/^[a-f0-9]{64}$/.test(values[4]!)) return undefined;
  return JSON.stringify(values);
}
export function qaHistoryKeySource(): string { return String.raw`function(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  var fields=['repoKey','sessionId','originTurnId','requestId','requestHash'],keys=Reflect.ownKeys(input),values=[];
  if(keys.some(function(k){return typeof k!=='string'||fields.indexOf(k)<0&&k!=='viewGeneration';}))return null;
  for(var i=0;i<fields.length;i++){var d=Object.getOwnPropertyDescriptor(input,fields[i]);if(!d||!('value'in d)||typeof d.value!=='string'||d.value.length>2048||Array.from(d.value).length>1024||!(/\S/).test(d.value))return null;values.push(d.value);}
  if(!(/^[a-f0-9]{64}$/).test(values[4]))return null;
  return JSON.stringify(values);
}`; }
