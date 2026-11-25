import { readdir, writeFile } from 'node:fs/promises';
import { env, stderr } from 'node:process';
import { formatList, getConfig } from './src/utils.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultLocales = ['ar', 'ca', 'cy', 'da', 'de', 'en', 'en-gb', 'es', 'es-es', 'fr', 'fr-ca', 'fr-fr', 'ga', 'haw', 'hi', 'ja', 'ko', 'mi', 'nl', 'pl', 'pt', 'ru', 'sv', 'th', 'ur', 'tr', 'vi', 'zh-cn', 'zh-tw'];
const defaultLocaleMap = { 'fr-on': 'fr-ca' };

const SAVE_PATH = fileURLToPath(new URL('./src/locale-data.js', import.meta.url));

function getDelimiters(locale) {
	let delimiters;
	const lang = locale.split('-')[0];
	try {
		delimiters = cldr.extractDelimiters(locale);
	} catch(err) {
		delimiters = cldr.extractDelimiters(lang);
	}

	switch (lang) {
	case 'haw':
		delimiters.apostrophe = "'";
		break;
	default:
		delimiters.apostrophe = '’';
		break;
	}

	return delimiters
}

let cldr;
await (async() => {
	let contents = `import localeData from './locale-data-default.js';\nexport default localeData;\n`;

	const config = await getConfig();
	const localeMap = config.localeMap || defaultLocaleMap;

	let locales = env.MFV_LOCALES?.split(',') ?? config.locales;
	locales ??= config.path && (await readdir(join(dirname(config.__configPath), config.path)).catch(() => {}))?.map(f => f.split('.')[0]);
	locales ??= defaultLocales;
	const nonDefaultLocales = locales?.filter(l => !defaultLocales.includes(localeMap[l] ?? l));

	if (nonDefaultLocales?.length) {
		let cldrImport;
		try {
			cldrImport = await import('cldr');
		} catch(e) {
			stderr.write(`\n\nSome configured locales (${formatList(nonDefaultLocales.map(l => `"${l}"`))}) require the 'cldr' package: npm i -D cldr\n\n`);
			process.exitCode = 1;
			return;
		}
		cldr = (cldrImport).default;
		const data = {};

		nonDefaultLocales.forEach(locale => {
			try {
				locale = Intl.getCanonicalLocales(locale.trim().toLowerCase())[0];
			} catch(e) {
				stderr.write(e.message);
				process.exit(1);
			}
			data[locale] = {};
			data[locale].delimiters = getDelimiters(locale);
		});

		contents = `import defaultLocaleData from './locale-data-default.js';\nexport default { ...defaultLocaleData, ...${JSON.stringify(data, null, '\t')}}\n`;
	}
	await writeFile(SAVE_PATH, contents);
})();
