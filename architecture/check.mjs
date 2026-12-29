// architecture:check — node architecture/check.mjs [LikeC4 ESM entry]
// Uses only this model and the referenced source files, not another project's model or checker.
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const modelUrl = new URL('./backend-kit.c4', import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const entry = process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'likec4'
const errors = []
const sources = new Set()
const viewStatuses = {
  index: 'Mevcut',
  backendCurrent: 'Mevcut',
  uiCurrent: 'Mevcut',
  roadmap: 'Planlanan',
}

try {
  const { LikeC4 } = await import(entry)
  const model = await LikeC4.fromSource(await readFile(modelUrl, 'utf8'), { logger: false })
  try {
    const diagnostics = model.getErrors()
    if (diagnostics.length) throw new Error(`LikeC4: ${JSON.stringify(diagnostics)}`)
    const { $data: { elements, relations, views } } = await model.computedModel()
    const components = Object.values(elements).filter(element => element.kind === 'component')
    const visible = new Set()

    for (const [id, view] of Object.entries(views)) {
      const expected = viewStatuses[id]
      if (!expected) errors.push(`Durumu tanımsız görünüm: ${id}`)
      if (!view.nodes.length || !view.edges.length) errors.push(`Öğe veya ilişki eksik: ${id}`)
      for (const node of view.nodes) {
        const element = elements[node.modelRef ?? node.id]
        if (!element) {
          errors.push(`Görünüm öğesi çözümlenemedi: ${id} → ${node.id}`)
        } else if (element.kind === 'component') {
          visible.add(element.id)
          if (element.metadata?.status !== expected) errors.push(`Görünüm durumu uyuşmuyor: ${id} → ${element.id}`)
        } else if (!element.tags?.includes('structural')) {
          errors.push(`Yapısal öğe etiketsiz: ${id} → ${element.id}`)
        }
      }
    }
    for (const id of Object.keys(viewStatuses)) {
      if (!views[id]) errors.push(`Zorunlu görünüm yok: ${id}`)
    }
    if (!views.index?.nodes.length || views.index.nodes.some(node => node.modelRef === 'flowCandidates')) {
      errors.push('Varsayılan görünüm planlanan kapsayıcıyı içermemeli.')
    }

    for (const element of Object.values(elements)) {
      const { id, title, metadata, tags } = element
      const description = element.description?.txt ?? ''
      const sourceList = description.match(/Kaynak:\s*(.+)$/u)?.[1]
      if (element.kind === 'component') {
        const status = metadata?.status
        const current = status === 'Mevcut'
        const planned = status === 'Planlanan'
        if (!Object.values(viewStatuses).includes(status) || !title.startsWith(`${status} · `) ||
            Boolean(tags?.includes('current')) !== current || Boolean(tags?.includes('planned')) !== planned) {
          errors.push(`Bileşen durumu uyuşmuyor: ${id}`)
        }
        if (!metadata?.owner || !metadata.layer || !metadata.environment) errors.push(`Metadata eksik: ${id}`)
        if (!visible.has(id)) errors.push(`Bileşen hiçbir görünümde yok: ${id}`)
        if (current && !sourceList) errors.push(`Kaynak eksik: ${id}`)
        if (planned && !/Kabul:\s*\S/u.test(description)) errors.push(`Kabul ölçütü eksik: ${id}`)
      }

      if (!sourceList) continue
      for (const value of sourceList.split(',')) {
        const file = value.trim()
        if (!/^(?:(?:\.\.\/)?[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+$/u.test(file) ||
            path.posix.normalize(file) !== file || file === '.' || file === '..') {
          errors.push(`Geçersiz göreli kaynak yolu: ${id} → ${file}`)
          continue
        }
        sources.add(file)
        try {
          if (!(await stat(path.resolve(root, file))).isFile()) throw new Error('not a file')
        } catch {
          errors.push(`Kaynak dosyası yok: ${id} → ${file}`)
        }
      }
    }

    for (const relation of Object.values(relations)) {
      const source = elements[relation.source.model]
      const target = elements[relation.target.model]
      if (!source || !target) errors.push(`İlişki ucu çözümlenemedi: ${relation.id}`)
      else if (source.metadata?.status !== target.metadata?.status) {
        errors.push(`Mevcut ve planlanan ilişki karışmış: ${source.id} → ${target.id}`)
      }
    }

    console.log(JSON.stringify({
      model: 'architecture/backend-kit.c4',
      views: Object.keys(views),
      components: components.length,
      relationships: Object.keys(relations).length,
      sources: { local: [...sources].filter(file => !file.startsWith('../')).length, external: [...sources].filter(file => file.startsWith('../')).length },
      errors,
    }, null, 2))
  } finally {
    await model.dispose()
  }
} catch (error) {
  console.error(`architecture:check — ${error.message}`)
  if (error.code === 'ERR_MODULE_NOT_FOUND') console.error('LikeC4 1.60.0 kurulumunun ESM giriş yolunu komut argümanı olarak verin.')
  process.exitCode = 1
}
if (errors.length) process.exitCode = 1
