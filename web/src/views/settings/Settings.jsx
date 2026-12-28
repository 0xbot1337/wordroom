import {CustomMinutes} from '../../components/CustomMinutes.jsx';
import {planHelp} from '../../study/checkpoint.js';
// «Настройки» (/settings): name, theme, study plan, retention, direction, voice, onboarding and
// level test, data (offline, backup, reset). Every change is saved at once through updateSettings.
import {CourseSwitch} from '../../shell/CourseSwitch.jsx';
import { useEffect, useId, useLayoutEffect, useState } from 'preact/hooks';
import { Play, Sun, Moon, Monitor, CloudDownload, Download, RotateCcw, Compass, ClipboardCheck, Trash2, ChevronRight, Sparkles, ScrollText, ChartColumn } from 'lucide-preact';
import { Button, Card, Field, TextInput, Select, Segmented, Toggle, Dialog, LevelPicker } from '../../components/index.js';
import { settings, updateSettings, isSignedIn } from '../../lib/store.js';
import { LEVELS, LEVEL_NAMES, VOICES, DIRECTIONS, countLabel, WORD_FORMS, REVIEW_FORMS } from '../../lib/labels.js';
import { deviceVoices, initVoices, playSample, RATES, isPlaying, playingKey, stop, speechAvailable } from '../../lib/speech.js';
import { navigate } from '../../lib/router.js';
import { toast } from '../../lib/toast.js';
import { isTelegram } from '../../lib/telegram.js';
import { BackupDialog } from '../library/BackupDialog.jsx';
import { WhatsNewDialog } from '../focus/WhatsNew.jsx';
import {
  DAILY_NEW_CHOICES, DAILY_MINUTES_CHOICES, REVIEW_CAP_CHOICES, RETENTION_MIN, RETENTION_MAX, RETENTION_STEP, RESET_WORD,
  withCurrent, clampRetention, percent, retentionText, dailyEstimate, confirmMatches,
} from './prefs.js';
import { resetProgress } from './reset.js';
import { restartTour } from '../guide/tour.js';
import './settings.css';
import { simple, Options } from '../../say/Options.jsx';

const THEME_OPTIONS = [
  { value: 'system', label: 'Как в системе', icon: Monitor },
  { value: 'light', label: 'Светлая', icon: Sun },
  { value: 'dark', label: 'Тёмная', icon: Moon },
  { value: 'light-pop', label: 'Сирень', icon: Sun },
  { value: 'dark-pop', label: 'Аврора', icon: Moon },
];

const rateLabel = (r) => (r === 1 ? 'Обычная' : `${String(r).replace('.', ',')}×`);

function Section({ title, lead, children }) {
  const id = useId();
  if (simple) return <Options title={title} group="preferences">
    <div class="set-card">{children}</div>
  </Options>;
  return (
    <section class="set-section" aria-labelledby={`set-${id}`}>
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
  const submit = (e) => {
    e.preventDefault();
    if (!confirmMatches(typed)) { setError(`Чтобы подтвердить, напечатай слово «${RESET_WORD}».`); return; }
    const res = resetProgress({ keepCustom });
    toast(res.items ? `Прогресс сброшен: ${countLabel(res.items, WORD_FORMS)} начнёшь учить заново.` : 'Прогресс сброшен.', { tone: 'success', duration: 6000 });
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

export default function Settings() {
  const s = settings.value;
  const [backupOpen, setBackupOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const restartOnboarding = () => {
    updateSettings({ onboardingDone: false });
    navigate('/onboarding?step=1');
  };
  const replayGuide = () => { navigate('/'); restartTour(); };
  return (
    <div class="page set-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Настройки</h1>
          <p class="page-head__lead">Всё сохраняется сразу{isSignedIn.value ? ' и синхронизируется с аккаунтом' : ' на этом устройстве'}.</p>
        </div>
      </header>

      <Section title={simple?'Профиль, язык и тема':'Ты и оформление'}>
        <NameField />
        <div class="field">
          <span class="field__label">Тема</span>
          <CourseSwitch/>
          <Toggle checked={!!s.trilingual} onChange={v=>updateSettings({trilingual:v})} label="Три языка в словаре · RU, EN, DE" />
          <Segmented label="Тема" options={THEME_OPTIONS} value={s.theme || 'system'} onChange={(v) => updateSettings({ theme: v })} class="set-wrap" />
          {isTelegram.value && <p class="field__hint">В Telegram цвета берутся из темы Telegram.</p>}
        </div>
      </Section>

      {s.course==='de'?<Section title="План немецкого">
        <LevelPicker label="Уровень" value={s.deLevel||'A1'} levels={LEVELS} names={LEVEL_NAMES} onChange={deLevel=>updateSettings({deLevel})}/>
        <Field label="План на день"><Select value={s.deCount?'n'+s.deCount:'m'+(s.deMinutes||5)} onChange={v=>updateSettings(v.startsWith('n')?{deCount:Number(v.slice(1))}:{deMinutes:Number(v.slice(1)),deCount:0})} options={[...withCurrent(DAILY_MINUTES_CHOICES,s.deMinutes||5).map(n=>({value:'m'+n,label:n+' мин'})),...[10,20,30,40,50].map(n=>({value:'n'+n,label:n+' слов'}))]}/></Field>
        <CustomMinutes choices={DAILY_MINUTES_CHOICES} active={!s.deCount} value={s.deMinutes||5} onChange={deMinutes=>updateSettings({deMinutes,deCount:0})}/>
        <a href="#/de/learn">К немецкому занятию</a>
      </Section>:<Section title="План занятий" lead={`${countLabel(s.dailyNew, WORD_FORMS)} и до ${countLabel(s.dailyReviewMax, REVIEW_FORMS)}, ${dailyEstimate(s.dailyNew, s.dailyReviewMax)}.`}>
        <div class="field">
          <span class="field__label">Уровень</span>
          <LevelPicker label="Уровень" value={s.level} levels={LEVELS} names={LEVEL_NAMES} onChange={(l) => updateSettings({ level: l })} />
          <p class="field__hint">Из этого уровня берутся новые слова. Сомневаешься — пройди тест уровня.</p>
        </div>
        <div class="set-grid">
          <small class="muted">{planHelp}</small>
          <Field label="Новых слов в день">
            <Select value={String(s.dailyNew)} onChange={(v) => updateSettings({ dailyNew: Number(v) })} options={withCurrent(DAILY_NEW_CHOICES, s.dailyNew).map((n) => ({ value: String(n), label: String(n) }))} />
          </Field>
          <Field label="Повторений в день, не больше" hint="Остальные перейдут на следующий день.">
            <Select value={String(s.dailyReviewMax)} onChange={(v) => updateSettings({ dailyReviewMax: Number(v) })} options={withCurrent(REVIEW_CAP_CHOICES, s.dailyReviewMax).map((n) => ({ value: String(n), label: String(n) }))} />
          </Field>
        </div>
        <Field label="Длительность занятия дня" hint="Столько времени «Занятие дня» подберёт по умолчанию. Перед стартом можно изменить.">
          <Select
            value={String(s.dailyMinutes ?? 15)}
            onChange={(v) => updateSettings({ dailyMinutes: Number(v) })}
            options={withCurrent(DAILY_MINUTES_CHOICES, s.dailyMinutes ?? 15).map((n) => ({ value: String(n), label: `${n} мин` }))}
          />
        </Field>
        <CustomMinutes choices={DAILY_MINUTES_CHOICES} value={s.dailyMinutes??15} onChange={dailyMinutes=>updateSettings({dailyMinutes})}/>
        <Field label="Направление карточек" hint="В какую сторону показывать карточки на повторении.">
          <Select value={s.direction || 'en-ru'} onChange={(v) => updateSettings({ direction: v })} options={Object.entries(DIRECTIONS).map(([value, label]) => ({ value, label }))} />
        </Field>
        <RetentionField />
      </Section>}

      <Section title="Озвучка">
        <VoiceSection />
      </Section>

      <Section title="Переводы и подсказки">
        <Toggle
          checked={s.showTranslations === true}
          onChange={(v) => updateSettings({ showTranslations: v })}
          label="Показывать переводы сразу"
          hint="По умолчанию переводы скрыты: пока ты вспоминаешь значение по-английски, мозг учится думать на английском. Нажми на скрытый перевод, чтобы проверить себя."
        />
        <Toggle
          checked={s.shareWords !== false}
          onChange={(v) => updateSettings({ shareWords: v })}
          label="Помогать пополнять словарь"
          hint="Когда в твоём тексте или в «Моих словах» есть английское слово, которого нет на сайте, мы сохраняем только его написание, без текста и без привязки к тебе."
        />
        <LinkRow onClick={replayGuide} icon={Compass} title="Показать гайд заново" text="Короткий тур по главным разделам. Полный гайд всегда есть в меню." />
      </Section>

      <Section title="Знакомство и уровень">
        <LinkRow href={s.course==="de"?"#/de/test":"#/placement"} icon={ClipboardCheck} title="Пройти тест уровня заново" text={s.placement?.level ? `Прошлый результат: ${s.placement.level}.` : 'Покажет, какой уровень тебе подходит.'} />
        <LinkRow onClick={restartOnboarding} icon={Compass} title="Пройти знакомство заново" text="Снова выбрать уровень и цель на день. Прогресс не пропадёт." />
        <LinkRow onClick={() => setNewsOpen(true)} icon={Sparkles} title="Что нового в Wordroom 2" />
      </Section>

      <Section title="О приложении">
        <LinkRow href={s.course==="de"?"#/de/stats":"#/stats"} icon={ChartColumn} title="Статистика" text="Повторения по дням, серия и выученные слова." />
        <LinkRow href="#/sources" icon={ScrollText} title="Источники и лицензии" text="Откуда взяты слова, примеры, озвучка и картинки." />
      </Section>

      <Section title={simple?'Данные и резервные копии':'Данные'}>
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
