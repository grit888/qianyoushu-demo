(function(root){
  'use strict';
  const KEY='qys_model_config_v1';
  function preset(provider) {
    return provider==='minimax'?{baseUrl:'https://api.minimax.cn/v1',model:'MiniMax-M4'}:{baseUrl:'',model:''};
  }
  function normalize(input){
    if(!input||typeof input!=='object')throw Error('模型配置无效。');
    const baseUrl=String(input.baseUrl||'').trim(),model=String(input.model||'').trim(),apiKey=String(input.apiKey||'').trim();
    let url;try{url=new URL(baseUrl)}catch{throw Error('接口地址无效。')}
    const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if(url.protocol!=='https:'&&!(local&&url.protocol==='http:'))throw Error('外部接口必须使用 HTTPS。');
    if(!local&&!apiKey)throw Error('请填写模型服务的 API Key。');
    if(/[\r\n]/.test(apiKey))throw Error('API Key 格式无效。');
    if(url.username||url.password||url.search||url.hash||baseUrl.length>300||model.length<1||model.length>120||apiKey.length>500)throw Error('模型配置字段无效。');
    return {provider:String(input.provider||'custom').slice(0,40),baseUrl,model,apiKey};
  }
  function endpoint(cfg){const url=new URL(normalize(cfg).baseUrl),path=url.pathname.replace(/\/+$/,'');url.pathname=path.endsWith('/chat/completions')?path:path+'/chat/completions';return url.href}
  function testRequest(cfg){const c=normalize(cfg);return{url:endpoint(c),headers:{'Content-Type':'application/json',...(c.apiKey?{Authorization:'Bearer '+c.apiKey}:{})},body:{model:c.model,messages:[{role:'user',content:'请只回复一个字：好'}],max_tokens:10}}}
  function save(storage,cfg){const c=normalize(cfg);storage.setItem(KEY,JSON.stringify(c));return c}
  function load(storage){try{const raw=storage.getItem(KEY);return raw?normalize(JSON.parse(raw)):null}catch{return null}}
  function clear(storage){storage.removeItem(KEY)}
  async function test(cfg,transport,timeoutMs=12000){
    let timer;
    const controller=new AbortController();
    try{
      const req=testRequest(cfg);
      const timeout=new Promise(resolve=>{
        timer=setTimeout(()=>{resolve(null);controller.abort()},Math.max(1,Math.min(90000,timeoutMs)));
      });
      const response=await Promise.race([transport(req,controller.signal),timeout]);
      if(!response)return {ok:false,message:'连接超时，请检查地址、网络和服务状态。'};
      if(!Number.isInteger(response.status)||response.status<200||response.status>=300){
        const code=Number.isInteger(response.status)?response.status:0;
        return {ok:false,message:'模型服务返回 HTTP '+code+'。'+([401,403].includes(code)?'请核对密钥和模型权限。':'')};
      }
      const text=response.json?.choices?.[0]?.message?.content;
      if(typeof text!=='string'||!text.trim()||(cfg.apiKey&&text.includes(cfg.apiKey)))return {ok:false,message:'模型服务未返回有效回答。'};
      return {ok:true,text:text.trim()};
    }catch{return {ok:false,message:'无法连接，请检查网络、接口地址和服务商的浏览器跨域设置。'}}
    finally{clearTimeout(timer)}
  }
  root.QYSModelConfig=Object.freeze({KEY,preset,normalize,endpoint,testRequest,save,load,clear,test});
})(globalThis);
