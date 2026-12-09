import StyleGuide from './pages/StyleGuide'
import { Workbench } from './app/Workbench'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  return path === '/styleguide' ? <StyleGuide /> : <Workbench />
}
