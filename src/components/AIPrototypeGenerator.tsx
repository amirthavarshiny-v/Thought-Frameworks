
import { useEffect, useMemo, useState } from 'react'
import { publishCurrentPrototype } from '../lib/prototypeWorkspace'
import { ArrowDownToLine, ArrowUpFromLine, FileText, Figma, Loader2, Monitor, MousePointer2, Sparkles, Upload, WandSparkles } from 'lucide-react'

type ComponentSpec = { type: string; label?: string; value?: string; title?: string; body?: string; columns?: string[]; rows?: string[][]; fields?: string[] }
type ScreenSpec = { name: string; purpose: string; type: string; navigation: string[]; previous_screen?: string; next_screen?: string; continuity_notes?: string; components: ComponentSpec[] }
type DesignSystem = { brand_name?: string; logo_description?: string; primary_color?: string; secondary_color?: string; background_color?: string; surface_color?: string; text_color?: string; accent_color?: string; typography?: string; visual_style?: string; corner_radius?: string; button_style?: string; navigation_style?: string; icon_style?: string }
type SharedEntity = { id?: string; name: string; kind?: string; description?: string; visual_description?: string; price_or_status?: string }
type Plan = { project_name: string; summary: string; assumptions?: string[]; screens: ScreenSpec[]; generation_mode?: string; notice?: string; style?: string; theme?: string; design_system?: DesignSystem; shared_entities?: SharedEntity[] }
type SavedPrototypeSummary = { id: string; project_name: string; summary?: string; screen_count: number; image_count: number; updated_at: string }

function normalizePlan(raw: unknown): Plan {
  if (!raw || typeof raw !== 'object') {
    throw new Error('The AI service returned an invalid prototype response. Please try generating again.')
  }

  const source = raw as Record<string, unknown>
  const rawScreens = Array.isArray(source.screens) ? source.screens : []
  if (!rawScreens.length) {
    throw new Error('The AI response did not contain any prototype screens. Please try again.')
  }

  const asText = (value: unknown, fallback = '') =>
    typeof value === 'string' && value.trim() ? value : fallback

  const screens: ScreenSpec[] = rawScreens.slice(0, 8).map((item, index) => {
    const screen = item && typeof item === 'object' ? item as Record<string, unknown> : {}
    const rawComponents = Array.isArray(screen.components) ? screen.components : []
    const components: ComponentSpec[] = rawComponents
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map(component => ({
        type: asText(component.type, 'text'),
        label: asText(component.label) || undefined,
        value: asText(component.value) || undefined,
        title: asText(component.title) || undefined,
        body: asText(component.body) || undefined,
        fields: Array.isArray(component.fields) ? component.fields.filter((v): v is string => typeof v === 'string') : undefined,
        columns: Array.isArray(component.columns) ? component.columns.filter((v): v is string => typeof v === 'string') : undefined,
        rows: Array.isArray(component.rows)
          ? component.rows.filter(Array.isArray).map(row => row.map(value => String(value ?? '')))
          : undefined,
      }))

    return {
      name: asText(screen.name, `Screen ${index + 1}`),
      purpose: asText(screen.purpose, 'Review this screen and refine its requirements.'),
      type: asText(screen.type, 'web page'),
      navigation: Array.isArray(screen.navigation) ? screen.navigation.filter((v): v is string => typeof v === 'string') : [],
      previous_screen: asText(screen.previous_screen) || undefined,
      next_screen: asText(screen.next_screen) || undefined,
      continuity_notes: asText(screen.continuity_notes) || undefined,
      components,
    }
  })

  return {
    project_name: asText(source.project_name, 'Generated Prototype'),
    summary: asText(source.summary, 'Prototype generated from the supplied requirements.'),
    assumptions: Array.isArray(source.assumptions) ? source.assumptions.filter((v): v is string => typeof v === 'string') : [],
    screens,
    generation_mode: asText(source.generation_mode) || undefined,
    notice: asText(source.notice) || undefined,
    style: asText(source.style) || undefined,
    theme: asText(source.theme) || undefined,
    design_system: source.design_system && typeof source.design_system === 'object' ? source.design_system as DesignSystem : undefined,
    shared_entities: Array.isArray(source.shared_entities) ? source.shared_entities as SharedEntity[] : [],
  }
}

const API = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

export default function AIPrototypeGenerator() {
  const [file, setFile] = useState<File | null>(null)
  const [requirement, setRequirement] = useState('')
  const [style, setStyle] = useState('Modern professional web application')
  const [theme, setTheme] = useState('Purple & Lavender')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [activeScreen, setActiveScreen] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [importName, setImportName] = useState('')
  const [mockupImages, setMockupImages] = useState<Record<string, string>>({})
  const [imageBusy, setImageBusy] = useState(false)
  const [previewMode, setPreviewMode] = useState<'visual' | 'interactive' | 'requirements'>('interactive')
  const [savedPrototypes, setSavedPrototypes] = useState<SavedPrototypeSummary[]>([])
  const [savedPrototypeId, setSavedPrototypeId] = useState<string | null>(null)
  const [selectedSavedPrototype, setSelectedSavedPrototype] = useState('')
  const [savingPrototype, setSavingPrototype] = useState(false)
  const [loadingSavedPrototype, setLoadingSavedPrototype] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)


  const current = plan?.screens[activeScreen]
  const currentImageKey = current ? `${activeScreen}:${current.name}` : ''
  const currentMockupImage = currentImageKey ? mockupImages[currentImageKey] : undefined
  const screenNames = useMemo(() => plan?.screens.map(s => s.name) ?? [], [plan])

  // Keep the latest AI Prototype Generator content available to the Figma Workspace
  // while the single-page app is open. Saved database projects are loaded separately.
  useEffect(() => {
    if (!plan) {
      publishCurrentPrototype(null)
      return
    }
    const images = plan.screens.flatMap((screen, screen_index) => {
      const data_url = mockupImages[`${screen_index}:${screen.name}`]
      return data_url ? [{ screen_index, screen_name: screen.name, data_url }] : []
    })
    publishCurrentPrototype({
      source: 'generator',
      prototype_id: savedPrototypeId,
      project_name: plan.project_name,
      summary: plan.summary,
      plan,
      requirement_text: requirement,
      images,
      updated_at: new Date().toISOString(),
    })
  }, [plan, requirement, mockupImages, savedPrototypeId])

  async function refreshSavedPrototypes() {
    try {
      const response = await fetch(`${API}/api/prototypes/saved`)
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.detail || `Could not load saved prototypes (${response.status}).`)
      setSavedPrototypes(Array.isArray(payload) ? payload : [])
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not load saved prototypes.')
    }
  }

  useEffect(() => {
    void refreshSavedPrototypes()
  }, [])

  async function downloadPrototypePdf() {
    if (!plan) {
      setError('Generate or load a prototype before downloading its PDF.')
      return
    }

    setDownloadingPdf(true)
    setError('')
    setNotice('Preparing your prototype PDF with the matching screen images...')

    try {
      const images = plan.screens.flatMap((screen, screen_index) => {
        const data_url = mockupImages[`${screen_index}:${screen.name}`]
        return data_url ? [{ screen_index, screen_name: screen.name, data_url }] : []
      })

      const response = await fetch(`${API}/api/prototypes/pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan,
          requirement_text: requirement,
          images,
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.detail || `Could not create the PDF (${response.status}).`)
      }

      const pdfBlob = await response.blob()
      if (!pdfBlob.size || (pdfBlob.type && !pdfBlob.type.includes('pdf'))) {
        throw new Error('The server returned an invalid PDF file.')
      }

      const url = URL.createObjectURL(pdfBlob)
      const anchor = document.createElement('a')
      const safeName = (plan.project_name || 'prototype')
        .replace(/[^a-z0-9-_]+/gi, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 70) || 'prototype'
      anchor.href = url
      anchor.download = `${safeName}-prototype.pdf`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)

      setNotice(`Downloaded the ${plan.screens.length}-screen prototype PDF with ${images.length} image(s).`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not download the prototype PDF.')
    } finally {
      setDownloadingPdf(false)
    }
  }

  async function savePrototypeToDatabase() {
    if (!plan) {
      setError('Generate or import a prototype before saving it.')
      return
    }

    setSavingPrototype(true)
    setError('')
    setNotice('Saving the prototype and its screen images to the database...')

    try {
      const images = plan.screens.flatMap((screen, screen_index) => {
        const data_url = mockupImages[`${screen_index}:${screen.name}`]
        return data_url ? [{ screen_index, screen_name: screen.name, data_url }] : []
      })
      const response = await fetch(`${API}/api/prototypes/saved`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(savedPrototypeId ? { id: savedPrototypeId } : {}),
          plan,
          requirement_text: requirement,
          images,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.detail || `Could not save prototype (${response.status}).`)

      setSavedPrototypeId(payload.id)
      setSelectedSavedPrototype(payload.id)
      await refreshSavedPrototypes()
      setNotice(`Saved "${payload.project_name}" with ${payload.screen_count} screen(s) and ${payload.image_count} image(s).`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the prototype.')
    } finally {
      setSavingPrototype(false)
    }
  }

  async function loadSavedPrototype() {
    if (!selectedSavedPrototype) {
      setError('Choose a saved prototype first.')
      return
    }
    setLoadingSavedPrototype(true)
    setError('')
    setNotice('Loading saved prototype and images...')
    try {
      const response = await fetch(`${API}/api/prototypes/saved/${encodeURIComponent(selectedSavedPrototype)}`)
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.detail || `Could not load prototype (${response.status}).`)

      const loadedPlan = normalizePlan(payload.plan)
      const loadedImages: Record<string, string> = {}
      for (const image of Array.isArray(payload.images) ? payload.images : []) {
        loadedImages[`${image.screen_index}:${image.screen_name}`] = image.data_url
      }

      setPlan(loadedPlan)
      setRequirement(payload.requirement_text || '')
      setStyle(loadedPlan.style || 'Modern professional web application')
      setTheme(loadedPlan.theme || 'Purple & Lavender')
      setMockupImages(loadedImages)
      setActiveScreen(0)
      setPreviewMode(Object.keys(loadedImages).length ? 'visual' : 'interactive')
      setSavedPrototypeId(payload.id)
      setImportName('')
      setNotice(`Loaded "${payload.project_name}" with ${loadedPlan.screens.length} screen(s) and ${Object.keys(loadedImages).length} saved image(s).`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the saved prototype.')
    } finally {
      setLoadingSavedPrototype(false)
    }
  }

  async function deleteSavedPrototype() {
    if (!selectedSavedPrototype) return
    const selected = savedPrototypes.find(item => item.id === selectedSavedPrototype)
    try {
      const response = await fetch(`${API}/api/prototypes/saved/${encodeURIComponent(selectedSavedPrototype)}`, { method: 'DELETE' })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.detail || `Could not delete saved prototype (${response.status}).`)
      }
      if (savedPrototypeId === selectedSavedPrototype) setSavedPrototypeId(null)
      setSelectedSavedPrototype('')
      await refreshSavedPrototypes()
      setNotice(`Deleted "${selected?.project_name || 'saved prototype'}" from the database.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the saved prototype.')
    }
  }

  async function uploadFile(selected: File) {
    setFile(selected); setError(''); setNotice('')
    const form = new FormData(); form.append('file', selected)
    try {
      const res = await fetch(`${API}/api/prototypes/upload`, { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || `Upload failed (${res.status})`)
      setRequirement(data.requirement_text)
      setNotice(`Extracted ${data.characters.toLocaleString()} characters from ${data.filename}.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not read the file.') }
  }

  async function generate() {
    if (requirement.trim().length < 30) { setError('Upload a requirement document or paste at least 30 characters of requirement text.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await fetch(`${API}/api/prototypes/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requirement_text: requirement, style, theme }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || `Generation failed (${res.status})`)
      const safePlan = normalizePlan(data)
      setPlan(safePlan); setActiveScreen(0); setMockupImages({}); setSavedPrototypeId(null); setSelectedSavedPrototype(''); setPreviewMode('interactive'); setNotice(safePlan.notice || `Generated ${safePlan.screens.length} prototype screens.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Prototype generation failed.') }
    finally { setBusy(false) }
  }

  function buildScreenImagePrompt(screen: ScreenSpec) {
    const themeGuide: Record<string, string> = {
      'Purple & Lavender': 'deep violet primary actions, soft lavender surfaces, white backgrounds, coordinated purple accents',
      'Ivory & Warm Neutral': 'warm ivory, cream, beige and warm taupe palette with restrained charcoal text',
      'Ocean Blue': 'navy, ocean blue, sky blue and white palette',
      'Emerald & Mint': 'emerald green, mint and white palette',
      'Sunset Coral': 'coral, peach, warm orange and cream palette',
      'Monochrome': 'black, white and grey monochrome palette with clear contrast'
    }
      const designSystem = plan?.design_system || {}
    const sharedEntities = plan?.shared_entities || []
    // Do not send the names of other screens: image models can interpret a screen sequence as a collage.
    const identity = `BRAND SYSTEM: ${JSON.stringify(designSystem).slice(0, 260)}.`
    const entities = `REUSE THESE PRODUCT DETAILS ONLY WHEN NEEDED ON THIS SCREEN: ${JSON.stringify(sharedEntities).slice(0, 260)}.`
    const screenContext = `APPLICATION: ${plan?.project_name || 'Product application'}. DRAW ONLY THIS SCREEN: "${screen.name}". PURPOSE: ${screen.purpose}.`
    const rules = 'Create exactly ONE complete desktop web application screen that fills the image. Show one browser-page layout only. Do not show other screens, screen galleries, multiple pages, side-by-side panels, thumbnails, storyboards, collages, device mockups or alternate designs. Use readable, correctly spelled UI labels, realistic spacing, aligned components and a clear visual hierarchy. Maintain the supplied brand styling.'
    const prompt = `${screenContext} ${identity} ${entities} ${rules} STYLE: ${style}. THEME: ${theme} (${(themeGuide[theme] || theme).slice(0, 100)}). CURRENT SCREEN COMPONENTS: ${JSON.stringify(screen.components).slice(0, 340)}`
    return prompt.slice(0, 1800)
  }

  async function requestScreenImage(screen: ScreenSpec) {
    const prompt = buildScreenImagePrompt(screen)
    const res = await fetch(`${API}/api/prototypes/image`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt }) })
    const data = await res.json()
    if (!res.ok) throw new Error(data.detail || `Image generation failed (${res.status})`)
    return data.image_data_url as string
  }

  async function generateImage() {
    if (!current || !plan) return
    const targetKey = `${activeScreen}:${current.name}`
    setImageBusy(true); setError('')
    try {
      const image = await requestScreenImage(current)
      setMockupImages(previous => ({ ...previous, [targetKey]: image }))
      setPreviewMode('visual'); setNotice(`Generated a context-aware visual mockup for ${current.name}.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Image generation failed.') }
    finally { setImageBusy(false) }
  }

  async function generateAllImages() {
    if (!plan?.screens.length) return
    setImageBusy(true); setError(''); setNotice('Preparing the shared application context...')
    const generated: Record<string, string> = {}
    try {
      for (let i = 0; i < plan.screens.length; i++) {
        const screen = plan.screens[i]
        setNotice(`Generating screen ${i + 1} of ${plan.screens.length}: ${screen.name}...`)
        const image = await requestScreenImage(screen)
        generated[`${i}:${screen.name}`] = image
        setMockupImages(previous => ({ ...previous, ...generated }))
      }
      setActiveScreen(0); setPreviewMode('visual')
      setNotice(`Generated context-connected visual mockups for all ${plan.screens.length} screens.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Some screen images could not be generated.')
      setNotice(`Generated ${Object.keys(generated).length} of ${plan.screens.length} images. Retry to complete the set.`)
    } finally { setImageBusy(false) }
  }

  async function exportSpec() {
    if (!plan) return
    if (Object.keys(mockupImages).length === 0) {
      setError('Generate at least one screen image before exporting to Figma.')
      return
    }
    setError('')
    setNotice('Preparing the generated images for Figma...')

    const compressImageForFigma = (dataUrl: string): Promise<string> => new Promise(resolve => {
      const image = new Image()
      image.onload = () => {
        const maxWidth = 1440
        const maxHeight = 1200
        const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height)
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) {
          resolve(dataUrl)
          return
        }
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.84))
        } catch {
          resolve(dataUrl)
        }
      }
      image.onerror = () => resolve(dataUrl)
      image.src = dataUrl
    })

    try {
      const mockup_images = await Promise.all(
        Object.entries(mockupImages).map(async ([key, data_url]) => {
          const separator = key.indexOf(':')
          const screen_index = Number(key.slice(0, separator))
          const screen_name = plan.screens[screen_index]?.name || key.slice(separator + 1)
          return {
            screen_index,
            screen_name,
            data_url: await compressImageForFigma(data_url),
          }
        }),
      )
      const payload = { format: 'thought-frameworks-figma-image-v1', ...plan, mockup_images }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'thought-frameworks-prototype.json'
      a.click()
      URL.revokeObjectURL(url)
      setNotice(`Exported ${mockup_images.length} generated image(s) for image-only placement in Figma.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not prepare the Figma image export.')
    }
  }

  function textToPlan(text: string, filename: string): Plan {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    if (!lines.length) throw new Error('The TXT file is empty.')
    const headings = lines.filter(line => /^(screen|page|view)\s*[:\-]/i.test(line) || /^#{1,3}\s+/.test(line))
    const groups: { name: string; lines: string[] }[] = []
    if (headings.length) {
      let current: { name: string; lines: string[] } | null = null
      for (const line of lines) {
        const match = line.match(/^(?:screen|page|view)\s*[:\-]\s*(.+)$/i) || line.match(/^#{1,3}\s+(.+)$/)
        if (match) { current = { name: match[1].trim(), lines: [] }; groups.push(current) }
        else if (current) current.lines.push(line)
      }
    } else {
      // Requirements often describe workflows without explicit "Screen:" headings.
      // Split those into likely application screens instead of treating the whole TXT as one page.
      const rules: [RegExp, string][] = [
        [/login|sign in|authentication|password/i, 'Login'],
        [/register|sign up|create account|registration/i, 'Registration'],
        [/dashboard|overview|analytics|summary/i, 'Dashboard'],
        [/restaurant|browse|search|catalog|listing/i, 'Browse'],
        [/menu|product details|item details|profile/i, 'Details'],
        [/cart|basket|order summary/i, 'Cart'],
        [/checkout|payment|billing/i, 'Checkout'],
        [/track|delivery status|order status|history/i, 'Tracking'],
        [/setting|preference|notification/i, 'Settings'],
      ]
      const assigned = new Set<string>()
      const buckets = new Map<string, string[]>()
      for (const line of lines) {
        const match = rules.find(([pattern, name]) => pattern.test(line) && !assigned.has(name))
        const name = match?.[1] ?? 'Overview'
        if (match) assigned.add(name)
        if (!buckets.has(name)) buckets.set(name, [])
        buckets.get(name)!.push(line)
      }
      if (buckets.size === 1 && buckets.has('Overview')) {
        const name = filename.replace(/\.txt$/i, '').replace(/[_-]+/g, ' ')
        groups.push({ name: name || 'Imported requirements', lines })
      } else {
        for (const [name, content] of buckets) groups.push({ name, lines: content })
      }
    }
    const screens: ScreenSpec[] = groups.map((group, index) => {
      const bullets = group.lines.filter(line => /^(?:[-*•]|\d+[.)])\s+/.test(line)).map(line => line.replace(/^(?:[-*•]|\d+[.)])\s+/, '').trim())
      const plain = group.lines.filter(line => !/^(?:[-*•]|\d+[.)])\s+/.test(line))
      const fields = bullets.filter(item => /field|input|email|password|name|date|search|phone/i.test(item)).slice(0, 10)
      const components: ComponentSpec[] = []
      if (fields.length) components.push({ type: 'form', title: 'Form fields', fields })
      const remaining = bullets.filter(item => !fields.includes(item))
      if (remaining.length) components.push({ type: 'list', title: 'Requirements and actions', body: remaining.join(' • ') })
      if (plain.length) components.push({ type: 'text', title: 'Screen details', body: plain.join(' ') })
      if (!components.length) components.push({ type: 'text', title: group.name, body: 'Review this imported screen specification and refine its layout in Figma.' })
      return { name: group.name || `Screen ${index + 1}`, purpose: plain[0] || `Imported from ${filename}`, type: 'web page', navigation: [], components }
    })
    return { project_name: filename.replace(/\.txt$/i, ''), summary: 'Screens created from imported TXT design notes. Review and refine the inferred structure.', screens, assumptions: ['TXT imports are interpreted from headings and bullet points; review the inferred screen structure before exporting to Figma.'], generation_mode: 'text-import' }
  }

  function normalizeImageFileName(value: string) {
    return value
      .replace(/\.[^.]+$/, '')
      .replace(/\s*\(\d+\)\s*$/, '')
      .replace(/\b(edited|edit|final|export|image|generated|visual|mockup)\b/gi, ' ')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
  }

  async function readImageFile(selected: File): Promise<string> {
    if (selected.size > 20 * 1024 * 1024) {
      throw new Error(`${selected.name} is larger than 20 MB. Export a smaller image and try again.`)
    }
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp']
    const extensionOk = /\.(png|jpe?g|webp)$/i.test(selected.name)
    if (!allowedTypes.includes(selected.type) && !extensionOk) {
      throw new Error(`${selected.name} is not a PNG, JPG or WebP image.`)
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
          resolve(reader.result)
        } else {
          reject(new Error(`Could not read ${selected.name} as an image.`))
        }
      }
      reader.onerror = () => reject(new Error(`Could not read ${selected.name}.`))
      reader.readAsDataURL(selected)
    })
  }

  async function importEditedImages(fileList: FileList | File[]) {
    if (!plan?.screens.length) {
      setError('Generate or import a prototype before importing Figma images.')
      return
    }

    const selectedFiles = Array.from(fileList)
    if (!selectedFiles.length) return

    setError('')
    setNotice(`Matching ${selectedFiles.length} image(s) to your prototype screens...`)

    const nextImages: Record<string, string> = {}
    const matched: string[] = []
    const unmatched: string[] = []
    const usedScreenIndexes = new Set<number>()

    try {
      for (const file of selectedFiles) {
        const fileKey = normalizeImageFileName(file.name)
        const candidates = plan.screens
          .map((screen, index) => ({
            index,
            name: screen.name,
            key: normalizeImageFileName(screen.name),
          }))
          .filter(candidate => !usedScreenIndexes.has(candidate.index))

        let match = candidates.find(candidate => candidate.key === fileKey)

        // Permit a clear prefix/suffix match such as "FoodFlow_Login.png".
        // Do not guess if more than one screen could match.
        if (!match && fileKey.length >= 4) {
          const partial = candidates.filter(candidate =>
            candidate.key.length >= 4 &&
            (fileKey.endsWith(candidate.key) || fileKey.startsWith(candidate.key))
          )
          if (partial.length === 1) match = partial[0]
        }

        if (!match) {
          unmatched.push(file.name)
          continue
        }

        const dataUrl = await readImageFile(file)
        const key = `${match.index}:${match.name}`
        nextImages[key] = dataUrl
        usedScreenIndexes.add(match.index)
        matched.push(`${match.name} ← ${file.name}`)
      }

      if (matched.length) {
        setMockupImages(previous => ({ ...previous, ...nextImages }))
        setPreviewMode('visual')
        setImportName(`${matched.length} Figma image(s)`)
        setNotice(
          `Imported ${matched.length} image(s) into the matching screens:\n${matched.join('\n')}` +
          (unmatched.length ? `\n\nNot matched (no screen with the same name): ${unmatched.join(', ')}` : '')
        )
      } else {
        setNotice('No images were matched. Name each exported image after its screen (for example, Login.png or Customer Dashboard.png), then import again.')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not import the selected Figma images.')
    }
  }

  async function importSpec(selected: File) {
    setError(''); setImportName(selected.name)
    try {
      const content = await selected.text()
      const ext = selected.name.split('.').pop()?.toLowerCase()
      let imported: Plan
      if (ext === 'txt') {
        imported = textToPlan(content, selected.name)
      } else if (ext === 'json') {
        const parsed = JSON.parse(content)
        const screens = Array.isArray(parsed.screens) ? parsed.screens : Array.isArray(parsed.children) ? parsed.children : null
        if (!screens) throw new Error('This JSON does not contain a supported prototype screen list.')
        imported = normalizePlan({ ...parsed, project_name: parsed.project_name || parsed.name || selected.name.replace(/\.json$/i, ''), summary: parsed.summary || 'Imported design specification.', screens, assumptions: parsed.assumptions || [], generation_mode: 'imported' })
      } else {
        throw new Error('Please choose a .txt or .json file. TXT files can contain headings such as “Screen: Login” and bullet-point requirements.')
      }
      setPlan(imported); setActiveScreen(0); setMockupImages({}); setSavedPrototypeId(null); setSelectedSavedPrototype(''); setPreviewMode('interactive')
      setNotice(ext === 'txt' ? `Imported ${imported.screens.length} screen(s) from TXT. Review the inferred structure before exporting to Figma.` : 'Imported prototype specification into the dashboard preview.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not import this file.') }
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><div className="eyebrow">AI design studio</div><h1 className="mt-1 font-display text-2xl font-semibold">AI Prototype Generator</h1><p className="mt-1 max-w-2xl text-sm text-muted">Turn product requirements into a multi-screen prototype, preview it here, and prepare the design for Figma.</p></div>
      <div className="flex items-center gap-2 rounded-2xl border border-brand/20 bg-brand/5 px-3 py-2 text-xs font-semibold text-brand"><Sparkles size={15}/> Requirement to prototype</div>
    </div>

    <div className="flex flex-col gap-6">
      <section className="card w-full space-y-4 p-5">
        <div><h2 className="font-display text-lg font-semibold">1. Add requirements</h2><p className="mt-1 text-xs text-muted">Upload a document or paste the requirement below.</p></div>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-brand/40 bg-brand/5 px-4 py-6 text-center transition hover:bg-brand/10">
          <span className="rounded-xl bg-surface p-3 text-brand"><Upload size={20}/></span><span className="text-sm font-semibold">Choose requirement file</span><span className="text-xs text-muted">PDF, DOCX or TXT · Max 8 MB</span>
          <input type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={e => e.target.files?.[0] && void uploadFile(e.target.files[0])}/>
        </label>
        {file && <div className="flex items-center gap-2 rounded-xl bg-raised p-3 text-xs"><FileText size={16} className="text-brand"/><span className="min-w-0 flex-1 truncate">{file.name}</span><span className="text-muted">{(file.size/1024).toFixed(0)} KB</span></div>}
        <textarea value={requirement} onChange={e => setRequirement(e.target.value)} rows={9} placeholder="Or paste your requirements here..." className="w-full resize-y rounded-xl border border-line bg-bg/60 p-3 text-sm outline-none transition focus:border-brand"/>
        <div><label className="mb-2 block text-xs font-semibold text-muted">DESIGN STYLE</label><select value={style} onChange={e => setStyle(e.target.value)} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm"><option>Modern professional web application</option><option>Minimal wireframe</option><option>High-fidelity realistic UI</option><option>Clean enterprise dashboard</option></select></div>
        <div><label className="mb-2 block text-xs font-semibold text-muted">THEME</label><select value={theme} onChange={e => setTheme(e.target.value)} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm"><option>Purple &amp; Lavender</option><option>Ivory &amp; Warm Neutral</option><option>Ocean Blue</option><option>Emerald &amp; Mint</option><option>Sunset Coral</option><option>Monochrome</option></select><p className="mt-1 text-[11px] text-muted">This theme is applied to every generated screen image for this prototype.</p></div>
        <button onClick={() => void generate()} disabled={busy} className="btn-primary flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60">{busy ? <Loader2 size={16} className="animate-spin"/> : <WandSparkles size={16}/>} {busy ? 'Generating screens...' : 'Generate prototype'}</button>
        {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-xs text-danger">{error}</p>}
        {notice && <p className="rounded-xl bg-info/10 p-3 text-xs text-muted">{notice}</p>}
        <div className="mt-4 rounded-xl border border-line bg-raised/50 p-3">
          <div className="mb-2 flex items-center justify-between gap-2"><span className="text-sm font-semibold">Saved prototypes database</span><button onClick={() => void refreshSavedPrototypes()} className="text-xs font-semibold text-brand">Refresh</button></div>
          <div className="flex flex-wrap gap-2">
            <select value={selectedSavedPrototype} onChange={e => setSelectedSavedPrototype(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs">
              <option value="">Choose a saved prototype...</option>
              {savedPrototypes.map(item => <option key={item.id} value={item.id}>{item.project_name} · {item.screen_count} screens · {item.image_count} images</option>)}
            </select>
            <button onClick={() => void loadSavedPrototype()} disabled={!selectedSavedPrototype || loadingSavedPrototype} className="btn-secondary text-xs disabled:opacity-40">{loadingSavedPrototype ? 'Loading...' : 'Load'}</button>
            <button onClick={() => void deleteSavedPrototype()} disabled={!selectedSavedPrototype} className="btn-secondary text-xs disabled:opacity-40">Delete</button>
          </div>
          <button onClick={() => void savePrototypeToDatabase()} disabled={!plan || savingPrototype} className="btn-primary mt-2 flex w-full items-center justify-center gap-2 text-xs disabled:opacity-40">
            {savingPrototype ? <Loader2 size={14} className="animate-spin"/> : <ArrowDownToLine size={14}/>}
            {savingPrototype ? 'Saving to database...' : savedPrototypeId ? 'Update Saved Prototype' : 'Save Prototype & Images to Database'}
          </button>
          <p className="mt-2 text-[11px] leading-4 text-muted">Saves the screen structure and all generated or Figma-edited images. You can load them again after refreshing or reopening the app.</p>
          <button onClick={() => void downloadPrototypePdf()} disabled={!plan || downloadingPdf} className="btn-secondary mt-2 flex w-full items-center justify-center gap-2 text-xs disabled:opacity-40">
            {downloadingPdf ? <Loader2 size={14} className="animate-spin"/> : <FileText size={14}/>}
            {downloadingPdf ? 'Preparing PDF...' : 'Download Prototype & Images as PDF'}
          </button>
          <p className="mt-2 text-[11px] leading-4 text-muted">Creates a PDF with a project overview, requirements, one page per screen image, and a screen-by-screen specification appendix. You can download without saving first, or load a saved prototype and export it again.</p>
        </div>
        <div className="border-t border-line pt-4"><div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Figma size={16}/> Figma handoff</div><p className="mb-3 text-xs leading-5 text-muted">Generate the screen images, then export them for Figma. The updated plugin places only the generated images as separate selectable image layers—without extra backgrounds, frames, text or component boxes.</p><div className="flex flex-wrap gap-2"><button onClick={exportSpec} disabled={!plan} className="btn-secondary flex flex-1 items-center justify-center gap-2 text-xs disabled:opacity-40"><ArrowDownToLine size={14}/> Export for Figma</button><label className="btn-secondary flex flex-1 cursor-pointer items-center justify-center gap-2 text-xs"><ArrowUpFromLine size={14}/> Import TXT / JSON<input type="file" accept=".txt,text/plain,.json,application/json" className="hidden" onChange={e => e.target.files?.[0] && void importSpec(e.target.files[0])}/></label><label className="btn-secondary flex flex-1 cursor-pointer items-center justify-center gap-2 text-xs"><ArrowUpFromLine size={14}/> Import Edited Images<input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" multiple className="hidden" onChange={e => { const selected = e.target.files; if (selected?.length) void importEditedImages(selected); e.currentTarget.value = '' }}/></label></div>{importName && <p className="mt-2 text-[11px] text-muted">Last import: {importName}</p>}</div>
      </section>

      <section className="card w-full min-h-[620px] overflow-hidden">
        {!plan ? <div className="flex min-h-[620px] flex-col items-center justify-center px-8 text-center"><div className="mb-4 rounded-3xl bg-brand/10 p-5 text-brand"><Monitor size={34}/></div><h2 className="font-display text-xl font-semibold">Your prototype workspace</h2><p className="mt-2 max-w-md text-sm text-muted">Add a requirement and generate your first screens. The interactive preview will appear here.</p><div className="mt-6 grid max-w-lg grid-cols-3 gap-3 text-xs text-muted"><div className="rounded-xl bg-raised p-3"><FileText className="mx-auto mb-2" size={18}/>Requirement</div><div className="rounded-xl bg-raised p-3"><Sparkles className="mx-auto mb-2" size={18}/>AI screens</div><div className="rounded-xl bg-raised p-3"><MousePointer2 className="mx-auto mb-2" size={18}/>Live preview</div></div></div> : <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4"><div><div className="eyebrow">Live prototype preview</div><h2 className="mt-1 font-display text-lg font-semibold">{plan.project_name}</h2></div><span className="rounded-full bg-ok/10 px-3 py-1 text-[11px] font-semibold text-ok">{plan.screens.length} screens</span><button onClick={() => void generateAllImages()} disabled={imageBusy} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{imageBusy ? "Generating connected visuals…" : "Generate all connected visuals"}</button></div>
          <div className="flex min-h-[680px]">
            <aside className="hidden w-56 shrink-0 border-r border-line bg-raised/60 p-3 sm:block"><div className="mb-4 px-2 text-xs font-bold tracking-wide text-muted">{plan.project_name.slice(0,22).toUpperCase()}</div>{screenNames.map((name, i) => <button key={`${name}-${i}`} onClick={() => setActiveScreen(i)} className={`mb-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold ${activeScreen===i?'bg-brand/10 text-brand':'text-muted hover:bg-surface'}`}><span className="h-1.5 w-1.5 rounded-full bg-current"/>{name}</button>)}</aside>
            <div className="min-w-0 flex-1 bg-[#F5F6FA] p-4 text-slate-800 sm:p-6"><div className="mx-auto w-full max-w-none"><div className="mb-5 flex flex-wrap items-center justify-between gap-2"><div><div className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-400">{current?.type || 'screen'}</div><h3 className="text-xl font-bold">{current?.name}</h3></div><div className="flex gap-2"><button onClick={() => void generateImage()} disabled={imageBusy} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{imageBusy ? 'Creating image…' : currentMockupImage ? 'Regenerate image' : 'Generate image'}</button><button onClick={() => setActiveScreen((activeScreen+1)%plan.screens.length)} className="rounded-lg bg-white px-3 py-2 text-xs font-semibold shadow-sm">Next screen →</button></div></div>
              <div className="mb-4 flex gap-2 overflow-x-auto sm:hidden">{screenNames.map((name,i)=><button key={name+i} onClick={()=>setActiveScreen(i)} className={`shrink-0 rounded-lg px-3 py-2 text-xs ${activeScreen===i?'bg-violet-600 text-white':'bg-white text-slate-600'}`}>{name}</button>)}</div>
              <div className="mb-5 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm" role="tablist" aria-label="Prototype preview mode">{([{id:'visual',label:'Visual Preview'},{id:'interactive',label:'Interactive Preview'},{id:'requirements',label:'Requirements'}] as const).map(tab=><button key={tab.id} role="tab" aria-selected={previewMode===tab.id} onClick={() => setPreviewMode(tab.id)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${previewMode===tab.id?'bg-violet-600 text-white':'text-slate-600 hover:bg-slate-100'}`}>{tab.label}</button>)}</div>
              {previewMode === 'visual' && (currentMockupImage ? <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><img src={currentMockupImage} alt={`Generated visual mockup for ${current?.name}`} className="h-auto w-full"/></div> : <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><Sparkles size={30} className="mb-3 text-violet-500"/><h4 className="font-semibold">No visual mockup for this screen yet</h4><p className="mt-2 max-w-sm text-sm text-slate-500">Generate an image for {current?.name} to see the clean visual-only preview here.</p><button onClick={() => void generateImage()} disabled={imageBusy} className="mt-4 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{imageBusy ? 'Creating image…' : 'Generate visual mockup'}</button></div>)}
              {previewMode === 'interactive' && <><div className="mb-4 text-xs text-slate-500">Interactive screen layout · Use the available form controls and screen navigation.</div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{(current?.components || []).map((c,i)=> <div key={i} className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${c.type==='table'?'sm:col-span-2':''}`}>{c.type==='stat' ? <><div className="text-xs font-medium text-slate-500">{c.label}</div><div className="mt-2 text-2xl font-bold">{c.value}</div><div className="mt-3 h-1.5 rounded-full bg-violet-100"><div className="h-1.5 w-2/3 rounded-full bg-violet-500"/></div></> : c.type==='table' ? <><div className="mb-3 font-semibold">{c.title || 'Overview'}</div><div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr>{(c.columns||[]).map(col=><th key={col} className="border-b border-slate-100 px-2 py-2 font-semibold text-slate-400">{col}</th>)}</tr></thead><tbody>{(c.rows||[]).map((r,ri)=><tr key={ri}>{r.map((v,vi)=><td key={vi} className="border-b border-slate-50 px-2 py-3">{v}</td>)}</tr>)}</tbody></table></div></> : c.type==='form' ? <><div className="mb-3 font-semibold">{c.title || 'Details'}</div>{(c.fields||[]).map(f=><label key={f} className="mb-3 block text-xs font-medium text-slate-500">{f}<input placeholder={`Enter ${f.toLowerCase()}`} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800"/></label>)}<button className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white">Save changes</button></> : <><div className="font-semibold">{c.title || 'Information'}</div><p className="mt-2 text-sm leading-6 text-slate-600">{c.body || c.label || 'Prototype content'}</p></>}</div>)}</div>
              </>}
              {previewMode === 'requirements' && <div className="space-y-4"><div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs font-bold uppercase tracking-wide text-slate-400">Screen purpose</div><p className="mt-2 text-sm leading-6 text-slate-700">{current?.purpose || 'No screen purpose was provided.'}</p></div><div className="grid gap-3">{(current?.components || []).map((c,i)=><article key={i} className="rounded-xl border border-slate-200 bg-white p-4"><h4 className="text-sm font-semibold text-slate-800">{c.title || c.label || `Requirement ${i+1}`}</h4>{c.body && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{c.body}</p>}{c.value && <p className="mt-2 text-sm text-slate-600">{c.value}</p>}{c.fields?.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">{c.fields.map((field,j)=><li key={j}>{field}</li>)}</ul> : null}{c.columns?.length ? <p className="mt-2 text-xs text-slate-500">Fields: {c.columns.join(' · ')}</p> : null}{c.rows?.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">{c.rows.map((row,j)=><li key={j}>{row.join(' · ')}</li>)}</ul> : null}</article>)}</div></div>}
            </div></div>
          </div>
          {plan.assumptions?.length ? <div className="border-t border-line px-5 py-3"><div className="text-xs font-semibold">AI assumptions to review</div><ul className="mt-1 list-disc pl-5 text-xs text-muted">{plan.assumptions.map((a,i)=><li key={i}>{a}</li>)}</ul></div> : null}
        </>}
      </section>
    </div>
  </div>
}
