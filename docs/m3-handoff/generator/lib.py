import os

ROOT = '/home/claude/m3mock/project/'
BOARDS = []   # (file, title, w, h, section)

ICONS = {
 'home': 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
 'folder': 'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
 'folder_open': 'M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 12H4V8h16v10z',
 'books': 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9H9V9h10v2zm-4 4H9v-2h6v2zm4-8H9V5h10v2z',
 'doc': 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
 'spark': 'M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z',
 'gear': 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
 'add': 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
 'search': 'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
 'bell': 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
 'check': 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
 'close': 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
 'download': 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
 'refresh': 'M17.65 6.35A7.958 7.958 0 0012 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0112 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
 'share': 'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z',
 'more': 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
 'chev_r': 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
 'expand_more': 'M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z',
 'expand_less': 'M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z',
 'back': 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
 'edit': 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
 'delete': 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
 'upload': 'M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z',
 'send': 'M2.01 21L23 12 2.01 3 2 10l15 2-15 2z',
 'up': 'M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z',
 'history': 'M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
 'save': 'M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z',
 'ok': 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
 'info': 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
 'warn': 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
 'error': 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z',
 'person': 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
 'group': 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
 'lock': 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
 'tune': 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z',
 'filter': 'M10 18h4v-2h-4v2zM3 6v2h18V6H3zm3 7h12v-2H6v2z',
 'sort': 'M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z',
 'cloud': 'M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z',
 'chat': 'M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z',
 'clip': 'M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z',
 'open': 'M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
 'school': 'M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3L1 9l11 6 9-4.91V17h2V9L12 3z',
 'table': 'M10 10.02h5V21h-5zM17 21h3c1.1 0 2-.9 2-2v-9h-5v11zm3-18H5c-1.1 0-2 .9-2 2v3h19V5c0-1.1-.9-2-2-2zM3 19c0 1.1.9 2 2 2h3V10H3v9z',
 'chart': 'M5 9.2h3V19H5zM10.6 5h2.8v14h-2.8zm5.6 8H19v6h-2.8z',
 'shield': 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z',
 'card': 'M20 4H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z',
 'chip': 'M15 9H9v6h6V9zm-2 4h-2v-2h2v2zm8-2V9h-2V7c0-1.1-.9-2-2-2h-2V3h-2v2h-2V3H9v2H7c-1.1 0-2 .9-2 2v2H3v2h2v2H3v2h2v2c0 1.1.9 2 2 2h2v2h2v-2h2v2h2v-2h2c1.1 0 2-.9 2-2v-2h2v-2h-2v-2h2zm-4 6H7V7h10v10z',
 'box_off': 'M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z',
 'box_on': 'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.11 0 2-.9 2-2V5c0-1.1-.89-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
 'trend': 'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z',
 'calendar': 'M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM7 12h5v5H7z',
 'minimize': 'M19 13H5v-2h14v2z',
 'full': 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
 'star': 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
}

def ic(name, size=24, fill='#44474E', extra=''):
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" fill="{fill}" style="flex: none;{extra}"><path d="{ICONS[name]}"/></svg>'

CSS = """body{margin:0;font-variant-numeric:tabular-nums}
button{font-family:inherit}
input,select,textarea{font-family:inherit}
a{text-decoration:none}
button,a{transition:background-color .15s,box-shadow .15s}
button:hover,a:hover{background-image:linear-gradient(rgba(65,95,145,.08),rgba(65,95,145,.08)) !important}
button:active,a:active{background-image:linear-gradient(rgba(65,95,145,.14),rgba(65,95,145,.14)) !important}
button:focus-visible,a:focus-visible{outline:3px solid #415F91;outline-offset:2px}
input:focus-visible,textarea:focus-visible{outline:none}
.field:focus-within{outline:3px solid #415F91;outline-offset:2px}
@keyframes ringIn{from{stroke-dasharray:0 100}}
.ring{animation:ringIn .7s cubic-bezier(.2,0,0,1) both}
@media (prefers-reduced-motion:reduce){.ring{animation:none}button,a{transition:none}}
"""

# typography (M3 scale)
HL = 'font-size:32px;line-height:40px;font-weight:400;'
HM = 'font-size:28px;line-height:36px;font-weight:400;'
TL = 'font-size:22px;line-height:28px;font-weight:400;'
TM = 'font-size:16px;line-height:24px;font-weight:500;letter-spacing:0.15px;'
TS = 'font-size:14px;line-height:20px;font-weight:500;letter-spacing:0.1px;'
BL = 'font-size:16px;line-height:24px;letter-spacing:0.5px;'
BM = 'font-size:14px;line-height:20px;letter-spacing:0.25px;'
BS = 'font-size:12px;line-height:16px;letter-spacing:0.4px;'
LM = 'font-size:12px;line-height:16px;font-weight:500;letter-spacing:0.5px;'

# colour
P, OP, PC, OPC = '#415F91', '#FFFFFF', '#D6E3FF', '#001B3E'
SC, OSC = '#DAE2F9', '#131C2B'
TC, OTC, T = '#FAD8FD', '#28132E', '#705575'
S, ON_S, ON_SV, OUT, OUTV = '#F9F9FF', '#191C20', '#44474E', '#74777F', '#C4C6D0'
SCL, SCM, SCH, SCHH = '#F3F3FA', '#EDEDF4', '#E7E8EE', '#E2E2E9'

def band(s):
    if s >= 90:
        return dict(color='#1B6B35', bg='#C2F0C9', fg='#00210C', label='Excellent', icon='ok')
    if s >= 70:
        return dict(color='#8A6500', bg='#FFDFA0', fg='#261A00', label='Good, can improve', icon='info')
    return dict(color='#BA1A1A', bg='#FFDAD6', fg='#410002', label='Needs attention', icon='warn')

def ring(score, size=72, stroke=3.5, font=20, weight=500, color=None, label=None, text=None):
    b = band(score)
    col = color or b['color']
    txt = text if text is not None else str(score)
    lab = label or f'Quality score: {score} out of 100'
    return (f'<div role="img" aria-label="{lab}" style="position: relative; width: {size}px; height: {size}px; flex: none">'
            f'<svg width="{size}" height="{size}" viewBox="0 0 36 36" aria-hidden="true" style="transform: rotate(-90deg)">'
            f'<circle cx="18" cy="18" r="15.9155" fill="none" stroke="{OUTV}" stroke-width="{stroke}"/>'
            f'<circle class="ring" cx="18" cy="18" r="15.9155" fill="none" stroke="{col}" stroke-width="{stroke}" stroke-linecap="round" pathLength="100" stroke-dasharray="{score} 100"/></svg>'
            f'<div style="position: absolute; left: 0; top: 0; right: 0; bottom: 0; display: flex; align-items: center; justify-content: center; font-size: {font}px; line-height: {font+8}px; font-weight: {weight}">{txt}</div></div>')

def bar(pct, color=P, track=PC, h=4, w='100%'):
    return (f'<div style="width: {w}; height: {h}px; border-radius: {h//2}px; background: {track}; overflow: hidden">'
            f'<div style="width: {pct}%; height: {h}px; border-radius: {h//2}px; background: {color}"></div></div>')

def chip(text, bg=SC, fg=OSC, icon=None, h=28):
    i = ic(icon, 16, fg) if icon else ''
    pad = '0 10px 0 6px' if icon else '0 10px'
    return (f'<div style="height: {h}px; box-sizing: border-box; padding: {pad}; display: inline-flex; align-items: center; gap: 4px; border-radius: 8px; background: {bg}; color: {fg}; white-space: nowrap; {LM}">{i}{text}</div>')

def status_chip(kind):
    m = {'Completed': (SC, OSC, 'ok'), 'Processing': (SCHH, ON_S, 'refresh'), 'Needs review': (TC, OTC, 'info'),
         'Failed': ('#FFDAD6', '#410002', 'error'), 'Draft': (SCHH, ON_S, 'edit'), 'Connected': ('#C2F0C9', '#00210C', 'ok'),
         'Needs attention': ('#FFDFA0', '#261A00', 'warn'), 'Not configured': (SCHH, ON_S, 'info')}
    bg, fg, i = m[kind]
    return chip(kind, bg, fg, i)

def btn(kind, text, icon=None, href=None, extra=''):
    base = f'height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border-radius: 20px; cursor: pointer; white-space: nowrap; {TS}'
    if kind == 'filled':
        st = f'padding: {"0 24px 0 16px" if icon else "0 24px"}; border: none; background: {P}; color: {OP};'
        ifill = OP
    elif kind == 'tonal':
        st = f'padding: {"0 24px 0 16px" if icon else "0 24px"}; border: none; background: {SC}; color: {OSC};'
        ifill = OSC
    elif kind == 'outlined':
        st = f'box-sizing: border-box; padding: {"0 23px 0 15px" if icon else "0 23px"}; border: 1px solid {OUT}; background: transparent; color: {P};'
        ifill = P
    elif kind == 'danger':
        st = f'padding: {"0 12px 0 8px" if icon else "0 12px"}; border: none; background: transparent; color: #BA1A1A;'
        ifill = '#BA1A1A'
    else:
        st = f'padding: {"0 16px 0 12px" if icon else "0 12px"}; border: none; background: transparent; color: {P};'
        ifill = P
    i = ic(icon, 18, ifill) if icon else ''
    if href:
        return f'<a href="{href}" style="{base} {st} {extra}">{i}{text}</a>'
    return f'<button style="{base} {st} {extra}">{i}{text}</button>'

def ibtn(name, label, size=40, fill=ON_SV, bg='transparent', href=None):
    st = f'width: {size}px; height: {size}px; flex: none; border: none; border-radius: {size//2}px; background: {bg}; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;'
    if href:
        return f'<a href="{href}" aria-label="{label}" style="{st}">{ic(name, 24, fill)}</a>'
    return f'<button aria-label="{label}" style="{st}">{ic(name, 24, fill)}</button>'

def avatar(letter, size=40, bg=PC, fg=OPC, font=16):
    return (f'<div role="img" aria-label="{letter}" style="width: {size}px; height: {size}px; flex: none; border-radius: {size//2}px; background: {bg}; color: {fg}; display: flex; align-items: center; justify-content: center; font-size: {font}px; line-height: 24px; font-weight: 500">{letter}</div>')

def card(inner, bg=SCM, pad=16, radius=12, gap=12, extra=''):
    return f'<div style="box-sizing: border-box; padding: {pad}px; border-radius: {radius}px; background: {bg}; display: flex; flex-direction: column; gap: {gap}px; {extra}">{inner}</div>'

def outlined_card(inner, pad=16, radius=12, gap=12, extra=''):
    return f'<div style="box-sizing: border-box; padding: {pad}px; border-radius: {radius}px; border: 1px solid {OUTV}; background: #FFFFFF; display: flex; flex-direction: column; gap: {gap}px; {extra}">{inner}</div>'

def filter_chip(text, selected=False, icon_after=False):
    if selected:
        return (f'<button style="height: 32px; padding: 0 12px 0 8px; display: inline-flex; align-items: center; gap: 8px; border: none; border-radius: 8px; background: {SC}; color: {OSC}; cursor: pointer; {TS}">{ic("check", 18, OSC)}{text}</button>')
    tail = ic('expand_more', 18, ON_SV) if icon_after else ''
    return (f'<button style="height: 32px; padding: 0 {"8" if icon_after else "16"}px 0 16px; display: inline-flex; align-items: center; gap: 4px; border: 1px solid {OUT}; border-radius: 8px; background: transparent; color: {ON_SV}; cursor: pointer; {TS}">{text}{tail}</button>')

def search_field(placeholder, label='Search', width='1 1 320px', maxw='720px', h=56, bg=SCH):
    return (f'<div class="field" style="flex: {width}; max-width: {maxw}; height: {h}px; box-sizing: border-box; padding: 0 16px; display: flex; align-items: center; gap: 12px; border-radius: {h//2}px; background: {bg}">'
            f'{ic("search", 24, ON_SV)}<input type="text" aria-label="{label}" placeholder="{placeholder}" style="flex: 1; min-width: 0; border: none; outline: none; background: transparent; {BL} color: {ON_S}"></div>')

def text_field(label, value, width='100%', icon=None, h=56, lbg=S, flex=''):
    tail = ic(icon, 24, ON_SV) if icon else ''
    return (f'<div style="position: relative; width: {width}; {flex} height: {h}px; box-sizing: border-box; padding: 0 16px; display: flex; align-items: center; gap: 8px; border: 1px solid {OUT}; border-radius: 4px; background: transparent">'
            f'<span style="position: absolute; left: 12px; top: -8px; padding: 0 4px; background: {lbg}; {LM} color: {ON_SV}">{label}</span>'
            f'<span style="flex: 1; min-width: 0; {BL} color: {ON_S}">{value}</span>{tail}</div>')

def switch(on=True):
    if on:
        return (f'<div role="img" aria-label="On" style="width: 52px; height: 32px; flex: none; box-sizing: border-box; border-radius: 16px; background: {P}; position: relative"><div style="position: absolute; right: 4px; top: 4px; width: 24px; height: 24px; border-radius: 12px; background: #FFFFFF; display: flex; align-items: center; justify-content: center">{ic("check", 16, P)}</div></div>')
    return (f'<div role="img" aria-label="Off" style="width: 52px; height: 32px; flex: none; box-sizing: border-box; border-radius: 16px; background: {SCHH}; border: 2px solid {OUT}; position: relative"><div style="position: absolute; left: 6px; top: 6px; width: 16px; height: 16px; border-radius: 8px; background: {OUT}"></div></div>')

def dot(color, size=8):
    return f'<div style="width: {size}px; height: {size}px; flex: none; border-radius: {size//2}px; background: {color}"></div>'

def sample_tag():
    return f'<div style="height: 32px; box-sizing: border-box; padding: 0 12px; display: flex; align-items: center; border: 1px solid {OUTV}; border-radius: 8px; {LM} color: {ON_SV}">Sample data</div>'

def crumbs(items):
    out = []
    for i, (t, href) in enumerate(items):
        last = i == len(items) - 1
        if last:
            out.append(f'<span style="{BM} color: {ON_S}" aria-current="page">{t}</span>')
        else:
            out.append(f'<a href="{href}" style="{BM} color: {P}">{t}</a>')
            out.append(ic('chev_r', 18, ON_SV))
    return f'<nav aria-label="Breadcrumb" style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px">{"".join(out)}</nav>'

def page_head(title, sub=None, actions=''):
    s = f'<div style="{BL} color: {ON_SV}">{sub}</div>' if sub else ''
    return (f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px">'
            f'<div style="flex: 1 1 320px; display: flex; flex-direction: column; gap: 4px"><h1 style="margin: 0; {HL} color: {ON_S}">{title}</h1>{s}</div>'
            f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{actions}</div></div>')

def section_title(text, right=''):
    return (f'<div style="display: flex; align-items: center; gap: 8px"><h2 style="margin: 0; flex: 1; {TL}">{text}</h2>{right}</div>')

# ---------- shell ----------
NAV = [('Home', 'home', 'Main.dc.html'), ('Programmes & Courses', 'folder', 'Programmes.dc.html'),
       ('Coursefiles', 'books', 'Coursefiles.dc.html'), ('Documents', 'doc', 'Documents.dc.html'),
       ('JEBAT', 'spark', 'Chat.dc.html')]
RECENT = [('MBA1123', 86), ('BBA2013', 94), ('DBA1033', 62)]

def drawer(active):
    h = [f'<nav aria-label="Main navigation" style="flex: 0 0 280px; box-sizing: border-box; padding: 20px 12px 24px 12px; background: {SCL}; display: flex; flex-direction: column; gap: 4px; align-self: stretch">',
         f'<div style="padding: 4px 16px 20px 16px; {TL} font-weight: 500; color: {P}">coursefile.ai</div>',
         f'<a href="UploadStep1.dc.html" style="display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 20px; margin: 0 4px 16px 4px; border-radius: 16px; background: {PC}; color: {OPC}; {TS} box-shadow: 0 1px 3px 1px rgba(0,0,0,0.15), 0 1px 2px rgba(0,0,0,0.3)">{ic("add", 24, OPC)}New Coursefile</a>']
    for label, icon, href in NAV:
        if label == active:
            h.append(f'<a href="{href}" aria-current="page" style="display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 16px; border-radius: 28px; background: {SC}; color: {OSC}; {TS}">{ic(icon, 24, OSC)}<span style="flex: 1">{label}</span></a>')
        else:
            trail = f'<span style="{BS} color: {ON_SV}">2 generating</span>' if label == 'Coursefiles' else ''
            h.append(f'<a href="{href}" style="display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 16px; border-radius: 28px; color: {ON_SV}; {TS}">{ic(icon, 24, ON_SV)}<span style="flex: 1">{label}</span>{trail}</a>')
    h.append(f'<div style="padding: 16px 16px 4px 16px; {TS} color: {ON_SV}">Recent coursefiles</div>')
    for code, sc in RECENT:
        b = band(sc)
        h.append(f'<a href="CoursefileDetail.dc.html" style="display: flex; align-items: center; gap: 12px; height: 48px; padding: 0 16px; border-radius: 24px; color: {ON_S}; {TS}">'
                 f'<svg width="28" height="28" viewBox="0 0 36 36" aria-hidden="true" style="transform: rotate(-90deg)"><circle cx="18" cy="18" r="15.9155" fill="none" stroke="{OUTV}" stroke-width="5"/><circle class="ring" cx="18" cy="18" r="15.9155" fill="none" stroke="{b["color"]}" stroke-width="5" stroke-linecap="round" pathLength="100" stroke-dasharray="{sc} 100"/></svg>'
                 f'<span style="flex: 1">{code}</span><span style="color: {ON_SV}; font-weight: 400">{sc}</span></a>')
    h.append('<div style="flex: 1"></div>')
    h.append(f'<div style="margin: 8px 16px; height: 1px; background: {OUTV}"></div>')
    if active == 'Settings':
        h.append(f'<a href="SettingsMembers.dc.html" aria-current="page" style="display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 16px; border-radius: 28px; background: {SC}; color: {OSC}; {TS}">{ic("gear", 24, OSC)}Settings</a>')
    else:
        h.append(f'<a href="SettingsMembers.dc.html" style="display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 16px; border-radius: 28px; color: {ON_SV}; {TS}">{ic("gear", 24, ON_SV)}Settings</a>')
    h.append('</nav>')
    return ''.join(h)

def topbar():
    return (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 16px">{search_field("Search coursefiles, documents, conversations")}<div style="flex: 1"></div>'
            f'{ibtn("bell", "Notifications", 48)}{avatar("E")}</div>')

TEMPLATE = '''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>@@TITLE@@</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap" rel="stylesheet">
<style>
@@CSS@@</style>
</helmet>
@@BODY@@
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":@@W@@,"height":@@H@@}}'>
class Component extends DCLogic {
  renderVals() { return {}; }
}
</script>
</body>
</html>
'''

def write_page(fname, title, body, w, h, section, shell=True, active=None, crumb=None, overlay='', pad='16px 24px 112px 24px', top=True, nofill=False):
    if shell:
        main = (f'<main style="flex: 999 1 560px; min-width: 0; box-sizing: border-box; padding: {pad}; display: flex; flex-direction: column; gap: 24px">'
                f'{topbar() if top else ""}{crumbs(crumb) if crumb else ""}{body}</main>')
        root = (f'<div style="position: relative; min-height: {h}px; box-sizing: border-box; background: {S}; font-family: Roboto, system-ui, sans-serif; color: {ON_S}; display: flex; flex-wrap: wrap">'
                f'{drawer(active)}{main}{overlay}</div>')
    else:
        root = (f'<div style="position: relative; width: {w}px; min-height: {h}px; box-sizing: border-box; background: {S}; font-family: Roboto, system-ui, sans-serif; color: {ON_S}">{body}{overlay}</div>')
    html = (TEMPLATE.replace('@@TITLE@@', title).replace('@@CSS@@', CSS).replace('@@BODY@@', root)
            .replace('@@W@@', str(w)).replace('@@H@@', str(h)))
    os.makedirs(ROOT, exist_ok=True)
    open(ROOT + fname, 'w', encoding='utf-8').write(html)
    BOARDS.append((fname, title, w, h, section, nofill))
