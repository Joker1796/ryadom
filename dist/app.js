import {weeks} from './weeks.js'
import {weights,weightSource} from './weights.js'
import {newId,withIds,same,reconcile,endpointId,request,parseCode,recoveryCode,makeKey,exchange,validCloudProfile} from './sync.js'
import {icons} from './icons.js'
import {today,validDate,plus,daysBetween,gestation,plural,moods,duration,isProfile,sample,initial} from './model.js'

const $=s=>document.querySelector(s)
const header=$('#header'), main=$('#main'), panel=$('#panel')
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ic=(name,size=20)=>`<svg aria-hidden="true" class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" stroke-width="1.85" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
const button=(action,label,cls='',attrs='')=>`<button type="button" data-act="${action}" class="${cls}" ${attrs}>${label}</button>`
const tool=(action,icon,label,cls='')=>button(action,ic(icon),'icon '+cls,`aria-label="${label}" title="${label}"`)
const plusButton=(action,title)=>button(action,ic('plus',18)+title,'primary')
const fmt=(d,year=false)=>new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:year?'numeric':undefined,timeZone:'UTC'}).replace(' г.','')
const ru=n=>n.toLocaleString('ru-RU')
const weekName=w=>`${w} ${plural(w,'неделя','недели','недель')}`
const dateLine=n=>`${n} ${plural(n,'день','дня','дней')}`
const nav=[['today','house','Сегодня'],['calendar','calendar-days','Календарь'],['journal','book-heart','Дневник'],['birth','shopping-bag','К родам']]
const help=()=>button('help',ic('heart-pulse',18)+'Когда нужна помощь','link')
let d=today(),selected=d,month=d.slice(0,7)+'-01', preview=null, dateChosen=false, filter='all'
let offline=false, toastID, importData, canWrite=true
const KEY='ryadom.v1'
let data={demo:true,profile:sample(d)}, stored=null
let busy=false, syncError='', pendingConflict, syncController, deferred=false, draft, retrySoon=false
function warn(text){
  $('#warning').textContent=text
  $('#warning').hidden=false
}
try{
  stored=localStorage.getItem(KEY)
  if(stored){
    const parsed=JSON.parse(stored)
    if(typeof parsed.demo!=='boolean'||!isProfile(parsed.profile))throw Error()
    if(parsed.cloud){
      const c=parsed.cloud
      parseCode(recoveryCode(c))
      if(parsed.demo||!validCloudProfile(parsed.profile)||!Number.isSafeInteger(c.rev)||c.rev<0||
          !validCloudProfile(c.base))throw Error()
    }
    data=parsed
  }
}catch{
  canWrite=false
  warn('Не удалось открыть местные данные. Показан временный пример. Записи не будут сохранены.')
}
let s=data.profile
function message(text){
  const box=$('#toast')
  box.textContent=text
  box.hidden=false
  clearTimeout(toastID)
  toastID=setTimeout(()=>box.hidden=true,2700)
}
function persist(next){
  if(!canWrite)return false
  try{
    if(localStorage.getItem(KEY)!==stored){
      warn('Дневник изменён в другом окне. Сохраните копию своих правок и откройте приложение заново.')
      canWrite=false
      return false
    }
    const value=JSON.stringify(next)
    localStorage.setItem(KEY,value)
    stored=value
    return true
  }catch{
    warn('Не удалось сохранить изменения на устройстве. Выгрузите копию в настройках.')
    return false
  }
}
function save(text){
  if(!persist(data)){paintCloud();return}
  if(text)message(text)
  if(data.cloud)syncNow()
}
const current=()=>gestation(s.due,d)
const viewed=()=>preview??current().week
const page=()=>nav.find(n=>n[0]===location.hash.slice(1))?.[0]||'today'
const entryAt=date=>s.entries.find(e=>e.date===date)
const active=yes=>yes?'active':''
function visits(){
  return s.visits.map((v,i)=>({...v,i})).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))
}
function face(i,size=46){
  const colors=['#a6ace5','#b9a3e1','#ffcf81','#ffb799','#faa5ba']
  const eyes=['M11 18q3 3 6 0M27 18q3 3 6 0','M12 19q3-3 5-1M27 18q2-2 5 1','M14 17v2M30 17v2','M12 19q3-5 6 0M26 19q3-5 6 0','M12 19q3-6 6 0M26 19q3-6 6 0']
  const mouths=['M17 29q5-7 10 0','M18 27q4-3 8 0','M18 26h8','M17 25q5 7 10 0','M16 24h12a6 6 0 0 1-12 0Z']
  return `<svg viewBox="0 0 44 44" width="${size}" height="${size}" class="mood" aria-hidden="true"><circle cx="22" cy="22" r="21" fill="${colors[i]}"/><path d="M8 14q2-4 6-5" fill="none" stroke="white" stroke-opacity=".5" stroke-width="3" stroke-linecap="round"/><g fill="#d25369" opacity=".4"><ellipse cx="10" cy="24" rx="3.5" ry="2"/><ellipse cx="34" cy="24" rx="3.5" ry="2"/></g><g fill="none" stroke="#533b55" stroke-width="2.25" stroke-linecap="round"><path d="${eyes[i]}"/><path fill="${i===4?'#713c5b':'none'}" d="${mouths[i]}"/></g></svg>`
}
function moodRow(value,form=false){
  return `<div class="moods">${moods.map((name,i)=>form?
    `<label class="moodChoice"><input type="radio" name="mood" value="${i}" ${i===value?'checked':''}><span>${face(i)}${name}</span></label>`:
    button('mood:'+i,face(i)+name,'moodChoice '+active(i===value),`aria-pressed="${i===value}"`)).join('')}</div>`
}
function picture(w){
  if(w>=6&&w<=41)return `<img class="fruit" src="./assets/${w}.webp" alt="" fetchpriority="high">`
  if(w===4||w===5)return `<div class="seed seed${w}"></div>`
  return `<img class="fruit" src="./assets/bloom.svg" alt="">`
}
function weekPicker(w){
  const from=Math.max(4,Math.min(w-3,35))
  return `<div class="weekbar" aria-label="Срок в неделях">
    ${button('week:'+Math.max(4,w-1),ic('chevron-left',20),'arr',`aria-label="Предыдущая неделя" ${w<=4?'disabled':''}`)}
    ${Array.from({length:7},(_,j)=>from+j).map(n=>button('week:'+n,n,'week '+active(n===w)+(current().week===n?' actual':''),`aria-label="${weekName(n)}" aria-pressed="${n===w}"`)).join('')}
    ${button('week:'+Math.min(41,w+1),ic('chevron-right',20),'arr',`aria-label="Следующая неделя" ${w>=41?'disabled':''}`)}
  </div>`
}
function hero(){
  const {day,left,elapsed}=current(),w=viewed(),item=weeks[w]
  const pos=Math.min(100,Math.max(0,(preview===null?elapsed:w*7)*100/280))
  const heading=w<0?'Уточните срок':weekName(w)+(preview===null&&day>0?' и '+dateLine(day):'')
  const desc=preview!==null?fmt(plus(s.due,7*w-280))+' – '+fmt(plus(s.due,7*w-274)):
    left>0?'До ПДР '+dateLine(left):left===0?'Сегодня ПДР':'После ПДР '+dateLine(-left)
  const size=item?.size
  return `<section class="hero">
    <div class="intro"><div class="eyebrow">${ic('sprout',18)}${w<13?'Первый':w<28?'Второй':'Третий'} триместр</div>
      ${preview===null?'':button('return','К текущему сроку','return')}
      <h1>${heading}</h1>
    </div>
    <div class="hero-mid"><div class="rail"><i style="width:${pos}%"><span>${ic('heart',16)}</span></i></div>
      <div class="spread sub"><span>${desc}</span><span>${ic('calendar-heart',16)} ${fmt(s.due,true)}</span></div>
    </div>
    <div class="fruitbox">
      <div class="art">${picture(w)}<span class="shine"></span><span class="shine second"></span><span class="shine third"></span></div>
      <div class="fruitname">${item?'Размером с '+item.compare:'Каждому свой срок'}</div>
      <div class="measure">${size?ic('ruler',18)+'≈ '+(size<1?ru(size*10)+' мм':ru(size)+' см'):''}${weights[w]?'<i></i>'+ic('weight',18)+'≈ '+ru(weights[w])+' г':''}${item?tool('source','info','Как измеряют малыша'):""}</div>
    </div>
    ${weekPicker(w)}
  </section>`
}
function learnCard(){
  const w=viewed(),item=weeks[w]
  return `<section class="card learn"><h2>${preview===null?'На этой неделе':weekName(w)}</h2>
  ${item?`<div class="tip"><div class="badge">${ic('baby',23)}</div><div><h3>Малыш</h3><p>${item.baby}</p></div></div>
    <div class="tip"><div class="badge pink">${ic('heart',22)}</div><div><h3>Мама</h3><p>${item.mother}</p></div></div>`:
    `<p>В справочнике есть материалы с 4 до 41 недели. ${w>=42?'Свяжитесь с врачом для уточнения дальнейшего наблюдения.':'Выберите неделю, чтобы посмотреть, как будет развиваться малыш.'}</p>${button('settings','Уточнить дату родов','soft')}`}
  </section>`
}
function moodCard(){
  const entry=entryAt(d)
  return `<section class="card checkin"><div class="spread"><h2>Как вы сегодня?</h2><span class="tiny">${fmt(d)}</span></div>
    ${moodRow(entry?.mood)}
    ${button('entry:'+d,ic('notebook-pen',19)+(entry?'Изменить запись':'Записать в дневник'),'soft wide')}
  </section>`
}
function visitRow(v){
  const dt=fmt(v.date,v.date.slice(0,4)!==d.slice(0,4))
  return button('visit:'+v.i,`<span class="daybox"><b>${Number(v.date.slice(8))}</b>${dt.split(' ')[1].slice(0,3)}</span>
    <span class="grow"><strong>${esc(v.title)}</strong><small>${v.date===d?'Сегодня':dt} · ${v.time}</small></span>${ic('pencil-line',18)}`,'visitrow')
}
function upcoming(){
  const next=visits().filter(v=>v.date>=d)
  return `<section class="card"><div class="spread"><h2>Ближайшие визиты</h2>${tool('visit','plus','Добавить визит','lilac')}</div>
    ${next.length?next.slice(0,2).map(visitRow).join(''):'<p>Здесь появятся запланированные приёмы и обследования.</p>'}
    ${button('go:calendar','Открыть календарь','link')}</section>`
}
function taskRow(key,i,obj){
  return `<div class="task"><label><input data-check="${key}:${i}" type="checkbox" ${obj.done?'checked':''}><span>${esc(obj.title)}</span></label>${tool('task:'+key+':'+i,'pencil-line','Изменить пункт')}</div>`
}
function questions(){
  return `<section class="card"><div class="spread"><h2>Вопросы врачу</h2>${tool('task:questions','plus','Добавить вопрос','lilac')}</div>
    ${s.questions.map((q,i)=>taskRow('questions',i,q)).join('')||'<p>Запишите, о чём хотите спросить на приёме.</p>'}
    </section>`
}
const tips=[
  ['Если обычная прогулка даётся тяжело, попробуйте разбить её на несколько коротких выходов. Выбирайте комфортный темп.', 'exercise'],
  ['Запишите один вопрос, который хотите задать врачу на следующем приёме. Его можно сохранить в разделе «Вопросы врачу».'],
  ['Если неудобно спать на боку, попробуйте положить подушку между коленями.',19],
  ['Чтобы не забывать пить в течение дня, поставьте рядом бутылку воды.',7],
  ['Выберите короткий рассказ или любимую песню для малыша. Можно превратить это в семейный ритуал.'],
  ['Попробуйте добавить к обеду овощи или цельнозерновые продукты. Это простые источники клетчатки.',16],
  ['Если сегодня быстро устаёте, запланируйте несколько небольших перерывов.',11],
  ['Сохраните номер врача или роддома в избранное, чтобы не искать его, когда он понадобится.'],
  ['Во время умеренной нагрузки должно хватать дыхания на разговор. Если вам некомфортно, остановитесь.', 'exercise'],
  ['Выберите одну небольшую бытовую задачу, с которой сегодня могут помочь близкие.'],
  ['Удобная свободная одежда из хлопка может помочь, если кожа стала чувствительной.',15],
  ['Оставьте запас времени на привычный маршрут. Идите в удобном для вас темпе.',26],
  ['Сделайте небольшую запись о том, что сегодня запомнилось. Отметка «Важное событие» сохранит её среди особых моментов.'],
  ['Если что-то тревожит, скажите об этом близкому человеку или врачу. Эмоциональное самочувствие тоже важно.',22]
]
function tipCard(){
  const [text,reference]=tips[Math.abs(daysBetween(d,'2026-01-01'))%tips.length]
  return `<section class="daily"><div class="badge">${ic('flower-2',24)}</div><div><h3>${reference?'Совет дня':'Идея на сегодня'}</h3><p>${text}</p></div></section>`
}
function home(){
  return hero()+`<div class="grid home">${learnCard()}${moodCard()}${upcoming()}${questions()}</div>${tipCard()}`
}

function calendar(){
  const m=new Date(month), start=plus(month,-((m.getUTCDay()+6)%7))
  const dates=Array.from({length:42},(_,i)=>plus(start,i))
  if(dates[35].slice(0,7)!==month.slice(0,7))dates.splice(35)
  const items=visits().filter(v=>dateChosen?v.date===selected:v.date.startsWith(month.slice(0,7)))
  const note=entryAt(selected), pregnancy=gestation(s.due,selected)
  const name=m.toLocaleString('ru',{month:'long',timeZone:'UTC'})
  return `<div class="page-title"><h1>Календарь</h1>${plusButton('visit','Визит')}</div>
    <div class="grid">
    <section class="card"><div class="spread month">${tool('month:-1','chevron-left','Предыдущий месяц')}<h2>${name} ${m.getUTCFullYear()}</h2>${tool('month:1','chevron-right','Следующий месяц')}</div>
      <div class="calendar">${'Пн Вт Ср Чт Пт Сб Вс'.split(' ').map(x=>'<span>'+x+'</span>').join('')}
      ${dates.map(date=>{
        const hasVisit=s.visits.some(v=>v.date===date), logged=entryAt(date)
        const dots=(hasVisit?'<b></b>':'')+(logged?'<b class="pink"></b>':'')+(date===s.due?ic('heart',11):'')
        return button('select:'+date,`${Number(date.slice(8))}<i>${dots}</i>`,
          (date.slice(0,7)!==month.slice(0,7)?'muted ':'')+(date===d?'now ':'')+active(selected===date),
          `aria-label="${fmt(date)}${hasVisit?', есть визит':''}${logged?', есть запись':''}${date===s.due?', ПДР':''}"`)
      }).join('')}</div>
      <div class="legend"><span><b></b> Визит</span><span><b class="pink"></b> Дневник</span><span>${ic('heart',15)} ПДР</span>${button('now','Сегодня','link')}</div>
    </section>
    <div class="stack">
      <section class="card"><h2>${fmt(selected,true)}</h2>
        <p>${pregnancy.week>=0&&pregnancy.week<=42?'Срок '+weekName(pregnancy.week)+(pregnancy.day?' и '+dateLine(pregnancy.day):''):'Вне периода календаря беременности'}</p>
        ${note?entryLine(note):selected<=d?button('entry:'+selected,ic('plus',17)+'Запись в дневник','soft'):''}
        ${button('visit:new:'+selected,ic('calendar-plus',17)+'Добавить визит','link rowlink')}
      </section>
      <section class="card"><div class="spread"><h2>${dateChosen?'Визиты на день':'Визиты на месяц'}</h2>${dateChosen?button('allVisits','За месяц','link'):''}</div>
        ${items.map(visitRow).join('')||'<p>На этот период визитов нет.</p>'}</section>
    </div>
    ${questions()}
    </div>`
}
function entryLine(e){
  const details=[moods[e.mood],e.kg===null?'':ru(e.kg)+' кг'].filter(Boolean).join(' · ')
  return button('entry:'+e.date,`<span class="entryTop">${e.mood!==null?face(e.mood,34):ic('book-heart',26)}<span class="grow"><strong>${fmt(e.date,e.date.slice(0,4)!==d.slice(0,4))}</strong>${details?'<small>'+details+'</small>':''}</span>${ic('pencil-line',18)}</span>
    ${e.moment?'<span class="memory">'+ic('star',17)+esc(e.moment)+'</span>':''}
    ${e.note?'<span class="note">'+esc(e.note)+'</span>':''}`,'entry')
}
function weightCard(){
  const points=s.entries.filter(e=>e.kg!==null).sort((a,b)=>a.date.localeCompare(b.date))
  const last=points.at(-1)
  let chart='<p>График появится после двух взвешиваний в разные дни.</p>'
  if(points.length>1){
    const vals=points.map(x=>x.kg)
    const lo=Math.floor(Math.min(...vals)*2)/2-.2, hi=Math.ceil(Math.max(...vals)*2)/2+.2
    const pos=points.map(e=>[44+daysBetween(e.date,points[0].date)*248/daysBetween(last.date,points[0].date),142-128*(e.kg-lo)/(hi-lo)])
    const line=pos.map(point=>point.join(',')).join(' ')
    chart=`<svg class="chart" viewBox="0 0 310 177" role="img" aria-label="Вес в килограммах от ${fmt(points[0].date)} до ${fmt(last.date)}. Измерения перечислены ниже.">
      <defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#ad8ce6" stop-opacity=".46"/><stop offset="1" stop-color="#e6d6ff" stop-opacity=".1"/></linearGradient></defs>
      ${[0,.5,1].map(f=>`<text x="0" y="${18+128*f}">${ru(+(hi-f*(hi-lo)).toFixed(1))}</text><path stroke="#e5e0f2" stroke-dasharray="3 3" d="M44 ${14+128*f}H292"/>`).join('')}
      <polygon fill="url(#area)" points="44,142 ${line} 292,142"/><polyline stroke="#9066c8" stroke-width="2.7" fill="none" points="${line}"/>
      ${pos.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4" stroke="#805abb" fill="white" stroke-width="2"/>`).join('')}
      <text x="40" y="166">${fmt(points[0].date)}</text><text x="298" text-anchor="end" y="166">${fmt(last.date)}</text></svg>`
  }
  return `<section class="card"><div class="spread"><h2>Мой вес</h2>${tool('weigh','plus','Добавить вес','lilac')}</div>
    ${last?`<div class="reading">${ru(last.kg)} кг <span class="tiny">${fmt(last.date)}</span></div>`:''}${chart}
    ${last?`<details><summary>Все измерения · ${points.length}</summary>${points.reverse().map(e=>button('entry:'+e.date,fmt(e.date,true)+' · '+ru(e.kg)+' кг','rowlink link')).join('')}</details>`:''}</section>`
}
function journal(){
  const entries=s.entries.filter(e=>filter==='all'||e.moment).sort((a,b)=>b.date.localeCompare(a.date))
  return `<div class="page-title"><h1>Дневник</h1>${plusButton('entry:'+d,'Запись')}</div>
    <div class="grid journal">
    <section class="card"><div class="switch">${button('filter:all','Все записи',active(filter==='all'))}${button('filter:memory',ic('star',16)+'Важное',active(filter==='memory'))}</div>
      ${entries.map(entryLine).join('')||'<p>Сохраните впечатления дня, самочувствие или важный момент.</p>'}</section>
    <div class="stack">${weightCard()}${questions()}</div></div>`
}
function timerDisplay(){
  return s.running?duration(Date.now()-s.running):'00:00'
}
function birth(){
  const count=s.bag.filter(b=>b.done).length
  return `<div class="page-title"><h1>К родам</h1></div><div class="grid birth">
    <section class="card packing"><div class="spread"><h2>Сумка в роддом</h2>${tool('task:bag','plus','Добавить вещь','lilac')}</div>
      <p id="packed">Собрано ${count} из ${s.bag.length}</p><progress max="${s.bag.length||1}" value="${count}"></progress>
      ${[...new Set(s.bag.map(o=>o.group))].map(g=>`<h3>${esc(g)}</h3>${s.bag.map((o,i)=>o.group===g?taskRow('bag',i,o):'').join('')}`).join('')}
      ${button('task:bag',ic('plus',17)+'Добавить вещь','link rowlink')}
      <p class="tiny">Уточните список в своём роддоме.</p>
    </section>
    <div class="stack clocks"><section class="card timer"><h2>Таймер схваток</h2>
      <div class="clock" id="clock">${timerDisplay()}</div>
      ${button('toggleTimer',ic(s.running?'activity':'timer')+(s.running?'Конец схватки':'Начало схватки'),'primary wide '+(s.running?'running':''))}
      ${s.running?button('cancelTimer','Отменить замер','link'):''}
      <p>Таймер записывает длительность и время между началами схваток. Если думаете, что роды начались, свяжитесь с роддомом.</p>
      ${help()}
      ${s.timer.length?`<table><thead><tr><th>Начало</th><th>Длина</th><th>Интервал</th></tr></thead><tbody>${s.timer.map(({start,stop},i)=>`<tr><td>${new Date(start).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</td><td>${duration(stop-start)}</td><td>${i?duration(start-s.timer[i-1].start):'—'}</td></tr>`).reverse().join('')}</tbody></table>${button('clearTimer','Очистить замеры','link')}`:''}
    </section>
    <section class="card"><h2>Когда звонить</h2><p>Если отошли воды, есть кровотечение, малыш двигается меньше обычного или есть признаки родов до 37 недель, сразу звоните в роддом. Не ждите результата таймера.</p></section>
    </div></div>`
}
function render(){
  header.innerHTML=`<div class="headwrap"><a class="brand" href="#today"><img alt="" src="./assets/bloom.svg">Рядом</a>
    <nav aria-label="Основные разделы">${nav.map(([id,icon,name])=>`<a href="#${id}" ${id===page()?'aria-current="page"':''}>${ic(icon,20)}${name}${id==='birth'&&s.running?'<b></b>':''}</a>`).join('')}</nav>
    <div class="settings">${data.cloud?cloudIcon():''}${data.demo?button('settings','Демо','demo','aria-label="Демо. Настроить срок"'):''}${tool('settings','settings','Настройки')}</div></div>`
  main.innerHTML=({today:home,calendar,journal,birth})[page()]()+`<footer>${help()}${button('settings',ic(offline?'cloud-check':'settings-2',17)+(offline?'Доступно офлайн':'Настройки и данные'),'link status')}</footer>`
  document.title=nav.find(n=>n[0]===page())[2]+' · Рядом'
}
function navigate(id){
  if(page()===id){preview=null;render();window.scrollTo(0,0)}
  else location.hash=id
}
window.addEventListener('hashchange',()=>{panel.close();preview=null;render();window.scrollTo(0,0)})

function sheet(title,body,form='',submit='Сохранить',extra='',tail=''){
  panel.innerHTML=`<div class="sheet"><div class="spread sheet-head"><h2 id="sheet-title">${title}</h2>${tool('close','x','Закрыть')}</div>${form?`<form data-kind="${form}">${body}<p class="error" role="alert" hidden></p><div class="actions">${extra}<button type="submit" class="primary">${submit}</button></div></form>`:body}${tail}</div>`
  if(!panel.open)panel.showModal()
  panel.scrollTop=0
}
function field(label,name,value='',attrs=''){
  return `<label class="field">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`
}
function area(label,name,value,placeholder=''){
  return `<label class="field">${label}<textarea name="${name}" rows="3" placeholder="${placeholder}" maxlength="3000">${esc(value)}</textarea></label>`
}
const remove=(key,i)=>button('remove:'+key+':'+i,ic('trash-2',17)+'Удалить','danger')
function entryForm(date,choose=null,focusWeight=false){
  const old=entryAt(date)
  const i=s.entries.indexOf(old)
  sheet(old?'Запись за день':'Новая запись',
    field('Дата','date',date,`type="date" min="1900-01-01" max="${d}" required`)+
    `<fieldset><legend>Самочувствие</legend>${moodRow(choose??old?.mood,true)}</fieldset>`+
    field('Вес, кг','kg',old?.kg??'','inputmode="decimal" maxlength="6" placeholder="Например, 62,5"')+
    area('Заметка','note',old?.note,'Как прошёл день?')+
    field('Важное событие','moment',old?.moment,'maxlength="120" placeholder="Например, первые шевеления"'),
    'entry:'+i,'Сохранить',old?remove('entries',i):'')
  if(focusWeight)panel.querySelector('[name=kg]').focus()
}
function visitForm(i,date){
  const v=s.visits[i]
  sheet(v?'Изменить визит':'Новый визит',
    field('Название','title',v?.title,'required maxlength="110" placeholder="Приём у врача"')+
    `<div class="twins">${field('Дата','date',v?.date||date||d,'type="date" required min="1900-01-01" max="2199-12-31"')}${field('Время','time',v?.time||'10:00','type="time" required')}</div>`+
    area('Заметка','note',v?.note,'Адрес, кабинет или что взять с собой'),
    'visit:'+(v?i:-1),'Сохранить',v?remove('visits',i):'')
}
const groups=['Документы','Для мамы','Для малыша','Другое']
function taskForm(key,i){
  const o=s[key][i],q=key==='questions'
  sheet(q?'Вопрос врачу':'Сумка в роддом',field(q?'Что хотите спросить?':'Что взять?','title',o?.title,'required maxlength="260"')+
    (q?'':`<label class="field">Раздел<select name="group">${groups.map(g=>`<option ${(o?.group??'Другое')===g?'selected':''}>${g}</option>`).join('')}</select></label>`),
    'task:'+key+':'+(o?i:-1),o?'Сохранить':'Добавить',o?remove(key,i):'')
}
function source(){
  const w=viewed()
  sheet('Как читать данные',`<p>Рост и вес — ориентиры для срока ${weekName(w)}. Они не показывают индивидуальные размеры малыша и не заменяют УЗИ.</p>
    <h3>Длина и развитие</h3>
    <p>До 20 недель в этом справочнике указана длина от макушки до копчика, с 20 недель — до пяток. Из-за смены способа измерения в таблице заметен скачок. Сравнение с фруктами и овощами условное.</p>
    <h3>Примерный вес</h3>
    <p>Медиана расчётного веса при одноплодной беременности для целых недель с 14 по 40. Приведена общая таблица для обоих полов.</p>
    <p class="tiny">${weightSource.name}, 2017. Медианы массы приведены по лицензии CC BY 4.0.</p>`)
}
function helpSheet(){
  sheet('Когда нужна помощь',`<h3>Сразу свяжитесь с роддомом или врачом</h3>
    <ul><li>Появилось кровотечение или отошли воды.</li>
    <li>Привычные движения малыша изменились, стали реже или прекратились.</li>
    <li>Есть признаки родов до 37 недель.</li>
    <li>Схватка длится больше двух минут или за десять минут произошло шесть схваток и больше.</li></ul>
    <p>Обращайтесь сразу, даже ночью. Если кажется, что малыш уже рождается и сильно хочется тужиться, вызывайте скорую помощь.</p>
    <p>Список неполный. Если что-то беспокоит, обратитесь за медицинской помощью.</p>`)
}
function needsUpload(){
  return data.cloud&&(!data.cloud.rev||!same(data.cloud.base,s))
}
function cloudText(){
  if(!canWrite)return 'Сохранение приостановлено'
  if(pendingConflict)return 'Есть разные версии записей'
  if(syncError)return syncError+(needsUpload()?' Есть неотправленные правки.':'')
  if(busy)return 'Синхронизация…'
  if(deferred)return 'Обновим после закрытия формы'
  if(needsUpload())return 'Есть неотправленные правки'
  const at=data.cloud?.at
  return at?'Синхронизировано · '+new Date(at).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Ждём подключения'
}
function cloudIcon(){
  const icon=syncError||pendingConflict||!canWrite?'cloud-off':busy||needsUpload()?'refresh-cw':'cloud-check'
  return tool('cloudStatus',icon,'Google Таблицы. '+esc(cloudText()),'cloud-button '+(icon==='cloud-off'?'problem':''))
}
function cloudSettings(){
  return `<div class="cloud-box"><h3>${ic('cloud-check',20)} Google Таблицы</h3>
    <p class="tiny" id="cloud-state" role="status">${data.cloud?esc(cloudText()):'Сохраняйте дневник автоматически и открывайте его на другом телефоне. Записи шифруются перед отправкой.'}</p>
    ${data.cloud?button('cloudStatus','Управление синхронизацией','link'):
    (data.demo?'<p class="tiny">Чтобы начать с нуля, сначала укажите дату родов выше.</p>':button('cloud','Подключить таблицу','soft wide'))+
    button('restore','Восстановить по коду','link')}
  </div>`
}
function paintCloud(){
  if(!data.cloud)return
  const icon=$('.cloud-button')
  if(icon)icon.outerHTML=cloudIcon()
  const state=$('#cloud-state')
  if(state)state.textContent=cloudText()
  const btn=$('#sync-button')
  if(btn){
    btn.disabled=busy
    btn.dataset.act=pendingConflict?'conflict':'sync'
    btn.textContent=pendingConflict?'Сравнить версии':busy?'Синхронизация…':'Синхронизировать сейчас'
  }
}
function cloudStatus(){
  sheet('Синхронизация',`<div class="cloud-box"><h3>${ic('cloud-check',20)} Google Таблицы</h3>
    <p id="cloud-state" role="status">${esc(cloudText())}</p>
    ${button('sync','Синхронизировать сейчас','primary wide','id="sync-button"')}</div>
    <p>Изменения отправляются после сохранения. Без сети они остаются на телефоне до следующего подключения.</p>
    <p class="tiny">На iPhone после закрытия приложения отправка может отложиться до следующего запуска.</p>
    ${button('recovery','Код восстановления','soft wide')}
    ${button('disconnect','Отключить на этом устройстве','danger wide')}`)
  paintCloud()
}
function cloudForm(restore=false){
  if(data.cloud||!canWrite)return
  draft=null
  const attrs='autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required'
  if(restore){
    sheet('Восстановить дневник',
      '<p>Введите код из раздела «Синхронизация» на первом телефоне. Данные загрузятся из вашей таблицы.</p>'+
      field('Код восстановления','code','',attrs+' type="password" placeholder="R1.…"'),
      'restore','Найти дневник')
  }else if(!data.demo){
    sheet('Google Таблицы',
      '<p>Для первого подключения нужны адрес приложения Apps Script «Рядом» и ключ из свойств скрипта.</p>'+
      field('Адрес веб-приложения','url','',attrs+' type="url" placeholder="https://script.google.com/…/exec"')+
      field('Ключ RYADOM_ACCESS','access','',attrs+' type="password"')+
      '<p class="tiny">Используйте отдельный скрипт «Рядом». Финансовое приложение подключается к своей таблице.</p>',
      'cloud','Проверить подключение')
  }
}
async function prepareConnection(kind,get,form,fail){
  if(data.cloud||!canWrite)return
  const restore=kind==='restore'
  if(!restore&&data.demo)return
  const submit=form.querySelector('button[type=submit]')
  submit.disabled=true
  submit.textContent='Проверяем…'
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),30000)
  try{
    const config=restore?parseCode(get('code')):{deployment:endpointId(get('url')),access:get('access'),key:makeKey()}
    if(!/^[a-f0-9]{64}$/.test(config.access))throw Error('Нужен ключ RYADOM_ACCESS из свойств скрипта.')
    const empty={...config,rev:0,base:null}
    if(restore){
      const result=await exchange(empty,null,controller.signal)
      if(!result.received)throw Error('В таблице пока нет дневника. Дождитесь первой синхронизации.')
      if(!panel.open||!form.isConnected)return
      draft={demo:false,profile:structuredClone(result.base),cloud:{...config,rev:result.rev,base:result.base,at:Date.now()}}
      confirmAction('Открыть дневник из Google?',`ПДР — ${fmt(result.base.due,true)}. Записей в дневнике — ${result.base.entries.length}. ${data.demo?'Примеры будут удалены.':'Данные этого устройства будут заменены. Сохраните их копию, если хотите оставить и эти записи.'} Синхронизация включится автоматически.`,'Восстановить','cloudEnable')
    }else{
      const result=await request(config,{rev:0},controller.signal)
      if(result.rev!==0)throw Error('В таблице уже есть дневник. Выберите «Восстановить по коду».')
      if(!panel.open||!form.isConnected)return
      const profile=withIds(s)
      draft={demo:false,profile,cloud:{...empty,base:structuredClone(profile)}}
      showCode(empty,true)
    }
  }catch(error){
    if(panel.open&&form.isConnected)fail(error.message)
  }finally{
    clearTimeout(timer)
    submit.disabled=false
    submit.textContent=restore?'Найти дневник':'Проверить подключение'
  }
}
function showCode(config,first=false){
  sheet('Код восстановления',`
    <p>Сохраните этот код в менеджере паролей. С ним можно читать и менять дневник на другом телефоне. Без кода расшифровать таблицу не получится.</p>
    <label class="field">Ваш личный код<textarea id="recovery-code" readonly rows="4" spellcheck="false" autocapitalize="none">${esc(recoveryCode(config))}</textarea></label>
    ${button('copyCode','Скопировать код','soft wide')}
    ${first?`<p class="tiny">После подключения срок, записи, вес, визиты, вопросы, список вещей и замеры схваток будут автоматически сохраняться в вашей Google Таблице в зашифрованном виде. На телефоне останется копия для работы без сети.</p>
      ${button('cloudEnable','Код сохранён, подключить','primary wide')}`:''}`)
}
async function copyCode(){
  const field=$('#recovery-code'), btn=$('[data-act="copyCode"]')
  try{
    await navigator.clipboard.writeText(field.value)
    btn.textContent='Скопировано'
  }catch{
    field.focus();field.select()
    btn.textContent='Выберите «Скопировать» в меню'
  }
}

function describeChange(value){
  if(value===undefined)return 'Запись удалена'
  if(value===null)return 'Остановлена'
  if(typeof value==='number')return new Date(value).toLocaleString('ru-RU')
  if(typeof value==='string')return fmt(value,true)
  if(value.start)return new Date(value.start).toLocaleString('ru-RU')+' · '+duration(value.stop-value.start)
  return [value.date&&fmt(value.date,true),value.time,value.group,value.title,
    typeof value.done==='boolean'?(value.done?'Выполнено':'Не выполнено'):'',
    moods[value.mood],value.kg?ru(value.kg)+' кг':'',value.moment,value.note].filter(Boolean).join(' · ')
}
function resolveSheet(){
  if(!pendingConflict)return
  const {base}=pendingConflict
  const {conflicts}=reconcile(data.cloud.base,s,base)
  if(!conflicts.length){pendingConflict=null;panel.close();syncNow();return}
  sheet('Две версии',`<p>Эти записи менялись на обоих устройствах. Выберите, какую версию оставить для всех указанных записей. Остальные изменения объединятся.</p>
    ${conflicts.map(item=>`<div class="cloud-box"><h3>${esc(item.label)}</h3>
      <p class="tiny">На телефоне</p><p class="note">${esc(describeChange(item.local))}</p>
      <p class="tiny">В Google</p><p class="note">${esc(describeChange(item.remote))}</p></div>`).join('')}
    ${button('export','Сохранить местную копию в файл','link')}
    <div class="stack">${button('resolve:local','Оставить с телефона','soft wide')}${button('resolve:remote','Взять из Google','primary wide')}</div>`)
}
function applyRemote(result,choice){
  const {profile,conflicts}=reconcile(data.cloud.base,s,result.base,choice)
  if(conflicts.length&&!choice){pendingConflict=result;return}
  const next={demo:false,profile:structuredClone(profile),cloud:{...data.cloud,rev:result.rev,base:result.base,at:Date.now()}}
  if(!validCloudProfile(profile)||!persist(next))throw Error('Не удалось сохранить обновление. Сохраните копию в файл.')
  data=next;s=data.profile;pendingConflict=null
  render()
}
function resolveConflict(choice){
  if(!pendingConflict)return
  try{
    applyRemote(pendingConflict,choice)
    panel.close()
    syncNow()
  }catch(error){syncError=error.message;paintCloud()}
}
async function syncNow(){
  if(!data.cloud||data.demo||!canWrite||pendingConflict)return
  if(busy){retrySoon=true;return}
  if(navigator.onLine===false){syncError='Нет сети. Повторим автоматически.';paintCloud();return}
  busy=true;retrySoon=false;syncError='';paintCloud()
  const controller=syncController=new AbortController()
  const timer=setTimeout(()=>controller.abort(),30000)
  const currentCloud=data.cloud
  try{
    const result=await exchange(currentCloud,structuredClone(s),controller.signal)
    if(data.cloud!==currentCloud)return
    if(result.received){
      // При открытой форме индексы визитов и задач должны оставаться на месте.
      if(panel.open&&!$('#sync-button')){deferred=true;return}
      applyRemote(result)
    }else if(result.rev===currentCloud.rev){
      currentCloud.at=Date.now()
    }else{
      const next={...data,cloud:{...currentCloud,...result,at:Date.now()}}
      if(!persist(next))throw Error('Не удалось сохранить состояние синхронизации.')
      data=next
    }
    if(needsUpload()&&!pendingConflict)retrySoon=true
  }catch(error){
    if(data.cloud===currentCloud)syncError=error.message
  }finally{
    clearTimeout(timer)
    busy=false;syncController=null;paintCloud()
    if(retrySoon&&!syncError&&!deferred)syncNow()
  }
}

function settings(){
  sheet('Настройки',
    `<p>${data.demo?'Открыт деморежим с примерами записей. Укажите свою дату, чтобы начать с чистого дневника. Изменения в демо тоже будут удалены.':data.cloud?'Дневник доступен на этом устройстве и синхронизируется с Google Таблицей.':'Даты и записи пока хранятся только на этом устройстве.'}</p>
    <label class="field">Как рассчитать срок<select name="method"><option value="due">По дате родов от врача</option><option value="last">По последней менструации</option></select></label>
    <div id="date-settings">${dueFields()}</div>`,
    'settings',data.demo?'Начать свой календарь':'Обновить срок','',
    `<div class="divider"></div>
    ${cloudSettings()}
    <h3>Данные на устройстве</h3>
    <p class="tiny">Сохраните копию на случай очистки браузера. Файл содержит личные данные в открытом виде.</p>
    <div class="files">${button('export',ic('download',16)+'Сохранить копию','soft')}${button('import',ic('upload',16)+'Загрузить','soft')}</div>
    <input id="upload" type="file" accept="application/json,.json" hidden>
    <h3>Работа без сети</h3>
    <p class="tiny" id="offline">${offline?'Календарь, иллюстрации и записи доступны офлайн.':'Для первого запуска откройте приложение с интернетом по HTTPS или на localhost и дождитесь готовности.'}</p>
    <details><summary>Как установить на iPhone</summary><p>Откройте адрес приложения по HTTPS в Safari. Нажмите «Поделиться», «На экран Домой», затем «Добавить». Один раз запустите с иконки при наличии интернета. Введите свои данные уже в установленном приложении.</p></details>
    <p class="tiny">Информация справочная. Индивидуальные рекомендации и план наблюдения обсудите с врачом.</p>
    ${button('reset','Удалить данные с устройства и вернуть демо','danger')}`)
}
function dueFields(last=false){
  return field(last?'Первый день последней менструации':'Предполагаемая дата родов', 'date',
    data.demo?'':last?plus(s.due,-280):s.due,`type="date" required min="${plus(d,last?-300:-20)}" max="${plus(d,last?0:280)}"`)+
    (last?`<p class="tiny">Предварительный расчёт на основе 28-дневного цикла. Если срок уточнили по УЗИ, выберите дату от врача.</p>`:'')
}
function confirmAction(title,detail,label,action){
  sheet(title,`<p>${detail}</p><div class="actions">${button('close','Отмена','soft')}${button(action,label,'primary')}</div>`)
}
function exportData(){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,demo:data.demo,profile:data.profile})],{type:'application/json'}))
  link.download='ryadom-'+d+'.json'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
function replace(next){
  if(!persist(next))return
  syncController?.abort()
  data=next
  s=data.profile
  syncError='';pendingConflict=null;deferred=false;draft=null
  message('Календарь обновлён')
  month=d.slice(0,7)+'-01';selected=d;dateChosen=false;preview=null;filter='all'
  panel.close()
  navigate('today')
  if(data.cloud)syncNow()
}
function finish(text){
  panel.close()
  save(text)
  render()
}
panel.addEventListener('submit',ev=>{
  ev.preventDefault()
  const form=ev.target, fields=new FormData(form)
  const get=k=>String(fields.get(k)??'').trim()
  const fail=msg=>{
    const error=form.querySelector('.error')
    error.hidden=false;error.textContent=msg;error.scrollIntoView({block:'nearest'})
  }
  const [kind,a,b]=form.dataset.kind.split(':')
  if(kind==='cloud'||kind==='restore')return prepareConnection(kind,get,form,fail)
  const date=get('date'),title=get('title'),note=get('note')
  if(fields.has('date')&&!validDate(date))return fail('Выберите корректную дату.')
  if(fields.has('title')&&!title)return fail('Заполните название.')
  if(kind==='settings'){
    const due=get('method')==='last'?plus(date,280):date
    if(data.demo){
      confirmAction('Начать свой календарь?',`ПДР — ${fmt(due,true)}. Все примеры и записи из деморежима будут удалены.`,'Начать','begin:'+due)
    }else{s.due=due;preview=null;finish('Срок обновлён')}
    return
  }
  if(kind==='entry'){
    const raw=get('kg'),kg=raw?Number(raw.replace(',','.')):null
    const mood=fields.has('mood')?Number(get('mood')):null
    if(raw&&(!/^\d{1,3}([.,]\d{1,2})?$/.test(raw)||!(kg>0)))return fail('Укажите вес в килограммах, например 62,5.')
    if(mood===null&&!raw&&!note&&!get('moment'))return fail('Добавьте хотя бы одну отметку.')
    if(s.entries.some((e,i)=>e.date===date&&i!==Number(a)))return fail('За этот день уже есть запись. Откройте её в дневнике, чтобы внести изменения.')
    const item={date,kg,mood,note,moment:get('moment')}
    if(a==='-1')s.entries.push(item);else s.entries[a]=item
    if(!item.moment)filter='all'
  }
  if(kind==='visit'){
    const item={date,time:get('time'),title,note}
    if(data.cloud)item.id=s.visits[a]?.id||newId()
    if(a==='-1')s.visits.push(item);else s.visits[a]=item
  }
  if((kind==='entry'||kind==='visit')&&page()==='calendar'){
    selected=date;dateChosen=true;month=date.slice(0,7)+'-01'
  }
  if(kind==='task'){
    const item={title,done:s[a][b]?.done??false}
    if(data.cloud)item.id=s[a][b]?.id||newId()
    if(a==='bag')item.group=get('group')
    if(b==='-1')s[a].push(item);else s[a][b]=item
  }
  finish('Сохранено')
})

document.addEventListener('change',async ev=>{
  const t=ev.target
  if(t.name==='method')$('#date-settings').innerHTML=dueFields(t.value==='last')
  if(t.dataset.check){
    const [key,i]=t.dataset.check.split(':')
    s[key][i].done=t.checked
    if(key==='bag'){
      const n=s.bag.filter(o=>o.done).length
      $('#packed').textContent=`Собрано ${n} из ${s.bag.length}`
      $('progress').value=n
    }
    save()
  }
  if(t.id==='upload'&&t.files.length){
    try{
      const file=t.files[0]
      if(file.size>4_000_000)throw Error()
      const parsed=JSON.parse(await file.text())
      if(parsed?.version!==1||typeof parsed.demo!=='boolean'||!isProfile(parsed.profile))throw Error()
      importData={demo:parsed.demo,profile:parsed.profile}
      confirmAction('Загрузить копию?',`Текущие данные заменятся записями из файла. ${data.cloud?'Синхронизация отключится. Копия в Google останется без изменений. ':''}${parsed.demo?'Это демо. ':''}Записей в дневнике — ${parsed.profile.entries.length}. ПДР — ${fmt(parsed.profile.due,true)}.`,'Загрузить','replace')
    }catch{sheet('Копия не загружена','<p>Проверьте файл. Нужна копия в формате JSON, сохранённая в «Рядом». Текущие данные не изменились.</p>')}
  }
})
document.addEventListener('click',ev=>{
  const hit=ev.target.closest('[data-act]')
  if(!hit){
    if(ev.target===panel)panel.close()
    if(ev.target.closest('a[href="#today"]')&&page()==='today'){preview=null;render()}
    return
  }
  const [act,a,b]=hit.dataset.act.split(':')
  switch(act){
    case 'week':preview=+a===current().week?null:+a;render();break
    case 'return':preview=null;render();break
    case 'go':
      if(a==='calendar'){
        selected=visits().find(v=>v.date>=d)?.date||d
        month=selected.slice(0,7)+'-01';dateChosen=false
      }
      navigate(a);break
    case 'visit':visitForm(a,b||(page()==='calendar'?selected:d));break
    case 'entry':entryForm(a);break
    case 'weigh':entryForm(d,null,true);break
    case 'mood':entryForm(d,+a);break
    case 'task':taskForm(a,b);break
    case 'source':source();break
    case 'help':helpSheet();break
    case 'close':panel.close();break
    case 'settings':settings();break
    case 'cloud':cloudForm();break
    case 'restore':cloudForm(true);break
    case 'cloudStatus':cloudStatus();break
    case 'sync':syncNow();break
    case 'cloudEnable':if(draft)replace(draft);break
    case 'recovery':showCode(data.cloud);break
    case 'copyCode':copyCode();break
    case 'conflict':resolveSheet();break
    case 'resolve':resolveConflict(a);break
    case 'disconnect':confirmAction('Отключить синхронизацию?','Записи останутся здесь и в Google. Для повторного подключения сохраните код восстановления.','Отключить','disconnectOK');break
    case 'disconnectOK':replace({demo:false,profile:s});break
    case 'select':selected=a;month=a.slice(0,7)+'-01';dateChosen=true;render();break
    case 'month':{
      const m=new Date(month)
      m.setUTCMonth(m.getUTCMonth()+Number(a))
      if(m.getUTCFullYear()<1900||m.getUTCFullYear()>2199)return
      month=m.toISOString().slice(0,10);selected=month;dateChosen=false;render();break
    }
    case 'now':selected=d;dateChosen=false;month=d.slice(0,7)+'-01';render();break
    case 'allVisits':dateChosen=false;render();break
    case 'filter':filter=a;render();break
    case 'remove':confirmAction('Удалить запись?','Вернуть её можно будет только из ранее сохранённой копии.','Удалить','delete:'+a+':'+b);break
    case 'delete':s[a].splice(+b,1);finish('Удалено');break
    case 'toggleTimer':
      if(s.running){s.timer.push({start:s.running,stop:Math.max(Date.now(),s.running)});s.running=null}
      else s.running=Date.now()
      save();render();break
    case 'cancelTimer':s.running=null;save();render();break
    case 'clearTimer':confirmAction('Очистить замеры?','Все завершённые замеры схваток будут удалены.','Очистить','clear');break
    case 'clear':s.timer=[];finish('Замеры удалены');break
    case 'export':exportData();break
    case 'import':$('#upload').click();break
    case 'replace':replace(importData);importData=null;break
    case 'reset':confirmAction('Удалить с устройства?','Личные записи и настройки будут удалены с этого устройства. Откроется демоверсия.'+(data.cloud?' Сохраните код восстановления. Данные в Google останутся, неотправленные правки будут потеряны.':''),'Удалить','resetOK');break
    case 'resetOK':replace({demo:true,profile:sample(d)});break
    case 'begin':replace({demo:false,profile:initial(a)});break
  }
})
function refreshDate(){
  const now=today()
  if(d!==now&&!panel.open){
    if(selected===d){selected=now;month=now.slice(0,7)+'-01'}
    d=now;preview=null;render()
  }
}
setInterval(()=>{if(s.running&&$('#clock'))$('#clock').textContent=timerDisplay()},500)
setInterval(refreshDate,30000)
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){refreshDate();syncNow()}
  else if(needsUpload()&&!busy)syncNow()
})
window.addEventListener('online',()=>syncNow())
window.addEventListener('pageshow',ev=>{if(ev.persisted)syncNow()})
window.addEventListener('pagehide',()=>{if(needsUpload()&&!busy)syncNow()})
panel.addEventListener('close',()=>{
  draft=null
  if(deferred){deferred=false;syncNow()}
})
setInterval(()=>{if(!document.hidden)syncNow()},60000)
if(data.cloud)syncNow()
render()
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(async reg=>{
    const worker=reg.active
    const channel=new MessageChannel()
    channel.port1.onmessage=({data:ok})=>{
      offline=ok
      if(offline&&$('.status'))$('.status').innerHTML=ic('cloud-check',17)+'Доступно офлайн'
      if(offline&&$('#offline'))$('#offline').textContent='Календарь, иллюстрации и записи доступны офлайн.'
    }
    worker.postMessage('verify',[channel.port2])
  }).catch(()=>warn('Не удалось включить офлайн-режим. При подключении к сети откройте приложение ещё раз.'))
}

