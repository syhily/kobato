import { commentsUnitProject } from '@kobato/test/projects/comments-unit'
import react from '@vitejs/plugin-react'
import svgr from 'vite-plugin-svgr'

export default commentsUnitProject([svgr(), react({ compiler: true })])
