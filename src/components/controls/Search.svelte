<script lang="ts">
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import { navigateToPage } from "@utils/navigation-utils";
import { onMount } from "svelte";
import Icon from "@/components/common/Icon.svelte";
import type { SearchResult } from "@/global";
import { url as formatUrl, getSearchUrl } from "@/utils/url-utils";

// --- State ---
let keywordDesktop = "";
let keywordMobile = "";
let result: SearchResult[] = [];
let isSearching = false;
let initialized = false;
let activeIndex = -1;
let debounceTimer: ReturnType<typeof setTimeout> | undefined;
let desktopInputEl: HTMLInputElement | null = null;
let mobileInputEl: HTMLInputElement | null = null;

// --- Mocks for Dev Mode ---
const fakeResult: SearchResult[] = [
	{
		url: formatUrl("/"),
		meta: { title: "This Is a Fake Search Result" },
		excerpt:
			"Because Pagefind cannot work in the <mark>dev</mark> environment.",
	},
	{
		url: formatUrl("/"),
		meta: { title: "If You Want to Test the Search" },
		excerpt: "Try running <mark>pnpm build && pnpm preview</mark> instead.",
	},
];

const ensurePagefind = async (): Promise<void> => {
	if (initialized) return;
	if (import.meta.env.DEV) {
		initialized = true;
		return;
	}
	if (window.pagefind) {
		initialized = true;
		return;
	}
	const loader = (
		window as Window & { __ensurePagefindLoaded?: () => Promise<unknown> }
	).__ensurePagefindLoaded;
	if (loader) {
		await loader();
		initialized = true;
	}
};

// --- UI Logic ---
const togglePanel = () => {
	void ensurePagefind();
	const panel = document.getElementById("search-panel");
	if (!panel) return;
	const willOpen = panel.classList.contains("float-panel-closed");
	panel.classList.toggle("float-panel-closed");
	if (willOpen) {
		setTimeout(() => mobileInputEl?.focus(), 60);
	}
};

const setPanelVisibility = (show: boolean, isDesktop: boolean): void => {
	if (typeof document === "undefined") return;
	const panel = document.getElementById("search-panel");
	if (
		!panel ||
		(isDesktop && !keywordDesktop) ||
		(!isDesktop && !keywordMobile)
	)
		return;
	show
		? panel.classList.remove("float-panel-closed")
		: panel.classList.add("float-panel-closed");
};

const closeSearchPanel = (): void => {
	document.getElementById("search-panel")?.classList.add("float-panel-closed");
	keywordDesktop = "";
	keywordMobile = "";
	result = [];
	activeIndex = -1;
};

const handleResultClick = (event: Event, url: string): void => {
	event.preventDefault();
	closeSearchPanel();
	navigateToPage(url);
};

const handleInputKeydown = (event: KeyboardEvent): void => {
	const visibleResults = result.slice(0, 5);
	if (event.key === "Escape") {
		event.preventDefault();
		closeSearchPanel();
		desktopInputEl?.blur();
		mobileInputEl?.blur();
		return;
	}
	if (visibleResults.length === 0) return;

	if (event.key === "ArrowDown") {
		event.preventDefault();
		activeIndex = (activeIndex + 1) % visibleResults.length;
	} else if (event.key === "ArrowUp") {
		event.preventDefault();
		activeIndex =
			activeIndex <= 0 ? visibleResults.length - 1 : activeIndex - 1;
	} else if (event.key === "Enter" && activeIndex >= 0) {
		event.preventDefault();
		const target = visibleResults[activeIndex];
		if (target) {
			closeSearchPanel();
			navigateToPage(target.url);
		}
	}
};

// --- Core Search Logic ---
const search = async (keyword: string, isDesktop: boolean): Promise<void> => {
	if (!keyword.trim()) {
		setPanelVisibility(false, isDesktop);
		result = [];
		activeIndex = -1;
		return;
	}

	await ensurePagefind();
	if (!initialized) return;

	isSearching = true;
	activeIndex = -1;

	clearTimeout(debounceTimer);
	debounceTimer = setTimeout(async () => {
		try {
			let searchResults: SearchResult[] = [];

			if (import.meta.env.PROD && window.pagefind) {
				const response = await window.pagefind.search(keyword);
				searchResults = await Promise.all(
					response.results.map((item) => item.data()),
				);
			} else if (import.meta.env.DEV) {
				searchResults = fakeResult;
			}

			result = searchResults;
			setPanelVisibility(true, isDesktop);
		} catch (error) {
			console.error("Search error:", error);
			result = [];
			setPanelVisibility(false, isDesktop);
		} finally {
			isSearching = false;
		}
	}, 220);
};

// --- Initialization & Global Shortcut (Ctrl/Cmd+K or /) ---
onMount(() => {
	const initializePagefind = () => {
		initialized = true;
		if (keywordDesktop) search(keywordDesktop, true);
		if (keywordMobile) search(keywordMobile, false);
	};

	if (import.meta.env.DEV) {
		initializePagefind();
	} else if (window.pagefind) {
		initializePagefind();
	} else {
		document.addEventListener("pagefindready", initializePagefind, {
			once: true,
		});
		document.addEventListener("pagefindloaderror", initializePagefind, {
			once: true,
		});
	}

	const onGlobalKeydown = (e: KeyboardEvent) => {
		const target = e.target as HTMLElement | null;
		const isTyping =
			target &&
			(target.tagName === "INPUT" ||
				target.tagName === "TEXTAREA" ||
				target.isContentEditable);

		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
			e.preventDefault();
			void ensurePagefind();
			if (window.innerWidth >= 1024 && desktopInputEl) {
				desktopInputEl.focus();
				desktopInputEl.select();
			} else {
				const panel = document.getElementById("search-panel");
				panel?.classList.remove("float-panel-closed");
				setTimeout(() => mobileInputEl?.focus(), 60);
			}
		} else if (!isTyping && e.key === "/") {
			e.preventDefault();
			void ensurePagefind();
			if (window.innerWidth >= 1024 && desktopInputEl) {
				desktopInputEl.focus();
			} else {
				const panel = document.getElementById("search-panel");
				panel?.classList.remove("float-panel-closed");
				setTimeout(() => mobileInputEl?.focus(), 60);
			}
		}
	};

	window.addEventListener("keydown", onGlobalKeydown);
	return () => {
		window.removeEventListener("keydown", onGlobalKeydown);
		clearTimeout(debounceTimer);
	};
});

// --- Reactive Statements (client-only) ---
$: if (typeof window !== "undefined" && (keywordDesktop || keywordDesktop === "")) {
	void search(keywordDesktop, true);
}
$: if (typeof window !== "undefined" && (keywordMobile || keywordMobile === "")) {
	void search(keywordMobile, false);
}
$: activeKeyword = (keywordDesktop || keywordMobile).trim();
</script>

<!-- search bar for desktop view -->
<div id="search-bar" class="hidden lg:flex relative transition-all items-center h-11 mr-2 rounded-lg
      bg-black/4 hover:bg-black/6 focus-within:bg-black/6
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
">
    <Icon icon="material-symbols:search"
          class="absolute text-[1.25rem] pointer-events-none ml-3 transition my-auto text-black/30 dark:text-white/30"></Icon>
    <input
           bind:this={desktopInputEl}
           type="search"
           aria-label={i18n(I18nKey.search)}
           placeholder="{i18n(I18nKey.search)}"
           bind:value={keywordDesktop}
           on:focus={() => { void ensurePagefind(); void search(keywordDesktop, true); }}
           on:keydown={handleInputKeydown}
           class="transition-all pl-10 pr-12 text-sm bg-transparent outline-0
         h-full w-44 active:w-64 focus:w-64 text-black/75 dark:text-white/75"
    >
    {#if !keywordDesktop}
      <kbd class="pointer-events-none absolute right-2.5 hidden xl:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono rounded border border-black/10 dark:border-white/15 text-black/35 dark:text-white/35">
        Ctrl K
      </kbd>
    {/if}
</div>

<!-- toggle btn for phone/tablet view -->
<button on:click={togglePanel} aria-label={i18n(I18nKey.search)} id="search-switch"
        class="btn-plain scale-animation lg:hidden! rounded-lg w-11 h-11 active:scale-90">
    <Icon icon="material-symbols:search" class="text-[1.25rem]"></Icon>
</button>

<!-- search panel -->
<div id="search-panel" class="float-panel float-panel-closed search-panel absolute md:w-120
top-20 left-4 md:left-[unset] right-4 shadow-2xl rounded-2xl p-2" role="region" aria-label={i18n(I18nKey.search)}>

    <!-- search bar inside panel for phone/tablet -->
    <div id="search-bar-inside" class="flex relative lg:hidden transition-all items-center h-11 rounded-xl
      bg-black/4 hover:bg-black/6 focus-within:bg-black/6
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
  ">
        <Icon icon="material-symbols:search"
              class="absolute text-[1.25rem] pointer-events-none ml-3 transition my-auto text-black/30 dark:text-white/30"></Icon>
        <input
               bind:this={mobileInputEl}
               type="search"
               aria-label={i18n(I18nKey.search)}
               placeholder={i18n(I18nKey.search)}
               bind:value={keywordMobile}
               on:focus={() => { void ensurePagefind(); }}
               on:keydown={handleInputKeydown}
               class="pl-10 pr-3 absolute inset-0 text-sm bg-transparent outline-0
               w-full text-black/75 dark:text-white/75"
        >
    </div>

    <!-- search results -->
    {#if isSearching}
        <div class="transition first-of-type:mt-2 lg:first-of-type:mt-0 block rounded-xl text-base px-3 py-2 text-50">
            {i18n(I18nKey.searchLoading)}
        </div>
    {:else if !activeKeyword}
        <div class="transition first-of-type:mt-2 lg:first-of-type:mt-0 block rounded-xl text-sm px-3 py-2 text-50">
            {i18n(I18nKey.searchTypeSomething)}
        </div>
    {:else if result.length > 0}
        {#each result.slice(0, 5) as item, idx}
            <a href={item.url}
               on:click={(e) => handleResultClick(e, item.url)}
               class:bg-(--btn-plain-bg-hover)={idx === activeIndex}
               class="transition first-of-type:mt-2 lg:first-of-type:mt-0 group block
           rounded-xl text-lg px-3 py-2 hover:bg-(--btn-plain-bg-hover) active:bg-(--btn-plain-bg-active)">
                <div class="transition text-90 inline-flex font-bold group-hover:text-(--primary)">
                    {@html item.meta.title}
                    <Icon icon="fa7-solid:chevron-right"
                          class="transition text-[0.75rem] translate-x-1 my-auto text-(--primary)"></Icon>
                </div>
                {#if item.excerpt.includes('<mark>')}
                    <div class="transition text-sm text-50" style="display: flex; align-items: flex-start; margin-top: 0.1rem">
                        <div>
                            {@html item.excerpt}
                        </div>
                    </div>
                {/if}

                {#if item.content && item.content.includes('<mark>')}
                    <div class="transition text-sm text-30" style="display: flex; align-items: flex-start; margin-top: 0.1rem">
                        <span style="display: inline-block; background-color: var(--btn-plain-bg-active); color: var(--primary); padding: 0.1em 0.4em; border-radius: 5px; font-size: 0.75em; font-weight: 600; margin-right: 0.5em; shrink: 0;">
                            {i18n(I18nKey.searchContent)}
                        </span>
                        <div>
                            {@html item.content}
                        </div>
                    </div>
                {/if}
            </a>
        {/each}
        {#if result.length > 5}
            <a href={getSearchUrl(activeKeyword)}
               on:click={(e) => handleResultClick(e, getSearchUrl(activeKeyword))}
               class="transition first-of-type:mt-2 lg:first-of-type:mt-0 group block rounded-xl text-lg px-3 py-2 hover:bg-(--btn-plain-bg-hover) active:bg-(--btn-plain-bg-active) text-(--primary) font-bold text-center">
                <span class="inline-flex items-center">
                    {i18n(I18nKey.searchViewMore).replace('{count}', (result.length - 5).toString())}
                    <Icon icon="fa7-solid:arrow-right" class="transition text-[0.75rem] ml-1"></Icon>
                </span>
            </a>
        {/if}
    {:else}
        <div class="transition first-of-type:mt-2 lg:first-of-type:mt-0 block rounded-xl text-base px-3 py-2 text-50">
            {i18n(I18nKey.searchNoResults)}
        </div>
    {/if}
</div>

<style>
    input:focus {
        outline: 0;
    }

    .search-panel {
        max-height: calc(100vh - 100px);
        overflow-y: auto;
    }
</style>
