(function(root) {
  'use strict';
  function plan(funds, typical, target) {
    return {ceiling:funds-target, remaining:funds-typical, gap:funds-typical-target};
  }
  const consumption = root.QYSConsumption;
  root.QYSSpending = Object.freeze({report:consumption.report,plan});
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  const money = c => '¥'+(c/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  let pendingSource = null, pendingMonth = null, current, lastMonth, chosenScope;
  function fill(select, pairs, wanted) {
    select.replaceChildren();
    for (const [key,label] of pairs) {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = label;
      select.append(option);
    }
    select.value = pairs.some(([key]) => key === wanted) ? wanted : pairs[0]?.[0] || '';
  }
  const fieldIds=['review-funds','review-reserve','review-goal','review-typical'];
  function readPlan(){
    const [funds,reserve,target,typical]=fieldIds.map(id=>{
      const value=$(id).value.trim();
      if(!value)return null;
      if(!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(value))throw Error('请输入非负金额，最多 8 位整数、2 位小数。');
      return Math.round(Number(value)*100);
    });
    if(funds===null||target===null||reserve===null)throw Error('填写可支配金额、尚需预留的开支和储蓄目标后即可试算。');
    return {scope:chosenScope,month:lastMonth,funds,reserve,target,typical,keep:$('review-keep').value};
  }
  function drawPlan(){
    const output=$('review-plan');
    $('review-save').disabled=true;
    if(!lastMonth){output.textContent='当前没有可选月份，请先导入含日期的账单。';return;}
    let data;
    try{data=readPlan();}catch(error){output.textContent=error.message;return;}
    const p=root.QYSInsights.savings(current,data);
    let note=money(data.funds)+' − 已记净消费 '+money(current.spent)+' − 预留 '+money(data.reserve)+' = '+money(p.available)+'。';
    note+=p.room<0?'距储蓄目标还差 '+money(-p.room)+'。先核对资金和必要开支，再调整目标。':'若没有其他支出，达标后还余 '+money(p.room)+'。';
    if(p.typicalGap!==null)note+=' 按平常整月消费另算，'+(p.typicalGap<0?'距目标差 ':'达标后余 ')+money(Math.abs(p.typicalGap))+'。';
    if(p.room<0&&p.adjustable)note+=(data.keep?'保留「'+data.keep+'」后，':'')+'可先核对「'+p.adjustable[0]+'」的 '+money(p.adjustable[1])+'，已发生消费不能直接当作节省。';
    output.textContent=note;
    $('review-save').disabled=!root.QYSDemoData.canImport();
  }
  function savePlan(remove){
    const app=root.QYSDemoData;
    if(!app.canImport()||!lastMonth){$('review-saved').textContent='请先处理待确认操作，检查所选月份。';return;}
    try{
      const data=app.capture(), signature=app.signature();
      data.savingsPlans=(data.savingsPlans||[]).filter(p=>p.scope!==chosenScope||p.month!==lastMonth);
      if(!remove)data.savingsPlans.push(readPlan());
      app.restore(data,signature);
      $('review-saved').textContent=remove?'已移除本月计划。':'已保存到本机，首页可查看。';
    }catch(error){
      $('review-saved').textContent=error.message.includes('金额')?error.message:'保存失败，请检查浏览器空间或其他标签页的修改，刷新后重试。';
    }
  }
  function ranking(id, entries, total) {
    const list=$(id);
    list.replaceChildren();
    for (const [name,cents] of entries.slice(0,3)) {
      const item=document.createElement('li');
      const label=document.createElement('span'), value=document.createElement('strong');
      label.textContent=name;
      value.textContent=money(cents)+' · '+Math.round(cents*100/total)+'%';
      item.append(label,value);
      list.append(item);
    }
  }
  function refresh() {
    const app=root.QYSDemoData;
    if (app.isLocked()) {
      $('review-content').hidden=true;
      $('review-status').textContent='账本处于保护状态。';return;
    }
    $('review-content').hidden=false;
    const snapshot = app.capture(), options = consumption.scopes(snapshot);
    const selected=root.QYSWorkspace?.current();
    chosenScope=pendingSource||selected?.scope||chosenScope;
    fill($('review-source'),options,chosenScope);
    const {rows,pending} = consumption.selectScope(snapshot,$('review-source').value);
    const months = consumption.monthsFor(snapshot,$('review-source').value);
    fill($('review-month'),months.map(m=>[m,m]),pendingMonth || selected?.month || $('review-month').value);
    const month = $('review-month').value;
    if(pendingSource)root.QYSWorkspace?.choose(chosenScope,month);
    chosenScope=$('review-source').value;
    lastMonth = month;
    const stored=snapshot.savingsPlans?.find(p=>p.scope===chosenScope&&p.month===month);
    const values=[stored?.funds,stored?.reserve,stored?.target,stored?.typical];
    fieldIds.forEach((id,i)=>$(id).value=values[i]==null?'':(values[i]/100).toFixed(2));
    $('review-remove').hidden=!stored;
    $('review-saved').textContent=stored?'已读取本机计划。':'';
    root.QYSInsightsUI?.refreshReview(snapshot,chosenScope,month);
    pendingSource=null;pendingMonth=null;
    current = consumption.report(rows,month,consumption.offsets(snapshot));
    $('review-use-income').disabled=!current.income||current.income>9999999999;
    $('review-use-income').textContent='使用已记收入 '+money(current.income);
    root.QYSTransferPurposeUI.refresh(snapshot,rows.filter(row=>row.date.startsWith(month)));
    $('review-status').textContent=current.first ? '记录范围 '+current.first+' 至 '+current.last+'。' : '这个范围没有本月账单。';
    $('review-queue-link').hidden = !pending.length;
    $('review-queue-link').textContent = '所选账单有 '+pending.length+' 笔待核对，暂未计入 · 前往核对';
    $('review-total').textContent=money(current.spent)+' · '+current.count+' 笔';
    const breakdown = $('review-repayment-totals');
    breakdown.hidden = !current.reimbursed;
    breakdown.textContent = '原消费 '+money(current.gross)+' · 已确认退款或回款 '+money(current.reimbursed);
    $('review-net-label').textContent = current.reimbursed ? '实际承担消费' : '已入账消费';
    $('review-ranks').hidden = !current.spent;
    ranking('review-categories',current.categories,current.spent);
    ranking('review-merchants',current.merchants,current.spent);
    const unassigned=current.categories.find(([name])=>name==='未分类');
    $('review-insight').textContent = !current.count ? '所选月份没有消费记录。' : !current.spent ? '这批消费已由确认退款或回款全额抵减。' :
      unassigned ? '有 '+money(unassigned[1])+' 尚未分类。可以先对照商户，再为这些记录补上用途。' :
      '金额最高的类别是'+current.categories[0][0]+'。回看其中的交易，哪些是你希望优先保留的开销？';
    $('review-classify').hidden = !unassigned;
    const keep = $('review-keep');
    const names=new Set(current.categories.map(([name])=>name).filter(name=>name!=='未分类'));
    if(stored?.keep)names.add(stored.keep);
    fill(keep,[['','暂未指定'], ...[...names].map(name=>[name,name])],stored?.keep||'');
    drawPlan();
  }
  $('review-source').onchange=$('review-month').onchange=()=>{
    root.QYSWorkspace?.choose($('review-source').value,$('review-month').value);
    refresh();
  };
  const update=()=>{$('review-saved').textContent='试算中，尚未保存。';drawPlan();};
  $('review-keep').onchange=update;
  for(const id of fieldIds)$(id).oninput=update;
  $('review-use-income').onclick=()=>{$('review-funds').value=(current.income/100).toFixed(2);update();};
  $('review-save').onclick=()=>savePlan(false);
  $('review-remove').onclick=()=>savePlan(true);
  root.QYSReviewUI=Object.freeze({refresh,
    selectImport(row,month){pendingSource=consumption.sourceKey(row);pendingMonth=month;},
    selectTransfer(row) {
      pendingSource = $('review-source').value === 'imports' ? 'imports' : consumption.sourceKey(row);
      pendingMonth = row.date.slice(0,7);
      refresh();
      root.QYSTransferPurposeUI.open(row.id);
    }});
})(globalThis);
