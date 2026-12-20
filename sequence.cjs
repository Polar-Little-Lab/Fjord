// Invoked by Git as a sequence editor. Accept only the exact plan reviewed by the user.
const fs=require('node:fs')
const plan=JSON.parse(process.env.FJORD_SEQUENCE)
const file=process.argv[2]
const todo=fs.readFileSync(file,'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#'))
if(todo.length!==plan.length||todo.some(l=>!/^pick [a-f0-9]+ /.test(l)))throw Error('Unexpected rebase plan')
const result=plan.map(({id,action})=>{
 const index=todo.findIndex(l=>id.startsWith(l.split(' ')[1]))
 if(index<0||!['pick','drop','fixup','squash'].includes(action))throw Error('Invalid operation')
 todo.splice(index,1)
 return action+' '+id
})
fs.writeFileSync(file,result.join('\n')+'\n')
