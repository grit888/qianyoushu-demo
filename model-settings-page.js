(function(root){
  'use strict';
  const model=root.QYSModelConfig,$=id=>document.getElementById(id);
  const provider=$('model-provider'),base=$('model-base-url'),name=$('model-name'),key=$('model-api-key');
  const remember=$('model-remember'),status=$('model-status'),test=$('model-test');
  let generation=0,testing;
  function invalidate(){
    generation++;testing?.abort();testing=null;test.disabled=false;
    root.QYSMonthlyCloseUI?.cancel();
  }
  function load(){
    const session=model.load(root.sessionStorage),persistent=model.load(root.localStorage);
    const cfg=session||persistent;
    if(!cfg)return;
    provider.value=cfg.provider;base.value=cfg.baseUrl;name.value=cfg.model;key.value=cfg.apiKey;
    remember.checked=!session&&!!persistent;
    status.textContent=remember.checked?'当前使用此浏览器长期保存的配置。取消勾选后重新保存，可改为仅本标签页使用。':'已加载当前标签页的配置。';
  }
  function read(){return model.normalize({provider:provider.value,baseUrl:base.value,model:name.value,apiKey:key.value})}
  provider.onchange=()=>{
    invalidate();
    const defaults=model.preset(provider.value);
    base.value=defaults.baseUrl;name.value=defaults.model;key.value='';
    status.textContent='地址和模型名称可修改。切换服务后请重新填写密钥并保存。';
  };
  base.oninput=()=>{
    invalidate();
    if(key.value){key.value='';status.textContent='地址已更改，已清空输入框中的密钥。请核对地址后重新填写。'}
    else status.textContent='地址尚未保存。';
  };
  for(const node of [key,name,remember])node.oninput=()=>{invalidate();status.textContent='配置尚未保存。'};
  $('model-settings-form').onsubmit=event=>{
    event.preventDefault();invalidate();
    let cfg;
    try{cfg=read()}catch(error){status.textContent=error.message;return}
    try{
      const [target,other]=remember.checked?[root.localStorage,root.sessionStorage]:[root.sessionStorage,root.localStorage];
      model.save(target,cfg);
      model.clear(other);
      status.textContent=remember.checked?'已选择长期保存在此浏览器。':'配置已保存在当前标签页，刷新后可继续使用。';
    }catch{status.textContent='保存未完成，请检查浏览器存储权限后重试。'}
  };
  test.onclick=async()=>{
    if(testing)return;
    let cfg;
    try{cfg=read()}catch(error){status.textContent=error.message;return}
    const ticket=++generation;
    const controller=testing=new AbortController();
    test.disabled=true;status.textContent='正在测试连接…';
    try{
      const result=await model.test(cfg,async(request,signal)=>{
        signal.addEventListener('abort',()=>controller.abort(),{once:true});
        const response=await fetch(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(request.body),
          redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
        let json=null;
        try{json=await response.json()}catch{}
        return {status:response.status,json};
      });
      if(ticket===generation)status.textContent=result.ok?'连接成功，模型已返回测试回答。':'连接失败。'+result.message;
    }finally{if(ticket===generation){testing=null;test.disabled=false}}
  };
  $('model-clear').onclick=()=>{
    invalidate();
    key.value='';$('model-settings-form').reset();
    try{
      model.clear(root.sessionStorage);model.clear(root.localStorage);
      status.textContent='已清除当前标签页和浏览器长期保存的模型配置。';
    }catch{status.textContent='未能完全清除，请检查浏览器存储权限。'}
  };
  root.addEventListener('storage',event=>{
    if(event.key===model.KEY||event.key===null){
      invalidate();
      if(!model.load(root.sessionStorage)){
        key.value='';
        status.textContent='其他标签页更改了模型配置，请核对后再使用。';
      }
    }
  });
  root.QYSModelSettingsUI=Object.freeze({refresh:load});load();
})(globalThis);
