const {app,BrowserWindow,dialog}=require('electron')
const {start}=require('./server.cjs')
app.whenReady().then(async()=>{
 const {origin,server}=await start(async()=> (await dialog.showOpenDialog({properties:['openDirectory','createDirectory']})).filePaths[0])
 function launch(){
  const w=new BrowserWindow({width:1500,height:950,minWidth:960,minHeight:620,backgroundColor:'#1c2029',autoHideMenuBar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  w.webContents.on('will-navigate',e=>e.preventDefault())
  w.loadURL(origin)
 }
 launch()
 app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)launch()})
 app.on('before-quit',()=>server.close())
})
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})
