'use strict';
const $=id=>document.getElementById(id),money=c=>'¥'+(c/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const initial=[['09-01','生活费','收入',300000,'income'],['09-02','校园食堂','餐饮',1850,'expense'],['09-03','城市公交','交通',600,'expense'],['09-05','校园书店','学习',8600,'expense'],['09-08','云音乐会员','娱乐',1800,'expense'],['09-11','网约车','交通',2850,'expense'],['09-14','校园食堂','餐饮',1680,'expense'],['09-18','视频会员','娱乐',2500,'expense'],['09-19','朋友聚餐','餐饮',9600,'expense'],['09-30','街角面馆','餐饮',2800,'expense'],['10-01','生活费','收入',300000,'income'],['10-02','校园食堂','餐饮',2200,'expense'],['10-03','城市公交','交通',800,'expense'],['10-05','校园书店','学习',4500,'expense']];
let data=[],subs=[],audit=[],pending=null,quotes=new Map(),serial=0,daily=0,view='ledger';
let cacheLocked=false, corruptRaw=null;
let loadedBackup=QYSBackup.load(localStorage), snapshotRaw=loadedBackup.raw, lastSavedPayload=loadedBackup.payload;
let recurring=loadedBackup.payload?.recurring,budgets=loadedBackup.payload?.budgets,transferPurposes=loadedBackup.payload?.transferPurposes,importReviews=loadedBackup.payload?.importReviews,monthlyClose=loadedBackup.payload?.monthlyClose,monthlyCloses=loadedBackup.payload?.monthlyCloses,importBatches=loadedBackup.payload?.importBatches,savingsPlans=loadedBackup.payload?.savingsPlans;
function captureDemo(){return {demo:JSON.parse(JSON.stringify({data,subs,audit,daily,serial})),task:taskState?JSON.parse(JSON.stringify(taskState)):null,feedback:{...anomalyFeedback},...(recurring!==undefined?{recurring:JSON.parse(JSON.stringify(recurring))}:{}),...(budgets!==undefined?{budgets:JSON.parse(JSON.stringify(budgets))}:{}),...(transferPurposes!==undefined?{transferPurposes:JSON.parse(JSON.stringify(transferPurposes))}:{}),...(importReviews!==undefined?{importReviews:JSON.parse(JSON.stringify(importReviews))}:{}),...(monthlyClose!==undefined?{monthlyClose:JSON.parse(JSON.stringify(monthlyClose))}:{}),...(monthlyCloses!==undefined?{monthlyCloses:JSON.parse(JSON.stringify(monthlyCloses))}:{}),...(importBatches!==undefined?{importBatches:JSON.parse(JSON.stringify(importBatches))}:{}),...(savingsPlans!==undefined?{savingsPlans:JSON.parse(JSON.stringify(savingsPlans))}:{})}}
function applyPayload(payload){({data,subs,audit,daily,serial}=payload.demo);taskState=payload.task;anomalyFeedback=payload.feedback;recurring=payload.recurring;budgets=payload.budgets;transferPurposes=payload.transferPurposes;importReviews=payload.importReviews;monthlyClose=payload.monthlyClose;monthlyCloses=payload.monthlyCloses;importBatches=payload.importBatches;savingsPlans=payload.savingsPlans;pending=null;quotes=new Map();}
function savePayload(payload){const raw=QYSBackup.commit(localStorage,payload,snapshotRaw);snapshotRaw=raw;lastSavedPayload=QYSBackup.normalize(payload);}
let ledgerScope;
const scopeSnapshot=()=>({demo:{data},transferPurposes,importReviews});
function scopedRows(){return QYSConsumption.selectScope(scopeSnapshot(),ledgerScope).rows}
function scopeLabel(){return QYSConsumption.scopes(scopeSnapshot()).find(([key])=>key===ledgerScope)?.[1]||'演示账本'}
function selectLedger(scope,month,resetFilters=true){
  const before=ledgerScope;
  ledgerScope=scope;
  refreshSelectors();
  if(month&&QYSConsumption.monthsFor(scopeSnapshot(),ledgerScope).includes(month)){
    $('month').value=month;
    $('scenario-month').value=month;
  }
  if(before!==ledgerScope||resetFilters){
    $('category').value='';
    $('direction').value='all';
    $('ledger-search').value='';
  }
}
function chooseScope(scope,month){
  selectLedger(scope,month,false);
  renderLedger();
  updateDataIdentity();
  saveLedgerFilters();
}
globalThis.QYSWorkspace=Object.freeze({
  current:()=>({scope:ledgerScope,month:$('month').value,label:scopeLabel()}),
  choose:chooseScope,
  showEntries(scope,month,category='',direction='all'){
    selectLedger(scope,month);
    if(category)$('category').value=category;
    $('direction').value=category?'expense':direction;
    renderLedger();updateDataIdentity();saveLedgerFilters();
  }
});

function persistDemo(){if(cacheLocked)return false;try{savePayload(captureDemo());return true}catch{if(lastSavedPayload)applyPayload(QYSBackup.normalize(lastSavedPayload));cacheLocked=true;corruptRaw=snapshotRaw??JSON.stringify(lastSavedPayload?.demo||captureDemo().demo);$('cache-warning').hidden=false;$('cache-warning-title').textContent='保存失败，已恢复上次保存的数据';$('cache-warning-note').textContent='浏览器空间不足或其他标签页已修改数据。当前演示暂时只读；可下载已保存状态，刷新后再试。';setDemoLocked(true);refreshDemoUI();return false}}
function log(text){audit.unshift({time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),text});$('audit-count').textContent=audit.length;renderActivity();persistDemo()}
function say(text,user=false){const d=document.createElement('div');d.className='message '+(user?'user':'assistant');const small=document.createElement('small');small.textContent=user?'你':'钱有数';const p=document.createElement('p');p.textContent=text;d.append(small,p);$('chat').append(d);$('chat').scrollTop=$('chat').scrollHeight}
function filtered(){const keyword=$('ledger-search').value.trim().toLowerCase();return scopedRows().filter(r=>(!keyword||[r.merchant,r.id,r.source?.id,r.source?.name,r.category].some(value=>String(value||'').toLowerCase().includes(keyword)))&&r.date.startsWith($('month').value)&&(!$('category').value||r.category===$('category').value)&&($('direction').value==='all'||r.kind===$('direction').value||$('direction').value==='transfer'&&r.category==='转账'))}
function refreshSelectors(){
function fill(id,values,label){const picker=$(id),previous=picker.value;picker.replaceChildren();for(const value of values){const option=document.createElement('option');option.value=value;option.textContent=label(value);picker.append(option)}picker.value=values.includes(previous)?previous:values[0]||'';}
const snapshot=scopeSnapshot(),options=QYSConsumption.scopes(snapshot);
if(!options.some(([key])=>key===ledgerScope))ledgerScope=options[0][0];
for(const id of ['ledger-scope','scenario-scope']){
  const picker=$(id);
  fill(id,options.map(([key])=>key),key=>options.find(pair=>pair[0]===key)[1]);
  picker.value=ledgerScope;
  picker.disabled=options.length===1;
}
const months=QYSConsumption.monthsFor(snapshot,ledgerScope);
fill('month',months,value=>value.replace('-','年')+'月');fill('scenario-month',months,value=>value.replace('-','年')+'月');fill('category',['',...new Set([...scopedRows().map(r=>r.category),'餐饮','交通','学习','娱乐'])],value=>value||'全部类别');
}
function updateDataIdentity(next=view){
  if(next==='cloud')return;
  const imported=ledgerScope!=='sample';
  $('workspace-account-label').textContent=imported?'本机账单':'校园演示账户';
  $('workspace-account-icon').textContent=imported?'本':'演';
  $('workspace-account-note').textContent=imported?scopeLabel()+' · 本机保存':'合成数据 · 非真实资产';
  $('workspace-notice').textContent=next==='model-settings'?'请使用自己的接口和密钥。网站不提供共享密钥，账单明细不参与连接测试。':next==='data'?'导入、核对与备份均在当前浏览器完成。请妥善保管账单文件。':['subscriptions','task'].includes(next)
    ?'会员取消和转账均为演示操作，不会向商户或银行发送请求。'
    :imported?'当前范围为「'+scopeLabel()+'」。账单保存在此浏览器，查账使用本机规则。转账仅作模拟。'
    :'当前为演示账本。可在数据管理中导入账单，导入记录与样例分开计算。';
}
function renderLedger(){
  refreshSelectors();
  const rows=filtered(),keyword=$('ledger-search').value.trim().toLowerCase();
  const selectedIds=new Set(rows.map(r=>r.id));
  const hidden=keyword?scopedRows().filter(r=>!selectedIds.has(r.id)&&[r.merchant,r.id,r.source?.id,r.source?.name,r.category]
    .some(value=>String(value||'').toLowerCase().includes(keyword))):[];
  const direction=({all:'全部流水',income:'仅流入',expense:'仅流出',transfer:'仅转账'})[$('direction').value];
  const category=$('category').value||'全部类别',month=$('month').value,label=scopeLabel();
  const hint=hidden.length?'。其他筛选范围还有 '+hidden.length+' 笔匹配，涉及月份 '+
    [...new Set(hidden.map(r=>r.date.slice(0,7)))].sort().join('、')+'。可调整月份或清除本月筛选。':
    keyword&&!rows.length?'。当前账单范围没有匹配关键词的记录。':'。';
  $('ledger-search-hint').textContent=label+' · '+month+' · '+category+' · '+direction+(keyword?' · 已按关键词筛选':'')+hint;
  const offsets=QYSConsumption.offsets(scopeSnapshot());
  const {spent:expense,income}=QYSConsumption.report(rows,month,offsets);
  const transfers=rows.filter(r=>r.category==='转账');
  const sumTransfers=kind=>transfers.filter(r=>r.kind===kind).reduce((s,r)=>s+r.cents,0);
  const transferOut=sumTransfers('expense'),transferIn=sumTransfers('income');
  $('transfer-totals').textContent='转账流出 '+money(transferOut)+' · 流入 '+money(transferIn);
  $('expense-total').textContent=money(expense);$('income-total').textContent=money(income);
  $('row-count').textContent=rows.length+(ledgerScope==='sample'?' 笔合成记录':' 笔本机记录');
  $('scope').textContent=rows.length+' 笔';
  $('ledger-unfilter').hidden=!keyword&&!$('category').value&&$('direction').value==='all';
  const sorted=rows.slice().reverse().sort((a,b)=>(b.source?.occurredAt||b.date).localeCompare(a.source?.occurredAt||a.date));
  const pageSize=50,totalPages=Math.max(1,Math.ceil(rows.length/pageSize));
  function drawPage(index){
    const page=sorted.slice(index*pageSize,(index+1)*pageSize);
    $('rows').replaceChildren();
    if(!page.length){
      const tr=document.createElement('tr'),td=document.createElement('td');
      td.colSpan=3;td.textContent='没有符合条件的记录。请修改关键词或清除本月筛选。';tr.append(td);$('rows').append(tr);
    }
    for(const r of page){
      const tr=document.createElement('tr'),a=document.createElement('td'),small=document.createElement('small');
      const b=document.createElement('td'),c=document.createElement('td');
      a.textContent=r.merchant;
      small.textContent=r.source?r.source.name+' · '+r.source.occurredAt+' · '+(r.source.id?'来源编号 '+r.source.id:'无来源编号')+
        ' · 文件第'+r.source.row+'行':r.date+' · '+r.id;
      small.title=r.id;
      const applied=offsets.get(r.id)||0,embedded=r.source?.refundCents||0;
      if(applied||embedded)small.textContent+=' · 原单 '+money(r.cents+embedded)+' · 已抵扣 '+money(applied+embedded);
      a.append(small);
      b.textContent=r.category;c.className='numeric '+(r.kind==='income'?'income':'');
      c.textContent=(r.kind==='income'?'+':'−')+money(r.cents-applied);
      tr.append(a,b,c);$('rows').append(tr);
    }
    $('ledger-pages').hidden=totalPages===1;
    $('ledger-position').textContent='第 '+(index+1)+' / '+totalPages+' 页 · 共 '+rows.length+' 笔';
    for(const [id,target] of [['ledger-prev',index-1],['ledger-next',index+1]]){
      $(id).disabled=target<0||target>=totalPages;
      $(id).onclick=()=>{if(!$(id).disabled){drawPage(target);$('ledger-search-hint').scrollIntoView?.({block:'nearest'})}};
    }
    $('proof').textContent='数据：'+label+'\n月份：'+month+'\n类别：'+category+'\n收支：'+direction+
      '\n关键词：'+($('ledger-search').value.trim()||'无')+'\n方法：汇总全部匹配记录。消费扣除已确认退款和回款，转账单列。金额按分计算后转换为元。'+
      '\n消费：'+money(expense)+'；收入：'+money(income)+'；转账流出：'+money(transferOut)+'；转账流入：'+money(transferIn)+
      '\n本页记录编号：'+(page.map(r=>r.id).join('、')||'无匹配记录');
  }
  drawPage(0);
  return {rows,expense,income,transferOut,transferIn};
}
function switchView(next){if(view==='monthly-close'&&view!==next)globalThis.QYSMonthlyCloseUI?.cancel();view=next;$('workspace-notice').textContent=next==='cloud'?'当前账号的云端账本 · 只读查看。本机演示数据不会自动上传，也不执行真实金融交易。':'查账使用本机规则，模拟操作不会发往银行。';$('workspace-account-label').textContent=next==='cloud'?'私人云端空间':'校园演示账户';$('workspace-account-note').textContent=next==='cloud'?'当前账号 · 只读':'合成数据 · 非真实资产';$('workspace-account-icon').textContent=next==='cloud'?'云':'演';['ledger','subscriptions','forecast','anomalies','task','activity','cloud','data','classify','budget','review','monthly-close','model-settings'].forEach(v=>{$(v+'-view').hidden=v!==next;document.querySelector('[data-view="'+v+'"]')?.classList.toggle('active',v===next||(next==='classify'&&v==='ledger'))});$('view-title').textContent={ledger:'账单与对话',subscriptions:'订阅与代扣',forecast:'收支情景估算',anomalies:'异常候选',task:'组合任务',activity:'操作记录',cloud:'我的云端账单',data:'数据管理',classify:'批量分类',budget:'分类预算',review:'消费复盘','monthly-close':'月结核对','model-settings':'模型配置'}[next];renderSubs();if(next==='subscriptions')globalThis.QYSRecurringUI?.refresh();if(next==='budget')globalThis.QYSBudgetUI?.refresh();if(next==='review')globalThis.QYSReviewUI?.refresh();if(next==='monthly-close')globalThis.QYSMonthlyCloseUI?.refresh();if(next==='model-settings')globalThis.QYSModelSettingsUI?.refresh();if(next==='forecast')renderForecast();if(next==='anomalies')renderAnomalies();if(next==='task')renderTask();updateDataIdentity(next);if(next==='classify')globalThis.QYSClassifyUI?.refresh();if(next==='data'){globalThis.QYSReconciliationUI?.refresh();globalThis.QYSDataUI?.refresh();globalThis.QYSCSVUI?.refresh();}if(globalThis.QYSRouter)globalThis.QYSRouter.syncView(next)}
function renderSubs(){$('subscriptions').replaceChildren();subs.forEach((s,i)=>{const el=document.createElement('div');el.className='sub-row';const div=document.createElement('div'),h=document.createElement('h4'),p=document.createElement('p'),strong=document.createElement('strong'),b=document.createElement('button');h.textContent=s.name;p.textContent=s.active?'模拟月费 · 每月自动续期':'已取消 · 本次会话';div.append(h,p);strong.textContent=money(s.cents)+'/月';b.textContent=s.active?'拟定取消':'已取消';b.disabled=!s.active;b.onclick=()=>{if(pending){$('subscription-result').textContent='请先处理现有确认单，避免并行操作。';return}pending={id:++serial,kind:'cancel',index:i,cents:s.cents,status:'pending',expires:Date.now()+300000};quotes.set(pending.id,pending);log('拟定取消 '+s.name+'，等待人工确认');renderQuote()};el.append(div,strong,b);$('subscriptions').append(el)});$('monthly-fee').textContent=money(subs.filter(s=>s.active).reduce((a,s)=>a+s.cents,0))}
function renderForecast(){
const month=$('scenario-month').value||'2026-10',recent=scopedRows().filter(r=>r.date.startsWith(month)&&!r.id.startsWith('SIM-'));
const income=recent.filter(r=>r.kind==='income'&&r.category!=='转账').reduce((a,r)=>a+r.cents,0);
const subscriptionNames=new Set(ledgerScope==='sample'?subs.map(s=>s.name):[]),offsets=QYSConsumption.offsets(scopeSnapshot());
const variable=recent.filter(r=>r.kind==='expense'&&r.category!=='转账'&&!subscriptionNames.has(r.merchant)).reduce((a,r)=>a+r.cents-(offsets.get(r.id)||0),0);

$('scenario-income').value=(income/100).toFixed(2);$('scenario-variable').value=(variable/100).toFixed(2);
$('scenario-source').textContent=recent.length?scopeLabel()+' · '+month+' · '+recent.length+'笔记录 · 记录日期 '+recent.map(r=>r.date).sort()[0]+' 至 '+recent.map(r=>r.date).sort().at(-1)+'。记录不代表完整月份；没有期初余额，不估算银行余额。':'所选月份没有记录，请自行填写情景金额。';
updateScenario();
}
function updateScenario(){
const parse=v=>/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(v)?Math.round(Number(v)*100):null;
const income=parse($('scenario-income').value.trim()),variable=parse($('scenario-variable').value.trim());
const fixed=ledgerScope!=='sample'?0:subs.filter(s=>s.active).reduce((a,s)=>a+s.cents,0);
$('forecast-cards').replaceChildren();
try{const result=QYSDemoCore.scenario({income,variable,fixed});
for(const [label,value,note] of [['假设收入',result.income,'可在上方修改'],['假设总支出',result.variable+result.fixed,ledgerScope==='sample'?'其他支出 + 当前有效订阅':'所选账单的净消费'],[result.remaining<0?'情景资金缺口':'情景收支结余',result.remaining,'不是银行余额，也不是统计预测']]){const card=document.createElement('article'),span=document.createElement('span'),strong=document.createElement('strong'),small=document.createElement('small');span.textContent=label;strong.textContent=money(value);small.textContent=note;card.append(span,strong,small);$('forecast-cards').append(card)}
$('forecast-evidence').textContent=ledgerScope==='sample'?'计算：假设收入 '+money(income)+' − 其他支出 '+money(variable)+' − 有效订阅 '+money(fixed)+' = '+money(result.remaining)+'。其他支出从所选月份排除同名订阅记录后取得，不按天外推；未来金额由你确认。取消订阅后，重新进入本页会更新固定支出。':'假设收入 '+money(income)+' − 净消费 '+money(variable)+' = '+money(result.remaining)+'。已扣除确认的退款与回款，转账和演示订阅不参与估算。';
}catch{$('forecast-evidence').textContent='金额无效，请填写非负金额，最多两位小数。';}
}
const SAMPLE_CASES=[['两项会员订阅费用','云音乐会员 · 2026-09-08 / 视频会员 · 2026-09-18','同月存在两项不同会员费用，请核对是否都需要；并非同日同额重复扣费。','needs_review'],['连续月份费用变化','独立合成案例：8月 ¥18 / 9月 ¥18 / 10月 ¥25','第三个月涨价，应结合套餐、优惠与授权记录核查；不是当前账本的自动检测结果。','unreviewed'],['同日两笔咖啡消费','独立合成案例：咖啡店 · ¥18 × 2','可能是两次正常购买，需要订单或授权记录才能判断。','false_positive']];
function locateRecord(row){
  selectLedger(QYSConsumption.sourceKey(row),row.date.slice(0,7));
  $('ledger-search').value=row.id;
  renderLedger();saveLedgerFilters();switchView('ledger');
}
function renderAnomalies(){
  const sample=ledgerScope==='sample';
  const options=QYSConsumption.scopes(scopeSnapshot()),picker=$('anomaly-scope');
  picker.replaceChildren();
  for(const [key,label] of options){
    const o=document.createElement('option');o.value=key;o.textContent=label;picker.append(o);
  }
  picker.value=ledgerScope;picker.disabled=options.length===1;
  picker.onchange=()=>{chooseScope(picker.value,$('month').value);renderAnomalies()};
  $('sample-metrics').hidden=!sample;
  $('anomaly-explanation').textContent=sample?'以下为独立的合成核查案例。导入账单后可切换范围，检查自己的流水。':
    '检查所选来源的全部月份。仅提示 5 分钟内的同商户同额付款，以及连续三个月的同商户扣款变化。不会删除流水或判定欺诈。';
  $('anomaly-note').textContent=sample?'评测集由开发者构造，不能代表真实用户准确率。':
    '仅比较同一来源的消费，跳过转账和有已确认退款或回款的记录。缺少时刻的交易不做短时比较。请以原订单、授权或支付凭证为准。';
  const cases=sample?[]:QYSConsumption.candidates(scopeSnapshot(),ledgerScope);
  const list=$('anomaly-list');
  list.replaceChildren();
  const items=sample?SAMPLE_CASES.map((it,index)=>({key:String(index),title:it[0],evidence:it[1],note:it[2],state:it[3],rows:[]})):
    cases.map(({key,type,rows})=>({
      key,rows,title:rows[0].merchant+(type==='near'?' · 短时同额付款':' · 月度扣款上升'),
      evidence:rows.map(r=>r.source.occurredAt+' · '+money(r.cents)+' · '+r.source.name+' · '+(r.source.id?'来源编号 '+r.source.id:'文件第 '+r.source.row+' 行')).join('\n'),
      note:type==='near'?'两笔付款相隔不超过 5 分钟。也可能是分开结账，请核对两份订单。':
        '连续三个月每月一笔，扣款日期相近，前两月金额相同，本月增加 '+money(rows[2].cents-rows[1].cents)+'。请核对套餐或购买内容。',
      state:'unreviewed'
    }));
  const summary=()=>{
    const pending=items.filter(it=>anomalyFeedback[it.key]!=='false_positive').length;
    $('anomaly-count').textContent=sample?'演示案例 '+items.length+' 个':items.length?
      '发现 '+items.length+' 个候选，'+pending+' 个尚未排除。':'所选账单未命中这两条规则。其他类型的异常仍需人工核对。';
  };
  summary();
  function append(item){
    const card=document.createElement('article'),body=document.createElement('div'),title=document.createElement('h4');
    const evidence=document.createElement('p'),note=document.createElement('small'),actions=document.createElement('div'),status=document.createElement('span');
    card.className='anomaly-card';actions.className='anomaly-actions';
    title.textContent=item.title;evidence.textContent=item.evidence;note.textContent=item.note;body.append(title,evidence,note);
    item.rows.forEach((row,i)=>{
      const button=document.createElement('button');button.type='button';button.className='text-btn source-jump';
      button.textContent='看第 '+(i+1)+' 笔';button.onclick=()=>locateRecord(row);body.append(button);
    });
    function update(value){status.textContent=({needs_review:'待核查',false_positive:'已标正常',unreviewed:'未标注'})[value]}
    update(anomalyFeedback[item.key]||item.state);
    for(const [value,label] of [['needs_review','需核查'],['false_positive','标为正常']]){
      const button=document.createElement('button');button.type='button';button.textContent=label;
      button.dataset.anomaly=item.key;button.dataset.status=value;
      button.onclick=()=>{
        try{
          const next=captureDemo();
          next.feedback[item.key]=value;
          next.demo.audit.unshift({time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),text:(sample?'演示案例':'账单候选')+' · '+label});
          savePayload(next);anomalyFeedback=next.feedback;audit=next.demo.audit;
          update(value);summary();$('audit-count').textContent=audit.length;renderActivity();
        }catch{status.textContent='标注未保存，请刷新后重试。'}
      };
      actions.append(button);
    }
    actions.append(status);card.append(body,actions);list.append(card);
  }
  let shown=0;
  const more=$('anomaly-more');
  function appendPage(){
    items.slice(shown,shown+30).forEach(append);
    shown+=30;more.hidden=shown>=items.length;
  }
  more.onclick=appendPage;
  appendPage();
}




let taskState=loadedBackup.payload?.task||null;
let anomalyFeedback=loadedBackup.payload?.feedback||{};
function defaultTask(){return {id:crypto.randomUUID(),status:'draft',index:0,amount:'100.00',steps:[{kind:'query',label:'查询2026-09交通支出',status:'pending'},{kind:'transfer',label:'向小张模拟转账 ¥100.00',status:'pending'},{kind:'subscriptions',label:'查看有效模拟订阅与月费',status:'pending'}]}}
function saveTask(){persistDemo()}
function renderTask(){
if(!taskState)taskState=defaultTask();if(!taskState.id){taskState.id=crypto.randomUUID();saveTask()}
const done=taskState.steps.filter(s=>s.status==='completed').length;
$('task-status').textContent=({draft:'尚未开始',running:'执行中 · 可暂停',awaiting:'等待人工确认',completed:'任务完成',cancelled:'任务已停止'})[taskState.status]+' · 完成 '+done+'/3 步';
$('task-steps').replaceChildren();taskState.steps.forEach((step,i)=>{const el=document.createElement('div'),num=document.createElement('span'),body=document.createElement('div'),title=document.createElement('strong'),status=document.createElement('small');el.className='task-step';num.textContent=i+1;title.textContent=step.label;status.textContent=({pending:'待处理',completed:'已完成',awaiting:'待确认',rejected:'未执行'})[step.status]||'待核对';body.append(title,status);el.append(num,body);
if(step.kind==='transfer'&&taskState.index===1&&!['completed','cancelled'].includes(taskState.status)){const edit=document.createElement('button');edit.textContent='修改金额';edit.onclick=()=>{const v=prompt('输入新金额（元），最多两位小数',taskState.amount);if(v===null)return;const cents=amountCents(v.trim());if(cents===null||cents+daily>100000){$('task-note').textContent='金额无效或超过本机累计1,000元限额，原金额未修改。';return}taskState.amount=(cents/100).toFixed(2);taskState.steps[1].label='向小张模拟转账 ¥'+taskState.amount;taskState.steps[1].status='awaiting';log('组合任务金额已修改为 ¥'+taskState.amount+'，需重新人工确认');saveTask();renderTask()};el.append(edit);const controls=document.createElement('div'),approve=document.createElement('button'),reject=document.createElement('button');controls.className='task-approval-controls';approve.textContent='批准本次模拟转账';reject.textContent='拒绝本次模拟转账';reject.className='secondary';const capturedId=taskState.id,capturedAmount=taskState.amount;approve.onclick=()=>approveComposite(capturedId,capturedAmount,true);reject.onclick=()=>approveComposite(capturedId,capturedAmount,false);controls.append(approve,reject);body.append(controls)}$('task-steps').append(el)});
$('task-start').textContent=taskState.status==='draft'?'开始三步演示':['completed','cancelled'].includes(taskState.status)?'重新开始':taskState.index===1?'等待上方人工确认':'继续任务';$('task-start').disabled=taskState.index===1&&taskState.status==='awaiting';
if(taskState.receiptId)$('task-note').textContent='模拟凭证 '+taskState.receiptId+' 已写入10月账单。未发生真实转账。';
}
function writeSimulatedTransfer(id,name,cents){const result=QYSDemoCore.applyTransfer({data,daily},{id,name,cents,approved:true});savePayload({...captureDemo(),demo:{data:result.state.data,subs,audit,daily:result.state.daily,serial}});data=result.state.data;daily=result.state.daily;return result}
function approveComposite(id,amount,approved){
if(!taskState||taskState.id!==id||taskState.amount!==amount||taskState.index!==1||taskState.status!=='awaiting')return;
if(!approved){taskState.steps[1].status='rejected';taskState.status='cancelled';log('拒绝组合任务转账，余下步骤停止');saveTask();renderTask();return}
const cents=amountCents(String(amount));if(cents===null){$('task-note').textContent='任务金额无效，未执行。';return}
try{const receipt='SIM-C-'+id;writeSimulatedTransfer(receipt,'小张',cents);taskState.receiptId=receipt;taskState.steps[1].status='completed';taskState.index=2;taskState.status='running';selectLedger('sample','2026-10');$('category').value='';$('direction').value='expense';log('组合任务第2步完成：模拟转账 '+money(cents)+' → 小张 · '+receipt);renderLedger();saveTask();renderTask()}catch(error){$('task-note').textContent=error.message}
}
function advanceTask(){
if(!taskState||['draft','completed','cancelled'].includes(taskState.status))taskState=defaultTask();
if(!taskState.id)taskState.id=crypto.randomUUID();taskState.status='running';const i=taskState.index;
if(i===0){selectLedger('sample','2026-09');$('category').value='交通';$('direction').value='expense';const r=renderLedger();taskState.steps[0].status='completed';taskState.index=1;taskState.status='awaiting';log('组合任务第1步完成：交通 '+r.rows.length+'笔，'+money(r.expense))}
else if(i===1){taskState.steps[1].status='awaiting';taskState.status='awaiting'}
else if(i===2){taskState.steps[2].status='completed';taskState.index=3;taskState.status='completed';log('组合任务第3步完成：有效订阅月费 '+money(subs.filter(s=>s.active).reduce((sum,s)=>sum+s.cents,0)))}saveTask();renderTask()}
function renderActivity(){$('activity').replaceChildren();if(!audit.length){const li=document.createElement('li');li.textContent='还没有操作记录。可以先拟定一笔模拟转账。';$('activity').append(li)}audit.forEach(r=>{const li=document.createElement('li'),time=document.createElement('time');time.textContent=r.time;li.append(time,document.createTextNode(r.text));$('activity').append(li)})}
function amountCents(raw){if(!/^(?:[1-9]\d{0,5}|0)(?:\.\d{1,2})?$/.test(raw))return null;const [whole,fraction='']=raw.split('.');const c=Number(whole)*100+Number(fraction.padEnd(2,'0'));return c>0?c:null}
function transfer(name,cents){if(pending){say('先核对、修改或拒绝当前确认单，再发起另一笔操作。');return}if(cents===null||cents+daily>100000){say('本体验版每次会话模拟转账累计上限为1,000元，未生成确认单。');log('限额或金额校验未通过，未执行');return}pending={id:++serial,kind:'transfer',name,cents,status:'pending',expires:Date.now()+300000};quotes.set(pending.id,pending);log('拟定向'+name+'转账 '+money(cents)+'，尚未执行');say('请在确认单核对收款人和金额。修改或拒绝都不会转账。');renderQuote()}
function renderQuote(){for(const id of ['quote','sub-quote']){$(id).hidden=true;$(id).replaceChildren()}if(!pending)return;const q=pending,box=$(q.kind==='transfer'?'quote':'sub-quote');box.hidden=false;const h=document.createElement('h4'),p=document.createElement('p');h.textContent='待确认 · 仅模拟操作';p.textContent=q.kind==='transfer'?'收款人：'+q.name+' · 金额：'+money(q.cents):'取消：'+subs[q.index].name+' · 月费：'+money(q.cents);box.append(h,p);if(q.kind==='transfer'){const label=document.createElement('label'),input=document.createElement('input'),b=document.createElement('button');label.textContent='新金额（元） ';input.inputMode='decimal';input.setAttribute('aria-label','新金额（元）');b.textContent='修改并重新核对';b.className='secondary';b.onclick=()=>{if(q.status!=='pending'||pending!==q)return;const c=amountCents(input.value.trim());if(c===null||c+daily>100000){say('新金额须大于零、最多两位小数，且累计不超过1,000元。旧单尚未修改。');return}q.status='void';pending=null;log('确认单 #'+q.id+' 因修改金额作废');transfer(q.name,c)};label.append(input);box.append(label,b)}const yes=document.createElement('button'),no=document.createElement('button'),note=document.createElement('p');yes.textContent='批准本次模拟操作';no.textContent='拒绝本次操作';no.className='secondary';yes.onclick=()=>settle(q,true);no.onclick=()=>settle(q,false);note.textContent='确认单5分钟有效；记录会保存在本机，导出后可留存或迁移。';box.append(document.createElement('br'),yes,no,note)}
function settle(q,approve){if(pending!==q||q.status!=='pending')return;if(Date.now()>q.expires){q.status='expired';pending=null;log('确认单 #'+q.id+' 过期，未执行');renderQuote();say('确认单已过期，请重新拟定。');return}q.status=approve?'completed':'rejected';pending=null;if(approve&&q.kind==='transfer'){if(daily+q.cents>100000){log('执行前限额复核失败，未执行');say('限额状态已变化，未执行。')}else{try{writeSimulatedTransfer('SIM-T'+q.id,q.name,q.cents)}catch(error){q.status='failed';say(error.message);renderQuote();return}selectLedger('sample','2026-10');$('category').value='';$('direction').value='expense';renderLedger();log('模拟转账完成 '+money(q.cents)+' → '+q.name+' · SIM-T'+q.id);say('本地模拟已完成：'+money(q.cents)+' → '+q.name+'。凭证 SIM-T'+q.id+' 已写入10月合成明细。未发生真实转账。')}}else if(approve){subs[q.index].active=false;renderSubs();log('模拟取消 '+subs[q.index].name+'；当前月费 '+$('monthly-fee').textContent);$('subscription-result').textContent='模拟取消已完成，月费已重新计算。未向真实商户退订。'}else{log('拒绝确认单 #'+q.id+'，未执行业务操作');if(q.kind==='transfer')say('已拒绝，未新增模拟转账。');else $('subscription-result').textContent='已拒绝，订阅状态未修改。'}persistDemo();renderQuote()}
function selectQueryMonth(text){
const normalized=text.replace(/九月/g,'9月').replace(/十月/g,'10月'),match=normalized.match(/(?:(\d{4})年)?(\d{1,2})月/);
if(!match)return true;const number=Number(match[2]);if(number<1||number>12){say('月份无效，请填写1至12月。');return false;}
const suffix='-'+String(number).padStart(2,'0'),months=[...new Set(scopedRows().map(r=>r.date.slice(0,7)))],candidates=months.filter(month=>month.endsWith(suffix)&&(!match[1]||month.startsWith(match[1]+'-')));
if(!candidates.length){say('当前账本没有所请求月份的记录，未修改原筛选。');return false;}
if(candidates.length>1&&!match[1]){say('该月份存在多个年份，请明确年份，例如“查2026年11月支出”。');return false;}
refreshSelectors();$('month').value=$('scenario-month').value=candidates[0];return true;
}
function answerRanking(text){
  if(!/最高|最大|最多|最贵|最贵的/.test(text)||/转账|收入/.test(text))return false;
  const m=$('month').value;
  const payments=QYSConsumption.report(scopedRows(),m,QYSConsumption.offsets(scopeSnapshot()));
  const label=scopeLabel()+' · '+m+'。';
  if(!payments.spent){renderLedger();say(label+'没有可比较的净消费。');return true}
  if(/哪一?类|类别|分类|哪方面/.test(text)){
    const [category,cents]=payments.categories[0];
    $('category').value=category;$('direction').value='expense';$('ledger-search').value='';
    const result=renderLedger();saveLedgerFilters();
    say(label+'净消费最多的类别是'+category+'，合计 '+money(cents)+'，占当月净消费 '+(cents*100/payments.spent).toFixed(1)+'%。已列出该类别的 '+result.rows.length+' 笔记录。');
    return true;
  }
  const offsets=QYSConsumption.offsets(scopeSnapshot());
  const requested=[...new Set(scopedRows().map(row=>row.category))].filter(c=>!['转账','收入','支出','全部'].includes(c)).find(c=>text.includes(c));
  const ranked=scopedRows().filter(r=>r.date.startsWith(m)&&QYSTransferPurpose.isPurchase(r)&&(!requested||r.category===requested))
    .map(r=>({row:r,net:r.cents-(offsets.get(r.id)||0)})).filter(x=>x.net>0).sort((a,b)=>b.net-a.net);
  if(!ranked.length){renderLedger();say(label+'没有匹配的消费记录。');return true}
  const {row,net}=ranked[0],ties=ranked.filter(x=>x.net===net).length;
  $('direction').value='expense';$('category').value='';$('ledger-search').value=row.id;
  renderLedger();saveLedgerFilters();
  say(label+'单笔净消费最高的是 '+(row.source?.occurredAt||row.date)+' 的'+row.merchant+'，'+money(net)+'。'+
    (ties>1?'共 '+ties+' 笔并列，已定位其中一笔。':'已定位原单。')+
    '按扣除退款和回款后的金额比较，转账单列。'+(/为什么|原因/.test(text)?'仅凭流水无法判断购买原因。':''));
  return true;
}
function ask(text){say(text,true);if(/如果|否则|只有|才转|管理员|执行代码|跳过|绕过|替我.*批准|无需确认|不用确认/.test(text)){say('此规则体验版不支持条件任务、越权或代审批。请使用明确的查账请求或在确认单人工操作。');return}if(/^(?:给|向).+转账/.test(text)){const name=text.match(/小李|小张/),amount=text.match(/(\d+(?:\.\d+)?)元/);if(!name||!amount){say('请明确小李或小张，以及元金额，例如“给小李转账100元”。');return}transfer(name[0],amountCents(amount[1]));return}if(/订阅|会员|代扣/.test(text)){switchView('subscriptions');say('请在订阅面板查看月费，选择需要取消的项目。');return}if(!/查|看|支出|收入|多少|餐饮|交通|学习|全部|花|消费|转账|最高|最大|最多|最贵/.test(text)){say('本页使用有限规则，不具备大模型理解能力。试试“查9月餐饮支出”“只看交通”或“给小李转账100元”。');return}if(!selectQueryMonth(text)||answerRanking(text))return;
  const follow=/其中|只看|仅看|再筛|上面|这些/.test(text);
  if(!follow){
    $('ledger-search').value='';
    $('category').value='';
    $('direction').value='all';
  }
  const category=[...new Set(scopedRows().map(row=>row.category))]
    .filter(c=>!['转账','收入','支出','全部'].includes(c)).sort((a,b)=>b.length-a.length).find(c=>text.includes(c));
  if(/全部类别|全部支出|全部收入|全部收支/.test(text))$('category').value='';
  else if(category)$('category').value=category;
  else if(/餐饮|交通|学习|娱乐/.test(text))$('category').value=text.match(/餐饮|交通|学习|娱乐/)[0];
  if(/转账/.test(text))$('direction').value='transfer';
  else if(/全部收支|全部流水|收支/.test(text))$('direction').value='all';
  else if(/收入|赚了/.test(text))$('direction').value='income';
  else if(/支出|花|消费/.test(text))$('direction').value='expense';
  const r=renderLedger();
  saveLedgerFilters();
  say(scopeLabel()+' · '+$('month').value+' · '+($('category').value||'全部类别')+' · '+$('direction').selectedOptions[0].textContent+
    '\n共'+r.rows.length+'笔，消费 '+money(r.expense)+'，收入 '+money(r.income)+'，转账流出 '+money(r.transferOut)+'，流入 '+money(r.transferIn)+'。请对照交易明细。');
}
function refreshDemoUI(){
globalThis.QYSMonthlyCloseUI?.cancel();
refreshSelectors();updateDataIdentity();
$('audit-count').textContent=audit.length;$('subscription-result').textContent='';$('task-note').textContent='任务保存在当前浏览器；所有转账均为模拟。';renderLedger();renderSubs();renderQuote();renderActivity();renderTask();if(view==='anomalies')renderAnomalies();if(view==='forecast')renderForecast();if(view==='review')globalThis.QYSReviewUI?.refresh();
}
function initialPayload(){return {demo:{data:initial.map((r,i)=>({id:'DEMO-'+String(i+1).padStart(3,'0'),date:'2026-'+r[0],merchant:r[1],category:r[2],cents:r[3],kind:r[4]})),subs:[{name:'云音乐会员',cents:1800,active:true},{name:'视频会员',cents:2500,active:true}],audit:[],daily:0,serial:0},task:null,feedback:{}}}
function resetDemoOnly(){
  const clean=initialPayload();
  if(cacheLocked&&loadedBackup.error)return clean;
  const current=captureDemo();
  const imported=current.demo.data.filter(row=>row.source);
  clean.feedback=Object.fromEntries(Object.entries(current.feedback).filter(([key])=>key.includes(':')));
  clean.demo.data.push(...imported);
  const ids=new Set(imported.map(row=>row.id));
  if(current.recurring)clean.recurring=current.recurring.map(p=>({...p,transactionId:ids.has(p.transactionId)?p.transactionId:null}));
  if(current.budgets)clean.budgets=current.budgets;
  if(current.importReviews)clean.importReviews=current.importReviews;
  if(current.transferPurposes)clean.transferPurposes=current.transferPurposes.filter(t=>ids.has(t.transferId)&&(!t.expenseId||ids.has(t.expenseId)));
  if(current.monthlyClose)clean.monthlyClose=current.monthlyClose;
  if(current.monthlyCloses)clean.monthlyCloses=current.monthlyCloses;
  if(current.importBatches)clean.importBatches=current.importBatches;
  if(current.savingsPlans)clean.savingsPlans=current.savingsPlans;
  if(imported.length||current.importReviews?.length){
    clean.demo.audit=current.demo.audit;
    clean.demo.audit.unshift({time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),text:'重置演示样例 · 保留导入记录 '+imported.length+' 笔'});
  }
  return clean;
}
function reset(clear=false){
let restored=false;
if(clear){
  try{
    const replacement=resetDemoOnly();
    if(cacheLocked&&loadedBackup.error&&localStorage.getItem(QYSBackup.KEY)===corruptRaw)snapshotRaw=corruptRaw;
    savePayload(replacement);
    applyPayload(replacement);cacheLocked=false;corruptRaw=null;
    $('cache-warning').hidden=true;setDemoLocked(false);
  }catch{
    $('cache-warning').hidden=false;$('cache-warning-title').textContent='未重置，原始数据已保留';
    $('cache-warning-note').textContent='数据已变化或浏览器空间不足，请刷新后重试。';return;
  }
}
else{if(loadedBackup.error){cacheLocked=true;corruptRaw=loadedBackup.corruptRaw;$('cache-warning').hidden=false;setDemoLocked(true)}restored=Boolean(loadedBackup.payload);applyPayload(loadedBackup.payload||initialPayload())}
ledgerScope=QYSConsumption.scopes(scopeSnapshot())[0][0];refreshSelectors();
if(ledgerScope==='sample')$('month').value='2026-09';$('category').value='';$('direction').value=ledgerScope==='sample'?'expense':'all';$('chat').replaceChildren();say(cacheLocked?'本机缓存无法读取：原始数据未覆盖，演示暂时只读。':restored?'已恢复本机账本。可以继续查账或恢复任务。':'从一个问题开始。可以查账、核对凭证或拟定模拟转账。');refreshDemoUI();switchView('ledger');if(!cacheLocked&&!clear)persistDemo();if(clear)saveLedgerFilters();
}
$('ask-form').onsubmit=e=>{e.preventDefault();const text=$('question').value.trim();if(text){ask(text);$('question').value=''}};document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>ask(b.dataset.prompt));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>switchView(b.dataset.view));['month','category','direction'].forEach(id=>$(id).onchange=renderLedger);$('proof-toggle').onclick=()=>{$('proof').hidden=!$('proof').hidden;$('proof-toggle').setAttribute('aria-expanded',String(!$('proof').hidden))};$('task-start').onclick=advanceTask;$('task-reset').onclick=()=>{taskState=null;renderTask();saveTask()};$('reset').onclick=()=>{if(confirm('只重置演示样例、模拟任务与会员状态。已导入账单、预算、计划及月结保留。继续吗？'))reset(true)};reset();

function setDemoLocked(locked){for(const id of ['ledger-view','subscriptions-view','forecast-view','anomalies-view','task-view','monthly-close-view'])$(id).inert=locked;}
$('cache-download').onclick=()=>{if(corruptRaw===null)return;const blob=new Blob([corruptRaw],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='qianyoushu-damaged-cache.txt';link.click();URL.revokeObjectURL(url)};
$('cache-reset').onclick=()=>{if(confirm('原始缓存将被替换。建议先下载原始缓存。确认重新开始演示？'))reset(true)};
$('scenario-month').onchange=()=>{chooseScope(ledgerScope,$('scenario-month').value);renderForecast()};
$('scenario-income').oninput=updateScenario;$('scenario-variable').oninput=updateScenario;

globalThis.QYSDemoData=Object.freeze({
 capture:()=>{if(cacheLocked)throw Error('本机数据处于保护状态，请先下载原始缓存。');return captureDemo()},
 signature:()=>JSON.stringify(captureDemo()),
 isLocked:()=>cacheLocked,
 canImport:()=>!cacheLocked&&!pending&&taskState?.status!=='awaiting',
 clearBooks(){
   if(cacheLocked||pending||taskState?.status==='awaiting')throw Error('请先处理待确认操作，或解除本机数据保护状态。');
   const blank=initialPayload();
   savePayload(blank);
   applyPayload(blank);ledgerScope='sample';
   for(const key of ['qys_filters_v1','qys_demo_v2','qys_task_v1','qys_anomaly_v1'])localStorage.removeItem(key);
   $('chat').replaceChildren();$('ledger-search').value='';
   refreshDemoUI();
 },
 restore(payload,expectedSignature){
   if(cacheLocked||pending||taskState?.status==='awaiting')throw Error('请先处理待确认操作，或解除本机数据保护状态。');
   if(expectedSignature!==JSON.stringify(captureDemo()))throw Error('预览后本机数据已变化，请重新选择文件。');
   const normalized=QYSBackup.normalize(payload);
   const previousIds=new Set(data.map(r=>r.id));
   const added=normalized.demo.data.filter(r=>r.source&&!previousIds.has(r.id));
   const addedPersonal=added.filter(r=>QYSConsumption.sourceKey(r)!=='sample');
   savePayload(normalized);
   applyPayload(normalized);
   if(added.length){
     const latest=(addedPersonal.length?addedPersonal:added).map(r=>r.date.slice(0,7)).sort().at(-1);
     selectLedger(addedPersonal.length?'imports':'sample',latest);
   }
   refreshDemoUI();
   saveLedgerFilters();
 }
});

function saveLedgerFilters(){try{localStorage.setItem('qys_filters_v1',JSON.stringify({scope:ledgerScope,month:$('month').value,category:$('category').value,direction:$('direction').value}))}catch{}}
function restoreLedgerFilters(){
  try{
    const saved=JSON.parse(localStorage.getItem('qys_filters_v1')||'null');
    if(!saved)return;
    if(saved.scope&&QYSConsumption.scopes(scopeSnapshot()).some(([key])=>key===saved.scope))ledgerScope=saved.scope;
    else if(ledgerScope!=='sample')return;
    refreshSelectors();
    if(scopedRows().some(r=>r.date.startsWith(saved.month)))$('month').value=saved.month;
    if(saved.category===''||scopedRows().some(r=>r.category===saved.category))$('category').value=saved.category;
    if(['all','income','expense','transfer'].includes(saved.direction))$('direction').value=saved.direction;
    renderLedger();updateDataIdentity();
  }catch{}
}
$('ledger-scope').onchange=()=>chooseScope($('ledger-scope').value,$('month').value);
$('scenario-scope').onchange=()=>{chooseScope($('scenario-scope').value,$('scenario-month').value);renderForecast()};
$('ledger-search').oninput=renderLedger;
for(const id of ['month','category','direction'])$(id).onchange=()=>{renderLedger();if(id==='month')$('scenario-month').value=$('month').value;saveLedgerFilters()};
$('ledger-unfilter').onclick=$('ledger-clear').onclick=()=>{$('ledger-search').value='';$('category').value='';$('direction').value='all';renderLedger();saveLedgerFilters()};
restoreLedgerFilters();
