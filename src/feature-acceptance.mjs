import {assessFeature} from './feature-core.mjs'
import {existsSync,readFileSync,realpathSync,statSync} from 'node:fs'
import {resolve,relative,isAbsolute,sep} from 'node:path'
import {createHash} from 'node:crypto'
export {assessFeature}
export function assessFile(root,candidate,registry){
 const verified=new Set()
 for(const [key,record] of Object.entries(candidate.evidence??{})){
  if(typeof record?.path!=='string'||isAbsolute(record.path)||!record.path||!existsSync(resolve(root,record.path)))continue
  const path=realpathSync(resolve(root,record.path)),rel=relative(realpathSync(root),path)
  if(!rel||rel.startsWith('..'+sep)||isAbsolute(rel))continue
  try{
   if(!statSync(path).isFile()||statSync(path).size>32*1024*1024)continue
   const bytes=readFileSync(path)
   if(bytes.length&&createHash('sha256').update(bytes).digest('hex')===record.sha256)verified.add(key)
  }catch{}
 }
 return assessFeature(candidate,registry,verified)
}
