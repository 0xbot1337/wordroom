# Converts the 27 "SAT Reading and Writing" decks (.pptx) into content/exams/sat (format: content/exams/README.md).
#   python -I tools/exams/import-sat.py [folder with S00…S26 .pptx] [--check]
# The decks are only read. Everything the decks do not say themselves lives next to this file:
#   sat-drills.txt  how exercises become items with exactly one answer
#   sat-edits.txt   titles and summaries, notes for the learner, wording and key fixes
# --check parses and compares the counts without writing files.
import hashlib, json, os, posixpath, re, sys, zipfile
import xml.etree.ElementTree as ET
from collections import Counter, OrderedDict

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'content', 'exams', 'sat')
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
SRC = ARGS[0] if ARGS else 'D:/ENGLISH/SAT'
CHECK = '--check' in sys.argv

# ---------------------------------------------------------------- pptx
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
P = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
C = '{http://schemas.openxmlformats.org/drawingml/2006/chart}'
EMU = 12700


def rels(z, part):
    d, b = posixpath.split(part)
    r = f'{d}/_rels/{b}.rels'
    if r not in z.namelist():
        return {}
    return {e.get('Id'): (e.get('Type').split('/')[-1], posixpath.normpath(posixpath.join(d, e.get('Target')))) for e in ET.fromstring(z.read(r))}


def paras(tx):
    out = []
    for p in tx.findall(A + 'p'):
        runs = []
        for r in p:
            if r.tag == A + 'br':
                runs.append(('\n', False, False, ''))
            elif r.tag in (A + 'r', A + 'fld'):
                t = r.find(A + 't')
                pr = r.find(A + 'rPr')
                c = pr.find(A + 'solidFill/' + A + 'srgbClr') if pr is not None else None
                on = lambda k: pr is not None and pr.get(k) in ('1', 'true')
                runs.append(((t.text or '') if t is not None else '', on('b'), on('i'), c.get('val') if c is not None else ''))
        out.append(runs)
    return out


def shapes(tree, z, rl, out):
    for s in tree:
        tag = s.tag.split('}')[1]
        if tag == 'grpSp':
            shapes(s, z, rl, out)
            continue
        if tag not in ('sp', 'pic', 'graphicFrame'):
            continue
        x = s.find(P + 'xfrm') if tag == 'graphicFrame' else s.find(P + 'spPr/' + A + 'xfrm')
        off, ext = (x.find(A + 'off'), x.find(A + 'ext')) if x is not None else (None, None)
        pt = lambda e, k: round(int(e.get(k)) / EMU) if e is not None else -1
        d = {'k': tag, 'x': pt(off, 'x'), 'y': pt(off, 'y'), 'w': pt(ext, 'cx'), 'h': pt(ext, 'cy')}
        tx = s.find(P + 'txBody')
        if tx is not None:
            d['p'] = [r for r in paras(tx) if ''.join(t for t, *_ in r).strip()]
        t = s.find('.//' + A + 'tbl')
        if t is not None:
            d['table'] = [[paras(c.find(A + 'txBody')) for c in r.findall(A + 'tc')] for r in t.findall(A + 'tr')]
        ch = s.find('.//' + C + 'chart')
        if ch is not None:
            d['table'] = chart_table(ET.fromstring(z.read(rl[ch.get(R + 'id')][1])))
            d['chart'] = True
        out.append(d)
    return out


def chart_table(root):
    """A native chart as rows of numbers: categories down, series across."""
    head, rows = [''], OrderedDict()
    for s in root.iter(C + 'ser'):
        head.append(''.join(v.text or '' for v in s.findall(C + 'tx//' + C + 'v')))
        cats = [v.text or '' for v in s.findall(C + 'cat//' + C + 'v')]
        for c, v in zip(cats, [v.text or '' for v in s.findall(C + 'val//' + C + 'v')]):
            rows.setdefault(c, []).append(v)
    cell = lambda v: [[(v, False, False, '')]]
    return [[cell(h) for h in head]] + [[cell(c)] + [cell(v) for v in vs] for c, vs in rows.items()]


def load(path):
    z = zipfile.ZipFile(path)
    pres = rels(z, 'ppt/presentation.xml')
    slides = []
    for i, s in enumerate(ET.fromstring(z.read('ppt/presentation.xml')).find(P + 'sldIdLst'), 1):
        part = pres[s.get(R + 'id')][1]
        rl = rels(z, part)
        sh = shapes(ET.fromstring(z.read(part)).find(P + 'cSld/' + P + 'spTree'), z, rl, [])
        notes = ''
        for t, tg in rl.values():
            if t == 'notesSlide':
                for x in ET.fromstring(z.read(tg)).iter(P + 'sp'):
                    ph = x.find('.//' + P + 'ph')
                    if ph is not None and ph.get('type') == 'body' and x.find(P + 'txBody') is not None:
                        notes = ' '.join(plain(r) for r in paras(x.find(P + 'txBody'))).strip()
        title = next((plain(h['p'][0]) for h in sh if h.get('p') and h['x'] == 119 and 28 <= h['y'] <= 36), '')
        slides.append({'n': i, 'sh': sh, 'title': title, 'notes': notes, 'section': any(h['k'] == 'pic' and h['w'] > 60 for h in sh)})
    return slides


def plain(runs):
    return ''.join(r[0] for r in runs).strip()


def md(runs):
    """Runs -> light markup. A fully bold paragraph stays plain."""
    if all(b for t, b, *_ in runs if t.strip()) or not any(b for t, b, *_ in runs):
        return plain(runs)
    out = ''
    for t, b, *_ in runs:
        core = t.strip()
        out += t.replace(core, f'**{core}**') if b and core else t
    return re.sub(r'\*\*(\s*)\*\*', r'\1', out).strip()


def text_of(cell):
    return ' '.join(md(r) for r in cell if plain(r))


# ---------------------------------------------------------------- Russian: «вы» -> «ты»
NOT_VERBS = set('''тексте тесте варианте вместе цитате контексте сайте формате месте ответе росте факте результате охвате темноте опыте фэрмонте
валюте интеллекте полноте перфекте защите охоте таланте инстинкте карте обороте расчёте работе частоте контрасте бюджете эффекте стандарте антецеденте
объекте пункте ремонте моменте лете блокноте контраргументе предмете субъекте приросте билете кабинете автомате августе поэте минуте пустоте подсчёте
высоте эксперименте экспорте импорте спорте транспорте элементе документе проекте маршруте сюжете портрете поте конверте институте кислоте доброте
простоте красоте скорлупе памятнике граните алфавите аргументе комплименте маркете рецепте курорте концерте паспорте тесте дефиците кредите аппетите
лимите авторитете университете комитете совете ракурсе климате аромате сенате мандате формате балете буклете газете планете монете комнате зарплате
квоте пехоте субботе заботе суете свете цвете ответе букете предпочтите'''.split()) - {'предпочтите'}
INDICATIVE = {k: v for k, v in (x.split('=') for x in '''знаете=знаешь видите=видишь можете=можешь сомневаетесь=сомневаешься читаете=читаешь увидите=увидишь
называете=называешь ошибаетесь=ошибаешься встретите=встретишь повторяете=повторяешь забываете=забываешь поддадитесь=поддашься будете=будешь
выбираете=выбираешь прочитаете=прочитаешь ищете=ищешь придумываете=придумываешь меняете=меняешь отбрасываете=отбрасываешь тратите=тратишь
успеете=успеешь успеваете=успеваешь сделаете=сделаешь вернётесь=вернёшься теряете=теряешь хотите=хочешь понимаете=понимаешь делаете=делаешь
решаете=решаешь пишете=пишешь ставите=ставишь путаете=путаешь найдёте=найдёшь умеете=умеешь слышите=слышишь начинаете=начинаешь
заканчиваете=заканчиваешь получите=получишь получаете=получаешь работаете=работаешь думаете=думаешь помните=помнишь считаете=считаешь'''.split())}
PRON = {k: v for k, v in (x.split('=') for x in '''вы=ты вас=тебя вам=тебе вами=тобой ваш=твой ваша=твоя ваше=твоё ваши=твои вашу=твою вашего=твоего
вашем=твоём вашей=твоей ваших=твоих вашим=твоим вашему=твоему вашими=твоими'''.split())}


def ty(s):
    def word(m):
        w = m.group()
        low = w.lower()
        if low in PRON:
            r = PRON[low]
        elif low in INDICATIVE:
            r = INDICATIVE[low]
        elif low in NOT_VERBS or len(low) < 4:
            return w
        elif low.endswith('тесь'):
            r = low[:-4] + ('сь' if low[-5] == 'и' else 'ся')
        elif low.endswith('те') and low[-3] in 'ийьё':
            r = low[:-2]
        else:
            return w
        return r[0].upper() + r[1:] if w[0].isupper() else r
    return re.sub(r'[А-Яа-яЁё]+', word, s)


# ---------------------------------------------------------------- our own data
def read_edits(path):
    """Blocks "@name"; inside: "key: value" lines. Returns {name: OrderedDict}; repeated keys become lists."""
    out, cur = OrderedDict(), None
    for raw in open(path, encoding='utf-8'):
        line = raw.rstrip('\n')
        if not line.strip() or line.startswith('#'):
            continue
        if line.startswith('@'):
            cur = out.setdefault(line[1:].strip(), OrderedDict())
            continue
        k, _, v = line.partition(': ')
        cur.setdefault(k.strip(), []).append(v.strip())
    return out


def read_drills(path):
    out, cur = OrderedDict(), None
    for no, raw in enumerate(open(path, encoding='utf-8'), 1):
        line = raw.rstrip('\n')
        if not line.strip() or line.startswith('#'):
            continue
        if line.startswith('@'):
            m = re.match(r'@(S\d\d\.\d+) (.+?) :: (.+)', line)
            cur = out[m[1]] = {'title': m[2], 'instruction': m[3], 'auto': '', 'labels': [], 'bank': [], 'passage': None, 'q': {}, 'why': {}, 'ans': {}, 'key': {},
                               'bold': {}, 'pick': {}, 'opts': {}, 'err': {}}
            continue
        k, _, v = line.partition(' ')
        if k == 'auto':
            cur['auto'] = v
        elif k == 'passage':
            cur['passage'] = int(v)
        elif k == 'labels':
            cur['labels'] = [tuple(x.strip().split('=', 1)) if not x.strip().startswith('=') else ('=', x) for x in v.split(' | ')]
        elif k == 'bank':
            cur['bank'] = [x.strip() for x in v.split('|')]
        elif k == 'new':
            n, _, t = v.partition(' ')
            cur['opts'][n] = [x.strip() for x in t.split(' | ')]
        elif k in ('q', 'why', 'ans', 'key', 'bold', 'pick', 'err'):
            n, _, t = v.partition(' ')
            cur[k][n] = t
        elif k.isdigit():
            cur['opts'][k] = [x.strip() for x in v.split(' | ')]
        else:
            raise SystemExit(f'sat-drills.txt:{no}: cannot read "{line}"')
    return out


EDITS = read_edits(os.path.join(HERE, 'sat-edits.txt'))
DRILLS = read_drills(os.path.join(HERE, 'sat-drills.txt'))
REPLACE = [tuple(x.split(' => ', 1)) for x in EDITS.get('replace', {}).get('r', [])]
REPLACE = [(a, b if b != '∅' else '') for a, b in REPLACE]
EXACT = dict(x.split(' => ', 1) for x in EDITS.get('replace', {}).get('e', []))   # the whole text of a cell or line
used_replace = Counter()


def clean(s, russian=True):
    s = re.sub(r'_{3,}', '___', s.replace('\u00a0', ' ').replace('\u2028', ' '))
    s = re.sub(r'[ \t]{2,}', ' ', s).strip()
    s = ty(s) if russian else s
    for a, b in REPLACE:
        if a in s:
            used_replace[a] += 1
            s = s.replace(a, b)
    s = s.strip()
    if s in EXACT:
        used_replace[s] += 1
        s = EXACT[s]
    return s


def cap(s):
    m = re.search(r'[A-Za-zА-Яа-яЁё]', s)
    if not m or s[:m.start()] not in ('', '**'):
        return s
    if re.match(r'[a-z]', s):   # an English word opens the explanation: it is quoted, not capitalised
        return s
    return s[:m.start()] + s[m.start()].upper() + s[m.start() + 1:]


def dot(s):
    s = re.sub(r'(?<=→ )(; [a-z ]+,|[;,])$', r'«\1»', s)   # a formula of signs at the end: "→ ; however,"
    return s if not s or s[-1] in '.!?…:' or s.endswith(('.»', '?»', '!»', '."', '.”')) else s + '.'


# ---------------------------------------------------------------- questions
LEVEL = {'Easy': 'easy', 'Medium': 'medium', 'Hard': 'hard', '750+': 'top'}


def body(slide):
    return [h for h in slide['sh'] if h.get('p') and h['y'] < 500 and not (h['x'] == 119 and h['y'] < 40)]


def questions(deck, slides, problems):
    qs, ans = OrderedDict(), {}
    for s in slides:
        m = re.match(r'(Question|Answer) (W?\d+) · (.*)', s['title'])
        if not m:
            continue
        kind, no, typ = m.groups()
        cur = None
        if kind == 'Question':
            q = {'no': no, 'type': typ, 'slide': s['n'], 'opts': {}, 'text': [], 'stem': '', 'table': None, 'ttitle': '', 'note': s['notes']}
            for h in body(s):
                v = plain(h['p'][0])
                if h['x'] > 800 and h['y'] < 60:
                    q['level'] = LEVEL[v]
                elif h['x'] == 594:
                    cur = v
                elif h['x'] == 626:
                    q['opts'][cur] = ' '.join(md(r) for r in h['p'])
                elif h['x'] == 590:
                    q['stem'] = ' '.join(plain(r) for r in h['p'])
                elif h['x'] == 58 and h['h'] == 22:
                    q['ttitle'] = v
                elif h['x'] == 58:
                    bold = [all(b for t, b, *_ in r if t.strip()) for r in h['p']]   # a whole bold line is the highlighted sentence
                    q['text'] += [f'**{plain(r)}**' if re.fullmatch(r'Text [12]', plain(r)) or b and not all(bold) else md(r) for r, b in zip(h['p'], bold)]
                else:
                    problems.append(f'{deck}:{s["n"]} unexpected text "{v[:40]}"')
            t = next((h for h in s['sh'] if 'table' in h), None)
            if t:
                q['table'] = [[text_of(c) for c in r] for r in t['table']]
            qs[no] = q
        else:
            a = {'slide': s['n'], 'type': typ, 'c': {}, 'green': [], 'note': s['notes']}
            for h in body(s):
                v = plain(h['p'][0])
                if v.startswith('Ответ:'):
                    a['key'] = v.split(':')[1].strip()
                elif h['x'] == 54:
                    cur = v
                elif h['x'] == 90:
                    r = h['p'][0]
                    a['c'][cur] = (r[0][0].strip(), re.sub(r'^\s*—\s*', '', ''.join(x[0] for x in r[1:])).strip())
                    if any(x[3] == '2F8F5B' for x in r):
                        a['green'].append(cur)
                elif h['x'] == 61:
                    for r in h['p']:   # first run is the label, the rest is the text
                        k = {'Почему:': 'why', 'Стратегия:': 'tip'}.get(r[0][0].strip())
                        if k:
                            a[k] = md(r[1:])
            ans[no] = a
    if set(qs) != set(ans):
        problems.append(f'{deck}: questions without answers {sorted(set(qs) ^ set(ans))}')
    for no, q in qs.items():
        a = q['a'] = ans[no]
        tag = f'{deck} Q{no}'
        if list(q['opts']) != list('ABCD') or list(a['c']) != list('ABCD'):
            problems.append(f'{tag}: options {list(q["opts"])}')
        if a['green'] != [a['key']]:
            problems.append(f'{tag}: key {a["key"]}, highlighted {a["green"]}')
        for L in 'ABCD':
            if re.sub(r'\*', '', q['opts'][L]) != a['c'][L][0]:
                problems.append(f'{tag}{L}: option text differs between the slides')
            if not a['c'][L][1]:
                problems.append(f'{tag}{L}: no comment')
        if not a.get('why') or not a.get('tip') or not q.get('level') or not q['stem']:
            problems.append(f'{tag}: incomplete')
    return qs


FIX = EDITS.get('fix', {})
used_fix = set()


UNGLUED = []


def unglue(tag, text, opts):
    """Some slides repeat in the text the words around the blank that every option already contains: they stay only in the options."""
    before, after = text.split('___', 1)
    words = [o.split() for o in opts]
    bare = lambda w: re.sub(r'^[^\w]+|[^\w]+$', '', w).lower()
    was = (before, after)
    n, quote = 0, ''
    while all(len(w) > n for w in words) and len({bare(w[n]) for w in words}) == 1:
        n += 1
    for k in range(n, 0, -1):
        w = before.split()[-k:]
        if [bare(x) for x in w] == [bare(x) for x in words[0][:k]]:
            before = before.rstrip()
            for x in reversed(w):
                before = before[:-len(x)].rstrip()
            quote = '"' if w[0][0] == '"' and words[0][0][0] != '"' else ''
            break
    n = 0
    while all(len(w) > n for w in words) and len({bare(w[-1 - n]) for w in words}) == 1:
        n += 1
    for k in range(n, 0, -1):
        w = after.split()[:k]
        if [bare(x) for x in w] == [bare(x) for x in words[0][-k:]]:
            for x in w:
                after = after.lstrip()[len(x):]
            break
    if any('"' in o for o in opts) and after.lstrip().startswith('"'):
        after = after.lstrip()[1:]
    if (before, after) == was and not re.search(r'\w$', before):
        return text
    before = before.rstrip() + ' ' + quote if before.strip() else quote
    if re.match(r'\w', after):
        after = ' ' + after
    UNGLUED.append((tag, text, before + '___' + after, opts))
    return before + '___' + after


def to_item(deck, q, pkey, pid):
    """SAT question -> (item, passage)."""
    a = q['a']
    tag = f'{deck}.{q["no"]}'
    fix = {}
    for line in FIX.get(tag, []):
        k, _, v = line.partition(' = ')
        fix[k] = v
        used_fix.add(tag)
    key = fix.get('key', a['key'])
    opts = [fix.get(L, clean(q['opts'][L], False)) for L in 'ABCD']
    com = [clean(fix.get('c' + L, a['c'][L][1])) for L in 'ABCD']
    i = 'ABCD'.index(key)
    right, why, tip = com[i], clean(fix.get('why', a['why'])), clean(fix.get('tip', a['tip']))
    parts = []
    if right and key == a['key'] or 'c' + key in fix:
        parts.append(f'**{key}** — {dot(right)}')
    parts.append(dot(cap(why)))
    note = NOTES.get(tag)
    if note:
        parts.append(dot(clean(note)))
    parts.append(f'**Стратегия:** {dot(tip[0].lower() + tip[1:] if re.match("[А-ЯЁ][а-яё]", tip) else tip)}')
    paras_ = [clean(t, False) for t in q['text']]
    for k, v in fix.items():
        if k.startswith('text:'):
            n = sum(p.count(k[5:]) for p in paras_)
            if n != 1:
                raise SystemExit(f'{tag}: "{k[5:]}" found {n} times')
            paras_ = [p.replace(k[5:], v) for p in paras_]
        elif k.startswith('cell:'):
            r, c = map(int, k[5:].split(','))
            q['table'][r][c] = v
    stem = fix.get('stem', clean(q['stem'], False))
    paras_ = [unglue(tag, p, opts) if '___' in p else p for p in paras_]
    m = re.search(r'does the (?:word|phrase) [“"](.+?)[,.]?[”"]', stem)
    if m and not any('**' + m[1] in p for p in paras_):   # the word the question asks about is highlighted
        rx = re.compile(rf'\b{re.escape(m[1])}\b', re.I)
        hits = sum(len(rx.findall(p)) for p in paras_)
        if hits != 1:
            problems_all.append(f'{tag}: "{m[1]}" found {hits} times in the text')
        paras_ = [rx.sub(lambda x: f'**{x[0]}**', p) for p in paras_]
    if 'highlighted' in stem and not any('**' in re.sub(r'\*\*Text [12]\*\*', '', p) for p in paras_):
        problems_all.append(f'{tag}: nothing is highlighted in the text')
    passage = {'text': '\n\n'.join(paras_)}
    if q['table']:
        if q['ttitle']:
            passage['title'] = clean(q['ttitle'], False)
        passage['table'] = {'head': [clean(c, False) for c in q['table'][0]], 'rows': [[clean(c, False) for c in r] for r in q['table'][1:]]}
        passage = {k: passage[k] for k in ('title', 'text', 'table') if k in passage}
    item = {'id': pid, 'type': 'choice', 'level': q['level'], 'passage': pkey, 'q': stem, 'options': opts, 'answer': i,
            'whyNot': [None if j == i else dot(cap(c)) for j, c in enumerate(com)], 'why': ' '.join(p for p in parts if p)}
    return item, passage


# ---------------------------------------------------------------- exercises
def numbered(slide):
    """'1.  text' paragraphs of an exercise or key slide -> OrderedDict {'1': runs without the number}."""
    out = OrderedDict()
    for h in body(slide):
        if h['x'] > 800 and h['y'] < 60:
            continue
        for r in h['p']:
            m = re.match(r'(\d+)\.\s+', ''.join(x[0] for x in r))
            if not m:
                continue
            out[m[1]] = md([(x[0], False, False, '') for x in r])[len(m[0].strip()):].strip()
    return out


def stable_shuffle(options, seed):
    """The authored right answer comes first in sat-drills.txt; the published order is stable and does not depend on it."""
    return sorted(options, key=lambda o: hashlib.md5(f'{seed}|{o}'.encode()).hexdigest())


def split_key(k):
    k = re.sub(r'^\(([a-c])\)\s*', '', k)
    n = re.match(r'([SP]) → (.*?) — (.*)', k)   # agreement keys: "S → is — news"
    if n:
        return n[2], f'{n[3]}: {"единственное" if n[1] == "S" else "множественное"} число'
    m = re.match(r'(\S.*?)\s*\((.*)\)\.?$', k)
    if m and ' — ' not in m[1]:
        return m[1].strip(), m[2].strip()
    m = re.match(r'(.*?)\s+—\s+(.*)$', k)
    if m and m[1]:
        return m[1].strip(), m[2].strip()
    return k.strip(), ''


def exercise(deck, no, ex, keys, slides, problems):
    tag = f'{deck}.{no}'
    d = DRILLS.get(tag)
    if not d:
        problems.append(f'{tag}: exercise without a rule in sat-drills.txt')
        return None, 0
    qs, ks = numbered(ex), numbered(keys)
    if list(qs) != list(ks):
        problems.append(f'{tag}: {list(qs)} items, {list(ks)} keys')
    level = next(LEVEL[plain(h['p'][0])] for h in body(ex) if h['x'] > 800 and h['y'] < 60)
    s = {'id': f'ex-{no}', 'title': f'Упражнение {no} · {d["title"]}', 'instruction': d['instruction']}
    if d['passage']:
        sl = slides[d['passage'] - 1]
        t = next(h for h in sl['sh'] if 'table' in h)['table']
        rows = [[clean(text_of(c)) for c in r] for r in t]
        s['passages'] = {'data': {'title': re.sub(r'^Drill \d+ data: ', '', sl['title']), 'table': {'head': rows[0], 'rows': rows[1:]}}}
    if d['bank']:
        s['bank'] = d['bank']
    items = []
    for n in list(qs) + [n for n in d['opts'] if n not in qs]:
        q, key = d['q'].get(n, qs.get(n, '')), d['key'].get(n, ks.get(n, ''))
        head, rest = split_key(key)
        q = re.sub(r'_{3,}', '___', q)
        it = {'id': f'ex{no}-{n}', 'type': 'choice', 'level': level}
        if s.get('passages'):
            it['passage'] = 'data'
        why = d['why'].get(n)
        mode = 'pick' if n in d['opts'] else 'err' if n in d['err'] else d['auto']
        opts = answer = None
        if mode == 'pick':
            right = [o[1:] for o in d['opts'][n] if o.startswith('*')]
            if len(right) != 1:
                problems.append(f'{tag}.{n}: {len(right)} right options')
            allo = [o.lstrip('*') for o in d['opts'][n]]
            opts = stable_shuffle(allo, it['id'] + tag)
            answer = opts.index(right[0])
        elif mode == 'err':
            sentence, fix = d['err'][n].split(' => ')
            parts = [p.strip() for p in sentence.split(' | ')]
            bad = [i for i, p in enumerate(parts) if p.startswith('*') and not p.startswith('**') and p.count('*') % 2]
            it.update({'type': 'error', 'q': '', 'parts': [p[1:] if i in bad else p for i, p in enumerate(parts)], 'answer': bad[0], 'fix': fix})
            src = re.sub(r'[*\s]', '', qs[n])
            if len(bad) != 1 or re.sub(r'[*\s]', '', ''.join(it['parts'])) != src:
                problems.append(f'{tag}.{n}: parts do not give the sentence of the deck')
        elif mode == 'labels':
            labels = OrderedDict(d['labels'])
            show = d['pick'][n].split() if n in d['pick'] else list(labels)
            k = head if head in labels else None
            if k is None or k not in show:
                problems.append(f'{tag}.{n}: key "{key}" is not among {show}')
                k = show[0]
            opts, answer = [labels[x] for x in show], show.index(k)
            why = why or cap(rest)
        elif mode == 'inline':
            m = next((m for m in re.finditer(r'\(([^()]*?\s/\s[^()]*?)\)', q)), None)
            opts = [o.strip() for o in m[1].split(' / ')]
            before, after = q[:m.start()], q[m.end():]
            q = (before.rstrip() + ' ' if before.strip() else '') + ('' if '___' in before else '___') + after
            if before.count('___') and tag == 'S12.4':
                q = q.replace('___ ', '___, ', 1)
            q = re.sub(r'\s+([.,;:?!])', r'\1', q).strip()
            hit = [i for i, o in enumerate(opts) if o == head]
            if len(hit) != 1:
                problems.append(f'{tag}.{n}: key "{head}" / options {opts}')
            answer = hit[0] if hit else 0
        elif mode in ('abc', 'ab'):
            if mode == 'abc':
                bits = re.split(r'\s*\(([a-e])\)\s*', q)
            elif re.search(r'\sA\) ', q):
                bits = re.split(r'\s+([AB])\)\s+', q)
            else:
                bits = re.split(r'\s+([AB]):\s+', q)
            q, letters, opts = bits[0].strip(), bits[1::2], [o.strip() for o in bits[2::2]]
            L = re.match(r'\(?([a-eA-E])\b', key)[1]
            answer = letters.index(L)
            if mode == 'ab':
                opts = [re.sub(r'^«(.*)»$', r'\1', o) for o in opts]
                why = why or cap(rest)
            elif opts[answer] != head:
                problems.append(f'{tag}.{n}: key "{head}" / option "{opts[answer]}"')
            q = q.rstrip(':') if q.endswith(':') and mode == 'abc' else q
        elif mode == 'slash':
            q, _, o = q.rpartition(' — ')
            opts = [x.strip() for x in o.split(' / ')]
            if head not in opts:
                problems.append(f'{tag}.{n}: key "{head}" / options {opts}')
            answer = opts.index(head)
        elif mode in ('bank', 'cloze'):
            it['type'] = 'write'
            it['answers'] = [x.strip() for x in d['ans'][n].split(';')] if n in d['ans'] else [head]
            m = re.search(r'___ \(([a-z]+)\)', q)
            if m:
                q = q.replace(m[0], '___')
                it['base'] = m[1].upper()
            if mode == 'bank' and it['answers'][0] not in d['bank']:
                problems.append(f'{tag}.{n}: "{it["answers"][0]}" is not in the bank')
        if mode != 'err':
            if n in d['bold']:
                w = d['bold'][n]
                if len(re.findall(rf'\b{re.escape(w)}\b', q)) != 1:
                    problems.append(f'{tag}.{n}: "{w}" to highlight not found once')
                q = re.sub(rf'\b{re.escape(w)}\b', f'**{w}**', q)
            q = re.sub(r'(?:\s*/)?\s*\bT([12]):\s*', lambda m: (' ' if m[1] == '2' else '') + f'**Text {m[1]}:** ', q)
            q = re.sub(r'\bT([12])\b', r'Text \1', q)
            it['q'] = re.sub(r'([a-z0-9])— (?=[a-z])', r'\1—', clean(q))
        if opts:
            it['options'], it['answer'] = [clean(o) for o in opts], answer
        why = why or (f'**{head}** — {rest}' if rest else '')
        if not why:
            problems.append(f'{tag}.{n}: no explanation (key "{key}")')
        it['why'] = dot(clean(re.sub(r'\bT([12])\b', r'Text \1', why)))
        items.append({k: it[k] for k in ('id', 'type', 'level', 'passage', 'q', 'base', 'parts', 'options', 'answers', 'answer', 'fix', 'why') if k in it})
    s['items'] = items
    return s, len(qs)


# ---------------------------------------------------------------- theory
def latin(s):
    a, b = len(re.findall('[A-Za-z]', s)), len(re.findall('[А-Яа-яЁё]', s))
    return a > b * 1.5


def kind_of(title):
    t = title.lower()
    for k, rx in (('trap', r'ловуш|ошибк|слово-убийца|passages и'), ('cheatsheet', r'шпаргалк|карта решений|самопроверк|чек-лист'),
                  ('algorithm', r'^метод|метод:|метод |шаг|алгоритм|протокол|правило флажка|три прохода|трёх проходов|threes|план'),
                  ('format', r'как выглядит|как выглядят|что это за|формулиров|формат|анатомия|где живёт|где и как|структура модуля|порядок вопросов|что внутри')):
        if re.search(rx, t):
            return k
    return 'rule'


def theory_blocks(deck, s):
    blocks = []
    sub = next((plain(h['p'][0]) for h in s['sh'] if h.get('p') and h['x'] == 119 and 80 <= h['y'] <= 92), '')
    if sub and not latin(sub):
        blocks.append({'t': 'p', 'text': dot(clean(sub))})
    cards, cols, callouts = [], [], []
    for h in s['sh']:
        if 'table' in h:
            rows = [[clean(text_of(c)) for c in r] for r in h['table']]
            rows = [r for r in rows if any(r)]
            blocks.append({'t': 'table', 'head': rows[0], 'rows': rows[1:]})
        elif not h.get('p') or h['y'] >= 500 or h['y'] < 95:
            continue
        elif h['x'] in (101, 546):
            cards.append(card(h['p']))
        elif h['x'] in (43, 340, 637) and h['h'] == 40:
            cols.append({'title': clean(plain(h['p'][0])), 'items': []})
        elif h['x'] in (58, 355, 652) and cols:
            cols[-1]['items'] = [clean(re.sub(r'^(\S+)\s+—', r'**\1** —', ''.join(x[0] for x in r))) for r in h['p']]
        elif h['x'] == 61:
            callouts.append(' '.join(clean(md(r)) for r in h['p']))
    if cards:
        blocks.append({'t': 'usage', 'items': cards})
    if cols:
        blocks.append({'t': 'compare', 'columns': cols})
    for c in callouts:
        blocks.append({'t': 'note', 'tone': 'tip', 'text': dot(c)})
    return blocks


def card(ps):
    c = {'title': clean(re.sub(r'^\d\. ', '', plain(ps[0])))}
    text, ex = [], []
    for r in ps[1:]:
        t = clean(md(r))
        italic = all(i for x, b, i, _ in r if x.strip())
        (ex if italic and latin(t) else text).append(t)
    if text:
        c['text'] = ' '.join(dot(t) for t in text)
    if ex:
        c['examples'] = ex
    return c


def checklist(s):
    items = [clean(re.sub(r'^☐\s*', '', plain(r))) for h in s['sh'] if h.get('p') for r in h['p'] if plain(r).startswith('☐')]
    return [{'t': 'list', 'items': items}] if items else []


TEACHER = re.compile(r'учени[кц]|попросите|просите|спросите|покажите|показывайте|разберите|разбирайте|пройдите|дайте|объясните|научите|требуйте|тренируйте|предложите|'
                     r'обсудите|прокомментируйте|подчёркивайте|преподавател|урок|домашн|заставьте|нарисуйте|отработайте|колод|\bдек|слайд|трек|track|elite|на доске|вслух|'
                     r'адаптируйте|распечата|проверьте|дрилл|добавьте|следующий шаг|S\d\d|приучайте|пусть он|разбор|говорите|для сильных|для слабых|учим|в классе|'
                     r'эталон|упражнени|подготовьте|не называйте|не утверждайте|вместе с', re.I)


def learner_note(raw):
    """Sentences of a speaker note that speak about the subject, not about running the lesson."""
    raw = re.sub(r'^(Подчеркните|Напомните|Важно|ВАЖНО|Особо подчеркните|Скажите ученик\w+( прямо)?|Главный вывод)\s*(:|,\s*что)\s*', '', raw)
    keep = [x for x in re.split(r'(?<=[.!?…»])\s+(?=[«A-ZА-ЯЁ0-9])', raw) if not TEACHER.search(x)]
    t = ' '.join(keep).strip()
    return cap(t) if len(t) > 45 and keep and keep[0] == re.split(r'(?<=[.!?…»])\s+(?=[«A-ZА-ЯЁ0-9])', raw)[0] else ''


NOTES = {}
for k, v in EDITS.get('notes', {}).items():
    NOTES[k] = v[0] if v[0] != '-' else ''


def theory(deck, slides, skip):
    out = []
    for s in slides:
        t = s['title']
        if re.match(r'(Question|Answer|Exercise|Keys|Drill)\b', t) or s['section'] or s['n'] == 1 or s['n'] in skip:
            continue
        if not t:
            b = checklist(s)
            title, kind = 'Самопроверка: что ты уже умеешь', 'cheatsheet'
        else:
            b, title, kind = theory_blocks(deck, s), clean(t), kind_of(t)
        ref = f'{deck}:{s["n"]}'
        if not b:
            problems_all.append(f'{ref}: theory slide without content')
            continue
        note = NOTES.get(ref, None)
        if note is None:
            note = learner_note(s['notes']) if t else ''
        if note:
            b.append({'t': 'note', 'tone': 'info', 'text': dot(clean(note))})
        out.append({'id': f't{s["n"]}', 'kind': kind, 'title': title, 'blocks': b})
    return out


# ---------------------------------------------------------------- run
problems_all = []


def write(rel, j):
    if CHECK:
        return
    p = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(j, ensure_ascii=False, indent=1) + '\n')


LEVEL_RU = {'easy': 'Easy', 'medium': 'Medium', 'hard': 'Hard', 'top': '750+'}


def group(title, sid, qs, deck, instruction):
    s = {'id': sid, 'title': title, 'instruction': instruction, 'passages': {}, 'items': []}
    for q in qs:
        k = f'q{q["no"].lower()}'
        item, passage = to_item(deck, q, k, k)
        s['passages'][k] = passage
        s['items'].append(item)
    return s


def main():
    decks = {f[:3]: load(os.path.join(SRC, f)) for f in sorted(os.listdir(SRC)) if re.match(r'S\d\d_.*\.pptx$', f)}
    if len(decks) != 27:
        raise SystemExit(f'{len(decks)} decks in {SRC}, expected 27')
    tot = Counter()
    ids = []
    print('deck  slides  theory(src->json)  exercises  ex.items(src->json)  questions(src->json)')
    for d, slides in decks.items():
        qs = questions(d, slides, problems_all)
        meta = {k: v[0] for k, v in EDITS.get(d, {}).items()}
        ex = [s for s in slides if s['title'].startswith('Exercise')]
        keys = [s for s in slides if s['title'].startswith('Keys')]
        if len(ex) != len(keys):
            problems_all.append(f'{d}: {len(ex)} exercises, {len(keys)} keys')
        n = Counter(slides=len(slides), exercises=len(ex), questions=len(qs))
        n['src_theory'] = sum(1 for s in slides if not re.match(r'(Question|Answer|Exercise|Keys|Drill)\b', s['title']) and not s['section'] and s['n'] > 1)
        if 'test' in meta:
            j = test(d, slides, qs, meta)
            n['out_questions'] = sum(len(s['items']) for s in j['sections'])
            write(f'tests/{j["id"]}.json', j)
        else:
            skip = {int(x) for x in meta.get('skip', '').split()}
            th = theory(d, slides, skip) if d != 'S00' else plan_theory(decks)
            sets = []
            worked = [q for no, q in qs.items() if no.startswith('W')] or ([q for q in list(qs.values())[:3]] if meta.get('worked') else [])
            if worked:
                sets.append(group('Разобранные примеры', 'examples', worked, d, 'Сначала реши без подсказок, потом прочитай разбор каждого варианта.'))
            for i, (e, k) in enumerate(zip(ex, keys), 1):
                s, c = exercise(d, i, e, k, slides, problems_all)
                n['src_items'] += c
                if s:
                    n['out_items'] += len(s['items'])
                    sets.append(s)
            rest = [q for q in qs.values() if q not in worked]
            if meta.get('timed'):
                bounds = [s['n'] for s in slides if s['section'] and re.match(r'S\d$', plain(body(s)[0]['p'][0]))] + [999]
                for i, (a, b) in enumerate(zip(bounds, bounds[1:]), 1):
                    part = [q for q in rest if a < q['slide'] < b]
                    sets.append(group(f'Сет {i} · {LEVEL_RU[part[0]["level"]]} · {meta["timed"].split()[i - 1]} минут', f'sat-{i}', part, d,
                                      f'Поставь таймер на {meta["timed"].split()[i - 1]} минут. Цель — около 70 секунд на вопрос. Разбор открывай после сета.'))
            else:
                for lv in LEVEL_RU:
                    part = [q for q in rest if q['level'] == lv]
                    if part:
                        sets.append(group(f'Вопросы SAT · {LEVEL_RU[lv]}', f'sat-{lv}', part, d, 'Прочитай текст и выбери один вариант. Сначала предскажи ответ, потом смотри на варианты.'))
            n['out_questions'] = sum(len(s['items']) for s in sets if s['id'] == 'examples' or s['id'].startswith('sat-'))
            n['out_theory'] = len(th)
            ids.append(meta['id'])
            write(f'topics/{meta["id"]}.json', {'id': meta['id'], 'exam': 'sat', 'tasks': meta['tasks'], 'part': meta['part'], 'title': meta['title'],
                                               'summary': meta['summary'], 'grammar': meta.get('grammar', '').split(), 'theory': th, 'sets': sets})
        if n['out_questions'] != n['questions']:
            problems_all.append(f'{d}: {n["questions"]} questions in the deck, {n["out_questions"]} in the JSON')
        print(f"{d}   {n['slides']:5}  {n['src_theory']:6} -> {n['out_theory']:3}      {n['exercises']:5}      {n['src_items']:6} -> {n['out_items']:3}        {n['questions']:6} -> {n['out_questions']:3}")
        tot.update(n)
    print(f"all   {tot['slides']:5}  {tot['src_theory']:6} -> {tot['out_theory']:3}      {tot['exercises']:5}      {tot['src_items']:6} -> {tot['out_items']:3}        {tot['questions']:6} -> {tot['out_questions']:3}")
    exam(decks, ids)
    for a in [a for a, _ in REPLACE] + list(EXACT):
        if not used_replace[a]:
            problems_all.append(f'sat-edits.txt: replacement not used: "{a[:60]}"')
    for k in FIX:
        if k not in used_fix:
            problems_all.append(f'sat-edits.txt: fix not used: {k}')
    if '--unglued' in sys.argv:
        for tag, a, b, o in UNGLUED:
            print(f'{tag}\n  - {a}\n  + {b}\n    {o}')
    print(f'{len(problems_all)} problems')
    for p in problems_all:
        print('  !', p)
    sys.exit(1 if problems_all else 0)


def test(d, slides, qs, meta):
    """A module: sections by question type in the order of the deck; the key table of the deck must agree with the answers."""
    table = {}
    for s in slides:
        if s['title'].startswith('Ключ ответов'):
            for r in next(h for h in s['sh'] if 'table' in h)['table'][1:]:
                c = [text_of(x) for x in r]
                table[c[0]] = c
    topic = {k: v['id'][0] for k, v in EDITS.items() if re.match(r'S\d\d$', k) and 'id' in v}
    secs = []
    for no, q in qs.items():
        row = table.get(no)
        if not row or row[1] != q['a']['key'] or {'Med': 'medium'}.get(row[3], LEVEL.get(row[3])) != q['level']:
            problems_all.append(f'{d} Q{no}: the key table says {row}, the slides {q["a"]["key"]} {q["level"]}')
        typ = row[2].replace(' & ', ' and ')
        if not secs or secs[-1]['type'] != typ:
            secs.append({'type': typ, 'topic': topic[row[4][:3]], 'passages': {}, 'items': []})
        item, passage = to_item(d, q, f'q{no}', f'q{no}')
        item['no'], item['points'] = no, 1
        if topic[row[4][:3]] != secs[-1]['topic']:
            item['topic'] = topic[row[4][:3]]
        secs[-1]['passages'][f'q{no}'] = passage
        secs[-1]['items'].append(item)
    for s in secs:
        a, b = s['items'][0]['no'], s['items'][-1]['no']
        s['title'] = (f'Вопросы {a}–{b}' if a != b else f'Вопрос {a}') + ' · ' + s.pop('type')
    order = ('title', 'topic', 'instruction', 'passages', 'items')
    return {'id': meta['id'], 'exam': 'sat', 'title': meta['title'], 'summary': meta['summary'], 'minutes': int(meta['minutes']),
            'sections': [{k: s[k] for k in order if k in s} for s in secs]}


def plan_theory(decks):
    """S00: the learner's part of the methodology deck plus the result slides of S01, S25 and S26 ("@plan" in sat-edits.txt)."""
    out = []
    for key, lines in EDITS['plan'].items():
        d, _, n = key.partition(':')
        s = decks[d][int(n) - 1]
        o = dict(x.split('=', 1) for x in lines[0].split(' ;; ') if '=' in x)
        b = theory_blocks(d, s) if s['title'] else checklist(s)
        for t in b:
            if t['t'] == 'table':
                if 'drop' in o:
                    c = int(o['drop'])
                    t['head'] = [x for i, x in enumerate(t['head']) if i != c]
                    t['rows'] = [[x for i, x in enumerate(r) if i != c] for r in t['rows']]
                t['rows'] = [r for r in t['rows'] if any(r)]
        note = NOTES.get(f'{d}:{n}', '')
        if note:
            b.append({'t': 'note', 'tone': 'info', 'text': dot(clean(note))})
        if 'join' in o:
            prev = next(x for x in out if x['id'] == o['join'])
            table = next(x for x in prev['blocks'] if x['t'] == 'table')
            table['rows'] += next(x for x in b if x['t'] == 'table')['rows']
            prev['blocks'] += [x for x in b if x['t'] == 'note']
            continue
        out.append({'id': o['id'], 'kind': o['kind'], 'title': o['title'], 'blocks': b})
    return out


def exam(decks, ids):
    e = {k: v for k, v in EDITS['exam'].items()}
    pair = lambda x: [t.strip() for t in x.split(' | ')]
    topic = {v['id'][0] for k, v in EDITS.items() if re.match(r'S\d\d$', k) and 'id' in v}
    structure = []
    for line in e['row']:
        tasks, what, count, tp = pair(line)
        if tp not in topic:
            problems_all.append(f'exam.json: unknown topic {tp}')
        structure.append({'tasks': tasks, 'what': what, 'count': int(count), 'topic': tp})
    if sum(r['count'] for r in structure) != 27:
        problems_all.append('exam.json: the module must have 27 questions')
    write('exam.json', {'id': 'sat', 'title': e['title'][0], 'subtitle': e['subtitle'][0], 'summary': e['summary'][0], 'minutes': int(e['minutes'][0]),
                        'facts': [pair(x) for x in e['fact']], 'structure': structure, 'topics': ids,
                        'tests': [EDITS[d]['id'][0] for d in ('S01', 'S25', 'S26')], 'note': e['note'][0],
                        'sources': [dict(zip(('title', 'url'), pair(x))) for x in e['source']]})


main()
