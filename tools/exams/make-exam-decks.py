"""Builds one deck per task of TOEFL and IELTS from content/exams/<exam>/topics/*.json.

    python -I tools/exams/make-exam-decks.py toefl|ielts [--out FOLDER] [--template DECK.pptx] [--force] [topic id ...]

Slides, text measurement and the .pptx package come from make-ct-decks.py; this file lays out what these exams have
on top of ЦТ: recordings, long texts, building a sentence, writing and speaking with a model answer. Blocks that do
not fit one slide go on to the next. A deck that was edited in PowerPoint afterwards is kept unless --force is given.
"""
import argparse
import hashlib
import importlib.util
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ct_decks', HERE / 'make-ct-decks.py')
ct = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ct)
from_ct = ('Para Strip Cards Numbered Question Pill Muted Passage KeyRow Table frame stack fit_size dark rich plain tidy deep upper_first count_word '
           'paras_height text_width note_block example_line INK WHITE TEAL GREEN RED AMBER SAND MUTED GREY LINE LEFT WIDTH FOOT TOP TOP_PLAIN TOP_PILL BOTTOM NB').split()
globals().update({name: getattr(ct, name) for name in from_ct})

# ---------------------------------------------------------------- «ты» → «вы» for texts written freely
YOU = {'ты': 'вы', 'тебе': 'вам', 'тебя': 'вас', 'тобой': 'вами', 'твой': 'ваш', 'твоя': 'ваша', 'твоё': 'ваше', 'твое': 'ваше', 'твои': 'ваши',
       'твоего': 'вашего', 'твоему': 'вашему', 'твоём': 'вашем', 'твоим': 'вашим', 'твоими': 'вашими', 'твоих': 'ваших', 'твою': 'вашу', 'твоей': 'вашей'}
WORD = re.compile(r'[А-Яа-яЁё]+(?:-[А-Яа-яЁё]+)*')
NOT_VERBS = {'лишь'}
ct_vy = ct.vy
asked = {}                  # words that look like an imperative and are not in the list: shown after a run


def vy(text):
    def swap(m):
        word = m.group()
        low = word.lower()
        new = YOU.get(low) or IMPERATIVES.get(low)
        if not new and low not in NOT_VERBS:
            new = next((low[:-len(a)] + b for a, b in (('ешься', 'етесь'), ('ишься', 'итесь'), ('ёшься', 'ётесь'), ('ешь', 'ете'), ('ишь', 'ите'), ('ёшь', 'ёте')) if low.endswith(a)), None)
        if not new:
            if low not in ct.VY and re.search(r'(й|и|ь|йся|ись|ься)$', low) and len(low) > 3:
                asked.setdefault(low, text[:100])
            return word
        return new[0].upper() + new[1:] if word[0].isupper() else new

    had = re.search(r'(?<![А-Яа-яЁё])[Тт]ы(?![А-Яа-яЁё])', text)
    text = WORD.sub(swap, text)
    if had:                                                  # «ты понял», «ты не сам написал»
        text = re.sub(r'(?<![А-Яа-яЁё])([Вв]ы (?:(?:не|уже|сразу|что-то|это|ничего|сам|бы|всё) )*[а-яё]+)л(ся)?(?![А-Яа-яЁё])', lambda m: m.group(1) + ('лись' if m.group(2) else 'ли'), text)
        text = re.sub(r'(?<![А-Яа-яЁё])сам(?![А-Яа-яЁё])', 'сами', text)
        for old, new in (('получил вы', 'получили вы'), ('но выбрал', 'но выбрали'), ('вы должен', 'вы должны'), ('слышал, чувствовал', 'слышали, чувствовали')):
            text = text.replace(old, new)
    return ct_vy(text)


def polite(word):
    return word[:-2] + 'тесь' if word.endswith('ся') else word[:-3] + 'итесь' if word.endswith('ись') else word + 'те'


IMPERATIVES = {w: polite(w) for w in """возвращайся восстанавливай выписывай глотай допиши дослушай замечай застревай заучивай извиняйся лови
              нарисуй обрати отбери отбрось открой отличай отсей пожалуйся помечай представляй пристрой пытайся различай раскрой решай своди склей спутай считай трать уходи
              дели ешь бойся волнуйся вспоминай встань выдели выиграй выполни говори готовься группируй двигайся делай добавляй докажи дополни задай заканчивай
              закончи замени заменяй засиживайся зачёркивай избегай изучи используй меняй набросай нажми назови напиши начинай объясни объясняй
              опиши описывай опусти ориентируйся останавливайся остановись отведи ответь отвечай отложи отметь отмечай переключай переключись
              переписывай перепиши переспроси перестраивай перефразируй переходи перейди поворачивайся повторяй повтори подбери подчеркни
              послушай поставь придумай пробеги собери ставь теряй перечисли подготовь сосчитай проверь убери выбирай учитывай опирайся расставь продолжай проговаривай пройди пропусти пропускай прослушай разверни раздели расскажи сверяй связывай скажи
              следи слушай смягчай соединяй соедини сокращай сопоставь спиши сравнивай сформулируй тренируйся укажи указывай иди дай жди будь
              держи держись возьми произнеси произноси представь старайся постарайся записывай запиши угадывай читай думай подумай начни""".split()}
ct.vy = vy                  # deep() of the other script uses it too
CONTENT = HERE.parent.parent / 'content' / 'exams'
EXAMS = {
    'toefl': {'name': 'TOEFL iBT', 'folder': Path('D:/ENGLISH/TOEFL'), 'file': 'TOEFL'},
    'ielts': {'name': 'IELTS Academic', 'folder': Path('D:/ENGLISH/IELTS'), 'file': 'IELTS'},
}
ct_title_size = ct.title_size
ct.title_size = lambda text, width, sizes=(28, 26, 24, 22): ct_title_size(text, width, (*sizes, 20, 19, 18, 17, 16))
SECTIONS = ('Reading', 'Listening', 'Writing', 'Speaking')
MIN = 15.5              # a slide that needs smaller text is split


# ---------------------------------------------------------------- blocks these exams need
class Multi(Question):
    """Question card whose text may have several lines."""
    def paras(self, s):
        first, *rest = [t for t in re.split(r'\n+', self.text) if t.strip()] or ['']
        lead = [(f'{self.no}. ', {'b': True, 'color': TEAL})] if self.no else []
        paras = [Para(lead + rich(first, INK, True), s)] + [Para(rich(t), s, before=s * 0.2) for t in rest]
        return paras + (self.option_rows(s) if self.options else [])


class Text(Passage):
    """Part of a text: paragraphs, with the title on the first part only."""
    def __init__(self, title, paragraphs):
        self.title, self.paragraphs = title, paragraphs

    def paras(self, s):
        paras = [Para([(self.title, {'b': True, 'color': INK})], s * 1.05, 1.35)] if self.title else []
        return paras + [Para(p if isinstance(p, list) else gaps(p), s, 1.4, before=s * 0.45) for p in self.paragraphs]


class Mini(Cards):
    """Cards without the generous inner space, for time and length of an answer."""
    def __init__(self, cards):
        super().__init__(cards, spread=0.2, grow=0.8, bullets=False)


def gaps(text):
    runs = []
    for piece in re.split(r'(\(\d{1,2}\) ?\w*_{2,})', text):
        if re.match(r'\(\d', piece):
            runs.append((piece.replace(' ', NB), {'b': True, 'color': TEAL}))
        elif piece:
            runs += rich(piece)
    return runs


# ---------------------------------------------------------------- pagination
def fits(blocks, top, size=MIN, gap=11.0):
    return sum(b.natural(size) for b in blocks) + gap * (len(blocks) - 1) <= BOTTOM - top


def pages(blocks, top, size=MIN, most=99):
    """Contiguous groups, as few as possible, the fullest one as light as possible."""
    n = len(blocks)
    heights = [b.natural(size) + 11 for b in blocks]
    room = BOTTOM - top + 11
    best = [(0, 0.0, [])] + [None] * n            # (pages, tallest, starts)
    for end in range(1, n + 1):
        for start in range(max(0, end - most), end):
            tall = sum(heights[start:end])
            if best[start] is None or (tall > room and end - start > 1):
                continue
            cand = (best[start][0] + 1, max(best[start][1], tall), best[start][2] + [start])
            if best[end] is None or cand[:2] < best[end][:2]:
                best[end] = cand
    starts = best[n][2] + [n]
    return [blocks[a:b] for a, b in zip(starts, starts[1:])]


def split_text(title, paragraphs, top, size=MIN):
    """Text blocks that fit a slide each; a long paragraph is cut between sentences."""
    parts = []
    for p in paragraphs:
        if isinstance(p, str) and not fits([Text(title, [p])], top, size):
            chunk = ''
            for sentence in re.split(r'(?<=[.!?]) (?=[A-Z«"“])', p):
                if chunk and not fits([Text(title, [f'{chunk} {sentence}'])], top, size):
                    parts.append(chunk)
                    chunk = sentence
                else:
                    chunk = f'{chunk} {sentence}'.strip()
            parts.append(chunk)
        else:
            parts.append(p)
    out, now = [], []
    for p in parts:
        if now and not fits([Text(title, now + [p])], top, size):
            out.append(now)
            now = []
        now.append(p)
    out.append(now)
    return [Text(title if i == 0 else None, chunk) for i, chunk in enumerate(out)]


def halves(block):
    """A block that is too tall for one slide becomes two."""
    if isinstance(block, Table) and len(block.rows) > 3:
        m = (len(block.rows) + 1) // 2
        return [Table(block.head, block.rows[:m]), Table(block.head, block.rows[m:])]
    if isinstance(block, Strip) and len(block.texts) > 1:
        m = (len(block.texts) + 1) // 2
        return [Strip(block.texts[:m], block.tone, block.label), Strip(block.texts[m:], block.tone)]
    if isinstance(block, Cards) and len(block.cards) == 1 and len(block.cards[0]['items']) > 1:
        c = block.cards[0]
        m = (len(c['items']) + 1) // 2
        return [Cards([{**c, 'items': part}]) for part in (c['items'][:m], c['items'][m:])]
    return [block]


# ---------------------------------------------------------------- theory
def blocks_of(kind, source, count=0):
    result = []
    for i, b in enumerate(source):
        t = b['t']
        if t == 'p':
            result.append(Strip([b['text']], 'white' if kind != 'format' or i else 'sand'))
        elif t == 'list' and b.get('ordered'):
            for text in b['items']:
                count += 1
                result.append(Numbered(count, text))
        elif t == 'list':
            result.append(Cards([{'items': b['items']}]) if len(b['items']) > 1 else Strip(b['items']))
        elif t == 'table':
            result.append(Table(b['head'], b['rows']))
        elif t == 'examples':
            result.append(Strip([example_line(x) for x in b['items']]))
        elif t == 'note':
            result.append(note_block(b))
        elif t == 'compare':
            tones = ('red', 'green') if kind == 'trap' else ('white', 'white')
            colors = (RED, GREEN) if kind == 'trap' else (INK, INK)
            result.append(Cards([{'head': c['title'], 'items': [rich(x, color) for x in c['items']], 'tone': tone}
                                 for c, tone, color in zip(b['columns'], tones, colors)], aligned=True))
        else:
            raise SystemExit(f'theory block {t} is not supported')
    # neighbouring one-line strips of the same tone make one card
    merged = []
    for b in result:
        last = merged[-1] if merged else None
        if isinstance(b, Strip) and isinstance(last, Strip) and b.tone == last.tone == 'white' and not b.label and not last.label:
            merged[-1] = Strip(last.texts + b.texts)
        else:
            merged.append(b)
    return merged, count


# ---------------------------------------------------------------- the deck
class Deck:
    def __init__(self, exam, path):
        self.exam, self.cfg = exam, EXAMS[exam]
        self.topic = json.loads(path.read_text(encoding='utf-8'))
        self.section_name = next((s for s in SECTIONS if s in self.topic['part']), self.topic['part'])
        self.name = f'{self.cfg["name"]} · {self.section_name} · {plain(self.topic["title"])}'
        self.slides, self.sections = [], []
        for t in self.topic['theory']:
            t['title'], t['blocks'] = vy(t['title']), deep(t['blocks'])
        for s in self.topic['sets']:
            s['title'], s['instruction'] = vy(s['title']), vy(s.get('instruction', ''))
            for item in s['items']:
                item['why'] = vy(item['why'])
                if item.get('checks'):
                    item['checks'] = deep(item['checks'])
                item['q'] = vy(item.get('q', ''))
        self.build()

    def of(self, kind):
        return [t for t in self.topic['theory'] if t['kind'] == kind]

    def add(self, slide, notes=''):
        slide.notes = notes
        color = 'A9B1C2' if slide.bg == INK else GREY
        slide.shape('Footer', LEFT, FOOT, 640, 16.2, [Para([(f'{self.cfg["name"]} · {self.section_name} · ', {'color': color}), ('{slide}', {'color': color, 'no': len(self.slides) + 1})], 12, 1.35)])
        self.slides.append(slide)

    def section(self, title):
        self.sections.append((title, len(self.slides)))

    def block(self, no, title, text):
        self.section(f'{no}. {title}')
        self.add(dark('section', f'БЛОК {no}', [title], text, 44.0))

    def spread(self, blocks, make, top, smax, notes='', smin=14.0):
        """Draws the blocks on as many slides as they need. make(page, pages) returns a slide with its header."""
        if not fits(blocks, top) and len(blocks) == 1:
            blocks = halves(blocks[0])
        groups = pages(blocks, top)
        for i, group in enumerate(groups):
            sl = make(i, len(groups))
            stack(sl, group, top, smax, smin)
            self.add(sl, notes(i, group) if callable(notes) else notes)

    # ------------------------------------------------------------ slides
    def build(self):
        t, name = self.topic, f'{self.cfg["name"]} · {self.section_name}'.upper()
        rules, traps, examples, steps, sheets = (self.of(k) for k in ('rule', 'trap', 'example', 'algorithm', 'cheatsheet'))
        sets, items = t['sets'], sum(len(s['items']) for s in t['sets'])
        self.kinds = {i['type'] for s in sets for i in s['items']}
        tasks = count_word(items, 'задание', 'задания', 'заданий')
        self.section('Начало')
        self.add(dark('title', name, self.title_lines(plain(vy(t['title']))), f'{vy(t["summary"])} Теория, ловушки, разборы и {tasks} с ответами.'),
                 f'Колода для репетитора: {self.name}. Те же задания есть на сайте в разделе «Экзамены».')
        self.howto(len(rules), len(traps), len(examples), len(sets), tasks)
        for f in self.of('format'):
            self.theory(f, 'format', 'ФОРМАТ ЗАДАНИЯ')
        self.block(1, 'Алгоритм', 'Порядок действий и время на каждый шаг.')
        for x in steps:
            self.theory(x, 'algorithm', 'АЛГОРИТМ')
        self.block(2, 'Правила и язык', f'{count_word(len(rules), "тема", "темы", "тем")}: что нужно знать, чтобы делать это задание уверенно.')
        for i, x in enumerate(rules, 1):
            self.theory(x, 'rule', f'ПРАВИЛА · {i} ИЗ {len(rules)}')
        self.block(3, 'Ловушки', 'Места, где теряют баллы чаще всего.')
        for i, x in enumerate(traps, 1):
            self.theory(x, 'trap', f'ЛОВУШКА {i} ИЗ {len(traps)}', SAND, (RED, WHITE))
        self.block(4, 'Разборы', 'Решаем вместе по шагам: подсказка, решение, проверка.')
        for i, x in enumerate(examples, 1):
            self.theory(x, 'example', f'РАЗБОР {i} ИЗ {len(examples)}', pill=(AMBER, INK))
        self.block(5, 'Практика', f'{count_word(len(sets), "набор", "набора", "наборов")}, {tasks}. ' + (
            'После каждого задания идут образец ответа и список для проверки.' if self.kinds & {'essay', 'speak'} else 'После каждого набора идёт ключ, пояснения есть и в заметках.'))
        for s in sets:
            self.practice(s)
        if sheets:
            self.block(6, 'Шпаргалка', 'Главное на одном экране: повторите перед экзаменом.')
            for x in sheets:
                self.theory(x, 'cheatsheet', 'ШПАРГАЛКА')
        self.section('Итог')
        self.add(dark('final', name, ['Готово!'], 'Повторите шпаргалку, вернитесь к ловушкам и решите ещё один набор на время.'))

    @staticmethod
    def title_lines(title):
        words, lines = title.split(' '), ['']
        for w in words:
            if text_width(f'{lines[-1]} {w}', 46, True) > WIDTH and lines[-1]:
                lines.append(w)
            else:
                lines[-1] = f'{lines[-1]} {w}'.strip()
        return lines

    def howto(self, rules, traps, examples, sets, tasks):
        cards = [('1 · Формат и алгоритм', 'Что дано, сколько времени и в каком порядке действовать.'),
                 ('2 · Правила', f'{count_word(rules, "тема", "темы", "тем")}: язык и приёмы для этого задания.'),
                 ('3 · Ловушки и разборы', f'{count_word(traps, "ловушка", "ловушки", "ловушек")} и {count_word(examples, "разбор", "разбора", "разборов")}.'),
                 ('4 · Практика', f'{count_word(sets, "набор", "набора", "наборов")}, {tasks}.')]
        if any(p.get('audio') for s in self.topic['sets'] for p in s.get('passages', {}).values()) or any(i.get('say') for s in self.topic['sets'] for i in s['items']):
            tip = 'Записи: прочитайте текст из заметок вслух или включите набор на сайте. На экзамене запись звучит один раз.'
        elif self.kinds & {'essay', 'speak'}:
            tip = 'Совет: сначала ученик отвечает на время, потом сравнивает свой ответ с образцом и отмечает пункты проверки.'
        else:
            tip = 'Совет: давайте набор на время, а ключ открывайте после всех ответов.'
        sl = frame('howto', 'КАК ПОЛЬЗОВАТЬСЯ КОЛОДОЙ', 'От формата к практике')
        stack(sl, [Cards([{'head': h, 'items': [x]} for h, x in cards[i:i + 2]], spread=0.3) for i in (0, 2)] + [Strip([tip], 'sand')], TOP, 20)
        self.add(sl)

    def theory(self, t, kind, kicker, bg=ct.CREAM, pill=None):
        title = upper_first(re.sub(r'^(Ловушка|Разбор|Шпаргалка)( \d+)?( из \d+)?: ', '', plain(t['title'])))
        blocks, _ = blocks_of(kind, t['blocks'])
        top = TOP_PILL if pill else TOP
        flat = []
        for b in blocks:
            flat += [b] if fits([b], top) else halves(b)

        def make(i, n):
            return frame(kind, kicker + (f' · {i + 1}/{n}' if n > 1 else ''), title, bg, pill)
        self.spread(flat, make, top, 20)

    # ------------------------------------------------------------ practice
    @staticmethod
    def pieces(item):
        """Shuffled pieces of a sentence; the order is the same in every run."""
        all_ = item['parts'] + item.get('extra', [])
        mixed = sorted(all_, key=lambda p: hashlib.md5(f'{item["id"]}{p}'.encode()).hexdigest())
        return mixed[::-1] if mixed[:len(item['parts'])] == item['parts'] else mixed

    @staticmethod
    def sentence(item):
        text = ' '.join(x for x in (item.get('start'), ' '.join(item['parts'])) if x)
        text = re.sub(r'\s+([.,!?])', r'\1', f'{text} {item.get("end", "")}'.strip())
        return text[0].upper() + text[1:]

    def answer(self, item):
        if item['type'] == 'choice':
            text = item['options'][item['answer']]
            return f'{chr(65 + item["answer"])}' + (f' · {text}' if len(text) < 26 else '')
        if item['type'] == 'order':
            return self.sentence(item)
        if item['type'] == 'error':
            return f'{chr(65 + item["answer"])} → {item["fix"]}'
        return ' / '.join(item['answers'][:2])

    def explain(self, items, first):
        out = []
        for n, item in enumerate(items, first):
            text = item['options'][item['answer']] if item['type'] == 'choice' else ''
            out.append(f'{n}. {self.answer(item)}{f" ({text})" if len(text) >= 26 else ""} — {plain(item["why"])}')
            for option, why in zip(item.get('options', []), item.get('whyNot') or []):
                if why:
                    out.append(f'   {plain(option)}: {plain(vy(why))}')
        return '\n'.join(out)

    def card(self, no, item):
        if item['type'] == 'order':
            line = '  ·  '.join(self.pieces(item))
            start, end = item.get('start') or '', item.get('end') or ''
            given = f'\n{start} … {end}'.replace(' .', '.').replace(' ?', '?') if start or len(end) > 1 else '  (это вопрос)' if end == '?' else ''
            return Multi(no, f'{item["q"]}\n{line}{given}')
        if item['type'] == 'error':
            return Multi(no, item['q'], item['parts'], grow=1.2)
        q = item['q'] or ('Слушаем вопрос' if item.get('say') else '')
        return Multi(no, q, item.get('options'), item.get('base'), grow=1.2)

    def practice(self, s):
        groups, number = [], 1
        for item in s['items']:                       # neighbouring items of one passage stay together
            key = item.get('passage')
            if not groups or groups[-1][0] != key:
                groups.append((key, number, []))
            groups[-1][2].append(item)
            number += 1
        self.intro = [Strip([s['instruction']], 'sand')] if s['instruction'] else []
        if s.get('bank'):
            self.intro.append(Strip([',  '.join(s['bank'])], label='Слова из рамки:'))
        for key, first, items in groups:
            p = s.get('passages', {}).get(key)
            open_, closed = [i for i in items if i['type'] in ('essay', 'speak')], [i for i in items if i['type'] not in ('essay', 'speak')]
            # gaps of a form are filled in the form itself, so its questions need no slides of their own
            inside = bool(p and closed) and all(i['type'] == 'write' and re.search(rf'\({n}\)\s*\w*_{{2,}}', p.get('text', '')) for n, i in enumerate(closed, first))
            if p:
                self.passage(s, p, closed if inside else (), first)
            together = bool(p and p.get('audio') and closed) and self.key_and_script(s, p, closed, first, draw=False)
            if closed and inside:
                self.key(s, closed, first)
            elif closed:
                blocks = self.with_intro([self.card(n, i) for n, i in enumerate(closed, first)])
                heard = '\n'.join(f'{n}. {i["say"]}' for n, i in enumerate(closed, first) if i.get('say'))
                notes = (f'Прочитайте вслух один раз\n{heard}\n\n' if heard else '') + 'Ответы и пояснения\n' + self.explain(closed, first)
                self.spread(blocks, lambda i, n: frame('practice', None, s['title'], label=self.label(closed, i, n)), TOP_PLAIN, 21, notes)
                if together:
                    self.key_and_script(s, p, closed, first)
                else:
                    self.key(s, closed, first)
            short = [i for i in open_ if i['type'] == 'speak' and len(i['q']) < 130 and '\n' not in i['q'] and len(open_) > 2]
            if short and len(short) == len(open_):
                self.quick(s, open_, first)
            else:
                for n, item in enumerate(open_, first):
                    self.open(s, n, item, len(items))
            if p and p.get('audio') and not together:
                self.script(s, p)

    @staticmethod
    def label(items, i, n):
        return f'{count_word(len(items), "задание", "задания", "заданий")}' + (f' · {i + 1}/{n}' if n > 1 else '')

    def with_intro(self, blocks):
        """The instruction of a set stands above its first slide."""
        intro, self.intro = self.intro, []
        return intro + blocks

    def passage(self, s, p, items=(), first=1):
        title, long = plain(p.get('title') or 'Текст'), []
        if text_width(title, 18, True) > WIDTH - 120:          # a heading of a chart may take two lines
            long, title = [Strip([f'**{title}**'])], s['title']
        if p.get('audio'):
            script = '\n'.join(f'{a["who"]}: {a["text"]}' if a.get('who') else a['text'] for a in p['audio'])
            who = list(dict.fromkeys(a['who'] for a in p['audio'] if a.get('who')))
            sl = frame('listen', 'СЛУШАЕМ', title)
            about = Strip([f'Говорят: {", ".join(who)}.' if len(who) > 1 else 'Говорит один человек.', 'Запись звучит один раз. Сначала прочитайте вопросы.'])
            stack(sl, self.with_intro([about]), TOP, 24, bottom=TOP + (240 if self.intro else 150))
            self.add(sl, 'Прочитайте вслух или включите набор на сайте\n' + script)
        blocks = []
        if p.get('text'):
            paragraphs = [x for x in re.split(r'\n+', p['text']) if x.strip()]
            blocks = split_text(None, paragraphs, TOP_PLAIN)
            if self.intro and not fits(self.intro + blocks[:1], TOP_PLAIN):          # leave room for the instruction
                blocks = split_text(None, paragraphs, TOP_PLAIN + sum(b.natural(MIN) + 11 for b in self.intro))
        if p.get('table'):
            blocks += long + [Table(p['table']['head'], p['table']['rows'])]
        elif long and blocks:
            blocks[0].title = plain(p['title'])
        if blocks:
            notes = f'Ответы и пояснения\n{self.explain(items, first)}' if items else ''
            self.spread(self.with_intro(blocks), lambda i, n: frame('passage', None, title, label=f'текст · {i + 1}/{n}' if n > 1 else 'текст'), TOP_PLAIN, 22, notes)

    def key_and_script(self, s, p, items, first, draw=True):
        """A short recording and its two or three answers share a slide. Returns whether they fit."""
        text = split_text(None, self.lines(p), TOP_PLAIN)
        rows = [KeyRow(n, self.answer(i), i['why']) for n, i in enumerate(items, first)]
        for b in rows:
            b.column = max(r.answer_width(18) for r in rows) / 18
        if len(items) > 4 or len(text) > 1 or not fits(rows + text, TOP_PLAIN):
            return False
        if draw:
            sl = self.sand('key', f'Ключ и текст записи · {plain(p.get("title") or s["title"])}')
            stack(sl, rows + text, TOP_PLAIN, 18)
            self.add(sl, 'Пояснения\n' + self.explain(items, first))
        return True

    @staticmethod
    def lines(p):
        lines = [([(f'{a["who"]}: ', {'b': True, 'color': TEAL})] if a.get('who') else []) + rich(a['text']) for a in p['audio']]
        if len(lines) == 1 or any(not fits([Text(None, [x])], TOP_PLAIN) for x in lines):      # a talk: cut between sentences
            lines = [a['text'] for a in p['audio']]
        return lines

    def script(self, s, p):
        self.spread(split_text(None, self.lines(p), TOP_PLAIN), lambda i, n: self.sand('script', f'Текст записи · {plain(p.get("title") or s["title"])}', f'{i + 1}/{n}' if n > 1 else ''), TOP_PLAIN, 19)

    @staticmethod
    def sand(kind, title, label=''):
        size, room = 18, WIDTH - 130
        title = tidy(title)
        while text_width(title, size, True) > room:
            title = title[:-2].rstrip(' ·…') + '…'
        return frame(kind, None, title, SAND, label=label or None)

    def key(self, s, items, first):
        blocks = [KeyRow(n, self.answer(i), i['why']) for n, i in enumerate(items, first)]
        if any(i['type'] == 'order' for i in items):
            blocks = [Strip([[(f'{n}. ', {'b': True, 'color': INK}), (self.sentence(i), {'b': True, 'color': GREEN})], rich(i['why'], MUTED)]) for n, i in enumerate(items, first)]
        else:
            wide = max(b.answer_width(18) for b in blocks)
            for b in blocks:
                b.column = wide / 18
        name = s['title'].split(' · ')[0]
        self.spread(blocks, lambda i, n: self.sand('key', f'Ключ · {name}', f'ответы · {i + 1}/{n}' if n > 1 else 'ответы'), TOP_PLAIN, 18, 'Пояснения\n' + self.explain(items, first))

    def quick(self, s, items, first):
        """Short questions and sentences to repeat: all on one or two slides, then the answers."""
        repeat = all(i.get('say') and plain(i['say']).strip() == plain(i['model']).strip() for i in items)
        seconds = sorted({i['seconds'] for i in items})
        time = f'{seconds[0]}–{seconds[-1]} с на ответ' if len(seconds) > 1 else f'{seconds[0]} с на ответ'
        said = '\n'.join(f'{n}. {i["say"]}' for n, i in enumerate(items, first) if i.get('say'))
        notes = (f'Прочитайте вслух, каждую фразу один раз\n{said}\n\n' if said else '') + '\n\n'.join(f'{n}. {i["model"]}\n{plain(i["why"])}' for n, i in enumerate(items, first))
        if repeat:
            self.intro = []
            sl = frame('open', None, s['title'], label=time)
            stack(sl, [Strip([f'Слушаем {count_word(len(items), "предложение", "предложения", "предложений")} и повторяем каждое один раз.',
                              'Тексты в заметках: прочитайте их в обычном темпе.'], 'sand')], TOP_PLAIN, 24, bottom=270)
            self.add(sl, notes)
            blocks = [Strip([[(f'{n}. ', {'b': True, 'color': TEAL})] + rich(i['say'], INK, True), rich(i['why'], MUTED)]) for n, i in enumerate(items, first)]
        else:
            self.spread(self.with_intro([Multi(n, i['q'] or 'Слушаем вопрос') for n, i in enumerate(items, first)]), lambda i, n: frame('open', None, s['title'], label=time), TOP_PLAIN, 22, notes)
            blocks = [Strip([[(f'{n}. ', {'b': True, 'color': TEAL})] + rich(i.get('say') or i['q'], INK, True)] + [t for t in re.split(r'\n+', i['model']) if t.strip()])
                      for n, i in enumerate(items, first)]
        name = s['title'].split(' · ')[0]
        self.spread(blocks, lambda i, n: self.sand('model', f'{"Предложения" if repeat else "Образцы ответов"} · {name}', f'{i + 1}/{n}' if n > 1 else ''), TOP_PLAIN, 20, notes)
        checks = items[0]['checks']
        if checks != getattr(self, 'checks', None):
            self.checks = checks
            self.spread([Cards([{'head': 'Проверяем ответ', 'items': checks}])], lambda i, n: self.sand('checks', f'Проверка · {name}'), TOP_PLAIN, 22)

    def open(self, s, no, item, total):
        essay = item['type'] == 'essay'
        paragraphs = [x for x in re.split(r'\n+', item['q']) if x.strip()]
        if item.get('say') and not essay:
            paragraphs = paragraphs or ['Слушаем и отвечаем.']
        minutes = [{'head': 'Время', 'items': [f'{item["minutes"]} минут' if essay else (f'{item["prep"]} с на подготовку, ' if item.get('prep') else '') + f'{item["seconds"]} с на ответ']}]
        if essay:
            minutes.append({'head': 'Объём', 'items': [f'{item["words"][0]}–{item["words"][1]} слов']})
        notes = (f'Прочитайте вслух один раз: {item["say"]}\n\n' if item.get('say') else '') + 'Образец\n' + item['model'] + '\n\n' + plain(item['why'])
        label = f'{no} из {total}' if total > 1 else None
        self.spread(self.with_intro([Strip(paragraphs), Mini(minutes)]), lambda i, n: frame('open', None, s['title'], label=label), TOP_PLAIN, 22, notes)
        heard = [rich(item['say'], INK, True)] if item.get('say') else []
        blocks = ([Strip(heard, label='Звучит:')] if heard and item['say'].strip() != item['model'].strip() else []) + split_text(None, [x.replace('\n', ' ') for x in re.split(r'\n{2,}', item['model'])], TOP_PLAIN)
        self.spread(blocks, lambda i, n: self.sand('model', f'Образец · {s["title"].split(" · ")[0]}, {no}', f'{i + 1}/{n}' if n > 1 else ''), TOP_PLAIN, 21)
        if item['id'] == s['items'][0]['id'] or item['checks'] != s['items'][0].get('checks'):
            self.spread([Cards([{'head': 'Проверяем ответ', 'items': item['checks']}]), Strip([item['why']], 'sand')],
                        lambda i, n: self.sand('checks', f'Проверка · {s["title"].split(" · ")[0]}, {no}'), TOP_PLAIN, 20)


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('exam', choices=EXAMS)
    ap.add_argument('topics', nargs='*')
    ap.add_argument('--out', type=Path)
    ap.add_argument('--template', type=Path, default=ct.DECK_DIR / ct.TEMPLATE)
    ap.add_argument('--force', action='store_true', help='replace a generated deck even if it was edited in PowerPoint')
    ap.add_argument('--words', action='store_true', help='list the words that look like an imperative and stay as they are')
    args = ap.parse_args()
    out = args.out or EXAMS[args.exam]['folder']
    out.mkdir(parents=True, exist_ok=True)
    source = CONTENT / args.exam
    info = json.loads((source / 'exam.json').read_text(encoding='utf-8')) if (source / 'exam.json').exists() else {}
    listed = [t if isinstance(t, str) else t['id'] for t in info.get('topics', [])]
    order = listed or sorted(p.stem for p in (source / 'topics').glob('*.json'))
    for no, topic in enumerate(order, 1):
        if args.topics and topic not in args.topics:
            continue
        deck = Deck(args.exam, CONTENT / args.exam / 'topics' / f'{topic}.json')
        title = plain(deck.topic['title'])
        title = re.sub(rf'^{deck.section_name}: ', '', title)
        title = re.sub(r'[<>:"/\\|?*]+', ' ', title.split(':')[0]).strip()
        target = out / f'{EXAMS[args.exam]["file"]} · {deck.section_name} · {no:02d} {title}.pptx'
        if target.exists() and not ct.generated(target) and not args.force:
            print(f'kept    {target.name}: edited after it was generated (use --force to replace it)')
            continue
        ct.write_deck(deck, args.template, target)
        sizes = [sl.size for sl in deck.slides if sl.size]
        print(f'written {target.name}: {len(deck.slides)} slides, text {min(sizes):g}–{max(sizes):g} pt')
    if ct.unknown_chars:
        print('no width for:', ' '.join(sorted(ct.unknown_chars)))
    for word, text in sorted(ct.ty_left):
        print(f'«ты» form left: {word} | {text}')
    if args.words:
        for word, text in sorted(asked.items()):
            print(f'{word} | {text}')


if __name__ == '__main__':
    main()
