import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookReader } from "@/components/reader/BookReader";
import { getBook, getContents, getPage, getReaderIndex } from "@/lib/books";
import { toReaderPart } from "@/lib/reader";

type Props = PageProps<"/books/[slug]/[sectionId]">;

// 本文の 1 ページは、本のフォルダの分けたファイル 1 つ。
// sectionId は、そのファイルの先頭のセクションの ID（s3 など。最初の見出しより前の本文は front）。
async function load(params: Props["params"]) {
  const { slug, sectionId } = await params;
  const book = await getBook(slug);
  if (!book) return undefined;
  const pageId = decodeURIComponent(sectionId);
  const [contents, index, part] = await Promise.all([
    getContents(book),
    getReaderIndex(book),
    getPage(book, pageId),
  ]);
  if (!contents || !index || !part) return undefined;
  const entry = contents.toc.find((e) => e.isPage && e.pageId === pageId);
  return { book, contents, index, part, pageId, title: entry?.title ?? pageId };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  return { title: found && `${found.title} — ${found.book.title}` };
}

export default async function SectionPage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  const { book, contents, index, part, pageId } = found;

  const hrefOfPage = (id: string) => `/books/${book.slug}/${encodeURIComponent(id)}`;
  const at = contents.pageIds.indexOf(pageId);
  const prev = at > 0 ? contents.pageIds[at - 1] : undefined;
  const next = at >= 0 ? contents.pageIds[at + 1] : undefined;

  // 画面は、目次と本文を並べた 1 枚。前後のページへは、目次か、端の文での ←→ で移る
  return (
    <BookReader
      slug={book.slug}
      title={book.title}
      index={index}
      part={toReaderPart(part)}
      prevHref={prev && hrefOfPage(prev)}
      nextHref={next && hrefOfPage(next)}
    />
  );
}
