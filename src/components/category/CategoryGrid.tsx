"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import ProductCard, { type ProductCardData } from "@/components/product/ProductCard";
import CatalogPhoto from "@/components/product/CatalogPhoto";
import { catalogMaterials } from "@/lib/product-materials";
import EditorialGridTile from "./EditorialGridTile";

export type CategoryProduct = ProductCardData;
type Facet = "Color" | "Material" | "Price" | "Category";
const sortOptions = ["Best Matches", "Newest", "Price Low to High", "Price High to Low"];
const facets: Facet[] = ["Color", "Material", "Price", "Category"];
function emptyFilters(): Record<Facet, string[]> {
  return { Color: [], Material: [], Price: [], Category: [] };
}

export default function CategoryGrid({ products }: { products: CategoryProduct[] }) {
  const [selected, setSelected] = useState(emptyFilters);
  const [sort, setSort] = useState(sortOptions[0]);
  const [panel, setPanel] = useState<Facet | "all">("all");
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState({ width: 100, offset: 0 });
  useEffect(() => {
    const track = rail.current;
    if (!track) return;
    const update = () => setThumb({
      width: track.clientWidth / Math.max(1, track.scrollWidth) * 100,
      offset: track.scrollLeft / Math.max(1, track.scrollWidth) * 100,
    });
    const observer = new ResizeObserver(update);
    observer.observe(track);
    track.addEventListener("scroll", update, { passive: true });
    return () => { observer.disconnect(); track.removeEventListener("scroll", update); };
  }, [products]);
  const items = useMemo(() => products.map((product) => {
    const low = Math.floor(product.price / 100) * 100;
    const values: Record<Facet, string[]> = {
      Color: (product.colors ?? []).map((color) => color.name),
      Material: catalogMaterials(product.name, product.description),
      Price: [low + "–" + (low + 100)],
      Category: [product.subcategory || (/\bcard case\b/i.test(product.name) ? "Card Cases" : product.category || "")].filter(Boolean),
    };
    return { product, values };
  }), [products]);
  const options = (facet: Facet) => Array.from(new Set(items.flatMap((item) => item.values[facet]))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const categories = options("Category");
  const results = items.filter(({ values }) => facets.every((facet) =>
    !selected[facet].length || selected[facet].some((value) => values[facet].includes(value))
  )).map(({ product }) => product);
  if (sort === sortOptions[1]) results.sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew));
  if (sort === sortOptions[2]) results.sort((a, b) => a.price - b.price);
  if (sort === sortOptions[3]) results.sort((a, b) => b.price - a.price);

  function toggle(facet: Facet, value: string) {
    setSelected((previous) => {
      const active = previous[facet].includes(value);
      return { ...previous, [facet]: active ? previous[facet].filter((label) => label !== value) : facet === "Category" ? [value] : [...previous[facet], value] };
    });
  }
  function openFilters(facet: Facet | "all") {
    setPanel(facet);
    dialog.current?.showModal();
  }
  function reset() { setSelected(emptyFilters()); }
  function changeSort(value: string) { setSort(value); }

  const sortSelect = <select aria-label="Sort products" value={sort} onChange={(event) => changeSort(event.target.value)}>
    {sortOptions.map((option) => <option key={option}>{option}</option>)}
  </select>;

  return <div className="mx-auto max-w-[1440px]">
    {categories.length > 0 && <nav aria-label="Browse product categories" className="category-nav">
      <div ref={rail} className="category-track">
        {categories.map((category) => {
          const item = items.find(({ values, product }) => values.Category.includes(category) && product.image);
          return <button type="button" key={category} aria-pressed={selected.Category.includes(category)} onClick={() => toggle("Category", category)}>
            <span className="relative block aspect-square"><CatalogPhoto src={item?.product.image} alt="" sizes="102px" /></span>
            <span>{category}</span>
          </button>;
        })}
      </div>
      {thumb.width < 100 && <div className="category-progress" aria-hidden="true"><span style={{ marginLeft: thumb.offset + "%", width: thumb.width + "%" }} /></div>}
    </nav>}
    <section className="catalog-toolbar" aria-label="Product listing controls">
      <div className="flex items-baseline justify-between gap-2">
        <button type="button" onClick={reset} className="text-lg font-bold">View All</button>
        <p className="text-sm text-muted" aria-live="polite">{results.length} {results.length === 1 ? "Product" : "Products"}</p>
      </div>
      <button className="filter-trigger" onClick={() => openFilters("all")}><SlidersHorizontal size={16} />Filter / Sort</button>
      <div className="flex items-center gap-3">
        <div className="filter-chips">{facets.filter((facet) => options(facet).length).map((facet) =>
          <button key={facet} onClick={() => openFilters(facet)}>{facet}{selected[facet].length > 0 && " (" + selected[facet].length + ")"} <span aria-hidden="true">⌄</span></button>
        )}</div>
        <label className="catalog-sort">Sort by {sortSelect}</label>
      </div>
    </section>
    <div className="collection-grid">
      {results.map((product, index) => (
        <Fragment key={product.id}>
          <ProductCard {...product} collectionCard priority={index < 2} soldOut={product.inventory === 0} />
          {index === 7 && results.length > 8 && (
            <EditorialGridTile image="/hero-tabby-street.png" headline="The Tabby Collection"
              ctaText="Explore Tabby" ctaHref="/category/tabby-collection" />
          )}
        </Fragment>
      ))}
    </div>
    {!results.length && <p className="p-8 text-center">No products match these filters. <button onClick={reset} className="underline">Clear filters</button></p>}

    <dialog ref={dialog} className="catalog-filter-dialog" aria-labelledby="filter-heading">
      <div className="flex items-center justify-between"><h2 id="filter-heading" className="text-xl font-bold">{panel === "all" ? "Filter / Sort" : panel}</h2>
        <button onClick={() => dialog.current?.close()} aria-label="Close filters" className="p-2 text-xl">×</button>
      </div>
      {facets.filter((facet) => (panel === "all" || panel === facet) && options(facet).length).map((facet) => <fieldset key={facet}>
        <legend>{facet}</legend>
        {options(facet).map((value) => <label key={value}><input type="checkbox" checked={selected[facet].includes(value)} onChange={() => toggle(facet, value)} /> {value}</label>)}
      </fieldset>)}
      {panel === "all" && <label className="my-4 block">Sort by {sortSelect}</label>}
      <div className="mt-6 flex items-center justify-between gap-3"><button onClick={reset} className="underline">Clear all</button>
        <button onClick={() => dialog.current?.close()} className="bg-black px-4 py-3 text-white">Show {results.length} results</button></div>
    </dialog>
  </div>;
}

