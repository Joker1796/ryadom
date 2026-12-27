const DAY = 86400000
export const pad=n=>String(n).padStart(2,'0')
export function today(){
  const d=new Date()
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`
}
export const daysBetween=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/DAY)
export const plus=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10)
export const validDate=s=>typeof s==='string'&&/^(19|20|21)\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&plus(s,0)===s
export const plural=(n,one,few,many)=>n%100>=11&&n%100<=14?many:n%10===1?one:n%10>1&&n%10<5?few:many
export const gestation=(due,d)=>{
  const left=daysBetween(due,d), elapsed=280-left
  return {left,elapsed,week:Math.floor(elapsed/7),day:elapsed%7}
}
export function duration(ms){
  const sec=Math.max(0,Math.floor(ms/1000))
  return (sec>=3600?pad(Math.floor(sec/3600))+':':'')+pad(Math.floor(sec/60)%60)+':'+pad(sec%60)
}
export const moods=['Тяжело','Не очень','Обычно','Хорошо','Отлично']
export function initial(due){
  const items=[
    ['Документы','Паспорт и страховые документы','Обменная карта и результаты обследований','План родов, если есть'],
    ['Для мамы','Халат и удобная ночная рубашка','Бельё и послеродовые прокладки','Тапочки и носки','Средства гигиены и полотенце','Вода и перекус','Телефон и зарядка'],
    ['Для малыша','Подгузники и салфетки','Боди и слипы','Шапочка и носочки','Плед и одежда на выписку']
  ]
  const bag=items.flatMap(([group,...titles])=>titles.map(title=>({group,title,done:false})))
  return {due,entries:[],visits:[],questions:[],bag,timer:[],running:null}
}
export function sample(d){
  const s=initial(plus(d,137))
  s.entries=[
    {date:plus(d,-27),kg:61.7,mood:3,note:'Гуляли в парке, к вечеру немного устала.',moment:''},
    {date:plus(d,-20),kg:62.2,mood:4,note:'Сегодня хорошо выспалась.',moment:''},
    {date:plus(d,-13),kg:62.1,mood:2,note:'Хочется пораньше лечь спать.',moment:''},
    {date:plus(d,-6),kg:62.8,mood:4,note:'Как будто в животе лопаются крошечные пузырьки.',moment:'Первые шевеления'},
    {date:plus(d,-1),kg:63.2,mood:3,note:'Вечером слушали музыку и выбирали имена.',moment:''}
  ]
  s.visits=[{date:plus(d,2),time:'10:30',title:'Приём у гинеколога',note:'Взять обменную карту'},{date:plus(d,6),time:'14:00',title:'Плановое УЗИ',note:''}]
  s.questions=[{title:'Что взять с собой на следующее УЗИ?',done:false},{title:'Какие упражнения мне сейчас подходят?',done:false}]
  return s
}
export function isProfile(s){
  const list=(l,fn)=>Array.isArray(l)&&l.length<=10000&&l.every(o=>o&&typeof o==='object'&&fn(o))
  const text=x=>typeof x==='string'&&x.length<=3000
  const check=o=>text(o.title)&&typeof o.done==='boolean'
  const stamp=n=>Number.isSafeInteger(n)&&n>0&&n<=Date.now()+60000
  return !!s&&validDate(s.due)&&
    list(s.entries,o=>validDate(o.date)&&(o.kg===null||(Number.isFinite(o.kg)&&o.kg>0&&o.kg<1000))&&
      (o.mood===null||Number.isInteger(o.mood)&&o.mood>=0&&o.mood<=4)&&text(o.note)&&text(o.moment))&&
    new Set(s.entries.map(e=>e.date)).size===s.entries.length&&
    list(s.visits,o=>validDate(o.date)&&typeof o.time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(o.time)&&text(o.title)&&text(o.note))&&
    list(s.questions,check)&&list(s.bag,o=>check(o)&&text(o.group))&&
    (s.running===null||stamp(s.running))&&list(s.timer,t=>stamp(t.start)&&stamp(t.stop)&&t.start<=t.stop)
}
