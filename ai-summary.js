(function(root){
  'use strict';
  const forbidden=/merchant|order|sourceId|raw|apiKey|password|token/i;
  function buildRequest(close){
    const common=new Set('餐饮 餐饮美食 交通 交通出行 学习 教育 教育培训 娱乐 休闲娱乐 住房 租房 水电 燃气 生活缴费 日用 日用百货 购物 服饰装扮 医疗 医疗健康 运动 运动健身 旅行 酒店旅游 数码 通讯 充值缴费 文化休闲 文化教育 订阅 其他 未分类'.split(' '));
    const grouped=new Map();
    for(const [label,cents] of close.categories||[]){
      if(!Number.isSafeInteger(cents)||cents<0)continue;
      const safe=common.has(label)?label:'其他';
      grouped.set(safe,(grouped.get(safe)||0)+cents);
    }
    const categories=[...grouped].sort((a,b)=>b[1]-a[1]).slice(0,3);
    const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:'';
    const coverage={first:day(close.coverage?.first),last:day(close.coverage?.last)};
    const scope=['sample','imports'].includes(close.scope)?close.scope:'single';
    const result={month:close.month,scope,income:close.income,grossExpense:close.grossExpense,offsets:close.offsets,
      netExpense:close.netExpense,pending:close.pending,categories,coverage,budgetDifference:close.budgetDifference??null,difference:close.difference??null};
    for(const key of ['transferIn','transferOut','refundIn','cashChange','unresolved']){
      if(Number.isSafeInteger(close[key]))result[key]=close[key];
    }
    if(Object.keys(result).some(key=>forbidden.test(key)))throw Error('AI请求含有禁止字段。');
    if(JSON.stringify(result).length>4000)throw Error('AI请求汇总过长。');
    return result;
  }
  function fallback(close,reason='unconfigured'){
    const parts=[];
    parts.push('本月已记录收入 '+((close.income||0)/100).toFixed(2)+' 元，实际承担消费 '+((close.netExpense||0)/100).toFixed(2)+' 元。');
    if(close.pending)parts.push('还有 '+close.pending+' 笔待核对，暂不计入消费。');
    if(close.budgetDifference!=null)parts.push('已设预算类别合计'+(close.budgetDifference<0?'超支 ':'剩余 ')+(Math.abs(close.budgetDifference)/100).toFixed(2)+' 元。');
    if(close.unresolved)parts.push('退款到账月份待核实，暂不能核对余额。');
    else if(close.difference===null||close.difference===undefined)parts.push('尚未完成期初和期末余额核对。');
    else if(close.difference===0)parts.push('理论余额与实际余额相符。');
    else parts.push('余额核对差额为 '+Math.abs(close.difference/100).toFixed(2)+' 元，建议优先检查退款、回款和未导入流水。');
    return {source:'rules',reason,text:parts.join('')};
  }
  async function request(close,transport,timeoutMs=8000){
    const input=buildRequest(close);
    if(typeof transport!=='function')return fallback(input);
    let timer;
    const controller=typeof AbortController==='function'?new AbortController():null;
    try{
      const timeout=new Promise(resolve=>{
        timer=setTimeout(()=>{resolve({timedOut:true});controller?.abort()},Math.max(1,Math.min(90000,timeoutMs)));
      });
      const response=await Promise.race([transport(input,controller?.signal),timeout]);
      if(response?.timedOut)return fallback(input,'timeout');
      if(response?.status===401||response?.status===403)return fallback(input,'auth');
      if(response?.status===429)return fallback(input,'limit');
      if(response?.status!=null&&(response.status<200||response.status>=300))return fallback(input,'service');
      if(typeof response?.text!=='string'||!response.text.trim()||response.text.length>4000)return fallback(input,'format');
      return {source:'ai',text:response.text.trim()};
    }catch{return fallback(input,'network')}
    finally{clearTimeout(timer)}
  }
  root.QYSAISummary=Object.freeze({buildRequest,fallback,request});
})(globalThis);
