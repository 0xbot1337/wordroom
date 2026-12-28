// «Темы» (/themes): lessons in which words, grammar, a text, a dialogue, a talk and a letter belong to one situation.
import { ArrowRight, Check, Repeat2 } from 'lucide-preact';
import { Button, Card, Chip, LevelChip, cx } from '../../components/index.js';
import { href } from '../../lib/router.js';
import { settings, theory } from '../../lib/store.js';
import { LATER_DAYS, PARTS, THEMES, themesFor } from './themes.js';
import { currentTheme, partOf } from './state.js';
import './themes.css';

export default function Themes() {
  const th = theory.value, level = settings.value.level || 'A1';
  const now = currentTheme(th, themesFor(level), PARTS, LATER_DAYS);
  return (
    <div class="page">
      <header class="page-head"><div class="page-head__text">
        <h1>Занятия по темам</h1>
        <p class="page-head__lead">Одна ситуация на всё занятие: слова, грамматика, текст, диалог, разговор и письмо. Через несколько дней те же слова встретятся в другой ситуации.</p>
      </div></header>
      {now && (
        <Card padding="l" class="theme-now">
          <LevelChip level={now.theme.level} />
          <h2>{now.theme.title}</h2>
          <p>{now.later ? 'Прошло несколько дней. Проверь, вспомнишь ли слова в новой ситуации.' : now.theme.lead}</p>
          <Button href={href(`/themes/${now.theme.id}${now.later ? '?part=later' : ''}`)} iconRight={ArrowRight}>{now.later ? 'Проверить слова' : now.left.length < PARTS.length ? 'Продолжить' : 'Начать'}</Button>
        </Card>
      )}
      <ul class="theme-list" role="list">
        {THEMES.filter((t) => t !== now?.theme).map((t) => {
          const done = PARTS.filter((p) => partOf(th, t.id, p.id)).length;
          return (
            <li key={t.id}>
              <Card href={href(`/themes/${t.id}`)} class="theme-card">
                <span class="theme-card__top"><LevelChip level={t.level} />{done > 0 && <Chip size="s" tone={done === PARTS.length ? 'good' : undefined} icon={done === PARTS.length ? Check : undefined}>{done} из {PARTS.length}</Chip>}
                  {partOf(th, t.id, 'later') && <Chip size="s" tone="good" icon={Repeat2}>Повторено</Chip>}</span>
                <strong>{t.title}</strong><span class="muted">{t.lead}</span>
                <span class="skill-dots" aria-hidden="true">{PARTS.map((p) => <i key={p.id} class={cx(partOf(th, t.id, p.id) && 'is-on')} style={{ '--skill': `var(--skill-${p.skill})` }} />)}</span>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
