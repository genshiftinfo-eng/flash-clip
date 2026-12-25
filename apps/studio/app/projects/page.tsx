import type { Metadata } from 'next'
import { ProjectsView } from '../../src/views/ProjectsView'

export const metadata: Metadata = {
  title: 'Projects · Qlipix',
  description:
    'Manage your local Qlipix video projects and exports stored privately on your device.',
}

export default function ProjectsPage() {
  return <ProjectsView />
}
