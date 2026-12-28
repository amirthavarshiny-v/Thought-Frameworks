import { useState } from 'react'
import { Cable, ExternalLink, KeyRound, RefreshCw } from 'lucide-react'

type Provider = 'Jira' | 'TestRail'
export default function IntegrationHub() {
  const [values, setValues] = useState<Record<Provider, { url: string; username: string; token: string }>>({
    Jira: { url: '', username: '', token: '' }, TestRail: { url: '', username: '', token: '' },
  })
  const [saved, setSaved] = useState<Record<Provider, boolean>>({ Jira: false, TestRail: false })
  const [message, setMessage] = useState('Credentials are kept in this browser only until the secure backend connection endpoint is configured.')
  const update = (provider: Provider, key: 'url' | 'username' | 'token', value: string) => setValues(v => ({ ...v, [provider]: { ...v[provider], [key]: value } }))
  const providers: { name: Provider; description: string; hint: string; link: string }[] = [
    { name: 'Jira', description: 'Connect Jira projects and link requirements, issues and defects to quality workflows.', hint: 'https://your-domain.atlassian.net', link: 'https://www.atlassian.com/software/jira' },
    { name: 'TestRail', description: 'Publish generated test cases to TestRail and keep external case references.', hint: 'https://your-company.testrail.io', link: 'https://www.testrail.com/' },
  ]
  return <section className="space-y-5">
    <div><div className="eyebrow">External services</div><h1 className="mt-1 font-display text-2xl font-semibold">Integrations</h1><p className="mt-2 text-sm text-muted">Connect your issue tracking and test management tools.</p></div>
    <div className="grid gap-5 xl:grid-cols-2">{providers.map(p => <article key={p.name} className="card space-y-4 p-6">
      <div className="flex items-start justify-between"><div className="flex items-center gap-3"><div className="rounded-xl bg-brand/10 p-3 text-brand"><Cable size={22}/></div><div><h2 className="font-display text-lg font-semibold">{p.name}</h2><p className="text-xs text-muted">{saved[p.name] ? 'Details entered' : 'Not connected'}</p></div></div><a className="text-muted hover:text-brand" href={p.link} target="_blank" rel="noreferrer" aria-label={`Open ${p.name}`}><ExternalLink size={17}/></a></div>
      <p className="text-sm text-muted">{p.description}</p>
      <label className="block text-xs font-semibold">Instance URL<input className="input mt-1 w-full" placeholder={p.hint} value={values[p.name].url} onChange={e=>update(p.name,'url',e.target.value)}/></label>
      <label className="block text-xs font-semibold">Username / email<input className="input mt-1 w-full" placeholder="Integration account" value={values[p.name].username} onChange={e=>update(p.name,'username',e.target.value)}/></label>
      <label className="block text-xs font-semibold">API token / key<div className="relative mt-1"><KeyRound size={15} className="absolute left-3 top-3 text-muted"/><input type="password" className="input w-full pl-9" placeholder="Paste API token" value={values[p.name].token} onChange={e=>update(p.name,'token',e.target.value)}/></div></label>
      <button className="btn-primary" onClick={()=>{ if(!values[p.name].url || !values[p.name].username || !values[p.name].token){setMessage(`Enter all ${p.name} connection details first.`);return} setSaved(v=>({...v,[p.name]:true}));setMessage(`${p.name} details entered. Configure the matching TF_${p.name.toUpperCase()}_* environment variables on the backend for a live connection.`)}}><RefreshCw size={15}/> Save connection details</button>
    </article>)}</div>
    <div className="card p-4 text-sm text-muted" role="status">{message}</div>
  </section>
}
