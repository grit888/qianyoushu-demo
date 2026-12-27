(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const app=root.QYSDemoData, workspace=root.QYSWorkspace, spending=root.QYSConsumption;
  const frames=new Map(), palette=['#51caff','#9173ff','#5ce2ce','#ffc777','#e3a4ff'];
  const money=c=>(c<0?'−':'')+'¥'+(Math.abs(c)/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const label=m=>m.slice(0,4)+'年'+Number(m.slice(5))+'月';
  let planRequested=false;
  function make(tag,cls,content) {
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(content!==undefined)node.textContent=content;
    return node;
  }
  function svg(tag,attrs,content) {
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [name,value] of Object.entries(attrs))node.setAttribute(name,value);
    if(content!==undefined)node.textContent=content;
    return node;
  }
  function fill(select,pairs,selected){
    select.replaceChildren(...pairs.map(([value,name])=>new Option(name,value)));
    select.value=pairs.some(([key])=>key===selected)?selected:pairs[0]?.[0]||'';
    select.disabled=pairs.length<2;
  }
  function selectMonth(key,month) {
    const frame=frames.get(key);
    if(!frame||!month)return;
    workspace.choose(frame.scope,month);
    if(key==='home')refreshHome();
    else root.QYSReviewUI.refresh();
  }
  const tick=c=>{
    const yuan=c/100;
    return yuan>=1e8?+(yuan/1e8).toFixed(1)+'亿':yuan>=10000?+(yuan/10000).toFixed(1)+'万':String(+yuan.toFixed(2));
  };
  function chart(key){
    const frame=frames.get(key);
    if(!frame)return;
    const {series,daily,month}=frame, multi=$(key+'-mode').value==='monthly';
    const node=$(key+'-chart'), reading=$(key+'-reading'), points=multi?series:daily;
    const valid=points.filter(p=>p.spent!==null);
    node.replaceChildren();
    node.classList.toggle('is-monthly',multi);
    if(!valid.length){
      node.append(make('p','q-empty','没有可统计的收支记录'));
      reading.textContent=multi?'缺少记录的月份不计为零。':'转账和待核对流水不计入消费。';
      return;
    }
    const w=Math.max(238,node.clientWidth||380), h=154, top=12, bottom=125;
    const max=Math.max(1,...valid.flatMap(p=>multi?[p.income,p.spent]:[p.spent]));
    const base=10**Math.max(0,Math.floor(Math.log10(max/3)));
    const step=Math.max(1,Math.ceil(Math.ceil(max/(3*base)*2)*base/2)), limit=step*3;
    const left=Math.max(29,tick(limit).length*7+13),right=w-10,range=right-left;
    const plot=svg('svg',{viewBox:'0 0 '+w+' '+h,width:'100%',height:h,'aria-hidden':'true'});
    const y=value=>bottom-(bottom-top)*value/limit;
    const col=range/points.length;
    const x=(point,i)=>multi||points.length===1?left+(i+.5)*col:
      left+(point.day-points[0].day)/(points.at(-1).day-points[0].day)*range;
    const defs=svg('defs',{});
    for(const [name,start,end] of [['area','#8c72ff','#7454ff'],['earn','#71e5ff','#326dff'],['spend','#cf9dff','#7947ff']]){
      const gradient=svg('linearGradient',{id:key+name,x1:0,x2:0,y1:0,y2:1});
      gradient.append(svg('stop',{offset:0,'stop-color':start,'stop-opacity':name==='area'?.52:1}),
        svg('stop',{offset:1,'stop-color':end,'stop-opacity':name==='area'?.03:.95}));
      defs.append(gradient);
    }
    plot.append(defs);
    for(let i=0;i<=3;i++){
      const at=y(step*i);
      plot.append(svg('line',{x1:left,y1:at,x2:right,y2:at,stroke:'#8598dc','stroke-opacity':.24,'stroke-dasharray':i?'3 4':'none'}),
        svg('text',{x:left-8,y:at+4,'text-anchor':'end'},tick(step*i)));
    }
    const line=points.map((p,i)=>(i?'L':'M')+x(p,i)+' '+y(p.spent)).join(' ');
    if(!multi&&points.length>1){
      plot.append(svg('path',{d:line+' V'+bottom+' H'+left+' Z',fill:'url(#'+key+'area)'}),
        svg('path',{d:line,stroke:'#b19aff','stroke-width':3,'stroke-linejoin':'round',fill:'none'}));
    }
    const cursor=svg('line',{y1:top,y2:bottom,stroke:'#d4ddff','stroke-opacity':.7,'stroke-dasharray':'3 3'});
    const markers=[];
    plot.append(cursor);
    node.append(plot);
    function read(i){
      const p=points[i],at=x(p,i);
      cursor.setAttribute('x1',at);cursor.setAttribute('x2',at);
      for(const [n,m] of markers.entries())m.setAttribute('r',n===i?4.6:2.7);
      reading.replaceChildren(make('span','',multi?Number(p.month.slice(-2))+' 月':p.day+' 日累计'));
      if(p.spent===null){reading.append('缺少记录');return;}
      if(multi)reading.append(make('span','q-in','收入 '+money(p.income)));
      reading.append(make('span','q-out',(multi?'消费 ':'净消费 ')+money(p.spent)));
    }
    let active=multi?Math.max(0,points.findIndex(item=>item.month===month)):points.length-1;
    const every=Math.max(1,Math.floor(range/39));
    let lastLabel=-Infinity;
    points.forEach((p,i)=>{
      const at=x(p,i);
      if(multi){
        const bar=Math.min(21,col*.28);
        if(p.spent===null)plot.append(svg('text',{x:at,y:bottom-7,'text-anchor':'middle'},'—'));
        else for(const [v,dx,tone] of [[p.income,-bar-1.5,'earn'],[p.spent,1.5,'spend']]){
          if(v===0)continue;
          const height=Math.max(1,bottom-y(v));
          plot.append(svg('rect',{x:at+dx,y:bottom-height,width:bar,height,rx:Math.min(height/2,3),fill:'url(#'+key+tone+')'}));
        }
      }else{
        const dot=svg('circle',{cx:at,cy:y(p.spent),r:2.7,fill:'#a77aff',stroke:'#f0eeff','stroke-width':1.4});
        markers.push(dot);plot.append(dot);
      }
      const last=i===points.length-1;
      if(multi||i===0||last||at-lastLabel>=range/every-3&&right-at>31){
        const anchor=multi||points.length===1?'middle':last?'end':i?'middle':'start';
        plot.append(svg('text',{x:at,y:146,'text-anchor':anchor},multi?Number(p.month.slice(-2))+'月':p.day+'日'));
        lastLabel=at;
      }
      const hit=make('button','q-probe');
      const prev=i?(at+x(points[i-1],i-1))/2:left-6;
      const next=last?right+6:(at+x(points[i+1],i+1))/2;
      hit.type='button';
      hit.style.left=prev/w*100+'%';hit.style.width=(next-prev)/w*100+'%';
      hit.setAttribute('aria-label',(multi?label(p.month):label(month)+p.day+'日累计')+
        (p.spent===null?'，无收支记录':'，'+(multi?'收入 '+money(p.income)+'，':'')+'净消费 '+money(p.spent))+
        (multi&&p.spent!==null?'，切换至该月':''));
      hit.onpointerenter=hit.onfocus=()=>read(i);
      hit.onclick=()=>{
        if(multi&&p.spent!==null&&p.month!==month){
          selectMonth(key,p.month);
          node.querySelectorAll('button')[i]?.focus({preventScroll:true});
        }else{active=i;read(i);}
      };
      hit.onkeydown=event=>{
        const next=i+(event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0);
        if(next!==i){event.preventDefault();node.querySelectorAll('button')[next]?.focus({preventScroll:true});}
      };
      node.append(hit);
    });
    node.onpointerleave=()=>read(active);
    read(active);
  }
  function mix(key,frame){
    const {current}=frame, container=$(key+'-mix');
    container.replaceChildren();
    if(!current.spent){container.append(make('p','q-empty','暂无净消费，无法计算占比。'));return;}
    const entries=current.categories.slice(0,5);
    if(current.categories.length>5)entries[4]=['其他合计',current.categories.slice(4).reduce((sum,[,n])=>sum+n,0)];
    const wheel=make('div','q-donut'),list=make('div','q-key');
    const center=make('div','q-donut-label');
    center.append(make('span','','净消费'),make('b','',money(current.spent)));wheel.append(center);
    let percent=0;
    const stops=entries.map(([name,amount],i)=>{
      const start=percent;
      percent+=amount*100/current.spent;
      const rest=i===4&&current.categories.length>5;
      const item=make(rest?'div':'a','q-slice');
      item.style.setProperty('--tone',palette[i]);
      if(!rest){
        item.href='#workspace/ledger';
        item.onclick=()=>workspace.showEntries(frame.scope,frame.month,name);
      }
      item.title=name+' '+money(amount)+(rest?'':' · 查看该类别流水');
      item.append(make('span','',name),make('b','',+(100*amount/current.spent).toFixed(1)+'%'));
      list.append(item);
      return palette[i]+' '+start+'% '+percent+'%';
    });
    wheel.style.background='conic-gradient('+stops.join(',')+')';
    container.append(wheel,list);
  }
  function advice(key,frame){
    const {current:r,plan,comparison:cmp,pendingCount,projection:p}=frame, box=$(key+'-advice');
    box.replaceChildren();
    const link=box.parentElement.querySelector('.q-plan-link');
    link.firstChild.textContent=plan?'调整储蓄计划 ':'试算储蓄目标 ';
    let head,detail;
    if(plan){
      head=p.room<0?'距目标还差 '+money(-p.room):'达标后可余 '+money(p.room);
      detail='按可支配额 '+money(plan.funds)+'，再预留 '+money(plan.reserve)+'。';
    }else if(!r.income){
      head='先确认本月可用金额';
      detail='账本未记收入。可手填可支配额和必要开支，再试算目标。';
    }else if(r.spent>r.income){
      head='消费已超收入 '+money(r.spent-r.income);
      detail='核对是否漏记收入或退款，再调整储蓄目标。';
    }else{
      head='先留出必要开支';
      detail='已记收入减去消费还余 '+money(r.income-r.spent)+'。扣除后续开支后再定目标。';
    }
    let next;
    if(pendingCount>0)next='另有 '+pendingCount+' 笔待核对，未计入试算。';
    else if(cmp)next='两月 '+(cmp.from===cmp.to?cmp.from:cmp.from+'–'+cmp.to)+' 日记录中，消费'+(cmp.delta===0?'与上月持平。':'比上月'+(cmp.delta>0?'多 ':'少 ')+money(Math.abs(cmp.delta))+'。');
    else if(p?.adjustable||r.categories.length){
      const item=p?p.adjustable:r.categories[0];
      next=item?'可先核对「'+item[0]+'」的 '+money(item[1])+' 开销。':'保留已选开支，先核对未分类流水。';
    }else next='没有足够的消费记录作比较。';
    box.append(make('strong','',head),make('p','',detail),make('p','q-tip',next));
  }
  function render(key,frame){
    frames.set(key,frame);
    chart(key);mix(key,frame);advice(key,frame);
  }
  function refreshHome(){
    if(app.isLocked()){
      $('home-finances').hidden=true;
      $('home-scope').parentElement.parentElement.hidden=true;
      $('home-coverage').textContent='本机数据受保护，请进入工作台检查缓存。';
      return;
    }
    const snapshot=app.capture(),selected=workspace.current(),scopes=spending.scopes(snapshot);
    fill($('home-scope'),scopes,selected.scope);
    const scope=$('home-scope').value,months=spending.monthsFor(snapshot,scope);
    fill($('home-month'),months.map(m=>[m,label(m)]),selected.month);
    const month=$('home-month').value;
    const frame=root.QYSInsights.overview(snapshot,scope,month),r=frame.current;
    $('home-coverage').textContent=(scope==='sample'?'合成示例':'本机记录')+' · '+
      (r.first?'记录 '+Number(r.first.slice(-2))+' 至 '+Number(r.last.slice(-2))+' 日':'没有已记收支')+
      (frame.pendingCount?' · '+frame.pendingCount+' 笔待核对':'');
    $('income-metric').textContent=r.first?money(r.income):'—';
    $('expense-metric').textContent=r.first?money(r.spent):'—';
    $('diff-metric').textContent=r.first?money(r.income-r.spent):'—';
    $('goal-metric').textContent=frame.plan?money(frame.plan.target):'设置目标';
    render('home',frame);
  }
  function focusPlan(){
    if(app.isLocked()){planRequested=false;return;}
    if(!planRequested)return;
    planRequested=false;
    const node=$('review-scenario');
    node.focus({preventScroll:true});node.scrollIntoView({block:'start'});
  }
  $('home-scope').onchange=()=>{
    const scope=$('home-scope').value;
    workspace.choose(scope,spending.monthsFor(app.capture(),scope)[0]);
    refreshHome();
  };
  $('home-month').onchange=()=>selectMonth('home',$('home-month').value);
  $('review-mode').value='monthly';
  for(const key of ['home','review']){
    $(key+'-mode').onchange=()=>chart(key);
    let width=0;
    new ResizeObserver(entries=>{
      const next=entries[0].contentRect.width;
      if(next>0&&next!==width){width=next;chart(key);}
    }).observe($(key+'-chart'));
  }
  for(const a of document.querySelectorAll('[data-open-plan]'))a.onclick=()=>{
    planRequested=true;
    if(document.body.dataset.page==='workspace')focusPlan();
  };
  for(const a of document.querySelectorAll('[data-open-ledger]'))a.onclick=()=>{
    const selected=workspace.current();
    workspace.showEntries(selected.scope,selected.month,'',a.dataset.openLedger);
  };
  root.QYSInsightsUI=Object.freeze({refreshHome,focusPlan,
    refreshReview(snapshot,scope,month){render('review',root.QYSInsights.overview(snapshot,scope,month));}
  });
})(globalThis);
