import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

const STAGE_ROOT = '.assets-stage/v1'
const CACHE_FILE = '.assets-stage/.r2-upload-cache.json'
const DRY_RUN = process.argv.includes('--dry-run')

const MIME_MAP = {
  '.opus': 'audio/ogg; codecs=opus',
  '.m4a': 'audio/mp4',
  '.smcube': 'application/octet-stream',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.lottie': 'application/zip',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
}

function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, out)
    else out.push(full)
  }
  return out
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

async function main() {
  if (!existsSync(STAGE_ROOT)) {
    console.error(`[assets:deploy] Stage directory "${STAGE_ROOT}" not found. Run "npm run assets:ingest" first.`)
    process.exit(1)
  }

  const files = walkFiles(STAGE_ROOT)
  const prefix = (process.env.R2_PUBLIC_PREFIX || 'v1').replace(/^\/|\/$/g, '')
  const cache = existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, 'utf8')) : {}

  if (DRY_RUN) {
    console.log(`[assets:deploy] DRY RUN — ${files.length} staged binary assets ready for prefix "${prefix}/":`)
    for (const f of files.slice(0, 20)) {
      const key = `${prefix}/${relative(STAGE_ROOT, f).replace(/\\/g, '/')}`
      console.log(`  PUT ${key} (${MIME_MAP[extname(f)] || 'application/octet-stream'})`)
    }
    if (files.length > 20) console.log(`  ... and ${files.length - 20} more files.`)
    console.log('[assets:deploy] Apply CORS policy via: wrangler r2 bucket cors set <bucket> --file r2-cors.json')
    return
  }

  const accountId = process.env.R2_ACCOUNT_ID
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  const bucket = process.env.R2_BUCKET || 'qlipix-assets'

  if (!accountId || !accessKeyId || !secretAccessKey) {
    console.error(
      '[assets:deploy] Missing R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY). Set them in environment or run with --dry-run.',
    )
    process.exit(1)
  }

  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  })

  let uploaded = 0
  let skipped = 0

  for (const filePath of files) {
    const rel = relative(STAGE_ROOT, filePath).replace(/\\/g, '/')
    const key = `${prefix}/${rel}`
    const hash = sha256File(filePath)

    if (cache[key] === hash) {
      skipped++
      continue
    }

    try {
      const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
      if (head.Metadata?.sha256 === hash) {
        cache[key] = hash
        skipped++
        continue
      }
    } catch {
      // Object does not exist yet
    }

    const body = readFileSync(filePath)
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: MIME_MAP[extname(filePath)] || 'application/octet-stream',
        CacheControl: 'public, max-age=31536000, immutable',
        Metadata: { sha256: hash },
      }),
    )
    cache[key] = hash
    uploaded++
  }

  writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2))
  console.log(`[assets:deploy] Completed — uploaded: ${uploaded}, deduplicated/skipped: ${skipped}, bucket: ${bucket}`)
  console.log('[assets:deploy] Ensure CORS is configured with: wrangler r2 bucket cors set ' + bucket + ' --file r2-cors.json')
}

main().catch((err) => {
  console.error('[assets:deploy] Failed:', err)
  process.exit(1)
})
