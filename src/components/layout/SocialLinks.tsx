import type { SVGProps } from "react";
import { Music2 } from "lucide-react";
import { SOCIAL_LINKS } from "@/lib/nav";

/**
 * Brand glyphs are drawn inline: the icon package this project uses ships only
 * the generic Lucide set, and it dropped the social/brand icons. Inlining the
 * four paths keeps them crisp at 16px and avoids reintroducing a module-wide
 * `any` shim just to import names that are not exported.
 */
type GlyphProps = SVGProps<SVGSVGElement> & { strokeWidth?: number };

function glyph(paths: React.ReactNode) {
  return function Glyph({ className, strokeWidth = 1.25, ...rest }: GlyphProps) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
        {...rest}
      >
        {paths}
      </svg>
    );
  };
}

const Instagram = glyph(
  <>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </>,
);

const Facebook = glyph(
  <path d="M14.5 8.5h2V6h-2a3.5 3.5 0 0 0-3.5 3.5V11H9v2.5h2V21h2.5v-7.5h2.2l.3-2.5h-2.5v-1.2c0-.7.3-1.3 1-1.3Z" />,
);

const Youtube = glyph(
  <>
    <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
    <path d="M10.5 9.5l5 2.5-5 2.5z" />
  </>,
);

const ICONS: Record<string, React.ComponentType<GlyphProps>> = {
  Instagram,
  Facebook,
  TikTok: Music2,
  YouTube: Youtube,
};

/**
 * Social row shared by the header utility tier and the footer.
 * Renders Coach's channels as quiet 16px line icons.
 */
export default function SocialLinks({
  className = "",
  iconClassName = "h-4 w-4",
}: {
  className?: string;
  iconClassName?: string;
}) {
  return (
    <ul className={`flex items-center gap-4 ${className}`}>
      {SOCIAL_LINKS.map((social) => {
        const Icon = ICONS[social.label] ?? Instagram;
        return (
          <li key={social.label}>
            <a
              href={social.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${social.label} — opens in a new window`}
              className="inline-flex text-ink transition-opacity hover:opacity-60"
            >
              <Icon className={iconClassName} strokeWidth={1.25} />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
