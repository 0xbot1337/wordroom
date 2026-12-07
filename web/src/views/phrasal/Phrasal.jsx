// Placeholder: phrasal verbs. params.group: a group id (optional).
import { PlaceholderPage } from '../_placeholder.jsx';

export default function Phrasal({ params }) {
  return <PlaceholderPage title="Фразовые глаголы" lead={params.group ? `Группа: ${params.group}` : 'Фразовые глаголы по группам.'} />;
}
