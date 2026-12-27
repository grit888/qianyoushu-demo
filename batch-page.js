(function(root){
  'use strict';
  const $=id=>document.getElementById(id),app=root.QYSDemoData;
  const select=$('batch-select'), note=text=>$('batch-note').textContent=text;
  const amount=c=>c==null?'金额待核对':'¥'+(c/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  let preview=null,undo=null,stale=false;
  function cancel(){
    preview=null;
    $('batch-items').replaceChildren();
    $('batch-review').hidden=true;
    $('batch-review').querySelector('details').open=false;
    $('batch-ack').checked=false;
    $('batch-confirm').disabled=true;
  }
  function refresh(){
    cancel();
    const old=select.value;
    select.replaceChildren();
    $('batch-panel').hidden=app.isLocked();
    if(app.isLocked())return;
    const snapshot=app.capture(),batches=snapshot.importBatches||[];
    if(undo&&undo.signature!==app.signature())undo=null;
    $('batch-undo').hidden=!undo;
    let legacy=snapshot.demo.data.filter(r=>r.source).length+(snapshot.importReviews?.length||0);
    const dates=new Map([...snapshot.demo.data,...(snapshot.importReviews||[])].map(r=>[r.id,r.date?.slice(0,10)]));
    for(const [index,b] of batches.entries()){
      const ids=[...b.records,...b.reviews];
      const span=ids.map(id=>dates.get(id)).filter(Boolean).sort();
      const range=span.length?' · '+span[0]+(span[0]!==span.at(-1)?' 至 '+span.at(-1):''):'';
      const time=new Date(b.createdAt).toLocaleString('zh-CN',{hour12:false});
      select.append(new Option('第 '+(batches.length-index)+' 批 · '+b.source+' · '+ids.length+' 条'+range+' · '+time,b.id));
      legacy-=ids.length;
    }
    if(batches.some(b=>b.id===old))select.value=old;
    $('batch-count').textContent='（'+batches.length+' 批）';
    $('batch-help').textContent=(batches.length?'按导入时间倒序。撤回前可逐笔核对，不影响其他批次的交易。':'新导入的账单可以在这里按批次撤回。')+
      (legacy?' 旧版有 '+legacy+' 条记录没有批次信息，予以保留。':'');
    select.parentElement.parentElement.hidden=!batches.length;
    $('batch-preview').disabled=stale;
    if(!stale)note('');
  }
  function more(){
    if(!preview)return;
    const {items}=preview;
    for(const item of items.slice(preview.cursor,preview.cursor+30)){
      const li=document.createElement('li');
      li.textContent=(item.date||'日期待核')+' · '+(item.source?.row?'第 '+item.source.row+' 行 · '+item.category:'核对流水 · 第 '+item.row+' 行')+
        ' · '+(item.merchant||'商户待核')+' · '+amount(item.cents);
      $('batch-items').append(li);
      preview.cursor++;
    }
    $('batch-more').hidden=preview.cursor>=items.length;
  }
  function begin(){
    cancel();
    if(stale||!app.canImport()){note('请先处理待确认操作，或刷新本页后重新选择。');return;}
    const before=app.capture(),batch=before.importBatches?.find(b=>b.id===select.value);
    if(!batch){note('批次已变化，请重新选择。');return;}
    const {next,effects:e}=root.QYSBatches.preview(before,batch.id);
    const ids=new Set([...batch.records,...batch.reviews]);
    const rows=before.demo.data.filter(r=>ids.has(r.id)),items=[...rows,...(before.importReviews||[]).filter(r=>ids.has(r.id))];
    const sum=kind=>amount(rows.filter(r=>r.kind===kind).reduce((n,r)=>n+r.cents,0));
    $('batch-summary').textContent=batch.source+' · 将移除 '+rows.length+' 笔账单（含转账的流入 '+sum('income')+'，流出 '+sum('expense')+'）和 '+batch.reviews.length+' 条核对流水，保留 '+next.demo.data.length+' 笔账单。';
    const changes=[[e.reopened,'笔关联退款退回待核对'],[e.refunds,'笔退款不再抵减原消费'],[e.unlinked,'项周期计划解除匹配'],[e.transfers,'条转账标注解除'],[e.marks,'条异常标注移除']];
    $('batch-impact').textContent=changes.filter(([n])=>n>0).map(([n,s])=>n+' '+s+'。').join('')+
      '保留预算、储蓄目标和已填月结余额，收支会重新计算。';
    next.demo.audit=[{time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),text:'按批次撤回 '+rows.length+' 笔账单、'+batch.reviews.length+' 条核对流水 · '+batch.source},...before.demo.audit].slice(0,10000);
    try{root.QYSBackup.preflight(next);}catch{note('撤回预检失败，请先导出备份并检查存储空间。');return;}
    preview={before,next,items,cursor:0,signature:app.signature(),id:batch.id};
    more();
    $('batch-review').hidden=false;
    note('');
  }
  function after(){
    root.QYSDataUI?.refresh();
    root.QYSCSVUI?.refresh();
    root.QYSReconciliationUI?.refresh();
    $('batch-panel').open=true;
  }
  $('batch-preview').onclick=begin;
  select.onchange=()=>{cancel();note('');};
  $('batch-more').onclick=more;
  $('batch-ack').onchange=()=>{$('batch-confirm').disabled=!preview||!$('batch-ack').checked;};
  $('batch-cancel').onclick=()=>{cancel();note('已取消，账本未变更。');select.focus();};
  $('batch-export').onclick=()=>{$('export-state').click();note('请核对浏览器中的备份下载结果，成功后再撤回。');};
  $('batch-confirm').onclick=()=>{
    if(!preview||!$('batch-ack').checked)return;
    if(stale||!app.canImport()||app.signature()!==preview.signature||preview.id!==select.value){
      cancel();note('数据或确认状态已变化，请重新预览。');return;
    }
    const {before,next,signature}=preview;
    try{app.restore(next,signature);}
    catch{cancel();note('撤回未保存。请检查存储空间或其他标签页的改动，刷新后重试。');return;}
    undo={before,signature:app.signature()};
    after();
    note('已撤回这一批。刷新或继续修改账本前，可以恢复这次撤回。');
    $('batch-undo').focus();
  };
  $('batch-undo').onclick=()=>{
    if(!undo||stale||!app.canImport()||app.signature()!==undo.signature){refresh();note('账本已变化，不能覆盖后续修改。');return;}
    try{app.restore(undo.before,undo.signature);}catch{note('恢复未保存，请检查存储空间及其他标签页。');return;}
    undo=null;after();note('已恢复刚撤回的批次及相关标注。');select.focus();
  };
  root.addEventListener('storage',e=>{
    if(e.key!==null&&e.key!==root.QYSBackup.KEY)return;
    stale=true;undo=null;refresh();note('其他标签页已修改账本，请刷新本页。');
  });
  root.QYSBatchUI=Object.freeze({refresh});
})(window);
