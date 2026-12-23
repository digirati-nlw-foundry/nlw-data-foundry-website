import { useEffect, useRef, useState } from "react";
import type { Locale } from "../../lib/i18n";
import {
  loadDocument,
  preview,
  type Resource,
  source,
} from "../../lib/remote-iiif";

const pageSize = 20;
const button =
  "rounded border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-100 disabled:opacity-40";
type Document = Awaited<ReturnType<typeof loadDocument>>;

function Card({
  item,
  locale,
  open,
}: {
  item: Resource;
  locale: Locale;
  open: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [image, setImage] = useState(item.thumbnail);
  const [title, setTitle] = useState(item.label);
  const cy = locale === "cy";
  useEffect(() => {
    if (item.thumbnail && item.label) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      loadDocument(item.url, locale, controller.signal)
        .then((doc) => {
          setImage(item.thumbnail || doc.thumbnail);
          setTitle(item.label || doc.title);
        })
        .catch(() => {}); // A missing preview must not disable the source link.
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [item, locale]);
  return (
    <button
      type="button"
      ref={ref}
      onClick={open}
      className="group overflow-hidden rounded-lg border border-slate-200 text-left hover:border-slate-500"
    >
      <span className="grid aspect-square place-items-center overflow-hidden bg-slate-100 text-sm text-slate-600">
        {image ? (
          <img
            className="size-full object-contain"
            loading="lazy"
            referrerPolicy="no-referrer"
            src={image}
            alt=""
            onError={() => setImage(undefined)}
          />
        ) : cy ? (
          "Dim llun bach"
        ) : (
          "No thumbnail"
        )}
      </span>
      <span className="block p-3 font-semibold [overflow-wrap:anywhere] group-hover:underline">
        {item.collection && (
          <span className="block text-sm font-normal text-slate-600">
            {cy ? "Casgliad" : "Collection"}
          </span>
        )}
        {title || item.url}
      </span>
    </button>
  );
}

function Manifest({ doc, locale }: { doc: Document; locale: Locale }) {
  const [index, setIndex] = useState(0);
  const image = preview(doc.canvases[index], 1200) ?? doc.thumbnail;
  return (
    <>
      {image && (
        <img
          src={image}
          referrerPolicy="no-referrer"
          className="max-h-[70vh] w-full bg-slate-100 object-contain"
          alt={doc.title}
        />
      )}
      {doc.canvases.length > 1 && (
        <Pager
          page={index}
          pages={doc.canvases.length}
          change={setIndex}
          locale={locale}
        />
      )}
    </>
  );
}

function Pager({
  page,
  pages,
  change,
  locale,
}: {
  page: number;
  pages: number;
  change: (page: number) => void;
  locale: Locale;
}) {
  return (
    <div className="flex items-center justify-center gap-4">
      <button
        type="button"
        className={button}
        disabled={!page}
        onClick={() => change(page - 1)}
      >
        {locale === "cy" ? "Blaenorol" : "Previous"}
      </button>
      <span aria-live="polite">
        {page + 1} / {pages}
      </span>
      <button
        type="button"
        className={button}
        disabled={page + 1 >= pages}
        onClick={() => change(page + 1)}
      >
        {locale === "cy" ? "Nesaf" : "Next"}
      </button>
    </div>
  );
}

type Position = { page: number; query: string };

function Gallery({
  position,
  items,
  locale,
  open,
}: {
  position?: Position;
  items: Resource[];
  locale: Locale;
  open: (url: string, position: Position) => void;
}) {
  const [page, setPage] = useState(position?.page ?? 0);
  const [query, setQuery] = useState(position?.query ?? "");
  const cy = locale === "cy";
  const filtered = items.filter((item) =>
    (item.label || item.url).toLowerCase().includes(query.toLowerCase().trim()),
  );
  const pages = Math.ceil(filtered.length / pageSize);
  const top = useRef<HTMLDivElement>(null);
  return (
    <div className="space-y-6" ref={top}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p aria-live="polite">
          {filtered.length.toLocaleString(locale)}{" "}
          {cy ? "adnoddau IIIF" : "IIIF resources"}
        </p>
        {items.length > pageSize && (
          <label>
            {cy ? "Chwilio" : "Search"}{" "}
            <input
              type="search"
              className="ml-2 rounded border p-2"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
            />
          </label>
        )}
      </div>
      <div className="grid grid-cols-2 items-start gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {filtered.slice(page * pageSize, (page + 1) * pageSize).map((item) => (
          <Card
            key={item.url}
            item={item}
            locale={locale}
            open={() => open(item.url, { page, query })}
          />
        ))}
      </div>
      {pages > 1 && (
        <Pager
          page={page}
          pages={pages}
          locale={locale}
          change={(value) => {
            setPage(value);
            top.current?.scrollIntoView();
          }}
        />
      )}
    </div>
  );
}

export default function RemoteBrowser({
  urls,
  locale,
}: {
  urls: string[];
  locale: Locale;
}) {
  const cy = locale === "cy";
  const roots = urls.flatMap((id) => {
    const url = source(id);
    return url ? [{ url, label: "", collection: false }] : [];
  });
  const [parents, setParents] = useState<
    { url?: string; doc?: Document; position: Position }[]
  >([]);
  const [position, setPosition] = useState<Position>();
  const [url, setUrl] = useState(roots.length === 1 ? roots[0].url : undefined);
  const heading = useRef<HTMLElement>(null);

  const [failed, setFailed] = useState(false);
  const [doc, setDoc] = useState<Document>();

  useEffect(() => {
    if (!url || doc || failed) return;
    const controller = new AbortController();
    loadDocument(url, locale, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setDoc(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [url, locale, failed, doc]);
  function open(next: string, position: Position) {
    setParents([...parents, { url, doc, position }]);
    setPosition(undefined);
    setDoc(undefined);
    setUrl(next);
    heading.current?.focus();
  }
  function back() {
    const parent = parents.at(-1);
    if (!parent) return;
    setParents(parents.slice(0, -1));
    setPosition(parent.position);
    setFailed(false);
    setDoc(parent.doc);
    setUrl(parent.url);
    heading.current?.focus();
  }
  return (
    <section className="space-y-6" data-remote-iiif ref={heading} tabIndex={-1}>
      {parents.length > 0 && (
        <button type="button" className="underline" onClick={back}>
          ← {cy ? "Yn ôl" : "Back"}
        </button>
      )}
      {doc?.title && <h2 className="text-2xl font-semibold">{doc.title}</h2>}
      {doc?.summary && <p>{doc.summary}</p>}
      {url && (
        <div className="flex flex-wrap gap-5">
          <a className="underline" target="_blank" rel="noreferrer" href={url}>
            {cy ? "Agor adnodd IIIF" : "Open IIIF resource"}
          </a>
          <a
            className="underline"
            target="_blank"
            rel="noreferrer"
            href={`https://theseusviewer.org/?iiif-content=${encodeURIComponent(url)}`}
          >
            {cy ? "Agor yn y syllwr" : "Open in viewer"}
          </a>
        </div>
      )}
      {!url ? (
        <Gallery
          position={position}
          items={roots}
          locale={locale}
          open={open}
        />
      ) : failed ? (
        <div role="alert">
          {cy
            ? "Methu llwytho'r adnodd IIIF."
            : "Could not load this IIIF resource."}{" "}
          <button
            type="button"
            className={button}
            onClick={() => {
              setFailed(false);
            }}
          >
            {cy ? "Rhoi cynnig arall arni" : "Try again"}
          </button>
        </div>
      ) : !doc ? (
        <p role="status">{cy ? "Wrthi’n llwytho…" : "Loading IIIF…"}</p>
      ) : doc.collection ? (
        <Gallery
          position={position}
          items={doc.items}
          locale={locale}
          open={open}
        />
      ) : (
        <Manifest doc={doc} locale={locale} />
      )}
    </section>
  );
}
