export function isWebAgent(id: string) {
  return id !== 'hermes'
}

export function profileIdentity(profile: {name: string, display_name?: string | null, description?: string | null}) {
  const {name: id} = profile
  const description = profile.description?.trim() || ''
  // provisionNamedAgent stores the desktop label and optional role in description.
  const generated = /^agent-\d{13}-[a-z0-9]+$/i.test(id)
  const [label, ...parts] = generated ? description.split(' — ') : []
  const role = parts.join(' — ').trim()
  const name = profile.display_name?.trim() || label?.trim() ||
    (generated ? 'Agent' : id.charAt(0).toUpperCase() + id.slice(1))
  const tagline = generated ? role : description || `Hermes profile · ${id}`
  return {name, role, tagline}
}
