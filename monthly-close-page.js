(function(root){
  'use strict';
  const app=root.QYSDemoData,consumption=root.QYSConsumption,model=root.QYSMonthlyClose;
  const $=id=>document.getElementById(id);
  const money=c=>c==null?'待填写':(c<0?'−':'')+'¥'+(Math.abs(c)/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const amount=c=>c==null?'':(c/100).toFixed(2);
  const scopeInput=$('monthly-scope'),monthInput=$('monthly-month'),opening=$('monthly-opening'),actual=$('monthly-actual');
  const status=$('monthly-close-status'),explain=$('monthly-explain'),result=$('monthly-explain-result');
  const reasons={unconfigured:'未配置模型，未发送数据。',auth:'模型服务拒绝认证，请检查密钥和访问权限。',
    limit:'模型服务限流或额度不足。',service:'模型服务返回错误，请检查接口与模型名称。',timeout:'模型请求超时。',
    network:'连接失败，请检查网络及服务商的浏览器跨域设置。',format:'模型返回格式不符合要求。'};
  let scope,month,snapshot,generation=0,active;
  function fill(select,choices,wanted){
    select.replaceChildren();
    for(const [key,label] of choices){
      const option=document.createElement('option');
      option.value=key;option.textContent=label;select.append(option);
    }
    select.value=choices.some(([key])=>key===wanted)?wanted:choices[0]?.[0]||'';
  }
  function parseMoney(input){
    const value=input.value.trim();
    if(!value)return null;
    if(!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(value)){
      input.setAttribute('aria-invalid','true');
      throw Error('余额请填写非负金额，整数最多 8 位，最多两位小数。');
    }
    const [whole,part='']=value.split('.');
    return Number(whole)*100+Number(part.padEnd(2,'0'));
  }
  function config(){
    return root.QYSModelConfig?.load(root.sessionStorage)||root.QYSModelConfig?.load(root.localStorage);
  }
  function cancel(){
    generation++;
    active?.abort();active=null;
    result.textContent='';result.hidden=true;
    explain.disabled=!month;explain.textContent='生成本月解读';
  }
  function card(name,value,tone=''){
    const box=document.createElement('div'),label=document.createElement('span'),strong=document.createElement('strong');
    label.textContent=name;strong.textContent=value;box.className=tone;
    box.append(label,strong);$('monthly-close-summary').append(box);
  }
  function draw(close){
    const c=close;
    $('monthly-close-summary').replaceChildren();
    card('理论期末余额',c.unresolved?'待核实':money(c.theoreticalBalance),'balance');
    card('实际期末余额',money(c.actualBalance),'balance');
    card('余额差额 · 实际减理论',c.unresolved?'待核实':c.difference==null?'未核对':money(c.difference),
      c.status==='matched'&&!c.pending?'matched':c.status==='difference'?'over':'balance');
    card('收入 · 不含转账',money(c.income));
    card('原始消费',money(c.grossExpense));
    card('原单已确认退款 / 回款',money(c.offsets));
    card('实际承担消费',money(c.netExpense));
    card('预算差额',c.budgetDifference==null?'未设置':c.budgetDifference<0?'超支 '+money(-c.budgetDifference):'剩余 '+money(c.budgetDifference),c.budgetDifference<0?'over':'');
    card('本月退款到账',money(c.refundIn));
    card('转账流入 · 含代付回款',money(c.transferIn));
    card('转账流出',money(c.transferOut));
    card('待核对',c.pending+' 笔');
    const dates=c.coverage.first?c.coverage.first+' 至 '+c.coverage.last:'本月无交易明细';
    $('monthly-coverage').textContent=dates+'。仅核对已纳入的流水，未覆盖的账户和日期会产生差额。'+
      (scope==='imports'?'多个来源可能记录同一笔交易，请核实范围。':'')+
      (c.pending?'还有未核对记录，余额仅作暂算。':'')+
      (c.unresolved?'有微信退款无法确定到账月，暂停余额核对。':'');
    $('monthly-formula').textContent=c.unresolved?'请先对照原始账单核实退款月份。':
      '余额变动 = 收入 − 原始消费 + 当月退款到账 + 转入 − 转出 = '+money(c.cashChange)+'。'+
      (c.openingBalance==null?'填写期初余额后可计算理论期末余额。':money(c.openingBalance)+' + ('+money(c.cashChange)+') = '+money(c.theoreticalBalance)+'。');
    const cfg=config();
    $('monthly-model-note').textContent=cfg?'按下生成后，将本月汇总直接发送至 '+new URL(cfg.baseUrl).host+'。使用你配置的模型，可能产生费用。':'未配置模型。点击生成可查看本机规则摘要，无外部请求。';
    $('monthly-preview').textContent=JSON.stringify(summaryForTransport(root.QYSAISummary.buildRequest(c)),null,2);
    return c;
  }
  function summaryForTransport(summary){return {currency:'CNY',amountUnit:'分',...summary}}
  function read(){
    if(!month)throw Error('所选范围没有可核对的月份。');
    opening.setAttribute('aria-invalid','false');actual.setAttribute('aria-invalid','false');
    return model.fromLedger(snapshot,month,scope,parseMoney(opening),parseMoney(actual));
  }
  function redraw(message){
    try{
      const c=draw(read());
      status.textContent=message|| (c.status==='matched'?'所选流水计算的余额相符。':c.status==='difference'?'余额有差额，请核对遗漏的收支、转账及退款。':'填写期初和期末余额即可核对。');
      return c;
    }catch(error){
      status.textContent=error.message;
      $('monthly-close-summary').replaceChildren();
      for(const id of ['monthly-formula','monthly-preview','monthly-coverage','monthly-model-note'])$(id).textContent='';
      return null;
    }
  }
  function refresh(){
    cancel();
    if(!app||app.isLocked())return;
    snapshot=app.capture();
    const current=root.QYSWorkspace?.current();
    fill(scopeInput,consumption.scopes(snapshot),current?.scope||scope);
    scope=scopeInput.value;
    const history=model.history(snapshot).filter(item=>item.scope===scope);
    const months=[...new Set([...consumption.monthsFor(snapshot,scope),...history.map(item=>item.month)])].sort().reverse();
    fill(monthInput,months.map(m=>[m,m+(model.find(snapshot,scope,m)?' · 已保存':'')]),current?.month||month);
    month=monthInput.value;
    const saved=model.find(snapshot,scope,month);
    opening.value=amount(saved?.openingCents);actual.value=amount(saved?.actualCents);
    explain.disabled=$('monthly-save').disabled=!month;
    $('monthly-history').textContent=history.length?'已保存 '+history.length+' 个月的余额。切换月份可回看，汇总按当前账单重新计算。':'分别保存每个账单范围和月份的余额。';
    redraw(saved?'已加载 '+month+' 保存的余额。':'');
  }
  function change(){
    scope=scopeInput.value;month=monthInput.value;
    root.QYSWorkspace?.choose(scope,month);
    refresh();
  }
  scopeInput.onchange=monthInput.onchange=change;
  opening.oninput=actual.oninput=()=>{cancel();redraw()};
  $('monthly-save').onclick=()=>{
    cancel();
    const c=redraw();
    if(!c)return;
    try{
      const next=app.capture(),signature=app.signature();
      model.save(next,{scope,month,openingCents:c.openingBalance,actualCents:c.actualBalance});
      next.demo.audit.unshift({time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),text:'保存月结 '+month});
      app.restore(next,signature);
      refresh();
      status.textContent=month+' 月结已保存。'+(c.status==='incomplete'?'余额尚未填全。':c.status==='unresolved'?'退款月份待核实。':'余额差额 '+money(c.difference)+'。');
    }catch(error){status.textContent=error.message}
  };
  explain.onclick=async()=>{
    if(active||!month)return;
    cancel();
    const close=redraw();
    if(!close)return;
    const ticket=generation;
    active=new AbortController();
    const controller=active;
    explain.disabled=true;explain.textContent='正在生成…';
    try{
      const cfg=config();
      const transport=cfg?async(summary,timeoutSignal)=>{
        timeoutSignal?.addEventListener('abort',()=>controller.abort(),{once:true});
        const request=root.QYSModelConfig.testRequest(cfg);
        const body={model:cfg.model,messages:[
          {role:'system',content:'你是个人月报助手。金额单位为人民币分，展示时除以100换成元。仅解释提供的汇总，净消费按原单归属，余额按实际进出。预算差额为负表示超支，余额差额是实际减理论。缺少字段不作推断，勿提供投资建议。'},
          {role:'user',content:JSON.stringify(summaryForTransport(summary))}
        ],max_tokens:500};
        const response=await fetch(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(body),
          redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
        let json=null;
        try{json=await response.json()}catch{}
        const text=json?.choices?.[0]?.message?.content;
        return {status:response.status,text:cfg.apiKey&&typeof text==='string'&&text.includes(cfg.apiKey)?'':text};
      }:undefined;
      const response=await root.QYSAISummary.request(close,transport,30000);
      if(ticket!==generation)return;
      const tag=response.source==='ai'?'模型解读 · 请核对原始数据':'本机规则摘要 · '+reasons[response.reason];
      result.textContent=month+' · '+tag+'\n'+response.text;
      result.hidden=false;
    }catch{
      if(ticket===generation)status.textContent='解读未完成，请检查余额与模型配置。';
    }finally{
      if(ticket===generation){active=null;explain.disabled=false;explain.textContent='生成本月解读'}
    }
  };
  root.QYSMonthlyCloseUI=Object.freeze({refresh,cancel});
  refresh();
})(globalThis);
