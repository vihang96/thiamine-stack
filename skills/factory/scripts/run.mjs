#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { stripVTControlCharacters } from 'node:util'
import { summarize } from './trials.mjs'
import { discoverChecks } from './discover.mjs'

const hash = (data) => createHash('sha256').update(data).digest('hex')
const git = (...args) => execFileSync('git', args, { maxBuffer: 64 * 1024 ** 2 })
const readGit = (...args) =>
	git(...args)
		.toString()
		.trim()
const files = (...args) =>
	git('ls-files', '-z', ...args)
		.toString()
		.split('\0')
		.filter(Boolean)
const print = (value) => console.log(JSON.stringify(value, null, 2))

function requireThat(condition, message) {
	if (!condition) throw new Error(message)
}

function snapshot() {
	const head = readGit('rev-parse', 'HEAD')
	const digest = createHash('sha256').update(head)
	digest.update(git('diff', '--binary', '--no-ext-diff', '--no-textconv', 'HEAD'))
	for (const name of files('--others', '--exclude-standard')) {
		const stat = fs.lstatSync(name)
		const data = stat.isSymbolicLink() ? fs.readlinkSync(name) : fs.readFileSync(name)
		digest.update(JSON.stringify([name, stat.mode, hash(data)]))
	}
	return { head, tree: digest.digest('hex') }
}

// Rank leads, never copy repository text into the run record.
function termsFor(goal) {
	return [...new Set(goal.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu))]
		.filter(
			(word) =>
				!/^(the|this|that|and|for|from|with|make|fix|how|can|our|are|when|into|use|what|why|does|please)$/.test(
					word,
				),
		)
		.slice(0, 16)
}

function locate(goal) {
	const terms = termsFor(goal)
	const results = []
	for (const entry of fs.readdirSync('.', { withFileTypes: true })) {
		const repo = entry.name
		if (!entry.isDirectory() || repo.startsWith('.') || !fs.existsSync(path.join(repo, '.git')))
			continue
		const scan = spawnSync('git', ['-C', repo, 'ls-files', '-z'], {
			encoding: 'utf8',
			timeout: 10000,
			maxBuffer: 64 * 1024 ** 2,
		})
		if (scan.status !== 0) {
			results.push({ repo, error: 'could not read tracked paths', score: -1 })
			continue
		}
		const paths = scan.stdout.split('\0').filter(Boolean)
		const matches = rank(paths, terms)
		const score =
			(matches[0]?.hits ?? 0) + terms.filter((t) => repo.toLowerCase().includes(t)).length
		results.push({ repo, score, paths: matches.slice(0, 3).map((match) => match.name) })
	}
	return print(results.sort((a, b) => b.score - a.score))
}

function rank(tracked, terms) {
	const names = tracked.map((name) => {
		const lower = name.toLowerCase()
		return { name, hits: terms.filter((t) => lower.includes(t)).length }
	})
	return names
		.filter((x) => x.hits)
		.sort((a, b) => b.hits - a.hits || a.name.length - b.name.length)
}

function discover(goal) {
	const terms = termsFor(goal)
	const tracked = files()
	const checks = discoverChecks(goal, tracked)
	const search =
		terms.length &&
		spawnSync('git', ['grep', '-ilzI', '-F', ...terms.flatMap((t) => ['-e', t]), '--'], {
			encoding: 'utf8',
			timeout: 15000,
			maxBuffer: 16 * 1024 ** 2,
		})
	const content = search && search.status === 0 ? search.stdout.split('\0').filter(Boolean) : []
	const matches = rank(tracked, terms)
	const leads = [...new Set([...matches.map((x) => x.name), ...content])]
	return {
		head: readGit('rev-parse', 'HEAD'),
		branch: readGit('branch', '--show-current'),
		changes: readGit('status', '--short').split('\n').filter(Boolean).slice(0, 20),
		guidance: tracked.filter((p) =>
			/^(AGENTS\.md|CLAUDE\.md|CONTRIBUTING\.md|README\.md|Makefile|package\.json|pyproject\.toml|Cargo\.toml|go\.mod)$/.test(
				p,
			),
		),
		paths: leads.slice(0, 12),
		searchError:
			search && ![0, 1].includes(search.status) ? 'content search incomplete' : undefined,
		checks: checks.map((r) => r.name),
		locations: Object.fromEntries(checks.filter((r) => r.line).map((r) => [r.name, r.line])),
		recent: terms.length
			? readGit('log', '-5', '--oneline', '-i', '-E', '--grep=' + terms.join('|'))
					.split('\n')
					.filter(Boolean)
			: [],
	}
}

// Match runner summaries, not mentions of skipped work in test names or application logs.
function incomplete(output) {
	return stripVTControlCharacters(output)
		.split(/\r?\n/)
		.some((raw) => {
			const line = raw.trim()
			return (
				/^(?:#|ℹ) (?:tests 0|(?:skipped|todo|cancelled) [1-9]\d*)$/.test(line) ||
				/^No test(?: files|s) found\b/i.test(line) ||
				/^Tests(?:\s+|:\s*).*?\b[1-9]\d* (?:skipped|todo|pending)\b/i.test(line)
			)
		})
}

function execute(argv, expected, trials, verify) {
	// Inherited node:test context silently disables a nested test command.
	const env = { ...process.env }
	delete env.NODE_TEST_CONTEXT
	const result = spawnSync(argv[0], argv.slice(1), {
		env,
		timeout: 300000,
		maxBuffer: 16 * 1024 ** 2,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
	})
	const output = (result.stdout || '') + (result.stderr || '')
	let counts
	if (trials) {
		if (!result.error && result.status === 0) {
			try {
				counts = summarize(JSON.parse(result.stdout))
			} catch {
				process.stderr.write(
					'Invalid trial report. Check each group, trial ID, boolean outcome and plan.\n',
				)
			}
		}
		if (result.stderr) process.stderr.write(result.stderr)
	} else process.stderr.write(output)
	const error =
		result.error?.code ||
		result.signal ||
		(verify && result.status === 0 && incomplete(output) ? 'incomplete test run' : null)
	const ok =
		!error &&
		(!trials || !!counts) &&
		!!output.trim() &&
		(expected ? result.status === 1 && output.includes(expected) : result.status === 0)
	return {
		argv,
		exit: result.status,
		error,
		outputSha256: hash(output),
		counts,
		ok,
	}
}

const next = {
	discover:
		'pre-implementation: trace the symptom and run red before editing, or evaluate for a read-only decision',
	reproduced: 'implement in this worktree, then verify with a separate guard',
	verified:
		'post-implementation: check coverage of the requested outcome and disclose untested surfaces',
	evaluated: 'interpret the evidence and guard failures, report the decision and limits',
}

function run(args) {
	const brief = args[0] === '--brief'
	if (brief) args.shift()
	const [action, key, ...rest] = args
	requireThat(
		key?.trim() || action === 'list',
		'locate GOAL | start GOAL | list | status ID | red ID PROBE FAILURE -- CMD | verify ID -- GUARD | evaluate ID -- CMD | trials ID -- CMD',
	)
	if (action === 'locate') {
		requireThat(!rest.length, 'quote the goal as one argument')
		return locate(key)
	}
	process.chdir(readGit('rev-parse', '--show-toplevel'))
	const gitDir = readGit('rev-parse', '--absolute-git-dir')
	const storage = path.join(gitDir, 'thiamine', 'factory')
	const scratch = path.join(os.tmpdir(), 'thiamine-' + hash(gitDir))
	// Keep using the same record when a later check can write Git metadata.
	let dir = fs.existsSync(scratch) ? scratch : storage
	try {
		fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
	} catch (error) {
		if (!['EPERM', 'EACCES', 'EROFS'].includes(error.code)) throw error
		dir = scratch
		fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
	}
	if (dir === scratch) {
		const info = fs.lstatSync(dir)
		requireThat(
			info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o077),
			'unsafe scratch directory',
		)
	}
	if (action === 'list') {
		return print(
			fs
				.readdirSync(dir)
				.filter((name) => /^[a-f0-9]{16}\.json$/.test(name))
				.map((name) => {
					const { id, goal, phase, attempts } = JSON.parse(fs.readFileSync(path.join(dir, name)))
					return { id, goal, lastPhase: phase, at: attempts.at(-1)?.at }
				}),
		)
	}
	const id = action === 'start' ? hash(key).slice(0, 16) : key
	requireThat(/^[a-f0-9]{16}$/.test(id), 'invalid run id')
	const file = path.join(dir, id + '.json')
	const exists = fs.existsSync(file)
	requireThat(exists || action === 'start', 'unknown run in this worktree')
	const state = exists
		? JSON.parse(fs.readFileSync(file))
		: { id, goal: key, leads: discover(key), phase: 'discover', attempts: [] }
	const show = () => {
		const stale =
			!!state.result &&
			(state.result.tree !== snapshot().tree ||
				(!!state.red &&
					(!fs.existsSync(state.red.probe) ||
						hash(fs.readFileSync(state.red.probe)) !== state.red.digest)))
		const last = state.attempts.at(-1)
		if (brief && last && action !== 'status' && action !== 'start')
			return print({
				id,
				phase: state.phase,
				stale,
				stable: last.stable,
				exits: last.checks.map((c) => c.exit),
				errors: last.checks.map((c) => c.error).filter(Boolean),
				counts: last.checks[0]?.counts,
				file,
			})
		print({
			...state,
			stale,
			next: stale ? 'working tree changed, rerun the checks' : next[state.phase],
			file,
		})
	}
	const save = () => {
		const tmp = file + '.' + randomUUID()
		fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 })
		fs.renameSync(tmp, file)
	}
	if (action === 'start' || action === 'status') {
		requireThat(!rest.length, 'quote the goal as one argument')
		if (!exists) {
			fs.writeFileSync(file, JSON.stringify(state, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
		}
		return show()
	}
	const red = action === 'red'
	const verify = action === 'verify'
	requireThat(red || verify || action === 'evaluate' || action === 'trials', 'unknown action')
	const split = red ? 2 : 0
	const argv = rest.slice(split + 1)
	const retry = verify && !rest.length
	requireThat(
		retry || (rest[split] === '--' && argv[0]),
		'supply -- followed by an executable and arguments',
	)
	const [probe, failure] = rest
	if (red || verify) {
		// Older receipts have only attempt history. Preserve every distinct executed guard.
		const prior =
			state.guards ??
			state.attempts
				.filter((a) => a.action === 'verify')
				.flatMap((a) => a.checks.slice(1).map((c) => c.argv))
		const guards = new Map(prior.map((cmd) => [JSON.stringify(cmd), cmd]))
		if (red) guards.delete(JSON.stringify(argv))
		state.guards = [...guards.values()]
	}
	if (verify) {
		requireThat(state.red, 'reproduce before verifying')
		requireThat(
			hash(fs.readFileSync(state.red.probe)) === state.red.digest,
			'probe changed, reproduce again',
		)
		const guards = state.guards
		const same = (command) => JSON.stringify(argv) === JSON.stringify(command)
		requireThat(!same(state.red.argv), 'use a different guard')
		if (!retry && !guards.some(same)) guards.push(argv)
		requireThat(guards.length, 'supply a guard on first verification')
		state.guards = guards
	} else if (red) {
		requireThat(failure.trim(), 'supply the expected failure text')
	} else {
		requireThat(!state.red, 'cannot replace a reproduction with an evaluation')
	}

	const before = snapshot()
	if (verify) requireThat(before.tree !== state.red.tree, 'no change since reproduction')
	const digest = red && hash(fs.readFileSync(probe))
	const attempt = { action, at: new Date().toISOString(), ...before, checks: [] }
	state.attempts.push(attempt)
	delete state.result
	if (red) {
		delete state.red
	}
	state.phase = state.red ? 'reproduced' : 'discover'
	save()
	const commands = verify ? [state.red.argv, ...state.guards] : [argv]
	for (const command of commands) {
		const result = execute(command, red && failure, action === 'trials', verify)
		attempt.checks.push(result)
		if (!result.ok) break
	}
	attempt.stable =
		before.tree === snapshot().tree &&
		(!red || digest === hash(fs.readFileSync(probe))) &&
		(!verify || state.red.digest === hash(fs.readFileSync(state.red.probe)))
	if (attempt.stable && attempt.checks.every((c) => c.ok)) {
		if (red) {
			state.red = { probe, digest, failure, argv, ...before }
			state.phase = 'reproduced'
		} else {
			state.result = before
			state.phase = verify ? 'verified' : 'evaluated'
		}
	} else {
		process.exitCode = 1
	}
	save()
	show()
}

try {
	run(process.argv.slice(2))
} catch (error) {
	console.error(error.message)
	process.exitCode = 2
}
