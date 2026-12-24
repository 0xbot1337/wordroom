"""Converts the tutor's six CT decks (.pptx) into content/exams/ct/topics/*.json.

    python -I tools/exams/import-ct.py [decks folder] [topic id ...]

The decks are only read (zipfile + ElementTree). What a deck does not contain lives next to the script in
ct-extra/<topic>.json: topic header, corrections of the original ("fixes": [slide, old, new, reason]),
explanations for keys that hold only a letter or a word ("why"), accepted variants ("answers"),
missing or replaced keys ("keys"), sentence parts for "find the mistake" drills ("parts"),
groups whose right answers are spread evenly over the letters ("balance": s — sets, d — drills), wrong options for open replies ("choices").
The script stops when a correction no longer matches the deck, when a question has no key, or when an item has no explanation.
"""
import json
import random
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from itertools import product
from pathlib import Path

A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
P = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = ROOT / 'content' / 'exams' / 'ct' / 'topics'
DECKS = {
    'a1-a4': 'ЦТ · Часть А · A1–A4 времена и формы глагола.pptx',
    'a5': 'ЦТ · Часть А · A5 артикли.pptx',
    'a7-a8': 'ЦТ · Часть А · A7–A8 поиск ошибки.pptx',
    'a9-a12': 'ЦТ · Часть А · A9–A12 лексический выбор.pptx',
    'a13-a14': 'ЦТ · Часть А · A13–A14 реплика и реакция.pptx',
    'a15-a18': 'ЦТ · Часть А · A15–A18 чтение.pptx',
}
RED, GREEN, GREY, WHITE = 'B83A2B', '2E7D4F', '4A5568', 'FFFFFF'
CYR = re.compile('[А-Яа-яЁё]')


class DeckError(Exception):
    pass


# ---------- pptx ----------

class Shape:
    """One text box or table: position in points, paragraphs as light markup, colour and size of the first run."""

    def __init__(self, el):
        off, ext = el.find('.//' + A + 'off'), el.find('.//' + A + 'ext[@cx]')
        self.x, self.y = (int(off.get(k)) / 12700 for k in 'xy') if off is not None else (0, 0)
        self.w = int(ext.get('cx')) / 12700 if ext is not None else 0
        self.color = self.size = None
        tbl = el.find('.//' + A + 'tbl')
        self.table = tbl is not None and [[' / '.join(filter(None, (self.para(p) for p in tc.iter(A + 'p')))) for tc in tr.iter(A + 'tc')]
                                          for tr in tbl.iter(A + 'tr')]
        self.paras = [] if self.table else [t for t in (self.para(p) for p in el.iter(A + 'p')) if t]

    def para(self, p):
        runs, fragment = [], None
        for r in p.iter(A + 'r'):
            text, pr = r.findtext(A + 't') or '', r.find(A + 'rPr')
            if pr is not None and self.size is None and text.strip():
                fill = pr.find(A + 'solidFill')
                self.color = fill[0].get('val') if fill is not None and len(fill) else None
                self.size = int(pr.get('sz') or 0) / 100
            bold = pr is not None and pr.get('b') == '1'
            under = pr is not None and pr.get('u') not in (None, 'none')
            # A7-A8: an underlined fragment followed by its number → [fragment|3]
            if under and text.strip(' _'):
                fragment = (fragment or '') + text
                continue
            if fragment is not None:
                m = re.match(r'\s*([1-5])', text)
                if not m:
                    raise DeckError(f'underlined text without a number: {fragment!r} + {text!r}')
                runs.append((f'[{fragment.strip()}|{m[1]}]', bold))
                fragment, text = None, text[m.end():]
            runs.append((text, bold))
        self.bold_only = all(b for t, b in runs if t.strip())
        if self.bold_only:
            return re.sub(r'[ \u00a0]{4,}', '   ', ''.join(t for t, _ in runs)).strip()
        out, merged = '', []
        for t, b in runs:
            if merged and (merged[-1][1] == b or not t.strip()):
                merged[-1][0] += t
            else:
                merged.append([t, b])
        for t, b in merged:
            core = t.strip()
            out += f'{t[:len(t) - len(t.lstrip())]}**{core}**{t[len(t.rstrip()):]}' if b and core else t
        return out.strip()

    @property
    def text(self):
        return ' '.join(self.paras)


def read_deck(path):
    z = zipfile.ZipFile(path)
    rel = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('ppt/_rels/presentation.xml.rels'))}
    slides = []
    for s in ET.fromstring(z.read('ppt/presentation.xml')).iter(P + 'sldId'):
        tree = ET.fromstring(z.read('ppt/' + rel[s.get(R + 'id')]))
        shapes = [Shape(el) for el in tree.iter() if el.tag in (P + 'sp', P + 'graphicFrame')]
        slides.append([s for s in shapes if (s.paras or s.table) and s.y < 490])  # the footer starts at 493 pt
    return slides


# ---------- text ----------

FORMAL = json.loads((HERE / 'ct-extra' / 'informal.json').read_text('utf-8'))
FORMAL_RE = re.compile(r'(?<![А-Яа-яЁё])(' + '|'.join(sorted(map(re.escape, FORMAL), key=len, reverse=True)) + r')(?![А-Яа-яЁё])', re.I)


def informal(s):
    """«вы» → «ты» for the forms listed in ct-extra/informal.json."""
    def sub(m):
        new = FORMAL[m[1].lower()]
        return new[0].upper() + new[1:] if m[1][0].isupper() else new
    return FORMAL_RE.sub(sub, s)


def clean(s):
    s = re.sub(r'(___|\?)\s+([.,?!)])', r'\1\2', s)
    s = re.sub(r'\[([^|\]]+)\|(\d)\]', r'**\1** (\2)', s)
    s = re.sub(r'(?<=\S)[ \u00a0]{2,}·[ \u00a0]{2,}(?=\S)', '  ·  ', s)
    return informal(s).strip()


def cap(s):
    """Capital first letter for Russian text only: «like» and «have to» stay as they are."""
    return s[:1].upper() + s[1:] if CYR.match(s) else s


def expand(pattern):
    """'She said [that] she {would|might} go.' → all variants, the main one first."""
    parts = re.split(r'(\{[^}]*\}|\[[^\]]*\])', pattern)
    choices = [p[1:-1].split('|') if p.startswith('{') else (['', p[1:-1]] if p.startswith('[') else [p]) for p in parts]
    return [re.sub(r'\s+([.,?!])', r'\1', re.sub(r'\s+', ' ', ''.join(c))).strip() for c in product(*choices)]


CONTRACT = [("won't", 'will not'), ("can't", 'cannot'), ("n't", ' not'), ("I'm", 'I am'), ("you'll", 'you will'), ("it's", 'it is')]


def variants(answers):
    out = []
    for a in answers:
        for v in expand(a):
            for w in [v] + [re.sub(rf'(?<![a-z]){re.escape(s)}' if s[0] != 'n' else re.escape(s), f, v, flags=re.I) for s, f in CONTRACT if s.lower() in v.lower()]:
                if w not in out:
                    out.append(w)
    return [a for a in out if not re.search(r"\b(wo|ca) not\b", a)]


def gaps(values):
    """Several gaps in one sentence: the answers may be separated by ; , / … or a space."""
    return [sep.join(values) for sep in ('; ', ', ', ' / ', ' … ', ' ')]


# ---------- theory ----------

def line_block(s):
    """A full-width line under the cards."""
    text = clean(s.text)
    if s.color == WHITE:
        m = re.match(r'(Ловушка|Ключ к тексту|Ответ):\s*', text)
        title = m and m[1]
        tone = 'warn' if title == 'Ловушка' else 'tip' if title else 'info'
        return {'t': 'note', 'tone': tone, **({'title': title} if title else {}), 'text': cap(text[m.end():] if m else text)}
    if s.color == RED and s.bold_only:
        return {'t': 'note', 'tone': 'warn', 'title': 'Ошибка', 'text': text}
    pieces = [p.strip() for p in re.split(r'\s+·\s+', text)]
    items = []
    for p in pieces:
        m = re.match(r'^(.*?)\s*(?:\(([^()]*[А-Яа-яЁё][^()]*)\)([.!?]?))?$', p)
        en, note = m[1] + ('' if re.search(r'[.!?]\**$', m[1]) else m[3] or ''), m[2]
        if CYR.search(en) or re.search('[→«=]', en) or re.search(r'\bA\) ', en) or not re.search(r'[.!?]\**$', en):
            items = None
            break
        items.append({'en': en, **({'note': cap(note)} if note else {})})
    if items:
        return {'t': 'examples', 'items': items}
    return {'t': 'list', 'items': pieces} if len(pieces) > 1 else {'t': 'p', 'text': text}


def same(a, b, tol=3):
    return abs(a - b) <= tol


def theory_blocks(shapes):
    """Cards in a row → compare; a single wide card → note; numbered steps → ordered list; the rest line by line."""
    blocks, used = [], set()
    shapes = sorted(shapes, key=lambda s: (round(s.y), s.x))
    heads = [s for s in shapes if s.size == 17 and s.bold_only and not s.table]

    def body(h):
        nxt = min((o.y for o in heads if o.y > h.y + 5 and (same(o.x, h.x) or o.w > 700 or h.w > 700)), default=1e9)
        low = min((o.y for o in shapes if o.y > h.y and o.x < 66 and not same(o.x, h.x)), default=1e9)
        return [s for s in shapes if s is not h and same(s.x, h.x) and h.y < s.y < min(nxt, low) and s not in heads]

    for s in shapes:
        if id(s) in used:
            continue
        if s.table:
            head, *rows = [[clean(c) for c in r] for r in s.table]
            blocks.append({'t': 'table', 'head': head, 'rows': rows})
        elif s in heads:
            row = [h for h in heads if same(h.y, s.y)]
            cols = []
            for h in sorted(row, key=lambda h: h.x):
                part = body(h)
                used.update(id(x) for x in [h, *part])
                cols.append({'title': clean(h.text), 'items': [i.strip() for x in part for p in x.paras for i in re.split(r'\s{2,}·\s{2,}', clean(p))]})
            if len(cols) > 1:
                blocks.append({'t': 'compare', 'columns': cols})
            else:
                c = cols[0]
                blocks.append({'t': 'note', 'tone': 'info', 'title': c['title'], **({'text': c['items'][0]} if len(c['items']) == 1 else {'items': c['items']})})
        elif 100 < s.x < 130 or re.fullmatch(r'\d', s.text) and s.x < 90:
            steps = [(int(n.text), t) for n in shapes if re.fullmatch(r'\d', n.text)
                     for t in shapes if t.x > 100 and t.x < 130 and abs(t.y - n.y) < 12]
            used.update(id(x) for x in shapes if re.fullmatch(r'\d', x.text) or 100 < x.x < 130)
            blocks.append({'t': 'list', 'ordered': True, 'items': [clean(t.text) for _, t in sorted(steps, key=lambda x: x[0])]})
        elif s.w < 420 and not s.color == WHITE:  # two columns of short lines
            row = [x for x in shapes if x.w < 420 and x.color != WHITE and x not in heads and id(x) not in used and (same(x.x, 64) or same(x.x, 491))]
            if not row:
                raise DeckError(f'unknown shape {s.text!r}')
            used.update(id(x) for x in row)
            texts = [clean(x.text) for x in row]
            nums = [re.match(r'\**(\d+)\.\**\s*', t) for t in texts]
            if all(nums):
                texts = [cap(t[m.end():]) for t, m in sorted(zip(texts, nums), key=lambda x: int(x[1][1]))]
            blocks.append({'t': 'list', **({'ordered': True} if all(nums) else {}), 'items': texts})
        else:
            blocks.append(line_block(s))
        used.add(id(s))
    # neighbouring example lines read better as one block
    out = []
    for b in blocks:
        if out and b['t'] == 'examples' and out[-1]['t'] == 'examples':
            out[-1]['items'] += b['items']
        else:
            out.append(b)
    return out


OPTION = re.compile(r'^([A-E])\)\s*(.+)$')


def question_blocks(shapes):
    """The question line(s) and options of a worked example or of the format page."""
    qs = [s for s in shapes if same(s.x, 78) and s.size == 14 and s.bold_only and not re.fullmatch(r'\d', s.text) and not OPTION.match(s.text)]
    opts = sorted((s for s in shapes if s.size == 13 and OPTION.match(s.text)), key=lambda s: s.text)
    blocks = [{'t': 'p', 'text': clean(p)} for s in qs for p in s.paras]
    if opts:
        blocks.append({'t': 'list', 'items': [clean(s.text) for s in opts]})
    return blocks, {id(s) for s in qs + opts}


def example_page(shapes):
    if any('[' in s.text and '|1]' in s.text for s in shapes):  # A7-A8
        s = next(s for s in shapes if '|1]' in s.text)
        return [{'t': 'p', 'text': clean(s.text)}] + theory_blocks([x for x in shapes if x is not s])
    if any(s.text.startswith('**(1)**') for s in shapes):  # a text with three gaps
        text, bar = shapes[0], next(s for s in shapes if s.color == WHITE)
        cols = []
        for s in shapes:
            m = re.match(r'\*\*\((\d)\)\*\*\s*(.+)', s.text)
            if m and s is not text:
                ans = next(x for x in shapes if same(x.x, s.x) and x.color == GREEN)
                cols.append({'title': f'Пропуск {m[1]}', 'items': [re.sub(r'\s{2,}', ' · ', clean(m[2])), '**' + clean(ans.text) + '**']})
        return [{'t': 'p', 'text': clean(text.text)}, {'t': 'compare', 'columns': cols}, line_block(bar)]
    blocks, used = question_blocks(shapes)
    return blocks + theory_blocks([s for s in shapes if id(s) not in used])


# ---------- sets ----------

def read_questions(shapes, slide):
    """[(number, question lines, options)] from a slide of a practice set."""
    out = []
    for s in shapes:
        m = re.match(r'^(\d+)\.\s*(.+)$', s.paras[0]) if s.paras else None
        o = OPTION.match(s.text)
        if m and same(s.x, 78, 4):
            out.append([int(m[1]), [m[2], *s.paras[1:]], [], s.y])
        elif o and s.size == 13:
            q = out[-1]
            if ord(o[1]) - 65 != len(q[2]):
                raise DeckError(f'slide {slide}: option order {s.text!r}')
            q[2].append(clean(o[2]))
    return out


def read_numbered(shapes):
    """[(number, text)] from a two-column drill slide."""
    out = [(int(m[1]), m[2]) for s in shapes if (m := re.match(r'^\**(\d+)\.\**\s*(.+)$', s.text)) and s.size == 14]
    return sorted(out)


def read_key(shapes, sections):
    """{(section, number): (answer, comment)}; `sections` are the numbers in the slide title."""
    out, note = {}, None
    for s in shapes:
        if s.size != 13.5:
            if s.y > 120:
                note = clean(s.text)
            continue
        plain = s.text.replace('**', '')
        dotted = re.findall(r'(\d+)\.(\d+)\s+(.+?)(?=\s{2,}\d+\.\d+\s|$)', plain)
        if dotted:
            for a, b, t in dotted:
                out[int(a), int(b)] = t.strip()
        else:
            m = re.match(r'(\d+)\.\s+(.+)$', plain)
            if m:
                out[sections[0], int(m[1])] = m[2].strip()
            else:
                note = clean(plain)
    return out, note


LETTER = re.compile(r'^([A-E1-5])(?:\s+(.*))?$')


def swap(part, old, new, where):
    """Applies «old → new» of the key to a fragment; words shared by both sides may stand outside the fragment."""
    if old in part:
        return part.replace(old, new, 1)
    a, b = old.split(), new.split()
    while a and b and a[0] == b[0]:
        a, b = a[1:], b[1:]
    while a and b and a[-1] == b[-1]:
        a, b = a[:-1], b[:-1]
    if a and ' '.join(a) in part:
        return part.replace(' '.join(a), ' '.join(b), 1)
    raise DeckError(f'{where}: "{old}" is not in "{part}"')


ORDERED = re.compile(r'\d|(half|one|two|three|six|seven|eight|nine|twelve|fifteen|sixteen|twenty|a (half|third|quarter)|on the \w+ floor|saturday|sunday)\b', re.I)


def balance(items, seed):
    """Spreads the right answers evenly over the letters (the decks favour one letter). Scales such as «six, seven, nine» keep their order."""
    n = len(items[0]['options'])
    places = [i % n for i in range(len(items))]
    random.Random(seed).shuffle(places)
    for it, to in zip(items, places):
        o, at = it['options'], it['answer']
        if len(o) == n and sum(bool(ORDERED.match(x)) for x in o) < 2:
            o[at], o[to] = o[to], o[at]
            it['answer'] = to


class Topic:
    def __init__(self, tid, decks):
        self.id = tid
        self.extra = json.loads((HERE / 'ct-extra' / f'{tid}.json').read_text('utf-8'))
        self.slides = read_deck(decks / DECKS[tid])
        self.theory, self.sets, self.kinds, self.claims, self.passages = [], {}, {}, [], {}
        self.fix()
        for n, shapes in enumerate(self.slides, 1):
            self.slide(n, shapes)
        self.finish()

    # corrections of the original, see "fixes" in ct-extra
    def fix(self):
        for n, old, new, *_ in self.extra.get('fixes', []):
            hits, whole = 0, old.startswith('==')  # "==few" matches the whole paragraph only
            old = old.removeprefix('==')
            for s in self.slides[n - 1]:
                for i, p in enumerate(s.paras):
                    if old == p if whole else old in p:
                        s.paras[i], hits = p.replace(old, new, 1), hits + 1
                for row in s.table or []:
                    for i, c in enumerate(row):
                        if old == c if whole else old in c:
                            row[i], hits = c.replace(old, new, 1), hits + 1
            if hits != 1:
                raise DeckError(f'{self.id}: fix on slide {n} matched {hits} times: {old!r}')

    def count(self, kind):
        self.kinds[kind] = self.kinds.get(kind, 0) + 1

    def group(self, sid, **kw):
        return self.sets.setdefault(sid, {'id': sid, 'items': {}, 'key': {}, **kw})

    def add_theory(self, tid, kind, title, blocks):
        self.theory.append({'id': tid, 'kind': kind, 'title': clean(title), 'blocks': blocks})

    def slide(self, n, shapes):
        first = shapes[0].text
        rest = shapes[1:]
        if first.startswith('ЦТ / ЦЭ'):
            self.count('титул и финал')
            self.claims += re.findall(r'(\d+) (заданий|упражнений|текстов|утверждений)', ' '.join(s.text for s in rest))
        elif first.startswith('БЛОК'):
            self.count('разделители')
            self.claims += re.findall(r'(\d+) (слайд\w*|типичных мест|мест|заданий|мини-заданий|набор\w*|упражнен\w+|текстов|утверждений)', rest[-1].text)
        elif first == 'КАК ПОЛЬЗОВАТЬСЯ КОЛОДОЙ':
            self.count('как пользоваться')
        elif first == 'ФОРМАТ ЗАДАНИЯ':
            self.count('формат')
            blocks, used = question_blocks(rest[1:])
            body = theory_blocks([s for s in rest[1:] if id(s) not in used])
            at = next((i for i, b in enumerate(body) if b.get('title') == 'Ответ'), len(body))
            self.add_theory('format', 'format', rest[0].text, body[:at] + blocks + body[at:])
        elif first.startswith('АЛГОРИТМ'):
            self.count('алгоритм')
            blocks = theory_blocks(rest[1:])
            prev = self.theory[-1] if self.theory else None
            if 'ШАГИ' in first and prev and prev['id'] == 'algorithm':
                steps = next(b for b in prev['blocks'] if b.get('ordered'))
                steps['items'] += blocks[0]['items']
                prev['blocks'] += blocks[1:]
                prev['title'] = f"Алгоритм: {len(steps['items'])} шагов"
            else:
                k = sum(t['kind'] == 'algorithm' for t in self.theory)
                self.add_theory('algorithm' if not k else f'algorithm-{k + 1}', 'algorithm', rest[0].text, blocks)
        elif m := re.match(r'(ПРАВИЛА|ЛОВУШКА|РАЗБОР|ШПАРГАЛКА)(?: ·)? (\d+) ИЗ (\d+)', first):
            kind, eid = {'ПРАВИЛА': ('rule', 'rule'), 'ЛОВУШКА': ('trap', 'trap'), 'РАЗБОР': ('example', 'example'), 'ШПАРГАЛКА': ('cheatsheet', 'cheat')}[m[1]]
            self.count({'rule': 'правила', 'trap': 'ловушки', 'example': 'разборы', 'cheatsheet': 'шпаргалки'}[kind])
            self.numbers = getattr(self, 'numbers', {})
            self.numbers.setdefault(kind, []).append((int(m[2]), int(m[3])))
            if kind == 'example':
                blocks = example_page(rest)
                q = re.sub(r'\*\*| \(\d\)', '', next(b['text'] for b in blocks if b['t'] == 'p')).lstrip('— ')
                title = f'Разбор {m[2]} · ' + (q if len(q) <= 52 else q[:50].rsplit(' ', 1)[0].rstrip(',.') + '…')
            else:
                blocks, title = theory_blocks(rest[1:]), rest[0].text
            self.add_theory(f'{eid}-{m[2]}', kind, title, blocks)
        elif m := re.match(r'Набор (\d+)(?: · (.+))?$', first):
            self.count('вопросы')
            g = self.group(f'set-{m[1]}', title=clean(first), slides=[])
            if '|1]' in ' '.join(s.text for s in rest):
                for s in rest:
                    if q := re.match(r'(\d+)\.\s*(.+)$', s.text):
                        g['items'][int(q[1])] = self.error_item(q[2], n)
            else:
                for no, q, options, _ in read_questions(rest, n):
                    if no in g['items']:
                        raise DeckError(f'slide {n}: question {no} is repeated')
                    g['items'][no] = {'type': 'choice', 'q': clean('\n'.join(q)), 'options': options}
        elif m := re.match(r'Ключ · Набор (\d+)', first):
            self.count('ключи')
            self.sets[f'set-{m[1]}']['key'], _ = {k[1]: v for k, v in read_key(rest, [int(m[1])])[0].items()}, None
        elif m := re.match(r'(Упражнение|Отработка) (\d+)(?: · (.+))?$', first):
            rubric = next(s.text for s in rest if s.size == 13)
            if rubric == 'прочитайте текст':
                self.count('тексты')
                self.group(f'drill-{m[2]}', title=clean(first), rubric=rubric, passage={'title': m[3], 'text': next(s.text for s in rest if s.w > 800)})
                return
            self.count('упражнения')
            g = self.group(f'drill-{m[2]}', title=clean(first), rubric=clean(rubric))
            extra = [s.text for s in rest if s.size == 14 and not re.match(r'\**\d+\.', s.text)]
            g['legend'] = extra[0] if extra else None
            for no, t in read_numbered(rest):
                g['items'][no] = {'raw': t}
        elif m := re.match(r'Текст (\d+) · (.+)$', first):
            self.count('тексты')
            self.group(f'set-{m[1]}', title=clean(first), rubric=clean(rest[0].text), passage={'title': m[2], 'text': rest[1].text})
        elif m := re.match(r'Вопросы к тексту (\d+)', first):
            self.count('вопросы')
            for no, q, options, _ in read_questions(rest, n):
                q = clean('\n'.join(q))
                self.sets[f'set-{m[1]}']['items'][no] = {'type': 'choice', 'q': q if re.search(r'[?.…]$', q) else q + ' …', 'options': options}
        elif m := re.match(r'Утверждения к тексту (\d+)', first):
            self.count('упражнения')
            for no, t in read_numbered(rest):
                self.sets[f'drill-{m[1]}']['items'][no] = {'type': 'choice', 'q': clean(t), 'options': ['True', 'False', 'Not stated']}
        elif m := re.match(r'(Ключ|Ответы) · \D*(\d+)(?:–(\d+))?', first):
            self.count('ключи')
            prefix = 'set' if m[1] == 'Ключ' else 'drill'
            key, note = read_key(rest, [int(m[2])])
            for (sec, no), v in key.items():
                self.sets[f'{prefix}-{sec}']['key'][no] = v
            if note:
                self.sets[f'{prefix}-{m[2]}']['keynote'] = note
        else:
            raise DeckError(f'{self.id}: unknown slide {n}: {first!r}')

    def error_item(self, text, n):
        pieces = re.split(r'\[([^|\]]+)\|(\d)\]', text)
        parts = [pieces[i].strip() for i in range(1, len(pieces), 3)]
        if [pieces[i] for i in range(2, len(pieces), 3)] != list('12345'):
            raise DeckError(f'slide {n}: fragments of {text!r}')
        frag = list(parts)
        tail, q = pieces[-1], ''
        if m := re.search(r'\(([^()]*[А-Яа-яЁё][^()]*)\)\s*$', tail):
            tail, q = tail[:m.start()], f'Смысл: {m[1]}.'
        if pieces[0].strip():
            parts[0] = f'{pieces[0].strip()} {parts[0]}'
        for i, gap in enumerate([*pieces[3:-1:3], tail]):  # words between the fragments join the previous one
            parts[i] = re.sub(r'\s+([.,?!])', r'\1', f'{parts[i]}{gap}'.strip())
        return {'type': 'error', 'q': q, 'parts': parts, 'frag': frag}

    # ---------- items ----------

    def finish(self):
        ex, used = self.extra, set()
        out = []
        for sid, g in self.sets.items():
            short = sid.replace('set-', 's').replace('drill-', 'd')
            why, answers = ex.get('why', {}).get(short, {}), ex.get('answers', {}).get(short, {})
            why = {str(i): w for i, w in enumerate(why, 1)} if isinstance(why, list) else why
            conv = ex.get('drills', {}).get(short, {}).get('as')
            items = []
            for no in sorted(g['items']):
                iid, it, key = f'{short}-{no}', g['items'][no], ex.get('keys', {}).get(short, {}).get(str(no)) or g['key'].get(no)
                if key is None:
                    raise DeckError(f'{self.id} {iid}: no key')
                it, comment = self.item(iid, it, clean(key), conv, answers.get(str(no)))
                note = why.get(str(no)) or comment
                if not note:
                    raise DeckError(f'{self.id} {iid}: no explanation')
                note = cap(note)
                it = {'id': iid, **it, 'why': note if re.search(r'[.!?…]$', note) else note + '.'}
                if level := ex.get('levels', {}).get(short):
                    it['level'] = level
                if 'passage' in g:
                    it['passage'] = 'p1'
                items.append(it)
            if sorted(g['items']) != list(range(1, len(items) + 1)):
                raise DeckError(f'{self.id} {sid}: question numbers {sorted(g["items"])}')
            if extra := set(g['key']) - set(g['items']):
                raise DeckError(f'{self.id} {sid}: key without questions {extra}')
            if short[0] in ex.get('balance', ''):
                balance(items, f'{self.id}/{sid}')
            d = ex.get('drills', {}).get(short, {})
            instruction = d.get('instruction') or (ex['instruction'] if sid.startswith('set') else cap(g.get('rubric') or ''))
            instruction = instruction if re.search(r'[.!?]$', instruction) else instruction + '.'
            s = {'id': sid, 'title': d.get('title') or g['title'], 'instruction': instruction}
            if 'bank' in d:
                s['bank'] = d['bank']
            if 'passage' in g:
                s['passages'] = {'p1': g['passage']}
            out.append({**s, 'items': items})
        theory = [*ex.get('theory', {}).get('before', []), *self.theory, *ex.get('theory', {}).get('after', [])]
        for t in theory:
            t['blocks'] = [*t['blocks'], *ex.get('theory', {}).get('append', {}).get(t['id'], [])]
        self.json = {'id': self.id, 'exam': 'ct', 'tasks': ex['tasks'], 'part': 'A', 'title': ex['title'], 'summary': ex['summary'],
                     'grammar': ex.get('grammar', []), 'theory': theory, 'sets': out}

    def item(self, iid, it, key, conv, answers):
        ex = self.extra
        m = LETTER.match(key)
        if it.get('type') == 'choice':
            if it['options'] == ['True', 'False', 'Not stated']:
                return {**it, 'answer': it['options'].index(key)}, None
            i = ord(m[1]) - 65
            if i >= len(it['options']):
                raise DeckError(f'{iid}: key {key!r}')
            return {**it, 'answer': i}, m[2]
        if it.get('type') == 'error':
            i, frag = int(m[1]) - 1, it.pop('frag')
            k = re.match(r'(.+?) → (.+?)(?: \(.+\))?$', m[2])
            fix = ex.get('fix', {}).get(iid) or swap(it['parts'][i], k[1], k[2], iid)
            return {**it, 'answer': i, 'fix': fix}, m[2]
        raw, comment = clean(it['raw']), None
        if m := re.match(r'^(.+?)\s*\(([^()]*)\)$', key):
            key, comment = m[1], m[2]
        q = ex.get('q', {}).get(iid)
        if conv == 'verb':  # Water (freeze) at 0 °C.
            q = q or re.sub(r'(\([^()А-Яа-яЁё]+\))', r'___ \1', raw)
            values = answers or [key]
            n = q.count('___')
            values = variants(values) if n == 1 else gaps(re.split(r'\s*…\s*', values[0]))
            return {'type': 'write', 'q': q, 'answers': values}, comment
        if conv == 'pick':  # He (is knowing / knows) the answer.
            m = re.search(r'\(([^()/]+) / ([^()/]+)\)', raw)
            options = [m[1].strip(), m[2].strip()]
            if key not in options:
                raise DeckError(f'{iid}: key {key!r} is not in {options}')
            return {'type': 'choice', 'q': raw[:m.start()] + '___' + raw[m.end():], 'options': options, 'answer': options.index(key)}, comment
        if conv == 'rewrite':  # the whole sentence is the answer
            return {'type': 'write', 'q': q or raw, 'answers': variants(answers or [key])}, comment
        if conv == 'correct':  # I am knowing him well. → the sentence without the mistake or only the corrected words
            return {'type': 'write', 'q': raw, 'answers': variants([*answers, key])}, comment
        if conv == 'match':
            letter, rest = key.split(' ', 1)
            return {'type': 'write', 'q': f'{raw} → ___', 'answers': [ex['drills'][iid.split('-')[0]]['bank'][ord(letter) - 65]]}, None
        if conv == 'article':
            n = raw.count('___')
            values = [v.strip().lower() for v in key.split(';')]
            if len(values) != n:
                raise DeckError(f'{iid}: {n} gaps, key {key!r}')
            if n > 1:
                return {'type': 'write', 'q': raw, 'answers': gaps(values)}, comment
            values += answers or []
            return {'type': 'write', 'q': raw, 'answers': values + (['-', '—', '0'] if '–' in values else [])}, comment
        if conv == 'error':  # "The news | *are | interesting. => is" in ct-extra
            sent, fix = ex['parts'][iid.split('-')[0]][int(iid.split('-')[1]) - 1].split(' => ')
            parts = [p.strip() for p in sent.split('|')]
            i = next(i for i, p in enumerate(parts) if p.startswith('*'))
            parts[i] = parts[i][1:]
            joined = ' '.join(parts)
            bare = re.sub(r'\s*\([^()]*[А-Яа-яЁё][^()]*\)$', '', raw)
            if joined != bare:
                raise DeckError(f'{iid}: {joined!r} differs from the deck: {bare!r}')
            hint = raw[len(bare):].strip(' ()')
            if (end := parts[i][-1]) in '.,?!' and fix[-1] not in '.,?!':
                fix += end
            return {'type': 'error', 'q': f'Смысл: {hint}.' if hint else '', 'parts': parts, 'answer': i, 'fix': fix}, None
        if conv == 'reply':  # an open reply: the tutor's sample against three replies of another type
            line = ex['choices'][iid.split('-')[0]][int(iid.split('-')[1]) - 1]
            wrong = [w.strip() for w in line.split('|')]
            i = (int(iid.split('-')[1]) * 3 + int(iid.split('-')[0][1:])) % 4
            return {'type': 'choice', 'q': f'{raw}\n— ___', 'options': wrong[:i] + [key] + wrong[i:], 'answer': i}, None
        raise DeckError(f'{iid}: unknown drill type {conv!r}')

    def report(self):
        s = self.json['sets']
        n = {k: sum(len(x['items']) for x in s if x['id'].startswith(k)) for k in ('set', 'drill')}
        c = {k: sum(x['id'].startswith(k) for x in s) for k in ('set', 'drill')}
        print(f"\n{self.id}: {len(self.slides)} slides = " + ', '.join(f'{k} {v}' for k, v in self.kinds.items()))
        for kind, nums in getattr(self, 'numbers', {}).items():
            total = nums[0][1]
            ok = [x for x, _ in nums] == list(range(1, total + 1)) and all(t == total for _, t in nums)
            print(f"  {kind}: {len(nums)} of {total} {'ok' if ok else 'MISMATCH'}")
        print(f"  practice {c['set']} sets / {n['set']} items, drills {c['drill']} sets / {n['drill']} items; the deck says: " + ', '.join(' '.join(x) for x in self.claims))
        for group, want in self.extra['expect'].items():
            have = [c['set'], n['set'], c['drill'], n['drill']][['sets', 'items', 'drills', 'exercises'].index(group)]
            print(f"  {group}: {have} / {want} {'ok' if have == want else 'MISMATCH'}")
        print(f"  theory pages {len(self.json['theory'])}, corrections {len(self.extra.get('fixes', []))}")


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    args = sys.argv[1:]
    decks = Path(args.pop(0)) if args and args[0] not in DECKS else Path('D:/ENGLISH/цт')
    OUT.mkdir(parents=True, exist_ok=True)
    for tid in args or DECKS:
        t = Topic(tid, decks)
        (OUT / f'{tid}.json').write_text(json.dumps(t.json, ensure_ascii=False, indent=1) + '\n', 'utf-8', newline='\n')
        t.report()


if __name__ == '__main__':
    main()
