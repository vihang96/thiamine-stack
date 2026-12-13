import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

// Limit content reads to ordinary test sources. Never evaluate a repository's configuration.
function testSource(name) {
	return (
		/\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|cs|php|swift|exs?|scala|sh|bats)$/i.test(name) &&
		/(?:^|[./_-])(?:tests?|specs?|__tests__|evals?|benchmarks?)(?:[./_-]|$)|(?:Test|Spec)s?\./.test(
			name,
		)
	)
}
const normalize = (text) => text.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
const stem = (word) => word.replace(/([^s])s$/, '$1')

export function discoverChecks(goal, tracked) {
	const terms = [...new Set((normalize(goal).match(/[\p{L}\d]{3,}/gu) || []).map(stem))].slice(
		0,
		48,
	)
	if (!terms.length) return []
	tracked ??= execFileSync('git', ['ls-files', '-z'], { maxBuffer: 64 * 1024 ** 2 })
		.toString()
		.split('\0')
	const pattern = new RegExp('(?<![\\p{L}\\d])(?:' + terms.join('|') + ')s?(?![\\p{L}\\d])', 'gu')
	const hits = (text) => new Set((normalize(text).match(pattern) || []).map(stem))
	const documents = []
	let total = 0
	const frequency = new Map()
	let budget = 128 * 1024 ** 2
	for (const name of tracked.filter(testSource)) {
		const info = fs.lstatSync(name, { throwIfNoEntry: false })
		if (!info?.isFile() || fs.realpathSync(name) !== path.resolve(name)) continue
		total++
		const key = hits(name)
		let body = ''
		if (info.size <= Math.min(budget, 1024 ** 2)) {
			budget -= info.size
			body = fs.readFileSync(name, 'utf8')
		}
		const all = hits(body)
		for (const term of key) all.add(term)
		const titles = []
		if (!all.size) continue
		let last = 0,
			line = 1
		for (const match of body.matchAll(
			/^[ \t]*(?:(?:it|test|describe|context|specify)\s*[.(]|(?:async )?(?:def |fn |func |function )test|(?:public |private )?void ).{0,240}/gim,
		)) {
			const found = hits(match[0])
			if (!found.size) continue
			line += body.slice(last, match.index).split('\n').length - 1
			last = match.index
			titles.push({ found, line })
		}
		const labels = new Set([...key, ...titles.flatMap((t) => [...t.found])])
		for (const term of labels) frequency.set(term, (frequency.get(term) ?? 0) + 1)
		documents.push({ name, key, labels, all, titles })
	}
	// A match within a single behavior carries more weight than scattered mentions.
	const score = (set) =>
		[...set].reduce((s, t) => s + Math.log((total + 2) / ((frequency.get(t) ?? 0) + 1)), 0)
	return documents
		.map(({ name, key, labels, all, titles }) => {
			let peak = 0,
				line
			for (const { found, line: number } of titles) {
				const value = score(found)
				if (value > peak) {
					peak = value
					line = number
				}
			}
			return { name, line, score: score(key) + score(labels) + peak + score(all) / 2 }
		})
		.filter((r) => r.score > 0)
		.sort((a, b) => b.score - a.score || a.name.length - b.name.length)
		.slice(0, 8)
}
