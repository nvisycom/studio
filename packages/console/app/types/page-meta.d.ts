declare module "#app" {
	interface PageMeta {
		/** The category the app header names the page by, as an i18n key. */
		pageCategory?: string;
		/** Widens the sign-in layout's column, for a page with more than a form. */
		authWide?: boolean;
	}
}

export {};
