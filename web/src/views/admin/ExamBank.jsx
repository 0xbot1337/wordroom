// «Задания экзамена» in the owner's panel: remarks, disputed tasks, edits with a history and a rollback, statistics, repeats.
// Decisions are kept on the server over the published files, so they survive a new release (lib/exam-edits.js).
import { useEffect, useMemo, useState } from 'preact/hooks';
import { api } from '../../lib/api.js';
import { fetchData, getExamsIndex } from '../../lib/data.js';
import { forgetEdits } from '../../lib/exam-edits.js';
import { CATEGORY, FILTERS, STATUS, formOf, joinBank, patchOf, seenOf, share, textFor } from './exam-bank.js';
import { KINDS, findDupes, rowsOf } from './exam-dupes.js';

const PAGE = 20, EXAM = 'ct';
const LEVELS = [['easy', 'Лёгкий'], ['medium', 'Средний'], ['hard', 'Сложный'], ['top', 'Очень сложный']];
const ACTION = { edit: 'Правка', exclude: 'Исключено', restore: 'Возвращено', approve: 'Одобрено', recheck: 'На повторную проверку' };
const when = (t) => new Date(t).toLocaleString('ru', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const bare = (s) => String(s ?? '').replace(/\*\*/g, '');
const answerOf = (it) => (it.type === 'choice' ? it.options[it.answer] : it.type === 'error' ? `${it.parts[it.answer]} → ${it.fix}` : it.answers.join(' / '));

function Odd({ x }) {
  if (!x.stat) return null;
  const { n, right_n: ok, chosen } = x.stat, r = share(ok, n), o = x.odd ?? {};
  return (
    <p><small>Первых ответов: {n}, верно {Math.round(r.p * 100)}% (вероятно {Math.round(r.lo * 100)}–{Math.round(r.hi * 100)}%).
      {x.item.type === 'choice' && <> Выбирали: {x.item.options.map((t, i) => `${t} ${chosen?.[i] ?? 0}`).join(', ')}.</>}
      {o.hard && ' Слишком трудное.'}{o.easy && ' Слишком лёгкое.'}{o.rival != null && ` «${x.item.options[o.rival]}» выбирают чаще ключа: проверь ключ.`}{o.dead && ` Никто не выбирал: ${o.dead.map((i) => x.item.options[i]).join(', ')}.`}</small></p>
  );
}

function Task({ x, send }) {
  // `seen`: the history at the moment the form was opened. The form holds the text of that moment, so a reload must not change it.
  const [edit, setEdit] = useState(false), [seen, setSeen] = useState(null), [form, setForm] = useState(null), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const it = x.item, set = (k) => (e) => setForm({ ...form, [k]: e.currentTarget.value });
  const last = seenOf(x.history);
  const act = async (action, patch = null) => {
    setBusy(true); setError('');
    const bad = await send({ exam: EXAM, group: x.group, item: x.id, action, patch, source: action === 'edit' ? x.published : null, version: x.published.v ?? '', reason, expect: action === 'edit' ? seen : last });
    setBusy(false); setError(bad); if (!bad) { setEdit(false); setReason(''); }
  };
  // The patch is counted from the published text, so that an earlier edit stays in it.
  const patch = edit ? patchOf(x.published, form) : null, n = `${x.key}`;
  return (
    <div class="panel desk">
      <strong>{x.group} · {x.id} · {STATUS[x.st]}</strong>
      {(x.off || x.hidden) && <p>Сейчас скрыто на сайте</p>}
      {x.passage && <details><summary>Текст к заданию</summary><p>{x.passage}</p></details>}
      <p lang="en">{it.q ?? it.parts?.map((p, i) => `[${i + 1}] ${p}`).join(' ')}</p>
      {it.options && <ol lang="en">{it.options.map((o, i) => <li key={i}>{o}{i === it.answer ? ' (верный)' : ''}{it.whyNot?.[i] && <small lang="ru"> {bare(it.whyNot[i])}</small>}</li>)}</ol>}
      <p>Ключ: <strong lang="en">{answerOf(it)}</strong></p>
      <p><small>{bare(it.why)}</small></p>
      {x.note && <p><small>Причина скрытия: {x.note}</small></p>}
      {x.conflict?.length > 0 && <p role="alert">После твоего решения задание изменилось в новой версии сайта ({x.conflict.join(', ')}). Решение к этим полям не применяется, сверь и сохрани заново.</p>}
      <Odd x={x} />
      {x.reports.map((r) => <p key={r.id}>Жалоба от {when(r.created_at)}: <strong>{r.message}</strong>{r.version && r.version !== it.v ? ' (о прежней версии)' : ''}</p>)}
      {edit && <>
        {it.q != null && <label>Предложение<textarea rows={2} value={form.q} onInput={set('q')} /></label>}
        {it.type === 'choice' && <><label>Варианты, каждый с новой строки<textarea rows={4} value={form.options} onInput={set('options')} /></label><label>Номер верного варианта<input type="number" min="1" max="6" value={form.answer} onInput={set('answer')} /></label><label>Почему не подходят: строка на каждый вариант, у верного пустая<textarea rows={4} value={form.whyNot} onInput={set('whyNot')} /></label></>}
        {it.type === 'write' && <label>Верные ответы, каждый с новой строки, основной первым<textarea rows={3} value={form.answers} onInput={set('answers')} /></label>}
        {it.type === 'error' && <><label>Части предложения, каждая с новой строки<textarea rows={4} value={form.parts} onInput={set('parts')} /></label><label>Номер части с ошибкой<input type="number" min="1" max="8" value={form.answer} onInput={set('answer')} /></label><label>Исправление<input value={form.fix} onInput={set('fix')} /></label></>}
        <label>Объяснение<textarea rows={3} value={form.why} onInput={set('why')} /></label>
        <label>Трудность<select value={form.level} onChange={set('level')}>{LEVELS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></label>
        <p><small>{Object.keys(patch).length ? `Изменится: ${Object.keys(patch).join(', ')}.` : 'Пока ничего не изменено.'}</small></p>
      </>}
      <label>Причина решения<input id={`why-${n}`} maxLength={600} value={reason} onInput={(e) => setReason(e.currentTarget.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <div class="desk-row">
        {edit ? <><button disabled={busy || !Object.keys(patch).length} onClick={() => act('edit', patch)}>Сохранить правку</button><button onClick={() => setEdit(false)}>Отмена</button></>
          : <button onClick={() => { setForm(formOf(it)); setSeen(last); setError(''); setEdit(true); }}>Изменить</button>}
        {!edit && <><button disabled={busy || x.st === 4} onClick={() => act('approve')}>Одобрить</button>
          {x.off || x.st === 5 ? <button disabled={busy || x.hidden} onClick={() => act('restore')}>Вернуть</button> : <button disabled={busy} onClick={() => act('exclude')}>Исключить</button>}
          <button disabled={busy || x.st === 3} onClick={() => act('recheck')}>На повторную проверку</button></>}
      </div>
      {x.test && <p><small>Это задание полного варианта. Если его исключить, в варианте станет на одно задание меньше, поэтому лучше исправить.</small></p>}
      {x.history.length > 0 && <details><summary>История: {x.history.length}</summary>
        {x.history.map((e) => <div key={e.id}>
          <p>{ACTION[e.action]} · {when(e.created_at)}{e.undone_at ? ' · отменено' : ''}{e.reason ? `. ${e.reason}` : ''}</p>
          {e.patch && Object.entries(e.patch).map(([k, v]) => <p key={k}><small>{k}: <del>{JSON.stringify(e.base?.[k] ?? null)}</del> <ins>{JSON.stringify(v)}</ins></small></p>)}
          {!e.undone_at && !edit && <button disabled={busy} onClick={async () => { setBusy(true); setError(await send({ undo: String(e.id) })); setBusy(false); }}>Отменить это решение</button>}
        </div>)}
      </details>}
    </div>
  );
}

function Dupes({ rows, open }) {
  const [kind, setKind] = useState('leak'), found = useMemo(() => findDupes(rows), [rows]), list = found[kind];
  return <>
    <p><small>Программа только показывает похожие задания. Что с ними делать, решаешь ты: автоматически ничего не удаляется.</small></p>
    <label>Вид повтора<select value={kind} onChange={(e) => setKind(e.currentTarget.value)}>{Object.entries(KINDS).map(([k, t]) => <option key={k} value={k}>{t}: {found[k].length}</option>)}</select></label>
    {!list.length && <p>Таких нет.</p>}
    {list.slice(0, 60).map((d, i) => <div key={i} class="panel desk">
      <small>{d.rows ? `${d.rows.length} заданий: ${d.key}` : `Сходство ${Math.round(d.score * 100)}%`}</small>
      {(d.rows ?? [d.a, d.b]).slice(0, 8).map((n) => <p key={n}><button onClick={() => open(`${rows[n].group} ${rows[n].id}`)}>{rows[n].group} · {rows[n].id}</button> <span lang="en">{rows[n].item.q ?? rows[n].item.parts?.join(' ')}</span></p>)}
    </div>)}
    {list.length > 60 && <p>Показаны первые 60 из {list.length}.</p>}
  </>;
}

export default function ExamBank({ fail }) {
  const [files, setFiles] = useState(null), [data, setData] = useState(null), [stats, setStats] = useState([]), [model, setModel] = useState(null);
  const [filter, setFilter] = useState('todo'), [group, setGroup] = useState(''), [category, setCategory] = useState(''), [q, setQ] = useState(''), [page, setPage] = useState(0), [dupes, setDupes] = useState(false), [loadError, setLoadError] = useState('');
  const load = () => api.get(`/api/admin/exam-bank/${EXAM}`).then(setData, fail);
  useEffect(() => {
    load();
    api.get(`/api/admin/exam-bank/${EXAM}/stats`).then((r) => setStats(r.items), fail);
    api.get(`/api/admin/exam-bank/${EXAM}/calibration`).then(setModel, fail);
    // The published files as they are, without the edits over them.
    getExamsIndex().then(async (ix) => { const e = ix?.exams.find((x) => x.id === EXAM); setFiles(await Promise.all([...e.topics, ...e.tests].map((t) => fetchData(t.file)))); }).catch(() => setLoadError('Не удалось загрузить задания. Проверь связь и открой вкладку ещё раз.'));
  }, []);
  const rows = useMemo(() => (files ? rowsOf(files) : []), [files]);
  const bank = useMemo(() => (files && data ? joinBank(rows, data, stats) : null), [rows, files, data, stats]);
  const send = async (body) => {
    try { await api.post(`/api/admin/exam-bank/${body.undo ? 'undo' : 'edits'}`, body.undo ? { id: body.undo } : body); forgetEdits(); await load(); return ''; }
    catch (err) { if ([401, 403].includes(err.status)) fail(err); if (err.status === 409) { load(); if (body.action === 'edit') return 'Задание уже изменили в другом окне. Нажми «Отмена» и открой правку заново.'; } return err.message; }
  };
  if (loadError) return <p role="alert">{loadError}</p>;
  if (!bank) return <p>Загрузка…</p>;
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean), byStatus = Object.groupBy(bank, (x) => x.st);
  const list = bank.filter((x) => FILTERS[filter][1](x) && (!group || x.group === group) && (!category || x.reports.some((r) => r.category === category)) && (!words.length || words.every((w) => textFor(x).includes(w))));
  const go = (fn) => (e) => { fn(e.currentTarget.value); setPage(0); };
  return (
    <div class="desk">
      <p>{Object.entries(STATUS).filter(([s]) => byStatus[s]).map(([s, t]) => `${t}: ${byStatus[s].length}`).join('. ')}. Открытых жалоб: {data.reports.length}.</p>
      <p><small>{model?.inside != null ? `Прогноз и настоящие результаты: ${model.n} человек, попаданий в диапазон ${Math.round(model.inside * 100)}%, средняя ошибка ${Math.round(model.error)} баллов.` : `Настоящих результатов для сверки прогноза: ${model?.n ?? 0}. Сравнение появится, когда их станет ${model?.min ?? 10}.`}</small></p>
      <div class="desk-row"><button aria-pressed={!dupes} onClick={() => setDupes(false)}>Очередь и правки</button><button aria-pressed={dupes} onClick={() => setDupes(true)}>Повторы</button></div>
      {dupes ? <Dupes rows={rows} open={(text) => { setDupes(false); setFilter('all'); setGroup(''); setCategory(''); setQ(text); setPage(0); }} /> : <>
        <div class="desk-row">{Object.entries(FILTERS).map(([id, [t, fn]]) => <button key={id} aria-pressed={filter === id} onClick={() => { setFilter(id); setPage(0); }}>{t}: {bank.filter(fn).length}</button>)}</div>
        <label>Раздел<select value={group} onChange={go(setGroup)}><option value="">Все</option>{files.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}</select></label>
        {data.reports.length > 0 && <label>Вид жалобы<select value={category} onChange={go(setCategory)}><option value="">Любой</option>{Object.entries(CATEGORY).map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></label>}
        <label>Поиск по номеру и тексту<input type="search" value={q} onInput={go(setQ)} /></label>
        <p role="status">Найдено: {list.length}</p>
        {list.slice(page * PAGE, (page + 1) * PAGE).map((x) => <Task key={x.key} x={x} send={send} />)}
        {list.length > PAGE && <div class="desk-row"><button disabled={!page} onClick={() => setPage(page - 1)}>Назад</button>{page + 1} из {Math.ceil(list.length / PAGE)}<button disabled={(page + 1) * PAGE >= list.length} onClick={() => setPage(page + 1)}>Дальше</button></div>}
      </>}
    </div>
  );
}
