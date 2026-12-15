import assert from 'node:assert/strict'
import { test } from 'node:test'
import { composerPayload, toChatAttachments } from '../src/app/attachments'
import { stageChatAttachment } from '../src/lib/hermes'

/**
 * `stageChatAttachment` runs in the browser, where `FileReader` exists. Node has
 * `File`/`Blob` but no `FileReader`, so this tiny shim keeps the test honest:
 * it exercises the same data-URL path the app uses.
 */
class TestFileReader {
  result: string | ArrayBuffer | null = null
  error: Error | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null

  readAsDataURL(blob: Blob) {
    blob.arrayBuffer().then((buffer) => {
      const base64 = Buffer.from(buffer).toString('base64')
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${base64}`
      this.onload?.()
    }).catch((error: unknown) => {
      this.error = error instanceof Error ? error : new Error(String(error))
      this.onerror?.()
    })
  }
}

;(globalThis as unknown as { FileReader: typeof TestFileReader }).FileReader = TestFileReader

interface Call {
  method: string
  params: Record<string, unknown>
}

function fakeGateway(handler: (method: string, params: Record<string, unknown>) => unknown) {
  const calls: Call[] = []
  const gateway = {
    request: async (method: string, params: Record<string, unknown> = {}) => {
      calls.push({ method, params })
      return handler(method, params)
    },
  }
  return { calls, gateway: gateway as never }
}

function pngFile() {
  return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'shot.png', {
    type: 'image/png',
  })
}

test('stages an image with image.attach_bytes and no data-url prefix', async () => {
  const { calls, gateway } = fakeGateway(() => ({ attached: true, path: '/srv/images/shot.png' }))

  const result = await stageChatAttachment(gateway, 'runtime-1', pngFile(), 'agent')

  assert.deepEqual(result, { imagePath: '/srv/images/shot.png' })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'image.attach_bytes')
  assert.equal(calls[0].params.session_id, 'runtime-1')
  assert.equal(calls[0].params.filename, 'shot.png')
  assert.equal(calls[0].params.profile, 'agent')
  assert.ok(typeof calls[0].params.content_base64 === 'string')
  assert.ok(!(calls[0].params.content_base64 as string).startsWith('data:'))
})

test('falls back to file.attach when the gateway rejects the image', async () => {
  const { calls, gateway } = fakeGateway((method) => {
    if (method === 'image.attach_bytes') throw new Error('unsupported image extension: .heic')
    return { attached: true, ref_text: '@file:shot.heic' }
  })

  const file = new File([new Uint8Array([1, 2, 3])], 'shot.heic', { type: 'image/heic' })
  const result = await stageChatAttachment(gateway, 'runtime-1', file)

  assert.deepEqual(result, { reference: '@file:shot.heic' })
  assert.deepEqual(calls.map((call) => call.method), ['image.attach_bytes', 'file.attach'])
  assert.equal(calls[1].params.data_url, 'data:image/heic;base64,AQID')
  assert.equal(calls[1].params.profile, undefined)
})

test('stages a regular file with file.attach only', async () => {
  const { calls, gateway } = fakeGateway(() => ({ attached: true, ref_text: '@file:notes.txt' }))
  const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })

  const result = await stageChatAttachment(gateway, 'runtime-1', file, 'mac')

  assert.deepEqual(result, { reference: '@file:notes.txt' })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'file.attach')
  assert.equal(calls[0].params.profile, 'mac')
  assert.equal(calls[0].params.data_url, 'data:text/plain;base64,aGVsbG8=')
})

test('reports the file name when the gateway refuses the upload', async () => {
  const { gateway } = fakeGateway(() => ({ attached: false }))
  const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })

  await assert.rejects(
    stageChatAttachment(gateway, 'runtime-1', file),
    /notes\.txt: The file was not accepted\./,
  )
})

test('composer keeps files on text-only and file-only sends', () => {
  const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })

  assert.deepEqual(composerPayload('  hi  ', [file]), { text: 'hi', files: [file] })
  assert.deepEqual(composerPayload('   ', [file]), { text: '', files: [file] })
  assert.equal(composerPayload('   ', []), null)
})

test('optimistic user bubbles snapshot every picked file', () => {
  const notes = new File(['hello'], 'notes.txt', { type: 'text/plain' })
  const shot = pngFile()

  assert.deepEqual(toChatAttachments([notes, shot]), [
    { name: 'notes.txt', type: 'text/plain', size: 5, file: notes },
    { name: 'shot.png', type: 'image/png', size: 8, file: shot },
  ])
})

