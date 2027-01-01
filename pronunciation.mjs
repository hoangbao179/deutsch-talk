import {timingSafeEqual} from 'node:crypto';

function authorized(header, token) {
  if (!token || !/^[!-~]{32,128}$/.test(token)) return false;
  const actual=Buffer.from(header||''), expected=Buffer.from('Bearer '+token);
  return actual.length===expected.length && timingSafeEqual(actual,expected);
}

export function pronunciationGateway({fetcher, body, json, env=process.env,timeoutMs=80000}) {
  let busy=false, count=0, start=Date.now();
  const url=env.PRONUNCIATION_URL || 'http://127.0.0.1:8003';
  return async (req,res,path)=>{
    const h=req.headers;
    const assess=path==='/api/pronunciation/assess' && req.method==='POST';
    if(!assess && !(path==='/api/pronunciation/capabilities' && req.method==='GET'))
      return json(res,404,{});
    const local=['localhost','127.0.0.1'].some(name=>h.host===name+':'+req.socket.localPort)
      && (!h.origin || h.origin==='http://'+h.host)
      && !Object.keys(h).some(k=>k==='forwarded'||k.startsWith('x-forwarded-'));
    const origin=env.PRONUNCIATION_PUBLIC_ORIGIN;
    const token=env.PRONUNCIATION_PUBLIC_TOKEN;
    const tunnel=env.PRONUNCIATION_PUBLIC_LICENSE_CONFIRMED==='true'
      && /^[!-~]{32,128}$/.test(token||'') && !!origin && /^https:\/\/[a-z0-9-]+\.ngrok-free\.app$/.test(origin)
      && 'https://'+h.host===origin && (h.origin===origin || (!assess && !h.origin));
    if(!(local||tunnel) || env.PRONUNCIATION_ENABLED!=='true' || !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(url))
      return json(res,assess?403:200,{enabled:false,error:'Chưa bật chấm phát âm tại địa chỉ này.'});
    if(tunnel && !authorized(h.authorization,token))
      return json(res,assess?401:200,{enabled:false,requiresToken:true,error:'Cần mã truy cập để chấm phát âm.'});
    if(assess){
      if(h['x-demo-request']!=='1')return json(res,403,{});
      if(Date.now()-start>=60000){count=0;start=Date.now();}
      if(busy||++count>12)return json(res,429,{error:'Đang bận, vui lòng thử lại sau.'});
      busy=true;
    }
    const controller=new AbortController();
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(assess?timeoutMs:2000)]);
    res.once('close',()=>controller.abort());
    try {
      const options={signal,redirect:'error'};
      if(assess){
        options.method='POST';
        options.headers={'X-Lingua':'1','X-Language':h['x-language']||'',
          'X-Original':h['x-mode']==='free-speech' ? (h['x-original']||'') : '',
          'X-Reference':h['x-reference']||'','X-Mode':h['x-mode']||''};
        options.body=await body(req,6*1024*1024,signal);
      }
      const response=await fetcher(url+(assess?'/assess':'/capabilities'),options);
      return json(res,response.status,await response.json());
    } catch(e){
      return json(res,assess?(e.status||503):200,{enabled:false,error:e.status?e.message:'Dịch vụ phát âm chưa sẵn sàng.'});
    } finally {
      if(assess)busy=false;
    }
  };
}
