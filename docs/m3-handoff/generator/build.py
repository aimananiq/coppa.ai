import json, re, os
import lib
import pages1, pages2, pages3

pages1.build(); pages2.build(); pages3.build()

R = lib.ROOT

# ---------- patch hrefs on the four Home boards ----------
def patch_home(fname, hrefs, nav_map, new_fab):
    s = open(R + fname, encoding='utf-8').read()
    it = iter(hrefs)
    s = re.sub(r'<a href="#"', lambda m: '<a href="' + next(it) + '"', s)
    for label, href in nav_map.items():
        old = "{ label: '" + label + "',"
        if old in s:
            s = s.replace(old, "{ href: '" + href + "', label: '" + label + "',")
    if new_fab:
        s = re.sub(r'<button style="(display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 20px;)', r'<a href="UploadStep1.dc.html" style="\1', s, count=1)
        s = s.replace('New Coursefile\n</button>', 'New Coursefile\n</a>', 1)
    open(R + fname, 'w', encoding='utf-8').write(s)

HOME_NAV = {'Home': 'Main.dc.html', 'Programmes & Courses': 'Programmes.dc.html', 'Coursefiles': 'Coursefiles.dc.html', 'Documents': 'Documents.dc.html', 'JEBAT': 'Chat.dc.html', 'Settings': 'SettingsMembers.dc.html'}
for f in ('Main.dc.html', 'Dark.dc.html'):
    patch_home(f, ['{{n.href}}', '{{n.href}}', 'CoursefileDetail.dc.html', 'SettingsMembers.dc.html'], HOME_NAV, True)
for f in ('Mobile.dc.html', 'MobileDark.dc.html'):
    patch_home(f, ['{{n.href}}', '{{n.href}}'], HOME_NAV, False)

# ---------- canvas layout ----------
cv = json.load(open(R + 'canvas.json', encoding='utf-8'))
for k in list(cv['boards'].keys()):
    if k not in ('Main.dc.html', 'Mobile.dc.html', 'Dark.dc.html', 'MobileDark.dc.html'):
        del cv['boards'][k]
cv['order'] = [k for k in cv['order'] if k in cv['boards']]
for k in cv['boards']:
    cv['boards'][k]['is_interactive'] = True
cv['notes'] = {k: v for k, v in cv['notes'].items() if k == 't1'}
cv['notes']['t1']['text'] = 'coursefile.ai in Material 3: Home'

y = 2920 + 420
sections = []
for b in lib.BOARDS:
    if not sections or sections[-1][0] != b[4]:
        sections.append((b[4], []))
    sections[-1][1].append(b)
nid = 2
for name, boards in sections:
    cv['notes']['s%d' % nid] = {'x': 0, 'y': y - 260, 'text': name, 'kind': 'title1', 'maxW': 2960}
    nid += 1
    for i in range(0, len(boards), 2):
        row = boards[i:i + 2]
        for j, (fname, title, w, h, sec, nofill) in enumerate(row):
            ent = {'x': j * 1520, 'y': y, 'w': w, 'h': h, 'title': title, 'is_interactive': True}
            if w >= 1000:
                ent['expand'] = 'fill'
            cv['boards'][fname] = ent
            cv['order'].append(fname)
        y += max(r[3] for r in row) + 120
    y += 360

json.dump(cv, open(R + 'canvas.json', 'w', encoding='utf-8'), indent=1)
print(len(lib.BOARDS), 'boards; canvas bottom', y)
for f in sorted(os.listdir(R)):
    print(f, os.path.getsize(R + f))
