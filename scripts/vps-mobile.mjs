import {createSync} from './agent-sync.mjs'
import {timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {createProxyServer} from 'http-proxy-3'
import {authorize} from './web-bridge.mjs'
const origin='https://turbo-gust-1a7z3yk.vercel.app'
const target=new URL('http://127.0.0.1:9119')
const token=process.env.HERMES_DASHBOARD_SESSION_TOKEN
const secret=process.env.MOBILE_KEY
if(!token || secret?.length!==24) throw Error('Missing credentials')
const sync=createSync(process.env.STATE_DIRECTORY,JSON.parse(readFileSync(process.env.CREDENTIALS_DIRECTORY+'/mobile-display.json','utf8')))
const proxy=createProxyServer({target:target.origin,changeOrigin:true})
function valid(req,ws){
  if(req.headers.origin!==origin || req.headers.host!==new URL(origin).host)return false
  return authorize(req,ws,{target,token,secret,protocol:'https:'})
}
const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  if(req.url.split('?')[0]==='/desktop-sync'){
    const expected=Buffer.from('Bearer '+token)
    const actual=Buffer.from(req.headers.authorization || '')
    if(actual.length!==expected.length || !timingSafeEqual(actual,expected))return res.writeHead(401).end()
    return sync.handle(req,res)
  }
  res.setHeader('Access-Control-Allow-Origin',origin)
  res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
  res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, PATCH, DELETE, OPTIONS')
  if(req.method==='OPTIONS')return res.writeHead(204).end()
  if(!valid(req,false))return res.writeHead(401,{'Content-Type':'application/json'}).end('{}')
  if(req.url.split('?')[0]==='/api/agent-sync')return sync.handle(req,res)
  if(req.method==='GET' && req.url==='/api/profiles'){
    // Keep the mobile presentation private and leave the underlying VPS profiles intact.
    fetch(target.origin+'/api/profiles',{headers:{authorization:req.headers.authorization},signal:AbortSignal.timeout(10000)})
      .then(async upstream=>{
        if(!upstream.ok)return res.writeHead(upstream.status).end('{}')
        const data=await upstream.json()
        const display=sync.display()
        for(const profile of data.profiles){
          const prefs=display[profile.name]
          if(!prefs?.name)continue
          profile.display_name=prefs.name
          profile.mobileDisplay=prefs
        }
        res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data))
      }).catch(()=>res.writeHead(502).end('{}'))
    return
  }
  proxy.web(req,res,{},()=>{if(!res.headersSent)res.writeHead(502);res.end()})
})
server.on('upgrade',(req,socket,head)=>{
  if(!valid(req,true))return socket.destroy()
  proxy.ws(req,socket,head,{},()=>socket.destroy())
})
server.listen(17861,'127.0.0.1')
