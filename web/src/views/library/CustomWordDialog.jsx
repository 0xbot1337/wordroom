// Add / edit / delete a custom word (p:custom:<uuid>, ARCHITECTURE §3.1):
// { en, ru, pos, example, kind: 'word'|'phrasal' }. Before saving a new spelling the dictionary is
// checked: «Такое слово уже есть в словаре — открыть его?».
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { Trash2 } from 'lucide-preact';
import { Button, ConfirmDialog, Dialog, Field, Segmented, Select, TextInput, Textarea } from '../../components/index.js';
import { statusPatch } from '../../lib/study.js';
import { api } from '../../lib/api.js';
import { isReportable, reportWords, sharingWords } from '../../lib/word-reports.js';
import { user, progress, updateItem, removeItem } from '../../lib/store.js';
import { findLemma } from '../../lib/data.js';
import { normalize } from '../../lib/normalize.js';
import { POS, posLabel, STATUS } from '../../lib/labels.js';
import { navigate } from '../../lib/router.js';
import { toastSuccess, toastError } from '../../lib/toast.js';

const LIMITS = { en: 100, ru: 240, example: 300 };
const POS_OPTIONS = Object.keys(POS).filter((p) => p !== 'phrasal').map((value) => ({ value, label: posLabel(value) }));
const KIND_OPTIONS = [
  { value: 'word', label: 'Слово или выражение' },
  { value: 'phrasal', label: 'Фразовый глагол' },
];

export const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));

const statuses=Object.entries(STATUS).map(([value,label])=>({value,label}));
const emptyDraft = () => ({ status:'new', en: '', ru: '', pos: 'noun', example: '', kind: 'word' });

/** Pure: validation errors for a draft ({} when valid). */
export function validateDraft(d) {
  const err = {};
  if (!d.en.trim()) err.en = 'Напиши слово по-английски.';
  else if (!/[a-z]/i.test(d.en)) err.en = 'Слово пишется латиницей, например «take off».';
  if (!d.ru.trim()) err.ru = 'Напиши перевод, хотя бы одно значение.';
  return err;
}

/** Pure: an existing custom word with the same spelling (other than `exceptId`), or null. */
export function findCustomDuplicate(progressMap, en, exceptId = null) {
  const k = normalize(en);
  if (!k) return null;
  for (const item of progressMap.values()) {
    if (item.c === 'custom' && item.id !== exceptId && normalize(item.en) === k) return item;
  }
  return null;
}

/**
 * Props: open, onClose, item (custom progress item to edit, or null for a new word),
 *   initialEn, initialRu (prefill from the search box or the glossary), onSaved(item)
 */
export function CustomWordDialog({ open, onClose, item = null, initialEn = '', initialRu = '', onSaved }) {
  const editing = Boolean(item);
  const [draft, setDraft] = useState(emptyDraft);
  const [errors, setErrors] = useState({});
  const [dict, setDict] = useState(null); // dictionary row when the spelling exists
  const [allowDup, setAllowDup] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [share,setShare]=useState(false);
  const [busy, setBusy] = useState(false);

  // Layout effect: the form is reset before the first paint, so nothing typed is lost.
  useLayoutEffect(() => {
    if (!open) return;
    setShare(false);
    setDraft(item
      ? { status:item.status??'new', en: item.en ?? '', ru: item.ru ?? '', pos: item.pos && item.pos !== 'phrasal' ? item.pos : 'noun', example: item.example ?? '', kind: item.kind === 'phrasal' ? 'phrasal' : 'word' }
      : { ...emptyDraft(), en: /[a-z]/i.test(initialEn) ? initialEn.trim().slice(0, LIMITS.en) : '', ru: initialRu.trim().slice(0, LIMITS.ru) });
    setErrors({});
    setDict(null);
    setAllowDup(false);
    setConfirmDelete(false);
  }, [open, item?.id]);

  // Look the spelling up in the dictionary while typing (search.json is cached after the first load).
  useEffect(() => {
    if (!open) return undefined;
    const en = draft.en.trim();
    if (!en || (editing && normalize(en) === normalize(item?.en))) { setDict(null); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      findLemma(en).then((row) => { if (alive) setDict(row); }, () => { if (alive) setDict(null); });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [open, draft.en]);

  const set = (k) => (e) => {
    const v = typeof e === 'string' ? e : e.currentTarget.value;
    setDraft((d) => ({ ...d, [k]: v }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
    if (k === 'en') {setAllowDup(false); setDict(null); setShare(false)}
  };

  const save = async (e) => {
    e?.preventDefault();
    if(busy)return;
    const viewer=user.peek()?.id;
    const err = validateDraft(draft);
    const own = findCustomDuplicate(progress.value, draft.en, item?.id ?? null);
    if (own && !err.en) err.en = `Это слово уже есть в «Моих словах»: ${own.en} — ${own.ru}.`;
    setErrors(err);
    if (Object.keys(err).length) return;
    setBusy(true);
    let row = dict && normalize(dict.en)===normalize(draft.en) ? dict : null;
    const changedSpelling = !editing || normalize(draft.en) !== normalize(item?.en);
    if (changedSpelling && !row) row = await findLemma(draft.en).catch(() => null);
    setBusy(false);
    if(viewer!==user.peek()?.id)return;
    if (changedSpelling && row && !allowDup) { setDict(row); return; }
    const id = item?.id ?? newId();
    const fields = {
      en: draft.en.trim().replace(/\s+/g, ' ').slice(0, LIMITS.en),
      ru: draft.ru.trim().replace(/\s+/g, ' ').slice(0, LIMITS.ru),
      pos: draft.kind === 'phrasal' ? 'phrasal' : draft.pos,
      example: draft.example.trim().slice(0, LIMITS.example),
      kind: draft.kind,
    };
    const saved = updateItem('custom',id,prev=>({...fields,origin:'custom',...statusPatch(prev,draft.status)}));
    toastSuccess(editing ? 'Слово сохранено' : '«'+fields.en+'» добавлено · '+STATUS[saved.status]);
    if (!row && sharingWords()) {
      const spelling = fields.en.toLowerCase();
      if (isReportable(spelling) && !/[A-Z]/.test(fields.en)) reportWords([spelling]);
    } else if (share && !row) {
      api.post('/api/word-suggestions/anonymous',{words:[fields.en]},{anonymous:true}).then(result=>{
        if(user.peek()?.id===viewer)toastSuccess(!result.accepted?'Слово уже есть в словаре или рассмотрено':'Предложение принято на проверку');
      },()=>{if(user.peek()?.id===viewer)toastError('Личная запись сохранена. Предложение не отправлено. Повтори отправку через «Изменить слово».')});
    }
    onSaved?.(saved);
    onClose?.();
  };

  const openDictWord = () => {
    if (!dict) return;
    onClose?.();
    navigate(`/word/${encodeURIComponent(dict.id)}`);
  };

  const doDelete = () => {
    if (!item) return;
    removeItem('custom', item.id);
    setConfirmDelete(false);
    toastSuccess(`«${item.en}» удалено из «Моих слов»`);
    onClose?.();
  };

  const showDup = dict && !allowDup;

  return (
    <>
      <Dialog
        open={open && !confirmDelete}
        onClose={onClose}
        title={editing ? 'Изменить слово' : 'Добавить слово'}
        description={editing ? null : 'Слово попадёт в «Мои слова», его можно учить и повторять вместе со словарём.'}
        initialFocus="input.input"
        class="cw-dialog"
        footer={(
          <div class="cw-foot">
            {editing && (
              <Button variant="ghost" icon={Trash2} class="cw-delete" onClick={() => setConfirmDelete(true)}>Удалить</Button>
            )}
            <span class="cw-foot__gap" />
            <Button variant="secondary" onClick={onClose}>Отмена</Button>
            <Button type="submit" form="cw-form" loading={busy}>{editing ? 'Сохранить' : 'Добавить слово'}</Button>
          </div>
        )}
      >
        <form id="cw-form" class="cw-form" onSubmit={save} noValidate>
          <fieldset class="cw-kind">
            <legend class="field__label">Тип</legend>
            <Segmented label="Тип" value={draft.kind} onChange={set('kind')} options={KIND_OPTIONS} block />
          </fieldset>
          <Field label="Статус" hint={['learning','review'].includes(draft.status)?'Слово появится в очереди повторения сегодня.':undefined}>
            <Select value={draft.status} onChange={set('status')} options={statuses}/>
          </Field>
          <Field label="По-английски" error={errors.en} required>
            <TextInput value={draft.en} onInput={set('en')} maxLength={LIMITS.en} lang="en" autoComplete="off" autoCapitalize="off" spellcheck={false} placeholder={draft.kind === 'phrasal' ? 'например, figure out' : 'например, serendipity'} />
          </Field>
          {showDup && (
            <div class="cw-dup" role="alert">
              <p>Такое слово уже есть в словаре — открыть его?</p>
              <p class="cw-dup__word"><span lang="en" class="word">{dict.en}</span> <span class="muted">{dict.ru}</span></p>
              <div class="row">
                <Button variant="secondary" onClick={openDictWord}>Открыть</Button>
                <Button variant="ghost" onClick={() => setAllowDup(true)}>Всё равно добавить своё</Button>
              </div>
            </div>
          )}
          <Field label="Перевод" hint="Несколько значений раздели точкой с запятой: «выяснить; понять»." error={errors.ru} required>
            <TextInput value={draft.ru} onInput={set('ru')} maxLength={LIMITS.ru} lang="ru" autoComplete="off" />
          </Field>
          {draft.kind === 'word' && (
            <Field label="Часть речи">
              <Select value={draft.pos} onChange={set('pos')} options={POS_OPTIONS} />
            </Field>
          )}
          <Field label="Пример" optional hint="Своё предложение с этим словом: оно появится в упражнениях с пропуском.">
            <Textarea rows={2} value={draft.example} onInput={set('example')} maxLength={LIMITS.example} lang="en" />
          </Field>
          {!dict && sharingWords() && <p class="cw-share muted">Написание слова попадёт в общий список на добавление в словарь, без привязки к тебе. Отключить это можно в настройках.</p>}
          {!dict && !sharingWords() && <label class="cw-share">
            <input type="checkbox" checked={share} onChange={e=>setShare(e.currentTarget.checked)}/>
            <span>Предложить в общий словарь анонимно
              <small>Редакторы увидят только английское написание. После проверки оно может стать общедоступным. Не отправляй личные данные.</small>
            </span>
          </label>}
        </form>
      </Dialog>
      <ConfirmDialog
        open={open && confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={doDelete}
        title={`Удалить «${item?.en ?? ''}»?`}
        text="Слово исчезнет из «Моих слов» вместе с прогрессом и заметками. Отменить это нельзя."
        confirmLabel="Удалить"
        tone="danger"
      />
    </>
  );
}
