import StyleGuide from './pages/StyleGuide'
import StatusPreview from './pages/StatusPreview'
import { Workbench } from './app/Workbench'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  if (path === '/statuses') return <StatusPreview />
  return path === '/styleguide' ? <StyleGuide /> : <Workbench />
}
