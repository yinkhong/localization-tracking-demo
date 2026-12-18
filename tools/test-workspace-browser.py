"""Optional end-to-end regression for the synthetic demo (Python Playwright + Chromium)."""
import csv, io, os, re, sys
from playwright.sync_api import sync_playwright, expect

root=sys.argv[1].rstrip('/')+'/'
exe=os.environ.get('CHROMIUM')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=exe,args=['--no-sandbox'],headless=True)
    errors=[]
    desktop=browser.new_context(viewport={'width':1440,'height':900},accept_downloads=True)
    page=desktop.new_page()
    page.set_default_timeout(5500)
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(root)
    expect(page.get_by_role('heading',name='Delivery overview')).to_be_visible()
    page.keyboard.press('Tab')
    expect(page.get_by_role('link',name='Skip to workspace content')).to_be_focused()
    page.keyboard.press('Enter')
    expect(page.locator('#workspace-main')).to_be_focused()

    # Real links, filtered KPI drilldown, share/reload, back from a record, and scoped CSV.
    card=page.locator('.metric-risk')
    risk=int(card.locator('strong').inner_text().replace(',',''))
    assert risk>0
    expect(card).to_have_attribute('href','#/requests?queue=at-risk')
    card.click()
    expect(page.get_by_role('heading',name='Requests',exact=True)).to_be_visible()
    expect(page.get_by_role('link',name='At risk',exact=True)).to_have_attribute('aria-current','page')
    expect(page.locator('.queue-panel tbody tr:visible')).to_have_count(risk)
    assert all(row=='At risk' for row in page.locator('.queue-panel tbody td:last-child').all_text_contents())
    with page.expect_download() as exported:
        page.get_by_role('button',name='Export CSV',exact=True).click()
    rows=list(csv.reader(io.StringIO(open(exported.value.path(),encoding='utf-8-sig').read())))
    assert len(rows)==risk+1 and all(row[-1]=='At risk' for row in rows[1:])
    page.reload()
    expect(page.locator('.queue-count')).to_contain_text(str(risk)+' requests')
    first=page.locator('.queue-panel tbody a.record').first
    title=first.inner_text()
    first.click()
    expect(page.get_by_role('heading',name=title,exact=True)).to_be_visible()
    page.go_back()
    expect(page.get_by_role('link',name='At risk',exact=True)).to_have_attribute('aria-current','page')
    page.get_by_role('link',name='Delayed',exact=True).click()
    expect(page.get_by_text('No matching requests')).to_be_visible()
    page.get_by_role('button',name='Show all requests').click()
    expect(page.get_by_role('link',name='All requests',exact=True)).to_have_attribute('aria-current','page')
    expect(page.locator('.queue-panel tbody tr')).to_have_count(4)

    # Native dialog contains focus and returns it after Escape.
    add=page.get_by_role('button',name='New request')
    add.click()
    modal=page.get_by_role('dialog',name='New request')
    expect(modal).to_be_visible()
    for _ in range(12):
        page.keyboard.press('Tab')
        assert modal.evaluate('(n)=>n.contains(document.activeElement)'), 'Modal focus left the dialog'
    page.keyboard.press('Escape')
    expect(modal).not_to_be_visible()
    expect(add).to_be_focused()

    # Compact rail remains icon-only until hovered. Hover never moves the body.
    page.get_by_role('button',name='Collapse navigation').click()
    page.mouse.move(500,60)
    nav=page.locator('.desktop-sidebar')
    body=page.locator('.tracker-shell > .body')
    before=body.bounding_box()['x']
    assert before==64,before
    page.locator('.desktop-nav-slot').hover()
    expect(nav).to_have_attribute('data-peek','true')
    assert body.bounding_box()['x']==before and nav.bounding_box()['width']>before
    page.mouse.move(520,60)
    expect(nav).not_to_have_attribute('data-peek','true')
    page.reload()
    assert body.bounding_box()['x']==before
    page.get_by_role('button',name='Pin expanded navigation').click()
    assert body.bounding_box()['x']>before

    # Preserve role gating. Existing sibling demo paths are still connected.
    expect(page.get_by_role('link',name='Widget Studio')).to_have_attribute('href','./widget-studio/')
    page.get_by_role('link',name='Overview').click()
    count=int(page.locator('.metric-ready strong').inner_text().replace(',',''))
    page.locator('.metric-ready').click()
    expect(page.get_by_role('link',name='Ready to assign',exact=True)).to_have_attribute('aria-current','page')
    expect(page.locator('.queue-panel tbody tr')).to_have_count(count)
    assert all(not item for item in page.locator('.queue-panel tbody tr td:nth-child(2) select').evaluate_all('(a)=>a.map(s=>s.value)'))
    page.get_by_role('link',name='Overview').click()
    page.locator('.metric-review').click()
    expect(page.get_by_role('link',name='Open reports')).to_have_attribute('aria-current','page')
    assert all(status!='Closed' for status in page.locator('.queue-panel tbody td:last-child').all_text_contents())
    page.get_by_label('Role',exact=True).select_option('Operator')
    expect(page.get_by_role('heading',name='My work',exact=True)).to_be_visible()
    expect(page.get_by_role('link',name='Admin console')).to_have_count(0)
    page.goto(root+'#/admin')
    expect(page.get_by_role('heading',name='My work',exact=True)).to_be_visible()
    assert not errors,errors

    # Mobile and reduced-motion browsing.
    phone=browser.new_context(viewport={'width':390,'height':840},has_touch=True,is_mobile=True,reduced_motion='reduce',device_scale_factor=2)
    m=phone.new_page()
    m.on('pageerror',lambda error:errors.append(str(error)))
    m.goto(root)
    expect(m.get_by_role('heading',name='Delivery overview')).to_be_visible()
    menu=m.get_by_role('button',name='Menu',exact=True)
    assert menu.bounding_box()['height']>=44
    assert menu.evaluate('(n)=>getComputedStyle(n).transitionDuration')=='0s'
    menu.tap()
    nav=m.get_by_role('dialog',name='Workspace navigation')
    expect(nav).to_be_visible()
    expect(nav.get_by_role('button',name='Close navigation')).to_be_focused()
    nav.get_by_role('link',name='Requests').tap()
    expect(nav).not_to_be_visible()
    expect(m.get_by_role('heading',name='Requests',exact=True)).to_be_visible()
    assert m.evaluate('document.documentElement.scrollWidth')==390
    m.set_viewport_size({'width':680,'height':840})
    expect(menu).to_be_visible()
    assert m.evaluate('document.documentElement.scrollWidth')==680
    assert not errors,errors
    browser.close()
print('PASS desktop/mobile navigation, keyboard and reduced motion, export, scoped queue URLs, modal focus and role gates')
