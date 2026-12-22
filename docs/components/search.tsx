"use client";
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  type SharedProps,
} from "fumadocs-ui/components/dialog/search";
import { useDocsSearch } from "fumadocs-core/search/client";
import { create } from "@orama/orama";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { memo, useRef, useState, type RefObject } from "react";
import type { SortedResult } from "fumadocs-core/search";

const initialResultCount = 24;

// Broad prefixes can match hundreds of highlighted snippets. Only render the
// first few screens while typing, and keep the full list available on demand.
const SearchResults = memo(function SearchResults({
  items,
  input,
}: {
  items: SortedResult[] | null;
  input: RefObject<HTMLInputElement | null>;
}) {
  const [expanded, setExpanded] = useState<SortedResult[] | null>(null);
  const truncated =
    items && items !== expanded && items.length > initialResultCount;
  return (
    <>
      <SearchDialogList
        items={truncated ? items.slice(0, initialResultCount) : items}
      />
      {truncated && (
        <button
          type="button"
          className="text-fd-muted-foreground hover:bg-fd-accent w-full cursor-pointer py-2 text-sm"
          onKeyDown={(event) => {
            // The dialog also handles Enter to navigate to the active result.
            if (event.key === "Enter") {
              event.stopPropagation();
            }
          }}
          onClick={() => {
            input.current?.focus();
            setExpanded(items);
          }}
        >
          Show all {items.length} results
        </button>
      )}
    </>
  );
});

function initOrama() {
  return create({
    schema: { _: "string" },
    // https://docs.orama.com/docs/orama-js/supported-languages
    language: "english",
  });
}

export default function DefaultSearchDialog(props: SharedProps) {
  const input = useRef<HTMLInputElement>(null);
  const { locale } = useI18n();
  // Start loading the static client and its shared index when the dialog opens.
  // Keep the empty query's results separate so they never flash while typing.
  useDocsSearch({ type: "static", initOrama, locale, allowEmpty: props.open });
  const { search, setSearch, query } = useDocsSearch({
    type: "static",
    initOrama,
    locale,
    delayMs: 50,
  });

  return (
    <SearchDialog
      search={search}
      onSearchChange={setSearch}
      isLoading={query.isLoading}
      {...props}
    >
      {/* Blurring a playing video forces a full-screen filter on every frame. */}
      <SearchDialogOverlay className="backdrop-filter-none" />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput ref={input} />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchResults
          input={input}
          items={query.data === "empty" ? null : (query.data ?? null)}
        />
      </SearchDialogContent>
    </SearchDialog>
  );
}
