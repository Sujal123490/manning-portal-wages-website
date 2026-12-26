import type { SVGProps } from 'react';

/** Shared Seaspan-style red roundel used consistently across portal headers. */
export default function SeaspanMark({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 40 40" role="img" aria-label="Seaspan" {...props}>
      <circle cx="20" cy="20" r="19" fill="#d92736" />
      <path d="M29.8 10.7c-2.7-2.1-6-3.1-9.8-3.1-6.4 0-10.5 3-10.5 7.5 0 4.1 3.2 5.8 9.7 7.1 3.6.7 4.8 1.2 4.8 2.5 0 1.4-1.6 2.2-4.2 2.2-3.5 0-6.7-1.2-9.5-3.7l-3.2 4.1c3.4 3 7.8 4.6 12.5 4.6 6.7 0 11-3 11-7.8 0-4.2-3-5.9-9.5-7.2-3.8-.8-5-1.2-5-2.5 0-1.2 1.3-2 3.6-2 2.7 0 5.3.9 7.8 2.7l2.3-4.4Z" fill="#fff" />
      <path d="M6.4 16.1c2.7-5.6 7.1-8.9 13.2-9.6-5.1 2.5-8.2 6.1-9.6 10.8-1.1 3.7-.4 7.6 2.2 11.5-5-2.7-7.3-7.2-5.8-12.7Z" fill="#fff" opacity=".72" />
    </svg>
  );
}
