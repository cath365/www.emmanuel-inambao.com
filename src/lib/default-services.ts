// The built-in services, used until services are saved from the admin dashboard. Kept in a
// plain module so the website (client) and the AI assistant (server) read the same list.

export interface Service {
  id: string
  title: string
  description: string
  icon: string
  features: string[]
  price?: string
  image?: string
  featured: boolean
}

export const defaultServices: Service[] = [
  {
    id: 'ai-assistants',
    title: 'AI Chat & Voice Assistants for Business',
    description: 'Add an AI assistant to your website that answers customers at any hour from your own business information, by text or voice, and turns conversations into bookings, inquiries or quotations, like the assistant on this portfolio.',
    icon: 'bot',
    features: ['Answers from your own business information', 'Voice conversations on phones and computers', 'Bookings, inquiries and quotations', 'New-lead alerts to your phone', 'Spam and bot protection'],
    featured: true,
  },
  {
    id: 'iot-systems',
    title: 'Robotics & IoT Systems',
    description: 'Plan and develop connected or automated systems where sensors, controllers, communication and software need to work together in a real operating environment.',
    icon: 'wifi',
    features: ['ESP32 / Arduino systems', 'Sensor and actuator integration', 'Wireless communication', 'Remote monitoring and alerts', 'Prototype testing and iteration'],
    featured: true,
  },
  {
    id: 'embedded-firmware',
    title: 'Embedded Systems & Prototyping',
    description: 'Develop and troubleshoot embedded electronics, firmware and control logic for prototypes, smart devices and robotics projects.',
    icon: 'cpu',
    features: ['Embedded control logic', 'Motor and servo control', 'GSM / Bluetooth / Wi-Fi integration', 'Hardware-software troubleshooting', 'System testing'],
    featured: true,
  },
  {
    id: 'web-development',
    title: 'Full-Stack Software Systems',
    description: 'Build web platforms, APIs, dashboards and admin systems around a defined workflow or operational problem rather than treating the website itself as the goal.',
    icon: 'code',
    features: ['Next.js & React', 'REST APIs', 'Authentication and authorization', 'PostgreSQL / Prisma', 'Dashboards and admin workflows'],
    featured: true,
  },
  {
    id: 'mobile-apps',
    title: 'Mobile Application Development',
    description: 'Develop React Native / Expo applications for Android and iOS workflows, including API integration, testing and production-release preparation.',
    icon: 'smartphone',
    features: ['React Native & Expo', 'Android and iOS', 'API integration', 'Mobile UX', 'Release and deployment support'],
    featured: false,
  },
  {
    id: 'technical-project-management',
    title: 'Technical Project Planning & Management',
    description: 'Turn a technical idea or operational problem into requirements, scope, architecture, components, milestones, risks, testing and an implementation plan.',
    icon: 'settings',
    features: ['Requirements and scope', 'Architecture planning', 'Component and budget planning', 'Timeline and milestones', 'Testing and delivery planning'],
    featured: true,
  },
  {
    id: 'stem-programs',
    title: 'STEM Engineering Project Planning',
    description: 'Plan project-based robotics, coding and electronics activities that connect a practical build to clear learning objectives and validation.',
    icon: 'zap',
    features: ['Learning objectives', 'Project selection', 'Component planning', 'Stage-by-stage delivery', 'Testing and programme improvement'],
    featured: false,
  },
]
