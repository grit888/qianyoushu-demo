(function (root) {
  'use strict';
  // Identify the bundled CSV examples even if imported under a different source name.
  const examples = new Set([
    '2026-11-01 12:30:00|示例食堂|expense|1850',
    '2026-11-01 18:30:00|示例食堂|expense|1850',
    '2026-11-02|示例生活费|income|300000',
    '2026-11-03|示例公交|expense|200'
  ]);

  function sourceKey(row) {
    if (!row?.source || examples.has([row.source.occurredAt,row.merchant,row.kind,row.cents].join('|'))) return 'sample';
    return 'file:'+row.source.name;
  }
  function scopes(snapshot) {
    const names = new Set();
    for (const row of snapshot.demo.data) {
      if (sourceKey(row) !== 'sample') names.add(row.source.name);
    }
    for (const item of root.QYSImportReview.pending(snapshot.importReviews)) names.add(item.source);
    const options = names.size ? [['imports','全部导入账单'], ...[...names].map(name=>['file:'+name,name])] : [];
    options.push(['sample','演示账本']);
    return options;
  }
  function selectScope(snapshot, scope) {
    const includes = key => scope === 'imports' ? key !== 'sample' : key === scope;
    return {
      rows:snapshot.demo.data.filter(row=>includes(sourceKey(row))),
      pending:root.QYSImportReview.pending(snapshot.importReviews).filter(item=>includes('file:'+item.source))
    };
  }
  function months(rows,pending) {
    return [...new Set([...rows,...pending].filter(row=>row.date).map(row=>row.date.slice(0,7)))].sort().reverse();
  }
  // Include refund-only months even when the original charge was in an earlier file.
  function refundsFor(snapshot,scope) {
    const ids=new Set(selectScope(snapshot,scope).rows.map(row=>row.id));
    return (snapshot.importReviews||[]).filter(item=>item.state==='applied'&&ids.has(item.expenseId));
  }
  function monthsFor(snapshot,scope) {
    const {rows,pending}=selectScope(snapshot,scope);
    const refundMonths=rows.filter(r=>r.source?.refundMonth).map(r=>({date:r.source.refundMonth}));
    return months(rows,[...pending,...refundsFor(snapshot,scope),...refundMonths]);
  }
  function sameLedgerKind(a,b) {
    return (sourceKey(a)==='sample')===(sourceKey(b)==='sample');
  }
  function offsets(snapshot) {
    const rows = new Map(snapshot.demo.data.map(row=>[row.id,row]));
    const returns = (snapshot.transferPurposes || []).filter(entry=>entry.purpose==='reimbursement'
      && sameLedgerKind(rows.get(entry.transferId),rows.get(entry.expenseId)));
    const amounts = root.QYSTransferPurpose.amountsByExpense(returns);
    for (const [id,cents] of root.QYSImportReview.refundOffsets(snapshot.importReviews)) {
      amounts.set(id,(amounts.get(id) || 0)+cents);
    }
    return amounts;
  }
  function report(rows, month, offsets = new Map()) {
    const scoped = rows.filter(r => r.date.slice(0,7) === month);
    const byCategory = new Map(), merchants = new Map();
    let income = 0, spent = 0, gross = 0, reimbursed = 0, count = 0;
    for (const r of scoped) {
      if (r.id.startsWith('SIM-') || r.category === '转账') continue;
      if (r.kind === 'income') { income += r.cents; continue; }
      if (r.kind !== 'expense') continue;
      // Some platform files already store the net payment. Keep original and paid amounts distinct.
      const embedded = r.source?.refundCents || 0;
      const returned = (offsets.get(r.id) || 0) + embedded;
      const net = r.cents + embedded - returned;
      gross += r.cents + embedded;
      reimbursed += returned;
      spent += net;
      count++;
      const category = byCategory.get(r.category) || {gross:0,offset:0,net:0};
      category.gross += r.cents + embedded;
      category.offset += returned;
      category.net += net;
      byCategory.set(r.category,category);
      if (net === 0) continue;
      merchants.set(r.merchant,(merchants.get(r.merchant) || 0) + net);
    }
    const rank = map => [...map].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],'zh'));
    const dates = scoped.map(r => r.date).sort();
    return {income,spent,gross,reimbursed,count,byCategory,categories:rank([...byCategory].filter(([,value])=>value.net>0).map(([key,value])=>[key,value.net])),merchants:rank(merchants),first:dates[0],last:dates.at(-1)};
  }

  // These are prompts to inspect evidence. Never remove, merge or recategorize a transaction.
  function candidates(snapshot,scope){
    const {rows}=selectScope(snapshot,scope);
    const result=[],groups=new Map(),deductions=offsets(snapshot);
    const push=(type,rows)=>result.push({type,rows,key:[type,...rows.map(r=>r.id)].join(':')});
    for(const row of rows){
      if(!row.source||sourceKey(row)==='sample'||row.kind!=='expense'||row.category==='转账'
        ||deductions.get(row.id)||row.source.refundCents)continue;
      const key=JSON.stringify([row.source.name,row.merchant]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(row);
    }
    for(const group of groups.values()){
      const previous=new Map(),buckets=new Map();
      group.sort((a,b)=>a.source.occurredAt.localeCompare(b.source.occurredAt)||a.id.localeCompare(b.id));
      for(const row of group){
        const [year,month]=row.date.split('-').map(Number),index=year*12+month;
        if(!buckets.has(index))buckets.set(index,[]);
        buckets.get(index).push(row);
        const time=row.source.occurredAt.split(' ')[1];
        if(!time)continue;
        const [h,m,s=0]=time.split(':').map(Number),seconds=h*3600+m*60+s;
        const last=previous.get(row.cents);
        if(last&&last.row.date===row.date&&seconds>=last.seconds&&seconds-last.seconds<=300)push('near',[last.row,row]);
        previous.set(row.cents,{seconds,row});
      }
      for(const index of buckets.keys()){
        const period=[index-2,index-1,index].map(n=>buckets.get(n));
        if(!period.every(items=>items?.length===1))continue;
        const [a,b,c]=period.map(items=>items[0]),days=[a,b,c].map(x=>Number(x.date.slice(8,10)));
        if(Math.max(...days)-Math.min(...days)<=5&&a.cents===b.cents&&c.cents>b.cents)push('rise',[a,b,c]);
      }
    }
    return result.sort((a,b)=>b.rows.at(-1).source.occurredAt.localeCompare(a.rows.at(-1).source.occurredAt));
  }
  root.QYSConsumption = Object.freeze({candidates,sourceKey,sameLedgerKind,scopes,selectScope,months,monthsFor,refundsFor,offsets,report});
})(globalThis);
