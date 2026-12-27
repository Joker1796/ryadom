import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createContext,runInContext} from 'node:vm'
import {randomUUID} from 'node:crypto'
import * as sync from './dist/sync.js'
import * as model from './dist/model.js'
import {weeks} from './dist/weeks.js'
import {weights,weightSource} from './dist/weights.js'
import {icons} from './dist/icons.js'

// Запускаем сам Apps Script на таблице в памяти, без доступа к Google.
function spreadsheet(t){
  const props={}, cells=[], requests=[]
  let columns=26,locked=false
  const sheet={
    setName(){},setFrozenRows(){},setColumnWidth(){},getMaxColumns:()=>columns,
    insertColumnsAfter(n,count){assert.equal(n,columns);columns+=count},
    getRange(r,c,h=1,w=1){
      assert.ok(locked&&c+w-1<=columns)
      return {
        setFontWeight(){},
        setValue(value){this.setValues([[value]])},
        setValues(rows){
          assert.equal(rows.length,h)
          for(const [i,row] of rows.entries()){
            assert.equal(row.length,w)
            const target=cells[r+i-1]??=[]
            row.forEach((v,j)=>target[c+j-1]=v)
          }
          return this
        },
        getValues(){return Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>cells[r+i-1]?.[c+j-1]??''))}
      }
    }
  }
  const book={getSheets:()=>[sheet],getId:()=>'test',getSheetByName:n=>n==='Дневник'?sheet:null}
  const sandbox=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>props[k]=v})},
    LockService:{getScriptLock:()=>({waitLock(){assert.ok(!locked);locked=true},releaseLock(){locked=false}})},
    SpreadsheetApp:{create:()=>book,openById:id=>id==='test'?book:null,flush(){}},
    Utilities:{getUuid:randomUUID},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:content=>({setMimeType:()=>content})}
  })
  runInContext(readFileSync('apps-script/Code.gs','utf8'),sandbox)
  sandbox.setup()
  const cloud={deployment:'test'.repeat(10),access:props.RYADOM_ACCESS,key:sync.makeKey(),rev:0,base:null}
  sandbox.setup()
  assert.equal(cloud.access,props.RYADOM_ACCESS)
  function post(body){
    return JSON.parse(sandbox.doPost({postData:{contents:JSON.stringify(body)}}))
  }
  const transmit=async(url,opts)=>{
    assert.equal(url,'https://script.google.com/macros/s/'+cloud.deployment+'/exec')
    assert.equal(opts.credentials,'omit')
    assert.equal(opts.method,'POST')
    assert.ok(opts.headers['Content-Type'].startsWith('text/plain'))
    requests.push(opts.body)
    const reply=post(JSON.parse(opts.body))
    return {ok:true,json:async()=>reply}
  }
  t.mock.method(globalThis,'fetch',transmit)
  return {cells,requests,cloud,post,transmit}
}
const profile=()=>sync.withIds(model.sample('2026-12-27'))

test('Apps Script не принимает запрос без ключа или открытый текст',async t=>{
  const {cells,post,cloud}=spreadsheet(t)
  assert.equal(post({rev:0,app:'ryadom-v1'}).error,'denied')
  assert.equal(post({rev:0,app:'ryadom-v1',access:cloud.access,blob:'=invalid()'}).error,'invalid')
  assert.equal(cells[1][0],0)
  assert.throws(()=>sync.endpointId('https://example.org/macros/s/'+cloud.deployment+'/exec'))
  assert.throws(()=>sync.endpointId('https://script.google.com/macros/s/'+cloud.deployment+'/exec?x=123'))
  assert.throws(()=>sync.parseCode('R1.partial'))
})

test('Первое сохранение, длинная запись, восстановление и проверка шифрования',async t=>{
  const {cells,cloud,requests}=spreadsheet(t)
  const p=profile()
  p.entries.forEach(row=>row.note='Личное'.repeat(490))
  const first=await sync.exchange(cloud,p)
  assert.equal(first.rev,1)
  assert.ok(cells[1][2]>=2)
  assert.ok(!JSON.stringify(cells).includes('Личное'))
  assert.ok(!requests[0].includes('Личное')&&!requests[0].includes(cloud.key))
  const info=sync.parseCode(sync.recoveryCode(cloud))
  const copy=await sync.exchange({...info,rev:0,base:null},null)
  assert.deepEqual(copy.base,p)
  await assert.rejects(sync.exchange({...cloud,key:sync.makeKey()},null),/прочитать/)
  await assert.rejects(sync.unseal(JSON.parse(requests[0]).blob,cloud.key,2),/прочитать/)
  await sync.exchange({...cloud,...first},p)
  assert.ok(!JSON.parse(requests.at(-1)).blob)
  const smaller=await sync.exchange({...cloud,...first},profile())
  assert.equal(smaller.rev,2)
  assert.equal(cells[1][2],1)
  assert.equal(cells[1][4],'')
})

test('Одновременные изменения не перетирают другие записи, удаление не отменяется',async t=>{
  const {cells,cloud}=spreadsheet(t)
  const base=profile()
  const linked={...cloud,...await sync.exchange(cloud,base)}
  const a=structuredClone(base),b=structuredClone(base)
  a.bag[1].done=true
  a.visits.splice(0,1)
  b.questions[0].done=true
  b.entries[0].note='Другая заметка'
  await sync.exchange(linked,a)
  const remote=await sync.exchange(linked,b)
  assert.equal(cells[1][0],2)
  assert.ok(remote.received)
  const combined=sync.reconcile(base,b,remote.base)
  assert.deepEqual(combined.conflicts,[])
  assert.equal(combined.profile.visits.length,1)
  assert.equal(combined.profile.entries[0].note,b.entries[0].note)
  assert.ok(combined.profile.bag[1].done&&combined.profile.questions[0].done)
  await sync.exchange({...linked,...remote},combined.profile)
  const restored=await sync.exchange(cloud,null)
  assert.deepEqual(restored.base,combined.profile)
  assert.equal(restored.rev,3)
})

test('Конфликт удаления и редактирования требует выбора версии',()=>{
  const base=profile(),a=structuredClone(base),b=structuredClone(base)
  a.entries[0].note='Правка'
  b.entries.shift()
  assert.equal(sync.reconcile(base,a,b).conflicts.length,1)
  assert.equal(sync.reconcile(base,a,b,'remote').profile.entries.length,b.entries.length)
  assert.equal(sync.reconcile(base,a,b,'local').profile.entries.find(row=>row.date===a.entries[0].date).note,'Правка')
})

function phone(storage,online=true){
  const elements={},handlers={},intervals={}
  const el=()=>({addEventListener(){},innerHTML:'',showModal(){this.open=true},close(){this.open=false}})
  for(const id of ['#panel','#header','#main','#warning','#toast'])elements[id]=el()
  const on=(name,handler)=>handlers[name]=handler
  const document={querySelector:q=>elements[q],addEventListener:on}
  const ctx=createContext({...model,...sync,icons,weeks,weights,weightSource,structuredClone,
    document,window:{addEventListener:on,scrollTo(){}},navigator:{onLine:online},
    location:{hash:'#today'},localStorage:{getItem:k=>storage[k]??null,setItem:(k,v)=>storage[k]=v},
    setInterval:(fn,ms)=>intervals[ms]=fn,setTimeout,clearTimeout,AbortController})
  const run=code=>runInContext(code,ctx)
  run(readFileSync('dist/app.js','utf8').replace(/^import .*$/gm,''))
  async function idle(){
    for(let i=0;i<200&&run('busy');i++)await new Promise(r=>setTimeout(r,3))
    assert.equal(run('busy'),false)
  }
  return {handlers,ctx,run,idle,intervals,elements}
}

test('Автоотправка после перезапуска без сети, возврата и правки во время обмена',async t=>{
  const {cloud,cells,requests}=spreadsheet(t)
  const local=profile()
  const initial={demo:false,profile:local,cloud:{...cloud,base:local}}
  const store={'ryadom.v1':JSON.stringify(initial)}
  let dev=phone(store,false)
  dev.run("s.entries[0].note='До выхода';save()")
  assert.equal(requests.length,0)
  dev=phone(store,false)
  dev.ctx.navigator.onLine=true
  dev.handlers.online()
  await dev.idle()
  assert.equal(cells[1][0],1)
  assert.equal(dev.run('needsUpload()'),false)
  dev.run("s.entries[0].note='Новая правка';save();s.bag[0].done=true;save()")
  await dev.idle()
  assert.equal(cells[1][0],3)
  assert.ok(dev.run('data.cloud.base.bag[0].done'))
  const copy=await sync.exchange(cloud,null)
  assert.equal(copy.base.entries[0].note,'Новая правка')
  const remote=structuredClone(copy.base)
  remote.entries[1].note='Из облака'
  await sync.exchange({...cloud,...copy},remote)
  dev.handlers.visibilitychange()
  await dev.idle()
  assert.equal(dev.run('s.entries[1].note'),'Из облака')
  dev.intervals[60000]()
  await dev.idle()
  assert.equal(dev.run('syncError'),'')
  assert.equal(cells[1][0],4)
})

test('Демо и обычный дневник не вызывают сеть, экспорт не содержит конфигурации',async t=>{
  const {cloud,requests}=spreadsheet(t)
  const off=phone({})
  off.run('save();settings()')
  off.handlers.online()
  off.intervals[60000]()
  assert.equal(requests.length,0)
  assert.match(off.elements['#panel'].innerHTML,/Восстановить по коду/)
  const local=profile()
  const dev=phone({'ryadom.v1':JSON.stringify({demo:false,profile:local,cloud:{...cloud,base:local}})},false)
  let file
  Object.assign(dev.ctx,{Blob,URL:{createObjectURL:blob=>{file=blob;return 'blob:'}},setTimeout(){}})
  dev.ctx.document.createElement=()=>({click(){},remove(){}})
  dev.ctx.document.body={append(){}}
  dev.run('exportData()')
  const exported=JSON.parse(await file.text())
  assert.deepEqual(Object.keys(exported),['version','demo','profile'])
  assert.equal(requests.length,0)
})

test('Если ответ потерян, новый запуск восстанавливает подтверждение и отправляет свежие правки',async t=>{
  const {cloud,cells,transmit}=spreadsheet(t)
  const local=profile()
  const store={'ryadom.v1':JSON.stringify({demo:false,profile:local,cloud:{...cloud,base:local}})}
  globalThis.fetch.mock.mockImplementationOnce(async(...args)=>{
    await transmit(...args)
    throw Error('Ответ потерян')
  })
  const first=phone(store)
  await first.idle()
  assert.equal(cells[1][0],1)
  assert.ok(first.run('syncError'))
  first.ctx.navigator.onLine=false
  first.run("s.entries[0].note='Правка после обрыва';save()")
  const next=phone(store)
  await next.idle()
  assert.equal(next.run('syncError'),'')
  assert.equal(next.run('needsUpload()'),false)
  assert.equal(cells[1][0],2)
  assert.equal((await sync.exchange(cloud,null)).base.entries[0].note,'Правка после обрыва')
})

test('Подключение на первом телефоне, восстановление на втором и отключение без удаления таблицы',async t=>{
  const {cloud,cells,requests}=spreadsheet(t)
  const old=model.sample('2026-12-27')
  const dev=phone({'ryadom.v1':JSON.stringify({demo:false,profile:old})})
  const other=phone({})
  const submit={disabled:false}
  const form={isConnected:true,querySelector:()=>submit}
  const fail=message=>assert.fail(message)
  dev.run('settings();cloudForm()')
  assert.match(dev.elements['#panel'].innerHTML,/RYADOM_ACCESS/)
  const fields={access:cloud.access,url:'https://script.google.com/macros/s/'+cloud.deployment+'/exec'}
  await dev.ctx.prepareConnection('cloud',k=>fields[k],form,fail)
  assert.equal(cells[1][0],0)
  assert.equal(requests.length,1)
  assert.ok(!JSON.parse(requests[0]).blob)
  const code=dev.run('recoveryCode(draft.cloud)')
  dev.ctx.setTimeout=(fn,ms)=>ms===30000?setTimeout(fn,ms):0
  dev.run('replace(draft)')
  await dev.idle()
  assert.equal(cells[1][0],1)
  assert.equal(dev.run('data.cloud.rev'),1)
  other.run('cloudForm(true)')
  await other.ctx.prepareConnection('restore',()=>code,form,fail)
  assert.equal(other.run('data.demo'),true)
  other.ctx.setTimeout=dev.ctx.setTimeout
  other.run('replace(draft)')
  await other.idle()
  assert.equal(other.run('data.demo'),false)
  assert.deepEqual(other.run('s'),dev.run('s'))
  other.run('replace({demo:false,profile:s}); s.bag[2].done=true; save()')
  await other.idle()
  assert.equal(cells[1][0],1)
  assert.equal(other.run('data.cloud'),undefined)
})
