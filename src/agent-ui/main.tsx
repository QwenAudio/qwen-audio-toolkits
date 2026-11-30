import { createRoot } from 'react-dom/client'
import { AgentUi } from './App'
import './style.css'

const mount = document.getElementById('agent-root')
if (!mount) throw Error('Agent renderer mount is missing')
createRoot(mount).render(<AgentUi />)
