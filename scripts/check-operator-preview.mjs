import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {once} from 'node:events'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright')
import {render} from '../tests/helpers/setup.mjs'
const base=fileURLToPath(new URL('../dist/client',import.meta.url))
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/assets/')){
   const asset=await readFile(base+path);res.setHeader('Content-Type',path.endsWith('.css')?'text/css':'text/javascript');res.end(asset)
  }else if(path==='/operator-preview'){
   const response=await render(req.url);res.writeHead(response.status,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; worker-src 'none'; form-action 'none'"});res.end(await response.text())
  }else{res.writeHead(404);res.end()}
 }catch(e){console.log(e.message);res.writeHead(500);res.end()}
})
server.listen(0,'127.0.0.1');await once(server,'listening')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true})
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')||route.request().url().startsWith('blob:')?route.continue():route.abort())
 const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message))
 await page.goto('http://127.0.0.1:'+server.address().port+'/operator-preview')
 await page.getByRole('button',{name:'Describe a problem'}).waitFor()
 await page.waitForTimeout(400)
 assert.equal(await page.locator('.op-bus').count(),2)
 assert.equal(await page.locator('.op-record').count(),3)
 await page.getByRole('button',{name:'Describe a problem'}).click()
 await page.getByRole('textbox',{name:'Bus number'}).fill('17501')
 await page.getByLabel('What happened?').selectOption('driving')
 await page.getByRole('button',{name:'Jerking / hesitation'}).click()
 await page.getByRole('button',{name:'Accelerating'}).click()
 await page.getByRole('button',{name:'Review report'}).click()
 assert.equal(await page.getByRole('button',{name:'Submit demo report'}).isDisabled(),true)
 await page.getByRole('checkbox',{name:'These observations are correct.'}).check()
 await page.getByRole('button',{name:'Submit demo report'}).click()
 assert.equal(await page.locator('.op-record').count(),4)
 await page.getByRole('button',{name:'Mark bus damage'}).click()
 await page.getByRole('textbox',{name:'Bus number'}).fill('17501')
 await page.getByRole('button',{name:'Dent / scrape'}).click()
 await page.getByRole('group',{name:'Curb Side bus drawing'}).focus()
 await page.keyboard.press('Enter')
 assert.match(await page.locator('.bodywork-map-location').innerText(),/1 X placed/)
 await page.getByRole('button',{name:'Cancel report'}).click()
 await page.getByRole('button',{name:'Scan defect card'}).click()
 await page.getByRole('textbox',{name:'Bus number'}).fill('17501')
 await page.getByLabel('Card type').selectOption('ibs')
 assert.match(await page.locator('.op-card-capture').innerText(),/Checked items indicate problems/)
 await page.getByLabel('Card type').selectOption('pretrip'); await page.getByLabel('Take or choose defect card photo').setInputFiles({name:'synthetic-card.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhoAAAAASUVORK5CYII=','base64')})
 assert.equal(await page.locator('.op-images>div').count(),1)
 await page.getByLabel('What happened?').selectOption('equipment')
 await page.getByRole('button',{name:'No DriveCam'}).click()
 await page.getByRole('button',{name:'Review report'}).click()
 await page.getByRole('checkbox',{name:'These observations are correct.'}).check()
 await page.getByRole('button',{name:'Submit demo report'}).click()
 assert.equal(await page.locator('.op-record').count(),5)
 await page.getByLabel('View as').selectOption('dispatcher')
 assert.equal(await page.locator('.op-record').count(),1)
 await page.getByLabel('View as').selectOption('owner')
 await page.getByLabel('Report visibility').selectOption('all')
 await page.getByLabel('View as').selectOption('dispatcher')
 assert.equal(await page.locator('.op-record').count(),6)
 await page.getByLabel('View as').selectOption('owner')
 await page.getByLabel('Recent reports').selectOption('1')
 await page.getByLabel('View as').selectOption('operator')
 assert.equal(await page.locator('.op-record').count(),4)
 await page.setViewportSize({width:320,height:568})
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true)
 assert.equal(await page.evaluate(()=>localStorage.getItem('pace-board-v1')),null)
 assert.deepEqual(pageErrors,[])
 console.log('Operator workspace phone browser: personal feed, guided report, damage mark, photo capture and review, dispatcher separation, owner visibility and 1-day retention, 320px layout; no fleet storage writes.')
}finally{await browser.close();server.close()}
