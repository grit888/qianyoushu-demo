(function(root){
  'use strict';
  const validMonth=/^20\d{2}-(0[1-9]|1[0-2])$/;
  function signed(value) {
    if(!Number.isSafeInteger(value))throw Error('金额超出安全范围。');
    return value;
  }
  function cents(value) {
    if(value==null)return null;
    if(!Number.isSafeInteger(value)||value<0)throw Error('金额必须是非负整数分。');
    return value;
  }
  function calculate(input){
    if(!input||typeof input!=='object'||!validMonth.test(input.month||''))throw Error('月份格式无效。');
    if(typeof input.scope!=='string'||!input.scope.trim()||input.scope.length>100)throw Error('账单范围无效。');
    const income=cents(input.income)??0,grossExpense=cents(input.grossExpense)??0,offsets=cents(input.offsets)??0;
    const pending=Number.isInteger(input.pending)&&input.pending>=0?input.pending:0;
    const openingBalance=cents(input.openingBalance),actualBalance=cents(input.actualBalance);
    const netExpense=grossExpense-offsets;
    if(netExpense<0)throw Error('抵扣金额不能超过原始消费。');
    // Raw cash flows are dated by receipt. Net consumption is dated by purchase.
    const transferIn=cents(input.transferIn)??0,transferOut=cents(input.transferOut)??0;
    const refundIn=cents(input.refundIn)??offsets;
    const cashChange=signed(income-grossExpense+refundIn+transferIn-transferOut);
    const theoreticalBalance=openingBalance===null?null:signed(openingBalance+cashChange);
    const difference=theoreticalBalance===null||actualBalance===null?null:signed(actualBalance-theoreticalBalance);
    const status=difference===null?'incomplete':difference===0?'matched':'difference';
    const categories=Array.isArray(input.categories)?input.categories.map(([name,value])=>{
      if(typeof name!=='string'||!name.trim()||!Number.isSafeInteger(value)||value<0)throw Error('分类汇总无效。');
      return[name,value];
    }):[];
    return {month:input.month,scope:input.scope,income,grossExpense,offsets,netExpense,pending,categories,
      coverage:input.coverage||{first:'',last:''},openingBalance,actualBalance,theoreticalBalance,difference,
      transferIn,transferOut,refundIn,cashChange,budgetDifference:input.budgetDifference==null?null:signed(input.budgetDifference),status};
  }
  function budgetDifference(budgets){
    return budgets?.length ? signed(budgets.reduce((sum,b)=>sum+b.cents-(b.actual??0),0)) : null;
  }
  function fromLedger(snapshot,month,scope,openingBalance,actualBalance) {
    const c=root.QYSConsumption;
    const {rows,pending}=c.selectScope(snapshot,scope);
    const report=c.report(rows,month,c.offsets(snapshot));
    const refunds=c.refundsFor(snapshot,scope).filter(x=>x.date.startsWith(month));
    const dates=refunds.map(x=>x.date.slice(0,10));
    let transferIn=0,transferOut=0,refundIn=refunds.reduce((sum,x)=>sum+x.cents,0);
    let unresolved=0;
    for(const row of rows){
      if(row.id.startsWith('SIM-'))continue;
      if(row.source?.refundCents){
        if(row.source.refundMonth===month)refundIn+=row.source.refundCents;
        if(!row.source.refundMonth)unresolved++;
      }
      if(!row.date.startsWith(month))continue;
      dates.push(row.date);
      if(row.category!=='转账')continue;
      if(row.kind==='income')transferIn+=row.cents;
      else transferOut+=row.cents;
    }
    dates.sort();
    const budget=root.QYSBudget.report(snapshot,month,scope);
    const result=calculate({month,scope,income:report.income,grossExpense:report.gross,offsets:report.reimbursed,
      transferIn,transferOut,refundIn,openingBalance,actualBalance,categories:report.categories,
      pending:pending.filter(x=>!x.date||x.date.startsWith(month)).length,
      coverage:{first:dates[0]||'',last:dates.at(-1)||''},budgetDifference:budgetDifference(budget)});
    if(unresolved) {
      result.status='unresolved';
      result.theoreticalBalance=result.difference=result.cashChange=null;
    }
    return {...result,unresolved,budgetCount:budget.length};
  }
  function history(p){return p.monthlyCloses??(p.monthlyClose?[p.monthlyClose]:[])}
  function find(p,scope,month){return history(p).find(x=>x.scope===scope&&x.month===month)}
  function save(p,entry){
    p.monthlyCloses=[{...entry},...history(p).filter(x=>x.scope!==entry.scope||x.month!==entry.month)];
    delete p.monthlyClose;
  }
  root.QYSMonthlyClose=Object.freeze({calculate,budgetDifference,fromLedger,history,find,save});
})(globalThis);
