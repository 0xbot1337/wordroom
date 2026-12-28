// Listening setup: what to practise, where the words come from, how many, and how they sound.
import { useEffect, useId, useState } from 'preact/hooks';
import { Headphones, Volume2, CircleAlert, TriangleAlert, RotateCcw } from 'lucide-preact';
import { Button, Segmented, Select, Toggle, Kbd, Card, cx } from '../../components/index.js';
import { settings, updateSettings } from '../../lib/store.js';
import { deviceVoices, initVoices, playSample, stop as stopSpeech } from '../../lib/speech.js';
import { LEVELS, LEVEL_NAMES, VOICES, countLabel, WORD_FORMS } from '../../lib/labels.js';
import { mainRu } from '../../study/index.js';
import {
  KINDS, SOURCES, COUNTS, deviceVoiceState, voicePlan, voiceHelp, speedOptions, isNeuralVoice,
} from './sources.js';

const VOICE_SETTLE_MS = 1500;
const hasSynth = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

/** Device voice state with a short grace period: browsers report voices asynchronously. */
import { Options } from '../../say/Options.jsx';

export function useDeviceVoiceState() {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    initVoices();
    const t = setTimeout(() => setSettled(true), VOICE_SETTLE_MS);
    return () => clearTimeout(t);
  }, []);
  return deviceVoiceState({ synth: hasSynth(), voices: deviceVoices.value, settled });
}

/** Radio cards (native radios: arrow keys, labels and form semantics for free). */
function Choice({ name, legend, options, value, onChange, counts = {} }) {
  return (
    <fieldset class="listening-fieldset">
      <legend class="listening-legend">{legend}</legend>
      <div class="listening-choices">
        {options.map((o) => {
          const n = counts[o.value];
          const disabled = n === 0;
          const checked = value === o.value;
          return (
            <label key={o.value} class={cx('listening-choice', checked && 'is-checked', disabled && 'is-disabled')}>
              <input
                type="radio"
                class="listening-choice__input"
                name={name}
                value={o.value}
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(o.value)}
              />
              <span class="listening-choice__body">
                <span class="listening-choice__title">{o.label}</span>
                <span class="listening-choice__hint">{o.hint}</span>
                {n != null && (
                  <span class="listening-choice__count tabular">{n > 0 ? countLabel(n, WORD_FORMS) : 'Пока пусто'}</span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function VoiceNotice({ plan, state }) {
  if (!plan.message) return null;
  const Icon = plan.message.tone === 'bad' ? CircleAlert : TriangleAlert;
  return (
    <div class={cx('listening-notice', `listening-notice--${plan.message.tone}`)} role="status">
      <Icon class="listening-notice__icon" aria-hidden="true" />
      <div class="listening-notice__body">
        <p class="listening-notice__title">{plan.message.title}</p>
        <p>{plan.message.text}</p>
        <p class="listening-notice__help">{voiceHelp(typeof navigator !== 'undefined' ? navigator.userAgent : '')}</p>
        {state === 'none' && <p class="listening-notice__help">Если голос уже установлен, перезагрузи страницу: браузер мог не успеть его найти.</p>}
      </div>
    </div>
  );
}

/**
 * Props: config, onChange(patch), counts ({today, fav, hard}), onStart(), busy, error (string|null),
 * last ({ items } | null — words answered wrong in the previous run), onRepeat()
 */
export function Setup({ config, onChange, counts, onStart, busy = false, error = null, last = null, onRepeat }) {
  const s = settings.value;
  const state = useDeviceVoiceState();
  const plan = voicePlan({ kind: config.kind, voice: s.voice, state });
  const voiceId = useId();
  const errId = useId();
  useEffect(() => () => stopSpeech(), []);

  const voiceOptions = [
    ...Object.entries(VOICES).map(([value, label]) => ({ value, label: `Нейроголос ${label}` })),
    ...deviceVoices.value.map((v) => ({ value: v.key, label: `Голос устройства: ${v.name} (${v.lang})` })),
  ];
  if (!voiceOptions.some((o) => o.value === s.voice)) {
    voiceOptions.push({ value: s.voice, label: isNeuralVoice(s.voice) ? 'Нейроголос' : 'Голос устройства (недоступен)' });
  }

  const submit = (e) => {
    e.preventDefault();
    if (!busy && plan.canRun) onStart({ clipsOnly: plan.clipsOnly });
  };

  const sourceCounts = { today: counts.today, fav: counts.fav, hard: counts.hard };
  return (
    <div class="page listening">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Аудирование</h1>
          <Button href="#/reading?listen=1" variant="secondary">Тексты с вопросами</Button>
          <p class="page-head__lead">Слушай слова и примеры и отвечай. Ошибки вернутся на повторение.</p>
        </div>
      </header>

      {last?.items?.length > 0 && (
        <Card class="listening-last" padding="m">
          <div class="listening-last__text">
            <h2 class="listening-last__title">В прошлый раз не расслышал</h2>
            <ul class="listening-last__list" role="list">
              {last.items.slice(0, 6).map((it) => (
                <li key={it.key}><span class="word" lang="en">{it.en}</span> <span class="muted">{mainRu(it.ru)}</span></li>
              ))}
              {last.items.length > 6 && <li class="muted">и ещё {last.items.length - 6}</li>}
            </ul>
          </div>
          <Button variant="secondary" icon={RotateCcw} onClick={onRepeat} disabled={busy || !plan.canRun}>
            Послушать их ещё раз
          </Button>
        </Card>
      )}

      <form class="listening-setup" onSubmit={submit} aria-describedby={error ? errId : undefined} noValidate>
        <Choice name="kind" legend="Что тренировать" options={KINDS} value={config.kind} onChange={(kind) => onChange({ kind })} />

        <Choice name="source" legend="Откуда слова" options={SOURCES} value={config.source} counts={sourceCounts} onChange={(source) => onChange({ source })} />
        {config.source === 'level' && (
          <div class="listening-row">
            <span class="listening-row__label" aria-hidden="true">Уровень</span>
            <Segmented
              label="Уровень"
              value={config.level}
              onChange={(level) => onChange({ level })}
              options={LEVELS.map((l) => ({ value: l, label: l, hint: LEVEL_NAMES[l] }))}
              class="listening-levels"
            />
          </div>
        )}

        <div class="listening-row">
          <span class="listening-row__label" aria-hidden="true">Сколько слов</span>
          <Segmented label="Сколько слов" value={config.count} onChange={(count) => onChange({ count })} options={COUNTS.map((n) => ({ value: n, label: String(n) }))} />
        </div>

        <Options title="Голос, скорость и автозапуск">
        <fieldset class="listening-fieldset">
          <legend class="listening-legend">Звук</legend>
          <p class="listening-fieldset__hint">Голос, скорость и автозапуск сохраняются в настройках и действуют во всех занятиях.</p>
          <div class="listening-voice">
            <div class="field listening-voice__field">
              <label class="field__label" for={voiceId}>Голос</label>
              <Select id={voiceId} value={s.voice} options={voiceOptions} onChange={(voice) => updateSettings({ voice })} />
            </div>
            <Button variant="secondary" icon={Volume2} onClick={() => playSample({ voice: s.voice, rate: s.rate })}>
              Послушать
            </Button>
          </div>
          <div class="listening-row">
            <span class="listening-row__label" aria-hidden="true">Скорость</span>
            <Segmented label="Скорость речи" value={Number(s.rate) || 1} onChange={(rate) => updateSettings({ rate })} options={speedOptions(s.rate)} />
          </div>
          <Toggle
            checked={s.autoplay !== false}
            onChange={(autoplay) => updateSettings({ autoplay })}
            label="Включать звук сразу"
            hint="Если выключить, звук в задании начнётся, только когда нажмёшь кнопку с динамиком или Space: успеешь приготовиться."
          />
        </fieldset>

        </Options>
        <VoiceNotice plan={plan} state={state} />

        <div class="listening-start">
          {error && <p id={errId} class="listening-error" role="alert">{error}</p>}
          <Button type="submit" size="l" icon={Headphones} loading={busy} disabled={!plan.canRun} class="listening-start__btn">
            Начать: {countLabel(config.count, WORD_FORMS)}
          </Button>
          <p class="listening-keys">
            <Kbd>Пробел</Kbd> повторить звук, <Kbd>1</Kbd>–<Kbd>4</Kbd> выбрать ответ, <Kbd>Enter</Kbd> проверить и дальше, <Kbd>Esc</Kbd> закончить
          </p>
        </div>
      </form>
    </div>
  );
}
