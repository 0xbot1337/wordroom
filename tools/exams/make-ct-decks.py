"""Builds the five CT decks that the tutor did not have yet from content/exams/ct/topics/*.json.

    python -I tools/exams/make-ct-decks.py [--out FOLDER] [--template DECK.pptx] [--force] [topic id ...]

Standard library only. The package (theme, master, layouts, slide size) comes from a copy of one of the existing
decks; its slides, notes and embedded fonts are left out and generated slides are added. The texts come from the topic
files; what a deck needs on top of them (section texts, card headings, "как пользоваться") is in DECKS and CARDS below.
The site says «ты», a deck speaks to a class, so vy() turns the instructions into «вы» forms.

Existing decks are never touched: only the five names in DECKS are written, and a generated deck that was edited and
saved in PowerPoint afterwards is kept unless --force is given.
Text is measured with the widths of Arial (the font of the newest deck), so sizes and splits are chosen before drawing.
"""
import argparse
import json
import re
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent.parent
TOPICS = ROOT / 'content' / 'exams' / 'ct' / 'topics'
DECK_DIR = Path('D:/ENGLISH/цт')
TEMPLATE = 'ЦТ · Часть А · A9–A12 лексический выбор.pptx'
MARK = 'make-ct-decks.py'

# ---------------------------------------------------------------- palette and grid of the existing decks (points)
INK, CREAM, SAND, WHITE = '14213D', 'F7F5EF', 'ECE8DC', 'FFFFFF'
AMBER, RED, GREEN, TEAL = 'F2A93B', 'B83A2B', '2E7D4F', '1F7A7A'
GREY, MUTED, LINE, PALE = '6B7280', '4D566A', 'DDD9CB', 'E6E2D6'
PINK, MINT, HEAD, GRID = 'FBEAE7', 'E7F3EA', 'E5E3DD', 'C5C4BF'
THEME = {INK: 'tx1', CREAM: 'bg1', MUTED: 'tx2', AMBER: 'accent1', RED: 'accent2', GREEN: 'accent3', TEAL: 'accent4', GREY: 'accent5'}
LEFT, WIDTH, GAP2 = 64.0, 832.0, 14.0
TOP, TOP_PILL, TOP_PLAIN, BOTTOM, FOOT = 133.4, 137.5, 104.0, 480.0, 494.0
HALF = (WIDTH - GAP2) / 2
KEY_MIN = 16.0           # a key that needs a smaller size gets two slides
NB = '\u00a0'

# ---------------------------------------------------------------- text measurement: Arial, 1/1000 em
REG = {
    191: "'", 222: 'ijl‘’', 260: '|', 278: ' !,./:;I[\\]ft\xa0', 333: '()-\u2011`r·“”„', 334: '{}', 350: '•', 355: '"', 365: 'г',
    389: '*', 438: 'к', 458: 'зт', 469: '^', 500: 'Jcksvxyzсух', 510: 'э', 521: 'чь', 531: 'в', 542: 'Гпя', 549: '≠', 552: 'н',
    556: '#$0123456789?L_abdeghnopquаеорё«»–é', 559: 'ий', 573: 'бц', 583: 'Кдл', 584: '+<=>~×−', 604: 'З', 611: 'FTZТ', 625: 'ъ',
    635: 'У', 656: 'БЛЬ', 667: '&ABEKPSVXYАВЕРХЧЁ', 669: 'ж', 677: 'Д', 688: 'м', 719: 'ИЙПЭы', 722: 'CDHNRUwНСЯ', 740: 'Ц', 750: 'ю',
    760: 'Ф', 778: 'GOQО', 792: 'Ъ', 802: 'ш', 823: 'фщ', 833: 'MmМ', 885: 'Ы', 889: '%', 917: 'Ш', 923: 'Ж', 938: 'Щ', 944: 'W',
    1000: '—…→', 1010: 'Ю', 1015: '@', 1073: '№'}
BOLD = {
    238: "'", 278: ' ,./I\\ijl‘’\xa0', 280: '|', 333: '!()-\u2011:;[]`ft·', 350: '•', 389: '*r{}', 417: 'г', 474: '"', 490: 'т', 497: 'з',
    500: 'zк“”„', 549: '≠', 552: 'э', 556: '#$0123456789J_aceksvxyаесухё«»–é', 567: 'Г', 581: 'ч', 583: 'я', 584: '+<=>^~×−', 604: 'нп',
    610: 'К', 611: '?FLTZbdghnopquТор', 615: 'вийць', 618: 'б', 622: 'У', 626: 'З', 635: 'дл', 667: 'EPSVXYЕРХ', 669: 'Ё', 702: 'Л',
    703: 'Ч', 709: 'ж', 711: 'Э', 712: 'Д', 719: 'БИЙПЬЯ', 722: '&ABCDHKNRUАВНС', 729: 'ъ', 730: 'Ц', 740: 'м', 778: 'GOQwО', 833: 'MМш',
    844: 'щ', 854: 'Фыю', 870: 'Ъ', 875: 'ф', 889: '%m', 904: 'Ж', 944: 'W', 975: '@', 979: 'Ы', 1000: '—…→', 1005: 'Ш', 1019: 'Щ',
    1031: 'Ю', 1115: '№'}
WREG = {c: w for w, s in REG.items() for c in s}
WBOLD = {c: w for w, s in BOLD.items() for c in s}
SAFETY = 1.012
unknown_chars = set()


def text_width(text, size, bold=False, spc=0.0):
    table = WBOLD if bold else WREG
    total = 0
    for ch in text:
        if ch not in table:
            unknown_chars.add(ch)
        total += table.get(ch, 700)
    return total * size / 1000 * SAFETY + spc * len(text)


# ---------------------------------------------------------------- «ты» → «вы»
VY = {
    'бери': 'берите', 'вернись': 'вернитесь', 'вписываешь': 'вписываете', 'впиши': 'впишите', 'вспомни': 'вспомните', 'выбери': 'выберите',
    'выбирай': 'выбирайте', 'выпиши': 'выпишите', 'выучи': 'выучите', 'вычеркни': 'вычеркните', 'вычёркивай': 'вычёркивайте',
    'добавь': 'добавьте', 'заполни': 'заполните', 'запоминай': 'запоминайте', 'запомни': 'запомните', 'знаешь': 'знаете',
    'исправляй': 'исправляйте', 'ищи': 'ищите', 'копируй': 'копируйте', 'найди': 'найдите', 'находишь': 'находите',
    'образуй': 'образуйте', 'определи': 'определите', 'оставляй': 'оставляйте', 'оставь': 'оставьте', 'отводи': 'отводите',
    'переводи': 'переводите', 'перепроверь': 'перепроверьте', 'переставь': 'переставьте', 'перечитай': 'перечитайте', 'пиши': 'пишите',
    'подставь': 'подставьте', 'пойми': 'поймите', 'посмотри': 'посмотрите', 'посчитай': 'посчитайте', 'потеряй': 'потеряйте',
    'проверь': 'проверьте', 'проверяй': 'проверяйте', 'прочитай': 'прочитайте', 'реши': 'решите', 'сверь': 'сверьте',
    'смотри': 'смотрите', 'согласуй': 'согласуйте', 'сомневаешься': 'сомневаетесь', 'спроси': 'спросите', 'сравни': 'сравните',
    'ставь': 'ставьте', 'убедись': 'убедитесь', 'угадай': 'угадайте', 'учи': 'учите', 'видишь': 'видите', 'помни': 'помните',
}
VY_PHRASES = [
    ('ты выбрал не то слово', 'вы выбрали не то слово'),
    ('когда ты чего-то не находишь', 'когда вы чего-то не находите'),
    ('Образовал слово — спроси', 'Образовали слово — спросите'),
    ('**Нужно:** самому вписать', '**Нужно:** самостоятельно вписать'),
    ('what / , which', 'what / …, which'),
]
VY_RE = re.compile(r'(?<![А-Яа-яЁё-])(' + '|'.join(sorted(VY, key=len, reverse=True)) + r')(?![А-Яа-яЁё-])', re.I)
TY_LEFT = re.compile(r'(?<![А-Яа-яЁё])(ты|тебе|тебя|тобой|тво[йяёеию]\w*|[А-Яа-яё]+(?:ешь|ишь|ешься|ишься|ёшь))(?![А-Яа-яЁё])', re.I)
# impersonal paraphrases of an English example, not an address to the reader
TY_FINE = {'лишь', 'придёшь', 'сдашь', 'повторишь', 'заблудишься', 'замёрзнешь', 'наденешь', 'чувствуешь', 'будешь', 'простудишься', 'твоей', 'тебе'}
ty_left = set()


def vy(text):
    for old, new in VY_PHRASES:
        text = text.replace(old, new)

    def swap(m):
        word = VY[m.group(1).lower()]
        return word[0].upper() + word[1:] if m.group(1)[0].isupper() else word

    parts = re.split(r'(«[^»]*»)', text)            # quoted translations stay as they are
    parts = [p if p.startswith('«') else VY_RE.sub(swap, p) for p in parts]
    for p in parts:
        if not p.startswith('«'):
            ty_left.update((m.group(1), text[:90]) for m in TY_LEFT.finditer(p) if m.group(1).lower() not in TY_FINE)
    return ''.join(parts)


# ---------------------------------------------------------------- rich text
def tidy(text):
    text = text.replace(' — ', NB + '— ').replace(' = ', NB + '= ').replace(') ___', ')' + NB + '___').replace(' … ', f'{NB}…{NB}').replace(' / ', f'{NB}/ ')
    text = re.sub(r"(?<![\w'*])(\*{0,2})-(?=\w)", lambda m: m.group(1) + '\u2011', text)      # or PowerPoint breaks «-ly» after the hyphen
    text = re.sub(r'(\d) (минут|балл|задан)', lambda m: m.group(1) + NB + m.group(2), text)
    return text.replace('в формате ЦТ', f'в{NB}формате{NB}ЦТ')


def rich(text, color=INK, bold=False, mark=None):
    """'**bold** *italic*' -> [(text, style)]; mark = extra style for the bold spans."""
    runs = []
    for piece in re.split(r'(\*\*.+?\*\*|\*[^*]+?\*)', tidy(text)):
        if not piece:
            continue
        if piece.startswith('**'):
            runs.append((piece[2:-2], {'b': True, 'color': color, **(mark or {})}))
        elif piece.startswith('*') and piece.endswith('*') and len(piece) > 2:
            runs.append((piece[1:-1], {'b': bold, 'i': True, 'color': color}))
        else:
            runs.append((piece, {'b': bold, 'color': color}))
    return runs


def plain(text):
    return re.sub(r'\*\*(.+?)\*\*|\*([^*]+?)\*', lambda m: m.group(1) or m.group(2), text)


class Para:
    def __init__(self, runs, size, lead=1.3, before=0.0, after=0.0, bullet=False, align='l', tabs=None, spc=0.0):
        self.runs = [(runs, {'color': INK})] if isinstance(runs, str) else runs
        self.size, self.lead = size, round(size * lead, 1)
        self.before, self.after, self.bullet, self.align, self.tabs, self.spc = before, after, bullet, align, tabs, spc
        self.indent = round(size * 0.85, 1) if bullet else 0.0

    def natural(self):
        return sum(text_width(t, self.size, s.get('b'), self.spc) for t, s in self.runs) + self.indent

    def lines(self, width):
        if self.tabs:
            return 1
        width -= self.indent
        count, x = 1, 0.0
        word = 0.0                                   # the word that is being collected, across runs
        space = 0.0
        for text, style in self.runs:
            for token in re.findall(r' +|[^ ]+', text):
                w = text_width(token, self.size, style.get('b'), self.spc)
                if token[0] == ' ':
                    x, count = self._place(x, space, word, width, count)
                    if word:
                        space = 0.0
                    word, space = 0.0, space + w
                else:
                    word += w
        x, count = self._place(x, space, word, width, count)
        return count

    @staticmethod
    def _place(x, space, word, width, count):
        if not word:
            return x, count
        if x and x + space + word > width:
            return word, count + 1
        return x + (space if x else 0.0) + word, count

    def height(self, width):
        return self.before + self.after + self.lines(width) * self.lead


def paras_height(paras, width):
    return sum(p.height(width) for p in paras) - (paras[0].before if paras else 0)


# ---------------------------------------------------------------- XML
def emu(points):
    return int(round(points * 12700))


def color_xml(value):
    if value in THEME:
        return f'<a:solidFill><a:schemeClr val="{THEME[value]}"/></a:solidFill>'
    return f'<a:solidFill><a:srgbClr val="{value}"/></a:solidFill>'


def run_xml(text, style, size, spc=0.0):
    lang = 'ru-RU' if re.search('[А-Яа-яЁё]', text) else 'en-GB'
    attrs = f'lang="{lang}" sz="{int(round(size * 100))}"'
    attrs += ' b="1"' if style.get('b') else ' b="0"'
    attrs += ' i="1"' if style.get('i') else ''
    attrs += ' u="sng"' if style.get('u') else ''
    attrs += ' strike="sngStrike"' if style.get('strike') else ''
    attrs += f' spc="{int(spc * 100)}"' if spc else ''
    return f'<a:r><a:rPr {attrs} dirty="0">{color_xml(style.get("color", INK))}</a:rPr><a:t>{escape(text)}</a:t></a:r>'


def para_xml(p):
    attrs = f'marL="{emu(p.indent)}" indent="{-emu(p.indent)}" algn="{p.align}"'
    xml = f'<a:pPr {attrs}><a:lnSpc><a:spcPts val="{int(round(p.lead * 100))}"/></a:lnSpc>'
    xml += f'<a:spcBef><a:spcPts val="{int(round(p.before * 100))}"/></a:spcBef><a:spcAft><a:spcPts val="{int(round(p.after * 100))}"/></a:spcAft>'
    if p.bullet:
        xml += f'<a:buClr>{color_xml(TEAL)[13:-14]}</a:buClr><a:buFont typeface="Arial"/><a:buChar char="•"/>'
    else:
        xml += '<a:buNone/>'
    if p.tabs:
        xml += '<a:tabLst>' + ''.join(f'<a:tab pos="{emu(t)}" algn="l"/>' for t in p.tabs) + '</a:tabLst>'
    xml += '</a:pPr>'
    body = ''
    for text, style in p.runs:
        if text == '{slide}':
            color = color_xml(style['color'])
            body += (f'<a:fld id="{{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}}" type="slidenum"><a:rPr lang="ru-RU" sz="{int(p.size * 100)}" b="0" dirty="0">'
                     f'{color}</a:rPr><a:t>{style["no"]}</a:t></a:fld>')
        else:
            body += run_xml(text, style, p.size, p.spc)
    return f'<a:p>{xml}{body}<a:endParaRPr lang="ru-RU" sz="{int(round(p.size * 100))}" dirty="0"/></a:p>'


def body_xml(paras, ins=(0, 0, 0, 0), anchor='t', wrap=True, tag='p:txBody'):
    l, t, r, b = (emu(v) for v in ins)
    body = (f'<a:bodyPr wrap="{"square" if wrap else "none"}" lIns="{l}" tIns="{t}" rIns="{r}" bIns="{b}" rtlCol="0" anchor="{anchor}">'
            '<a:normAutofit/></a:bodyPr>')
    return f'<{tag}>{body}<a:lstStyle/>{"".join(para_xml(p) for p in paras)}</{tag}>'


NS = ('xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"')
GROUP = ('<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>'
         '<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>')
XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'


class Slide:
    def __init__(self, kind, bg=CREAM):
        self.kind, self.bg, self.shapes, self.notes = kind, bg, [], ''
        self.title_text = ''
        self.size = None            # chosen body size, for the report

    def shape(self, name, x, y, w, h, paras=None, geom='rect', radius=8.0, fill=None, line=None, ins=(0, 0, 0, 0), anchor='t', wrap=True, title=False):
        no = len(self.shapes) + 2
        ph = '<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr>' if title else (
            f'<p:cNvSpPr{" txBox=" + chr(34) + "1" + chr(34) if not fill and paras else ""}/><p:nvPr/>')
        adj = ''
        if geom == 'roundRect':
            adj = f'<a:gd name="adj" fmla="val {min(50000, int(radius / min(w, h) * 100000))}"/>'
        xml = (f'<p:sp><p:nvSpPr><p:cNvPr id="{no}" name="{escape(name)} {no}"/>{ph}</p:nvSpPr><p:spPr><a:xfrm><a:off x="{emu(x)}" y="{emu(y)}"/>'
               f'<a:ext cx="{emu(w)}" cy="{emu(h)}"/></a:xfrm><a:prstGeom prst="{geom}"><a:avLst>{adj}</a:avLst></a:prstGeom>')
        xml += color_xml(fill) if fill else '<a:noFill/>'
        xml += f'<a:ln w="6350">{color_xml(line)}<a:prstDash val="solid"/></a:ln>' if line else '<a:ln><a:noFill/></a:ln>'
        xml += '</p:spPr>'
        xml += body_xml(paras, ins, anchor, wrap) if paras else '<p:txBody><a:bodyPr rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:endParaRPr lang="ru-RU" dirty="0"/></a:p></p:txBody>'
        self.shapes.append(xml + '</p:sp>')

    def table(self, x, y, widths, rows, heights, margins):
        no = len(self.shapes) + 2
        mx, my = margins
        edge = ''.join(f'<a:{side} w="9525" cap="flat" cmpd="sng" algn="ctr">{color_xml(GRID)}<a:prstDash val="solid"/></a:{side}>' for side in ('lnL', 'lnR', 'lnT', 'lnB'))
        xml = (f'<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="{no}" name="Table {no}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>'
               f'<p:xfrm><a:off x="{emu(x)}" y="{emu(y)}"/><a:ext cx="{sum(emu(w) for w in widths)}" cy="{sum(emu(h) for h in heights)}"/></p:xfrm>'
               '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>')
        xml += ''.join(f'<a:gridCol w="{emu(w)}"/>' for w in widths) + '</a:tblGrid>'
        for i, (row, h) in enumerate(zip(rows, heights)):
            xml += f'<a:tr h="{emu(h)}">'
            for para in row:
                xml += (f'<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>{para_xml(para)}</a:txBody>'
                        f'<a:tcPr marL="{emu(mx)}" marR="{emu(mx)}" marT="{emu(my)}" marB="{emu(my)}" anchor="ctr">{edge}{color_xml(HEAD if i == 0 else WHITE)}</a:tcPr></a:tc>')
            xml += '</a:tr>'
        self.shapes.append(xml + '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>')

    def xml(self):
        return (f'{XML}<p:sld {NS}><p:cSld><p:bg><p:bgPr>{color_xml(self.bg)}<a:effectLst/></p:bgPr></p:bg><p:spTree>{GROUP}{"".join(self.shapes)}'
                '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>')


# ---------------------------------------------------------------- blocks: measured at a body size s, then stacked
class Block:
    def natural(self, s):
        raise NotImplementedError

    def stretch(self, s):
        return 0.0

    def draw(self, sl, x, y, w, h, s):
        raise NotImplementedError


class Strip(Block):
    """One full-width card: white (example), red (warning), sand (advice)."""
    TONES = {'white': (WHITE, LINE, INK), 'red': (RED, None, WHITE), 'sand': (SAND, None, INK)}

    def __init__(self, texts, tone='white', label=None, delta=0.0, bold=False, center=False):
        self.texts, self.tone, self.label, self.delta, self.bold, self.center = texts, tone, label, delta, bold, center

    def paras(self, s, width):
        color = self.TONES[self.tone][2]
        paras = []
        for i, text in enumerate(self.texts):
            runs = text if isinstance(text, list) else rich(text, color, self.bold)
            if self.label and i == 0:
                runs = [(self.label + ' ', {'b': True, 'color': TEAL if self.tone != 'red' else WHITE})] + runs
            paras.append(Para(runs, s + self.delta, before=s * 0.3 if i else 0))
        return paras

    def natural(self, s):
        return paras_height(self.paras(s, WIDTH), WIDTH - 32) + s * 0.95

    def stretch(self, s):
        return s * 1.2

    def draw(self, sl, x, y, w, h, s):
        fill, line, _ = self.TONES[self.tone]
        sl.shape('Strip', x, y, w, h, self.paras(s, w), 'roundRect', 7, fill, line, (16, 3, 16, 3), 'ctr')


class Cards(Block):
    """Two (or more) cards side by side: heading and lines. tone: white, sand, red, green."""
    TONES = {'white': (WHITE, LINE), 'sand': (SAND, None), 'red': (PINK, RED), 'green': (MINT, GREEN)}

    def __init__(self, cards, aligned=False, delta=0.0, spread=0.42, bullets=True, grow=2.6):
        self.cards, self.aligned, self.delta, self.spread, self.bullets, self.grow = cards, aligned, delta, spread, bullets, grow
        self.w = (WIDTH - GAP2 * (len(cards) - 1)) / len(cards)

    def paras(self, s, extra=0.0):
        body, inner = s + self.delta, self.w - 32
        columns, wraps = [], False
        for card in self.cards:
            items = [i if isinstance(i, list) else rich(i) for i in card['items']]
            columns.append([Para(r, body) for r in items])
            wraps = wraps or any(p.lines(inner) > 1 for p in columns[-1])
        result = []
        most = [max(c[i].lines(inner) for c in columns if i < len(c)) for i in range(max(map(len, columns)))]
        for card, items in zip(self.cards, columns):
            for i, p in enumerate(items):
                p.bullet = self.bullets and wraps and len(items) > 1 and not self.aligned
                p.indent = round(body * 0.85, 1) if p.bullet else 0.0
                p.before = body * self.spread + extra
                if self.aligned:
                    p.after = (most[i] - p.lines(inner)) * p.lead
            head = [Para([(tidy(card['head']), {'b': True, 'color': INK})], round(body * 1.12, 1))] if card.get('head') else []
            result.append(head + items)
        return result

    def natural(self, s):
        return max(paras_height(c, self.w - 32) for c in self.paras(s)) + s * 1.5

    def lines_count(self):
        return max(len(c['items']) for c in self.cards)

    def stretch(self, s):
        return s * self.grow + self.lines_count() * s * 0.35

    def draw(self, sl, x, y, w, h, s):
        spare = h - self.natural(s)
        extra = min(spare * 0.7 / max(self.lines_count(), 1), s * 0.6)
        columns = self.paras(s, extra)
        pad = (h - max(paras_height(c, self.w - 32) for c in columns)) / 2
        for card, paras in zip(self.cards, columns):
            fill, line = self.TONES[card.get('tone', 'white')]
            sl.shape('Card', x, y, self.w, h, paras, 'roundRect', 8, fill, line, (16, pad, 16, 2))
            x += self.w + GAP2


class Grid(Block):
    """Key/value table as small cards, two in a row."""
    def __init__(self, rows):
        self.rows = [rows[i:i + 2] for i in range(0, len(rows), 2)]

    def paras(self, cell, s):
        return [Para(rich(cell[0], INK, True), s), Para(rich(' '.join(cell[1:]), MUTED), s, before=s * 0.12)]

    def row_height(self, row, s):
        return max(paras_height(self.paras(c, s), HALF - 32) for c in row) + s * 0.9

    def natural(self, s):
        return sum(self.row_height(r, s) for r in self.rows) + 10 * (len(self.rows) - 1)

    def stretch(self, s):
        return len(self.rows) * s * 2.2

    def draw(self, sl, x, y, w, h, s):
        spare = (h - self.natural(s)) / len(self.rows)
        for row in self.rows:
            rh = self.row_height(row, s) + spare
            for i, cell in enumerate(row):
                sl.shape('Card', x + i * (HALF + GAP2), y, HALF, rh, self.paras(cell, s), 'roundRect', 8, WHITE, LINE, (16, 2, 16, 2), 'ctr')
            y += rh + 10


class Table(Block):
    def __init__(self, head, rows, delta=0.0):
        self.head, self.rows, self.delta = head, rows, delta
        self.bold_first = not any('**' in r[0] for r in rows)

    def cells(self, s):
        size = s + self.delta
        table = [[Para(rich(c, INK, True), size, 1.22) for c in self.head]]
        for row in self.rows:
            table.append([Para(rich(c, INK, self.bold_first and i == 0), size, 1.22) for i, c in enumerate(row)])
        return table

    def layout(self, s):
        mx, my = 9.0, s * 0.27
        cells = self.cells(s)
        count = len(self.head)
        need = [max(r[c].natural() for r in cells) + 2 * mx + 3 for c in range(count)]
        if sum(need) <= WIDTH:
            spare = (WIDTH - sum(need))
            base = [n + spare * (0.5 / count + 0.5 * n / sum(need)) for n in need]
            widths = base
        else:                                        # narrow columns keep their width, the wide ones share the rest
            widths, left, open_cols = [0.0] * count, WIDTH, list(range(count))
            while open_cols:
                fair = left / len(open_cols)
                small = [c for c in open_cols if need[c] <= fair]
                if not small:
                    total = sum(need[c] for c in open_cols)
                    for c in open_cols:
                        widths[c] = left * need[c] / total
                    break
                for c in small:
                    widths[c] = need[c]
                    left -= need[c]
                    open_cols.remove(c)
            widths[-1] += WIDTH - sum(widths)
        heights = [max(p.lines(widths[c] - 2 * mx) for c, p in enumerate(r)) * r[0].lead + 2 * my + 1 for r in cells]
        return cells, widths, heights, (mx, my)

    def natural(self, s):
        return sum(self.layout(s)[2])

    def stretch(self, s):
        return (len(self.rows) + 1) * s * 0.95

    def draw(self, sl, x, y, w, h, s):
        cells, widths, heights, margins = self.layout(s)
        spare = (h - sum(heights)) / len(heights)
        sl.table(x, y, widths, cells, [v + spare for v in heights], margins)


class Numbered(Block):
    """White card with a dark circle and a step."""
    def __init__(self, no, text):
        self.no, self.text = no, text

    def para(self, s):
        return Para(rich(self.text), s)

    def natural(self, s):
        return max(self.para(s).height(WIDTH - 70) + s * 1.0, 42.5)

    def stretch(self, s):
        return s * 1.2

    def draw(self, sl, x, y, w, h, s):
        sl.shape('Card', x, y, w, h, [self.para(s)], 'roundRect', 8, WHITE, LINE, (54, 3, 16, 3), 'ctr')
        sl.shape('Circle', x + 14, y + h / 2 - 14, 28, 28, [Para([(str(self.no), {'b': True, 'color': AMBER})], 15, 1.2, align='ctr')], 'ellipse', fill=INK, anchor='ctr')


class Question(Block):
    """Question card: bold sentence, then options in columns; or a base word on the right."""
    def __init__(self, no, text, options=None, base=None, grow=1.5):
        self.no, self.text, self.options, self.base, self.grow = no, text, options, base, grow

    def option_rows(self, s):
        size = s - 1
        names = [f'{chr(65 + i)}) {o}' for i, o in enumerate(self.options)]
        longest = max(text_width(n, size) for n in names) + 14
        inner = WIDTH - 32
        for cols in (len(names), 3, 2, 1):
            if cols <= len(names) and longest <= inner / cols and not (len(names) == 4 and cols == 3):
                break
        step = inner / cols
        rows = [names[i:i + cols] for i in range(0, len(names), cols)]
        return [Para('\t'.join(r), size, 1.3, before=s * (0.32 if i == 0 else 0.1), tabs=[step * k for k in range(1, cols)] or None) for i, r in enumerate(rows)]

    def right(self, s):
        return text_width(self.base, s - 2, True, 0.6) + 26 if self.base else 0.0

    def paras(self, s):
        lead = f'{self.no}. ' if self.no else ''
        paras = [Para([(lead, {'b': True, 'color': TEAL})] * bool(lead) + rich(self.text, INK, True), s)]
        if self.options:
            paras += self.option_rows(s)
        return paras

    def inner(self, s):
        return WIDTH - 32 - (self.right(s) + 12 if self.base else 0)

    def natural(self, s):
        return paras_height(self.paras(s), self.inner(s)) + s * 1.05

    def stretch(self, s):
        return s * self.grow

    def draw(self, sl, x, y, w, h, s):
        right = self.right(s)
        sl.shape('Question', x, y, w, h, self.paras(s), 'roundRect', 8, WHITE, LINE, (16, 3, w - 16 - self.inner(s), 3), 'ctr')
        if self.base:
            th = (s - 2) * 1.75
            sl.shape('Base word', x + w - right - 14, y + (h - th) / 2, right, th, [Para([(self.base, {'b': True, 'color': TEAL})], s - 2, 1.2, align='ctr', spc=0.6)],
                     'roundRect', 6, SAND, None, anchor='ctr', wrap=False)


class Pill(Block):
    """Green answer pill."""
    def __init__(self, text):
        self.text = plain(text)

    def para(self, s):
        return Para([(tidy(self.text), {'b': True, 'color': WHITE})], s, align='ctr')

    def natural(self, s):
        return self.para(s).height(WIDTH - 36) + s * 0.65

    def draw(self, sl, x, y, w, h, s):
        p = self.para(s)
        width = min(w, p.natural() + 38)
        sl.shape('Answer', x, y, width, h, [p], 'roundRect', h / 2 if p.lines(w - 36) == 1 else 12, GREEN, None, (16, 0, 16, 0), 'ctr', wrap=p.lines(w - 36) > 1)


class Example(Block):
    """Format slide: sentence on the left, green answer on the right (or below when it is long)."""
    def __init__(self, text, answer, options=None):
        self.text, self.answer, self.options = text, answer, options

    def parts(self, s):
        q = [Para(rich(self.text, INK, True), s)]
        if self.options:
            q += Question(None, '', self.options).option_rows(s)
        a = Para([(tidy(plain(self.answer)), {'b': True, 'color': WHITE})], s - 2, align='ctr')
        return q, a, q[0].natural() + a.natural() + 36 + 50 <= WIDTH

    def natural(self, s):
        q, a, side = self.parts(s)
        h = paras_height(q, WIDTH - 32) + s * (1.5 if self.options else 0.95)
        return max(h, a.lead + s * 1.2) if side else h + a.height(WIDTH - 72) + s * 1.1

    def stretch(self, s):
        return s * 0.8

    def draw(self, sl, x, y, w, h, s):
        q, a, side = self.parts(s)
        ph = a.height(w - 72) + s * 0.55
        if side:
            pw = a.natural() + 32
            text = paras_height(q, w - 32)
            sl.shape('Example', x, y, w, h, q, 'roundRect', 8, WHITE, LINE, (16, 3, 16 if self.options else pw + 24, 3), 'ctr')
            sl.shape('Answer', x + w - pw - 12, y + (h - text + q[0].lead - ph) / 2, pw, ph, [a], 'roundRect', ph / 2, GREEN, None, anchor='ctr', wrap=False)
        else:
            pw = min(w - 32, a.natural() + 34)
            spare = h - self.natural(s)
            sl.shape('Example', x, y, w, h, q, 'roundRect', 8, WHITE, LINE, (16, s * 0.45 + spare / 3, 16, 0), 't')
            sl.shape('Answer', x + 16, y + h - ph - s * 0.55 - spare / 3, pw, ph, [a], 'roundRect', ph / 2, GREEN, None, anchor='ctr', wrap=False)


class Muted(Block):
    def __init__(self, text, delta=-2.0):
        self.text, self.delta = text, delta

    def para(self, s):
        return Para(rich(self.text, MUTED), max(s + self.delta, 13))

    def natural(self, s):
        return self.para(s).height(WIDTH)

    def draw(self, sl, x, y, w, h, s):
        sl.shape('Hint', x, y, w, h, [self.para(s)])


def fit_size(blocks, height, smax, smin=14.0, gap=11.0):
    s = smax
    while s > smin and sum(b.natural(s) for b in blocks) + gap * (len(blocks) - 1) > height:
        s -= 0.5
    return s


def stack(sl, blocks, top, smax, smin=14.0, bottom=BOTTOM, size=None, gap=11.0):
    """Largest size that fits; the spare height goes into the blocks and the gaps."""
    height = bottom - top
    s = size or fit_size(blocks, height, smax, smin, gap)
    natural = [b.natural(s) for b in blocks]
    spare = height - sum(natural) - gap * (len(blocks) - 1)
    if spare < -0.5:
        raise SystemExit(f'{sl.kind}: «{sl.title_text}» does not fit at {s} pt (over by {-spare:.0f} pt)')
    room = [b.stretch(s) for b in blocks]
    share = min(1.0, spare * 0.9 / sum(room)) if sum(room) else 0.0
    spare -= share * sum(room)
    if len(blocks) > 1:
        gap += min(6.0, spare / (len(blocks) - 1))
    y = top
    for b, h, r in zip(blocks, natural, room):
        h += share * r
        b.draw(sl, LEFT, y, WIDTH, h, s)
        y += h + gap
    sl.size = s


# ---------------------------------------------------------------- slide frames
def title_size(text, width, sizes=(28, 26, 24, 22)):
    for size in sizes:
        if text_width(text, size, True) <= width:
            return size
    raise SystemExit(f'title too long: {text}')


def frame(kind, kicker, title, bg=CREAM, pill=None, label=None):
    """Header of a content slide: teal line or coloured pill above, or a plain title with a label on the right."""
    sl = Slide(kind, bg)
    title = tidy(plain(title))
    sl.title_text = title
    if pill:
        color, ink = pill
        w = text_width(kicker, 12, True, 1.0) + 20
        sl.shape('Kicker', LEFT, 64, w, 20.4, [Para([(kicker, {'b': True, 'color': ink})], 12, 1.2, align='ctr', spc=1.0)], 'roundRect', 10.2, color, anchor='ctr', wrap=False)
        top = 95.4
    elif kicker:
        sl.shape('Kicker', LEFT, 64, 700, 18.2, [Para([(kicker, {'b': True, 'color': TEAL})], 12, 1.35, spc=1.5)])
        top = 91.2
    else:
        lw = text_width(label or '', 13) + 4 if label else 0
        size = title_size(title, WIDTH - (lw + 20 if label else 0), (24, 23, 22, 21, 20, 19, 18))
        sl.shape('Title', LEFT, 64, WIDTH - (lw + 16 if label else 120 if bg == SAND else 0), 30, [Para([(title, {'b': True, 'color': INK})], size, 1.15)], title=True, anchor='b')
        if label:
            sl.shape('Label', LEFT + WIDTH - lw, 74.5, lw, 17.6, [Para([(label, {'color': MUTED})], 13, 1.35, align='r')], wrap=False)
        return sl
    if title:
        size = title_size(title, WIDTH)
        sl.shape('Title', LEFT, top, WIDTH, 32.8, [Para([(title, {'b': True, 'color': INK})], size, 30.8 / size)], title=True)
    return sl


def dark(kind, kicker, lines, sub, big=52.0):
    sl = Slide(kind, INK)
    sl.title_text = ' '.join(lines)
    size = big
    while max(text_width(t, size, True) for t in lines) > WIDTH:
        size -= 1
    head = [Para([(t, {'b': True, 'color': CREAM})], size, 1.08) for t in lines]
    text = Para(rich(sub, PALE), 18, 1.35)
    hh, sh = paras_height(head, WIDTH), text.height(720)
    y = (500 - (18 + 10 + hh + 12 + sh)) / 2
    sl.shape('Kicker', LEFT, y, WIDTH, 18.2, [Para([(kicker, {'b': True, 'color': AMBER})], 12, 1.35, spc=1.5)])
    sl.shape('Title', LEFT, y + 28, WIDTH, hh + 2, head, title=True)
    sl.shape('Subtitle', LEFT, y + 28 + hh + 14, 720, sh + 2, [text])
    return sl


def upper_first(text):
    return re.sub('^«?[а-яё]', lambda m: m.group().upper(), text)


def count_word(n, one, few, many):
    if n % 10 == 1 and n % 100 != 11:
        return f'{n}{NB}{one}'
    return f'{n}{NB}{few}' if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else f'{n}{NB}{many}'


# ---------------------------------------------------------------- what the topic files do not contain
DECKS = {
    'a6': {
        'file': 'ЦТ · Часть А · A6 местоимения, сравнение, союзы.pptx', 'part': 'А', 'code': 'A6',
        'title': ['A6: местоимения,', 'сравнение, союзы'],
        'sub': 'Some и any, few и little, степени сравнения, although и despite, вопросы с хвостиком. Правила, ловушки, алгоритм, {items} заданий в формате ЦТ и {drills} упражнения с ответами.',
        'about': 'Формат: предложение с пропуском и четыре варианта ответа (в некоторых сборниках их пять). Номер задания и точный вид уточняйте по спецификации текущего года на rikc.by.',
        'given': 'Предложение с одним пропуском и четыре или пять вариантов ответа.',
        'need': 'Выбрать один вариант, верный и по грамматике, и по смыслу. За верный ответ 1 балл.',
        'facts': 'Что проверяют',
        'howto': ['Шесть шагов: тема по вариантам, соседи пропуска, проверка.', 'местоимения, сравнение, союзы, хвостики.'],
        'tip': 'Совет: сначала правило и ловушка, потом разбор. Набор давайте на время, около минуты на задание, а ключ открывайте после ответов.',
        'rules': 'Местоимения и определители, степени сравнения, союзы, вопросы с хвостиком и ответы So do I, Neither do I.',
        'traps': 'Двенадцать мест, где подводит русский язык или похожее слово: few и a few, other и another, so и such, despite и although.',
        'task': 'выберите один вариант', 'drill': 'выберите верное слово',
        'final': 'A6 освоено', 'bye': 'Повторите шпаргалки, решайте наборы на время и возвращайтесь к ловушкам: в A6 чаще всего ошибаются в мелочах.',
    },
    'b1-b3': {
        'file': 'ЦТ · Часть В · B1–B3 предлоги.pptx', 'part': 'В', 'code': 'B1–B3',
        'title': ['B1–B3:', 'предлоги'],
        'sub': 'Управление глаголов, прилагательных и существительных, время, место, движение, фразовые глаголы. Правила, ловушки, алгоритм, {items} заданий в формате ЦТ и {drills} упражнения с ответами.',
        'about': 'Формат: предложение с одним пропуском без вариантов ответа, нужно вписать предлог или частицу фразового глагола. Номера заданий и точный вид уточняйте по спецификации текущего года на rikc.by.',
        'howto': ['Шесть шагов: найти «хозяина» пропуска, выбрать, проверить.', 'время, место, движение, управление, выражения, фразовые глаголы.'],
        'tip': 'Совет: учите предлог вместе с его словом (wait for, good at) и просите назвать «хозяина» пропуска вслух.',
        'rules': 'Время, место и движение, управление глаголов, прилагательных и существительных, устойчивые выражения, фразовые глаголы.',
        'traps': 'Двенадцать мест, где подводит русский язык: wait for, depend on, married to, arrive in и at, by и until, in time и on time.',
        'task': 'впишите одно слово', 'drill': 'впишите одно слово',
        'final': 'B1–B3 освоены', 'bye': 'Повторите шпаргалки и ведите свой список пар «слово + предлог»: в части В нет вариантов, помогает только память.',
    },
    'b4-b8': {
        'file': 'ЦТ · Часть В · B4–B8 пропуски в тексте.pptx', 'part': 'В', 'code': 'B4–B8',
        'title': ['B4–B8:', 'пропуски в тексте'],
        'sub': 'Вспомогательные глаголы, местоимения, артикли, союзы и устойчивые сочетания в связном тексте. Правила, ловушки, алгоритм, {texts} текстов с {items} пропусками и {drills} упражнения с ответами.',
        'about': 'Формат: связный текст с пятью пропусками, в каждый нужно вписать одно слово без вариантов ответа. Номера заданий и точный вид уточняйте по спецификации текущего года на rikc.by.',
        'given': 'Связный текст с пятью пропусками. Вариантов ответа нет.',
        'need': 'Вписать в каждый пропуск одно слово, подходящее по грамматике и по смыслу.',
        'facts': 'Что важно знать',
        'howto': ['Шесть шагов: сначала весь текст, потом соседи пропуска.', 'помощники глагола, местоимения, артикли, союзы, сочетания.'],
        'tip': 'Совет: дайте прочитать текст целиком за минуту, спросите, о чём он, и только потом заполняйте пропуски.',
        'rules': 'Помощники глагола, артикли и количество, местоимения, относительные слова и союзы, устойчивые сочетания.',
        'traps': 'Двенадцать похожих слов, которые путают в тексте: few и a few, which и what, despite и although, either и neither, its и their.',
        'task': 'впишите одно слово', 'drill': 'одно слово',
        'final': 'B4–B8 освоены', 'bye': 'Повторите шпаргалки, читайте текст целиком до первого ответа и после последнего: половина ошибок видна при перечитывании.',
    },
    'b9-b18': {
        'file': 'ЦТ · Часть В · B9–B18 лишнее слово.pptx', 'part': 'В', 'code': 'B9–B18',
        'title': ['B9–B18:', 'лишнее слово'],
        'sub': 'Лишний артикль, предлог, вспомогательный глагол, двойное сравнение, повтор подлежащего. Правила, ловушки, алгоритм, {items} заданий в формате ЦТ и {drills} упражнения с ответами.',
        'about': 'Формат: строки связного текста или отдельные предложения, в каждой строке одно лишнее слово, его нужно выписать. Номера заданий и точный вид уточняйте по спецификации текущего года на rikc.by.',
        'howto': ['Шесть шагов: смысл, глаголы, мелкие слова, проверка.', 'лишние глаголы, предлоги, артикли, союзы, повторы.'],
        'tip': 'Совет: просите не только назвать лишнее слово, но и прочитать предложение без него: оно должно звучать безупречно.',
        'rules': 'Лишние вспомогательные глаголы, to и предлоги, артикли, двойное сравнение, два союза, повтор подлежащего.',
        'traps': 'Двенадцать мест, где легко вычеркнуть нужное слово: to после ought, of после in spite, предлог после listen, more перед useful.',
        'task': 'выпишите лишнее слово', 'drill': 'выпишите лишнее слово',
        'final': 'B9–B18 освоены', 'bye': 'Повторите шпаргалки и проверяйте себя вслух: без лишнего слова предложение звучит правильно, без нужного разваливается.',
    },
    'b19-b22': {
        'file': 'ЦТ · Часть В · B19–B22 словообразование.pptx', 'part': 'В', 'code': 'B19–B22',
        'title': ['B19–B22:', 'словообразование'],
        'sub': 'Суффиксы и приставки, отрицание по смыслу, множественное число, наречия и орфография. Правила, ловушки, алгоритм, {items} заданий в формате ЦТ и {drills} упражнения с ответами.',
        'about': 'Формат: предложения или короткий текст с пропусками, рядом слово заглавными буквами, от него нужно образовать новое. Номера заданий и точный вид уточняйте по спецификации текущего года на rikc.by.',
        'howto': ['Восемь шагов: часть речи, суффикс, смысл, написание.', 'суффиксы частей речи, приставки, число, орфография.'],
        'tip': 'Совет: перед каждым ответом спрашивайте: какая часть речи, нет ли отрицания, единственное или множественное число?',
        'rules': 'Существительные, прилагательные, наречия и глаголы, отрицательные приставки, числительные, множественное число и орфография.',
        'traps': 'Двенадцать мест, где теряют баллы: пропущенное отрицание, забытое множественное число, hard и hardly, fourty вместо forty.',
        'task': 'образуйте слово', 'drill': 'образуйте слово',
        'final': 'B19–B22 освоены', 'bye': 'Повторите шпаргалки и ведите свой список слов по семьям: happy, unhappy, happiness, happily.',
    },
}

# Lists that become two cards: heading and numbers of the lines; lines not named go to a separate strip.
CARDS = {
    ('a6', 'algorithm-3'): (('Время и ответ', [0, 1]), ('На что смотреть', [2, 3, 4])),
    ('a6', 'rule-7'): (('Каждый и весь', [0, 1, 2, 3]), ('none, no и every с числом', [4, 5, 6])),
    ('a6', 'rule-8'): (('Когда нужно -self', [0, 1, 2]), ('Когда -self не нужно', [3, 4, 5])),
    ('a6', 'rule-9'): (('as … as и not so … as', [0, 1]), ('twice as … as, the same as', [2, 3])),
    ('a6', 'rule-11'): (('Чем усилить', [0, 1, 2]), ('very и by far', [3, 4])),
    ('a6', 'rule-14'): (('Причина и следствие', [0, 1, 2]), ('Цель: чтобы', [3, 4])),
    ('a6', 'rule-17'): (('Общее правило', [0, 1, 2]), ('Особые случаи', [3, 4, 5, 6])),
    ('b1-b3', 'algorithm-3'): (('Как записать ответ', [0, 1, 2]), ('Что проверить', [3, 4])),
    ('b1-b3', 'rule-transport'): (('on: пешком и внутри', [0, 1]), ('in и глагол get', [2, 3])),
    ('b1-b3', 'rule-verb-other'): (('of, in, at', [0, 1, 2]), ('from, with', [3, 4])),
    ('b1-b3', 'rule-adj-other'): (('in, for, to, with', [0, 1, 2, 3]), ('about, on, from', [4, 5, 6])),
    ('b1-b3', 'rule-noun'): (('for, to, in', [0, 1, 2]), ('on, of, between', [3, 4, 5])),
    ('b1-b3', 'rule-phrases-at-by'): (('Выражения с at', [0, 1]), ('Выражения с by', [2, 3, 4])),
    ('b1-b3', 'rule-phrases-in-on'): (('Выражения с in и on', [0, 1, 2, 3]), ('for, from … to и другие', [4, 5, 6])),
    ('b1-b3', 'rule-phrasal-other'): (('after, for, on', [0, 1, 2]), ('down, over, across, with', [3, 4, 5])),
    ('b4-b8', 'rule-2'): (('Процесс и пассив', [0, 1]), ('be, been или being', [2, 3, 4])),
    ('b4-b8', 'rule-4'): (('will, would, would rather', [0, 1, 4]), ('Другие модальные', [2, 3, 5])),
    ('b4-b8', 'rule-5'): (('Хвостик вопроса', [0, 3]), ('«Я тоже» и «я тоже не»', [1, 2])),
    ('b4-b8', 'rule-7'): (('Выражения с a', [0, 1, 5]), ('Выражения с the', [2, 3, 4])),
    ('b4-b8', 'rule-9'): (('much, many и some', [0, 5, 1]), ('any, no, none', [2, 3, 4])),
    ('b4-b8', 'rule-10'): (('Другой и другие', [0, 1, 2, 3]), ('Каждый, оба, ни один', [4, 5, 6])),
    ('b4-b8', 'rule-12'): (('it и there', [0, 1, 2]), ('something, anything, nobody', [3, 4, 5])),
    ('b4-b8', 'rule-14'): (('Причина и уступка', [0, 1, 2]), ('Контраст и дополнение', [3, 4, 5])),
    ('b4-b8', 'rule-15'): (('Время', [0, 1, 2]), ('Условие и цель', [3, 4])),
    ('b4-b8', 'rule-17'): (('make, do, take', [0, 1, 2]), ('pay, give, tell, say', [3, 4, 5])),
    ('b4-b8', 'rule-18'): (('Готовые выражения', [0, 1, 2]), ('Конструкции с to', [3, 4, 5])),
    ('b9-b18', 'algorithm-3'): (('Как записать ответ', [0, 1, 4]), ('Что вычёркивать', [2, 3])),
    ('b9-b18', 'rule-time-place'): (('Наречия места и времени', [0, 2]), ('Сочетания о времени', [1, 3])),
    ('b9-b18', 'rule-that-what'): (('Лишнее that', [1, 2]), ('Лишнее what', [0, 3])),
    ('b19-b22', 'algorithm-3'): (('Время и ответ', [0, 2, 4]), ('Что проверить', [1, 3])),
}
# Key/value tables that are drawn as small cards, and tables whose two columns are parallel lists.
GRIDS = {('a6', 'rule-16'), ('b4-b8', 'rule-13'), ('b9-b18', 'rule-to-verbs'), ('b9-b18', 'rule-article-the'),
         ('b19-b22', 'rule-people'), ('b19-b22', 'rule-al-ic'), ('b19-b22', 'rule-adverbs'), ('b19-b22', 'rule-verbs'), ('b19-b22', 'rule-plural')}
COLUMNS = {('b1-b3', 'rule-verb-on-to'), ('b1-b3', 'rule-verb-for-about'), ('b1-b3', 'rule-adj-at-of'), ('b19-b22', 'rule-ed-ing')}


# ---------------------------------------------------------------- theory blocks -> slide blocks
def deep(value):
    """vy() on every string of a block."""
    if isinstance(value, str):
        return vy(value)
    if isinstance(value, list):
        return [deep(v) for v in value]
    if isinstance(value, dict):
        return {k: deep(v) for k, v in value.items()}
    return value


def example_line(item):
    runs = rich(item['en'], INK)
    ru = ' · '.join(x for x in (item.get('ru'), item.get('note')) if x)
    return runs + ([(f'{NB}— {tidy(ru)}', {'color': MUTED})] if ru else [])


def note_block(b):
    if b['tone'] == 'warn':
        return Strip([b['text']], 'red')
    return Strip([b['text']], 'sand', label='Совет:' if b['tone'] == 'tip' else 'На заметку:')


def cards_from_list(key, items):
    plan, used, cards = CARDS[key], set(), []
    for head, numbers in plan:
        used.update(numbers)
        cards.append({'head': head, 'items': [items[i] for i in numbers]})
    rest = [t for i, t in enumerate(items) if i not in used]
    return [Cards(cards)] + ([Strip(rest)] if rest else [])


def theory_blocks(key, blocks):
    # neighbouring paragraphs make one list
    merged = []
    for b in blocks:
        if b['t'] == 'p' and merged and merged[-1]['t'] == 'p':
            merged[-1] = {'t': 'list', 'items': [merged[-1]['text'], b['text']], 'from': 'p'}
        elif b['t'] == 'p' and merged and merged[-1].get('from') == 'p':
            merged[-1]['items'].append(b['text'])
        else:
            merged.append(dict(b))
    result, i = [], 0
    has_table = any(b['t'] == 'table' for b in merged)
    while i < len(merged):
        b = merged[i]
        following = merged[i + 1] if i + 1 < len(merged) else {'t': None}
        if b['t'] == 'p':
            result.append(Strip([b['text']]))
        elif b['t'] == 'list':
            if key in CARDS and len(b['items']) > 2:
                result += cards_from_list(key, b['items'])
            elif not has_table and following['t'] == 'examples' and len(b['items']) > 1:
                result.append(Cards([{'head': 'Правило', 'items': b['items']}, {'head': 'Примеры', 'items': [example_line(x) for x in following['items']]}]))
                i += 1
            elif len(b['items']) > 1:
                result.append(Cards([{'items': b['items']}]))
            else:
                result.append(Strip(b['items']))
        elif b['t'] == 'table':
            head, rows = b['head'], b['rows']
            if key in GRIDS:
                result.append(Grid(rows))
            elif key in COLUMNS:
                cols = [[r[c] for r in rows if r[c]] for c in (0, 1)]
                result.append(Cards([{'head': head[c], 'items': cols[c]} for c in (0, 1)], aligned=len(cols[0]) == len(cols[1])))
            elif head == ['Лишнее', 'Верно']:
                wrong = [rich(r[0], RED, False, {'strike': True}) for r in rows]
                right = [rich(r[1], GREEN, True) for r in rows]
                result.append(Cards([{'head': head[0], 'items': wrong, 'tone': 'red'}, {'head': head[1], 'items': right, 'tone': 'green'}], aligned=True))
            else:
                result.append(Table(head, rows))
        elif b['t'] == 'examples':
            result.append(Strip([example_line(x) for x in b['items']]))
        elif b['t'] == 'note':
            result.append(note_block(b))
        else:
            raise SystemExit(f'{key}: block {b["t"]} is not supported')
        i += 1
    return result


# ---------------------------------------------------------------- the deck
class Deck:
    def __init__(self, topic_id):
        self.id, self.cfg = topic_id, DECKS[topic_id]
        self.topic = json.loads((TOPICS / f'{topic_id}.json').read_text(encoding='utf-8'))
        self.slides, self.sections = [], []
        for t in self.topic['theory']:
            t['title'] = vy(t['title'])
            t['blocks'] = deep(t['blocks'])
        self.sets = [s for s in self.topic['sets'] if s['id'].startswith('set')]
        self.drills = [s for s in self.topic['sets'] if s['id'].startswith('drill')]
        for s in self.sets + self.drills:
            s['title'] = ' · '.join(upper_first(t) for t in re.sub(r'^(Тренировка|Тренажёр)', 'Отработка', s['title']).split(' · '))
            for item in s['items']:
                item['why'] = vy(item['why'])
        self.build()

    def kind(self, name):
        return [t for t in self.topic['theory'] if t['kind'] == name]

    def add(self, slide, notes=''):
        no = len(self.slides) + 1
        slide.notes = notes
        color = 'A9B1C2' if slide.bg == INK else GREY
        c = self.cfg
        slide.shape('Footer', LEFT, FOOT, 500, 16.2, [Para([(f'ЦТ · Часть {c["part"]} · {c["code"]} · ', {'color': color}), ('{slide}', {'color': color, 'no': no})], 12, 1.35)])
        self.slides.append(slide)

    def section(self, title):
        self.sections.append((title, len(self.slides)))

    def block(self, no, title, text):
        self.section(f'{no}. {title}')
        self.add(dark('section', f'БЛОК {no}', [title], text, 44.0))

    # ------------------------------------------------------------ answers
    @staticmethod
    def answer(item):
        if item['type'] == 'choice':
            return item['options'][item['answer']]
        return ' / '.join(item['answers'][:3])

    def answer_label(self, item):
        text = self.answer(item)
        return f'{chr(65 + item["answer"])} · {text}' if item['type'] == 'choice' and len(item['options']) > 2 else text

    def explain(self, items, first=1):
        lines = []
        for n, item in enumerate(items, first):
            lines.append(f'{n}. {self.answer_label(item)} — {plain(item["why"])}')
            for option, why in zip(item.get('options', []), item.get('whyNot') or []):
                if why:
                    lines.append(f'   {option}: {plain(vy(why))}')
        return '\n'.join(lines)

    # ------------------------------------------------------------ slides
    def build(self):
        c, topic = self.cfg, self.topic
        numbers = {'items': sum(len(s['items']) for s in self.sets), 'drills': sum(len(s['items']) for s in self.drills),
                   'texts': sum(len(s.get('passages', {})) for s in self.sets)}
        rules, traps, examples = self.kind('rule'), self.kind('trap'), self.kind('example')
        sheets = self.kind('cheatsheet')
        self.section('Начало')
        self.add(dark('title', f'ЦТ / ЦЭ · АНГЛИЙСКИЙ ЯЗЫК · ЧАСТЬ {c["part"]}', c['title'], c['sub'].format(**numbers)), f'Колода для репетитора. {c["about"]}')
        self.howto(len(rules), len(traps), len(examples), numbers)
        self.format()

        steps = self.kind('algorithm')
        self.block(1, 'Алгоритм', f'{count_word(len(steps), "слайд", "слайда", "слайдов")}: порядок действий, проверка ответа и время на задание.')
        self.algorithm(steps)
        self.block(2, 'Правила', f'{count_word(len(rules), "слайд", "слайда", "слайдов")}. {c["rules"]}')
        for i, t in enumerate(rules, 1):
            sl = frame('rule', f'ПРАВИЛА · {i} ИЗ {len(rules)}', upper_first(t['title']))
            stack(sl, theory_blocks((self.id, t['id']), t['blocks']), TOP, 20)
            self.add(sl)
        self.block(3, 'Ловушки', c['traps'])
        for i, t in enumerate(traps, 1):
            self.trap(t, i, len(traps))
        self.block(4, 'Разборы заданий', f'{count_word(len(examples), "задание", "задания", "заданий")} в формате ЦТ. Каждое решаем по алгоритму: подсказка, правило, проверка.')
        for i, t in enumerate(examples, 1):
            self.example(t, i, len(examples))
        minutes = '10–12 минут' if self.id in ('a6', 'b1-b3') else '12–15 минут'
        self.block(5, 'Практика в формате ЦТ', f'{count_word(len(self.sets), "набор", "набора", "наборов")} по {len(self.sets[0]["items"])} заданий. После каждого набора идёт ключ, пояснения есть и в заметках. На набор отводите {minutes}.')
        self.practice()
        self.block(6, 'Отработка', f'{count_word(len(self.drills), "слайд", "слайда", "слайдов")} по {len(self.drills[0]["items"])} предложений: {count_word(numbers["drills"], "упражнение", "упражнения", "упражнений")}. Ответы идут после каждых двух слайдов.')
        self.drill()
        self.block(7, 'Шпаргалки', f'{count_word(len(sheets) + 1, "слайд", "слайда", "слайдов")} для быстрого повторения перед экзаменом.')
        self.cheatsheets(sheets, traps)
        self.section('Итог')
        self.add(dark('final', f'ЦТ / ЦЭ · АНГЛИЙСКИЙ ЯЗЫК · ЧАСТЬ {c["part"]}', [c['final']], c['bye']))

    def howto(self, rules, traps, examples, numbers):
        c = self.cfg
        practice = (f'{count_word(numbers["texts"], "текст", "текста", "текстов")} и {count_word(numbers["drills"], "упражнение", "упражнения", "упражнений")}.' if self.id == 'b4-b8' else
                    f'{count_word(numbers["items"], "задание", "задания", "заданий")} ({count_word(len(self.sets), "набор", "набора", "наборов")}) и {count_word(numbers["drills"], "упражнение", "упражнения", "упражнений")}.')
        cards = [('1 · Алгоритм', c['howto'][0]), ('2 · Правила', f'{count_word(rules, "слайд", "слайда", "слайдов")}: {c["howto"][1]}'),
                 ('3 · Ловушки и разборы', f'{count_word(traps, "ловушка", "ловушки", "ловушек")} и {count_word(examples, "разбор", "разбора", "разборов")} в формате ЦТ.'),
                 ('4 · Практика и упражнения', practice + ' Ключи после каждого набора.')]
        sl = frame('howto', 'КАК ПОЛЬЗОВАТЬСЯ КОЛОДОЙ', 'От алгоритма к практике')
        rows = [Cards([{'head': h, 'items': [t]} for h, t in cards[i:i + 2]], spread=0.3) for i in (0, 2)]
        stack(sl, rows + [Strip([c['tip']], 'sand')], TOP, 20)
        self.add(sl)

    def format(self):
        c = self.cfg
        t = self.kind('format')[0]
        given, need, facts, examples, note = c.get('given'), c.get('need'), [], [], None
        for b in t['blocks']:
            if b['t'] == 'p':
                text = b['text']
                if text.startswith('**Дано:**'):
                    given = upper_first(text[9:].strip())
                elif text.startswith('**Нужно:**'):
                    need = upper_first(text[10:].strip())
            elif b['t'] == 'list':
                facts = b['items']
            elif b['t'] == 'examples':
                for e in b['items']:
                    text, options, answer = e['en'], None, e.get('ru', '')
                    if ' → ' in text:
                        text, key = text.split(' → ')
                        answer = f'Ответ: {key} ({answer})'
                    m = re.search(r' \(([^()]+ / [^()]+)\)$', text)
                    if m:
                        text, options = text[:m.start()], m.group(1).split(' / ')
                    examples.append(Example(text, answer, options))
            elif b['t'] == 'note':
                note = b['text']
        sl = frame('format', 'ФОРМАТ ЗАДАНИЯ', t['title'])
        blocks = [Cards([{'head': 'Что дано', 'items': [given], 'tone': 'sand'}, {'head': 'Что нужно', 'items': [need], 'tone': 'sand'}], spread=0.25, grow=1.2)] + examples
        if len(facts) in (2, 3) and all(len(f) < 60 for f in facts):
            blocks.append(Cards([{'items': [f]} for f in facts], grow=1.0))
        elif len(facts) == 4:
            blocks.append(Cards([{'head': c['facts'], 'items': facts[:2]}, {'head': 'И ещё', 'items': facts[2:]}], grow=1.0, bullets=False))
        else:
            blocks.append(Cards([{'head': c.get('facts', 'Что важно знать'), 'items': facts}], grow=1.0))
        stack(sl, blocks + [Muted(note)], TOP, 19)
        self.add(sl, plain(note))

    def algorithm(self, steps):
        count = 0
        for t in steps:
            title = upper_first(re.sub(r'^(Шаги|Часть) [\d–]+: ', '', re.sub(r'^Тактика: ', '', t['title'])))
            ordered = next((b for b in t['blocks'] if b['t'] == 'list' and b.get('ordered')), None)
            blocks = []
            for b in t['blocks']:
                if b is ordered:
                    blocks += [Numbered(count + n, text) for n, text in enumerate(b['items'], 1)]
                else:
                    blocks += theory_blocks((self.id, t['id']), [b])
            if ordered:
                first, count = count + 1, count + len(ordered['items'])
                kicker = f'АЛГОРИТМ · ШАГИ {first}–{count}'
            else:
                kicker = 'АЛГОРИТМ · ПОДСКАЗКИ' if any(b['t'] == 'table' for b in t['blocks']) else 'АЛГОРИТМ · ТАКТИКА'
            sl = frame('algorithm', kicker, title)
            stack(sl, blocks, TOP, 20)
            self.add(sl)

    def trap(self, t, no, total):
        compare = next(b for b in t['blocks'] if b['t'] == 'compare')
        note = next(b for b in t['blocks'] if b['t'] == 'note')

        def side(column, color):
            items = []
            for text in column['items']:
                marked = sum(len(m) for m in re.findall(r'\*\*(.+?)\*\*', text))
                few = marked < 0.6 * len(plain(text))
                items.append(rich(text, color, True, {'u': True} if few else None))
            return items

        sl = frame('trap', f'ЛОВУШКА {no} ИЗ {total}', upper_first(re.sub(r'^Ловушка \d+: ', '', t['title'])), SAND, (RED, WHITE))
        wrong, right = compare['columns']
        cards = Cards([{'head': wrong['title'], 'items': side(wrong, RED), 'tone': 'red'}, {'head': right['title'], 'items': side(right, GREEN), 'tone': 'green'}],
                      aligned=True, spread=0.55, grow=4.2)
        stack(sl, [cards, Strip([note['text']], 'white', delta=-2)], TOP_PILL, 24)
        self.add(sl)

    def example(self, t, no, total):
        texts = [b['text'] for b in t['blocks'] if b['t'] == 'p']
        steps = next(b['items'] for b in t['blocks'] if b['t'] == 'list')
        answer = next(b['text'] for b in t['blocks'] if b['t'] == 'note')
        options = [re.sub(r'^[A-E]\) ', '', o) for o in texts[1].split(' · ')] if len(texts) > 1 else None
        base = None
        question = plain(texts[0])
        m = re.search(r' \(([A-Z]+)\)$', question)
        if m:
            question, base = question[:m.start()], m.group(1)
        sl = frame('example', f'РАЗБОР {no} ИЗ {total}', '', pill=(AMBER, INK))
        sl.title_text = question
        blocks = [Question(None, question, options, base)] + [Numbered(n, s) for n, s in enumerate(steps, 1)] + [Pill(answer)]
        stack(sl, blocks, 96.0, 21)
        # the question is the title of the slide
        sl.shapes[1] = sl.shapes[1].replace('<p:cNvSpPr/><p:nvPr/>', '<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr>', 1)
        topic = re.sub(r'^Разбор \d+( из \d+)?(: )?', '', t['title'])
        self.add(sl, (f'Тема: {topic}. ' if topic else '') + plain(answer))

    def practice(self):
        c = self.cfg
        plain_sets = [s for s in self.sets if not s.get('passages')]
        chunks = {}
        for s in plain_sets:
            text_lines = s['instruction'].startswith('Строки связного текста')
            sizes = (5, 5) if text_lines else (4, 3, 3)
            items, start = s['items'], 0
            chunks[s['id']] = []
            for size in sizes:
                part = items[start:start + size]
                blocks = [Question(start + n, i['q'], i.get('options'), i.get('base'), grow=0.9 if text_lines else 1.7 if i.get('options') else 2.7) for n, i in enumerate(part, 1)]
                chunks[s['id']].append((start, part, blocks))
                start += size
        split = not all(self.key_columns(s).natural(KEY_MIN) <= BOTTOM - TOP_PLAIN for s in self.sets)
        for s in self.sets:
            if s.get('passages'):
                self.passages(s, split)
                continue
            size = min(fit_size(blocks, BOTTOM - TOP_PLAIN, 21, 15) for _, _, blocks in chunks[s['id']])
            for start, part, blocks in chunks[s['id']]:
                sl = frame('practice', None, s['title'], label=f'{start + 1}–{start + len(part)} · {c["task"]}')
                stack(sl, blocks, TOP_PLAIN, 21, size=size)
                self.add(sl, 'Ответы и пояснения\n' + self.explain(part, start + 1))
            self.key(s, split)

    def passages(self, s, split):
        c = self.cfg
        groups = {k: [i for i in s['items'] if i['passage'] == k] for k in s['passages']}
        for n, (k, p) in enumerate(s['passages'].items(), 1):
            sl = frame('passage', None, s['title'], label=f'текст {n} · {c["task"]}')
            runs = []
            for piece in re.split(r'(\(\d\) ___(?: \([A-Z]+\))?)', p['text'].replace('\n\n', ' ')):
                if piece:
                    gap = piece.startswith('(')
                    runs.append((piece.replace(' ', NB) if gap else piece, {'b': gap, 'color': TEAL if gap else INK}))
            blocks = [Passage(p['title'], runs)]
            if s.get('bank'):
                blocks.append(Strip([',  '.join(s['bank'])], 'white', label='Слова из рамки:', delta=-2))
            stack(sl, blocks, TOP_PLAIN, 24)
            self.add(sl, 'Ответы и пояснения\n' + self.explain(groups[k]))
        self.key(s, split, groups)

    def key_blocks(self, items, first):
        return [KeyRow(first + n, self.answer_label(i), i['why']) for n, i in enumerate(items)]

    def key_columns(self, s):
        if s.get('passages'):
            names = [f'Текст {n} · {p["title"]}' for n, p in enumerate(s['passages'].values(), 1)]
            return KeyColumns([self.key_blocks(s['items'][:5], 1), self.key_blocks(s['items'][5:], 1)], names)
        return KeyColumns([self.key_blocks(s['items'][:5], 1), self.key_blocks(s['items'][5:], 6)])

    def key(self, s, split, groups=None):
        name = s['title'].split(' · ')[0]
        items = s['items']
        first = [1, 1] if groups else [1, 6]
        halves = [items[:5], items[5:]]
        notes = 'Пояснения\n'
        if not split:
            sl = frame('key', None, f'Ключ · {name}', SAND)
            self.answers_pill(sl)
            stack(sl, [self.key_columns(s)], TOP_PLAIN, 17)
            self.add(sl, notes + self.explain(items))
            return
        for n, (half, f) in enumerate(zip(halves, first), 1):
            blocks = self.key_blocks(half, f)
            wide = max(b.answer_width(18) for b in blocks)
            for b in blocks:
                b.column = wide / 18
            title = f'Ключ · {name} · текст {n}' if groups else f'Ключ · {name} · {f}–{f + len(half) - 1}'
            sl = frame('key', None, title, SAND)
            self.answers_pill(sl)
            stack(sl, blocks, TOP_PLAIN, 18)
            self.add(sl, notes + self.explain(half, f))

    @staticmethod
    def answers_pill(sl):
        w = text_width('ОТВЕТЫ', 12, True, 1.0) + 20
        sl.shape('Badge', LEFT + WIDTH - w, 68, w, 20.4, [Para([('ОТВЕТЫ', {'b': True, 'color': WHITE})], 12, 1.2, align='ctr', spc=1.0)], 'roundRect', 10.2, GREEN, anchor='ctr', wrap=False)

    def drill(self):
        for n in range(0, len(self.drills), 2):
            pair = self.drills[n:n + 2]
            for s in pair:
                sl = frame('drill', None, s['title'], label=self.drill_task(s))
                stack(sl, [Drill([self.drill_text(i) for i in s['items']])], TOP_PLAIN, 18)
                self.add(sl, 'Ответы и пояснения\n' + self.explain(s['items']))
            no = [s['title'].split(' · ')[0].split()[1] for s in pair]
            sl = frame('drill key', None, f'Ответы · Отработка {"–".join(no)}' if len(pair) == 1 else f'Ответы · Отработки {"–".join(no)}', SAND)
            self.answers_pill(sl)
            stack(sl, [DrillKey([(s['title'].split(' · ')[0], [self.answer(i) for i in s['items']]) for s in pair])], TOP_PLAIN, 19)
            self.add(sl, '\n\n'.join(s['title'] + '\n' + self.explain(s['items']) for s in pair))

    def drill_task(self, s):
        choice = s['items'][0]['type'] == 'choice'
        return {'a6': 'выберите верное слово', 'b4-b8': 'выберите верное слово' if choice else 'впишите одно слово'}.get(self.id, self.cfg['drill'])

    @staticmethod
    def drill_text(item):
        q = item['q']
        if item['type'] == 'choice':
            options = '(' + ' / '.join(item['options']) + ')'
            return q.replace('___', options, 1) if q.count('___') == 1 else f'{q} {options}'
        return f'{q} **({item["base"]})**' if item.get('base') else q

    def cheatsheets(self, sheets, traps):
        total = len(sheets) + 1
        for i, t in enumerate(sheets, 1):
            sl = frame('cheatsheet', f'ШПАРГАЛКА {i} ИЗ {total}', upper_first(re.sub(r'^Шпаргалка: ', '', t['title'])))
            blocks = []
            for b in t['blocks']:
                if b['t'] == 'list' and len(b['items']) > 3:
                    halves = [Cards([{'items': b['items'][:n]}, {'items': b['items'][n:]}], bullets=False, grow=5.0) for n in range(2, len(b['items']) - 1)]
                    blocks.append(min(halves, key=lambda c: (round(c.natural(20)), abs(len(c.cards[0]['items']) - len(c.cards[1]['items'])))))
                else:
                    blocks += theory_blocks((self.id, t['id']), [b])
            stack(sl, blocks, TOP, 22)
            self.add(sl)
        sl = frame('cheatsheet', f'ШПАРГАЛКА {total} ИЗ {total}', f'Топ ловушек {self.cfg["code"]}', SAND)
        names = [upper_first(re.sub(r'^Ловушка \d+: ', '', t['title'])) for t in traps]
        stack(sl, [Drill(names, bold_no=True)], TOP, 19)
        self.add(sl)


class Passage(Block):
    def __init__(self, title, runs):
        self.title, self.runs = title, runs

    def paras(self, s):
        return [Para([(self.title, {'b': True, 'color': INK})], s, 1.4), Para(self.runs, s, 1.5, before=s * 0.2)]

    def natural(self, s):
        return paras_height(self.paras(s), WIDTH - 36) + s * 1.4

    def stretch(self, s):
        return s * 3.0

    def draw(self, sl, x, y, w, h, s):
        sl.shape('Text', x, y, w, h, self.paras(s), 'roundRect', 8, SAND, None, (18, 3, 18, 3), 'ctr')


class KeyRow(Block):
    """Answer on the left, explanation on the right."""
    column = 10.0

    def __init__(self, no, answer, why):
        self.no, self.answer, self.why = no, answer, why

    def head(self, s):
        return Para([(f'{self.no}. ', {'b': True, 'color': INK}), (self.answer, {'b': True, 'color': GREEN})], s)

    def answer_width(self, s):
        return min(max(self.head(s).natural() + 8, s * 7), 250)

    def text(self, s):
        return Para(rich(self.why, INK), s - 1.5)

    def left(self, s):
        return self.column * s

    def natural(self, s):
        return max(self.text(s).height(WIDTH - self.left(s) - 46), self.head(s).height(self.left(s))) + s * 0.8

    def stretch(self, s):
        return s * 1.0

    def draw(self, sl, x, y, w, h, s):
        left = self.left(s)
        sl.shape('Why', x, y, w, h, [self.text(s)], 'roundRect', 8, WHITE, LINE, (left + 30, 2, 16, 2), 'ctr')
        sl.shape('Answer', x + 16, y + 2, left + 4, h - 4, [self.head(s)], anchor='ctr')


class KeyColumns(Block):
    """Whole key on one slide: two columns, the explanation under the answer."""
    def __init__(self, columns, names=None):
        self.columns, self.names = columns, names

    def name(self, text, s):
        return Para([(text, {'b': True, 'color': TEAL})], s - 1)

    def cell(self, row, s):
        return [row.head(s), Para(rich(row.why, INK), s - 1, 1.25)]

    def heights(self, s):
        return [max(paras_height(self.cell(c[i], s), HALF) for c in self.columns if i < len(c)) for i in range(max(map(len, self.columns)))]

    def natural(self, s):
        h = self.heights(s)
        return sum(h) + 9 * (len(h) - 1) + (self.name('', s).lead + 5 if self.names else 0)

    def stretch(self, s):
        return 5 * s

    def draw(self, sl, x, y, w, h, s):
        heights = self.heights(s)
        if self.names:
            lead = self.name('', s).lead
            for c, text in enumerate(self.names):
                sl.shape('Text name', x + c * (HALF + GAP2), y, HALF, lead, [self.name(text, s)])
            y, h = y + lead + 5, h - lead - 5
        gap = (h - sum(heights)) / max(len(heights) - 1, 1)
        for i, rh in enumerate(heights):
            for c, column in enumerate(self.columns):
                if i < len(column):
                    sl.shape('Answer', x + c * (HALF + GAP2), y, HALF, rh, self.cell(column[i], s))
            y += rh + gap


class Drill(Block):
    """Numbered sentences in two columns, row by row."""
    def __init__(self, texts, bold_no=False):
        self.texts, self.bold_no = texts, bold_no

    def para(self, no, s):
        p = Para([(f'{no}. ', {'b': True, 'color': INK if self.bold_no else TEAL})] + rich(self.texts[no - 1]), s)
        return p

    def rows(self, s):
        numbers = range(1, len(self.texts) + 1)
        rows = [[self.para(n, s) for n in numbers[i:i + 2]] for i in range(0, len(self.texts), 2)]
        return rows, [max(p.height(HALF - 8) for p in r) for r in rows]

    def natural(self, s):
        heights = self.rows(s)[1]
        return sum(heights) + s * 0.6 * (len(heights) - 1)

    def stretch(self, s):
        return len(self.texts) / 2 * s * 1.7

    def draw(self, sl, x, y, w, h, s):
        rows, heights = self.rows(s)
        gap = (h - sum(heights)) / max(len(rows) - 1, 1)
        for row, rh in zip(rows, heights):
            for c, p in enumerate(row):
                sl.shape('Exercise', x + c * (HALF + GAP2), y, HALF - 4, rh, [p])
            y += rh + gap


class DrillKey(Block):
    """Two cards, twelve short answers in each."""
    def __init__(self, cards):
        self.cards = cards

    def rows(self, answers, s):
        half = (len(answers) + 1) // 2
        return [[(n, answers[n - 1]) for n in (i, i + half) if n <= len(answers)] for i in range(1, half + 1)]

    def paras(self, answers, s, extra=0.0):
        inner, paras = HALF - 32, []
        wide = max(text_width(f'{n}. {a}', s, True) for row in self.rows(answers, s) for n, a in row[:1]) + 12
        tab = min(max(inner / 2, wide), inner)
        for i, row in enumerate(self.rows(answers, s)):
            runs = []
            for k, (n, a) in enumerate(row):
                runs += [('\t' * bool(k) + f'{n}. ', {'b': True, 'color': INK}), (a, {'color': GREEN, 'b': True})]
            p = Para(runs, s, before=s * 0.5 + extra, tabs=[tab])
            p.right = tab + (text_width(f'{row[-1][0]}. {row[-1][1]}', s, True) if len(row) > 1 else 0)
            paras.append(p)
        return paras

    def natural(self, s):
        height = 0.0
        for _, answers in self.cards:
            paras = self.paras(answers, s)
            if max(p.right for p in paras) > HALF - 30:
                return 10000.0                       # too wide at this size
            height = max(height, paras_height(paras, HALF - 32))
        return height + s * 1.5 * 1.3 + s * 1.6

    def stretch(self, s):
        return s * 6

    def draw(self, sl, x, y, w, h, s):
        extra = min((h - self.natural(s)) / 7, s * 0.8)
        for head, answers in self.cards:
            paras = [Para([(head, {'b': True, 'color': INK})], s * 1.1)] + self.paras(answers, s, extra)
            sl.shape('Card', x, y, HALF, h, paras, 'roundRect', 8, WHITE, LINE, (16, 3, 12, 3), 'ctr')
            x += HALF + GAP2


# ---------------------------------------------------------------- package
REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
CT_SLIDE = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml'
CT_NOTES = 'application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml'


def notes_xml(text, no):
    paras = ''.join(f'<a:p><a:r><a:rPr lang="ru-RU" dirty="0"/><a:t>{escape(line)}</a:t></a:r></a:p>' if line.strip() else '<a:p><a:endParaRPr lang="ru-RU" dirty="0"/></a:p>'
                    for line in (text or '').split('\n'))
    return (f'{XML}<p:notes {NS}><p:cSld><p:spTree>{GROUP}'
            '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>'
            f'<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>{paras}</p:txBody></p:sp>'
            '<p:sp><p:nvSpPr><p:cNvPr id="4" name="Slide Number Placeholder 3"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldNum" sz="quarter" idx="10"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>'
            f'<a:p><a:fld id="{{F7021451-1387-4CA6-816F-3879F97B5CBC}}" type="slidenum"><a:rPr lang="ru-RU"/><a:t>{no}</a:t></a:fld><a:endParaRPr lang="ru-RU"/></a:p></p:txBody></p:sp>'
            '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>')


def rels_xml(items):
    return (f'{XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + ''.join(f'<Relationship Id="{i}" Type="{t}" Target="{target}"/>' for i, t, target in items) + '</Relationships>')


def section_list(deck, first_id):
    """PowerPoint sections: one per block of the deck."""
    xml = '<p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">'
    ends = [start for _, start in deck.sections[1:]] + [len(deck.slides)]
    for n, ((title, start), end) in enumerate(zip(deck.sections, ends), 1):
        ids = ''.join(f'<p14:sldId id="{first_id + i}"/>' for i in range(start, end))
        xml += f'<p14:section name="{escape(title)}" id="{{5C7D0A10-0000-4000-8000-{n:012X}}}"><p14:sldIdLst>{ids}</p14:sldIdLst></p14:section>'
    return xml + '</p14:sectionLst></p:ext>'


def write_deck(deck, template, target):
    # make-exam-decks.py names its decks itself
    name = getattr(deck, 'name', None) or f'ЦТ · Часть {deck.cfg["part"]} · {deck.cfg["code"]}: {" ".join(deck.cfg["title"]).split(":")[1].strip()}'
    count = len(deck.slides)
    parts = {}
    with zipfile.ZipFile(template) as z:
        for info in z.infolist():
            n = info.filename
            if not (n.endswith('/') or n.startswith(('ppt/slides/', 'ppt/notesSlides/', 'ppt/fonts/', 'ppt/media/', 'docProps/', 'customXml/'))):
                parts[n] = z.read(n)

    def edit(path, change):
        parts[path] = change(parts[path].decode('utf-8')).encode('utf-8')

    # fonts: Arial through the theme, as in the newest deck; the embedded cuts have no Cyrillic or no Latin letters
    for path in list(parts):
        if re.fullmatch(r'ppt/slide(Masters|Layouts)/[^/]+\.xml', path):
            def theme_fonts(xml):
                xml = re.sub(r'<a:(latin|ea|cs) typeface="Rubik"[^>]*/>', lambda m: f'<a:{m.group(1)} typeface="+mj-{ {"latin": "lt"}.get(m.group(1), m.group(1)) }"/>', xml)
                return re.sub(r'<a:(latin|ea|cs) typeface="Inter"[^>]*/>', lambda m: f'<a:{m.group(1)} typeface="+mn-{ {"latin": "lt"}.get(m.group(1), m.group(1)) }"/>', xml)
            edit(path, theme_fonts)

    def theme(xml):
        xml = re.sub(r'(<a:(?:theme|clrScheme|fontScheme|fmtScheme)\b[^>]*? name=")[^"]*(")', lambda m: m.group(1) + escape(name) + m.group(2), xml)
        return xml.replace('<a:latin typeface="Rubik"/>', '<a:latin typeface="Arial"/>').replace('<a:latin typeface="Inter"/>', '<a:latin typeface="Arial"/>')
    edit('ppt/theme/theme1.xml', theme)

    rels = re.findall(r'<Relationship [^>]*/>', parts['ppt/_rels/presentation.xml.rels'].decode('utf-8'))
    keep = [r for r in rels if '/slide"' not in r and '/font"' not in r and '/customXml"' not in r]
    used = {int(m) for r in keep for m in re.findall(r'Id="rId(\d+)"', r)}
    first_rel = max(used) + 1
    slide_rels = ''.join(f'<Relationship Id="rId{first_rel + i}" Type="{REL}/slide" Target="slides/slide{i + 1}.xml"/>' for i in range(count))
    parts['ppt/_rels/presentation.xml.rels'] = (XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(keep) + slide_rels + '</Relationships>').encode('utf-8')

    def presentation(xml):
        ids = ''.join(f'<p:sldId id="{256 + i}" r:id="rId{first_rel + i}"/>' for i in range(count))
        xml, n = re.subn(r'<p:sldIdLst>.*?</p:sldIdLst>', f'<p:sldIdLst>{ids}</p:sldIdLst>', xml, flags=re.S)
        assert n == 1, 'sldIdLst'
        xml = re.sub(r'<p:embeddedFontLst>.*?</p:embeddedFontLst>', '', xml, flags=re.S)
        xml = re.sub(r' (embedTrueTypeFonts|saveSubsetFonts)="1"', '', xml)
        xml = re.sub(r'<p:ext uri="\{521415D9-36F7-43E2-AB2F-B90AF26B5E84\}">.*?</p:ext>', '', xml, flags=re.S)
        xml, n = re.subn(r'(</p:defaultTextStyle>.*?<p:extLst>)', lambda m: m.group(1) + section_list(deck, 256), xml, flags=re.S)
        assert n == 1, 'extLst'
        return xml
    edit('ppt/presentation.xml', presentation)

    def types(xml):
        xml = re.sub(r'<Override PartName="/(ppt/(slides|notesSlides|media)|customXml)/[^>]*/>', '', xml)
        xml = re.sub(r'<Default Extension="fntdata"[^>]*/>', '', xml)
        new = ''.join(f'<Override PartName="/ppt/slides/slide{i}.xml" ContentType="{CT_SLIDE}"/><Override PartName="/ppt/notesSlides/notesSlide{i}.xml" ContentType="{CT_NOTES}"/>' for i in range(1, count + 1))
        return xml.replace('</Types>', new + '</Types>')
    edit('[Content_Types].xml', types)

    layout = next(p for p in parts if p.startswith('ppt/slideLayouts/slideLayout') and b'name="Title and body"' in parts[p]).split('/')[-1]
    for i, sl in enumerate(deck.slides, 1):
        parts[f'ppt/slides/slide{i}.xml'] = sl.xml().encode('utf-8')
        parts[f'ppt/slides/_rels/slide{i}.xml.rels'] = rels_xml([('rId1', f'{REL}/slideLayout', f'../slideLayouts/{layout}'), ('rId2', f'{REL}/notesSlide', f'../notesSlides/notesSlide{i}.xml')]).encode('utf-8')
        parts[f'ppt/notesSlides/notesSlide{i}.xml'] = notes_xml(sl.notes, i).encode('utf-8')
        parts[f'ppt/notesSlides/_rels/notesSlide{i}.xml.rels'] = rels_xml([('rId1', f'{REL}/notesMaster', '../notesMasters/notesMaster1.xml'), ('rId2', f'{REL}/slide', f'../slides/slide{i}.xml')]).encode('utf-8')

    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    parts['docProps/core.xml'] = (
        f'{XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
        f'xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>{escape(name)}</dc:title><dc:creator></dc:creator><cp:lastModifiedBy>{MARK}</cp:lastModifiedBy>'
        f'<cp:revision>1</cp:revision><dcterms:created xsi:type="dcterms:W3CDTF">{now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">{now}</dcterms:modified></cp:coreProperties>').encode('utf-8')
    parts['docProps/app.xml'] = (
        f'{XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Office PowerPoint</Application>'
        f'<Slides>{count}</Slides><Notes>{count}</Notes><HiddenSlides>0</HiddenSlides></Properties>').encode('utf-8')

    order = ['[Content_Types].xml', '_rels/.rels'] + sorted(p for p in parts if p not in ('[Content_Types].xml', '_rels/.rels'))
    temp = target.with_suffix('.tmp')
    with zipfile.ZipFile(temp, 'w', zipfile.ZIP_DEFLATED) as z:
        for p in order:
            z.writestr(p, parts[p])
    temp.replace(target)


def generated(path):
    """True when the file on disk is our own output and nobody has saved it in PowerPoint since."""
    try:
        with zipfile.ZipFile(path) as z:
            return f'<cp:lastModifiedBy>{MARK}</cp:lastModifiedBy>' in z.read('docProps/core.xml').decode('utf-8')
    except (OSError, KeyError, zipfile.BadZipFile):
        return False


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('topics', nargs='*', help=f'topic ids: {", ".join(DECKS)}')
    ap.add_argument('--out', type=Path, default=DECK_DIR)
    ap.add_argument('--template', type=Path, default=DECK_DIR / TEMPLATE)
    ap.add_argument('--force', action='store_true', help='replace a generated deck even if it was edited in PowerPoint')
    args = ap.parse_args()
    wrong = [t for t in args.topics if t not in DECKS]
    if wrong:
        ap.error(f'unknown topic: {", ".join(wrong)}')
    for topic in args.topics or DECKS:
        target = args.out / DECKS[topic]['file']
        if target.exists() and not generated(target) and not args.force:
            print(f'kept    {target.name}: edited after it was generated (use --force to replace it)')
            continue
        deck = Deck(topic)
        write_deck(deck, args.template, target)
        kinds = {}
        for sl in deck.slides:
            kinds.setdefault(sl.kind, []).append(sl.size)
        detail = ', '.join(f'{k} {len(v)}' + (f' ({min(v):g}–{max(v):g} pt)' if v[0] else '') for k, v in kinds.items())
        print(f'written {target.name}: {len(deck.slides)} slides\n        {detail}')
    if unknown_chars:
        print('no width for:', ' '.join(sorted(unknown_chars)))
    for word, text in sorted(ty_left):
        print(f'«ты» form left: {word} | {text}')


if __name__ == '__main__':
    main()
