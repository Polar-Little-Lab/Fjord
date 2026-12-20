// Delegate repository resolution and authentication to the user's installed CLI.
const {promisify}=require('node:util')
const execute=promisify(require('node:child_process').execFile)
function command(provider,kind,number){
 if(!['github','gitlab'].includes(provider)||!['reviews','issues'].includes(kind))throw Error('지원하지 않는 서비스입니다.')
 if(number!==undefined&&!/^[1-9]\d*$/.test(String(number)))throw Error('번호를 확인하세요.')
 const github=provider==='github',resource=kind==='issues'?'issue':github?'pr':'mr'
 const args=[resource,...(number?['view',String(number)]:['list'])]
 if(github)args.push('--json','number,title,url,author,updatedAt'+(number?',body':''))
 else args.push('--output','json')
 return [github?'gh':'glab',args]
}
async function hosting(cwd,d){
 const [bin,args]=command(d.provider,d.kind,d.number)
 try{
  const {stdout}=await execute(bin,args,{cwd,timeout:30000,windowsHide:true,maxBuffer:4e6,env:{...process.env,GH_PROMPT_DISABLED:'1',GIT_TERMINAL_PROMPT:'0'}})
  return [JSON.parse(stdout)].flat().map(r=>({id:r.number??r.iid,title:r.title,url:r.url??r.web_url,body:r.body??r.description,author:r.author?.login??r.author?.username}))
 }catch(e){
  if(e.code==='ENOENT')throw Error(bin+' CLI를 설치하고 로그인하세요.')
  throw Error(bin+' 연동을 확인하세요. 원격 저장소, 인증 상태와 접근 권한을 확인하세요.')
 }
}
module.exports={command,hosting}
