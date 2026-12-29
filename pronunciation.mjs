export function pronunciationGateway({fetcher, body, json, env=process.env}) {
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
    if(!local || env.PRONUNCIATION_ENABLED!=='true' || !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(url))
      return json(res,assess?403:200,{enabled:false,error:'Chỉ chấm trên máy local đã bật dịch vụ.'});
    if(assess){
      if(h['x-demo-request']!=='1')return json(res,403,{});
      if(Date.now()-start>=60000){count=0;start=Date.now();}
      if(busy||++count>12)return json(res,429,{error:'Đang bận, vui lòng thử lại sau.'});
      busy=true;
    }
    const controller=new AbortController();
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(assess?80000:2000)]);
    res.once('close',()=>controller.abort());
    try {
      const options={signal,redirect:'error'};
      if(assess){
        options.method='POST';
        options.headers={'X-Lingua':'1','X-Language':h['x-language']||'',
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
