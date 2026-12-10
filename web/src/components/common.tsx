import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Check, Copy, LoaderCircle, X, Inbox } from 'lucide-react';
import { useApp } from '../context';
import { Button as ShadcnButton } from '@/components/ui/button';

export function Button({ children, className = '', busy, variant = 'default', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; variant?: 'default' | 'primary' | 'danger' | 'ghost' }) {
  const variants = { default: 'secondary', primary: 'default', danger: 'destructive', ghost: 'ghost' } as const;
  return <ShadcnButton type="button" {...props} variant={variants[variant]} disabled={props.disabled || busy} className={className}>{busy && <LoaderCircle size={15} className="spin" />}{children}</ShadcnButton>;
}
export function IconButton({ label, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <ShadcnButton type="button" {...props} variant="ghost" size="icon-sm" className={props.className} title={label} aria-label={label}>{children}</ShadcnButton>;
}
export function CopyButton({ value, label }: { value: string; label?: string }) {
  const { copy, tr } = useApp();
  return <IconButton label={label || tr('复制', 'Copy')} onClick={() => void copy(value)}><Copy size={14} /></IconButton>;
}

const exactVendorIcons: Record<string, string> = {
  codex: '/apiicons/chatgpt.svg',
  'claude-code': '/apiicons/anthropic.svg',
  ollama: '/apiicons/ollama.svg',
  custom: '/apiicons/custom-api.svg',
  openai: '/apiicons/openai.svg',
  anthropic: '/apiicons/anthropic.svg',
  gemini: '/apiicons/google.svg',
  deepseek: '/apiicons/deepseek.svg',
  kimi: '/apiicons/moonshotai.svg',
  glm: '/apiicons/zhipuai.svg',
  ark: '/apiicons/bytedance-seed.svg',
  qwen: '/apiicons/alibaba.svg',
  openrouter: '/apiicons/openrouter.svg',
  siliconflow: '/apiicons/siliconflow.svg',
  groq: '/apiicons/groq.svg',
  xai: '/apiicons/xai.svg',
  minimax: '/apiicons/minimax.svg',
  'minimax-code': '/apiicons/minimax.svg',
  'kimi-code': '/apiicons/moonshotai.svg',
  'glm-coding': '/apiicons/zhipuai.svg',
  'ark-coding': '/apiicons/bytedance-seed.svg',
  'bailian-plan': '/apiicons/alibaba.svg',
  mistral: '/apiicons/mistral.svg',
  stepfun: '/apiicons/stepfun.svg',
  together: '/apiicons/togetherai.svg',
  fireworks: '/apiicons/fireworks-ai.svg',
  nvidia: '/apiicons/nvidia.svg',
};

const aliasVendorIcons: [string, string][] = [
  ['codex', '/apiicons/chatgpt.svg'],
  ['chatgpt', '/apiicons/chatgpt.svg'],
  ['claude', '/apiicons/anthropic.svg'],
  ['anthropic', '/apiicons/anthropic.svg'],
  ['openai', '/apiicons/openai.svg'],
  ['gemini', '/apiicons/google.svg'],
  ['google', '/apiicons/google.svg'],
  ['deepseek', '/apiicons/deepseek.svg'],
  ['deep-seek', '/apiicons/deepseek.svg'],
  ['kimi', '/apiicons/moonshotai.svg'],
  ['moonshot', '/apiicons/moonshotai.svg'],
  ['zhipu', '/apiicons/zhipuai.svg'],
  ['glm', '/apiicons/zhipuai.svg'],
  ['volcengine', '/apiicons/bytedance-seed.svg'],
  ['bytedance', '/apiicons/bytedance-seed.svg'],
  ['doubao', '/apiicons/bytedance-seed.svg'],
  ['ark', '/apiicons/bytedance-seed.svg'],
  ['qwen', '/apiicons/alibaba.svg'],
  ['dashscope', '/apiicons/alibaba.svg'],
  ['alibaba', '/apiicons/alibaba.svg'],
  ['openrouter', '/apiicons/openrouter.svg'],
  ['siliconflow', '/apiicons/siliconflow.svg'],
  ['groq', '/apiicons/groq.svg'],
  ['xai', '/apiicons/xai.svg'],
  ['grok', '/apiicons/xai.svg'],
  ['ollama', '/apiicons/ollama.svg'],
  ['mistral', '/apiicons/mistral.svg'],
  ['nvidia', '/apiicons/nvidia.svg'],
  ['minimax', '/apiicons/minimax.svg'],
  ['together', '/apiicons/togetherai.svg'],
  ['azure', '/apiicons/azure.svg'],
  ['perplexity', '/apiicons/perplexity.svg'],
  ['fireworks', '/apiicons/fireworks-ai.svg'],
  ['cerebras', '/apiicons/cerebras.svg'],
  ['stepfun', '/apiicons/stepfun.svg'],
  ['huggingface', '/apiicons/huggingface.svg'],
  ['baidu', '/apiicons/baidu.svg'],
  ['qianfan', '/apiicons/baidu.svg'],
];

export function resolveVendorIcon(id: string): string {
  const key = id.trim().toLowerCase();
  if (exactVendorIcons[key]) return exactVendorIcons[key];
  for (const [token, src] of aliasVendorIcons) {
    if (key.includes(token)) return src;
  }
  return '/apiicons/custom-api.svg';
}

export function ProviderIcon({ id, small = false }: { id: string; small?: boolean }) {
  const src = resolveVendorIcon(id);
  return (
    <span className={`provider-icon ${small ? 'small' : ''} ${id}`}>
      <span
        className="vendor-icon-glyph"
        style={{
          maskImage: `url(${src})`,
          WebkitMaskImage: `url(${src})`,
        }}
        aria-hidden="true"
      />
    </span>
  );
}

export function ProviderName({ id, fallback }: { id: string; fallback?: string }) {
  return <>{({
    codex: 'Codex',
    'claude-code': 'Claude',
    ollama: 'Ollama',
    custom: 'Custom API',
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    gemini: 'Google Gemini',
    deepseek: 'DeepSeek',
    kimi: 'Kimi',
    glm: 'Zhipu GLM',
    ark: 'Volcengine Ark',
    qwen: 'Qwen',
    openrouter: 'OpenRouter',
    siliconflow: 'SiliconFlow',
    groq: 'Groq',
    xai: 'xAI Grok',
    minimax: 'MiniMax',
    'minimax-code': 'MiniMax Code',
    'opencode-go': 'OpenCode Go',
    'opencode-zen': 'OpenCode Zen',
    'kimi-code': 'Kimi Code',
    'glm-coding': 'GLM Coding Plan',
    'ark-coding': 'Ark Coding Plan',
    'bailian-plan': 'Bailian Token Plan',
    mistral: 'Mistral',
    stepfun: 'StepFun',
    together: 'Together AI',
    fireworks: 'Fireworks',
    nvidia: 'NVIDIA NIM',
    modelscope: 'ModelScope',
  } as Record<string, string>)[id] || fallback || id}</>;
}
export function Empty({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><Inbox size={25} /></span><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>;
}
export function PageHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div><div className="actions">{children}</div></div>;
}
export function Dialog({ title, description, children, onClose, wide = false }: { title: string; description?: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { tr } = useApp();
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''}`} aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="dialog-heading"><div><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div><IconButton label={tr('关闭', 'Close')} onClick={onClose}><X size={19} /></IconButton></div>{children}
  </dialog>;
}
export function Confirm({ title, description, onClose, onConfirm, busy }: { title: string; description: string; onClose: () => void; onConfirm: () => void; busy?: boolean }) {
  const { tr } = useApp();
  return <Dialog title={title} description={description} onClose={onClose}><div className="dialog-actions"><Button onClick={onClose} disabled={busy}>{tr('取消', 'Cancel')}</Button><Button variant="danger" busy={busy} onClick={onConfirm}>{tr('确认删除', 'Delete')}</Button></div></Dialog>;
}
export function Toast() {
  const { toast, setToast, tr } = useApp();
  if (!toast) return null;
  return <div className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}><Check size={17} /><span>{toast.message}</span><IconButton label={tr('关闭提示', 'Dismiss')} onClick={() => setToast(null)}><X size={15} /></IconButton></div>;
}
