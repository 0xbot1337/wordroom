// Коллокации — placeholder from the v3 scaffold (spec/v3-plan.md). Replaced by its owner package.
import { Construction } from 'lucide-preact';
import { EmptyState } from '../../components/index.js';

export default function Placeholder() {
  return (
    <div class="page">
      <header class="page-head"><div class="page-head__text"><h1>Коллокации</h1></div></header>
      <EmptyState icon={Construction} title="Раздел готовится" text="Здесь будут устойчивые сочетания слов по уровням и темам." />
    </div>
  );
}
