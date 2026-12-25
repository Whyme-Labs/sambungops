"""Optional QA: pip playwright plus a system chromium. No external traffic."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os,sys
out=Path('test-output');out.mkdir(exist_ok=True)
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:4178'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 for mode,addr in [('server',url),('portable',Path('dist/SambungOps-demo.html').resolve().as_uri())]:
  ctx=browser.new_context(viewport={'width':1280,'height':920});page=ctx.new_page();errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda req:requests.append(req.url));page.goto(addr)
  page.get_by_role('button',name='Run step 1 of 18').wait_for()
  for i in range(1,15):
   page.get_by_role('button',name=f'Run step {i} of 18',exact=True).click()
   page.locator('.timeline li').nth(i-1).wait_for()
  assert 'RM240.00 · approval pending' in page.locator('#app').inner_text()
  assert 'not a delivery promise' in page.locator('.message').inner_text()
  page.screenshot(path=str(out/(mode+'-desk.png')))
  page.get_by_role('button',name='Customer',exact=True).click()
  assert 'Fresh manager approval is pending.' in page.locator('.mobileOnly').inner_text()
  page.set_viewport_size({'width':390,'height':844})
  page.screenshot(path=str(out/(mode+'-customer-mobile.png')))
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  page.get_by_role('button',name='Vendor desk').click();page.get_by_role('button',name='Run step 15 of 18').wait_for()
  page.reload();page.get_by_role('button',name='Run step 15 of 18').wait_for()
  for i in range(15,19):
   page.get_by_role('button',name=f'Run step {i} of 18').click()
   page.locator('.timeline li').nth(i-1).wait_for()
  assert 'verified closed' in page.locator('.hero').inner_text().lower()
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  page.locator('summary').filter(has_text='Operator actions').click();page.get_by_role('button',name='Start separate case').click();page.get_by_role('button',name='Jump to disputed quote').click();page.get_by_role('button',name='Run step 15 of 18').wait_for();assert 'Q2' in page.locator('.fact').filter(has_text='Repair quotation').inner_text()
  assert not errors,errors
  if mode=='portable':assert not [u for u in requests if u.startswith('http')],requests
  print(mode,'18 interactions; callback, mobile width, refresh and final customer confirmation verified; no page errors')
  ctx.close()
 browser.close()
