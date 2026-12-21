import { Globe } from 'lucide-react';
import { useApp } from '../context';

const flags = import.meta.glob<string>('../../node_modules/country-flag-icons/3x2/*.svg', {
  eager: true, query: '?url&no-inline', import: 'default',
});

function regionCode(name: string) {
  const emoji = name.match(/\p{Regional_Indicator}{2}/u)?.[0];
  return name.match(/^\[([A-Z]{2}(?:-[A-Z]{2,3})?)\]/)?.[1]
    ?? (emoji && Array.from(emoji, ch => String.fromCharCode(ch.codePointAt(0)! - 0x1f1e6 + 65)).join(''))
    ?? name.match(/(?:^|[\s_-])([A-Z]{2})(?=$|[\s_\d-])/)?.[1]
    ?? ([
      ['JP', /日本|东京|大阪|tokyo|osaka|japan/i], ['HK', /香港|hong kong/i],
      ['SG', /新加坡|singapore/i], ['TW', /台湾|台北|taipei/i],
      ['US', /美国|洛杉矶|纽约|西雅图|los angeles|new york|seattle/i],
      ['GB', /英国|伦敦|london/i], ['DE', /德国|法兰克福|frankfurt/i],
      ['KR', /韩国|首尔|seoul/i], ['FR', /法国|巴黎|paris/i],
    ] as const).find(([, pattern]) => pattern.test(name))?.[0];
}

export function ProxyIcon({ address, className, size = 18 }: {
  address?: string; className: string; size?: number;
}) {
  const { config, status, tr } = useApp();
  const check = address === undefined ? undefined : config.proxyChecks?.[address];
  const country = address || check?.systemAddress === status.systemProxy ? check?.country : undefined;
  const code = country || (address && regionCode(config.savedProxies?.[address] ?? ''));
  const src = code && flags[`../../node_modules/country-flag-icons/3x2/${code}.svg`];
  if (!src) return <Globe size={size} />;
  const label = /^[A-Z]{2}$/.test(code)
    ? new Intl.DisplayNames([tr('zh', 'en')], { type: 'region' }).of(code) : code;
  return <img className={className} src={src} alt={label} title={label} draggable={false} />;
}
