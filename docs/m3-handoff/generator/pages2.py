from lib import *
from pages1 import DOC_ICON

SEC_UP = 'Upload flow'
SEC_CHAT = 'JEBAT'

def stepper(cur):
    names = ['Upload', 'Processing', 'Results']
    out = []
    for i, n in enumerate(names, 1):
        if i < cur:
            node = f'<div style="width: 32px; height: 32px; flex: none; border-radius: 16px; background: {P}; display: flex; align-items: center; justify-content: center">{ic("check", 20, OP)}</div>'
            lab = ON_S
        elif i == cur:
            node = f'<div style="width: 32px; height: 32px; flex: none; border-radius: 16px; background: {P}; color: {OP}; display: flex; align-items: center; justify-content: center; {TS}">{i}</div>'
            lab = ON_S
        else:
            node = f'<div style="width: 32px; height: 32px; flex: none; box-sizing: border-box; border-radius: 16px; border: 2px solid {OUT}; color: {ON_SV}; display: flex; align-items: center; justify-content: center; {TS}">{i}</div>'
            lab = ON_SV
        out.append(f'<div style="display: flex; align-items: center; gap: 12px">{node}<div style="{TS} color: {lab}; white-space: nowrap">{n}</div></div>')
        if i < 3:
            col = P if i < cur else OUTV
            out.append(f'<div style="flex: 1 1 40px; min-width: 24px; height: 2px; background: {col}"></div>')
    return f'<div role="list" aria-label="Progress" style="display: flex; align-items: center; gap: 16px; max-width: 760px">{"".join(out)}</div>'

def upload_head(title, sub):
    return (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">{ibtn("back", "Back", 48, ON_SV, "transparent", "Coursefiles.dc.html")}'
            f'<div style="flex: 1 1 280px"><h1 style="margin: 0; {HM}">{title}</h1><div style="{BM} color: {ON_SV}">{sub}</div></div>{sample_tag()}</div>')

def upload1():
    types = ''.join(chip(t, SCHH, ON_S, 'doc') for t in ['XLSX', 'DOCX', 'PDF'])
    drop = (f'<div style="box-sizing: border-box; padding: 48px 24px; border: 2px dashed {OUT}; border-radius: 28px; background: {SCL}; display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center">'
            f'<div style="width: 72px; height: 72px; border-radius: 36px; background: {PC}; display: flex; align-items: center; justify-content: center">{ic("upload", 36, OPC)}</div>'
            f'<div style="{TL}">Drag and drop your Table 4</div><div style="{BM} color: {ON_SV}">or choose files from your computer. You can add several at once.</div>'
            f'{btn("tonal", "Choose files", "upload")}<div style="display: flex; gap: 8px; margin-top: 4px">{types}</div></div>')
    drive = f'<div style="display: flex; flex-direction: column; gap: 8px"><div style="{BM} color: {ON_SV}">Or paste a Google Drive link</div>{text_field("Google Drive link", "https://drive.google.com/file/d/...", icon="open")}</div>'
    valid = outlined_card(
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px"><div style="width: 40px; height: 40px; flex: none; border-radius: 20px; background: {PC}; display: flex; align-items: center; justify-content: center">{ic("table", 24, OPC)}</div>'
        f'<div style="flex: 1 1 200px"><div style="{BL}">MBA1123_Table4.xlsx</div><div style="{BM} color: {ON_SV}">248 KB · XLSX</div></div>{chip("Looks like a Table 4", "#C2F0C9", "#00210C", "ok")}</div>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 12px">{text_field("Course code", "MBA1123", "180px", None, 48, "#FFFFFF")}{text_field("Course name", "Organisational Behaviour", "260px", None, 48, "#FFFFFF")}{text_field("Credit hours", "3", "120px", None, 48, "#FFFFFF")}</div>')
    left = f'<div style="flex: 2 1 520px; min-width: 0; display: flex; flex-direction: column; gap: 20px">{drop}{drive}{valid}</div>'
    def qrow(name, last=False):
        return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 56px; border-top: {"none" if last else "1px solid #E2E2E9"}">{ic("doc", 24, P)}'
                f'<div style="flex: 1; min-width: 0"><div style="{BM}">{name}</div><div style="{BS} color: #1B6B35">Ready</div></div>{ibtn("close", "Remove " + name)}</div>')
    queue = card(f'<div style="{TM}">Queued files (2)</div>{qrow("MBA1123_Table4.xlsx", True)}{qrow("BBA2013_Table4.xlsx")}')
    tier = card(f'<div style="display: flex; align-items: baseline"><div style="flex: 1; {TM}">Generations</div><div style="{BM} color: {ON_SV}">7 of 10 remaining this month</div></div>{bar(70)}'
                f'<div style="{BS} color: {ON_SV}">This batch uses 2. You will have 5 left.</div>')
    go = f'<div style="display: flex; flex-direction: column; gap: 8px">{btn("filled", "Generate 2 coursefiles", "spark", "UploadStep2.dc.html", "height: 48px; border-radius: 24px")}{btn("text", "Cancel", None, "Coursefiles.dc.html")}</div>'
    right = f'<div style="flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 16px">{queue}{tier}{go}</div>'
    body = upload_head('New Coursefile', 'Step 1 of 3. Upload Table 4') + stepper(1) + f'<div style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 24px">{left}{right}</div>'
    write_page('UploadStep1.dc.html', 'Upload step 1', body, 1440, 1120, SEC_UP, active=None, crumb=[('Home', 'Main.dc.html'), ('Coursefiles', 'Coursefiles.dc.html'), ('New Coursefile', None)])

def upload2():
    steps = [('File parsed', 'Table 4 read, 5 CLOs and 8 PLO links found', 'done'), ('Research retrieved', '14 sources collected', 'done'),
             ('Documents generating', 'Generating Lesson Plan (3 of 7)', 'active'), ('Quality validation', 'Waits for all documents', 'todo'), ('Files saved to Drive', 'Waits for validation', 'todo')]
    rows = []
    for i, (t, d, st) in enumerate(steps):
        if st == 'done':
            node = f'<div style="width: 28px; height: 28px; flex: none; border-radius: 14px; background: {P}; display: flex; align-items: center; justify-content: center">{ic("check", 18, OP)}</div>'
        elif st == 'active':
            node = f'<div style="width: 28px; height: 28px; flex: none; box-sizing: border-box; border-radius: 14px; border: 3px solid {P}; background: {PC}"></div>'
        else:
            node = f'<div style="width: 28px; height: 28px; flex: none; box-sizing: border-box; border-radius: 14px; border: 2px solid {OUT}"></div>'
        c = ON_S if st != 'todo' else ON_SV
        rows.append(f'<div style="display: flex; align-items: flex-start; gap: 16px">{node}<div style="flex: 1"><div style="{TM} color: {c}">{t}</div><div style="{BM} color: {ON_SV}">{d}</div></div></div>')
    steps_card = card(f'<div style="display: flex; align-items: center; gap: 12px"><div style="flex: 1"><div style="{TL}">MBA1123, Organisational Behaviour</div><div style="{BM} color: {ON_SV}">File 1 of 2</div></div>{chip("About 1 min left", TC, OTC, "history")}</div>'
                      + ''.join(rows), SCM, 24, 20, 20)
    docs = [('Course Information', 100), ('CLO-PLO Mapping', 100), ('Lesson Plan', 60), ('Teaching Schedule', 0), ('Assessment Plan', 0), ('Assessment Rubric', 0), ('Quality Report', 0)]
    drows = []
    for n, p in docs:
        if p == 100:
            tail = ic('ok', 24, '#1B6B35')
        elif p == 0:
            tail = f'<div style="{BS} color: {ON_SV}">Waiting</div>'
        else:
            tail = f'<div style="{TS}">{p}%</div>'
        drows.append(f'<div style="display: flex; align-items: center; gap: 12px; min-height: 52px">{ic(DOC_ICON[n], 24, P)}<div style="width: 150px; {BM}">{n}</div><div style="flex: 1">{bar(p)}</div><div style="width: 56px; display: flex; justify-content: flex-end">{tail}</div></div>')
    docs_card = outlined_card(f'<div style="{TM}">Documents</div>' + ''.join(drows), 20, 12, 4)
    actions = f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("filled", "Continue in background", None, "Coursefiles.dc.html")}{btn("outlined", "Cancel generation")}{btn("text", "See results", None, "UploadStep3.dc.html")}</div>'
    note = f'<div style="{BM} color: {ON_SV}">You can leave this page. The sidebar shows "2 generating" and a message appears when it is done.</div>'
    body = (upload_head('Generating your coursefile', 'Step 2 of 3. Processing') + stepper(2)
            + f'<div style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 24px"><div style="flex: 1 1 420px; min-width: 0; display: flex; flex-direction: column; gap: 16px">{steps_card}{note}{actions}</div><div style="flex: 1 1 460px; min-width: 0">{docs_card}</div></div>')
    write_page('UploadStep2.dc.html', 'Upload step 2', body, 1440, 1100, SEC_UP, active=None, crumb=[('Home', 'Main.dc.html'), ('Coursefiles', 'Coursefiles.dc.html'), ('New Coursefile', None)])

def upload3():
    deco = (f'<div style="position: absolute; left: 24px; top: 20px; width: 56px; height: 56px; border-radius: 28px; background: {TC}"></div>'
            f'<div style="position: absolute; right: 48px; top: 28px; width: 40px; height: 40px; border-radius: 12px; background: #C2F0C9; transform: rotate(18deg)"></div>'
            f'<div style="position: absolute; left: 22%; bottom: 20px; width: 24px; height: 24px; border-radius: 12px; background: {SC}"></div>'
            f'<div style="position: absolute; right: 24%; bottom: 28px; width: 48px; height: 24px; border-radius: 12px; background: {PC}"></div>')
    hero = (f'<div style="position: relative; overflow: hidden; box-sizing: border-box; padding: 40px 24px; border-radius: 28px; background: {SCM}; display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center">{deco}'
            + ring(94, 128, 3, 36, 400) + f'<h2 style="margin: 8px 0 0; {HM}">Your coursefile is ready</h2><div style="{BL} color: {ON_SV}">BBA2013, Marketing Principles. All 7 documents are at 90 or above.</div>'
            + f'<div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 8px">{btn("filled", "Open coursefile", None, "CoursefileDetail.dc.html")}{btn("tonal", "Download all", "download")}{btn("outlined", "Generate another", "add", "UploadStep1.dc.html")}</div></div>')
    docs = [('Course Information', 96), ('Lesson Plan', 94), ('CLO-PLO Mapping', 92), ('Teaching Schedule', 95), ('Assessment Plan', 91), ('Assessment Rubric', 93), ('Quality Report', 94)]
    cells = ''.join(f'<a href="Editor.dc.html" style="flex: 1 1 260px; display: flex; align-items: center; gap: 12px; box-sizing: border-box; padding: 12px 16px; border-radius: 12px; background: {SCM}; color: {ON_S}">{ic(DOC_ICON[n], 24, P)}<div style="flex: 1; {BM}">{n}</div><div style="{TS} color: #1B6B35">{s}</div>{ic("chev_r", 24, ON_SV)}</a>' for n, s in docs)
    body = upload_head('Done', 'Step 3 of 3. Results') + stepper(3) + hero + section_title('Documents') + f'<div style="display: flex; flex-wrap: wrap; gap: 12px">{cells}<div style="flex: 1 1 260px"></div></div>'
    write_page('UploadStep3.dc.html', 'Upload step 3', body, 1440, 1060, SEC_UP, active=None, crumb=[('Home', 'Main.dc.html'), ('Coursefiles', 'Coursefiles.dc.html'), ('New Coursefile', None)])

# ---------------- Chat ----------------
def jebat_avatar(size=40):
    return f'<div style="position: relative; width: {size}px; height: {size}px; flex: none; border-radius: {size//2}px; background: {TC}; display: flex; align-items: center; justify-content: center">{ic("spark", size//2+4, OTC)}<div style="position: absolute; right: 0; bottom: 0; width: 12px; height: 12px; box-sizing: border-box; border-radius: 6px; background: #1B6B35; border: 2px solid {S}"></div></div>'

def bubble_user(text):
    return f'<div style="align-self: flex-end; max-width: 78%; box-sizing: border-box; padding: 12px 16px; border-radius: 20px 20px 4px 20px; background: {PC}; color: {OPC}; {BL}">{text}</div>'

def bubble_ai(text, extra=''):
    return (f'<div style="align-self: flex-start; max-width: 86%; display: flex; gap: 12px">{jebat_avatar(32)}<div style="display: flex; flex-direction: column; gap: 8px">'
            f'<div style="box-sizing: border-box; padding: 12px 16px; border-radius: 20px 20px 20px 4px; background: {SCM}; {BL}">{text}</div>{extra}</div></div>')

def file_ref(t):
    return f'<a href="Editor.dc.html" style="display: inline-flex; align-items: center; gap: 6px; height: 32px; box-sizing: border-box; padding: 0 12px 0 8px; border: 1px solid {OUT}; border-radius: 8px; color: {ON_SV}; {TS}">{ic("doc", 18, P)}{t}</a>'

def chat_thread():
    refs = f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{file_ref("Lesson Plan, MBA1123")}{file_ref("CLO-PLO Mapping, MBA1123")}</div>'
    docc = (f'<div style="box-sizing: border-box; padding: 12px 16px; border-radius: 12px; border: 1px solid {OUTV}; background: #FFFFFF; display: flex; align-items: center; gap: 12px">'
            f'{ring(90, 48, 4, 14, 500)}<div style="flex: 1; min-width: 0"><div style="{TM}">Assessment Plan</div><div style="{BS} color: {ON_SV}">MBA1123 · 10 pages · new version</div></div>{btn("tonal", "Open", None, "Editor.dc.html")}{ibtn("download", "Download")}</div>')
    return (bubble_user('Can you check if the Lesson Plan for MBA1123 covers all the CLOs?')
            + bubble_ai('I checked the Lesson Plan against the CLO-PLO mapping. CLO1 and CLO3 are covered. CLO2 has no assessment mapped.', refs)
            + bubble_user('Please fix CLO2 and regenerate the Assessment Plan.')
            + bubble_ai('Done. I added a case study assignment (15%) that maps to CLO2 and regenerated the Assessment Plan.', docc))

def chat_input():
    return (f'<div class="field" style="box-sizing: border-box; min-height: 56px; padding: 0 8px 0 8px; display: flex; align-items: center; gap: 4px; border-radius: 28px; background: {SCH}">{ibtn("clip", "Attach file")}'
            f'<input type="text" aria-label="Message JEBAT" placeholder="Message JEBAT" style="flex: 1; min-width: 0; border: none; outline: none; background: transparent; {BL} color: {ON_S}">'
            f'<button aria-label="Send" style="width: 40px; height: 40px; flex: none; border: none; border-radius: 20px; background: {P}; display: flex; align-items: center; justify-content: center; cursor: pointer">{ic("up", 20, OP)}</button></div>')

def tabs(sel):
    names = ['Project Files', 'Generated Documents', 'Conversation History']
    out = ''
    for n in names:
        on = n == sel
        out += (f'<button style="flex: 1; height: 48px; border: none; background: transparent; color: {P if on else ON_SV}; {TS} cursor: pointer; border-bottom: 3px solid {P if on else "transparent"}; box-sizing: border-box">{n}</button>')
    return f'<div role="tablist" style="display: flex; border-bottom: 1px solid {OUTV}">{out}</div>'

def right_generated():
    items = [('Assessment Plan', 'MBA1123 · just now', 90), ('Lesson Plan', 'MBA1123 · today', 88), ('CLO-PLO Mapping', 'MBA1123 · today', 92)]
    rows = ''.join(f'<div style="display: flex; align-items: center; gap: 12px; min-height: 56px">{ring(s, 40, 4, 12, 500)}<div style="flex: 1; min-width: 0"><div style="{BM}">{n}</div><div style="{BS} color: {ON_SV}">{m}</div></div>{ibtn("open", "Preview " + n)}</div>' for n, m, s in items)
    lines = ''.join(f'<div style="height: 8px; border-radius: 4px; background: {SCHH}; width: {w}%"></div>' for w in (92, 100, 84, 96, 70, 100, 88))
    prev = (f'<div style="box-sizing: border-box; padding: 16px; border-radius: 12px; border: 1px solid {OUTV}; background: #FFFFFF; display: flex; flex-direction: column; gap: 10px"><div style="{TS}">Preview: Assessment Plan</div>{lines}'
            f'<div style="height: 8px"></div><div style="height: 8px; border-radius: 4px; background: {SCHH}; width: 60%"></div></div>')
    return f'<div style="padding: 16px; display: flex; flex-direction: column; gap: 8px">{rows}</div><div style="padding: 0 16px 16px">{prev}</div>'

def right_history():
    def conv(t, s, time, pinned=False):
        star = ic('star', 20, P) if pinned else ic('star', 20, OUTV)
        return (f'<div style="display: flex; align-items: flex-start; gap: 8px; min-height: 64px"><div style="flex: 1; min-width: 0"><div style="{BM} font-weight: 500">{t}</div><div style="{BS} color: {ON_SV}">{s}</div></div>'
                f'<div style="{BS} color: {ON_SV}">{time}</div>{star}</div>')
    def group(name, items):
        return f'<div style="{LM} color: {ON_SV}; padding-top: 8px">{name}</div>' + ''.join(items)
    return (f'<div style="padding: 16px; display: flex; flex-direction: column; gap: 8px">{search_field("Search conversations", "Search conversations", "none", "100%", 48)}'
            + group('Pinned', [conv('CLO coverage review', 'CLO2 has no assessment mapped...', 'Today', True)])
            + group('MBA1123', [conv('Assessment Plan fix', 'Added a case study assignment...', 'Today'), conv('Lesson Plan questions', 'Which week covers teamwork...', '5 Dec')])
            + group('DBA1033', [conv('Why is the score 62?', 'Three findings need attention...', '4 Dec')]) + '</div>')

def chat(fname, title, tab):
    header = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">{jebat_avatar(48)}<div style="flex: 1 1 280px"><div style="{TM}">JEBAT</div>'
              f'<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px">{chip("curriculum analysis", SCHH, ON_S)}{chip("document generation", SCHH, ON_S)}</div></div>'
              f'{chip("MBA1123", PC, OPC, "folder")}{btn("outlined", "Model: Standard", None)}{ibtn("full", "Exit full page mode")}</div>')
    left = (f'<div style="flex: 3 1 480px; min-width: 0; box-sizing: border-box; padding: 20px; display: flex; flex-direction: column; gap: 16px; justify-content: space-between">'
            f'<div style="display: flex; flex-direction: column; gap: 16px">{chat_thread()}</div>{chat_input()}</div>')
    rightc = right_generated() if tab == 'Generated Documents' else right_history()
    right = f'<div style="flex: 2 1 340px; min-width: 0; border-left: 1px solid {OUTV}; background: #FFFFFF">{tabs(tab)}{rightc}</div>'
    box = f'<div style="display: flex; flex-wrap: wrap; border: 1px solid {OUTV}; border-radius: 16px; overflow: hidden; min-height: 760px; background: {S}">{left}{right}</div>'
    write_page(fname, title, header + box, 1440, 1160, SEC_CHAT, active='JEBAT', crumb=[('Home', 'Main.dc.html'), ('JEBAT', None)])

def panel():
    agents = f'<div style="display: flex; gap: 8px">{filter_chip("JEBAT", True)}{filter_chip("Curriculum")}{filter_chip("Writer")}</div>'
    head = (f'<div style="display: flex; align-items: center; gap: 8px; padding: 12px 8px 12px 16px">{jebat_avatar(40)}<div style="flex: 1"><div style="{TM}">JEBAT</div><div style="{BS} color: {ON_SV}">curriculum analysis, document generation</div></div>'
            f'{ibtn("full", "Expand to full page", 40, ON_SV, "transparent", "Chat.dc.html")}{ibtn("minimize", "Minimise")}</div>')
    ctx = f'<div style="padding: 0 16px 8px; display: flex; flex-direction: column; gap: 8px">{agents}{chip("Context: MBA1123 coursefile", PC, OPC, "folder")}</div>'
    thread = (f'<div style="padding: 8px 16px; display: flex; flex-direction: column; gap: 12px; flex: 1">{bubble_user("Which documents are under 90?")}'
              f'{bubble_ai("In MBA1123, the Lesson Plan (88) and the Quality Report (56) are under 90. Want me to fix them?")}</div>')
    pnl = (f'<div style="margin: 20px; width: 420px; min-height: 640px; box-sizing: border-box; display: flex; flex-direction: column; border-radius: 28px; background: {SCL}; box-shadow: 0 4px 8px 3px rgba(0,0,0,0.15), 0 1px 3px rgba(0,0,0,0.3)">'
           f'{head}{ctx}{thread}<div style="padding: 8px 16px 16px">{chat_input()}</div></div>')
    write_page('ChatPanel.dc.html', 'JEBAT floating panel', pnl, 460, 700, SEC_CHAT, shell=False)

def build():
    upload1(); upload2(); upload3()
    chat('Chat.dc.html', 'JEBAT full page', 'Generated Documents')
    chat('ChatHistory.dc.html', 'JEBAT conversation history', 'Conversation History')
    panel()
