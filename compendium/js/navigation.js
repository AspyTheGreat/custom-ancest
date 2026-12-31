"use strict";

class NavBar {
	static _DROP_TIME = 250;
	static _MIN_MOVE_PX = 3;
	static _CAT_RULES = "Rules";
	static _CAT_BOOKS = "Books";
	static _CAT_PLAYER = "Player";
	static _CAT_DUNGEON_MASTER = "Dungeon Master";
	static _CAT_ADVENTURES = "Adventures";
	static _CAT_REFERENCES = "References";
	static _CAT_UTILITIES = "Utilities";
	static _CAT_SETTINGS = "Settings";
	static _CAT_CACHE = "Preload Data";
	static _PAGE_THEME_STORAGE_KEY = "nat1-compendium-page-theme";
	static _WIDE_STORAGE_KEY = "StyleSwitcher_style-wide";
	static _WIDE_CLASS = "style-switch__wide";
	static _ROLLBOX_STORAGE_KEY = "StyleSwitcher_style-rollbox";
	static _PAGE_THEMES = [
		{name: "Dark navy", color: "#1B232E"},
		{name: "Dark Poison", color: "#182724"},
		{name: "Oxblood", color: "#281517"},
		{name: "Obsidian", color: "#191A1B"},
		{name: "Dark Slate", color: "#1A2527"},
		{name: "Nat1 After Dark", color: "#301235"},
	];

	static _CACHE_SIZE_MB = 1024 ** 2;
	static _CACHE_SIZE_GB = 1024 ** 3;
	static _CACHE_SIZE_ADVENTURES_BYTES = 50 * this._CACHE_SIZE_MB;
	static _CACHE_SIZE_BOOK_IMAGES_BYTES = this._CACHE_SIZE_GB;
	static _CACHE_SIZE_ADVENTURE_IMAGES_BYTES = 2 * this._CACHE_SIZE_GB;
	static _CACHE_SIZE_ALL_IMAGES_BYTES = 4 * this._CACHE_SIZE_GB;
	static _CACHE_SIZE_ALL_BYTES = 5 * this._CACHE_SIZE_GB;

	static _navbar = null;

	static _tree = {};

	static _timerId = 1;
	static _timersOpen = {};
	static _timersClose = {};
	static _timerMousePos = {};
	static _cachedInstallEvent = null;

	static init () {
		this._initInstallPrompt();
		// render the visible elements ASAP
		window.addEventListener("DOMContentLoaded", () => { try { NavBar._onDomContentLoaded(); } catch (e) {} });
		window.addEventListener("load", () => { try { NavBar._onLoad(); } catch (e) {} });
	}

	static _onDomContentLoaded () {
		NavBar._initElements();
		NavBar.highlightCurrentPage();
	}

	static _onLoad () {
		NavBar._dropdowns = [...NavBar._navbar.querySelectorAll(`li.dropdown--navbar`)];
		document.addEventListener("click", () => NavBar._closeAllDropdowns());

		NavBar._clearAllTimers();


	}

	static _initInstallPrompt () {
		NavBar._cachedInstallEvent = null;
		window.addEventListener("beforeinstallprompt", e => NavBar._cachedInstallEvent = e);
	}

	static _initElements () {
		NavBar._navbar = document.getElementById("navbar");
		NavBar._tree = new NavBar.Node({
			body: NavBar._navbar,
		});

		// create mobile "Menu" button
		const btnShowHide = document.createElement("button");
		btnShowHide.className = "ve-btn ve-btn-default page__btn-toggle-nav";
		btnShowHide.innerHTML = "Menu";
		btnShowHide.onclick = () => {
			btnShowHide.classList.toggle("ve-active");
			veEm(`.page__nav-hidden-mobile`).forEach(ele => ele.vee.toggleClass("ve-block", btnShowHide.classList.contains("ve-active")));
		};
		document.getElementById("navigation").prepend(btnShowHide);

		this._addElement_li({page: "../index.html", aText: "\u2190 Nat 1 Archive"});
		this._addElement_li({page: "index.html", aText: "\u2190 Compendium"});
		const pageTitle = document.getElementById("page__title")?.textContent.trim()
			|| document.title.split(" - ")[0].trim();
		const elePageTitle = document.createElement("li");
		elePageTitle.className = "page__nav-title";
		elePageTitle.textContent = pageTitle;
		this._navbar.appendChild(elePageTitle);
		this._addElement_li({page: "managebrew.html", aText: "Homebrew Manager"});

		// ---- Rules ----
		this._addElement_dropdown({category: NavBar._CAT_RULES});
		this._addElement_li({keyPath: [NavBar._CAT_RULES], page: "variantrules.html", aText: "Rules Glossary"});
		this._addElement_li({keyPath: [NavBar._CAT_RULES], page: "tables.html", aText: "Tables"});

		// ---- Player ----
		this._addElement_dropdown({category: NavBar._CAT_PLAYER});
		this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "classes.html", aText: "Classes"});
		// Species gets a sideways (horizontal) submenu; Species itself still links to races.html
		this._addElement_dropdown({keyPath: [NavBar._CAT_PLAYER], category: "Species", isSide: true, page: "races.html"});
		this._addElement_li({keyPath: [NavBar._CAT_PLAYER, "Species"], page: "custom_ancest.html", aText: "Custom Ancestry", isSide: true});
		this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "backgrounds.html", aText: "Backgrounds"});
		this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "feats.html", aText: "Feats"});
		this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "optionalfeatures.html", aText: "Other Options & Features"});

		// ---- References ----
		this._addElement_dropdown({category: NavBar._CAT_REFERENCES});
		this._addElement_li({keyPath: [NavBar._CAT_REFERENCES], page: "actions.html", aText: "Actions"});
		this._addElement_li({keyPath: [NavBar._CAT_REFERENCES], page: "bestiary.html", aText: "Bestiary"});
		this._addElement_li({keyPath: [NavBar._CAT_REFERENCES], page: "conditionsdiseases.html", aText: "Conditions & Diseases"});
		this._addElement_li({keyPath: [NavBar._CAT_REFERENCES], page: "items.html", aText: "Items"});
		this._addElement_li({keyPath: [NavBar._CAT_REFERENCES], page: "languages.html", aText: "Languages"});
		this._addElement_li({keyPath: [NavBar._CAT_REFERENCES], page: "spells.html", aText: "Spells"});

		this._addOptionsMenu();
		this._alignPageTitle();
		window.addEventListener("resize", () => requestAnimationFrame(NavBar._alignPageTitle));
	}

	static _addOptionsMenu () {
		const item = document.createElement("li");
		item.className = "dropdown dropdown--navbar navbar-options page__nav-hidden-mobile";
		item.setAttribute("role", "presentation");

		const toggle = document.createElement("a");
		toggle.className = "ve-dropdown-toggle";
		toggle.href = "#";
		toggle.setAttribute("role", "button");
		toggle.setAttribute("aria-haspopup", "true");
		toggle.setAttribute("aria-expanded", "false");
		toggle.innerHTML = `Options <span class="ve-caret"></span>`;

		const menu = document.createElement("ul");
		menu.className = "ve-dropdown-menu ve-dropdown-menu--top navbar-options-menu";
		menu.setAttribute("role", "menu");
		menu.onclick = function (event) { event.stopPropagation(); };

		const createRow = (labelText, control, labelFor) => {
			const row = document.createElement("li");
			row.className = "navbar-options__row";
			row.setAttribute("role", "none");

			const label = document.createElement("label");
			label.className = "navbar-options__label";
			if (labelFor) label.htmlFor = labelFor;
			label.textContent = labelText;

			row.append(label, control);
			return row;
		};

		// region Theme
		const themeLabel = "Theme";
		const themeSelect = document.createElement("select");
		themeSelect.id = "compendium-theme-picker";
		themeSelect.className = "navbar-options__select";
		for (const theme of this._PAGE_THEMES) {
			const option = document.createElement("option");
			option.value = theme.color;
			option.textContent = theme.name;
			themeSelect.appendChild(option);
		}

		let savedColor = null;
		try {
			savedColor = window.localStorage.getItem(this._PAGE_THEME_STORAGE_KEY);
		} catch (error) {
			console.error("Could not read the saved compendium theme.", error);
		}

		const selectedTheme = this._PAGE_THEMES.find(theme => theme.color === savedColor) || this._PAGE_THEMES[0];
		if (savedColor && selectedTheme.color !== savedColor) {
			console.warn("Ignoring an unrecognized saved compendium theme.", savedColor);
		}

		document.documentElement.classList.add("compendium-content-page");
		document.documentElement.style.setProperty("--compendium-page-bg", selectedTheme.color);
		themeSelect.value = selectedTheme.color;
		themeSelect.addEventListener("change", () => {
			const theme = this._PAGE_THEMES.find(option => option.color === themeSelect.value);
			if (!theme) {
				console.error("Ignoring an unrecognized compendium theme selection.", themeSelect.value);
				return;
			}

			document.documentElement.style.setProperty("--compendium-page-bg", theme.color);
			try {
				window.localStorage.setItem(this._PAGE_THEME_STORAGE_KEY, theme.color);
			} catch (error) {
				console.error("Could not save the compendium theme preference.", error);
			}
		});
		// endregion

		// region Dice roller position
		const rollboxSelect = document.createElement("select");
		rollboxSelect.id = "compendium-rollbox-picker";
		rollboxSelect.className = "navbar-options__select";
		[["right", "Right"], ["left", "Left"]].forEach(([value, text]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = text;
			rollboxSelect.appendChild(option);
		});

		const getRollboxPosition = () => {
			try {
				const current = window.styleSwitcher?._styleRollbox;
				if (current === "left" || current === "right") return current;
			} catch (error) { /* fall through to storage */ }
			try {
				return window.localStorage.getItem(NavBar._ROLLBOX_STORAGE_KEY) === "left" ? "left" : "right";
			} catch (error) {
				return "right";
			}
		};

		rollboxSelect.value = getRollboxPosition();
		rollboxSelect.addEventListener("change", () => {
			const value = rollboxSelect.value === "left" ? "left" : "right";
			try {
				if (window.styleSwitcher && typeof window.styleSwitcher._setActiveStyleRollbox === "function") {
					window.styleSwitcher._setActiveStyleRollbox(value);
					return;
				}
			} catch (error) {
				console.error("Could not apply the dice roller position.", error);
			}

			document.documentElement.classList.remove(
				"ve-rollbox-mode--default",
				"ve-rollbox-mode--right",
				"ve-rollbox-mode--left",
			);
			document.documentElement.classList.add(value === "left" ? "ve-rollbox-mode--left" : "ve-rollbox-mode--right");
			try {
				window.localStorage.setItem(NavBar._ROLLBOX_STORAGE_KEY, value);
			} catch (error) {
				console.error("Could not save the dice roller position.", error);
			}
		});
		// endregion

		// region Wide mode
		const wideModeToggle = document.createElement("input");
		wideModeToggle.id = "compendium-wide-mode-toggle";
		wideModeToggle.type = "checkbox";
		wideModeToggle.className = "navbar-options__checkbox";
		wideModeToggle.title = "Experimental; expands containers to the full page width.";

		const getWideMode = () => {
			try {
				if (window.styleSwitcher && typeof window.styleSwitcher.getIsWideMode === "function") {
					return window.styleSwitcher.getIsWideMode();
				}
			} catch (error) {
				console.error("Could not read the wide mode preference.", error);
			}
			return document.documentElement.classList.contains(NavBar._WIDE_CLASS);
		};

		const setWideMode = isOn => {
			try {
				if (window.styleSwitcher && typeof window.styleSwitcher._setActiveWide === "function") {
					window.styleSwitcher._setActiveWide(!!isOn);
					return;
				}
			} catch (error) {
				console.error("Could not apply the wide mode preference.", error);
			}
			document.documentElement.classList.toggle(NavBar._WIDE_CLASS, !!isOn);
			try {
				window.localStorage.setItem(NavBar._WIDE_STORAGE_KEY, isOn ? "true" : "false");
			} catch (error) {
				console.error("Could not save the wide mode preference.", error);
			}
		};

		wideModeToggle.checked = getWideMode();
		wideModeToggle.addEventListener("change", () => setWideMode(wideModeToggle.checked));
		// endregion

		menu.append(
			createRow(themeLabel, themeSelect, themeSelect.id),
			createRow("Dice Roller", rollboxSelect, rollboxSelect.id),
			createRow("Wide Mode", wideModeToggle, wideModeToggle.id),
		);

		toggle.onclick = function (event) {
			NavBar._handleDropdownClick(this, event, false);
			if (NavBar._isDropdownOpen(this)) {
				rollboxSelect.value = getRollboxPosition();
				wideModeToggle.checked = getWideMode();
			}
		};

		item.append(toggle, menu);
		this._navbar.appendChild(item);
	}

	static _alignPageTitle () {
		const pageTitle = document.querySelector("#navbar .page__nav-title");
		const content = document.getElementById("classtable")
			|| document.getElementById("listcontainer")
			|| document.getElementById("manager");
		if (!pageTitle || !content) return;

		pageTitle.style.marginLeft = "0";
		if (window.innerWidth < 992) return;

		const offset = Math.max(0, content.getBoundingClientRect().left - pageTitle.getBoundingClientRect().left - window.innerWidth * 0.25);
		pageTitle.style.marginLeft = `${offset}px`;
	}

	/**
	 * Adventure/book elements are added as a second, asynchronous, step, as they require loading of:
	 * - An index JSON file.
	 * - The user's Blocklist.
	 */
	static async _initAdventureBookElements () {
		return; // Books/Adventures trimmed
		}

	/**
	 * Adds a new item to the navigation bar. Can be used either in root, or in a different UL.
	 * @param {?Array<string>} keyPath - Element path to append this link to.
	 * @param page - Where does this link to.
	 * @param aText - What text does this link have.
	 * @param [isSide] - True if this item is part of a side menu.
	 * @param [aHash] - Optional hash to be appended to the base href
	 * @param [isExternal] - If the item is an external link.
	 * @param [isExternalMark] - If an "external link" icon should be shown.
	 * @param [date] - A date to prefix the list item with.
	 * @param [title] - Title for this nav item.
	 * @param [isAddDateSpacer] - True if this item has no date, but is in a list of items with dates.
	 * @param [source] - A source associated with this item, which should be displayed as a colored marker.
	 * @param [isInAccordion] - True if this item is inside an accordion.
	 *        FIXME(Future) this is a bodge; refactor the navbar CSS to avoid using Bootstrap.
	 */
	static _addElement_li (
		{
			keyPath = null,
			page,
			aText,
			isSide,
			aHash,
			isExternal,
			isExternalMark,
			date,
			title,
			isAddDateSpacer,
			source,
			isInAccordion,
		},
	) {
		const parentNode = this._tree.getNode({keyPath});

		const hashPart = aHash ? `#${aHash}`.toLowerCase() : "";
		const href = `${page}${hashPart}`;

		const li = document.createElement("li");
		li.setAttribute("role", "presentation");
		li.setAttribute("data-page", href);
		if (keyPath == null) {
			li.classList.add("page__nav-hidden-mobile");
			li.classList.add("page__btn-nav-root");
		}
		if (isSide) {
			li.onmouseenter = function () { NavBar._handleSideItemMouseEnter(this); };
		} else {
			li.onmouseenter = function () { NavBar._handleItemMouseEnter(this); };
			li.onclick = function () { NavBar._dropdowns.forEach(ele => NavBar._closeDropdownElement(ele)); };
		}
		if (title) li.setAttribute("title", title);

		const a = document.createElement("a");
		a.href = href;
		a.innerHTML = `${this._addElement_getDatePrefix({date: date, isAddDateSpacer: isAddDateSpacer})}${this._addElement_getSourcePrefix({source: source})}${aText}${this._addElement_getSourceSuffix({source: source})}`;
		a.classList.add("nav__link");
		if (isInAccordion) a.classList.add(`nav2-accord__lnk-item`, `ve-inline-block`, `ve-w-100`);

		if (isExternal) {
			a.setAttribute("target", "_blank");
			a.setAttribute("rel", "noopener noreferrer");
		}
		if (isExternalMark) {
			a.classList.add("ve-inline-split-v-center");
			a.classList.add("ve-w-100");
			a.innerHTML = `<span>${aText}</span><span class="glyphicon glyphicon-new-window"></span>`;
		}

		li.appendChild(a);
		parentNode.getBodyElement().appendChild(li);

		parentNode.addNode({
			key: href,
			isLeaf: true,
			node: new NavBar.NodeLink({
				parent: parentNode,
				head: li,
				isInAccordion: isInAccordion,
				lnk: a,
			}),
		});
	}

	static _addElement_accordion (
		{
			keyPath,
			category,
			date = null,
			isAddDateSpacer = false,
			source = null,
		} = {},
	) {
		const parentNode = this._tree.getNode({keyPath});

		const li = document.createElement("li");
		li.className = "nav2-accord__wrp";
		li.onmouseenter = function () { NavBar._handleItemMouseEnter(this); };

		// region Header button
		const wrpHead = document.createElement("div");
		wrpHead.className = "nav2-accord__head ve-split-v-center ve-clickable";
		wrpHead.onclick = evt => {
			evt.stopPropagation();
			evt.preventDefault();
			node.isExpanded = !node.isExpanded;
		};

		const dispText = document.createElement("div");
		dispText.innerHTML = `${this._addElement_getDatePrefix({date, isAddDateSpacer})}${this._addElement_getSourcePrefix({source})}${category}`;

		const dispToggle = document.createElement("div");
		dispToggle.textContent = NavBar.NodeAccordion.getDispToggleDisplayHtml(false);

		wrpHead.appendChild(dispText);
		wrpHead.appendChild(dispToggle);
		// endregion

		// region Body list
		const wrpBody = document.createElement("div");
		wrpBody.className = `nav2-accord__body ve-hidden`;
		wrpBody.onclick = function (event) { event.stopPropagation(); };
		// endregion

		li.appendChild(wrpHead);
		li.appendChild(wrpBody);
		parentNode.getBodyElement().appendChild(li);

		const node = new NavBar.NodeAccordion({
			parent: parentNode,
			head: wrpHead,
			body: wrpBody,
			dispToggle,
		});

		parentNode.addNode({
			key: category,
			node,
		});
	}

	static _addElement_getDatePrefix ({date, isAddDateSpacer}) { return `${(date != null || isAddDateSpacer) ? `<div class="ve-small ve-mr-2 page__nav-date ve-inline-block ve-text-right ve-inline-block" aria-hidden="true">${date || ""}</div>` : ""}`; }
	static _addElement_getSourcePrefix ({source}) { return `${source != null ? `<div class="nav2-list__disp-source ${Parser.sourceJsonToSourceClassname(source)}"></div>` : ""}`; }

	static _addElement_getSourceSuffix ({source}) {
		if (source == null) return "";
		return Parser.sourceJsonToMarkerHtml(source, {isAddBrackets: true, additionalStyles: "ve-ml-1 nav2-list__disp-legacy-marker"});
	}

	static _addElement_divider ({keyPath}) {
		const parentNode = this._tree.getNode({keyPath});

		const li = document.createElement("li");
		li.setAttribute("role", "presentation");
		li.className = "ve-dropdown-divider";

		parentNode.getBodyElement().appendChild(li);
	}

	static _addElement_label ({keyPath, html, date = null, isAddDateSpacer = false} = {}) {
		const parentNode = this._tree.getNode({keyPath});

		const li = document.createElement("li");
		li.setAttribute("role", "presentation");
		li.className = "ve-italic ve-muted ve-small nav2-list__label";
		li.innerHTML = `${this._addElement_getDatePrefix({date, isAddDateSpacer})}${html}`;

		parentNode.getBodyElement().appendChild(li);
	}

	/**
	 * Adds a new dropdown starting list to the navigation bar
	 * @param {?Array<string>} keyPath - Element path to append this link to.
	 * @param {string} category - Element category to create.
	 * @param {boolean} [isSide=false] - If this is a sideways dropdown.
	 * @param {string} [page=null] - The page this dropdown is associated with.
	 */
	static _addElement_dropdown ({keyPath = null, category, isSide = false, page = null} = {}) {
		const parentNode = this._tree.getNode({keyPath});

		const li = document.createElement("li");
		li.setAttribute("role", "presentation");
		li.className = `dropdown dropdown--navbar page__nav-hidden-mobile ${isSide ? "" : "page__btn-nav-root"}`;
		if (isSide) {
			li.onmouseenter = function () { NavBar._handleSideItemMouseEnter(this); };
		} else {
			li.onmouseenter = function () { NavBar._handleItemMouseEnter(this); };
		}

		const a = document.createElement("a");
		a.className = "ve-dropdown-toggle";
		a.href = page || "#";
		a.setAttribute("role", "button");
		a.setAttribute("aria-haspopup", "true");
		a.onclick = function (event) { NavBar._handleDropdownClick(this, event, isSide); };
		if (isSide) {
			a.onmouseenter = function () { NavBar._handleSideDropdownMouseEnter(this); };
			a.onmouseleave = function () { NavBar._handleSideDropdownMouseLeave(this); };
			a
				.addEventListener("keydown", evt => {
					if (evt.key !== "Enter") return;

					if (NavBar._isDropdownOpen(a)) NavBar._closeDropdown(a);
					else NavBar._openDropdown(a);
				});

			a.setAttribute("aria-haspopup", "true");
		}
		a.innerHTML = `${category} <span class="ve-caret ${isSide ? "ve-caret--right" : ""}"></span>`;

		const ul = document.createElement("ul");
		ul.setAttribute("role", "menu");
		ul.className = `ve-dropdown-menu ${isSide ? "ve-dropdown-menu--side" : "ve-dropdown-menu--top"}`;
		ul.onclick = function (event) { event.stopPropagation(); };

		li.appendChild(a);
		li.appendChild(ul);
		parentNode.getBodyElement().appendChild(li);

		parentNode.addNode({
			key: category,
			node: new NavBar.Node({
				parent: parentNode,
				head: li,
				body: ul,
			}),
		});
	}

	/**
	 * Special LI for button
	 * @param {?Array<string>} keyPath - Element path to append this link to.
	 * @param html Button text.
	 * @param click Button click handler.
	 * @param [context] Button context menu handler.
	 * @param title Button title.
	 * @param className Additional button classes.
	 */
	static _addElement_button (
		{
			keyPath = null,
			html,
			click,
			context = null,
			title,
			className,
		},
	) {
		const parentNode = this._tree.getNode({keyPath});

		const li = document.createElement("li");
		li.setAttribute("role", "presentation");

		const eleSpan = document.createElement("span");
		if (className) eleSpan.className = className;
		eleSpan.onclick = click;
		eleSpan.innerHTML = html;

		if (context) eleSpan.oncontextmenu = context;

		if (title) li.setAttribute("title", title);

		li.appendChild(eleSpan);
		parentNode.getBodyElement().appendChild(li);
	}

	/**
	 * Special LI for button
	 * @param {?Array<string>} keyPath - Element path to append this link to.
	 * @param metas
	 */
	static _addElement_buttonSplit (
		{
			keyPath = null,
			metas,
		},
	) {
		const parentNode = this._tree.getNode({keyPath});

		const li = document.createElement("li");
		li.setAttribute("role", "presentation");
		li.className = "ve-flex-v-center";

		metas
			.forEach(({className, click, html, title}, i) => {
				const eleSpan = document.createElement("span");

				eleSpan.className = [
					className,
					"ve-inline-block",
					i ? null : "ve-w-100 ve-min-w-0",
				]
					.filter(Boolean)
					.join(" ");

				eleSpan.onclick = click;
				eleSpan.innerHTML = html;

				if (title) eleSpan.setAttribute("title", title);

				li.appendChild(eleSpan);
			});

		parentNode.getBodyElement().appendChild(li);
	}

	static _getCurrentPage () {
		let currentPage = window.location.pathname;
		currentPage = currentPage.substr(currentPage.lastIndexOf("/") + 1);

		if (!currentPage) currentPage = "index.html";
		return currentPage.trim();
	}

	static _getCurrentWikiHelpPage () {
		const slug = NavBar._getCurrentPage().replace(/.html$/i, "");
		return `https://wiki.tercept.net/en/5eTools/HelpPages/${slug === "index" ? "" : slug}`;
	}

	static highlightCurrentPage () {
		let currentPage = NavBar._getCurrentPage();
		let hash = "";

		if (typeof _SEO_PAGE !== "undefined") currentPage = `${_SEO_PAGE}.html`;
		else if (currentPage.toLowerCase() === "book.html" || currentPage.toLowerCase() === "adventure.html") {
			hash = window.location.hash.split(",")[0].toLowerCase();
		}

		const href = `${currentPage}${hash}`;

		NavBar._tree.doRemoveAllPageHighlights();
		const node = this._tree.getLeafNode({key: href, isAllowNull: true});
		if (!node) return;

		node.isActive = true;
	}

	static _handleDropdownClick (ele, event, isSide) {
		event.stopPropagation();
		if (isSide) {
			// Side dropdowns open on hover; only suppress navigation when there's no real page behind the toggle
			const href = ele.getAttribute("href");
			if (href && href !== "#") return;
			event.preventDefault();
			return;
		}
		event.preventDefault();
		const isOpen = this._isDropdownOpen(ele);
		if (isOpen) NavBar._dropdowns.forEach(ele => NavBar._closeDropdownElement(ele));
		else NavBar._openDropdown(ele);
	}

	/* -------------------------------------------- */

	static _isDropdownOpen (ele) {
		return ele.parentNode.classList.contains("open");
	}

	/* -------------------------------------------- */

	static _closeDropdown (ele) {
		this._closeDropdownElement(ele.parentNode);
	}

	static _closeDropdownElement (ele) {
		ele.classList.remove("open");
		ele.firstChild.setAttribute("aria-expanded", "false");
	}

	static _closeAllDropdowns () {
		NavBar._dropdowns.forEach(ele => NavBar._closeDropdownElement(ele));
	}

	/* -------------------------------------------- */

	static _openDropdown (ele) {
		const lisOpen = [];

		let parent = ele.parentNode;
		NavBar._openDropdownElement(parent);
		lisOpen.push(parent);

		do {
			parent = parent.parentNode;
			if (parent.nodeName === "LI") {
				NavBar._openDropdownElement(parent);
				lisOpen.push(parent);
			}
		} while (parent.nodeName !== "NAV");

		NavBar._dropdowns.filter(ele => !lisOpen.includes(ele)).forEach(ele => NavBar._closeDropdownElement(ele));

		this._openDropdown_mutAlignment({liNavbar: lisOpen.slice(-1)[0]});
	}

	static _openDropdownElement (ele) {
		ele.classList.add("open");
		ele.firstChild.setAttribute("aria-expanded", "true");
	}

	/**
	 * If a dropdown
	 * @param liNavbar
	 * @private
	 */
	static _openDropdown_mutAlignment ({liNavbar}) {
		const uls = [...liNavbar.querySelectorAll("ul.ve-dropdown-menu")];
		const widthRequired = window.innerWidth < 1200
			? Math.max(...uls.map(ul => ul.getBoundingClientRect().width))
			: uls.map(ul => ul.getBoundingClientRect().width).reduce((a, b) => a + b, 0);

		const isForceRightAlign = liNavbar.getBoundingClientRect().left >= (window.innerWidth - widthRequired);

		uls.forEach(ul => {
			ul.style.left = isForceRightAlign ? `${-Math.round(ul.getBoundingClientRect().width) + ul.parentNode.getBoundingClientRect().width}px` : "";
		});
	}

	/* -------------------------------------------- */

	static _handleItemMouseEnter (ele) {
		ele = veE(ele);
		const timerIds = ele.vee.siblings("[data-timer-id]").map(eleSib => ({ele: veE(eleSib), timerId: veE(eleSib).vee.attr("data-timer-id")}));
		timerIds.forEach(({ele, timerId}) => {
			if (NavBar._timersOpen[timerId]) {
				clearTimeout(NavBar._timersOpen[timerId]);
				delete NavBar._timersOpen[timerId];
			}

			if (!NavBar._timersClose[timerId] && ele.vee.hasClass("open")) {
				const getTimeoutFn = () => {
					if (NavBar._timerMousePos[timerId]) {
						const [xStart] = NavBar._timerMousePos[timerId];
						// for generalised use, this should be made check against the bounding box for the side menu
						// and possibly also check Y pos; e.g.
						// || EventUtil._mouseY > yStart + NavBar._MIN_MOVE_PX
						if (EventUtil._mouseX > xStart + NavBar._MIN_MOVE_PX) {
							NavBar._timerMousePos[timerId] = [EventUtil._mouseX, EventUtil._mouseY];
							NavBar._timersClose[timerId] = setTimeout(() => getTimeoutFn(), NavBar._DROP_TIME / 2);
						} else {
							NavBar._closeDropdownElement(ele);
							delete NavBar._timersClose[timerId];
						}
					} else {
						NavBar._closeDropdownElement(ele);
						delete NavBar._timersClose[timerId];
					}
				};

				NavBar._timersClose[timerId] = setTimeout(() => getTimeoutFn(), NavBar._DROP_TIME);
			}
		});
	}

	static _handleSideItemMouseEnter (ele) {
		const timerId = veE(ele).closest(`li.dropdown`).vee.attr("data-timer-id");
		if (NavBar._timersClose[timerId]) {
			clearTimeout(NavBar._timersClose[timerId]);
			delete NavBar._timersClose[timerId];
			delete NavBar._timerMousePos[timerId];
		}
	}

	static _handleSideDropdownMouseEnter (ele) {
		ele = veE(ele);
		const timerId = ele.vee.parent().vee.attr("data-timer-id") || NavBar._timerId++;
		ele.vee.parent().vee.attr("data-timer-id", timerId);

		if (NavBar._timersClose[timerId]) {
			clearTimeout(NavBar._timersClose[timerId]);
			delete NavBar._timersClose[timerId];
		}

		if (!NavBar._timersOpen[timerId]) {
			NavBar._timersOpen[timerId] = setTimeout(() => {
				NavBar._openDropdown(ele);
				delete NavBar._timersOpen[timerId];
				NavBar._timerMousePos[timerId] = [EventUtil._mouseX, EventUtil._mouseY];
			}, NavBar._DROP_TIME);
		}
	}

	static _handleSideDropdownMouseLeave (ele) {
		ele = veE(ele);
		if (!ele.vee.parent().vee.attr("data-timer-id")) return;
		const timerId = ele.vee.parent().vee.attr("data-timer-id");
		clearTimeout(NavBar._timersOpen[timerId]);
		delete NavBar._timersOpen[timerId];
	}

	static _clearAllTimers () {
		Object.entries(NavBar._timersOpen).forEach(([k, v]) => {
			clearTimeout(v);
			delete NavBar._timersOpen[k];
		});
	}
}

NavBar.InteractionManager = class {
	static async _pOnClick_button_saveStateFile (evt) {
		evt.preventDefault();
		const sync = StorageUtil.syncGetDump();
		const async = await StorageUtil.pGetDump();
		const syncStyle = globalThis.styleSwitcher.constructor.syncGetStorageDump();
		const dump = {sync, async, syncStyle};
		DataUtil.userDownload("5etools", dump, {fileType: "5etools"});
	}

	static async _pOnClick_button_loadStateFile (evt) {
		evt.preventDefault();
		const {jsons, errors} = await InputUiUtil.pGetUserUploadJson({expectedFileTypes: ["5etools"]});

		DataUtil.doHandleFileLoadErrorsGeneric(errors);

		if (!jsons?.length) return;
		const dump = jsons[0];

		try {
			StorageUtil.syncSetFromDump(dump.sync);
			await StorageUtil.pSetFromDump(dump.async);
			globalThis.styleSwitcher.constructor.syncSetFromStorageDump(dump.syncStyle);
			location.reload();
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to load state! ${VeCt.STR_SEE_CONSOLE}`});
			throw e;
		}
	}

	static async _pOnClick_button_addApp (evt) {
		evt.preventDefault();

		// Unavailable on Firefox
		// See:
		//  - https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent
		//  - https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event
		if (!NavBar._cachedInstallEvent) {
			JqueryUtil.doToast({type: "warning", content: `Could not install app! Your browser may not support this feature.`});
			return;
		}

		try {
			NavBar._cachedInstallEvent.prompt();
		} catch (e) {
			// Ignore errors
		}
	}

	/**
	 * Note that storage estimates are only estimates -- prefer attempting a preload
	 *   if not explicitly blocked from doing so.
	 */
	static async _pOnClick_button_preloadOffline_pGetIsStorageSpaceAvailable ({estimatedSizeBytes}) {
		if (!navigator.storage) return true;
		if (!estimatedSizeBytes) return true;

		try {
			const isPersistent = await navigator.storage.persist?.();
			if (isPersistent === false) {
				JqueryUtil.doToast({
					type: "warning",
					content: "Non-persistent storage space detected. Your browser may automatically remove preloaded data if storage space runs low.",
				});
			}

			const {quota, usage} = await navigator.storage.estimate?.() || {};
			if (quota == null || usage == null) return true;

			const availableBytes = Math.max(0, quota - usage);
			if (availableBytes >= estimatedSizeBytes) return true;

			return InputUiUtil.pGetUserBoolean({
				title: "Insufficient Storage Space",
				htmlDescription: `This preload requires a minimum of ${Parser.bytesToHumanReadable(estimatedSizeBytes)} of storage space, but your browser reports an estimate of ${Parser.bytesToHumanReadable(availableBytes)} available. Continue anyway?`,
				textYes: "Continue",
				textNo: "Cancel",
			});
		} catch {
			return true;
		}
	}

	static async _pOnClick_button_preloadOffline (evt, {route, isRequireImages = false, estimatedSizeBytes}) {
		evt.preventDefault();

		if (globalThis.swCacheRoutes === undefined) {
			JqueryUtil.doToast(`The loader was not yet available! Reload the page and try again. If this problem persists, your browser may not support preloading.`);
			return;
		}

		if (isRequireImages && globalThis.DEPLOYED_IMG_ROOT) {
			JqueryUtil.doToast({
				type: "danger",
				content: `The "${evt.currentTarget.innerText.split("(")[0].trim()}" option is not currently supported on this site version. Try again some other time!`,
			});
			return;
		}

		if (!await this._pOnClick_button_preloadOffline_pGetIsStorageSpaceAvailable({estimatedSizeBytes})) return;

		globalThis.swCacheRoutes(route);
	}

	static async _pOnClick_button_clearOffline (evt) {
		evt.preventDefault();

		if (globalThis.swResetAll === undefined) {
			JqueryUtil.doToast(`The loader was not yet available! Reload the page and try again. If this problem persists, your browser may not support preloading.`);
			return;
		}

		globalThis.swResetAll();
	}
};

NavBar.Node = class {
	constructor ({parent, head, body}) {
		this._root = parent?._root || this;
		this._parent = parent;
		this._head = head;
		this._body = body;
		this._children = {};

		this._leafLookup = {};

		this._isActive = false;
	}

	getBodyElement () {
		return this._body;
	}

	addNode (
		{
			key,
			isLeaf = false,
			node,
		},
	) {
		this._children[key] = node;
		if (!isLeaf) return;
		this._root._leafLookup[key] = node;
	}

	getNode ({keyPath, isAllowNull = false}) {
		if (!keyPath?.length) return this;
		const [key, ...nextKeys] = keyPath;
		const node = this._children[key];
		if (!node) {
			if (isAllowNull) return null;
			throw new Error(`Node for key path "${keyPath.join(".")}" did not exist!`);
		}
		return node.getNode({keyPath: [...nextKeys], isAllowNull});
	}

	getLeafNode ({key, isAllowNull}) {
		if (!key) throw new Error(`A "key" argument must be provided!`);
		const node = this._root._leafLookup[key];
		if (!node) {
			if (isAllowNull) return null;
			throw new Error(`Node for leaf key "${key}" did not exist!`);
		}
		return node;
	}

	doRemoveAllPageHighlights () {
		this.isActive = false;
		Object.values(this._children)
			.forEach(node => node.doRemoveAllPageHighlights());
	}

	set isActive (val) {
		this._isActive = !!val;
		this?._head?.classList?.toggle("ve-active", this._isActive);
		if (this._parent) this._parent.isActive = this._isActive;
	}

	get isActive () {
		return this._isActive;
	}
};

NavBar.NodeLink = class extends NavBar.Node {
	constructor ({isInAccordion, lnk, ...rest}) {
		super(rest);
		this._isInAccordion = !!isInAccordion;
		this._lnk = lnk;
	}

	set isActive (val) {
		if (!this._isInAccordion) {
			super.isActive = val;
			return;
		}

		this._isActive = !!val;
		this._lnk.classList.toggle("nav2-accord__lnk-item--active", this._isActive);
		if (this._parent) this._parent.isActive = this._isActive;
	}

	get isActive () { // Overriding the setter clobbers the getter, so, re-make it
		return super.isActive;
	}
};

NavBar.NodeAccordion = class extends NavBar.Node {
	static getDispToggleDisplayHtml (val) { return val ? `[\u2212]` : `[+]`; }

	constructor ({dispToggle, ...rest}) {
		super(rest);
		this._dispToggle = dispToggle;
		this._isExpanded = false;
	}

	set isActive (val) {
		this._isActive = !!val;
		this?._head?.classList?.toggle("nav2-accord__head--active", this._isActive);
		if (val && !this._isExpanded) this.isExpanded = true;
		if (this._parent) this._parent.isActive = this._isActive;
	}

	get isActive () { // Overriding the setter clobbers the getter, so, re-make it
		return super.isActive;
	}

	set isExpanded (val) {
		this._isExpanded = val;
		this?._body?.classList?.toggle("ve-hidden", !val);
		this._dispToggle.textContent = NavBar.NodeAccordion.getDispToggleDisplayHtml(val);
	}

	get isExpanded () {
		return this._isExpanded;
	}
};

// ---- Phase 5+: portable sheet-prototype (character-creation tag) ----
function _injectNat1Portable () {
	try {
		if (typeof localStorage === "undefined" || localStorage.getItem("nat1.characterCreator.active") !== "true") return;
		if (document.getElementById("nat1-portable-tab")) return;
		var base = new URL("../sheet-prototype/", location.href).href;
		import(base + "portable.js").then(function (m) { if (m && m.initPortableSheet) m.initPortableSheet({ sheetUrl: base + "index.html", cssUrl: base + "portable.css" }); }).catch(function (err) { window.__nat1PortableErr = String(err); });
	} catch (e) { window.__nat1PortableErr = String(e); }
}
window._injectNat1Portable = _injectNat1Portable;
try { _injectNat1Portable(); } catch (e) {}
try { NavBar.init(); } catch (e) { /* index pages may lack #navbar/#navigation */ }

// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Nat1: drag-and-drop compendium entries onto the character sheet.
// Delegated `dragstart` on every compendium page: entity list rows (and any hoverable entity link
// not already handled by Renderer.hover.handleLinkDragStart / ExtensionUtil.doDragStart) become
// draggable, emitting the same "ve-Import" payload other drag sources use:
//   {type: "ve-Import", page, source, hash} as application/json.
// The sheet resolves kind + name + source; sheet-core addEntryToCharacter stores a ContentRef.
"use strict";

(function () {
	const DRAG_TYPE_IMPORT = (typeof VeCt !== "undefined" && VeCt.DRAG_TYPE_IMPORT) || "ve-Import";
	const MIME_JSON = "application/json";

	// compendium pages that hold sheet-importable entries -> page emitted in payload
	// (sheet maps page -> kind). Custom Ancestry page is standalone, not listed.
	const IMPORTABLE_PAGES = new Set([
		"spells.html",
		"items.html",
		"feats.html",
		"backgrounds.html",
		"races.html",
		"optionalfeatures.html",
		"classes.html",
	]);

	function getCurrentPage () {
		try {
			if (typeof UrlUtil !== "undefined" && UrlUtil.getCurrentPage) return UrlUtil.getCurrentPage();
		} catch (e) { /* noop */ }
		const p = window.location.pathname.split("/").pop() || "index.html";
		return p.trim() || "index.html";
	}

	function pageFromLink (link, currentPage) {
		// hoverable entity links carry data-vet-page; otherwise the current page
		const vetPage = link.getAttribute("data-vet-page");
		if (vetPage) return vetPage;
		return currentPage;
	}

	function sourceFromLink (link) {
		const vetSource = link.getAttribute("data-vet-source");
		if (vetSource) return vetSource;
		// list rows only carry hash; sheet re-derives source from hash segment + provider fallback
		const row = link.closest("[data-source]");
		return (row && row.getAttribute("data-source")) || "";
	}

	function hashFromLink (link) {
		const vetHash = link.getAttribute("data-vet-hash");
		if (vetHash != null && vetHash !== "") return vetHash;
		const href = link.getAttribute("href") || "";
		if (!href.startsWith("#")) return null;
		const raw = href.slice(1);
		if (!raw) return null;
		return raw;
	}

	function isEntityLink (link) {
		if (!link || link.tagName !== "A") return false;
		if (link.hasAttribute("ondragstart")) return false;         // already a drag source; don't clobber
		if (link.closest("[ondragstart]")) return false;
		if (link.classList.contains("nav__link")) return false;     // navbar
		if (link.hasAttribute("data-vet-page")) return true;        // hoverable entity link (incl. classfeature/subclassfeature)
		return link.classList.contains("ve-lst__row-inner");        // list-page entity row
	}

	document.addEventListener("dragstart", function (evt) {
		try {
			const target = evt.target;
			if (!target || !target.closest) return;
			const link = target.closest("a");
			if (!isEntityLink(link)) return;

			const currentPage = getCurrentPage();
			const page = pageFromLink(link, currentPage);
			const importable = IMPORTABLE_PAGES.has(page)
				|| IMPORTABLE_PAGES.has(currentPage)
				|| link.hasAttribute("data-vet-page");
			if (!importable) return;

			const hash = hashFromLink(link);
			if (!hash) return;

			const meta = {
				type: DRAG_TYPE_IMPORT,
				page,
				source: sourceFromLink(link),
				hash,
			};
			evt.dataTransfer.setData(MIME_JSON, JSON.stringify(meta));
			evt.dataTransfer.effectAllowed = "copy";
		} catch (e) { /* never break host dragging */ }
	});
})();

// ---- sheet iframe -> compendium dice roller bridge ----
// The portable character sheet posts {type: "nat1:roll"} when it cannot reach Renderer.dice directly
// (e.g. a cross-origin embed). Same-origin sheets call Renderer.dice directly.
(function () {
	window.addEventListener("message", function (evt) {
		try {
			if (evt.origin && evt.origin !== window.location.origin) return;
			const data = evt.data;
			if (!data || (data.type !== "nat1:roll" && data.type !== "nat1:post")) return;
			const dice = window.Renderer && window.Renderer.dice;
			if (!dice) return;

			const escapeText = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
			const runWhenReady = run => {
				if (dice._wrpRoll) run();
				else if (typeof dice._pInit === "function") dice._pInit().then(run).catch(run);
				else run();
			};

			if (data.type === "nat1:post") {
				if (typeof dice.addElement !== "function") return;
				const text = String(data.text || "").slice(0, 4000);
				if (!text.trim()) return;
				const name = String(data.name || "Character").slice(0, 80);
				const html = `<div class="spell-post">${escapeText(text).replace(/\n/g, "<br>")}</div>`;
				runWhenReady(() => {
					try { dice.addElement({ rolledBy: { name }, html }); } catch (e) { /* never break the host page */ }
				});
				return;
			}

			if (typeof dice.pRoll2 !== "function") return;

			const formula = String(data.formula || "1d20").trim().slice(0, 200);
			// only allow plain dice expressions (no slash commands/macros)
			if (!/^[0-9a-zA-Z+\-*/()\s<>!\[\]]+$/.test(formula)) return;

			const rolledBy = {
				isUser: true,
				name: String(data.name || "Character").slice(0, 80),
				label: String(data.label || "").slice(0, 120),
			};
			runWhenReady(() => { Promise.resolve(dice.pRoll2(formula, rolledBy, { hideCopyButton: true })).catch(function () {}); });
		} catch (e) { /* never break the host page */ }
	});
})();

