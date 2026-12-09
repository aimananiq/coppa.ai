from lib import *

COURSES = [
    ('MBA1123', 'Organisational Behaviour', 86, 5, 'Updated 2 hours ago'),
    ('BBA2013', 'Marketing Principles', 94, 7, 'Updated yesterday'),
    ('DBA1033', 'Business Statistics', 62, 2, 'Updated 3 days ago'),
    ('MBA1213', 'Financial Management', 91, 6, 'Updated last week'),
    ('BBA3023', 'Strategic Management', 0, 3, 'Generating'),
    ('MBA2033', 'Research Methods', 88, 5, 'Updated 2 weeks ago'),
]

DOC_ICON = {'Course Information': 'table', 'Lesson Plan': 'books', 'Assessment Plan': 'doc', 'CLO-PLO Mapping': 'chart',
            'Teaching Schedule': 'calendar', 'Assessment Rubric': 'doc', 'Quality Report': 'shield'}

def cf_card(code, name, score, done, upd):
    if upd == 'Generating':
        top = (f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px"><div><div style="{TM} font-weight: 700">{code}</div><div style="{BM} color: {ON_SV}">{name}</div></div>'
               f'{chip("Generating", TC, OTC, "refresh")}</div>' + ring(43, 72, 3.5, 16, 500, P, 'Generating, 3 of 7 documents', '3/7'))
        mid = (f'<div style="display: flex; flex-direction: column; gap: 6px"><div style="{LM} color: {ON_SV}">Generating Lesson Plan (3 of 7)</div>{bar(43)}</div>')
        foot = f'<div style="{BS} color: {ON_SV}">About 1 minute left</div>'
        acts = f'<div style="display: flex; gap: 4px">{btn("tonal", "View progress", href="UploadStep2.dc.html")}</div>'
        border = SCM
    else:
        b = band(score)
        top = (f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px"><div><div style="{TM} font-weight: 700">{code}</div><div style="{BM} color: {ON_SV}">{name}</div></div>'
               f'{chip(b["label"], b["bg"], b["fg"], b["icon"])}</div>' + ring(score))
        mid = (f'<div style="display: flex; flex-direction: column; gap: 6px"><div style="{LM} color: {ON_SV}">{done} of 7 documents at 90+</div>{bar(round(done / 7 * 100))}</div>')
        foot = f'<div style="{BS} color: {ON_SV}">{upd}</div>'
        acts = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px">{btn("tonal", "View", href="CoursefileDetail.dc.html")}{btn("text", "Re-generate")}{btn("text", "Share")}</div>'
        border = '#BA1A1A' if score < 70 else SCM
    return (f'<div style="flex: 1 1 320px; min-width: 0; box-sizing: border-box; padding: 15px; border: 1px solid {border}; border-radius: 12px; background: {SCM}; display: flex; flex-direction: column; gap: 12px">'
            f'<div style="display: flex; align-items: flex-start; gap: 12px">{top}</div>{mid}{foot}{acts}</div>')

# ---------------- Coursefiles ----------------
def coursefiles():
    toolbar = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{filter_chip("All", True)}{filter_chip("Excellent")}{filter_chip("Good")}{filter_chip("Needs attention")}{filter_chip("Generating")}'
               f'<div style="flex: 1"></div>{btn("outlined", "Sort: Last updated", "sort")}</div>')
    cards = ''.join(cf_card(*c) for c in COURSES)
    body = (page_head('Coursefiles', '6 coursefiles across 3 programmes', sample_tag())
            + toolbar + f'<div style="display: flex; flex-wrap: wrap; gap: 16px">{cards}</div>')
    write_page('Coursefiles.dc.html', 'Coursefiles', body, 1440, 1040, 'Coursefiles and documents', active='Coursefiles',
               crumb=[('Home', 'Main.dc.html'), ('Coursefiles', None)])

# ---------------- Coursefile detail ----------------
DOCS7 = [('Course Information', 95, 6, 'Completed'), ('Lesson Plan', 88, 14, 'Needs review'), ('CLO-PLO Mapping', 92, 5, 'Completed'),
         ('Teaching Schedule', 91, 8, 'Completed'), ('Assessment Plan', 90, 10, 'Completed'), ('Assessment Rubric', 90, 4, 'Completed'),
         ('Quality Report', 56, 3, 'Needs review')]

def doc_card(name, score, pages):
    b = band(score)
    return (f'<div style="flex: 1 1 400px; min-width: 0; box-sizing: border-box; padding: 16px 16px 16px 12px; border-radius: 12px; background: {SCM}; border-left: 4px solid {b["color"]}; display: flex; flex-direction: column; gap: 12px">'
            f'<div style="display: flex; align-items: center; gap: 12px"><div style="width: 40px; height: 40px; flex: none; border-radius: 20px; background: {PC}; display: flex; align-items: center; justify-content: center">{ic(DOC_ICON[name], 24, OPC)}</div>'
            f'<div style="flex: 1; min-width: 0"><div style="{TM}">{name}</div><div style="{BS} color: {ON_SV}">{pages} pages</div></div>{chip(b["label"], b["bg"], b["fg"], b["icon"])}</div>'
            f'<div style="display: flex; align-items: center; gap: 12px"><div style="flex: 1">{bar(score, b["color"], OUTV, 6)}</div><div style="width: 28px; text-align: right; {TS} color: {b["color"]}">{score}</div></div>'
            f'<div style="display: flex; align-items: center; gap: 4px">{btn("tonal", "Open", href="Editor.dc.html")}{btn("text", "DOCX", "download")}{btn("text", "PDF", "download")}<div style="flex: 1"></div>{ibtn("refresh", "Re-generate " + name)}</div></div>')

def detail():
    meta = ''.join(f'<div style="display: flex; align-items: center; gap: 6px; {BM} color: {ON_SV}">{ic(i, 18, ON_SV)}{t}</div>' for i, t in
                   [('calendar', 'Generated 9 Dec 2026'), ('chip', '48,210 tokens'), ('card', 'Cost $0.42'), ('history', '3 min 12 s')])
    header = (f'<div style="box-sizing: border-box; padding: 24px; border-radius: 28px; background: {SCM}; display: flex; flex-wrap: wrap; align-items: center; gap: 24px">'
              + ring(86, 128, 3, 36, 400)
              + f'<div style="flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 12px"><div><h1 style="margin: 0; {HM}">MBA1123</h1><div style="{BL} color: {ON_SV}">Organisational Behaviour</div></div>'
              + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{status_chip("Completed")}{chip("Good, can improve", "#FFDFA0", "#261A00", "info")}</div>'
              + f'<div style="display: flex; flex-wrap: wrap; gap: 8px 20px">{meta}</div></div>'
              + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("filled", "Download All", "download")}{btn("tonal", "View in Drive", "open")}{btn("outlined", "Re-generate All", "refresh")}</div></div>')
    grid = ''.join(doc_card(*d[:3]) for d in DOCS7)
    body = (header + section_title('Documents', f'<div style="{BM} color: {ON_SV}">5 of 7 at 90+</div>')
            + f'<div style="display: flex; flex-wrap: wrap; gap: 16px">{grid}<div style="flex: 1 1 400px"></div></div>')
    write_page('CoursefileDetail.dc.html', 'MBA1123 coursefile', body, 1440, 1380, 'Coursefiles and documents', active='Coursefiles',
               crumb=[('Home', 'Main.dc.html'), ('Coursefiles', 'Coursefiles.dc.html'), ('MBA1123', None)])

# ---------------- Documents ----------------
DOCROWS = [('Lesson Plan', 'MBA1123', 'Needs review', 88, 'Today, 09:12', True), ('Assessment Plan', 'DBA1033', 'Needs review', 64, 'Yesterday', True),
           ('Course Information', 'BBA2013', 'Completed', 96, '5 Dec', False), ('CLO-PLO Mapping', 'MBA1213', 'Completed', 92, '3 Dec', False),
           ('Teaching Schedule', 'MBA1213', 'Completed', 91, '3 Dec', False), ('Assessment Rubric', 'BBA2013', 'Completed', 90, '1 Dec', False),
           ('Quality Report', 'MBA1123', 'Processing', 0, 'Just now', False), ('Course Information', 'MBA2033', 'Failed', 0, '28 Nov', False)]

def doc_row(name, course, status, score, upd, sel, first):
    chk = ic('box_on', 24, P) if sel else ic('box_off', 24, ON_SV)
    bg = SC if sel else '#FFFFFF'
    if score:
        b = band(score)
        sc = f'<div style="width: 120px; display: flex; align-items: center; gap: 8px"><div style="flex: 1">{bar(score, b["color"], OUTV, 6)}</div><div style="width: 24px; text-align: right; {TS}">{score}</div></div>'
    else:
        sc = '<div style="width: 120px"></div>'
    return (f'<div style="min-height: 72px; box-sizing: border-box; padding: 8px 16px 8px 8px; display: flex; align-items: center; gap: 12px; background: {bg}; border-top: {"none" if first else "1px solid #E2E2E9"}">'
            f'<button aria-label="Select {name}" style="width: 40px; height: 40px; flex: none; border: none; border-radius: 20px; background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer">{chk}</button>'
            f'<div style="width: 40px; height: 40px; flex: none; border-radius: 20px; background: {PC}; display: flex; align-items: center; justify-content: center">{ic(DOC_ICON[name], 24, OPC)}</div>'
            f'<div style="flex: 1; min-width: 0"><div style="{BL}">{name}</div><div style="{BM} color: {ON_SV}">{course} · {upd}</div></div>'
            f'{status_chip(status)}{sc}{ibtn("more", "More actions")}</div>')

def documents_body(selected_bar=True):
    ctx = (f'<div style="height: 64px; box-sizing: border-box; padding: 0 16px 0 8px; display: flex; align-items: center; gap: 8px; border-radius: 16px; background: {SC}; color: {OSC}">'
           f'{ibtn("close", "Clear selection", 48, OSC)}<div style="flex: 1; {TM}">2 selected</div>{btn("text", "Download", "download")}{btn("tonal", "Submit for review", "send")}{btn("danger", "Delete", "delete")}</div>')
    filt = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{filter_chip("Type", icon_after=True)}{filter_chip("Status", icon_after=True)}{filter_chip("Course", icon_after=True)}{filter_chip("Score range", icon_after=True)}'
            f'<div style="flex: 1"></div>{btn("outlined", "Sort: Date", "sort")}</div>')
    rows = ''.join(doc_row(*r, first=(i == 0)) for i, r in enumerate(DOCROWS))
    lst = f'<div style="border: 1px solid {OUTV}; border-radius: 12px; overflow: hidden; background: #FFFFFF">{rows}</div>'
    return (page_head('Documents', '8 documents', btn('filled', 'New document', 'add', href='DocumentsNew.dc.html'))
            + f'<div style="display: flex; flex-wrap: wrap; gap: 12px">{search_field("Search documents", "Search documents", "1 1 320px", "560px", 48)}</div>'
            + (ctx if selected_bar else '') + filt + lst)

def documents():
    write_page('Documents.dc.html', 'Documents', documents_body(), 1440, 1260, 'Coursefiles and documents', active='Documents',
               crumb=[('Home', 'Main.dc.html'), ('Documents', None)])

def documents_new():
    sheet = (f'<aside aria-label="New document" style="position: absolute; right: 0; top: 0; bottom: 0; width: 400px; box-sizing: border-box; padding: 24px; background: {SCL}; border-radius: 28px 0 0 28px; display: flex; flex-direction: column; gap: 20px; box-shadow: -2px 0 8px rgba(0,0,0,0.2)">'
             f'<div style="display: flex; align-items: center; gap: 8px"><h2 style="margin: 0; flex: 1; {TL}">New document</h2>{ibtn("close", "Close")}</div>'
             + text_field('Course', 'MBA1123, Organisational Behaviour', icon='expand_more', lbg=SCL)
             + text_field('Document type', 'Lesson Plan', icon='expand_more', lbg=SCL)
             + text_field('Template', 'Default lesson plan (DOCX)', icon='expand_more', lbg=SCL)
             + text_field('Instructions for JEBAT', 'Focus on case-based activities and add a weekly formative quiz.', h=120, lbg=SCL)
             + f'<div style="{BM} color: {ON_SV}">3 of 10 generations used this month. This document uses 1.</div>'
             + '<div style="flex: 1"></div>'
             + f'<div style="display: flex; justify-content: flex-end; gap: 8px">{btn("text", "Cancel")}{btn("filled", "Generate", "spark")}</div></aside>')
    scrim = '<div style="position: absolute; left: 0; top: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.32)"></div>'
    write_page('DocumentsNew.dc.html', 'New document sheet', documents_body(False), 1440, 1260, 'Coursefiles and documents', active='Documents',
               crumb=[('Home', 'Main.dc.html'), ('Documents', None)], overlay=scrim + sheet)

# ---------------- Editor ----------------
def tool_btn(txt, label, on=False):
    bg = SC if on else 'transparent'
    return f'<button aria-label="{label}" style="width: 40px; height: 40px; flex: none; border: none; border-radius: 20px; background: {bg}; color: {ON_SV}; font-size: 16px; font-weight: 700; cursor: pointer">{txt}</button>'

def editor():
    head = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">{ibtn("back", "Back to documents", 48, ON_SV, "transparent", "Documents.dc.html")}'
            f'<div style="flex: 1 1 280px; min-width: 0"><h1 style="margin: 0; {HM}">Lesson Plan</h1><div style="{BM} color: {ON_SV}">MBA1123 · Organisational Behaviour</div></div>'
            f'<div style="display: flex; align-items: center; gap: 6px; {BM} color: #1B6B35">{ic("ok", 18, "#1B6B35")}Saved 2s ago</div>{chip("v7 draft", SCHH, ON_S)}'
            f'{btn("outlined", "Version history", "history")}{btn("filled", "Publish Version", "upload")}</div>')
    toolbar = (f'<div style="position: sticky; top: 8px; z-index: 2; box-sizing: border-box; padding: 4px 8px; display: flex; flex-wrap: wrap; align-items: center; gap: 2px; border-radius: 28px; background: {SCH}">'
               + tool_btn('B', 'Bold') + tool_btn('<i>I</i>', 'Italic') + tool_btn('<u>U</u>', 'Underline')
               + f'<div style="width: 1px; height: 24px; background: {OUTV}; margin: 0 8px"></div>' + tool_btn('H1', 'Heading 1', True) + tool_btn('H2', 'Heading 2')
               + f'<div style="width: 1px; height: 24px; background: {OUTV}; margin: 0 8px"></div>' + ibtn('sort', 'Bulleted list') + ibtn('table', 'Table') + ibtn('clip', 'Attach')
               + '<div style="flex: 1"></div>' + filter_chip('Split view', True) + '<div style="width: 8px"></div>' + filter_chip('Compare with AI draft') + '</div>')
    page_txt = (f'<div style="flex: 1 1 460px; min-width: 0; box-sizing: border-box; padding: 40px; border: 1px solid {OUTV}; border-radius: 12px; background: #FFFFFF; display: flex; flex-direction: column; gap: 14px">'
                f'<h2 style="margin: 0; {HM}">Week 1: Introduction to Organisational Behaviour</h2>'
                f'<div style="{BL} color: {ON_SV}">Learning outcome (CLO1): Explain core concepts of individual and group behaviour in organisations.</div>'
                f'<h3 style="margin: 8px 0 0; {TM}">Teaching and learning activities</h3>'
                f'<div style="{BL}">Lecture and case discussion (3 hours). Students read the assigned case before class and answer three guided questions in groups.</div>'
                f'<h3 style="margin: 8px 0 0; {TM}">Assessment link</h3>'
                f'<div style="{BL}">Quiz 1 (5%) covers CLO1. Results feed the continuous assessment record for this course.</div>'
                f'<h3 style="margin: 8px 0 0; {TM}">Resources</h3>'
                f'<div style="{BL}">Course text, chapter 1; institutional case library; online discussion board.</div></div>')
    ai = (f'<div style="flex: 1 1 360px; min-width: 0; box-sizing: border-box; padding: 20px; border-radius: 12px; background: {SCM}; display: flex; flex-direction: column; gap: 14px">'
          f'<div style="display: flex; align-items: center; gap: 8px">{ic("spark", 24, P)}<div style="flex: 1; {TM}">AI draft</div>{chip("Draft 3", TC, OTC)}</div>'
          f'<div style="{BM} color: {ON_SV}">JEBAT suggests these changes to Week 1.</div>'
          f'<div style="box-sizing: border-box; padding: 12px; border-radius: 8px; background: #C2F0C9; color: #00210C; {BM}">Add a 10 minute icebreaker activity linked to CLO1 before the case discussion.</div>'
          f'<div style="display: flex; gap: 8px">{btn("tonal", "Insert", "check")}{btn("text", "Dismiss")}</div>'
          f'<div style="box-sizing: border-box; padding: 12px; border-radius: 8px; background: #C2F0C9; color: #00210C; {BM}">Replace "Resources" with a dated reading list and link each item to a learning outcome.</div>'
          f'<div style="display: flex; gap: 8px">{btn("tonal", "Insert", "check")}{btn("text", "Dismiss")}</div></div>')
    nodes = ['v2', 'v3', 'v4', 'v5', 'v6', 'v7']
    items = ''.join(f'<div style="display: flex; flex-direction: column; align-items: center; gap: 6px; position: relative"><div style="width: {"24" if n == "v7" else "16"}px; height: {"24" if n == "v7" else "16"}px; border-radius: 12px; background: {P}; border: 3px solid {SCM}; box-sizing: content-box"></div>'
                    f'<div style="{TS} color: {ON_S if n == "v7" else ON_SV}">{n}</div><div style="{BS} color: {ON_SV}">{d}</div></div>'
                    for n, d in zip(nodes, ['3 Dec', '4 Dec', '5 Dec', '7 Dec', '8 Dec', 'Now']))
    timeline = (f'<div style="box-sizing: border-box; padding: 16px 24px; border-radius: 12px; background: {SCM}; display: flex; flex-direction: column; gap: 12px"><div style="{TM}">Version history</div>'
                f'<div style="position: relative; padding: 0 4px"><div style="position: absolute; left: 24px; right: 24px; top: 13px; height: 4px; border-radius: 2px; background: {P}"></div>'
                f'<div style="position: relative; display: flex; justify-content: space-between; align-items: flex-start">{items}</div></div></div>')
    def finding(icon, col, text, action):
        return (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px; min-height: 56px; border-top: 1px solid {OUTV}">{ic(icon, 24, col)}'
                f'<div style="flex: 1 1 280px; {BL}">{text}</div>{btn("text", action)}</div>')
    findings = (f'<div style="box-sizing: border-box; padding: 8px 16px; border-radius: 28px 28px 12px 12px; background: {SCL}; border: 1px solid {OUTV}; display: flex; flex-direction: column">'
                f'<div style="display: flex; align-items: center; gap: 12px; height: 56px"><div style="flex: 1; {TM}">Findings (3)</div>{chip("1 error", "#FFDAD6", "#410002", "error")}{chip("1 warning", "#FFDFA0", "#261A00", "warn")}{chip("1 note", SC, OSC, "info")}{ic("expand_less", 24, ON_SV)}</div>'
                + finding('error', '#BA1A1A', 'CLO2 has no assessment mapped in the Assessment Plan.', 'Fix with JEBAT')
                + finding('warn', '#8A6500', 'Week 6 contact hours are below the 3 hour minimum.', 'Fix with JEBAT')
                + finding('info', P, 'Consider adding a formative quiz in Week 4.', 'Add')
                + '</div>')
    body = (head + toolbar + f'<div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start">{page_txt}{ai}</div>' + timeline + findings)
    write_page('Editor.dc.html', 'Document editor', body, 1440, 1560, 'Coursefiles and documents', active='Documents', top=False,
               crumb=[('Home', 'Main.dc.html'), ('Documents', 'Documents.dc.html'), ('Lesson Plan (MBA1123)', None)])

# ---------------- Programmes & Courses ----------------
def prog_course(code, name, ch, score, first):
    if score:
        b = band(score)
        right = f'<div style="width: 140px">{chip(b["label"], b["bg"], b["fg"], b["icon"])}</div>{ring(score, 40, 4, 12, 500)}{ibtn("chev_r", "Open coursefile", 40, ON_SV, "transparent", "CoursefileDetail.dc.html")}'
    else:
        right = f'<div style="width: 140px">{chip("No coursefile", SCHH, ON_S)}</div><div style="width: 40px"></div>{btn("tonal", "Create", "add", href="UploadStep1.dc.html")}'
    return (f'<div style="min-height: 64px; box-sizing: border-box; padding: 8px 16px 8px 0; display: flex; align-items: center; gap: 12px; border-top: {"none" if first else "1px solid #E2E2E9"}">'
            f'<div style="flex: 1; min-width: 0"><div style="{BL}">{code}, {name}</div><div style="{BM} color: {ON_SV}">{ch} credit hours</div></div>{right}</div>')

def programmes():
    courses = [('DBA1013', 'Introduction to Business', 3, 90), ('DBA1023', 'Business Communication', 3, 84), ('DBA1033', 'Business Statistics', 3, 62),
               ('DBA1043', 'Principles of Accounting', 3, 0), ('DBA1053', 'Principles of Marketing', 3, 91)]
    rows = ''.join(prog_course(*c, first=(i == 0)) for i, c in enumerate(courses))
    p1 = (f'<div style="border: 1px solid {OUTV}; border-radius: 16px; overflow: hidden; background: #FFFFFF">'
          f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 12px 16px; background: {SCM}">{ic("expand_less", 24, ON_SV)}{ic("school", 24, P)}'
          f'<div style="flex: 1 1 280px"><div style="{TM}">Diploma in Business Administration (ODL)</div><div style="{BM} color: {ON_SV}">5 courses · 4 coursefiles</div></div>{ring(82, 48, 4, 14, 500)}{btn("tonal", "Add course", "add")}</div>'
          f'<div style="padding: 0 0 0 52px">{rows}</div></div>')
    def collapsed(name, meta, sc):
        return (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 12px 16px; border-radius: 16px; background: {SCM}">{ic("expand_more", 24, ON_SV)}{ic("school", 24, P)}'
                f'<div style="flex: 1 1 280px"><div style="{TM}">{name}</div><div style="{BM} color: {ON_SV}">{meta}</div></div>{ring(sc, 48, 4, 14, 500)}{btn("tonal", "Add course", "add")}</div>')
    body = (page_head('Programmes & Courses', '3 programmes', sample_tag() + btn('filled', 'Add programme', 'add'))
            + p1 + collapsed('Bachelor of Business Administration', '8 courses · 6 coursefiles', 89) + collapsed('Master of Business Administration', '6 courses · 5 coursefiles', 87))
    write_page('Programmes.dc.html', 'Programmes and courses', body, 1440, 1100, 'Coursefiles and documents', active='Programmes & Courses',
               crumb=[('Home', 'Main.dc.html'), ('Programmes & Courses', None)])

def build():
    coursefiles(); detail(); documents(); documents_new(); editor(); programmes()
