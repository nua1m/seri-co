import './styles/main.css'
import { initNavigation } from './dom'
import { initPortfolio } from './portfolio'
import { initEnquiry } from './enquiry'
import { initChat } from './chat'

initNavigation()
const plan = initEnquiry()
initPortfolio(plan)
initChat()
