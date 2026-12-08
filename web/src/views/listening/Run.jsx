// A running listening drill: study/SessionPlayer in practice mode with the listening exercise
// of the chosen kind (word choice, dictation, sentence translation, gap).
import { SessionPlayer } from '../../study/index.js';
import { kindOf } from './sources.js';

export const RUN_TITLE = 'Аудирование';
const HOME_LABEL = 'К настройкам аудирования';

/**
 * Props: run ({ id, items, collection }), config ({ kind, autoplay, count }), onExit(stats), onMore() → items
 */
export function Run({ run, config, onExit, onMore }) {
  const k = kindOf(config.kind);
  return (
    <SessionPlayer
      key={run.id}
      queue={run.items}
      collection={run.collection}
      title={RUN_TITLE}
      mode="practice"
      exercise={k.exercise}
      autoplay={config.autoplay}
      homeLabel={HOME_LABEL}
      onExit={onExit}
      onMore={onMore}
      moreLabel={`Ещё ${config.count} на слух`}
    />
  );
}
