import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8'}
const port=Number(process.env.PORT||4173)
const server=http.createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname
    if(!/^\/[a-zA-Z\d\-_.\/]*$/.test(path)||path.includes('..')) throw Error()
    const name=path==='/'?'index.html':path.slice(1)
    const file=await readFile(new URL('./dist/'+name,import.meta.url))
    res.writeHead(200,{'Content-Type':types[extname(name)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
    res.end(file)
  }catch{res.writeHead(404).end()}
})
server.listen(port,'127.0.0.1',()=>console.log('Рядом   http://127.0.0.1:'+port+'/'))
