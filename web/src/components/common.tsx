import { createContext, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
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
  codex: '/apiicons/codex-color.svg',
  'claude-code': '/apiicons/claude-color.svg',
  'claude-desktop': '/apiicons/claude-color.svg',
  claude: '/apiicons/claude-color.svg',
  antigravity: '/apiicons/antigravity-color.svg',
  agy: '/apiicons/gemini-color.svg',
  'gemini-cli': '/apiicons/gemini-color.svg',
  gemini: '/apiicons/gemini-color.svg',
  opencode: '/apiicons/opencode-mark.svg',
  'opencode-go': '/apiicons/opencode-mark.svg',
  'opencode-zen': '/apiicons/opencode-mark.svg',
  cursor: '/apiicons/cursor.svg',
  zed: '/apiicons/zed.svg',
  vscode: '/apiicons/vscode.svg',
  copilot: '/apiicons/githubcopilot.svg',
  cline: '/apiicons/cline.svg',
  kilocode: '/apiicons/kilocode.svg',
  roocode: '/apiicons/roocode.svg',
  goose: '/apiicons/goose.svg',
  openclaw: '/apiicons/openclaw.svg',
  hermes: '/apiicons/hermes.svg',
  dsh: '/apiicons/deepseek-color.svg',
  qoder: '/apiicons/qoder.svg',
  droid: '/apiicons/factory.svg',
  codebuddy: '/apiicons/codebuddy-color.svg',
  nanobot: '/apiicons/nanobot-color.svg',
  pi: '/apiicons/pi.svg',
  cherrystudio: '/apiicons/cherrystudio-color.svg',
  'qwen-code': '/apiicons/qwen-color.svg',
  ollama: '/apiicons/ollama.svg',
  custom: '/apiicons/custom-api.svg',
  openai: '/apiicons/openai.svg',
  anthropic: '/apiicons/anthropic.svg',
  deepseek: '/apiicons/deepseek-color.svg',
  'deep-seek': '/apiicons/deepseek-color.svg',
  kimi: '/apiicons/kimi.svg',
  'kimi-code': '/apiicons/kimi.svg',
  glm: '/apiicons/zhipu-color.svg',
  'glm-coding': '/apiicons/zhipu-color.svg',
  ark: '/apiicons/volcengine-color.svg',
  'ark-coding': '/apiicons/volcengine-color.svg',
  qwen: '/apiicons/qwen-color.svg',
  'bailian-plan': '/apiicons/qwen-color.svg',
  openrouter: '/apiicons/openrouter.svg',
  siliconflow: '/apiicons/siliconcloud-color.svg',
  groq: '/apiicons/groq.svg',
  xai: '/apiicons/xai.svg',
  minimax: '/apiicons/minimax-color.svg',
  'minimax-code': '/apiicons/minimax-color.svg',
  mistral: '/apiicons/mistral-color.svg',
  stepfun: '/apiicons/stepfun-color.svg',
  together: '/apiicons/together-color.svg',
  fireworks: '/apiicons/fireworks-color.svg',
  nvidia: '/apiicons/nvidia-color.svg',
  modelscope: '/apiicons/modelscope-color.svg',
};

const aliasVendorIcons: [string, string][] = [
  ['claude-code', '/apiicons/claude-color.svg'],
  ['claude-desktop', '/apiicons/claude-color.svg'],
  ['claude', '/apiicons/claude-color.svg'],
  ['anthropic', '/apiicons/anthropic.svg'],
  ['codex', '/apiicons/codex-color.svg'],
  ['chatgpt', '/apiicons/openai.svg'],
  ['openai', '/apiicons/openai.svg'],
  ['antigravity', '/apiicons/antigravity-color.svg'],
  ['gemini-cli', '/apiicons/gemini-color.svg'],
  ['gemini', '/apiicons/gemini-color.svg'],
  ['google', '/apiicons/gemini-color.svg'],
  ['opencode', '/apiicons/opencode-mark.svg'],
  ['cursor', '/apiicons/cursor.svg'],
  ['zed', '/apiicons/zed.svg'],
  ['vscode', '/apiicons/vscode.svg'],
  ['copilot', '/apiicons/githubcopilot.svg'],
  ['cline', '/apiicons/cline.svg'],
  ['kilocode', '/apiicons/kilocode.svg'],
  ['roocode', '/apiicons/roocode.svg'],
  ['goose', '/apiicons/goose.svg'],
  ['openclaw', '/apiicons/openclaw.svg'],
  ['hermes', '/apiicons/hermes.svg'],
  ['dsh', '/apiicons/deepseek-color.svg'],
  ['qoder', '/apiicons/qoder.svg'],
  ['droid', '/apiicons/factory.svg'],
  ['codebuddy', '/apiicons/codebuddy-color.svg'],
  ['nanobot', '/apiicons/nanobot-color.svg'],
  ['cherrystudio', '/apiicons/cherrystudio-color.svg'],
  ['lm-studio', '/apiicons/lmstudio.svg'],
  ['lmstudio', '/apiicons/lmstudio.svg'],
  ['deepseek', '/apiicons/deepseek-color.svg'],
  ['deep-seek', '/apiicons/deepseek-color.svg'],
  ['kimi', '/apiicons/kimi.svg'],
  ['moonshot', '/apiicons/kimi.svg'],
  ['zhipu', '/apiicons/zhipu-color.svg'],
  ['glm', '/apiicons/zhipu-color.svg'],
  ['volcengine', '/apiicons/volcengine-color.svg'],
  ['bytedance', '/apiicons/volcengine-color.svg'],
  ['doubao', '/apiicons/volcengine-color.svg'],
  ['ark', '/apiicons/volcengine-color.svg'],
  ['qwen', '/apiicons/qwen-color.svg'],
  ['dashscope', '/apiicons/qwen-color.svg'],
  ['bailian', '/apiicons/qwen-color.svg'],
  ['alibaba', '/apiicons/qwen-color.svg'],
  ['openrouter', '/apiicons/openrouter.svg'],
  ['siliconflow', '/apiicons/siliconcloud-color.svg'],
  ['groq', '/apiicons/groq.svg'],
  ['xai', '/apiicons/xai.svg'],
  ['grok', '/apiicons/xai.svg'],
  ['ollama', '/apiicons/ollama.svg'],
  ['mistral', '/apiicons/mistral-color.svg'],
  ['nvidia', '/apiicons/nvidia-color.svg'],
  ['minimax', '/apiicons/minimax-color.svg'],
  ['together', '/apiicons/together-color.svg'],
  ['azure', '/apiicons/azure-color.svg'],
  ['perplexity', '/apiicons/perplexity.svg'],
  ['fireworks', '/apiicons/fireworks-color.svg'],
  ['cerebras', '/apiicons/cerebras.svg'],
  ['stepfun', '/apiicons/stepfun-color.svg'],
  ['modelscope', '/apiicons/modelscope-color.svg'],
  ['huggingface', '/apiicons/huggingface.svg'],
  ['baidu', '/apiicons/baidu-color.svg'],
  ['qianfan', '/apiicons/baidu-color.svg'],
];

export function resolveVendorIcon(id: string): string {
  const key = id.trim().toLowerCase();
  if (exactVendorIcons[key]) return exactVendorIcons[key];
  for (const [token, src] of aliasVendorIcons) {
    if (key.includes(token)) return src;
  }
  return '/apiicons/custom-api.svg';
}

const fullBleedIcons = new Set([
  '/apiicons/codex-color.svg',
  '/apiicons/geminicli-color.svg',
]);

export function ProviderIcon({ id, small = false, grayscale = false }: { id: string; small?: boolean; grayscale?: boolean }) {
  const src = resolveVendorIcon(id);
  // StepFun's logo is monochrome despite the asset name.
  const isColor = src.endsWith('-color.svg') && src !== '/apiicons/stepfun-color.svg';
  const fullBleed = fullBleedIcons.has(src);
  return (
    <span className={`provider-icon ${small ? 'small' : ''} ${fullBleed ? 'full-bleed' : ''} ${grayscale ? 'grayscale' : ''} ${id}`}>
      {isColor ? (
        <img className="vendor-icon-img" src={src} alt="" aria-hidden="true" />
      ) : (
        <span
          className="vendor-icon-glyph"
          style={{
            maskImage: `url(${src})`,
            WebkitMaskImage: `url(${src})`,
          }}
          aria-hidden="true"
        />
      )}
    </span>
  );
}

export function ProviderName({ id, fallback }: { id: string; fallback?: string }) {
  return <>{({
    codex: 'Codex',
    'claude-code': 'Claude',
    'gemini-cli': 'Gemini',
    agy: 'Gemini (Google One)',
    copilot: 'Copilot',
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
const DialogContainerContext = createContext<HTMLElement | null>(null);

export function useDialogContainer(): HTMLElement | null {
  return useContext(DialogContainerContext);
}

export function Dialog({ title, description, children, onClose, wide = false }: { title: string; description?: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [container, setContainer] = useState<HTMLDialogElement | null>(null);
  const id = useId();
  const { tr } = useApp();
  useEffect(() => {
    const dialog = ref.current!;
    setContainer(dialog);
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''}`} aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose(); }}>
    <DialogContainerContext.Provider value={container}>
      <div className="dialog-close-anchor">
        <IconButton className="rounded-full border bg-card hover:bg-accent" label={tr('关闭', 'Close')} onClick={onClose}>
          <X size={19} />
        </IconButton>
      </div>
      <div className="dialog-heading">
        <div><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div>
      </div>
      {children}
    </DialogContainerContext.Provider>
  </dialog>;
}
export function Confirm({ title, description, children, confirmLabel, onClose, onConfirm, busy }: {
  title: string; description?: string; children?: ReactNode; confirmLabel?: string;
  onClose: () => void; onConfirm: () => void; busy?: boolean;
}) {
  const { tr } = useApp();
  return <Dialog title={title} description={description} onClose={() => { if (!busy) onClose(); }}>
    {children}
    <div className="dialog-actions">
      <Button onClick={onClose} disabled={busy}>{tr('取消', 'Cancel')}</Button>
      <Button variant="danger" busy={busy} onClick={onConfirm}>{confirmLabel ?? tr('确认删除', 'Delete')}</Button>
    </div>
  </Dialog>;
}
export function Toast() {
  const { toast, setToast, tr } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (toast) ref.current?.showPopover?.();
  }, [toast]);
  if (!toast) return null;
  return <div ref={ref} popover="manual" key={toast.id} className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}><Check size={17} /><span>{toast.message}</span><IconButton label={tr('关闭提示', 'Dismiss')} onClick={() => setToast(null)}><X size={15} /></IconButton></div>;
}
