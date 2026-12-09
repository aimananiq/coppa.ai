from lib import *

SEC = 'Settings'

GROUPS = [('Overview', [('Overview', 'SettingsOverview.dc.html', None)]),
          ('Workspace', [('Members', 'SettingsMembers.dc.html', None), ('Subscription', 'SettingsSubscription.dc.html', None)]),
          ('Academic', [('Rulesets', 'SettingsRulesets.dc.html', None), ('Templates', 'SettingsTemplates.dc.html', None), ('Knowledge Base', 'SettingsKnowledge.dc.html', None)]),
          ('AI & Models', [('AI Configuration', 'SettingsAI.dc.html', None)]),
          ('Integrations', [('WhatsApp', 'SettingsWhatsApp.dc.html', '#1B6B35'), ('Google Drive', 'SettingsDrive.dc.html', '#8A6500')]),
          ('Security & Audit', [('Audit Log', 'SettingsAudit.dc.html', None), ('Security', 'SettingsSecurity.dc.html', None)])]

def snav(active):
    out = [f'<nav aria-label="Settings" style="flex: 0 0 224px; display: flex; flex-direction: column; gap: 2px">']
    for g, items in GROUPS:
        if g != 'Overview':
            out.append(f'<div style="padding: 16px 16px 4px; {LM} color: {ON_SV}">{g}</div>')
        for name, href, d in items:
            tail = dot(d, 10) if d else ''
            if name == active:
                out.append(f'<a href="{href}" aria-current="page" style="display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 16px; border-radius: 24px; background: {SC}; color: {OSC}; {TS}"><span style="flex: 1">{name}</span>{tail}</a>')
            else:
                out.append(f'<a href="{href}" style="display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 16px; border-radius: 24px; color: {ON_SV}; {TS}"><span style="flex: 1">{name}</span>{tail}</a>')
    out.append('</nav>')
    return ''.join(out)

def spage(fname, title, active, content, h=1040):
    body = (f'<div style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 32px">{snav(active)}'
            f'<div style="flex: 1 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 20px">{content}</div></div>')
    write_page(fname, 'Settings: ' + title, body, 1440, h, SEC, active='Settings', crumb=[('Home', 'Main.dc.html'), ('Settings', 'SettingsOverview.dc.html'), (title, None)])

def select_btn(text):
    return f'<button style="height: 40px; box-sizing: border-box; padding: 0 12px 0 16px; display: inline-flex; align-items: center; gap: 4px; border: 1px solid {OUT}; border-radius: 8px; background: transparent; color: {ON_S}; cursor: pointer; {TS}">{text}{ic("expand_more", 20, ON_SV)}</button>'

def overview():
    health = card(f'<div style="{TM}">Integration health</div>'
                  f'<div style="display: flex; align-items: center; gap: 12px; min-height: 56px">{ic("chat", 24, P)}<div style="flex: 1"><div style="{BL}">WhatsApp</div><div style="{BM} color: {ON_SV}">Session healthy, last message 4 minutes ago</div></div>{status_chip("Connected")}</div>'
                  f'<div style="display: flex; align-items: center; gap: 12px; min-height: 56px; border-top: 1px solid {OUTV}">{ic("cloud", 24, P)}<div style="flex: 1"><div style="{BL}">Google Drive</div><div style="{BM} color: {ON_SV}">Sign-in expires in 2 days</div></div>{status_chip("Needs attention")}{btn("tonal", "Fix", None, "SettingsDrive.dc.html")}</div>', SCM, 20, 16, 4)
    def tile(icon, t, d, href):
        return (f'<a href="{href}" style="flex: 1 1 240px; box-sizing: border-box; padding: 16px; border-radius: 12px; border: 1px solid {OUTV}; background: #FFFFFF; color: {ON_S}; display: flex; flex-direction: column; gap: 8px">{ic(icon, 28, P)}<div style="{TM}">{t}</div><div style="{BM} color: {ON_SV}">{d}</div></a>')
    tiles = (tile('group', 'Members', '5 people, 1 invite pending', 'SettingsMembers.dc.html') + tile('card', 'Subscription', 'Starter plan, 3 of 10 generations used', 'SettingsSubscription.dc.html')
             + tile('shield', 'Rulesets', '3 rulesets in use', 'SettingsRulesets.dc.html') + tile('chip', 'AI Configuration', '3 models configured', 'SettingsAI.dc.html'))
    spage('SettingsOverview.dc.html', 'Overview', 'Overview', page_head('Settings', 'Innovative University College', sample_tag()) + health + f'<div style="display: flex; flex-wrap: wrap; gap: 16px">{tiles}</div>', 900)

def members():
    ppl = [('Eman', 'eman@example.edu', 'Owner', 'Active now', True), ('Dr. Ahmad', 'ahmad@example.edu', 'Reviewer', 'Active today', False),
           ('Siti Nur', 'siti@example.edu', 'Editor', 'Active yesterday', False), ('Prof. Lim', 'lim@example.edu', 'Reviewer', 'Active 3 days ago', False),
           ('Farid', 'farid@example.edu', 'Viewer', 'Invite pending', False)]
    rows = []
    for i, (n, e, r, a, me) in enumerate(ppl):
        role = chip('Owner', PC, OPC) if me else select_btn(r)
        pend = chip('Invite pending', '#FFDFA0', '#261A00', 'info') if a == 'Invite pending' else f'<div style="{BM} color: {ON_SV}; width: 140px">{a}</div>'
        rows.append(f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 16px; min-height: 80px; padding: 8px 16px; border-top: {"none" if i == 0 else "1px solid #E2E2E9"}">{avatar(n[0])}'
                    f'<div style="flex: 1 1 200px; min-width: 0"><div style="{BL}">{n}{" (you)" if me else ""}</div><div style="{BM} color: {ON_SV}">{e}</div></div>{role}{pend}{ibtn("more", "More actions")}</div>')
    lst = f'<div style="border: 1px solid {OUTV}; border-radius: 12px; overflow: hidden; background: #FFFFFF">{"".join(rows)}</div>'
    spage('SettingsMembers.dc.html', 'Members', 'Members', page_head('Members', '5 people in your workspace', btn('filled', 'Invite member', 'add')) + lst, 960)

def subscription():
    def plan(name, gens, price, cur):
        bd = f'2px solid {P}' if cur else f'1px solid {OUTV}'
        pad = 22 if cur else 23
        tag = chip('Current plan', PC, OPC, 'ok') if cur else '<div style="height: 28px"></div>'
        act = btn('outlined', 'Current plan') if cur else btn('tonal', 'Choose ' + name)
        feats = ''.join(f'<div style="display: flex; gap: 8px; {BM}">{ic("check", 20, P)}{f}</div>' for f in gens)
        return (f'<div style="flex: 1 1 240px; box-sizing: border-box; padding: {pad}px; border: {bd}; border-radius: 16px; background: #FFFFFF; display: flex; flex-direction: column; gap: 12px">{tag}<div style="{TL}">{name}</div>'
                f'<div style="{HM}">{price}</div>{feats}<div style="flex: 1"></div>{act}</div>')
    plans = (plan('Starter', ['10 generations a month', 'Up to 5 members', 'Google Drive export'], '[YOUR PRICE]', True)
             + plan('Standard', ['50 generations a month', 'Up to 25 members', 'Priority processing'], '[YOUR PRICE]', False)
             + plan('Institution', ['Custom volume', 'Unlimited members', 'Custom rulesets'], '[YOUR PRICE]', False))
    usage = card(f'<div style="{TM}">Usage this month</div>'
                 f'<div style="display: flex; flex-wrap: wrap; gap: 24px">'
                 + ''.join(f'<div style="flex: 1 1 200px; display: flex; flex-direction: column; gap: 6px"><div style="display: flex; justify-content: space-between; {BM}"><span>{a}</span><span style="color: {ON_SV}">{b}</span></div>{bar(p)}</div>' for a, b, p in
                           [('Generations', '3 of 10', 30), ('Members', '5 of 5', 100), ('Drive storage', '6.2 of 15 GB', 41)]) + '</div>', SCM, 20, 16, 16)
    bill = card(f'<div style="{TM}">Billing history</div><div style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 24px 0; text-align: center">{ic("card", 40, OUT)}<div style="{TM}">No invoices yet</div><div style="{BM} color: {ON_SV}">Invoices appear here after you move to a paid plan.</div></div>', '#FFFFFF', 20, 16, 8, f'border: 1px solid {OUTV};')
    spage('SettingsSubscription.dc.html', 'Subscription', 'Subscription', page_head('Subscription', 'Starter plan') + f'<div style="display: flex; flex-wrap: wrap; gap: 16px">{plans}</div>' + usage + bill, 1260)

def rulesets():
    def rs(name, ver, src, n, expanded=False):
        head = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">{ic("shield", 28, P)}<div style="flex: 1 1 280px"><div style="{TM}">{name}</div><div style="{BM} color: {ON_SV}">Source: {src}</div></div>'
                f'{chip(ver, SCHH, ON_S)}{chip(str(n) + " rules", SC, OSC)}{ic("expand_less" if expanded else "expand_more", 24, ON_SV)}</div>')
        prev = ''
        if expanded:
            rr = ''.join(f'<div style="display: flex; gap: 12px; padding: 10px 0; border-top: 1px solid {OUTV}">{ic("ok", 20, "#1B6B35")}<div style="flex: 1; {BM}"><b>{i}</b> {t}</div></div>' for i, t in
                         [('R-01', 'Each course states its learning outcomes using action verbs.'), ('R-02', 'Every learning outcome maps to at least one assessment.'), ('R-03', 'Assessment weights add up to 100%.'), ('R-04', 'Contact hours match the credit hours declared.')])
            prev = f'<div style="padding: 4px 0 0">{rr}<div style="padding-top: 8px">{btn("text", "View all rules", "open")}</div></div>'
        return f'<div style="box-sizing: border-box; padding: 16px; border: 1px solid {OUTV}; border-radius: 12px; background: #FFFFFF; display: flex; flex-direction: column; gap: 8px">{head}{prev}</div>'
    body = (page_head('Rulesets', 'Rules that JEBAT checks every generated document against', btn('filled', 'Add ruleset', 'add'))
            + rs('MQA COPPA', 'v2.1', 'Programme accreditation code of practice', 128, True) + rs('IUC assessment policy', 'v1.4', 'Institution policy', 36) + rs('Business programme standards', 'v1.0', 'Faculty guideline', 22))
    spage('SettingsRulesets.dc.html', 'Rulesets', 'Rulesets', body, 1060)

def templates():
    def thumb():
        ls = ''.join(f'<div style="height: 6px; border-radius: 3px; background: {SCHH}; width: {w}%"></div>' for w in (100, 86, 94, 70))
        return (f'<div style="height: 180px; box-sizing: border-box; padding: 16px 24px; border-radius: 8px; background: #FFFFFF; border: 1px solid {OUTV}; display: flex; flex-direction: column; gap: 8px"><div style="height: 12px; width: 50%; border-radius: 3px; background: {OUTV}"></div>{ls}'
                f'<div style="height: 28px; border-radius: 4px; background: {SCM}"></div>{ls}</div>')
    def tpl(n, d):
        df = chip('Default', PC, OPC, 'check') if d else ''
        return (f'<div style="flex: 1 1 240px; box-sizing: border-box; padding: 12px; border-radius: 12px; background: {SCM}; display: flex; flex-direction: column; gap: 12px">{thumb()}'
                f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 4px"><div style="flex: 1; {TM}">{n}</div>{df}</div><div style="display: flex; gap: 4px">{btn("tonal", "Edit", "edit")}{btn("text", "Replace file")}</div></div>')
    grid = ''.join(tpl(n, d) for n, d in [('Course Information', True), ('Lesson Plan', True), ('Assessment Plan', True), ('Quality Report', False)])
    spage('SettingsTemplates.dc.html', 'Templates', 'Templates', page_head('Templates', 'DOCX layouts used when documents are generated', btn('filled', 'Upload template', 'upload')) + f'<div style="display: flex; flex-wrap: wrap; gap: 16px">{grid}</div>', 1060)

def knowledge():
    qa = [('How should learning outcomes be written?', 'Start each outcome with an action verb and keep one outcome in each statement. JEBAT flags outcomes that mix several actions.', True),
          ('Which assessment types does the plan support?', None, False), ('How are quality scores calculated?', None, False), ('Can I add my own policy documents?', None, False), ('What happens when a ruleset changes?', None, False)]
    rows = []
    for i, (q, a, op) in enumerate(qa):
        ans = f'<div style="padding: 0 0 16px 0; {BM} color: {ON_SV}">{a}</div>' if op else ''
        rows.append(f'<div style="padding: 0 16px; border-top: {"none" if i == 0 else "1px solid #E2E2E9"}"><div style="display: flex; align-items: center; gap: 12px; min-height: 56px"><div style="flex: 1; {BL}">{q}</div>{ic("expand_less" if op else "expand_more", 24, ON_SV)}</div>{ans}</div>')
    tools = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">{search_field("Search questions", "Search questions", "1 1 320px", "560px", 48)}<div style="flex: 1"></div>{btn("tonal", "Bulk import", "upload")}{btn("filled", "Add Q&A", "add")}</div>'
    spage('SettingsKnowledge.dc.html', 'Knowledge Base', 'Knowledge Base', page_head('Knowledge Base', '5 questions JEBAT can answer from your own guidance') + tools + f'<div style="border: 1px solid {OUTV}; border-radius: 12px; overflow: hidden; background: #FFFFFF">{"".join(rows)}</div>', 900)

def ai():
    def spark(pts):
        pl = ' '.join(f'{i * 20},{40 - p}' for i, p in enumerate(pts))
        return f'<svg width="100%" height="48" viewBox="0 0 160 48" preserveAspectRatio="none" role="img" aria-label="Usage trend"><polyline points="{pl}" fill="none" stroke="{P}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    def model(n, role, caps, pts, d=False):
        cc = ''.join(chip(c, SCHH, ON_S) for c in caps)
        df = chip('In use', '#C2F0C9', '#00210C', 'ok') if d else ''
        return (f'<div style="flex: 1 1 280px; box-sizing: border-box; padding: 16px; border-radius: 12px; background: {SCM}; display: flex; flex-direction: column; gap: 12px"><div style="display: flex; align-items: center; gap: 8px">{ic("chip", 28, P)}<div style="flex: 1"><div style="{TM}">{n}</div><div style="{BM} color: {ON_SV}">{role}</div></div>{df}</div>'
                f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{cc}</div><div style="{BS} color: {ON_SV}">Usage, last 7 days</div>{spark(pts)}<div style="display: flex; gap: 4px">{btn("tonal", "Test prompt", "send")}{btn("text", "Configure")}</div></div>')
    cards = (model('Drafting model', 'Writes first drafts of documents', ['long context', 'structured output'], [8, 14, 12, 22, 18, 26, 30], True)
             + model('Review model', 'Checks drafts against rulesets', ['reasoning', 'citations'], [5, 9, 7, 12, 10, 14, 13], True)
             + model('Embedding model', 'Searches your knowledge base', ['retrieval'], [10, 11, 12, 11, 13, 12, 14]))
    form = card(f'<div style="{TM}">Defaults</div><div style="display: flex; flex-wrap: wrap; gap: 16px">{text_field("Response language", "English", "260px", "expand_more", 56, SCM)}{text_field("Temperature", "0.3", "160px", None, 56, SCM)}{text_field("Max tokens", "8,000", "160px", None, 56, SCM)}</div>', SCM, 20, 16, 16)
    spage('SettingsAI.dc.html', 'AI Configuration', 'AI Configuration', page_head('AI Configuration', '3 models configured', sample_tag()) + f'<div style="display: flex; flex-wrap: wrap; gap: 16px">{cards}</div>' + form, 1200)

def whatsapp():
    import random
    random.seed(7)
    cells = ''
    for r in range(15):
        for c in range(15):
            fin = (r < 5 and c < 5) or (r < 5 and c > 9) or (r > 9 and c < 5)
            if fin:
                edge = r in (0, 4, 10, 14) or c in (0, 4, 10, 14)
                on = edge or (r in (2, 12) and (c in (2, 12) or True)) and False
                on = on or (r in (1, 2, 3, 11, 12, 13) and c in (1, 2, 3, 11, 12, 13))
                on = on or edge
            else:
                on = random.random() > 0.55
            if on:
                cells += f'<rect x="{c * 8}" y="{r * 8}" width="8" height="8"/>'
    qr = f'<svg width="160" height="160" viewBox="0 0 120 120" role="img" aria-label="Sample pairing code" fill="{ON_S}">{cells}</svg>'
    status = card(f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">{ic("chat", 28, P)}<div style="flex: 1 1 240px"><div style="{TM}">WhatsApp</div><div style="{BM} color: {ON_SV}">+60 1X XXX XXXX</div></div>{status_chip("Connected")}</div>'
                  f'<div style="display: flex; flex-wrap: wrap; gap: 24px; padding-top: 4px">'
                  + ''.join(f'<div style="flex: 1 1 160px"><div style="{BS} color: {ON_SV}">{a}</div><div style="{TS}">{b}</div></div>' for a, b in [('Session health', 'Healthy'), ('Last message', '4 minutes ago'), ('Messages today', '37')])
                  + f'</div><div style="display: flex; gap: 8px">{btn("outlined", "Re-pair device", "refresh")}{btn("danger", "Disconnect")}</div>', SCM, 20, 16, 16)
    pair = card(f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 24px"><div style="box-sizing: border-box; padding: 12px; border-radius: 12px; background: #FFFFFF; border: 1px solid {OUTV}">{qr}</div>'
                f'<div style="flex: 1 1 240px; display: flex; flex-direction: column; gap: 8px"><div style="{TM}">Pair a new device</div><div style="{BM} color: {ON_SV}">Open WhatsApp, go to Linked devices, then scan this code. The code refreshes every 60 seconds.</div></div></div>', '#FFFFFF', 20, 16, 12, f'border: 1px solid {OUTV};')
    tog = card(f'<div style="display: flex; align-items: center; gap: 16px"><div style="flex: 1"><div style="{BL}">Notify members when a coursefile is ready</div><div style="{BM} color: {ON_SV}">Sends a short message to the owner.</div></div>{switch(True)}</div>', SCM, 16, 12, 8)
    spage('SettingsWhatsApp.dc.html', 'WhatsApp', 'WhatsApp', page_head('WhatsApp', 'Message notifications and replies') + status + pair + tog, 1000)

def drive():
    acc = card(f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">{ic("cloud", 28, P)}<div style="flex: 1 1 240px"><div style="{TM}">Google Drive</div><div style="{BM} color: {ON_SV}">name@example.edu</div></div>{status_chip("Needs attention")}</div>'
               f'<div style="box-sizing: border-box; padding: 12px 16px; border-radius: 8px; background: #FFDFA0; color: #261A00; display: flex; align-items: center; gap: 12px; {BM}">{ic("warn", 24, "#261A00")}Sign-in expires in 2 days. Reconnect to keep saving files to Drive.</div>'
               f'<div style="display: flex; flex-direction: column; gap: 6px"><div style="display: flex; justify-content: space-between; {BM}"><span>Storage</span><span style="color: {ON_SV}">6.2 of 15 GB</span></div>{bar(41)}</div>'
               f'<div style="{BM} color: {ON_SV}">Files are saved to coursefile.ai / Coursefiles</div><div style="display: flex; gap: 8px">{btn("filled", "Reconnect", "refresh")}{btn("danger", "Disconnect")}</div>', SCM, 20, 16, 16)
    spage('SettingsDrive.dc.html', 'Google Drive', 'Google Drive', page_head('Google Drive', 'Where generated files are saved') + acc, 800)

def audit():
    filt = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{text_field("Date range", "1 Dec to 9 Dec 2026", "260px", "calendar", 48)}{filter_chip("Actor", icon_after=True)}{filter_chip("Action", icon_after=True)}<div style="flex: 1"></div>{btn("outlined", "Export", "download")}</div>'
    ev = [('E', 'Eman', 'generated coursefile MBA1123', 'spark', 'Today, 09:12'), ('A', 'Dr. Ahmad', 'reviewed Lesson Plan (MBA1123)', 'ok', 'Today, 08:40'),
          ('E', 'Eman', 'connected Google Drive', 'cloud', 'Yesterday, 16:05'), ('S', 'Siti Nur', 'edited Assessment Plan (DBA1033)', 'edit', 'Yesterday, 11:30'),
          ('E', 'Eman', 'invited Farid as Viewer', 'person', '7 Dec, 14:20'), ('L', 'Prof. Lim', 'downloaded CLO-PLO Mapping (MBA1213)', 'download', '6 Dec, 10:02'),
          ('E', 'Eman', 'changed ruleset MQA COPPA to v2.1', 'shield', '5 Dec, 09:48')]
    rows = ''.join(f'<div style="display: flex; align-items: center; gap: 16px; min-height: 64px; padding: 0 16px; border-top: {"none" if i == 0 else "1px solid #E2E2E9"}">{avatar(a, 40)}<div style="flex: 1; min-width: 0; {BL}"><b>{n}</b> {t}</div>{ic(ico, 24, ON_SV)}<div style="width: 140px; text-align: right; {BM} color: {ON_SV}">{tm}</div></div>' for i, (a, n, t, ico, tm) in enumerate(ev))
    spage('SettingsAudit.dc.html', 'Audit Log', 'Audit Log', page_head('Audit Log', 'Who did what, and when') + filt + f'<div style="border: 1px solid {OUTV}; border-radius: 12px; overflow: hidden; background: #FFFFFF">{rows}</div>', 1000)

def security():
    tfa = card(f'<div style="display: flex; align-items: center; gap: 16px"><div style="flex: 1"><div style="{TM}">Two-factor authentication</div><div style="{BM} color: {ON_SV}">Ask for a code from an authenticator app when signing in.</div></div>{switch(True)}</div>', SCM, 20, 16, 8)
    def sess(dev, loc, tm, cur):
        tag = chip('This device', '#C2F0C9', '#00210C', 'ok') if cur else btn('text', 'Sign out')
        return f'<div style="display: flex; align-items: center; gap: 16px; min-height: 64px; padding: 0 16px; border-top: 1px solid #E2E2E9">{ic("lock", 24, ON_SV)}<div style="flex: 1"><div style="{BL}">{dev}</div><div style="{BM} color: {ON_SV}">{loc} · {tm}</div></div>{tag}</div>'
    ss = (f'<div style="border: 1px solid {OUTV}; border-radius: 12px; overflow: hidden; background: #FFFFFF"><div style="padding: 16px; {TM}">Active sessions</div>'
          + sess('Chrome on Windows', 'Kuala Lumpur', 'Active now', True) + sess('Safari on iPhone', 'Kuala Lumpur', '2 hours ago', False) + '</div>')
    pw = card(f'<div style="display: flex; align-items: center; gap: 16px"><div style="flex: 1"><div style="{TM}">Password</div><div style="{BM} color: {ON_SV}">Last changed 3 months ago</div></div>{btn("outlined", "Change password")}</div>', SCM, 20, 16, 8)
    spage('SettingsSecurity.dc.html', 'Security', 'Security', page_head('Security') + tfa + ss + pw, 900)

def build():
    overview(); members(); subscription(); rulesets(); templates(); knowledge(); ai(); whatsapp(); drive(); audit(); security()
