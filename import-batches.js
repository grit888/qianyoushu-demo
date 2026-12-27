(function(root){
  'use strict';
  // Only final accepted identifiers belong to a batch. Never infer ownership by date or merchant.
  function normalize(payload, batches) {
    const invalid=()=>{throw Error('导入批次无效或引用重复。');};
    if(!Array.isArray(batches)||batches.length>20000)invalid();
    const records=new Map(payload.demo.data.filter(row=>row.source).map(row=>[row.id,row.source.name]));
    const reviews=new Map((payload.importReviews||[]).map(item=>[item.id,item.source]));
    const seen=new Set();
    function owned(ids,source,index) {
      if(!Array.isArray(ids))invalid();
      for(const id of ids) {
        if(index.get(id)!==source)invalid();
        index.delete(id);
      }
      return ids.slice();
    }
    return batches.map(item=>{
      if(!item||Object.keys(item).some(k=>!['id','createdAt','source','records','reviews'].includes(k)))invalid();
      const {id,createdAt,source}=item;
      if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)||seen.has(id)
        ||typeof createdAt!=='string'||!Number.isFinite(Date.parse(createdAt))||new Date(createdAt).toISOString()!==createdAt
        ||typeof source!=='string'||!source.trim()||source.length>80)invalid();
      seen.add(id);
      const batch={id,createdAt,source,records:owned(item.records,source,records),reviews:owned(item.reviews,source,reviews)};
      if(!batch.records.length&&!batch.reviews.length)invalid();
      return batch;
    });
  }
  function preview(snapshot, id) {
    const batch=snapshot.importBatches?.find(item=>item.id===id);
    if(!batch)throw Error('找不到这次导入，请重新选择。');
    const records=new Set(batch.records), reviews=new Set(batch.reviews);
    const next={...snapshot,demo:{...snapshot.demo,data:snapshot.demo.data.filter(row=>!records.has(row.id))},
      importBatches:snapshot.importBatches.filter(item=>item!==batch),
      feedback:Object.fromEntries(Object.entries(snapshot.feedback).filter(([key])=>!key.split(':').slice(1).some(ref=>records.has(ref))))};
    const effects={reopened:0,unlinked:0,marks:Object.keys(snapshot.feedback).length-Object.keys(next.feedback).length,transfers:0,refunds:0};
    if(snapshot.importReviews)next.importReviews=snapshot.importReviews.filter(item=>{
      if(!reviews.has(item.id))return true;
      if(item.state==='applied'&&!records.has(item.expenseId))effects.refunds++;
      return false;
    }).map(item=>{
      if(!records.has(item.expenseId))return item;
      effects.reopened++;
      const {expenseId,...rest}=item;
      return {...rest,state:'pending'};
    });
    if(snapshot.transferPurposes)next.transferPurposes=snapshot.transferPurposes.filter(item=>{
      if(!records.has(item.transferId)&&!records.has(item.expenseId))return true;
      effects.transfers++;
      return false;
    });
    if(snapshot.recurring)next.recurring=snapshot.recurring.map(plan=>{
      if(!records.has(plan.transactionId))return plan;
      effects.unlinked++;
      return {...plan,transactionId:null};
    });
    return {next,effects};
  }
  root.QYSBatches=Object.freeze({normalize,preview});
})(globalThis);
