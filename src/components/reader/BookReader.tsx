"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  lineIndexOf,
  StructureBook,
  type BodyNode,
  type BookIndex,
  type Part,
  type WritingMode,
} from "@yanqirenshi/frasoga";
import "@yanqirenshi/frasoga/style.css";
import { hrefForBook, ReaderLink, SECTION_EVENT } from "./links";
import styles from "./reader.module.css";

const STORAGE_KEY = "bokasafn:writing";

// 文字の向きはブラウザ (localStorage) に記憶し、開いているすべての本文で共有する
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readWriting(): WritingMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === "vertical"
      ? "vertical"
      : "horizontal";
  } catch {
    return "horizontal";
  }
}

function saveWriting(w: WritingMode) {
  try {
    localStorage.setItem(STORAGE_KEY, w);
  } catch {}
  listeners.forEach((l) => l());
}

/** 図の画像の URL。src は本のフォルダからの相対パスで、figures/ の下だけを出す */
function figureUrl(slug: string, src: string): string {
  const prefix = "figures/";
  if (!src.startsWith(prefix)) return "";
  const rest = src
    .slice(prefix.length)
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return `/books/${slug}/figures/${rest}`;
}

/** ページの中のセクションと、その見出しの位置（何番目の文か）。位置の順に並べる */
function sectionLines(part: Part): { id: string; line: number }[] {
  const ids: string[] = [];
  const walk = (nodes: BodyNode[]) => {
    for (const node of nodes) {
      if (node.type !== "section") continue;
      ids.push(node.id);
      walk(node.children);
    }
  };
  walk(part.body);
  return ids
    .map((id) => ({ id, line: lineIndexOf(part, id) }))
    .filter((s) => s.line >= 0)
    .sort((a, b) => a.line - b.line);
}

/**
 * 本文の画面。画面いっぱいに、Frasoga の目次と本文を並べる。
 * 上の帯に、本棚への戻り、書名、横書き・縦書きの切り替えを置く。
 * 最後の文の次は次のページへ、最初の文の前は前のページへ移る。
 */
export function BookReader({
  slug,
  title,
  index,
  part,
  prevHref,
  nextHref,
}: {
  slug: string;
  title: string;
  index: BookIndex;
  part: Part;
  prevHref?: string;
  nextHref?: string;
}) {
  const router = useRouter();
  const writing = useSyncExternalStore(
    subscribe,
    readWriting,
    () => "horizontal" as WritingMode,
  );
  // 強調中の文の位置。#セクションID で開いたときは、そのセクションの見出しに合わせる
  const [current, setCurrent] = useState(0);
  // 狭い画面で、目次を出しているか（広い画面では、目次はいつも出ている）
  const [tocOpen, setTocOpen] = useState(false);

  useEffect(() => {
    const toSection = (id: string | null) =>
      setCurrent(id ? Math.max(lineIndexOf(part, id), 0) : 0);
    const fromHash = () =>
      toSection(decodeURIComponent(location.hash.slice(1)) || null);
    const fromEvent = (event: Event) =>
      toSection((event as CustomEvent<string | null>).detail);

    // 開いた直後は、URL の #セクションID に合わせる（無ければ先頭のまま）
    // requestAnimationFrame は、タブが隠れていると動かないので、タイマーで行う
    const timer = location.hash ? window.setTimeout(fromHash, 0) : 0;
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("popstate", fromHash);
    window.addEventListener(SECTION_EVENT, fromEvent);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("popstate", fromHash);
      window.removeEventListener(SECTION_EVENT, fromEvent);
    };
  }, [part]);

  // 目次の現在地は、読んでいる文のあるセクションに合わせる
  const sections = useMemo(() => sectionLines(part), [part]);
  const sectionId = sections.findLast((s) => s.line <= current)?.id;

  return (
    <div className={styles.screen}>
      <header className={styles.strip}>
        <Link href="/" className={styles.back}>
          ← 本棚
        </Link>
        <h1 className={styles.title}>
          <Link href={`/books/${slug}`}>{title}</Link>
        </h1>
        <button
          type="button"
          className={styles.tocButton}
          aria-expanded={tocOpen}
          onClick={() => setTocOpen((open) => !open)}
        >
          目次
        </button>
        <div className={styles.switch} role="group" aria-label="文字の向き">
          <button
            type="button"
            aria-pressed={writing === "horizontal"}
            onClick={() => saveWriting("horizontal")}
          >
            横書き
          </button>
          <button
            type="button"
            aria-pressed={writing === "vertical"}
            onClick={() => saveWriting("vertical")}
          >
            縦書き
          </button>
        </div>
      </header>
      {/* 狭い画面では、目次と本文のどちらかを、幅いっぱいに出す。目次の項目を押したら、本文に戻す */}
      <div className={styles.book}>
        <div
          className={`${styles.frasoga} ${styles.slide}`}
          data-toc={tocOpen ? "open" : "closed"}
          onClick={(event) => {
            if (tocOpen && (event.target as Element).closest("a"))
              setTocOpen(false);
          }}
        >
          <StructureBook
            index={index}
            part={part}
            file={part.file}
            sectionId={sectionId}
            tocEntries="sections"
            writingMode={writing}
            current={current}
            onCurrentChange={setCurrent}
            figureSrc={(src) => figureUrl(slug, src)}
            hrefFor={hrefForBook(slug)}
            linkComponent={ReaderLink}
            onPastEnd={() => nextHref && router.push(nextHref)}
            onPastStart={() => prevHref && router.push(prevHref)}
            labels={{ toc: "目次", front: "冒頭" }}
          />
        </div>
      </div>
    </div>
  );
}
