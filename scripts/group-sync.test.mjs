import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGroups } from './group-sync.mjs'

test('offline migration, concurrent messages, paged recovery and permanent deletion', async t => {
  const dir = mkdtempSync(join(tmpdir(),'hermes-group-'))
  let handle = createGroups(dir)
  const server = createServer((req,res) => handle(req,res,new URL(req.url,'http://localhost').searchParams))
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  t.after(() => {
    server.close()
    server.closeAllConnections()
    handle.close()
    rmSync(dir,{recursive:true})
  })
  const url = 'http://127.0.0.1:'+server.address().port
  const id = 'group:abc'
  const group = {id,members:['a','b'],lead:'a',name:'Original'}
  const send = async patch => (await fetch(url,{method:'PATCH',body:JSON.stringify({id,group,...patch})})).status
  const read = async (since=0) => (await fetch(url+'?since='+since)).json()
  const msg = i => ({id:id+'-u-'+i,timestamp:i,role:'user',blocks:[{kind:'text',text:String(i)}]})
  assert.equal(await send({group:{...group,lead:'unknown'}}),400)
  assert.equal(await send({messages:[{...msg(0),id:'agent:personal'}]}),400)
  assert.equal(await send({messages:[msg(0)]}),204)
  const edit = {...group,name:'Updated',lead:'b',mode:'discussion'}
  assert.equal(await send({edit:true,group:edit}),204)
  assert.deepEqual(await Promise.all([send({messages:[msg(0),msg(1)]}),send({messages:[msg(2)]})]),[204,204])
  handle.close()
  handle = createGroups(dir)
  const {rows} = await read()
  assert.equal(rows.length,4)
  assert.deepEqual(rows.find(r => !r.mid).value,edit)
  assert.equal(await send({messages:Array.from({length:101},(_,i) => msg(i+3))}),204)
  const page = await read(rows.at(-1).seq)
  assert.equal(page.more,true)
  assert.equal((await read(page.rows.at(-1).seq)).rows.length,1)
  assert.equal(await send({remove:true}),204)
  assert.equal(await send({messages:[msg(5)]}),410)
  assert.deepEqual((await read()).rows.map(r => r.value),[null])
})
