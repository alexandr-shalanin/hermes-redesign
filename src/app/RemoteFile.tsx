import { useState, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Download, X } from 'lucide-react'
import { readPreviewFile, type HermesEndpoint } from '../lib/hermes'
import { AttachmentPreview } from './FileAttachment'
import type { ChatAttachment } from './data'
import './FileLightbox.css'

export function FileLightbox({title,onClose,children,file}:{title:string;onClose:()=>void;children:ReactNode;file?:File}){
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  function download(){
    if(!file) return
    const a=document.createElement('a')
    a.href=URL.createObjectURL(file)
    a.download=file.name
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  }
  return createPortal(<dialog ref={dialog} aria-label={title} className="file-lightbox" onCancel={onClose}
    onClick={e=>{if(e.target===e.currentTarget) onClose()}}>
    <div className="file-window">
      <header><span>{title}</span>
        {file && <button aria-label="Download" onClick={download}><Download size={18}/></button>}
        <button aria-label="Close preview" onClick={onClose}><X size={21}/></button>
      </header>
      <div className="file-window-body">{children}</div>
    </div>
  </dialog>,document.body)
}

const policy=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; base-uri 'none'; form-action 'none'">`

export function RemoteFile({endpoint,path,profile,sessionId,item,onClose}:{
  endpoint:HermesEndpoint|null; path?:string; profile?:string; sessionId?:string; item?:ChatAttachment; onClose:()=>void
}){
  const [file,setFile]=useState<File>()
  const [html,setHtml]=useState<string>()
  const [error,setError]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    async function read(){
      const value=item?.file ?? (endpoint && path && await readPreviewFile(endpoint,path,controller.signal,profile,sessionId))
      if(!value) throw Error('File unavailable')
      if(controller.signal.aborted) return
      setFile(value)
      if(/\.html?$/i.test(value.name)) setHtml(await value.text())
    }
    read().catch(e=>{if(!controller.signal.aborted) setError(e.message)})
    return ()=>controller.abort()
  },[endpoint,path,item,profile,sessionId])
  const name=item?.name || path?.split('/').pop() || 'File'
  return <FileLightbox title={name} onClose={onClose} file={file}>
    {error ? <p>{error}</p> : html!==undefined ?
      <iframe className="artifact-viewer-frame" title={name} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={'<!doctype html>'+policy+html}/>
      : file && !/\.html?$/i.test(name) ? <AttachmentPreview items={[{file,name,size:file.size,type:file.type}]} index={0}/> : <p>…</p>}
  </FileLightbox>
}
