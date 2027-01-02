// «Настройки» (/settings): study plan, voice, translations, account and data. Every change is saved at once
// through updateSettings. Colours and layout have their own page, /settings/look (Look.jsx).
import { CourseSwitch } from '../../shell/CourseSwitch.jsx';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Play, CloudDownload, Download, RotateCcw, Compass, ClipboardCheck, Trash2, ChevronRight, Sparkles, Palette, KeyRound } from 'lucide-preact';
import { Button, Card, Field, TextInput, Select, Segmented, Toggle, Dialog, LevelPicker } from '../../components/index.js';
import { AdultSwitch } from '../adult/Adult.jsx';
import { settings, updateSettings, isSignedIn, progress, reviews as reviewLog } from '../../lib/store.js';
import { NEW_STEPS, REVIEW_STEPS, ALL_REVIEWS, limitsOf, timeModel } from '../../lib/daily-plan.js';
import { isDue } from '../../lib/srs.js';
import { LEVELS, LEVEL_NAMES, VOICES, DIRECTIONS, countLabel, WORD_FORMS } from '../../lib/labels.js';
import { PRESETS, lookOf, lookName, presetOn } from '../../lib/looks.js';
import { profileInHeader } from '../../shell/Chrome.jsx';
import { PresetPicker } from './LookPreview.jsx';
import { CountStepper } from '../../components/CountStepper.jsx';
import { germanCount, GERMAN_STEPS } from '../german/count.js';
import { deviceVoices, initVoices, playSample, RATES, isPlaying, playingKey, stop, speechAvailable } from '../../lib/speech.js';
import { navigate } from '../../lib/router.js';
import { toast } from '../../lib/toast.js';
import { BackupDialog } from '../library/BackupDialog.jsx';
import { WhatsNewDialog } from '../focus/WhatsNew.jsx';
import { RETENTION_MIN, RETENTION_MAX, RETENTION_STEP, RESET_WORD, clampRetention, percent, retentionText, confirmMatches } from './prefs.js';
import { resetProgress } from './reset.js';
import { MODES as IMMERSION } from '../../lib/immersion.js';
import './settings.css';

const rateLabel = (r) => (r === 1 ? 'Обычная' : `${String(r).replace('.', ',')}×`);

const SHARE_HINT = 'Когда в твоём тексте или в «Моих словах» есть английское слово, которого нет на сайте, мы сохраняем только его написание, без текста и без привязки к тебе.';

function Section({ title, lead, feature, children }) {
  const id = useId();
  return (
    <section class="set-section" data-feature={feature} aria-labelledby={`set-${id}`}>
      <div class="set-section__head">
        <h2 id={`set-${id}`} class="set-section__title">{title}</h2>
        {lead && <p class="muted">{lead}</p>}
      </div>
      <Card padding="l" class="set-card">{children}</Card>
    </section>
  );
}

function NameField() {
  const [value, setValue] = useState(settings.value.name || '');
  useEffect(() => { setValue(settings.value.name || ''); }, [settings.value.name]);
  const commit = () => {
    const clean = value.trim().slice(0, 30);
    if (clean !== (settings.value.name || '')) {
      updateSettings({ name: clean });
      toast(clean ? 'Имя сохранено.' : 'Имя удалено.', { id: 'set-name' });
    }
  };
  return (
    <Field label="Как к тебе обращаться" hint={isSignedIn.value ? 'Имя в аккаунте меняется в профиле.' : 'Видно только тебе, на главной.'}>
      <TextInput
        type="text"
        name="name"
        autoComplete="given-name"
        maxLength={30}
        value={value}
        onInput={(e) => setValue(e.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
      />
    </Field>
  );
}

function RetentionField() {
  const value = clampRetention(settings.value.retention);
  const id = useId();
  return (
    <div class="field set-range">
      <div class="row row--between">
        <label class="field__label" for={`ret-${id}`}>Насколько надёжно помнить слова</label>
        <output class="set-range__value tabular" for={`ret-${id}`}>{percent(value)}</output>
      </div>
      <input
        id={`ret-${id}`}
        class="set-range__input"
        type="range"
        min={RETENTION_MIN}
        max={RETENTION_MAX}
        step={RETENTION_STEP}
        value={value}
        aria-valuetext={`${percent(value)}`}
        aria-describedby={`ret-${id}-hint`}
        onInput={(e) => updateSettings({ retention: clampRetention(e.currentTarget.value) })}
      />
      <div class="set-range__scale muted" aria-hidden="true"><span>Меньше повторений</span><span>Крепче память</span></div>
      <p id={`ret-${id}-hint`} class="field__hint">{retentionText(value)}</p>
    </div>
  );
}

const ListeningToggle = ({ s }) => (
  <Toggle
    checked={s.listening !== false}
    onChange={(listening) => updateSettings({ listening })}
    label="Задания на слух"
    hint="Выключи, если аудирование в занятиях не нужно. Послушать само слово можно всегда."
  />
);

function VoiceSection() {
  useEffect(() => { initVoices(); }, []);
  const s = settings.value;
  const voices = deviceVoices.value;
  const playingSample = isPlaying.value && playingKey.value === '__sample__';
  const [error, setError] = useState('');
  const known = s.voice === 'heart' || s.voice === 'bella' || voices.some((v) => v.key === s.voice);
  const test = () => {
    setError('');
    if (playingSample) { stop(); return; }
    playSample({ onError: setError });
  };
  return (
    <>
      <Field label="Голос" hint="Нейроголоса Heart и Bella звучат естественнее и работают офлайн после скачивания уровня. Для слов без записи используется голос устройства.">
        <Select value={known ? s.voice : 'heart'} onChange={(v) => updateSettings({ voice: v })}>
          <optgroup label="Нейроголоса">
            {Object.entries(VOICES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </optgroup>
          {voices.length > 0 && (
            <optgroup label="Голоса устройства">
              {voices.map((v) => <option key={v.key} value={v.key}>{v.name} ({v.lang})</option>)}
            </optgroup>
          )}
        </Select>
      </Field>
      <div class="field">
        <span class="field__label" id="set-rate-label">Скорость речи</span>
        <Segmented label="Скорость речи" options={RATES.map((r) => ({ value: r, label: rateLabel(r) }))} value={Number(s.rate) || 1} onChange={(v) => updateSettings({ rate: v })} class="set-wrap" />
      </div>
      <Toggle checked={s.autoplay !== false} onChange={(v) => updateSettings({ autoplay: v })} label="Озвучивать слово, когда появляется карточка" />
      <div class="row">
        <Button variant="secondary" icon={Play} onClick={test} disabled={!speechAvailable()}>{playingSample ? 'Остановить' : 'Проверить голос'}</Button>
      </div>
      {error && <p class="set-error" role="alert">{error}</p>}
    </>
  );
}

function ResetDialog({ open, onClose }) {
  const [typed, setTyped] = useState('');
  const [keepCustom, setKeepCustom] = useState(true);
  const [error, setError] = useState('');
  // Clear a prior confirmation before the user can type into the newly opened dialog.
  useLayoutEffect(() => { if (open) { setTyped(''); setError(''); setKeepCustom(true); } }, [open]);
  const busy = useRef(false);
  const submit = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    if (!confirmMatches(typed)) { setError(`Чтобы подтвердить, напечатай слово «${RESET_WORD}».`); return; }
    busy.current = true;
    const res = await resetProgress({ keepCustom }).finally(() => { busy.current = false; });
    if (res) toast(res.items ? `Прогресс сброшен: ${countLabel(res.items, WORD_FORMS)} начнёшь учить заново.` : 'Прогресс сброшен.', { tone: 'success', duration: 6000 });
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title="Сбросить прогресс?" role="alertdialog" size="s" initialFocus="input">
      <form class="stack" onSubmit={submit} noValidate>
        <div class="set-warning">
          <p><strong>Это нельзя отменить.</strong> Удалятся статусы и расписание повторений всех слов, история ответов, серия дней и счётчики сегодняшнего дня.</p>
          <p>Настройки, заметки к словам, избранное и твои списки останутся.{isSignedIn.value ? ' Прогресс в облаке тоже сбросится на всех устройствах.' : ''} Если сомневаешься, сначала скачай резервную копию.</p>
        </div>
        <Toggle checked={keepCustom} onChange={setKeepCustom} label="Оставить мои слова" hint="Слова, добавленные тобой, останутся в словаре, но их прогресс тоже начнётся заново." />
        <Field label={`Напечатай «${RESET_WORD}», чтобы подтвердить`} error={error}>
          <TextInput type="text" name="confirm" autoComplete="off" autoCapitalize="none" spellcheck={false} value={typed} onInput={(e) => { setTyped(e.currentTarget.value); setError(''); }} />
        </Field>
        <div class="row set-dialog-actions">
          <Button variant="secondary" onClick={onClose}>Отмена</Button>
          <Button type="submit" variant="danger" icon={Trash2} disabled={!confirmMatches(typed)}>Сбросить прогресс</Button>
        </div>
      </form>
    </Dialog>
  );
}

function LinkRow({ href, onClick, icon: Icon, title, text }) {
  const inner = (
    <>
      <Icon class="set-link__icon" aria-hidden="true" />
      <span class="set-link__text">
        <span class="set-link__title">{title}</span>
        {text && <span class="muted">{text}</span>}
      </span>
      <ChevronRight class="set-link__chevron" aria-hidden="true" />
    </>
  );
  return href
    ? <a class="set-link" href={href}>{inner}</a>
    : <button type="button" class="set-link" onClick={onClick}>{inner}</button>;
}

/** «Wordroom 2.0»: its header has no link to the looks, so they open here. */
function Appearance() {
  const look = lookOf(settings.value);
  const active = PRESETS.find((preset) => presetOn(preset, look));
  return (
    <Card as="details" padding="l" class="sd-appearance">
      <summary class="set-link">
        <Palette class="set-link__icon" aria-hidden="true" />
        <span class="set-link__text">
          <span class="set-link__title">Оформление</span>
          <span class="muted">{active?.label ?? lookName(look)}</span>
        </span>
        <ChevronRight class="set-link__chevron" aria-hidden="true" />
      </summary>
      <PresetPicker />
      <LinkRow href="#/settings/look" icon={Palette} title="Все параметры оформления" text={lookName(look)} />
    </Card>
  );
}

export default function Settings() {
  const s = settings.value;
  const german = s.course === 'de';
  const { fresh, reviews } = limitsOf(s);
  const [backupOpen, setBackupOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const restartOnboarding = () => {
    updateSettings({ onboardingDone: false });
    navigate('/onboarding?step=1');
  };
  const pace = timeModel(reviewLog.value);
  // A day with this many new words brings about six reviews for each of them; without new words only what is due counts.
  const waiting = fresh ? fresh * 6 : [...progress.value.values()].filter((it) => isDue(it)).length;
  const minutes = Math.round((Math.min(reviews, waiting) * pace.reviewMs + fresh * pace.newMs) / 60_000);
  return (
    <div class="page set-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Настройки</h1>
          <p class="page-head__lead">Всё сохраняется сразу{isSignedIn.value ? ' и синхронизируется с аккаунтом' : ' на этом устройстве'}.</p>
        </div>
      </header>

      {profileInHeader() && <Appearance />}

      {german ? (
        <Section title="Занятие немецкого">
          <LevelPicker label="Уровень" value={s.deLevel || 'A1'} levels={LEVELS} names={LEVEL_NAMES} onChange={(deLevel) => updateSettings({ deLevel })} />
          <CountStepper label="Слов в занятии" value={germanCount(s)} steps={GERMAN_STEPS} max={200} onChange={(deCount) => updateSettings({ deCount })} />
          <ListeningToggle s={s} />
        </Section>
      ) : (
        <Section title="Занятие дня" lead={minutes ? `Получится около ${countLabel(minutes, ['минуты', 'минут', 'минут'])} в день.` : undefined}>
          <div class="field" data-feature="level">
            <span class="field__label">Уровень новых слов</span>
            <LevelPicker label="Уровень" value={s.level} levels={LEVELS} names={LEVEL_NAMES} onChange={(l) => updateSettings({ level: l })} />
          </div>
          <CountStepper feature="new-words" label="Новых слов в день" value={fresh} steps={NEW_STEPS} max={500} onChange={(dailyNew) => updateSettings({ dailyNew })} />
          <CountStepper feature="reviews" label="Повторений в день" hint="Если слов к повторению больше, остальные перейдут на следующий день." value={reviews} steps={REVIEW_STEPS} all={ALL_REVIEWS} onChange={(dailyReviews) => updateSettings({ dailyReviews })} />
          <ListeningToggle s={s} />
          <details class="set-more" data-feature="cards">
            <summary>Карточки и запоминание</summary>
            <div class="stack">
              <Field label="Направление карточек" hint="В какую сторону показывать карточки на повторении.">
                <Select value={s.direction || 'en-ru'} onChange={(v) => updateSettings({ direction: v })} options={Object.entries(DIRECTIONS).map(([value, label]) => ({ value, label }))} />
              </Field>
              <RetentionField />
            </div>
          </details>
        </Section>
      )}

      <Section title="Озвучка" feature="voice">
        <VoiceSection />
      </Section>

      {!german && <Section title="Взрослая лексика" feature="adult"><AdultSwitch /></Section>}
      <Section title="Язык подписей" feature="immersion">
        <div role="radiogroup" aria-label="Язык подписей" class="immersion-list">
          {IMMERSION.map((m) => <label key={m.id}><input type="radio" name="immersion" checked={(s.immersion ?? 'ru') === m.id} onChange={() => updateSettings({ immersion: m.id })} /><span><strong>{m.label}</strong><br /><span class="muted">{m.text}</span></span></label>)}
        </div>
        <p class="muted">Русский вариант всегда рядом: наведи курсор на кнопку или нажми «RU» в меню.</p>
      </Section>
      <Section title="Переводы и подсказки" feature="translations">
        <Toggle
          checked={s.showTranslations === true}
          onChange={(v) => updateSettings({ showTranslations: v })}
          label="Показывать переводы сразу"
          hint="По умолчанию переводы скрыты: сначала вспомни значение, потом нажми на размытое место."
        />
        <Toggle checked={s.recallFirst === true} onChange={(v) => updateSettings({ recallFirst: v })} label="Сначала вспомнить самому" hint="Варианты ответа, значения и определения в упражнениях закрыты, пока ты не нажмёшь «Показать»." />
        <Toggle checked={s.hideSentence === true} onChange={(v) => updateSettings({ hideSentence: v })} label="Скрывать текст предложения" hint="В заданиях с пропуском сначала видны только перевод и пропуск. Вспоминаешь всю фразу, потом открываешь её и вписываешь слово." />
        <Toggle checked={!!s.trilingual} onChange={(v) => updateSettings({ trilingual: v })} label="Три языка в словаре" hint="Рядом с русским переводом появится немецкий." />
        <Toggle
          checked={s.shareWords !== false}
          onChange={(v) => updateSettings({ shareWords: v })}
          label="Помогать пополнять словарь"
          hint={SHARE_HINT}
        />
      </Section>

      <Section title="Профиль и помощь">
        <NameField />
        <div class="field" data-feature="course">
          <span class="field__label">Язык курса</span>
          <div class="row"><CourseSwitch /></div>
        </div>
        {!profileInHeader() && <LinkRow href="#/settings/look" icon={Palette} title="Оформление" text={lookName(lookOf(s))} />}
        {isSignedIn.value && <LinkRow href="#/account?tab=settings" icon={KeyRound} title="Вход и пароль" text="Почта, пароль, Google, Telegram и удаление аккаунта." />}
        <LinkRow href={german ? '#/de/test' : '#/placement'} icon={ClipboardCheck} title="Тест уровня" text={s.placement?.level ? `Прошлый результат: ${s.placement.level}.` : 'Займёт около трёх минут.'} />
        <LinkRow onClick={restartOnboarding} icon={Compass} title="Пройти знакомство заново" text="Снова выбрать уровень и цель на день. Прогресс не пропадёт." />
        <LinkRow onClick={() => setNewsOpen(true)} icon={Sparkles} title="Что нового" />
      </Section>

      <Section title="Данные" feature="data">
        <LinkRow href="#/settings/offline" icon={CloudDownload} title="Офлайн-режим" text="Скачать уровни и озвучку, чтобы учить без интернета." />
        <LinkRow onClick={() => setBackupOpen(true)} icon={Download} title="Резервная копия" text="Скачать прогресс в файл или загрузить его из файла." />
        <div class="set-danger">
          <div class="stack stack--s">
            <p class="set-link__title">Сбросить прогресс</p>
            <p class="muted">Начать учить все слова с нуля. Настройки, заметки и избранное останутся.</p>
          </div>
          <Button variant="danger" icon={RotateCcw} onClick={() => setResetOpen(true)}>Сбросить…</Button>
        </div>
      </Section>

      <BackupDialog open={backupOpen} onClose={() => setBackupOpen(false)} />
      <ResetDialog open={resetOpen} onClose={() => setResetOpen(false)} />
      <WhatsNewDialog open={newsOpen} onClose={() => setNewsOpen(false)} />
    </div>
  );
}
