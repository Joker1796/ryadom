import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {gestation,plus,validDate,isProfile,initial,sample,duration,plural} from './dist/model.js'
import {weeks} from './dist/weeks.js'
import {weights} from './dist/weights.js'

test('Срок в календарных днях, включая переход через Новый год и ПДР',()=>{
  const due='2027-05-13'
  assert.deepEqual(gestation(due,'2026-12-27'),{left:137,elapsed:143,week:20,day:3})
  assert.equal(gestation(due,due).week,40)
  assert.equal(gestation(due,plus(due,7)).week,41)
  assert.equal(gestation(due,plus(due,-280)).week,0)
  assert.equal(plus('2028-02-28',1),'2028-02-29')
  assert.ok(!validDate('2026-02-29'))
  assert.equal(plural(21,'неделя','недели','недель'),'неделя')
  assert.equal(plural(11,'неделя','недели','недель'),'недель')
})
test('Перенос записей через JSON и отклонение испорченных копий',()=>{
  const now='2026-12-27'
  const s=sample(now)
  assert.ok(isProfile(JSON.parse(JSON.stringify(s))))
  assert.ok(isProfile(initial(now)))
  assert.ok(!isProfile({...s,due:'нет'}))
  assert.ok(!isProfile({...s,entries:[s.entries[0],s.entries[0]]}))
  assert.ok(!isProfile({...s,entries:[{...s.entries[0],kg:'текст'}]}))
  assert.ok(!isProfile({...s,visits:[{...s.visits[0],time:'32:70'}]}))
})
test('Таймер различает минуты и часы',()=>{
  assert.equal(duration(69555),'01:09')
  assert.equal(duration(3660000),'01:01:00')
})
test('Справочник покрывает недели 4–41, без экстраполяции веса',()=>{
  for(let i=4;i<=41;i++){
    assert.ok(weeks[i].url.endsWith('/week-'+i+'/'))
    assert.ok(weeks[i].baby&&weeks[i].mother&&weeks[i].compare)
    assert.equal(weights[i]!==undefined,i>=14&&i<=40)
  }
  assert.equal(weeks[20].size,25.6)
  assert.equal(weeks[41].size,null)
  assert.equal(weights[20],330)
})
test('Кэш охватывает все файлы приложения, запуск с фрагментом не требует сервера',async()=>{
  const scope='https://joker1796.github.io/ryadom/'
  const handlers={}, files=new Set()
  const cache={addAll:async requests=>requests.forEach(req=>files.add(req.url)),match:async url=>files.has(url)?url:null}
  const self={registration:{scope},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting(){}}
  const ctx={URL,Request,location:new URL(scope),self,caches:{open:async()=>cache},fetch(){throw Error('Запрос в сеть')}}
  runInNewContext(readFileSync('dist/sw.js','utf8'),ctx)
  let promise
  handlers.install({waitUntil:p=>promise=p})
  await promise
  for(const file of readdirSync('dist',{recursive:true})){
    if(!/\.(js|css|woff2|png|webp|svg|webmanifest|html)$/.test(file)||file==='sw.js')continue
    assert.ok(files.has(scope+file),file)
  }
  for(const url of files)assert.ok(readFileSync('dist/'+(url.slice(scope.length)||'index.html')).length>0)
  for(const path of ['','#today','#journal','#birth','#calendar','?v=2#journal','assets/41.webp']){
    promise=null
    handlers.fetch({request:{url:scope+path,method:'GET'},respondWith:p=>promise=p})
    assert.ok(await promise,path)
  }
})
