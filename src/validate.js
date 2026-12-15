import { findArgument, findStructureNbsp, findUnterminatedEscapeRuns, formatList, getArgs, getPluralCats, sortedCats, structureRegEx } from './utils.js';
import { Reporter } from './reporter.js';
import { parse } from '@formatjs/icu-messageformat-parser';

const SELECT = 5;
const PLURAL = 6;
const ARGUMENT = 1;

let reporter;

export function validateLocales({ locales, sourceLocale, keyPattern }, localesReporter) {

	const sourceMessages = locales[sourceLocale].parsed;

	return Object.keys(locales).map((targetLocale) => {

		reporter = localesReporter ?? new Reporter(targetLocale, locales[targetLocale].contents);
		const targetMessages = locales[targetLocale].parsed;
		const checkedKeys = [];

		Object.keys(targetMessages).forEach(key => {

			checkedKeys.push(key);
			const targetMessage = targetMessages?.[key].val;
			const sourceMessage = sourceMessages?.[key]?.val || '';
			const overrides = Array.from(targetMessages?.[key].comment.matchAll(/mfv-(?<override>[a-z]+)/g)).map(m => m.groups.override)


			reporter.config(targetMessages[key], sourceMessages[key]);

			if (!sourceMessage) {
				reporter.error('extraneous', 'Message does not exist in the source locale');
			}
			else {
				if (locales[targetLocale].duplicateKeys.has(key)) reporter.error('duplicate', `Multiple messages named "${key}"`);

				if (keyPattern) {
					const invalid = findInvalidKeyChars(key, keyPattern);
					if (invalid) {
						reporter.error('key', `Key "${key}" contains characters not allowed by the keys pattern: ${[...invalid].map(c => `"${c}"`).join(', ')}`);
					}
				}

				validateMessage({
					targetMessage,
					targetLocale,
					sourceMessage,
					sourceLocale,
					overrides
				}, reporter);
			}
		});

		const missingKeys = Object.keys(sourceMessages).filter(arg => !checkedKeys.includes(arg));

		if (missingKeys.length) {
			missingKeys.forEach((key) => {
				reporter.config(sourceMessages[key], sourceMessages[key]);
				reporter.error('missing', 'Message missing from the target locale')
			})
		}

		return {
			locale: targetLocale,
			issues: reporter.issues || [],
			report: reporter.report,
			parsed: true
		}

	});
}

function checkNbsp(message, reporter) {
	const structure = message.match(structureRegEx)?.join('') || '';
	const nbspPos = structure.indexOf(String.fromCharCode(160));

	if (nbspPos > -1) {
		reporter.error('nbsp', `Message structure contains non-breaking space at position ${nbspPos}`, { column: nbspPos, offset: findStructureNbsp(message), length: 1 });
		return true;
	}
}

// Where in the message a parser error sits, for editors: `offset` and `length` are relative to the message.
const spanOf = (location) => ({ offset: location.start.offset, length: Math.max(location.end.offset - location.start.offset, 1) });

// Whatever the pattern (a string or RegExp) does not match is what is wrong with the key: `[^.]` allows any character but a period.
export function findInvalidKeyChars(key, keyPattern) {
	return [...new Set(key.replace(new RegExp(keyPattern, 'g'), ''))].join('');
}

/**
 * Pass `sourceMessage: undefined` to check a message on its own: the comparison checks
 * (untranslated, argument, option, option-missing, nest-order, split) are skipped and the
 * rest (syntax, braces, other, category, category-missing, nbsp, nest-ideal) still run.

 * Issue details carry `offset` and `length` (relative to the message) alongside `column` where known.
 */
export function validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale, overrides }, msgReporter = reporter) {

  const re = /[\u2000-\u206F\u2E00-\u2E7F\n\r\\'!"#$%&()*+,\-.\/∕:;<=>?@\[\]^_`{|}~]/g; // eslint-disable-line

	const hasSource = sourceMessage !== undefined;

	if (hasSource
		&& sourceLocale
		&& targetLocale.split('-')[0] !== sourceLocale.split('-')[0]
		&& targetMessage.replace(re,'') === sourceMessage.replace(re,'')) {

		if (!overrides?.includes('translated')
			&& sourceMessage
				.replace(structureRegEx, '')
				.replace(re,'')
				.replace(/\s/g, '')) {

			msgReporter.warning('untranslated', 'Message has not been translated');
		}
	}

	// Reported even when it is also why the message does not parse, as that is the cause the author needs to fix.
	for (const { start } of findUnterminatedEscapeRuns(targetMessage)) {
		msgReporter.warning('escape', `Unterminated escape run before "${targetMessage.slice(start + 1, start + 3)}". Close it with another "'".`, { column: start, offset: start, length: 1 });
	}

	let parsedTarget;
	try {
		parsedTarget = Object.freeze(parse(targetMessage, { captureLocation: true, requiresOtherClause: false }));
	}
	catch(e) {
		if ((targetMessage.match(/{/g) || 0).length !== (targetMessage.match(/}/g) || 0).length) {
			msgReporter.error('brace', 'Mismatched braces', { column: e.location.start.column, ...spanOf(e.location) });
		}
		else if (!checkNbsp(targetMessage, msgReporter)) {
			if (e.message === 'EXPECT_SELECT_ARGUMENT_OPTIONS') {
				msgReporter.error('parse', `Expected "," but "${e.originalMessage.substr(e.location.start.column, 1)}" found`, { column: e.location.start.column - 1, ...spanOf(e.location) });
			}
			else {
				const near = `at or near: ${targetMessage.slice(e.location.start.offset, Math.max(e.location.end.offset, e.location.start.offset + 4))}`;
				msgReporter.error('parse', `${e.message} ${near}`, { column: e.location.start.column - 1, ...spanOf(e.location) });
			}
		}
	}

	if (parsedTarget) {

		const targetTokens = parsedTarget;
		let sourceTokens;

		if (hasSource) {
			try {
				sourceTokens = parse(sourceMessage, { requiresOtherClause: false });
			}
			catch(e) {
				msgReporter.error('source', 'Failed to parse source message');
				return;
			}
		}

		const checkCases = (target, msg) => {
			target?.forEach(part => {
				if ([SELECT, PLURAL].includes(part.type)) {
					if (!part.options.other) {
						msgReporter.error('other', 'Missing "other" option');
					}

					if (part.type === PLURAL) {
						const supportedCats = getPluralCats(targetLocale, part.pluralType);
						const cats = Object.keys(part.options);
						const missingCats = supportedCats.filter(c => c !== 'other' && !cats.includes(c));

						if (missingCats.includes('one') && cats.includes('=1')) {
							// locales where `one` can match something other than 1
							const oneIsNot1Regex = /^(fr|da|hi|pt(?!-pt))(-?|$)/;
							if (!oneIsNot1Regex.test(targetLocale)) {
								missingCats.splice(missingCats.indexOf('one'), 1);
							}
						}

						if (missingCats.length) msgReporter.warning('category-missing', `Missing ${missingCats.length === 1 ? 'category' : 'categories'} ${formatList(sortedCats.filter(c => missingCats.includes(c)).map(i => `"${i}"`))}`);
						const unsupportedCats = cats.filter(c => !/^=\d+$/.test(c) && !supportedCats.includes(c));

						unsupportedCats.forEach(cat => {
							const column = part.options[cat].location.start.offset;
							const offset = msg.lastIndexOf(cat, column);
							msgReporter.error('category', `Unsupported category "${cat}". Locale supports "${supportedCats.join('", "')}", and explicit keys like "=0".`, { column, ...(offset === -1 ? {} : { offset, length: cat.length }) });
						});
					}

					Object.values(part.options).forEach(o => {
						checkCases(o.value, msg);
					});
				}
			});
		};

		checkCases(parsedTarget, targetMessage);

		const targetMap = _map(targetTokens);

		if (sourceTokens) {
			const srcArgs = new Set(getArgs(sourceTokens).map(e => e.join('')));
			const tgtArgs = new Set(getArgs(targetTokens).map(e => e.join('')));

			const argDiff = Array.from(tgtArgs).filter(arg => !Array.from(srcArgs).includes(arg));

			const badArgPos = targetMessage.indexOf(argDiff[0]);
			if (argDiff.length) {
				const firstBad = findArgument(targetTokens, argDiff[0].slice(0, -1), Number(argDiff[0].slice(-1)));
				msgReporter.error('argument', `Unrecognized ${argDiff.length === 1 ? 'argument' : 'arguments'} ${formatList(argDiff.map(i => `"${i.slice(0, -1)}"`))}. Source message uses ${formatList([...new Set([...srcArgs].map(a => a.slice(0, -1)))].map(i => `"${i}"`))}.`, { column: badArgPos, ...(firstBad ? spanOf(firstBad.location) : {}) });
			}
		}

		checkNbsp(targetMessage, msgReporter);

		if (sourceTokens) {
			const sourceMap = _map(sourceTokens);

			if (targetMap.cases.join(',') !== sourceMap.cases.join(',')) {

				const cleanTargetCases = targetMap.cases.map(c => c.replace(/.+(?<=\|(6(ordinal|cardinal))\|).*/, ''));
				const cleanSourceCases = sourceMap.cases.map(c => c.replace(/.+(?<=\|(6(ordinal|cardinal))\|).*/, ''));

				const extraOptions = cleanTargetCases.filter(arg => !cleanSourceCases.includes(arg));
				extraOptions.forEach(o => {
					msgReporter.error('option', `Unrecognized option "${o.replace(/.+\|5undefined\|/, '')}". Argument uses ${formatList(cleanSourceCases.map(o => `"${o.replace(/.+\|5undefined\|/, '')}"`))}.`);
				});

				const missingOptions = cleanSourceCases.filter(arg => !cleanTargetCases.includes(arg));
				missingOptions.forEach(o => {
					o = o.replace(/.+\|5undefined\|/, '');
					o !== 'other' && msgReporter.error('option-missing', `Missing option "${o}"`);
				});

				if (targetMap.nested && targetMap.cases.length === sourceMap.cases.length) {
					// TODO: better identify case order vs nesting order
					msgReporter.warning('nest-order', 'Nesting order does not match source');
				}
			}
		}

		const firstPlural = targetMap.cases.findIndex(i => i.match(/^.+\|(6(ordinal|cardinal))\|/)) + 1;
		const lastSelect = targetMap.cases.findLastIndex(i => i.match(/^.+\|5undefined\|/)) + 1;

		if (targetMap.nested && firstPlural && lastSelect && firstPlural < lastSelect) {
			msgReporter.warning('nest-ideal', '"plural" and "selectordinal" should always nest inside "select"');
		}

		if (sourceTokens && targetTokens.length > 1) {
			if (targetLocale == sourceLocale && targetTokens.find((token) => typeof token !== 'string' && [PLURAL, SELECT].includes(token.type))) {
				msgReporter.warning('split','Message split by complex argument')
			}
		}
	}
}

export function parseLocales(locales, useJSONObj) {
	return locales.reduce((acc, { contents, file }) => {
		const locale = file.split('.')[0];
		acc[locale] = {
			contents,
			duplicateKeys: new Set(),
			parsed: {},
			file
		};

		const regex = useJSONObj
			? /("(?<realKey>.*)"(\s*):(\s*)\{)*\s+(?<keyQuote>["'`]?)(?<key>.*?)\k<keyQuote>(?<keySpace>\s*):(?<valSpace>\s*)(?<valQuote>["'`])(?<val>(?:[^\\]|\\[\s\S])*?)\k<valQuote>(?!\s?([\w\p{L}]|\k<valQuote>))(?<comma>,?)(?<comment>.*)/gv
			//[                               ][  ][         "       ][   key   ][     "    ][             ][:][             ][        "       ][     value    ][                    "                    ][     ,    ][ // comment ]
			: /\s+(?<keyQuote>["'`]?)(?<key>.*?)\k<keyQuote>(?<keySpace>\s*):(?<valSpace>\s*)(?<valQuote>["'`])(?<val>(?:[^\\]|\\[\s\S])*?)\k<valQuote>(?!\s?([\w\p{L}]|\k<valQuote>))(?<comma>,?)(?<comment>.*)/gv;
			//[  ][         "       ][   key   ][     "    ][             ][:][             ][        "       ][     value    ][                    "                    ][     ,    ][ // comment ]

		const matches = Array.from(contents.matchAll(regex));

		let findContext = false;
		let findValue = false;

		matches.forEach(match => {

			if (useJSONObj) {
				if (findContext && match.groups.key === 'context') {
					acc[locale].parsed[findContext].comment = match.groups.val;
					findContext = false;
					return;
				}

				if (findValue && match.groups.key === 'translation') {
					acc[locale].parsed[findValue].val = match.groups.val;
					findValue = false;
					return;
				}

				if (match.groups.realKey) {

					if (match.groups.key === 'translation') {
						findContext = match.groups.realKey;
					}
					if (match.groups.key === 'context') {
						match.groups.comment = match.groups.val;
						findValue = match.groups.realKey;
					}

					match.groups.key = match.groups.realKey;
				}
			}

			if (!acc[locale].parsed[match.groups.key]) {
				acc[locale].parsed[match.groups.key] = Object.assign(String(match[0]), match.groups);
			}
			else {
				acc[locale].duplicateKeys.add(match.groups.key);
			}
		});
		return acc;
	}, {});
}

function _map(ast, partsMap = { nestIdeal: false, arguments: new Set(), cases: [], messageTokens: [] }) {
	//console.log(ast);
	//console.log(JSON.stringify(partsMap, null, '\t'));
	ast.forEach(token => {

		if (typeof token !== 'string') {

			if (token.type === ARGUMENT) {
				partsMap.arguments.add(token.value);
			}

			if (token.options) {

				if (partsMap.cases.length) {
					partsMap.nested = true;
				}

				Object.entries(token.options).forEach(([k, option]) => {
					switch (token.type) {
					case SELECT:
					case PLURAL:
						partsMap.cases.push(`${token.value}|${token.type}${token.pluralType}|${k}`);
						break;
					}

					_map(option.value, partsMap);
				});
			}
		}
		else {
			partsMap.messageTokens.push(token);
		}

	});

	return partsMap;
}
