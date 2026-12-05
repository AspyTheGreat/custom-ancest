import {FilterItem, FilterItemBase, FilterItemRegistry} from "../filter-item.js";
import {Filter} from "./filter-filter-generic.js";
import {getPillStateDisplayClass, MISC_FILTER_VALUE__BASIC_RULES_2014, MISC_FILTER_VALUE__BASIC_RULES_2024, MISC_FILTER_VALUE__SRD_5_1, MISC_FILTER_VALUE__SRD_5_2, PILL_STATE__IGNORE, PILL_STATE__NO, PILL_STATE__YES, PILL_STATES, SOURCE_HEADER} from "../filter-constants.js";
import {PageFilterBase} from "../filter-page-filter-base.js";

export class SourceFilterItem extends FilterItem {
	static TYPE = "source";

	/**
	 * @param options
	 * @param [options.isOtherSource] If this is not the primary source of the entity.
	 * @param [options.isReferenceSource] If this is a source in which the entity is referenced.
	 */
	constructor (options) {
		super(options);
		this.isOtherSource = options.isOtherSource;
		this.isReferenceSource = options.isReferenceSource;
		this._sortName = null;
		this.itemFull = Parser.sourceJsonToFull(this.item);
	}

	getSerialized () {
		return Object.assign(
			super.getSerialized(),
			{
				isOtherSource: this.isOtherSource,
				isReferenceSource: this.isReferenceSource,
			},
		);
	}

	static {
		FilterItemRegistry.register(this);
	}
}

export class SourceFilter extends Filter {
	static _SORT_ITEMS (a, b) {
		const getSortTarget = item => item?._consolidatedMembers
			? (item._consolidatedSortTarget ||= {itemFull: SourceUtil.WOTC_CONSOLIDATED_FULL})
			: item;
		return SortUtil.ascSortLowerPropNumeric("itemFull", getSortTarget(a), getSortTarget(b));
	}

	static _SORT_ITEMS_MINI (a, b) {
		const getAbv = item => item?._consolidatedMembers ? SourceUtil.WOTC_CONSOLIDATED_ABV : Parser.sourceJsonToAbv(item.item);
		const valA = SourceUtil.getFilterGroup(a.item);
		const valB = SourceUtil.getFilterGroup(b.item);
		return SortUtil.ascSort(valA, valB)
			|| SortUtil.ascSortLower(getAbv(a), getAbv(b))
			|| SourceFilter._SORT_ITEMS(a, b);
	}

	static _getDisplayHtmlMini (item) {
		item = item.item || item;
		return `${this._getDisplayHtmlMini_icon(item)} ${Parser.sourceJsonToAbv(item)}`;
	}

	static _getDisplayHtmlMini_icon (item) {
		const group = SourceUtil.getFilterGroup(item);
		switch (group) {
			case SourceUtil.FILTER_GROUP_STANDARD: return `<span class="glyphicon glyphicon-book"></span>`;
			case SourceUtil.FILTER_GROUP_UNIVERSES_BEYOND: return `<span title="(Universes Beyond)" class="glyphicon glyphicon-globe"></span>`;
			case SourceUtil.FILTER_GROUP_NON_STANDARD: return `<span title="(Other)" class="glyphicon glyphicon-file"></span>`;
			case SourceUtil.FILTER_GROUP_PARTNERED: return `<span title="(Partnered)" class="glyphicon glyphicon-star-empty"></span>`;
			case SourceUtil.FILTER_GROUP_PRERELEASE: return `<span title="(Prerelease)" class="glyphicon glyphicon-wrench"></span>`;
			case SourceUtil.FILTER_GROUP_HOMEBREW: return `<span title="(Homebrew)" class="glyphicon glyphicon-glass"></span>`;
			default: throw new Error(`Unhandled source filter group "${group}"`);
		}
	}

	constructor (opts) {
		opts = opts || {};

		opts.header = opts.header === undefined ? SOURCE_HEADER : opts.header;
		opts.displayFn = opts.displayFn === undefined ? item => Parser.sourceJsonToFullCompactPrefix(item.item || item) : opts.displayFn;
		opts.displayFnMini = opts.displayFnMini === undefined ? SourceFilter._getDisplayHtmlMini.bind(SourceFilter) : opts.displayFnMini;
		opts.displayFnTitle = opts.displayFnTitle === undefined ? item => Parser.sourceJsonToFull(item.item || item) : opts.displayFnTitle;
		opts.itemSortFnMini = opts.itemSortFnMini === undefined ? SourceFilter._SORT_ITEMS_MINI.bind(SourceFilter) : opts.itemSortFnMini;
		opts.itemSortFn = opts.itemSortFn === undefined ? SourceFilter._SORT_ITEMS.bind(SourceFilter) : opts.itemSortFn;
		opts.groupFn = opts.groupFn === undefined ? SourceUtil.getFilterGroup : opts.groupFn;
		opts.groupNameFn = opts.groupNameFn === undefined ? SourceUtil.getFilterGroupName : opts.groupNameFn;
		opts.selFn = opts.selFn === undefined ? PageFilterBase.defaultSourceSelFn : opts.selFn;

		super(opts);

		this._isConsolidateWotcSources = opts.isConsolidateWotcSources ?? false;

		this.__tmpState = {ixAdded: 0};
		this._tmpState = this._getProxy("tmpState", this.__tmpState);
	}

	doSetPillsClear () { return this._doSetPillsClear(); }

	_getFilterItem (item) {
		if (item instanceof FilterItemBase || FilterItemRegistry.isSerialized(item)) return super._getFilterItem(item);
		return new SourceFilterItem({item});
	}

	addItem (item) {
		if (item instanceof Array) return super.addItem(item);

		const isAdded = super.addItem(item);
		if (!isAdded) return false;

		this._tmpState.ixAdded++;
		return true;
	}

	trimState_ () {
		if (!this._items?.length) return;

		const sourcesLoaded = new Set(this._items.map(itm => itm.item));
		const nxtState = MiscUtil.copyFast(this.__state);
		Object.keys(nxtState)
			.filter(k => !sourcesLoaded.has(k))
			.forEach(k => delete nxtState[k]);

		this._proxyAssignSimple("state", nxtState, true);
	}

	/* -------------------------------------------- */
	// region WotC consolidation

	_getConsolidatedSourceItems () {
		if (!this._isConsolidateWotcSources) return null;

		const members = this._items.filter(it => SourceUtil.isConsolidatedWotcSource(it));
		if (!members.length) return null;

		// Use a "Standard" source as the visible representative where possible, so the pill is rendered in the
		//   standard-source group with the expected icon.
		const representative = members.find(it => SourceUtil.getFilterGroup(it.item) === SourceUtil.FILTER_GROUP_STANDARD) || members[0];
		members.sort((a, b) => a === representative ? -1 : b === representative ? 1 : 0);

		members.forEach(it => it._consolidatedMembers = it === representative ? members : null);

		return members;
	}

	_isConsolidatedRepresentative (item) {
		if (!item || !this._isConsolidateWotcSources) return false;

		const members = this._getConsolidatedSourceItems();
		return !!members && members[0] === item;
	}

	_getConsolidatedSourceState (item, state = this._state) {
		const members = item._consolidatedMembers || [];
		if (!members.length) return PILL_STATE__IGNORE;

		const states = members.map(member => state[member.item] || PILL_STATE__IGNORE);
		if (states.every(state => state === PILL_STATE__YES)) return PILL_STATE__YES;
		if (states.every(state => state === PILL_STATE__NO)) return PILL_STATE__NO;
		return PILL_STATE__IGNORE;
	}

	_setConsolidatedSourceState (item, state) {
		this._proxyAssignSimple(
			"state",
			(item._consolidatedMembers || []).mergeMap(member => ({[member.item]: state})),
		);
	}

	_getConsolidatedSearchText (item) {
		const parts = [SourceUtil.WOTC_CONSOLIDATED_ABV, SourceUtil.WOTC_CONSOLIDATED_FULL];

		(item._consolidatedMembers || []).forEach(member => {
			parts.push(Parser.sourceJsonToAbv(member.item), Parser.sourceJsonToFull(member.item));
		});

		return parts.join(" -- ").toLowerCase();
	}

	_getRenderItems () {
		const members = this._getConsolidatedSourceItems();
		if (!members) return this._items;

		const memberSet = new Set(members);
		return this._items.filter(it => !memberSet.has(it)).concat([members[0]]);
	}

	_getMiniPillRenderItems () {
		const members = this._getConsolidatedSourceItems();
		if (!members) return this._items;

		const memberSet = new Set(members);
		return this._items.filter(it => !memberSet.has(it)).concat([members[0]]);
	}

	_getMiniPillIsHidden (item) {
		if (this._isConsolidatedRepresentative(item)) return this._getConsolidatedSourceState(item) === PILL_STATE__IGNORE;

		return super._getMiniPillIsHidden(item);
	}

	_getSearchVisibleItems ({searchTerm}) {
		if (!this._isConsolidateWotcSources) return super._getSearchVisibleItems({searchTerm});

		const isHeaderMatch = this._getHeaderDisplayName().toLowerCase().includes(searchTerm);
		if (isHeaderMatch) return {itemsVisible: this._items, itemsNotVisible: []};

		const members = this._getConsolidatedSourceItems();
		if (!members) return super._getSearchVisibleItems({searchTerm});

		const representative = members[0];
		const memberSet = new Set(members);

		const [renderItemsVisible, renderItemsNotVisible] = this._items
			.filter(it => !memberSet.has(it) || it === representative)
			.segregate(it => (it === representative ? this._getConsolidatedSearchText(it) : (it.searchText || "")).includes(searchTerm));

		const expand = items => items.flatMap(it => it === representative ? members : [it]);

		return {
			itemsVisible: expand(renderItemsVisible),
			itemsNotVisible: expand(renderItemsNotVisible),
		};
	}

	_getDisplayText (item) {
		if (this._isConsolidatedRepresentative(item)) return SourceUtil.WOTC_CONSOLIDATED_FULL;

		return super._getDisplayText(item);
	}

	_getDisplayStateParts ({nxtState = null, isIgnoreSnapshot = false, isPlainText = false} = {}) {
		if (!this._isConsolidateWotcSources) return super._getDisplayStateParts({nxtState, isIgnoreSnapshot, isPlainText});

		const areNotDefaultState = this._getStateNotDefault({nxtState, isIgnoreSnapshot});
		if (!areNotDefaultState.length) return [];

		const members = this._getConsolidatedSourceItems();
		if (!members) return super._getDisplayStateParts({nxtState, isIgnoreSnapshot, isPlainText});

		const state = nxtState?.[this.header]?.state || this.__state;
		const memberStates = members.map(member => state[member.item] || PILL_STATE__IGNORE);
		if (!memberStates.every(it => it === memberStates[0])) return super._getDisplayStateParts({nxtState, isIgnoreSnapshot, isPlainText});

		const representative = members[0];
		const memberSet = new Set(members);

		const ptState = this._items
			.filter(it => !memberSet.has(it) || it === representative)
			.map(it => {
				const v = it === representative ? memberStates[0] : (state[it.item] || PILL_STATE__IGNORE);
				const dispItem = it === representative ? SourceUtil.WOTC_CONSOLIDATED_FULL : (this._displayFn ? this._displayFn(it.item, it) : it.item);
				return {v, dispItem};
			})
			.filter(({v}) => v)
			.sort(SortUtil.ascSortLowerProp.bind(SortUtil, "dispItem"))
			.map(({v, dispItem}) => {
				if (isPlainText) return `${v === PILL_STATE__NO ? "not " : ""}${dispItem}`;

				return `<span class="ve-fltr__disp-state ${getPillStateDisplayClass(v)}">${dispItem}</span>`;
			})
			.join(", ");

		if (!ptState) {
			if (isPlainText) return [`${this._getHeaderDisplayName()}: (cleared)`];
			return [
				`${this._getDisplayStatePart_getHeader({isPlainText})}<span class="ve-italic ve-fltr__disp-state ve-fltr__disp-state--ignore">(cleared)</span>`,
			];
		}

		return [
			`${this._getDisplayStatePart_getHeader({isPlainText})}${ptState}`,
		];
	}

	_getDisplayTextMini (item) {
		if (this._isConsolidatedRepresentative(item)) return `${SourceFilter._getDisplayHtmlMini_icon(item)} ${SourceUtil.WOTC_CONSOLIDATED_ABV}`;

		return super._getDisplayTextMini(item);
	}

	_getPill_handleClick ({evt, item}) {
		if (!this._isConsolidatedRepresentative(item)) return super._getPill_handleClick({evt, item});

		if (evt.shiftKey) this._doSetPillsClear();

		let nextState = this._getConsolidatedSourceState(item) + 1;
		if (nextState > PILL_STATE__NO) nextState = PILL_STATE__IGNORE;
		this._setConsolidatedSourceState(item, nextState);
	}

	_getPill_handleContextmenu ({evt, item}) {
		if (!this._isConsolidatedRepresentative(item)) return super._getPill_handleContextmenu({evt, item});

		if (evt.shiftKey) this._doSetPillsClear();

		let nextState = this._getConsolidatedSourceState(item) - 1;
		if (nextState < PILL_STATE__IGNORE) nextState = PILL_STATE__NO;
		this._setConsolidatedSourceState(item, nextState);
	}

	_getPill_bindHookState ({btnPill, item}) {
		if (!this._isConsolidatedRepresentative(item)) return super._getPill_bindHookState({btnPill, item});

		const updateState = () => {
			const val = PILL_STATES[this._getConsolidatedSourceState(item)];
			btnPill.vee.attr("data-state", val);
		};

		(item._consolidatedMembers || []).forEach(member => this._addHook("state", member.item, updateState));
		updateState();
	}

	_doRenderMiniPills_doBindHookState (item) {
		if (!this._isConsolidatedRepresentative(item)) return super._doRenderMiniPills_doBindHookState(item);

		const updateState = () => {
			const val = PILL_STATES[this._getConsolidatedSourceState(item)];
			if (!item.btnMini && val !== PILL_STATES[PILL_STATE__IGNORE]) this._doRenderMiniPills_queueRender();
			item.btnMini?.vee.attr("data-state", val);
		};

		(item._consolidatedMembers || []).forEach(member => {
			if (this._miniPillItemsHooked.has(member.item)) return;
			this._miniPillItemsHooked.add(member.item);

			this._addHook("state", member.item, () => {
				const val = PILL_STATES[this._state[member.item] || 0];
				if (this._pFnOnChange) this._pFnOnChange(member.item, val);
				updateState();
			});
		});

		updateState();
	}

	_getBtnMini (item) {
		if (!this._isConsolidatedRepresentative(item)) return super._getBtnMini(item);

		const toDisplay = this._getDisplayTextMini(item);

		const btnMini = veE({
			tag: "div",
			clazz: `ve-fltr__mini-pill ${this._filterBox.isMinisHidden(this.header) ? "ve-hidden" : ""} ${this._deselFn && this._deselFn(item.item) ? "ve-fltr__mini-pill--default-desel" : ""} ${this._selFn && this._selFn(item.item) ? "ve-fltr__mini-pill--default-sel" : ""}`,
			html: toDisplay,
			title: `${SourceUtil.WOTC_CONSOLIDATED_FULL} (Filter: ${this._getHeaderDisplayName()})`,
			click: () => {
				this._setConsolidatedSourceState(item, PILL_STATE__IGNORE);
				this._filterBox.fireChangeEvent();
			},
		}).vee.attr("data-state", PILL_STATES[this._getConsolidatedSourceState(item)]);

		const hideHook = () => btnMini.vee.toggleClass("ve-hidden", this._filterBox.isMinisHidden(this.header));
		this._filterBox.registerMinisHiddenHook(this.header, hideHook);

		return btnMini;
	}

	// endregion
	/* -------------------------------------------- */

	static _TITLE_CONTEXT_SOURCE_SET = `SHIFT to add to existing selection; ALT to intersect; CTRL to exclude others.`;

	_getHeaderControls_addExtraStateBtns (opts, wrpStateBtnsOuter) {
		const btnSupplements = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-default ve-w-100 ${opts.isMulti ? "ve-btn-xxs" : "ve-btn-xs"}`,
			title: `SHIFT to add to existing selection; ALT to intersect; CTRL to include UA/etc.`,
			html: `Core/Supplements`,
			click: evt => this._doSetPinsSupplements({isIncludeUnofficial: EventUtil.isCtrlMetaKey(evt), isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt)}),
		});

		const btnAdventures = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-default ve-w-100 ${opts.isMulti ? "ve-btn-xxs" : "ve-btn-xs"}`,
			title: `SHIFT to add to existing selection; ALT to intersect; CTRL to include UA/etc.`,
			html: `Adventures`,
			click: evt => this._doSetPinsAdventures({isIncludeUnofficial: EventUtil.isCtrlMetaKey(evt), isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt)}),
		});

		const btnPartnered = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-default ve-w-100 ${opts.isMulti ? "ve-btn-xxs" : "ve-btn-xs"}`,
			title: `SHIFT to add to existing selection; ALT to intersect`,
			html: `Partnered`,
			click: evt => this._doSetPinsPartnered({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt)}),
		});

		const btnHomebrew = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-default ve-w-100 ${opts.isMulti ? "ve-btn-xxs" : "ve-btn-xs"}`,
			title: `SHIFT to add to existing selection; ALT to intersect`,
			html: `Homebrew`,
			click: evt => this._doSetPinsHomebrew({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt)}),
		});

		const hkIsButtonsActive = () => {
			const hasPartnered = Object.keys(this.__state).some(src => SourceUtil.getFilterGroup(src) === SourceUtil.FILTER_GROUP_PARTNERED);
			btnPartnered.vee.toggleClass("ve-hidden", !hasPartnered);

			const hasBrew = Object.keys(this.__state).some(src => SourceUtil.getFilterGroup(src) === SourceUtil.FILTER_GROUP_HOMEBREW);
			btnHomebrew.vee.toggleClass("ve-hidden", !hasBrew);
		};
		this._addHook("tmpState", "ixAdded", hkIsButtonsActive);
		hkIsButtonsActive();

		const actionSelectDisplayMode = new ContextUtil.ActionSelect({
			values: Object.keys(SourceFilter._PILL_DISPLAY_MODE_LABELS).map(Number),
			fnGetDisplayValue: val => SourceFilter._PILL_DISPLAY_MODE_LABELS[val] || SourceFilter._PILL_DISPLAY_MODE_LABELS[SourceFilter._PILL_DISPLAY_MODE__AS_NAMES],
			fnOnChange: val => this._uiMeta.pillDisplayMode = val,
		});
		this._addHook("uiMeta", "pillDisplayMode", () => {
			actionSelectDisplayMode.setValue(this._uiMeta.pillDisplayMode);
		})();

		const menu = ContextUtil.getMenu([
			new ContextUtil.Action(
				"Select All Standard Sources",
				(evt) => this._doSetPinsStandard({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: this.constructor._TITLE_CONTEXT_SOURCE_SET},
			),
			new ContextUtil.Action(
				"Select All Partnered Sources",
				(evt) => this._doSetPinsPartnered({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: this.constructor._TITLE_CONTEXT_SOURCE_SET},
			),
			new ContextUtil.Action(
				"Select All Universes Beyond Sources",
				(evt) => this._doSetPinsUniversesBeyond({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: this.constructor._TITLE_CONTEXT_SOURCE_SET},
			),
			new ContextUtil.Action(
				"Select All Non-Standard Sources",
				(evt) => this._doSetPinsNonStandard({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: this.constructor._TITLE_CONTEXT_SOURCE_SET},
			),
			new ContextUtil.Action(
				"Select All Prerelease Sources",
				(evt) => this._doSetPinsPrerelease({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: this.constructor._TITLE_CONTEXT_SOURCE_SET},
			),
			new ContextUtil.Action(
				"Select All Homebrew Sources",
				(evt) => this._doSetPinsHomebrew({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: this.constructor._TITLE_CONTEXT_SOURCE_SET},
			),
			null,
			new ContextUtil.Action(
				`Select 5e/2014 Sources`,
				(evt) => this._doSetPinsClassic({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: `Select sources published from 2014 to 2024. ${this.constructor._TITLE_CONTEXT_SOURCE_SET}`},
			),
			new ContextUtil.Action(
				`Select 5.5e/2024 Sources`,
				(evt) => this._doSetPinsOne({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: `Select sources published from 2024 onwards. ${this.constructor._TITLE_CONTEXT_SOURCE_SET}`},
			),
			null,
			new ContextUtil.Action(
				`Select "Vanilla" Sources`,
				(evt) => this._doSetPinsVanilla({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: `Select a baseline set of sources suitable for any campaign. ${this.constructor._TITLE_CONTEXT_SOURCE_SET}`},
			),
			new ContextUtil.Action(
				"Select All Non-UA Sources",
				(evt) => this._doSetPinsNonUa({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: this.constructor._TITLE_CONTEXT_SOURCE_SET},
			),
			null,
			new ContextUtil.Action(
				"Select SRD Sources",
				(evt) => this._doSetPinsSrd({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: `Select System Reference Document Sources. ${this.constructor._TITLE_CONTEXT_SOURCE_SET}`},
			),
			new ContextUtil.Action(
				"Select Basic Rules Sources",
				(evt) => this._doSetPinsBasicRules({isAdditive: evt.shiftKey, isIntersection: EventUtil.isAltOptionKey(evt), isExclusive: EventUtil.isCtrlMetaKey(evt)}),
				{title: this.constructor._TITLE_CONTEXT_SOURCE_SET},
			),
			null,
			new ContextUtil.Action(
				"Invert Selection",
				() => this._doInvertPins(),
			),
			null,
			actionSelectDisplayMode,
		]);
		const btnBurger = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-default ${opts.isMulti ? "ve-btn-xxs" : "ve-btn-xs"}`,
			html: `<span class="glyphicon glyphicon-option-vertical"></span>`,
			click: evt => ContextUtil.pOpenMenu(evt, menu),
			title: "Other Options",
		});

		const btnOnlyPrimary = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-default ve-w-100 ${opts.isMulti ? "ve-btn-xxs" : "ve-btn-xs"}`,
			html: `Include References`,
			title: `Consider entities as belonging to every source they are referenced in (i.e. in bolded/italic text), in addition to their primary source`,
			click: () => this._meta.isIncludeReferenceSources = !this._meta.isIncludeReferenceSources,
		});
		const hkIsIncludeOtherSources = () => {
			btnOnlyPrimary.vee.toggleClass("ve-active", !!this._meta.isIncludeReferenceSources);
		};
		hkIsIncludeOtherSources();
		this._addHook("meta", "isIncludeReferenceSources", hkIsIncludeOtherSources);

		veE({
			tag: "div",
			clazz: `ve-btn-group ve-mr-2 ve-w-100 ve-flex-v-center ve-mobile-sm__m-1 ve-mobile-sm__mb-2`,
			children: [
				btnSupplements,
				btnAdventures,
				btnPartnered,
				btnHomebrew,
				btnBurger,
				btnOnlyPrimary,
			],
		}).vee.prependTo(wrpStateBtnsOuter);
	}

	_doSetPins_getKeyStateDefault ({k, isAdditive, isExclusive}) {
		if (isAdditive) return this._state[k];
		if (isExclusive) return PILL_STATE__NO;
		return PILL_STATE__IGNORE;
	}

	_doSetPins ({fnIsMatch, isAdditive = false, isExclusive = false, isIntersection = false} = {}) {
		this._proxyAssignSimple(
			"state",
			Object.keys(this._state)
				.mergeMap(k => {
					const isMatch = fnIsMatch(k);

					if (isIntersection) {
						if (isMatch && this._state[k] === PILL_STATE__YES) return {[k]: PILL_STATE__YES};
						return {[k]: this._doSetPins_getKeyStateDefault({k, isAdditive, isExclusive})};
					}

					return {[k]: isMatch ? PILL_STATE__YES : this._doSetPins_getKeyStateDefault({k, isAdditive, isExclusive})};
				}),
		);
	}

	_doSetPinsStandard (opts) {
		this._doSetPins({...opts, fnIsMatch: k => SourceUtil.getFilterGroup(k) === SourceUtil.FILTER_GROUP_STANDARD});
	}

	_doSetPinsPartnered (opts) {
		this._doSetPins({...opts, fnIsMatch: k => SourceUtil.getFilterGroup(k) === SourceUtil.FILTER_GROUP_PARTNERED});
	}

	_doSetPinsUniversesBeyond (opts) {
		this._doSetPins({...opts, fnIsMatch: k => SourceUtil.getFilterGroup(k) === SourceUtil.FILTER_GROUP_UNIVERSES_BEYOND});
	}

	_doSetPinsNonStandard (opts) {
		this._doSetPins({...opts, fnIsMatch: k => SourceUtil.getFilterGroup(k) === SourceUtil.FILTER_GROUP_NON_STANDARD});
	}

	_doSetPinsPrerelease (opts) {
		this._doSetPins({...opts, fnIsMatch: k => SourceUtil.getFilterGroup(k) === SourceUtil.FILTER_GROUP_PRERELEASE});
	}

	_doSetPinsSupplements ({isIncludeUnofficial = false, ...opts} = {}) {
		this._doSetPins({
			...opts,
			fnIsMatch: k => SourceUtil.isCoreOrSupplement(k)
				&& (isIncludeUnofficial || (!SourceUtil.isNonstandardSource(k) && !SourceUtil.isUniversesBeyondSource(k))),
		});
	}

	_doSetPinsAdventures ({isIncludeUnofficial = false, ...opts} = {}) {
		this._doSetPins({
			...opts,
			fnIsMatch: k => SourceUtil.isAdventure(k)
				&& (isIncludeUnofficial || (!SourceUtil.isNonstandardSource(k) && !SourceUtil.isUniversesBeyondSource(k))),
		});
	}

	_doSetPinsHomebrew (opts) {
		this._doSetPins({...opts, fnIsMatch: k => SourceUtil.getFilterGroup(k) === SourceUtil.FILTER_GROUP_HOMEBREW});
	}

	_doSetPinsClassic (opts) {
		this._doSetPins({...opts, fnIsMatch: k => SourceUtil.isClassicSource(k)});
	}

	_doSetPinsOne (opts) {
		this._doSetPins({...opts, fnIsMatch: k => !SourceUtil.isClassicSource(k)});
	}

	_doSetPinsVanilla (opts) {
		this._doSetPins({...opts, fnIsMatch: k => Parser.SOURCES_VANILLA.has(k)});
	}

	_doSetPinsNonUa (opts) {
		this._doSetPins({...opts, fnIsMatch: k => !SourceUtil.isPrereleaseSource(k)});
	}

	_doSetPinsSrd (opts) {
		SourceFilter._SRD_SOURCES = SourceFilter._SRD_SOURCES || new Set([Parser.SRC_PHB, Parser.SRC_MM, Parser.SRC_DMG, Parser.SRC_XPHB, Parser.SRC_XDMG, Parser.SRC_XMM]);

		this._doSetPins({...opts, fnIsMatch: k => SourceFilter._SRD_SOURCES.has(k)});

		const srdFilter = this._filterBox.filters.find(it => it.isSrdFilter);
		if (srdFilter) {
			srdFilter.setValue(MISC_FILTER_VALUE__SRD_5_1, PILL_STATE__YES);
			srdFilter.setValue(MISC_FILTER_VALUE__SRD_5_2, PILL_STATE__YES);
		}

		const basicRulesFilter = this._filterBox.filters.find(it => it.isBasicRulesFilter);
		if (basicRulesFilter) {
			basicRulesFilter.setValue(MISC_FILTER_VALUE__BASIC_RULES_2014, PILL_STATE__IGNORE);
			basicRulesFilter.setValue(MISC_FILTER_VALUE__BASIC_RULES_2024, PILL_STATE__IGNORE);
		}

		// also disable "Reprinted" otherwise some Deities are missing
		const reprintedFilter = this._filterBox.filters.find(it => it.isReprintedFilter);
		if (reprintedFilter) reprintedFilter.setValue("Reprinted", PILL_STATE__IGNORE);
	}

	_doSetPinsBasicRules (opts) {
		SourceFilter._BASIC_RULES_SOURCES = SourceFilter._BASIC_RULES_SOURCES || new Set([Parser.SRC_PHB, Parser.SRC_MM, Parser.SRC_DMG, Parser.SRC_XPHB, Parser.SRC_XDMG, Parser.SRC_XMM]);

		this._doSetPins({...opts, fnIsMatch: k => SourceFilter._BASIC_RULES_SOURCES.has(k)});

		const basicRulesFilter = this._filterBox.filters.find(it => it.isBasicRulesFilter);
		if (basicRulesFilter) {
			basicRulesFilter.setValue(MISC_FILTER_VALUE__BASIC_RULES_2014, PILL_STATE__YES);
			basicRulesFilter.setValue(MISC_FILTER_VALUE__BASIC_RULES_2024, PILL_STATE__YES);
		}

		const srdFilter = this._filterBox.filters.find(it => it.isSrdFilter);
		if (srdFilter) {
			srdFilter.setValue(MISC_FILTER_VALUE__SRD_5_1, PILL_STATE__IGNORE);
			srdFilter.setValue(MISC_FILTER_VALUE__SRD_5_2, PILL_STATE__IGNORE);
		}

		// also disable "Reprinted" otherwise some Deities are missing
		const reprintedFilter = this._filterBox.filters.find(it => it.isReprintedFilter);
		if (reprintedFilter) reprintedFilter.setValue("Reprinted", PILL_STATE__IGNORE);
	}

	static getCompleteFilterSources (ent, {isIncludeBaseSource = false} = {}) {
		const isSkipBaseSource = !isIncludeBaseSource || !ent._baseSource;

		if (!ent.otherSources && !ent.referenceSources) {
			if (isSkipBaseSource) return ent.source;

			return this._getCompleteFilterSources_isIncludedSource(ent._baseSource)
				? [ent.source, ent._baseSource]
				: [ent.source];
		}

		// Avoid `otherSources`/`referenceSources` from e.g. homebrews which are not loaded, and so lack their metadata
		const otherSourcesFilt = (ent.otherSources || [])
			.filter(src => this._getCompleteFilterSources_isIncludedSource(src.source));
		const referenceSourcesFilt = (ent.referenceSources || [])
			.filter(src => this._getCompleteFilterSources_isIncludedSource(src));

		if (!otherSourcesFilt.length && !referenceSourcesFilt.length && isSkipBaseSource) return ent.source;

		const out = [ent.source]
			.concat(otherSourcesFilt.map(src => new SourceFilterItem({item: src.source, isIgnoreRed: true, isOtherSource: true}).getSerialized()))
			.concat(referenceSourcesFilt.map(src => new SourceFilterItem({item: src, isIgnoreRed: true, isReferenceSource: true}).getSerialized()))
		;

		// Base sources should already be filtered
		if (!isSkipBaseSource && this._getCompleteFilterSources_isIncludedSource(ent._baseSource)) out.push(ent._baseSource);

		return out;
	}

	static _getCompleteFilterSources_isIncludedSource (source) {
		return !ExcludeUtil.isExcluded("*", "*", source, {isNoCount: true}) && SourceUtil.isKnownSource(source);
	}

	_doRenderPills_doRenderWrpGroup_getDividerHeaders (group) {
		switch (group) {
			case SourceUtil.FILTER_GROUP_PRERELEASE: return this._doRenderPills_doRenderWrpGroup_getDividerHeaders_groupPrerelease(group);
			case SourceUtil.FILTER_GROUP_HOMEBREW: return this._doRenderPills_doRenderWrpGroup_getDividerHeaders_groupBrew(group);
			default: return super._doRenderPills_doRenderWrpGroup_getDividerHeaders(group);
		}
	}

	_doRenderPills_doRenderWrpGroup_getDividerHeaders_groupPrerelease (group) {
		let dates = [];
		const comp = BaseComponent.fromObject({
			min: 0,
			max: 0,
			curMin: 0,
			curMax: 0,
		});

		const wrpSlider = new ComponentUiUtil.RangeSlider({
			comp,
			propMin: "min",
			propMax: "max",
			propCurMin: "curMin",
			propCurMax: "curMax",
			fnDisplay: val => dates[val]?.str,
		}).get();

		const wrpWrpSlider = veE({
			tag: "div",
			clazz: `"ve-w-100 ve-flex ve-pt-2 ve-pb-5 ve-mb-2 ve-mt-1 ve-fltr-src__wrp-slider`,
			children: [
				wrpSlider,
			],
		}).vee.hide();

		const btnCancel = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-xs ve-btn-default ve-px-1`,
			html: "Cancel",
			click: () => {
				grpBtnsInactive.vee.show();
				wrpWrpSlider.vee.hide();
				grpBtnsActive.vee.hide();
			},
		});

		const btnConfirm = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-xs ve-btn-default ve-px-1`,
			html: "Confirm",
			click: () => {
				grpBtnsInactive.vee.show();
				wrpWrpSlider.vee.hide();
				grpBtnsActive.vee.hide();

				const min = comp._state.curMin;
				const max = comp._state.curMax;

				const allowedDateSet = new Set(dates.slice(min, max + 1).map(it => it.str));
				const nxtState = {};
				Object.keys(this._state)
					.filter(k => SourceUtil.isNonstandardSource(k))
					.forEach(k => {
						const sourceDate = Parser.sourceJsonToDate(k);
						nxtState[k] = allowedDateSet.has(sourceDate) ? PILL_STATE__YES : PILL_STATE__IGNORE;
					});
				this._proxyAssign("state", "_state", "__state", nxtState);
			},
		});

		const btnShowSlider = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-xxs ve-btn-default ve-px-1`,
			html: "Select by Date",
			click: () => {
				grpBtnsInactive.vee.hide();
				wrpWrpSlider.vee.show();
				grpBtnsActive.vee.show();

				dates = Object.keys(this._state)
					.filter(it => SourceUtil.isPrereleaseSource(it))
					.map(it => Parser.sourceJsonToDate(it))
					.filter(Boolean)
					.unique()
					.map(it => ({str: it, date: new Date(it)}))
					.sort((a, b) => SortUtil.ascSortDate(a.date, b.date))
					.reverse();

				comp._proxyAssignSimple(
					"state",
					{
						min: 0,
						max: dates.length - 1,
						curMin: 0,
						curMax: dates.length - 1,
					},
				);
			},
		});

		const btnClear = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-xxs ve-btn-default ve-px-1`,
			html: "Clear",
			click: () => {
				const nxtState = {};
				Object.keys(this._state)
					.filter(k => SourceUtil.isPrereleaseSource(k))
					.forEach(k => nxtState[k] = PILL_STATE__IGNORE);
				this._proxyAssign("state", "_state", "__state", nxtState);
			},
		});

		const grpBtnsActive = veE({
			tag: "div",
			clazz: `ve-flex-v-center ve-btn-group`,
			children: [
				btnCancel,
				btnConfirm,
			],
		}).vee.hide();

		const grpBtnsInactive = veE({
			tag: "div",
			clazz: `ve-flex-v-center ve-btn-group`,
			children: [
				btnClear,
				btnShowSlider,
			],
		});

		const elesDividerHeaders = super._doRenderPills_doRenderWrpGroup_getDividerHeaders(group);
		if (!elesDividerHeaders.length) elesDividerHeaders.push(veE({clazz: "div"}));
		if (elesDividerHeaders.length > 1) throw new Error("Unimplemented!");

		return [
			veE({
				tag: "div",
				clazz: `ve-split-v-center ve-w-100`,
				children: [
					...elesDividerHeaders,
					veE({
						tag: "div",
						clazz: `ve-mb-1 ve-flex-h-right`,
						children: [
							grpBtnsActive,
							grpBtnsInactive,
						],
					}),
				],
			}),
			wrpWrpSlider,
		];
	}

	_doRenderPills_doRenderWrpGroup_getDividerHeaders_groupBrew (group) {
		const btnClear = veE({
			tag: "button",
			clazz: `ve-btn ve-btn-xxs ve-btn-default ve-px-1`,
			html: "Clear",
			click: () => {
				const nxtState = {};
				Object.keys(this._state)
					.filter(k => BrewUtil2.hasSourceJson(k))
					.forEach(k => nxtState[k] = PILL_STATE__IGNORE);
				this._proxyAssign("state", "_state", "__state", nxtState);
			},
		});

		const elesDividerHeaders = super._doRenderPills_doRenderWrpGroup_getDividerHeaders(group);
		if (!elesDividerHeaders.length) elesDividerHeaders.push(veE({clazz: "div"}));
		if (elesDividerHeaders.length > 1) throw new Error("Unimplemented!");

		return [
			veE({
				tag: "div",
				clazz: `ve-split-v-center ve-w-100`,
				children: [
					...elesDividerHeaders,
					veE({
						tag: "div",
						clazz: `ve-mb-1 ve-flex-h-right`,
						children: [
							veE({
								tag: "div",
								clazz: `ve-flex-v-center ve-btn-group`,
								children: [
									btnClear,
								],
							}),
						],
					}),
				],
			}),
		];
	}

	_toDisplay_getMappedEntryVal (entryVal) {
		entryVal = super._toDisplay_getMappedEntryVal(entryVal);
		if (!this._meta.isIncludeReferenceSources) entryVal = entryVal.filter(it => !it.isReferenceSource);
		return entryVal;
	}

	_getPill (item) {
		const displayText = this._getDisplayText(item);
		const displayTextMini = this._getDisplayTextMini(item);

		const dispName = veE({
			tag: "span",
			html: displayText,
		});

		const spc = veE({
			tag: "span",
			clazz: "ve-px-2 ve-fltr-src__spc-pill",
			txt: "|",
		});

		const dispAbbreviation = veE({
			tag: "span",
			html: displayTextMini,
		});

		const btnPill = veE({
			tag: "div",
			clazz: "ve-fltr__pill",
			children: [
				dispAbbreviation,
				spc,
				dispName,
			],
			click: evt => this._getPill_handleClick({evt, item}),
			contextmenu: evt => this._getPill_handleContextmenu({evt, item}),
		});

		this._getPill_bindHookState({btnPill, item});

		this._addHook("uiMeta", "pillDisplayMode", () => {
			dispAbbreviation.vee.toggle(this._uiMeta.pillDisplayMode !== SourceFilter._PILL_DISPLAY_MODE__AS_NAMES);
			spc.vee.toggle(this._uiMeta.pillDisplayMode === SourceFilter._PILL_DISPLAY_MODE__AS_BOTH);
			dispName.vee.toggle(this._uiMeta.pillDisplayMode !== SourceFilter._PILL_DISPLAY_MODE__AS_ABVS);
		})();

		item.searchText = this._isConsolidatedRepresentative(item)
			? this._getConsolidatedSearchText(item)
			: `${Parser.sourceJsonToAbv(item.item || item).toLowerCase()} -- ${displayText.toLowerCase()}`;

		return btnPill;
	}

	getSources () {
		const out = {
			all: [],
		};
		this._items.forEach(it => {
			out.all.push(it.item);
			const group = this._groupFn(it);
			(out[group] ||= []).push(it.item);
		});
		return out;
	}

	getDefaultMeta () {
		// Key order is important, as @filter tags depend on it
		return {
			...super.getDefaultMeta(),
			...SourceFilter._DEFAULT_META,
		};
	}

	getDefaultUiMeta () {
		return {
			...super.getDefaultUiMeta(),
			...SourceFilter._DEFAULT_UI_META,
		};
	}
}
SourceFilter._PILL_DISPLAY_MODE__AS_NAMES = 0;
SourceFilter._PILL_DISPLAY_MODE__AS_ABVS = 1;
SourceFilter._PILL_DISPLAY_MODE__AS_BOTH = 2;
SourceFilter._DEFAULT_META = {
	isIncludeReferenceSources: false,
};
SourceFilter._DEFAULT_UI_META = {
	pillDisplayMode: SourceFilter._PILL_DISPLAY_MODE__AS_NAMES,
};
SourceFilter._PILL_DISPLAY_MODE_LABELS = {
	[SourceFilter._PILL_DISPLAY_MODE__AS_NAMES]: "As Names",
	[SourceFilter._PILL_DISPLAY_MODE__AS_ABVS]: "As Abbreviations",
	[SourceFilter._PILL_DISPLAY_MODE__AS_BOTH]: "As Names Plus Abbreviations",
};
SourceFilter._SRD_SOURCES = null;
SourceFilter._BASIC_RULES_SOURCES = null;
