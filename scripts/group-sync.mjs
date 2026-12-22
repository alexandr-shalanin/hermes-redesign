import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'

function validGroup(group) {
  return typeof group?.name === 'string' && group.name.trim() && group.name.length <= 100 &&
    Array.isArray(group.members) && group.members.length >= 2 && group.members.length <= 256 &&
    group.members.every(id => typeof id === 'string' && /^[\w:-]{1,160}$/.test(id)) &&
    new Set(group.members).size === group.members.length && group.members.includes(group.lead) &&
    [undefined,'normal','discussion'].includes(group.mode)
}

// The empty message key holds the group definition, or a permanent deletion marker.
// A new sequence number on replacement lets clients resume from any earlier page.
export function createGroups(directory) {
  const db = new DatabaseSync(join(directory, 'groups.sqlite'))
  db.exec(`CREATE TABLE IF NOT EXISTS changes (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, team TEXT NOT NULL, mid TEXT NOT NULL,
    body TEXT, UNIQUE(team,mid))`)
  const page = db.prepare('SELECT seq,team,mid,body FROM changes WHERE seq>? ORDER BY seq LIMIT 101')
  const current = db.prepare("SELECT body FROM changes WHERE team=? AND mid=''")
  const replace = db.prepare("INSERT OR REPLACE INTO changes(team,mid,body) VALUES(?,'',?)")
  const append = db.prepare('INSERT OR IGNORE INTO changes(team,mid,body) VALUES(?,?,?)')
  const erase = db.prepare('DELETE FROM changes WHERE team=?')
  async function handle(req,res,params) {
    try {
      if (req.method === 'GET') {
        const since = Number(params.get('since'))
        if (!Number.isSafeInteger(since) || since < 0) throw Error()
        const rows = []
        let bytes = 0, more = false
        for (const {seq,team,mid,body} of page.iterate(since)) {
          if (bytes >= 2000000 || rows.length === 100) { more = true; break }
          rows.push({seq,id:team,mid,value:body && JSON.parse(body)})
          bytes += body?.length ?? 0
        }
        return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({rows,more}))
      }
      if (req.method !== 'PATCH') return res.writeHead(405).end()
      let size = 0
      const chunks = []
      for await (const chunk of req) {
        size += chunk.length
        if (size > 12000000) return res.writeHead(413).end()
        chunks.push(chunk)
      }
      const {id,group,remove,edit,messages = []} = JSON.parse(Buffer.concat(chunks).toString())
      if (typeof id !== 'string' || !/^group:[\w-]{1,128}$/.test(id)) throw Error()
      const existing = current.get(id)
      if (existing?.body === null) return res.writeHead(410).end()
      if (remove !== true) {
        if (group?.id !== id || !validGroup(group) || !Array.isArray(messages) ||
          !messages.every(m => typeof m?.id === 'string' && m.id.startsWith(id+'-') && m.id.length <= 256 &&
            ['user','assistant'].includes(m.role) && Array.isArray(m.blocks) && Number.isFinite(m.timestamp))) throw Error()
      }
      db.exec('BEGIN IMMEDIATE')
      try {
        if (remove === true) {
          erase.run(id)
          replace.run(id,null)
        } else {
          const body = JSON.stringify(group)
          if (!existing || (edit === true && existing.body !== body)) replace.run(id,body)
          for (const message of messages) append.run(id,message.id,JSON.stringify(message))
        }
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      res.writeHead(204).end()
    } catch (error) {
      res.writeHead(error.code ? 500 : 400).end()
    }
  }
  handle.close = () => db.close()
  return handle
}
