// Sources and licenses ("/sources"). AGENTS.md: list every data source and its license; the
// merged dictionary is CC BY-SA 4.0. Dictionary sources come from data/manifest.json (sources)
// with attribution lines from licenses/DATA-LICENSES.md; voices, fonts, icons, music and
// software are listed from credits.js.
import { ExternalLink, FileText } from 'lucide-preact';
import { getManifest } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { formatNumber, countLabel, WORD_FORMS } from '../../lib/labels.js';
import {
  DICTIONARY_LICENSE, FALLBACK_SOURCES, FONTS, ICONS, MUSIC, SOFTWARE, LICENSE_FILES, licenseUrl, parseAttributions, linkify,
} from './credits.js';
import './sources.css';
import { LegalLinks } from '../../components/index.js';

const asset = (path) => (typeof document !== 'undefined' ? new URL(path, document.baseURI).href : path);

async function loadAttributions() {
  try {
    const res = await fetch(asset('licenses/DATA-LICENSES.md'));
    const type = res.headers?.get?.('content-type') || '';
    if (!res.ok || type.includes('text/html')) return {};
    return parseAttributions(await res.text());
  } catch {
    return {};
  }
}

function Ext({ href, children, class: className }) {
  return (
    <a class={className ?? 'src-link'} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ExternalLink class="src-link__icon" aria-hidden="true" />
      <span class="visually-hidden"> (откроется в новой вкладке)</span>
    </a>
  );
}

function License({ name, file }) {
  const url = licenseUrl(name);
  return (
    <span class="src-license">
      {url ? <Ext href={url} class="src-license__name">{name}</Ext> : <span class="src-license__name">{name}</span>}
      {file && (
        <a class="src-file" href={asset(file)} target="_blank" rel="noopener">
          <FileText aria-hidden="true" />
          текст лицензии
        </a>
      )}
    </span>
  );
}

function Linkified({ text }) {
  return linkify(text).map((p, i) => (p.url
    ? <a key={i} href={p.url} target="_blank" rel="noopener noreferrer">{p.url.replace(/^https?:\/\//, '')}</a>
    : <span key={i}>{p.text}</span>));
}

function SourceCard({ s, attribution }) {
  return (
    <li class="src-card">
      <h3 class="src-card__name"><Ext href={s.url}>{s.name}</Ext></h3>
      <dl class="src-card__dl">
        <div><dt>Лицензия</dt><dd><License name={s.license} file={LICENSE_FILES[s.id]} /></dd></div>
        {s.usedFor && <div><dt>Что взято</dt><dd>{s.usedFor}</dd></div>}
      </dl>
      {attribution && <p class="src-card__attr" lang="en"><Linkified text={attribution} /></p>}
    </li>
  );
}

function Section({ id, title, children, lead }) {
  return (
    <section class="src-section" aria-labelledby={id}>
      <h2 id={id} class="src-section__title">{title}</h2>
      {lead && <p class="src-section__lead">{lead}</p>}
      {children}
    </section>
  );
}

export default function Sources() {
  const manifest = useAsync(() => getManifest().catch(() => null), []);
  const attr = useAsync(loadAttributions, []);
  const m = manifest.data;
  const sources = m?.sources?.length ? m.sources : manifest.loading ? null : FALLBACK_SOURCES;
  const attributions = attr.data ?? {};
  const counts = m?.counts;

  return (
    <div class="page src-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Источники</h1>
          <p class="page-head__lead">Откуда слова, переводы, примеры, озвучка, шрифты и музыка в Wordroom.</p>
        </div>
      </header>

      <div class="src-license-box">
        <p class="src-license-box__main">
          Словарь Wordroom распространяется по лицензии{' '}
          <Ext href={DICTIONARY_LICENSE.url}>Creative Commons «С указанием авторства — С сохранением условий» 4.0 (CC BY-SA 4.0)</Ext>.
        </p>
        <p>
          Его можно копировать, изменять и использовать, в том числе в коммерческих целях, если указать
          источники ниже и распространять изменённые версии по той же лицензии. Полный список с
          формулировками атрибуции — в файле{' '}
          <a href={asset('licenses/DATA-LICENSES.md')} target="_blank" rel="noopener">DATA-LICENSES.md</a>.
        </p>
        {counts?.total ? (
          <p class="muted">
            Сейчас в словаре {countLabel(counts.total, WORD_FORMS)}: у {formatNumber(counts.listed ?? 0)} уровень взят из списков CEFR,
            у {formatNumber(counts.estimated ?? 0)} — оценён по частоте (такие уровни отмечены «≈», например «≈B2»).
          </p>
        ) : (
          <p class="muted">Уровни, отмеченные «≈» (например, «≈B2»), оценены по частоте слова, а не взяты из списка CEFR.</p>
        )}
        <p class="muted">Материалы Cambridge, Oxford и English Vocabulary Profile не используются.</p>
      </div>

      <Section id="src-data" title="Данные словаря" lead={!m && sources ? 'Не удалось загрузить актуальный список, поэтому показаны основные источники. Полный список — в DATA-LICENSES.md.' : null}>
        {sources ? (
          <ul class="src-grid" role="list">
            {sources.map((s) => <SourceCard key={s.id ?? s.name} s={s} attribution={attributions[s.name]} />)}
          </ul>
        ) : (
          <p class="muted" aria-busy="true">Загружаем список источников…</p>
        )}
      </Section>

      <Section id="src-examples" title="Примеры предложений">
        <div class="src-prose">
          <p>
            Большая часть примеров с переводом взята из корпуса <Ext href="https://tatoeba.org/">Tatoeba</Ext> по
            лицензии <Ext href={licenseUrl('CC BY 2.0 FR')}>CC BY 2.0 FR</Ext>. Под каждым таким примером
            указаны автор предложения и автор перевода, а ссылка ведёт на оригинал на tatoeba.org.
          </p>
          <p>
            Примеры исходного словаря Wordroom подобраны из пар английских и русских предложений Tatoeba,
            опубликованных <Ext href="https://www.manythings.org/anki/">ManyThings.org</Ext>. Часть примеров
            взята из Викисловаря и Open English WordNet, часть написана для Wordroom.
          </p>
        </div>
      </Section>

      <Section id="src-exams" title="Тексты и диаграммы IELTS">
        <div class="src-prose">
          <p>
            Все задания, модельные ответы и пояснения написаны для Wordroom. Это не настоящие варианты экзамена.
            Числа на графиках взяты из <Ext href="https://data.worldbank.org/">открытых данных Всемирного банка</Ext>{' '}
            (лицензия <Ext href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Ext>) или придуманы для задания.
          </p>
          <p>
            Статьи для чтения написаны заново по материалам государственных служб США, которые находятся в общественном
            достоянии: NASA, NOAA, USGS, NIST, NIMH, USDA и Службы национальных парков. Ссылка на материал стоит под текстом.
          </p>
        </div>
      </Section>

      <Section id="src-voices" title="Озвучка">
        <div class="src-prose">
          <p>
            Слова озвучены синтезированными голосами Heart и Bella (американский английский) модели{' '}
            <Ext href="https://huggingface.co/hexgrad/Kokoro-82M">Kokoro-82M</Ext> от hexgrad, лицензия{' '}
            <License name="Apache-2.0" file={LICENSE_FILES.kokoro} />. Это синтез речи, а не записи дикторов.
          </p>
          <p>Примеры предложений и слова без готовой записи читает голос твоего устройства (Web Speech API).</p>
        </div>
      </Section>

      <Section id="src-pictures" title="Материалы «С картинок»">
        <div class="src-prose">
          <p>
            Раздел собран по учебным изображениям, которые предоставил автор проекта. Уровни A2–C2 на
            этих изображениях не считаются проверенными. Переводы, примеры и упражнения написаны для
            Wordroom; у заимствованных примеров указаны авторы.
          </p>
        </div>
      </Section>

      <Section id="src-fonts" title="Шрифты и иконки">
        <ul class="src-list" role="list">
          {FONTS.map((f) => (
            <li key={f.name}>
              <Ext href={f.url}>{f.name}</Ext> — {f.role}. Лицензия <License name={f.license} file={f.file} />{f.via && <>, подключается из пакета <code>{f.via}</code></>}.
            </li>
          ))}
          <li>
            Иконки <Ext href={ICONS.url}>{ICONS.name}</Ext>, лицензия <License name={ICONS.license} />.
          </li>
        </ul>
      </Section>

      <Section id="src-music" title="Музыка для фокуса">
        <ul class="src-list" role="list">
          {MUSIC.map((t) => <li key={t.file}>«{t.title}» — {t.genre}, без слов</li>)}
        </ul>
        <p class="src-section__lead">
          Эти четыре трека перенесены из первой версии Wordroom, где автор и лицензия музыки не были
          указаны. Если ты автор одного из треков, напиши в{' '}
          <Ext href="https://github.com/0xbot1337/wordroom/issues">issues репозитория</Ext> — мы добавим
          твоё имя или уберём трек.
        </p>
      </Section>

      <Section id="src-de" title="Немецкий язык"><a href="./licenses/GERMAN.md">Викисловарь, Kaikki и FrequencyWords · источники и лицензии</a></Section>
      <Section id="src-legal" title="Документы">
        <p>Какие данные собирает Wordroom и как ими пользоваться — в двух документах:</p>
        <LegalLinks />
      </Section>

      <Section id="src-software" title="Программы">
        <ul class="src-list" role="list">
          {SOFTWARE.map((s) => (
            <li key={s.name}><Ext href={s.url}>{s.name}</Ext>, лицензия <License name={s.license} /></li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
