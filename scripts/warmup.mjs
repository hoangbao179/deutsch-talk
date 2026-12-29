import {schema} from '../server.mjs';
import {configuration,complete} from '../providers.mjs';
const config = configuration();
const start = performance.now();
const result = await complete({...config,output:80},fetch,[{role:'user',
  content:'Return JSON with corrected="Hello", feedback="", reply="Hello!". /no_think'}],schema,0,AbortSignal.timeout(180000));
if (!JSON.parse(result.content)?.reply) throw Error('Warmup failed');
console.log(config.name+' warmup OK '+Math.round(performance.now()-start)+'ms',result.tokens);
