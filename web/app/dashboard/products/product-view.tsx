import Link from "next/link";
import { publicPhotoUrl, thumbPathFor } from "@/lib/photos";
import { priceLabel } from "@/lib/price";
import type { ProductDetails } from "@/lib/products";
import { STATUS_LABELS } from "@/lib/validation/product";

/** One product in full: every photo, the price and the details. */
export function ProductView({ product, supabaseUrl }: { product: ProductDetails; supabaseUrl: string }) {
  const [main, ...others] = product.photos;
  const facts = [
    ...(product.sizes.length > 0 ? [{ label: "Sizes", value: product.sizes.join(", ") }] : []),
    ...(product.colours.length > 0 ? [{ label: "Colours", value: product.colours.join(", ") }] : []),
    ...product.details,
  ];
  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-4 sm:p-5">
      {main ? (
        <div className="flex flex-col gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- already resized, from public Storage */}
          <img
            src={publicPhotoUrl(supabaseUrl, main)}
            alt={`${product.name}, main photo`}
            className="max-h-[70vh] w-full rounded-xl border border-line bg-cream object-contain"
          />
          {others.length > 0 && (
            <ul aria-label="More photos" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {others.map((path, i) => (
                <li key={path}>
                  <a href={publicPhotoUrl(supabaseUrl, path)} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 400 px thumbnail */}
                    <img
                      src={publicPhotoUrl(supabaseUrl, thumbPathFor(path))}
                      alt={`${product.name}, photo ${i + 2}`}
                      width={400}
                      height={400}
                      loading="lazy"
                      className="aspect-square w-full rounded-xl border border-line object-cover"
                    />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-line bg-cream px-4 py-8 text-center text-sm text-gray-500">
          No photo
        </p>
      )}

      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold break-words">{product.name}</h1>
        <p className="text-sm text-gray-500">{product.categoryName}</p>
        <p className="flex flex-wrap items-baseline gap-x-2 text-lg">
          {product.deal && <span className="font-bold text-brand">{priceLabel(product.deal.priceKobo, null)}</span>}
          <span className={product.deal ? "text-sm text-gray-500 line-through" : "font-bold"}>
            {priceLabel(product.priceKobo, product.pricePeriod)}
          </span>
          {product.deal && <span className="text-sm font-bold text-brand">−{product.deal.pct}%</span>}
          {product.negotiable && <span className="text-sm text-gray-600">Negotiable</span>}
        </p>
        <p className="text-sm text-gray-600">
          {product.stock} in stock · {STATUS_LABELS[product.status]}
        </p>
      </div>

      {product.description && <p className="break-words whitespace-pre-line">{product.description}</p>}

      {facts.length > 0 && (
        <dl aria-label="Details" className="flex flex-col divide-y divide-line border-y border-line">
          {facts.map(({ label, value }, i) => (
            <div key={i} className="flex justify-between gap-4 py-2 text-sm">
              <dt className="max-w-1/2 shrink-0 break-words text-gray-600">{label}</dt>
              <dd className="min-w-0 text-right font-semibold break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <Link
        href={`/dashboard/products/${product.id}/edit`}
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-4 font-semibold text-white hover:bg-brand-dark"
      >
        Edit product
      </Link>
    </article>
  );
}
