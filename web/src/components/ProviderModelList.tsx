import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useApp } from '../context';
import { sliceProviderModels } from '../domain';

export function ProviderModelList<T>({ models, withAccounts, children }: {
  models: T[];
  withAccounts: boolean;
  children: (model: T) => ReactNode;
}) {
  const { tr } = useApp();
  const [expanded, setExpanded] = useState(false);
  const { visibleModels, hiddenCount, hasMore } = sliceProviderModels(models, expanded);
  return <div className={`provider-model-list ${withAccounts ? 'with-accounts' : ''}`}>
    {visibleModels.map(children)}
    {hasMore && <div className="provider-models-toggle">
      <button type="button" className="provider-models-toggle-btn" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <span>{expanded ? tr('收起部分模型', 'Show fewer') : tr(`展开其余 ${hiddenCount} 个模型`, `Show ${hiddenCount} more`)}</span>
        <ChevronDown size={14} className={expanded ? 'rotate-180' : ''} />
      </button>
    </div>}
  </div>;
}
