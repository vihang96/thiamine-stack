import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import {
	DIMENSIONS,
	readJson,
	validateDimensionReport,
	validateReport,
	writeJson,
} from './core.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dimensionRoot = resolve(skillRoot, '../interrogate/playbooks/dimensions')
export const REVIEW_FLOW_VERSION = 4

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

function scopePacketSchema(schema, packet) {
	const paths = packet.files.map((file) => file.filename)
	if (paths.length) schema.properties.findings.items.properties.path.enum = paths
	else schema.properties.findings.maxItems = 0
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
	result.properties.findings.items.properties.dimension.enum = [name]
	return scopePacketSchema(result, packet)
}

function verificationSchema(schema, packet) {
	const result = structuredClone(schema)
	result.properties.findings.items.properties.verified.enum = [true]
	for (const field of ['dimensions', 'allMaterialHunksReviewed']) {
		delete result.properties[field]
		result.required = result.required.filter((name) => name !== field)
	}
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
	return scopePacketSchema(result, packet)
}

function carryStillOpen(report, packet) {
	if (!Array.isArray(report.findings) || !Array.isArray(report.previousFindings)) return
	const listed = new Set(report.findings.map((item) => item.id))
	for (const item of report.previousFindings) {
		const prior = packet.previous?.findings.find((finding) => finding.id === item.id)
		if (item.status === 'still_open' && prior && !listed.has(item.id))
			report.findings.push({ ...prior, verified: false })
	}
}

function validateStage(report, packet, name) {
	carryStillOpen(report, packet)
	validateDimensionReport(report, packet, name)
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
	return validateDimensionReport(report, packet, name)
}

function reconcile(report, stages, packet) {
	if (report.status !== 'complete') throw new Error('Final verification is incomplete')
	if ('dimensions' in report || 'allMaterialHunksReviewed' in report)
		throw new Error('Verifier returned stage-owned assessment fields')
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
	const { candidateDispositions, ...result } = report
	return validateReport(
		{
			...result,
			allMaterialHunksReviewed: stages.every((stage) => stage.allMaterialHunksReviewed),
			dimensions: stages.flatMap((stage) => stage.dimensions),
			testEvidence: [
				...new Set([...stages.flatMap((stage) => stage.testEvidence), ...report.testEvidence]),
			],
			limitations: [
				...new Set([...stages.flatMap((stage) => stage.limitations), ...report.limitations]),
			],
		},
		packet,
	)
}

export async function runReviewFlow({ packet, runDir, prompt, invoke }) {
	const schema = await readJson(join(skillRoot, 'review.schema.json'))
	const candidateBrief = await readFile(resolve(dimensionRoot, '../prepare-candidates.md'), 'utf8')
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
		const angleName =
			name === 'correctness'
				? 'state-and-ownership'
				: name === 'tests'
					? 'claim-to-assertion'
					: null
		const anglePath = angleName ? resolve(dimensionRoot, `../angles/${angleName}.md`) : null
		const angleBrief = anglePath ? await readFile(anglePath, 'utf8') : ''
		const body = `${prompt}

ASSIGNED REVIEW DIMENSION: ${name}
Read ${packetPath}, its complete original description, and the full pinned pr.diff. Own the evidence-bearing assessment and candidate queue for ${name}. Read-only helper angles within this dimension are permitted; collect their results before returning. The other dimensions have separate leads. Do not launch them or judge the whole PR. Reread missing sections if a tool truncates an artifact.

${brief}

${candidateBrief}

${anglePath ? `Canonical helper angle: ${anglePath}\n\n${angleBrief}` : ''}

Completed stage reports: ${files.length ? files.join(', ') : 'none'}.
For the supplied schema, reviewed=false means the brief's skip conditions apply; unfinished or inaccessible material requires status=incomplete. Use previousFindings only for the scoped packet.previous.findings and preserve their IDs; an empty list requires []. Give new findings stable lowercase IDs. Use testEvidence and limitations for the brief's test results and limits.
In this stage schema, findings is the candidate queue. Set verified=false for a concrete candidate that still needs verification; verified=true records a conclusion already established. Both go to the final verifier. Put the unresolved question in evidence. Stage completion does not mean every candidate is confirmed.
Do not edit another stage's artifacts.
`
		const { report, outputPath } = await run(name, body, stageSchema(schema, name, scopedPacket))
		const validated = structuredClone(validateStage(report, scopedPacket, name))
		await writeJson(outputPath, validated)
		stages.push(validated)
		files.push(outputPath)
	}
	const verificationBrief = await readFile(
		resolve(dimensionRoot, '../verify-candidates.md'),
		'utf8',
	)
	const body = `${prompt}

FINAL VERIFICATION
Read the original packet ${join(runDir, 'packet.json')} and the completed stage reports ${files.join(', ')}.

${verificationBrief}

Canonical finding and severity criteria: ${resolve(dimensionRoot, '../../SKILL.md')}.
Coverage candidate protocol: ${resolve(dimensionRoot, '../prepare-candidates.md')}.
Canonical dimension criteria: ${DIMENSIONS.map((name) => `${name}: ${join(dimensionRoot, `${name}.md`)}`).join('; ')}.
Use candidateDispositions for the saved candidate IDs and previousFindings for the original packet.previous.findings. Use testEvidence and limitations for new verification observations.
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
