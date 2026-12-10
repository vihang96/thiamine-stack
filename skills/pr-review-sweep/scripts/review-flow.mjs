import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { DIMENSIONS, readJson, validateReport, writeJson } from './core.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dimensionRoot = resolve(skillRoot, '../interrogate/playbooks/dimensions')
export const REVIEW_FLOW_VERSION = 1

function stagePacket(packet, name) {
	return {
		...packet,
		previous: packet.previous
			? {
					...packet.previous,
					findings: packet.previous.findings.filter(
						(item) => (item.dimension ?? 'correctness') === name,
					),
				}
			: null,
	}
}

function scopePriorFindings(schema, packet) {
	const ids = packet.previous?.findings.map((item) => item.id) ?? []
	schema.properties.previousFindings.minItems = ids.length
	schema.properties.previousFindings.maxItems = ids.length
	if (ids.length) schema.properties.previousFindings.items.properties.id.enum = ids
	return schema
}

function stageSchema(schema, name, packet) {
	const result = structuredClone(schema)
	const dimensions = result.properties.dimensions
	dimensions.minItems = 1
	dimensions.maxItems = 1
	dimensions.items.properties.name.enum = [name]
	dimensions.items.properties.evidence = { type: 'array', items: { type: 'string' } }
	result.properties.findings.items.properties.dimension.enum = [name]
	return scopePriorFindings(result, packet)
}

function verificationSchema(schema, packet) {
	const result = structuredClone(schema)
	result.required.push('candidateDispositions')
	result.properties.candidateDispositions = {
		type: 'array',
		items: {
			type: 'object',
			additionalProperties: false,
			required: ['id', 'status', 'evidence', 'duplicateOf'],
			properties: {
				id: { type: 'string' },
				status: { type: 'string', enum: ['confirmed', 'refuted', 'duplicate'] },
				evidence: { type: 'string' },
				duplicateOf: { type: ['string', 'null'] },
			},
		},
	}
	return scopePriorFindings(result, packet)
}

function validateStage(report, packet, name) {
	validateReport(report, packet, [name])
	const dimension = report.dimensions[0]
	if (
		!Array.isArray(dimension.evidence) ||
		!dimension.evidence.length ||
		dimension.evidence.length > 30 ||
		dimension.evidence.some(
			(item) => typeof item !== 'string' || !item.trim() || item.length > 1000,
		)
	)
		throw new Error(`${name}: missing or invalid review evidence`)
	const priorIds = new Set(packet.previous?.findings.map((item) => item.id) ?? [])
	for (const finding of report.findings) {
		if (!priorIds.has(finding.id) && !finding.id.startsWith(`${name}-`))
			finding.id = `${name}-${finding.id}`
	}
	return validateReport(report, packet, [name])
}

function reconcile(report, stages, packet) {
	const candidates = new Map(
		stages.flatMap((stage) => stage.findings.map((item) => [item.id, item])),
	)
	if (candidates.size !== stages.reduce((sum, stage) => sum + stage.findings.length, 0))
		throw new Error('Finding ID reused across stages')
	if (!Array.isArray(report.candidateDispositions))
		throw new Error('Missing candidate dispositions')
	const finalIds = new Set(report.findings.map((item) => item.id))
	const priorIds = new Set(packet.previous?.findings.map((item) => item.id) ?? [])
	const dispositions = new Map()
	for (const item of report.candidateDispositions) {
		if (!candidates.has(item.id) || dispositions.has(item.id))
			throw new Error('Invalid candidate disposition ID')
		if (typeof item.evidence !== 'string' || !item.evidence.trim() || item.evidence.length > 1800)
			throw new Error('Missing candidate disposition evidence')
		if (item.status === 'confirmed') {
			if (!finalIds.has(item.id) || item.duplicateOf !== null)
				throw new Error('Confirmed candidate is missing from final findings')
		} else if (item.status === 'refuted') {
			if (finalIds.has(item.id) || item.duplicateOf !== null)
				throw new Error('Refuted candidate is still listed')
		} else if (item.status === 'duplicate') {
			if (priorIds.has(item.id))
				throw new Error('A duplicate group must retain its prior finding ID')
			if (finalIds.has(item.id) || !finalIds.has(item.duplicateOf))
				throw new Error('Duplicate candidate must point to a retained finding')
		} else throw new Error('Invalid candidate disposition')
		dispositions.set(item.id, item)
	}
	if ([...candidates.keys()].some((id) => !dispositions.has(id)))
		throw new Error('A stage candidate was not verified')
	for (const finding of report.findings) {
		const candidate = candidates.get(finding.id)
		if (
			!candidate ||
			dispositions.get(finding.id)?.status !== 'confirmed' ||
			finding.dimension !== candidate.dimension
		)
			throw new Error('Final finding was not confirmed in its review dimension')
	}
	const dimensions = stages.flatMap((stage) => stage.dimensions)
	if (!isDeepStrictEqual(report.dimensions, dimensions))
		throw new Error('Verifier changed a dimension assessment')
	for (const field of ['testEvidence', 'limitations'])
		report[field] = [...new Set([...stages.flatMap((stage) => stage[field]), ...report[field]])]
	const { candidateDispositions, ...result } = report
	return validateReport(result, packet)
}

export async function runReviewFlow({ packet, runDir, prompt, invoke }) {
	const schema = await readJson(join(skillRoot, 'review.schema.json'))
	const stages = []
	const files = []
	await writeJson(join(runDir, 'packet.json'), packet)
	await writeFile(join(runDir, 'prompt.txt'), prompt, { mode: 0o600 })
	async function run(name, body, outputSchema) {
		const directory = join(runDir, 'stages', name)
		await mkdir(directory, { recursive: true })
		const schemaPath = join(directory, 'schema.json')
		const outputPath = join(directory, 'review.json')
		await writeJson(schemaPath, outputSchema)
		await writeFile(join(directory, 'prompt.txt'), body, { mode: 0o600 })
		return {
			report: await invoke({
				name,
				prompt: body,
				schema: schemaPath,
				outputPath,
				logPath: join(directory, 'codex.log'),
			}),
			outputPath,
		}
	}
	for (const name of DIMENSIONS) {
		const scopedPacket = stagePacket(packet, name)
		const directory = join(runDir, 'stages', name)
		await mkdir(directory, { recursive: true })
		const packetPath = join(directory, 'packet.json')
		await writeJson(packetPath, scopedPacket)
		const brief = await readFile(join(dimensionRoot, `${name}.md`), 'utf8')
		const body = `${prompt}

ASSIGNED REVIEW DIMENSION: ${name}
Read ${packetPath} and the full pinned pr.diff. Review only ${name}. The other dimensions have separate reviewer processes. Do not run the entire multi-dimension workflow or judge the whole PR.

${brief}

Prior completed stage reports: ${files.length ? files.join(', ') : 'none'}. Read them as evidence to verify and to avoid duplicate findings; do not take a clean result as approval. Return additional evidence about an earlier finding in your assessment rather than report it twice.
Return exactly one dimensions row named ${name}, with evidence listing the files, paths, assertions, experiments, or bounds actually checked. A passing-test count alone is not a coverage assessment. If this dimension does not apply, set reviewed=false and give the concrete reason. Missing access or unfinished work is incomplete, not a skip.
Only findings in the scoped packet.previous.findings are tracked prior findings. Return exactly one disposition for each of those IDs. Discussion and earlier stages are not packet.previous. If that list is empty, previousFindings must be []. Preserve tracked IDs; give new findings stable lowercase IDs. List unknown assumptions and unverified limits in limitations even when there are no findings. Record actual test evidence or explicitly explain why tests were not run in limitations.
Do not edit another stage's artifacts. Return only JSON satisfying the supplied schema.
`
		const { report, outputPath } = await run(name, body, stageSchema(schema, name, scopedPacket))
		const validated = structuredClone(validateStage(report, scopedPacket, name))
		await writeJson(outputPath, validated)
		stages.push(validated)
		files.push(outputPath)
	}
	const body = `${prompt}

FINAL VERIFICATION
All four review stages have completed separately. Read the original packet ${join(runDir, 'packet.json')} and the reports ${files.join(', ')}. Inspect the source to verify their candidates. This task reconciles those results; it does not replace or rerun the four review stages.
Return exactly the stages' four dimensions rows unchanged, including their evidence. Preserve their limitations and test evidence. Verify every stage finding and return one candidateDispositions entry for each normalized ID: confirmed if retained with the same ID, refuted only with source or reproduction evidence, or duplicate with duplicateOf pointing to a confirmed retained ID. Never silently drop a candidate or introduce a finding that no stage reported. A duplicate group containing a tracked prior finding must retain its prior ID while that finding remains open.
Return prior-finding dispositions only for IDs in the original packet.previous.findings. Discussion comments are evidence, not tracked findings. If packet.previous is null or has no findings, previousFindings must be []. Reconcile each tracked disposition against the current source, preserving still-open IDs. Unknown assumptions remain limitations rather than disappearing into a clean verdict. Return incomplete if you cannot verify material work.
Return only JSON satisfying the supplied schema.
`
	const { report, outputPath } = await run('verification', body, verificationSchema(schema, packet))
	for (let index = 0; index < files.length; index++)
		if (!isDeepStrictEqual(await readJson(files[index]), stages[index]))
			throw new Error('Stage artifact changed after validation')
	const result = reconcile(report, stages, packet)
	await writeJson(outputPath, report)
	await writeJson(join(runDir, 'review.json'), result)
	return result
}
