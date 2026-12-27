(function(root){
  'use strict';
  const consumption=root.QYSConsumption;
  function shift(month,count){
    const [yr,mo]=month.split('-').map(Number);
    return new Date(Date.UTC(yr,mo-1+count,1)).toISOString().slice(0,7);
  }
  function savings(current,plan){
    if(!plan)return null;
    const available=plan.funds-current.spent-plan.reserve;
    const adjustable=current.categories.find(([name])=>name!==plan.keep&&name!=='未分类')||null;
    return {available,room:available-plan.target,adjustable,
      typicalGap:plan.typical===null?null:plan.funds-plan.typical-plan.target};
  }
  // Compare the same calendar days only. Dates describe recorded activity, not proof of complete coverage.
  const day=date=>Number(date.slice(8,10));
  function overview(snapshot,scope,month){
    const months=consumption.monthsFor(snapshot,scope);
    const {rows,pending}=consumption.selectScope(snapshot,scope);
    const entries=rows.filter(row=>!row.id.startsWith('SIM-')&&row.category!=='转账');
    const offsets=consumption.offsets(snapshot);
    const report=(m,list=entries)=>consumption.report(list,m,offsets);
    const current=report(month);
    const pendingCount=pending.filter(item=>!item.date||item.date.startsWith(month)).length;
    const plan=snapshot.savingsPlans?.find(p=>p.scope===scope&&p.month===month)||null;
    let comparison=null;
    const series=[], daily=[];
    if(month&&months.length) {
      // A window always includes the selected month and preserves gaps as missing values.
      const end=month<shift(months[0],-5)?month:months[0];
      for(let i=-5;i<=0;i++){
        const m=shift(end,i);
        if(m<months.at(-1))continue;
        const r=report(m);
        series.push({month:m,spent:r.first?r.spent:null,income:r.first?r.income:null});
      }
      const prev=shift(month,-1), before=report(prev);
      if(current.first&&before.first&&!pendingCount&&!pending.some(it=>it.date.startsWith(prev))){
        const from=Math.max(day(current.first),day(before.first)), to=Math.min(day(current.last),day(before.last));
        if(from<=to){
          const match=entries.filter(r=>day(r.date)>=from&&day(r.date)<=to);
          const a=report(prev,match), b=report(month,match);
          if(a.first&&b.first&&(a.count||b.count))comparison={from,to,prior:a.spent,current:b.spent,delta:b.spent-a.spent};
        }
      }
      const grouped=new Map();
      for(const row of entries){
        if(!row.date.startsWith(month))continue;
        const d=day(row.date);
        if(!grouped.has(d))grouped.set(d,[]);
        grouped.get(d).push(row);
      }
      let spent=0,income=0;
      for(const d of [...grouped.keys()].sort((a,b)=>a-b)){
        const amount=report(month,grouped.get(d));
        spent+=amount.spent;
        income+=amount.income;
        daily.push({day:d,spent,income});
      }
    }
    return {scope,month,current,series,daily,comparison,pendingCount,plan,projection:savings(current,plan)};
  }
  root.QYSInsights=Object.freeze({overview,savings});
})(globalThis);
