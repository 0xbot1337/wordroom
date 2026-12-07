// Placeholder: word map (sigma + graphology, loaded only here). params.id focuses a word.
import { PlaceholderPage } from '../_placeholder.jsx';
import LocalGraph from './LocalGraph.jsx';

export default function WordMap({ params }) {
  return (
    <PlaceholderPage title="Карта слов" lead="Связи между словами: синонимы, антонимы, однокоренные.">
      {params.id && <LocalGraph id={params.id} />}
    </PlaceholderPage>
  );
}
