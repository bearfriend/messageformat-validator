import { parseLocales, validateLocales, validateMessage } from '../src/validate.js';
import { Reporter } from '../src/reporter.js';
import { expect } from 'chai';

describe('validate', () => {

	let reporter, sourceLocale, targetLocale;
	beforeEach(() => {
		sourceLocale = 'en';
		targetLocale = 'en-gb';
		reporter = new Reporter(targetLocale);
	});

	describe('validateMessage', () => {

		// untranslated

		it('generates no issues with identical same-language messages', () => {
			const sourceMessage = 'An {arg}';
			const targetMessage = 'An {arg}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(0);
		});

		it('generates an "untranslated" warning when messages are the same and languages are different', () => {
			targetLocale = 'es-mx';
			const sourceMessage = 'An {arg}';
			const targetMessage = 'An {arg}';
			reporter.config(targetMessage, sourceMessage, 'key');
			reporter._config.locale = targetLocale;
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('untranslated');
			expect(reporter.issues[0].level).to.equal('warning');
			expect(reporter.issues[0].msg).to.equal('Message has not been translated');
		});

		// category

		it('generates a "category-missing" warning when a target message is missing supported plural categories', () => {
			targetLocale = 'cy-gb';
			const sourceMessage = '{a, plural, one {} other {}}';
			const targetMessage = '{a, plural, other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			reporter._config.locale = targetLocale;
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('category-missing');
			expect(reporter.issues[0].level).to.equal('warning');
			expect(reporter.issues[0].msg).to.equal('Missing categories "zero", "one", "two", "few", and "many"');
		});

		it('does not generate a "category-missing" warning for `one` in a target locale where `one` can only match 1 and `=1` exists', () => {
			targetLocale = 'es';
			const sourceMessage = '{a, plural, =1 {} other {}}';
			const targetMessage = '{a, plural, =1 {} other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			reporter._config.locale = targetLocale;
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('category-missing');
			expect(reporter.issues[0].level).to.equal('warning');
			expect(reporter.issues[0].msg).to.equal('Missing category "many"');
		});

		it('generates "category" errors when a target message uses unsupported plural categories', () => {
			const sourceMessage = '{a, plural, one {} other {}}';
			const targetMessage = '{a, plural, =1 {} one {} two {} few {} many {} other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);

			expect(reporter.issues.length).to.equal(3);

			expect(reporter.issues[0].type).to.equal('category');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Unsupported category "two". Locale supports "one", "other", and explicit keys like "=0".');

			expect(reporter.issues[1].type).to.equal('category');
			expect(reporter.issues[1].level).to.equal('error');
			expect(reporter.issues[1].msg).to.equal('Unsupported category "few". Locale supports "one", "other", and explicit keys like "=0".');

			expect(reporter.issues[2].type).to.equal('category');
			expect(reporter.issues[2].level).to.equal('error');
			expect(reporter.issues[2].msg).to.equal('Unsupported category "many". Locale supports "one", "other", and explicit keys like "=0".');
		});

		it('generates "category" errors when a target message uses nested unsupported plural categories', () => {
			const sourceMessage = '{a, plural, one {} other {}}';
			const targetMessage = '{a, plural, one {{a, plural, one {} two {} other {}}} other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);

			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('category');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Unsupported category "two". Locale supports "one", "other", and explicit keys like "=0".');
		});

		// split

		it('generates a "split" error when a source message is split by a complex argument', () => {
			targetLocale = 'en';
			const sourceMessage = '{a, plural, one {} other {}} b';
			const targetMessage = '{a, plural, one {} other {}} b';
			reporter.config(targetMessage, sourceMessage, 'key');
			reporter._config.locale = targetLocale;
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('split');
			expect(reporter.issues[0].level).to.equal('warning');
			expect(reporter.issues[0].msg).to.equal('Message split by complex argument');
		});

		// arg

		it('generates an "argument" error with unrecognized argument', () => {
			const sourceMessage = 'An {arg} {arg} {arg2, plural, one {{arg2}} other {}}';
			const targetMessage = 'An {arG} {arg} {arg2}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(3);
			expect(reporter.issues[0].type).to.equal('argument');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Unrecognized argument "arG". Source message uses "arg" and "arg2".');
		});

		it('does not generate an "argument" error with repeat arguments', () => {
			const sourceMessage = '{groupAmount, plural, one {{arg1}} other {{arg1}}}';
			const targetMessage = '{groupAmount, plural, zero {{arg1}} one {{arg1}} two {{arg1}} few {{arg1}} many {{arg1}} other {{arg1}}}'
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale: 'ar', sourceMessage, sourceLocale }, reporter);
			console.log(reporter.issues);
			expect(reporter.issues.length).to.equal(0);
		});

		// brace

		it('does not generate a "brace" error with parseable mismatched braces', () => {
			const sourceMessage = 'An {arg}';
			const targetMessage = 'An {arg}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(0);
		});

		it('generates a "brace" error with unparseable mismatched braces', () => {
			const sourceMessage = '{a, plural, one {An {arg}} other {{a} args}}';
			const targetMessage = '{a, plural, one {An {arg} other {{a} args}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('brace');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Mismatched braces');
		});

		it('does not generate a "brace" error with escaped mismatched braces', () => {
			const sourceMessage = '{a, plural, one {An {arg}} other {}}';
			const targetMessage = '{a, plural, one {An {arg}\'}\'} other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(0);
		});

		// option

		it('generates "option" errors with unrecognized options in select arguments', () => {
			const sourceMessage = '{a, select, b {} other {}}';
			const targetMessage = '{a, select, b {} c {} d {} other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);

			expect(reporter.issues.length).to.equal(2);

			expect(reporter.issues[0].type).to.equal('option');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Unrecognized option "c". Argument uses "b" and "other".');

			expect(reporter.issues[1].type).to.equal('option');
			expect(reporter.issues[1].level).to.equal('error');
			expect(reporter.issues[1].msg).to.equal('Unrecognized option "d". Argument uses "b" and "other".');
		});



		it('generates an "option-missing" error with missing options in select arguments', () => {
			const sourceMessage = '{a, select, b {} other {}}';
			const targetMessage = '{a, select, other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('option-missing');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Missing option "b"');
		});

		// nbsp

		it('generates an "nbsp" error with non-breaking space in the messageformat structure', () => {
			const sourceMessage = '{a, select, a {} other {}}';
			const targetMessage = '{a, select,\u00A0a {} other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);

			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('nbsp');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Message structure contains non-breaking space at position 11');
		});

		// nest

		it('generates a "nest-order" error with mismatched complex argument order', () => {
			const sourceMessage = '{a, select, other {{b, select, other {}}}}';
			const targetMessage = '{b, select, other {{a, select, other {}}}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('nest-order');
			expect(reporter.issues[0].level).to.equal('warning');
			expect(reporter.issues[0].msg).to.equal('Nesting order does not match source');
		});

		it.skip('does not generate a "nest-order" error with non-nested messages', () => {
			const sourceMessage = '{a, select, other {}} {b, select, other {}}';
			const targetMessage = '{b, select, other {}} {a, select, other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			console.log(reporter);
			expect(reporter.issues.length).to.equal(0);
		});

		it('generates a "nest-ideal" error with select inside plural', () => {
			const sourceMessage = `{outcomes, select,
						competencies {{num, plural,
							one {Remove lower-level competency?}
							other {Remove lower-level competencies?}
						}}
						expectations {{num, plural,
							one {Remove lower-level expectation?}
							other {Remove lower-level expectations?}
						}}
						objectives {{num, plural,
							one {Remove lower-level objective?}
							other {Remove lower-level objectives?}
						}}
						outcomes {{num, plural,
							one {Remove lower-level outcome?}
							other {Remove lower-level outcomes?}
						}}
						standards {{num, plural,
							one {Remove lower-level standard?}
							other {Remove lower-level standards?}
						}}
						other {{num, plural,
							one {Remove lower-level standard?}
							other {Remove lower-level standards?}
						}}
					}`;
			const targetMessage = `{outcomes, select,
						competencies {{num, plural,
							one {Remove lower-level competency?}
							other {Remove lower-level competencies?}
						}}
						expectations {{num, plural,
							one {Remove lower-level expectation?}
							other {Remove lower-level expectations?}
						}}
						objectives {{num, plural,
							one {Remove lower-level objective?}
							other {Remove lower-level objectives?}
						}}
						outcomes {{num, plural,
							one {Remove lower-level outcome?}
							other {Remove lower-level outcomes?}
						}}
						standards {{num, plural,
							one {Remove lower-level standard?}
							other {Remove lower-level standards?}
						}}
						other {{num, plural,
							one {Remove lower-level standard?}
							other {Remove lower-level standards?}
						}}
					}`;
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('nest-ideal');
			expect(reporter.issues[0].level).to.equal('warning');
			expect(reporter.issues[0].msg).to.equal('"plural" and "selectordinal" should always nest inside "select"');
		});

		// other

		it('generates an "other" error with missing other case', () => {
			const sourceMessage = '{a, select, b {}}';
			const targetMessage = '{a, select, b {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);

			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('other');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Missing "other" option');
		});

		it('generates an "other" error with missing nested other case', () => {
			const sourceMessage = '{a, select, other {{c, select, b {}}}}';
			const targetMessage = '{a, select, other {{c, select, b {}}}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);

			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('other');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Missing "other" option');
		});

		// parse

		it('generates a "parse" error with an unparseable target message', () => {
			const sourceMessage = '{a, select, b {}}';
			const targetMessage = '{a, select b {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('parse');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Expected "," but "b" found');
		});

		// source

		it('generates a "source" error an unparseable source message', () => {
			const sourceMessage = '{a, select other {}}';
			const targetMessage = '{a, select, other {}}';
			reporter.config(targetMessage, sourceMessage, 'key');
			validateMessage({ targetMessage, targetLocale, sourceMessage, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('source');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Failed to parse source message');
		});

	});

	describe('validateLocales', () => {

		// extraneous

		it('generates an "extraneous" error with unexpected message in target locale', () => {
			const sourceMessage = '{a, select, other {}}';
			const targetMessage = '{a, select, other {}}';
			const locales = parseLocales([{
				file: `${targetLocale}.json`,
				contents: JSON.stringify({
					a: targetMessage,
					b: targetMessage
				}, null, '\t')
			},
			{
				file: `${sourceLocale}.json`,
				contents: JSON.stringify({
					a: sourceMessage
				}, null, '\t')
			}]);

			validateLocales({ locales, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('extraneous');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Message does not exist in the source locale');
		});

		// key

		const keyLocales = (key) => parseLocales([{
			file: `${sourceLocale}.json`,
			contents: JSON.stringify({ [key]: 'An {arg}' }, null, '\t')
		}]);

		it('generates a "key" error when a key contains characters its pattern does not match', () => {
			validateLocales({ locales: keyLocales('a.b.c'), sourceLocale, keyPattern: '[^\\.]' }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('key');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Key "a.b.c" contains characters not allowed by the keys pattern: "."');
		});

		it('does not generate a "key" error when a key is fully matched by its pattern', () => {
			validateLocales({ locales: keyLocales('abc'), sourceLocale, keyPattern: /[^.]/ }, reporter);
			expect(reporter.issues.length).to.equal(0);
		});

		it('does not check keys without a pattern', () => {
			validateLocales({ locales: keyLocales('a.b'), sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(0);
		});

		// missing

		it('generates a "missing" error with missing message in the target locale', () => {
			const sourceMessage = '{a, select, other {}}';
			const targetMessage = '{a, select, other {}}';
			const locales = parseLocales([{
				file: `${targetLocale}.json`,
				contents: JSON.stringify({
					a: targetMessage
				}, null, '\t')
			},
			{
				file: `${sourceLocale}.json`,
				contents: JSON.stringify({
					a: sourceMessage,
					b: sourceMessage
				}, null, '\t')
			}]);

			validateLocales({ locales, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('missing');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Message missing from the target locale');
		});

		// duplicate-keys

		it('generates a "duplicate-keys" error with duplicate messages in the target locale', () => {
			const sourceMessage = '{a, select, other {}}';
			const targetMessage = '{a, select, other {}}';
			const locales = parseLocales([{
				file: `${targetLocale}.json`,
				contents: `{
          "a": "${sourceMessage}",
          a: "${sourceMessage}"
        }`
			},
			{
				file: `${sourceLocale}.json`,
				contents: `{
          "a": "${targetMessage}"
        }`
			}]);

			validateLocales({ locales, sourceLocale }, reporter);
			expect(reporter.issues.length).to.equal(1);
			expect(reporter.issues[0].type).to.equal('duplicate');
			expect(reporter.issues[0].level).to.equal('error');
			expect(reporter.issues[0].msg).to.equal('Multiple messages named "a"');
		});

	});

	describe('parseLocales', () => {

		it('correctly parses a value that is a double backslash (\\\\)', () => {
			const locales = parseLocales([{
				file: 'en.json',
				contents: `{
  "intl-common:characters:backslash": "\\\\", // short name or description of the "\\" character
}`
			}]);

			expect(locales['en'].parsed['intl-common:characters:backslash']).to.exist;
			expect(locales['en'].parsed['intl-common:characters:backslash'].val).to.equal('\\\\');
			expect(locales['en'].parsed['intl-common:characters:backslash'].comment).to.equal(' // short name or description of the "\\" character');
		});

	});
});
