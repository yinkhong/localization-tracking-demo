"""Optional UI audit for an authorized demo. Usage: python tools/audit-live.py URL."""
import os,sys,json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'],headless=True)
    page=browser.new_page(viewport={'width':1440,'height':1000})
    page.goto(sys.argv[1],wait_until='networkidle')
    page.locator('h1').wait_for()
    print(page.locator('h1').all_text_contents())
    print(page.locator('.metric').all_text_contents())
    for sel in ['.app','.sidebar','.top','main','h1','.metrics','.metric','.panel','th','.badge','button.primary']:
        item=page.locator(sel).first
        if item.count():
            print(sel, item.evaluate('e=>{const c=getComputedStyle(e);return Object.fromEntries(["fontFamily","fontSize","color","backgroundColor","padding","borderRadius","boxShadow","width"].map(k=>[k,c[k]]));}'))
    page.screenshot(path='/tmp/tracker-baseline.png',full_page=True)
    page.set_viewport_size({'width':390,'height':844});page.reload()
    page.locator('h1').wait_for()
    print('mobile width / viewport',page.evaluate('[document.documentElement.scrollWidth,innerWidth]'))
