'use client'

import { persistPortfolioData } from '@/lib/portfolio-persistence'
import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { defaultServices, type Service } from '@/lib/default-services'

export type { Service }

interface ServiceContextType {
  services: Service[]
  addService: (service: Service) => void
  updateService: (id: string, service: Partial<Service>) => void
  deleteService: (id: string) => void
}

const ServiceContext = createContext<ServiceContextType | undefined>(undefined)

const legacyServiceIds = new Set([
  'iot-systems',
  'embedded-firmware',
  'web-development',
  'robotics',
  'consulting',
])

function normalizeServiceData(data: unknown): Service[] {
  if (!Array.isArray(data) || data.length === 0) return defaultServices

  const services = data.filter(
    (item): item is Service => Boolean(item && typeof item === 'object' && 'id' in item)
  )
  const looksLikeLegacyDefaults =
    services.some(item => item.id === 'iot-systems' && item.title === 'IoT System Design & Development' && item.price === 'From $500') ||
    services.some(item => item.id === 'embedded-firmware' && item.title === 'Embedded Systems & Firmware' && item.price === 'From $300')

  if (!looksLikeLegacyDefaults) return services

  const custom = services.filter(item => !legacyServiceIds.has(item.id))
  return [...defaultServices, ...custom]
}

function saveToServer(data: Service[]) {
  void persistPortfolioData('services', data).catch(error => console.error('Failed to save services:', error))
}

// initialData comes from the server render (undefined when the server could not read storage).
export function ServiceProvider({ children, initialData }: { children: ReactNode; initialData?: unknown }) {
  const [services, setServices] = useState<Service[]>(() => normalizeServiceData(initialData))
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    fetch('/api/portfolio-data?key=services', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        setServices(normalizeServiceData(data))
      })
      .catch(() => {
        setServices(defaultServices)
      })
      .finally(() => setIsLoaded(true))
  }, [])

  useEffect(() => {
    if (isLoaded) {
      localStorage.setItem('portfolio-services', JSON.stringify(services))
    }
  }, [services, isLoaded])

  const addService = (service: Service) => {
    setServices(prev => {
      const updated = [service, ...prev]
      saveToServer(updated)
      return updated
    })
  }

  const updateService = (id: string, updates: Partial<Service>) => {
    setServices(prev => {
      const updated = prev.map(s => s.id === id ? { ...s, ...updates } : s)
      saveToServer(updated)
      return updated
    })
  }

  const deleteService = (id: string) => {
    setServices(prev => {
      const updated = prev.filter(s => s.id !== id)
      saveToServer(updated)
      return updated
    })
  }

  return (
    <ServiceContext.Provider value={{ services, addService, updateService, deleteService }}>
      {children}
    </ServiceContext.Provider>
  )
}

export function useServices() {
  const context = useContext(ServiceContext)
  if (!context) {
    throw new Error('useServices must be used within ServiceProvider')
  }
  return context
}
