import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createSync} from './agent-sync.mjs'

test('two clients can merge edits, replace a pin and recover after restart', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hermes-sync-test-'))
  const service = createSync(dir, {'agent-test':{name:'Before',role:'News'}})
  const server = createServer(service.handle)
  await new Promise(resolve=>server.listen(0, '127.0.0.1', resolve))
  t.after(()=>{
    server.close()
    server.closeAllConnections()
    rmSync(dir,{recursive:true})
  })
  const url = 'http://127.0.0.1:'+server.address().port+'/api/agent-sync'
  const read = async (revision='') => (await fetch(url+'?since='+revision,{signal:AbortSignal.timeout(3000)})).json()
  const send = async body => (await fetch(url,{method:'PATCH',body:JSON.stringify(body)})).status
  const id = 'agent-test'
  const old = await read()
  const otherClient = read(old.revision)
  assert.equal(await send({id,patch:{name:'After'}}),204)
  assert.equal((await otherClient).agents[id].name,'After')
  assert.equal(await send({id,patch:{role:'Design'},pin:id}),204)
  assert.equal(await send({pin:'agent-next'}),204)
  const updated = await read()
  assert.equal(updated.pin,'agent-next')
  assert.deepEqual(updated.agents[id],{name:'After',role:'Design'})
  assert.deepEqual(createSync(dir,{}).display(),updated.agents)
  assert.equal(await send({id,patch:{profile:'default'}}),400)
  assert.equal(await send({id,remove:true}),204)
  assert.equal((await read()).agents[id],undefined)
})

test('a peer receives an active turn and its final reply without replay on fresh connections', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hermes-sync-test-'))
  const service = createSync(dir, {'agent-test':{name:'Before',role:'News'}})
  const server = createServer(service.handle)
  await new Promise(resolve=>server.listen(0, '127.0.0.1', resolve))
  t.after(()=>{
    server.close()
    server.closeAllConnections()
    rmSync(dir,{recursive:true})
  })
  const url = 'http://127.0.0.1:'+server.address().port+'/api/agent-sync'

  const read = async (since='') => (await fetch(url+'?stream=1&since='+since,{signal:AbortSignal.timeout(3000)})).json()
  const send = async event => assert.equal((await fetch(url+'?stream=1',{method:'PATCH',body:JSON.stringify(event)})).status,204)
  const event={key:'agent:agent-test',client:'a',session:'s',user:{role:'user',id:'1',blocks:[]},text:'start'}
  const pending=read((await read()).revision)
  await send(event)
  const active=await pending
  assert.deepEqual(active.events,[event])
  assert.deepEqual((await read()).events,[event])
  const final={...event,text:'',replies:[{role:'assistant',id:'2',blocks:[{kind:'text',text:'done'}]}]}
  await send(final)
  assert.deepEqual((await read(active.revision)).events,[final])
  assert.deepEqual((await read()).events,[])
})
