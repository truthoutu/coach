import Image from "next/image";
import Link from "next/link";

interface EditorialTileProps {
  image: string;
  headline: string;
  ctaText: string;
  ctaHref: string;
}

export default function EditorialGridTile({ image, headline, ctaText, ctaHref }: EditorialTileProps) {
  return (
    <aside className="collection-feature">
      <Link href={ctaHref}>
        <div className="collection-feature-image">
          <Image src={image} alt="" fill sizes="(min-width: 1440px) 1440px, 100vw" className="object-cover" />
        </div>
        <div className="collection-feature-caption">
          <h2>{headline}</h2>
          <span>{ctaText}</span>
        </div>
      </Link>
    </aside>
  );
}
