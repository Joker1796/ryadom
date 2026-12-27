import {isProfile} from './model.js'

const collections=['visits','questions','bag']
const idPattern=/^[a-f0-9]{32}$/
export const newId=()=>crypto.randomUUID().replaceAll('-','')
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)

// У старых записей нет идентификаторов. Добавляем их один раз при подключении.
export function withIds(profile){
  const next=structuredClone(profile)
  for(const key of collections){
    const used=new Set()
    for(const row of next[key]){
      if(!idPattern.test(row.id)||used.has(row.id))row.id=newId()
      used.add(row.id)
    }
  }
  return next
}

export function validCloudProfile(profile){
  return isProfile(profile)&&collections.every(key=>{
    const ids=profile[key].map(row=>row.id)
    return ids.every(id=>typeof id==='string'&&idPattern.test(id))&&new Set(ids).size===ids.length
  })&&new Set(profile.timer.map(t=>t.start)).size===profile.timer.length
}

// Сравнение с последней общей версией не зависит от времени на телефонах.
// Удалённую запись представляет отсутствие её ключа в новой версии.
export function reconcile(base,local,remote,choice){
  const conflicts=[]
  const pick=(a,b,c,label)=>{
    if(same(a,b))return c
    if(same(a,c)||same(b,c))return b
    conflicts.push({label,local:b,remote:c})
    return choice==='remote'?c:b
  }
  const result={
    ...remote,
    due:pick(base.due,local.due,remote.due,'Дата родов'),
    running:pick(base.running,local.running,remote.running,'Текущая схватка')
  }
  const labels={entries:'Дневник',visits:'Визит',questions:'Вопрос врачу',bag:'Сумка в роддом',timer:'Таймер'}
  for(const [name,label] of Object.entries(labels)){
    const field=name==='entries'?'date':name==='timer'?'start':'id'
    const [original,here,there]=[base,local,remote].map(p=>new Map(p[name].map(row=>[row[field],row])))
    const rows=[]
    for(const key of new Set([...there.keys(),...here.keys()])){
      const row=pick(original.get(key),here.get(key),there.get(key),name==='entries'?label+' · '+key:label)
      if(row)rows.push(row)
    }
    if(name==='timer')rows.sort((a,b)=>a.start-b.start)
    result[name]=rows
  }
  return {profile:result,conflicts}
}

export function endpointId(url){
  const match=/^https:\/\/script\.google\.com\/macros\/s\/([a-zA-Z0-9_-]{20,256})\/exec$/.exec(url.trim())
  if(!match)throw Error('Нужен адрес веб-приложения Google Apps Script, который заканчивается на /exec.')
  return match[1]
}

export async function request(config,body,signal){
  const url='https://script.google.com/macros/s/'+config.deployment+'/exec'
  if(endpointId(url)!==config.deployment)throw Error('Проверьте адрес подключения.')
  const payload=JSON.stringify({app:'ryadom-v1',access:config.access,...body})
  const bytes=new TextEncoder().encode(payload).length
  if(bytes>6000000)throw Error('Объём дневника превышает лимит синхронизации. Сохраните копию в файл.')
  let res
  try{
    res=await fetch(url,{
      method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
      credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',
      keepalive:bytes<60000,body:payload,signal
    })
  }catch{
    throw Error('Нет связи с Google. Повторим автоматически.')
  }
  const reply=res.ok?await res.json().catch(()=>null):null
  if(reply?.error==='denied')throw Error('Google отклонил ключ доступа. Проверьте подключение.')
  if(reply?.error==='storage')throw Error('Не удалось открыть таблицу. Проверьте настройки Apps Script.')
  if(reply?.app!=='ryadom-v1'||!reply.ok||!Number.isSafeInteger(reply.rev)||reply.rev<0)
    throw Error('Проверьте адрес и доступ к веб-приложению Apps Script.')
  return reply
}

function encode(bytes){
  let s=''
  for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(s)
}
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
export const makeKey=()=>encode(crypto.getRandomValues(new Uint8Array(32)))
const keyFor=key=>crypto.subtle.importKey('raw',decode(key),'AES-GCM',false,['encrypt','decrypt'])
const params=(iv,rev)=>({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('ryadom-v1/'+rev)})

export async function seal(profile,key,rev){
  if(!validCloudProfile(profile))throw Error('Проверьте данные дневника перед отправкой.')
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const plain=new TextEncoder().encode(JSON.stringify(profile))
  const cipher=await crypto.subtle.encrypt(params(iv,rev),await keyFor(key),plain)
  return 'v1.'+encode(iv)+'.'+encode(new Uint8Array(cipher))
}

export async function unseal(blob,key,rev){
  try{
    const [version,iv,cipher]=blob.split('.')
    if(version!=='v1')throw Error()
    const plain=await crypto.subtle.decrypt(params(decode(iv),rev),await keyFor(key),decode(cipher))
    const profile=JSON.parse(new TextDecoder().decode(plain))
    if(validCloudProfile(profile))return profile
  }catch{}
  throw Error('Не удалось прочитать дневник. Проверьте код восстановления. Данные не изменены.')
}

export function parseCode(code){
  const [version,deployment,access,key,...rest]=code.trim().split('.')
  if(version!=='R1'||rest.length||!/^[a-zA-Z0-9_-]{20,256}$/.test(deployment)||
     !/^[a-f0-9]{64}$/.test(access)||!/^[A-Za-z0-9+/]{43}=$/.test(key))
    throw Error('Нужен полный код восстановления из «Рядом».')
  return {deployment,access,key}
}
export const recoveryCode=c=>['R1',c.deployment,c.access,c.key].join('.')

// Сервер принимает только ожидаемую версию. При гонке с другим устройством
// клиент получает его изменения и заново сравнивает их со своими.
export async function exchange(cloud,profile,signal){
  const {rev,base,key}=cloud
  const body={rev}
  if(profile&&(rev===0||!same(base,profile)))body.blob=await seal(profile,key,rev+1)
  const reply=await request(cloud,body,signal)
  if(reply.saved&&body.blob&&reply.rev===rev+1)return {rev:reply.rev,base:profile}
  if(!body.blob&&reply.rev===rev)return {rev,base}
  if(reply.rev<=rev||!reply.blob)throw Error('Версия таблицы изменилась. Проверьте подключение.')
  return {rev:reply.rev,base:await unseal(reply.blob,key,reply.rev),received:true}
}
